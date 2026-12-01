// BLOC Planner 1.0.4: pages added with + Page match the planner they go into.
// The page you're on is the guide (or the nearest page that has a header bar with buttons):
//   - the new page gets the same header bar (color, size, font, border, shadow) with its own title,
//   - the same row of navigation buttons (Month, Week, Prev, Home, Next...), same size, colors and links,
//   - the planner's accent color and the guide page's paper color / background,
//   - boxes of the same kind take the look of the guide's boxes (fill, border, corners, depth, shadow).
// Boxes added from the Widgets panel take the planner's theme too (themeNewWidget).
// A tick box at the bottom of the + Page menu turns both off (remembered).
(() => {
  const PREF = 'bloc.matchNewPages.v1';
  const LOOK_KEYS = ['accentColor', 'bgColor', 'bgColorOpacity', 'borderColor', 'borderWidth', 'borderStyle', 'cornerRadius',
    'depth', 'shadowOn', 'shadowOffset', 'shadowBlur', 'textColor', 'headingFont', 'opacity'];
  const HEADER_LOOK = LOOK_KEYS.concat(['fontSize', 'align', 'height', 'y', 'x']);

  const enabled = () => { try { return localStorage.getItem(PREF) !== 'off'; } catch (_) { return true; } };
  const setEnabled = (on) => { try { localStorage.setItem(PREF, on ? 'on' : 'off'); } catch (_) {} };
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const hasTarget = (w) => w.type === 'navtab' && !!w.targetPageId;

  // The header bar: a link-less navtab near the top, the widest one there.
  function findHeader(page) {
    const H = (typeof appState !== 'undefined' && appState.height) || 1024;
    const c = (page.widgets || []).filter(w => w.type === 'navtab' && !w.targetPageId && w.role !== 'dividerBanner' && w.y < H * 0.14 && w.width > 160);
    return c.sort((a, b) => a.y - b.y || b.width - a.width)[0] || null;
  }
  // Navigation buttons: linked navtabs in the header's band (or the top band if there is no header).
  function findNavButtons(page, header) {
    const H = (typeof appState !== 'undefined' && appState.height) || 1024;
    const top = header ? header.y - 4 : 0, bottom = header ? header.y + header.height + 4 : H * 0.14;
    return (page.widgets || []).filter(w => hasTarget(w) && w.y >= top && w.y + w.height <= bottom).sort((a, b) => a.x - b.x);
  }
  function isGuide(page) { const h = findHeader(page); return !!(h && findNavButtons(page, h).length); }

  // The page you're on, else the nearest page (before, then after) with a header and buttons.
  function findGuide(active) {
    const P = appState.pages, i = P.findIndex(p => p.id === (active && active.id));
    if (active && isGuide(active)) return active;
    for (let d = 1; d < P.length; d++) {
      if (i - d >= 0 && isGuide(P[i - d])) return P[i - d];
      if (i + d < P.length && isGuide(P[i + d])) return P[i + d];
    }
    return null;
  }

  function apply(newPage, active) {
    if (!enabled() || !newPage || newPage.templateType === 'divider' || newPage.templateType === 'index') return false;
    const guide = findGuide(active);
    if (!guide) return false;
    const gHeader = findHeader(guide), gButtons = findNavButtons(guide, gHeader);

    // 1. header + buttons
    const oldHeader = findHeader(newPage);
    const oldButtons = findNavButtons(newPage, oldHeader);
    const title = oldHeader ? oldHeader.title : String(newPage.name || 'Notes').replace(/^Blank Sheet.*$/, 'Notes').toUpperCase();
    const subtitle = oldHeader ? (oldHeader.subtitle || '') : '';
    newPage.widgets = newPage.widgets.filter(w => w !== oldHeader && !oldButtons.includes(w));
    const header = clone(gHeader);
    header.id = uid('w'); header.title = title; header.subtitle = subtitle;
    delete header.role;
    const buttons = gButtons.map(b => { const c = clone(b); c.id = uid('w'); return c; });
    // The header + buttons take the guide's band; push the new page's boxes down if they'd sit underneath it.
    const bandBottom = Math.max(header.y + header.height, ...buttons.map(b => b.y + b.height));
    const firstTop = Math.min(...newPage.widgets.map(w => w.y), Infinity);
    if (firstTop < bandBottom + 8 && Number.isFinite(firstTop)) {
      const shift = bandBottom + 16 - firstTop, H = appState.height;
      newPage.widgets.forEach(w => { w.y += shift; if (w.y + w.height > H - 16) w.height = Math.max(40, H - 16 - w.y); });
    }
    newPage.widgets.unshift(header, ...buttons);

    // 2. look of the other boxes: same kind on the guide page first, then anywhere in the planner
    const accent = (typeof plannerMainAccent === 'function' && plannerMainAccent()) || '';
    const findLike = (type) => (guide.widgets || []).find(w => w.type === type && !hasTarget(w) && w !== gHeader)
      || appState.pages.slice(0, 60).flatMap(p => p.widgets || []).find(w => w.type === type && w.type !== 'navtab');
    newPage.widgets.forEach(w => {
      if (w === header || buttons.includes(w)) return;
      const like = w.type === 'navtab' ? null : findLike(w.type);
      if (like) LOOK_KEYS.forEach(k => { if (like[k] !== undefined) w[k] = clone(like[k]); else delete w[k]; });
      else if (accent && w.type !== 'navtab' && w.type !== 'sticker' && w.type !== 'image') w.accentColor = accent;
    });

    // 3. paper
    newPage.bgColor = guide.bgColor || newPage.bgColor;
    if (guide.bgImage) { newPage.bgImage = guide.bgImage; newPage.bgOpacity = guide.bgOpacity; }
    return true;
  }

  // ---- boxes added from the Widgets panel (and widget packs, shapes, symbols) take the planner's theme ----
  // Same kind of box already in the planner (this page first) -> copy its look; otherwise use the planner's accent color.
  // A plain Header / Button box takes the look of this page's header bar. Pictures keep their own colors.
  function themeNewWidget(w, pg) {
    if (!w || w.type === 'image') return false;
    const accent = (typeof plannerMainAccent === 'function' && plannerMainAccent()) || '';
    if (w.type === 'sticker' || w.type === 'shape') {
      if (accent) { w.accentColor = accent; if (w.type === 'shape') w.shapeFill = accent; }
      return !!accent;
    }
    if (w.type === 'navtab') {
      if (w.targetPageId) return false;   // Home / Prev / Next keep their own colors (they join the button row instead)
      const h = findHeader(pg) || appState.pages.slice(0, 60).map(findHeader).find(Boolean);
      if (!h || h.id === w.id) return false;
      ['bgColor', 'bgColorOpacity', 'textColor', 'borderColor', 'borderWidth', 'borderStyle', 'cornerRadius', 'depth', 'shadowOn', 'shadowOffset', 'shadowBlur', 'headingFont']
        .forEach(k => { if (h[k] !== undefined) w[k] = clone(h[k]); });
      if (!h.textColor && typeof readableTextOn === 'function') w.textColor = readableTextOn(w.bgColor);
      return true;
    }
    const like = (pg.widgets || []).find(x => x !== w && x.type === w.type)
      || appState.pages.slice(0, 60).flatMap(p => p.widgets || []).find(x => x !== w && x.type === w.type);
    if (like) { LOOK_KEYS.forEach(k => { if (like[k] !== undefined) w[k] = clone(like[k]); }); return true; }
    if (accent) { w.accentColor = accent; return true; }
    return false;
  }
  if (typeof addWidget === 'function') {
    const _addWidget = addWidget;
    addWidget = function () { // eslint-disable-line no-global-assign
      const pg = getActivePage(), before = new Set(pg ? pg.widgets.map(x => x.id) : []);
      const r = _addWidget.apply(this, arguments);
      const p2 = getActivePage(), w = p2 && p2.widgets.find(x => !before.has(x.id));
      if (w && enabled() && themeNewWidget(w, p2)) { renderCanvas(); renderInspector(); }
      return r;
    };
  }

  // Tick box in the + Page menu
  function addToggle() {
    const menu = document.getElementById('insertPageMenu');
    if (!menu || menu.querySelector('#matchNewPagesToggle')) return;
    const row = document.createElement('label');
    row.className = 'mt-1 pt-2 border-t border-slate-700 px-2.5 py-1.5 flex items-start gap-2 text-slate-200 cursor-pointer';
    row.innerHTML = '<input id="matchNewPagesToggle" type="checkbox" class="mt-0.5 accent-emerald-500">' +
      '<span>Match this planner<span class="block text-[10px] text-slate-400">New pages and boxes get the same header, buttons and colors</span></span>';
    menu.appendChild(row);
    const cb = row.querySelector('input'); cb.checked = enabled();
    cb.addEventListener('change', () => setEnabled(cb.checked));
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addToggle); else addToggle();

  window.BlocPageMatch = { apply, themeNewWidget, enabled, setEnabled, findHeader, findNavButtons, findGuide };
})();
