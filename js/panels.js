// SPDX-License-Identifier: GPL-3.0-or-later
// The controls beside the page: the crystal, its atoms and bonds, the chosen view, and the page.
import { h, Panel, num, slide, check, seg, pick, line, part, flash } from './ui.js';
import { cellParams, readNumber, show, asRatio, vm, norm, cross, inverse, clamp, direction, planeNormal } from './vec.js';
import { PAGES, KINDS, BASES, LETTERS, JOURNALS, pageName, marginsFor, measures, readLength, latexCode } from './document.js';
import { chartOf } from './charts.js';
import { ELEMENTS, SYMBOLS } from './elements.js';
import { elementsOf, formulaText, density, volume, goesOn, isMolecule, emptyAlong, supercell, MOST, wrapAtoms, shiftAtoms, reshape, withCell, moveTogether, addVacuum, applyOps, shells, guessBonds, describe, loose, neighbours, cutoffOf, layerSteps } from './crystal.js';
import { WRITERS } from './formats.js';
import { findGroup, settings, operationsOf, parseOps, formatOp } from './symmetry.js';
import { centresOf, anglesFor, camera, layerPlan, markKey, measure } from './scene.js';
import { PAPER, shown, slots, places, letterOf, modelOf } from './page.js';
import { SETUPS, PALETTES, setUp, direct, captionFor, put, withCrystal, paint, sizeTo, fitTo, fileName, view as newView } from './state.js';
import { FAMILIES, loadFamily } from './font.js';
import { toHtml, parseRich, PT } from './text.js';
import { ballStops, FOCUS } from './shade.js';
import { EXAMPLES } from './examples.js';
import { saveFile, copyText, inClaude } from './files.js';
import { home } from './site.js';

/** Buttons for the directions: a, b, c, a*, b*, c* of a crystal, x, y, z of a molecule, and a tilted view */
export function axisButtons(tag, p, app, cls = '') {
  const cr = () => app.store.doc.crystal, list = ['a', 'b', 'c', 'a*', 'b*', 'c*', '3d'].map(d => h('button', { type: 'button', className: cls, onclick: () => app.stage.look(direct(cr(), d, app.stage.view.up)) }));
  p.bind(() => { const mol = isMolecule(cr()); list.forEach((b, k) => { const n = mol ? 'xyz'[k] : 'abc'[k % 3], star = k > 2 && k < 6 ? '*' : ''; b.hidden = mol && !!star; b.innerHTML = k === 6 ? 'Tilted' : `<i>${n}</i>${star}`; b.title = k === 6 ? 'A view from the side and a little above' : `The ${n}${star} axis points at the reader`; }); });
  return h(tag, { role: 'group', 'aria-label': 'Axis that points at the reader' }, list);
}
const btn = (text, onclick, cls = 'quiet', props = {}) => h('button.btn' + (cls ? '.' + cls : ''), { type: 'button', html: text, onclick, ...props });
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
/** A small ball in the colour of an element */
export const ball = (c, shade = 'shiny') => { const s = ballStops(c, shade), [x, y] = FOCUS[shade]; return `background: radial-gradient(circle at ${50 + 50 * x}% ${50 + 50 * y}%, ${s.map(([t, q]) => `${q} ${Math.round(t * 100)}%`).join(', ')})`; };

/* ================================================================ crystal */

export function crystalPanel(app) {
  const { store } = app, p = new Panel(), D = () => store.doc, C = () => D().crystal;
  const change = (cr, key, opt) => store.set(withCrystal(D(), cr, opt), key);
  const say = h('p.fb.no', { hidden: true, role: 'alert' });
  const attempt = f => { try { f(); say.hidden = true; } catch (e) { say.textContent = e.message; say.hidden = false; } };

  /* file */
  const file = h('input', { type: 'file', hidden: true, onchange: () => { if (file.files[0]) app.openFile(file.files[0]); file.value = ''; } });
  const ex = h('select', { 'aria-label': 'Examples', onchange: () => { if (ex.value) app.openExample(ex.value); ex.value = ''; } }, h('option', { value: '' }, 'Examples'), EXAMPLES.map(([id, name]) => h('option', { value: id }, name)));
  const steps = h('select', { 'aria-label': 'Structure in this file', onchange: () => app.useStep(+steps.value) }), many = h('div.row1', h('span.lab', 'In this file'), steps);
  const facts = h('div.facts'), notes = h('div.notes');
  p.bind(() => {
    many.hidden = !(app.loaded?.list.length > 1);
    if (!many.hidden && steps.dataset.of !== app.loaded.file) { steps.replaceChildren(...app.loaded.list.map((x, i) => h('option', { value: i }, x.title))); steps.dataset.of = app.loaded.file; }
    if (!many.hidden) steps.value = app.loaded.index;
  });
  let seen = [];
  p.bind(() => {
    const cr = C(), o = D().origin, bonds = D().look.bonds;
    if (seen[0] === cr && seen[1] === app.sym && seen[2] === bonds) return;
    seen = [cr, app.sym, bonds];
    const s = app.sym?.crystal === cr ? app.sym : null;
    const group = isMolecule(cr) ? 'none, this is a molecule' : s?.result ? `${toHtml(s.result.name)}, no. ${s.result.number}` : s?.error ? s.error : cr.atoms.length > 1500 ? 'too many atoms to look by itself' : 'looking …';
    // a volume and a density only mean something when the cell is full
    const none = emptyAlong(cr), k = none.indexOf(true), len = cellParams(cr.cell), area = norm(cross(cr.cell[(k + 1) % 3], cr.cell[(k + 2) % 3]));
    const more = isMolecule(cr) ? [['Mass', `${show(cr.atoms.reduce((t, a) => t + ELEMENTS[a.el].mass, 0), 2)} g/mol`]] : k < 0 ? [['Volume', `${show(volume(cr), 2)} Å³`], ['Density', `${show(density(cr), 2)} g/cm³`]]
      : none.filter(Boolean).length === 1 ? [['Area', `${show(area, 3)} Å²`], ['Empty space', `along ${'abc'[k]}, the cell is ${show(len[k], 2)} Å high`]] : [];
    const layers = layerSteps(cr, bonds).map(q => `gap ${q.gap.toFixed(2)} Å, middle to middle ${q.mid.toFixed(2)} Å`);
    facts.innerHTML = `<dl>${[['Atoms', cr.atoms.length], ...more, ['Space group', group], ...(layers.length ? [['Layers', layers.join('; ')]] : [])].map(([t, x]) => `<div><dt>${t}</dt><dd>${x}</dd></div>`).join('')}</dl>`;
    const list = [o.ref ? `From ${o.ref}.` : '', ...(cr === o.crystal ? o.notes ?? [] : [])].filter(Boolean);
    notes.replaceChildren(...list.map(t => h('p.small.mut', t)));
  });

  /* cell */
  let lock = true, along = true;
  const P = () => cellParams(C().cell), eq = (a, b, e = 1e-4) => Math.abs(a - b) < e, fixed = k => k > 2 && lock && (eq(P()[k], 90, 1e-3) || eq(P()[k], 120, 1e-3) || eq(P()[k], 60, 1e-3));
  const setCell = (k, x) => {
    const a = P(), q = [...a];
    if (fixed(k)) return;
    q[k] = x;
    if (lock) for (const j of k < 3 ? [0, 1, 2] : [3, 4, 5]) if (eq(a[j], a[k])) q[j] = x;
    change(reshape(C(), q, along), 'cell' + k);
  };
  const cellFields = ['\\i{a}', '\\i{b}', '\\i{c}', 'α', 'β', 'γ'].map((n, k) => num(p, toHtml(n), { get: () => P()[k], set: x => setCell(k, x), min: k < 3 ? .5 : 5, max: k < 3 ? 2000 : 175, step: k < 3 ? .01 : 1, digits: k < 3 ? 4 : 3, unit: k < 3 ? 'Å' : '°' }));
  p.bind(() => cellFields.forEach((f, k) => { const i = f.querySelector('input'); i.disabled = fixed(k); f.title = i.disabled ? 'Kept, so that the lattice stays what it is. Switch off the first box below to change it.' : ''; }));
  const vec = [0, 1, 2].map(i => [0, 1, 2].map(k => h('input', { type: 'text', 'aria-label': `${'abc'[i]}, ${'xyz'[k]}` })));
  p.bind(() => vec.forEach((r, i) => r.forEach((e, k) => { if (document.activeElement !== e) e.value = show(C().cell[i][k], 5); })));
  const vectors = h('details.sub', h('summary', 'Cell vectors in Å'), h('div.grid3', h('span'), ['x', 'y', 'z'].map(t => h('i.mid', t)), vec.map((r, i) => [h('i', 'abc'[i]), ...r])),
    btn('Use these vectors', () => attempt(() => { const m = vec.map(r => r.map(e => readNumber(e.value))); if (m.flat().some(Number.isNaN)) throw new Error('One of the nine fields holds no number.'); change(withCell(C(), m, along)); })));

  const goes = ['a', 'b', 'c'].map((t, k) => h('button.chip', { type: 'button', html: `<i>${t}</i>`, onclick: () => change({ ...C(), pbc: [0, 1, 2].map(i => i === k ? !goesOn(C(), i) : goesOn(C(), i)) }, null, { same: false }) }));
  p.bind(() => goes.forEach((b, k) => b.setAttribute('aria-pressed', goesOn(C(), k))));

  /* larger cell */
  const n = [3, 3, 1], many3 = ['a', 'b', 'c'].map((t, k) => num(p, `<i>${t}</i>`, { get: () => n[k], set: x => { n[k] = Math.round(x); p.sync(); }, min: 1, max: 60, step: 1, digits: 0 }));
  const make = btn('', () => attempt(() => change(supercell(C(), [[n[0], 0, 0], [0, n[1], 0], [0, 0, n[2]]]), null, { same: false })));
  p.bind(() => { const all = C().atoms.length * n[0] * n[1] * n[2]; make.disabled = all > MOST; make.textContent = `${n.join(' × ')}, ${plural(all, 'atom')}`.replace(/^/, all > MOST ? 'Too large: ' : 'Make '); });
  const M = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], mat = M.map((r, i) => r.map((x, k) => h('input', { type: 'text', inputmode: 'text', value: x, 'aria-label': `new ${'abc'[i]}, times ${'abc'[k]}` })));
  const fill = m => m.forEach((r, i) => r.forEach((x, k) => { mat[i][k].value = x; }));
  const hex = h('div.row', btn('Rectangular', () => fill([[1, 0, 0], [1, 2, 0], [0, 0, 1]])), btn('√3 × √3', () => fill([[2, 1, 0], [-1, 1, 0], [0, 0, 1]])), btn('√13 × √13', () => fill([[4, 1, 0], [-1, 3, 0], [0, 0, 1]])));
  p.bind(() => { const q = P(); hex.hidden = !(eq(q[0], q[1], 1e-3) && eq(q[5], 120, 1e-2)); });
  const other = h('details.sub', h('summary', 'Another shape'), h('p.small.mut', 'Each row is a new vector, counted in the old ones.'), h('div.grid3', h('span'), ['a', 'b', 'c'].map(t => h('i.mid', t)), mat.map((r, i) => [h('i', `new ${'abc'[i]}`), ...r])), hex,
    btn('Make this cell', () => attempt(() => { const m = mat.map(r => r.map(e => readNumber(e.value))); change(supercell(C(), m), null, { same: false }); })));

  return { p, el: h('div', file,
    h('div.row', btn('Open a file', () => file.click(), ''), ex, btn('New', () => app.newCrystal(), 'quiet', { title: 'Start with one atom in a cube' })), h('p.small.mut', 'Or drop a file on the page. CIF, POSCAR, XYZ, XSF, PDB, cube, the text output of GPAW, figures saved here, and charts as PDF, SVG, PNG or JPG.'),
    many, facts, notes, say,
    part('Cell', 'cell', true, h('div.six', cellFields), check(p, 'Keep equal lengths equal, and 90° and 120°', { get: () => lock, set: x => { lock = x; p.sync(); } }), check(p, 'Move the atoms along with the cell', { get: () => along, set: x => { along = x; } }), h('div.row1', h('span.lab', 'The crystal goes on along'), h('div.chips1', { role: 'group', 'aria-label': 'The crystal goes on along' }, goes)), vectors),
    part('Larger cell', 'super', false, h('p.small.mut', 'This changes the crystal. To show more cells and leave it as it is, use “Shown part” of a view.'), h('div.three', many3), make, other),
    part('Symmetry', 'sym', false, symmetryPart(app, p, change, attempt)),
    part('Atoms', 'atoms', false, atomsPart(app, p, change, attempt)),
    part('Save the crystal', 'savecr', false, saveCrystal(app, p, change))) };
}

