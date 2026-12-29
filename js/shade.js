// SPDX-License-Identifier: GPL-3.0-or-later
// Colours, and the shading that makes a circle look like a ball and a strip like a rod.
// The screen, SVG and PDF all draw the same colour stops, so a figure looks the same everywhere.
import { clamp } from './vec.js';

export const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
export const hex = c => '#' + c.map(x => Math.round(clamp(x, 0, 1) * 255).toString(16).padStart(2, '0')).join('');
/** t = 0: a, t = 1: b */
export const mix = (a, b, t) => { const p = rgb(a), q = rgb(b); return hex(p.map((x, i) => x + (q[i] - x) * t)); };
/** Darker by k (0 … 1.2), and richer rather than greyer: yellow turns to amber, not to olive */
export const dark = (c, k) => hex(rgb(c).map(x => x ** (1 + .9 * k) * (1 - .28 * k)));
const light = (c, t) => mix(c, '#ffffff', t);
/** How bright a colour looks, 0 … 1 */
export const luma = c => { const [r, g, b] = rgb(c); return .299 * r + .587 * g + .114 * b; };

/** Where the light falls on a ball, seen from the upper left, in units of its radius (y downwards) */
export const FOCUS = { shiny: [-.33, -.4], soft: [-.25, -.32], flat: [0, 0] };

/** Colours from the lit point (0) to the edge (1) */
export function ballStops(c, look) {
  if (look === 'flat') return [[0, c], [1, c]];
  if (look === 'soft') return [[0, light(c, .42)], [.45, light(c, .08)], [.75, dark(c, .16)], [1, dark(c, .5)]];
  return [[0, light(c, .88)], [.13, light(c, .58)], [.42, light(c, .14)], [.7, dark(c, .08)], [.89, dark(c, .4)], [1, dark(c, .7)]];
}

/** Colours across a rod, from its lit side (0) to the other side (1). at: 0 (light along the rod) … 3 (from the side) */
export function rodStops(c, look, at) {
  if (look === 'flat') return [[0, c], [1, c]];
  const h = .5 - .085 * at, k = look === 'soft' ? .6 : 1;
  return [[0, dark(c, .55 * k)], [h / 2, light(c, .04)], [h, light(c, .55 * k)], [(h + 1) / 2, dark(c, .12 * k)], [1, dark(c, .78 * k)]];
}

/** Outline: colour, and width in mm */
export const outline = (c, look) => look === 'flat' ? ['#111111', .18] : [dark(c, 1.15), .1];
