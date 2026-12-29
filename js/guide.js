// SPDX-License-Identifier: GPL-3.0-or-later
// The guide: how to make a figure, with small figures that react.
import { h } from './ui.js';
import { readCif } from './cif.js';
import { shells, describe, layerSteps } from './crystal.js';
import { newDoc, direct, view, setUp, fitTo, PAGE } from './state.js';
import { pageAround, LETTERS } from './document.js';
import { drawPage } from './page.js';
import { paint } from './canvas.js';
import { turn } from './scene.js';
import { show } from './vec.js';
import { loadFamily } from './font.js';
import { toHtml } from './text.js';
import { EXAMPLES, exampleFile } from './examples.js';
import { offline, source, fileText, COPYRIGHT, NOTICE, LICENCES } from './site.js';
import { saveFile } from './files.js';

const K = 4;                                           // pixels per mm, so that letters have the same size in every figure
const files = {};
const crystalOf = id => files[id] ??= exampleFile(id).then(async t => (await readCif(t))[0]).then(x => newDoc(x));

/** One view on a small sheet. It turns when it is dragged. */
class Mini {
  constructor(doc, over, { free = false, label = '', margin = 2.5 } = {}) {
    this.margin = margin;
    this.doc = { ...doc, views: [view({ ...doc.views[3], caption: '', legend: { on: false }, compass: { on: true, size: 7 }, ...over })] };
    this.c = h('canvas.mini1', { role: 'img', 'aria-label': label });
    new ResizeObserver(() => this.draw()).observe(this.c);
    if (!free) return;
    this.c.classList.add('turns');
    let from = null;
    this.c.addEventListener('pointerdown', e => { from = [e.clientX, e.clientY, this.doc.views[0]]; try { this.c.setPointerCapture(e.pointerId); } catch { /* made by a script */ } });
    this.c.addEventListener('pointermove', e => { if (from) this.set(turn(from[2], (e.clientX - from[0]) * .5, e.pointerType === 'touch' ? 0 : (e.clientY - from[1]) * .5)); });
    for (const n of ['pointerup', 'pointercancel']) this.c.addEventListener(n, () => { from = null; });
  }
  set(over, bonds) {
    this.doc = { ...this.doc, views: [{ ...this.doc.views[0], ...over }], ...(bonds && { look: { ...this.doc.look, bonds } }) };
    if (!this.wait) this.wait = requestAnimationFrame(() => { this.wait = 0; this.draw(); });
  }
  draw() {
    const W = this.c.clientWidth, H = this.c.clientHeight, d = Math.min(3, devicePixelRatio || 1);
    if (!W || !H) return;
    const page = drawPage({ ...this.doc, page: { ...PAGE, w: W / K, h: H / K, layout: 'grid', rows: 1, cols: 1, margin: this.margin, title: '', letters: 'none' } }), g = this.c.getContext('2d');
    this.c.width = Math.round(W * d); this.c.height = Math.round(H * d);
    g.fillStyle = page.bg; g.fillRect(0, 0, this.c.width, this.c.height);
    paint(g, page.items, K * d);
  }
}

