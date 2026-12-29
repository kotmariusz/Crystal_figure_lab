// SPDX-License-Identifier: GPL-3.0-or-later
// A figure as a part of a document: where the text stands on the page, how large a figure is that fills a share of it,
// how large the letters of the text are, and the lines that put the figure there with LaTeX. Lengths in mm.
import { font } from './font.js';
import { parseRich, PT } from './text.js';
import { readNumber } from './vec.js';

/** One point of TeX. There are 72.27 of them in an inch, not 72. */
export const TEX = 25.4 / 72.27;
/** "25", "2,5 cm", "1in", "345pt" -> mm. A number alone counts as mm, pt are those of TeX as \the\textwidth prints them. */
export function readLength(t) {
  const m = /^\s*(.*?)\s*(mm|cm|in|pt|bp)?\s*$/i.exec(t);
  return m ? readNumber(m[1]) * { mm: 1, cm: 10, in: 25.4, pt: TEX, bp: PT }[(m[2] ?? 'mm').toLowerCase()] : NaN;
}

/** What journals ask for: name, width of a figure in mm, size of the letters in points */
export const JOURNALS = {
  els1: ['Elsevier, one column', 90, 7], els15: ['Elsevier, one and a half', 140, 7], els2: ['Elsevier, two columns', 190, 7], nat1: ['Nature, one column', 89, 7], nat2: ['Nature, two columns', 183, 7],
  acs1: ['ACS, one column', 84.6, 7], acs2: ['ACS, two columns', 177.8, 7], aps1: ['Physical Review, one column', 86, 8], two: ['Two columns', 178, 8]
};
export const PAGES = { A4: [210, 297], Letter: [215.9, 279.4], A5: [148, 210], B5: [176, 250] };
export const BASES = [10, 11, 12];

// Measured in TeX Live: [left margin, top margin, width and height of the text] in points, for 10, 11 and 12 pt
const CLASSES = {
  article: { A4: [[125.27, 126.27, 345, 598], [118.27, 127.27, 360, 595.8], [103.27, 129.27, 390, 592]], Letter: [[134.27, 125.27, 345, 550], [126.27, 130.27, 360, 541.4], [111.27, 126.27, 390, 548.5]], A5: [[72.27, 128.27, 276, 346], [72.27, 126.27, 276, 351], [72.27, 129.27, 276, 345.5]], B5: [[77.27, 125.27, 345, 466], [72.27, 128.27, 356, 459.8], [72.27, 128.27, 356, 461.5]] },
  two: { A4: [[72.27, 126.27, 452, 598], [72.27, 127.27, 452, 595.8], [72.27, 129.27, 452, 592]], Letter: [[72.27, 125.27, 469, 550], [72.27, 130.27, 469, 541.4], [72.27, 126.27, 469, 548.5]] },
  koma: { A4: [[112.033, 105.631, 373.442, 538], [89.626, 84.505, 418.256, 595.8], [74.688, 70.421, 448.131, 635.5]], Letter: [[153.574, 132.495, 307.148, 406], [131.635, 113.567, 351.026, 459.8], [115.18, 99.371, 383.934, 505]], A5: [[42.11, 39.834, 336.881, 490], [45.118, 42.679, 330.865, 473.4], [48.589, 45.962, 323.924, 461.5]], B5: [[83.461, 79.035, 333.846, 478], [62.596, 59.277, 375.576, 541.4], [46.947, 44.457, 406.874, 592]] }
};
export const KINDS = { article: 'LaTeX: article, report, book', two: 'LaTeX: article in two columns', koma: 'LaTeX: KOMA-Script', m25: '2.5 cm on every side', own: 'My own' };

/** Letter sizes of LaTeX in points, for text of 10, 11 and 12 pt */
export const LETTERS = { normalsize: [10, 10.95, 12], small: [9, 10, 10.95], footnotesize: [8, 9, 10], scriptsize: [7, 8, 8], tiny: [5, 6, 6] };
export const letterSize = fit => LETTERS[fit.letters]?.[BASES.indexOf(fit.base)] ?? null;

const round = (x, n = 2) => +x.toFixed(n);
export const pageName = ({ w, h }) => Object.keys(PAGES).find(k => Math.abs(PAGES[k][0] - w) < .3 && Math.abs(PAGES[k][1] - h) < .3) ?? 'own';