function symmetryPart(app, p, change, attempt) {
  const { store } = app, C = () => store.doc.crystal, out = h('div.stack');
  let ops = [], tol = .01;
  const area = h('textarea.ops', { rows: 5, spellcheck: false, 'aria-label': 'Symmetry operations', placeholder: 'x, y, z\n-x, -y, z+1/2' });
  const put1 = list => { area.value = list.map(formatOp).join('\n'); };
  const found = () => app.sym?.crystal === C() ? app.sym.result : null;
  const head = h('div'), cells = h('div.row', btn('Conventional cell', () => { if (found()) change({ ...C(), ...found().conventional, name: C().name }, null, { same: false }); }), btn('Primitive cell', () => { if (found()) change({ ...C(), ...found().primitive, name: C().name }, null, { same: false }); }));
  let seen;
  p.bind(() => {
    if (app.sym === seen) return;
    seen = app.sym;
    const s = found();
    head.innerHTML = s ? `<p><b class="big">${toHtml(s.name)}</b> no. ${s.number}, ${s.system.toLowerCase()}, ${s.pearson}</p><p class="small mut">${s.sites.map(x => `${x.el} on ${x.times}${x.letter}`).join(', ')}. ${s.ops.length} operations.</p>` : `<p class="mut">${app.sym?.error ?? 'Looking for the symmetry …'}</p>`;
    cells.hidden = !s;
  });
  const which = h('input', { type: 'text', placeholder: '194 or P6_3/mmc', 'aria-label': 'Space group, number or name' }), set = h('select', { hidden: true, 'aria-label': 'Setting', onchange: async () => put1(await operationsOf(+set.value)) });
  const look = async () => {
    try {
      const g = await findGroup(which.value, C().cell);
      if (!g) throw new Error(which.value.trim() ? `There is no space group “${which.value.trim()}”. Type a number from 1 to 230, or a name such as Fd-3m.` : 'Type the number or the name of a space group first.');
      const all = await settings(g.number);
      set.replaceChildren(...all.map(s => h('option', { value: s.hall }, `${plain(s.full)}${s.setting ? `, setting ${s.setting}` : ''}`)));
      set.value = g.hall; set.hidden = all.length < 2;
      put1(await operationsOf(g.hall));
      attempt(() => {});
    } catch (e) { attempt(() => { throw e; }); }
  };
  which.addEventListener('keydown', e => { if (e.key === 'Enter') look(); });
  const from = h('div.row', btn('From the file', () => put1(store.doc.origin.ops ?? [])), btn('The group found above', () => { if (found()) put1(found().ops); }));
  p.bind(() => { from.children[0].disabled = !(store.doc.origin.ops?.length > 1); from.children[1].disabled = !found(); });
  const apply = btn('Copy the atoms with these operations', () => attempt(() => {
    ops = parseOps(area.value);
    if (!ops.length) throw new Error('There are no operations yet. Fill in a group, or type one operation in each line.');
    const a = C().atoms.length, cr = applyOps(C(), ops);
    change(cr, null, { same: false });
    out.replaceChildren(h('p.fb.yes', `${plural(a, 'atom')} became ${cr.atoms.length}.`));
  }), '');
  const listed = btn('Only the atoms listed in the file', () => { if (store.doc.origin.raw) change(store.doc.origin.raw, null, { same: false }); }), unique = btn('One atom of each kind', () => { const s = found(); if (s) change({ ...C(), atoms: s.sites.map(x => C().atoms[x.atom]) }, null, { same: false }); });
  p.bind(() => { listed.disabled = !store.doc.origin.raw || store.doc.origin.raw.atoms.length === store.doc.origin.crystal.atoms.length; unique.disabled = !found(); });
  return [head, cells, h('div.row1', num(p, 'Atoms may be off by', { get: () => tol, set: x => { tol = x; app.findGroup(tol); }, min: 1e-5, max: 1, step: .01, digits: 5, unit: 'Å' })),
    h('h4', 'Build a crystal from symmetry'), h('p.small.mut', 'Choose a group, or type the operations. Every atom is then copied with all of them.'),
    h('div.row', which, btn('Fill in', look)), set, from, area, apply, out, h('div.row', listed, unique)];
}
const plain = t => parseRich(t).map(r => (r.bar ? '-' : r.level < 0 ? '_' : '') + r.s).join('');