/** A page of a thesis with a figure on it, whose size and letters can be changed */
function leaf(start) {
  let doc = fitTo(start, { width: 80, height: 24, letters: 'footnotesize' }), wait = 0;
  const c = h('canvas.leaf1', { role: 'img', 'aria-label': 'A page of text with the figure at its top' }), size = h('output'), letters = h('output'), names = Object.keys(LETTERS).slice(0, 4).reverse();
  const draw = () => {
    wait = 0;
    const W = c.clientWidth, d = Math.min(3, devicePixelRatio || 1), f = doc.page.fit, k = W * d / f.w, page = drawPage(doc), a = pageAround(f, 'roman'), g = c.getContext('2d');
    if (!W) return;
    // only the upper part of the page, where the figure stands
    c.width = Math.round(W * d); c.height = Math.round(f.h * .62 * k); g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height);
    paint(g, a.items, k, a.x * k, a.y * k); paint(g, page.items, k, a.x * k, a.y * k);
    size.textContent = `${f.width} %, ${show(page.w, 0)} mm`; letters.textContent = `${show(doc.page.text.label, 1)} pt, the text has 11`;
  };
  const set = change => { doc = fitTo(doc, change); wait ||= requestAnimationFrame(draw); };
  new ResizeObserver(draw).observe(c);
  return [c, h('div.try', h('label', h('span', 'Width'), size), h('input', { type: 'range', min: 40, max: 100, step: 1, value: 80, 'aria-label': 'Width of the figure in percent of the text', oninput: e => set({ width: +e.target.value }) }),
    h('label', h('span', 'Letters'), letters), h('input', { type: 'range', min: 0, max: 3, step: 1, value: 1, 'aria-label': 'Size of the letters', oninput: e => set({ letters: names[+e.target.value] }) }))];
}

const section = (id, title, tint, ...kids) => h('section.band' + (tint ? '.tint' : ''), { id: 'guide-' + id }, h('h2', { html: title }), kids);
const text = html => h('div.text', { html });
const table = (head, rows, cls = '') => h('table.lefty' + cls, h('thead', h('tr', head.map(t => h('th', { html: t })))), h('tbody', rows.map(r => h('tr', r.map((t, i) => h('td', { html: t, 'data-name': i ? head[i] : null }))))));
const figure = (mini, caption) => h('figure', mini.c, h('figcaption', { html: caption }));

/** The page as one file: a button that makes it, or, in such a file, where it comes from */
function oneFile() {
  const made = offline();
  if (made) return text(`<p>This is the version in one file. It needs no internet, and can be copied and passed on as it is.</p><p>It was made on ${made.date}${made.from ? ` from <a href="${made.from}">${made.from.replace(/^https:\/\/|\/$/g, '')}</a>, where you find the newest version` : ''}.</p>`);
  const name = 'crystal_figure_lab.html', say = h('p.small', { 'aria-live': 'polite' }), b = h('button.btn', { type: 'button', onclick: async () => {
    b.disabled = true; say.textContent = 'Packing the page …';
    try { say.textContent = await saveFile(name, await (await import('./offline.js')).offlinePage(), 'text/html') || `Saved as ${name}. Open it with a double click.`; } catch (e) { console.error(e); say.textContent = `This did not work. (${e.message})`; } finally { b.disabled = false; }
  } }, 'Save the page as one file');
  return h('div.text', h('p', 'The whole page also fits into one file of about 5 MB. Keep it on a computer or a USB stick and open it with a double click. It needs no internet and no installation, and it can do everything that this page can.'),
    h('p', b), say, h('p', 'Figures move between the two: what you save in one opens in the other. Use a computer for it, because phones often show such files without running them.'));
}

/** The text of a licence, which is loaded when it is opened */
function licence([path, name]) {
  const pre = h('pre.code.long', 'Loading …'), d = h('details.sub', { ontoggle: () => { if (d.open && !pre.dataset.done) fileText(path).then(t => { pre.textContent = t; pre.dataset.done = 1; }, () => { pre.textContent = `The file ${path} did not load.`; }); } }, h('summary', name), pre);
  return d;
}

/** a, b and the reciprocal a*, b* of a hexagonal cell */
const CELL = `<svg class="axes4" viewBox="-86 -128 246 148" role="img" aria-label="A hexagonal cell. a points to the right, b to the upper left at 120 degrees, b* straight up at a right angle to a, and a* to the upper right at a right angle to b.">
<path class="rhomb" d="M0 0H110L55 -95.3H-55Z"/><path class="right" d="M14 0V-14H0"/><path class="arc" d="M30 0A30 30 0 0 0 -15 -26"/>
<path class="ar r" d="M0 0L0 -108"/><path class="hd r" d="M-5 -104L0 -118L5 -104Z"/><path class="ar r" d="M0 0L93.5 -54"/><path class="hd r" d="M87.6 -56.3L102.2 -59L92.6 -47.6Z"/>
<path class="ar" d="M0 0H98"/><path class="hd" d="M96 -5L110 0L96 5Z"/><path class="ar" d="M0 0L-49 -84.9"/><path class="hd" d="M-52.3 -80.6L-55 -95.3L-43.7 -85.6Z"/>
<text x="120" y="6"><tspan class="it">a</tspan></text><text x="-74" y="-98"><tspan class="it">b</tspan></text><text x="9" y="-113"><tspan class="it">b</tspan>*</text><text x="110" y="-60"><tspan class="it">a</tspan>*</text><text x="17" y="-27" class="sm">120°</text></svg>`;

