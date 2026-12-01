// BLOC Planner 1.0.4: renaming a section renames it everywhere.
// Typing a new Tab name on a section divider used to change only that divider. Now, when you finish typing
// (Enter, or click away), the new name also goes to:
//   - every page tagged with the old section (so its side tab, contents box and section lists keep working),
//   - contents boxes filtered to the old section (Target Section),
//   - page names and headers that start with the old name ("Math — Class Notes", "MATH · CLASS NOTES"),
//   - buttons that go to the divider and are labeled with the old name (the Subjects page buttons).
// Only text that starts with the name (followed by — · - : |) or is exactly the name is changed, keeping its
// capitals style (MATH -> ALGEBRA, Math -> Algebra); other words that happen to match are left alone.
// One Undo puts everything back (the snapshot taken when you started typing covers the whole rename).
(() => {
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const styled = (match, to) => (match === match.toUpperCase() && /[A-Z]/.test(match) ? to.toUpperCase() : to);
  // "Math", "MATH · CLASS NOTES", "Math — Class Notes", "math: ..." -> renamed; "Class Notes" (name elsewhere) -> unchanged
  function renameText(text, from, to, exactOk = true) {
    if (typeof text !== 'string' || !from) return text;
    const t = text.trim();
    if (exactOk && t.toLowerCase() === from.toLowerCase()) return text.replace(t, styled(t, to));
    const m = new RegExp('^(\\s*)(' + esc(from) + ')(\\s*[—–\\-·:|•])', 'i').exec(text);
    return m ? m[1] + styled(m[2], to) + text.slice(m[1].length + m[2].length) : text;
  }

  function renameSection(divider, from, to) {
    if (!divider || !from || !to || from === to) return 0;
    let n = 0; const P = appState.pages;
    const set = (o, k, v) => { if (o[k] !== v) { o[k] = v; n++; } };
    P.forEach(p => {
      const inSection = p !== divider && (p.section || '') === from;
      if (inSection) { set(p, 'section', to); set(p, 'name', renameText(p.name, from, to)); }
      (p.widgets || []).forEach(w => {
        if (w.type === 'index' && w.filterSection === from) set(w, 'filterSection', to);
        const toDivider = w.type === 'navtab' && w.targetPageId === divider.id;
        if (!(inSection || p === divider || toDivider) || w.role === 'dividerBanner') return;
        const exactOk = w.type === 'navtab';   // a whole box called "Notes" in the Notes section is left alone
        set(w, 'title', renameText(w.title, from, to, exactOk));
        if (w.subtitle) set(w, 'subtitle', renameText(w.subtitle, from, to, exactOk));
      });
    });
    return n;
  }

  // the Tab name field on a divider: remember the name when you start typing, apply when you finish
  const isTabName = (el) => el && el.matches && el.matches('#inspectorContent input[list="sectionTagList"]');
  let pending = null;
  document.addEventListener('focusin', (e) => {
    if (!isTabName(e.target)) return;
    const p = getActivePage(); pending = p && p.templateType === 'divider' ? { id: p.id, from: p.section || '' } : null;
  }, true);
  const commit = (e) => {
    if (!isTabName(e.target) || !pending) return;
    const d = appState.pages.find(p => p.id === pending.id); const from = pending.from; pending = null;
    if (!d) return;
    const to = d.section || '';
    if (!to || to === from) return;
    const clash = appState.pages.some(p => p !== d && p.templateType === 'divider' && (p.section || '') === to);
    const n = renameSection(d, from, to);
    renderPagesList(); renderCanvas(); if (typeof scheduleAutosave === 'function') scheduleAutosave();
    if (typeof showToast === 'function') showToast(clash ? `Another section is also called “${to}”` : (n ? `Renamed “${from}” to “${to}” everywhere` : `Renamed to “${to}”`));
    // the panel lists sections too: redraw it once focus has left the field
    setTimeout(() => { if (!isTabName(document.activeElement)) renderInspector(); }, 0);
  };
  document.addEventListener('change', commit, true);

  // ---- more ways to rename: the divider's header, a button that goes to the divider, or the Rename section button
  // "ALGEBRA" typed in an all-capitals header becomes the section name "Algebra" (short words like "AP" stay as typed)
  const niceName = (t) => { t = String(t || '').trim(); return t && t === t.toUpperCase() && /[A-Z]/.test(t) ? t.split(/(\s+)/).map(w => w.length <= 2 || /\s/.test(w) ? w : w[0] + w.slice(1).toLowerCase()).join('') : t; };
  function renameDivider(d, name, quiet, fromName) {
    name = String(name || '').trim(); const from = fromName !== undefined ? fromName : (d.section || '');
    if (!name || name === from) return 0;
    syncDividerName(d, name);
    const n = renameSection(d, from, d.section); if (!n && from === d.section) return 0;
    renderPagesList(); renderCanvas(); if (typeof scheduleAutosave === 'function') scheduleAutosave();
    if (!quiet && typeof showToast === 'function') showToast(`Renamed “${from}” to “${d.section}” everywhere`);
    setTimeout(() => renderInspector(), 0);
    return n;
  }
  const isTitle = (el) => el && el.matches && el.matches('#inspectorContent input[oninput*="updateWidgetProp(\'title\'"]');
  let titleFrom = null;
  document.addEventListener('focusin', (e) => { if (isTitle(e.target)) { const w = getSelectedWidget(), pg = getActivePage(); titleFrom = w ? { id: w.id, title: w.title || '', section: pg && pg.section } : null; } }, true);
  document.addEventListener('change', (e) => {
    if (!isTitle(e.target) || !titleFrom) return;
    const w = getSelectedWidget(); const was = titleFrom; titleFrom = null;
    if (!w || w.id !== was.id) return;
    const page = getActivePage();
    // the header on a divider page
    // (typing there already changed the divider's own name letter by letter, so rename from the name it had before)
    // (after the field's own change / blur handlers, which set the name letter by letter)
    if (page && page.templateType === 'divider' && dividerBanner(page) === w) { setTimeout(() => renameDivider(page, niceName(w.title), false, was.section || ''), 0); return; }
    // a button that goes to a divider and was labeled with its section name (e.g. the Subjects page)
    if (w.type === 'navtab' && w.targetPageId) {
      const d = appState.pages.find(p => p.id === w.targetPageId && p.templateType === 'divider');
      if (d && was.title.trim().toLowerCase() === String(d.section || '').toLowerCase()) renameDivider(d, w.title.trim());
    }
  }, true);

  // a clear "Rename section" button in the page settings of every page in a section that has a divider
  async function askRename(d) {
    const res = await appDialog({ title: `Rename “${d.section}”`, message: 'The new name goes everywhere: the side tab, the divider header, its pages and their headers, buttons that go to it, and contents lists.',
      input: { label: 'New name', value: d.section, required: true, requiredMessage: 'Type a name for this section.' },
      buttons: [{ label: 'Cancel', value: 'cancel', cancel: true }, { label: 'Rename', value: 'ok', primary: true }] });
    if (!res || res.button !== 'ok') return;
    pushUndoSnapshot(); renameDivider(d, res.text);
  }
  window.blocAskRenameSection = (id) => { const d = appState.pages.find(p => p.id === id); if (d) askRename(d); };
  const ri = renderInspector;
  renderInspector = function () { // eslint-disable-line no-global-assign
    const r = ri.apply(this, arguments);
    try {
      const page = getActivePage(); if (!page || appState.selectedWidgetId) return r;
      const d = page.templateType === 'divider' ? page : appState.pages.find(p => p.templateType === 'divider' && (p.section || '') === (page.section || '') && page.section);
      const field = document.querySelector('#inspectorContent input[list="sectionTagList"]');
      if (!d || !field || document.getElementById('renameSectionBtn')) return r;
      const b = document.createElement('button'); b.id = 'renameSectionBtn'; b.type = 'button';
      b.className = 'mt-2 w-full py-1.5 rounded-md bg-sky-700 hover:bg-sky-600 text-white text-[11px] font-semibold';
      b.textContent = `Rename section “${d.section}”…`; b.onclick = () => window.blocAskRenameSection(d.id);
      const grid = field.closest('.grid') || field.parentElement; grid.insertAdjacentElement('afterend', b);
    } catch (_) {}
    return r;
  };

  window.BlocSectionRename = { renameSection, renameText, renameDivider, niceName };
})();