function atomsPart(app, p, change, attempt) {
  const { store } = app, C = () => store.doc.crystal, B = () => store.doc.look.bonds, chosen = new Set(), body = h('tbody'), PAGE = 50;
  let unit = 'f', keep = true, from = 0, seen = null, rows = [];
  const s = () => keep && app.sym?.crystal === C() ? app.sym.result : null;
  const cart = f => vm(f, C().cell), text = (x) => unit === 'f' ? asRatio(x, 1e-7) ?? show(x, 5) : show(x, 4);
  const move = (i, k, x) => {
    const cr = C(), f = [...cr.atoms[i].f];
    if (unit === 'f') f[k] = x; else { const q = cart(f); q[k] = x; f.splice(0, 3, ...vm(q, inverse(cr.cell))); }
    const g = s();
    change(g ? moveTogether(cr, i, f, g.ops) : { ...cr, atoms: cr.atoms.map((a, j) => j === i ? { ...a, f } : a) }, `atom${i}${k}`);
  };
  const rename = (i, el) => change({ ...C(), atoms: C().atoms.map((a, j) => j === i ? { el, f: a.f } : a) });
  const build = () => {
    const cr = C();
    from = clamp(from, 0, Math.max(0, Math.floor((cr.atoms.length - 1) / PAGE) * PAGE));
    rows = cr.atoms.slice(from, from + PAGE).map((a, q) => {
      const i = from + q, r = { i };
      r.box = h('input', { type: 'checkbox', 'aria-label': `Choose atom ${i + 1}`, onchange: () => { if (r.box.checked) chosen.add(i); else chosen.delete(i); p.sync(); } });
      r.el = h('input', { type: 'text', 'aria-label': `Element of atom ${i + 1}`, list: 'elements', autocomplete: 'off', oninput: () => { const e = SYMBOLS.find(x => x.toLowerCase() === r.el.value.trim().toLowerCase()); r.el.setAttribute('aria-invalid', !e); if (e && e !== C().atoms[i]?.el) rename(i, e); }, onblur: () => { r.el.value = C().atoms[i]?.el ?? ''; r.el.removeAttribute('aria-invalid'); } });
      r.xyz = [0, 1, 2].map(k => h('input', { type: 'text', 'aria-label': `${'xyz'[k]} of atom ${i + 1}`, autocomplete: 'off', oninput: () => { const x = readNumber(r.xyz[k].value), ok = !Number.isNaN(x) && Math.abs(x) < 1e4; r.xyz[k].setAttribute('aria-invalid', !ok); if (ok) move(i, k, x); }, onblur: () => { r.xyz[k].removeAttribute('aria-invalid'); sync(true); } }));
      r.nb = h('td.nb');
      r.tr = h('tr', { onfocusin: () => app.mark({ i, n: [0, 0, 0] }) }, h('td', r.box), h('td.no', String(i + 1)), h('td', r.el), r.xyz.map(e => h('td', e)), r.nb);
      return r;
    });
    body.replaceChildren(...rows.map(r => r.tr));
  };
  const sync = force => {
    const cr = C();
    if (rows.length !== Math.min(PAGE, cr.atoms.length - from)) build();
    if (cr !== seen || force) {
      for (const i of [...chosen]) if (i >= cr.atoms.length) chosen.delete(i);
      const nb = near();
      for (const r of rows) {
        const a = cr.atoms[r.i], q = unit === 'f' ? a.f : cart(a.f);
        if (document.activeElement !== r.el) r.el.value = a.el;
        r.xyz.forEach((e, k) => { if (document.activeElement !== e) e.value = text(q[k]); });
        r.nb.textContent = nb[r.i]; r.nb.classList.toggle('zero', !nb[r.i]);
      }
      seen = cr;
    }
    for (const r of rows) r.box.checked = chosen.has(r.i);
  };
  // number of bonds of each atom on this page
  const near = () => { const cr = C(), max = Math.max(0, ...Object.values(B())), out = {}; if (!max) return cr.atoms.map(() => 0); const ids = rows.map(r => r.i); neighbours(cr, max, ids).forEach((l, q) => { out[ids[q]] = l.filter(({ j, d }) => d <= cutoffOf(B(), cr.atoms[ids[q]].el, cr.atoms[j].el)).length; }); return out; };
  let bonds;
  p.bind(() => { if (!body.isConnected && rows.length && C() === seen) return; if (bonds !== B()) { bonds = B(); seen = null; } sync(); });
  const pages = h('div.row'), info = h('span.small.mut');
  p.bind(() => { const n = C().atoms.length; pages.hidden = n <= PAGE; info.textContent = `${from + 1} to ${Math.min(n, from + PAGE)} of ${n}`; });
  pages.append(btn('Earlier', () => { from -= PAGE; build(); seen = null; p.sync(); }), info, btn('Later', () => { from += PAGE; build(); seen = null; p.sync(); }));
  const drop = list => { const del = new Set(list); chosen.clear(); if (del.size >= C().atoms.length) throw new Error('A crystal needs at least one atom.'); change({ ...C(), atoms: C().atoms.filter((a, i) => !del.has(i)) }, null, { same: false }); };
  const del = btn('', () => attempt(() => drop(chosen)));
  p.bind(() => { del.textContent = chosen.size ? `Delete ${plural(chosen.size, 'atom')}` : 'Delete'; del.disabled = !chosen.size; });
  const all = h('input', { type: 'checkbox', 'aria-label': 'Choose all atoms', onchange: () => { chosen.clear(); if (all.checked) C().atoms.forEach((a, i) => chosen.add(i)); p.sync(); } });
  p.bind(() => { all.checked = chosen.size === C().atoms.length; });
  const e1 = h('select', { 'aria-label': 'Element to replace' }), e2 = h('input', { type: 'text', list: 'elements', placeholder: 'Se', 'aria-label': 'New element', autocomplete: 'off' });
  p.bind(() => { const l = elementsOf(C()); if (e1.dataset.of !== l.join()) { e1.dataset.of = l.join(); e1.replaceChildren(...l.map(x => h('option', x))); } });
  const by = [h('input', { type: 'text', value: '0', 'aria-label': 'Shift along a' }), h('input', { type: 'text', value: '0', 'aria-label': 'Shift along b' }), h('input', { type: 'text', value: '0', 'aria-label': 'Shift along c' })];
  const vacuum = h('input', { type: 'text', value: '15', inputmode: 'decimal', 'aria-label': 'Empty space in Å' });
  app.chooseAtom = i => { if (i >= from && i < from + PAGE) return; from = Math.floor(i / PAGE) * PAGE; build(); seen = null; };
  return [h('datalist', { id: 'elements' }, SYMBOLS.map(x => h('option', { value: x }))),
    seg(p, 'Positions', [['f', 'Fractions'], ['c', 'Å']], { get: () => unit, set: x => { unit = x; seen = null; p.sync(); } }),
    check(p, 'Move symmetry copies along', { get: () => keep, set: x => { keep = x; } }),
    h('div.scroll', h('table.atoms', h('thead', h('tr', h('th', all), h('th', 'No.'), h('th', 'Element'), ['x', 'y', 'z'].map(t => h('th', h('i', t))), h('th', 'Bonds'))), body)), pages,
    h('div.row', del, btn('Choose those without bonds', () => { chosen.clear(); loose(C(), B()).forEach(i => chosen.add(i)); p.sync(); }), btn('Add an atom', () => { change({ ...C(), atoms: [...C().atoms, { el: C().atoms.at(-1).el, f: [0, 0, 0] }] }); from = 1e9; build(); seen = null; p.sync(); })),
    h('details.sub', h('summary', 'Change many atoms'),
      h('div.row1', h('span.lab', 'All atoms of'), e1, btn('Delete', () => attempt(() => drop(C().atoms.flatMap((a, i) => a.el === e1.value ? [i] : [])), ''), 'quiet', { 'aria-label': 'Delete all atoms of this element' })),
      h('div.row1', h('span.lab', 'or turn them into'), e2, btn('Change', () => attempt(() => { const to = SYMBOLS.find(x => x.toLowerCase() === e2.value.trim().toLowerCase()); if (!to) throw new Error(e2.value.trim() ? `“${e2.value.trim()}” is no chemical element.` : 'Type the symbol of the new element first, such as Se.'); change({ ...C(), atoms: C().atoms.map(a => a.el === e1.value ? { el: to, f: a.f } : a) }); }))),
      h('div.row1', h('span.lab', 'Move all by'), by, btn('Move', () => attempt(() => { const d = by.map(e => readNumber(e.value)); if (d.some(Number.isNaN)) throw new Error('Type three numbers, as fractions of the cell.'); change(shiftAtoms(C(), d), null, { same: false }); }))),
      h('div.row1', h('span.lab', 'Empty space along c'), vacuum, h('span', 'Å'), btn('Add', () => attempt(() => { const v = readNumber(vacuum.value); if (!(v > 0 && v < 500)) throw new Error('Type a thickness in Å.'); change(addVacuum(C(), v), null, { same: false }); }))),
      h('div.row', btn('Bring all into the cell', () => change(wrapAtoms(C()), null, { same: false }))))];
}

function saveCrystal(app, p, change) {
  const { store } = app, C = () => store.doc.crystal, note = h('p.small.mut', { 'aria-live': 'polite' });
  let kind = 'cif';
  const text = () => WRITERS[kind].write(C());
  const copy = btn('Copy', async () => flash(copy, await copyText(text()) ? 'Copied' : 'Copying is blocked here'));
  return [pick(p, 'Format', Object.entries(WRITERS).map(([k, w]) => [k, w.name]), { get: () => kind, set: x => { kind = x; } }),
    h('div.row', btn('Download', async () => { note.textContent = await saveFile(`${formulaText(C()).replace(/[_{}]/g, '')}.${WRITERS[kind].file}`, text(), 'text/plain'); }), copy), note,
    btn('Back to the crystal as it was opened', () => change(store.doc.origin.crystal, null, { same: false }))];
}

/* ================================================================ atoms and bonds */

