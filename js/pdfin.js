// SPDX-License-Identifier: GPL-3.0-or-later
// Reads a PDF file as far as needed to put one of its pages into another PDF exactly as it is: with its curves, letters
// and fonts. Nothing on the page is interpreted here. For the screen the page is drawn by PDF.js, see charts.js.
import { unpack, toText } from './bytes.js';

class Name { constructor(s) { this.s = s; } }           // written as in the file, without the slash
class Raw { constructor(s) { this.s = s; } }            // a string with its brackets
class Ref { constructor(n, g) { this.n = n; this.g = g; } }
class Stream { constructor(d, from) { this.d = d; this.from = from; } }
const is = (x, s) => x instanceof Name && x.s === s;
const num = x => typeof x === 'number' ? x : NaN;

const SPACE = /[\0\t\n\f\r ]/, END = /[\0\t\n\f\r ()<>[\]{}/%]/;
/** One value of a PDF file after another, from a text in which every character is one byte */
class Reader {
  constructor(s, p = 0) { this.s = s; this.p = p; }
  skip() { const { s } = this; for (;;) { while (this.p < s.length && SPACE.test(s[this.p])) this.p++; if (s[this.p] !== '%') return; while (this.p < s.length && s[this.p] !== '\n' && s[this.p] !== '\r') this.p++; } }
  word() { this.skip(); const from = this.p, { s } = this; while (this.p < s.length && !END.test(s[this.p])) this.p++; return s.slice(from, this.p); }
  /** Whether this word comes next. Then it is taken. */
  take(w) { this.skip(); if (!this.s.startsWith(w, this.p)) return false; this.p += w.length; return true; }
  value() {
    this.skip();
    const { s } = this, c = s[this.p], from = this.p;
    if (c === undefined) throw new Error('This PDF file ends too early.');
    if (c === '/') { this.p++; return new Name(this.word1()); }
    if (c === '(') {
      let deep = 0;
      for (; this.p < s.length; this.p++) { const q = s[this.p]; if (q === '\\') this.p++; else if (q === '(') deep++; else if (q === ')' && !--deep) { this.p++; break; } }
      return new Raw(s.slice(from, this.p));
    }
    if (c === '[') { this.p++; const l = []; for (;;) { this.skip(); if (s[this.p] === ']') { this.p++; return l; } l.push(this.value()); } }
    if (c === '<' && s[from + 1] !== '<') { this.p = s.indexOf('>', from) + 1; if (!this.p) throw new Error('This PDF file is damaged.'); return new Raw(s.slice(from, this.p)); }
    if (c === '<') {
      this.p += 2;
      const d = new Map();
      for (;;) { this.skip(); if (s.startsWith('>>', this.p)) { this.p += 2; return d; } const k = this.value(); if (!(k instanceof Name)) throw new Error('This PDF file is damaged.'); d.set(k.s, this.value()); }
    }
    const w = this.word();
    if (/^[-+]?(\d+\.?\d*|\.\d+)$/.test(w)) {
      const m = /^\d+$/.test(w) && /^[\0\t\n\f\r ]+(\d+)[\0\t\n\f\r ]+R(?![A-Za-z0-9])/.exec(s.slice(this.p, this.p + 40));
      if (m) { this.p += m[0].length; return new Ref(+w, +m[1]); }
      return +w;
    }
    if (w === 'true' || w === 'false') return w === 'true';
    if (w === 'null') return null;
    // odd numbers such as "--5" or "1.2.3" that some programs write
    if (/^[-+.\d]+$/.test(w)) return parseFloat(w.replace(/^[-+]*(?=[-+])/, '')) || 0;
    throw new Error('This PDF file is damaged.');
  }
  word1() { const from = this.p, { s } = this; while (this.p < s.length && !END.test(s[this.p])) this.p++; return s.slice(from, this.p); }
}

/** Undo the prediction that packed tables and pictures use */
function predicted(b, p) {
  const kind = num(p?.get('Predictor') ?? 1), n = num(p?.get('Colors') ?? 1), bits = num(p?.get('BitsPerComponent') ?? 8), row = Math.ceil(num(p?.get('Columns') ?? 1) * n * bits / 8), bpp = Math.max(1, n * bits >> 3);
  if (kind < 2) return b;
  if (kind === 2) { const o = b.slice(); if (bits === 8) for (let y = 0; y < o.length; y += row) for (let i = bpp; i < row && y + i < o.length; i++) o[y + i] += o[y + i - bpp]; return o; }
  const H = Math.floor((b.length + row) / (row + 1)), out = new Uint8Array(H * row);
  for (let y = 0; y < H; y++) {
    const t = b[y * (row + 1)], at = y * row;
    for (let i = 0; i < row; i++) {
      const L = i >= bpp ? out[at + i - bpp] : 0, U = y ? out[at + i - row] : 0, C = y && i >= bpp ? out[at + i - row - bpp] : 0, x = b[y * (row + 1) + 1 + i] ?? 0;
      let q = 0;
      if (t === 1) q = L; else if (t === 2) q = U; else if (t === 3) q = L + U >> 1; else if (t === 4) { const g = L + U - C, pa = Math.abs(g - L), pb = Math.abs(g - U), pc = Math.abs(g - C); q = pa <= pb && pa <= pc ? L : pb <= pc ? U : C; }
      out[at + i] = x + q;
    }
  }
  return out;
}

