// SPDX-License-Identifier: GPL-3.0-or-later
// One view of the crystal, turned into shapes on paper.
// buildModel() decides which atoms, bonds and faces there are; it does not depend on how the crystal is turned.
// drawView() projects them, sorts them from back to front and returns a list of shapes in mm.
import { add, sub, mul, dot, cross, norm, unit, lerp, vm, clamp, cellParams, reciprocal, planeNormal, RAD, show } from './vec.js';
import { ELEMENTS, isMetal } from './elements.js';
import { Grid, neighbours, cutoffOf, goesOn, elementsOf, pieces, isMolecule, emptyAlong } from './crystal.js';
import { mix, dark, outline, luma } from './shade.js';
import { setText, PT } from './text.js';

/* ---------- which atoms ---------- */

/** Radius of an atom in the picture, in Å */
export function radiusOf(el, look, v) {
  const e = ELEMENTS[el], k = (look.elements[el]?.size ?? 1) * v.atomSize;
  if (v.style === 'space') return (e.kind === 'm' ? e.cov : e.vdw) * k;   // van der Waals radii mean little for metals
  if (v.style === 'stick') return rodRadius(v);
  return e.cov * k * (v.style === 'poly' ? .27 : .38);
}
const rodRadius = v => (v.style === 'stick' ? .17 : .1) * v.bondWidth;

/** The elements whose atoms sit in the middle of polyhedra: metals, or else what comes first in the formula */
export function centresOf(cr, bonds) {
  const els = elementsOf(cr), tied = e => els.some(x => x !== e && cutoffOf(bonds, e, x) > 0);
  const m = els.filter(e => isMetal(e) && tied(e));
  return m.length ? m : els.filter(tied).slice(0, 1);
}

/**
 * Elements whose bonds should be completed with atoms from outside the shown part. In MoS₂ a molybdenum atom
 * inside the cell has four of its six sulfur atoms outside; in salt all atoms inside the cell have their neighbours.
 */
export function openEnds(cr, bonds) {
  const max = Math.max(0, ...Object.values(bonds));
  if (!max) return [];
  const list = centresOf(cr, bonds), nb = neighbours(cr, max), e = 1e-3;
  const els = list.length ? list : elementsOf(cr);
  return els.filter(el => cr.atoms.some((a, i) => {
    if (a.el !== el || a.f.some((x, k) => goesOn(cr, k) && (x < e || x > 1 - e))) return false;
    return nb[i].some(({ j, n, d }) => d <= cutoffOf(bonds, el, cr.atoms[j].el) && add(cr.atoms[j].f, n).some((x, k) => goesOn(cr, k) && (x < -e || x > 1 + e)));
  }));
}

/** How many cells to show at first: a layer gets about 9 Å in its plane with the cell in the middle, everything else one cell */
export function startRange(cr, bonds) {
  const flat = pieces(cr, bonds).list.some(p => p.dim === 2 || p.dim === 1), len = cellParams(cr.cell);
  return [0, 1, 2].map(k => { const n = flat && goesOn(cr, k) && len[k] < 6 ? clamp(Math.round(9 / len[k]), 1, 4) : 1; return n > 2 ? [-1, n - 1] : [0, n]; });
}

export const atomKey = (i, n) => `${i},${n.join()}`;

/** Atoms, bonds, faces and cell edges of a view, in Å */
export function buildModel(cr, look, v) {
  const max = Math.max(0, ...Object.values(look.bonds)), pad = reciprocal(cr.cell).map(x => max * norm(x)), eps = cellParams(cr.cell).map(L => .02 / L);
  const hide = new Set(v.hide), off = new Set(Object.keys(look.elements).filter(e => look.elements[e].hide)), all = [];
  const LIMIT = 30000;
  cr.atoms.forEach((a, i) => {
    if (off.has(a.el)) return;
    const r = [0, 1, 2].map(k => {
      if (!goesOn(cr, k)) return [[0, true]];
      const [lo, hi] = v.range[k], list = [];
      for (let n = Math.ceil(lo - pad[k] - a.f[k] - eps[k]); n <= hi + pad[k] - a.f[k] + eps[k]; n++) { const x = a.f[k] + n; list.push([n, x >= lo - eps[k] && x <= hi + eps[k]]); }
      return list;
    });
    for (const [p, P] of r[0]) for (const [q, Q] of r[1]) for (const [s, S] of r[2]) {
      if (all.length >= LIMIT) return;
      const n = [p, q, s], key = atomKey(i, n);
      if (!hide.has(key)) all.push({ i, n, key, el: a.el, mix: a.mix, occ: a.occ, label: a.label, p: vm(add(a.f, n), cr.cell), in: P && Q && S });
    }
  });
  const centre = new Set(v.style === 'poly' ? v.centres ?? centresOf(cr, look.bonds) : []);
  const grid = max ? new Grid(all.map(a => a.p), max) : null, finish = new Set([...v.finish, ...centre]);
  const near = (a, fn) => grid.near(a.p, max, (q, d) => { if (d > .1 && d <= cutoffOf(look.bonds, a.el, all[q].el)) fn(q); });
  if (grid) for (const a of all) if (a.in && finish.has(a.el)) near(a, q => { all[q].extra = true; });
  // an atom right on the rim whose neighbours are all outside would float alone; it is only a copy of another one. In a layer
  // this can also happen a little further inside.
  const flat = !!grid && v.tidy && pieces(cr, look.bonds).list.every(p => p.dim === 1 || p.dim === 2), rim = a => [0, 1, 2].some(k => goesOn(cr, k) && Math.min(Math.abs(cr.atoms[a.i].f[k] + a.n[k] - v.range[k][0]), Math.abs(cr.atoms[a.i].f[k] + a.n[k] - v.range[k][1])) < eps[k]);
  if ((finish.size || flat) && grid && v.tidy) {
    const lone = all.filter(a => {
      if (!a.in || a.extra || !(flat || rim(a))) return false;
      let tied = false, shown = false;
      near(a, q => { tied = true; if (all[q].in || all[q].extra) shown = true; });
      return tied && !shown;
    });
    if (lone.length < all.filter(a => a.in).length) for (const a of lone) a.lone = true;
  }
  const at = new Map(), atoms = [];
  all.forEach((a, q) => { if ((a.in || a.extra) && !a.lone) { at.set(q, atoms.length); a.r = radiusOf(a.el, look, v); atoms.push(a); } });

  const bonds = [], faces = [];
  if (grid && v.style !== 'space') all.forEach((a, q) => {
    if (!at.has(q)) return;
    const mine = [];
    near(a, k => { if (at.has(k)) mine.push(k); });
    const hull = centre.has(a.el) && mine.length > 2 ? polyhedron(mine.map(k => all[k].p)) : null;
    if (hull) { a.poly = true; faces.push({ c: at.get(q), list: hull.map(f => ({ at: f.at.map(k => at.get(mine[k])), n: f.n })) }); }
    // a bond between two atoms that were only added at the rim belongs to neither
    for (const k of mine) if (k > q && (a.in || all[k].in)) bonds.push([at.get(q), at.get(k)]);
  });
  const solid = bonds.filter(([a, b]) => !atoms[a].poly && !atoms[b].poly);

  // spheres that cut into each other: where the common circle lies, seen from the first one
  const cuts = new Map(), big = Math.max(0, ...atoms.map(a => a.r));
  if (big && v.style !== 'stick') {
    const g = new Grid(atoms.map(a => a.p), 2 * big + 1e-6);
    atoms.forEach((a, i) => g.near(a.p, 2 * big, (j, d) => {
      const b = atoms[j];
      if (j === i || d >= a.r + b.r - 1e-4 || d <= Math.abs(a.r - b.r) || d < .1) return;
      if (!cuts.has(i)) cuts.set(i, []);
      cuts.get(i).push({ j, n: mul(sub(b.p, a.p), 1 / d), h: (d * d + a.r * a.r - b.r * b.r) / (2 * d * a.r) });
    }));
  }

  const lines = v.cell === 'none' ? [] : cellLines(cr, v), pts = [...atoms.map(a => a.p), ...lines.flat()];
  if (!pts.length) pts.push([0, 0, 0]);
  const lo = [0, 1, 2].map(k => Math.min(...pts.map(p => p[k]))), hi = [0, 1, 2].map(k => Math.max(...pts.map(p => p[k])));
  const mid = mul(add(lo, hi), .5), reach = Math.max(1, ...pts.map(p => norm(sub(p, mid)))) + big;
  const wide = k => Math.max(0, hi[k] - lo[k]);
  const box = { lo: lo.map((x, k) => Math.min(x, ...atoms.map(a => a.p[k] - a.r)) - .02 * wide(k) - .1), hi: hi.map((x, k) => Math.max(x, ...atoms.map(a => a.p[k] + a.r)) + .02 * wide(k) + .1) };
  return { atoms, bonds: solid, faces, cuts, lines, box, mid, reach, full: all.length >= LIMIT };
}