export function lookPanel(app) {
  const { store } = app, p = new Panel(), D = () => store.doc, L = () => D().look;
  const setEl = (e, k, v) => store.put(['look', 'elements', e, k], v);
  const list = h('div.elements'), rulers = h('div.rulers'), verdict = h('div.verdict', { 'aria-live': 'polite' });
  let els = '', q = new Panel();
  p.bind(() => {
    const now = elementsOf(D().crystal);
    if (now.join() !== els) {
      els = now.join(); q = new Panel();
      list.replaceChildren(...now.map(e => {
        const E = () => L().elements[e], color = h('input', { type: 'color', 'aria-label': `Colour of ${ELEMENTS[e].name}`, oninput: () => setEl(e, 'color', color.value) }), dot = h('label.dot', { title: 'Change the colour' }, color);
        q.bind(() => { if (E()) { color.value = E().color; dot.style = ball(E().color); } });
        const eye = h('button.mini', { type: 'button', onclick: () => setEl(e, 'hide', !E().hide) });
        q.bind(() => { eye.textContent = E()?.hide ? 'Show' : 'Hide'; eye.setAttribute('aria-pressed', !!E()?.hide); });
        const name = h('input', { type: 'text', placeholder: `${e} in the legend`, 'aria-label': `Name of ${e} in the legend`, title: 'Name in the legend. Mo^{4+} gives Mo⁴⁺', autocomplete: 'off', oninput: () => setEl(e, 'name', name.value) });
        q.bind(() => { if (document.activeElement !== name) name.value = E()?.name ?? ''; });
        return h('div.element', dot, h('b', { title: ELEMENTS[e].name }, e), name, slide(q, 'Size', { get: () => E()?.size ?? 1, set: x => setEl(e, 'size', x), min: .3, max: 2.5, low: .05, high: 10, step: .05, digits: 2 }), eye);
      }));
    } else q.sync();
  });

  /* rulers */
  const MAX = 5;
  const numField = (r, aria, get, set) => { const l = num(r, '', { get, set, min: 0, max: 20, step: .05, digits: 2, aria }); return l.querySelector('input'); };
  let sh = {}, crystal = null, keys = '', r = new Panel();
  p.bind(() => {
    if (D().crystal !== crystal) { crystal = D().crystal; sh = shells(crystal, 6); }
    const now = Object.keys(sh).filter(k => sh[k][0].d < MAX || L().bonds[k] > 0).sort((a, b) => (L().bonds[b] > 0) - (L().bonds[a] > 0) || sh[a][0].d - sh[b][0].d).slice(0, 12), these = [...now].sort().join();
    // the rulers keep their order while one is in use
    if (these !== keys) { keys = these; r = new Panel(); rulers.replaceChildren(...now.map(k => ruler(k, r))); } else r.sync();
  });
  function ruler(key, r) {
    const [a, b] = key.split('-'), S = () => sh[key] ?? [], cut = () => L().bonds[key] ?? 0, set = x => store.put(['look', 'bonds', key], x);
    const ticks = h('div.ticks'), text = h('p.small'), head = h('div.pair1', h('span.dots', h('i.dot'), h('i.dot')), h('b', `${a}–${b}`));
    const input = h('input', { type: 'range', min: 0, max: MAX, step: .01, 'aria-label': `Longest bond between ${a} and ${b}`, oninput: () => set(+input.value) });
    r.bind(() => {
      const c = cut(), in1 = S().filter(s => s.d <= c), next = S().find(s => s.d > c), top = Math.max(...S().map(s => Math.max(s.n, s.m)), 1), fmt = x => show(x, x % 1 ? 1 : 0);
      input.value = c;
      head.querySelectorAll('.dot').forEach((e, i) => { e.style = ball(L().elements[[a, b][i]]?.color ?? '#999999'); });
      ticks.replaceChildren(...S().filter(s => s.d < MAX).map(s => h('i' + (s.d <= c ? '.in' : ''), { style: `left:${s.d / MAX * 100}%;height:${22 + 78 * Math.sqrt(Math.max(s.n, s.m) / top)}%`, title: `${s.d.toFixed(3)} Å` })), h('span.fill', { style: `width:${Math.min(100, c / MAX * 100)}%` }));
      const range = in1.length ? in1.at(-1).d - in1[0].d < .005 ? `${in1[0].d.toFixed(3)} Å` : `${in1[0].d.toFixed(3)} to ${in1.at(-1).d.toFixed(3)} Å` : '';
      const n = in1.reduce((t, s) => t + s.n, 0), m = in1.reduce((t, s) => t + s.m, 0);
      text.innerHTML = (in1.length ? `<b>${range}</b>, ${fmt(n)} around ${a}${a === b ? '' : `, ${fmt(m)} around ${b}`}.` : '<b>No bonds.</b>') + (next ? ` <span class="mut">The next are ${next.d.toFixed(2)} Å apart.</span>` : '');
    });
    return h('div.ruler', { 'data-pair': key }, h('div.rhead', head, h('span.with', numField(r, `Longest bond between ${a} and ${b}, in Å`, cut, set), h('i', 'Å'))), h('div.track', ticks, input), text);
  }
  let vkey = [];
  p.bind(() => {
    if (vkey[0] === D().crystal && vkey[1] === L().bonds) return;
    vkey = [D().crystal, L().bonds];
    const d = describe(D().crystal, L().bonds);
    verdict.className = `verdict${d.ok ? ' ok' : ''}`;
    verdict.innerHTML = `<b>${d.title}</b>${d.text}`;
  });
  let common = 2.5;
  return { p, el: h('div', h('p.small.mut', 'These settings are shared by all views.'),
    part('Atoms', 'look', true, seg(p, 'Colours', Object.entries(PALETTES), { get: () => L().palette, set: x => store.set(put(D(), ['look'], paint(L(), x))) }), list),
    part('Bonds', 'bonds', true, h('p.small.mut', 'Two atoms are joined when they are closer than the limit for their pair. Each line on a ruler is a distance that occurs in the crystal, a tall line one with many neighbours.'), verdict, rulers, h('div.scale', { 'aria-hidden': 'true' }, [0, 1, 2, 3, 4, 5].map(x => h('span', { style: `left:${x / MAX * 100}%` }, x === 5 ? '5 Å' : String(x)))),
      h('div.row1', h('span.lab', 'All pairs up to'), h('span.with', numField(p, 'Longest bond for all pairs, in Å', () => common, x => { common = x; }), h('i', 'Å')), btn('Set', () => store.set(put(D(), ['look', 'bonds'], Object.fromEntries(Object.keys({ ...L().bonds, ...sh }).map(k => [k, common]))))), btn('Suggest', () => store.set(put(D(), ['look', 'bonds'], guessBonds(D().crystal, sh)))))) ) };
}

/* ================================================================ the chosen view */

