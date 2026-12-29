// SPDX-License-Identifier: GPL-3.0-or-later
// Fonts and the marks in texts. The widths were measured with fontTools.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { close } from './setup.mjs';
import { loadFamily, font } from '../js/font.js';
import { parseRich, setText, toHtml, toPlain, PT } from '../js/text.js';

const ref = JSON.parse(readFileSync(new URL('./files/fonts.json', import.meta.url)));
await Promise.all(['sans', 'serif', 'dejavu'].map(loadFamily));

test('widths, glyphs and outlines agree with fontTools', () => {
  for (const k in ref) {
    const f = font(k.slice(0, -1), k.at(-1)), r = ref[k];
    assert.equal(f.map.size, r.letters, k);
    assert.ok(close(f.width(r.text), r.width, 1e-9), `${k}: ${f.width(r.text)} ${r.width}`);
    for (const c in r.box) {
      const p = f.path(f.glyph(c)).flatMap(q => q.slice(1)), xs = p.filter((_, i) => i % 2 === 0), ys = p.filter((_, i) => i % 2);
      [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].forEach((v, i) => assert.ok(close(v, r.box[c][i], 1e-9), `${k} ${c} ${i}: ${v} ${r.box[c][i]}`));
    }
  }
});

test('marks for subscripts, bars, italics and signs', () => {
  const plain = t => parseRich(t).map(r => (r.level < 0 ? '_' : r.level > 0 ? '^' : '') + (r.bar ? '¯' : '') + (r.i ? '/' : '') + (r.b ? '*' : '') + r.s);
  assert.deepEqual(plain('MoS_2'), ['MoS', '_2']);
  assert.deepEqual(plain('MoS₂'), ['MoS', '_2']);
  assert.deepEqual(plain('$P6_3/mmc$'), ['P6', '_3', '/mmc']);
  assert.deepEqual(plain('10^{-3} \\AA'), ['10', '^-3', ' Å']);
  assert.deepEqual(plain('[1\\bar{1}0]'), ['[1', '¯1', '0]']);
  assert.deepEqual(plain('[11\u03050]'), ['[1', '¯1', '0]']);
  assert.deepEqual(plain('along \\i{a} and b*'), ['along ', '/a', ' and b*']);
  assert.deepEqual(plain('Mo_{1-x}W_xS_2'), ['Mo', '_1-x', 'W', '_x', 'S', '_2']);
  assert.deepEqual(plain('\\alpha = 90\\degree'), ['α = 90°']);
  assert.deepEqual(plain('a \\_ b'), ['a _ b']);
  assert.deepEqual(plain('x_'), ['x_']);
  for (const odd of ['', '_', '{', '}', '\\', '^^', '_{', '\\bar', '}}{{']) parseRich(odd);
  assert.equal(toHtml('MoS_2 <b>'), 'MoS<sub>2</sub> &lt;b&gt;');
  assert.equal(toPlain('Fd\\bar{3}m'), 'Fd3m');
});

test('a line of text has the width of its letters', () => {
  const t = setText('MoS_2', 10, { family: 'sans' });
  const f = font('sans');
  assert.ok(close(t.w, (f.width('MoS') + .68 * f.width('2')) * 10 * PT, 1e-9));
  assert.equal(t.runs.length, 2);
  assert.ok(t.runs[1].dy > 0 && t.runs[1].x > 0);
  // ⟨ is not in the first two families: DejaVu helps out
  assert.equal(setText('⟨100⟩', 10, { family: 'serif' }).runs[0].font.name, 'dejavur');
});
