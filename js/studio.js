// SPDX-License-Identifier: GPL-3.0-or-later
// The studio: the page on its desk, the controls beside it, opening and saving.
import { h, flash, recall, remember, seg, Panel } from './ui.js';
import { Stage } from './stage.js';
import { crystalPanel, lookPanel, viewPanel, pagePanel, axisButtons } from './panels.js';
import { newDoc, restore, save, Store, view as newView, titleFor, fileName, filesOf, put, mark } from './state.js';
import { readStructure } from './formats.js';
import { findSymmetry } from './symmetry.js';
import { surroundings, isMolecule } from './crystal.js';
import { drawPage, onlyView, shown, slots, letterOf, forget } from './page.js';
import { takeFile, onChart, loadCharts, prepare } from './charts.js';
import { kindOf } from './raster.js';
import { measure, sizes, atomKey } from './scene.js';
import { loadFamily, onMissing } from './font.js';
import { toHtml, toPlain } from './text.js';
import { asRatio, show, cellFrom } from './vec.js';
import { EXAMPLES, exampleFile } from './examples.js';
import { saveFile, copyText, toLink, fromLink, keepChart, findCharts } from './files.js';
import { home } from './site.js';

const KEY = 'crystal-figure-lab';
let app;

/** The figure to begin with: from the link, from the last visit, or MoS₂ */
async function firstDoc() {
  const m = /^#fig=(.+)$/.exec(location.hash);
  if (m) {
    history.replaceState(null, '', location.pathname + location.search + '#studio');
    try { return restore(await fromLink(m[1])); } catch { /* a broken link: go on */ }
  }
  try { const old = localStorage.getItem(KEY); if (old) { const d = restore(old); return { ...d, files: await findCharts(d.files) }; } } catch { /* storage is off, or holds something else */ }
  const { list } = await readStructure(await exampleFile(EXAMPLES[0][0]), EXAMPLES[0][0] + '.cif');
  return newDoc({ ...list[0], file: EXAMPLES[0][0] + '.cif' });
}

/** #studio=graphene opens an example */
function wanted() {
  const m = /^#studio=(\w+)$/.exec(location.hash);
  if (m) history.replaceState(null, '', location.pathname + location.search + '#studio');
  return EXAMPLES.find(x => x[0] === m?.[1])?.[0];
}

export async function showStudio(root) {
  const example = wanted();
  if (app) { root.replaceChildren(app.el); app.stage.redraw(); app.panel?.sync(); if (example) await app.openExample(example); return; }
  const doc = await firstDoc();
  await loadFamily(doc.page.family);
  onMissing(() => loadFamily('dejavu').then(() => { forget(); app?.stage.redraw(); }));
  let soon = 0;
  onChart(() => { soon ||= setTimeout(() => { soon = 0; app?.stage.renew(); app?.panel?.sync(); }, 0); });
  build(doc);
  root.replaceChildren(app.el);
  app.stage.redraw();
  if (example) await app.openExample(example);         // the figure of the last visit is one "Undo" away
}

