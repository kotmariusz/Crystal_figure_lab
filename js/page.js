// SPDX-License-Identifier: GPL-3.0-or-later
// The page: where each view sits, its caption, the title. The result is one list of shapes in mm for all outputs.
import { buildModel, drawView, textItem, movable } from './scene.js';
import { chartOf, drawChart } from './charts.js';
import { setText, setLines, PT } from './text.js';
import { clamp } from './vec.js';

/** Paper sizes in mm, upright */
export const PAPER = {
  A0: [841, 1189], A1: [594, 841], A2: [420, 594], A3: [297, 420], A4: [210, 297], A5: [148, 210], A6: [105, 148],
  Letter: [215.9, 279.4], Legal: [215.9, 355.6], Tabloid: [279.4, 431.8]
};

/** Which places of the grid each view takes: [{c, r, w, h}] in reading order, for as many views as there is room */
export function slots(doc, views = doc.views) {
  const { rows, cols } = doc.page, used = Array.from({ length: rows }, () => Array(cols).fill(false)), out = [];
  let from = 0;
  for (const v of views) {
    const w = clamp(v.span?.[0] ?? 1, 1, cols), h = clamp(v.span?.[1] ?? 1, 1, rows), free = (c, r) => { for (let i = r; i < r + h; i++) for (let k = c; k < c + w; k++) if (i >= rows || k >= cols || used[i][k]) return false; return true; };
    while (from < rows * cols && !free(from % cols, Math.floor(from / cols))) from++;
    if (from >= rows * cols) break;
    const c = from % cols, r = Math.floor(from / cols);
    for (let i = r; i < r + h; i++) for (let k = c; k < c + w; k++) used[i][k] = true;
    out.push({ c, r, w, h });
  }
  return out;
}

/** The views that are on the page: all of them, or as many as fit into the grid */
export const shown = doc => doc.page.layout === 'grid' ? doc.views.slice(0, slots(doc).length) : doc.views;

const share = (list, n) => { const w = Array.from({ length: n }, (_, i) => list?.[i] > 0 ? list[i] : 1), sum = w.reduce((a, b) => a + b, 0); return w.map(x => x / sum); };

const titleLines = p => p.title.trim() ? setLines(p.title, p.text.title, p.w - 2 * Math.min(p.margin, 5), { family: p.family }) : [];
/** Height that the title takes at the top */
export const titleRoom = p => { const n = titleLines(p).length; return n ? p.text.title * PT * (1.15 + 1.25 * (n - 1)) + 3.5 : 0; };

/** Lines of text below each other, moved together under one name. x: their middle, y: base line of the first */
function block(v, key, lines, x, y, step, spots) {
  const [dx, dy] = v.move?.[key] ?? [0, 0], items = lines.map((t, i) => ({ ...textItem(t, x + dx, y + dy + i * step, { ax: .5 }), moved: !!(dx || dy) })), w = Math.max(...lines.map(t => t.w)), l = lines.at(-1);
  spots.push({ name: 'text', key, x: x + dx - w / 2, y: y + dy - lines[0].up, w, h: lines[0].up + (lines.length - 1) * step + l.down });
  return items;
}

/** The place of every view on the page: [{x, y, w, h}] in mm */
export function places(doc) {
  const p = doc.page;
  if (p.layout === 'free') return shown(doc).map(v => v.box ?? { x: p.margin, y: p.margin, w: 60, h: 60 });
  const top = p.margin + titleRoom(p), W = Math.max(5 * p.cols, p.w - 2 * p.margin - (p.cols - 1) * p.gapX), H = Math.max(5 * p.rows, p.h - top - p.margin - (p.rows - 1) * p.gapY);
  const ws = share(p.widths, p.cols), hs = share(p.heights, p.rows), sum = (l, a, b) => l.slice(a, b).reduce((s, x) => s + x, 0);
  return slots(doc).map(({ c, r, w, h }) => ({ x: p.margin + sum(ws, 0, c) * W + c * p.gapX, y: top + sum(hs, 0, r) * H + r * p.gapY, w: sum(ws, c, c + w) * W + (w - 1) * p.gapX, h: sum(hs, r, r + h) * H + (h - 1) * p.gapY }));
}

const LETTER = { '(a)': c => `(${c})`, 'a)': c => `${c})`, a: c => c, A: c => c.toUpperCase() };
export const letterOf = (kind, i) => LETTER[kind]?.(String.fromCharCode(97 + i % 26)) ?? '';

