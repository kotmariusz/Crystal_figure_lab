// SPDX-License-Identifier: GPL-3.0-or-later
// The list of shapes as SVG. Every atom stays a circle and every view a group, so the figure can be edited in Inkscape or Illustrator.
import { ballStops, rodStops, FOCUS } from './shade.js';
import { FAMILIES } from './font.js';
import { esc } from './text.js';

const n = x => String(+x.toFixed(3));
const u = x => String(+x.toFixed(4));
const K = .5523;

/** Outline of a rod of half width 1 and length L, whose ends bulge by b */
export const rodPath = (L, b, f = u) => {
  const p = (...q) => q.map(f).join(' ');
  return [['M', p(0, -1)], ['C', p(b * K, -1, b, -K, b, 0)], ['C', p(b, K, b * K, 1, 0, 1)], ['L', p(L, 1)], ['C', p(L + b * K, 1, L + b, K, L + b, 0)], ['C', p(L + b, -K, L + b * K, -1, L, -1)], ['Z', '']];
};

/** The outlines of a text on the page: calls out(command, numbers) in mm */
export function outlines(i, out) {
  const a = i.rot * Math.PI / 180, cs = Math.cos(a), sn = Math.sin(a), at = (x, y) => [i.x + x * cs - y * sn, i.y + x * sn + y * cs];
  for (const r of i.t.runs) {
    let x = r.x;
    for (const c of r.s) {
      const g = r.font.glyph(c);
      for (const [cmd, ...q] of r.font.path(g)) {
        const m = [];
        for (let k = 0; k < q.length; k += 2) m.push(...at(x + q[k] * r.size, r.dy - q[k + 1] * r.size));
        out(cmd, m);
      }
      x += r.font.advance(g) * r.size;
    }
    if (r.bar) { const y = r.dy - (r.font.caps + .17) * r.size, h = .065 * r.size, l = r.x + r.w * .1, e = r.x + r.w * .9; out('M', at(l, y)); out('L', at(e, y)); out('L', at(e, y + h)); out('L', at(l, y + h)); out('Z', []); }
  }
}

