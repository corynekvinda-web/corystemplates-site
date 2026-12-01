/* BLOC Planner — "PDF Dashboard" ideas (Nov 2026):
 *   Update 002  Borders on every box: thickness, style, color, shadow (offset + softness), depth (flat / raised / recessed)
 *   Update 001  Image stickers in shape frames, ready-made shapes, bring to front / send to back
 *   Update 003  Builder themes: recolor the app itself (panels, toolbar, menus, workspace), never the planner/PDF
 *   Dashboard   Combine planners from My Projects into ONE file with a home page of cover tiles,
 *               a "⌂ Dashboard" link on every page, optional extra note pages, and a size estimate.
 * Loaded after features.js. Plain functions on window (same style as the rest of the app). No network.
 */
'use strict';

/* =============================================================== helpers */
const _num = (v, d) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const _clampN = (v, lo, hi, d) => Math.max(lo, Math.min(hi, _num(v, d)));
const IDEA_TYPES = ['image', 'shape'];
function isIdeaShapeType(w) { return !!w && IDEA_TYPES.includes(w.type); }

/* =================================================== Update 002: borders */
const BORDER_STYLES = ['solid', 'dashed', 'dotted', 'double', 'none'];
function borderStyleOf(w) { return BORDER_STYLES.includes(w && w.borderStyle) ? w.borderStyle : 'solid'; }
function depthOf(w) { return ['raised', 'recessed'].includes(w && w.depth) ? w.depth : 'flat'; }
function shadowParams(w) {
  return { off: _clampN(w.shadowOffset, 0, 24, 4), blur: _clampN(w.shadowBlur, 0, 32, 8) };
}
/** CSS box-shadow for the box (selection ring kept, because the ring is a box-shadow too). */
function widgetShadowCss(w, isSelected) {
  const parts = [];
  if (isSelected) parts.push('0 0 0 2px #0ea5e9');
  const d = depthOf(w), { off, blur } = shadowParams(w);
  if (d === 'raised') parts.push(`${off}px ${off}px ${blur}px rgba(15,23,42,.38)`);
  else if (d === 'recessed') parts.push(`inset ${Math.max(1, off)}px ${Math.max(1, off)}px ${blur}px rgba(15,23,42,.38)`);
  else if (w.shadowOn) parts.push(`${off}px ${off}px ${blur}px rgba(15,23,42,.30)`);
  return parts.join(', ');
}
/** Called from renderCanvas for every box (replaces the old solid-only border line). */
function applyWidgetBorderLook(lookTarget, el, w, isSelected) {
  const shape = isIdeaShapeType(w);
  if (!shape && widgetHasBorder(w)) {
    const st = borderStyleOf(w);
    const bw = _num(w.borderWidth, 1);
    lookTarget.style.border = `${st === 'double' ? Math.max(3, bw) : bw}px ${st} ${w.borderColor}`;
  }
  if (shape) {                                   // shapes/images: the outline follows the shape, the shadow too
    const d = depthOf(w), { off, blur } = shadowParams(w);
    if (d === 'raised' || w.shadowOn) lookTarget.style.filter = `drop-shadow(${off}px ${off}px ${blur / 2}px rgba(15,23,42,.35))`;
    if (isSelected) el.style.boxShadow = '0 0 0 2px #0ea5e9';
    return;
  }
  const css = widgetShadowCss(w, isSelected && lookTarget === el);
  if (css) lookTarget.style.boxShadow = css;
  if (isSelected && lookTarget !== el) el.style.boxShadow = '0 0 0 2px #0ea5e9';
}

/** PDF: outer shadow (drop shadow / raised), drawn BEFORE the fill. */
function ideasPdfShadow(ctx, w) {
  const d = depthOf(w);
  if (!(d === 'raised' || (d === 'flat' && w.shadowOn))) return;
  const { off, blur } = shadowParams(w);
  const { pdfPage, H, rgb } = ctx;
  // Soft shadow like CSS box-shadow: stacked translucent layers, widest and faintest first, so the edge fades out
  // and the part next to the box is about as dark as on screen (~0.35).
  const n = 8, a = d === 'raised' ? 0.065 : 0.055;
  const pdfY = H - w.y - w.height;
  const reach = Math.max(1, blur * 0.75);
  if (isIdeaShapeType(w)) {                       // follow the shape
    const path = ideaShapePath(w.shape || 'rect', w.width, w.height, w);
    for (let i = 0; i < n; i++) {
      const sp = reach * (1 - (i + 0.5) / n);
      const sx = (w.width + 2 * sp) / Math.max(1, w.width), sy = (w.height + 2 * sp) / Math.max(1, w.height);
      const pth = ideaShapePath(w.shape || 'rect', w.width * sx, w.height * sy, w);
      try { pdfPage.drawSvgPath(pth, { x: w.x + off - sp, y: H - w.y - off + sp, color: rgb(0.06, 0.09, 0.16), opacity: a }); } catch (_) {}
    }
    return;
  }
  for (let i = 0; i < n; i++) {
    const s = reach * (1 - (i + 0.5) / n);
    pdfPage.drawRectangle({ x: w.x + off - s, y: pdfY - off - s, width: w.width + 2 * s, height: w.height + 2 * s, color: rgb(0.06, 0.09, 0.16), opacity: a });
  }
}
/** PDF: inner shadow for "recessed" + the border in its style. Replaces the old solid rectangle. */
function ideasPdfBorder(ctx, w) {
  const { pdfPage, H, rgb } = ctx;
  const pdfY = H - w.y - w.height;
  if (isIdeaShapeType(w)) return;                 // shapes stroke their own outline
  if (!w.borderStyle && widgetHasBorder(w)) {     // untouched box: exactly the border it always exported with
    const c0 = hexToRgb01(w.borderColor);
    pdfPage.drawRectangle({ x: w.x, y: pdfY, width: w.width, height: w.height, borderColor: rgb(c0.r, c0.g, c0.b), borderWidth: w.borderWidth });
  }
  if (depthOf(w) === 'recessed') {
    const { off, blur } = shadowParams(w);
    const depthPx = Math.max(2, Math.min(w.height / 3, w.width / 3, off + blur / 2));
    const steps = Math.max(2, Math.min(8, Math.round(depthPx / 1.5)));
    for (let i = 0; i < steps; i++) {
      const t = depthPx * (1 - i / steps);
      const op = 0.30 / steps;
      pdfPage.drawRectangle({ x: w.x, y: pdfY + w.height - t, width: w.width, height: t, color: rgb(0.06, 0.09, 0.16), opacity: op });   // top edge
      pdfPage.drawRectangle({ x: w.x, y: pdfY, width: t, height: w.height - t, color: rgb(0.06, 0.09, 0.16), opacity: op });            // left edge
    }
  }
}
/** PDF: the border, drawn AFTER the box's content and just INSIDE its edge, as the screen draws it
 *  (CSS borders sit inside the box and frame the header bar). */
function ideasPdfBorderAfter(ctx, w) {
  if (isIdeaShapeType(w) || !widgetHasBorder(w) || !w.borderStyle) return;   // untouched boxes keep the old export (below)
  const { pdfPage, H, rgb } = ctx;
  const pdfY = H - w.y - w.height;
  const st = borderStyleOf(w);
  const bw = Math.min(_num(w.borderWidth, 1), w.width / 2, w.height / 2);
  const c = hexToRgb01(w.borderColor);
  const col = rgb(c.r, c.g, c.b);
  if (st === 'double') {
    const lw = Math.max(0.6, Math.max(3, bw) / 3), full = Math.max(3, bw);
    pdfPage.drawRectangle({ x: w.x + lw / 2, y: pdfY + lw / 2, width: w.width - lw, height: w.height - lw, borderColor: col, borderWidth: lw });
    pdfPage.drawRectangle({ x: w.x + full - lw / 2, y: pdfY + full - lw / 2, width: w.width - 2 * full + lw, height: w.height - 2 * full + lw, borderColor: col, borderWidth: lw });
    return;
  }
  const opts = { x: w.x + bw / 2, y: pdfY + bw / 2, width: w.width - bw, height: w.height - bw, borderColor: col, borderWidth: bw };
  if (st === 'dashed') opts.borderDashArray = [bw * 3, bw * 2];
  if (st === 'dotted') { opts.borderDashArray = [Math.max(0.01, bw * 0.01), bw * 2]; opts.borderLineCap = window.PDFLib.LineCapStyle.Round; }
  try { pdfPage.drawRectangle(opts); } catch (_) { delete opts.borderLineCap; opts.borderDashArray = [bw, bw * 1.5]; pdfPage.drawRectangle(opts); }
}

