// SPDX-License-Identifier: GPL-3.0-or-later
// The page on screen, and everything done with the hand on it: choose a view, turn, zoom, move, pick atoms, measure.
import { drawPage, places, shown } from './page.js';
import { paint } from './canvas.js';
import { turn } from './scene.js';
import { put } from './state.js';
import { pageAround } from './document.js';
import { font } from './font.js';
import { clamp } from './vec.js';

const MARK = '#00808f', HOT = '#ff5a33', GRIP = 7.5;       // colours, and how far the grip of a view stands above it, in pixels
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const ease = t => t * t * (3 - 2 * t);

export class Stage {
  /**
   * store: the document. ui: {sel, show: page | view | text, measuring, picks, mark}: what is chosen on screen, not part of the document.
   * on: {select(i), pick(atom | null, view), chart(i): somebody tapped an empty place for a chart, drawn()}
   */
  constructor(store, host, ui, on) {
    Object.assign(this, { store, host, ui, on });
    this.c = document.createElement('canvas');
    this.c.tabIndex = 0;
    this.c.setAttribute('role', 'application');
    this.c.setAttribute('aria-label', 'The page with its views. Arrow keys turn the chosen view, plus and minus change its size, 0 fits it, Page up and Page down go to another view.');
    host.append(this.c);
    this.g = this.c.getContext('2d');
    this.hold = null; this.tween = null; this.down = new Map(); this.act = null;
    new ResizeObserver(() => this.redraw()).observe(host);
    this.bind();
  }

  redraw() {
    if (this.queued) return;
    this.queued = true;
    requestAnimationFrame(() => { this.queued = false; this.draw(); });
  }

  get view() { return shown(this.store.doc)[this.ui.sel]; }
  /** Change settings of the chosen view */
  edit(change, key) { const i = this.ui.sel, v = this.view; this.store.set(put(this.store.doc, ['views', i], { ...v, ...change }), key && `${key}${v.id}`); }

