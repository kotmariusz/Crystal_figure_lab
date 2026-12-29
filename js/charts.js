// SPDX-License-Identifier: GPL-3.0-or-later
// Charts and pictures from other programs as views of a figure: opening the files, and drawing them in their places.
// An SVG is taken apart into shapes, a page of a PDF is put into a saved PDF as it is, pictures of pixels stay what they are.
import { kindOf, readPng, readJpg, pdfImage } from './raster.js';
import { readSvg, letterSizes, withLetters, bare, familiesIn } from './svgin.js';
import { PdfFile } from './pdfin.js';
import { fromBase64, toBase64, unpackWith } from './bytes.js';
import { loadFamily } from './font.js';
import { PT } from './text.js';
import { clamp } from './vec.js';

const MIME = { png: 'image/png', jpg: 'image/jpeg', svg: 'image/svg+xml', pdf: 'application/pdf' };
let changed = () => {};
/** Called when a chart has been read, or can be drawn more sharply than before */
export const onChart = f => { changed = f; };

/* ---------- a new file ---------- */

const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const pngOf = async c => { const b = await new Promise(ok => c.toBlob(ok, 'image/png')); if (!b) throw new Error('This picture is too large for the browser.'); return new Uint8Array(await b.arrayBuffer()); };
async function imageOf(uri) { const i = new Image(); i.src = uri; await i.decode().catch(() => { throw new Error('The browser cannot show this picture.'); }); return i; }

/** A file from the disk as it is kept in a figure: {name, type, data}. Throws a sentence for the reader when it does not work. */
export async function takeFile(name, b) {
  if (b[0] === 0x1f && b[1] === 0x8b) b = await unpackWith(b, 'gzip');          // .svgz
  if (b.length > 25e6) throw new Error(`${name} is larger than 25 MB. Save it with fewer pixels, or as an SVG or PDF.`);
  let type = kindOf(b);
  const no = { eps: 'EPS files cannot be shown in a browser. Save the chart as PDF or SVG in the program that made it, or run epstopdf.', tiff: 'TIFF files cannot be shown in a browser. Save the picture as PNG.', emf: 'EMF files cannot be shown in a browser. Save the chart as PDF or SVG.' }[type];
  if (no) throw new Error(no);
  if (!type) throw new Error(`${name} is no chart that can be used here. PDF, SVG, PNG and JPG work.`);
  if (type === 'png') readPng(b);
  // other kinds of pictures, and photographs that a camera only marked as turned, become PNG
  if (!MIME[type] || (type === 'jpg' && readJpg(b).turned > 1)) {
    const i = await imageOf(`data:image/${type === 'jpg' ? 'jpeg' : type};base64,${toBase64(b)}`), c = canvas(i.naturalWidth, i.naturalHeight);
    c.getContext('2d').drawImage(i, 0, 0);
    b = await pngOf(c); type = 'png';
  }
  const file = { name, type, data: toBase64(b) }, c = await load(file, 1);
  if (c.error) throw new Error(c.error);
  return file;
}

/* ---------- pictures: what they need for the screen, for SVG and for PDF ---------- */

class Pixels {
  constructor(type, bytes) { this.type = type; this.bytes = bytes; this.unit = [1, 0, 0, -1, 0, 1]; const i = type === 'png' ? readPng(bytes) : readJpg(bytes); this.w = i.w; this.h = i.h; this.dpi = i.dpi; }
  async ready() { if (typeof createImageBitmap === 'function') this.bitmap = await createImageBitmap(new Blob([this.bytes], { type: MIME[this.type] })).catch(() => { throw new Error('This picture is damaged.'); }); return this; }
  at() { return this.bitmap; }
  uri() { return this.text ??= `data:${MIME[this.type]};base64,${toBase64(this.bytes)}`; }
  object(o) { return pdfImage(this.bytes, this.type, o); }
}