function renderBorderControls(w) {
  const st = borderStyleOf(w), d = depthOf(w), { off, blur } = shadowParams(w);
  const bw = _num(w.borderWidth, 1);
  const seg = (key, val, label, cur) => `<button type="button" data-${key}="${val}" onclick="updateWidgetProp('${key}', '${val}')" class="flex-1 px-1.5 py-1 rounded text-[11px] border ${cur === val ? 'bg-sky-700 border-sky-500 text-white' : 'bg-slate-800 border-slate-700 text-slate-300'}">${label}</button>`;
  const range = (id, key, min, max, step, val, unit) => `
    <div class="flex items-center gap-2">
      <input id="${id}" type="range" min="${min}" max="${max}" step="${step}" value="${val}"
        onpointerdown="_focusSnapshotPushed=false" onkeydown="_focusSnapshotPushed=false"
        oninput="updateWidgetProp('${key}', Number(this.value), true); document.getElementById('${id}Out').textContent=this.value+'${unit}'"
        class="flex-1 accent-sky-500 cursor-pointer" />
      <span id="${id}Out" class="w-12 text-right font-mono-code text-[11px] text-sky-400">${val}${unit}</span>
    </div>`;
  return `
    <div id="borderControls" class="bg-slate-800/50 p-2.5 rounded-lg border border-slate-700/70 space-y-2">
      <div class="text-slate-300 font-medium">Border${isIdeaShapeType(w) ? ' (follows the shape)' : ''}</div>
      <div class="flex gap-1">${BORDER_STYLES.map(s => seg('borderStyle', s, s[0].toUpperCase() + s.slice(1), st)).join('')}</div>
      <label class="block text-[11px] text-slate-400">Thickness</label>
      ${range('borderWidthRange', 'borderWidth', 0, 12, 0.5, bw, ' pt')}
      <label class="block text-[11px] text-slate-400 pt-1">Depth</label>
      <div class="flex gap-1">${seg('depth', 'flat', 'Flat', d)}${seg('depth', 'raised', 'Raised', d)}${seg('depth', 'recessed', 'Recessed', d)}</div>
      <label class="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer pt-1">
        <input id="shadowOnToggle" type="checkbox" ${w.shadowOn ? 'checked' : ''} onchange="updateWidgetProp('shadowOn', this.checked)" class="accent-sky-500" /> Drop shadow
      </label>
      <label class="block text-[11px] text-slate-400">Shadow offset</label>
      ${range('shadowOffsetRange', 'shadowOffset', 0, 24, 1, off, ' px')}
      <label class="block text-[11px] text-slate-400">Shadow softness</label>
      ${range('shadowBlurRange', 'shadowBlur', 0, 32, 1, blur, ' px')}
      <p class="text-[10px] text-slate-500 leading-snug">Raised uses the shadow outside the box, recessed draws it inside. Border color is the Border swatch above. On e-ink, keep shadows soft or off.</p>
    </div>`;
}

/* ====================================== Update 001: image stickers + shapes */
const SHAPE_FRAMES = [
  ['rect', 'Rectangle'], ['card', 'Card'], ['circle', 'Circle'], ['rounded', 'Rounded square'], ['star', 'Star'], ['heart', 'Heart'],
  ['hexagon', 'Hexagon'], ['pill', 'Oval / Pill'], ['diamond', 'Diamond'], ['arch', 'Arch'], ['scallop', 'Scalloped badge'], ['banner', 'Banner']
];
const READY_SHAPES = [
  ['star', 'Star'], ['heart', 'Heart'], ['arrow', 'Arrow'], ['scallop', 'Badge'], ['speech', 'Speech bubble'],
  ['tag', 'Label / tag'], ['divider', 'Divider'], ['dot', 'Dot'], ['check', 'Checkmark'], ['circle', 'Circle'], ['banner', 'Banner'], ['hexagon', 'Hexagon']
];
const _f = (n) => (Math.round(n * 100) / 100).toString();
function _poly(pts) { return 'M' + pts.map(p => _f(p[0]) + ' ' + _f(p[1])).join(' L') + ' Z'; }
function _ellipse(cx, cy, rx, ry) {
  const k = 0.5522847498, ox = rx * k, oy = ry * k;
  return `M${_f(cx - rx)} ${_f(cy)} C${_f(cx - rx)} ${_f(cy - oy)} ${_f(cx - ox)} ${_f(cy - ry)} ${_f(cx)} ${_f(cy - ry)} C${_f(cx + ox)} ${_f(cy - ry)} ${_f(cx + rx)} ${_f(cy - oy)} ${_f(cx + rx)} ${_f(cy)} C${_f(cx + rx)} ${_f(cy + oy)} ${_f(cx + ox)} ${_f(cy + ry)} ${_f(cx)} ${_f(cy + ry)} C${_f(cx - ox)} ${_f(cy + ry)} ${_f(cx - rx)} ${_f(cy + oy)} ${_f(cx - rx)} ${_f(cy)} Z`;
}
function _rrect(x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  if (!r) return _poly([[x, y], [x + w, y], [x + w, y + h], [x, y + h]]);
  const k = 0.5522847498 * r;
  return `M${_f(x + r)} ${_f(y)} L${_f(x + w - r)} ${_f(y)} C${_f(x + w - r + k)} ${_f(y)} ${_f(x + w)} ${_f(y + r - k)} ${_f(x + w)} ${_f(y + r)} L${_f(x + w)} ${_f(y + h - r)} C${_f(x + w)} ${_f(y + h - r + k)} ${_f(x + w - r + k)} ${_f(y + h)} ${_f(x + w - r)} ${_f(y + h)} L${_f(x + r)} ${_f(y + h)} C${_f(x + r - k)} ${_f(y + h)} ${_f(x)} ${_f(y + h - r + k)} ${_f(x)} ${_f(y + h - r)} L${_f(x)} ${_f(y + r)} C${_f(x)} ${_f(y + r - k)} ${_f(x + r - k)} ${_f(y)} ${_f(x + r)} ${_f(y)} Z`;
}
/** SVG path (absolute M/L/C/Z, y down) for a shape filling a w×h box. Used on screen AND in the PDF. */
function ideaShapePath(shape, w, h, wObj) {
  const cx = w / 2, cy = h / 2;
  const sc = (pts) => pts.map(([x, y]) => [x * w, y * h]);
  switch (shape) {
    case 'circle': case 'dot': return _ellipse(cx, cy, w / 2, h / 2);
    case 'rounded': return _rrect(0, 0, w, h, Math.min(w, h) * 0.18);
    case 'card': return _rrect(0, 0, w, h, Math.min(16, Math.min(w, h) * 0.06));
    case 'pill': return _rrect(0, 0, w, h, Math.min(w, h) / 2);
    case 'star': {
      const pts = []; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5; const r = i % 2 ? 0.2 : 0.5; pts.push([0.5 + r * Math.cos(a), 0.52 + r * Math.sin(a) * 1.02]); }
      return _poly(sc(pts));
    }
    case 'heart':
      return `M${_f(cx)} ${_f(h * 0.95)} C${_f(w * 0.12)} ${_f(h * 0.66)} ${_f(0)} ${_f(h * 0.42)} ${_f(0)} ${_f(h * 0.27)} C${_f(0)} ${_f(h * 0.1)} ${_f(w * 0.14)} ${_f(0)} ${_f(w * 0.28)} ${_f(0)} C${_f(w * 0.39)} ${_f(0)} ${_f(w * 0.47)} ${_f(h * 0.07)} ${_f(cx)} ${_f(h * 0.17)} C${_f(w * 0.53)} ${_f(h * 0.07)} ${_f(w * 0.61)} ${_f(0)} ${_f(w * 0.72)} ${_f(0)} C${_f(w * 0.86)} ${_f(0)} ${_f(w)} ${_f(h * 0.1)} ${_f(w)} ${_f(h * 0.27)} C${_f(w)} ${_f(h * 0.42)} ${_f(w * 0.88)} ${_f(h * 0.66)} ${_f(cx)} ${_f(h * 0.95)} Z`;
    case 'hexagon': return _poly(sc([[0.25, 0], [0.75, 0], [1, 0.5], [0.75, 1], [0.25, 1], [0, 0.5]]));
    case 'diamond': return _poly(sc([[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]]));
    case 'arch': {
      const r = Math.min(w / 2, h);
      const k = 0.5522847498;
      return `M0 ${_f(h)} L0 ${_f(r)} C0 ${_f(r - r * k)} ${_f(cx - r * k)} 0 ${_f(cx)} 0 C${_f(cx + r * k)} 0 ${_f(w)} ${_f(r - r * k)} ${_f(w)} ${_f(r)} L${_f(w)} ${_f(h)} Z`;
    }
    case 'scallop': {
      const pts = [], N = 120, bumps = 14;
      for (let i = 0; i < N; i++) { const a = (i / N) * Math.PI * 2; const r = 0.5 * (0.9 + 0.1 * Math.cos(bumps * a)); pts.push([0.5 + r * Math.cos(a), 0.5 + r * Math.sin(a)]); }
      return _poly(sc(pts));
    }
    case 'banner': return _poly(sc([[0, 0], [1, 0], [0.92, 0.5], [1, 1], [0, 1], [0.08, 0.5]]));
    case 'arrow': return _poly(sc([[0, 0.32], [0.62, 0.32], [0.62, 0.08], [1, 0.5], [0.62, 0.92], [0.62, 0.68], [0, 0.68]]));
    case 'speech': {
      const bh = h * 0.78, r = Math.min(w, bh) * 0.2;
      return _rrect(0, 0, w, bh, r).replace(/ Z$/, '') + ` M${_f(w * 0.22)} ${_f(bh - 1)} L${_f(w * 0.18)} ${_f(h)} L${_f(w * 0.42)} ${_f(bh - 1)} Z`;
    }
    case 'tag': return _poly(sc([[0, 0], [0.78, 0], [1, 0.5], [0.78, 1], [0, 1]]));
    case 'divider': {
      const t = Math.max(1.5, h * 0.12), m = h / 2;
      return _poly([[0, m - t / 2], [cx - h * 0.45, m - t / 2], [cx, 0], [cx + h * 0.45, m - t / 2], [w, m - t / 2], [w, m + t / 2], [cx + h * 0.45, m + t / 2], [cx, h], [cx - h * 0.45, m + t / 2], [0, m + t / 2]]);
    }
    case 'check': return _poly(sc([[0.04, 0.55], [0.18, 0.41], [0.38, 0.61], [0.82, 0.12], [0.96, 0.26], [0.38, 0.9]]));
    default: return _poly([[0, 0], [w, 0], [w, h], [0, h]]);
  }
}
function _strokeDash(w) {
  const st = borderStyleOf(w), bw = _num(w.borderWidth, 0);
  if (st === 'dashed') return `${bw * 3} ${bw * 2}`;
  if (st === 'dotted') return `0.01 ${bw * 2}`;
  return '';
}
function shapeStrokeOn(w) { return borderStyleOf(w) !== 'none' && _num(w.borderWidth, 0) > 0 && w.borderColor && w.borderColor !== 'transparent'; }