export function viewPanel(app) {
  const { store, ui, stage } = app, p = new Panel(), D = () => store.doc, V = () => shown(D())[ui.sel] ?? D().views[0];
  const path = (...k) => ['views', D().views.indexOf(V()), ...k], g = (...k) => k.reduce((o, x) => o?.[x], V()), s = (k, x) => store.put(path(...(Array.isArray(k) ? k : [k])), x, `${k}${V().id}`);
  const bindTo = (...k) => ({ get: () => g(...k), set: x => s(k, x) });
  const wrap180 = x => ((x + 180) % 360 + 360) % 360 - 180;

  /* direction */
  const dirs = axisButtons('div.dirs', p, app, 'btn quiet');
  let kind = 'uvw';
  const idx = h('input', { type: 'text', placeholder: '1 1 0', 'aria-label': 'Indices', autocomplete: 'off' }), bad = h('p.fb.no', { hidden: true });
  const go = () => {
    const n = readIndices(idx.value);
    bad.hidden = !!n;
    if (!n) { bad.textContent = 'Type three whole numbers, such as 1 1 0 or 1 -1 2. Hexagonal indices with four numbers work, too.'; return; }
    const v = n.length === 3 ? n : kind === 'uvw' ? [2 * n[0] + n[1], n[0] + 2 * n[1], n[3]] : [n[0], n[1], n[3]];
    stage.look(anglesFor(kind === 'uvw' ? direction(v, D().crystal.cell) : planeNormal(v, D().crystal.cell), V().up));
  };
  idx.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
  const round = x => +x.toFixed(4);

  /* shown part */
  const cells = (...n) => btn(n.join('×'), () => store.set(put(D(), path('range'), n.map(x => x > 2 ? [-1, x - 1] : [0, x]))), 'quiet');
  const lims = ['a', 'b', 'c'].map((t, k) => h('div.lim', h('i', t), num(p, 'from', { get: () => g('range', k, 0), set: x => { if (x <= g('range', k, 1)) s(['range', k, 0], x); }, min: -30, max: 30, step: .5, digits: 3, aria: `from, along ${t}` }), num(p, 'to', { get: () => g('range', k, 1), set: x => { if (x >= g('range', k, 0)) s(['range', k, 1], x); }, min: -30, max: 30, step: .5, digits: 3, aria: `to, along ${t}` })));
  const chips = (key, on, label) => { const box = h('div.chips1'); let els = ''; p.bind(() => { const now = elementsOf(D().crystal); if (now.join() !== els) { els = now.join(); box.replaceChildren(...now.map(e => h('button.chip', { type: 'button', 'data-e': e, onclick: () => { const l = on(); s(key, l.includes(e) ? l.filter(x => x !== e) : [...l, e]); } }, e))); } for (const b of box.children) b.setAttribute('aria-pressed', on().includes(b.dataset.e)); }); return h('div.row1', h('span.lab', { html: label }), box); };
  const hidden = h('div.row1'), unhide = btn('Show them again', () => s('hide', []));
  hidden.append(h('span.lab'), unhide);
  p.bind(() => { hidden.hidden = !g('hide').length; hidden.firstChild.textContent = `${plural(g('hide').length, 'atom')} hidden in this view`; });

  /* pieces in the corners */
  const corner = key => { const b = [['tl', 'top left'], ['tr', 'top right'], ['bl', 'bottom left'], ['br', 'bottom right']].map(([c, t]) => h('button', { type: 'button', title: t, 'aria-label': t, onclick: () => store.set(put(D(), path(key), { ...g(key), corner: c, dx: 0, dy: 0 })) })); p.bind(() => b.forEach((e, i) => e.setAttribute('aria-pressed', g(key, 'corner') === ['tl', 'tr', 'bl', 'br'][i]))); return h('div.corner', { role: 'group', 'aria-label': 'Corner' }, b); };
  const shift = { min: -500, max: 500, step: .5, digits: 1, unit: 'mm' };
  const piece = (key, title, ...more) => {
    const place = key === 'layers' ? null : h('div.placer', corner(key), num(p, 'right', { ...bindTo(key, 'dx'), ...shift }), num(p, 'down', { ...bindTo(key, 'dy'), ...shift })), body = h('div.stack', place, more);
    p.bind(() => { body.hidden = !g(key, 'on'); });
    if (key === 'dims') p.bind(() => { place.hidden = g('dims', 'style') === 'edge'; });
    return h('div.piece', check(p, title, bindTo(key, 'on')), body);
  };

  /* the distance between layers, or why this view cannot show it */
  const steps = h('p.small'), why = h('p.small'), help = btn('', () => help.act()), layers = piece('layers', 'Distance between the layers', steps,
    seg(p, 'Show', [['gap', 'Gap'], ['mid', 'Middle to middle'], ['both', 'Both']], bindTo('layers', 'what')), h('div.row1', seg(p, 'Side', [['l', 'Left'], ['r', 'Right']], bindTo('layers', 'side')), check(p, 'Every gap', bindTo('layers', 'all'))),
    h('div.three', num(p, 'Further out', { ...bindTo('layers', 'dx'), ...shift }), num(p, 'Decimals', { ...bindTo('layers', 'digits'), min: 0, max: 5, step: 1, digits: 0 })), why, help);
  p.bind(() => {
    const d = D(), cr = d.crystal, v = V(), list = layerSteps(cr, d.look.bonds);
    layers.hidden = !list.length;
    if (!list.length) return;
    steps.innerHTML = list.map(q => `Gap <b>${q.gap.toFixed(2)} Å</b>, from the outermost atoms of one layer to those of the next. From middle to middle <b>${q.mid.toFixed(2)} Å</b>.`).join('<br>');
    const cam = camera(v), none = v.layers.on && !layerPlan(cr, d.look, v, modelOf(d, v), cam, { family: d.page.family, text: d.page.text });
    why.hidden = help.hidden = !none;
    if (!none) return;
    const n = v.up, above = Math.abs(n[0] * cam.w[0] + n[1] * cam.w[1] + n[2] * cam.w[2]) > .97, k = [2, 1, 0].find(i => Math.abs(vm([0, 1, 2].map(j => +(j === i)), cr.cell).reduce((t, x, j) => t + x * n[j], 0)) > 1) ?? 2;
    why.textContent = above ? 'From above, one layer hides the other, so nothing is drawn here.' : 'This view shows only one layer.';
    help.textContent = above ? 'Look from the side' : 'Show the next layer, too';
    help.act = above ? () => stage.look(direct(cr, 'abc'[k === 0 ? 1 : 0], n)) : () => s(['range', k], [g('range', k, 0), g('range', k, 1) + 1]);
  });

  // a single layer: its height is the empty space, which is left out unless somebody wants it
  const void_ = check(p, 'Also the empty space along c', bindTo('dims', 'empty'));
  p.bind(() => { const k = isMolecule(D().crystal) ? -1 : emptyAlong(D().crystal).indexOf(true); void_.hidden = k < 0; if (k >= 0) void_.lastChild.innerHTML = `Also the empty space along <i>${'abc'[k]}</i>`; });
  const poly = h('div.stack', chips('centres', () => V().centres ?? centresOf(D().crystal, D().look.bonds), 'Around'), slide(p, 'Strength of the faces', { ...bindTo('alpha'), min: .1, max: 1, step: .05, digits: 2 }));
  p.bind(() => { poly.hidden = g('style') !== 'poly'; });

  /* measured values */
  const atomName = r => (D().crystal.atoms[r.i]?.el ?? '?') + (r.i + 1), moveBy = (key, k) => ({ get: () => g('move')[key]?.[k] ?? 0, set: x => { const q = [...(g('move')[key] ?? [0, 0])]; q[k] = x; stage.place({ name: 'text', key }, q); }, ...shift, step: .25, digits: 2 });
  const marks = h('div.stack');
  let mkey = '', mp = new Panel();
  p.bind(() => {
    const now = V().marks, k = [V().id, ...now.map(m => markKey(m.at))].join('|');
    if (k === mkey) return mp.sync();
    mkey = k; mp = new Panel();
    marks.replaceChildren(...now.map((m, i) => {
      const key = markKey(m.at), M = () => V().marks[i] ?? m, own = (x, y) => ({ get: () => M()[x], set: q => s(['marks', i, x], y ? y(q) : q) }), text = () => measure(D().crystal, M().at, M().digits)?.text ?? '', head = h('summary');
      const color = h('input.colour', { type: 'color', 'aria-label': 'Colour', oninput: () => s(['marks', i, 'color'], color.value) }), words = line(mp, 'Text', { ...own('text'), placeholder: text() });
      mp.bind(() => { head.textContent = `${m.at.map(atomName).join('–')}: ${text()}`; words.querySelector('input').placeholder = text(); color.value = M().color; });
      return h('details.sub', { open: now.length < 3 }, head, h('div.three', words, num(mp, 'Decimals', { get: () => M().digits ?? (m.at.length > 2 ? 1 : 2), set: x => s(['marks', i, 'digits'], x), min: 0, max: 5, step: 1, digits: 0 }), h('label.num', h('span', 'Colour'), color)),
        h('div.three', num(mp, 'right', moveBy(key, 0)), num(mp, 'down', moveBy(key, 1)), h('div.end', btn('Remove', () => { const move = { ...V().move }; delete move[key]; store.set(put(D(), path(), { ...V(), move, marks: V().marks.filter((x, j) => j !== i) })); }))), check(mp, m.at.length > 2 ? 'Lines and arc' : 'Dashed line', own('line')));
    }), h('p.small.mut', now.length ? 'Drag a value on the page to move it.' : 'Press “Measure” below the page and tap two or three atoms, then “Keep in the figure”.'));
  });

  /* everything that was moved by hand */
  const nameOf = key => key === 'caption' ? 'Caption' : key === 'letter' ? letterOf(D().page.letters, ui.sel) || 'Letter' : key.startsWith('edge') ? `Length ${key.slice(5)}` : key.startsWith('gap') ? 'Gap' : key.startsWith('mid') ? 'Middle to middle' : 'Measured value';
  const moved = h('div.stack');
  let ckey = '', cp = new Panel();
  p.bind(() => {
    const now = Object.keys(V().move), k = [V().id, V().kind, ...now].join('|');
    if (k === ckey) return cp.sync();
    ckey = k; cp = new Panel();
    moved.replaceChildren(h('p.small.mut', 'Drag any text on the page: the caption, its letter, measured values, lengths. A double click puts it back.'), ...now.map(key => h('div.moved', h('b', nameOf(key)), num(cp, 'right', moveBy(key, 0)), num(cp, 'down', moveBy(key, 1)), btn('Back', () => stage.place({ name: 'text', key }, [0, 0])))), now.length > 1 ? btn('Put all texts back', () => s('move', {})) : '');
  });

  /* copy to the others */
  const SETS = { all: ['Everything but direction and caption', ['zoom', 'pan', 'scale', 'persp', 'range', 'finish', 'tidy', 'style', 'atomSize', 'bondWidth', 'bondColor', 'shade', 'alpha', 'centres', 'fog', 'labels', 'cell', 'edges', 'axes', 'legend', 'dims', 'compass', 'bar', 'layers']],
    style: ['How atoms and bonds look', ['style', 'atomSize', 'bondWidth', 'bondColor', 'shade', 'alpha', 'centres', 'fog', 'labels']], part: ['The shown part', ['range', 'finish', 'tidy']], frame: ['Cell edges and axes', ['cell', 'edges', 'axes']], pieces: ['Legend, cell size, compass, scale bar', ['legend', 'dims', 'compass', 'bar']], dir: ['The direction', ['elev', 'azim', 'roll', 'up']] };
  let what = 'style';
  // charts have none of these settings
  const others = f => store.set({ ...D(), views: D().views.map(v => v.kind === 'chart' ? v : f(v)) });
  const copy = btn('Copy to the other views', () => { const from = V(), keys = SETS[what][1]; others(v => v === from ? v : { ...v, ...Object.fromEntries(keys.map(k => [k, from[k]])) }); flash(copy, 'Copied'); });
  const head = h('h2'), only = h('p.small.mut');
  p.bind(() => { const n = shown(D()).length; head.textContent = `View ${ui.sel + 1}`; only.textContent = n > 1 ? 'Changes here touch this view only.' : ''; });
  const scaleNow = () => V().scale ?? stage.page?.views[ui.sel]?.place.s ?? 1;
  const change = x => {
    const v = V(), auto = captionFor(D().crystal, v);
    if (x !== v.kind) store.set(put(D(), path(), { ...v, kind: x, zoom: 1, pan: [0, 0], caption: x === 'chart' ? (v.caption === auto ? '' : v.caption) : v.caption || (shown(D()).some(w => w !== v && w.caption) ? auto : '') }));
  };

  const crystal = h('div', part('Direction', 'dir', true, h('p.small.mut', 'Drag the crystal, or choose the axis that points at the reader.'), dirs,
      h('div.row1', h('div.seg', [['uvw', 'Direction [uvw]'], ['hkl', 'Plane (hkl)']].map(([k, t]) => { const b = h('button', { type: 'button', onclick: () => { kind = k; p.sync(); } }, t); p.bind(() => b.setAttribute('aria-pressed', kind === k)); return b; })), idx, btn('Look', go)), bad,
      slide(p, 'Up and down', { get: () => round(g('elev')), set: x => s('elev', x), min: -90, max: 90, low: -360, high: 360, step: 1, digits: 1, unit: '°', aria: 'Elevation' }), slide(p, 'Around', { get: () => round(wrap180(g('azim'))), set: x => s('azim', x), min: -180, max: 180, low: -720, high: 720, step: 1, digits: 1, unit: '°', aria: 'Azimuth' }), slide(p, 'In the paper', { get: () => round(wrap180(g('roll'))), set: x => s('roll', x), min: -180, max: 180, low: -720, high: 720, step: 1, digits: 1, unit: '°', aria: 'Roll' }),
      h('div.row', btn('From the other side', () => stage.look({ elev: -g('elev'), azim: wrap180(g('azim') + 180), roll: -g('roll') })), btn('Turn by 90°', () => stage.look({ elev: g('elev'), azim: g('azim'), roll: wrap180(g('roll') + 90) })))),
    part('Shown part', 'range', true, h('div.row.tight', cells(1, 1, 1), cells(2, 2, 1), cells(3, 3, 1), cells(4, 4, 1), cells(2, 2, 2)), h('div.lims', lims), chips('finish', () => g('finish'), 'Complete the bonds of'), check(p, 'Leave out loose atoms at the rim', bindTo('tidy')), hidden),
    part('Atoms and bonds', 'style', false, pick(p, 'Style', [['ball', 'Balls and sticks'], ['poly', 'Polyhedra'], ['stick', 'Sticks'], ['space', 'Filled space']], bindTo('style')), poly,
      slide(p, 'Size of the atoms', { ...bindTo('atomSize'), min: .3, max: 2.5, low: .05, high: 10, step: .05, digits: 2 }), slide(p, 'Width of the bonds', { ...bindTo('bondWidth'), min: .3, max: 3, low: .1, high: 10, step: .05, digits: 2 }),
      seg(p, 'Bonds in', [['atoms', 'Two colours'], ['grey', 'Grey']], bindTo('bondColor')), seg(p, 'Shading', [['shiny', 'Shiny'], ['soft', 'Soft'], ['flat', 'Flat']], bindTo('shade')),
      slide(p, 'Fade with depth', { ...bindTo('fog'), min: 0, max: 1, step: .05, digits: 2 }), pick(p, 'Names on the atoms', [['none', 'None'], ['el', 'Element'], ['site', 'Label from the file'], ['num', 'Number in the list']], bindTo('labels'))),
    part('Size', 'size', false, slide(p, 'Zoom', { get: () => g('scale') ? g('scale') / (stage.page?.views[ui.sel]?.place.s ?? 1) : g('zoom'), set: x => { if (!g('scale')) s('zoom', x); }, to: Math.log2, from: x => 2 ** x, min: .25, max: 8, low: .1, high: 20, fine: .01, step: .1, digits: 2 }), h('div.row', btn('Fit', () => stage.fit())),
      check(p, 'Keep one scale, also when it turns', { get: () => !!g('scale'), set: x => store.set(put(D(), path(), { ...V(), scale: x ? +scaleNow().toFixed(3) : null, zoom: 1 })) }), h('div.row1', num(p, 'Scale', { get: () => +scaleNow().toFixed(3), set: x => s('scale', x), min: .05, max: 100, step: .1, digits: 3, unit: 'mm per Å' }), btn('Same in all views', () => { const x = +scaleNow().toFixed(3); others(v => ({ ...v, scale: x, zoom: 1 })); })),
      slide(p, 'Perspective', { ...bindTo('persp'), min: 0, max: 1, step: .05, digits: 2 })),
    part('Legend, sizes, compass', 'pieces', true, h('p.small.mut', 'Drag them on the page, or type how far they move from their corner.'),
      piece('legend', 'Legend', seg(p, 'Order', [[false, 'Below each other'], [true, 'In a row']], bindTo('legend', 'row')), check(p, 'Frame', bindTo('legend', 'frame'))),
      piece('dims', 'Cell size', seg(p, 'Where', [['box', 'In a corner'], ['edge', 'On the edges']], bindTo('dims', 'style')), pick(p, 'Show', [['abc', 'a, b, c'], ['all', 'a, b, c and the angles'], ['short', 'Only what differs']], bindTo('dims', 'what')), void_, h('div.row1', num(p, 'Decimals', { ...bindTo('dims', 'digits'), min: 0, max: 5, step: 1, digits: 0 }), check(p, 'Frame', bindTo('dims', 'frame')))),
      layers,
      piece('compass', 'Compass', pick(p, 'Axes', [['abc', 'a, b, c'], ['star', 'a*, b*, c*'], ['xyz', 'x, y, z']], bindTo('compass', 'kind')), slide(p, 'Size', { ...bindTo('compass', 'size'), min: 4, max: 25, low: 2, high: 100, step: .5, digits: 1, unit: 'mm' })),
      piece('bar', 'Scale bar', num(p, 'Length, 0 for automatic', { ...bindTo('bar', 'len'), min: 0, max: 1000, step: 1, digits: 2, unit: 'Å' }))),
    part('Measured distances and angles', 'marks', true, marks),
    part('Cell edges and axes', 'edges', false, seg(p, 'Cell edges', [['none', 'None'], ['one', 'One cell'], ['all', 'All cells']], bindTo('cell')), pick(p, 'Edges and atoms', [['auto', 'In depth; behind the atoms along an axis'], ['depth', 'Always in depth'], ['top', 'Always behind the atoms']], bindTo('edges')), seg(p, 'Axes in Å', [['off', 'None'], ['frame', 'Frame'], ['grid', 'Grid']], bindTo('axes')))),
    chart = chartParts(app, p, { D, V, g, s, bindTo });
  const copyPart = part('Copy these settings', 'copy', false, h('div.row1', h('select', { 'aria-label': 'What to copy', onchange: e => { what = e.target.value; } }, Object.entries(SETS).map(([k, x]) => h('option', { value: k, selected: k === what }, x[0])))), copy);
  const caption = line(p, 'Caption', { ...bindTo('caption'), placeholder: '' });
  p.bind(() => { const c = V().kind === 'chart'; caption.querySelector('input').placeholder = c ? 'Band structure of MoS_2' : 'MoS_2 along \\i{c}'; crystal.hidden = copyPart.hidden = c; chart.hidden = !c; });

  return { p, el: h('div', h('div.who', head, seg(p, 'This view shows', [['crystal', 'Crystal'], ['chart', 'Chart']], { get: () => V().kind, set: change })), only, caption,
    crystal, chart, part('Texts moved by hand', 'moved', false, moved), copyPart) };
}

