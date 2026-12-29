// SPDX-License-Identifier: GPL-3.0-or-later
// Small parts of the page: fields, switches, sections. Each keeps itself in step with the document.
import { readNumber, show, clamp } from './vec.js';

/** h('button.btn', {onclick}, 'Text'): an element with its classes, properties and children */
export function h(tag, props = {}, ...kids) {
  const [name, ...cls] = tag.split('.'), e = document.createElement(name || 'div');
  if (cls.length) e.className = cls.join(' ');
  if (props instanceof Node || typeof props !== 'object' || props === null || Array.isArray(props)) { kids.unshift(props); props = {}; }
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'html') e.innerHTML = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k in e && k !== 'list' && k !== 'form') e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat(9).filter(x => x !== null && x !== undefined && x !== false));
  return e;
}

/** A group of controls that is brought up to date together */
export class Panel {
  constructor() { this.list = []; }
  bind(f) { this.list.push(f); f(); }
  sync() { for (const f of this.list) f(); }
}

let n = 0;
const id = () => `f${++n}`;
const busy = e => document.activeElement === e && !e.dataset.done;

/** Remembered per browser: open sections, the chosen tab. The page works without it. */
const KEY = 'crystal-figure-lab-ui';
let kept = {};
try { kept = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* storage is off */ }
export const recall = (k, or) => kept[k] ?? or;
export function remember(k, v) { kept[k] = v; try { localStorage.setItem(KEY, JSON.stringify(kept)); } catch { /* storage is off */ } }

/** The input for a number: 2.5, 2,5 and 1/3 all work, arrow keys count up and down. o: get, set, step, min, max, digits, text, read */
function numberInput(p, o, name) {
  const show1 = () => { const x = o.get(); return x === null || x === undefined || Number.isNaN(x) ? '' : o.text ? o.text(x) : show(x, o.digits ?? 3); };
  const ok = x => !Number.isNaN(x) && x >= (o.min ?? -Infinity) && x <= (o.max ?? Infinity);
  const take = x => { try { o.set(x); return true; } catch { return false; } };
  const e = h('input', {
    type: 'text', id: name, autocomplete: 'off', spellcheck: false, inputmode: o.min >= 0 ? 'decimal' : null, 'aria-label': o.aria,
    oninput: () => { const x = (o.read ?? readNumber)(e.value), good = ok(x) && take(x); e.setAttribute('aria-invalid', !good); },
    onblur: () => { e.value = show1(); e.removeAttribute('aria-invalid'); },
    onkeydown: ev => {
      if (ev.key === 'Enter') e.blur();
      const d = { ArrowUp: 1, ArrowDown: -1 }[ev.key];
      if (!d) return;
      ev.preventDefault();
      take(+clamp((o.get() ?? 0) + d * (o.step ?? 1) * (ev.shiftKey ? 10 : 1), o.min ?? -Infinity, o.max ?? Infinity).toFixed(6)); e.value = show1(); e.removeAttribute('aria-invalid');
    }
  });
  p.bind(() => { if (!busy(e)) e.value = show1(); });
  return e;
}

/** Label above, number with its unit below */
export function num(p, label, o) {
  const i = id();
  return h('label.num', { htmlFor: i, title: o.title }, h('span', { html: label }), h('span.with', numberInput(p, o, i), o.unit ? h('i', o.unit) : null));
}

/** A slider with the number beside it, which can also be typed */
export function slide(p, label, o) {
  const i = id(), to = o.to ?? (x => x), from = o.from ?? (x => x);
  const r = h('input', { type: 'range', min: to(o.min), max: to(o.max), step: o.fine ?? o.step ?? .01, 'aria-label': o.aria ?? label, oninput: () => o.set(+from(+r.value).toFixed(4)) });
  p.bind(() => { r.value = to(o.get()); });
  return h('div.slide', h('label', { htmlFor: i, html: label }), r, h('span.with', numberInput(p, { ...o, min: o.low ?? o.min, max: o.high ?? o.max }, i), o.unit ? h('i', o.unit) : null));
}

export function check(p, label, o) {
  const e = h('input', { type: 'checkbox', onchange: () => o.set(e.checked) });
  p.bind(() => { e.checked = !!o.get(); });
  return h('label.check', e, h('span', { html: label }));
}

/** A few choices side by side. list: [[value, html], …] */
export function seg(p, label, list, o) {
  const b = list.map(([v, t]) => h('button', { type: 'button', html: t, onclick: () => o.set(v), title: o.titles?.[v] }));
  p.bind(() => { const now = o.get(); b.forEach((e, i) => e.setAttribute('aria-pressed', list[i][0] === now)); });
  return h('div.row1', h('span.lab', { html: label }), h('div.seg', { role: 'group', 'aria-label': label.replace(/<[^>]*>/g, '') }, b));
}

export function pick(p, label, list, o) {
  const i = id(), e = h('select', { id: i, onchange: () => o.set(list[e.selectedIndex][0]) }, list.map(([v, t]) => h('option', { value: String(v) }, t)));
  p.bind(() => { const k = list.findIndex(x => x[0] === o.get()); if (k >= 0) e.selectedIndex = k; });
  return h('div.row1', h('label.lab', { htmlFor: i, html: label }), e);
}

/** A line of text. Changes while typing. */
export function line(p, label, o) {
  const i = id(), e = h('input', { id: i, type: 'text', placeholder: o.placeholder ?? '', autocomplete: 'off', oninput: () => o.set(e.value) });
  p.bind(() => { if (!busy(e)) e.value = o.get(); });
  return h('label.num.wide', { htmlFor: i }, h('span', { html: label }), e);
}

/** A part of the panel that opens and closes, and remembers which */
export function part(title, key, open, ...kids) {
  const d = h('details.part', { open: recall('open-' + key, open), ontoggle: () => remember('open-' + key, d.open) }, h('summary', { html: title }), h('div.in', kids));
  return d;
}

/** Show some text in place of the label for a moment */
export function flash(btn, text) {
  const old = btn.dataset.label ??= btn.innerHTML;
  btn.textContent = text;
  clearTimeout(btn.timer);
  btn.timer = setTimeout(() => { btn.innerHTML = old; delete btn.dataset.label; }, 1700);
}
