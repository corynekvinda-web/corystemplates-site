// BLOC Planner 1.0.4: dark writing lines for e-ink tablets.
// Light gray rules, grids, dots, checkbox squares and table borders look fine on a bright screen but almost vanish on
// e-ink (black & white and color). When the page size is an e-ink tablet:
//   - PDF export draws every light or mid-gray line / border / dot in a dark gray (light colors keep their hue, just darker),
//     at least 0.9 pt thick, and dots a little bigger;
//   - those lines stay at full strength even when a box's opacity is turned down (they are drawn over the faded box);
//   - the editor shows the same dark lines, so the screen matches the tablet (and all in grays for a black & white tablet).
// Text, fills, pictures and dark lines are not changed, and nothing changes for iPad / paper / full-color screens.
(() => {
  const PL = window.PDFLib; if (!PL || !PL.PDFPage) return;
  const { PDFPage, rgb } = PL;
  const LINE = 0.32, DOT = 0.2, MIN_T = 0.9, DOT_SIZE = 1.15;
  const isEink = () => !!(window.BlocTabletColors && BlocTabletColors.kind() !== 'color');
  let on = false;            // only while building a PDF for an e-ink tablet
  let lastLayer = null;      // the scratch page a see-through box was just drawn on

  const lum = (c) => 0.2126 * c.red + 0.7152 * c.green + 0.0722 * c.blue;
  // light (not white, not already dark) -> same hue, much darker
  const darken = (c, target = LINE) => {
    if (!c || c.type !== 'RGB') return null;
    const L = lum(c); if (L <= 0.45 || L >= 0.97) return null;
    const k = target / L; return rgb(Math.min(1, c.red * k), Math.min(1, c.green * k), Math.min(1, c.blue * k));
  };
  const orig = { line: PDFPage.prototype.drawLine, rect: PDFPage.prototype.drawRectangle, circle: PDFPage.prototype.drawCircle,
    ellipse: PDFPage.prototype.drawEllipse, svg: PDFPage.prototype.drawSvgPath, page: PDFPage.prototype.drawPage, create: PDFPage.create };

  // On a see-through box's scratch page, darkened lines are held back and drawn on the real page right after the
  // faded box, so opacity never lightens them.
  const run = (pg, fn, o) => { if (on && pg._einkQueue) pg._einkQueue.push([fn, o]); else fn.call(pg, o); };

  PDFPage.create = function () { const p = orig.create.apply(this, arguments); if (on) { p._einkQueue = []; lastLayer = p; } return p; };
  // pages added to the document (the real pages, dot-grid tiles) are drawn on directly; only scratch pages are held back
  const addPage = PL.PDFDocument.prototype.addPage, insertPage = PL.PDFDocument.prototype.insertPage;
  PL.PDFDocument.prototype.addPage = function () { const p = addPage.apply(this, arguments); if (p) { delete p._einkQueue; if (lastLayer === p) lastLayer = null; } return p; };
  if (insertPage) PL.PDFDocument.prototype.insertPage = function () { const p = insertPage.apply(this, arguments); if (p) { delete p._einkQueue; if (lastLayer === p) lastLayer = null; } return p; };
  PDFPage.prototype.drawLine = function (o = {}) {
    if (!on) return orig.line.call(this, o);
    const c = darken(o.color); if (!c) return orig.line.call(this, o);
    run(this, orig.line, { ...o, color: c, thickness: Math.max(MIN_T, o.thickness || 1), opacity: 1 });
  };
  PDFPage.prototype.drawRectangle = function (o = {}) {
    if (!on || !o.borderColor) return orig.rect.call(this, o);
    const c = darken(o.borderColor); if (!c) return orig.rect.call(this, o);
    const bw = Math.max(MIN_T, o.borderWidth || 1);
    if (o.color && o.color !== undefined) { orig.rect.call(this, { ...o, borderColor: undefined, borderWidth: 0 }); run(this, orig.rect, { ...o, color: undefined, opacity: undefined, borderColor: c, borderWidth: bw, borderOpacity: 1 }); }
    else run(this, orig.rect, { ...o, borderColor: c, borderWidth: bw, borderOpacity: 1 });
  };
  const roundThing = (fn) => function (o = {}) {
    if (!on) return fn.call(this, o);
    if (!o.borderColor && (o.size || o.xScale || 9) <= 1.6) {   // a dot in a dot grid
      const c = darken(o.color, DOT); if (!c) return fn.call(this, o);
      return run(this, fn, { ...o, color: c, size: o.size ? Math.max(DOT_SIZE, o.size) : o.size, opacity: 1 });
    }
    const c = o.borderColor && darken(o.borderColor); if (!c) return fn.call(this, o);
    run(this, fn, { ...o, borderColor: c, borderWidth: Math.max(MIN_T, o.borderWidth || 1), borderOpacity: 1 });
  };
  PDFPage.prototype.drawCircle = roundThing(orig.circle);
  if (orig.ellipse) PDFPage.prototype.drawEllipse = roundThing(orig.ellipse);
  PDFPage.prototype.drawSvgPath = function (path, o = {}) {
    if (!on || !o.borderColor) return orig.svg.call(this, path, o);
    const c = darken(o.borderColor); if (!c) return orig.svg.call(this, path, o);
    const fn = function (oo) { return orig.svg.call(this, path, oo); };
    if (o.color) { orig.svg.call(this, path, { ...o, borderColor: undefined, borderWidth: 0 }); run(this, fn, { ...o, color: undefined, opacity: undefined, borderColor: c, borderWidth: Math.max(MIN_T, o.borderWidth || 1), borderOpacity: 1 }); }
    else run(this, fn, { ...o, borderColor: c, borderWidth: Math.max(MIN_T, o.borderWidth || 1), borderOpacity: 1 });
  };
  PDFPage.prototype.drawPage = function (embedded, o = {}) {
    // a dot-grid pattern placed on a see-through box's scratch page: hold it back too
    if (on && this._einkQueue && (o.opacity === undefined || o.opacity >= 1)) { this._einkQueue.push([function (oo) { return orig.page.call(this, embedded, oo); }, o]); return; }
    const r = orig.page.call(this, embedded, o);
    // the faded box was just placed: now draw its held-back lines at full strength
    if (on && lastLayer && lastLayer !== this && lastLayer._einkQueue && lastLayer._einkQueue.length) {
      const q = lastLayer._einkQueue; lastLayer._einkQueue = null; q.forEach(([fn, oo]) => fn.call(this, oo));
    }
    return r;
  };

  if (typeof _buildHyperlinkedPdfBytes === 'function') {
    const build = _buildHyperlinkedPdfBytes;
    _buildHyperlinkedPdfBytes = async function () { // eslint-disable-line no-global-assign
      const was = on; on = isEink(); lastLayer = null;
      try { return await build.apply(this, arguments); } finally { on = was; lastLayer = null; }
    };
  }

  // ---- editor: the same dark lines while an e-ink tablet is chosen
  const st = document.createElement('style');
  st.textContent = '#plannerCanvas.eink-lines .border-slate-100,#plannerCanvas.eink-lines .border-slate-200,#plannerCanvas.eink-lines .border-slate-300,#plannerCanvas.eink-lines .border-slate-400{border-color:#5b6470!important}'
    + '#plannerCanvas.eink-lines .divide-slate-100>*+*{border-color:#5b6470!important}#plannerCanvas.eink-lines .border-rose-300{border-color:#9f4a57!important}'
    // a black & white tablet shows everything in grays: so does the editor (built-in accents, pictures, anything left in color)
    + '#plannerCanvas.eink-gray{filter:grayscale(1)}';
  document.head.appendChild(st);
  if (typeof renderWidgetInnerHTML === 'function') {
    const inner = renderWidgetInnerHTML;
    renderWidgetInnerHTML = function () { // eslint-disable-line no-global-assign
      const html = inner.apply(this, arguments);
      if (!isEink() || typeof html !== 'string') return html;
      return html.replace(/radial-gradient\(#94a3b8 1\.1px, transparent 1\.1px\)/g, 'radial-gradient(#334155 1.5px, transparent 1.5px)')
        .replace(/(linear-gradient\([^)]*?)#(cbd5e1|e2e8f0)/g, '$1#5b6470');
    };
  }
  if (typeof renderCanvas === 'function') {
    const rc = renderCanvas;
    renderCanvas = function () { // eslint-disable-line no-global-assign
      const r = rc.apply(this, arguments);
      const c = document.getElementById('plannerCanvas'); if (c) { c.classList.toggle('eink-lines', isEink()); c.classList.toggle('eink-gray', !!(window.BlocTabletColors && BlocTabletColors.kind() === 'gray-eink')); }
      return r;
    };
  }
  window.BlocEinkInk = { isEink, darken: (r, g, b) => { const c = darken(rgb(r, g, b)); return c && [c.red, c.green, c.blue]; } };
})();
