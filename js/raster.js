// SPDX-License-Identifier: GPL-3.0-or-later
// Pictures made of pixels: what a PNG or JPEG file says about itself, and how it goes into a PDF without losing anything.
import { unpack } from './bytes.js';

/** What kind of file these bytes are, by how they begin: pdf, svg, png, jpg, gif, webp, bmp, avif, tiff, eps, emf or '' */
export function kindOf(b) {
  const t = String.fromCharCode(...b.subarray(0, 1024)), four = t.slice(0, 4);
  if (t.includes('%PDF-')) return 'pdf';
  if (four === '\x89PNG') return 'png';
  if (t.startsWith('\xff\xd8\xff')) return 'jpg';
  if (four === 'GIF8') return 'gif';
  if (four === 'RIFF' && t.slice(8, 12) === 'WEBP') return 'webp';
  if (t.slice(4, 8) === 'ftyp' && /avif|avis|mif1/.test(t.slice(8, 40))) return 'avif';
  if (four === 'II*\0' || four === 'MM\0*') return 'tiff';
  if (t.startsWith('%!PS') || t.startsWith('\xc5\xd0\xd3\xc6')) return 'eps';
  if (t.startsWith('BM') && b.length > 54) return 'bmp';
  if (t.startsWith('\x01\0\0\0') && t.slice(40, 44) === ' EMF') return 'emf';
  if (/<svg[\s>]/i.test(t) || (/^(?:\xef\xbb\xbf|\s)*<(?:\?xml|!DOCTYPE|!--)/.test(t) && /<svg[\s>]/i.test(new TextDecoder().decode(b.subarray(0, 40000))))) return 'svg';
  return '';
}

const view = b => new DataView(b.buffer, b.byteOffset, b.byteLength);

/** The parts of a PNG file: {w, h, depth, color, lace, dpi, plte, trns, idat} */
export function readPng(b) {
  const v = view(b), out = { idat: [], dpi: 0 };
  for (let p = 8; p + 12 <= b.length;) {
    const n = v.getUint32(p), type = String.fromCharCode(...b.subarray(p + 4, p + 8)), d = b.subarray(p + 8, p + 8 + n);
    if (type === 'IHDR') Object.assign(out, { w: v.getUint32(p + 8), h: v.getUint32(p + 12), depth: d[8], color: d[9], lace: d[12] });
    else if (type === 'PLTE') out.plte = d; else if (type === 'tRNS') out.trns = d; else if (type === 'IDAT') out.idat.push(d);
    else if (type === 'pHYs' && d[8] === 1) out.dpi = v.getUint32(p + 8) * .0254;
    else if (type === 'IEND') break;
    p += 12 + n;
  }
  if (!out.w || !out.idat.length) throw new Error('This PNG file is damaged.');
  return out;
}

/** The size of a JPEG file, its colours, its resolution, and how a camera turned it: {w, h, parts, dpi, turned, adobe} */
export function readJpg(b) {
  const v = view(b), out = { dpi: 0, turned: 1 };
  for (let p = 2; p + 4 < b.length;) {
    if (b[p] !== 0xff) { p++; continue; }
    const m = b[p + 1];
    if (m === 0xff) { p++; continue; }
    if (m === 0xd8 || m === 1 || (m >= 0xd0 && m <= 0xd7)) { p += 2; continue; }
    if (m === 0xda || m === 0xd9) break;
    const n = v.getUint16(p + 2), d = p + 4, tag = k => String.fromCharCode(...b.subarray(d, d + k));
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) Object.assign(out, { h: v.getUint16(d + 1), w: v.getUint16(d + 3), parts: b[d + 5], depth: b[d] });
    else if (m === 0xe0 && tag(4) === 'JFIF' && (b[d + 7] === 1 || b[d + 7] === 2)) out.dpi = v.getUint16(d + 8) * (b[d + 7] === 2 ? 2.54 : 1);
    else if (m === 0xee && tag(5) === 'Adobe') out.adobe = true;
    else if (m === 0xe1 && tag(4) === 'Exif') {
      try {
        const t = d + 6, le = v.getUint16(t) === 0x4949, at = t + v.getUint32(t + 4, le);
        for (let i = 0, k = v.getUint16(at, le); i < k; i++) if (v.getUint16(at + 2 + 12 * i, le) === 0x112) out.turned = v.getUint16(at + 10 + 12 * i, le);
      } catch { /* notes of a camera that make no sense */ }
    }
    p += 2 + n;
  }
  if (!out.w) throw new Error('This JPEG file is damaged.');
  return out;
}

