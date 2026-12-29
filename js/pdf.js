// SPDX-License-Identifier: GPL-3.0-or-later
// The list of shapes as a PDF file, written byte by byte: smooth shading, embedded fonts, no pixels.
import { ballStops, rodStops, FOCUS, rgb } from './shade.js';
import { rodPath, outlines } from './svg.js';
import { pack, unpack, toBytes as bytes } from './bytes.js';
import { around } from './vec.js';

const fix = n => x => { const s = x.toFixed(n).replace(/\.?0+$/, ''); return s === '-0' ? '0' : s; }, f = fix(4), fine = fix(7);
const col = c => rgb(c).map(x => f(x)).join(' ');
const hex = s => [...s].map(c => c.toString(16).padStart(4, '0')).join('');
const utf16 = s => { let o = 'feff'; for (let i = 0; i < s.length; i++) o += s.charCodeAt(i).toString(16).padStart(4, '0'); return `<${o}>`; };

/** A colour that changes in steps: one linear piece between each pair of stops */
function shadeFunction(stops) {
  const piece = (a, b) => `<</FunctionType 2/Domain[0 1]/C0[${col(a[1])}]/C1[${col(b[1])}]/N 1>>`, p = stops.slice(1).map((b, i) => piece(stops[i], b));
  if (p.length === 1) return p[0];
  return `<</FunctionType 3/Domain[0 1]/Functions[${p.join('')}]/Bounds[${stops.slice(1, -1).map(s => f(s[0])).join(' ')}]/Encode[${p.map(() => '0 1').join(' ')}]>>`;
}

const C = .5523, CIRCLE = `1 0 m 1 ${C} ${C} 1 0 1 c -${C} 1 -1 ${C} -1 0 c -1 -${C} -${C} -1 0 -1 c ${C} -1 1 -${C} 1 0 c h`;
/** Part of the unit circle from angle a to b as Bézier curves */
function sector(a, b) {
  const n = Math.max(1, Math.ceil((b - a) / (Math.PI / 2))), d = (b - a) / n, k = 4 / 3 * Math.tan(d / 4);
  let s = `0 0 m ${f(Math.cos(a))} ${f(Math.sin(a))} l`;
  for (let i = 0; i < n; i++) { const p = a + i * d, q = p + d; s += ` ${[Math.cos(p) - k * Math.sin(p), Math.sin(p) + k * Math.cos(p), Math.cos(q) + k * Math.sin(q), Math.sin(q) - k * Math.cos(q), Math.cos(q), Math.sin(q)].map(f).join(' ')} c`; }
  return s + ' h';
}