/** The margins that belong to a kind of document, or null when they are not known for this paper */
export function marginsFor(kind, fit) {
  if (kind === 'm25') return { left: 25, right: 25, top: 25, bottom: 25, cols: 1 };
  const m = CLASSES[kind]?.[pageName(fit)]?.[Math.max(0, BASES.indexOf(fit.base))];
  if (!m) return null;
  const [left, top, w, h] = m.map(x => x * TEX);
  return { left: round(left), top: round(top), right: round(fit.w - left - w), bottom: round(fit.h - top - h), cols: kind === 'two' ? 2 : 1, sep: round(10 * TEX) };
}

export const FIT = { on: false, w: 210, h: 297, kind: 'article', base: 11, ...marginsFor('article', { w: 210, h: 297, base: 11 }), across: true, width: 75, height: 35, of: 'text', letters: 'footnotesize' };

/** Lengths in the document: text {x, y, w, h}, column: its width, and what 100 % means for the figure */
export function measures(f) {
  const text = { x: f.left, y: f.top, w: Math.max(10, f.w - f.left - f.right), h: Math.max(10, f.h - f.top - f.bottom) }, column = (text.w - (f.cols - 1) * f.sep) / f.cols, wide = f.cols < 2 || f.across;
  const full = f.of === 'page' ? [f.w, f.h] : [wide ? text.w : column, text.h];
  return { text, column, wide, full, w: round(full[0] * f.width / 100), h: round(full[1] * f.height / 100) };
}