export class PdfFile {
  /** Reads the table of contents of the file. Throws when it cannot be used. */
  static async open(bytes) {
    const f = new PdfFile();
    f.s = toText(bytes); f.bytes = bytes; f.at = new Map(); f.known = new Map(); f.packs = new Map(); f.trailer = null;
    try { await f.table(); if (!(await f.pages()).length) throw 0; } catch { await f.search(); }
    if (f.trailer?.get('Encrypt')) throw new Error('protected');
    if (!(await f.pages()).length) throw new Error('This PDF file holds no page.');
    return f;
  }

  async table() {
    const i = this.s.lastIndexOf('startxref');
    let next = [+new Reader(this.s, i + 9).word()];
    const done = new Set();
    while (next.length) {
      const p = next.shift();
      if (!Number.isInteger(p) || done.has(p) || p < 0 || p >= this.s.length) { if (!done.size) throw new Error('no table'); continue; }
      done.add(p);
      const r = new Reader(this.s, p);
      let d;
      if (r.take('xref')) {
        for (;;) {
          const w = r.word();
          if (w === 'trailer') break;
          const first = +w, n = +r.word();
          if (!w || Number.isNaN(first + n)) throw new Error('no table');
          for (let k = 0; k < n; k++) { const o = +r.word(); r.word(); if (r.word() === 'n' && !this.at.has(first + k)) this.at.set(first + k, { p: o }); }
        }
        d = r.value();
        next = [d.get('XRefStm'), d.get('Prev'), ...next].filter(x => typeof x === 'number');
      } else {
        const o = await this.read(p), b = await this.plain(o), w = o.d.get('W'), list = o.d.get('Index') ?? [0, o.d.get('Size')];
        d = o.d;
        let q = 0;
        const field = (n, or) => { if (!n) return or; let x = 0; for (let k = 0; k < n; k++) x = x * 256 + b[q++]; return x; };
        for (let k = 0; k < list.length; k += 2) for (let j = 0; j < list[k + 1]; j++) { const t = field(w[0], 1), x = field(w[1], 0), y = field(w[2], 0), id = list[k] + j; if (!this.at.has(id) && t) this.at.set(id, t === 1 ? { p: x } : { pack: x, i: y }); }
        next = [d.get('Prev'), ...next].filter(x => typeof x === 'number');
      }
      this.trailer ??= d;
    }
  }
  /** When the table is damaged: look through the whole file */
  async search() {
    this.at.clear(); this.known.clear(); this.packs.clear(); this.trailer = null;
    for (const m of this.s.matchAll(/(?:^|[\0\t\n\f\r ])(\d+)[\0\t\n\f\r ]+\d+[\0\t\n\f\r ]+obj(?![a-z])/g)) this.at.set(+m[1], { p: m.index + (SPACE.test(m[0][0]) ? 1 : 0) });
    for (const [id, a] of [...this.at]) {
      const head = this.s.slice(a.p, a.p + 300);
      if (/\/ObjStm\b/.test(head)) try { const p = await this.pack(id); p.ids.forEach((n, i) => { if (!this.at.has(n)) this.at.set(n, { pack: id, i }); }); } catch { /* cannot be read */ }
      if (/\/XRef\b/.test(head)) try { const o = await this.read(a.p); if (o.d.get('Root')) this.trailer = o.d; } catch { /* cannot be read */ }
    }
    for (const m of this.s.matchAll(/trailer/g)) try { const d = new Reader(this.s, m.index + 7).value(); if (d.get('Root')) this.trailer = d; } catch { /* cannot be read */ }
    if (!this.trailer) for (const id of this.at.keys()) { const d = await this.get(new Ref(id, 0)).catch(() => null); if (d instanceof Map && is(d.get('Type'), 'Catalog')) this.trailer = new Map([['Root', new Ref(id, 0)]]); }
    if (!this.trailer) throw new Error('This PDF file is damaged.');
  }

