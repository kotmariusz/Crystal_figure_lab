// SPDX-License-Identifier: GPL-3.0-or-later
// The version without internet, and the licences.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import './setup.mjs';
import { offlinePage, modules, asFunction } from '../js/offline.js';
import { LICENCES, COPYRIGHT, setFiles, offline, home, source, fileText } from '../js/site.js';
import { EXAMPLES, examplePath } from '../js/examples.js';
import { fromDisk } from './setup.mjs';

const at = p => new URL('../' + p, import.meta.url), read = p => readFileSync(at(p), 'utf8');
const SITE = 'https://somebody.github.io/crystals/';

test('one file holds every module, font, example and licence', async () => {
  const page = await offlinePage({ from: SITE, date: new Date('2026-12-28T12:00:00Z') });
  for (const f of readdirSync(at('js'))) assert.ok(page.includes(`\n$module('js/${f}', `), f);
  for (const f of [...readdirSync(at('vendor/moyo')), ...readdirSync(at('vendor/pdfjs'))]) assert.ok(page.includes(f.endsWith('.wasm') ? `data-file="vendor/moyo/${f}"` : `/${f}', `), f);
  for (const f of readdirSync(at('fonts')).filter(f => f.endsWith('.ttf'))) assert.ok(page.includes(`data-file="fonts/${f}"`), f);
  for (const [id] of EXAMPLES) assert.ok(page.includes(`data-file="${examplePath(id)}"`), id);
  for (const [path] of LICENCES) assert.ok(page.includes(`<script type="text/plain" data-file="${path}">${read(path)}</script>`), path);
  assert.ok(page.includes(COPYRIGHT) && page.includes('Made on 2026-12-28 from ' + SITE) && page.includes('https://github.com/somebody/crystals'));
  // what a browser reads of the page: no element takes something from another file or address
  const bare = page.replace(/<!--[\s\S]*?-->/g, '').replace(/<script\b[\s\S]*?<\/script>/g, '<script></script>');
  assert.doesNotMatch(bare, /data-online|type="module"/);
  for (const [, tag, url] of bare.matchAll(/<(\w+)[^>]*\s(?:src|href)="([^"]*)"/g)) assert.match(url, tag === 'a' ? /^#/ : /^data:/, tag);
  for (const [, url] of bare.matchAll(/url\(["']?([^)]{0,30})/g)) assert.match(url, /^data:/);
});

test('packed modules export the same as the files', async () => {
  const list = await modules('js/main.js'), given = {};
  const use = path => given[path] ??= new Function('$use', '$later', `'use strict';\n${list.get(path)}`)(use, async p => use(p));
  for (const path of list.keys()) {
    if (path === 'js/main.js' || path.startsWith('vendor/pdfjs/')) continue;      // these want a browser at once
    assert.deepEqual(Object.keys(use(path)).sort(), Object.keys(await import(at(path))).sort(), path);
  }
  assert.equal(use('js/vec.js').show(1.5), '1.5');
});

test('a module in another style is refused, not packed wrongly', () => {
  assert.deepEqual(asFunction("import { a, b as c } from './x.js';\nexport const d = a + c;\nexport { d as e };\n", 'js/y.js'),
    { needs: ['js/x.js'], body: "const { a, b: c } = $use('js/x.js');\nconst d = a + c;\nreturn { d, e: d };" });
  for (const code of ["import a from './x.js';", "export * from './x.js';", 'export default 3;', 'export let a = 1;']) assert.throws(() => new Function('$use', '$later', asFunction(code, 'js/y.js').body), SyntaxError, code);
});

test('the page knows where it is, and where its source is', () => {
  assert.equal(home(), '');                                                        // in Node there is no address
  setFiles(fromDisk, { from: SITE, date: '2026-12-28' });
  assert.deepEqual([home(), source(), offline().date], [SITE, 'https://github.com/somebody/crystals', '2026-12-28']);
  setFiles(fromDisk);
  assert.equal(offline(), null);
  assert.equal(source('https://example.org/crystals/'), '');
});

test('the site takes nothing from other addresses', async () => {
  const html = await fileText('index.html'), css = await fileText('css/app.css');
  for (const [, url] of html.matchAll(/<(?:script|link|img)[^>]*\s(?:src|href)="([^"]*)"/g)) assert.doesNotMatch(url, /^(https?:)?\/\//);
  assert.doesNotMatch(css, /url\(["']?(https?:)?\/\/|@import/);
  for (const [, file] of css.matchAll(/url\("\.\.\/([^"]+)"\)/g)) assert.ok(readFileSync(at(file)).length > 1000, file);
});

test('the licence is there, unchanged, and every source file names it', () => {
  const text = read('LICENSE').replace(/\r\n/g, '\n');
  assert.equal(createHash('sha256').update(text).digest('hex'), '3972dc9744f6499f0f9b2dbf76696f2ae7ad8af9b23dde66d6af86c9dfb36986', 'the text of the GNU GPL, version 3');
  const own = ['index.html', 'css/app.css', 'fonts/make_fonts.py', ...readdirSync(at('js')).map(f => 'js/' + f), ...readdirSync(at('tests')).filter(f => f.endsWith('.mjs')).map(f => 'tests/' + f)];
  for (const f of own) assert.ok(read(f).slice(0, 200).includes('SPDX-License-Identifier: GPL-3.0-or-later'), f);
});
