// SPDX-License-Identifier: GPL-3.0-or-later
// Reads an SVG file, for example a chart from Matplotlib, into the shapes of a figure. So a chart stays a drawing in
// every output, and its letters can get the size of the other letters. All lengths come out in mm.
import { font, fontFor } from './font.js';
import { around } from './vec.js';

/* ---------- the file as a tree ---------- */

const ENTITY = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'", nbsp: '\u00a0' };
function parseXml(t) {
  const own = {}, plain = s => s.includes('&') ? s.replace(/&(#x[\da-f]+|#\d+|[\w.-]+);/gi, (m, e) => e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1)) : own[e] ?? ENTITY[e] ?? m) : s;
  const TOKEN = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<!DOCTYPE([^>[]*(?:\[[\s\S]*?\]\s*)?)>|<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|[^<]+/g;
  const top = { n: '', a: {}, k: [] }, open = [top];
  for (const m of t.matchAll(TOKEN)) {
    const node = open.at(-1);
    if (m[1] !== undefined) node.k.push(m[1]);
    else if (m[2] !== undefined) for (const e of m[2].matchAll(/<!ENTITY\s+([\w.-]+)\s+["']([^"']*)["']/g)) own[e[1]] = e[2];
    else if (m[4]) {
      const name = m[4].replace(/^.*:/, '');
      if (m[3]) { const i = open.findLastIndex(x => x.n === name); if (i > 0) open.length = i; continue; }
      const a = {};
      for (const q of m[5].matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) { const key = q[1].startsWith('xml:') ? q[1] : q[1].replace(/^.*:/, ''); a[key] = plain(q[2] ?? q[3]); }
      const e = { n: name, a, k: [], up: node };
      node.k.push(e);
      if (!m[6]) open.push(e);
    } else if (m[0][0] !== '<') node.k.push(plain(m[0]));
  }
  return top;
}

/* ---------- colours ---------- */

const NAMES = 'aliceblue f0f8ff antiquewhite faebd7 aqua 0ff aquamarine 7fffd4 azure f0ffff beige f5f5dc bisque ffe4c4 black 000 blanchedalmond ffebcd blue 00f blueviolet 8a2be2 brown a52a2a burlywood deb887 cadetblue 5f9ea0 chartreuse 7fff00 chocolate d2691e coral ff7f50 cornflowerblue 6495ed cornsilk fff8dc crimson dc143c cyan 0ff darkblue 00008b darkcyan 008b8b darkgoldenrod b8860b darkgray a9a9a9 darkgreen 006400 darkgrey a9a9a9 darkkhaki bdb76b darkmagenta 8b008b darkolivegreen 556b2f darkorange ff8c00 darkorchid 9932cc darkred 8b0000 darksalmon e9967a darkseagreen 8fbc8f darkslateblue 483d8b darkslategray 2f4f4f darkslategrey 2f4f4f darkturquoise 00ced1 darkviolet 9400d3 deeppink ff1493 deepskyblue 00bfff dimgray 696969 dimgrey 696969 dodgerblue 1e90ff firebrick b22222 floralwhite fffaf0 forestgreen 228b22 fuchsia f0f gainsboro dcdcdc ghostwhite f8f8ff gold ffd700 goldenrod daa520 gray 808080 green 008000 greenyellow adff2f grey 808080 honeydew f0fff0 hotpink ff69b4 indianred cd5c5c indigo 4b0082 ivory fffff0 khaki f0e68c lavender e6e6fa lavenderblush fff0f5 lawngreen 7cfc00 lemonchiffon fffacd lightblue add8e6 lightcoral f08080 lightcyan e0ffff lightgoldenrodyellow fafad2 lightgray d3d3d3 lightgreen 90ee90 lightgrey d3d3d3 lightpink ffb6c1 lightsalmon ffa07a lightseagreen 20b2aa lightskyblue 87cefa lightslategray 789 lightslategrey 789 lightsteelblue b0c4de lightyellow ffffe0 lime 0f0 limegreen 32cd32 linen faf0e6 magenta f0f maroon 800000 mediumaquamarine 66cdaa mediumblue 0000cd mediumorchid ba55d3 mediumpurple 9370db mediumseagreen 3cb371 mediumslateblue 7b68ee mediumspringgreen 00fa9a mediumturquoise 48d1cc mediumvioletred c71585 midnightblue 191970 mintcream f5fffa mistyrose ffe4e1 moccasin ffe4b5 navajowhite ffdead navy 000080 oldlace fdf5e6 olive 808000 olivedrab 6b8e23 orange ffa500 orangered ff4500 orchid da70d6 palegoldenrod eee8aa palegreen 98fb98 paleturquoise afeeee palevioletred db7093 papayawhip ffefd5 peachpuff ffdab9 peru cd853f pink ffc0cb plum dda0dd powderblue b0e0e6 purple 800080 rebeccapurple 663399 red f00 rosybrown bc8f8f royalblue 4169e1 saddlebrown 8b4513 salmon fa8072 sandybrown f4a460 seagreen 2e8b57 seashell fff5ee sienna a0522d silver c0c0c0 skyblue 87ceeb slateblue 6a5acd slategray 708090 slategrey 708090 snow fffafa springgreen 00ff7f steelblue 4682b4 tan d2b48c teal 008080 thistle d8bfd8 tomato ff6347 turquoise 40e0d0 violet ee82ee wheat f5deb3 white fff whitesmoke f5f5f5 yellow ff0 yellowgreen 9acd32'.split(' ');
let names;
const two = x => Math.round(Math.min(255, Math.max(0, x))).toString(16).padStart(2, '0');
/** 'red', '#f00', 'rgb(255 0 0 / 50%)' -> ['#ff0000', opacity], null for none */
export function colour(s, current = '#000000') {
  s = s.trim().toLowerCase();
  if (!s || s === 'none' || s === 'transparent') return null;
  if (s === 'currentcolor') return [current, 1];
  names ??= Object.fromEntries(NAMES.flatMap((x, i) => i % 2 ? [] : [[x, '#' + NAMES[i + 1]]]));
  s = names[s] ?? s;
  if (s[0] === '#') {
    const h = s.slice(1), l = h.length < 5 ? [...h].map(c => c + c) : h.match(/../g) ?? [];
    return l.length < 3 || /[^\da-f]/.test(h) ? ['#000000', 1] : ['#' + l.slice(0, 3).join(''), l[3] ? parseInt(l[3], 16) / 255 : 1];
  }
  const m = /^(rgb|hsl)a?\(([^)]*)\)/.exec(s);
  if (!m) return ['#000000', 1];
  const v = m[2].split(/[\s,/]+/).filter(Boolean), part = (x, full) => x === undefined ? 1 : x.endsWith('%') ? parseFloat(x) / 100 * full : parseFloat(x), o = part(v[3], 1);
  if (m[1] === 'rgb') return ['#' + v.slice(0, 3).map(x => two(part(x, 255))).join(''), o];
  const H = parseFloat(v[0]) / 30, S = part(v[1], 1), L = part(v[2], 1), f = n => { const k = (n + H) % 12; return L - S * Math.min(L, 1 - L) * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
  return ['#' + [f(0), f(8), f(4)].map(x => two(x * 255)).join(''), o];
}

/* ---------- places and outlines ---------- */

export const times = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
const at = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const stretch = m => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
const nums = s => (s?.match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) ?? []).map(Number);
function transform(s) {
  let m = [1, 0, 0, 1, 0, 0];
  for (const [, f, a] of (s ?? '').matchAll(/(\w+)\s*\(([^)]*)\)/g)) {
    const v = nums(a), r = (v[0] ?? 0) * Math.PI / 180;
    m = times(m, f === 'matrix' && v.length === 6 ? v : f === 'translate' ? [1, 0, 0, 1, v[0] ?? 0, v[1] ?? 0] : f === 'scale' ? [v[0], 0, 0, v[1] ?? v[0], 0, 0]
      : f === 'rotate' ? times(times([1, 0, 0, 1, v[1] ?? 0, v[2] ?? 0], [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0]), [1, 0, 0, 1, -(v[1] ?? 0), -(v[2] ?? 0)])
        : f === 'skewX' ? [1, 0, Math.tan(r), 1, 0, 0] : f === 'skewY' ? [1, Math.tan(r), 0, 1, 0, 0] : [1, 0, 0, 1, 0, 0]);
  }
  return m;
}

const C = .5522847;
/** The elliptical arc of a path as Bézier curves */
function arc(x0, y0, rx, ry, turn, large, sweep, x, y, out) {
  rx = Math.abs(rx); ry = Math.abs(ry);
  if (!rx || !ry) { out.push(['L', x, y]); return; }
  if (x0 === x && y0 === y) return;
  const p = turn * Math.PI / 180, c = Math.cos(p), s = Math.sin(p), dx = (x0 - x) / 2, dy = (y0 - y) / 2, X = c * dx + s * dy, Y = -s * dx + c * dy, l = X * X / rx / rx + Y * Y / ry / ry;
  if (l > 1) { rx *= Math.sqrt(l); ry *= Math.sqrt(l); }
  const q = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, (rx * rx * ry * ry - rx * rx * Y * Y - ry * ry * X * X) / (rx * rx * Y * Y + ry * ry * X * X))), U = q * rx * Y / ry, V = -q * ry * X / rx;
  const cx = c * U - s * V + (x0 + x) / 2, cy = s * U + c * V + (y0 + y) / 2, a0 = Math.atan2((Y - V) / ry, (X - U) / rx);
  let d = Math.atan2((-Y - V) / ry, (-X - U) / rx) - a0;
  if (sweep && d < 0) d += 2 * Math.PI; else if (!sweep && d > 0) d -= 2 * Math.PI;
  const n = Math.max(1, Math.ceil(Math.abs(d) / (Math.PI / 2) - 1e-9)), e = d / n, k = 4 / 3 * Math.tan(e / 4), P = (u, v) => [cx + c * rx * u - s * ry * v, cy + s * rx * u + c * ry * v];
  for (let i = 0; i < n; i++) { const a = a0 + i * e, b = a + e; out.push(['C', ...P(Math.cos(a) - k * Math.sin(a), Math.sin(a) + k * Math.cos(a)), ...P(Math.cos(b) + k * Math.sin(b), Math.sin(b) - k * Math.cos(b)), ...(i === n - 1 ? [x, y] : P(Math.cos(b), Math.sin(b)))]); }
}