/** Screen HTML for image / shape boxes (renderWidgetInnerHTML is wrapped below). */
function renderIdeaWidgetHTML(w, hostPage) {
  const W = Math.max(1, w.width), H = Math.max(1, w.height);
  const path = ideaShapePath(w.shape || (w.type === 'image' ? 'rect' : 'star'), W, H, w);
  const resolvedId = resolveDynamicTargetPageId(w.targetPageId, hostPage);
  const linkAttr = resolvedId ? `data-link-page-id="${resolvedId}"` : '';
  const stroke = shapeStrokeOn(w) ? `<path d="${path}" fill="none" stroke="${w.borderColor}" stroke-width="${_num(w.borderWidth, 1)}" ${_strokeDash(w) ? `stroke-dasharray="${_strokeDash(w)}" stroke-linecap="round"` : ''} vector-effect="non-scaling-stroke"/>` : '';
  if (w.type === 'shape') {
    const fill = w.shapeFill || w.accentColor || '#0f172a';
    const fillOp = clamp01(w.bgColorOpacity, 1);
    return `<div ${linkAttr} class="w-full h-full"><svg width="100%" height="100%" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" style="overflow:visible;display:block">
      <path d="${path}" fill="${fill}" fill-opacity="${fillOp}"/>${stroke}</svg></div>`;
  }
  const src = resolveImage(w.bgImage);
  if (!src) {
    return `<div ${linkAttr} class="w-full h-full flex items-center justify-center text-center text-slate-500 text-[11px] leading-tight p-2" style="background:repeating-linear-gradient(45deg,#f8fafc,#f8fafc 8px,#eef2f7 8px,#eef2f7 16px);outline:1.5px dashed #94a3b8;outline-offset:-2px;border-radius:6px">
      Image box — use <b>&nbsp;Upload image&nbsp;</b> in Properties</div>`;
  }
  const clipId = 'ic_' + String(w.id).replace(/[^A-Za-z0-9_-]/g, '');
  const ar = w.imageFit === 'fit' ? 'xMidYMid meet' : 'xMidYMid slice';
  const gray = w.imageGray ? 'filter:grayscale(1);' : '';
  const op = clamp01(w.bgImageOpacity, 1);
  return `<div ${linkAttr} class="w-full h-full"><svg width="100%" height="100%" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" style="overflow:visible;display:block">
    <defs><clipPath id="${clipId}"><path d="${path}"/></clipPath></defs>
    <image href="${src}" x="0" y="0" width="${W}" height="${H}" preserveAspectRatio="${ar}" clip-path="url(#${clipId})" style="${gray}" opacity="${op}"/>
    ${stroke}</svg></div>`;
}

/** Rasterize an image box (clipped to its shape) for the PDF. Cached per document, so a logo repeated on
 *  200 pages is embedded ONCE and drawn 200 times. Max 1600 px on the long side; optional grayscale. */
const _pdfImgCaches = new WeakMap();
async function _rasterIdeaImage(w, pxScale) {
  const src = resolveImage(w.bgImage); if (!src) return null;
  const img = await new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
  if (!img) return null;
  let s = pxScale; const long = Math.max(w.width, w.height) * s; if (long > 1600) s *= 1600 / long;
  const cw = Math.max(1, Math.round(w.width * s)), ch = Math.max(1, Math.round(w.height * s));
  const c = document.createElement('canvas'); c.width = cw; c.height = ch;
  const g = c.getContext('2d');
  g.save();
  g.clip(new Path2D(ideaShapePath(w.shape || 'rect', cw, ch, w)));
  if (w.imageGray) g.filter = 'grayscale(1)';
  g.globalAlpha = clamp01(w.bgImageOpacity, 1);
  const r = w.imageFit === 'fit' ? Math.min(cw / img.width, ch / img.height) : Math.max(cw / img.width, ch / img.height);
  const dw = img.width * r, dh = img.height * r;
  g.drawImage(img, (cw - dw) / 2, (ch - dh) / 2, dw, dh);
  g.restore();
  return c.toDataURL('image/png');
}
/** PDF drawing for image / shape boxes. Returns true when it handled the box. */
async function ideasPdfWidget(ctx, w) {
  if (!isIdeaShapeType(w)) return false;
  const { pdfDoc, pdfPage, H, rgb, preset } = ctx;
  const path = ideaShapePath(w.shape || (w.type === 'image' ? 'rect' : 'star'), w.width, w.height, w);
  const top = H - w.y;
  if (w.type === 'shape') {
    const f = hexToRgb01(w.shapeFill || w.accentColor || '#0f172a');
    try { pdfPage.drawSvgPath(path, { x: w.x, y: top, color: rgb(f.r, f.g, f.b), opacity: clamp01(w.bgColorOpacity, 1) }); } catch (_) {}
  } else if (resolveImage(w.bgImage)) {
    let cache = _pdfImgCaches.get(pdfDoc); if (!cache) { cache = new Map(); _pdfImgCaches.set(pdfDoc, cache); }
    const key = [w.bgImage, w.shape || 'rect', Math.round(w.width), Math.round(w.height), w.imageFit || 'fill', w.imageGray ? 1 : 0, clamp01(w.bgImageOpacity, 1)].join('|');
    let emb = cache.get(key);
    if (emb === undefined) {
      emb = null;
      const png = await _rasterIdeaImage(w, preset && preset.pdfWidth ? 4 : 2.5);
      if (png) emb = await pdfDoc.embedPng(await fetch(png).then(r => r.arrayBuffer()));
      cache.set(key, emb);
    }
    if (emb) pdfPage.drawImage(emb, { x: w.x, y: H - w.y - w.height, width: w.width, height: w.height });
  }
  if (shapeStrokeOn(w)) {
    const c = hexToRgb01(w.borderColor), bw = _num(w.borderWidth, 1), st = borderStyleOf(w);
    const opts = { x: w.x, y: top, borderColor: rgb(c.r, c.g, c.b), borderWidth: bw };
    if (st === 'dashed') opts.borderDashArray = [bw * 3, bw * 2];
    if (st === 'dotted') { opts.borderDashArray = [0.01, bw * 2]; opts.borderLineCap = window.PDFLib.LineCapStyle.Round; }
    try { pdfPage.drawSvgPath(path, opts); } catch (_) {}
  }
  return true;
}

