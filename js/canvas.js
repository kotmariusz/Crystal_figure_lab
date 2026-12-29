// SPDX-License-Identifier: GPL-3.0-or-later
// The list of shapes on a canvas: for the screen, and for PNG files.
import { ballStops, rodStops, outline, FOCUS } from './shade.js';
import { around } from './vec.js';

const caches = new WeakMap();
function gradients(ctx) {
  let c = caches.get(ctx);
  if (!c || c.size > 4000) caches.set(ctx, c = new Map());
  return c;
}
const fill = (g, stops) => { for (const [t, c] of stops) g.addColorStop(t, c); return g; };
function ballPaint(ctx, c, s) {
  const m = gradients(ctx), key = 'b' + s + c;
  let g = m.get(key);
  if (!g) { const [x, y] = FOCUS[s]; m.set(key, g = s === 'flat' ? c : fill(ctx.createRadialGradient(x, y, 0, 0, 0, 1), ballStops(c, s))); }
  return g;
}
function rodPaint(ctx, c, s, at) {
  const m = gradients(ctx), key = 'r' + s + at + c;
  let g = m.get(key);
  if (!g) m.set(key, g = s === 'flat' ? c : fill(ctx.createLinearGradient(0, -1, 0, 1), rodStops(c, s, at)));
  return g;
}

const glyphs = new Map();
/** The outline of a glyph as a path of size 1, y downwards */
function glyphPath(font, g) {
  const key = font.name + g;
  let p = glyphs.get(key);
  if (!p) {
    p = new Path2D();
    for (const [c, ...q] of font.path(g)) {
      if (c === 'M') p.moveTo(q[0], -q[1]); else if (c === 'L') p.lineTo(q[0], -q[1]); else if (c === 'Q') p.quadraticCurveTo(q[0], -q[1], q[2], -q[3]); else p.closePath();
    }
    glyphs.set(key, p);
  }
  return p;
}

const CAPS = ['butt', 'round', 'square'], JOINS = ['miter', 'round', 'bevel'];
const balls = new Map();
/** A ball as a small picture, which is copied much faster than it is drawn */
function sprite(c, s) {
  let b = balls.get(s + c);
  if (!b) {
    if (balls.size > 500) balls.clear();
    balls.set(s + c, b = document.createElement('canvas')); b.width = b.height = 64;
    paint(b.getContext('2d'), [{ k: 'ball', x: 32, y: 32, r: 31, c, s, oc: outline(c, s)[0], ow: 1.6 }], 1);
  }
  return b;
}

const lines = new WeakMap();
/** An outline [['M', x, y], …, ['Z']] as a path. It is kept as long as the shape is. */
function pathOf(d) {
  let p = lines.get(d);
  if (!p) {
    lines.set(d, p = new Path2D());
    for (const [c, ...q] of d) if (c === 'M') p.moveTo(...q); else if (c === 'L') p.lineTo(...q); else if (c === 'C') p.bezierCurveTo(...q); else p.closePath();
  }
  return p;
}
/** A colour, or a gradient of a chart in its own place */
function fade(ctx, { g, p, stops }) {
  const [a, b, c, d, e] = p, f = g === 'lin' ? ctx.createLinearGradient(a, b, c, d) : ctx.createRadialGradient(d, e, 0, a, b, c);
  for (const [t, col, o] of stops) f.addColorStop(t, o < 1 ? col + Math.round(o * 255).toString(16).padStart(2, '0') : col);
  return f;
}