/** What a view needs that shows a chart from a file */
function chartParts(app, p, { D, V, g, s, bindTo }) {
  const { ui, stage } = app, F = () => D().files[g('chart', 'file')], C = () => { const f = F(); return f?.data ? chartOf(f, g('chart', 'page')) : null; }, place = () => stage.page?.views[ui.sel]?.place, area = () => stage.page?.views[ui.sel]?.area;
  const name = h('b.file'), open = btn('Open a chart', () => app.chooseChart(ui.sel), ''), facts = h('p.small'), notes = h('p.small.mut'), rest = h('div.stack');
  const list = pick(p, 'Take', [['', '']], { get: () => '', set: () => {} }), choose = list.querySelector('select');
  // charts of this figure that are not in this view: one file can stand in several
  choose.onchange = () => { if (choose.value) s(['chart', 'file'], choose.value); };
  p.bind(() => { const l = Object.entries(D().files).filter(([k]) => k !== g('chart', 'file')); list.hidden = !l.length || !!F(); choose.replaceChildren(h('option', { value: '' }, 'A chart of this figure'), ...l.map(([k, f]) => h('option', { value: k }, f.name))); });
  const pages = num(p, 'Page of the file', { ...bindTo('chart', 'page'), min: 1, max: 9999, step: 1, digits: 0 });
  const letters = pick(p, 'Letters', [['file', 'As in the file'], ['figure', 'As large as in the figure'], ['own', 'Own size']], bindTo('chart', 'letters')), size = num(p, 'Size of its letters', { ...bindTo('chart', 'pt'), min: 2, max: 100, step: .5, digits: 1, unit: 'pt' }), font = check(p, 'Same typeface as the figure', bindTo('chart', 'font'));
  p.bind(() => {
    const f = F(), c = C(), q = place(), svg = c?.kind === 'svg';
    name.textContent = f?.name ?? ''; name.hidden = !f; open.textContent = f ? 'Another file' : 'Open a chart'; open.classList.toggle('quiet', !!f);
    rest.hidden = !c || !!c.error || !q; notes.hidden = !!f && (!c || !c.notes?.length);
    if (!f) notes.textContent = 'PDF and SVG stay sharp at any size. PNG and JPG work, too.';
    if (!c || c.error || !q) { facts.textContent = c?.error ?? ''; return; }
    pages.hidden = !(c.pages > 1); letters.hidden = !svg || !c.letters; size.hidden = letters.hidden || g('chart', 'letters') !== 'own'; font.hidden = !svg || !c.typed;
    const pt = x => show(x / PT, 1), percent = Math.round(q.s * 100);
    if (c.kind === 'pixels') { const dpi = Math.round(c.pic.w / (c.w * q.s / 25.4)); facts.innerHTML = `${c.pic.w} × ${c.pic.h} pixels, here <b>${dpi} per inch</b>.${dpi < 200 ? ' For print, 300 or more are better. A PDF or SVG has no such limit.' : ''}`; } else {
      const now = c.letters && c.letters[0] * q.s * (q.f ?? 1);
      facts.innerHTML = `At ${percent} % of the size in the file.${c.letters ? ` Its letters are <b>${pt(now)} pt</b> high, those of the legend ${show(D().page.text.label, 1)} pt.` : ''}${(q.f ?? 1) > 1.7 ? ` They had to grow ${show(q.f, 1)} times and may touch each other. Give the chart more room, or make it with the lines below.` : now && now / PT < 5 ? ` That is hard to read in print. ${svg ? 'Choose other letters below, or give' : 'Open the chart as SVG to change them, or give'} the chart more room.` : ''}`;
    }
    const n = c.notes ?? [];
    notes.textContent = n.includes('picture') || (c.kind === 'picture') ? 'This file can only go into the figure as a picture, with 600 dpi.' : n.includes('pictures in other files') ? 'This SVG shows pictures from other files, which are missing here.' : '';
  });

  /* a chart that has the right size from the beginning */
  const code = h('pre.code'), take = btn('Copy', async () => flash(take, await copyText(code.textContent) ? 'Copied' : 'Copying is blocked here'));
  p.bind(() => {
    const a = area(), pg = D().page, inch = x => (x / 25.4).toFixed(2);
    if (!a) return;
    const fonts = { sans: "'font.family': 'sans-serif', 'font.sans-serif': ['Arial', 'Liberation Sans', 'DejaVu Sans'], ", serif: "'font.family': 'serif', 'font.serif': ['Times New Roman', 'Liberation Serif', 'DejaVu Serif'], 'mathtext.fontset': 'stix', ", roman: "'font.family': 'serif', 'font.serif': ['Latin Modern Roman', 'CMU Serif', 'cmr10'], 'mathtext.fontset': 'cm', ", dejavu: '' }[pg.family];
    code.textContent = `import matplotlib.pyplot as plt\n\nplt.rcParams.update({'font.size': ${show(pg.text.label, 1)}, ${fonts}'pdf.fonttype': 42})\nfig, ax = plt.subplots(figsize=(${inch(a.w)}, ${inch(a.h)}), layout='constrained')\n# draw here: ax.plot(…)\nfig.savefig('chart.pdf')`;
  });
  rest.append(facts, pages, slide(p, 'Zoom', { ...bindTo('zoom'), to: Math.log2, from: x => 2 ** x, min: .25, max: 8, low: .1, high: 20, fine: .01, step: .1, digits: 2 }), h('div.row1', check(p, 'Cut off white edges', bindTo('chart', 'trim')), btn('Fit', () => stage.fit())), letters, size, font);
  return h('div', part('Chart', 'chart', true, h('div.row1', name, open), list, rest, notes),
    part('The right size from the start', 'exact', false, h('p.small.mut', 'Make the chart in Matplotlib as large as its place here. Then nothing is scaled, and its letters fit those of the figure.'), code, take));
}