/* ---- adding image / shape boxes */
function addImageBox() {
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = 'image/png,image/jpeg,image/webp,image/gif';
  inp.onchange = async () => {
    const file = inp.files && inp.files[0]; if (!file) return;
    try {
      const dataUrl = await prepareUploadedImage(file, 1600);
      const ref = internImage(dataUrl);
      const dims = await new Promise(res => { const i = new Image(); i.onload = () => res([i.width, i.height]); i.onerror = () => res([1, 1]); i.src = dataUrl; });
      const maxW = Math.round(appState.width * 0.35);
      const wPx = Math.min(maxW, dims[0]), hPx = Math.max(24, Math.round(wPx * dims[1] / Math.max(1, dims[0])));
      addWidget('image', { bgImage: ref, width: wPx, height: hPx, title: file.name.replace(/\.[^.]+$/, '').slice(0, 40) || 'Image' }, 'image');
    } catch (e) { showToast((e && e.message) || 'Could not use that image. Try a JPG or PNG.'); }
  };
  inp.click();
}
async function replaceImageInSelected() {
  const w = getSelectedWidget(); if (!w) return;
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = 'image/png,image/jpeg,image/webp,image/gif';
  inp.onchange = async () => {
    const file = inp.files && inp.files[0]; if (!file) return;
    try { updateWidgetProp('bgImage', internImage(await prepareUploadedImage(file, 1600))); showToast('Image updated'); }
    catch (e) { showToast((e && e.message) || 'Could not use that image.'); }
  };
  inp.click();
}
function addReadyShape(shape) {
  const wide = ['arrow', 'banner', 'divider', 'tag'].includes(shape);
  const w = shape === 'divider' ? Math.round(appState.width * 0.6) : wide ? 160 : 96;
  const h = shape === 'divider' ? 24 : wide ? 72 : 96;
  addWidget('shape', { shape, width: w, height: h, title: (READY_SHAPES.find(s => s[0] === shape) || [0, 'Shape'])[1] }, 'shape-' + shape);
}
/* ---- layers: page.widgets order is drawing order (screen and PDF) */
function moveSelectedLayer(where) {
  const page = getActivePage(), w = getSelectedWidget(); if (!page || !w) return;
  const i = page.widgets.indexOf(w); if (i < 0) return;
  pushUndoSnapshot();
  page.widgets.splice(i, 1);
  if (where === 'front') page.widgets.push(w);
  else if (where === 'back') page.widgets.unshift(w);
  else if (where === 'forward') page.widgets.splice(Math.min(page.widgets.length, i + 1), 0, w);
  else page.widgets.splice(Math.max(0, i - 1), 0, w);
  renderCanvas(); renderInspector(); scheduleAutosave();
  showToast(where === 'back' ? 'Sent to back — you can write over it' : where === 'front' ? 'Brought to front' : 'Moved one layer');
}
function renderIdeaShapeControls(w) {
  if (!isIdeaShapeType(w)) return '';
  const frames = w.type === 'image' ? SHAPE_FRAMES : READY_SHAPES;
  const cur = w.shape || (w.type === 'image' ? 'rect' : 'star');
  const imgPart = w.type === 'image' ? `
      <div class="flex gap-1">
        <button id="replaceImageBtn" onclick="replaceImageInSelected()" class="flex-1 py-1.5 rounded-md bg-sky-700 hover:bg-sky-600 text-white text-[11px] font-semibold">${resolveImage(w.bgImage) ? 'Replace image' : 'Upload image'}</button>
      </div>
      <div class="flex gap-1">
        <button onclick="updateWidgetProp('imageFit','fill')" class="flex-1 px-1.5 py-1 rounded text-[11px] border ${w.imageFit !== 'fit' ? 'bg-sky-700 border-sky-500 text-white' : 'bg-slate-800 border-slate-700 text-slate-300'}">Fill the shape</button>
        <button onclick="updateWidgetProp('imageFit','fit')" class="flex-1 px-1.5 py-1 rounded text-[11px] border ${w.imageFit === 'fit' ? 'bg-sky-700 border-sky-500 text-white' : 'bg-slate-800 border-slate-700 text-slate-300'}">Show whole image</button>
      </div>
      <label class="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer"><input id="imageGrayToggle" type="checkbox" ${w.imageGray ? 'checked' : ''} onchange="updateWidgetProp('imageGray', this.checked)" class="accent-sky-500" /> Grayscale (sharper and smaller on e-ink)</label>`
    : `<div class="flex items-center justify-between gap-2"><label class="text-[11px] text-slate-400">Shape color</label><div class="w-36">${renderColorHexPair('shapeFill', w.shapeFill || w.accentColor || '#0f172a', true)}</div></div>`;
  return `
    <div id="ideaShapeControls" class="bg-slate-800/50 p-2.5 rounded-lg border border-slate-700/70 space-y-2">
      <div class="text-slate-300 font-medium">${w.type === 'image' ? 'Image & shape frame' : 'Shape'}</div>
      ${imgPart}
      <label class="block text-[11px] text-slate-400">${w.type === 'image' ? 'Frame' : 'Shape'}</label>
      <div class="grid grid-cols-3 gap-1">${frames.map(([id, label]) => `<button data-shape="${id}" onclick="updateWidgetProp('shape','${id}')" title="${label}" class="flex flex-col items-center gap-0.5 p-1 rounded border ${cur === id ? 'bg-sky-700/60 border-sky-500' : 'bg-slate-800 border-slate-700'}">
        <svg width="28" height="22" viewBox="0 0 28 22"><path d="${ideaShapePath(id, 28, 22)}" fill="${cur === id ? '#e0f2fe' : '#94a3b8'}"/></svg><span class="text-[9px] text-slate-300 leading-tight text-center">${label}</span></button>`).join('')}</div>
    </div>`;
}
function renderLayerControls(w) {
  return `
    <div id="layerControls" class="bg-slate-800/50 p-2.5 rounded-lg border border-slate-700/70 space-y-1.5">
      <div class="text-slate-300 font-medium">Layer</div>
      <div class="grid grid-cols-2 gap-1">
        <button id="bringFrontBtn" onclick="moveSelectedLayer('front')" class="py-1.5 rounded-md bg-slate-700 hover:bg-slate-600 text-[11px]">Bring to front</button>
        <button id="sendBackBtn" onclick="moveSelectedLayer('back')" class="py-1.5 rounded-md bg-slate-700 hover:bg-slate-600 text-[11px]">Send to back</button>
        <button onclick="moveSelectedLayer('forward')" class="py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-[11px]">Forward one</button>
        <button onclick="moveSelectedLayer('backward')" class="py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-[11px]">Back one</button>
      </div>
      <p class="text-[10px] text-slate-500">Send an image to the back to use it as part of the page: you write over it.</p>
    </div>`;
}

/* =========================================== Update 003: builder themes
 * A theme changes how the BUILDER looks (toolbar, panels, menus, dialogs, the workspace around the page).
 * It never touches your planner or the PDF: those colors are set with Restyle and each box's own colors.
 * How: the interface is drawn with a small set of slate / sky color classes. A theme maps each of them to
 * one of its 6 slots (plus a few derived shades). Everything inside the page (#plannerCanvas) is left alone.
 * The choice is saved on this device (not in the planner file).
 */