/** A picture that is drawn anew for the size at which it is shown: one page of a PDF, or an SVG that only the browser can draw */
class Sheet {
  constructor(w, h, draw) { this.w = w; this.h = h; this.draw = draw; this.unit = [1, 0, 0, -1, 0, 1]; }
  /** w, h: size in mm. px: how many pixels wide it is shown */
  at(px) {
    const n = this.step(px);
    if (!this.bitmap || this.bitmap.width < n * .98) this.want(n).then(changed, () => {});
    return this.bitmap;
  }
  /** No browser draws more than a certain number of pixels */
  step(px) { return Math.round(Math.min(2 ** (Math.ceil(Math.log2(Math.max(64, px)) * 2) / 2), 12000, Math.sqrt(48e6 * this.w / this.h))); }
  want(n) {
    if (this.bitmap?.width >= n * .98) return Promise.resolve();
    if (this.next >= n) return this.wait;
    this.next = n;
    // one after the other: PDF.js draws a page only once at a time
    return this.wait = (this.wait ?? Promise.resolve()).catch(() => {}).then(async () => { if (this.bitmap?.width >= n * .98) return; const c = canvas(n, Math.max(1, Math.round(n * this.h / this.w))); await this.draw(c); this.bitmap = c; });
  }
  /** The page as a PNG, sharp enough for print at the size it has in the figure */
  async pixels() { await this.prepare(600); if (this.of !== this.bitmap) { this.png = await pngOf(this.bitmap); this.of = this.bitmap; } return this.png; }
  /** Draw it for this resolution, before a file is written */
  prepare(dpi) { return this.want(this.step(this.w * (this.size ?? 1) / 25.4 * dpi)); }
  uri() { return this.source ?? this.text; }
  async object(o) { return this.page ? this.page(o) : pdfImage(await this.pixels(), 'png', o); }
}

/* ---------- reading ---------- */

const known = new WeakMap(), pdfs = new WeakMap();
/** The chart in a file, or null as long as it is being read: {kind, w, h, ink, …} or {error}. Lengths in mm. */
export function chartOf(file, page = 1) {
  if (!file.data) return null;
  const l = known.get(file) ?? new Map(), e = l.get(page);
  if (!e) load(file, page).then(changed);
  return e?.chart ?? null;
}
function load(file, page) {
  let l = known.get(file);
  if (!l) known.set(file, l = new Map());
  let e = l.get(page);
  if (!e) {
    l.set(page, e = { chart: null });
    e.wait = read(file, page).catch(x => ({ error: x?.message && !/undefined|null|not a function/.test(x.message) ? x.message : 'This file cannot be read.' })).then(c => e.chart = c);
  }
  return e.wait;
}

const READ = {
  async png(b) { const pic = await new Pixels('png', b).ready(); return pixelChart(pic); },
  async jpg(b) { const pic = await new Pixels('jpg', b).ready(); return pixelChart(pic); },
  async svg(b, file) {
    const text = svgText(b);
    await Promise.all(familiesIn(text, 'sans').map(loadFamily));
    const pic = readSvg(text), out = { kind: 'svg', w: pic.w, h: pic.h, text, letters: letterSizes(pic), typed: pic.shapes.some(s => s.k === 'text'), notes: pic.hard, made: new Map() };
    if (pic.hard.some(x => x !== 'pictures in other files') && typeof document !== 'undefined') return byBrowser(pic, file);
    out.pics = await Promise.all(pic.images.map(async uri => {
      const m = /^data:image\/([\w+.-]+)[^,]*?(;base64)?,([\s\S]*)$/.exec(uri), bytes = m && (m[2] ? fromBase64(m[3].replace(/\s+/g, '')) : new TextEncoder().encode(decodeURIComponent(m[3]))), kind = bytes && kindOf(bytes);
      if (kind === 'png' || kind === 'jpg') return new Pixels(kind, bytes).ready();
      if (typeof document === 'undefined') return null;
      const i = await imageOf(uri), c = canvas(i.naturalWidth || 600, i.naturalHeight || 600); c.getContext('2d').drawImage(i, 0, 0, c.width, c.height);
      return new Pixels('png', await pngOf(c)).ready();
    }));
    return out;
  },
  async pdf(b, file, n) {
    const lib = await pdfLib();
    let own = pdfs.get(file);                          // one file, although several of its pages may be used
    if (!own) pdfs.set(file, own = { task: lib.getDocument({ data: b.slice(), isEvalSupported: false, useWasm: false, verbosity: 0 }), parts: PdfFile.open(b) }), own.parts.catch(() => {});
    const doc = await own.task.promise.catch(e => { throw new Error(e?.name === 'PasswordException' ? 'This PDF is protected with a password. Save it again without one.' : 'This PDF file is damaged.'); });
    n = clamp(n, 1, doc.numPages);
    const page = await doc.getPage(n), v = page.getViewport({ scale: 1 }), w = v.width * PT, h = v.height * PT;
    const pic = new Sheet(w, h, c => page.render({ canvasContext: c.getContext('2d'), canvas: c, viewport: page.getViewport({ scale: c.width / v.width }), background: 'rgba(0,0,0,0)' }).promise);
    await pic.want(pic.step(900));
    // the page itself, for a saved PDF. Where that does not work, a picture has to do.
    try {
      const f = await own.parts, { box: [x0, y0, x1, y1], turn } = await f.size(n), W = x1 - x0, H = y1 - y0;
      pic.unit = { 0: [1 / W, 0, 0, -1 / H, -x0 / W, y1 / H], 90: [0, 1 / W, 1 / H, 0, -y0 / H, -x0 / W], 180: [-1 / W, 0, 0, 1 / H, x1 / W, -y0 / H], 270: [0, -1 / W, -1 / H, 0, y1 / H, x1 / W] }[turn];
      pic.page = o => f.embed(n, o);
    } catch (e) { console.warn(e); }
    const sizes = new Map(), text = await page.getTextContent().catch(() => ({ items: [] }));
    for (const t of text.items) if (t.str?.trim()) { const z = Math.round(Math.hypot(t.transform[2], t.transform[3]) * 20) / 20; if (z > 0) sizes.set(z, (sizes.get(z) ?? 0) + t.str.trim().length); }
    const all = [...sizes.keys()], main = [...sizes].sort((a, c) => c[1] - a[1])[0]?.[0];
    return { kind: 'pdf', w, h, pages: doc.numPages, pic, ink: inkOf(pic.bitmap, w, h), letters: main ? [main, Math.min(...all), Math.max(...all)].map(x => x * PT) : null, notes: pic.page ? [] : ['picture'] };
  }
};
async function read(file, n) { return READ[file.type](fromBase64(file.data), file, n); }

