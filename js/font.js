// SPDX-License-Identifier: GPL-3.0-or-later
// Reads TrueType fonts: which glyph belongs to a letter, how wide it is, and its outline.
// The figure needs all three, because the same text has to look the same on screen, in SVG and in PDF.
import { fileBytes } from './site.js';

export class Font {
  constructor(bytes, name) {
    const v = this.v = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
    this.bytes = bytes;
    this.name = name;
    this.t = {};
    for (let i = 0, n = v.getUint16(4); i < n; i++) {
      const p = 12 + 16 * i;
      this.t[String.fromCharCode(v.getUint8(p), v.getUint8(p + 1), v.getUint8(p + 2), v.getUint8(p + 3))] = v.getUint32(p + 8);
    }
    const { head, hhea, maxp } = this.t;
    this.em = v.getUint16(head + 18);
    this.box = [0, 1, 2, 3].map(i => v.getInt16(head + 36 + 2 * i));
    this.long = v.getInt16(head + 50) === 1;
    this.ascent = v.getInt16(hhea + 4) / this.em;
    this.descent = -v.getInt16(hhea + 6) / this.em;
    this.widths = v.getUint16(hhea + 34);
    this.count = v.getUint16(maxp + 4);
    this.angle = v.getInt32(this.t.post + 4) / 65536;
    this.caps = v.getUint16(this.t['OS/2']) >= 2 ? v.getInt16(this.t['OS/2'] + 88) / this.em : .7;
    this.map = this.readMap();
    this.paths = [];
  }

  /** Letter -> glyph, from the Unicode table of the font */
  readMap() {
    const { v } = this, at = this.t.cmap, map = new Map();
    for (let i = 0, n = v.getUint16(at + 2); i < n; i++) {
      const s = at + v.getUint32(at + 8 + 8 * i);
      if (v.getUint16(s) !== 4) continue;
      const seg = v.getUint16(s + 6) / 2, end = s + 14, start = end + 2 * seg + 2, delta = start + 2 * seg, range = delta + 2 * seg;
      for (let k = 0; k < seg; k++) {
        const a = v.getUint16(start + 2 * k), b = v.getUint16(end + 2 * k), d = v.getInt16(delta + 2 * k), r = v.getUint16(range + 2 * k);
        for (let c = a; c <= b && c < 0xffff; c++) {
          let g = c;
          if (r) { g = v.getUint16(range + 2 * k + r + 2 * (c - a)); if (!g) continue; }
          g = g + d & 0xffff;
          if (g) map.set(c, g);
        }
      }
    }
    return map;
  }

  glyph(char) { return this.map.get(char.codePointAt(0)) ?? 0; }
  has(char) { return this.map.has(char.codePointAt(0)); }
  /** Width of a glyph, in units of the font size */
  advance(g) { return this.v.getUint16(this.t.hmtx + 4 * Math.min(g, this.widths - 1)) / this.em; }
  width(text) { let w = 0; for (const c of text) w += this.advance(this.glyph(c)); return w; }

  /** Outline as commands M, L, Q (one control point) and Z, in units of the font size, y upwards */
  path(g) { return this.paths[g] ??= this.outline(g); }

  outline(g) {
    const { v } = this, loca = this.t.loca;
    const [a, b] = this.long ? [v.getUint32(loca + 4 * g), v.getUint32(loca + 4 * g + 4)] : [2 * v.getUint16(loca + 2 * g), 2 * v.getUint16(loca + 2 * g + 2)];
    if (a === b) return [];
    let p = this.t.glyf + a;
    const n = v.getInt16(p);
    p += 10;
    return n >= 0 ? this.simple(p, n) : this.composite(p);
  }