/** "1 1 0", "1,-1,2", "110", "1-10" -> whole numbers, or null */
export function readIndices(t) {
  const s = t.replace(/[−–]/g, '-').replace(/[[\]()]/g, ' ').trim(), parts = s.split(/[\s,;]+/).filter(Boolean);
  const l = parts.length === 1 ? s.match(/-?\d/g) : parts;
  if (!l || (l.length !== 3 && l.length !== 4) || l.some(x => !/^-?\d+$/.test(x)) || l.every(x => +x === 0)) return null;
  return l.map(Number);
}

/* ================================================================ the page */

export function pagePanel(app) {
  const { store, ui } = app, p = new Panel(), D = () => store.doc, G = () => D().page, set = (k, x, key) => store.put(['page', ...[].concat(k)], x, key);
  const bindTo = (...k) => ({ get: () => k.reduce((o, x) => o[x], G()), set: x => set(k, x) });
  const O = () => D().out, out = k => ({ get: () => O()[k], set: x => store.put(['out', k], x) });
  const wide = () => G().w > G().h, near = (a, b) => Math.abs(a - b) < .3;

  /* size */
  const preset = () => {
    if (G().fit.on) return 'doc';
    const [x, y] = [G().w, G().h].sort((m, n) => m - n);
    return Object.keys(PAPER).find(k => near(PAPER[k][0], x) && near(PAPER[k][1], y)) ?? Object.keys(JOURNALS).find(k => Math.abs(JOURNALS[k][1] - G().w) < .05) ?? 'own';
  };
  /** A height at which the views are about as high as wide */
  const heightFor = w => G().layout === 'free' ? w * G().h / G().w : clamp(w * .85 * G().rows / G().cols, 20, 240);
  const size = (w, h1, pt) => store.set(sizeTo(D(), +w.toFixed(2), +h1.toFixed(1), pt));
  const choose = k => {
    if (k === 'doc') { const m = measures(G().fit), w = m.w; return store.set(fitTo(D(), { height: clamp(Math.round(100 * w * G().h / G().w / m.full[1]), 5, 100) })); }
    if (PAPER[k]) { const [a, b] = PAPER[k]; size(...(wide() ? [b, a] : [a, b])); } else if (JOURNALS[k]) size(JOURNALS[k][1], heightFor(JOURNALS[k][1]), JOURNALS[k][2]); else if (G().fit.on) store.set(put(D(), ['page', 'fit', 'on'], false));
    p.sync();
  };
  const option = ([k, t]) => h('option', { value: k }, t), sizes = h('select', { 'aria-label': 'Size of the figure', onchange: () => choose(sizes.value) }, h('optgroup', { label: 'In a document' }, option(['doc', 'Part of a page, for LaTeX or Word'])), h('optgroup', { label: 'In a journal' }, Object.entries(JOURNALS).map(([k, [t, w]]) => option([k, `${t}, ${w} mm`]))), h('optgroup', { label: 'A whole page' }, Object.keys(PAPER).map(k => option([k, k]))), option(['own', 'Own size']));
  p.bind(() => { sizes.value = preset(); });
  const upright = h('div.seg', [[false, 'Upright'], [true, 'Wide']].map(([w, t]) => { const b = h('button', { type: 'button', onclick: () => { if (wide() !== w) store.set(put(D(), ['page'], { ...G(), w: G().h, h: G().w })); } }, t); p.bind(() => b.setAttribute('aria-pressed', wide() === w)); return b; }));
  const plainSize = h('div.stack', h('div.two', num(p, 'Width', { get: () => G().w, set: x => store.set(put(D(), ['page', 'w'], x), 'w'), min: 20, max: 2000, step: 1, digits: 1, unit: 'mm', read: readLength }), num(p, 'Height', { ...bindTo('h'), min: 20, max: 2000, step: 1, digits: 1, unit: 'mm', read: readLength })));
  p.bind(() => { plainSize.hidden = G().fit.on; upright.hidden = G().fit.on || preset() in JOURNALS; });

  /* a share of a page */
  const fit = x => store.set(fitTo(D(), x), 'fit' + Object.keys(x)), f = k => G().fit[k], margin = (k, t) => num(p, t, { get: () => f(k), set: x => fit({ [k]: x, kind: 'own' }), min: 0, max: 400, step: 1, digits: 1, unit: 'mm', read: readLength });
  // the size of the text itself. The two margins share the rest as before.
  const textSize = (t, k, a, b) => num(p, t, { get: () => measures(G().fit).text[k], set: x => { const rest = f(k) - x, s = f(a) + f(b), q = s > 0 ? f(a) / s : .5; if (rest < 0) throw new Error('wider than the page'); fit({ [a]: +(rest * q).toFixed(3), [b]: +(rest * (1 - q)).toFixed(3), kind: 'own' }); }, min: 10, max: 2000, step: 1, digits: 1, unit: 'mm', read: readLength });
  const kindTo = (kind, more = {}) => { const next = { ...G().fit, ...more }, m = kind === 'own' ? {} : marginsFor(kind, next); fit({ ...more, kind: m ? kind : 'own', ...m }); };
  const paperOf = pick(p, 'Page', [...Object.keys(PAGES), 'own'].map(k => [k, k === 'own' ? 'Own' : k]), { get: () => pageName(G().fit), set: k => { if (PAGES[k]) kindTo(f('kind'), { w: PAGES[k][0], h: PAGES[k][1] }); } }), baseOf = pick(p, 'Text', BASES.map(x => [x, `${x} pt`]), { get: () => f('base'), set: x => kindTo(f('kind'), { base: x }) });
  const kindOf = pick(p, 'Margins', Object.entries(KINDS), { get: () => f('kind'), set: k => kindTo(k) }), map = h('div.leaf', { 'aria-hidden': 'true' }), result = h('p', { 'aria-live': 'polite' });
  p.bind(() => {
    // the page of the document in small: its text, and the figure at the top
    const { w, h: H, cols, sep } = G().fit, m = measures(G().fit), t = m.text, k = 108 / H, bars = [], x0 = (m.wide ? t.x + (t.w - m.w) / 2 : t.x + (m.column - m.w) / 2);
    for (let c = 0; c < cols; c++) for (let y = t.y + (m.wide || c === 0 ? m.h + 14 : 2); y < t.y + t.h - 2; y += 9) bars.push(`<rect x="${(t.x + c * (m.column + sep)) * k}" y="${y * k}" width="${m.column * k}" height="${4 * k}"/>`);
    map.innerHTML = `<svg viewBox="-1 -1 ${w * k + 2} 110" width="${w * k + 2}" height="110"><rect class="sheet" width="${w * k}" height="${H * k}"/><g class="lines">${bars.join('')}</g><rect class="fig" x="${x0 * k}" y="${t.y * k}" width="${m.w * k}" height="${m.h * k}"/></svg>`;
    result.innerHTML = `The figure is <b>${show(G().w, 1)} × ${show(G().h, 1)} mm</b>.`;
  });
  const all = { get: () => { const t = Object.values(G().text); return t.every(x => x === t[0]) ? t[0] : null; }, set: x => set('text', { title: x, caption: x, label: x, tick: x }), min: 3, max: 120, step: .5, digits: 2, unit: 'pt' };
  const letters = h('select', { 'aria-label': 'Letters in the figure', onchange: () => { if (letters.value) fit({ letters: letters.value }); } });
  p.bind(() => {
    const k = BASES.indexOf(f('base')), now = all.get(), names = { normalsize: 'As large as the text', small: 'A little smaller', footnotesize: 'As large as footnotes', scriptsize: 'Small', tiny: 'Very small' };
    if (letters.dataset.of !== String(k)) { letters.dataset.of = k; letters.replaceChildren(...Object.entries(LETTERS).map(([n, l]) => h('option', { value: n }, `${names[n]}, ${l[k]} pt (\\${n})`)), h('option', { value: '' }, 'Own size')); }
    letters.value = LETTERS[f('letters')]?.[k] === now ? f('letters') : Object.keys(LETTERS).find(n => LETTERS[n][k] === now) ?? '';
  });
  const twoCols = seg(p, 'It goes over', [[false, 'One column'], [true, 'Both']], { get: () => f('across'), set: x => fit({ across: x }) }), gapOf = margin('sep', 'Between columns');
  p.bind(() => { twoCols.hidden = gapOf.hidden = f('cols') < 2; });
  const docPart = h('div.stack', h('div.docsize', map, h('div.stack', h('div.two', paperOf, baseOf), kindOf, seg(p, 'Columns', [[1, 'One'], [2, 'Two']], { get: () => f('cols'), set: x => fit({ cols: x, ...(f('kind') === 'two' || (x === 2 && f('kind') === 'article') ? { kind: 'own' } : {}) }) }))),
    h('div.three', margin('left', 'Left'), margin('right', 'Right'), textSize('Text width', 'w', 'left', 'right'), margin('top', 'Top'), margin('bottom', 'Bottom'), textSize('Text height', 'h', 'top', 'bottom')), twoCols, gapOf,
    slide(p, 'Width', { get: () => f('width'), set: x => fit({ width: x }), min: 10, max: 100, low: 5, high: 100, step: 1, digits: 1, unit: '%' }), slide(p, 'Height', { get: () => f('height'), set: x => fit({ height: x }), min: 5, max: 100, low: 3, high: 100, step: 1, digits: 1, unit: '%' }),
    seg(p, '100 % is', [['text', 'The text'], ['page', 'The whole page']], { get: () => f('of'), set: x => fit({ of: x }) }), result,
    h('label.num.wide', h('span', 'Letters in the figure'), letters), h('div.row', btn('See it in the text', () => { ui.show = 'text'; loadFamily(G().family === 'serif' ? 'serif' : 'roman').then(app.refresh); app.refresh(); })),
    h('p.small.mut', { html: 'Lengths may be typed as <code>2.5cm</code>, <code>1in</code> or <code>345pt</code>. LaTeX prints the width of its text with <code>\\the\\textwidth</code>.' }));
  p.bind(() => { docPart.hidden = !G().fit.on; });

  /* places */
  const filled = new WeakSet();
  const grid = (rows, cols) => {
    const views = [...D().views], names = ['a', 'b*', 'c', '3d'], cr = D().crystal, page = { ...G(), rows, cols }, all1 = () => slots({ page, views }).length === views.length;
    // views that only filled a place, and that nobody has touched, go away again
    while (!all1() && filled.has(views.at(-1))) views.pop();
    while (all1()) {
      const v = views.findLast(x => x.kind !== 'chart') ?? views.at(-1), d = names[views.length % 4], a = direct(cr, d, v.up), more = newView({ ...v, id: undefined, kind: 'crystal', span: [1, 1], move: {}, ...a, caption: v.caption ? captionFor(cr, a) : '', legend: { ...v.legend, on: false }, dims: { ...v.dims, on: false }, layers: { ...v.layers, on: false }, marks: [], box: null });
      views.push(more);
      if (!all1()) { views.pop(); break; }
      filled.add(more);
    }
    store.set({ ...D(), views, page: { ...page, widths: Array.from({ length: cols }, (_, i) => G().widths[i] ?? 1), heights: Array.from({ length: rows }, (_, i) => G().heights[i] ?? 1) } }, 'grid');
  };
  const ratio = k => ({ get: () => G()[k].map(x => show(x, 2)).join(' : '), set: t => { const l = t.split(/[:\s;]+/).map(readNumber).filter(x => x > 0); if (l.length === G()[k].length) set(k, l); } });
  const layout = x => {
    if (x === G().layout) return;
    if (x === 'free') { const r = places(D()); store.set({ ...D(), page: { ...G(), layout: 'free' }, views: shown(D()).map((v, i) => ({ ...v, box: v.box ?? Object.fromEntries(Object.entries(r[i]).map(([k, q]) => [k, +q.toFixed(1)])) })) }); } else { const n = D().views.length, cols = Math.ceil(Math.sqrt(n)); store.set({ ...D(), page: { ...G(), layout: 'grid', ...(G().rows * G().cols === n ? {} : { cols, rows: Math.ceil(n / cols), widths: Array(cols).fill(1), heights: Array(Math.ceil(n / cols)).fill(1) }) }, views: D().views.map(v => ({ ...v, box: null, span: [1, 1] })) }); }
  };
  const B = k => ({ get: () => shown(D())[ui.sel]?.box?.[k] ?? 0, set: x => store.put(['views', ui.sel, 'box', k], x) }), span = k => ({ get: () => shown(D())[ui.sel]?.span[k] ?? 1, set: x => app.span(k, Math.round(x)), min: 1, max: 6, step: 1, digits: 0 });
  const mine = h('h4'), gridPart = h('div.stack', h('div.four', num(p, 'Rows', { get: () => G().rows, set: x => grid(Math.round(x), G().cols), min: 1, max: 6, step: 1, digits: 0 }), num(p, 'Columns', { get: () => G().cols, set: x => grid(G().rows, Math.round(x)), min: 1, max: 6, step: 1, digits: 0 }), line(p, 'Widths', { ...ratio('widths'), placeholder: '1 : 1' }), line(p, 'Heights', { ...ratio('heights'), placeholder: '1 : 1' })),
    h('div.three', num(p, 'Margin', { ...bindTo('margin'), min: 0, max: 200, step: 1, digits: 1, unit: 'mm' }), num(p, 'Gap across', { ...bindTo('gapX'), min: -200, max: 200, step: 1, digits: 1, unit: 'mm' }), num(p, 'Gap down', { ...bindTo('gapY'), min: -200, max: 200, step: 1, digits: 1, unit: 'mm' })));
  const freePart = h('p.small.mut', 'Drag the grip of a view to move it, and its corners to change its size.'), boxes = h('div.four', num(p, 'Left', { ...B('x'), min: -500, max: 2000, step: 1, digits: 1, unit: 'mm' }), num(p, 'Top', { ...B('y'), min: -500, max: 2000, step: 1, digits: 1, unit: 'mm' }), num(p, 'Width', { ...B('w'), min: 5, max: 2000, step: 1, digits: 1, unit: 'mm' }), num(p, 'Height', { ...B('h'), min: 5, max: 2000, step: 1, digits: 1, unit: 'mm' })), spans = h('div.two', num(p, 'Columns wide', span(0)), num(p, 'Rows high', span(1)));
  p.bind(() => { const free = G().layout === 'free'; gridPart.hidden = spans.hidden = free; freePart.hidden = boxes.hidden = !free; mine.textContent = `View ${ui.sel + 1}`; });
  const del = btn('Delete', () => app.removeView()), earlier = btn('Earlier', () => app.moveView(-1)), later = btn('Later', () => app.moveView(1));
  p.bind(() => { const n = shown(D()).length; del.disabled = n < 2; earlier.disabled = ui.sel < 1; later.disabled = ui.sel > n - 2; });

  /* saving */
  const dpi = h('div'), curves = h('div'), clear = h('div');
  dpi.append(pick(p, 'Resolution', [[150, '150 dpi, for the web'], [300, '300 dpi'], [600, '600 dpi, for print'], [1200, '1200 dpi']], out('dpi')));
  curves.append(check(p, 'Letters as shapes', out('curves')), h('p.small.mut', 'They look the same in every program, but the text can no longer be edited.'));
  clear.append(check(p, 'Transparent background', { get: () => !!O().clear, set: x => store.put(['out', 'clear'], x) }));
  p.bind(() => { dpi.hidden = O().format !== 'png'; curves.hidden = O().format === 'png'; });
  const saveBtn = btn('', () => app.saveFigure(), ''), note = h('p.small', { 'aria-live': 'polite' }), soft = h('p.small.mut');
  app.saveNote = note;
  p.bind(() => { saveBtn.textContent = `Save ${O().format.toUpperCase()}`; const l = shown(D()).filter(v => v.kind === 'chart' && D().files[v.chart.file]?.type === 'pdf'); soft.hidden = O().format !== 'svg' || !l.length; soft.textContent = 'In an SVG, charts from PDF files become pictures with 600 dpi. They stay shapes in a PDF, or when the chart is opened as SVG.'; });
  const link = btn('Copy a link', () => app.copyLink(link));
  link.hidden = inClaude || !home();                    // links to pages inside Claude keep no settings, and a page from disk has no address
  const code = h('pre.code'), take = btn('Copy', async () => flash(take, await copyText(code.textContent) ? 'Copied' : 'Copying is blocked here'));
  p.bind(() => { code.textContent = latexCode(G().fit, `${fileName(O().name)}.${O().format === 'png' ? 'png' : 'pdf'}`, G().title, shown(D()).map((v, i) => [letterOf(G().letters, i), v.caption])); });

  return { p, el: h('div',
    part('Size', 'paper', true, h('div.row1', sizes, upright), docPart, plainSize),
    part('Places for the views', 'layout', true, seg(p, 'Arrange', [['grid', 'In a grid'], ['free', 'Freely']], { get: () => G().layout, set: layout }), gridPart, freePart,
      h('div.row', btn('Add a view', () => app.addView()), btn('Add a chart', () => app.chooseChart())), h('div.mine', mine, spans, boxes, h('div.row', earlier, later, del)),
      h('details.sub', h('summary', 'Start from a set-up'), h('p.small.mut', 'This replaces the views of the crystal. Charts stay.'), h('div.row', Object.entries(SETUPS).map(([k, x]) => btn(x.name, () => { ui.sel = 0; store.set(setUp(D(), k)); }))))),
    part('Text', 'text', false, line(p, 'Title', { ...bindTo('title'), placeholder: 'MoS_2' }), h('p.small.mut', { html: 'MoS_2 gives MoS<sub>2</sub>, 10^{-3} gives 10<sup>−3</sup>, \\bar{1} gives <span class="over">1</span>, \\i{a} gives <i>a</i>, \\alpha gives α.' }),
      h('div.five', num(p, 'All', all), [['title', 'Title'], ['caption', 'Captions'], ['label', 'Legend'], ['tick', 'Axes']].map(([k, t]) => num(p, t, { ...bindTo('text', k), min: 3, max: 120, step: .5, digits: 2, unit: 'pt' }))),
      pick(p, 'Typeface', Object.entries(FAMILIES).map(([k, x]) => [k, x.name]), { get: () => G().family, set: x => app.setFamily(x) }), pick(p, 'Mark the views', [['none', 'No'], ['(a)', '(a), (b), …'], ['a)', 'a), b), …'], ['a', 'a, b, …'], ['A', 'A, B, …']], bindTo('letters')), seg(p, 'Captions', [['top', 'Above'], ['bottom', 'Below']], bindTo('captionAt')), h('div.row1', h('span.lab', 'Colour of the page'), colorInput(p, bindTo('bg')))),
    part('Save', 'save', true, line(p, 'File name', out('name')), seg(p, 'Format', [['pdf', 'PDF'], ['svg', 'SVG'], ['png', 'PNG']], out('format')), seg(p, 'What', [['page', 'The page'], ['view', 'The chosen view']], out('what')), dpi, curves, clear, soft,
      check(p, 'Can be opened here again', { get: () => O().keep !== false, set: x => store.put(['out', 'keep'], x) }), h('p.small.mut', 'The file then also holds the crystal, the charts and all settings.'), saveBtn, note,
      h('details.sub', h('summary', 'Lines for LaTeX'), code, take), h('div.row', btn('Save as a figure file', () => app.saveProject()), link))) };
}

function colorInput(p, o) { const e = h('input.colour', { type: 'color', 'aria-label': 'Colour', oninput: () => o.set(e.value) }); p.bind(() => { e.value = o.get(); }); return e; }
