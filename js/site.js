// SPDX-License-Identifier: GPL-3.0-or-later
// The page itself: whose it is, where it is, and how it reads its own files.

/** Who made the page. In a version of your own, add your name and keep the ones that are here. */
export const COPYRIGHT = 'Copyright © 2026 Mariusz Kot';
export const NOTICE = `This program is free software: you can redistribute it and/or modify it under the terms of the GNU General
Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option)
any later version.

This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied
warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU General Public License for more
details. You should have received a copy of the GNU General Public License along with this program. If not, see
<https://www.gnu.org/licenses/>.

Additional permission under section 7 of the GNU General Public License, version 3: you may combine this program
with the fonts in its folder fonts/, or with other fonts, and pass on the result, also as one file. The fonts keep
their own licences.`;
/** The licences of all parts, with the name under which the guide shows them */
export const LICENCES = [['LICENSE', 'GNU General Public License, version 3'], ['vendor/LICENSES.txt', 'Programs by others: moyo and PDF.js'], ['fonts/LICENSES.txt', 'The fonts']];

// The files of the page come from its server. The version without internet has them inside, and the tests take them from disk.
let read = async path => {
  const r = await fetch(new URL('../' + path, import.meta.url));
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
};
let packed = null;
/** f(path) gives the bytes of a file. about: {from, date} in the version without internet: which page it was made from, and when */
export function setFiles(f, about = null) { read = f; packed = about; }
export const fileBytes = path => read(path);
export const fileText = async path => new TextDecoder().decode(await read(path));

/** {from, date} in the version without internet, else null */
export const offline = () => packed;
/** The address of the page on the internet, '' if there is none */
export const home = () => packed ? packed.from : typeof location !== 'undefined' && /^https?:$/.test(location.protocol) ? location.origin + location.pathname : '';
/** Where the source code is. On GitHub Pages the address of the page says it: name.github.io/project */
export function source(address = home()) {
  const m = /^https:\/\/([\w-]+)\.github\.io\/([\w.-]+)\//.exec(address);
  return m ? `https://github.com/${m[1]}/${m[2]}` : '';
}