let spare;
/** A see-through shape with a fill and a line: both are drawn first, and then let the ground through together */
function asOne(ctx, i, k, ox, oy) {
  const q = around(i.d), m = i.w * (i.join ? 1 : Math.min(i.miter, 4)), x = Math.max(0, Math.floor(ox + k * (q[0] - m))), y = Math.max(0, Math.floor(oy + k * (q[1] - m)));
  const w = Math.min(ctx.canvas.width, Math.ceil(ox + k * (q[2] + m))) - x, h = Math.min(ctx.canvas.height, Math.ceil(oy + k * (q[3] + m))) - y;
  if (w <= 0 || h <= 0) return;
  spare ??= document.createElement('canvas');
  const g = spare.getContext('2d');
  if (spare.width < w || spare.height < h) { spare.width = Math.max(spare.width, w); spare.height = Math.max(spare.height, h); } else { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h); }
  paint(g, [{ ...i, o: 1 }], k, ox - x, oy - y);
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = i.o; ctx.drawImage(spare, 0, 0, w, h, x, y, w, h); ctx.globalAlpha = 1;
}

const K = .5523;
/**
 * Draw shapes. k: pixels per mm, ox and oy: where the corner of the page lies, in pixels.
 * quick: plain bonds and copied balls, for the moments in which a very large crystal moves.
 */
