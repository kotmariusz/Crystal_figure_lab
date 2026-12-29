// SPDX-License-Identifier: GPL-3.0-or-later
// The version without internet: the whole page as one HTML file, which opens with a double click.
// Browsers do not let a page from disk load modules or other files. So each module becomes a function, and each other file
// a block of text inside the page. The code itself stays as it is written, with its comments.
import { fileBytes, fileText, home, source, COPYRIGHT, NOTICE, LICENCES } from './site.js';
import { toBase64 } from './bytes.js';
import { FAMILIES } from './font.js';
import { EXAMPLES, examplePath } from './examples.js';

/** What the modules read while the page runs */
const files = () => [...LICENCES.map(x => x[0]), ...EXAMPLES.map(x => examplePath(x[0])), 'vendor/moyo/moyo_wasm_bg.wasm',
  ...Object.keys(FAMILIES).flatMap(k => ['r', 'b', 'i'].map(s => `fonts/${k}-${s}.ttf`))];

/* ---------- modules ---------- */

const META = 'import.' + 'meta.url';
/** A module as the body of a function. $use(path) gives what another module exports, $later(path) a promise of it.
 *  It knows the forms that this project uses: named imports, and one name after each export. */
export function asFunction(code, path) {
  const needs = [], out = [], need = to => { const p = new URL(to, 'http://x/' + path).pathname.slice(1); needs.push(p); return `'${p}'`; };
  const names = list => list.split(',').map(x => x.trim()).filter(Boolean).map(x => x.split(/\s+as\s+/));
  const body = code
    .replace(/^import\s*\{([^}]*)\}\s*from\s*(['"])(.+?)\2;/gm, (_, list, q, to) => `const { ${names(list).map(x => x.join(': ')).join(', ')} } = $use(${need(to)});`)
    .replace(/\bimport\((['"])(\.\.?\/[^'"]+)\1\)/g, (_, q, to) => `$later(${need(to)})`)
    .replace(/^export (?=(?:async )?(?:function|class|const) ([\w$]+))/gm, (_, name) => { out.push(name); return ''; })
    .replace(/export\s*\{([^}]*)\};?\s*$/, (_, list) => { for (const [a, b] of names(list)) out.push(b ? `${b}: ${a}` : a); return ''; })
    .replaceAll(META, 'document.baseURI');
  return { needs, body: `${body.trimEnd()}\nreturn { ${out.join(', ')} };` };
}
// Another form of import or export would stop the packed page. Better to hear of it now.
function compiles(body, path) {
  try { new Function('$use', '$later', body); } catch (e) { if (e instanceof SyntaxError) throw new Error(`${path} cannot be packed: ${e.message}`, { cause: e }); /* else the page may not compile code, so there is no check */ }
}
/** Every module that the page can load, each after those it needs: path -> body */
export async function modules(start) {
  const list = new Map(), seen = new Set();
  const visit = async path => {
    if (seen.has(path)) return;
    seen.add(path);
    const { body, needs } = asFunction(await fileText(path), path);
    compiles(body, path);
    for (const p of needs) await visit(p);
    list.set(path, body);
  };
  await visit(start);
  return list;
}

/* ---------- the page ---------- */

// Code must not end its own script element. Control characters, which PDF.js has in some strings, are written out.
const safe = s => s.replace(/<(?=!--|\/?script)/gi, '\\x3c').replace(/[\0-\x08\x0b\x0c\x0e-\x1f\x7f]/g, c => '\\x' + c.charCodeAt(0).toString(16).padStart(2, '0'));

async function block(path) {
  const b = await fileBytes(path), text = /\.(txt|cif|json)$|LICENSE$/.test(path) ? new TextDecoder().decode(b) : '';
  return text && !/<!--|<\/?script|[\r\0]/i.test(text) ? `<script type="text/plain" data-file="${path}">${text}</script>` : `<script type="application/octet-stream" data-file="${path}">${toBase64(b)}</script>`;
}

/** This runs first in the packed page. It takes the modules and files that follow, and hands them out. */
function begin(about) {
  const modules = {}, given = {}, use = path => given[path] ??= modules[path](use, async p => use(p));
  const read = async path => {
    const e = document.querySelector(`script[data-file="${path}"]`);
    if (!e) throw new Error(`${path} is not in this file.`);
    return e.type === 'text/plain' ? new TextEncoder().encode(e.textContent) : Uint8Array.from(atob(e.textContent), c => c.charCodeAt(0));
  };
  window.$module = (path, f) => { modules[path] = f; };
  window.$start = path => { use('js/site.js').setFiles(read, about); use(path); };
}

/** The text of the HTML file. from: the address of the page it is made of, so that links and the guide can name it */
export async function offlinePage({ from = /^http:\/\/(localhost|127\.|0\.|\[)/.test(home()) ? '' : home(), date = new Date() } = {}) {
  let html = await fileText('index.html'), css = await fileText('css/app.css');
  const put = (what, by) => { if (!html.includes(what)) throw new Error(`index.html has no ${what}`); html = html.replace(what, () => by); };
  for (const [all, url] of new Map([...css.matchAll(/url\(["']?(\.\.\/fonts\/[^"')]+)["']?\)/g)].map(m => [m[0], m[1]]))) css = css.replaceAll(all, `url(data:font/woff2;base64,${toBase64(await fileBytes(url.slice(3)))})`);
  const day = date.toISOString().slice(0, 10), code = await modules('js/main.js'), where = source(from);
  const parts = [`<script>\n(${safe(String(begin))})(${JSON.stringify({ from, date: day })});\n</script>`];
  for (const path of files()) parts.push(await block(path));
  for (const [path, body] of code) {
    const changed = path.startsWith('vendor/') ? '// Changed for this file: the lines that import and export, the address of the module, and control characters in strings.\n' : '';
    parts.push(`<script>\n$module('${path}', function ($use, $later) { 'use strict';\n${changed}${safe(body)}\n});\n</script>`);
  }
  html = html.replace(/[ \t]*<(\w+)[^>]*\sdata-online[\s>](?:[\s\S]*?<\/\1>)?[^\n]*\n/g, '');   // what only the page on a server needs
  put('<meta charset="utf-8">', `<meta charset="utf-8">\n<!--\nCrystal figure lab, the version without internet. Open this file with a double click.\nMade on ${day}${from ? ' from ' + from : ''}\n\n${COPYRIGHT}\n\n${NOTICE}\n\n`
    + `This file holds the code of the page: each module is one function below, only its import and export lines were changed.\n${where ? `The same code in separate files: ${where}\n` : ''}The licences of all parts are here, too. Look for data-file="${LICENCES.map(x => x[0]).join('", "')}".\n-->`);
  put('<link rel="stylesheet" href="css/app.css">', `<style>\n${css}</style>`);
  put('<script type="module" src="js/main.js"></script>', [...parts, `<script>$start('js/main.js');</script>`].join('\n'));
  return html;
}