  /** The object that begins at p */
  async read(p) {
    const r = new Reader(this.s, p);
    r.word(); r.word();
    if (!r.take('obj')) throw new Error('This PDF file is damaged.');
    const v = r.value();
    if (!(v instanceof Map) || !r.take('stream')) return v;
    let from = r.p;
    if (this.s[from] === '\r') from++; if (this.s[from] === '\n') from++;
    const o = new Stream(v, from), n = num(await this.get(v.get('Length')));
    o.to = from + n;
    if (!(n >= 0) || !/^[\0\t\n\f\r ]*endstream/.test(this.s.slice(o.to, o.to + 20))) { o.to = this.s.indexOf('endstream', from); if (o.to < 0) throw new Error('This PDF file ends too early.'); if (this.s[o.to - 1] === '\n') o.to--; if (this.s[o.to - 1] === '\r') o.to--; }
    return o;
  }
  async pack(id) {
    if (!this.packs.has(id)) this.packs.set(id, (async () => {
      const o = await this.get(new Ref(id, 0)), s = toText(await this.plain(o)), r = new Reader(s), n = num(await this.get(o.d.get('N'))), first = num(await this.get(o.d.get('First'))), ids = [], at = [];
      for (let i = 0; i < n; i++) { ids.push(+r.word()); at.push(first + +r.word()); }
      return { s, ids, at };
    })());
    return this.packs.get(id);
  }
  /** What a reference stands for. Anything else is given back as it is. */
  async get(x) {
    for (let k = 0; x instanceof Ref && k < 20; k++) {
      if (!this.known.has(x.n)) {
        const a = this.at.get(x.n);
        this.known.set(x.n, !a ? null : a.pack !== undefined ? await (async () => { const p = await this.pack(a.pack), i = p.ids[a.i] === x.n ? a.i : p.ids.indexOf(x.n); return i < 0 ? null : new Reader(p.s, p.at[i]).value(); })() : await this.read(a.p));
      }
      x = this.known.get(x.n);
    }
    return x;
  }
  raw(o) { return this.bytes.subarray(o.from, o.to); }
  /** The unpacked bytes of a stream */
  async plain(o) {
    let b = this.raw(o), f = await this.get(o.d.get('Filter') ?? o.d.get('F')), p = await this.get(o.d.get('DecodeParms') ?? o.d.get('DP'));
    f = f === undefined || f === null ? [] : Array.isArray(f) ? f : [f]; p = Array.isArray(p) ? p : [p];
    for (let i = 0; i < f.length; i++) {
      const k = (await this.get(f[i])).s, q = await this.get(p[i]);
      if (k === 'FlateDecode' || k === 'Fl') b = predicted(await unpack(b), q instanceof Map ? q : null);
      else if (k === 'ASCIIHexDecode' || k === 'AHx') { const h = toText(b).replace(/>[\s\S]*$/, '').replace(/[^\da-f]/gi, ''); b = Uint8Array.from((h.length % 2 ? h + '0' : h).match(/../g) ?? [], x => parseInt(x, 16)); } else if (k === 'ASCII85Decode' || k === 'A85') b = from85(toText(b)); else if (k === 'LZWDecode' || k === 'LZW') b = predicted(fromLzw(b, q instanceof Map ? num(q.get('EarlyChange') ?? 1) : 1), q instanceof Map ? q : null); else throw new Error(`packed with ${k}`);
    }
    return b;
  }

  /** All pages: [{d, get(key)}], with what they take over from the groups they belong to */
  async pages() {
    if (this.list) return this.list;
    const out = [], root = await this.get(this.trailer?.get('Root')), seen = new Set();
    const walk = async (x, up) => {
      if (x instanceof Ref) { if (seen.has(x.n)) return; seen.add(x.n); }
      const d = await this.get(x);
      if (!(d instanceof Map)) return;
      const own = new Map(up);
      for (const k of ['Resources', 'MediaBox', 'CropBox', 'Rotate']) if (d.has(k)) own.set(k, d.get(k));
      const kids = await this.get(d.get('Kids'));
      if (Array.isArray(kids)) for (const k of kids) await walk(k, own); else out.push({ d, own });
    };
    if (root instanceof Map) await walk(root.get('Pages'), new Map());
    if (out.length) this.list = out;
    return out;
  }

  /** The visible part of a page in points, and how it is turned: {box: [x0, y0, x1, y1], turn: 0 | 90 | 180 | 270} */
  async size(n) {
    const p = (await this.pages())[n - 1], four = async k => { const b = await this.get(p.own.get(k)); if (!Array.isArray(b) || b.length < 4) return null; const v = []; for (const x of b) v.push(num(await this.get(x))); return v.some(Number.isNaN) ? null : [Math.min(v[0], v[2]), Math.min(v[1], v[3]), Math.max(v[0], v[2]), Math.max(v[1], v[3])]; };
    const m = await four('MediaBox') ?? [0, 0, 612, 792], c = await four('CropBox') ?? m, box = [Math.max(m[0], c[0]), Math.max(m[1], c[1]), Math.min(m[2], c[2]), Math.min(m[3], c[3])];
    return { box: box[2] > box[0] && box[3] > box[1] ? box : m, turn: ((num(await this.get(p.own.get('Rotate')) ?? 0) || 0) % 360 + 360) % 360 };
  }