export function paint(ctx, items, k, ox = 0, oy = 0, quick = false) {
  const page = () => ctx.setTransform(k, 0, 0, k, ox, oy), outer = [];
  page();
  for (const i of items) {
    if (quick && i.k === 'ball') { ctx.drawImage(sprite(i.c, i.s), i.x - i.r * 1.032, i.y - i.r * 1.032, i.r * 2.064, i.r * 2.064); continue; }
    if (quick && i.k === 'rod') { ctx.beginPath(); ctx.moveTo(i.x, i.y); ctx.lineTo(i.x + i.ux * i.len, i.y + i.uy * i.len); ctx.strokeStyle = i.c; ctx.lineWidth = 2 * i.r; ctx.lineCap = 'butt'; ctx.stroke(); continue; }
    switch (i.k) {
      case 'ball':
        ctx.setTransform(k * i.r, 0, 0, k * i.r, ox + k * i.x, oy + k * i.y);
        if (i.mix) {
          for (const [c, a, b] of i.mix) { ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 1, a * 2 * Math.PI, b * 2 * Math.PI); ctx.closePath(); ctx.fillStyle = ballPaint(ctx, c, i.s); ctx.fill(); }
          ctx.beginPath(); ctx.arc(0, 0, 1, 0, 7);
        } else {
          ctx.beginPath();
          if (i.cut) { i.cut.forEach(([x, y], n) => n ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); } else ctx.arc(0, 0, 1, 0, 7);
          ctx.fillStyle = ballPaint(ctx, i.c, i.s); ctx.fill();
        }
        if (i.ow) { ctx.strokeStyle = i.oc; ctx.lineWidth = i.ow / i.r; ctx.lineJoin = 'round'; ctx.stroke(); }
        page();
        break;
      case 'rod': {
        const r = i.r, L = i.len / r, b = i.bulge, y = [-i.uy * i.side, i.ux * i.side];
        ctx.setTransform(k * r * i.ux, k * r * i.uy, k * r * y[0], k * r * y[1], ox + k * i.x, oy + k * i.y);
        ctx.beginPath(); ctx.moveTo(0, -1);
        ctx.bezierCurveTo(b * K, -1, b, -K, b, 0); ctx.bezierCurveTo(b, K, b * K, 1, 0, 1); ctx.lineTo(L, 1);
        ctx.bezierCurveTo(L + b * K, 1, L + b, K, L + b, 0); ctx.bezierCurveTo(L + b, -K, L + b * K, -1, L, -1); ctx.closePath();
        ctx.fillStyle = rodPaint(ctx, i.c, i.s, i.at); ctx.fill();
        if (i.ow) { ctx.beginPath(); ctx.moveTo(0, -1); ctx.lineTo(L, -1); ctx.moveTo(0, 1); ctx.lineTo(L, 1); ctx.strokeStyle = i.oc; ctx.lineWidth = i.ow / r; ctx.lineCap = 'butt'; ctx.stroke(); }
        page();
        break;
      }
      case 'poly':
        ctx.beginPath(); i.p.forEach(([x, y], n) => n ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath();
        if (i.f) { ctx.globalAlpha = i.o; ctx.fillStyle = i.f; ctx.fill(); ctx.globalAlpha = 1; }
        if (i.c) { ctx.strokeStyle = i.c; ctx.lineWidth = i.w; ctx.lineJoin = 'round'; ctx.stroke(); }
        break;
      case 'line':
        ctx.beginPath(); i.p.forEach(([x, y], n) => n ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
        ctx.strokeStyle = i.c; ctx.lineWidth = i.w; ctx.lineCap = i.cap ?? 'butt'; ctx.lineJoin = 'round';
        if (i.dash) ctx.setLineDash(i.dash);
        ctx.stroke();
        if (i.dash) ctx.setLineDash([]);
        break;
      case 'circle':
        ctx.beginPath(); ctx.arc(i.x, i.y, i.r, 0, 7);
        if (i.f) { ctx.fillStyle = i.f; ctx.fill(); }
        if (i.c) { ctx.strokeStyle = i.c; ctx.lineWidth = i.w; ctx.stroke(); }
        break;
      case 'box':
        ctx.beginPath(); ctx.roundRect(i.x, i.y, i.w, i.h, i.r);
        ctx.globalAlpha = i.o; ctx.fillStyle = i.f; ctx.fill(); ctx.globalAlpha = 1;
        if (i.c) { ctx.strokeStyle = i.c; ctx.lineWidth = i.lw; ctx.stroke(); }
        break;
      case 'text': {
        const a = i.rot * Math.PI / 180, cs = Math.cos(a), sn = Math.sin(a);
        ctx.globalAlpha = i.o ?? 1;
        for (const halo of i.halo ? [true, false] : [false]) for (const r of i.t.runs) {
          let x = r.x;
          for (const c of r.s) {
            const g = r.font.glyph(c), s = k * r.size, X = i.x + x * cs - r.dy * sn, Y = i.y + x * sn + r.dy * cs;
            ctx.setTransform(s * cs, s * sn, -s * sn, s * cs, ox + k * X, oy + k * Y);
            const p = glyphPath(r.font, g);
            if (halo) { ctx.strokeStyle = i.halo.c; ctx.lineWidth = i.halo.w / r.size; ctx.lineJoin = 'round'; ctx.stroke(p); } else { ctx.fillStyle = i.c; ctx.fill(p); }
            x += r.font.advance(g) * r.size;
          }
          if (r.bar) { ctx.setTransform(k * cs, k * sn, -k * sn, k * cs, ox + k * (i.x + r.x * cs - r.dy * sn), oy + k * (i.y + r.x * sn + r.dy * cs)); ctx.fillStyle = halo ? i.halo.c : i.c; ctx.fillRect(r.w * .1, -(r.font.caps + .17) * r.size, r.w * .8, .065 * r.size); }
        }
        ctx.globalAlpha = 1;
        page();
        break;
      }
      case 'clip': ctx.save(); ctx.beginPath(); ctx.rect(i.x, i.y, i.w, i.h); ctx.clip(); break;
      case '/clip': case '/cut': ctx.restore(); page(); break;
      // what follows is drawn at another place and size, up to '/t'
      case 't': outer.push([k, ox, oy]); ox += k * i.x; oy += k * i.y; k *= i.s; page(); break;
      case '/t': [k, ox, oy] = outer.pop(); page(); break;
      case 'cut': ctx.save(); ctx.clip(pathOf(i.d), i.rule ? 'evenodd' : 'nonzero'); break;
      case 'path': {
        if (i.o < 1 && i.f && i.c && i.w) { asOne(ctx, i, k, ox, oy); page(); break; }
        const p = pathOf(i.d);
        if (i.f) {
          ctx.globalAlpha = i.o * i.fo;
          if (i.f.g) { ctx.save(); ctx.clip(p, i.rule ? 'evenodd' : 'nonzero'); ctx.transform(...i.f.m); ctx.fillStyle = fade(ctx, i.f); ctx.fillRect(-1e5, -1e5, 2e5, 2e5); ctx.restore(); } else { ctx.fillStyle = i.f; ctx.fill(p, i.rule ? 'evenodd' : 'nonzero'); }
        }
        if (i.c && i.w) {
          ctx.globalAlpha = i.o * i.so; ctx.strokeStyle = i.c; ctx.lineWidth = i.w; ctx.lineCap = CAPS[i.cap]; ctx.lineJoin = JOINS[i.join]; ctx.miterLimit = i.miter;
          if (i.dash) { ctx.setLineDash(i.dash); ctx.lineDashOffset = i.off; }
          ctx.stroke(p);
          if (i.dash) { ctx.setLineDash([]); ctx.lineDashOffset = 0; }
          ctx.miterLimit = 10;
        }
        ctx.globalAlpha = 1;
        break;
      }
      case 'img': {
        const b = i.pic.at(k * Math.hypot(i.m[0], i.m[1]));
        if (!b) break;
        ctx.save(); ctx.globalAlpha = i.o; ctx.transform(...i.m); ctx.imageSmoothingEnabled = !i.sharp; ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(b, 0, 0, 1, 1);
        ctx.restore();
        break;
      }
    }
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

let table;
const crc = (bytes, from, to) => {
  table ??= Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? n >>> 1 ^ 0xedb88320 : n >>> 1; return n >>> 0; });
  let c = ~0;
  for (let i = from; i < to; i++) c = table[(c ^ bytes[i]) & 255] ^ c >>> 8;
  return ~c >>> 0;
};
const chunk = (type, data) => {
  const b = new Uint8Array(12 + data.length), v = new DataView(b.buffer);
  v.setUint32(0, data.length); [...type].forEach((c, i) => { b[4 + i] = c.charCodeAt(0); }); b.set(data, 8);
  v.setUint32(8 + data.length, crc(b, 4, 8 + data.length));
  return b;
};
/** Adds the resolution to a PNG, so that other programs give it the right size, and a text, if there is one. */
export function tagPng(png, dpi, note = '') {
  const phys = new Uint8Array(9), v = new DataView(phys.buffer), ppm = Math.round(dpi / .0254);
  v.setUint32(0, ppm); v.setUint32(4, ppm); phys[8] = 1;
  const parts = [chunk('pHYs', phys)];
  if (note) parts.push(chunk('iTXt', new TextEncoder().encode(`crystal-figure-lab\0\0\0\0\0${note}`)));
  const at = 33, out = new Uint8Array(png.length + parts.reduce((s, p) => s + p.length, 0));
  out.set(png.subarray(0, at)); let p = at;
  for (const c of parts) { out.set(c, p); p += c.length; }
  out.set(png.subarray(at), p);
  return out;
}

/** The page as a PNG file. Browsers limit the size of a canvas, so very large pages at high resolution fail with a message. */
export async function toPng(page, dpi, { clear = false, note = '' } = {}) {
  const k = dpi / 25.4, w = Math.round(page.w * k), h = Math.round(page.h * k), c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d'), fail = () => new Error(`${w} × ${h} pixels are more than this browser can draw. Choose a lower resolution, or save a PDF, which has none.`);
  if (!ctx || w > 32000 || h > 32000) throw fail();
  if (!clear) { ctx.fillStyle = page.bg; ctx.fillRect(0, 0, w, h); }
  paint(ctx, page.items, k);
  const blob = await new Promise(ok => { try { c.toBlob(ok, 'image/png'); } catch { ok(null); } });
  if (!blob) throw fail();
  return tagPng(new Uint8Array(await blob.arrayBuffer()), dpi, note);
}