// atoms and bonds are only collected again when something about them has changed, not when the crystal turns
const models = new Map(), views = new Map();
const PARTS = ['range', 'finish', 'hide', 'tidy', 'style', 'atomSize', 'bondWidth', 'cell', 'centres'];
/** Draw everything anew, for example after a font has arrived */
export const forget = () => views.clear();
export function modelOf(doc, v) {
  const key = JSON.stringify(PARTS.map(k => v[k])), old = models.get(v.id);
  if (old && old.cr === doc.crystal && old.look === doc.look && old.key === key) return old.m;
  const m = buildModel(doc.crystal, doc.look, v);
  models.set(v.id, { cr: doc.crystal, look: doc.look, key, m });
  return m;
}

/**
 * Everything on the page: {w, h, bg, items, title, titleBox, views: [{id, rect, area, clip, body, rest, hits, spots, place, empty}]}.
 * items is all of it in one list, for the files. body holds the shapes of a crystal, and it is the same list
 * as before when nothing about this view has changed. rest is what lies above it: legend, compass, caption.
 * empty: why a place for a chart shows nothing.
 * hold: {id, place} keeps the scale of the view that is being turned.
 */
export function drawPage(doc, hold = null) {
  const p = doc.page, list = shown(doc), rects = places(doc), out = [], set = { family: p.family, text: p.text, bg: p.bg };
  const step = p.text.caption * PT * 1.25, letter = (v, i) => { const l = letterOf(p.letters, i); return l && setText(l, p.text.caption, { family: p.family, bold: true }); };
  // a caption that is too wide for its view goes on in the next line, and then all views begin a little lower
  const named = [], caps = list.map((v, i) => v.caption.trim() ? setLines(v.caption, p.text.caption, rects[i].w - (letter(v, i) ? letter(v, i).w + 1.5 : 0), { family: p.family }) : []), most = Math.max(0, ...caps.map(l => l.length)), strip = most || p.letters !== 'none' ? step * Math.max(1, most) + 1.6 : 0;
  const head = titleLines(p), title = head.length ? [{ k: 'g', id: 'title' }, ...block({ move: { title: p.titleAt } }, 'title', head, p.w / 2, Math.max(p.margin * .55, 1.5) + p.text.title * PT * .75, p.text.title * PT * 1.25, named), { k: '/g' }] : [];
  list.forEach((v, i) => {
    const r = rects[i], room = Math.min(strip, r.h * .4), area = { x: r.x, y: r.y + (p.captionAt === 'top' ? room : 0), w: r.w, h: r.h - room };
    const stay = hold?.id === v.id ? hold.place : null, file = v.kind === 'chart' ? doc.files?.[v.chart.file] : null, old = views.get(v.id);
    const key = [...(v.kind === 'chart' ? [file, file && chartOf(file, v.chart.page)] : [doc.crystal, doc.look]), v, JSON.stringify([area, set])];
    const d = !stay && old && key.every((k, n) => k === old.key[n]) ? old.d : v.kind === 'chart' ? drawChart(v, file, area, set, stay) : drawView(doc.crystal, doc.look, v, modelOf(doc, v), area, set, stay);
    if (!stay) views.set(v.id, { key, d });
    const rest = [...d.over], spots = [...d.spots];
    const y = p.captionAt === 'top' ? r.y + p.text.caption * PT * .78 : r.y + r.h - p.text.caption * PT * .28 - (Math.max(1, most) - 1) * step, t = letter(v, i);
    if (t) rest.push(movable(v, 'letter', textItem(t, r.x, y), spots));
    // centred, but not over the letter
    if (caps[i].length) { const w = Math.max(...caps[i].map(c => c.w)); rest.push(...block(v, 'caption', caps[i], Math.max(r.x + r.w / 2, t ? r.x + t.w + 1.5 + w / 2 : -1e9), y, step, spots)); }
    out.push({ id: v.id, rect: r, area, clip: d.spill, body: d.items, rest, hits: d.hits, spots, place: d.place, empty: d.empty });
  });
  return {
    w: p.w, h: p.h, bg: p.bg, title, titleBox: named[0] ?? null, views: out,
    get items() { return [...title, ...out.flatMap((v, i) => [{ k: 'g', id: `view-${i + 1}` }, ...(v.clip ? [{ k: 'clip', ...v.area }, ...v.body, { k: '/clip' }] : v.body), ...v.rest, { k: '/g' }])]; }
  };
}

/** One view alone, on paper of its own size */
export function onlyView(doc, i) {
  const r = places(doc)[i], v = { ...shown(doc)[i], box: { x: 1.5, y: 1.5, w: r.w, h: r.h } };
  return { ...doc, views: [v], page: { ...doc.page, layout: 'free', title: '', letters: 'none', w: r.w + 3, h: r.h + 3 } };
}