function build(doc) {
  const store = new Store(doc), ui = { sel: 0, show: 'page', measuring: false, picks: [], mark: null };
  const bar = new Panel(), D = () => store.doc;
  app = { store, ui, loaded: null, sym: null };

  /* the desk */
  const name = h('h1'), sub = h('p.mut.sub'), info = h('div.info', { 'aria-live': 'polite' }), paper = h('div.paper'), chips = h('div.vchips', { role: 'group', 'aria-label': 'Views' });
  const undo = h('button.btn.quiet', { type: 'button', title: 'Undo (Ctrl Z)', onclick: () => store.undo() }, 'Undo'), redo = h('button.btn.quiet', { type: 'button', title: 'Redo (Ctrl Y)', onclick: () => store.redo() }, 'Redo');
  const quick = h('button.btn.save', { type: 'button', onclick: () => app.saveFigure(true) });
  const modes = seg(bar, 'Show', [['page', 'Page'], ['view', 'One view'], ['text', 'In the text']], { get: () => ui.show, set: x => { ui.show = x; refresh(); if (x === 'text') loadFamily(D().page.family === 'serif' ? 'serif' : 'roman').then(() => app.stage.redraw()).catch(fail); }, titles: { page: 'The figure alone', view: 'Only the chosen view, larger', text: 'The figure on the page of your document' } });
  const dirs = axisButtons('div.quickdirs', bar, app);
  const ruler = h('button.btn.quiet', { type: 'button', onclick: () => { ui.measuring = !ui.measuring; ui.picks = []; ui.mark = null; tell(); refresh(); } }, 'Measure');
  bar.bind(() => {
    const cr = D().crystal, s = app.sym?.crystal === cr ? app.sym.result : null, n = shown(D()).length;
    name.innerHTML = toHtml(titleFor(cr));
    sub.innerHTML = [isMolecule(cr) ? 'molecule' : s ? toHtml(s.name) : '', ...sizes(cr, { what: 'short' }).map(t => `<span class="more">${toHtml(t)}</span>`)].filter(Boolean).join('<span class="more">, </span>');
    undo.disabled = !store.past.length; redo.disabled = !store.future.length;
    quick.textContent = `Save ${D().out.format.toUpperCase()}`;
    ruler.setAttribute('aria-pressed', ui.measuring);
    if (chips.childElementCount !== n + 2) chips.replaceChildren(...Array.from({ length: n }, (_, i) => h('button', { type: 'button', onclick: () => select(i) }, String(i + 1))), h('button.more1', { type: 'button', title: 'Add a view of the crystal', 'aria-label': 'Add a view of the crystal', onclick: () => app.addView() }, '+'), h('button.more1.wide', { type: 'button', title: 'Add a chart: PDF, SVG, PNG or JPG', 'aria-label': 'Add a chart', onclick: () => app.chooseChart() }, '+ Chart'));
    const list = shown(D());
    [...chips.children].forEach((b, i) => { if (i >= n) return; const chart = list[i].kind === 'chart'; b.setAttribute('aria-pressed', i === ui.sel); b.classList.toggle('chart', chart); b.setAttribute('aria-label', `View ${i + 1}${chart ? ', a chart' : ''}`); });
    modes.querySelectorAll('button')[2].hidden = !D().page.fit.on;
    if (ui.show === 'text' && !D().page.fit.on) ui.show = 'page';
    dirs.hidden = list[ui.sel]?.kind === 'chart'; ruler.hidden = dirs.hidden;
  });

  /* the controls */
  const TABS = [['crystal', () => 'Crystal'], ['look', () => 'Atoms and bonds'], ['view', () => `View ${ui.sel + 1}`], ['page', () => 'Page']], MAKE = { crystal: crystalPanel, look: lookPanel, view: viewPanel, page: pagePanel }, made = {};
  const body = h('div.pbody', { id: 'controls', role: 'tabpanel' }), tabs = h('div.tabs', { role: 'tablist' }, TABS.map(([k]) => h('button', { type: 'button', role: 'tab', 'data-tab': k, 'aria-controls': 'controls', onclick: () => open(k, true) })));
  bar.bind(() => [...tabs.children].forEach((b, i) => { b.textContent = TABS[i][1](); b.setAttribute('aria-selected', b.dataset.tab === ui.tab); }));
  const narrow = matchMedia('(max-width: 979px)');
  const open = (k, scroll) => { ui.tab = k; remember('tab', k); made[k] ??= MAKE[k](app); app.panel = made[k].p; body.replaceChildren(made[k].el); app.panel.sync(); bar.sync(); body.scrollTop = 0; if (scroll && narrow.matches) scrollTo({ top: paper.offsetTop, behavior: 'smooth' }); };
  app.open = open;

  const drop = h('div.drop', { hidden: true }, h('p', 'Drop the file to open it'));
  app.el = h('div.studio', h('section.desk', { 'aria-label': 'Figure' },
    h('div.deskbar', h('div.names', name, sub), h('div.row.acts', undo, redo, quick)),
    h('div.viewbar', modes, chips, dirs), paper, h('div.under', info, ruler)), h('section.panel', { 'aria-label': 'Settings' }, tabs, body), drop);

  /* choosing and refreshing */
  let hinted = '';
  const refresh = () => {
    bar.sync(); app.panel?.sync(); app.stage.redraw();
    const now = shown(D())[ui.sel]?.kind;              // the line below the page says what the hand can do
    if (now !== hinted) { hinted = now; if (now === 'chart') { ui.measuring = false; ui.picks = []; ui.mark = null; } tell(); }
  };
  const select = i => { if (i === ui.sel) return; ui.sel = i; ui.picks = []; ui.mark = null; tell(); refresh(); };
  app.refresh = refresh;
  app.mark = a => { ui.mark = a; app.stage.redraw(); };
  store.on(() => {
    ui.sel = Math.min(ui.sel, shown(D()).length - 1);
    if (app.last !== D().crystal) { app.last = D().crystal; ui.picks = []; ui.mark = null; app.findGroup(); tell(); }
    refresh(); keep();
  });

  /* remember the figure in this browser */
  let timer;
  const stored = new Set();
  const write = () => {
    clearTimeout(timer); timer = 0;
    const d = D(), files = filesOf(d, true);
    for (const [k, f] of Object.entries(files)) if (f.data && !stored.has(k)) { stored.add(k); keepChart(k, f); }
    try { localStorage.setItem(KEY, JSON.stringify({ ...d, files: Object.fromEntries(Object.entries(files).map(([k, { name, type }]) => [k, { name, type }])) })); } catch { /* full or off */ }
  };
  const keep = () => { clearTimeout(timer); timer = setTimeout(write, 500); };
  addEventListener('pagehide', () => { if (timer) write(); });

  /* symmetry, a moment after the crystal has changed */
  let wait;
  app.findGroup = (tol, now) => {
    if (tol) app.tol = tol;
    clearTimeout(wait);
    wait = setTimeout(async () => {
      const crystal = D().crystal;
      if (isMolecule(crystal)) app.sym = { crystal, error: 'This is a molecule. Nothing repeats, so it has no space group.' };
      else if (crystal.atoms.length > 1500 && !tol && !now) app.sym = { crystal, error: 'Not looked for, because there are more than 1500 atoms.', skipped: true };
      else try { app.sym = { crystal, result: await findSymmetry(crystal, app.tol ?? .01) }; } catch (e) { app.sym = { crystal, error: e instanceof WebAssembly.CompileError || /fetch|import|wasm/i.test(String(e?.message)) ? 'The program that finds symmetry did not load here.' : 'No symmetry found. Two atoms may be too close to each other.' }; }
      if (crystal === D().crystal) { bar.sync(); app.panel?.sync(); }
    }, 250);
  };

  /* what was tapped */
  const touch = matchMedia('(pointer: coarse)').matches;
  const act = (t, f) => h('button.btn.quiet', { type: 'button', onclick: f }, t);
  const tell = (...nodes) => info.replaceChildren(...(nodes.length ? nodes : [h('p', shown(D())[ui.sel]?.kind === 'chart' ? (touch ? 'Drag to move the chart, pinch to change its size.' : 'Drag to move the chart, scroll to change its size.') : ui.measuring ? 'Tap two atoms for a distance, and a third for an angle.' : touch ? 'Drag to turn, pinch to zoom. Tap an atom.' : 'Drag to turn, scroll to zoom, shift and drag to move. Click an atom to see its neighbours.')]));
  const html = t => h('p', { html: t }), label = a => D().crystal.atoms[a.i].el + (a.i + 1);
  const pick = atom => {
    if (ui.measuring) {
      if (!atom) ui.picks = []; else if (ui.picks.length > 2) ui.picks = [atom]; else ui.picks = [...ui.picks, atom];
      const m = ui.picks.length > 1 && measure(D().crystal, ui.picks);
      if (m) tell(html(`${ui.picks.map(label).join('–')}: <b>${m.text}</b>`), act('Keep in the figure', () => { const v = app.stage.view; app.stage.edit({ marks: [...v.marks, mark(ui.picks)] }); ui.picks = []; tell(); refresh(); }), act('Clear', () => { ui.picks = []; tell(); refresh(); }));
      else if (ui.picks.length) tell(html(`<b>${label(ui.picks[0])}</b> and …`)); else tell();
      return app.stage.redraw();
    }
    ui.mark = atom;
    app.stage.redraw();
    if (!atom) return tell();
    const cr = D().crystal, a = cr.atoms[atom.i], near = surroundings(cr, atom.i, D().look.bonds), mix = a.mix ? ` (${a.mix.map(([e, s]) => `${show(s * 100, 1)} % ${e}`).join(', ')})` : a.occ < 1 ? ` (${show(a.occ * 100, 1)} % filled)` : '';
    tell(html(`<b>${label(atom)}</b>${mix} at (${a.f.map(x => asRatio(x, 1e-6) ?? show(x, 4)).join(', ')}). ${near.length ? near.map(([e, d, n]) => `${n} ${e} at ${d.toFixed(3)} Å`).join(', ') + '.' : 'No bonds.'}`),
      act('Hide here', () => { const v = app.stage.view; app.stage.edit({ hide: [...v.hide, atomKey(atom.i, atom.n)] }); ui.mark = null; tell(); }),
      act('Edit', () => { remember('open-atoms', true); app.open('crystal'); app.chooseAtom?.(atom.i); app.panel.sync(); const d = body.querySelector('details.part table.atoms')?.closest('details.part'); if (d) d.open = true; requestAnimationFrame(() => { const i = body.querySelector(`input[aria-label="Element of atom ${atom.i + 1}"]`); i?.scrollIntoView({ block: 'center' }); i?.focus({ preventScroll: true }); }); }));
  };
  app.stage = new Stage(store, paper, ui, { select, pick, chart: i => app.chooseChart(i), drawn: () => {
    // some numbers in the controls are only known once the page has been drawn
    const v = app.stage?.page?.views[ui.sel], key = v && [v.id, v.place.s, v.place.f, v.area.w, v.area.h, v.empty].join();
    if (key !== app.placed) { app.placed = key; app.panel?.sync(); }
  } });
  tell();

  /* opening */
  const fail = e => { console.error(e); tell(h('p.bad', String(e?.message ?? e)), act('Close', () => tell())); };
  const useList = (r, file, index) => {
    app.loaded = { ...r, file, index };
    const x = r.list[index];
    ui.sel = Math.min(ui.sel, 3);
    store.set(newDoc({ ...x, file, format: r.format }, D()));
    if (app.panel) app.panel.sync();
  };
  const use = d => { loadFamily(d.page.family).then(() => { ui.sel = 0; app.loaded = null; store.set(d); }).catch(fail); };
  app.openText = async (text, file) => {
    try {
      const r = await readStructure(text, file);
      // of a relaxation the last step matters most
      useList(r, file, r.format === 'cif' ? 0 : r.list.length - 1);
      if (narrow.matches) scrollTo({ top: 0 });
    } catch (e) { if (e.message === 'project') try { use(restore(text)); } catch (x) { fail(x); } else fail(e); }
  };
  app.openFile = async f => {
    try {
      const b = new Uint8Array(await f.arrayBuffer());
      const kind = kindOf(b);
      if (kind || /\.(pdf|png|svgz?|jpe?g|webp|gif|bmp|avif|eps|tiff?|emf)$/i.test(f.name)) {
        // a figure from here opens again, everything else is a chart
        const note = ['pdf', 'png', 'svg'].includes(kind) ? await (await import('./pdf.js')).findNote(b) : null;
        return note ? use(restore(note)) : await app.takeChart(f.name, b);
      }
      if (b.length > 40e6) throw new Error('This file is larger than 40 MB. Save only the structure from the program it comes from.');
      let text; try { text = new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { text = new TextDecoder('latin1').decode(b); }
      await app.openText(text, f.name);
    } catch (e) { fail(e); }
  };
  app.newCrystal = () => {
    app.loaded = null;
    store.set(newDoc({ crystal: { name: 'New crystal', cell: cellFrom(4, 4, 4, 90, 90, 90), pbc: [true, true, true], atoms: [{ el: 'C', f: [0, 0, 0] }] }, notes: ['One atom to begin with. Set the cell, then its atoms below, and copy them with the symmetry if there is one.'] }, D()));
  };
  app.openExample = async id => { try { await app.openText(await exampleFile(id), id + '.cif'); } catch (e) { fail(e); } };
  app.useStep = i => { if (app.loaded?.list[i]) useList(app.loaded, app.loaded.file, i); };
  let over = 0;
  addEventListener('dragenter', e => { if (e.dataTransfer?.types.includes('Files')) { over++; drop.hidden = false; } });
  addEventListener('dragleave', () => { if (--over <= 0) { over = 0; drop.hidden = true; } });
  addEventListener('dragover', e => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); });
  addEventListener('drop', async e => { over = 0; drop.hidden = true; const list = [...e.dataTransfer?.files ?? []]; if (list.length) { e.preventDefault(); location.hash = '#studio'; for (const f of list) await app.openFile(f); } });
  const typing = e => e.target instanceof Element && e.target.closest('input, textarea, select');
  addEventListener('paste', e => {
    if (!app.el.isConnected || typing(e)) return;
    const f = e.clipboardData.files[0], t = e.clipboardData.getData('text');
    if (f) app.openFile(f); else if (t.trim().length > 20) app.openText(t, 'pasted');
  });
  addEventListener('keydown', e => {
    if (!app.el.isConnected || !(e.ctrlKey || e.metaKey) || e.altKey) return;
    const k = e.key.toLowerCase();
    if (typing(e) && e.target.type !== 'range' && e.target.type !== 'checkbox') return;
    if (k === 'z') { if (e.shiftKey) store.redo(); else store.undo(); e.preventDefault(); } else if (k === 'y') { store.redo(); e.preventDefault(); } else if (k === 's') { app.saveFigure(true); e.preventDefault(); }
  });

  /* views */
  const ones = n => Array.from({ length: n }, () => 1);
  /** A grid with n places, as square as the paper allows */
  const fits = (page, views) => page.layout !== 'grid' || slots({ page, views }).length >= views.length, area = views => views.reduce((s, v) => s + v.span[0] * v.span[1], 0);
  const roomFor = (page, views) => { let p = page; for (let n = area(views); !fits(p, views); n++) p = gridFor(n, page); return p; };
  const gridFor = (n, p) => { const c = n < 4 ? n : Math.ceil(Math.sqrt(n)), r = Math.ceil(n / c), [rows, cols] = p.h > p.w ? [c, r] : [r, c]; return { ...p, rows, cols, widths: ones(cols), heights: ones(rows) }; };
  app.addView = () => {
    const d = D(), list = shown(d), v = list[ui.sel], n = list.length + 1;
    if (n > 24) return;
    const like = v.kind === 'chart' ? list.findLast(x => x.kind !== 'chart') ?? { ...v, zoom: 1, pan: [0, 0], caption: '' } : v;
    const copy = newView({ ...like, id: undefined, kind: 'crystal', marks: [], move: {}, span: [1, 1], legend: { ...like.legend, on: false }, dims: { ...like.dims, on: false }, layers: { ...like.layers, on: false }, box: v.box && { ...v.box, x: v.box.x + 8, y: v.box.y + 8 } });
    add(copy);
  };
  /** A new view behind those on the page. Views that had no place in the grid stay behind the new one. */
  const add = (v, files = D().files) => { const d = D(), list = shown(d), views = [...list, v]; ui.sel = list.length; store.set({ ...d, files, views: [...views, ...d.views.slice(list.length)], page: roomFor(d.page, views) }); };

  /* charts */
  const chooser = h('input', { type: 'file', hidden: true, multiple: true, accept: '.pdf,.svg,.svgz,.png,.jpg,.jpeg,.webp,.gif,.bmp,.avif', onchange: async () => { const l = [...chooser.files], into = chooser.into; chooser.value = ''; for (const [i, f] of l.entries()) try { await app.takeChart(f.name, new Uint8Array(await f.arrayBuffer()), i ? -1 : into); } catch (e) { fail(e); } } });
  app.el.append(chooser);
  /** into: number of the view that shall show the chart, otherwise it gets a view of its own */
  app.chooseChart = (into = -1) => { chooser.into = into; chooser.click(); };
  app.takeChart = async (name, bytes, into = -1) => {
    tell(h('p', `Reading ${name} …`));
    try {
      const file = await takeFile(name, bytes), d = D(), same = Object.entries(d.files).find(([, f]) => f.name === name && f.data === file.data)?.[0], id = same ?? `c${Date.now().toString(36)}${Object.keys(d.files).length}`, list = shown(d);
      // a place that waits for a chart comes first
      const i = list[into] ? into : list[ui.sel]?.kind === 'chart' && !list[ui.sel].chart.file ? ui.sel : list.findIndex(v => v.kind === 'chart' && !v.chart.file), files = same ? d.files : { ...d.files, [id]: file };
      if (i >= 0) { const v = list[i]; ui.sel = i; store.set(put({ ...d, files }, ['views', i], { ...v, kind: 'chart', chart: { ...v.chart, file: id, page: 1 }, ...(v.kind === 'chart' ? {} : { caption: '' }), zoom: 1, pan: [0, 0] })); } else {
        const last = list.at(-1), v = newView({ kind: 'chart', chart: { file: id }, box: d.page.layout === 'free' ? { x: d.page.margin, y: d.page.margin, w: Math.min(80, d.page.w / 2), h: Math.min(60, d.page.h / 2) } : null, up: last.up, range: last.range, finish: last.finish });
        add(v, files);
      }
      app.open('view'); tell();
    } catch (e) { fail(e); }
  };
  app.removeView = () => {
    const d = D(), p = d.page, n = shown(d).length - 1, views = d.views.filter((v, i) => i !== ui.sel), m = area(views);
    if (n < 1) return;
    ui.sel = Math.min(ui.sel, n - 1);
    // close the gap when a whole row or column would stay empty
    const less = p.layout === 'grid' && views.length === n && (m <= (p.rows - 1) * p.cols || m <= p.rows * (p.cols - 1)) ? gridFor(m, p) : p;
    store.set({ ...d, views, page: fits(less, views) ? less : p });
  };
  /** Earlier or later in the row of views */
  app.moveView = by => {
    const d = D(), i = ui.sel, k = i + by, views = [...d.views];
    if (k < 0 || k >= shown(d).length) return;
    [views[i], views[k]] = [views[k], views[i]]; ui.sel = k;
    store.set({ ...d, views });
  };
  /** How many places of the grid the chosen view takes: k is 0 for columns, 1 for rows. The grid gets more rows when the others need them. */
  app.span = (k, n) => {
    const d = D(), many = shown(d).length, views = d.views.map((v, i) => i === ui.sel ? { ...v, span: v.span.map((x, q) => q === k ? n : x) } : v), list = views.slice(0, many);
    let page = d.page;
    while (page.rows < 12 && !fits(page, list)) page = { ...page, rows: page.rows + 1, heights: [...page.heights, 1] };
    store.set({ ...d, views, page }, 'span');
  };
  app.setFamily = k => loadFamily(k).then(() => store.put(['page', 'family'], k)).catch(fail);

  /* saving */
  const slim = d => ({ ...d, origin: { crystal: d.crystal, notes: [], ref: d.origin.ref ?? '' } });
  app.saveFigure = async quickly => {
    const d = D(), o = d.out, one = o.what === 'view', note = o.keep ? save(slim(d)) : '', title = toPlain(d.page.title) || o.name;
    const file = `${fileName(o.name)}${one ? '-' + letterOf('a', ui.sel) : ''}.${o.format}`, b = quickly ? quick : null;
    const speak = t => { if (app.saveNote) app.saveNote.textContent = t; if (quickly && t) tell(h('p', t)); };
    try {
      if (b) b.disabled = true;
      await loadCharts(shown(d).filter(v => v.kind === 'chart' && d.files[v.chart.file]?.data).map(v => [d.files[v.chart.file], v.chart.page]));
      const page = { ...drawPage(one ? onlyView(d, ui.sel) : d), family: d.page.family };
      await prepare(page.items, o.format, o.dpi);
      let data, type;
      if (o.format === 'pdf') { data = await (await import('./pdf.js')).toPdf(page, { curves: o.curves, clear: o.clear, title, note }); type = 'application/pdf'; } else if (o.format === 'svg') { data = (await import('./svg.js')).toSvg(page, { curves: o.curves, clear: o.clear, title, note }); type = 'image/svg+xml'; } else { data = await (await import('./canvas.js')).toPng(page, o.dpi, { clear: o.clear, note }); type = 'image/png'; }
      const problem = await saveFile(file, data, type);
      speak(problem || `Saved as ${file}.`);
    } catch (e) { console.error(e); speak(e.message); } finally { if (b) b.disabled = false; }
  };
  app.saveProject = async () => { const file = `${fileName(D().out.name)}.json`, problem = await saveFile(file, save(D()), 'application/json'); if (app.saveNote) app.saveNote.textContent = problem || `Saved as ${file}. Open it here to go on.`; };
  app.copyLink = async b => {
    if (Object.keys(filesOf(D())).length) return flash(b, 'Charts are too large for a link');
    const s = await toLink(JSON.stringify({ ...D(), origin: undefined, files: undefined }));
    if (s.length > 14000) return flash(b, 'Too large for a link');
    flash(b, await copyText(`${home()}#fig=${s}`) ? 'Link copied' : 'Copying is blocked here');
  };

  app.last = doc.crystal;
  open(MAKE[recall('tab', 'view')] ? recall('tab', 'view') : 'view');
  app.findGroup();
  addEventListener('hashchange', async () => { const m = /^#fig=(.+)$/.exec(location.hash); if (m) { history.replaceState(null, '', location.pathname + '#studio'); try { use(restore(await fromLink(m[1]))); } catch { fail(new Error('This link is not complete.')); } } });
}