/** The text of a path -> [['M', x, y], ['L', x, y], ['C', …], ['Z']] with absolute numbers */
export function parsePath(d) {
  const out = [], NUM = /[\s,]*([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)/y, FLAG = /[\s,]*([01])/y, CMD = /[\s,]*([a-zA-Z])/y;
  let i = 0, x = 0, y = 0, sx = 0, sy = 0, qx = 0, qy = 0, last = '', cmd = '', bad = false;
  const take = re => { re.lastIndex = i; const m = re.exec(d); if (!m) return null; i = re.lastIndex; return m[1]; };
  const n = () => { const v = take(NUM); if (v === null) { bad = true; return 0; } return +v; };
  const quad = (a, b, X, Y) => out.push(['C', x + 2 / 3 * (a - x), y + 2 / 3 * (b - y), X + 2 / 3 * (a - X), Y + 2 / 3 * (b - Y), X, Y]);
  for (;;) {
    const c = take(CMD);
    if (c) cmd = c; else { NUM.lastIndex = i; if (!cmd || !NUM.test(d)) break; if (cmd === 'M') cmd = 'L'; else if (cmd === 'm') cmd = 'l'; else if (cmd === 'z' || cmd === 'Z') break; }
    const r = cmd === cmd.toLowerCase(), X0 = r ? x : 0, Y0 = r ? y : 0, k = cmd.toUpperCase();
    if (k === 'Z') { out.push(['Z']); x = sx; y = sy; } else if (k === 'M') { x = X0 + n(); y = Y0 + n(); if (bad) break; sx = x; sy = y; out.push(['M', x, y]); } else if (k === 'L') { x = X0 + n(); y = Y0 + n(); if (bad) break; out.push(['L', x, y]); } else if (k === 'H') { x = X0 + n(); if (bad) break; out.push(['L', x, y]); } else if (k === 'V') { y = Y0 + n(); if (bad) break; out.push(['L', x, y]); } else if (k === 'C' || k === 'S') {
      const a = k === 'C' ? [X0 + n(), Y0 + n()] : /[CS]/.test(last) ? [2 * x - qx, 2 * y - qy] : [x, y], b = [X0 + n(), Y0 + n()], X = X0 + n(), Y = Y0 + n();
      if (bad) break;
      out.push(['C', ...a, ...b, X, Y]); [qx, qy] = b; x = X; y = Y;
    } else if (k === 'Q' || k === 'T') {
      const a = k === 'Q' ? [X0 + n(), Y0 + n()] : /[QT]/.test(last) ? [2 * x - qx, 2 * y - qy] : [x, y], X = X0 + n(), Y = Y0 + n();
      if (bad) break;
      quad(...a, X, Y); [qx, qy] = a; x = X; y = Y;
    } else if (k === 'A') {
      const rx = n(), ry = n(), t = n(), f = +take(FLAG), g = +take(FLAG), X = X0 + n(), Y = Y0 + n();
      if (bad) break;
      arc(x, y, rx, ry, t, f, g, X, Y, out); x = X; y = Y;
    } else break;
    last = k;
  }
  return out;
}
const moved = (d, m) => d.map(([c, ...q]) => { const o = [c]; for (let i = 0; i < q.length; i += 2) o.push(m[0] * q[i] + m[2] * q[i + 1] + m[4], m[1] * q[i] + m[3] * q[i + 1] + m[5]); return o; });
const ring = (x, y, a, b) => [['M', x + a, y], ['C', x + a, y + C * b, x + C * a, y + b, x, y + b], ['C', x - C * a, y + b, x - a, y + C * b, x - a, y], ['C', x - a, y - C * b, x - C * a, y - b, x, y - b], ['C', x + C * a, y - b, x + a, y - C * b, x + a, y], ['Z']];

/* ---------- styles ---------- */

const HERITAGE = { fill: 'black', 'fill-opacity': '1', 'fill-rule': 'nonzero', stroke: 'none', 'stroke-opacity': '1', 'stroke-width': '1', 'stroke-dasharray': 'none', 'stroke-dashoffset': '0', 'stroke-linecap': 'butt', 'stroke-linejoin': 'miter', 'stroke-miterlimit': '4', 'font-size': '16', 'font-family': '', 'font-weight': 'normal', 'font-style': 'normal', 'text-anchor': 'start', color: 'black', visibility: 'visible', 'clip-rule': 'nonzero', 'dominant-baseline': 'auto', 'marker-start': 'none', 'marker-mid': 'none', 'marker-end': 'none', 'xml:space': 'default', 'white-space': '', 'image-rendering': 'auto' };
const OWN = ['opacity', 'clip-path', 'display', 'mask', 'filter', 'transform', 'stop-color', 'stop-opacity', 'baseline-shift', 'alignment-baseline', 'vector-effect', 'mix-blend-mode'];
const KNOWN = new Set([...Object.keys(HERITAGE), ...OWN, 'font', 'marker']);
const declarations = s => { const o = {}; for (const q of s.split(';')) { const i = q.indexOf(':'); if (i > 0) o[q.slice(0, i).trim().toLowerCase()] = q.slice(i + 1).replace(/!important/, '').trim(); } return o; };

/** Style sheets: tags, classes, ids and nested selectors. What browsers show on hover and the like is left out. */
function rules(css) {
  const out = [];
  css = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@(?:import|charset)[^;]*;/g, '').replace(/@[\w-]+[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '');
  for (const [, sel, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) for (const s of sel.split(',')) {
    if (/[:[+~]/.test(s)) continue;
    const parts = s.replace(/\s*>\s*/g, ' >').trim().split(/\s+/).map(p => { const child = p[0] === '>', q = child ? p.slice(1) : p; return { child, tag: /^[\w-]+/.exec(q)?.[0] ?? '', id: /#([\w-]+)/.exec(q)?.[1], cls: [...q.matchAll(/\.([\w-]+)/g)].map(m => m[1]) }; });
    out.push({ parts, rank: parts.reduce((t, p) => t + (p.id ? 1e4 : 0) + p.cls.length * 100 + (p.tag ? 1 : 0), 0), set: declarations(body) });
  }
  return out;
}
const fits = (p, e) => (!p.tag || p.tag === e.n) && (!p.id || p.id === e.a.id) && p.cls.every(c => (' ' + (e.a.class ?? '') + ' ').includes(` ${c} `));
function matches({ parts }, e) {
  const go = (i, x) => { if (i < 0) return true; const next = parts[i + 1]; for (let u = x.up; u; u = u.up) { if (u.n && fits(parts[i], u) && go(i - 1, u)) return true; if (next.child) break; } return false; };
  return fits(parts.at(-1), e) && go(parts.length - 2, e);
}

const UNIT = { '': 1, px: 1, pt: 4 / 3, pc: 16, mm: 96 / 25.4, cm: 96 / 2.54, in: 96, q: 96 / 101.6 };
function length(s, full = 0, em = 16) {
  const m = /^\s*([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)\s*([a-z%]*)/i.exec(s ?? '');
  if (!m) return NaN;
  const u = m[2].toLowerCase();
  return +m[1] * (u === '%' ? full / 100 : u === 'em' ? em : u === 'rem' ? 16 : u === 'ex' ? em / 2 : UNIT[u] ?? 1);
}

/** The family of letters in a figure that comes closest to the one of the file */
export function familyOf(css, or = 'sans') {
  for (const f of css.toLowerCase().split(',').map(x => x.replace(/["']/g, '').trim())) {
    if (/dejavu sans|bitstream vera|verdana/.test(f)) return 'dejavu';
    if (/latin modern|lmroman|computer modern|cmu serif|^cmr|^cm(mi|sy|ex|bx|ss)|cmunrm/.test(f)) return 'roman';
    if (/times|stix|liberation serif|georgia|garamond|cambria|nimbus rom|tex gyre termes|dejavu serif|^serif$/.test(f)) return 'serif';
    if (/arial|helvetica|liberation sans|open sans|roboto|calibri|nimbus san|tahoma|segoe|inter|lato|ubuntu|noto sans|^sans-serif$|system-ui/.test(f)) return 'sans';
  }
  return or;
}

/* ---------- from the tree to shapes ---------- */

/**
 * -> {w, h: size in mm, shapes, texts: [{from, to, size, x, y, box}], images: [data URIs], frames, hard: [words]}
 * hard names what this reader cannot draw; then the chart is better shown as the browser draws it.
 * family: for letters that name no known font. only: this family for all letters
 */
export function readSvg(source, { family = 'sans', only = null } = {}) {
  const top = parseXml(source), root = top.k.find(e => e.n === 'svg');
  if (!root) throw new Error('This file holds no SVG drawing.');
  const ids = new Map(), hard = new Set(), shapes = [], texts = [], images = [], frames = [], sheet = [];
  (function walk(e) { if (e.a.id && !ids.has(e.a.id)) ids.set(e.a.id, e); if (e.n === 'style') sheet.push(...rules(e.k.filter(x => typeof x === 'string').join(''))); for (const k of e.k) if (k.n) walk(k); })(root);
  sheet.forEach((r, i) => { r.order = i; });
  sheet.sort((a, b) => a.rank - b.rank || a.order - b.order);
  const ref = s => ids.get(/#([^)"'\s]+)/.exec(s ?? '')?.[1]), outline = new Map();

  /** Everything that is set for an element. up: what it inherits */
  const styled = new Map(), sheetOf = e => { let o = styled.get(e); if (!o) { o = {}; for (const r of sheet) if (matches(r, e)) Object.assign(o, r.set); styled.set(e, o); } return o; };
  function style(e, up) {
    const s = { ...up.s }, o = {};
    const give = (k, v) => { if (!KNOWN.has(k) || v === undefined || v === '') return; if (k === 'font') { const m = /([\d.]+(?:px|pt|em|mm|%)?)(?:\s*\/\s*[\w.]+)?\s+(.+)$/.exec(v); if (m) { give('font-size', m[1]); s['font-family'] = m[2]; } if (/bold/.test(v)) s['font-weight'] = 'bold'; if (/italic|oblique/.test(v)) s['font-style'] = 'italic'; } else if (k === 'marker') for (const q of ['start', 'mid', 'end']) s['marker-' + q] = v; else if (k in HERITAGE) { if (v !== 'inherit') s[k] = k === 'font-size' ? String(length(v, +up.s['font-size'], +up.s['font-size'])) : v; } else o[k] = v; };
    for (const k in e.a) give(k, e.a[k]);
    const css = sheetOf(e), own = e.a.style ? declarations(e.a.style) : {};
    for (const k in css) give(k, css[k]);
    for (const k in own) give(k, own[k]);
    if (Number.isNaN(+s['font-size'])) s['font-size'] = up.s['font-size'];
    return { s, o };
  }

  const vb = (e, w, h) => {
    const v = nums(e.a.viewBox);
    if (v.length !== 4 || !(v[2] > 0) || !(v[3] > 0)) return [1, 0, 0, 1, 0, 0];
    const p = (e.a.preserveAspectRatio ?? 'xMidYMid meet').trim(); let sx = w / v[2], sy = h / v[3];
    if (!p.startsWith('none')) sx = sy = /slice/.test(p) ? Math.max(sx, sy) : Math.min(sx, sy);
    const f = /xMin/.test(p) ? 0 : /xMax/.test(p) ? 1 : .5, g = /YMin/.test(p) ? 0 : /YMax/.test(p) ? 1 : .5;
    return [sx, 0, 0, sy, (w - v[2] * sx) * f - v[0] * sx, (h - v[3] * sy) * g - v[1] * sy];
  };
  const box = nums(root.a.viewBox), pw = length(root.a.width, NaN), ph = length(root.a.height, NaN);
  // a width of 100 % says nothing about paper, then the numbers of the view box count as pixels
  let W = pw > 0 ? pw : ph > 0 && box[3] > 0 ? ph * box[2] / box[3] : box[2] > 0 ? box[2] : 300, H = ph > 0 ? ph : box[2] > 0 ? W * box[3] / box[2] : 150;
  const mm = 25.4 / 96, base = times([mm, 0, 0, mm, 0, 0], vb(root, W, H)), port = box.length === 4 && box[2] > 0 ? [box[2], box[3]] : [W, H];
  W *= mm; H *= mm;

  /** The outline of an element in its own numbers, or null */
  function lines(e, em) {
    let d = outline.get(e);
    if (d !== undefined) return d;
    const a = e.a, L = (k, full) => length(a[k], full, em) || 0;
    d = null;
    if (e.n === 'path') d = parsePath(a.d ?? '');
    else if (e.n === 'rect') {
      const x = L('x', port[0]), y = L('y', port[1]), w = L('width', port[0]), h = L('height', port[1]); let rx = length(a.rx, port[0], em), ry = length(a.ry, port[1], em);
      if (Number.isNaN(rx)) rx = Number.isNaN(ry) ? 0 : ry; if (Number.isNaN(ry)) ry = rx;
      rx = Math.min(rx, w / 2); ry = Math.min(ry, h / 2);
      if (w > 0 && h > 0) d = rx > 0 && ry > 0 ? [['M', x + rx, y], ['L', x + w - rx, y], ['C', x + w - rx * (1 - C), y, x + w, y + ry * (1 - C), x + w, y + ry], ['L', x + w, y + h - ry], ['C', x + w, y + h - ry * (1 - C), x + w - rx * (1 - C), y + h, x + w - rx, y + h], ['L', x + rx, y + h], ['C', x + rx * (1 - C), y + h, x, y + h - ry * (1 - C), x, y + h - ry], ['L', x, y + ry], ['C', x, y + ry * (1 - C), x + rx * (1 - C), y, x + rx, y], ['Z']] : [['M', x, y], ['L', x + w, y], ['L', x + w, y + h], ['L', x, y + h], ['Z']];
    } else if (e.n === 'circle') { const r = L('r', Math.hypot(...port) / Math.SQRT2); if (r > 0) d = ring(L('cx', port[0]), L('cy', port[1]), r, r); } else if (e.n === 'ellipse') { const p = L('rx', port[0]), q = L('ry', port[1]); if (p > 0 && q > 0) d = ring(L('cx', port[0]), L('cy', port[1]), p, q); } else if (e.n === 'line') d = [['M', L('x1', port[0]), L('y1', port[1])], ['L', L('x2', port[0]), L('y2', port[1])]];
    else if (e.n === 'polyline' || e.n === 'polygon') { const v = nums(a.points); d = []; for (let i = 0; i + 1 < v.length; i += 2) d.push([i ? 'L' : 'M', v[i], v[i + 1]]); if (e.n === 'polygon' && d.length) d.push(['Z']); }
    if (d && !d.length) d = null;
    outline.set(e, d);
    return d;
  }

  /** Paint of a fill or a line: [colour or gradient, opacity], null for none. d: the outline that is painted, in its own numbers */
  function paint(s, kind, m, d) {
    const v = s[kind], o = parseFloat(s[kind + '-opacity']), k = Number.isNaN(o) ? 1 : (/%/.test(s[kind + '-opacity']) ? o / 100 : o);
    if (!v.startsWith('url(')) { const c = colour(v, colour(s.color)?.[0]); return c && [c[0], c[1] * k]; }
    const g = ref(v);
    if (!g) { const c = colour(v.replace(/^url\([^)]*\)/, '')); return c && [c[0], c[1] * k]; }
    if (g.n === 'pattern') return [{ pattern: g }, k];
    if (g.n !== 'linearGradient' && g.n !== 'radialGradient') return null;
    // gradients take from each other what they do not say themselves
    const chain = []; for (let e = g; e && !chain.includes(e); e = ref(e.a.href)) chain.push(e);
    const get = key => chain.find(e => e.a[key] !== undefined)?.a[key], from = chain.find(e => e.k.some(x => x.n === 'stop')), stops = [];
    for (const e of from?.k ?? []) if (e.n === 'stop') { const { s: q, o: w } = style(e, { s }), c = colour(w['stop-color'] ?? 'black', colour(q.color)?.[0]) ?? ['#000000', 0], t = Math.max(stops.at(-1)?.[0] ?? 0, Math.min(1, length(e.a.offset, 1) || 0)); stops.push([t, c[0], c[1] * (parseFloat(w['stop-opacity'] ?? '1'))]); }
    if (!stops.length) return null;
    if (stops.length === 1) return [stops[0][1], stops[0][2] * k];
    const unit = get('gradientUnits') !== 'userSpaceOnUse', N = (key, or, i) => { const x = get(key) ?? or; return length(x, unit ? 1 : [port[0], port[1], Math.hypot(...port) / Math.SQRT2][i]); };
    let M = m;
    if (unit) { const b = around(d); if (!(b[2] > b[0]) || !(b[3] > b[1])) return [stops.at(-1)[1], k]; M = times(m, [b[2] - b[0], 0, 0, b[3] - b[1], b[0], b[1]]); }
    M = times(M, transform(get('gradientTransform')));
    if (get('spreadMethod') && get('spreadMethod') !== 'pad') hard.add('repeating gradients');
    if (g.n === 'linearGradient') return [{ g: 'lin', m: M, p: [N('x1', '0%', 0), N('y1', '0%', 1), N('x2', '100%', 0), N('y2', '0%', 1)], stops }, k];
    const cx = N('cx', '50%', 0), cy = N('cy', '50%', 1);
    return [{ g: 'rad', m: M, p: [cx, cy, N('r', '50%', 2), get('fx') === undefined ? cx : N('fx', 0, 0), get('fy') === undefined ? cy : N('fy', 0, 1)], stops }, k];
  }

  let depth = 0;
  /** One outline with its paint */
  function shape(d, st, m, opacity) {
    const { s, o } = st, D = moved(d, m);
    let f = paint(s, 'fill', m, d); const c = paint(s, 'stroke', m, d), w = length(s['stroke-width'], Math.hypot(...port) / Math.SQRT2, +s['font-size']) * (o['vector-effect'] === 'non-scaling-stroke' ? stretch(base) : stretch(m));
    if (f?.[0].pattern) { hatch(f[0].pattern, D, s, m, opacity * f[1]); f = null; }
    const line = c && w > 0 ? (c[0].pattern ? ['#808080', c[1]] : c) : null;
    if (!f && !line) return;
    const item = { k: 'path', d: D, f: f?.[0] ?? null, fo: f?.[1] ?? 1, rule: s['fill-rule'] === 'evenodd', c: line?.[0] ?? null, so: line?.[1] ?? 1, w, o: opacity };
    if (line) {
      const k = w / (length(s['stroke-width'], 0, +s['font-size']) || 1), dash = /none/.test(s['stroke-dasharray']) ? [] : s['stroke-dasharray'].split(/[\s,]+/).filter(Boolean).map(x => length(x, port[0], +s['font-size']) * k);
      if (dash.length && dash.every(x => x >= 0) && dash.some(x => x > 0)) { item.dash = dash.length % 2 ? [...dash, ...dash] : dash; item.off = (length(s['stroke-dashoffset'], port[0]) || 0) * k; }
      item.cap = { round: 1, square: 2 }[s['stroke-linecap']] ?? 0; item.join = { round: 1, bevel: 2 }[s['stroke-linejoin']] ?? 0; item.miter = Math.max(1, parseFloat(s['stroke-miterlimit']) || 4);
    }
    shapes.push(item);
  }
  /** Hatching: the pattern is laid out tile by tile inside the outline */
  function hatch(p, D, s, m, opacity) {
    if (depth > 6) return;
    const unit = p.a.patternUnits !== 'userSpaceOnUse', M = times(m, transform(p.a.patternTransform)), b = around(D), x = length(p.a.x, port[0]) || 0, y = length(p.a.y, port[1]) || 0, w = length(p.a.width, port[0]), h = length(p.a.height, port[1]), det = M[0] * M[3] - M[1] * M[2];
    if (unit || !(w > 0) || !(h > 0) || !det) { hard.add('patterns'); return; }
    // which tiles does the outline touch?
    const back = (X, Y) => [(M[3] * (X - M[4]) - M[2] * (Y - M[5])) / det, (-M[1] * (X - M[4]) + M[0] * (Y - M[5])) / det], q = [[b[0], b[1]], [b[2], b[1]], [b[0], b[3]], [b[2], b[3]]].map(z => back(...z));
    const lo = i => Math.min(...q.map(z => z[i])), hi = i => Math.max(...q.map(z => z[i])), i0 = Math.floor((lo(0) - x) / w), i1 = Math.floor((hi(0) - x) / w), j0 = Math.floor((lo(1) - y) / h), j1 = Math.floor((hi(1) - y) / h);
    if ((i1 - i0 + 1) * (j1 - j0 + 1) > 3000) { hard.add('patterns'); return; }
    shapes.push({ k: 'cut', d: D, rule: s['fill-rule'] === 'evenodd' });
    depth++;
    const up = style(p, { s: Object.fromEntries(Object.entries(HERITAGE)) }), v = nums(p.a.viewBox).length === 4 ? vb(p, w, h) : [1, 0, 0, 1, 0, 0];
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) for (const e of p.k) if (e.n) draw(e, up, times(times(M, [1, 0, 0, 1, x + i * w, y + j * h]), v), opacity);
    depth--;
    shapes.push({ k: '/cut' });
  }

  function marker(e, st, m, x, y, angle, start, opacity) {
    if (!e || e.n !== 'marker' || depth > 4) return;
    const w = length(e.a.markerWidth ?? '3'), h = length(e.a.markerHeight ?? '3'), k = e.a.markerUnits === 'userSpaceOnUse' ? 1 : length(st.s['stroke-width']) || 1, o = e.a.orient ?? '0', t = (o === 'auto' ? angle : o === 'auto-start-reverse' ? angle + (start ? Math.PI : 0) : (parseFloat(o) || 0) * Math.PI / 180);
    const v = nums(e.a.viewBox).length === 4 ? vb(e, w, h) : [1, 0, 0, 1, 0, 0], [rx, ry] = at(v, length(e.a.refX ?? '0') || 0, length(e.a.refY ?? '0') || 0), M = times(times(m, [k * Math.cos(t), k * Math.sin(t), -k * Math.sin(t), k * Math.cos(t), x, y]), times([1, 0, 0, 1, -rx, -ry], v));
    depth++;
    const up = style(e, { s: { ...HERITAGE } });
    for (const q of e.k) if (q.n) draw(q, up, M, opacity);
    depth--;
  }
  function markers(d, st, m, opacity) {
    const { s } = st, [a, b, c] = ['start', 'mid', 'end'].map(k => s['marker-' + k] === 'none' ? null : ref(s['marker-' + k]));
    if (!a && !b && !c) return;
    const p = []; let first = null, begin = 0;
    for (const [q, ...v] of d) {
      // a closed line turns at its first point like at any other
      if (q === 'Z') { const l = p.at(-1), f = p[begin]; if (first) { const t = Math.hypot(first[1] - l.y, first[0] - l.x) > 1e-9 ? Math.atan2(first[1] - l.y, first[0] - l.x) : l.i; p.push({ x: first[0], y: first[1], i: t, o: f.o }); f.i = t; } continue; } const x = v.at(-2), y = v.at(-1), l = p.at(-1); if (q === 'M') { first = [x, y]; begin = p.length; p.push({ x, y }); continue; } const [u, w] = q === 'C' ? [v[2], v[3]] : [l.x, l.y], [g, f] = q === 'C' ? [v[0], v[1]] : [x, y]; l.o = Math.atan2(f - l.y, g - l.x); p.push({ x, y, i: Math.atan2(y - w, x - u) }); }
    p.forEach((q, i) => { const e = i === 0 ? a : i === p.length - 1 ? c : b; if (!e) return; const t = q.i === undefined ? q.o ?? 0 : q.o === undefined ? q.i : Math.atan2(Math.sin(q.i) + Math.sin(q.o), Math.cos(q.i) + Math.cos(q.o)); marker(e, st, m, q.x, q.y, t, i === 0, opacity); });
  }

  /** The outline that cuts off what lies outside, as shapes: 'cut' … '/cut' */
  function clip(e, st, m) {
    const c = ref(st.o['clip-path']);
    if (!c || c.n !== 'clipPath') return false;
    if (c.a.clipPathUnits === 'objectBoundingBox') { hard.add('clips'); return false; }
    const M = times(m, transform(c.a.transform)), up = style(c, { s: { ...HERITAGE } }), d = [];
    let rule = false;
    for (let q of c.k) {
      if (!q.n) continue;
      let N = M; const qs = style(q, up); N = times(N, transform(qs.o.transform));
      if (q.n === 'use') { N = times(N, [1, 0, 0, 1, length(q.a.x) || 0, length(q.a.y) || 0]); q = ref(q.a.href); if (!q) continue; }
      const l = lines(q, 16);
      if (l) { d.push(...moved(l, N)); if (qs.s['clip-rule'] === 'evenodd') rule = true; }
    }
    shapes.push({ k: 'cut', d: d.length ? d : [['M', 0, 0], ['Z']], rule });
    return true;
  }

  function draw(e, up, m, opacity) {
    if (/^(defs|style|title|desc|metadata|symbol|clipPath|marker|pattern|linearGradient|radialGradient|script|namedview|mask|filter|font)$/.test(e.n)) return;
    const st = style(e, up), { s, o } = st;
    if (o.display === 'none') return;
    if (o.mask && o.mask !== 'none') hard.add('masks');
    if (o.filter && o.filter !== 'none') hard.add('filters');
    if (o['mix-blend-mode'] && o['mix-blend-mode'] !== 'normal') hard.add('blending');
    const alpha = parseFloat(o.opacity ?? '1'), op = opacity * (Number.isNaN(alpha) ? 1 : Math.max(0, Math.min(1, alpha)));
    if (op <= 0) return;
    let M = times(m, transform(o.transform));
    const cut = clip(e, st, M), from = shapes.length;
    if (e.n === 'svg') {
      const x = length(e.a.x, port[0]) || 0, y = length(e.a.y, port[1]) || 0, w = length(e.a.width ?? '100%', port[0]), h = length(e.a.height ?? '100%', port[1]);
      M = times(times(M, [1, 0, 0, 1, x, y]), vb(e, w, h));
      const inner = times(times(m, transform(o.transform)), [1, 0, 0, 1, x, y]);
      if (e !== root && !/visible|auto/.test(e.a.overflow ?? '')) shapes.push({ k: 'cut', d: moved([['M', 0, 0], ['L', w, 0], ['L', w, h], ['L', 0, h], ['Z']], inner), rule: false });
      for (const k of e.k) if (k.n) draw(k, st, M, op);
      if (e !== root && !/visible|auto/.test(e.a.overflow ?? '')) shapes.push({ k: '/cut' });
    } else if (e.n === 'g' || e.n === 'a') {
      // Matplotlib names its groups, and draws letters as outlines unless it is told otherwise
      const label = /^text_\d+$/.test(e.a.id ?? '') && !e.k.some(k => k.n === 'text' || k.k?.some(q => q.n === 'text'));
      if (label) { const t = texts.length; for (const k of e.k) if (k.n) draw(k, st, M, op); if (texts.length === t && shapes.length > from) { const z = letterSize(e) * stretch(M); if (z > 0) note(from, z, null); } } else for (const k of e.k) if (k.n) draw(k, st, M, op);
      if (/^axes_\d+$/.test(e.a.id ?? '')) { const p = e.k.find(k => k.n === 'g' && /^patch_/.test(k.a.id ?? ''))?.k.find(k => k.n === 'path'), l = p && lines(p, 16); if (l) frames.push(around(moved(l, M))); }
    } else if (e.n === 'switch') { const k = e.k.find(q => q.n && q.n !== 'foreignObject' && !q.a.requiredExtensions); if (k) draw(k, st, M, op); } else if (e.n === 'use') {
      const t = ref(e.a.href);
      if (t && depth < 12) {
        M = times(M, [1, 0, 0, 1, length(e.a.x, port[0]) || 0, length(e.a.y, port[1]) || 0]);
        depth++;
        if (t.n === 'symbol' || t.n === 'svg') { const w = length(e.a.width ?? t.a.width ?? '100%', port[0]), h = length(e.a.height ?? t.a.height ?? '100%', port[1]), q = style(t, st); for (const k of t.k) if (k.n) draw(k, q, times(M, vb(t, w, h)), op); } else draw(t, st, M, op);
        depth--;
      }
    } else if (e.n === 'text') write(e, st, M, op);
    else if (e.n === 'image') picture(e, st, M, op);
    else if (e.n === 'foreignObject') hard.add('HTML');
    else {
      const d = lines(e, +s['font-size']);
      if (d && s.visibility === 'visible') { shape(d, st, M, op); markers(d, st, M, op); }
    }
    if (cut) shapes.push({ k: '/cut' });
  }

  function picture(e, st, m, opacity) {
    const href = e.a.href ?? '', x = length(e.a.x, port[0]) || 0, y = length(e.a.y, port[1]) || 0, w = length(e.a.width, port[0]), h = length(e.a.height, port[1]);
    if (!/^data:image\//.test(href)) { hard.add('pictures in other files'); return; }
    if (st.s.visibility !== 'visible' || !(w > 0) || !(h > 0)) return;
    let n = images.indexOf(href); if (n < 0) n = images.push(href) - 1;
    shapes.push({ k: 'img', m: times(m, [w, 0, 0, h, x, y]), src: n, o: opacity, sharp: /pixelated|crisp/.test(st.s['image-rendering']), keep: !/^none/.test(e.a.preserveAspectRatio ?? '') });
  }

  /* letters */

  /** Size of letters that Matplotlib drew as outlines: its glyphs are 100 units high at size 100 */
  function letterSize(e) {
    let z = 0;
    (function look(q) { if (q.n !== 'g') return; const m = /scale\(([-\d.e]+)/.exec(q.a.transform ?? ''); if (m) z = Math.max(z, Math.abs(+m[1]) * 100); for (const k of q.k) if (k.n === 'g') look(k); })(e);
    return z;
  }
  /** Remember which shapes belong to one label. anchor: the point that stays when its size changes */
  function note(from, size, anchor) {
    const b = [Infinity, Infinity, -Infinity, -Infinity];
    for (let i = from; i < shapes.length; i++) extent(shapes[i], b);
    if (b[2] >= b[0]) texts.push({ from, to: shapes.length, size, box: b, anchor });
  }

  function write(e, st, m, opacity) {
    const chars = [], from = shapes.length;
    // every letter with its style and the places that the file gives for it
    (function walk(q, qs, shift) {
      const lists = ['x', 'y', 'dx', 'dy', 'rotate'].map(k => q.a[k] === undefined ? [] : q.a[k].trim().split(/[\s,]+/).map((v, i) => length(v, port[k.endsWith('y') ? 1 : 0], +qs.s['font-size']))), start = chars.length;
      const b = qs.o['baseline-shift'], em = +qs.s['font-size'], up = shift + (b === 'sub' ? .2 * em : b === 'super' ? -.4 * em : b && b !== 'baseline' ? -(length(b, em, em) || 0) : 0);
      for (const k of q.k) {
        if (typeof k === 'string') {
          const keep = qs.s['xml:space'] === 'preserve' || /pre/.test(qs.s['white-space']), t = keep ? k.replace(/[\n\r\t]/g, ' ') : k.replace(/[\n\r]+\s*/g, k.trim() ? ' ' : '').replace(/[\t ]+/g, ' ');
          for (const c of t.normalize('NFC')) { if (c === ' ' && !keep && (!chars.length || chars.at(-1).c === ' ')) continue; chars.push({ c, st: qs, up }); }
        } else if (k.n === 'tspan' || k.n === 'a') walk(k, style(k, qs), up); else if (k.n === 'textPath') hard.add('text along a line');
      }
      lists.forEach((l, j) => { const key = ['x', 'y', 'dx', 'dy', 'r'][j]; l.forEach((v, i) => { const c = chars[start + i]; if (c && c[key] === undefined && !Number.isNaN(v)) c[key] = v; }); });
    })(e, st, 0);
    while (chars.at(-1)?.c === ' ' && st.s['xml:space'] !== 'preserve') chars.pop();
    if (!chars.some(c => c.c.trim())) return;
    // chunks: each place that the file gives begins a new one
    let x = 0, y = 0, max = 0, anchor = null;
    const chunks = [];
    chars.forEach((c, i) => { if (!i || c.x !== undefined || c.y !== undefined) chunks.push([]); chunks.at(-1).push(c); });
    const k = stretch(m), alike = Math.abs(m[0] - m[3]) + Math.abs(m[1] + m[2]) < 1e-3 * (k || 1) * 4 && m[0] * m[3] - m[1] * m[2] > 0, turn = Math.atan2(m[1], m[0]) * 180 / Math.PI;
    for (const l of chunks) {
      if (l[0].x !== undefined) x = l[0].x; if (l[0].y !== undefined) y = l[0].y;
      const parts = []; let X = 0, Y = 0;
      for (const c of l) {
        const s = c.st.s, size = +s['font-size'], bold = s['font-weight'] === 'bold' || s['font-weight'] === 'bolder' || parseInt(s['font-weight']) >= 600, face = /italic|oblique/.test(s['font-style']) ? 'i' : 'r', f = fontFor(c.c === '\u00a0' ? ' ' : c.c, only ?? familyOf(s['font-family'], family), bold ? 'b' : face), base1 = { middle: .26, central: .35, hanging: .73, 'text-before-edge': .9, 'text-after-edge': -.2 }[c.st.o['alignment-baseline'] ?? s['dominant-baseline']] ?? 0;
        max = Math.max(max, size);
        X += c.dx ?? 0; Y += c.dy ?? 0;
        const w = f.advance(f.glyph(c.c)) * size, dy = Y + c.up + base1 * size, p = parts.at(-1);
        if (p && p.font === f && p.st === c.st && Math.abs(p.dy - dy) < 1e-6 && Math.abs(p.x + p.w - X) < 1e-6 && !c.r) { p.s += c.c; p.w += w; } else parts.push({ s: c.c, x: X, dy, size, font: f, w, st: c.st, r: c.r ?? 0 });
        X += w;
      }
      const a = l[0].st.s['text-anchor'], back = a === 'middle' ? X / 2 : a === 'end' ? X : 0;
      anchor ??= { p: at(m, x, y), way: chunks.length === 1 ? a : null };
      for (const p of parts) {
        const c = paint(p.st.s, 'fill', m, [['M', x, y], ['L', x + X, y - max]]), color = typeof c?.[0] === 'string' ? c[0] : c ? '#000000' : null;
        if (!color || p.st.s.visibility !== 'visible' || !p.s.trim()) continue;
        if (alike && !p.r) { const [px, py] = at(m, x + p.x - back, y + p.dy), z = p.size * k; shapes.push({ k: 'text', x: px, y: py, c: color, o: opacity * c[1], rot: Math.abs(turn) < 1e-3 ? 0 : turn, t: { w: p.w * k, up: p.font.caps * z, down: .21 * z, size: z, runs: [{ s: p.s, x: 0, dy: 0, size: z, font: p.font, w: p.w * k, bar: false }] } }); } else {
          // letters that lean or are mirrored become outlines
          let q = x + p.x - back; const r = p.r * Math.PI / 180, d = [];
          for (const ch of p.s) { const g = p.font.glyph(ch), M = times(m, [p.size * Math.cos(r), p.size * Math.sin(r), p.size * Math.sin(r), -p.size * Math.cos(r), q, y + p.dy]); for (const [cmd, ...v] of p.font.path(g)) d.push([cmd, ...v]), d.at(-1).M = M; q += p.font.advance(g) * p.size; }
          const out = []; let l0 = [0, 0];
          for (const v of d) { const o1 = []; for (let i = 1; i < v.length; i += 2) o1.push(...at(v.M, v[i], v[i + 1])); if (v[0] === 'Q') out.push(['C', l0[0] + 2 / 3 * (o1[0] - l0[0]), l0[1] + 2 / 3 * (o1[1] - l0[1]), o1[2] + 2 / 3 * (o1[0] - o1[2]), o1[3] + 2 / 3 * (o1[1] - o1[3]), o1[2], o1[3]]); else out.push([v[0], ...o1]); if (o1.length) l0 = o1.slice(-2); }
          if (out.length) shapes.push({ k: 'path', d: out, f: color, fo: c[1], rule: false, c: null, so: 1, w: 0, o: opacity });
        }
      }
      x += X - back; y += Y;
    }
    if (shapes.length > from) note(from, max * k, anchor?.way ? anchor : null);
  }

  draw(root, { s: { ...HERITAGE } }, [mm, 0, 0, mm, 0, 0], 1);
  // the point that stays when a label changes its size: its own anchor, or the side that faces the axes
  for (const t of texts) {
    const [x0, y0, x1, y1] = t.box, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    if (t.anchor) { [t.x, t.y] = t.anchor.p; delete t.anchor; continue; }
    const f = frames.map(q => [Math.max(q[0] - cx, 0, cx - q[2]) + Math.max(q[1] - cy, 0, cy - q[3]), q]).sort((a, b) => a[0] - b[0])[0]?.[1];
    t.x = f && cx < f[0] ? x1 : f && cx > f[2] ? x0 : cx; t.y = f && cy < f[1] ? y1 : f && cy > f[3] ? y0 : cy;
    delete t.anchor;
  }
  return { w: W, h: H, shapes, texts, images, hard: [...hard] };
}

/** Makes the box b larger until the shape fits into it */
export function extent(i, b) {
  if (i.k === 'path') { const q = around(i.d), w = i.c ? i.w / 2 : 0; b[0] = Math.min(b[0], q[0] - w); b[1] = Math.min(b[1], q[1] - w); b[2] = Math.max(b[2], q[2] + w); b[3] = Math.max(b[3], q[3] + w); } else if (i.k === 'text') { const r = i.rot * Math.PI / 180; around([[0, i.t.up], [i.t.w, i.t.up], [0, -i.t.down], [i.t.w, -i.t.down]].map(([x, y]) => ['L', i.x + x * Math.cos(r) + y * Math.sin(r), i.y + x * Math.sin(r) - y * Math.cos(r)]), b); } else if (i.k === 'img') around([[0, 0], [1, 0], [0, 1], [1, 1]].map(([x, y]) => ['L', ...at(i.m, x, y)]), b);
  return b;
}

/** The size that most letters of a chart have, in mm, and the smallest and largest: [main, min, max]. null without letters. */
export function letterSizes(pic) {
  if (!pic.texts.length) return null;
  const n = new Map();
  for (const t of pic.texts) { const k = Math.round(t.size * 50); n.set(k, [...(n.get(k) ?? []), t.size]); }
  const z = pic.texts.map(t => t.size);
  return [[...n.values()].sort((a, b) => b.length - a.length || b[0] - a[0])[0][0], Math.min(...z), Math.max(...z)];
}

/** The same drawing with letters f times as large, each around the point where it belongs */
export function withLetters(pic, f) {
  if (Math.abs(f - 1) < 1e-6) return pic;
  const shapes = [...pic.shapes];
  for (const t of pic.texts) for (let i = t.from; i < t.to; i++) {
    const s = shapes[i], X = x => t.x + (x - t.x) * f, Y = y => t.y + (y - t.y) * f;
    if (s.k === 'path' || s.k === 'cut') shapes[i] = { ...s, d: s.d.map(([c, ...q]) => [c, ...q.map((v, n) => n % 2 ? Y(v) : X(v))]), ...(s.w && { w: s.w * f }) };
    else if (s.k === 'text') shapes[i] = { ...s, x: X(s.x), y: Y(s.y), t: { ...s.t, w: s.t.w * f, up: s.t.up * f, down: s.t.down * f, size: s.t.size * f, runs: s.t.runs.map(r => ({ ...r, x: r.x * f, dy: r.dy * f, size: r.size * f, w: r.w * f })) } };
  }
  return { ...pic, shapes, texts: pic.texts.map(t => ({ ...t, size: t.size * f, box: t.box.map((v, i) => (i % 2 ? t.y : t.x) + (v - (i % 2 ? t.y : t.x)) * f) })) };
}

/** The frame around everything but the letters, whose own frames are in pic.texts: [x0, y0, x1, y1] in mm. A white ground does not count. */
export function bare(pic) {
  const b = [Infinity, Infinity, -Infinity, -Infinity], cuts = [], letter = new Uint8Array(pic.shapes.length);
  for (const t of pic.texts) letter.fill(1, t.from, t.to);
  for (const [i, s] of pic.shapes.entries()) {
    if (letter[i]) continue;
    if (s.k === 'cut') { const q = around(s.d), l = cuts.at(-1); cuts.push(l ? [Math.max(q[0], l[0]), Math.max(q[1], l[1]), Math.min(q[2], l[2]), Math.min(q[3], l[3])] : q); continue; }
    if (s.k === '/cut') { cuts.pop(); continue; }
    const q = extent(s, [Infinity, Infinity, -Infinity, -Infinity]), c = cuts.at(-1);
    if (s.k === 'path' && !s.c && s.f === '#ffffff') continue;
    if (c) { q[0] = Math.max(q[0], c[0]); q[1] = Math.max(q[1], c[1]); q[2] = Math.min(q[2], c[2]); q[3] = Math.min(q[3], c[3]); }
    if (q[2] < q[0] || q[3] < q[1]) continue;
    b[0] = Math.min(b[0], q[0]); b[1] = Math.min(b[1], q[1]); b[2] = Math.max(b[2], q[2]); b[3] = Math.max(b[3], q[3]);
  }
  return b;
}

/** The families that the letters of this file need */
export const familiesIn = (source, or) => [...new Set([or, 'dejavu', ...[...source.matchAll(/font(?:-family)?\s*[:=]\s*["']?([^;}<>]{0,300})/g)].map(m => familyOf(m[1], or))])].filter(f => !font(f));