const svgText = b => { const t = new TextDecoder().decode(b), m = /^[^>]*encoding=["']([\w-]+)["']/.exec(t); try { return m && !/utf-?8/i.test(m[1]) ? new TextDecoder(m[1]).decode(b) : t; } catch { return t; } };
function pixelChart(pic) { const dpi = pic.dpi > 30 ? pic.dpi : 300, w = pic.w / dpi * 25.4, h = pic.h / dpi * 25.4; return { kind: 'pixels', w, h, pic, ink: pic.bitmap ? inkOf(pic.bitmap, w, h) : [0, 0, w, h], letters: null, notes: [] }; }
async function byBrowser(p, file) {
  const i = await imageOf(`data:image/svg+xml;base64,${file.data}`), pic = new Sheet(p.w, p.h, c => c.getContext('2d').drawImage(i, 0, 0, c.width, c.height));
  pic.source = i.src;
  await pic.want(pic.step(900));
  return { kind: 'picture', w: p.w, h: p.h, pic, ink: inkOf(pic.bitmap, p.w, p.h), letters: letterSizes(p), notes: p.hard };
}

/** Where something is drawn that is not white: [x0, y0, x1, y1] in mm */
function inkOf(b, w, h) {
  const k = Math.min(1, 1400 / Math.max(b.width, b.height)), W = Math.max(1, Math.round(b.width * k)), H = Math.max(1, Math.round(b.height * k)), c = canvas(W, H), g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(b, 0, 0, W, H);
  const d = g.getImageData(0, 0, W, H).data;
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i += 4) if (d[i + 3] > 8 && (d[i] < 250 || d[i + 1] < 250 || d[i + 2] < 250)) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return x1 < x0 ? [0, 0, w, h] : [Math.max(0, (x0 - 1) / W * w), Math.max(0, (y0 - 1) / H * h), Math.min(w, (x1 + 2) / W * w), Math.min(h, (y1 + 2) / H * h)];
}

let lib;
/** PDF.js, which draws PDF files. It is large, so it is only loaded when a chart needs it. */
const pdfLib = () => lib ??= (async () => {
  // it takes two functions for granted that browsers have since 2024
  Promise.withResolvers ??= function () { let resolve, reject; const promise = new this((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
  ArrayBuffer.prototype.transferToFixedLength ??= function (n = this.byteLength) { const b = new Uint8Array(n); b.set(new Uint8Array(this, 0, Math.min(n, this.byteLength))); return b.buffer; };
  try { globalThis.pdfjsWorker = await import('../vendor/pdfjs/pdf.worker.min.js'); return await import('../vendor/pdfjs/pdf.min.js'); } catch (e) { lib = null; throw new Error('The program that shows PDF files did not load. Save the chart as SVG, or reload the page to try again.', { cause: e }); }
})();

/* ---------- drawing ---------- */

/** The shapes of an SVG chart. family: letters of one family instead of those of the file, or null */
function shapesOf(c, family) {
  let p = c.made.get(family);
  if (!p) {
    const pic = readSvg(c.text, { only: family });
    pic.shapes = pic.shapes.map(s => {
      if (s.k !== 'img') return s;
      const pic1 = c.pics[s.src];
      if (!pic1) return { k: 'none' };
      if (!s.keep) return { ...s, pic: pic1 };
      // the picture keeps its proportions inside the frame that the file gives it
      const [a, b, m, n, x, y] = s.m, W = Math.hypot(a, b), H = Math.hypot(m, n), k = Math.min(W / pic1.w, H / pic1.h), u = k * pic1.w / W, v = k * pic1.h / H, p1 = (1 - u) / 2, q = (1 - v) / 2;
      return { ...s, pic: pic1, m: [a * u, b * u, m * v, n * v, x + a * p1 + m * q, y + b * p1 + n * q] };
    });
    c.made.set(family, p = { pic, sizes: letterSizes(pic), bare: bare(pic), last: null });
  }
  return p;
}
/** The frame around everything that is drawn when the letters are f times as large */
function inkAt({ pic, bare: b }, f) {
  const o = [...b];
  for (const t of pic.texts) for (let i = 0; i < 4; i++) { const c = i % 2 ? t.y : t.x, q = c + (t.box[i] - c) * f; o[i] = i < 2 ? Math.min(o[i], q) : Math.max(o[i], q); }
  return o[2] > o[0] && o[3] > o[1] ? o : [0, 0, pic.w, pic.h];
}

/** One chart in its place, in the same form as drawView gives a crystal. empty: why there is nothing to see */
export function drawChart(v, file, area, set, hold) {
  const o = v.chart, c = file?.data ? chartOf(file, o.page) : null, none = { items: [], over: [], spots: [], hits: [], place: { s: 1, x: area.x, y: area.y }, spill: false };
  if (!c || c.error) return { ...none, empty: c?.error ?? (!o.file ? 'none' : file?.data ? 'wait' : 'lost') };
  const size = b => Math.min(area.w / (b[2] - b[0]), area.h / (b[3] - b[1])) * v.zoom, whole = [0, 0, c.w, c.h];
  let b = o.trim ? c.ink : whole, s, f = 1, items;
  if (c.kind === 'svg') {
    const p = shapesOf(c, o.font ? set.family : null), want = o.letters === 'figure' ? set.text.label * PT : o.letters === 'own' ? o.pt * PT : 0;
    const frame = () => { const q = inkAt(p, f); return o.trim ? q : f === 1 ? whole : [Math.min(0, q[0]), Math.min(0, q[1]), Math.max(c.w, q[2]), Math.max(c.h, q[3])]; };
    b = frame(); s = hold?.s ?? size(b);
    // larger letters need more room, so the chart gets smaller, and the letters with it
    if (want && p.sizes) for (let i = 0; i < 30; i++) { const g = clamp(want / (p.sizes[0] * s), .05, 20); if (Math.abs(g / f - 1) < 1e-4) break; f = g; b = frame(); s = hold?.s ?? size(b); }
    if (p.last?.f !== f) p.last = { f, shapes: withLetters(p.pic, f).shapes };
    items = p.last.shapes;
  } else {
    s = hold?.s ?? size(b);
    const m = [c.w, 0, 0, c.h, 0, 0];
    items = [{ k: 'img', m, pic: c.pic, o: 1, sharp: false }];
    if (o.trim) items = [{ k: 'clip', x: b[0], y: b[1], w: b[2] - b[0], h: b[3] - b[1] }, ...items, { k: '/clip' }];
  }
  const x = hold?.x ?? area.x + area.w / 2 - s * (b[0] + b[2]) / 2 + v.pan[0] * area.w, y = hold?.y ?? area.y + area.h / 2 - s * (b[1] + b[3]) / 2 + v.pan[1] * area.h;
  if (c.pic instanceof Sheet) c.pic.size = Math.max(s, c.pic.size ?? 0);
  return { ...none, items: [{ k: 't', s, x, y }, ...items, { k: '/t' }], place: { s, x, y, f, box: [x + s * b[0], y + s * b[1], s * (b[2] - b[0]), s * (b[3] - b[1])] }, spill: v.zoom > 1.001 || !!v.pan[0] || !!v.pan[1] };
}

/** All charts of a figure, read before it is drawn for a file. list: [[file, page], …] */
export const loadCharts = list => Promise.all(list.map(([file, page]) => load(file, page)));
/** What the shapes of a page need before they are written as SVG or PNG: pages of PDF files become pictures there */
export async function prepare(items, format, dpi = 600) {
  for (const p of new Set(items.filter(i => i.k === 'img' && i.pic instanceof Sheet).map(i => i.pic))) {
    if (format === 'png') await p.prepare(dpi); else if (format === 'svg' && !p.source) p.text = `data:image/png;base64,${toBase64(await p.pixels())}`;
  }
}