  simple(p, n) {
    const { v, em } = this, ends = [];
    for (let i = 0; i < n; i++, p += 2) ends.push(v.getUint16(p));
    p += 2 + v.getUint16(p);                           // skip the hints
    const total = (ends.at(-1) ?? -1) + 1, flags = [];
    while (flags.length < total) {
      const f = v.getUint8(p++);
      flags.push(f);
      if (f & 8) for (let k = v.getUint8(p++); k > 0; k--) flags.push(f);
    }
    const read = (short, same) => {
      let x = 0;
      return flags.map(f => {
        if (f & short) { const d = v.getUint8(p++); x += f & same ? d : -d; } else if (!(f & same)) { x += v.getInt16(p); p += 2; }
        return x / em;
      });
    };
    const xs = read(2, 16), ys = read(4, 32), out = [];
    let from = 0;
    for (const end of ends) {
      const pts = [];
      for (let i = from; i <= end; i++) pts.push({ x: xs[i], y: ys[i], on: flags[i] & 1 });
      from = end + 1;
      if (pts.length < 2) continue;
      // start at a point on the curve; two control points in a row have one halfway between them
      const mid = (q, r) => ({ x: (q.x + r.x) / 2, y: (q.y + r.y) / 2, on: 1 });
      const s = pts.findIndex(q => q.on), ring = s < 0 ? [mid(pts.at(-1), pts[0]), ...pts] : [...pts.slice(s), ...pts.slice(0, s)];
      out.push(['M', ring[0].x, ring[0].y]);
      for (let i = 1; i <= ring.length; i++) {
        const q = ring[i % ring.length];
        if (q.on) { if (i < ring.length) out.push(['L', q.x, q.y]); continue; }
        const r = ring[(i + 1) % ring.length], e = r.on ? r : mid(q, r);
        out.push(['Q', q.x, q.y, e.x, e.y]);
        if (r.on) i++;
      }
      out.push(['Z']);
    }
    return out;
  }

  /** Letters with accents are put together from other glyphs */
  composite(p) {
    const { v, em } = this, out = [];
    for (let flags = 32; flags & 32;) {
      flags = v.getUint16(p);
      const g = v.getUint16(p + 2);
      p += 4;
      let dx, dy, m = [1, 0, 0, 1];
      if (flags & 1) { dx = v.getInt16(p); dy = v.getInt16(p + 2); p += 4; } else { dx = v.getInt8(p); dy = v.getInt8(p + 1); p += 2; }
      const f = () => { p += 2; return v.getInt16(p - 2) / 16384; };
      if (flags & 8) { const s = f(); m = [s, 0, 0, s]; } else if (flags & 64) { m = [f(), 0, 0, 0]; m[3] = f(); } else if (flags & 128) m = [f(), f(), f(), f()];
      if (!(flags & 2)) dx = dy = 0;
      for (const [c, ...q] of this.path(g)) {
        const r = [c];
        for (let i = 0; i < q.length; i += 2) r.push(m[0] * q[i] + m[2] * q[i + 1] + dx / em, m[1] * q[i] + m[3] * q[i + 1] + dy / em);
        out.push(r);
      }
    }
    return out;
  }
}

export const FAMILIES = {
  sans: { name: 'Sans, like Arial', css: 'Arial, Helvetica, "Liberation Sans", sans-serif' },
  serif: { name: 'Serif, like Times', css: '"Times New Roman", Times, "Liberation Serif", serif' },
  roman: { name: 'Latin Modern, as in LaTeX', css: '"Latin Modern Roman", "CMU Serif", "Times New Roman", serif' },
  dejavu: { name: 'DejaVu Sans, as in Matplotlib', css: '"DejaVu Sans", Verdana, sans-serif' }
};

const loaded = {}, waiting = {};
/** Load the three styles of a family. Resolves when they are ready to use. */
export function loadFamily(k) {
  return waiting[k] ??= Promise.all(['r', 'b', 'i'].map(async s => { loaded[k + s] = new Font(await fileBytes(`fonts/${k}-${s}.ttf`), k + s); })).catch(e => { delete waiting[k]; throw e; });
}
/** style: r (regular), b (bold) or i (italic) */
export const font = (family, style = 'r') => loaded[family + style];

let missing = () => {};
/** Called when a letter is not in the chosen family, so that the family with more signs can be loaded. */
export const onMissing = f => { missing = f; };

/** The font that can draw this letter: the chosen family, or DejaVu, which has more signs */
export function fontFor(char, family, style) {
  const f = font(family, style);
  if (f.has(char)) return f;
  const d = font('dejavu', style);
  if (!d) { missing(); return f; }
  return d.has(char) ? d : f;
}