/** The pixels of a PNG as [red, green, blue, opacity] bytes. 16 bits become 8. */
export async function pixels(png) {
  const { w, h, depth, color, lace, plte, trns } = png, ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[color], bpp = Math.max(1, ch * depth / 8), raw = await unpack(join(png.idat)), out = new Uint8Array(w * h * 4).fill(255);
  let p = 0;
  const pass = (x0, y0, dx, dy) => {
    const W = Math.ceil((w - x0) / dx), H = Math.ceil((h - y0) / dy), row = Math.ceil(W * ch * depth / 8);
    if (W <= 0 || H <= 0) return;
    let old = new Uint8Array(row);
    for (let y = 0; y < H; y++) {
      const kind = raw[p++], l = raw.slice(p, p + row); p += row;
      for (let i = 0; i < row; i++) {
        const a = i >= bpp ? l[i - bpp] : 0, b = old[i], c = i >= bpp ? old[i - bpp] : 0;
        if (kind === 1) l[i] += a; else if (kind === 2) l[i] += b; else if (kind === 3) l[i] += a + b >> 1;
        else if (kind === 4) { const q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c); l[i] += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      }
      old = l;
      for (let x = 0; x < W; x++) {
        const o = 4 * ((y0 + y * dy) * w + x0 + x * dx), get = c => { const i = x * ch + c; return depth === 8 ? l[i] : depth === 16 ? l[2 * i] : l[i * depth >> 3] >> 8 - depth - (i * depth & 7) & (1 << depth) - 1; };
        if (color === 3) { const q = get(0); out.set(plte.subarray(3 * q, 3 * q + 3), o); if (trns && q < trns.length) out[o + 3] = trns[q]; continue; }
        const max = depth < 8 ? 255 / ((1 << depth) - 1) : 1;
        if (color === 0 || color === 4) { out[o] = out[o + 1] = out[o + 2] = get(0) * max; if (color === 4) out[o + 3] = get(1); else if (trns && get(0) === (depth === 16 ? trns[0] : trns[1])) out[o + 3] = 0; } else {
          for (let c = 0; c < 3; c++) out[o + c] = get(c);
          if (color === 6) out[o + 3] = get(3); else if (trns && [0, 1, 2].every(c => get(c) === (depth === 16 ? trns[2 * c] : trns[2 * c + 1]))) out[o + 3] = 0;
        }
      }
    }
  };
  if (lace) for (const q of [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]]) pass(...q); else pass(0, 0, 1, 1);
  return out;
}
const join = l => { if (l.length === 1) return l[0]; const out = new Uint8Array(l.reduce((s, x) => s + x.length, 0)); let p = 0; for (const x of l) { out.set(x, p); p += x.length; } return out; };

/** A PNG or JPEG file as an object for a PDF. add, stream: as toPdf gives them */
export async function pdfImage(bytes, type, { add, stream, ref }) {
  const say = (w, h, space, depth, more = '') => `/Type/XObject/Subtype/Image/Width ${w}/Height ${h}/ColorSpace${space}/BitsPerComponent ${depth}${more}`;
  if (type === 'jpg') {
    const j = readJpg(bytes);
    // Photoshop stores the four printing colours upside down
    return stream(say(j.w, j.h, { 1: '/DeviceGray', 3: '/DeviceRGB', 4: '/DeviceCMYK' }[j.parts], 8, '/Filter/DCTDecode' + (j.parts === 4 && j.adobe ? '/Decode[1 0 1 0 1 0 1 0]' : '')), bytes, true);
  }
  const p = readPng(bytes);
  if (!p.lace && !p.trns && p.color < 4) {              // the packed pixels can stay as they are
    const n = p.color === 2 ? 3 : 1, table = p.color === 3 ? `[/Indexed/DeviceRGB ${p.plte.length / 3 - 1}<${[...p.plte].map(x => x.toString(16).padStart(2, '0')).join('')}>]` : n === 3 ? '/DeviceRGB' : '/DeviceGray';
    return stream(say(p.w, p.h, table, p.depth, `/Filter/FlateDecode/DecodeParms<</Predictor 15/Colors ${n}/BitsPerComponent ${p.depth}/Columns ${p.w}>>`), join(p.idat), true);
  }
  const all = await pixels(p), n = p.w * p.h, rgb = new Uint8Array(3 * n), see = new Uint8Array(n);
  let clear = false;
  for (let i = 0; i < n; i++) { rgb[3 * i] = all[4 * i]; rgb[3 * i + 1] = all[4 * i + 1]; rgb[3 * i + 2] = all[4 * i + 2]; see[i] = all[4 * i + 3]; if (see[i] < 255) clear = true; }
  const mask = clear ? `/SMask ${ref(add(await stream(say(p.w, p.h, '/DeviceGray', 8), see)))}` : '';
  return stream(say(p.w, p.h, '/DeviceRGB', 8, mask), rgb);
}
