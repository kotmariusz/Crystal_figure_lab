// SPDX-License-Identifier: GPL-3.0-or-later
// Text in a figure. A few marks as in LaTeX work everywhere: MoS_2, 10^{-3}, P6_3/mmc, \bar{1}, \alpha, \i{a}, \b{bold}.
import { font, fontFor } from './font.js';

const SUB = '₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎ₐₑₒₓₕₖₗₘₙₚₛₜ', SUB_IS = '0123456789+−=()aeoxhklmnpst';
const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ⁿⁱ', SUP_IS = '0123456789+−=()ni';
const SIGN = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', phi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
  AA: 'Å', angstrom: 'Å', degree: '°', circ: '°', times: '×', pm: '±', cdot: '·', approx: '≈', leq: '≤', geq: '≥', rightarrow: '→', to: '→', parallel: '∥', perp: '⊥', langle: '⟨', rangle: '⟩', infty: '∞', prime: '′'
};

/** -> [{s, b, i, level: -1 | 0 | 1, bar}] */
export function parseRich(text) {
  const out = [], t = String(text ?? '').normalize('NFC').replaceAll('\u212b', 'Å');
  const put = (s, st) => {
    const l = out.at(-1);
    if (l && l.b === st.b && l.i === st.i && l.level === st.level && !l.bar && !st.bar) l.s += s; else out.push({ s, b: st.b, i: st.i, level: st.level, bar: st.bar });
  };
  const run = (k, end, st) => {
    while (k < t.length) {
      const c = t[k];
      if (c === '}') { if (end) return k + 1; put(c, st); k++; continue; }
      // the next piece: {…} or a single letter or \name
      const piece = (j, s2) => {
        while (t[j] === ' ') j++;
        if (j >= t.length) return j;
        if (t[j] === '{') return run(j + 1, true, s2);
        if (t[j] === '\\') return run1(j, s2);
        put(t[j], s2);
        return j + 1;
      };
      const run1 = (j, s2) => {
        const m = /^\\([A-Za-z]+)/.exec(t.slice(j));
        if (!m) { if (j + 1 < t.length) put(t[j + 1], s2); return j + 2; }
        const w = m[1], n = j + m[0].length;
        if (w === 'bar' || w === 'overline') return piece(n, { ...s2, bar: true });
        if (w === 'i' || w === 'it' || w === 'mathit' || w === 'textit') return piece(n, { ...s2, i: true });
        if (w === 'b' || w === 'bf' || w === 'mathbf' || w === 'textbf') return piece(n, { ...s2, b: true });
        if (w === 'rm' || w === 'mathrm' || w === 'text') return t[n] === '{' ? piece(n, { ...s2, i: false }) : n;
        if (SIGN[w]) { put(SIGN[w], s2); return n; }
        put(m[0], s2);
        return n;
      };
      if (c === '\\') { k = run1(k, st); continue; }
      if ((c === '_' || c === '^') && k + 1 < t.length && t[k + 1] !== ' ') { k = piece(k + 1, { ...st, level: c === '_' ? -1 : 1 }); continue; }
      if (c === '{') { k = run(k + 1, true, st); continue; }
      if (c === '$') { k++; continue; }
      const a = SUB.indexOf(c), b = SUP.indexOf(c);
      if (a >= 0) put(SUB_IS[a], { ...st, level: -1 });
      else if (b >= 0) put(SUP_IS[b], { ...st, level: 1 });
      else if (c === '\u0305' || c === '\u0304') {       // a line above the letter before
        const l = out.at(-1);
        if (l && !l.bar) { const last = [...l.s].at(-1); l.s = l.s.slice(0, -last.length); if (!l.s) out.pop(); put(last, { b: l.b, i: l.i, level: l.level, bar: true }); }
      } else { const u = t.codePointAt(k), ch = String.fromCodePoint(u); put(ch, st); k += ch.length - 1; }
      k++;
    }
    return k;
  };
  run(0, false, { b: false, i: false, level: 0, bar: false });
  return out;
}

const SMALL = .68, DOWN = .17, UP = .36;
export const PT = 25.4 / 72;                           // one point in mm

/**
 * Text set in one line: {w, up, down, size, runs: [{s, x, dy, size, font, w, bar}]}. All lengths in mm, dy downwards.
 * size in points; st: {family, bold, italic}
 */
export function setText(text, size, { family = 'sans', bold = false, italic = false } = {}) {
  const mm = size * PT, runs = [];
  let x = 0, up = font(family).caps * mm, down = 0;
  for (const r of parseRich(text)) {
    const style = r.b || bold ? 'b' : r.i !== italic ? 'i' : 'r', k = r.level ? SMALL : 1, dy = r.level < 0 ? DOWN * mm : r.level > 0 ? -UP * mm : 0;
    let part = null;
    for (const c of r.s) {                             // a new run where another font has to help out
      const f = fontFor(c, family, style);
      if (!part || part.font !== f) runs.push(part = { s: '', x, dy, size: mm * k, font: f, w: 0, bar: r.bar });
      part.s += c;
      const w = f.advance(f.glyph(c)) * mm * k;
      part.w += w; x += w;
    }
    up = Math.max(up, font(family).caps * mm * k - dy);
    down = Math.max(down, (/[gjpqyμρφβηξ,;()[\]_Q]/.test(r.s) ? .21 : 0) * mm * k + dy);
  }
  return { w: x, up, down, size: mm, runs };
}

/** The same in several lines, none of them wider than w (mm), as far as the words allow. Marks such as \i{a b} stay in one piece. */
export function setLines(text, size, w, st) {
  const words = [''];
  let deep = 0;
  for (const c of text.trim()) { if (c === '{') deep++; else if (c === '}') deep--; if (c === ' ' && deep <= 0) { if (words.at(-1)) words.push(''); } else words[words.length - 1] += c; }
  const out = [];
  let line = '';
  for (const q of words) { const more = line ? `${line} ${q}` : q; if (line && setText(more, size, st).w > w) { out.push(line); line = q; } else line = more; }
  return [...out, line].map(l => setText(l, size, st));
}

const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** The same marks for a web page */
export const toHtml = text => parseRich(text).map(r => {
  let s = esc(r.s);
  if (r.bar) s = `<span class="over">${s}</span>`;
  if (r.i) s = `<i>${s}</i>`;
  if (r.b) s = `<b>${s}</b>`;
  return r.level < 0 ? `<sub>${s}</sub>` : r.level > 0 ? `<sup>${s}</sup>` : s;
}).join('');

/** Without any marks, for file names and titles: MoS2 */
export const toPlain = text => parseRich(text).map(r => r.s).join('');
export { esc };
