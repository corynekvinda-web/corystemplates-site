// BLOC Planner 1.0.4: pick your tablet and a theme before a built-in template or the planner wizard starts.
// - "Use this template" (editable templates and the PDF starter templates) first asks: which tablet (page size),
//   and which theme. Themes suit the tablet: grays for black & white e-ink, colors that show well on color e-ink,
//   any color for an iPad or paper. "Keep the template's look" is always there. The template then opens already
//   sized for that tablet and restyled in that theme. (PDF starter templates have a fixed design: tablet only.)
// - The planner wizard gets the same tablet list and tablet-suited theme swatches in its form.
// - "+ Add pages" into an existing planner keeps that planner's tablet (no question).
(() => {
  const TC = () => window.BlocTabletColors;
  const themesFor = (preset) => {
    const base = typeof RESTYLE_THEMES !== 'undefined' ? RESTYLE_THEMES : [];
    if (!TC()) return base;
    const k = TC().kindOf(preset); const was = appState.preset;
    appState.preset = preset; try { return TC().restyleThemes(base); } finally { appState.preset = was; }
  };
  const kindNote = (preset) => {
    if (!TC()) return '';
    const k = TC().kindOf(preset), name = TC().deviceName(preset);
    return k === 'gray-eink' ? `${name} shows shades of gray, so these themes are grays.` : k === 'color-eink' ? `${name} has a color e-ink screen: these colors show well on it.` : 'Full-color screen: any color works.';
  };
  // change the page size without the "make the colors suit this tablet?" question (we are about to style it anyway)
  async function quietPreset(key) {
    if (!key || key === appState.preset) return;
    window._blocQuietPreset = true;
    try { await applyPagePreset(key); } finally { window._blocQuietPreset = false; }
    if (typeof syncPresetSelects === 'function') syncPresetSelects();
  }

  // ---- the setup dialog ----
  function ask({ title, thumb, themes = true }) {
    return new Promise((resolve) => {
      document.getElementById('templateSetupModal')?.remove();
      const m = document.createElement('div'); m.id = 'templateSetupModal';
      m.className = 'bloc-modal fixed inset-0 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4 z-[68]';
      m.innerHTML = `<div class="bg-slate-900 border border-slate-700 rounded-xl shadow-2xl w-full max-w-2xl text-[13px] text-slate-200">
        <div class="flex items-center justify-between gap-3 px-5 pt-4 pb-3 border-b border-slate-800">
          <div><h2 class="text-lg font-semibold text-white">Set up “${escapeHtml(title)}”</h2><p class="text-[11px] text-slate-400">Pick your tablet${themes ? ' and a theme' : ''}. You can change both later.</p></div>
          <button data-ts="close" class="px-2 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300" title="Cancel (Esc)">✕</button></div>
        <div class="flex gap-5 px-5 py-4">
          ${thumb ? `<img src="${thumb}" alt="" class="h-56 w-auto rounded bg-white shadow self-start" data-ts="thumb" />` : ''}
          <div class="flex-1 space-y-4 min-w-0">
            <div><label class="block text-slate-300 font-semibold mb-1">1. Your tablet</label>
              <select id="tsPreset" class="w-full bg-slate-800 border border-slate-700 rounded px-2 py-1.5 text-slate-100">${presetOptionsHtml()}</select>
              <p id="tsKind" class="text-[11px] text-slate-400 mt-1"></p></div>
            ${themes ? `<div><div class="text-slate-300 font-semibold mb-1">2. Theme</div><div id="tsThemes" class="grid grid-cols-2 sm:grid-cols-3 gap-1.5"></div>
              <div class="flex items-center gap-2 mt-2 text-xs"><span class="text-slate-400">Or any color</span><input id="tsColor" type="color" value="#1e3a5f" class="w-8 h-8 rounded bg-slate-800 border border-slate-700 cursor-pointer" /></div></div>`
              : '<p class="text-[11px] text-slate-400">This template has a fixed design (its colors can\'t be changed), and it fits any tablet.</p>'}
          </div></div>
        <div class="flex justify-end gap-2 px-5 pb-4"><button data-ts="close" class="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs">Cancel</button>
          <button id="tsOpen" class="px-4 py-1.5 rounded-md bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold">Open</button></div></div>`;
      document.body.appendChild(m);
      let accent = null;   // null = keep the template's look
      const sel = m.querySelector('#tsPreset');
      const paint = () => {
        m.querySelector('#tsKind').textContent = kindNote(sel.value);
        const img = m.querySelector('[data-ts="thumb"]'); if (img) img.style.filter = TC() && TC().kindOf(sel.value) === 'gray-eink' ? 'grayscale(1)' : '';
        const box = m.querySelector('#tsThemes'); if (!box) return;
        const list = themesFor(sel.value);
        if (accent && !list.some(t => t.accent.toLowerCase() === accent.toLowerCase()) && !(TC() && TC().kindOf(sel.value) === 'color')) accent = null;
        const btn = (a, label, sw) => `<button type="button" data-accent="${a || ''}" class="ts-theme flex items-center gap-2 px-2.5 py-2 rounded-md border text-xs ${String(accent || '') === String(a || '') ? 'bg-sky-900/60 border-sky-400' : 'bg-slate-800 border-slate-700 hover:bg-slate-700'}">${sw}${label}</button>`;
        box.innerHTML = btn(null, 'Keep the template\'s look', '<span class="w-5 h-5 rounded border border-slate-500 bg-gradient-to-br from-slate-200 to-slate-500"></span>')
          + list.map(t => btn(t.accent, escapeHtml(t.name), `<span class="w-5 h-5 rounded" style="background:${t.accent}"></span>`)).join('');
      };
      const done = (v) => { m.remove(); document.removeEventListener('keydown', onKey, true); resolve(v); };
      const onKey = (e) => { if (e.key === 'Escape' && !document.getElementById('blocColorPicker')) { e.preventDefault(); e.stopPropagation(); done(null); } };
      document.addEventListener('keydown', onKey, true);
      m.addEventListener('click', (e) => {
        if (e.target === m || e.target.closest('[data-ts="close"]')) return done(null);
        const t = e.target.closest('.ts-theme'); if (t) { accent = t.dataset.accent || null; paint(); }
      });
      const col = m.querySelector('#tsColor');
      if (col) { const pick = () => { accent = col.value; paint(); }; col.addEventListener('input', pick); col.addEventListener('change', pick); }
      sel.addEventListener('change', paint);
      m.querySelector('#tsOpen').addEventListener('click', () => done({ preset: sel.value, accent }));
      paint();
    });
  }

  // run a template opener with the setup step first (new planners only)
  async function withSetup(label, thumb, themes, open) {
    if (!(await confirmReplaceWork(`Opening “${label}”`))) return false;
    const pick = await ask({ title: label, thumb, themes }); if (!pick) return false;
    const confirm = confirmReplaceWork; confirmReplaceWork = async () => true; // eslint-disable-line no-global-assign
    window._blocSetupFlow = true;
    let ok;
    try { await quietPreset(pick.preset); ok = await open(); } finally { confirmReplaceWork = confirm; window._blocSetupFlow = false; } // eslint-disable-line no-global-assign
    if (!ok) return ok;
    if (themes && pick.accent) restylePlanner(pick.accent);
    if (!themes) await quietPreset(pick.preset);   // PDF starters set their own size while opening: fit them to the tablet
    const dev = TC() ? TC().deviceName(pick.preset) : '';
    setTimeout(() => showToast(`Opened “${label}” for ${dev}${themes && pick.accent ? ' in your theme' : ''}. Every box can be changed.`), 120);
    return ok;
  }

  if (typeof openEditableTemplate === 'function') {
    const openE = openEditableTemplate;
    openEditableTemplate = async function (id, mode = 'new', opts = {}) { // eslint-disable-line no-global-assign
      if (mode !== 'new' || opts.noSetup || window._blocSetupFlow) return openE.call(this, id, mode);
      const e = (typeof EDITABLE_TEMPLATES !== 'undefined' ? EDITABLE_TEMPLATES : []).find(x => x.id === id);
      if (!e) return openE.call(this, id, mode);
      return withSetup(e.title, `${EDITABLE_BASE}thumbs/${id}.jpg`, true, () => openE.call(this, id, 'new'));
    };
  }
  if (typeof openStarterTemplate === 'function') {
    const openS = openStarterTemplate;
    openStarterTemplate = async function (id, mode = 'new', opts = {}) { // eslint-disable-line no-global-assign
      if (mode !== 'new' || opts.noSetup || window._blocSetupFlow) return openS.call(this, id, mode);
      const e = starterCatalog().find(x => x.id === id); if (!e) return openS.call(this, id, mode);
      const thumb = document.querySelector(`[data-starter-group="${CSS.escape(e.group || '')}"] img`)?.src || '';
      return withSetup(e.title + (e.variant ? ` — ${e.variant}` : ''), thumb, false, () => openS.call(this, id, 'new'));
    };
  }

  // ---- the planner wizard: tablet + tablet-suited theme swatches in its form ----
  function wizardFields() {
    const acc = document.getElementById('wizAccentColor'); if (!acc || document.getElementById('wizPreset')) return;
    const row = acc.closest('.flex.items-center.justify-between') || acc.parentElement.parentElement;
    const box = document.createElement('div'); box.id = 'wizTabletTheme'; box.className = 'space-y-2';
    box.innerHTML = `<div><label class="block text-slate-400 font-medium mb-1">Your tablet</label>
      <select id="wizPreset" class="w-full bg-slate-800 border border-slate-700 rounded px-2 py-1.5 text-slate-100"></select>
      <p id="wizKindNote" class="text-[11px] text-slate-500 mt-1"></p></div>
      <div><label class="block text-slate-400 font-medium mb-1">Theme</label><div id="wizThemes" class="flex flex-wrap gap-1.5"></div></div>`;
    row.parentElement.insertBefore(box, row);
    const sel = box.querySelector('#wizPreset');
    const paint = () => {
      box.querySelector('#wizKindNote').textContent = kindNote(sel.value);
      box.querySelector('#wizThemes').innerHTML = themesFor(sel.value).map(t => `<button type="button" data-wiz-accent="${t.accent}" title="${escapeHtml(t.name)}" class="flex items-center gap-1.5 px-2 py-1 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px]"><span class="w-4 h-4 rounded" style="background:${t.accent}"></span>${escapeHtml(t.name)}</button>`).join('');
      // a color the new tablet can't show is swapped for its nearest good one
      const cur = normalizeHexColor(acc.value);
      if (cur && TC() && TC().kindOf(sel.value) !== 'color' && !TC().isSafe(cur, TC().kindOf(sel.value))) { const v = TC().toSafe(cur, TC().kindOf(sel.value)); acc.value = v.toLowerCase(); const hx = document.getElementById('wizAccentColorHex'); if (hx) hx.value = v.toUpperCase(); }
    };
    box.addEventListener('click', (e) => { const b = e.target.closest('[data-wiz-accent]'); if (!b) return; acc.value = b.dataset.wizAccent.toLowerCase(); const hx = document.getElementById('wizAccentColorHex'); if (hx) hx.value = b.dataset.wizAccent.toUpperCase(); });
    sel.addEventListener('change', paint);
    box._paint = () => { sel.innerHTML = presetOptionsHtml(); sel.value = appState.preset; paint(); };
  }
  if (typeof openWizardModal === 'function') {
    const ow = openWizardModal;
    openWizardModal = function () { // eslint-disable-line no-global-assign
      const r = ow.apply(this, arguments);
      try { wizardFields(); const b = document.getElementById('wizTabletTheme'); if (b && b._paint) b._paint(); } catch (_) {}
      return r;
    };
  }
  if (typeof runPlannerWizard === 'function') {
    const rw = runPlannerWizard;
    runPlannerWizard = async function () { // eslint-disable-line no-global-assign
      const sel = document.getElementById('wizPreset');
      if (!sel || !sel.value || sel.value === appState.preset) return rw.apply(this, arguments);
      if (!(await confirmReplaceWork('Building a new planner'))) return;
      const confirm = confirmReplaceWork; confirmReplaceWork = async () => true; // eslint-disable-line no-global-assign
      try { await quietPreset(sel.value); return await rw.apply(this, arguments); } finally { confirmReplaceWork = confirm; } // eslint-disable-line no-global-assign
    };
  }

  window.BlocTemplateSetup = { ask, quietPreset, themesFor };
})();