async function build() {
  await Promise.all(['sans', 'roman'].map(loadFamily));
  const [mos2, sto] = await Promise.all([crystalOf('mos2_2h'), crystalOf('srtio3')]), cr = mos2.crystal, [step] = layerSteps(cr, mos2.look.bonds);
  const sh = shells(cr, 4), dist = (p, i) => sh[p][i].d.toFixed(2);

  /* bonds and the gap */
  const wall = new Mini(mos2, { ...direct(cr, 'a'), fog: 0, range: [[0, 1], [-7, 8], [-1, 2]], finish: [], tidy: false, scale: 4.6, cell: 'none', compass: { on: false } }, { label: 'Layers of MoS₂ seen from the side', margin: 0 });
  const say = h('p.verdict', { 'aria-live': 'polite' }), out = h('output'), range = h('input', { type: 'range', min: 2, max: 4, step: .01, value: 2.5, 'aria-label': 'Longest bond for all pairs, in Å', oninput: () => limit(+range.value) });
  const limit = x => {
    const bonds = { 'Mo-Mo': x, 'Mo-S': x, 'S-S': x }, d = describe(cr, bonds);
    if (x < sh['Mo-S'][0].d) Object.assign(d, { ok: false, title: 'No bonds', text: 'The limit is shorter than the distance from molybdenum to sulfur.' });
    else if (d.ok && x > sh['Mo-Mo'][0].d) Object.assign(d, { ok: false, title: 'Too many bonds in the layers', text: 'The gap is still open, but now atoms of the same element are joined as well.' });
    wall.set({}, bonds); out.textContent = `${x.toFixed(2)} Å`;
    say.className = 'verdict' + (d.ok ? ' ok' : ''); say.innerHTML = `<b>${d.title}</b>${d.text}`;
  };
  limit(2.5);

  const side = (d, range, label) => figure(new Mini(mos2, { ...direct(cr, d), fog: 0, range, cell: 'one' }, { label }), label);
  const style = (s, name) => figure(new Mini(sto, { style: s, fog: .15, compass: { on: false }, range: [[0, 1], [0, 1], [0, 1]] }, { free: true, label: `SrTiO₃, ${name}` }), name);
  const mark = t => [`<code>${t.replace(/</g, '&lt;')}</code>`, toHtml(t)];

  const parts = [
    ['first', 'A first figure'], ['bonds', 'Bonds and the gap between layers'], ['layers', 'The distance between layers'], ['charts', 'Charts beside the crystal'], ['size', 'A figure for LaTeX or Word'], ['axes', 'Along <i>b</i> or along <i>b</i>*?'], ['styles', 'Four styles'], ['symmetry', 'Symmetry'], ['views', 'What the views share'],
    ['marks', 'Marks in texts'], ['files', 'Files'], ['keys', 'Mouse, fingers and keys'], ['offline', 'Without internet'], ['sources', 'Sources'], ['licence', 'Licence']
  ], name = Object.fromEntries(parts);
  let n = 0;
  const part = (id, ...kids) => section(id, name[id], n++ % 2 === 0, ...kids);

  return h('div.guide',
    h('section.band.head', h('h1', 'How to make a figure'), h('p.lead', 'From a crystal file to a page for a thesis or a paper. Your files are read in this browser and are not sent anywhere.'),
      h('nav.toc', { 'aria-label': 'Parts of the guide' }, parts.map(([id, t]) => h('a', { href: '#guide-' + id, html: t })))),

    part('first', h('div.duo', h('div', h('ol.steps', { html: `
      <li><b>Open a crystal.</b> Press <i>Open a file</i> on the tab <i>Crystal</i>, drop the file on the page, or take one of the examples.</li>
      <li><b>Turn a view.</b> Click it on the page, or press its number above the page. Drag to turn it, or press a button such as <i>c</i> to look along that axis. The caption changes with it.</li>
      <li><b>Set the bonds.</b> The tab <i>Atoms and bonds</i> shows which distances occur for each pair of elements, and what colour each element has.</li>
      <li><b>Choose what the view shows.</b> On the tab <i>View</i>: how many cells, the style, the legend, the cell size, the compass. Every view has its own settings.</li>
      <li><b>Arrange the page and save it.</b> On the tab <i>Page</i>: its size, the places of the views, the letters, and then PDF, SVG or PNG.</li>` }), h('p', { html: 'The studio keeps your figure in this browser until the next visit. <i>Undo</i> goes back up to 200 steps.' }), h('p', h('a.btn', { href: '#studio' }, 'Go to the studio'))),
      figure(new Mini(mos2, { compass: { on: true, size: 9 }, legend: { on: true } }, { free: true, label: '2H-MoS₂, tilted. Drag to turn it.' }), '2H-MoS₂. Drag it.'))),

    part('bonds', h('div.duo', h('div',
      text(`<p>Two atoms are joined when they are closer than the limit for their pair. In a van der Waals crystal the gap between the layers stays open as long as no limit reaches across it.</p>
      <p>In 2H-MoS₂ sulfur sits ${dist('Mo-S', 0)} Å from molybdenum. The next atoms of the same layer are ${dist('Mo-Mo', 0)} Å apart, and the sulfur atoms on the two sides of the gap ${sh['S-S'].at(-1).d.toFixed(2)} Å. So every limit between ${dist('Mo-S', 0)} and ${dist('Mo-Mo', 0)} Å gives the right picture.</p>`),
      h('div.try', h('label', h('span', 'Longest bond for all pairs'), out), range), say,
      text(`<p>The studio has one ruler for each pair, and suggests a limit when it opens a file. Set a pair to 0 to draw no bonds between these two elements.</p>`)), h('figure', wall.c))),

    part('layers', h('div.duo', text(`<p>Switch it on in a view under <i>Legend, sizes, compass</i>. Papers mean two things by this distance, so the studio gives both:</p>
      <ul class="plain"><li><b>The gap</b> reaches from the outermost atoms of one layer to those of the next, straight across the layers and from centre to centre. In 2H-MoS₂ it is ${step.gap.toFixed(2)} Å.</li><li><b>From middle to middle</b> it is ${step.mid.toFixed(2)} Å, half of <i>c</i>.</li></ul>
      <p>The nearest sulfur atoms on the two sides of the gap are ${sh['S-S'].at(-1).d.toFixed(2)} Å apart. That is more than the gap, because they do not sit right above each other. To show such a distance, press <i>Measure</i> below the page and tap both atoms.</p>
      <p>Drag the arrow sideways, and any number to where it disturbs nothing. A double click puts it back. Captions, their letters, the lengths on the cell edges and the title move in the same way.</p>`),
      figure(new Mini(mos2, { ...direct(cr, 'a'), fog: 0, range: [[0, 1], [-1, 2], [0, 1]], cell: 'none', compass: { on: false }, layers: { on: true, what: 'both' } }, { label: 'Two layers of MoS₂ with the gap and the distance from middle to middle' }), 'The gap, and the distance from middle to middle'))),

    part('charts', h('div.duo', text(`<p>Press <i>+ Chart</i> above the page, or drop the file on it. The chart becomes a view like the others: it has a caption and a letter, stands in the grid or at a free place, and can take several columns or rows. Drag it to move it, and use the wheel or two fingers for its size.</p>
      <p>To give a chart the place of a crystal, choose that view and switch it to <i>Chart</i>.</p>
      <h3>The right size from the start</h3><p>A chart that has to shrink takes its letters along. Under <i>The right size from the start</i> the studio gives the lines for Matplotlib with the size of this place in inches and the letters of the figure. A chart made with them fits without any scaling.</p><p><a class="btn" href="#studio=figure">Open a figure with a chart</a></p>`),
      table(['File', 'In the figure'], [['SVG', 'Stays a drawing. Its letters can get the size of those in the figure.'], ['PDF', 'Goes into a saved PDF exactly as it is, with its curves and fonts. In an SVG it becomes a picture with 600 dpi.'], ['PNG, JPG', 'Stay pictures. The studio says how many pixels per inch they have at this size. Print needs about 300.'], ['EPS, TIFF, EMF', 'Browsers cannot show them. Save the chart as PDF or SVG, or a picture as PNG.']]))),

    part('size', h('div.duo', h('div', text(`<p>On the tab <i>Page</i>, choose <i>Part of a page, for LaTeX or Word</i>. Give the page of your document, its margins or the size of its text, and the share that the figure takes, for example 75 % of the width and 35 % of the height of the text. The studio works out the millimetres.</p>
      <p>Then choose the letters: as large as the text, or smaller. <i>In the text</i> above the page shows the figure on the page of the document, beside text of the real size.</p>
      <p><b>LaTeX.</b> The margins of the usual classes are known. For all others, write <code>\\the\\textwidth</code> into the document once, and type the number that it prints, such as 418.3pt, as the width of the text. Under <i>Save</i> are the lines for the document, with the size and a caption made from those of the views. The typeface <i>Latin Modern</i> is the one of LaTeX.</p>
      <p><b>Word.</b> Insert the SVG as a picture and do not scale it. If its letters look different there, switch on <i>Letters as shapes</i> before saving.</p>
      <p><b>Inkscape and Illustrator</b> open the PDF and the SVG. In the SVG every view is a group of its own.</p>`),
      h('h3', 'Journals'), table(['', 'Widths in mm', 'Letters'], [['<a href="https://www.elsevier.com/authors/policies-and-guidelines/artwork-and-media-instructions/artwork-sizing">Elsevier</a>', '90, 140, 190', '7 pt, small numbers at least 6 pt'], ['<a href="https://www.nature.com/nature/for-authors/final-submission">Nature</a>', '89, 183', '5 to 7 pt'], ['<a href="https://researcher-resources.acs.org/publish/author_guidelines/pdf?coden=jacs">ACS</a>', '84.6, 177.8', 'at least 4.5 pt'], ['<a href="https://journals.aps.org/prl/info/infoL.html">Physical Review</a>', '86', 'capitals 2 mm high, about 8 pt']]), h('p.small.mut', 'Read in December 2026. Journals change such rules, so look once more before you submit.')),
      h('div', leaf(setUp(mos2, 'two')), h('p.small.mut', 'The page of a LaTeX article with 11 pt text on A4. The figure keeps its letters while its width changes.')))),

    part('axes', text(`<p>In a hexagonal cell <i>a</i> and <i>b</i> enclose 120°. The two are equal by symmetry, so 2H-MoS₂ looks the same along both. The view at a right angle to <i>a</i> is another one: it runs along <i>b</i>*, the reciprocal vector, which is perpendicular to <i>a</i> and <i>c</i>. Papers show both, so the caption should say which one it is.</p>`),
      h('div.fours', side('a', [[0, 1], [-1, 2], [0, 1]], 'Along <i>a</i>'), side('b', [[-1, 2], [0, 1], [0, 1]], 'Along <i>b</i>'), side('b*', [[-1, 2], [0, 1], [0, 1]], 'Along <i>b</i>*'), h('figure', h('div.cellbox', { html: CELL }), h('figcaption', 'The cell seen along ', h('i', 'c')))),
      text(`<p>For any other direction, type its indices on the tab <i>View</i>: <code>1 1 0</code> as a direction [110], or as the normal of the plane (110). For hexagonal crystals four indices work, too.</p>`)),

    part('styles', h('div.fours', style('ball', 'Balls and sticks'), style('poly', 'Polyhedra'), style('stick', 'Sticks'), style('space', 'Filled space')),
      text('<p>SrTiO₃. Each view can have its own style, shading and size of the atoms. For polyhedra you choose the elements in their centres.</p>')),

    part('symmetry', h('div.duo', text(`<p>After each change the studio looks for the space group of the crystal. If a relaxed structure shows less symmetry than you expect, allow more under <i>Atoms may be off by</i>. It starts at 0.01 Å.</p>
      <p>When you move an atom in the table, its symmetry copies move along. Switch that off to break the symmetry on purpose, for example for a displaced atom.</p>`),
      h('div', h('h3', 'A crystal from a table in a paper'), h('p', 'A paper gives the cell, one atom of each kind and the space group. This is 2H-MoS₂:'), h('ol.steps', { html: `
      <li>Press <i>New</i> on the tab <i>Crystal</i>, switch off <i>Keep equal lengths equal</i>, and type 3.162, 3.162 and 12.325 Å and γ = 120°.</li>
      <li>Under <i>Atoms</i>, turn the first atom into Mo at 1/3, 2/3, 1/4. Press <i>Add an atom</i> and make it S at 1/3, 2/3, 0.621.</li>
      <li>Under <i>Symmetry</i>, type 194, press <i>Fill in</i> and then <i>Copy the atoms with these operations</i>. Two atoms become six.</li>` })))),

    part('views', h('div.duo', text(`<h3>Shared by all views</h3><ul class="plain"><li>The crystal and its cell</li><li>Colours, sizes and names of the elements</li><li>How long bonds may be</li><li>The paper, the size of the letters, the title</li></ul>
      <p>To give several views the same look, use <i>Copy these settings</i> at the end of the tab <i>View</i>.</p>`),
      text(`<h3>Only in one view</h3><ul class="plain"><li>Direction, size and perspective</li><li>How many cells are shown, and which atoms are hidden</li><li>Style, shading, names on the atoms</li><li>Legend, cell size, compass and scale bar, and where they stand</li><li>Cell edges, axes, measured distances, caption</li><li>The chart that it shows instead of the crystal, and texts that were moved</li></ul>`))),

    part('marks', text('<p>They work in titles, captions and the names of the elements in the legend.</p>'), table(['You type', 'You get'], ['MoS_2', '10^{-3}', 'P6_3/mmc', 'Fd\\bar{3}m', '[1\\bar{1}0]', 'Along \\i{a}', '\\b{2H}', '\\alpha, \\beta, \\Gamma', '3.16 \\AA'].map(mark), '.narrow')),

    part('files', table(['', 'Opens', 'Saves'], [
      ['Crystals', 'CIF, POSCAR and CONTCAR, XYZ and extended XYZ, XSF, PDB, cube, and the text output of GPAW, also with several steps', 'CIF, POSCAR, extended XYZ, a script for ASE'],
      ['Charts', 'PDF, SVG, PNG, JPG, WebP and GIF from any program', 'as a part of the figure'],
      ['Figures', 'PDF, SVG and PNG that were saved here, and the figure file (JSON)', 'PDF, SVG, PNG, the figure file, and, without charts, a link that holds the whole figure']]),
      text(`<p>A saved PDF, SVG or PNG also holds the crystal, the charts and all settings, so you can open it here months later and go on. Switch off <i>Can be opened here again</i> if a file should not contain them.</p>
      <p>Of XSF and cube files only the atoms are read. For densities and other fields use <a href="https://jp-minerals.org/vesta/en/">VESTA</a>.</p>`)),

    part('keys', table(['', 'Mouse', 'Fingers', 'Keys'], [
      ['Turn', 'Drag', 'Drag', 'Arrows; with Shift by 1°'], ['Change the size', 'Wheel', 'Pinch', '+ and −'], ['Move the crystal', 'Shift and drag, or the right button', 'Two fingers', ''], ['Fit it again', 'Double click', 'Double tap', '0'],
      ['Move the legend, compass, cell size, a caption or a measured value', 'Drag it', 'Drag it', 'Type millimetres on the tab View'], ['Put it back', 'Double click', 'Double tap', ''], ['Move a chart', 'Drag', 'Drag', 'Arrows; with Shift in small steps'], ['Other view', 'Click it', 'Tap it', 'Page up, Page down'], ['Undo, redo, save', '', '', 'Ctrl Z, Ctrl Y, Ctrl S']])),

    part('offline', oneFile()),

    part('sources', h('div.duo', h('div', h('h3', 'The crystals'), h('p', 'If you use one of them in a thesis, cite the paper it comes from.'), h('ul.src', EXAMPLES.map(([id, t, ref, url]) => h('li', h('a', { href: '#studio=' + id }, t), h('br'), h('a.small.mut', { href: url }, ref))))),
      text(`<h3>The programs and tables</h3>
      <ul class="src"><li><b>Space groups:</b> <a href="https://github.com/spglib/moyo">moyo</a> 0.22.3 by K. Shinohara and others, from the project <a href="https://spglib.readthedocs.io">spglib</a></li>
      <li><b>Covalent radii</b> for the suggested bonds: B. Cordero and others, <a href="https://doi.org/10.1039/b801115j">Dalton Trans. 2832 (2008)</a></li>
      <li><b>Van der Waals radii</b> for the style <i>Filled space</i>: S. Alvarez, <a href="https://doi.org/10.1039/c3dt50599e">Dalton Trans. 42, 8617 (2013)</a></li>
      <li><b>Colours</b> named Jmol: <a href="https://jmol.sourceforge.net/jscolors/">Jmol</a></li>
      <li><b>Letters in the figures:</b> Liberation Sans and Serif, DejaVu Sans, <a href="https://www.gust.org.pl/projects/e-foundry/latin-modern">Latin Modern</a></li>
      <li><b>PDF charts</b> on the screen: <a href="https://github.com/mozilla/pdf.js">PDF.js</a> 6.5.438 by Mozilla</li>
      <li><b>Margins of the LaTeX classes:</b> measured with TeX Live</li></ul>
      <h3>How it was checked</h3><p>The tests read files that <a href="https://ase-lib.org">ASE</a> wrote in each format and find the same crystal. ASE and spglib read the twelve examples and find the same space groups, volumes and neighbours. Figures were set with LaTeX in five kinds of documents; their size and letters came out as the studio says. Charts of Matplotlib were compared with the same files as the browser draws them. The page and its version without internet were tried in Chrome, Firefox and WebKit, the engine of Safari, back to Chrome 109 and Firefox 115.</p>
      <p>This page belongs to the <a href="https://kotmariusz.github.io/GPAW_band_structure_lab/">Band structure lab</a>, which covers the calculations.</p>`))),

    part('licence', h('div.text', h('p', h('b', 'Crystal figure lab is free software'), ' under the GNU General Public License, version 3 or any later version. ', COPYRIGHT, '.'), h('p', 'You may use it for any purpose, change it, and pass it on, for free or for money. Whoever passes on a changed version gives it the same licence, together with its source code. There is no warranty.'),
      h('p', 'Your figures are yours. The licence covers the program, not what you make with it.'), source() ? h('p', 'Source code: ', h('a', { href: source() }, source().replace('https://', ''))) : null),
      h('div', LICENCES.map(licence), h('details.sub', h('summary', 'The notice in full'), h('pre.code.long', `${COPYRIGHT}\n\n${NOTICE}`)))));
}

let made;
export async function showGuide(root) { root.replaceChildren(await (made ??= build())); }