/** Edges of one cell, or of every whole cell in the shown part, as few long lines */
function cellLines(cr, v) {
  const span = [0, 1, 2].map(k => {
    const lo = Math.ceil(v.range[k][0] - 1e-6), hi = Math.floor(v.range[k][1] + 1e-6);
    return v.cell === 'all' && hi - lo > 1 && goesOn(cr, k) ? [lo, hi] : [0, 1];
  });
  const out = [], P = (...f) => vm(f, cr.cell);
  for (let k = 0; k < 3; k++) {
    const [p, q] = [(k + 1) % 3, (k + 2) % 3];
    for (let i = span[p][0]; i <= span[p][1]; i++) for (let j = span[q][0]; j <= span[q][1]; j++) {
      const f = [0, 0, 0], g = [0, 0, 0];
      f[p] = g[p] = i; f[q] = g[q] = j; f[k] = span[k][0]; g[k] = span[k][1];
      out.push([P(...f), P(...g)]);
    }
  }
  return out;
}

/** Faces of the polyhedron around an atom: [{at: numbers of the corners in order, n: outward normal}], null if flat */
export function polyhedron(p) {
  const mid = mul(p.reduce(add), 1 / p.length), size = Math.max(...p.map(q => norm(sub(q, mid)))), eps = .03 * size, out = [], seen = new Set();
  for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) for (let k = j + 1; k < p.length; k++) {
    let n = cross(sub(p[j], p[i]), sub(p[k], p[i]));
    if (norm(n) < 1e-3 * size * size) continue;
    n = unit(n);
    let d = p.map(q => dot(sub(q, p[i]), n));
    if (d.some(x => x > eps)) { if (d.some(x => x < -eps)) continue; n = mul(n, -1); d = d.map(x => -x); }
    const at = d.flatMap((x, q) => x > -eps ? [q] : []);
    if (at.length === p.length) return null;           // all in one plane
    if (seen.has(at.join())) continue;
    seen.add(at.join());
    const c = mul(at.map(q => p[q]).reduce(add), 1 / at.length), u = unit(sub(p[at[0]], c)), w = cross(n, u);
    out.push({ n, at: at.map(q => [Math.atan2(dot(sub(p[q], c), w), dot(sub(p[q], c), u)), q]).sort((a, b) => a[0] - b[0]).map(x => x[1]) });
  }
  return out.length > 3 ? out : null;
}

/* ---------- looking at them ---------- */

/** Directions on the paper: u to the right, v upwards, w towards the reader. Angles as in Matplotlib. */
export function camera({ elev, azim, roll = 0 }) {
  const e = elev * RAD, a = azim * RAD, r = roll * RAD, [se, ce, sa, ca] = [Math.sin(e), Math.cos(e), Math.sin(a), Math.cos(a)];
  const u = [-sa, ca, 0], v = [-se * ca, -se * sa, ce];
  return { u: sub(mul(u, Math.cos(r)), mul(v, Math.sin(r))), v: add(mul(u, Math.sin(r)), mul(v, Math.cos(r))), w: [ce * ca, ce * sa, se] };
}

/** The angles of a camera that is given by its three directions */
export function anglesOf({ u, v, w }) {
  const elev = Math.asin(clamp(w[2], -1, 1)) / RAD;
  // straight from above or below, the turn in the paper can be written as azimuth alone
  if (Math.hypot(w[0], w[1]) < 1e-6) { const s = w[2] > 0 ? -1 : 1; return { elev, azim: Math.atan2(s * v[1], s * v[0]) / RAD, roll: 0 }; }
  const azim = Math.atan2(w[1], w[0]) / RAD, c = camera({ elev, azim }), roll = Math.atan2(-dot(u, c.v), dot(u, c.u)) / RAD;
  return { elev, azim, roll: Math.abs(roll) < 1e-9 ? 0 : roll };
}

/** Turn a view as if the crystal stood on a turntable: `right` degrees around the upright axis, `down` degrees towards the reader. */
export function turn(v, right, down) {
  const up = unit(v.up ?? [0, 0, 1]), c = camera(v), e1 = unit(cross(Math.abs(up[2]) > .9 ? [0, 1, 0] : [0, 0, 1], up)), e2 = cross(up, e1);
  const into = d => [dot(d, e1), dot(d, e2), dot(d, up)], back = d => add(add(mul(e1, d[0]), mul(e2, d[1])), mul(up, d[2]));
  const a = anglesOf({ u: into(c.u), v: into(c.v), w: into(c.w) }), n = camera({ elev: clamp(a.elev + down, -90, 90), azim: a.azim - right, roll: a.roll });
  return anglesOf({ u: back(n.u), v: back(n.v), w: back(n.w) });
}

/** The angles for looking against a direction, so that it points at the reader. `up` stays upright on the paper. */
export function anglesFor(d, up = [0, 0, 1]) {
  const [x, y, z] = unit(d), flat = Math.hypot(x, y), a = { elev: Math.asin(clamp(z, -1, 1)) / RAD, azim: flat < 1e-6 ? -90 : Math.atan2(y, x) / RAD, roll: 0 };
  const c = camera(a), r = dot(up, c.u), h = dot(up, c.v);
  if (Math.hypot(r, h) > 1e-3) a.roll = 90 - Math.atan2(h, r) / RAD;
  if (a.roll > 180) a.roll -= 360;
  if (Math.abs(a.roll) < 1e-9) a.roll = 0;
  return a;
}

/** The direction that belongs upright: across the layers of a layered crystal, z for all others */
export function upright(cr, bonds) {
  const g = pieces(cr, bonds).gap;
  if (!g || g.gap < .5) return [0, 0, 1];
  const n = planeNormal(g.hkl, cr.cell), k = [2, 1, 0].find(i => Math.abs(n[i]) > .3);
  return n[k] < 0 ? mul(n, -1) : n;
}

/* ---------- drawing ---------- */

const CORNERS = { tl: [0, 0], tr: [1, 0], bl: [0, 1], br: [1, 1] };
const AXIS = ['#c5372c', '#2c8a3c', '#2a62ba'];
const INK = '#16262b', LINE = '#3c565c', THIN = '#8fa0a3';

/** Text with its place: x, y is the left end of the base line. ax, ay = 0 … 1 say which point of the text sits at the place. */
export function textItem(t, x, y, { ax = 0, ay = 1, c = INK, rot = 0, halo } = {}) {
  const dx = -ax * t.w, dy = t.up * (1 - ay), a = rot * RAD;
  return { k: 'text', t, c, rot, halo, x: x + dx * Math.cos(a) - dy * Math.sin(a), y: y + dx * Math.sin(a) + dy * Math.cos(a) };
}

/** A text that can be moved by hand: v.move holds how far, under its name. Its place on the page goes into spots. */
export function movable(v, key, item, spots) {
  const [dx, dy] = v.move?.[key] ?? [0, 0], t = { ...item, x: item.x + dx, y: item.y + dy, moved: !!(dx || dy) };
  spots.push({ name: 'text', key, x: t.x, y: t.y - t.t.up, w: t.t.w, h: t.t.up + t.t.down });
  return t;
}

/**
 * The shapes of one view inside area = {x, y, w, h} (mm).
 * set: {text: {label, tick}, family, bg}; hold: keeps scale and centre while the crystal is being turned.
 * Returns {items, over, hits, spots, scale, centre}.
 */
