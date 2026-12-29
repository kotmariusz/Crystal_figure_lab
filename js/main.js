// SPDX-License-Identifier: GPL-3.0-or-later
// Start-up and navigation. Each section is a module that fills <main>.
const views = {
  studio: () => import('./studio.js').then(m => m.showStudio),
  guide: () => import('./guide.js').then(m => m.showGuide)
};
const root = document.getElementById('view');
let turn = 0;

async function route(first) {
  const name = location.hash.slice(1).split(/[-=]/)[0], view = views[name] ? name : 'studio', mine = ++turn;
  document.querySelectorAll('.top nav a').forEach(a => { if (a.getAttribute('href') === '#' + view) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  try {
    const show = await views[view]();
    if (mine !== turn) return;
    document.body.dataset.view = view;
    await show(root);
    if (mine !== turn) return;
    // #guide-bonds goes to that part of the guide
    const part = location.hash.includes('-') && document.getElementById(location.hash.slice(1));
    if (part) part.scrollIntoView(); else if (first !== true) { scrollTo(0, 0); root.focus({ preventScroll: true }); }
  } catch (e) {
    console.error(e);
    root.replaceChildren(Object.assign(document.createElement('p'), { className: 'band', textContent: `This section did not load. Reload the page, or try a newer browser. (${e.message})` }));
  }
}
addEventListener('hashchange', () => { if (!location.hash.startsWith('#fig=')) route(); });
route(true);
