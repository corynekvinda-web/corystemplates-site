/* BLOC Planner — editor features (1.0.5)
 * Loaded last. Like the other modules it wraps global functions, so the rest of the app is unchanged.
 *  1. Section tags from the Contents box: tag many pages at once, pick the section to list.
 *  2. Hide built-in templates (kept in "Hidden templates", one click brings them back).
 *  3. Rotate headings/buttons, pictures, shapes and symbols (handle on the canvas + Properties).
 *  4. Page margins for the whole planner (every box on every page moves in or out).
 *  5. Folders in My Projects.
 *  6. Same box on other pages: make them all this size, or replace them with this box;
 *     after resizing a box that repeats, offer to resize the others too.
 *  7. Fill in to-do and priority lists (setListItems; drawing is in index.html).
 *  8. Change the planner's dates (reuse a planner for a new year, month or week).
 * Zoom scrolling and rotated boxes in the PDF are in index.html.
 */
(() => {
  const $ = (id) => document.getElementById(id);
  const plural = (n, one, many) => `${n} ${n === 1 ? one : (many || one + 's')}`;
  const lsGet = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (_) { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} };
  const refresh = (pages) => { renderCanvas(); renderInspector(); if (pages) renderPagesList(); scheduleAutosave(); };

  /* ================================================== 7. list items */
  // live = while typing: the page updates on every keystroke, one Undo step per visit to the box,
  // and Properties isn't redrawn (that would take the cursor out of the box).
  window.setListItems = function (text, live = false) {
    const w = getSelectedWidget();
    if (!w || (w.type !== 'priorities' && w.type !== 'checkboxes')) return;
    const lines = String(text || '').replace(/\r/g, '').split('\n').map(s => s.replace(/\s+$/, ''));
    while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
    const same = JSON.stringify(lines) === JSON.stringify(widgetListItems(w));
    if (live) {
      if (same) return;
      if (!_focusSnapshotPushed) { pushUndoSnapshot(); _focusSnapshotPushed = true; }
    } else if (!same && !_focusSnapshotPushed) pushUndoSnapshot();
    if (lines.length) w.items = lines; else delete w.items;
    const key = w.type === 'priorities' ? 'count' : 'rows';
    if (lines.length > getLineWidgetEffectiveCount(w)) {
      w[key] = lines.length;
      recomputeLineWidgetHeight(w);
    }
    if (live) { renderCanvas(); scheduleAutosave(); return; }
    _focusSnapshotPushed = false;
    refresh();
  };

  /* ================================================== 3. rotation */
  const ROTATE_TYPES = ['navtab', 'image', 'shape', 'sticker'];
  const canRotate = (w) => !!w && ROTATE_TYPES.includes(w.type) && w.role !== 'dividerBanner';
  window.setWidgetRotation = function (deg, skipUndo = false) {
    const w = getSelectedWidget();
    if (!w) return;
    if (!skipUndo) pushUndoSnapshot();
    const r = widgetRotation({ rotation: Math.round(Number(deg) || 0) });
    if (r) w.rotation = r; else delete w.rotation;
    refresh();
  };
  window.rotateSelectedBy = function (delta) {
    const w = getSelectedWidget();
    if (w) setWidgetRotation(widgetRotation(w) + delta);
  };
  function rotationControls(w) {
    if (!canRotate(w)) return '';
    const r = Math.round(widgetRotation(w));
    return `
      <div id="rotateControls" class="bg-slate-800/50 p-2.5 rounded-lg border border-slate-700/70 space-y-2">
        <div class="flex items-center justify-between">
          <span class="text-slate-300 font-medium">Rotate</span>
          <span class="font-mono-code text-sky-400" id="rotateValue">${r}°</span>
        </div>
        <input id="rotateSlider" type="range" min="-180" max="180" step="1" value="${r}"
               onfocus="_focusSnapshotPushed=false"
               oninput="if(!_focusSnapshotPushed){pushUndoSnapshot();_focusSnapshotPushed=true;} const v=Number(this.value); const w=getSelectedWidget(); if(w){ if(v) w.rotation=v; else delete w.rotation; } document.getElementById('rotateValue').textContent=v+'°'; renderCanvas();"
               onchange="_focusSnapshotPushed=false; renderInspector();"
               class="w-full accent-sky-500 cursor-pointer" />
        <div class="flex gap-1.5">
          <button onclick="rotateSelectedBy(-90)" class="flex-1 py-1 rounded bg-slate-700 hover:bg-slate-600 text-[11px]" title="Turn left 90°">⟲ 90°</button>
          <button onclick="rotateSelectedBy(-15)" class="flex-1 py-1 rounded bg-slate-700 hover:bg-slate-600 text-[11px]">−15°</button>
          <button onclick="rotateSelectedBy(15)" class="flex-1 py-1 rounded bg-slate-700 hover:bg-slate-600 text-[11px]">+15°</button>
          <button onclick="rotateSelectedBy(90)" class="flex-1 py-1 rounded bg-slate-700 hover:bg-slate-600 text-[11px]" title="Turn right 90°">⟳ 90°</button>
          <button onclick="setWidgetRotation(0)" class="py-1 px-2 rounded bg-slate-700 hover:bg-slate-600 text-[11px]" title="Straighten">0°</button>
        </div>
        <p class="text-[10px] text-slate-500 leading-snug">Or drag the round handle above the box. Hold Shift to turn in 15° steps.</p>
      </div>`;
  }
  function attachRotateHandle(el, w) {
    const h = document.createElement('div');
    h.className = 'rotate-handle';
    h.title = 'Drag to rotate (Shift: 15° steps)';
    h.style.cssText = 'position:absolute;left:50%;top:-30px;width:16px;height:16px;margin-left:-8px;border-radius:50%;background:#fff;border:2px solid #0284c7;cursor:grab;z-index:60;box-shadow:0 1px 3px rgba(0,0,0,.35)';
    const stem = document.createElement('div');
    stem.style.cssText = 'position:absolute;left:50%;top:-14px;width:2px;height:14px;margin-left:-1px;background:#0284c7;pointer-events:none;z-index:59';
    el.appendChild(stem);
    el.appendChild(h);
    h.addEventListener('pointerdown', (e) => {
      e.stopPropagation(); e.preventDefault();
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const a0 = Math.atan2(e.clientY - cy, e.clientX - cx) * 180 / Math.PI;
      const start = widgetRotation(w);
      let moved = false;
      const move = (ev) => {
        const a = Math.atan2(ev.clientY - cy, ev.clientX - cx) * 180 / Math.PI;
        let v = start + (a - a0);
        if (ev.shiftKey) v = Math.round(v / 15) * 15;
        else { const n = Math.round(v / 90) * 90; if (Math.abs(v - n) < 4) v = n; }
        v = widgetRotation({ rotation: Math.round(v) });
        if (!moved) { pushUndoSnapshot(); moved = true; }
        if (v) w.rotation = v; else delete w.rotation;
        el.style.transform = v ? `rotate(${v}deg)` : '';
        const lbl = $('rotateValue'); if (lbl) lbl.textContent = v + '°';
      };
      const up = () => {
        document.removeEventListener('pointermove', move);
        document.removeEventListener('pointerup', up);
        if (moved) refresh();
      };
      document.addEventListener('pointermove', move);
      document.addEventListener('pointerup', up);
    });
  }

  /* ================================================== 6. same box on other pages */
  function matchingBoxes(src, scope, sameTitle) {
    const page = getActivePage();
    const out = [];
    _repeatPages(scope, page).forEach(p => (p.widgets || []).forEach(w => {
      if (w === src) return;
      if ((src.stampGroup && w.stampGroup === src.stampGroup) || _matches(src, w, sameTitle)) out.push(w);
    }));
    return out;
  }
  // Fields that belong to the box's own page and are kept when a box is replaced.
  const OWN_KEYS = ['id', 'role', 'stampGroup', 'targetPageId', 'headerTargetPageId', 'startDateISO', 'year', 'month', 'holidays', 'themeTone'];
  window.resizeMatchingBoxes = function (scope, sameTitle, alsoMove) {
    const src = getSelectedWidget(); if (!src) return 0;
    const targets = matchingBoxes(src, scope, sameTitle);
    if (!targets.length) { showToast('No matching boxes on the other pages'); return 0; }
    pushUndoSnapshot();
    targets.forEach(w => {
      w.width = src.width; w.height = src.height;
      if (alsoMove) { w.x = src.x; w.y = src.y; }
      if ('rowSpacing' in src) w.rowSpacing = src.rowSpacing;
      if ('rowHeights' in src && (w.rows === src.rows)) w.rowHeights = deepClone(src.rowHeights);
      _applySize(w);
    });
    refresh();
    showToast(`Resized ${plural(targets.length, 'matching box', 'matching boxes')}`);
    return targets.length;
  };
  window.replaceMatchingBoxes = async function (scope, sameTitle, keepPlace, skipConfirm = false) {
    const src = getSelectedWidget(); if (!src) return 0;
    const targets = matchingBoxes(src, scope, sameTitle);
    if (!targets.length) { showToast('No matching boxes on the other pages'); return 0; }
    if (!skipConfirm) {
      const r = await appDialog({
        title: `Replace ${plural(targets.length, 'matching box', 'matching boxes')}?`,
        message: `Each one becomes a copy of this box: its rows, columns, title, items, colors and size${keepPlace ? '' : ' and place on the page'}. Links, dates and calendar months stay as they are on each page. Undo puts them back.`,
        buttons: [{ label: 'Cancel', value: 'cancel', cancel: true }, { label: 'Replace them', value: 'ok', primary: true }]
      });
      if (r !== 'ok') return 0;
    }
    pushUndoSnapshot();
    targets.forEach(w => {
      const keep = {};
      OWN_KEYS.forEach(k => { if (k in w) keep[k] = w[k]; });
      if (keepPlace) { keep.x = w.x; keep.y = w.y; }
      Object.keys(w).forEach(k => delete w[k]);
      Object.assign(w, deepClone(src));
      OWN_KEYS.forEach(k => { if (!(k in keep)) delete w[k]; });
      if (src.targetPageId && /^NAV_/.test(src.targetPageId) && !keep.targetPageId) keep.targetPageId = src.targetPageId;
      Object.assign(w, keep);
      if (keepPlace) _applySize(w);
    });
    refresh();
    showToast(`Replaced ${plural(targets.length, 'box', 'boxes')}`);
    return targets.length;
  };
  function matchControls(w) {
    if (w.role === 'dividerBanner') return '';
    return `
      <div id="matchControls" class="bg-slate-800/50 p-2.5 rounded-lg border border-slate-700/70 space-y-2">
        <div class="text-slate-300 font-medium">Same box on other pages</div>
        <p class="text-[10px] text-slate-500 leading-snug">Uses “Which pages” and “Only boxes with the same title” above. Boxes copied with “Copy this box” always count as the same box.</p>
        <button id="resizeMatchingBtn" onclick="resizeMatchingBoxes(document.getElementById('repeatScope').value, document.getElementById('repeatSameTitle').checked, document.getElementById('matchAlsoMove').checked)"
                class="w-full py-1.5 rounded-md bg-sky-700 hover:bg-sky-600 text-white text-[11px] font-semibold">Make them all this size</button>
        <button id="replaceMatchingBtn" onclick="replaceMatchingBoxes(document.getElementById('repeatScope').value, document.getElementById('repeatSameTitle').checked, !document.getElementById('matchAlsoMove').checked)"
                class="w-full py-1.5 rounded-md bg-slate-700 hover:bg-slate-600 text-slate-100 text-[11px] font-semibold">Replace them with this box</button>
        <label class="flex items-center gap-1.5 text-[11px] text-slate-400 cursor-pointer">
          <input id="matchAlsoMove" type="checkbox" class="accent-sky-500" /> Also move them to this spot
        </label>
        <p class="text-[10px] text-slate-500 leading-snug">Replace copies everything: added rows, columns, items, title and look. Use it after you change one box and want the same change everywhere.</p>
      </div>`;
  }
  // After a box that repeats on other pages is resized, offer to resize the others.
  let _resizeWatch = null;
  document.addEventListener('pointerdown', (e) => {
    const hnd = e.target.closest && e.target.closest('.resize-handle');
    if (!hnd) return;
    const w = getSelectedWidget();
    _resizeWatch = w ? { id: w.id, width: w.width, height: w.height } : null;
  }, true);
  document.addEventListener('pointerup', () => {
    const watch = _resizeWatch; _resizeWatch = null;
    if (!watch) return;
    setTimeout(() => {
      const w = getSelectedWidget();
      if (!w || w.id !== watch.id || (Math.round(w.width) === Math.round(watch.width) && Math.round(w.height) === Math.round(watch.height))) return;
      const n = matchingBoxes(w, 'all', true).length;
      if (n) showResizeOffer(n);
    }, 0);
  }, true);
  function showResizeOffer(n) {
    let bar = $('resizeOfferBar');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'resizeOfferBar';
      bar.className = 'fixed left-1/2 -translate-x-1/2 bottom-6 z-[90] bg-slate-900 border border-sky-600 rounded-lg shadow-2xl px-3 py-2 flex items-center gap-2 text-xs text-slate-100';
      document.body.appendChild(bar);
    }
    bar.innerHTML = `<span>This box is on ${plural(n, 'other page')}. Resize ${n === 1 ? 'it' : 'them'} too?</span>
      <button id="resizeOfferYes" class="px-2.5 py-1 rounded bg-sky-600 hover:bg-sky-500 font-semibold">Resize all</button>
      <button id="resizeOfferNo" class="px-2.5 py-1 rounded bg-slate-700 hover:bg-slate-600">No</button>`;
    bar.style.display = 'flex';
    clearTimeout(bar._t);
    const hide = () => { bar.style.display = 'none'; };
    bar.querySelector('#resizeOfferYes').onclick = () => { hide(); resizeMatchingBoxes('all', true, false); };
    bar.querySelector('#resizeOfferNo').onclick = hide;
    bar._t = setTimeout(hide, 12000);
  }

  /* ---- inspector panels for boxes */
  const origFeat = window.renderFeatureControls;
  window.renderFeatureControls = function (w) {
    const base = typeof origFeat === 'function' ? origFeat(w) : '';
    const withMatch = base.includes('id="repeatControls"')
      ? base.replace(/(<button id="saveWidgetTemplateBtn")/, matchControls(w) + '$1')
      : base;
    return rotationControls(w) + withMatch;
  };

  /* ================================================== canvas wrapper: rotation + margin guides */
  const origRender = window.renderCanvas;
  window.renderCanvas = function () {
    const out = origRender.apply(this, arguments);
    const page = getActivePage();
    const layer = $('widgetsLayer');
    if (page && layer) {
      page.widgets.forEach(w => {
        const el = layer.querySelector(`[data-widget-id="${w.id}"]`);
        if (!el) return;
        const r = widgetRotation(w);
        if (r) el.style.transform = `rotate(${r}deg)`;
        if (!appState.previewLinks && w.id === appState.selectedWidgetId && canRotate(w)) attachRotateHandle(el, w);
      });
    }
    paintMarginGuides();
    return out;
  };

  /* ================================================== 4. margins */
  const GUIDES_KEY = 'bloc_margin_guides_v1';
  function detectMargins() {
    const W = appState.width, H = appState.height;
    let l = Infinity, t = Infinity, r = Infinity, b = Infinity;
    appState.pages.forEach(p => (p.widgets || []).forEach(w => {
      if (w.x > 1) l = Math.min(l, w.x);
      if (w.y > 1) t = Math.min(t, w.y);
      const rr = W - (w.x + w.width), bb = H - (w.y + w.height);
      if (rr > 1) r = Math.min(r, rr);
      if (bb > 1) b = Math.min(b, bb);
    }));
    const d = Math.round(36 * W / 768);
    const fix = (v) => Number.isFinite(v) ? Math.round(v) : d;
    return { top: fix(t), right: fix(r), bottom: fix(b), left: fix(l) };
  }
  // Margins are read from where the boxes sit, so they're always right for the open planner.
  function currentMargins() { return detectMargins(); }
  function mapEdge(u, a0, b0, a1, b1, total) {
    if (u <= a0) return a0 > 0 ? u * a1 / a0 : u;
    if (u >= total - b0) return b0 > 0 ? total - (total - u) * b1 / b0 : u;
    const inner0 = Math.max(1, total - a0 - b0), inner1 = Math.max(1, total - a1 - b1);
    return a1 + (u - a0) * inner1 / inner0;
  }
  window.applyPlannerMargins = function (m, skipUndo = false) {
    const W = appState.width, H = appState.height;
    const old = currentMargins();
    const nm = {};
    ['top', 'right', 'bottom', 'left'].forEach(k => { nm[k] = Math.max(0, Math.min(Math.round((k === 'top' || k === 'bottom' ? H : W) * 0.4), Math.round(Number(m[k]) || 0))); });
    if (!skipUndo) pushUndoSnapshot();
    appState.pages.forEach(p => (p.widgets || []).forEach(w => {
      const x0 = mapEdge(w.x, old.left, old.right, nm.left, nm.right, W);
      const x1 = mapEdge(w.x + w.width, old.left, old.right, nm.left, nm.right, W);
      const y0 = mapEdge(w.y, old.top, old.bottom, nm.top, nm.bottom, H);
      const y1 = mapEdge(w.y + w.height, old.top, old.bottom, nm.top, nm.bottom, H);
      w.x = Math.round(x0); w.y = Math.round(y0);
      w.width = Math.max(8, Math.round(x1 - x0)); w.height = Math.max(8, Math.round(y1 - y0));
      _applySize(w);
    }));
    refresh(true);
    showToast(`Margins changed on all ${plural(appState.pages.length, 'page')}`);
    return nm;
  };
  function paintMarginGuides() {
    const canvas = $('plannerCanvas'); if (!canvas) return;
    let g = $('marginGuidesLayer');
    const on = lsGet(GUIDES_KEY, false) && !appState.previewLinks && appState.pages.length;
    if (!on) { if (g) g.style.display = 'none'; return; }
    if (!g) {
      g = document.createElement('div');
      g.id = 'marginGuidesLayer';
      g.style.cssText = 'position:absolute;pointer-events:none;border:1px dashed rgba(2,132,199,.7);z-index:40';
      canvas.appendChild(g);
    }
    const m = currentMargins();
    g.style.display = 'block';
    g.style.left = m.left + 'px'; g.style.top = m.top + 'px';
    g.style.width = Math.max(0, appState.width - m.left - m.right) + 'px';
    g.style.height = Math.max(0, appState.height - m.top - m.bottom) + 'px';
  }
  window.toggleMarginGuides = function (on) { lsSet(GUIDES_KEY, !!on); paintMarginGuides(); };
  window.openMarginsModal = function () {
    if (!appState.pages.length) { showToast('Make or open a planner first'); return; }
    const m = blocModal('marginsModal', 'Page margins', 'The space between the page edge and your boxes, on every page. Boxes move and resize to fit the new margins; anything that touches the page edge stays there.');
    const cur = currentMargins();
    const inp = (k, label) => `<label class="block"><span class="block text-[11px] text-slate-400 mb-0.5">${label}</span>
      <input id="margin_${k}" type="number" min="0" step="1" value="${cur[k]}" oninput="_marginLink(this)" class="w-full bg-slate-800 border border-slate-700 rounded px-2 py-1.5 text-slate-100 font-mono-code" /></label>`;
    m.querySelector('[data-m-body]').innerHTML = `
      <div class="max-w-md space-y-3 text-xs">
        <div class="grid grid-cols-2 gap-3">${inp('top', 'Top')}${inp('bottom', 'Bottom')}${inp('left', 'Left')}${inp('right', 'Right')}</div>
        <label class="flex items-center gap-2 text-slate-300 cursor-pointer"><input id="marginSame" type="checkbox" class="accent-sky-500" ${cur.top === cur.bottom && cur.left === cur.right && cur.top === cur.left ? 'checked' : ''} /> Same on all sides</label>
        <label class="flex items-center gap-2 text-slate-300 cursor-pointer"><input id="marginGuidesChk" type="checkbox" class="accent-sky-500" ${lsGet(GUIDES_KEY, false) ? 'checked' : ''} onchange="toggleMarginGuides(this.checked)" /> Show the margins on the page (not printed)</label>
        <p class="text-[11px] text-slate-400">Sizes are in page units (${appState.width} × ${appState.height} for this page size). One Undo puts every page back.</p>
        <div class="flex gap-2 pt-1">
          <button id="marginsApplyBtn" onclick="applyMarginsFromModal()" class="px-3 py-1.5 rounded-md bg-sky-600 hover:bg-sky-500 text-white font-semibold">Apply to all pages</button>
          <button onclick="closeBlocModal('marginsModal')" class="px-3 py-1.5 rounded-md bg-slate-700 hover:bg-slate-600 text-slate-100">Cancel</button>
        </div>
      </div>`;
    showBlocModal(m);
  };
  window._marginLink = function (src) {
    if (!$('marginSame')?.checked) return;
    ['top', 'right', 'bottom', 'left'].forEach(k => { const i = $('margin_' + k); if (i && i !== src) i.value = src.value; });
  };
  window.applyMarginsFromModal = function () {
    const v = {};
    ['top', 'right', 'bottom', 'left'].forEach(k => { v[k] = Number($('margin_' + k)?.value) || 0; });
    closeBlocModal('marginsModal');
    applyPlannerMargins(v);
  };

  /* ================================================== 1. section tags from the Contents box */
  const _tagChecks = new Set();
  function allTags() {
    const n = new Map();
    appState.pages.forEach(p => { const t = (p.section || '').trim(); if (t) n.set(t, (n.get(t) || 0) + 1); });
    return n;
  }
  window.contentsTagChecked = function (id, on) { if (on) _tagChecks.add(id); else _tagChecks.delete(id); const c = $('tagCheckedCount'); if (c) c.textContent = _tagChecks.size; };
  window.contentsTagSelect = function (which) {
    const page = getActivePage(); if (!page) return;
    const hostIdx = appState.pages.findIndex(p => p.id === page.id);
    _tagChecks.clear();
    if (which === 'after') appState.pages.forEach((p, i) => { if (i > hostIdx && p.templateType !== 'divider') _tagChecks.add(p.id); });
    else if (which === 'all') appState.pages.forEach(p => { if (p.id !== page.id && p.templateType !== 'divider') _tagChecks.add(p.id); });
    else if (which && which.startsWith('tag:')) { const t = which.slice(4); appState.pages.forEach(p => { if ((p.section || '') === t && p.templateType !== 'divider') _tagChecks.add(p.id); }); }
    renderInspector();
  };
  window.tagPagesWithSection = function (ids, tag, opts = {}) {
    tag = String(tag || '').trim();
    const pages = appState.pages.filter(p => ids.includes(p.id) && p.templateType !== 'divider');
    if (!pages.length) { showToast('Tick the pages to tag first'); return 0; }
    if (!tag && !opts.clear) { showToast('Type or pick a section name first'); return 0; }
    pushUndoSnapshot();
    pages.forEach(p => { p.section = opts.clear ? '' : tag; });
    const w = getSelectedWidget();
    if (w && w.type === 'index' && tag && opts.showIt) { w.scopeMode = 'section'; w.filterSection = tag; }
    _tagChecks.clear();
    refresh(true);
    showToast(opts.clear ? `Removed the section tag from ${plural(pages.length, 'page')}` : `Tagged ${plural(pages.length, 'page')} “${tag}”`);
    return pages.length;
  };
  window.contentsApplyTag = function (clear) {
    const tag = $('contentsTagInput')?.value || '';
    const showIt = $('contentsTagShow')?.checked;
    tagPagesWithSection([..._tagChecks], tag, { clear, showIt });
  };
  window.contentsShowSection = function (tag) {
    const w = getSelectedWidget(); if (!w || w.type !== 'index') return;
    pushUndoSnapshot();
    w.scopeMode = 'section'; w.filterSection = tag;
    refresh();
  };
  function contentsTagPanel(w) {
    const page = getActivePage();
    const tags = allTags();
    const listed = w.scopeMode === 'section' ? (w.filterSection || '') : '';
    const chips = [...tags.entries()].map(([t, n]) => `
      <button onclick="contentsShowSection(${escapeHtml(JSON.stringify(t))})" title="List the pages tagged “${escapeHtml(t)}” in this box"
              class="tag-chip px-2 py-0.5 rounded-full border text-[11px] ${listed === t ? 'bg-sky-600 border-sky-500 text-white' : 'bg-slate-800 border-slate-600 text-slate-200 hover:border-sky-500'}">${escapeHtml(t)} <span class="opacity-70">${n}</span></button>`).join('');
    const rows = appState.pages.map((p, i) => {
      if (p.id === page.id) return '';
      const div = p.templateType === 'divider';
      return `<label class="flex items-center gap-1.5 py-0.5 text-[11px] ${div ? 'text-slate-500' : 'text-slate-300 cursor-pointer'}" ${div ? 'title="A section divider: its tag is the section name (rename it on the divider)"' : ''}>
        <input type="checkbox" data-tag-page="${p.id}" ${div ? 'disabled' : ''} ${_tagChecks.has(p.id) ? 'checked' : ''} onchange="contentsTagChecked('${p.id}', this.checked)" />
        <span class="shrink-0 text-slate-500 w-7">p.${i + 1}</span>
        <span class="truncate flex-1">${escapeHtml(p.name)}</span>
        ${p.section ? `<span class="shrink-0 text-[9px] uppercase font-bold px-1.5 py-0.5 rounded bg-slate-700 text-slate-200">${escapeHtml(p.section)}</span>` : '<span class="shrink-0 text-[10px] text-slate-500 italic">no tag</span>'}
      </label>`;
    }).join('');
    const opts = [...new Set([...tags.keys(), ...SECTION_TAGS])].map(t => `<option value="${escapeHtml(t)}"></option>`).join('');
    return `
      <div id="contentsTagPanel" class="mt-2 bg-slate-800/50 p-2.5 rounded-lg border border-sky-800/60 space-y-2">
        <div class="text-sky-300 font-semibold">Section tags</div>
        <p class="text-[10px] text-slate-400 leading-snug">A contents box can list just the pages with one tag. Tap a tag to list those pages here, or tag pages below.</p>
        <div class="flex flex-wrap gap-1">${chips || '<span class="text-[11px] text-slate-500">No pages have a tag yet.</span>'}</div>
        <div class="text-[11px] text-slate-300 font-medium pt-1">Tag pages</div>
        <div class="flex flex-wrap gap-1 text-[10px]">
          <span class="text-slate-500 self-center">Tick:</span>
          <button onclick="contentsTagSelect('after')" class="px-1.5 py-0.5 rounded bg-slate-700 hover:bg-slate-600">Pages after this one</button>
          <button onclick="contentsTagSelect('all')" class="px-1.5 py-0.5 rounded bg-slate-700 hover:bg-slate-600">All</button>
          <button onclick="contentsTagSelect('none')" class="px-1.5 py-0.5 rounded bg-slate-700 hover:bg-slate-600">None</button>
        </div>
        <div class="max-h-44 overflow-y-auto bg-slate-900/60 p-1.5 rounded border border-slate-700">${rows || '<div class="text-slate-500 text-[11px]">Add more pages first.</div>'}</div>
        <div class="flex gap-1.5 items-center">
          <input id="contentsTagInput" list="contentsTagList" placeholder="Section name, e.g. Work" value="${escapeHtml(listed)}"
                 onkeydown="if(event.key==='Enter'){event.preventDefault();contentsApplyTag(false);}"
                 class="flex-1 min-w-0 bg-slate-800 border border-slate-700 rounded px-2 py-1 text-slate-100 text-[12px]" />
          <datalist id="contentsTagList">${opts}</datalist>
        </div>
        <label class="flex items-center gap-1.5 text-[11px] text-slate-400 cursor-pointer"><input id="contentsTagShow" type="checkbox" class="accent-sky-500" checked /> Then list this section in this box</label>
        <div class="flex gap-1.5">
          <button id="contentsTagApplyBtn" onclick="contentsApplyTag(false)" class="flex-1 py-1.5 rounded-md bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-semibold">Tag ticked pages (<span id="tagCheckedCount">${_tagChecks.size}</span>)</button>
          <button onclick="contentsApplyTag(true)" class="py-1.5 px-2 rounded-md bg-slate-700 hover:bg-slate-600 text-[11px]" title="Remove the tag from the ticked pages">Clear tag</button>
        </div>
      </div>`;
  }

  /* ---- inspector wrapper: contents tag panel, page margins button */
  const origInspector = window.renderInspector;
  window.renderInspector = function () {
    const out = origInspector.apply(this, arguments);
    const body = $('inspectorContent');
    const w = getSelectedWidget();
    if (body && w && w.type === 'index' && !$('contentsTagPanel')) {
      const badge = body.querySelector('input[onchange*="showSectionBadge"]');
      const anchor = badge ? badge.closest('label') : null;
      const node = el(contentsTagPanel(w));
      if (anchor) anchor.after(node); else body.prepend(node);
    }
    if (body && !w && getActivePage() && !$('pageMarginsPanel')) {
      const m = currentMargins();
      const node = el(`<div id="pageMarginsPanel" class="rounded-lg border border-slate-700/70 bg-slate-800/40 p-2.5 mt-3 text-xs">
        <div class="flex items-center justify-between gap-2">
          <div><div class="text-slate-300 font-semibold">Margins <span class="font-normal text-slate-400">(all pages)</span></div>
          <div class="text-[11px] text-slate-400">Top ${m.top} · Bottom ${m.bottom} · Left ${m.left} · Right ${m.right}</div></div>
          <button id="pageMarginsBtn" onclick="openMarginsModal()" class="py-1 px-2.5 rounded bg-sky-700 hover:bg-sky-600 text-white text-[11px] font-semibold shrink-0">Change…</button>
        </div></div>`);
      const first = body.firstElementChild;
      const sizeBox = first && first.firstElementChild;
      if (sizeBox) sizeBox.after(node); else body.prepend(node);
    }
    return out;
  };

  /* ================================================== 2. hide built-in templates */
  const HIDDEN_KEY = 'bloc_hidden_templates_v1';
  const hiddenSet = () => new Set(lsGet(HIDDEN_KEY, []));
  window.hideBuiltInTemplate = function (key) {
    const s = hiddenSet(); s.add(key); lsSet(HIDDEN_KEY, [...s]);
    renderStartersGallery();
    showToast('Template hidden. It’s kept under “Hidden templates” at the bottom if you want it back.');
  };
  window.restoreBuiltInTemplate = function (key) {
    const s = hiddenSet();
    if (key === '*') s.clear(); else s.delete(key);
    lsSet(HIDDEN_KEY, [...s]);
    renderStartersGallery();
    showToast(key === '*' ? 'All templates are back' : 'Template is back');
  };
  function templateName(key) {
    if (key.startsWith('e:')) { const e = (typeof EDITABLE_TEMPLATES !== 'undefined' ? EDITABLE_TEMPLATES : []).find(x => x.id === key.slice(2)); return e ? e.title : null; }
    if (key.startsWith('s:')) { const e = starterCatalog().find(x => x.group === key.slice(2)); return e ? e.title : null; }
    return null;
  }
  const origGallery = window.renderStartersGallery;
  window.renderStartersGallery = function () {
    const out = origGallery.apply(this, arguments);
    const grid = $('startersGrid'); if (!grid) return out;
    const hidden = hiddenSet();
    const hideBtn = (key) => `<button data-hide-template="${escapeHtml(key)}" onclick="event.stopPropagation(); hideBuiltInTemplate(${escapeHtml(JSON.stringify(key))})" title="Hide this template (you can bring it back later)" class="absolute top-1 right-1 z-10 px-2 py-0.5 rounded-full bg-slate-900/85 hover:bg-slate-700 border border-slate-600 text-slate-200 text-[10px] font-semibold leading-tight">Hide</button>`;
    grid.querySelectorAll('.editable-card[data-editable-id], .starter-card[data-starter-group]').forEach(card => {
      const key = card.hasAttribute('data-editable-id') ? 'e:' + card.getAttribute('data-editable-id') : 's:' + card.getAttribute('data-starter-group');
      if (hidden.has(key)) { card.remove(); return; }
      card.classList.add('relative');
      card.insertAdjacentHTML('afterbegin', hideBtn(key));
    });
    // drop headings whose cards are all hidden
    grid.querySelectorAll(':scope > div').forEach(sec => { if (!sec.querySelector('.starter-card')) sec.remove(); });
    const keys = [...hidden].filter(k => templateName(k));
    if (keys.length) {
      grid.insertAdjacentHTML('beforeend', `
        <details id="hiddenTemplatesSection" class="mb-5 rounded-lg border border-slate-700 bg-slate-800/30 p-2.5">
          <summary class="cursor-pointer text-xs font-semibold uppercase tracking-wider text-slate-400">Hidden templates (${keys.length})</summary>
          <div class="mt-2 space-y-1">
            ${keys.map(k => `<div class="flex items-center justify-between gap-2 text-[12px] text-slate-200 py-0.5"><span class="truncate">${escapeHtml(templateName(k))}</span>
              <button data-restore-template="${escapeHtml(k)}" onclick="restoreBuiltInTemplate(${escapeHtml(JSON.stringify(k))})" class="px-2 py-0.5 rounded bg-sky-700 hover:bg-sky-600 text-white text-[11px] shrink-0">Show again</button></div>`).join('')}
            <button onclick="restoreBuiltInTemplate('*')" class="mt-1 px-2 py-1 rounded bg-slate-700 hover:bg-slate-600 text-[11px]">Show all again</button>
          </div>
        </details>`);
    }
    if (!grid.querySelector('.starter-card') && !keys.length) grid.innerHTML = '<p class="text-slate-400">No starter templates were found in this copy of the app.</p>';
    else if (!grid.querySelector('.starter-card')) grid.insertAdjacentHTML('afterbegin', '<p class="text-slate-400 mb-3">Every template here is hidden. Open “Hidden templates” to bring them back.</p>');
    return out;
  };

  /* ================================================== 5. folders in My Projects */
  const PFOLDERS_KEY = 'bloc_project_folders_v1';
  let _projFolder = 'all';
  const projFolders = () => lsGet(PFOLDERS_KEY, []).filter(f => f && f.id);
  window.createProjectFolder = async function (name) {
    name = name || await askName('New folder', '');
    if (!name) return null;
    const list = projFolders();
    const existing = list.find(f => f.name.trim().toLowerCase() === name.trim().toLowerCase());
    if (existing) { _projFolder = existing.id; renderProjectsShelf(); return existing; }
    const f = { id: uid('pfld'), name: name.trim() };
    list.push(f); lsSet(PFOLDERS_KEY, list);
    _projFolder = f.id;
    renderProjectsShelf();
    return f;
  };
  window.renameProjectFolder = async function (id) {
    const list = projFolders(); const f = list.find(x => x.id === id); if (!f) return;
    const name = await askName('Rename folder', f.name); if (!name) return;
    f.name = name; lsSet(PFOLDERS_KEY, list); renderProjectsShelf();
  };
  window.deleteProjectFolder = async function (id, skipConfirm = false) {
    const list = projFolders(); const f = list.find(x => x.id === id); if (!f) return;
    let recs = [];
    try { recs = (await dbAll('projects')).filter(p => p.folderId === id); } catch (_) {}
    if (!skipConfirm) {
      const r = await appDialog({ title: `Delete the folder “${f.name}”?`, message: recs.length ? `The ${plural(recs.length, 'planner')} inside move to “Not in a folder”. No planner is deleted.` : 'The folder is empty.', buttons: [{ label: 'Cancel', value: 'cancel', cancel: true }, { label: 'Delete folder', value: 'del', danger: true }] });
      if (r !== 'del') return;
    }
    for (const p of recs) { p.folderId = ''; await dbPut('projects', p); }
    lsSet(PFOLDERS_KEY, list.filter(x => x.id !== id));
    if (_projFolder === id) _projFolder = 'all';
    renderProjectsShelf();
  };
  window.moveProjectToFolder = async function (id, folderId) {
    if (folderId === '__new') {
      const f = await createProjectFolder();
      if (!f) { renderProjectsShelf(); return; }
      folderId = f.id;
    }
    const rec = await dbGet('projects', id); if (!rec) return;
    rec.folderId = folderId || '';
    await dbPut('projects', rec);
    renderProjectsShelf();
  };
  const origNewShelf = window.newShelfPlanner;
  window.newShelfPlanner = async function () {
    window._shelfNewFolderId = (_projFolder !== 'all' && _projFolder !== 'none') ? _projFolder : '';
    return origNewShelf.apply(this, arguments);
  };
  const origShelfSave = window.shelfSaveCurrent;
  window.shelfSaveCurrent = async function () {
    const r = await origShelfSave.apply(this, arguments);
    if (r) window._shelfNewFolderId = '';
    return r;
  };
  window.renderProjectsShelf = async function () {
    const m = $('projectsShelfModal'); if (!m) return;
    const body = m.querySelector('[data-m-body]');
    let list = [];
    try { list = await dbAll('projects'); } catch (e) { body.innerHTML = '<p class="text-rose-300">My Projects could not open the app storage on this device.</p>'; return; }
    const folders = projFolders().sort((a, b) => a.name.localeCompare(b.name));
    if (_projFolder !== 'all' && _projFolder !== 'none' && !folders.some(f => f.id === _projFolder)) _projFolder = 'all';
    const inFolder = (p) => p.folderId && folders.some(f => f.id === p.folderId);
    list.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
    const seen = new Map();
    list.forEach(p => { const k = String(p.title || 'My Planner').trim().toLowerCase(); const n = (seen.get(k) || 0) + 1; seen.set(k, n); p._shown = n > 1 ? `${p.title || 'My Planner'} (${n})` : (p.title || 'My Planner'); });
    const shown = list.filter(p => _projFolder === 'all' || (_projFolder === 'none' ? !inFolder(p) : p.folderId === _projFolder));
    const cur = folders.find(f => f.id === _projFolder);
    const fbtn = (id, label, n) => `<button data-pfolder="${id}" onclick="_setProjFolder('${id}')" class="w-full text-left px-2.5 py-1.5 rounded-md ${_projFolder === id ? 'bg-sky-700 text-white' : 'hover:bg-slate-800 text-slate-200'} flex justify-between"><span class="truncate">${escapeHtml(label)}</span><span class="text-[11px] opacity-70">${n}</span></button>`;
    body.innerHTML = `
      <div class="mb-3 flex flex-wrap gap-2 items-center">
        <button id="shelfNewBtn" onclick="newShelfPlanner()" class="px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold">+ New planner${cur ? ` in “${escapeHtml(cur.name)}”` : ''}</button>
      </div>
      <div class="flex gap-4 min-h-[300px] max-md:flex-col">
        <div class="w-52 max-md:w-full shrink-0 space-y-1">
          ${fbtn('all', 'All planners', list.length)}
          ${fbtn('none', 'Not in a folder', list.filter(p => !inFolder(p)).length)}
          <div class="pt-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500 px-1">Folders</div>
          ${folders.map(f => fbtn(f.id, f.name, list.filter(p => p.folderId === f.id).length)).join('') || '<p class="text-[11px] text-slate-500 px-1">No folders yet.</p>'}
          <button id="projNewFolderBtn" onclick="createProjectFolder()" class="w-full mt-2 px-2.5 py-1.5 rounded-md border border-dashed border-slate-600 hover:border-sky-500 text-slate-300 text-xs">+ New folder</button>
          ${cur ? `<div class="flex gap-1 pt-1"><button onclick="renameProjectFolder('${cur.id}')" class="flex-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px]">Rename</button><button onclick="deleteProjectFolder('${cur.id}')" class="flex-1 px-2 py-1 rounded bg-slate-800 hover:bg-rose-700 text-[11px]">Delete</button></div>` : ''}
        </div>
        <div class="flex-1 min-w-0">
        ${shown.length ? `<div class="grid grid-cols-2 md:grid-cols-3 gap-3">${shown.map(p => `
          <div class="shelf-card rounded-lg border ${p.id === _shelfId ? 'border-sky-500' : 'border-slate-700'} bg-slate-800/50 p-2 flex flex-col" data-project-id="${p.id}">
            <button onclick="openShelfProject('${p.id}')" class="h-44 bg-slate-950/40 rounded flex items-center justify-center overflow-hidden" title="Open">
              ${p.thumb ? `<img src="${p.thumb}" alt="" class="h-full w-auto bg-white rounded-sm shadow" />` : '<span class="text-slate-500 text-[11px]">No cover yet</span>'}
            </button>
            <div class="mt-1.5 text-[13px] font-semibold text-white leading-tight truncate" title="${escapeHtml(p._shown)}">${escapeHtml(p._shown)}</div>
            <div class="text-[10px] text-slate-400">${p.pageCount} page${p.pageCount === 1 ? '' : 's'} · ${new Date(p.updatedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}${p.id === _shelfId ? ' · <span class="text-sky-400">open now</span>' : ''}</div>
            <select onchange="moveProjectToFolder('${p.id}', this.value)" class="proj-move mt-1.5 w-full bg-slate-800 border border-slate-700 rounded px-1.5 py-1 text-[11px]" title="Move to folder">
              <option value="" ${!inFolder(p) ? 'selected' : ''}>Not in a folder</option>
              ${folders.map(f => `<option value="${f.id}" ${p.folderId === f.id ? 'selected' : ''}>${escapeHtml(f.name)}</option>`).join('')}
              <option value="__new">+ New folder…</option>
            </select>
            <div class="mt-auto pt-2 flex gap-1">
              <button onclick="openShelfProject('${p.id}')" class="shelf-open flex-1 py-1.5 rounded-md bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-semibold">${p.id === _shelfId ? 'Keep working' : 'Open'}</button>
              <button onclick="deleteShelfProject('${p.id}')" class="py-1.5 px-2 rounded-md bg-slate-700 hover:bg-rose-700 text-[11px]" title="Remove from My Projects">✕</button>
            </div>
          </div>`).join('')}</div>` : `<p class="text-slate-400">${list.length ? 'No planners in this folder yet. Move one here with the folder list on its card.' : 'No planners yet. Build or open one and it shows up here.'}</p>`}
        </div>
      </div>`;
  };
  window._setProjFolder = function (id) { _projFolder = id; renderProjectsShelf(); };

  /* ================================================== 8. change the planner's dates */
  const pad2 = (n) => String(n).padStart(2, '0');
  const ymd = (y, m, d) => `${y}-${pad2(m + 1)}-${pad2(d)}`;
  const dim = (y, m) => new Date(y, m + 1, 0).getDate();
  const addMonthsISO = (iso, k) => { const d = parseISODateLocal(iso); const t = new Date(d.getFullYear(), d.getMonth() + k, 1); return ymd(t.getFullYear(), t.getMonth(), Math.min(d.getDate(), dim(t.getFullYear(), t.getMonth()))); };
  const sundayOf = (iso) => addDaysISO(iso, -parseISODateLocal(iso).getDay());
  const daysBetween = (a, b) => Math.round((parseISODateLocal(b) - parseISODateLocal(a)) / 86400000);
  const monthIdx = (iso) => { const d = parseISODateLocal(iso); return d.getFullYear() * 12 + d.getMonth(); };
  // A page's kind comes from its section tag, or, when the tag was changed (a day page tagged
  // "Test"), from its name still carrying its own date the way the planner maker writes it.
  const nameHas = (p, label) => !!label && String(p.name || '').toLowerCase().includes(label.toLowerCase());
  function pageKind(p) {
    if (!p.dateISO) return '';
    if (/^monthly$/i.test(p.section || '')) return 'month';
    if (/^weekly$/i.test(p.section || '')) return 'week';
    if (isDailyPage(p)) return 'day';
    if (nameHas(p, formatReadableDate(p.dateISO))) return 'day';
    if (nameHas(p, formatWeekRangeLabel(p.dateISO, 7))) return 'week';
    if (p.dateISO.endsWith('-01') && String(p.name || '').trim().toLowerCase() === monthLabel(p.dateISO).toLowerCase()) return 'month';
    return 'other';
  }
  window.plannerDateRange = function () {
    const P = appState.pages;
    const core = P.filter(p => ['month', 'day'].includes(pageKind(p)));
    const weeks = P.filter(p => pageKind(p) === 'week');
    if (!core.length && !weeks.length) return null;
    let start, end;
    const dayPages = core.filter(p => pageKind(p) === 'day');
    const monthPages = core.filter(p => pageKind(p) === 'month');
    const dayDates = dayPages.map(p => p.dateISO).sort();
    const daySpan = dayDates.length ? daysBetween(dayDates[0], dayDates[dayDates.length - 1]) + 1 : 0;
    const monthEnd = (iso) => { const d = parseISODateLocal(iso); return ymd(d.getFullYear(), d.getMonth(), dim(d.getFullYear(), d.getMonth())); };
    if (monthPages.length && (!dayPages.length || daySpan > 10)) {
      // whole months: from the first month page to the end of the last (days only widen it)
      const mDates = monthPages.map(p => p.dateISO.slice(0, 8) + '01').sort();
      start = [mDates[0], dayDates[0]].filter(Boolean).sort()[0];
      end = [monthEnd(mDates[mDates.length - 1]), dayDates[dayDates.length - 1]].filter(Boolean).sort().pop();
    } else if (dayPages.length) {
      // a one-week planner can still have a page for its month: its days decide
      start = dayDates[0];
      end = dayDates[dayDates.length - 1];
    } else if (core.length) {
      start = core.map(p => p.dateISO).sort()[0];
      end = core.map(p => pageKind(p) === 'month' ? ymd(parseISODateLocal(p.dateISO).getFullYear(), parseISODateLocal(p.dateISO).getMonth(), dim(parseISODateLocal(p.dateISO).getFullYear(), parseISODateLocal(p.dateISO).getMonth())) : p.dateISO).sort().pop();
    } else {
      start = weeks.map(p => p.dateISO).sort()[0];
      end = weeks.map(p => p.weekEndISO || addDaysISO(p.dateISO, 6)).sort().pop();
    }
    const s = parseISODateLocal(start), e = parseISODateLocal(end);
    const aligned = s.getDate() === 1 && e.getDate() === dim(e.getFullYear(), e.getMonth());
    return {
      start, end, aligned,
      months: monthIdx(end) - monthIdx(start) + 1,
      days: daysBetween(start, end) + 1,
      counts: { month: P.filter(p => pageKind(p) === 'month').length, week: weeks.length, day: P.filter(p => pageKind(p) === 'day').length }
    };
  };
  function newRangeFor(r, newStart) {
    if (r.aligned) {
      const s = parseISODateLocal(newStart);
      const start = ymd(s.getFullYear(), s.getMonth(), 1);
      const endM = new Date(s.getFullYear(), s.getMonth() + r.months, 0);
      return { start, end: formatISO(endM) };
    }
    let start = newStart;
    if (parseISODateLocal(r.start).getDay() === 0) start = sundayOf(start);
    return { start, end: addDaysISO(start, r.days - 1) };
  }
  function replaceCI(text, from, to) {
    if (!text || !from || from === to) return text;
    const lower = text.toLowerCase(), f = from.toLowerCase();
    let i = lower.indexOf(f), out = '', last = 0, hit = false;
    while (i >= 0) {
      const seg = text.slice(i, i + from.length);
      out += text.slice(last, i) + (seg === seg.toUpperCase() && seg !== seg.toLowerCase() ? to.toUpperCase() : to);
      last = i + from.length; hit = true;
      i = lower.indexOf(f, last);
    }
    return hit ? out + text.slice(last) : text;
  }
  const monthLabel = (iso) => { const d = parseISODateLocal(iso); return `${MONTH_NAMES[d.getMonth()]} ${d.getFullYear()}`; };
  const shortDay = (iso) => parseISODateLocal(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

  window.changePlannerDates = function (newStartISO, opts = {}) {
    const r = plannerDateRange();
    if (!r) { showToast('This planner has no dated pages to move'); return null; }
    const nr = newRangeFor(r, newStartISO);
    if (nr.start === r.start) { showToast('Those are already the planner’s dates'); return null; }
    if (!opts.skipUndo) pushUndoSnapshot();
    const P = appState.pages;
    const K = new Map(P.map(p => [p.id, pageKind(p)]));
    const kind0 = (p) => (K.has(p.id) ? K.get(p.id) : pageKind(p));
    const kOff = monthIdx(nr.start) - monthIdx(r.start);
    const dOff = daysBetween(r.start, nr.start);
    const oldSun = sundayOf(r.start), newSun = sundayOf(nr.start);
    const hadHolidays = P.some(p => p.holiday || (p.widgets || []).some(w => w.holidays && Object.keys(w.holidays).length));
    const HOL = hadHolidays ? usHolidaysForRange(addDaysISO(nr.start, -7), addDaysISO(nr.end, 7)) : null;

    const mapISO = (iso, kind) => {
      if (kind === 'week') return addDaysISO(newSun, 7 * Math.round(daysBetween(oldSun, sundayOf(iso)) / 7));
      if (!r.aligned) return kind === 'month' ? addMonthsISO(iso.slice(0, 8) + '01', kOff) : addDaysISO(iso, dOff);
      if (kind === 'month') return addMonthsISO(iso.slice(0, 8) + '01', kOff);
      const d = parseISODateLocal(iso);
      const t = new Date(d.getFullYear(), d.getMonth() + kOff, 1);
      if (kind === 'day' && d.getDate() > dim(t.getFullYear(), t.getMonth())) return null; // Feb 29 in a year without one
      return ymd(t.getFullYear(), t.getMonth(), Math.min(d.getDate(), dim(t.getFullYear(), t.getMonth())));
    };

    // 1. new date for every dated page (remember the old one for its text)
    const oldOf = new Map();
    const drop = new Set();
    P.forEach(p => {
      const kind = kind0(p); if (!kind) return;
      const n = mapISO(p.dateISO, kind);
      oldOf.set(p.id, { iso: p.dateISO, kind });
      if (!n || (kind === 'day' && n > nr.end) || (kind === 'week' && n > nr.end) || (kind === 'month' && n > nr.end)) { drop.add(p.id); return; }
      p.dateISO = n;
      if (kind === 'week') p.weekEndISO = addDaysISO(n, 6);
    });

    // 2. fill gaps (a leap day, a 53rd week) with a copy of the page before
    const cloneAfter = (src, iso, kind) => {
      const c = deepClone(src);
      c.id = uid('page');
      c.widgets.forEach(w => { w.id = uid('w'); });
      c.dateISO = iso;
      if (kind === 'week') c.weekEndISO = addDaysISO(iso, 6);
      oldOf.set(c.id, { iso: oldOf.get(src.id).iso, kind, cloneOf: src.id });
      K.set(c.id, kind);
      P.splice(P.indexOf(src) + 1, 0, c);
      return c;
    };
    // Only gaps inside the stretch the pages already covered are filled (a planner with days for
    // just some months keeps that shape); the stretch reaches the new start/end if it reached the old.
    const fillSpan = (kind) => {
      const oldD = [...oldOf.values()].filter(o => o.kind === kind).map(o => o.iso).sort();
      const newD = P.filter(p => kind0(p) === kind && !drop.has(p.id)).map(p => p.dateISO).sort();
      if (!oldD.length || !newD.length) return null;
      const oldEnd = kind === 'week' ? addDaysISO(oldD[oldD.length - 1], 6) : oldD[oldD.length - 1];
      const first = kind === 'week' ? (oldD[0] <= r.start ? newSun : newD[0]) : (oldD[0] <= r.start ? nr.start : newD[0]);
      const last = oldEnd >= r.end ? nr.end : newD[newD.length - 1];
      return [first, last];
    };
    // Inside the stretch a missing day is filled when the month it came from had a page for every
    // day (months of different lengths, leap days); a missing week only when it's a single one.
    // Longer gaps were already there (days for some months only, or planners combined into one).
    // Past the first / last page it extends fully, e.g. a February planner moved to March.
    const oldDayCount = new Map();
    [...oldOf.values()].filter(o => o.kind === 'day').forEach(o => { const k = o.iso.slice(0, 7); oldDayCount.set(k, (oldDayCount.get(k) || 0) + 1); });
    const fullOldMonth = (iso) => {
      const src = r.aligned ? addMonthsISO(iso.slice(0, 8) + '01', -kOff) : addDaysISO(iso, -dOff);
      const d = parseISODateLocal(src);
      return (oldDayCount.get(src.slice(0, 7)) || 0) >= dim(d.getFullYear(), d.getMonth());
    };
    const fillGaps = (kind, span, step) => {
      const have = new Map(P.filter(p => kind0(p) === kind && !drop.has(p.id)).map(p => [p.dateISO, p]));
      if (!have.size) return;
      const dates = [...have.keys()].sort(), lo = dates[0], hi = dates[dates.length - 1];
      const orig = new Set(dates);
      let prev = null;
      for (let iso = kind === 'week' ? sundayOf(span[0]) : span[0]; iso <= span[1]; iso = addDaysISO(iso, step)) {
        if (have.has(iso)) { prev = have.get(iso); continue; }
        const edge = iso < lo || iso > hi;
        const single = orig.has(addDaysISO(iso, -step)) && orig.has(addDaysISO(iso, step));
        if (!edge && !single && !(kind === 'day' && fullOldMonth(iso))) continue;
        const src = prev || have.get(lo);
        if (src) { prev = cloneAfter(src, iso, kind); have.set(iso, prev); }
      }
    };
    const daySpan = fillSpan('day'), weekSpan = fillSpan('week');
    if (r.counts.day && daySpan) fillGaps('day', daySpan, 1);
    if (r.counts.week && weekSpan) fillGaps('week', weekSpan, 7);
    // pages that fall outside the new dates go, and links to them are cleared
    if (drop.size) {
      appState.pages = P.filter(p => !drop.has(p.id));
      appState.pages.forEach(p => (p.widgets || []).forEach(w => {
        if (drop.has(w.targetPageId)) w.targetPageId = '';
        if (drop.has(w.headerTargetPageId)) w.headerTargetPageId = '';
      }));
    }
    const pages = appState.pages;

    // 3. order: month, then week, then days, as the planner maker lays them out
    const rank = { month: 0, week: 1, day: 2 };
    const slots = [];
    pages.forEach((p, i) => { if (rank[kind0(p)] != null) slots.push(i); });
    const sorted = slots.map(i => pages[i]).sort((a, b) => {
      const ka = kind0(a), kb = kind0(b);
      const da = ka === 'week' && a.dateISO < nr.start ? nr.start : a.dateISO;
      const db = kb === 'week' && b.dateISO < nr.start ? nr.start : b.dateISO;
      return da < db ? -1 : da > db ? 1 : rank[ka] - rank[kb];
    });
    slots.forEach((idx, j) => { pages[idx] = sorted[j]; });

    // lookups on the new dates
    const monthPage = new Map(pages.filter(p => kind0(p) === 'month').map(p => [p.dateISO.slice(0, 7), p]));
    const weekPages = pages.filter(p => kind0(p) === 'week');
    const weekPageFor = (iso) => weekPages.find(p => iso >= p.dateISO && iso <= p.weekEndISO);
    const kindById = new Map(pages.map(p => [p.id, kind0(p)]));

    // 4. text on each page: its own date labels
    const changedKeys = new WeakMap();
    const changed = { has: (obj, key) => !!(changedKeys.get(obj) && changedKeys.get(obj).has(key)) };
    const fixText = (obj, key, from, to) => {
      if (typeof obj[key] !== 'string') return;
      const v = replaceCI(obj[key], from, to);
      if (v !== obj[key]) { obj[key] = v; if (!changedKeys.has(obj)) changedKeys.set(obj, new Set()); changedKeys.get(obj).add(key); }
    };
    const fixAll = (p, from, to) => {
      fixText(p, 'name', from, to);
      (p.widgets || []).forEach(w => { fixText(w, 'title', from, to); fixText(w, 'subtitle', from, to); });
    };
    pages.forEach(p => {
      const o = oldOf.get(p.id); if (!o) return;
      if (o.kind === 'day') fixAll(p, formatReadableDate(o.iso), formatReadableDate(p.dateISO));
      else if (o.kind === 'week') fixAll(p, formatWeekRangeLabel(o.iso, 7), formatWeekRangeLabel(p.dateISO, 7));
      else if (o.kind === 'month') fixAll(p, monthLabel(o.iso), monthLabel(p.dateISO));
      else if (o.kind === 'other') {
        p.dateISO = o.iso === r.start ? nr.start : (r.aligned ? (mapISO(o.iso, 'other') || p.dateISO) : addDaysISO(o.iso, dOff));
        fixAll(p, formatReadableDate(o.iso), formatReadableDate(p.dateISO));
      }
      if (o.kind === 'day') {
        const oldHol = p.holiday || '';
        const newHol = HOL ? (HOL[p.dateISO] || '') : '';
        if (HOL) { if (newHol) p.holiday = newHol; else delete p.holiday; }
        if (oldHol) (p.widgets || []).forEach(w => { if (w.subtitle === oldHol) w.subtitle = newHol; });
      }
    });
    // whole-planner labels: the cover's range and every month name on overview calendars
    const allMonths = [];
    for (let i = 0; i < r.months; i++) allMonths.push([monthLabel(addMonthsISO(r.start.slice(0, 8) + '01', i)), monthLabel(addMonthsISO(nr.start.slice(0, 8) + '01', i))]);
    const oldRange = formatRangeLabel(r.start, r.end), newRange = formatRangeLabel(nr.start, nr.end);
    pages.forEach(p => {
      fixAll(p, oldRange, newRange);
      if (!oldOf.has(p.id) || oldOf.get(p.id).kind === 'other') {
        // month labels in reverse so a later month never lands on an earlier one's new name
        if (kOff > 0) [...allMonths].reverse().forEach(([a, b]) => fixAll(p, a, b)); else allMonths.forEach(([a, b]) => fixAll(p, a, b));
      }
    });
    // years in titles that nothing else changed ("MY PLANNER 2026" → 2027)
    const yOff = parseISODateLocal(nr.start).getFullYear() - parseISODateLocal(r.start).getFullYear();
    if (yOff) {
      const y0 = parseISODateLocal(r.start).getFullYear(), y1 = parseISODateLocal(r.end).getFullYear();
      const shiftYears = (s) => s.replace(/\b(19|20)\d{2}\b/g, (m) => { const y = Number(m); return y >= y0 && y <= y1 ? String(y + yOff) : m; });
      const fixY = (obj, key) => { if (typeof obj[key] === 'string' && !changed.has(obj, key)) obj[key] = shiftYears(obj[key]); };
      pages.forEach(p => { fixY(p, 'name'); (p.widgets || []).forEach(w => { fixY(w, 'title'); fixY(w, 'subtitle'); }); });
      appState.title = shiftYears(appState.title || '');
      const ti = $('docTitleInput'); if (ti) ti.value = appState.title;
    }

    // 5. calendars, week strips and links follow the new dates
    pages.forEach(p => {
      const kind = kind0(p);
      (p.widgets || []).forEach(w => {
        if (w.type === 'calendar' && Number.isFinite(Number(w.year))) {
          const iso = ymd(Number(w.year), Number(w.month), 1);
          const n = addMonthsISO(iso, kOff);
          const nd = parseISODateLocal(n);
          const oldTitle = monthLabel(iso);
          w.year = nd.getFullYear(); w.month = nd.getMonth();
          if (w.title && !changed.has(w, 'title')) fixText(w, 'title', oldTitle, monthLabel(n));
          if (w.headerTargetPageId && kindById.get(w.headerTargetPageId) === 'month') {
            const mp = monthPage.get(n.slice(0, 7)); w.headerTargetPageId = mp ? mp.id : '';
          }
          if (HOL && w.holidays) w.holidays = holidaysForMonth(HOL, w.year, w.month);
        }
        if (w.type === 'weekly_strip' && w.startDateISO) {
          w.startDateISO = kind === 'week' ? p.dateISO : (r.aligned ? addDaysISO(w.startDateISO, daysBetween(oldSun, newSun)) : addDaysISO(w.startDateISO, dOff));
          if (HOL && w.holidays) { const h = {}; for (let i = 0; i < 7; i++) { const d = addDaysISO(w.startDateISO, i); if (HOL[d]) h[d] = HOL[d]; } w.holidays = h; }
        }
        // a "Month" / "Week" button on a dated page goes to the month / week that holds its new date
        const tk = w.targetPageId && kindById.get(w.targetPageId);
        if ((kind === 'day' || kind === 'week') && (tk === 'month' || tk === 'week')) {
          const ref = kind === 'week' && p.dateISO < nr.start ? nr.start : p.dateISO;
          const t = tk === 'month' ? monthPage.get(ref.slice(0, 7)) : weekPageFor(ref);
          if (t) w.targetPageId = t.id;
        }
      });
      // month pages: the row of "Week of …" buttons is rebuilt for the month's weeks
      if (kind === 'month') {
        const btns = (p.widgets || []).filter(w => w.type === 'navtab' && kindById.get(w.targetPageId) === 'week').sort((a, b) => a.x - b.x);
        if (btns.length) {
          const d = parseISODateLocal(p.dateISO);
          const mStart = p.dateISO, mEnd = ymd(d.getFullYear(), d.getMonth(), dim(d.getFullYear(), d.getMonth()));
          const wk = weekPages.filter(wp => wp.weekEndISO >= mStart && wp.dateISO <= mEnd);
          const left = btns[0].x, right = btns[btns.length - 1].x + btns[btns.length - 1].width;
          const gap = btns.length > 1 ? Math.max(0, btns[1].x - (btns[0].x + btns[0].width)) : 6;
          const bw = wk.length ? Math.floor((right - left - gap * (wk.length - 1)) / wk.length) : 0;
          const proto = btns[0];
          p.widgets = p.widgets.filter(w => !btns.includes(w));
          wk.forEach((wp, i) => {
            const b = deepClone(proto);
            b.id = uid('w');
            b.targetPageId = wp.id;
            b.title = `Week of ${shortDay(wp.dateISO)}`;
            b.x = left + i * (bw + gap); b.width = bw;
            p.widgets.push(b);
          });
        }
      }
    });

    if (!pages.some(p => p.id === appState.activePageId)) appState.activePageId = pages[0] ? pages[0].id : '';
    appState.selectedWidgetId = null;
    refresh(true);
    showToast(`Dates changed: ${newRange} (${plural(pages.length, 'page')})`);
    return nr;
  };

  window.openChangeDatesModal = function () {
    const r = plannerDateRange();
    const m = blocModal('changeDatesModal', 'Change the planner’s dates', 'Keep this planner’s design and move it to new dates: a new year, month or week. Pages, calendars, headings and links all follow.');
    const body = m.querySelector('[data-m-body]');
    if (!r) {
      body.innerHTML = '<p class="text-slate-300 text-sm">This planner has no dated pages (monthly, weekly or daily), so there are no dates to change. Planners made with the planner maker have them.</p>';
      showBlocModal(m); return;
    }
    const nextStart = r.aligned ? addMonthsISO(r.start, r.months) : addDaysISO(r.start, r.days);
    const input = r.aligned
      ? `<input id="newDatesStart" type="month" value="${nextStart.slice(0, 7)}" oninput="_previewNewDates()" class="bg-slate-800 border border-slate-700 rounded px-2 py-1.5 text-slate-100" />`
      : `<input id="newDatesStart" type="date" value="${nextStart}" oninput="_previewNewDates()" class="bg-slate-800 border border-slate-700 rounded px-2 py-1.5 text-slate-100" />`;
    const c = r.counts;
    body.innerHTML = `
      <div class="max-w-lg space-y-3 text-xs">
        <div class="rounded-lg bg-slate-800/60 border border-slate-700 p-2.5">
          <div class="text-slate-400">Now</div>
          <div class="text-slate-100 text-sm font-semibold">${escapeHtml(formatRangeLabel(r.start, r.end))}</div>
          <div class="text-[11px] text-slate-400">${[c.month && plural(c.month, 'month page'), c.week && plural(c.week, 'week page'), c.day && plural(c.day, 'day page')].filter(Boolean).join(' · ')}</div>
        </div>
        <label class="block"><span class="block text-slate-300 font-medium mb-1">${r.aligned ? 'New first month' : 'New first day'}</span>${input}</label>
        <div id="newDatesPreview" class="text-[12px] text-sky-300"></div>
        <p class="text-[11px] text-slate-400">Leap days and extra weeks are added or removed as needed (copies of the page next to them). What you wrote in boxes stays.</p>
        <div class="flex flex-wrap gap-2 pt-1">
          <button id="newDatesCopyBtn" onclick="applyNewDatesFromModal(true)" class="px-3 py-1.5 rounded-md bg-sky-600 hover:bg-sky-500 text-white font-semibold" title="This planner stays in My Projects as it is">Make a copy with the new dates</button>
          <button id="newDatesApplyBtn" onclick="applyNewDatesFromModal(false)" class="px-3 py-1.5 rounded-md bg-slate-700 hover:bg-slate-600 text-slate-100 font-semibold">Change this planner</button>
          <button onclick="closeBlocModal('changeDatesModal')" class="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300">Cancel</button>
        </div>
      </div>`;
    showBlocModal(m);
    _previewNewDates();
  };
  function modalStartISO() {
    const v = $('newDatesStart')?.value || '';
    return /^\d{4}-\d{2}$/.test(v) ? v + '-01' : v;
  }
  window._previewNewDates = function () {
    const r = plannerDateRange(); const out = $('newDatesPreview'); if (!r || !out) return;
    const s = modalStartISO();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) { out.textContent = ''; return; }
    const nr = newRangeFor(r, s);
    out.textContent = `New dates: ${formatRangeLabel(nr.start, nr.end)}`;
  };
  window.applyNewDatesFromModal = async function (asCopy) {
    const s = modalStartISO();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) { showToast('Pick a date first'); return; }
    closeBlocModal('changeDatesModal');
    if (asCopy) {
      try { await shelfSaveCurrent(true); } catch (_) {}
      _setShelfId(null);
    }
    const nr = changePlannerDates(s);
    if (nr && asCopy) { flushAutosaveNow(); showToast(`Made a copy for ${formatRangeLabel(nr.start, nr.end)}. The original is still in My Projects.`); }
  };

  /* ================================================== menu entries */
  function addMenus() {
    const tm = $('toolsMenu');
    const item = (id, fn, color, title, sub) => `<button id="${id}" onclick="closeAllMenus(); ${fn}()" class="w-full text-left px-2.5 py-2 rounded-md hover:bg-slate-800 text-slate-100 flex flex-col"><span class="font-semibold ${color}">${title}</span><span class="text-[11px] text-slate-400">${sub}</span></button>`;
    if (tm && !$('toolsChangeDates')) {
      tm.insertAdjacentHTML('beforeend', item('toolsChangeDates', 'openChangeDatesModal', 'text-cyan-300', 'Change the planner’s dates…', 'Reuse this design for a new year, month or week'));
      tm.insertAdjacentHTML('beforeend', item('toolsMargins', 'openMarginsModal', 'text-cyan-300', 'Page margins…', 'Change the margins on every page at once'));
    }
    const nm = $('newMenuTools');
    if (nm && !$('newMenuChangeDates')) {
      nm.insertAdjacentHTML('beforeend', item('newMenuChangeDates', 'openChangeDatesModal', 'text-cyan-300', 'Change the planner’s dates…', 'Reuse this design for a new year, month or week'));
      nm.insertAdjacentHTML('beforeend', item('newMenuMargins', 'openMarginsModal', 'text-cyan-300', 'Page margins…', 'Change the margins on every page at once'));
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addMenus); else addMenus();
  // features.js builds #newMenuTools on DOMContentLoaded too; run again after it
  window.addEventListener('load', addMenus);

  window.BlocEditor105 = { matchingBoxes, detectMargins, currentMargins, mapEdge, plannerDateRange, newRangeFor, canRotate };
})();