export function drawView(cr, look, v, m, area, set, hold) {
  const cam = camera(v), D = v.persp > 0 ? m.reach * (1.25 + 14 * (1 - v.persp) ** 2) : Infinity;
  const eye = p => { const q = sub(p, m.mid); return flat([dot(q, cam.u), dot(q, cam.v), dot(q, cam.w)]); };
  // c: position as the reader sees it, x to the right, y up, z towards them; x, y: the same on paper, still in Å
  const flat = c => { const f = D === Infinity ? 1 : D / (D - c[2]); return { x: c[0] * f, y: -c[1] * f, z: c[2], f, c }; };
  const toReader = c => D === Infinity ? [0, 0, 1] : unit([-c[0], -c[1], D - c[2]]);
  const A = m.atoms.map(a => { const q = eye(a.p); q.r = a.r * q.f; return q; });
  const lines = m.lines.map(([p, q]) => [eye(p), eye(q)]);
  const box = v.axes === 'off' ? null : axisBox(m, cam, eye);

  // the pieces in the corners come first, because the crystal makes room for them
  const over = corners(cr, look, v, m, cam, area, set), lay = v.layers.on ? layerPlan(cr, look, v, m, cam, set) : null, spots = [];
  let place = hold ?? fit(v, m, A, lines, box, over, area, set, lay);
  if (v.bar.on) {                                      // its length follows from the scale, and it needs room, too
    if (!hold) place = fit(v, m, A, lines, box, [...over, scaleBar(v, place.s, area, set, over)], area, set, lay);
    over.push(scaleBar(v, place.s, area, set, over));
  }
  const { s, x: ox, y: oy } = place, at = q => [ox + q.x * s, oy + q.y * s];

  const zs = A.map(q => q.z), z0 = Math.min(...zs), z1 = Math.max(...zs), haze = (c, z) => v.fog && z1 - z0 > .3 ? mix(c, set.bg, v.fog * .85 * Math.round(20 * clamp((z1 - z) / (z1 - z0), 0, 1)) / 20) : c;
  const color = el => look.elements[el]?.color ?? ELEMENTS[el].soft;
  const back = [], front = [], items = [];
  if (box) drawAxes(box, v, s, at, set, back);

  /* balls */
  const order = [], rr = rodRadius(v);
  A.forEach((q, i) => {
    const a = m.atoms[i], [x, y] = at(q), c = haze(color(a.el), q.z), [oc, ow] = outline(c, v.shade);
    const ball = { k: 'ball', x, y, r: q.r * s, c, s: v.shade, oc, ow: v.style === 'stick' ? 0 : ow };
    const mixed = a.mix ?? (a.occ < .995 ? [[a.el, a.occ]] : null);
    if (mixed) {
      let from = -.25;
      ball.mix = [...mixed.map(([el, share]) => [haze(color(el), q.z), share]), ['#ffffff', Math.max(0, 1 - mixed.reduce((t, x) => t + x[1], 0))]].filter(x => x[1] > .004).map(([col, share]) => { const p = [col, from, from + share]; from += share; return p; });
    }
    const cut = m.cuts.get(i)?.filter(({ j }) => A[j].z < q.z || (A[j].z === q.z && j < i));
    if (cut?.length) { const shape = cutDisc(cut.map(({ n, h }) => ({ n: [dot(n, cam.u), dot(n, cam.v), dot(n, cam.w)], h })), ball.r); if (!shape) return; if (shape !== true) ball.cut = shape; }
    order.push({ z: q.z, i, item: ball });
  });
  const drawn = new Array(A.length);
  order.forEach(o => { drawn[o.i] = o; });

  /* rods: each half belongs to its atom and starts where it leaves the ball */
  const rods = [], half = (i, dir, from, to, z, c) => {
    const S = flat(add(A[i].c, mul(dir, from))), E = flat(add(A[i].c, mul(dir, to))), [x, y] = at(S), [X, Y] = at(E), len = Math.hypot(X - x, Y - y);
    if (len < .01) return;
    const ux = (X - x) / len, uy = (Y - y) / len, r = rr * s * (S.f + E.f) / 2;
    // the lit side is the one that faces up and left
    const lit = ux * .77 - uy * .64, side = lit > 0 ? 1 : -1, [oc, ow] = outline(c, v.shade);
    order.push({ z, item: { k: 'rod', x, y, ux, uy, side, r, len, bulge: -dot(dir, toReader(S.c)), c, s: v.shade, at: Math.round(Math.abs(lit) * 3), oc, ow: v.shade === 'flat' || v.style === 'stick' ? 0 : ow } });
    rods.push({ x, y, ux, uy, r, len, z0: S.z, z1: E.z });
  };
  for (const [i, j] of m.bonds) {
    const a = m.atoms[i], b = m.atoms[j], d = sub(A[j].c, A[i].c), L = norm(d), dir = mul(d, 1 / L);
    const out = r => r > rr ? Math.sqrt(r * r - rr * rr) : 0, sa = out(a.r), sb = out(b.r), mid = (sa + L - sb) / 2;
    if (mid - sa < 1e-3) continue;
    const one = v.bondColor === 'grey' ? '#9aa6a9' : null;
    const key = (q, t, p, reach) => {                  // before or after the ball it starts from?
      const w = dot(t, toReader(q.c)), seen = p * w + rr * Math.sqrt(Math.max(0, 1 - w * w)) > 0, z = q.z + t[2] * (p + reach) / 2;
      return seen ? Math.max(q.z + 1e-4, z) : Math.min(q.z - 1e-4, z);
    };
    // the half that lies deeper reaches a little under the other one, so no gap shows between them
    const lap = .12 * rr, back = mul(dir, -1);
    half(i, dir, sa, mid + (dir[2] > 0 ? lap : 0), key(A[i], dir, sa, mid), haze(one ?? color(a.el), A[i].z));
    half(j, back, sb, L - mid + (dir[2] > 0 ? 0 : lap), key(A[j], back, sb, L - mid), haze(one ?? color(b.el), A[j].z));
  }

  /* faces of polyhedra */
  const flats = [];
  if (m.faces.length) {
    const lamp = unit([-.45, .55, .7]);
    for (const { c, list } of m.faces) {
      const col = haze(color(m.atoms[c].el), A[c].z), rear = [], fore = [];
      for (const f of list) {
        const n = [dot(f.n, cam.u), dot(f.n, cam.v), dot(f.n, cam.w)], face = n[2] > 1e-3, q = f.at.map(k => A[k]);
        const b = dot(face ? n : mul(n, -1), lamp), fill = b > 0 ? mix(col, '#ffffff', .5 * b) : dark(col, -.5 * b);
        const o = { z: q.reduce((t, p) => t + p.z, 0) / q.length, need: [], item: { k: 'poly', p: q.map(at), f: fill, o: v.alpha, c: dark(col, .5), w: .12 } };
        order.push(o); flats.push({ p: o.item.p, q }); (face ? fore : rear).push([o, f.at]);
      }
      const mine = drawn[c], open = new Set(fore.flatMap(([, w]) => w));
      if (mine) { (mine.need ??= []).push(...rear.map(x => x[0])); for (const [o] of fore) o.need.push(mine); } else for (const [o] of fore) o.need.push(...rear.map(x => x[0]));
      for (const [o, w] of fore) for (const k of w) if (drawn[k]) (drawn[k].need ??= []).push(o);
      for (const [, w] of rear) for (const k of w) if (!open.has(k) && drawn[k]) for (const [o] of fore) o.need.push(drawn[k]);
    }
  }
  const sorted = m.faces.length ? inOrder(order) : order.sort((a, b) => a.z - b.z);

  /* cell edges: only what is not behind an atom or a bond, drawn on top. Behind a see-through face they go below. */
  const balls = drawn.filter(Boolean).map(o => ({ x: o.item.x, y: o.item.y, r: o.item.r, z: A[o.i].z, c: m.atoms[o.i].p, R: m.atoms[o.i].r }));
  // seen along an axis nobody can tell which edge is in front, so the atoms stay whole
  const along = [...cr.cell, ...reciprocal(cr.cell)].some(d => Math.abs(dot(unit(d), cam.w)) > .99999), top = v.edges === 'top' || (v.edges === 'auto' && along && !v.persp);
  if (top) for (const [p, q] of lines) back.push({ k: 'line', p: [at(p), at(q)], c: haze(INK, (p.z + q.z) / 2), w: .22, cap: 'round' });
  else lines.forEach(([p, q], n) => {
    for (const [a, b, below] of visible(m.lines[n], [p, q], at, s, balls, rods, flats, D)) {
      const P = at(p), Q = at(q), w = t => [P[0] + (Q[0] - P[0]) * t, P[1] + (Q[1] - P[1]) * t];
      (below ? back : front).push({ k: 'line', p: [w(a), w(b)], c: haze(INK, p.z + (q.z - p.z) * (a + b) / 2), w: .22, cap: 'round' });
    }
  });

  const last = [];
  for (const mk of v.marks) drawMark(cr, v, mk, eye, at, set, last, spots);
  if (v.dims.on && v.dims.style === 'edge') drawDims(cr, v, m, eye, at, s, A, set, last, back, spots);
  if (lay) drawLayers(lay, v, m, eye, at, s, set, last, back, spots);
  items.push(...back, ...sorted.map(o => o.item), ...front);

  /* names on the atoms, unless something nearer covers them */
  if (v.labels !== 'none') {
    const count = {};
    const name = m.atoms.map(a => v.labels === 'el' ? a.el : v.labels === 'num' ? String(a.i + 1) : a.label ?? `${a.el}${a.i + 1}`);
    A.forEach((q, i) => {
      const o = drawn[i]?.item;
      if (!o || balls.some(b => b.z > q.z + 1e-6 && Math.hypot(b.x - o.x, b.y - o.y) < b.r * .92)) return;
      const t = setText(name[i], set.text.label, { family: set.family, bold: true }), inside = Math.hypot(t.w, t.up) / 2 < o.r * .95;
      items.push(textItem(t, inside ? o.x : o.x + o.r * .72 + .4, inside ? o.y : o.y - o.r * .72 - .3, { ax: inside ? .5 : 0, ay: inside ? .5 : 1, c: inside ? (luma(o.c) > .55 ? INK : '#ffffff') : INK, halo: inside ? null : { c: set.bg, w: .7 } }));
      count[name[i]] = 1;
    });
  }

  const hits = order.filter(o => o.item.k === 'ball').map(o => ({ x: o.item.x, y: o.item.y, r: o.item.r, z: o.z, atom: { i: m.atoms[o.i].i, n: m.atoms[o.i].n } }));
  const spill = !!hold || v.zoom > 1.001 || v.pan[0] || v.pan[1] || v.scale;
  // texts that somebody has moved may stand outside the place of the view, so they are not cut off with it
  const free = i => !spill || i.moved;
  items.push(...last.filter(i => !free(i)));
  return { items, over: [...last.filter(free), ...over.flatMap(o => o.items)], spots: [...spots.reverse(), ...over.map(({ name, x, y, w, h, up }) => ({ name, x, y, w, h, up }))], hits, place, spill };
}

