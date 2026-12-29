// SPDX-License-Identifier: GPL-3.0-or-later
// The page reads its own files with fetch in a browser. Here they come from disk.
import { readFileSync } from 'node:fs';
import { initSync } from '../vendor/moyo/moyo_wasm.js';
import { setFiles } from '../js/site.js';
const at = p => new URL(p, import.meta.url);
export const fromDisk = async path => new Uint8Array(readFileSync(at('../' + path)));
setFiles(fromDisk);
initSync({ module: readFileSync(at('../vendor/moyo/moyo_wasm_bg.wasm')) });
export const file = name => readFileSync(at('files/' + name), 'utf8');
export const example = name => readFileSync(at(`../examples/${name}.cif`), 'utf8');
export const close = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