const UI_THEMES = [
  { id: 'midnight', name: 'Midnight (standard)', dark: true },
  { id: 'slate', name: 'Slate Blue', dark: true, app: '#0B1220', panel: '#111C33', raised: '#1A2A4A', raised2: '#24365C', line: '#2B3F66', soft: '#1C2B4A', text: '#EEF4FF', text2: '#C9D6EE', muted: '#8EA3C7', accent: '#2563EB', accentHover: '#3B82F6', accentText: '#93C5FD', work: '#0E1830', dot: '#1B2A4A' },
  { id: 'forest', name: 'Forest Moss', dark: true, app: '#0D1510', panel: '#122019', raised: '#1B2E24', raised2: '#25402F', line: '#2E4A38', soft: '#1D3125', text: '#EEF6EE', text2: '#CFE0CF', muted: '#93AD97', accent: '#15803D', accentHover: '#16A34A', accentText: '#86EFAC', work: '#101B14', dot: '#1C2E22' },
  { id: 'plum', name: 'Berry Plum', dark: true, app: '#160D18', panel: '#1F1222', raised: '#2E1A33', raised2: '#3F2446', line: '#4A2D52', soft: '#301C36', text: '#F7EEF8', text2: '#E2CFE5', muted: '#B093B6', accent: '#9333EA', accentHover: '#A855F7', accentText: '#E9D5FF', work: '#1A101D', dot: '#2C1A31' },
  { id: 'classic', name: 'Classic Paper', dark: false, app: '#EFE9DD', panel: '#F8F4EC', raised: '#FFFFFF', raised2: '#ECE4D4', line: '#D3C7B0', soft: '#E3D9C5', text: '#2B2620', text2: '#3A332B', muted: '#6B6052', accent: '#B45309', accentHover: '#D97706', accentText: '#92400E', work: '#E4DCCB', dot: '#D3C7B0' },
  { id: 'terracotta', name: 'Warm Terracotta', dark: false, app: '#F3E7DF', panel: '#FAF1EB', raised: '#FFFAF6', raised2: '#F0DDD0', line: '#DDBFAC', soft: '#EAD6C8', text: '#3A1D10', text2: '#4A2818', muted: '#7A5241', accent: '#C2410C', accentHover: '#EA580C', accentText: '#9A3412', work: '#ECDCCF', dot: '#D9BFAE' },
  { id: 'sand', name: 'Golden Sand', dark: false, app: '#F3ECD9', panel: '#FAF5E8', raised: '#FFFDF6', raised2: '#EFE5C8', line: '#D8C99A', soft: '#E9DFBF', text: '#33280F', text2: '#44381A', muted: '#6E5F38', accent: '#A16207', accentHover: '#CA8A04', accentText: '#854D0E', work: '#ECE2C4', dot: '#D8C995' },
  { id: 'eink', name: 'E-ink Mono', dark: false, app: '#E9E9E9', panel: '#F5F5F5', raised: '#FFFFFF', raised2: '#E2E2E2', line: '#9E9E9E', soft: '#CCCCCC', text: '#111111', text2: '#1F1F1F', muted: '#4A4A4A', accent: '#262626', accentHover: '#404040', accentText: '#111111', work: '#DCDCDC', dot: '#C4C4C4' }
];
const UI_THEME_KEY = 'bloc_builder_theme_v1';
const UI_SLOTS = [['app', 'App background'], ['panel', 'Panels'], ['line', 'Lines & borders'], ['accent', 'Accent / buttons'], ['text', 'Text'], ['muted', 'Secondary text']];
function uiThemeById(id) { return UI_THEMES.find(t => t.id === id) || UI_THEMES[0]; }
function currentUiTheme() { try { return uiThemeById(localStorage.getItem(UI_THEME_KEY) || 'midnight'); } catch (_) { return UI_THEMES[0]; } }
/** class -> CSS declaration (using the theme's variables). Opacity variants keep their see-through look. */
function _uiThemeCss() {
  const mix = (v, pct) => pct >= 100 ? `var(${v})` : `color-mix(in srgb, var(${v}) ${pct}%, transparent)`;
  const rules = [];
  const NOT = ':not(#plannerCanvas *)';
  const add = (cls, decl, state = '') => rules.push(`html[data-ui-theme] .${cls.replace(/([:/.])/g, '\\$1')}${state}${NOT}{${decl} !important}`);
  const bg = (cls, v, pct = 100, st = '') => add(cls, `background-color:${mix(v, pct)}`, st);
  [['bg-slate-950', '--ui-app'], ['bg-slate-900', '--ui-panel'], ['bg-slate-800', '--ui-raised'], ['bg-slate-700', '--ui-raised2']].forEach(([c, v]) => {
    bg(c, v); [40, 50, 60, 70, 80, 85, 90].forEach(p => { if (!(c === 'bg-slate-950' && p >= 80)) bg(`${c}/${p}`, v, p); });   // keep the dark dimming behind dialogs
  });
  bg('hover:bg-slate-800', '--ui-raised', 100, ':hover'); bg('hover:bg-slate-700', '--ui-raised2', 100, ':hover');
  bg('hover:bg-slate-600', '--ui-line', 100, ':hover'); bg('hover:bg-slate-750', '--ui-raised2', 100, ':hover');
  bg('focus:bg-slate-800', '--ui-raised', 100, ':focus');
  [['border-slate-700', '--ui-line'], ['border-slate-600', '--ui-line'], ['border-slate-800', '--ui-soft']].forEach(([c, v]) => {
    add(c, `border-color:${mix(v, 100)}`); [50, 60, 70, 80].forEach(p => add(`${c}/${p}`, `border-color:${mix(v, p)}`));
  });
  [['text-slate-100', '--ui-text'], ['text-slate-200', '--ui-text2'], ['text-slate-300', '--ui-text2'], ['text-slate-400', '--ui-muted'], ['text-slate-500', '--ui-muted']].forEach(([c, v]) => add(c, `color:var(${v})`));
  add('hover:text-slate-200', 'color:var(--ui-text2)', ':hover'); add('hover:text-white', 'color:var(--ui-text)', ':hover');
  // white text on a panel follows the theme; white text on a colored button stays white
  const SOLID = ['sky', 'indigo', 'emerald', 'violet', 'rose', 'fuchsia', 'amber', 'cyan', 'purple', 'teal', 'blue', 'green', 'red'].flatMap(c => ['5', '6', '7'].map(n => `:not([class*="bg-${c}-${n}"])`)).join('');
  rules.push(`html[data-ui-theme] .text-white${SOLID}${NOT}{color:var(--ui-text) !important}`);
  bg('bg-sky-600', '--ui-accent'); bg('bg-sky-700', '--ui-accent'); bg('hover:bg-sky-500', '--ui-accent-hover', 100, ':hover'); bg('hover:bg-sky-600', '--ui-accent-hover', 100, ':hover');
  bg('bg-sky-700/60', '--ui-accent', 60);
  // blue highlight tints (selected cards, info boxes) follow the theme's accent
  [['bg-sky-950/30', 14], ['bg-sky-950/40', 17], ['bg-sky-950/50', 20], ['bg-sky-950/60', 24], ['bg-sky-500/15', 15], ['bg-sky-500/30', 26]].forEach(([c, p]) => bg(c, '--ui-accent', p));
  [['hover:bg-sky-900/50', 24], ['hover:bg-sky-900/60', 28]].forEach(([c, p]) => bg(c, '--ui-accent', p, ':hover'));
  [['border-sky-500/40', 40], ['border-sky-500/50', 50], ['border-sky-800/60', 45]].forEach(([c, p]) => add(c, `border-color:${mix('--ui-accent', p)}`));
  [['text-sky-400'], ['text-sky-300']].forEach(([c]) => add(c, 'color:var(--ui-accent-text)'));
  ['border-sky-500', 'focus:border-sky-500'].forEach(c => add(c, 'border-color:var(--ui-accent)', c.startsWith('focus') ? ':focus' : ''));
  add('hover:border-sky-500', 'border-color:var(--ui-accent)', ':hover'); add('hover:border-sky-500/50', `border-color:${mix('--ui-accent', 50)}`, ':hover');
  add('accent-sky-500', 'accent-color:var(--ui-accent)');
  // Light themes: the interface's pale colored text (made for dark panels) becomes the dark shade of the same color,
  // dark tinted chips become light tints, and translucent colored buttons go solid, so everything stays readable.
  const LIGHT = 'html[data-ui-theme][data-ui-light]';
  const INK = { emerald: '#047857', violet: '#6D28D9', amber: '#92400E', fuchsia: '#A21CAF', cyan: '#155E75', teal: '#0F766E', indigo: '#4338CA', rose: '#9F1239', purple: '#7E22CE', green: '#15803D', yellow: '#854D0E', orange: '#9A3412', red: '#B91C1C', pink: '#BE185D', blue: '#1D4ED8', lime: '#3F6212' };
  const TINT = { emerald: '#059669', violet: '#7C3AED', amber: '#D97706', fuchsia: '#C026D3', cyan: '#0891B2', teal: '#0D9488', indigo: '#4F46E5', rose: '#E11D48', purple: '#9333EA', green: '#16A34A', red: '#DC2626', blue: '#2563EB' };
  const esc = (c) => c.replace(/([:/.])/g, '\\$1');
  Object.entries(INK).forEach(([c, ink]) => ['200', '300', '400'].forEach(n => ['', '/80', '/90'].forEach(o =>
    rules.push(`${LIGHT} .${esc(`text-${c}-${n}${o}`)}${NOT}{color:${ink} !important}`))));
  Object.entries(TINT).forEach(([c, t]) => {
    ['950', '900'].forEach(n => ['', '/30', '/40', '/50', '/60', '/70', '/80'].forEach(o => rules.push(`${LIGHT} .${esc(`bg-${c}-${n}${o}`)}${NOT}{background-color:color-mix(in srgb, ${t} 13%, transparent) !important}`)));
    ['800', '900'].forEach(n => ['/60', '/70', '/80'].forEach(o => rules.push(`${LIGHT} .${esc(`hover:bg-${c}-${n}${o}`)}:hover${NOT}{background-color:color-mix(in srgb, ${t} 22%, transparent) !important}`)));
  });
  // softer accent tints behind dark text (selected page, Links badge, selected tiles)
  [['bg-sky-950/60', 14], ['bg-sky-950/50', 12], ['bg-sky-950/40', 11], ['bg-sky-500/30', 14], ['bg-sky-700/60', 20]].forEach(([c, p]) =>
    rules.push(`${LIGHT} .${esc(c)}${NOT}{background-color:color-mix(in srgb, var(--ui-accent) ${p}%, transparent) !important}`));
  rules.push(`${LIGHT} .${esc('bg-emerald-800/70')}${NOT}{background-color:#047857 !important}`);
  rules.push(`${LIGHT} .${esc('bg-emerald-600/90')}${NOT}{background-color:#047857 !important}`);
  rules.push(`${LIGHT} .${esc('bg-emerald-600')}${NOT}{background-color:#047857 !important}`);
  rules.push(`${LIGHT} .${esc('hover:bg-emerald-500')}:hover${NOT}{background-color:#059669 !important}`);
  rules.push(`html[data-ui-theme] body{background-color:var(--ui-app) !important;color:var(--ui-text) !important}`);
  rules.push(`html[data-ui-theme] .workspace-bg{background-color:var(--ui-work) !important;background-image:radial-gradient(var(--ui-dot) 1.25px, transparent 1.25px) !important}`);
  rules.push(`html[data-ui-theme] ::-webkit-scrollbar-thumb{background:var(--ui-line) !important}`);
  rules.push(`html[data-ui-theme] input::placeholder, html[data-ui-theme] textarea::placeholder{color:var(--ui-muted) !important}`);
  return rules.join('\n');
}
// Readability in every builder theme (the standard Midnight look too): small gray hint text one shade lighter, and
// white labels on green / blue buttons bold with a slightly deeper green, so they all meet the 4.5:1 guideline.
(() => {
  const st = document.createElement('style'); st.id = 'uiReadableCss';
  st.textContent = [
    'html:not([data-ui-theme]) .text-slate-500:not(#plannerCanvas *){color:#94a3b8 !important}',
    '.bg-emerald-600.text-white:not(#plannerCanvas *){background-color:#047857 !important}',
    '.bg-emerald-600.text-white:not(#plannerCanvas *):hover{background-color:#059669 !important}',
    '.bg-sky-600.text-white:not(#plannerCanvas *):not(.font-semibold):not(.font-bold), .bg-emerald-600.text-white:not(#plannerCanvas *):not(.font-semibold):not(.font-bold){font-weight:600}'
  ].join('\n');
  document.head.appendChild(st);
})();
function applyUiTheme(id, save = true) {
  const t = uiThemeById(id), root = document.documentElement;
  if (save) { try { localStorage.setItem(UI_THEME_KEY, t.id); } catch (_) {} }
  if (t.id === 'midnight') { root.removeAttribute('data-ui-theme'); root.removeAttribute('data-ui-light'); root.style.colorScheme = ''; return t; }
  if (!document.getElementById('uiThemeCss')) { const st = document.createElement('style'); st.id = 'uiThemeCss'; st.textContent = _uiThemeCss(); document.head.appendChild(st); }
  root.setAttribute('data-ui-theme', t.id);
  if (t.dark) root.removeAttribute('data-ui-light'); else root.setAttribute('data-ui-light', '');
  root.style.colorScheme = t.dark ? 'dark' : 'light';
  const vars = { app: '--ui-app', panel: '--ui-panel', raised: '--ui-raised', raised2: '--ui-raised2', line: '--ui-line', soft: '--ui-soft', text: '--ui-text', text2: '--ui-text2', muted: '--ui-muted', accent: '--ui-accent', accentHover: '--ui-accent-hover', accentText: '--ui-accent-text', work: '--ui-work', dot: '--ui-dot' };
  Object.entries(vars).forEach(([k, v]) => root.style.setProperty(v, t[k]));
  return t;
}
const _MIDNIGHT = { app: '#0F172A', panel: '#0F172A', raised: '#1E293B', line: '#334155', accent: '#0284C7', text: '#F1F5F9', muted: '#94A3B8', work: '#111827' };
function _uiPreview(t) {
  const c = t.id === 'midnight' ? _MIDNIGHT : t;
  return `<div class="ui-theme-preview rounded-md overflow-hidden" style="border:1px solid ${c.line}">
    <div style="background:${c.panel};border-bottom:1px solid ${c.line};height:14px;display:flex;align-items:center;gap:3px;padding:0 4px"><span style="width:16px;height:6px;border-radius:2px;background:${c.raised}"></span><span style="width:22px;height:6px;border-radius:2px;background:${c.raised}"></span><span style="margin-left:auto;width:16px;height:7px;border-radius:2px;background:${c.accent}"></span></div>
    <div style="display:flex;height:54px"><div style="width:30%;background:${c.panel};border-right:1px solid ${c.line};padding:3px;display:flex;flex-direction:column;gap:3px"><span style="height:7px;border-radius:2px;background:${c.raised}"></span><span style="height:7px;border-radius:2px;background:${c.raised}"></span><span style="height:3px;width:60%;border-radius:2px;background:${c.muted}"></span></div>
      <div style="flex:1;background:${c.work};display:flex;align-items:center;justify-content:center"><span style="width:26px;height:36px;background:#fff;border-radius:2px;box-shadow:0 1px 4px rgba(0,0,0,.3)"></span></div></div></div>`;
}
function openThemesModal() {
  if (typeof closeAllMenus === 'function') closeAllMenus();
  const m = blocModal('themesModal', 'Builder theme', 'Changes how the app looks while you build: toolbar, panels, menus and the workspace. Your planner and PDF keep their own colors (use Restyle for those).');
  const cur = currentUiTheme();
  m.querySelector('[data-m-body]').innerHTML = `
    <div class="space-y-3 max-w-2xl text-xs">
      <div class="grid grid-cols-2 md:grid-cols-4 gap-2">${UI_THEMES.map(t => `
        <button type="button" data-ui-theme-pick="${t.id}" onclick="applyUiTheme('${t.id}'); document.querySelectorAll('[data-ui-theme-pick]').forEach(b => b.classList.toggle('ring-2', b.dataset.uiThemePick === '${t.id}'))"
          class="theme-card text-left rounded-lg border border-slate-700 bg-slate-800/60 p-2 space-y-1.5 ring-sky-500 ${cur.id === t.id ? 'ring-2' : ''}">
          <div class="font-semibold text-slate-100">${t.name}</div>${_uiPreview(t)}</button>`).join('')}</div>
      <p class="text-[10px] text-slate-500">Saved on this device. It takes effect right away; tap another to compare.</p>
      <div class="flex justify-end"><button id="themesDoneBtn" onclick="closeBlocModal('themesModal')" class="px-3 py-1.5 rounded-md bg-sky-600 hover:bg-sky-500 text-white font-semibold">Done</button></div>
    </div>`;
  showBlocModal(m);
}
applyUiTheme(currentUiTheme().id, false);   // restore the saved look as early as possible