/** Depth order with extra rules: every shape waits for the shapes in its list `need`. */
function inOrder(list) {
  const left = new Map(), next = new Map(), out = [], ready = [];
  // a heap, smallest depth first
  const up = k => { while (k) { const p = k - 1 >> 1; if (ready[p].z <= ready[k].z) break; [ready[p], ready[k]] = [ready[k], ready[p]]; k = p; } };
  const push = o => { ready.push(o); up(ready.length - 1); };
  const pop = () => {
    const top = ready[0], last = ready.pop();
    if (ready.length) {
      ready[0] = last;
      for (let k = 0; ;) { let c = 2 * k + 1; if (c >= ready.length) break; if (c + 1 < ready.length && ready[c + 1].z < ready[c].z) c++; if (ready[k].z <= ready[c].z) break; [ready[k], ready[c]] = [ready[c], ready[k]]; k = c; }
    }
    return top;
  };
  for (const o of list) { const need = new Set(o.need ?? []); left.set(o, need.size); for (const q of need) { if (!next.has(q)) next.set(q, []); next.get(q).push(o); } if (!need.size) push(o); }
  while (out.length < list.length) {
    if (!ready.length) {                               // two shapes that wait for each other: take the deepest
      const o = list.filter(x => left.get(x) > 0).reduce((a, b) => a.z <= b.z ? a : b);
      left.set(o, 0); push(o);
    }
    const o = pop();
    if (left.get(o) < 0) continue;
    left.set(o, -1); out.push(o);
    for (const q of next.get(o) ?? []) if (left.get(q) > 0) { left.set(q, left.get(q) - 1); if (!left.get(q)) push(q); }
  }
  return out;
}

/**
 * The part of a ball that is left where deeper balls cut into it, as a polygon in units of its radius (y downwards).
 * cuts: [{n, h}]: the plane of the common circle, n pointing to the other ball, h its distance in radii.
 * true: nothing is cut off, null: nothing is left.
 */
export function cutDisc(cuts, mm = 5) {
  const N = clamp(Math.ceil(mm * 24), 36, 120);
  let p = Array.from({ length: N }, (_, i) => [Math.cos(2 * Math.PI * i / N), Math.sin(2 * Math.PI * i / N)]), whole = true;
  for (const { n, h } of cuts) {
    const z = q => Math.sqrt(Math.max(0, 1 - q[0] * q[0] - q[1] * q[1])), g = q => n[0] * q[0] + n[1] * q[1] + n[2] * z(q) - h, val = p.map(g);
    if (val.every(x => x <= 1e-9)) continue;
    if (val.every(x => x > 0)) return null;
    whole = false;
    const cross0 = (a, b) => { let lo = 0, hi = 1; for (let i = 0; i < 24; i++) { const t = (lo + hi) / 2, q = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; if (g(q) <= 0) lo = t; else hi = t; } return [a[0] + (b[0] - a[0]) * lo, a[1] + (b[1] - a[1]) * lo]; };
    // the circle: centre h n, radius rho, axes e1 in the paper and e2 towards the reader
    const flat = Math.hypot(n[0], n[1]) || 1e-9, rho = Math.sqrt(Math.max(0, 1 - h * h)), e1 = [-n[1] / flat, n[0] / flat, 0];
    let e2 = cross(n, e1);
    if (e2[2] < 0) e2 = mul(e2, -1);
    const angle = q => { const w = sub([q[0], q[1], z(q)], mul(n, h)); return Math.atan2(dot(w, e2), dot(w, e1)); };
    const s = p.findIndex((_, i) => val[i] <= 0 && val[(i + p.length - 1) % p.length] > 0), out = [];
    for (let k = 0; k < p.length; k++) {
      const i = (s + k) % p.length, j = (i + 1) % p.length;
      if (val[i] <= 0) out.push(p[i]);
      if (val[i] <= 0 && val[j] > 0) {
        let e = j;
        while (val[e] > 0) e = (e + 1) % p.length;
        const a = cross0(p[i], p[j]), b = cross0(p[e], p[(e + p.length - 1) % p.length]), t0 = angle(a), t1 = angle(b), steps = clamp(Math.ceil(Math.abs(t1 - t0) * mm * 4 * rho), 2, 40);
        out.push(a);
        for (let q = 1; q < steps; q++) { const t = t0 + (t1 - t0) * q / steps, c = add(mul(n, h), add(mul(e1, rho * Math.cos(t)), mul(e2, rho * Math.sin(t)))); out.push([c[0], c[1]]); }
        out.push(b);
      }
    }
    p = out;
    if (p.length < 3) return null;
  }
  return whole ? true : p.map(([x, y]) => [x, -y]);
}

