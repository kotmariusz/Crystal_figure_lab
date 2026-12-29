// SPDX-License-Identifier: GPL-3.0-or-later
// Vectors, 3 × 3 matrices and unit cells, as plain arrays, so the tests can run them in Node.
// A cell is a matrix whose rows are the vectors a, b and c in Å.

export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = a => Math.hypot(a[0], a[1], a[2]);
export const unit = a => mul(a, 1 / (norm(a) || 1));
export const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
export const RAD = Math.PI / 180;

/** Row vector times matrix. With a cell it turns fractions into Å, with its inverse Å into fractions. */
export const vm = (v, m) => [
  v[0] * m[0][0] + v[1] * m[1][0] + v[2] * m[2][0],
  v[0] * m[0][1] + v[1] * m[1][1] + v[2] * m[2][1],
  v[0] * m[0][2] + v[1] * m[1][2] + v[2] * m[2][2]];
/** Matrix times column vector, as for a symmetry operation on fractions. */
export const mv = (m, v) => [dot(m[0], v), dot(m[1], v), dot(m[2], v)];
export const mm = (a, b) => a.map(r => vm(r, b));
export const transpose = m => [0, 1, 2].map(i => [m[0][i], m[1][i], m[2][i]]);
export const det = m => dot(m[0], cross(m[1], m[2]));

export function inverse(m) {
  const d = det(m);
  if (!Number.isFinite(1 / d) || Math.abs(d) < 1e-12) throw new Error('These three vectors lie in one plane, so they span no volume.');
  return transpose([cross(m[1], m[2]), cross(m[2], m[0]), cross(m[0], m[1])].map(r => mul(r, 1 / d)));
}

/** Reciprocal vectors a*, b*, c* as rows, without the 2π: a · a* = 1. */
export const reciprocal = cell => transpose(inverse(cell));

/** Lengths in Å and angles in degrees -> cell with a along x and b in the xy plane. */
export function cellFrom(a, b, c, alpha, beta, gamma) {
  // cos 90° is not exactly zero on a computer; round it, so right angles stay right
  const cos = x => { const v = Math.cos(x * RAD); return Math.abs(v) < 1e-12 ? 0 : v; };
  const ca = cos(alpha), cb = cos(beta), cg = cos(gamma), sg = Math.sin(gamma * RAD);
  const y = (ca - cb * cg) / sg, z2 = 1 - cb * cb - y * y;
  if (!(a > 0 && b > 0 && c > 0)) throw new Error('The three lengths of a cell must be larger than zero.');
  if (!(sg > 1e-6) || !(z2 > 1e-8)) throw new Error('No cell has these three angles. Each must be smaller than the sum of the other two, and all three together smaller than 360°.');
  return [[a, 0, 0], [b * cg, b * sg, 0], [c * cb, c * y, c * Math.sqrt(z2)]];
}

const angle = (u, v) => Math.acos(clamp(dot(u, v) / (norm(u) * norm(v)), -1, 1)) / RAD;
/** [a, b, c, α, β, γ] of a cell */
export const cellParams = m => [norm(m[0]), norm(m[1]), norm(m[2]), angle(m[1], m[2]), angle(m[0], m[2]), angle(m[0], m[1])];

/** Fraction moved into 0 … 1, where 0.9999999 counts as 0. */
export const wrap1 = x => { const y = x - Math.floor(x); return y > 1 - 1e-6 || y < 1e-9 ? 0 : y; };
/** The same difference of fractions, as short as possible: each part between -½ and ½. */
export const nearest = d => d.map(x => x - Math.round(x));

/** [u v w] in lattice vectors -> unit vector in Å */
export const direction = (uvw, cell) => unit(vm(uvw, cell));
/** Normal of the lattice planes (h k l) */
export const planeNormal = (hkl, cell) => unit(vm(hkl, reciprocal(cell)));

const RATIOS = [];
for (const d of [1, 2, 3, 4, 6, 8, 12]) for (let n = 0; n <= d; n++) if (d === 1 || n % d) RATIOS.push([n / d, n, d]);
/** 0.3333 -> 1/3 when it is one of the fractions of crystallography, otherwise null */
export function asRatio(x, eps = 6e-5) {
  const a = Math.abs(x), w = Math.floor(a + eps), f = a - w;
  const r = RATIOS.find(q => Math.abs(q[0] - f) < eps);
  if (!r) return null;
  const n = r[1] + w * r[2];
  return (x < 0 && n ? '-' : '') + (r[2] === 1 ? `${n}` : `${n}/${r[2]}`);
}

/** Read a number the way people type it: 2.5, 2,5, 1/3, -1/2, .25. NaN if it is none. */
export function readNumber(text) {
  const s = String(text).trim().replace(/[−–]/g, '-').replace(',', '.').replace(/\s+/g, '');
  if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?(\/\d+\.?\d*)?$/i.test(s)) return NaN;
  const [p, q] = s.split('/');
  return q === undefined ? parseFloat(p) : parseFloat(p) / parseFloat(q);
}

/** 2.50000001 -> "2.5": at most n decimals, no trailing zeros, a real minus stays a hyphen for input fields */
export const show = (x, n = 3) => { const s = (+x).toFixed(n); return (n ? s.replace(/\.?0+$/, '') : s).replace(/^-0$/, '0'); };

/** [x0, y0, x1, y1] around an outline. Control points count, so for curves it may be a little too large. */
export function around(d, b = [Infinity, Infinity, -Infinity, -Infinity]) {
  for (const c of d) for (let i = 1; i < c.length; i += 2) { if (c[i] < b[0]) b[0] = c[i]; if (c[i] > b[2]) b[2] = c[i]; if (c[i + 1] < b[1]) b[1] = c[i + 1]; if (c[i + 1] > b[3]) b[3] = c[i + 1]; }
  return b;
}