/* ============================================ Dashboard: one file, many notebooks */
async function _dashSources() {
  let list = [];
  try { list = await dbAll('projects'); } catch (_) {}
  list.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  return list.filter(p => p && p.data && Array.isArray(p.data.pages) && p.data.pages.length);
}
/** Rough export size: vector pages are tiny (~3 KB measured on a 432-page planner); photos dominate. */
function estimateExportBytes(pageCount, assetRefs) {
  let img = 0;
  (assetRefs || []).forEach(ref => { const s = resolveImage(ref); if (s) img += Math.round(s.length * 0.75 * 1.1); });
  return 350000 + pageCount * 3000 + img;
}
function _fmtMB(b) { return (b / 1048576).toFixed(b < 10485760 ? 1 : 0) + ' MB'; }
function _assetRefsOfPages(pages) {
  const s = new Set();
  pages.forEach(p => { if (p.bgImage) s.add(p.bgImage); (p.widgets || []).forEach(w => { if (w.bgImage) s.add(w.bgImage); }); });
  return [...s];
}
function _sizeVerdict(b) {
  const mb = b / 1048576;
  if (mb < 20) return ['Light — opens instantly', 'text-emerald-300'];
  if (mb < 50) return ['Fine — under the ~50 MB feel limit', 'text-sky-300'];
  return ['Heavy — GoodNotes and reMarkable may lag. Photo backgrounds are usually the cause.', 'text-rose-300'];
}
async function openDashboardModal() {
  if (typeof closeAllMenus === 'function') closeAllMenus();
  const m = blocModal('dashboardModal', 'Make a dashboard PDF', 'Put several planners and notebooks in ONE file, with a home page of covers. Tap a cover to jump in; every page gets a ⌂ Dashboard link back. Links inside one file work on GoodNotes, reMarkable, Supernote and Acrobat.');
  m.querySelector('[data-m-body]').innerHTML = '<p class="text-slate-400 text-xs">Loading your projects…</p>';
  showBlocModal(m);
  if (typeof shelfSaveCurrent === 'function') { try { await shelfSaveCurrent(true); } catch (_) {} }
  const projects = await _dashSources();
  window.__dashProjects = projects;
  const body = m.querySelector('[data-m-body]');
  if (!projects.length) { body.innerHTML = '<p class="text-slate-300 text-xs">No planners in My Projects yet. Build or open a few planners first; each one you work on is kept there.</p>'; return; }
  body.innerHTML = `
    <div class="space-y-3 max-w-3xl text-xs" oninput="_dashUpdate()" onchange="_dashUpdate()">
      <div class="text-slate-300 font-medium">1. Pick the notebooks, in order (top = first tile)</div>
      <div id="dashList" class="grid grid-cols-2 md:grid-cols-4 gap-2 max-h-72 overflow-auto pr-1">${projects.map((p, i) => `
        <label class="dash-card cursor-pointer rounded-lg border border-slate-700 bg-slate-800/60 p-2 flex flex-col gap-1">
          <div class="flex items-center gap-1.5"><input type="checkbox" class="dash-pick accent-sky-500" value="${p.id}" ${i < 6 ? 'checked' : ''} /><span class="font-semibold text-slate-100 truncate">${escapeHtml(p.title || 'Planner')}</span></div>
          <div class="h-24 bg-slate-950/40 rounded flex items-center justify-center overflow-hidden">${p.thumb ? `<img src="${p.thumb}" alt="" class="h-full w-auto bg-white rounded-sm" />` : '<span class="text-slate-500 text-[10px]">No cover yet</span>'}</div>
          <span class="text-[10px] text-slate-400">${p.pageCount || p.data.pages.length} pages</span></label>`).join('')}</div>
      <div class="grid grid-cols-2 gap-3">
        <label class="text-slate-300">2. Home page title<input id="dashTitle" type="text" value="My Day — Home" class="mt-1 w-full bg-slate-800 border border-slate-700 rounded px-2 py-1 text-slate-100" /></label>
        <label class="text-slate-300">Tile layout
          <select id="dashLayout" class="mt-1 w-full bg-slate-800 border border-slate-700 rounded px-2 py-1 text-slate-100"><option value="2x3">2 × 3 covers</option><option value="3x3">3 × 3 covers</option><option value="list">List</option></select></label>
        <label class="text-slate-300">Extra blank note pages behind each notebook
          <select id="dashBlanks" class="mt-1 w-full bg-slate-800 border border-slate-700 rounded px-2 py-1 text-slate-100"><option value="0">None</option><option value="25">25</option><option value="50" selected>50</option><option value="100">100</option></select></label>
        <label class="flex items-center gap-2 text-slate-300 cursor-pointer mt-5"><input id="dashBackLinks" type="checkbox" checked class="accent-sky-500" /> Add a ⌂ Dashboard link to every page</label>
      </div>
      <div id="dashSummary" class="rounded-lg border border-slate-700 bg-slate-900/60 p-2.5"></div>
      <p class="text-[10px] text-slate-500">This makes a new planner (your current one stays in My Projects). Export it as usual to get the single PDF.</p>
      <div class="flex justify-end gap-2"><button onclick="closeBlocModal('dashboardModal')" class="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700">Cancel</button>
        <button id="dashBuildBtn" onclick="buildDashboardFromModal()" class="px-3 py-1.5 rounded-md bg-sky-600 hover:bg-sky-500 text-white font-semibold">Build the dashboard</button></div>
    </div>`;
  _dashUpdate();
}
function _dashPicked() {
  const ids = [...document.querySelectorAll('.dash-pick:checked')].map(i => i.value);
  return ids.map(id => (window.__dashProjects || []).find(p => p.id === id)).filter(Boolean);
}
function _dashUpdate() {
  const out = document.getElementById('dashSummary'); if (!out) return;
  const picked = _dashPicked();
  const blanks = Number(document.getElementById('dashBlanks').value) || 0;
  const pages = 1 + picked.reduce((n, p) => n + p.data.pages.length + blanks, 0);
  const refs = new Set();
  picked.forEach(p => { loadImageAssets(p.data.assets); _assetRefsOfPages(p.data.pages).forEach(r => refs.add(r)); });
  const bytes = estimateExportBytes(pages, [...refs]);
  const [verdict, cls] = _sizeVerdict(bytes);
  out.innerHTML = `<div class="flex flex-wrap items-baseline gap-x-4 gap-y-1"><span class="text-slate-100 font-semibold">${picked.length} notebook${picked.length === 1 ? '' : 's'} · ${pages} pages</span>
    <span class="text-slate-100">about <b>${_fmtMB(bytes)}</b></span><span class="${cls}">${verdict}</span></div>
    <div class="mt-1.5 flex h-2 rounded overflow-hidden bg-slate-800">${picked.map((p, i) => `<div title="${escapeHtml(p.title || '')}" style="flex:${p.data.pages.length + blanks};background:hsl(${(i * 57) % 360} 60% 55%)"></div>`).join('')}</div>`;
  const b = document.getElementById('dashBuildBtn'); if (b) b.disabled = picked.length === 0;
}
function _dashLinkWidget(dashId) {
  return createWidgetObject('navtab', { title: '⌂ Dashboard', targetPageId: dashId, align: 'center', x: 12, y: appState.height - 40, width: 118, height: 28, fontSize: 11, bgColor: '#0f172a', textColor: '#ffffff', cornerRadius: 8, dashLink: true });
}
function _blankNotePage(title, section, dashId) {
  return { id: uid('page'), name: title, section, dateISO: '', bgColor: '#ffffff', bgImage: '', widgets: [
    createWidgetObject('notes', { title: 'NOTES', pattern: 'dot', x: 36, y: 36, width: appState.width - 72, height: appState.height - 96 })
  ] };
}
async function buildDashboard(picked, opts) {
  const dashId = uid('page');
  const sections = [];
  const all = [];
  for (const proj of picked) {
    const d = proj.data;
    loadImageAssets(d.assets);
    let pages = fitPagesFrom(remapPagesForInsert(d.pages, true), d.width, d.height);
    internPageImages(pages);
    // Each notebook's own "Home" buttons go to ITS home page, not to the dashboard
    const ownHome = (pages.find(p => /^index$/i.test(p.section || '')) || pages[0]).id;
    pages.forEach(p => (p.widgets || []).forEach(w => { ['targetPageId', 'headerTargetPageId'].forEach(k => { if (w[k] === 'NAV_HOME') w[k] = ownHome; }); }));
    const title = proj.title || 'Notebook';
    for (let i = 0; i < (opts.blanks || 0); i++) pages.push(_blankNotePage(`${title} — Notes ${i + 1}`, title.slice(0, 24), dashId));
    if (opts.backLinks) pages.forEach(p => { p.widgets = (p.widgets || []).filter(w => !w.dashLink); p.widgets.push(_dashLinkWidget(dashId)); });
    sections.push({ title, first: pages[0].id, count: pages.length, thumb: proj.thumb || '' });
    all.push(...pages);
  }
  // Home page, made last so every tile knows its page
  const W = appState.width, H = appState.height, M = 36;
  const widgets = [
    createWidgetObject('navtab', { title: (opts.title || 'My Day — Home').toUpperCase(), subtitle: `${all.length + 1} pages · ${sections.length} notebook${sections.length === 1 ? '' : 's'} in this file · tap a cover to open it`, x: M, y: M, width: W - 2 * M, height: 64, fontSize: 18, bgColor: '#0f172a', textColor: '#ffffff', align: 'left', cornerRadius: 10 })
  ];
  const top = M + 64 + 24;
  if (opts.layout === 'list') {
    const rowH = Math.min(96, Math.floor((H - top - M) / Math.max(1, sections.length)) - 10);
    sections.forEach((s, i) => {
      const y = top + i * (rowH + 10);
      widgets.push(createWidgetObject('image', { bgImage: s.thumb ? internImage(s.thumb) : '', shape: 'card', x: M, y, width: Math.round(rowH * 0.75), height: rowH, targetPageId: s.first, borderWidth: 1, borderColor: '#cbd5e1', title: s.title }));
      widgets.push(createWidgetObject('navtab', { title: s.title, subtitle: `${s.count} pages`, x: M + Math.round(rowH * 0.75) + 14, y: y + rowH / 2 - 26, width: W - 2 * M - Math.round(rowH * 0.75) - 14, height: 52, fontSize: 15, bgColor: '#334155', textColor: '#ffffff', align: 'left', targetPageId: s.first }));
    });
  } else {
    const cols = opts.layout === '3x3' ? 3 : 2, rows = opts.layout === '3x3' ? 3 : 3;
    const gap = 18, labelH = 40;
    const cellW = Math.floor((W - 2 * M - gap * (cols - 1)) / cols);
    const cellH = Math.floor((H - top - M - gap * (rows - 1)) / rows);
    sections.slice(0, cols * rows).forEach((s, i) => {
      const cx = M + (i % cols) * (cellW + gap), cy = top + Math.floor(i / cols) * (cellH + gap);
      const imgH = cellH - labelH - 6, imgW = Math.min(cellW, Math.round(imgH * (W / H)));
      widgets.push(createWidgetObject('image', { bgImage: s.thumb ? internImage(s.thumb) : '', shape: 'card', x: cx + Math.round((cellW - imgW) / 2), y: cy, width: imgW, height: imgH, targetPageId: s.first, borderWidth: 1, borderColor: '#cbd5e1', depth: 'raised', shadowOffset: 3, shadowBlur: 8, title: s.title }));
      widgets.push(createWidgetObject('navtab', { title: s.title, subtitle: `${s.count} pages`, x: cx, y: cy + imgH + 6, width: cellW, height: labelH, fontSize: 13, bgColor: '#334155', textColor: '#ffffff', align: 'center', targetPageId: s.first }));
    });
    if (sections.length > cols * rows) showToast(`The home page shows ${cols * rows} covers; pick “List” for more`);
  }
  const dash = { id: dashId, name: 'Dashboard', section: 'Dashboard', dateISO: '', bgColor: '#f8fafc', bgImage: '', widgets };
  return [dash, ...all];
}
async function buildDashboardFromModal() {
  const picked = _dashPicked(); if (!picked.length) return;
  const opts = {
    title: document.getElementById('dashTitle').value.trim() || 'My Day — Home',
    layout: document.getElementById('dashLayout').value,
    blanks: Number(document.getElementById('dashBlanks').value) || 0,
    backLinks: document.getElementById('dashBackLinks').checked
  };
  const btn = document.getElementById('dashBuildBtn'); if (btn) { btn.disabled = true; btn.textContent = 'Building…'; }
  const pages = await buildDashboard(picked, opts);
  closeBlocModal('dashboardModal');
  if (!(await confirmReplaceWork('Building the dashboard'))) return;
  if (appState.pages.length) pushUndoSnapshot();
  replacePlannerWith(opts.title, pages);
  showToast(`Dashboard ready: ${pages.length} pages. Export makes the single PDF.`);
}