/** Text with marks as LaTeX writes it: MoS_2 -> MoS$_{2}$ */
export function toLatex(t) {
  const SIGN = { α: 'alpha', β: 'beta', γ: 'gamma', δ: 'delta', ε: 'varepsilon', ζ: 'zeta', η: 'eta', θ: 'theta', κ: 'kappa', λ: 'lambda', μ: 'mu', ν: 'nu', ξ: 'xi', π: 'pi', ρ: 'rho', σ: 'sigma', τ: 'tau', φ: 'varphi', χ: 'chi', ψ: 'psi', ω: 'omega', Γ: 'Gamma', Δ: 'Delta', Θ: 'Theta', Λ: 'Lambda', Ξ: 'Xi', Π: 'Pi', Σ: 'Sigma', Φ: 'Phi', Ψ: 'Psi', Ω: 'Omega', '×': 'times', '±': 'pm', '·': 'cdot', '≈': 'approx', '≤': 'leq', '≥': 'geq', '→': 'rightarrow', '∥': 'parallel', '⊥': 'perp', '⟨': 'langle', '⟩': 'rangle', '∞': 'infty', '′': 'prime', '°': 'circ' };
  const PLAIN = { '&': '\\&', '%': '\\%', '#': '\\#', _: '\\_', '{': '\\{', '}': '\\}', $: '\\$', '~': '\\textasciitilde{}', '^': '\\textasciicircum{}', '\\': '\\textbackslash{}', Å: '\\AA{}', '−': '$-$', '\u00a0': '~' };
  const math = s => [...s].map(c => c === 'Å' ? '\\text{\\AA}' : c === '°' ? '^\\circ' : c === '−' ? '-' : SIGN[c] ? `\\${SIGN[c]} ` : /[&%#_{}$]/.test(c) ? '\\' + c : c).join('').trim();
  return parseRich(t).map(r => {
    if (r.bar) return `$\\bar{${math(r.s)}}$`;
    if (r.level) return `$${r.level < 0 ? '_' : '^'}{${/^[a-zA-Z]{2,}$/.test(r.s) ? `\\mathrm{${r.s}}` : math(r.s)}}$`;
    if (r.i && /^[a-zA-Z]$/.test(r.s)) return `$${r.s}$`;
    const s = [...r.s].map(c => c === '°' ? '$^\\circ$' : SIGN[c] ? `$\\${SIGN[c]}$` : PLAIN[c] ?? c).join('');
    return r.i ? `\\textit{${s}}` : r.b ? `\\textbf{${s}}` : s;
  }).join('');
}

/** The lines for the document. parts: [[letter, caption], …] of the views */
export function latexCode(fit, file, title, parts) {
  const f = fit.on ? fit : null, m = f && measures(f), star = f && f.cols > 1 && f.across ? '*' : '', share = x => +(x / 100).toFixed(4);
  const width = f ? `[width=${share(f.width) === 1 ? '' : share(f.width)}\\${f.of === 'page' ? 'paperwidth' : m.wide ? 'textwidth' : 'columnwidth'}]` : '';
  const named = parts.filter(p => p[1].trim()), low = t => t.replace(/^(Along|Normal to|Tilted)\b/, x => x.toLowerCase()), all = named.map(([l, t]) => `${l ? l + ' ' : ''}${toLatex(low(t))}`).join(', ');
  const words = [toLatex(title), all].filter(Boolean).join(': ') || 'What the figure shows';
  return `\\begin{figure${star}}[t]\n  \\centering\n  \\includegraphics${width}{${file}}\n  \\caption{${words}.}\n  \\label{fig:${file.replace(/\.\w+$/, '').replace(/[^\w-]+/g, '-').toLowerCase()}}\n\\end{figure${star}}`;
}

/* ---------- the page around the figure, to compare sizes ---------- */

const WORDS = 'Layered crystals consist of sheets that are held together by weak forces. Inside a sheet the atoms form strong bonds, while between two sheets there is a gap that no bond crosses. The height of this gap decides how easily the sheets slide over each other, and how strongly the electrons of one sheet notice those of the next. A crystal of this kind can be split into thinner and thinner pieces, down to a single sheet, whose properties differ from those of the whole crystal. This text stands here only to show the size of its letters next to those of the figure.'.split(' ');

/** Lines of text of a width, as shapes: from word number `from` on, down to y1. -> {items, next} */
function column(x, y0, w, y1, size, f, c, from) {
  const items = [], mm = size * PT, step = mm * 1.2, gap = f.advance(f.glyph(' ')) * mm;
  let n = from, y = y0 + mm * .75, first = true;
  while (y < y1) {
    const words = [], indent = first ? 1.5 * mm : 0; let sum = indent, end = false;
    while (!end) { const s = WORDS[n % WORDS.length], l = f.width(s) * mm; if (words.length && sum + l + words.length * gap > w) break; words.push([s, l]); sum += l; n++; end = n % WORDS.length === 0; }
    const air = end || words.length < 2 ? gap : (w - sum) / (words.length - 1);
    let at = indent;
    items.push({ k: 'text', x, y, c, rot: 0, t: { w, up: 0, down: 0, size: mm, runs: words.map(([s, l]) => { const r = { s, x: at, dy: 0, size: mm, font: f, w: l, bar: false }; at += l + air; return r; }) } });
    first = end; y += step;
  }
  return { items, next: n };
}

/** The page of the document with the figure at its place: {x, y: corner of the figure on the page, items}. The figure's corner is 0, 0. */
export function pageAround(fit, family) {
  const m = measures(fit), { text } = m, span = m.wide ? text.w : m.column, x = fit.of === 'page' && m.w > span ? (fit.w - m.w) / 2 : text.x + (span - m.w) / 2, y = text.y, body = font(family), bold = font(family, 'b'), size = LETTERS.normalsize[BASES.indexOf(fit.base)] ?? fit.base, c = '#76868a';
  const mm = size * PT, base = y + m.h + 10 * TEX + mm * .75, word = 'Figure 1: ', cap = [{ k: 'text', x: text.x, y: base, c: '#4d5f64', rot: 0, t: { w: 0, up: 0, down: 0, size: mm, runs: [{ s: word, x: 0, dy: 0, size: mm, font: body, w: 0, bar: false }, { s: 'the caption of the figure, in the letters of the text.', x: body.width(word) * mm, dy: 0, size: mm, font: body, w: 0, bar: false }] } }];
  const items = [...cap], under = base + 2 * mm, bottom = text.y + text.h;
  let n = 0;
  for (let k = 0; k < fit.cols; k++) { const r = column(text.x + k * (m.column + fit.sep), m.wide || k === 0 ? under : text.y, m.column, bottom, size, body, c, n); items.push(...r.items); n = r.next; }
  const move = i => ({ ...i, x: i.x - x, y: i.y - y });
  return { x, y, items: items.map(move), bold };
}