  draw() {
    const r = this.host.getBoundingClientRect(), W = r.width, H = r.height, d = Math.min(3, devicePixelRatio || 1);
    if (W < 20 || H < 20) return;
    if (this.c.width !== Math.round(W * d) || this.c.height !== Math.round(H * d)) { this.c.width = Math.round(W * d); this.c.height = Math.round(H * d); }
    let doc = this.store.doc;
    // on the way from one direction to another
    const t = this.tween, now = performance.now();
    if (t) {
      const q = ease(clamp((now - t.t0) / t.ms, 0, 1)), v = doc.views.findIndex(x => x.id === t.id);
      if (q >= 1 || v < 0) this.tween = null; else {
        if (t.from) doc = put(doc, ['views', v], { ...doc.views[v], ...Object.fromEntries(['elev', 'azim', 'roll'].map(k => [k, t.from[k] + (t.to[k] - t.from[k]) * q])) });
        if (t.place) { const end = this.fitOf(doc, t.id); if (end) this.glide = { id: t.id, place: { s: t.place.s + (end.s - t.place.s) * q, x: t.place.x + (end.x - t.place.x) * q, y: t.place.y + (end.y - t.place.y) * q } }; }
        this.redraw();
      }
      if (!this.tween) this.glide = null;
    }
    const page = this.page = drawPage(doc, this.hold ?? this.glide), sel = page.views[this.ui.sel] ?? page.views[0];
    const free = doc.page.layout === 'free', alone = this.ui.show === 'view' && sel, round = this.around(doc), pad = alone ? 10 : Math.min(26, W * .035);
    const area = alone ? { x: sel.rect.x - 3, y: sel.rect.y - 3, w: sel.rect.w + 6, h: sel.rect.h + 6 } : round ? { x: -round.x, y: -round.y, w: doc.page.fit.w, h: doc.page.fit.h } : { x: 0, y: 0, w: page.w, h: page.h };
    const k = this.k = Math.max(.05, Math.min((W - 2 * pad) / area.w, (H - 2 * pad) / area.h));
    this.ox = (W - area.w * k) / 2 - area.x * k; this.oy = (H - area.h * k) / 2 - area.y * k;
    const g = this.g, X = x => (this.ox + x * k) * d, Y = y => (this.oy + y * k) * d;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.c.width, this.c.height);
    g.save();
    g.shadowColor = 'rgba(0,20,26,.45)'; g.shadowBlur = 18 * d; g.shadowOffsetY = 4 * d;
    g.fillStyle = round ? '#ffffff' : page.bg; g.fillRect(X(area.x), Y(area.y), area.w * k * d, area.h * k * d);
    g.restore();
    g.save();
    g.beginPath(); g.rect(X(area.x), Y(area.y), area.w * k * d, area.h * k * d); g.clip();
    if (round) { this.paintAround(g, round, area, k * d, X(area.x), Y(area.y)); g.fillStyle = page.bg; g.fillRect(X(0), Y(0), page.w * k * d, page.h * k * d); }
    // what stands over the edge of the figure is not in its file either
    if (round) { g.save(); g.beginPath(); g.rect(X(0), Y(0), page.w * k * d, page.h * k * d); g.clip(); }
    this.paintPage(g, page, k * d, this.ox * d, this.oy * d);
    if (round) g.restore();
    if (sel) for (const p of [...this.ui.picks.map(a => [a, HOT]), ...(this.ui.mark ? [[this.ui.mark, MARK]] : [])]) {
      const q = sel.hits.find(x => x.atom.i === p[0].i && x.atom.n.join() === p[0].n.join());
      if (q) { g.beginPath(); g.arc(X(q.x), Y(q.y), (q.r * k + 3.5) * d, 0, 7); g.strokeStyle = '#ffffff'; g.lineWidth = 5 * d; g.stroke(); g.strokeStyle = p[1]; g.lineWidth = 2.5 * d; g.stroke(); }
    }
    g.restore();
    for (const [i, v] of page.views.entries()) if (v.empty && (!alone || i === this.ui.sel)) this.hint(g, v, X, Y, k, d);
    if (this.hot) { const { x, y, w, h } = this.hot; g.strokeStyle = MARK; g.lineWidth = 1.25 * d; g.setLineDash([3 * d, 2.5 * d]); g.beginPath(); g.roundRect(X(x) - 4 * d, Y(y) - 4 * d, w * k * d + 8 * d, h * k * d + 8 * d, 3 * d); g.stroke(); g.setLineDash([]); }
    if (sel && !alone && !round && page.views.length > 1 | free) {
      const { x, y, w, h } = sel.rect, m = free ? 0 : 1.2;
      g.strokeStyle = MARK; g.lineWidth = 2 * d; g.beginPath(); g.roundRect(X(x - m), Y(y - m), (w + 2 * m) * k * d, (h + 2 * m) * k * d, 5 * d); g.stroke();
      if (free) {
        for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { g.beginPath(); g.arc(X(x + a * w), Y(y + b * h), 6 * d, 0, 7); g.fillStyle = '#ffffff'; g.fill(); g.lineWidth = 2.5 * d; g.stroke(); }
        // the grip stands on the frame, so that it does not hide the caption
        const top = Y(y) - GRIP * d;
        g.fillStyle = MARK; g.beginPath(); g.roundRect(X(x + w / 2) - 24 * d, top - 7.5 * d, 48 * d, 15 * d, [7.5 * d, 7.5 * d, 0, 0]); g.fill();
        g.fillStyle = '#ffffff'; for (const q of [-7, 0, 7]) { g.beginPath(); g.arc(X(x + w / 2) + q * d, top, 1.8 * d, 0, 7); g.fill(); }
      }
    }
    if (this.lines) { g.strokeStyle = HOT; g.lineWidth = 1 * d; g.setLineDash([4 * d, 3 * d]); for (const [a, v] of this.lines) { g.beginPath(); if (a === 'x') { g.moveTo(X(v), Y(0)); g.lineTo(X(v), Y(page.h)); } else { g.moveTo(X(0), Y(v)); g.lineTo(X(page.w), Y(v)); } g.stroke(); } g.setLineDash([]); }
    this.on.drawn();
  }

  /** The page. Crystals that did not change since the last time are copied from a picture of them, so only one is drawn while it turns. */
  paintPage(g, page, k, ox, oy) {
    paint(g, page.title, k, ox, oy);
    const moving = this.tween?.id ?? this.hold?.id, old = this.layers ?? new Map(), now = this.layers = new Map();
    for (const v of page.views) {
      const a = v.area, clip = () => { g.save(); g.beginPath(); g.rect(ox + a.x * k, oy + a.y * k, a.w * k, a.h * k); g.clip(); };
      if (v.clip) clip();
      if (v.id === moving) paint(g, v.body, k, ox, oy, v.body.length > 5000);
      else {
        // names of atoms may stand a little outside the place of the view
        const m = 9 * k, x = Math.floor(ox + a.x * k - m), y = Math.floor(oy + a.y * k - m), key = [v.body, k, ox, oy, a.w, a.h];
        let l = old.get(v.id);
        if (!l || key.some((q, i) => q !== l.key[i])) {
          l ??= { c: document.createElement('canvas') };
          l.key = key; l.c.width = Math.ceil(a.w * k + 2 * m) + 1; l.c.height = Math.ceil(a.h * k + 2 * m) + 1;
          paint(l.c.getContext('2d'), v.body, k, ox - x, oy - y);
        }
        now.set(v.id, l);
        g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(l.c, x, y);
      }
      if (v.clip) g.restore();
      paint(g, v.rest, k, ox, oy);
    }
  }

  /** The page of the document around the figure, when it is shown there */
  around(doc) {
    const { fit, family } = doc.page;
    if (this.ui.show !== 'text' || !fit.on) return null;
    const f = family === 'serif' ? 'serif' : font('roman') ? 'roman' : family, key = JSON.stringify([fit, f]);
    if (this.text?.key !== key) this.text = { key, ...pageAround(fit, f) };
    return this.text;
  }
  paintAround(g, t, a, k, x, y) {
    const key = [k, a.w, a.h].join(), W = Math.ceil(a.w * k), H = Math.ceil(a.h * k);
    if (t.size !== key) { t.size = key; t.c = Object.assign(document.createElement('canvas'), { width: W, height: H }); paint(t.c.getContext('2d'), t.items, k, t.x * k, t.y * k); }
    g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(t.c, Math.round(x), Math.round(y));
  }
  /** What to do with a place that waits for a chart, or why it shows none. Only on screen. */
  hint(g, v, X, Y, k, d) {
    const { x, y, w, h } = v.area, name = this.store.doc.files[this.store.doc.views.find(q => q.id === v.id)?.chart.file]?.name, touch = matchMedia('(pointer: coarse)').matches;
    const lines = { none: ['A place for a chart', touch ? 'Tap to open one' : 'Click to open one, or drop a file here'], wait: ['Reading the chart …'], lost: [`${name || 'The file'} is not here any more`, 'Open it again'] }[v.empty] ?? [name ?? '', v.empty];
    g.strokeStyle = '#9fb3b6'; g.lineWidth = 1.5 * d; g.setLineDash([6 * d, 5 * d]); g.beginPath(); g.roundRect(X(x) + d, Y(y) + d, w * k * d - 2 * d, h * k * d - 2 * d, 8 * d); g.stroke(); g.setLineDash([]);
    g.textAlign = 'center'; g.fillStyle = '#4b6267';
    const wide = w * k * d - 20 * d;
    lines.filter(Boolean).forEach((t, i) => { let z = (i ? 13.5 : 16) * d; const f = () => `${i ? 400 : 600} ${z}px "IBM Plex Sans", system-ui, sans-serif`; g.font = f(); const full = g.measureText(t).width; if (full > wide) { z = Math.max(9 * d, z * wide / full); g.font = f(); } g.fillText(t, X(x + w / 2), Y(y + h / 2) + (i * 22 - 4) * d); });
    g.textAlign = 'start';
  }
  /** Draw everything anew: a chart has arrived, or a sharper picture of one */
  renew() { this.layers = new Map(); this.redraw(); }

  /** Where the view will come to rest once it is let go */
  fitOf(doc, id) { return drawPage(doc).views.find(v => v.id === id)?.place; }

  /** Let a view glide to its new place, and to its new direction if `from` is given */
  move(from, ms = 420) {
    const v = this.view, old = this.page?.views[this.ui.sel];
    if (!v || !old || old.id !== v.id || still()) return;
    let start = null;
    if (from) { start = { elev: from.elev, azim: from.azim, roll: from.roll }; for (const k of ['azim', 'roll']) start[k] = v[k] + ((start[k] - v[k] + 540) % 360 + 360) % 360 - 180; }
    this.tween = { id: v.id, t0: performance.now(), ms, from: start, to: v, place: old.place };
    this.redraw();
  }
  /** New angles for the chosen view, with a short turn on screen */
  look(angles) { const old = this.view; this.edit(angles); this.move(old); }

  /* ---------- the hand ---------- */

  at(e) { const r = this.c.getBoundingClientRect(); return [(e.clientX - r.left - this.ox) / this.k, (e.clientY - r.top - this.oy) / this.k]; }

  /** What lies under this point: a corner or the grip of a free view, a piece such as the legend, an atom, a view, or nothing */
  under(x, y, touch) {
    if (!this.page) return {};
    const near = (touch ? 20 : 10) / this.k, sel = this.page.views[this.ui.sel];
    const alone = this.ui.show === 'view', m = (touch ? 8 : 3) / this.k, on = s => x > s.x - m && x < s.x + s.w + m && y > s.y - m && y < s.y + s.h + m;
    if (this.store.doc.page.layout === 'free' && sel && this.ui.show === 'page') {
      const { x: a, y: b, w, h } = sel.rect;
      for (const [i, j] of [[1, 1], [0, 1], [1, 0], [0, 0]]) if (Math.hypot(x - a - i * w, y - b - j * h) < near) return { size: [i, j], view: this.ui.sel };
      if (Math.abs(x - a - w / 2) < 24 / this.k + near / 2 && Math.abs(y - b + GRIP / this.k) < near) return { grip: true, view: this.ui.sel };
    }
    const title = this.page.titleBox;
    if (title && !alone && on(title)) return { view: this.ui.sel, spot: { ...title, name: 'title' } };
    // a text that was moved may stand outside its view
    if (sel) { const s = sel.spots.find(q => q.name === 'text' && on(q)); if (s) return { view: this.ui.sel, spot: s }; }
    const inside = v => x >= v.rect.x && x <= v.rect.x + v.rect.w && y >= v.rect.y && y <= v.rect.y + v.rect.h;
    let view = sel && inside(sel) ? this.ui.sel : -1;
    if (view < 0) view = alone ? this.ui.sel : this.page.views.findLastIndex(inside);
    if (view < 0) return {};
    const v = this.page.views[view], spot = v.spots.find(on);
    let atom = null;
    for (let i = v.hits.length - 1; i >= 0 && !atom; i--) { const q = v.hits[i]; if (Math.hypot(x - q.x, y - q.y) < Math.max(q.r, (touch ? 11 : 5) / this.k)) atom = q.atom; }
    return { view, spot, atom, empty: v.empty };
  }

  bind() {
    const c = this.c;
    c.style.touchAction = 'none';
    c.addEventListener('contextmenu', e => e.preventDefault());
    c.addEventListener('pointerdown', e => {
      try { c.setPointerCapture(e.pointerId); } catch { /* made by a script */ }
      this.down.set(e.pointerId, [e.clientX, e.clientY]);
      this.tween = this.glide = null;
      if (this.down.size === 2) return this.startPinch();
      if (this.down.size > 2) return;
      const [x, y] = this.at(e), hit = this.under(x, y, e.pointerType !== 'mouse');
      if (hit.view >= 0 && hit.view !== this.ui.sel) this.on.select(hit.view);
      const v = this.view, i = this.ui.sel, start = { x: e.clientX, y: e.clientY, moved: 0, hit, v };
      if (!v || hit.view === undefined) this.act = null;
      else if (hit.size) this.act = { ...start, kind: 'size', box: { ...v.box } };
      else if (hit.grip) this.act = { ...start, kind: 'box', box: { ...v.box } };
      else if (hit.spot) this.act = { ...start, kind: hit.spot.name === 'text' || hit.spot.name === 'title' ? 'text' : hit.spot.name === 'layers' ? 'layers' : 'spot', from: hit.spot.name === 'title' ? this.store.doc.page.titleAt : hit.spot.name === 'text' ? v.move[hit.spot.key] ?? [0, 0] : hit.spot.up ? { dx: 0, dy: hit.spot.up } : v[hit.spot.name] };
      else if (hit.empty) this.act = { ...start, kind: 'none' };
      else this.act = { ...start, kind: e.shiftKey || e.button === 2 || v.kind === 'chart' ? 'pan' : 'turn', place: this.page?.views[i]?.place };
    });
    c.addEventListener('pointermove', e => {
      if (!this.down.has(e.pointerId)) { if (e.pointerType === 'mouse') this.hover(e); return; }
      this.down.set(e.pointerId, [e.clientX, e.clientY]);
      if (this.act?.kind === 'pinch') return this.pinch();
      const a = this.act;
      if (!a) return;
      const dx = e.clientX - a.x, dy = e.clientY - a.y;
      a.moved = Math.max(a.moved, Math.hypot(dx, dy));
      if (a.moved < 4) return;
      const X = dx / this.k, Y = dy / this.k, i = this.ui.sel;
      c.style.cursor = 'grabbing'; this.hot = null;
      if (a.kind === 'turn') {
        this.hold = { id: a.v.id, place: a.place };
        this.edit(turn(a.v, dx * .5, dy * .5), 'turn');
      } else if (a.kind === 'pan') { const r = this.page.views[i].area; this.edit({ pan: [+(a.v.pan[0] + X / r.w).toFixed(4), +(a.v.pan[1] + Y / r.h).toFixed(4)] }, 'pan'); } else if (a.kind === 'spot') { const n = a.hit.spot.name; this.edit({ [n]: { ...this.view[n], dx: Math.round((a.from.dx + X) * 2) / 2, dy: Math.round((a.from.dy + Y) * 2) / 2 } }, 'spot'); } else if (a.kind === 'text') this.place(a.hit.spot, [a.from[0] + X, a.from[1] + Y].map(q => Math.round(q * 4) / 4));
      else if (a.kind === 'layers') this.edit({ layers: { ...this.view.layers, dx: Math.round((a.from.dx + X * a.hit.spot.along[0] + Y * a.hit.spot.along[1]) * 2) / 2 } }, 'layers');
      else if (a.kind === 'box') this.edit({ box: this.snap({ ...a.box, x: a.box.x + X, y: a.box.y + Y }, false) }, 'box');
      else if (a.kind === 'size') {
        const [p, q] = a.hit.size, b = { ...a.box };
        if (p) b.w = Math.max(10, a.box.w + X); else { b.w = Math.max(10, a.box.w - X); b.x = a.box.x + a.box.w - b.w; }
        if (q) b.h = Math.max(10, a.box.h + Y); else { b.h = Math.max(10, a.box.h - Y); b.y = a.box.y + a.box.h - b.h; }
        this.edit({ box: this.snap(b, a.hit.size) }, 'size');
      }
    });
    const up = e => {
      if (!this.down.delete(e.pointerId)) return;
      const a = this.act;
      if (a?.kind === 'pinch') { if (!this.down.size) { this.act = null; this.settle(); } return; }
      this.act = null; this.lines = null;
      c.style.cursor = '';
      if (!a) { if (e.type === 'pointerup') this.on.pick(null); return this.redraw(); }
      if (a.moved < 4) {
        if (e.type === 'pointerup') {
          // two quick taps, which not every phone reports as a double click
          const now = performance.now(), l = this.tap, twice = e.pointerType !== 'mouse' && !this.ui.measuring && l && now - l.now < 350 && Math.hypot(l.x - e.clientX, l.y - e.clientY) < 30;
          this.tap = twice ? null : { now, x: e.clientX, y: e.clientY };
          if (twice) { this.on.pick(null); this.back(a.hit); } else if (a.hit.empty) this.on.chart(this.ui.sel); else this.on.pick(a.hit.atom ?? null);
        }
      } else if (a.kind === 'turn') this.settle();
      this.redraw();
    };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    c.addEventListener('dblclick', e => { if (this.view) this.back(this.under(...this.at(e))); });
    c.addEventListener('pointerleave', () => { if (this.hot) { this.hot = null; this.redraw(); } });
    c.addEventListener('wheel', e => {
      const [x, y] = this.at(e), hit = this.under(x, y);
      if (hit.view === undefined || !this.view) return;
      e.preventDefault();
      if (hit.view !== this.ui.sel) this.on.select(hit.view);
      this.zoom(Math.exp(-e.deltaY * (e.deltaMode ? .05 : e.ctrlKey ? .01 : .0014)));
    }, { passive: false });
    c.addEventListener('keydown', e => {
      const step = e.shiftKey ? 1 : 5, d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key], n = shown(this.store.doc).length;
      if (!this.view || e.ctrlKey || e.metaKey || e.altKey) return;
      if (d && this.view.kind === 'chart') { const r = this.page.views[this.ui.sel].area, v = this.view, q = e.shiftKey ? .2 : 1; this.edit({ pan: [+(v.pan[0] + Math.sign(d[0]) * q / r.w).toFixed(4), +(v.pan[1] + Math.sign(d[1]) * q / r.h).toFixed(4)] }, 'pan'); } else if (d) this.edit(turn(this.view, ...d), 'keys');
      else if (e.key === '+' || e.key === '=') this.zoom(1.1);
      else if (e.key === '-') this.zoom(1 / 1.1);
      else if (e.key === '0') this.fit();
      else if (e.key === 'PageDown') this.on.select((this.ui.sel + 1) % n);
      else if (e.key === 'PageUp') this.on.select((this.ui.sel + n - 1) % n);
      else return;
      e.preventDefault();
    });
  }

  /** Move a caption, a measured value, a length or the title to [right, down] mm from where it stands by itself */
  place(spot, at) {
    const v = this.view;
    if (spot.name === 'title') return this.store.set(put(this.store.doc, ['page', 'titleAt'], at), 'titleAt');
    const move = { ...v.move };
    if (at[0] || at[1]) move[spot.key] = at; else delete move[spot.key];
    this.edit({ move }, 'text' + spot.key);
  }
  /** A double click: what was moved goes back to where it came from, everything else fills its place again */
  back(hit) {
    const s = hit.spot, v = this.view, n = s?.name, home = n === 'title' ? this.store.doc.page.titleAt : n === 'text' ? v.move[s.key] : n && [v[n].dx, v[n].dy ?? 0];
    if (home?.some(x => x)) { if (n === 'title' || n === 'text') this.place(s, [0, 0]); else this.edit({ [n]: { ...v[n], dx: 0, ...('dy' in v[n] && { dy: 0 }) } }); } else if (!hit.empty) this.fit();
  }

  zoom(f) {
    const v = this.view;
    if (v.kind === 'chart') return this.edit({ zoom: clamp(+(v.zoom * f).toFixed(4), .1, 20) }, 'zoom');
    if (v.scale) this.edit({ scale: clamp(+(v.scale * f).toFixed(4), .05, 100) }, 'zoom'); else this.edit({ zoom: clamp(+(v.zoom * f).toFixed(4), .1, 20) }, 'zoom');
  }
  /** Back to the size that fills the place of the view */
  fit() { const v = this.view, chart = v.kind === 'chart'; if (v.zoom === 1 && !v.pan[0] && !v.pan[1] && (chart || !v.scale)) return; this.edit({ zoom: 1, pan: [0, 0], ...(chart ? {} : { scale: null }) }); this.move(null, 220); }
  /** After a turn, the crystal fills its place again. It gets there in a short glide. */
  settle() { this.hold = null; this.move(null, 220); this.redraw(); }

  startPinch() {
    const [a, b] = [...this.down.values()], v = this.view, i = this.ui.sel;
    if (!v) return;
    this.hold = null;
    this.act = { kind: 'pinch', d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], v, area: this.page.views[i].area };
  }
  pinch() {
    if (this.down.size < 2) return;
    const [a, b] = [...this.down.values()], p = this.act, f = Math.hypot(a[0] - b[0], a[1] - b[1]) / p.d, X = ((a[0] + b[0]) / 2 - p.m[0]) / this.k, Y = ((a[1] + b[1]) / 2 - p.m[1]) / this.k;
    this.edit({ ...(p.v.scale && p.v.kind !== 'chart' ? { scale: clamp(p.v.scale * f, .05, 100) } : { zoom: clamp(p.v.zoom * f, .1, 20) }), pan: [p.v.pan[0] + X / p.area.w, p.v.pan[1] + Y / p.area.h] }, 'pinch');
  }

  hover(e) {
    const [x, y] = this.at(e), u = this.under(x, y), hot = u.spot && u.spot.name !== 'layers' ? u.spot : null;
    this.c.style.cursor = u.size ? (u.size[0] === u.size[1] ? 'nwse-resize' : 'nesw-resize') : u.spot?.name === 'layers' ? (Math.abs(u.spot.along[0]) > .7 ? 'ew-resize' : 'ns-resize') : u.grip || u.spot ? 'move' : u.atom || u.empty ? 'pointer' : u.view >= 0 ? 'grab' : '';
    // what can be moved shows its frame
    if (hot?.x !== this.hot?.x || hot?.y !== this.hot?.y) { this.hot = hot; this.redraw(); }
  }

  /** Whole millimetres, and flush with the margins, the middle of the page and the other views when close to them */
  snap(b, size) {
    const doc = this.store.doc, p = doc.page, others = places(doc).filter((x, i) => i !== this.ui.sel), lines = [];
    const xs = [p.margin, p.w - p.margin, p.w / 2, ...others.flatMap(o => [o.x, o.x + o.w])], ys = [p.margin, p.h - p.margin, p.h / 2, ...others.flatMap(o => [o.y, o.y + o.h])];
    const to = (v, list) => list.map(q => [Math.abs(q - v), q]).filter(q => q[0] < 1.6).sort((a, c) => a[0] - c[0])[0]?.[1];
    const out = { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.w), h: Math.round(b.h) };
    for (const [k, n, list] of [['x', 'w', xs], ['y', 'h', ys]]) {
      const i = k === 'x' ? 0 : 1;
      if (size) {
        const edge = size[i] ? b[k] + b[n] : b[k], q = to(edge, list);
        if (q !== undefined) lines.push([k, q]);
        const e = q ?? Math.round(edge);
        if (size[i]) { out[k] = b[k]; out[n] = +(e - b[k]).toFixed(2); } else { out[k] = e; out[n] = +(b[k] + b[n] - e).toFixed(2); }
      } else {
        const q = [[0, to(b[k], list)], [b[n], to(b[k] + b[n], list)], [b[n] / 2, to(b[k] + b[n] / 2, list.slice(2, 3))]].find(x => x[1] !== undefined);
        if (q) { out[k] = +(q[1] - q[0]).toFixed(2); lines.push([k, q[1]]); }
        out[n] = b[n];
      }
    }
    this.lines = lines;
    return out;
  }
}