/* ---------------------------------------- size line in the export dialog */
(function wrapExportModal() {
  const orig = window.openExportModal; if (typeof orig !== 'function') return;
  window.openExportModal = function (title, desc, url, filename) {
    const b = window._lastPdfBytes;
    if (b && b.length) {
      const [verdict] = _sizeVerdict(b.length);
      desc = `${desc} File size: ${_fmtMB(b.length)} (${verdict.split(' — ')[0].toLowerCase()}).`;
    }
    return orig.call(this, title, desc, url, filename);
  };
  const origExport = window.exportHyperlinkedPdf;
  if (typeof origExport === 'function') {
    window.exportHyperlinkedPdf = async function () {
      const est = estimateExportBytes(appState.pages.length, _assetRefsOfPages(appState.pages));
      if (est > 50 * 1048576 && typeof appDialog === 'function') {
        const v = await appDialog({ title: 'This PDF will be heavy', message: `About ${_fmtMB(est)}, mostly photo backgrounds. GoodNotes and reMarkable can lag above about 50 MB. Turning on Grayscale for image boxes, or using fewer photo pages, makes it lighter.`, buttons: [{ label: 'Cancel', value: 'cancel', cancel: true }, { label: 'Export anyway', value: 'go', primary: true }] });
        if (v !== 'go') return;
      }
      return origExport.apply(this, arguments);
    };
  }
})();