  /** Puts a page into another file as one object. add(object) gives its number, set(number, object) fills it later. */
  async embed(n, { add, set, stream, ref }) {
    const p = (await this.pages())[n - 1], { box } = await this.size(n), ids = new Map(), todo = [];
    const LEAVE = new Set(['Metadata', 'PieceInfo', 'StructParent', 'StructParents', 'Parent', 'LastModified', 'OPI', 'Thumb']);
    const text = x => {
      if (x === null || x === undefined) return 'null';
      if (typeof x === 'number') return Number.isInteger(x) ? String(x) : x.toFixed(8).replace(/\.?0+$/, '');
      if (typeof x === 'boolean') return String(x);
      if (x instanceof Name) return '/' + x.s;
      if (x instanceof Raw) return x.s;
      if (x instanceof Ref) { if (!this.at.has(x.n)) return 'null'; if (!ids.has(x.n)) { ids.set(x.n, add(null)); todo.push(x); } return ref(ids.get(x.n)); }
      if (Array.isArray(x)) return `[${x.map(text).join(' ')}]`;
      return `<<${inner(x)}>>`;
    };
    const inner = (d, not = []) => [...d].filter(([k]) => !LEAVE.has(k) && !not.includes(k)).map(([k, v]) => `/${k} ${text(v)}`).join('');
    const c = await this.get(p.d.get('Contents')), list = [];
    for (const x of Array.isArray(c) ? c : [c]) { const o = await this.get(x); if (o instanceof Stream) list.push(o); }
    const group = p.d.has('Group') ? `/Group ${text(await this.get(p.d.get('Group')))}` : '', dict = `/Type/XObject/Subtype/Form/BBox[${box.map(text).join(' ')}]/Resources ${text(await this.get(p.own.get('Resources')) ?? new Map())}${group}`;
    let out;
    if (list.length === 1) out = await stream(`${dict}${inner(new Map([...list[0].d].filter(([k]) => k === 'Filter' || k === 'DecodeParms')))}`, this.raw(list[0]).slice(), true);
    else {
      const all = [];
      for (const o of list) { all.push(await this.plain(o), new Uint8Array([10])); }
      const b = new Uint8Array(all.reduce((s, x) => s + x.length, 0)); let q = 0;
      for (const x of all) { b.set(x, q); q += x.length; }
      out = await stream(dict, b);
    }
    while (todo.length) {
      const x = todo.shift(), o = await this.get(x);
      set(ids.get(x.n), o instanceof Stream ? await stream(inner(o.d, ['Length', 'DL']), this.raw(o).slice(), true) : text(o));
    }
    return out;
  }
}

function from85(s) {
  const out = [];
  let g = [];
  const put = n => { let x = 0; for (let i = 0; i < 5; i++) x = x * 85 + (g[i] ?? 84); for (let i = 0; i < n; i++) out.push(Math.floor(x / 256 ** (3 - i)) & 255); g = []; };
  for (const c of s.replace(/^\s*<~/, '')) { if (c === '~') break; if (c === 'z' && !g.length) { out.push(0, 0, 0, 0); continue; } const k = c.charCodeAt(0) - 33; if (k < 0 || k > 84) continue; g.push(k); if (g.length === 5) put(4); }
  if (g.length > 1) put(g.length - 1);
  return Uint8Array.from(out);
}
function fromLzw(b, early) {
  const out = [];
  let table = [], width = 9, bits = 0, n = 0, old = null;
  const clear = () => { table = Array.from({ length: 258 }, (_, i) => [i]); width = 9; old = null; };
  clear();
  for (const x of b) {
    bits = bits << 8 | x; n += 8;
    while (n >= width) {
      const c = bits >> n - width & (1 << width) - 1; n -= width; bits &= (1 << n) - 1;
      if (c === 256) { clear(); continue; }
      if (c === 257) return Uint8Array.from(out);
      const e = table[c] ?? (old && [...old, old[0]]);
      if (!e) throw new Error('This PDF file is damaged.');
      for (const q of e) out.push(q);
      if (old) table.push([...old, e[0]]);
      old = e;
      const s = table.length + early; width = s > 2047 ? 12 : s > 1023 ? 11 : s > 511 ? 10 : 9;
    }
  }
  return Uint8Array.from(out);
}
