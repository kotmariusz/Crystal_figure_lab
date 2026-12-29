// SPDX-License-Identifier: GPL-3.0-or-later
// Giving files to the reader: downloads, the clipboard, and links that hold a whole figure.

/** Is this page shown inside Claude? There a download needs a question, and only some kinds of files are allowed. */
export const inClaude = typeof window !== 'undefined' && !!window.claude?.use;
let claude;
const downloads = () => claude ??= window.claude.use('downloads').catch(() => null);

/** Offer a file. Resolves to a sentence for the reader if something went wrong, or to ''. */
export async function saveFile(name, data, type = 'application/octet-stream') {
  if (inClaude) {
    const d = await downloads();
    if (!d) return 'This view cannot save files. Open the page in a browser.';
    try { await d.save({ filename: name, data }); return ''; } catch (e) {
      if (e?.code === 'declined') return 'Not saved.';
      if (e?.code === 'rejected_extension' || e?.code === 'extension_not_enabled') {
        // kinds that are not on the list, such as .cif, travel in a zip file
        try { await d.save({ filename: name.replace(/\.[^.]+$/, '') + '.zip', data: zip([{ name, data: typeof data === 'string' ? new TextEncoder().encode(data) : data }]) }); return ''; } catch (x) { return x?.code === 'declined' ? 'Not saved.' : 'Saving did not work here.'; }
      }
      return e?.code === 'host_unavailable' ? 'This app cannot save files. Open the page in a browser.' : 'Saving did not work. Try again in a moment.';
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 20000);
  return '';
}

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    const t = document.createElement('textarea');       // no permission: the older way
    t.value = text; t.readOnly = true; t.style.cssText = 'position:fixed;top:0;opacity:0';
    document.body.append(t); t.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { /* blocked */ }
    t.remove();
    return ok;
  }
}

function crc32(bytes) {
  let c = ~0;
  for (const b of bytes) { c ^= b; for (let k = 0; k < 8; k++) c = c >>> 1 ^ (c & 1 ? 0xedb88320 : 0); }
  return ~c >>> 0;
}
/** A zip file without compression. files: [{name, data: bytes}] */
export function zip(files, now = new Date()) {
  const enc = new TextEncoder(), body = [], dir = [], u16 = n => [n & 255, n >> 8 & 255], u32 = n => [...u16(n), ...u16(n >>> 16)];
  const time = now.getHours() << 11 | now.getMinutes() << 5 | now.getSeconds() >> 1, date = now.getFullYear() - 1980 << 9 | now.getMonth() + 1 << 5 | now.getDate();
  let at = 0;
  for (const f of files) {
    const name = enc.encode(f.name), head = [...u16(20), ...u16(0x800), ...u16(0), ...u16(time), ...u16(date), ...u32(crc32(f.data)), ...u32(f.data.length), ...u32(f.data.length), ...u16(name.length), ...u16(0)];
    body.push([0x50, 0x4b, 3, 4, ...head], name, f.data);
    dir.push([0x50, 0x4b, 1, 2, ...u16(20), ...head, ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(at)], name);
    at += 30 + name.length + f.data.length;
  }
  const size = dir.reduce((s, p) => s + p.length, 0), all = [...body, ...dir, [0x50, 0x4b, 5, 6, ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length), ...u32(size), ...u32(at), ...u16(0)]];
  const out = new Uint8Array(all.reduce((s, p) => s + p.length, 0));
  let i = 0;
  for (const p of all) { out.set(p, i); i += p.length; }
  return out;
}

/** A figure in the address of the page: packed, and written with letters that a link may hold */
export async function toLink(text) {
  const b = new Uint8Array(await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
  let s = '';
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export async function fromLink(s) {
  const b = Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
}

// Files of charts are too large for the place where the figure is remembered, so they get one of their own in this browser.
const shelf = (mode, f) => new Promise((ok, no) => {
  const o = indexedDB.open('crystal-figure-lab', 1);
  o.onupgradeneeded = () => o.result.createObjectStore('charts');
  o.onerror = () => no(o.error);
  o.onsuccess = () => { try { const t = o.result.transaction('charts', mode), r = f(t.objectStore('charts')); t.oncomplete = () => { o.result.close(); ok(r?.result); }; t.onerror = t.onabort = () => { o.result.close(); no(t.error); }; } catch (e) { no(e); } };
});
const DAY = 864e5;
/** Remember the file of a chart under its key. Quietly does nothing where the browser stores nothing. */
export const keepChart = (id, { name, type, data }) => shelf('readwrite', s => s.put({ name, type, data, time: Date.now() }, id)).catch(() => {});
/** The files of a remembered figure, with their contents where they are still there. Old files that nobody uses are thrown away. */
export async function findCharts(files) {
  const out = { ...files };
  try {
    for (const [k, f] of Object.entries(files)) if (!f.data) { const x = await shelf('readonly', s => s.get(k)); if (x?.data) out[k] = { name: x.name, type: x.type, data: x.data }; }
    await shelf('readwrite', s => { const c = s.openCursor(); c.onsuccess = () => { const q = c.result; if (!q) return; if (!(q.key in files) && Date.now() - q.value.time > 2 * DAY) q.delete(); q.continue(); }; });
  } catch { /* storage is off */ }
  return out;
}
