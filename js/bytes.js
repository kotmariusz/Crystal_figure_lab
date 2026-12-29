// SPDX-License-Identifier: GPL-3.0-or-later
// Bytes: packing and unpacking them, and writing them as text for saved figures.

const through = async (data, s) => new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(s)).arrayBuffer());
export const unpackWith = (data, format) => through(data, new DecompressionStream(format));
/** Compress, where the browser can */
export const pack = async data => typeof CompressionStream === 'undefined' ? null : through(data, new CompressionStream('deflate'));

export async function unpack(data) {
  try { return await through(data, new DecompressionStream('deflate')); } catch {
    // some programs leave a byte too many at the end, or no checksum: take what comes before the error
    const s = new DecompressionStream('deflate'), w = s.writable.getWriter(), r = s.readable.getReader(), out = [];
    w.write(data).catch(() => {}); w.close().catch(() => {});
    try { for (;;) { const { done, value } = await r.read(); if (done) break; out.push(value); } } catch { /* the end */ }
    if (!out.length) throw new Error('A part of this file is damaged.');
    const all = new Uint8Array(out.reduce((n, x) => n + x.length, 0)); let p = 0;
    for (const x of out) { all.set(x, p); p += x.length; }
    return all;
  }
}

/** Every byte as one character, and back */
export function toText(b) { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192)); return s; }
export function toBytes(s) { const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 255; return b; }

export const toBase64 = b => btoa(toText(b));
export const fromBase64 = s => toBytes(atob(s));