/** curves: letters as shapes, which look the same everywhere, or as text, which can be edited. note: stored inside. */
export function toSvg(page, { curves = true, clear = false, title = '', note = '' } = {}) {
  const defs = [], ids = new Map(), body = [];
  let clips = 0, images = false;
  /** An outline of a chart, and its gradients */
  const draw = d => d.map(([c, ...q]) => c + q.map(n).join(' ')).join('');
  const fade = f => {
    const id = `fade${defs.length + 1}`, [a, b, c, d, e] = f.p.map(u), stops = f.stops.map(([t, col, o]) => `<stop offset="${u(t)}" stop-color="${col}"${o < 1 ? ` stop-opacity="${u(o)}"` : ''}/>`).join(''), at = `id="${id}" gradientUnits="userSpaceOnUse" gradientTransform="matrix(${f.m.map(x => +x.toFixed(6)).join(' ')})"`;
    defs.push(f.g === 'lin' ? `<linearGradient ${at} x1="${a}" y1="${b}" x2="${c}" y2="${d}">${stops}</linearGradient>` : `<radialGradient ${at} cx="${a}" cy="${b}" r="${c}" fx="${d}" fy="${e}">${stops}</radialGradient>`);
    return `url(#${id})`;
  };
  const paint = (kind, c, s, at) => {
    if (s === 'flat') return c;
    const key = [kind, c, s, at].join();
    if (!ids.has(key)) {
      const id = kind + (ids.size + 1), stops = (kind === 'rod' ? rodStops(c, s, at) : ballStops(c, s)).map(([t, col]) => `<stop offset="${u(t)}" stop-color="${col}"/>`).join(''), [x, y] = FOCUS[s];
      ids.set(key, id);
      defs.push(kind === 'rod' ? `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" y1="-1" x2="0" y2="1">${stops}</linearGradient>`
        : kind === 'cut' ? `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="1" fx="${x}" fy="${y}">${stops}</radialGradient>`
          : `<radialGradient id="${id}" cx=".5" cy=".5" r=".5" fx="${u(.5 + x / 2)}" fy="${u(.5 + y / 2)}">${stops}</radialGradient>`);
    }
    return `url(#${ids.get(key)})`;
  };
  const poly = p => 'M' + p.map(([x, y]) => `${n(x)} ${n(y)}`).join('L');
  for (const i of page.items) {
    switch (i.k) {
      case 'g': body.push(`<g id="${i.id}">`); break;
      case '/g': case '/clip': case '/cut': case '/t': body.push('</g>'); break;
      case 't': body.push(`<g transform="translate(${n(i.x)} ${n(i.y)}) scale(${+i.s.toFixed(6)})">`); break;
      case 'cut': clips++; defs.push(`<clipPath id="clip${clips}"><path d="${draw(i.d)}"${i.rule ? ' clip-rule="evenodd"' : ''}/></clipPath>`); body.push(`<g clip-path="url(#clip${clips})">`); break;
      case 'path': {
        const line = i.c && i.w ? ` stroke="${i.c}" stroke-width="${n(i.w)}"${i.so < 1 ? ` stroke-opacity="${u(i.so)}"` : ''}${i.cap ? ` stroke-linecap="${['', 'round', 'square'][i.cap]}"` : ''}${i.join ? ` stroke-linejoin="${['', 'round', 'bevel'][i.join]}"` : ` stroke-miterlimit="${n(i.miter)}"`}${i.dash ? ` stroke-dasharray="${i.dash.map(n).join(' ')}"${i.off ? ` stroke-dashoffset="${n(i.off)}"` : ''}` : ''}` : '';
        body.push(`<path d="${draw(i.d)}" fill="${i.f?.g ? fade(i.f) : i.f ?? 'none'}"${i.f && i.fo < 1 ? ` fill-opacity="${u(i.fo)}"` : ''}${i.f && i.rule ? ' fill-rule="evenodd"' : ''}${line}${i.o < 1 ? ` opacity="${u(i.o)}"` : ''}/>`);
        break;
      }
      case 'img': images = true; body.push(`<image width="1" height="1" preserveAspectRatio="none" transform="matrix(${i.m.map(u).join(' ')})"${i.o < 1 ? ` opacity="${u(i.o)}"` : ''}${i.sharp ? ' style="image-rendering:pixelated"' : ''} xlink:href="${i.pic.uri()}"/>`); break;
      case 'clip': clips++; defs.push(`<clipPath id="clip${clips}"><rect x="${n(i.x)}" y="${n(i.y)}" width="${n(i.w)}" height="${n(i.h)}"/></clipPath>`); body.push(`<g clip-path="url(#clip${clips})">`); break;
      case 'ball': {
        const line = i.ow ? ` stroke="${i.oc}" stroke-width="${n(i.ow)}"` : '', local = `transform="matrix(${n(i.r)} 0 0 ${n(i.r)} ${n(i.x)} ${n(i.y)})"`;
        if (i.mix) {
          const at = t => `${u(Math.cos(t * 2 * Math.PI))} ${u(Math.sin(t * 2 * Math.PI))}`;
          body.push(`<g ${local}>${i.mix.map(([c, a, b]) => b - a > .9999 ? `<circle r="1" fill="${paint('cut', c, i.s)}"/>` : `<path d="M0 0L${at(a)}A1 1 0 ${b - a > .5 ? 1 : 0} 1 ${at(b)}Z" fill="${paint('cut', c, i.s)}"/>`).join('')}</g><circle cx="${n(i.x)}" cy="${n(i.y)}" r="${n(i.r)}" fill="none"${line}/>`);
        } else if (i.cut) body.push(`<path ${local} d="M${i.cut.map(([x, y]) => `${u(x)} ${u(y)}`).join('L')}Z" fill="${paint('cut', i.c, i.s)}"${i.ow ? ` stroke="${i.oc}" stroke-width="${u(i.ow / i.r)}" stroke-linejoin="round"` : ''}/>`);
        else body.push(`<circle cx="${n(i.x)}" cy="${n(i.y)}" r="${n(i.r)}" fill="${paint('ball', i.c, i.s)}"${line}/>`);
        break;
      }
      case 'rod': {
        const r = i.r, y = [-i.uy * i.side, i.ux * i.side], L = i.len / r, m = `transform="matrix(${u(r * i.ux)} ${u(r * i.uy)} ${u(r * y[0])} ${u(r * y[1])} ${n(i.x)} ${n(i.y)})"`;
        body.push(`<path ${m} d="${rodPath(L, i.bulge).map(q => q.join('')).join('')}" fill="${paint('rod', i.c, i.s, i.at)}"/>`);
        if (i.ow) { const e = k => { const x = i.x + k * r * y[0], z = i.y + k * r * y[1]; return `M${n(x)} ${n(z)}L${n(x + i.len * i.ux)} ${n(z + i.len * i.uy)}`; }; body.push(`<path d="${e(-1)}${e(1)}" fill="none" stroke="${i.oc}" stroke-width="${n(i.ow)}"/>`); }
        break;
      }
      case 'poly': body.push(`<path d="${poly(i.p)}Z" fill="${i.f ?? 'none'}"${i.f && i.o < 1 ? ` fill-opacity="${u(i.o)}"` : ''}${i.c ? ` stroke="${i.c}" stroke-width="${n(i.w)}" stroke-linejoin="round"` : ''}/>`); break;
      case 'line': body.push(`<path d="${poly(i.p)}" fill="none" stroke="${i.c}" stroke-width="${n(i.w)}"${i.cap === 'round' ? ' stroke-linecap="round"' : ''} stroke-linejoin="round"${i.dash ? ` stroke-dasharray="${i.dash.map(n).join(' ')}"` : ''}/>`); break;
      case 'circle': body.push(`<circle cx="${n(i.x)}" cy="${n(i.y)}" r="${n(i.r)}" fill="${i.f ?? 'none'}"${i.c ? ` stroke="${i.c}" stroke-width="${n(i.w)}"` : ''}/>`); break;
      case 'box': body.push(`<rect x="${n(i.x)}" y="${n(i.y)}" width="${n(i.w)}" height="${n(i.h)}" rx="${n(i.r)}" fill="${i.f}" fill-opacity="${u(i.o)}" stroke="${i.c}" stroke-width="${n(i.lw)}"/>`); break;
      case 'text': {
        const see = (i.o ?? 1) < 1 ? ` opacity="${u(i.o)}"` : '', halo = i.halo ? ` stroke="${i.halo.c}" stroke-width="${n(i.halo.w)}" stroke-linejoin="round" paint-order="stroke"` : '';
        if (curves) {
          let d = '';
          outlines(i, (c, q) => { d += c + q.map(n).join(' '); });
          // programs without paint-order would draw the halo over the letters, so it gets a path of its own
          if (d) body.push((i.halo ? `<path d="${d}" fill="${i.halo.c}" stroke="${i.halo.c}" stroke-width="${n(i.halo.w)}" stroke-linejoin="round"/>` : '') + `<path d="${d}" fill="${i.c}"${see}/>`);
        } else {
          const runs = i.t.runs.map(r => `<tspan x="${n(r.x)}" y="${n(r.dy)}" font-size="${n(r.size)}"${r.font.name.endsWith('b') ? ' font-weight="bold"' : ''}${r.font.name.endsWith('i') ? ' font-style="italic"' : ''}${r.bar ? ' text-decoration="overline"' : ''}${!r.font.name.startsWith(page.family) ? ` font-family="${esc(FAMILIES[r.font.name.slice(0, -1)].css)}"` : ''}>${esc(r.s)}</tspan>`).join('');
          body.push(`<text transform="translate(${n(i.x)} ${n(i.y)})${i.rot ? ` rotate(${n(i.rot)})` : ''}" fill="${i.c}"${halo}${see} font-family="${esc(FAMILIES[page.family].css)}" xml:space="preserve">${runs}</text>`);
        }
        break;
      }
    }
  }
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg"${images ? ' xmlns:xlink="http://www.w3.org/1999/xlink"' : ''} width="${n(page.w)}mm" height="${n(page.h)}mm" viewBox="0 0 ${n(page.w)} ${n(page.h)}">
<title>${esc(title)}</title>${note ? `\n<metadata id="crystal-figure-lab">${esc(note)}</metadata>` : ''}
<defs>
${defs.join('\n')}
</defs>
${clear ? '' : `<rect width="100%" height="100%" fill="${page.bg}"/>\n`}${body.join('\n')}
</svg>
`;
}