/** page as drawPage gives it. curves: letters as shapes instead of text. note: stored inside, to open the figure again. */
export async function toPdf(page, { curves = false, clear = false, title = '', note = '', now = new Date() } = {}) {
  const obj = [], add = o => obj.push(o), ref = i => `${i} 0 R`;
  const catalog = add(null), pages = add(null), leaf = add(null), info = add(null);
  // done: the data is packed already, and dict says how
  const stream = async (dict, data, done = false) => { const b = typeof data === 'string' ? bytes(data) : data, z = done ? null : await pack(b), body = z && z.length < b.length ? z : b; return { head: `<<${dict}${body === z ? '/Filter/FlateDecode' : ''}/Length ${body.length}>>`, body }; };
  const shades = new Map(), balls = new Map(), alphas = new Map(), fonts = new Map(), pics = new Map(), masks = [], groups = [], s = [];
  const shading = (kind, c, look, at) => {
    const key = [kind, c, look, at].join();
    if (!shades.has(key)) {
      const [x, y] = FOCUS[look], rod = kind === 'rod', fn = shadeFunction(rod ? rodStops(c, look, at) : ballStops(c, look));
      shades.set(key, { name: `S${shades.size + 1}`, id: add(`<</ShadingType ${rod ? 2 : 3}/ColorSpace/DeviceRGB/Coords[${rod ? '0 -1 0 1' : `${x} ${y} 0 0 0 1`}]/Function ${fn}/Extend[true true]>>`) });
    }
    return shades.get(key);
  };
  const ball = (c, look) => { const key = c + look; if (!balls.has(key)) balls.set(key, { name: `B${balls.size + 1}`, c, look, id: add(null) }); return balls.get(key).name; };
  const alpha = (o, line = 1) => { const key = `/ca ${f(o)}${line < 1 ? `/CA ${f(line)}` : ''}`; if (!alphas.has(key)) alphas.set(key, `G${alphas.size + 1}`); return alphas.get(key); };
  const picture = p => { if (!pics.has(p)) pics.set(p, { name: `P${pics.size + 1}`, id: add(null) }); return pics.get(p).name; };
  const draw = d => d.map(([c, ...q]) => c === 'Z' ? 'h' : `${q.map(f).join(' ')} ${c.toLowerCase()}`).join(' ');
  /** The gradient of a chart: {name, mask: how it lets the ground through, if some of its colours do} */
  const fade = g => {
    const key = JSON.stringify([g.g, g.p, g.stops]);
    if (!shades.has(key)) {
      const [a, b, c, d, e] = g.p, coords = (g.g === 'lin' ? [a, b, c, d] : [d, e, 0, a, b, c]).map(fine).join(' '), see = g.stops.some(x => x[2] < 1);
      const make = value => {
        const st = [];
        // from 0 to 1, and always upwards: a sharp step becomes a very steep one
        for (const [t, q] of [[0, value(g.stops[0])], ...g.stops.map(x => [x[0], value(x)]), [1, value(g.stops.at(-1))]]) { const l = st.at(-1); if (!l || t > l[0]) st.push([t, q]); else if (q !== l[1] && l[0] < 1) st.push([Math.min(1, l[0] + 1e-4), q]); }
        return add(`<</ShadingType ${g.g === 'lin' ? 2 : 3}/ColorSpace/DeviceRGB/Coords[${coords}]/Function ${shadeFunction(st)}/Extend[true true]>>`);
      };
      const it = { name: `S${shades.size + 1}`, id: make(x => x[1]) };
      shades.set(key, it);
      if (see) {
        const grey = make(x => '#' + Math.round(x[2] * 255).toString(16).padStart(2, '0').repeat(3)), id = add(null);
        masks.push([id, grey]); it.mask = `G${alphas.size + 1}`;
        alphas.set(`/SMask<</Type/Mask/S/Luminosity/G ${ref(id)}>>`, it.mask);
      }
    }
    return shades.get(key);
  };
  const fontOf = t => { if (!fonts.has(t)) fonts.set(t, { name: `F${fonts.size + 1}`, used: new Map() }); return fonts.get(t); };
  const poly = p => p.map(([x, y], i) => `${f(x)} ${f(y)} ${i ? 'l' : 'm'}`).join(' ');

  const k = 72 / 25.4, W = page.w * k, H = page.h * k;
  s.push(`q ${f(k)} 0 0 ${f(-k)} 0 ${f(H)} cm 1 j`);
  if (!clear) s.push(`${col(page.bg)} rg 0 0 ${f(page.w)} ${f(page.h)} re f`);
  for (const i of page.items) {
    switch (i.k) {
      case 'clip': s.push(`q ${f(i.x)} ${f(i.y)} ${f(i.w)} ${f(i.h)} re W n`); break;
      case '/clip': case '/cut': case '/t': s.push('Q'); break;
      case 't': s.push(`q ${fine(i.s)} 0 0 ${fine(i.s)} ${f(i.x)} ${f(i.y)} cm`); break;
      case 'cut': s.push(`q ${draw(i.d)} ${i.rule ? 'W*' : 'W'} n`); break;
      case 'path': {
        const d = draw(i.d), see = i.f ? i.o * i.fo : 1, line = i.c && i.w ? i.o * i.so : 1, soft = see < 1 || line < 1 ? `/${alpha(see, line)} gs ` : '';
        const fill = !i.f ? '' : i.f.g ? `q ${d} ${i.rule ? 'W*' : 'W'} n ${i.f.m.map(fine).join(' ')} cm ${fade(i.f).mask ? `/${fade(i.f).mask} gs ` : ''}/${fade(i.f).name} sh Q ` : `${col(i.f)} rg ${d} ${i.rule ? 'f*' : 'f'} `;
        const stroke = i.c && i.w ? `${i.cap} J ${i.join} j ${f(i.miter)} M ${i.dash ? `[${i.dash.map(f).join(' ')}] ${f(i.off)} d ` : ''}${col(i.c)} RG ${f(i.w)} w ${d} S ` : '';
        // a see-through shape with a fill and a line lets the ground through as one
        if (i.o < 1 && fill && stroke && !i.f.g && groups.length < 3000) {
          const b = around(i.d), m = i.w * (i.join ? 1 : i.miter), g = { name: `T${groups.length + 1}`, id: add(null), box: [b[0] - m, b[1] - m, b[2] + m, b[3] + m], text: `${i.fo < 1 || i.so < 1 ? `/${alpha(i.fo, i.so)} gs ` : ''}${fill}${stroke}`, gs: i.fo < 1 || i.so < 1 ? alpha(i.fo, i.so) : '' };
          groups.push(g); s.push(`q /${alpha(i.o, i.o)} gs /${g.name} Do Q`);
          break;
        }
        s.push(`q ${soft}${fill}${stroke}Q`);
        break;
      }
      case 'img': { const [a, b, c, d, x, y] = i.m, [p, q, r, t, u, v] = i.pic.unit; s.push(`q ${i.o < 1 ? `/${alpha(i.o)} gs ` : ''}${[a * p + c * q, b * p + d * q, a * r + c * t, b * r + d * t, a * u + c * v + x, b * u + d * v + y].map(fine).join(' ')} cm /${picture(i.pic)} Do Q`); break; }
      case 'ball': {
        const m = `q ${f(i.r)} 0 0 ${f(i.r)} ${f(i.x)} ${f(i.y)} cm`, line = shape => i.ow ? ` ${col(i.oc)} RG ${f(i.ow / i.r)} w ${shape} S` : '';
        if (i.mix) s.push(`${m} ${i.mix.map(([c, a, b]) => i.s === 'flat' ? `${col(c)} rg ${sector(a * 2 * Math.PI, b * 2 * Math.PI)} f` : `q ${sector(a * 2 * Math.PI, b * 2 * Math.PI)} W n /${shading('ball', c, i.s).name} sh Q`).join(' ')}${line(CIRCLE)} Q`);
        else if (i.cut) { const p = poly(i.cut) + ' h'; s.push(`${m} ${i.s === 'flat' ? `${col(i.c)} rg ${p} f` : `q ${p} W n /${shading('ball', i.c, i.s).name} sh Q`}${line(p)} Q`); } else if (i.s === 'flat') s.push(`${m} ${col(i.c)} rg ${CIRCLE} f${line(CIRCLE)} Q`);
        else s.push(`${m} /${ball(i.c, i.s)} Do${line(CIRCLE)} Q`);
        break;
      }
      case 'rod': {
        const r = i.r, y = [-i.uy * i.side, i.ux * i.side], L = i.len / r, path = rodPath(L, i.bulge, f).map(([c, q]) => c === 'Z' ? 'h' : `${q} ${c.toLowerCase()}`).join(' ');
        s.push(`q ${f(r * i.ux)} ${f(r * i.uy)} ${f(r * y[0])} ${f(r * y[1])} ${f(i.x)} ${f(i.y)} cm ${i.s === 'flat' ? `${col(i.c)} rg ${path} f` : `q ${path} W n /${shading('rod', i.c, i.s, i.at).name} sh Q`}${i.ow ? ` ${col(i.oc)} RG ${f(i.ow / r)} w 0 -1 m ${f(L)} -1 l 0 1 m ${f(L)} 1 l S` : ''} Q`);
        break;
      }
      case 'poly': {
        const p = poly(i.p) + ' h', see = i.f && i.o < 1;
        if (i.f) s.push(`${see ? `q /${alpha(i.o)} gs ` : ''}${col(i.f)} rg ${p} f${see ? ' Q' : ''}`);
        if (i.c) s.push(`${col(i.c)} RG ${f(i.w)} w ${p} S`);
        break;
      }
      case 'line': s.push(`${i.dash ? `[${i.dash.map(f).join(' ')}] 0 d ` : ''}${i.cap === 'round' ? '1 J ' : ''}${col(i.c)} RG ${f(i.w)} w ${poly(i.p)} S${i.cap === 'round' ? ' 0 J' : ''}${i.dash ? ' [] 0 d' : ''}`); break;
      case 'circle': s.push(`q ${f(i.r)} 0 0 ${f(i.r)} ${f(i.x)} ${f(i.y)} cm${i.f ? ` ${col(i.f)} rg ${CIRCLE} f` : ''}${i.c ? ` ${col(i.c)} RG ${f(i.w / i.r)} w ${CIRCLE} S` : ''} Q`); break;
      case 'box': {
        const { x, y, w, h, r } = i, q = r * (1 - C), p = `${f(x + r)} ${f(y)} m ${f(x + w - r)} ${f(y)} l ${[x + w - q, y, x + w, y + q, x + w, y + r].map(f).join(' ')} c ${f(x + w)} ${f(y + h - r)} l ${[x + w, y + h - q, x + w - q, y + h, x + w - r, y + h].map(f).join(' ')} c ${f(x + r)} ${f(y + h)} l ${[x + q, y + h, x, y + h - q, x, y + h - r].map(f).join(' ')} c ${f(x)} ${f(y + r)} l ${[x, y + q, x + q, y, x + r, y].map(f).join(' ')} c h`;
        s.push(`q /${alpha(i.o)} gs ${col(i.f)} rg ${p} f Q`, `${col(i.c)} RG ${f(i.lw)} w ${p} S`);
        break;
      }
      case 'text': {
        const see = (i.o ?? 1) < 1;
        if (see) s.push(`q /${alpha(i.o)} gs`);
        if (curves) {
          let d = '', at = [0, 0];
          outlines(i, (c, q) => {
            if (c === 'Q') { const [a, b, x, y] = q; d += `${[at[0] + 2 / 3 * (a - at[0]), at[1] + 2 / 3 * (b - at[1]), x + 2 / 3 * (a - x), y + 2 / 3 * (b - y), x, y].map(f).join(' ')} c `; at = [x, y]; } else if (c === 'Z') d += 'h '; else { d += `${q.map(f).join(' ')} ${c.toLowerCase()} `; at = q; }
          });
          if (d) s.push((i.halo ? `${col(i.halo.c)} RG ${f(i.halo.w)} w ${d}S ` : '') + `${col(i.c)} rg ${d}f`);
          if (see) s.push('Q');
          break;
        }
        const a = i.rot * Math.PI / 180, cs = Math.cos(a), sn = Math.sin(a), write = i.t.runs.map(r => {
          const t = fontOf(r.font), g = [...r.s].map(c => { const id = r.font.glyph(c); t.used.set(id, c); return id; });
          return `/${t.name} ${f(r.size)} Tf ${[cs, sn, sn, -cs, i.x + r.x * cs - r.dy * sn, i.y + r.x * sn + r.dy * cs].map(f).join(' ')} Tm <${hex(g)}> Tj`;
        }).join(' ');
        s.push(`BT ${i.halo ? `1 Tr ${col(i.halo.c)} RG ${f(i.halo.w)} w ${write} 0 Tr ` : ''}${col(i.c)} rg ${write} ET`);
        for (const r of i.t.runs) if (r.bar) { const y = r.dy - (r.font.caps + .17) * r.size, h = .065 * r.size; s.push(`${poly([[r.x + r.w * .1, y], [r.x + r.w * .9, y], [r.x + r.w * .9, y + h], [r.x + r.w * .1, y + h]].map(([x, z]) => [i.x + x * cs - z * sn, i.y + x * sn + z * cs]))} h f`); }
        if (see) s.push('Q');
        break;
      }
    }
  }
  s.push('Q');

  for (const b of balls.values()) { const sh = shading('ball', b.c, b.look); obj[b.id - 1] = await stream(`/Type/XObject/Subtype/Form/BBox[-1.01 -1.01 1.01 1.01]/Resources<</Shading<</${sh.name} ${ref(sh.id)}>>>>`, `${CIRCLE} W n /${sh.name} sh`); }
  const set = (id, o) => { obj[id - 1] = o; };
  for (const [p, { id }] of pics) set(id, await p.object({ add, set, stream, ref }));
  for (const g of groups) set(g.id, await stream(`/Type/XObject/Subtype/Form/BBox[${g.box.map(f).join(' ')}]/Group<</S/Transparency/CS/DeviceRGB>>/Resources<<${g.gs ? `/ExtGState<</${g.gs}<<${[...alphas].find(x => x[1] === g.gs)[0]}>>>>` : ''}>>`, g.text));
  for (const [id, sh] of masks) set(id, await stream(`/Type/XObject/Subtype/Form/BBox[-1e5 -1e5 1e5 1e5]/Group<</S/Transparency/CS/DeviceRGB>>/Resources<</Shading<</S1 ${ref(sh)}>>>>`.replaceAll('1e5', '100000'), '/S1 sh'));
  const fontRefs = [];
  for (const [t, u] of fonts) {
    const file = add(await stream(`/Length1 ${t.bytes.length}`, t.bytes)), name = { sans: 'FigureSans', serif: 'FigureSerif', roman: 'FigureRoman', dejavu: 'DejaVuSans' }[t.name.slice(0, -1)] + { r: '-Regular', b: '-Bold', i: '-Italic' }[t.name.at(-1)];
    const m = x => Math.round(x * 1000), box = t.box.map(x => m(x / t.em)).join(' '), used = [...u.used].sort((a, b) => a[0] - b[0]);
    const desc = add(`<</Type/FontDescriptor/FontName/${name}/Flags ${/^(serif|roman)/.test(t.name) ? 6 : 4}/FontBBox[${box}]/ItalicAngle ${f(t.angle)}/Ascent ${m(t.ascent)}/Descent ${-m(t.descent)}/CapHeight ${m(t.caps)}/StemV ${t.name.endsWith('b') ? 140 : 80}/FontFile2 ${ref(file)}>>`);
    const cid = add(`<</Type/Font/Subtype/CIDFontType2/BaseFont/${name}/CIDSystemInfo<</Registry(Adobe)/Ordering(Identity)/Supplement 0>>/FontDescriptor ${ref(desc)}/CIDToGIDMap/Identity/DW 500/W[${used.map(([g]) => `${g}[${f(t.advance(g) * 1000)}]`).join('')}]>>`);
    const lines = used.map(([g, c]) => `<${g.toString(16).padStart(4, '0')}> <${[...Array(c.length).keys()].map(q => c.charCodeAt(q).toString(16).padStart(4, '0')).join('')}>`), blocks = [];
    for (let q = 0; q < lines.length; q += 100) blocks.push(`${Math.min(100, lines.length - q)} beginbfchar\n${lines.slice(q, q + 100).join('\n')}\nendbfchar`);
    const map = add(await stream('', `/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo <</Registry (Adobe) /Ordering (UCS) /Supplement 0>> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <ffff>\nendcodespacerange\n${blocks.join('\n')}\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend`));
    fontRefs.push(`/${u.name} ${ref(add(`<</Type/Font/Subtype/Type0/BaseFont/${name}/Encoding/Identity-H/DescendantFonts[${ref(cid)}]/ToUnicode ${ref(map)}>>`))}`);
  }
  const content = add(await stream('', s.join('\n'))), pad = x => String(x).padStart(2, '0'), off = -now.getTimezoneOffset();
  const date = `D:${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}${off < 0 ? '-' : '+'}${pad(Math.floor(Math.abs(off) / 60))}'${pad(Math.abs(off) % 60)}'`;
  const own = note ? add(await stream('', new TextEncoder().encode(note))) : 0;
  const res = [fontRefs.length && `/Font<<${fontRefs.join('')}>>`, shades.size && `/Shading<<${[...shades.values()].map(x => `/${x.name} ${ref(x.id)}`).join('')}>>`, balls.size + pics.size + groups.length && `/XObject<<${[...balls.values(), ...pics.values(), ...groups].map(b => `/${b.name} ${ref(b.id)}`).join('')}>>`, alphas.size && `/ExtGState<<${[...alphas].map(([o, g]) => `/${g}<<${o}>>`).join('')}>>`].filter(Boolean).join('');
  obj[catalog - 1] = `<</Type/Catalog/Pages ${ref(pages)}${own ? `/PieceInfo<</CrystalFigureLab<</LastModified(${date})/Private ${ref(own)}>>>>/LastModified(${date})` : ''}>>`;
  obj[pages - 1] = `<</Type/Pages/Kids[${ref(leaf)}]/Count 1>>`;
  obj[leaf - 1] = `<</Type/Page/Parent ${ref(pages)}/MediaBox[0 0 ${f(W)} ${f(H)}]/Resources<<${res}>>/Contents ${ref(content)}/Group<</S/Transparency/CS/DeviceRGB>>>>`;
  obj[info - 1] = `<</Title ${utf16(title)}/Creator ${utf16('Crystal figure lab')}/CreationDate(${date})>>`;

  const out = [bytes('%PDF-1.5\n%\xe2\xe3\xcf\xd3\n')], at = [];
  let pos = out[0].length;
  const push = b => { out.push(b); pos += b.length; };
  obj.forEach((o, i) => {
    at.push(pos);
    if (typeof o === 'string') push(bytes(`${i + 1} 0 obj\n${o}\nendobj\n`)); else { push(bytes(`${i + 1} 0 obj\n${o.head}\nstream\n`)); push(o.body); push(bytes('\nendstream\nendobj\n')); }
  });
  const start = pos;
  push(bytes(`xref\n0 ${obj.length + 1}\n0000000000 65535 f \n${at.map(x => `${String(x).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<</Size ${obj.length + 1}/Root ${ref(catalog)}/Info ${ref(info)}>>\nstartxref\n${start}\n%%EOF\n`));
  const all = new Uint8Array(pos);
  let p = 0;
  for (const b of out) { all.set(b, p); p += b.length; }
  return all;
}

/** The note inside a PDF, SVG or PNG that this program wrote, or null */
export async function findNote(data) {
  const text = new TextDecoder('latin1').decode(data);
  if (text.startsWith('%PDF')) {
    const m = /\/CrystalFigureLab<<[^>]*\/Private (\d+) 0 R/.exec(text);
    if (!m) return null;
    const h = new RegExp(`\\n${m[1]} 0 obj\\n<<([^>]*)/Length (\\d+)>>\\nstream\\n`).exec(text);
    if (!h) return null;
    const from = h.index + h[0].length, raw = data.slice(from, from + +h[2]);
    return new TextDecoder().decode(h[1].includes('FlateDecode') ? await unpack(raw) : raw);
  }
  if (data[0] === 0x89 && text.slice(1, 4) === 'PNG') {
    const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
    for (let p = 8; p + 12 <= data.length;) {
      const n = v.getUint32(p);
      if (text.slice(p + 4, p + 8) === 'iTXt' && text.slice(p + 8, p + 26) === 'crystal-figure-lab') return new TextDecoder().decode(data.slice(p + 8 + 23, p + 8 + n));
      p += 12 + n;
    }
    return null;
  }
  const s = /<metadata id="crystal-figure-lab">([\s\S]*?)<\/metadata>/.exec(new TextDecoder().decode(data));
  return s ? s[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&') : null;
}
