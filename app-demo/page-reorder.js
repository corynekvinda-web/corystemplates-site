// BLOC Planner 1.0.4: reorder pages in the Pages list.
//   - Click and hold a page, then drag it up or down; a blue line shows where it will land. (On a touch screen: press and
//     hold for a moment, then drag.) The list scrolls by itself near its top and bottom edges. One undo step.
//   - The ↑ ↓ buttons now keep the page you're moving under the pointer: the other pages slide past it, so you can keep
//     clicking the same arrow without moving the mouse.
(() => {
  const list = () => document.getElementById('pagesListContainer');
  const scroller = (el) => { for (let n = el; n && n !== document.body; n = n.parentElement) { const cs = getComputedStyle(n); if (/(auto|scroll)/.test(cs.overflowY) && n.scrollHeight > n.clientHeight) return n; } return null; };

  // ---- ↑ ↓ keep the moved page under the pointer ----
  const _movePage = movePage;
  movePage = function (idx, delta) {
    const c = list(), row = c && c.children[idx];
    const before = row ? row.getBoundingClientRect().top : null;
    const r = _movePage.apply(this, arguments);
    const t = idx + delta, moved = c && c.children[t];
    if (before !== null && moved && t >= 0 && t < appState.pages.length) {
      const sc = scroller(c);
      if (sc) sc.scrollTop += moved.getBoundingClientRect().top - before;
      moved.style.transition = 'box-shadow .25s'; moved.style.boxShadow = '0 0 0 2px #38bdf8';
      setTimeout(() => { moved.style.boxShadow = ''; }, 450);
    }
    if (typeof scheduleAutosave === 'function') scheduleAutosave();
    return r;
  };

  // ---- drag to reorder ----
  let drag = null, suppressClick = false;
  const css = document.createElement('style');
  css.textContent = `.blocPageDragging{opacity:.55;box-shadow:0 0 0 2px #38bdf8 !important}
    #blocPageDropLine{position:fixed;height:3px;border-radius:2px;background:#38bdf8;box-shadow:0 0 0 3px rgba(56,189,248,.25);pointer-events:none;z-index:2147482000}
    #blocPageGhost{position:fixed;pointer-events:none;z-index:2147482001;opacity:.92;box-shadow:0 10px 30px rgba(0,0,0,.5);border-radius:.5rem}`;
  document.head.appendChild(css);

  function dropIndex(y) {
    const rows = [...list().children];
    for (let i = 0; i < rows.length; i++) { const r = rows[i].getBoundingClientRect(); if (y < r.top + r.height / 2) return i; }
    return rows.length;
  }
  function showLine(at) {
    const rows = [...list().children]; let line = document.getElementById('blocPageDropLine');
    if (!line) { line = document.createElement('div'); line.id = 'blocPageDropLine'; document.body.appendChild(line); }
    const ref = rows[Math.min(at, rows.length - 1)].getBoundingClientRect();
    const y = at >= rows.length ? ref.bottom + 2 : ref.top - 3;
    Object.assign(line.style, { left: ref.left + 'px', width: ref.width + 'px', top: y + 'px' });
  }
  function begin() {
    const c = list(), row = c.children[drag.idx]; if (!row) return;
    drag.on = true; row.classList.add('blocPageDragging');
    const r = row.getBoundingClientRect(), g = row.cloneNode(true); g.id = 'blocPageGhost';
    Object.assign(g.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px' }); g.removeAttribute('onclick');
    document.body.appendChild(g); drag.ghostOff = drag.y - r.top;
    document.body.style.userSelect = 'none';
    move(drag.y);
  }
  function move(y) {
    drag.lastY = y;
    const g = document.getElementById('blocPageGhost'); if (g) g.style.top = (y - drag.ghostOff) + 'px';
    drag.at = dropIndex(y); showLine(drag.at);
    // scroll when near the edges of the list
    const sc = scroller(list()); if (!sc) return; const b = sc.getBoundingClientRect(), edge = 48;
    drag.scrollV = y < b.top + edge ? -Math.ceil((b.top + edge - y) / 4) : y > b.bottom - edge ? Math.ceil((y - (b.bottom - edge)) / 4) : 0;
    if (drag.scrollV && !drag.timer) drag.timer = setInterval(() => { if (!drag || !drag.scrollV) return; sc.scrollTop += drag.scrollV; drag.at = dropIndex(drag.lastY); showLine(drag.at); }, 16);
  }
  function end(commit) {
    if (!drag) return;
    const d = drag; drag = null; clearTimeout(d.hold); clearInterval(d.timer);
    document.getElementById('blocPageGhost')?.remove(); document.getElementById('blocPageDropLine')?.remove();
    document.body.style.userSelect = '';
    const row = list() && list().children[d.idx]; if (row) row.classList.remove('blocPageDragging');
    if (!d.on) return;
    suppressClick = true; setTimeout(() => { suppressClick = false; }, 0);
    let to = d.at > d.idx ? d.at - 1 : d.at;
    if (!commit || to === d.idx || to < 0) return;
    pushUndoSnapshot();
    const [p] = appState.pages.splice(d.idx, 1); appState.pages.splice(to, 0, p);
    renderPagesList(); renderCanvas();
    if (typeof scheduleAutosave === 'function') scheduleAutosave();
    const moved = list().children[to]; if (moved) { moved.style.transition = 'box-shadow .25s'; moved.style.boxShadow = '0 0 0 2px #38bdf8'; setTimeout(() => { moved.style.boxShadow = ''; }, 500); }
    if (typeof showToast === 'function') showToast(`Moved “${p.name}” to page ${to + 1}`);
  }

  document.addEventListener('pointerdown', (e) => {
    const c = list(); if (!c || e.button > 0) return;
    const row = e.target.closest && e.target.closest('#pagesListContainer > div'); if (!row || e.target.closest('button')) return;
    drag = { idx: [...c.children].indexOf(row), x: e.clientX, y: e.clientY, on: false, touch: e.pointerType !== 'mouse', id: e.pointerId };
    if (drag.touch) drag.hold = setTimeout(() => { if (drag && !drag.on) { begin(); try { navigator.vibrate && navigator.vibrate(10); } catch (_) {} } }, 350);
  }, true);
  document.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.on) {
      const far = Math.abs(e.clientY - drag.y) > 5 || Math.abs(e.clientX - drag.x) > 5;
      if (drag.touch) { if (far) end(false); return; }   // a touch that moves before the hold is a scroll
      if (far) begin(); else return;
    }
    e.preventDefault(); move(e.clientY);
  }, { capture: true, passive: false });
  document.addEventListener('touchmove', (e) => { if (drag && drag.on) e.preventDefault(); }, { capture: true, passive: false });
  document.addEventListener('pointerup', (e) => { if (drag && e.pointerId === drag.id) end(true); }, true);
  document.addEventListener('pointercancel', () => end(false), true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && drag && drag.on) { e.stopPropagation(); end(false); } }, true);
  // the click that ends a drag must not also open the page
  document.addEventListener('click', (e) => { if (suppressClick && e.target.closest && e.target.closest('#pagesListContainer')) { e.stopPropagation(); e.preventDefault(); suppressClick = false; } }, true);

  window.BlocPageReorder = { isDragging: () => !!(drag && drag.on) };
})();