/** Pieces [from, to, below] of a line (0 … 1 on the paper) that can be seen */
function visible([P3, Q3], [p, q], at, s, balls, rods, flats, D) {
  const [x0, y0] = at(p), [x1, y1] = at(q), dx = x1 - x0, dy = y1 - y0, L2 = dx * dx + dy * dy;
  if (L2 < 1e-6) return [];
  // place on the paper -> place on the line in space, and back
  const wp = D === Infinity ? 1 : D - p.z, wq = D === Infinity ? 1 : D - q.z;
  const space = t => t * wp / ((1 - t) * wq + t * wp), paper = t => t * wq / ((1 - t) * wp + t * wq), depth = t => p.z + (q.z - p.z) * space(t);
  const gone = [], under = [];
  const cover = (list, a, b) => { a = Math.max(0, a); b = Math.min(1, b); if (b > a) list.push([a, b]); };
  const d3 = sub(Q3, P3), a3 = dot(d3, d3);
  for (const b of balls) {
    const ex = x0 - b.x, ey = y0 - b.y, B = ex * dx + ey * dy, C = ex * ex + ey * ey - b.r * b.r, disc = B * B - L2 * C;
    if (disc <= 0) continue;
    const r = Math.sqrt(disc), lo = (-B - r) / L2, hi = (-B + r) / L2;
    if (hi <= 0 || lo >= 1) continue;
    // where does the line run through the ball itself?
    const w = sub(P3, b.c), b3 = dot(w, d3), in3 = b3 * b3 - a3 * (dot(w, w) - b.R * b.R), hidden = (u, t) => { if (t > u && depth((Math.max(0, u) + Math.min(1, t)) / 2) < b.z) cover(gone, u, t); };
    if (in3 > 0) {
      const t0 = paper(clamp((-b3 - Math.sqrt(in3)) / a3, 0, 1)), t1 = paper(clamp((-b3 + Math.sqrt(in3)) / a3, 0, 1));
      cover(gone, t0, t1); hidden(lo, t0); hidden(t1, hi);
    } else hidden(lo, hi);
  }
  for (const r of rods) {
    const X0 = (x0 - r.x) * r.ux + (y0 - r.y) * r.uy, Y0 = (y0 - r.y) * r.ux - (x0 - r.x) * r.uy, X = dx * r.ux + dy * r.uy, Y = dy * r.ux - dx * r.uy;
    let lo = 0, hi = 1;
    for (const [o, d, a, b] of [[Y0, Y, -r.r, r.r], [X0, X, 0, r.len]]) {
      if (Math.abs(d) < 1e-9) { if (o < a || o > b) hi = -1; continue; }
      const t0 = (a - o) / d, t1 = (b - o) / d;
      lo = Math.max(lo, Math.min(t0, t1)); hi = Math.min(hi, Math.max(t0, t1));
    }
    if (hi <= lo) continue;
    const t = (lo + hi) / 2, x = clamp((X0 + X * t) / (r.len || 1), 0, 1);
    if (depth(t) < r.z0 + (r.z1 - r.z0) * x + .3 * r.r / s) cover(gone, lo, hi);
  }
  for (const f of flats) {
    let lo = 0, hi = 1, area = 0;
    f.p.forEach((a, i) => { const b = f.p[(i + 1) % f.p.length]; area += a[0] * b[1] - a[1] * b[0]; });
    if (Math.abs(area) < 1e-6) continue;
    f.p.forEach((a, i) => {
      const b = f.p[(i + 1) % f.p.length], nx = (b[1] - a[1]) * Math.sign(area), ny = -(b[0] - a[0]) * Math.sign(area), o = (x0 - a[0]) * nx + (y0 - a[1]) * ny, d = dx * nx + dy * ny;
      if (Math.abs(d) < 1e-12) { if (o > 0) hi = -1; } else if (d > 0) hi = Math.min(hi, -o / d); else lo = Math.max(lo, -o / d);
    });
    if (hi - lo < 1e-6) continue;
    // depth of the face below the middle of that piece
    const t = (lo + hi) / 2, X = x0 + dx * t, Y = y0 + dy * t, [a, b, c] = [f.p[0], f.p[1], f.p[2]], k = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
    const u = ((X - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (Y - a[1])) / k, w = ((b[0] - a[0]) * (Y - a[1]) - (X - a[0]) * (b[1] - a[1])) / k;
    if (depth(t) < f.q[0].z + (f.q[1].z - f.q[0].z) * u + (f.q[2].z - f.q[0].z) * w - 1e-3) cover(under, lo, hi);
  }
  const cutsAt = [...new Set([0, 1, ...gone.flat(), ...under.flat()])].sort((a, b) => a - b), out = [], inside = (list, t) => list.some(([a, b]) => t > a && t < b);
  for (let i = 0; i + 1 < cutsAt.length; i++) {
    const [a, b] = [cutsAt[i], cutsAt[i + 1]], t = (a + b) / 2;
    if (b - a < 1e-6 || inside(gone, t)) continue;
    const u = inside(under, t), last = out.at(-1);
    if (last && last[2] === u && Math.abs(last[1] - a) < 1e-9) last[1] = b; else out.push([a, b, u]);
  }
  return out;
}

/* ---------- size and place ---------- */

/** Scale (mm per Å) and centre. The crystal fills the area; the pieces in the corners keep their room. */
function fit(v, m, A, lines, box, over, area, set, lay) {
  const pts = [];                                      // {x, y} in Å with room l, r, t, b in mm around them
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const q of A) { x0 = Math.min(x0, q.x - q.r); x1 = Math.max(x1, q.x + q.r); y0 = Math.min(y0, q.y - q.r); y1 = Math.max(y1, q.y + q.r); }
  for (const l of lines) for (const q of l) { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }
  if (x0 > x1) { x0 = y0 = -1; x1 = y1 = 1; }
  pts.push({ x: x0, y: y0, l: .3, r: 0, t: .3, b: 0 }, { x: x1, y: y1, l: 0, r: .3, t: 0, b: .3 });
  if (v.dims.on && v.dims.style === 'edge') { const g = 1.6 + 2.6 * set.text.label * PT; pts.forEach(p => { p.l &&= g; p.r &&= g; p.t &&= g; p.b &&= g; }); }
  if (lay) { const [ex, ey] = lay.E; pts[0].l += lay.room * Math.max(0, -ex); pts[1].r += lay.room * Math.max(0, ex); pts[0].t += lay.room * Math.max(0, -ey); pts[1].b += lay.room * Math.max(0, ey); }
  if (box) pts.push(...axisRoom(box, set));
  const size = s => {
    const r = [Infinity, -Infinity, Infinity, -Infinity];
    for (const p of pts) { r[0] = Math.min(r[0], p.x * s - p.l); r[1] = Math.max(r[1], p.x * s + p.r); r[2] = Math.min(r[2], p.y * s - p.t); r[3] = Math.max(r[3], p.y * s + p.b); }
    return r;
  };
  const inside = a => {                                // the largest scale that fits into a
    if (v.scale) return v.scale;
    let lo = 0, hi = 200;
    for (let i = 0; i < 40; i++) { const s = (lo + hi) / 2, r = size(s); if (r[1] - r[0] <= a.w && r[3] - r[2] <= a.h) lo = s; else hi = s; }
    return Math.max(lo, 1e-3) * v.zoom;
  };
  const put = a => { const s = inside(a), r = size(s); return { s, x: a.x + a.w / 2 - (r[0] + r[1]) / 2 + v.pan[0] * area.w, y: a.y + a.h / 2 - (r[2] + r[3]) / 2 + v.pan[1] * area.h }; };
  const free = over.map(o => o.home), hit = (p, o) => {
    const g = 1, rect = [o.x - g, o.y - g, o.x + o.w + g, o.y + o.h + g];
    if (box) { const r = size(p.s); return p.x + r[0] < rect[2] && p.x + r[1] > rect[0] && p.y + r[2] < rect[3] && p.y + r[3] > rect[1]; }
    for (const q of A) {
      const x = p.x + q.x * p.s, y = p.y + q.y * p.s, r = q.r * p.s, ex = x - clamp(x, rect[0], rect[2]), ey = y - clamp(y, rect[1], rect[3]);
      if (ex * ex + ey * ey < r * r) return true;
    }
    return lines.some(([a, b]) => { for (let t = 0; t <= 1; t += .05) { const x = p.x + (a.x + (b.x - a.x) * t) * p.s, y = p.y + (a.y + (b.y - a.y) * t) * p.s; if (x > rect[0] && x < rect[2] && y > rect[1] && y < rect[3]) return true; } return false; });
  };
  // every piece is either no obstacle, or the crystal gives up a strip at the side, or one at the top or bottom
  let best = null;
  const n = free.length, all = 3 ** n;
  for (let k = 0; k < all; k++) {
    const a = { ...area }, open = [];
    let c = k;
    for (const o of free) {
      const way = c % 3; c = Math.floor(c / 3);
      if (way === 0) { open.push(o); continue; }
      const left = o.x + o.w / 2 < area.x + area.w / 2, top = o.y + o.h / 2 < area.y + area.h / 2;
      if (way === 1) { const e = left ? o.x + o.w + 1.5 : o.x - 1.5; if (left) { a.w = a.x + a.w - Math.max(a.x, e); a.x = Math.max(a.x, e); } else a.w = Math.min(a.x + a.w, e) - a.x; } else { const e = top ? o.y + o.h + 1.5 : o.y - 1.5; if (top) { a.h = a.y + a.h - Math.max(a.y, e); a.y = Math.max(a.y, e); } else a.h = Math.min(a.y + a.h, e) - a.y; }
    }
    if (a.w < 4 || a.h < 4) continue;
    const p = put(a);
    if (best && p.s <= best.s + 1e-6) continue;
    if (!open.some(o => hit(p, o))) best = p;
  }
  return best ?? put(area);
}

/* ---------- axes in Å ---------- */

