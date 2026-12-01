// BLOC Planner 1.0.4: colors that suit the tablet you're building for (the page size picked in the top bar).
//   color       regular screens (iPad, Galaxy Tab, Surface...) and paper: every color works
//   color-eink  color e-ink (reMarkable Paper Pro, BOOX ...C, Kobo Libra Colour, Kindle Scribe Colorsoft): muted color;
//               pale pastels wash out and very bright or very dark shades merge, so strong mid-tone colors work best
//   gray-eink   black & white e-ink (reMarkable 2, Supernote, Kindle Scribe, BOOX Go, Kobo Elipsa/Sage...): ~16 grays
// The color picker shows the tablet's colors first (and only those when "Only show colors my tablet can show" is ticked),
// Restyle offers matching themes, and switching to an e-ink tablet offers to convert the planner's colors (one undo step).
// Screen types checked online Nov 27, 2026 (makers' pages and reviews): Gallery 3 / Canvas Color (~20,000 colors) on reMarkable
// Paper Pro and Paper Pro Move; Kaleido 3 (4,096 colors, color at half resolution) on BOOX Note Air4 C, Tab Ultra C Pro, Tab Mini C,
// Kobo Libra Colour and Kindle Scribe Colorsoft; 16-gray Carta / Mobius panels on reMarkable 2 and Paper Pure, Supernote Manta,
// Nomad and older A5 X / A6 X, Kindle Scribe (incl. Scribe 3), BOOX Go 10.3 and Note Max, Kobo Elipsa 2E and Sage, PocketBook
// InkPad X Pro, Huawei MatePad Paper and Lenovo Smart Paper. Check a new model's screen before adding it to a list below.
(() => {
  const GRAY = new Set(['remarkable_2', 'supernote', 'supernote_a5x', 'kindle_scribe', 'boox_go', 'boox_note_max',
    'kobo_elipsa_2e', 'kobo_sage', 'pocketbook_inkpad_x_pro', 'huawei_matepad_paper', 'lenovo_smart_paper']);
  const COLOR_EINK = new Set(['remarkable', 'remarkable_move', 'kindle_scribe_colorsoft', 'boox', 'boox_tab_mini_c', 'kobo_libra_colour']);
  const ONLY_KEY = 'bloc.onlyTabletColors.v1';

  const kindOf = (key) => GRAY.has(key) ? 'gray-eink' : COLOR_EINK.has(key) ? 'color-eink' : 'color';
  const kind = () => kindOf((typeof appState !== 'undefined' && appState.preset) || '');
  const deviceName = (key) => { const p = (typeof PAGE_PRESETS !== 'undefined' && PAGE_PRESETS[key || appState.preset]) || null; return p ? p.label.replace(/\s*[—(].*$/, '') : 'this tablet'; };
  const kindLabel = (k) => k === 'gray-eink' ? 'black & white e-ink, 16 grays' : k === 'color-eink' ? 'color e-ink' : 'full color';
  const onlyTablet = () => { try { return localStorage.getItem(ONLY_KEY) === 'on'; } catch (_) { return false; } };
  const setOnlyTablet = (on) => { try { localStorage.setItem(ONLY_KEY, on ? 'on' : 'off'); } catch (_) {} };

  // ---- color math ----
  const norm = (v) => { let c = String(v || '').trim().replace(/^#/, ''); if (/^[0-9a-f]{3}$/i.test(c)) c = c.split('').map(x => x + x).join(''); return /^[0-9a-f]{6}$/i.test(c) ? '#' + c.toUpperCase() : null; };
  const rgbOf = (hex) => { const n = parseInt(norm(hex).slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const hexOf = (c) => '#' + c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase();
  const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  const hsl = (hex) => { const h = window.BlocColorPicker ? BlocColorPicker.hexToHsl(hex) : { h: 0, s: 0, l: 50 }; return h; };
  const fromHsl = (h, s, l) => window.BlocColorPicker ? BlocColorPicker.hslToHex(h, s, l) : '#808080';
  const grayLevel = (hex) => { const g = Math.round(lum(rgbOf(hex)) / 17) * 17; return hexOf([g, g, g]); };   // 16 levels: 0, 17 ... 255

  // ---- palettes ----
  const GRAYS16 = Array.from({ length: 16 }, (_, i) => hexOf([255 - i * 17, 255 - i * 17, 255 - i * 17]));
  const EINK_COLORS = [
    '#FFFFFF', '#D4D4D4', '#A3A3A3', '#737373', '#404040', '#000000',
    ...[0, 18, 35, 50, 95, 140, 175, 200, 220, 255, 285, 320].map(h => fromHsl(h, 80, 45)),
    ...[0, 25, 45, 120, 165, 205, 230, 265, 300, 335].map(h => fromHsl(h, 70, 32)),
    ...[10, 40, 140, 190, 215, 250, 290, 330].map(h => fromHsl(h, 65, 56))];
  const palette = (k = kind()) => k === 'gray-eink' ? GRAYS16 : k === 'color-eink' ? [...new Set(EINK_COLORS)] : null;

  // Does this color show well on the tablet?
  function isSafe(hex, k = kind()) {
    hex = norm(hex); if (!hex || k === 'color') return true;
    const c = rgbOf(hex);
    if (k === 'gray-eink') return Math.max(...c) - Math.min(...c) <= 6;
    const { s, l } = hsl(hex);
    if (l >= 98 || l <= 6) return true;          // paper white and ink black
    if (s < 18) return true;                      // grays show as grays
    return s >= 35 && l >= 22 && l <= 64;
  }
  // The closest color that shows well.
  function toSafe(hex, k = kind()) {
    hex = norm(hex); if (!hex) return hex;
    if (k === 'gray-eink') return grayLevel(hex);      // always one of the 16 grays the screen has
    if (isSafe(hex, k)) return hex;
    const { h, s, l } = hsl(hex);
    return fromHsl(h, Math.max(45, s), Math.max(28, Math.min(58, l)));
  }
  // Roughly how it will look on the tablet (for the picker's "On tablet" chip).
  function preview(hex, k = kind()) {
    hex = norm(hex); if (!hex || k === 'color') return hex;
    if (k === 'gray-eink') return grayLevel(hex);
    const c = rgbOf(hex), g = lum(c), paper = [236, 233, 225];
    return hexOf(c.map((v, i) => (v * 0.6 + g * 0.4) * 0.82 + paper[i] * 0.18));
  }
  const warning = (k = kind()) => k === 'gray-eink' ? `Shows as gray on ${deviceName()}` : `May look washed out on ${deviceName()}`;

  // ---- Restyle themes for the tablet ----
  function restyleThemes(base) {
    const k = kind();
    if (k === 'gray-eink') return [['Black', '#000000'], ['Charcoal', '#222222'], ['Graphite', '#333333'], ['Dark gray', '#444444'], ['Slate gray', '#555555'], ['Steel', '#666666'], ['Mid gray', '#777777'], ['Stone', '#888888'], ['Silver', '#999999']].map(([name, accent]) => ({ name, accent }));
    if (k === 'color-eink') return base.map(t => ({ name: t.name, accent: toSafe(t.accent, k) }));
    return base;
  }

  // ---- convert a whole planner's colors (one undo step) ----
  const KEYS = ['accentColor', 'bgColor', 'borderColor', 'textColor', 'shapeFill'];
  // dark or white text reads fine on any e-ink screen: it is never "unsuitable"
  function textOk(hex) { const c = rgbOf(norm(hex)), l = lum(c) / 255; return l < 0.3 || l > 0.9; }
  function unsafeCount(k = kind()) {
    let n = 0; appState.pages.forEach(p => { if (p.bgColor && !isSafe(p.bgColor, k)) n++; (p.widgets || []).forEach(w => KEYS.forEach(key => { if (norm(w[key]) && !isSafe(w[key], k) && !(key === 'textColor' && textOk(w[key]))) n++; })); });
    return n;
  }
  // Fix the colors on some pages (or some boxes) for a tablet. No undo step or redraw: callers do that.
  function convertPages(k, pages, widgets) {
    if (k === 'color') return 0;
    let n = 0;
    const fix = (o, key) => { const v = norm(o[key]); if (v && !isSafe(v, k) && !(key === 'textColor' && textOk(v))) { o[key] = toSafe(v, k).toLowerCase(); n++; } };
    const fixWidget = (w) => {
      const autoText = !w.textColor || ['#FFFFFF', '#1E293B'].includes(norm(w.textColor));
      KEYS.forEach(key => fix(w, key));
      if (w.type === 'navtab' && autoText && norm(w.bgColor) && typeof readableTextOn === 'function') w.textColor = readableTextOn(w.bgColor);
    };
    (pages || []).forEach(p => {
      fix(p, 'bgColor'); if (p.tabColor) fix(p, 'tabColor'); (p.widgets || []).forEach(fixWidget);
      // a divider's side tab matches its (now tablet-safe) header
      if (p.templateType === 'divider' && typeof dividerBanner === 'function') { const b = dividerBanner(p); if (b && norm(b.bgColor) && (!p.tabColor || !isSafe(p.tabColor, k))) { p.tabColor = b.bgColor.toLowerCase(); n++; } }
    });
    (widgets || []).forEach(fixWidget);
    if (k === 'gray-eink' && pages && pages.length && appState.tabMode !== 'gray' && typeof TAB_GRAY_PALETTE !== 'undefined') {
      appState.tabMode = 'gray';
      // a divider with its own tab color keeps it (now gray) on its header; the rest use the gray tab palette
      getSectionDividers().forEach((p, i) => { const b = dividerBanner(p); if (b) b.bgColor = p.tabColor || TAB_GRAY_PALETTE[i % TAB_GRAY_PALETTE.length]; });
      if (typeof syncTabModeToggle === 'function') syncTabModeToggle();
    }
    return n;
  }
  function convertPlanner(k = kind()) {
    if (k === 'color') return 0;
    pushUndoSnapshot();
    const n = convertPages(k, appState.pages);
    renderPagesList(); renderCanvas(); renderInspector(); if (typeof scheduleAutosave === 'function') scheduleAutosave();
    return n;
  }

  // ---- new things follow the tablet that is already selected ----
  // The tablet you picked last stays picked. Templates, the planner wizard, pages and boxes you add then come in
  // with colors it can show (grays on black & white e-ink; good colors on color e-ink), instead of their own colors.
  // Templates and the wizard get their own Undo step, so one Undo shows their original colors.
  const following = (pagesFn, what) => {
    const k = kind(); if (k === 'color') return;
    const pages = pagesFn(); if (!pages.length) return;
    const probe = JSON.stringify(pages.map(p => [p.bgColor, p.tabColor, (p.widgets || []).map(w => KEYS.map(key => w[key]))]));
    pushUndoSnapshot();
    const n = convertPages(k, pages);
    if (!n && JSON.stringify(pages.map(p => [p.bgColor, p.tabColor, (p.widgets || []).map(w => KEYS.map(key => w[key]))])) === probe) { if (typeof undoStack !== 'undefined' && undoStack.length) undoStack.pop(); return; }
    renderPagesList(); renderCanvas(); renderInspector(); if (typeof scheduleAutosave === 'function') scheduleAutosave();
    if (typeof showToast === 'function' && !window._blocSetupFlow) setTimeout(() => showToast(`${what} set to ${k === 'gray-eink' ? 'grays' : 'colors'} that ${deviceName()} can show. One Undo shows the original colors.`), 60);
  };
  const wrap = (name, after) => {
    if (typeof window[name] !== 'function') return;
    const f = window[name];
    window[name] = function () {
      const beforeIds = new Set(appState.pages.map(p => p.id)), beforeWidgets = new Set();
      const page0 = typeof getActivePage === 'function' && getActivePage(); if (page0) (page0.widgets || []).forEach(w => beforeWidgets.add(w.id));
      const r = f.apply(this, arguments);
      const done = () => after({ newPages: () => appState.pages.filter(p => !beforeIds.has(p.id)), newWidgets: () => { const pg = getActivePage(); return pg ? (pg.widgets || []).filter(w => !beforeWidgets.has(w.id)) : []; } });
      if (r && typeof r.then === 'function') return r.then(v => { done(); return v; });
      done(); return r;
    };
  };
  wrap('replacePlannerWith', (x) => following(x.newPages, 'Template colors'));
  wrap('insertPagesAfterCurrent', (x) => following(x.newPages, 'Template colors'));
  wrap('runPlannerWizard', (x) => following(x.newPages, 'Planner colors'));
  // pages and boxes added one at a time: just use good colors (no message, no extra Undo step)
  wrap('insertTypedPage', (x) => { const k = kind(); if (k !== 'color' && convertPages(k, x.newPages())) { renderCanvas(); renderPagesList(); renderInspector(); } });
  wrap('addWidget', (x) => { const k = kind(); if (k !== 'color' && convertPages(k, null, x.newWidgets())) { renderCanvas(); renderInspector(); } });

  // Switching to an e-ink tablet: offer to convert the colors that won't show well.
  if (typeof applyPagePreset === 'function') {
    const _apply = applyPagePreset;
    applyPagePreset = async function (key) { // eslint-disable-line no-global-assign
      const before = kind();
      const r = _apply.apply(this, arguments);
      const k = kindOf(key);
      if (k !== 'color' && k !== before && !window._blocQuietPreset && unsafeCount(k) > 0 && typeof appDialog === 'function') {
        const gray = k === 'gray-eink';
        const res = await appDialog({
          title: `Make the colors suit ${deviceName(key)}?`,
          message: gray
            ? `${deviceName(key)} shows only shades of gray. Change this planner's colors to matching grays, so you see on screen what you'll get on the tablet? Pictures aren't changed, and one Undo puts the colors back.`
            : `${deviceName(key)} has a color e-ink screen: pale and very bright colors look washed out on it. Change the colors that won't show well to the nearest ones that do? Pictures aren't changed, and one Undo puts the colors back.`,
          buttons: [{ label: 'Keep my colors', value: 'keep', cancel: true }, { label: gray ? 'Change to grays' : 'Change those colors', value: 'ok', primary: true }]
        });
        if (res === 'ok' || (res && res.button === 'ok')) { const n = convertPlanner(k); if (typeof showToast === 'function') showToast(`Changed ${n} color${n === 1 ? '' : 's'} to suit ${deviceName(key)}`); }
      }
      return r;
    };
  }

  window.BlocTabletColors = { kind, kindOf, kindLabel, deviceName, palette, isSafe, toSafe, preview, warning, onlyTablet, setOnlyTablet, restyleThemes, convertPlanner, convertPages, unsafeCount, grayLevel, textOk };
})();