/* =========================================================== wiring */
(function wireIdeas() {
  // box contents for the new types
  const origInner = window.renderWidgetInnerHTML;
  window.renderWidgetInnerHTML = function (w, hostPage) { return isIdeaShapeType(w) ? renderIdeaWidgetHTML(w, hostPage) : origInner.apply(this, arguments); };
  // defaults for the new types
  const origCreate = window.createWidgetObject;
  window.createWidgetObject = function (type, overrides = {}) {
    if (type === 'image') return origCreate('sticker', { bgColor: 'transparent', borderColor: '#cbd5e1', borderWidth: 0, cornerRadius: 0, shape: 'rect', imageFit: 'fill', ...overrides, type: 'image', symbolId: undefined });
    if (type === 'shape') return origCreate('sticker', { bgColor: 'transparent', borderColor: '#0f172a', borderWidth: 0, cornerRadius: 0, shape: 'star', shapeFill: '#0f172a', ...overrides, type: 'shape', symbolId: undefined });
    return origCreate.apply(this, arguments);
  };
  // inspector: border + shape + layer controls in front of the existing extras
  // A box whose border color is "transparent" (headings, buttons) showed a color swatch but never drew a border:
  // choosing a style or thickness now gives it the swatch's color (and a 1 pt width if it had none).
  const origUpdB = window.updateWidgetProp;
  window.updateWidgetProp = function (key, val) {
    const w = getSelectedWidget();
    if (w && (key === 'borderStyle' || key === 'borderWidth')) {
      const visible = key === 'borderStyle' ? val !== 'none' : Number(val) > 0;
      if (visible && (!w.borderColor || w.borderColor === 'transparent')) w.borderColor = '#CBD5E1';
      if (key === 'borderStyle' && val !== 'none' && !(Number(w.borderWidth) > 0)) w.borderWidth = 1;
      if (key === 'borderWidth' && !w.borderStyle) w.borderStyle = 'solid';
    }
    return origUpdB.apply(this, arguments);
  };
  const origFeat = window.renderFeatureControls;
  window.renderFeatureControls = function (w) {
    let extra = typeof origFeat === 'function' ? origFeat(isIdeaShapeType(w) ? { ...w, type: 'sticker' } : w) : '';   // as a symbol: no heading-font box
    if (isIdeaShapeType(w)) extra = extra.replace('Only boxes with the same symbol', w.type === 'image' ? 'Only boxes with the same picture' : 'Only boxes with the same shape');
    return renderIdeaShapeControls(w) + renderBorderControls(w) + renderLayerControls(w) + extra;
  };
  // Apply format to all matching also copies the new border, depth, shadow and image/shape settings
  if (typeof FORMAT_KEYS !== 'undefined' && Array.isArray(FORMAT_KEYS)) {
    ['borderStyle', 'depth', 'shadowOn', 'shadowOffset', 'shadowBlur', 'shape', 'imageFit', 'imageGray', 'shapeFill', 'bgImageOpacity'].forEach(k => { if (!FORMAT_KEYS.includes(k)) FORMAT_KEYS.push(k); });
  }
  // "same" for image boxes = same picture; for shape boxes = same shape (their titles are just file names / labels)
  const origMatches = window._matches;
  if (typeof origMatches === 'function') window._matches = function (src, w, sameTitle) {
    if (sameTitle && isIdeaShapeType(src)) return w !== src && w.type === src.type && (src.type === 'image' ? w.bgImage === src.bgImage : (w.shape || '') === (src.shape || ''));
    return origMatches.apply(this, arguments);
  };
  // menus + Add panel
  const go = () => {
    const tools = document.getElementById('toolsMenu');
    const item = (id, fn, color, title, sub) => `<button id="${id}" onclick="closeAllMenus(); ${fn}()" class="w-full text-left px-2.5 py-2 rounded-md hover:bg-slate-800 text-slate-100 flex flex-col"><span class="font-semibold ${color}">${title}</span><span class="text-[11px] text-slate-400">${sub}</span></button>`;
    const html = item('menuThemesBtn', 'openThemesModal', 'text-fuchsia-300', 'Builder theme', 'Change how the app looks (not your planner)')
      + item('menuDashboardBtn', 'openDashboardModal', 'text-cyan-300', 'Make a dashboard PDF', 'Several planners in one file, with a home page of covers');
    if (tools && !document.getElementById('menuThemesBtn')) tools.insertAdjacentHTML('beforeend', html);
    const iosTools = document.getElementById('newMenuTools');
    if (iosTools && !iosTools.querySelector('[data-idea]')) iosTools.insertAdjacentHTML('beforeend', html.replace(/id="menu/g, 'data-idea="1" id="iosMenu'));
    const tab = document.getElementById('tab-widgets');
    if (tab && !document.getElementById('ideaImagesShapes')) {
      const box = document.createElement('div');
      box.id = 'ideaImagesShapes';
      box.className = 'pt-3 mt-1 border-t border-slate-800 space-y-2';
      box.innerHTML = `<div class="text-[11px] font-semibold uppercase tracking-wider text-slate-400 px-1">Images & shapes</div>
        <button id="addImageBoxBtn" onclick="addImageBox()" class="w-full text-left p-2.5 rounded-lg bg-slate-800/70 hover:bg-slate-800 border border-slate-700/70 hover:border-sky-500/50 text-slate-100">
          <span class="font-semibold">Upload an image</span><span class="block text-[11px] text-slate-400">Logo, photo or drawing. Resize it, crop it to a shape, or send it behind your boxes</span></button>
        <div class="grid grid-cols-4 gap-1.5">${READY_SHAPES.map(([id, label]) => `<button data-add-shape="${id}" onclick="addReadyShape('${id}')" title="${label}" class="flex flex-col items-center gap-0.5 p-1.5 rounded-md bg-slate-800/70 hover:bg-slate-800 border border-slate-700/70"><svg width="30" height="22" viewBox="0 0 30 22"><path d="${ideaShapePath(id, 30, 22)}" fill="#94a3b8"/></svg><span class="text-[9px] text-slate-300 leading-tight text-center">${label}</span></button>`).join('')}</div>`;
      const packs = document.getElementById('widgetPacks');
      if (packs) tab.insertBefore(box, packs); else tab.appendChild(box);
    }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(go, 0)); else setTimeout(go, 0);
})();