/** The box around the shown atoms, which walls lie behind the crystal, and at which edges the numbers stand */
function axisBox(m, cam, eye) {
  const { lo, hi } = m.box, P = f => eye([0, 1, 2].map(k => f[k] ? hi[k] : lo[k])), walls = [], edges = [];
  for (let k = 0; k < 3; k++) {
    if (Math.abs(cam.w[k]) > .02) walls.push({ k, at: cam.w[k] > 0 ? 0 : 1 });
    const flat = Math.hypot(cam.u[k], cam.v[k]);
    if (flat < .2) continue;                           // seen end-on: no room for numbers
    const [p, q] = [(k + 1) % 3, (k + 2) % 3], list = [];
    for (const i of [0, 1]) for (const j of [0, 1]) {
      const f = [0, 0, 0]; f[p] = i; f[q] = j;
      const g = [...f]; g[k] = 1;
      const a = P(f), b = P(g), fp = (i ? 1 : -1) * cam.w[p], fq = (j ? 1 : -1) * cam.w[q];
      // an edge of the outline has one wall in front and one behind
      list.push({ f, a, b, rim: Math.abs(cam.w[p]) < .02 || Math.abs(cam.w[q]) < .02 || fp * fq < 0, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    }
    const rim = list.filter(e => e.rim), steep = Math.abs(list[0].b.y - list[0].a.y) > Math.abs(list[0].b.x - list[0].a.x) * 1.2;
    // upright axes on the left, the others below
    const e = (rim.length ? rim : list).reduce((s, t) => (steep ? t.x < s.x - 1e-6 || (Math.abs(t.x - s.x) < 1e-6 && t.y > s.y) : t.y > s.y + 1e-6 || (Math.abs(t.y - s.y) < 1e-6 && t.x < s.x)) ? t : s);
    let nx = -(e.b.y - e.a.y), ny = e.b.x - e.a.x;
    const c = eye(m.mid), L = Math.hypot(nx, ny);
    if ((e.x - c.x) * nx + (e.y - c.y) * ny < 0) { nx = -nx; ny = -ny; }
    edges.push({ k, f: e.f, a: e.a, b: e.b, lo: lo[k], hi: hi[k], nx: nx / L, ny: ny / L, len: Math.hypot(e.b.x - e.a.x, e.b.y - e.a.y) });
  }
  return { lo, hi, walls, edges, P, eye };
}

const STEPS = [.5, 1, 2, 5, 10, 20, 50, 100];
const ticks = (e, step) => { const out = []; for (let x = Math.ceil(e.lo / step - 1e-9) * step; x <= e.hi + 1e-9; x += step) out.push(+x.toFixed(6)); return out; };
/** Numbers must not touch: their distance on paper is at least their size along the edge plus some air */
function stepFor(e, s, set) {
  const t = set.text.tick * PT, along = [-e.ny, e.nx], per = e.len * s / (e.hi - e.lo);
  return STEPS.find(d => d * per > Math.abs(along[0]) * t * (d < 1 ? 2.4 : 1.9) + Math.abs(along[1]) * t * 1.7 && (e.hi - e.lo) / d < 8.5) ?? 200;
}
function steps(box, s, set) {
  const own = box.edges.map(e => stepFor(e, s, set)), top = Math.max(...own);
  return [0, 1, 2].map(k => { const i = box.edges.findIndex(e => e.k === k); return i < 0 ? null : ticks(box.edges[i], top).length > 1 ? top : own[i]; });
}
const reachOf = (t, e) => (t.w / 2) * Math.abs(e.nx) + (t.up / 2) * Math.abs(e.ny);
/** The name of an axis stands beside its numbers, turned when the axis is upright */
const nameOf = (e, set) => { const t = setText(`\\i{${'xyz'[e.k]}} (Å)`, set.text.tick, set), turned = Math.abs(e.nx) > .8; return { t, turned, half: turned ? t.up / 2 : reachOf(t, e) }; };

function axisRoom(box, set) {
  const t = setText('−00', set.text.tick, set), out = [];
  for (const e of box.edges) {
    const o = 1.7 + 2 * reachOf(t, e) + 1.1 + 2 * nameOf(e, set).half;
    const g = { l: Math.max(t.w / 2, -e.nx * o), r: Math.max(t.w / 2, e.nx * o), t: Math.max(t.up / 2, -e.ny * o), b: Math.max(t.up / 2, e.ny * o) };
    out.push({ x: e.a.x, y: e.a.y, ...g }, { x: e.b.x, y: e.b.y, ...g });
  }
  for (let i = 0; i < 8; i++) { const q = box.P([i & 1, i >> 1 & 1, i >> 2 & 1]); out.push({ x: q.x, y: q.y, l: .3, r: .3, t: .3, b: .3 }); }
  return out;
}

function drawAxes(box, v, s, at, set, out) {
  const { lo, hi, eye } = box, step = steps(box, s, set);
  const P = p => at(eye(p)), corner = (k, side, a, b) => { const p = [0, 0, 0]; p[k] = side ? hi[k] : lo[k]; p[(k + 1) % 3] = a; p[(k + 2) % 3] = b; return P(p); };
  for (const { k, at: side } of box.walls) {
    const [p, q] = [(k + 1) % 3, (k + 2) % 3];
    out.push({ k: 'poly', p: [corner(k, side, lo[p], lo[q]), corner(k, side, hi[p], lo[q]), corner(k, side, hi[p], hi[q]), corner(k, side, lo[p], hi[q])], f: v.axes === 'grid' ? ['#f3f6f6', '#eef2f2', '#f8fafa'][k] : null, o: 1, c: '#b9c5c7', w: .13 });
    if (v.axes === 'grid') for (const [c, other] of [[p, q], [q, p]]) if (step[c]) for (const x of ticks({ lo: lo[c], hi: hi[c] }, step[c])) {
      const a = c === p ? corner(k, side, x, lo[other]) : corner(k, side, lo[other], x), b = c === p ? corner(k, side, x, hi[other]) : corner(k, side, hi[other], x);
      out.push({ k: 'line', p: [a, b], c: '#d3dcdd', w: .12 });
    }
  }
  for (const e of box.edges) {
    const A = at(e.a), B = at(e.b), t = x => { const p = [0, 1, 2].map(k => k === e.k ? x : e.f[k] ? hi[k] : lo[k]); return P(p); };
    out.push({ k: 'line', p: [A, B], c: INK, w: .2, cap: 'round' });
    let far = 0;
    for (const x of ticks(e, step[e.k])) {
      const [X, Y] = t(x), l = setText(show(x, 1).replace('-', '−'), set.text.tick, set), d = 1.7 + reachOf(l, e);
      far = Math.max(far, 1.7 + 2 * reachOf(l, e));
      out.push({ k: 'line', p: [[X, Y], [X + e.nx, Y + e.ny]], c: INK, w: .2 }, textItem(l, X + e.nx * d, Y + e.ny * d, { ax: .5, ay: .5 }));
    }
    const l = nameOf(e, set), d = far + 1.1 + l.half;
    out.push(textItem(l.t, (A[0] + B[0]) / 2 + e.nx * d, (A[1] + B[1]) / 2 + e.ny * d, { ax: .5, ay: .5, rot: l.turned ? -90 : 0 }));
  }
}

/* ---------- pieces in the corners: legend, cell size, compass, scale bar ---------- */

/** Puts a piece of size w × h into its corner, moved by dx to the right and dy down (mm). taken: the pieces that are there already */
function put(name, o, w, h, area, make, taken) {
  const [cx, cy] = CORNERS[o.corner] ?? CORNERS.tr, x = area.x + cx * (area.w - w), corner = area.y + cy * (area.h - h), still = !o.dx && !o.dy;
  // in a small view two pieces may meet. Then the second one stands above or below the first, until somebody moves one of them.
  let y = corner;
  for (let k = 0; k < 4 && still; k++) { const t = taken.find(q => q.still && x < q.home.x + q.w && x + w > q.home.x && y < q.home.y + q.h && y + h > q.home.y); if (!t) break; y = cy ? t.home.y - h - 1.4 : t.home.y + t.h + 1.4; }
  if (y < area.y || y + h > area.y + area.h) y = corner;
  // home: the place in the corner. The crystal makes room there, so moving a piece never changes the crystal.
  return { name, x: x + o.dx, y: y + o.dy, w, h, still, up: y - corner, home: { x, y, w, h }, items: make(x + o.dx, y + o.dy, cx) };
}
const frame = (o, x, y, w, h, set) => o.frame ? [{ k: 'box', x, y, w, h, r: .9, f: set.bg, o: .92, c: '#8fa0a3', lw: .15 }] : [];

function corners(cr, look, v, m, cam, area, set) {
  const out = [], size = set.text.label, mm = size * PT, opt = { family: set.family };
  if (v.legend.on) {
    const els = elementsOf(cr).filter(e => !look.elements[e]?.hide && (m.atoms.some(a => a.el === e || a.mix?.some(x => x[0] === e))));
    const list = els.map(e => ({ e, t: setText(look.elements[e]?.name || e, size, opt), c: look.elements[e]?.color ?? ELEMENTS[e].soft }));
    const r = mm * .5, gap = mm * .42, line = mm * 1.5, pad = v.legend.frame ? mm * .5 : 0, wide = l => 2 * r + gap + l.t.w;
    const w = (v.legend.row ? list.reduce((s, l) => s + wide(l), 0) + (list.length - 1) * mm * 1.1 : Math.max(0, ...list.map(wide))) + 2 * pad, h = (v.legend.row ? line : list.length * line) - (line - 2 * r) + 2 * pad;
    if (list.length) out.push(put('legend', v.legend, w, h, area, (x, y) => {
      const items = frame(v.legend, x, y, w, h, set);
      let X = x + pad, Y = y + pad + r;
      for (const l of list) {
        const [oc, ow] = outline(l.c, v.shade);
        items.push({ k: 'ball', x: X + r, y: Y, r, c: l.c, s: v.shade, oc, ow }, textItem(l.t, X + 2 * r + gap, Y, { ay: .5 }));
        if (v.legend.row) X += wide(l) + mm * 1.1; else Y += line;
      }
      return items;
    }, out));
  }
  if (v.dims.on && v.dims.style === 'box') {
    const list = sizes(cr, v.dims).map(t => setText(t, size, opt)), line = mm * 1.45, pad = v.dims.frame ? mm * .55 : 0, up = list[0]?.up;
    const w = Math.max(...list.map(t => t.w)) + 2 * pad, h = (list.length - 1) * line + up + 2 * pad;
    if (list.length) out.push(put('dims', v.dims, w, h, area, (x, y) => [...frame(v.dims, x, y, w, h, set), ...list.map((t, i) => textItem(t, x + pad, y + pad + up + i * line))], out));
  }
  if (v.compass.on) out.push(compass(cr, v, cam, area, set, out));
  return out;
}

/** Lengths and angles of the cell as text. what: abc, all, or short (only those that differ) */
export function sizes(cr, { what = 'abc', digits = 3, empty = false }) {
  if (isMolecule(cr)) return [];
  const p = cellParams(cr.cell), f = x => (+x).toFixed(digits), g = x => show(x, Math.min(digits, 2)), same = (i, j) => Math.abs(p[i] - p[j]) < 5e-4;
  // the height of the empty space above a layer says nothing about the crystal
  const none = empty ? [false, false, false] : emptyAlong(cr), len = ['a', 'b', 'c'], use = [0, 1, 2].filter(k => !none[k]), out = [];
  const angles = ['α', 'β', 'γ'].map((n, i) => [n, p[i + 3], [0, 1, 2].every(k => k === i || use.includes(k))]).filter(x => x[2]);
  if (what === 'short') {
    const done = new Set();
    use.forEach(i => { if (done.has(i)) return; const eq = [i, ...use.filter(j => j > i && same(i, j))]; eq.forEach(j => done.add(j)); out.push(`${eq.map(j => `\\i{${len[j]}}`).join(' = ')} = ${f(p[i])} Å`); });
    angles.forEach(([n, x]) => { if (Math.abs(x - 90) > .005) out.push(`${n} = ${g(x)}°`); });
    return out;
  }
  use.forEach(i => out.push(`\\i{${len[i]}} = ${f(p[i])} Å`));
  if (what === 'all') angles.forEach(([n, x]) => out.push(`${n} = ${g(x)}°`));
  return out;
}

function compass(cr, v, cam, area, set, others) {
  const L = v.compass.size, kind = v.compass.kind, vec = kind === 'xyz' ? [[1, 0, 0], [0, 1, 0], [0, 0, 1]] : (kind === 'star' ? reciprocal(cr.cell) : cr.cell).map(unit);
  const names = kind === 'xyz' ? ['x', 'y', 'z'] : kind === 'star' ? ['a*', 'b*', 'c*'] : ['a', 'b', 'c'], size = set.text.label, mm = size * PT;
  const ax = vec.map((d, i) => ({ x: dot(d, cam.u) * L, y: -dot(d, cam.v) * L, z: dot(d, cam.w), c: AXIS[i], t: setText(`\\i{${names[i]}}`, size, { family: set.family, bold: false }) }));
  const taken = [], dots = ax.filter(a => Math.hypot(a.x, a.y) < .12 * L);
  for (const a of ax) {
    const l = Math.hypot(a.x, a.y), spots = [], d = .5 + Math.max(a.t.w, a.t.up) / 2 + .35;
    if (dots.includes(a)) { a.dot = true; for (const q of [225, 135, 315, 45]) spots.push([Math.cos(q * RAD) * (1.3 + d), -Math.sin(q * RAD) * (1.3 + d)]); } else {
      const [ux, uy] = [a.x / l, a.y / l];
      spots.push([a.x + ux * d, a.y + uy * d], [a.x - uy * d * 1.1, a.y + ux * d * 1.1], [a.x + uy * d * 1.1, a.y - ux * d * 1.1], [a.x + ux * d * 2.2, a.y + uy * d * 2.2]);
    }
    const clear = ([x, y]) => Math.min(9, ...taken.map(([X, Y]) => Math.hypot(X - x, Y - y))) + Math.min(0, ...ax.filter(b => b !== a).map(b => Math.hypot(b.x, b.y) > .12 * L ? distToSegment(x, y, b.x, b.y) - mm * .55 : 0));
    const good = spots.find(p => clear(p) > mm * .95) ?? spots.reduce((p, q) => clear(q) > clear(p) ? q : p);
    a.at = good; taken.push(good);
  }
  const xs = [0, ...ax.flatMap(a => [a.x, a.at[0] - a.t.w / 2, a.at[0] + a.t.w / 2])], ys = [0, ...ax.flatMap(a => [a.y, a.at[1] - a.t.up / 2, a.at[1] + a.t.up / 2])], e = dots.length ? 1.2 : .5;
  const x0 = Math.min(-e, ...xs), x1 = Math.max(e, ...xs), y0 = Math.min(-e, ...ys), y1 = Math.max(e, ...ys);
  return put('compass', v.compass, x1 - x0, y1 - y0, area, (X, Y) => {
    const ox = X - x0, oy = Y - y0, items = [];
    for (const a of [...ax].sort((p, q) => p.z - q.z)) {
      if (a.dot) {                                     // towards the reader: a point in a circle, away: a cross
        items.push({ k: 'circle', x: ox, y: oy, r: 1.1, f: set.bg, c: a.c, w: .3 });
        if (a.z > 0) items.push({ k: 'circle', x: ox, y: oy, r: .36, f: a.c }); else for (const q of [1, -1]) items.push({ k: 'line', p: [[ox - .72, oy - .72 * q], [ox + .72, oy + .72 * q]], c: a.c, w: .3 });
      } else items.push(...arrow(ox, oy, ox + a.x, oy + a.y, a.c, .42));
    }
    for (const a of ax) items.push(textItem(a.t, ox + a.at[0], oy + a.at[1], { ax: .5, ay: .5, c: a.c }));
    return items;
  }, others);
}
const distToSegment = (x, y, bx, by) => { const t = clamp((x * bx + y * by) / (bx * bx + by * by), 0, 1); return Math.hypot(x - bx * t, y - by * t); };

export function arrow(x0, y0, x1, y1, c, w, both = false) {
  const L = Math.hypot(x1 - x0, y1 - y0), ux = (x1 - x0) / L, uy = (y1 - y0) / L, h = Math.min(both ? 1.7 : w * 5, L * .55), b = h * (both ? .24 : .36);
  const head = (x, y, s) => ({ k: 'poly', p: [[x, y], [x - s * (ux * h + uy * b), y - s * (uy * h - ux * b)], [x - s * (ux * h * .82), y - s * (uy * h * .82)], [x - s * (ux * h - uy * b), y - s * (uy * h + ux * b)]], f: c, o: 1, c: null, w: 0 });
  const k = h * .7;
  return [{ k: 'line', p: [both ? [x0 + ux * k, y0 + uy * k] : [x0, y0], [x1 - ux * k, y1 - uy * k]], c, w, cap: both ? 'butt' : 'round' }, head(x1, y1, 1), ...(both ? [head(x0, y0, -1)] : [])];
}

function scaleBar(v, s, area, set, taken) {
  const len = v.bar.len || [100, 50, 20, 10, 5, 2, 1, .5].find(x => x * s <= area.w * .34) || .5, w = len * s, t = setText(`${show(len, 2)} Å`, set.text.label, { family: set.family }), W = Math.max(w, t.w), h = t.up + 1.6;
  return put('bar', v.bar, W, h, area, (x, y) => [{ k: 'poly', p: [[x + (W - w) / 2, y + h - .7], [x + (W + w) / 2, y + h - .7], [x + (W + w) / 2, y + h], [x + (W - w) / 2, y + h]], f: INK, o: 1, c: null, w: 0 }, textItem(t, x + W / 2, y + t.up, { ax: .5 })], taken);
}

/* ---------- lengths in the picture ---------- */

/** a, b and c written beside the edges of the cell, with a thin line and arrows */
function drawDims(cr, v, m, eye, at, s, A, set, out, back, spots) {
  const mid = at(eye(vm([.5, .5, .5], cr.cell))), len = cellParams(cr.cell), none = v.dims.empty ? [] : emptyAlong(cr);
  if (isMolecule(cr)) return;
  for (let k = 0; k < 3; k++) {
    if (none[k]) continue;
    const [p, q] = [(k + 1) % 3, (k + 2) % 3], list = [];
    for (const i of [0, 1]) for (const j of [0, 1]) {
      const f = [0, 0, 0]; f[p] = i; f[q] = j;
      const g = [...f]; g[k] = 1;
      const a = at(eye(vm(f, cr.cell))), b = at(eye(vm(g, cr.cell))), x = (a[0] + b[0]) / 2 - mid[0], y = (a[1] + b[1]) / 2 - mid[1];
      list.push({ a, b, x, y, far: Math.hypot(x, y) });
    }
    const L = Math.hypot(list[0].b[0] - list[0].a[0], list[0].b[1] - list[0].a[1]), t = setText(`\\i{${'abc'[k]}} = ${len[k].toFixed(v.dims.digits)} Å`, set.text.label, { family: set.family });
    if (L < 3) continue;                               // seen end-on
    const best = Math.max(...list.map(e => e.far)), e = list.filter(x => x.far > best - .05).reduce((s, t) => t.y > s.y + .01 || (Math.abs(t.y - s.y) < .01 && t.x < s.x) ? t : s);
    const ux = (e.b[0] - e.a[0]) / L, uy = (e.b[1] - e.a[1]) / L, sign = Math.sign(-uy * e.x + ux * e.y) || 1, nx = -uy * sign, ny = ux * sign;
    // the line stands outside all atoms beside this edge, with thin lines that lead to the corners of the cell
    const room = Math.max(t.w / 2 - L / 2, 0) + .5;
    let d = 0;
    for (const q of A) {
      const [X, Y] = at(q), r = q.r * s, along = (X - e.a[0]) * ux + (Y - e.a[1]) * uy;
      if (along > -r - room && along < L + r + room) d = Math.max(d, (X - e.a[0]) * nx + (Y - e.a[1]) * ny + r);
    }
    d += 1.4;
    const P = [e.a[0] + nx * d, e.a[1] + ny * d], Q = [e.b[0] + nx * d, e.b[1] + ny * d], o = d + 1.3 + Math.abs(nx) * t.w / 2 + Math.abs(ny) * t.up / 2, thin = THIN;
    for (const [c, q] of [[e.a, P], [e.b, Q]]) back.push({ k: 'line', p: [c, [q[0] + nx * .7, q[1] + ny * .7]], c: thin, w: .13 });
    out.push(...arrow(...P, ...Q, LINE, .18, true));
    out.push(movable(v, `edge ${'abc'[k]}`, textItem(t, (e.a[0] + e.b[0]) / 2 + nx * o, (e.a[1] + e.b[1]) / 2 + ny * o, { ax: .5, ay: .5, halo: { c: set.bg, w: .8 } }), spots));
  }
}

/* ---------- distances between layers ---------- */

/**
 * Which distances between layers the view can show, or null: the layers must lie on each other in the picture.
 * E: where the lines stand, seen from the crystal, as a direction on the paper. room: what they need there, in mm.
 */
export function layerPlan(cr, look, v, m, cam, set) {
  const g = pieces(cr, look.bonds).gap;
  if (!g) return null;
  let e = cross(g.n, cam.w);
  if (norm(e) < .2) return null;                       // seen from above, one layer hides the other
  e = unit(e);
  let E = [dot(e, cam.u), -dot(e, cam.v)];
  if (E[0] < -1e-6 || (Math.abs(E[0]) < 1e-6 && E[1] < 0)) { e = mul(e, -1); E = mul(E, -1); }
  if (v.layers.side === 'l') { e = mul(e, -1); E = mul(E, -1); }
  // which layers are in the picture?
  const of = new Map(), seen = new Map();
  g.layers.forEach((l, i) => l.atoms.forEach((a, q) => of.set(a, [i, l.z[q]])));
  for (const a of m.atoms) { const o = of.get(a.i); if (!o) continue; const k = g.d < Infinity ? Math.round((dot(a.p, g.n) - o[1]) / g.d) : 0, up = k ? k * g.d : 0, l = g.layers[o[0]]; seen.set(`${o[0]},${k}`, { lo: l.lo + up, hi: l.hi + up, mid: l.mid + up }); }
  const list = [...seen.values()].sort((a, b) => a.lo - b.lo), mz = dot(m.mid, g.n);
  let pairs = list.slice(1).map((b, i) => ({ a: list[i], b, off: Math.abs((list[i].mid + b.mid) / 2 - mz) })).filter(p => p.b.lo - p.a.hi < 8);
  if (!pairs.length) return null;
  if (!v.layers.all) pairs = [pairs.reduce((p, q) => q.off < p.off - 1e-6 ? q : p)];
  const row = kind => pairs.map(({ a, b }) => { const [h0, h1] = kind === 'gap' ? [a.hi, b.lo] : [a.mid, b.mid]; return { kind, h0, h1, n: Math.round((a.mid + b.mid) / 2 / .01), t: setText(`${(h1 - h0).toFixed(v.layers.digits)} Å`, set.text.label, { family: set.family }) }; });
  const rows = v.layers.what === 'both' ? [row('gap'), row('mid')] : [row(v.layers.what)];
  const wide = r => 1.3 + Math.max(...r.map(({ t }) => Math.abs(E[0]) * t.w + Math.abs(E[1]) * t.up)) + .8;
  return { n: g.n, e, E, mz, rows, wide, room: 2.4 + rows.reduce((s, r) => s + wide(r), 0) + (rows.length - 1) * 1.2 };
}

function drawLayers({ n, e, E, mz, rows, wide }, v, m, eye, at, s, set, out, back, spots) {
  const own = m.atoms.map(a => ({ h: dot(a.p, n), x: dot(sub(a.p, m.mid), e) + a.r })), rim = Math.max(...own.map(q => q.x)), P = (h, x) => at(eye(add(m.mid, add(mul(n, h - mz), mul(e, x)))));
  let far = 2.4 + v.layers.dx;                         // mm from the outermost atom
  for (const r of rows) {
    const x = rim + far / s;
    for (const { kind, h0, h1, n: id, t } of r) {
      const A = P(h0, x), B = P(h1, x);
      if (Math.hypot(B[0] - A[0], B[1] - A[1]) < 2.2) continue;
      for (const h of [h0, h1]) {                      // a thin line from the last atom at this height to the arrow
        const from = Math.max(-Infinity, ...own.filter(q => Math.abs(q.h - h) < .06).map(q => q.x)), a = (Number.isFinite(from) ? from : rim) + .6 / s;
        if (a < x) back.push({ k: 'line', p: [P(h, a), P(h, x + .8 / s)], c: THIN, w: .13 });
      }
      out.push(...arrow(...A, ...B, LINE, .18, true));
      const d = 1.3 + Math.abs(E[0]) * t.w / 2 + Math.abs(E[1]) * t.up / 2;
      out.push(movable(v, `${kind} ${id}`, textItem(t, (A[0] + B[0]) / 2 + E[0] * d, (A[1] + B[1]) / 2 + E[1] * d, { ax: .5, ay: .5, halo: { c: set.bg, w: .8 } }), spots));
      const x0 = Math.min(A[0], B[0]), y0 = Math.min(A[1], B[1]);
      spots.unshift({ name: 'layers', along: E, x: x0 - .8, y: y0 - .8, w: Math.abs(A[0] - B[0]) + 1.6, h: Math.abs(A[1] - B[1]) + 1.6 });
    }
    far += wide(r) + 1.2;
  }
}

/** A distance or an angle that was measured in the picture */
export function measure(cr, refs, digits = null) {
  const p = refs.map(({ i, n }) => cr.atoms[i] && vm(add(cr.atoms[i].f, n), cr.cell));
  if (p.some(x => !x)) return null;
  if (p.length === 2) { const d = norm(sub(p[1], p[0])); return { p, value: d, text: `${d.toFixed(digits ?? 2)} Å` }; }
  const a = sub(p[0], p[1]), b = sub(p[2], p[1]), w = Math.acos(clamp(dot(unit(a), unit(b)), -1, 1)) / RAD;
  return { p, value: w, text: `${w.toFixed(digits ?? 1)}°` };
}

/** The name of a measured distance or angle: its atoms */
export const markKey = refs => 'mark ' + refs.map(r => atomKey(r.i, r.n)).join(' ');

function drawMark(cr, v, mark, eye, at, set, out, spots) {
  const m = measure(cr, mark.at, mark.digits);
  if (!m) return;
  const c = mark.color, q = m.p.map(p => at(eye(p))), t = setText(mark.text.trim() || m.text, set.text.label, { family: set.family, bold: true }), halo = { c: set.bg, w: .8 };
  const write = (x, y) => out.push(movable(v, markKey(mark.at), textItem(t, x, y, { ax: .5, ay: .5, c, halo }), spots));
  if (q.length === 2) {
    if (mark.line) out.push({ k: 'line', p: q, c, w: .3, dash: [1.1, .8] });
    const dx = q[1][0] - q[0][0], dy = q[1][1] - q[0][1], L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L, s = nx > 0 || (nx === 0 && ny < 0) ? 1 : -1, d = .9 + Math.abs(nx) * t.w / 2 + Math.abs(ny) * t.up / 2;
    return write((q[0][0] + q[1][0]) / 2 + s * nx * d, (q[0][1] + q[1][1]) / 2 + s * ny * d);
  }
  const u = unit(sub(m.p[0], m.p[1])), w = unit(sub(m.p[2], m.p[1])), r = .45 * Math.min(norm(sub(m.p[0], m.p[1])), norm(sub(m.p[2], m.p[1]))), arc = [];
  for (let i = 0; i <= 24; i++) arc.push(at(eye(add(m.p[1], mul(unit(lerp(u, w, i / 24)), r)))));
  if (mark.line) out.push({ k: 'line', p: [q[0], q[1], q[2]], c, w: .22, dash: [1.1, .8] }, { k: 'line', p: arc, c, w: .3 });
  const mid = arc[12], L = Math.hypot(mid[0] - q[1][0], mid[1] - q[1][1]) || 1, nx = (mid[0] - q[1][0]) / L, ny = (mid[1] - q[1][1]) / L, d = .9 + Math.abs(nx) * t.w / 2 + Math.abs(ny) * t.up / 2;
  write(mid[0] + nx * d, mid[1] + ny * d);
}
