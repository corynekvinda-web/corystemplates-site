// BLOC Planner 1.0.4: simple color picker.
// Every color box in the app (<input type="color">) opens this picker instead of the system Colors window:
//   - a palette of ready-made colors (tap one),
//   - three plain sliders to reach any color: Color (hue), Strength (gray to vivid), Light (dark to light),
//   - "My colors": tap Save to keep the current color as a favorite; favorites stay for every planner.
//   - tablet-aware (tablet-colors.js): on an e-ink tablet the tablet's colors come first, other colors sit under
//     "More colors" with a warning and an "On tablet" preview, and "Only show colors my tablet can show" hides the rest.
// It sets the color box exactly as the system picker did (focus, then input events while choosing, change on close),
// so undo, the hex field beside the box and every existing handler keep working unchanged.
(() => {
  const FAV_KEY = 'bloc.favoriteColors.v1';
  const MAX_FAVS = 20;
  const PALETTE = [
    ['#FFFFFF', '#F1F5F9', '#E2E8F0', '#CBD5E1', '#94A3B8', '#64748B', '#475569', '#334155', '#1E293B', '#000000'],
    ['#FEE2E2', '#FFEDD5', '#FEF9C3', '#DCFCE7', '#CCFBF1', '#DBEAFE', '#E0E7FF', '#FDF4FF', '#FCE7F3', '#F5F0E6'],
    ['#F87171', '#FB923C', '#FACC15', '#4ADE80', '#2DD4BF', '#60A5FA', '#818CF8', '#E879F9', '#F472B6', '#D6B98C'],
    ['#DC2626', '#EA580C', '#CA8A04', '#16A34A', '#0F766E', '#2563EB', '#4F46E5', '#A21CAF', '#DB2777', '#A16207'],
    ['#7F1D1D', '#7C2D12', '#713F12', '#14532D', '#134E4A', '#1E3A8A', '#312E81', '#701A75', '#831843', '#0F172A']];

  // ---- color math (HSL, h 0-360, s/l 0-100) ----
  const norm = (v) => { let c = String(v || '').trim().replace(/^#/, ''); if (/^[0-9a-f]{3}$/i.test(c)) c = c.split('').map(x => x + x).join(''); return /^[0-9a-f]{6}$/i.test(c) ? '#' + c.toUpperCase() : null; };
  const hexToHsl = (hex) => {
    const n = parseInt(norm(hex).slice(1), 16), r = (n >> 16 & 255) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
    let h = 0, s = 0;
    if (d) { s = d / (1 - Math.abs(2 * l - 1)); h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h = (h * 60 + 360) % 360; }
    return { h: Math.round(h), s: Math.round(s * 100), l: Math.round(l * 100) };
  };
  const hslToHex = (h, s, l) => {
    s /= 100; l /= 100; const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
    const f = n => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))));
    return '#' + [f(0), f(8), f(4)].map(x => x.toString(16).padStart(2, '0')).join('').toUpperCase();
  };

  // ---- favorites ----
  const loadFavs = () => { try { const a = JSON.parse(localStorage.getItem(FAV_KEY) || '[]'); return Array.isArray(a) ? a.map(norm).filter(Boolean).slice(0, MAX_FAVS) : []; } catch (_) { return []; } };
  const saveFavs = (a) => { try { localStorage.setItem(FAV_KEY, JSON.stringify(a.slice(0, MAX_FAVS))); } catch (_) {} };

  const css = document.createElement('style');
  css.textContent = `
  #blocColorPicker{position:fixed;z-index:2147483000;width:344px;max-width:calc(100vw - 16px);max-height:calc(100vh - 16px);overflow-y:auto;background:#f8fafc;color:#0f172a;border-radius:14px;
    box-shadow:0 18px 50px rgba(0,0,0,.45),0 0 0 1px rgba(15,23,42,.18);font:600 13px/1.2 Inter,system-ui,sans-serif;user-select:none;-webkit-user-select:none;
    opacity:0;transform:scale(.96);transform-origin:top left;transition:opacity .15s,transform .15s}
  #blocColorPicker.show{opacity:1;transform:scale(1)}
  #blocColorPicker .bcpHead{display:flex;align-items:center;justify-content:space-between;padding:10px 12px;border-bottom:1px solid #e2e8f0;font-size:14px}
  #blocColorPicker .bcpX{width:30px;height:30px;border-radius:8px;border:0;background:transparent;color:#475569;font-size:20px;line-height:1;cursor:pointer}
  #blocColorPicker .bcpX:hover{background:#e2e8f0}
  #blocColorPicker .bcpSec{padding:10px 12px 0}
  #blocColorPicker .bcpLbl{display:flex;align-items:center;justify-content:space-between;font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:#64748b;margin-bottom:7px}
  #blocColorPicker .bcpLbl button{font:600 11px Inter,system-ui,sans-serif;letter-spacing:0;text-transform:none;color:#0369a1;background:none;border:0;cursor:pointer;padding:2px 4px}
  #blocColorPicker .bcpGrid{display:grid;grid-template-columns:repeat(10,1fr);gap:6px}
  #blocColorPicker .bcpSw{position:relative;aspect-ratio:1;border-radius:7px;box-shadow:inset 0 0 0 1px rgba(15,23,42,.16);cursor:pointer;border:0;padding:0}
  #blocColorPicker .bcpSw.on{box-shadow:0 0 0 2px #f8fafc,0 0 0 4px #0284c7}
  #blocColorPicker .bcpSw .bcpDel{position:absolute;top:-6px;right:-6px;width:16px;height:16px;border-radius:50%;background:#e11d48;color:#fff;font-size:11px;line-height:16px;text-align:center;display:none}
  #blocColorPicker.editing .bcpFavs .bcpSw .bcpDel{display:block}
  #blocColorPicker .bcpEmpty{grid-column:1/-1;font-weight:500;font-size:12px;color:#64748b;padding:4px 0}
  #blocColorPicker .bcpSave{aspect-ratio:1;border-radius:7px;border:1.5px dashed #94a3b8;background:#fff;color:#334155;font-size:18px;line-height:1;cursor:pointer;padding:0}
  #blocColorPicker .bcpRow{display:grid;grid-template-columns:62px 1fr;align-items:center;gap:8px;margin-bottom:9px;font-size:12px;color:#334155}
  #blocColorPicker input[type=range]{-webkit-appearance:none;appearance:none;width:100%;height:18px;border-radius:9px;margin:0;box-shadow:inset 0 0 0 1px rgba(15,23,42,.15);cursor:pointer}
  #blocColorPicker input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:24px;height:24px;border-radius:50%;background:transparent;border:3px solid #fff;box-shadow:0 0 0 1px rgba(15,23,42,.45),0 2px 5px rgba(0,0,0,.35)}
  #blocColorPicker .bcpFoot{display:flex;align-items:center;gap:10px;padding:4px 12px 12px}
  #blocColorPicker .bcpChip{flex:1;display:flex;align-items:center;gap:8px;font-size:12px;color:#334155;background:none;border:0;padding:0;text-align:left;cursor:pointer}
  #blocColorPicker .bcpChip b{width:40px;height:28px;border-radius:7px;box-shadow:inset 0 0 0 1px rgba(15,23,42,.2);display:block;flex:0 0 auto}
  #blocColorPicker .bcpTab{font-weight:500;text-transform:none;letter-spacing:0;color:#64748b;font-size:11px;margin:-3px 0 7px}
  #blocColorPicker .bcpOnly{display:flex;align-items:center;gap:7px;font-size:12px;color:#334155;margin:9px 0 2px;cursor:pointer}
  #blocColorPicker .bcpOnly input{width:16px;height:16px;accent-color:#0284c7}
  #blocColorPicker details{margin-top:8px}
  #blocColorPicker summary{cursor:pointer;font-size:12px;color:#0369a1;list-style:none;padding:4px 0}
  #blocColorPicker summary::-webkit-details-marker{display:none}
  #blocColorPicker .bcpWarn{display:none;margin:0 12px 10px;padding:6px 9px;border-radius:7px;background:#fef3c7;color:#92400e;font-size:12px;font-weight:600}
  #blocColorPicker .bcpWarn.show{display:block}
  #blocColorPicker .bcpDone{min-height:36px;padding:0 18px;border-radius:9px;border:0;background:#0284c7;color:#fff;font:700 13px Inter,system-ui,sans-serif;cursor:pointer}
  `;
  document.head.appendChild(css);

  let box = null, input = null, startHex = null, hsl = null;
  const T = () => window.BlocTabletColors || null;
  // Stepped sliders for "Only show colors my tablet can show": every click is a color the screen really shows, and the
  // track is painted with exactly those colors (no dead zones, no jumps).
  //   black & white e-ink: Light only, 16 grays.  color e-ink: 12 hues x 3 strengths x 4 lightnesses, all in its good range.
  const HUES = 12, S_STEPS = [45, 65, 85], L_STEPS = [28, 38, 48, 58];
  const nearest = (arr, v) => arr.reduce((b, x, i) => Math.abs(x - v) < Math.abs(arr[b] - v) ? i : b, 0);
  let step = { h: 0, s: 1, l: 1, g: 8 };
  const grayHex = (g) => { const v = (g * 17).toString(16).padStart(2, '0').toUpperCase(); return '#' + v + v + v; };
  const stepColor = () => tabletKind() === 'gray-eink' ? grayHex(step.g) : hslToHex(step.h * 30, S_STEPS[step.s], L_STEPS[step.l]);
  function stepsFrom(hex) {
    const c = hexToHsl(hex);
    if (tabletKind() === 'gray-eink') { const n = parseInt(hex.slice(1), 16); step.g = Math.round((0.2126 * (n >> 16 & 255) + 0.7152 * (n >> 8 & 255) + 0.0722 * (n & 255)) / 17); }
    else { if (c.s >= 18) step.h = Math.round(c.h / 30) % HUES; step.s = nearest(S_STEPS, Math.max(45, c.s)); step.l = nearest(L_STEPS, c.l); }
  }
  // hard color bands lined up under the slider's thumb positions (the thumb is 24px wide)
  const bands = (colors) => { const n = colors.length, at = (x) => `calc(12px + (100% - 24px) * ${x.toFixed(4)})`;
    return 'linear-gradient(90deg,' + colors.map((c, i) => `${c} ${i === 0 ? '0%' : at((i - 0.5) / (n - 1))} ${i === n - 1 ? '100%' : at((i + 0.5) / (n - 1))}`).join(',') + ')'; };
  const tabletKind = () => (T() ? T().kind() : 'color');
  const strict = () => tabletKind() !== 'color' && T().onlyTablet();

  const fire = (type) => { if (input && input.isConnected) input.dispatchEvent(new Event(type, { bubbles: true })); };

  function apply(hex, fromSliders) {
    hex = norm(hex); if (!hex || !input) return;
    if (strict()) { hex = T().toSafe(hex); if (fromSliders !== 'steps') stepsFrom(hex); }
    if (!fromSliders) hsl = hexToHsl(hex);
    input.value = hex.toLowerCase();
    fire('input');
    paint(hex);
  }

  function paint(hex) {
    if (!box) return;
    const { h, s, l } = hsl;
    const q = (sel) => box.querySelector(sel) || { style: {} };
    q('[data-k="h"]').value = h; q('[data-k="s"]').value = s; q('[data-k="l"]').value = l;
    q('[data-k="h"]').style.background = 'linear-gradient(90deg,' + [0, 60, 120, 180, 240, 300, 360].map(x => `hsl(${x} 90% 50%)`).join(',') + ')';
    q('[data-k="s"]').style.background = `linear-gradient(90deg,hsl(${h} 0% ${l}%),hsl(${h} 100% ${l}%))`;
    q('[data-k="l"]').style.background = tabletKind() === 'gray-eink' && strict() ? 'linear-gradient(90deg,#000,#fff)' : `linear-gradient(90deg,#000,hsl(${h} ${s}% 50%),#fff)`;
    q('.bcpNow b').style.background = hex;
    if (strict()) {
      const sv = (k, v, colors) => { const e = box.querySelector(`[data-step="${k}"]`); if (e) { e.value = v; e.style.background = bands(colors); } };
      if (tabletKind() === 'gray-eink') sv('g', step.g, Array.from({ length: 16 }, (_, i) => grayHex(i)));
      else {
        sv('h', step.h, Array.from({ length: HUES }, (_, i) => hslToHex(i * 30, S_STEPS[step.s], L_STEPS[step.l])));
        sv('s', step.s, S_STEPS.map(x => hslToHex(step.h * 30, x, L_STEPS[step.l])));
        sv('l', step.l, L_STEPS.map(x => hslToHex(step.h * 30, S_STEPS[step.s], x)));
      }
    }
    if (tabletKind() !== 'color') {
      q('.bcpOnTab b').style.background = T().preview(hex);
      const warn = box.querySelector('.bcpWarn'); if (warn) { warn.textContent = T().warning(); warn.classList.toggle('show', !T().isSafe(hex)); }
    }
    box.querySelectorAll('.bcpSw[data-c]').forEach(e => e.classList.toggle('on', e.dataset.c === hex));
  }

  function favsHtml() {
    const favs = loadFavs().filter(c => !strict() || T().isSafe(c));
    return (favs.length ? favs.map(c => `<button type="button" class="bcpSw" data-c="${c}" data-fav="1" style="background:${c}" title="Use this color"><span class="bcpDel" title="Remove">×</span></button>`).join('')
      : '<div class="bcpEmpty">Find a color you like, then tap + to keep it here.</div>') +
      (favs.length < MAX_FAVS ? '<button type="button" class="bcpSave" title="Save the current color to My colors">+</button>' : '');
  }

  const grid = (list) => `<div class="bcpGrid">${list.map(c => `<button type="button" class="bcpSw" data-c="${c}" style="background:${c}" aria-label="${c}"></button>`).join('')}</div>`;
  const sliders = (grayOnly) => `
        ${grayOnly ? '' : '<label class="bcpRow">Color<input type="range" data-k="h" min="0" max="360" step="1"></label>'}
        ${grayOnly ? '' : '<label class="bcpRow">Strength<input type="range" data-k="s" min="0" max="100" step="1"></label>'}
        <label class="bcpRow">Light<input type="range" data-k="l" min="0" max="100" step="1"></label>`;
  const stepped = (k) => k === 'gray-eink'
    ? '<label class="bcpRow">Light<input type="range" data-step="g" min="0" max="15" step="1"></label>'
    : `<label class="bcpRow">Color<input type="range" data-step="h" min="0" max="${HUES - 1}" step="1"></label>
       <label class="bcpRow">Strength<input type="range" data-step="s" min="0" max="${S_STEPS.length - 1}" step="1"></label>
       <label class="bcpRow">Light<input type="range" data-step="l" min="0" max="${L_STEPS.length - 1}" step="1"></label>`;
  function build() {
    const k = tabletKind(), only = strict();
    let colors;
    if (k === 'color') {
      colors = `<div class="bcpSec"><div class="bcpLbl">Colors</div>${grid(PALETTE.flat())}</div>
      <div class="bcpSec"><div class="bcpLbl">Any color: slide to adjust</div>${sliders(false)}</div>`;
    } else {
      const t = T();
      colors = `<div class="bcpSec"><div class="bcpLbl">Shows well on ${t.deviceName()}</div><div class="bcpTab">${t.kindLabel(k)}</div>${grid(t.palette(k))}
        <label class="bcpOnly"><input type="checkbox" class="bcpOnlyBox" ${only ? 'checked' : ''}>Only show colors my tablet can show</label>
        ${only ? `<div class="bcpLbl" style="margin-top:10px">${k === 'gray-eink' ? 'Any of its 16 grays: slide to pick' : 'Any color it can show: slide to pick'}</div>${stepped(k)}`
          : `<details><summary>More colors (may not show well on this tablet) ▾</summary>${grid(PALETTE.flat())}<div class="bcpLbl" style="margin-top:10px">Any color: slide to adjust</div>${sliders(false)}</details>`}
      </div>`;
    }
    box.innerHTML = `
      <div class="bcpHead"><span>Choose a color</span><button type="button" class="bcpX" aria-label="Close">×</button></div>
      ${colors}
      <div class="bcpSec"><div class="bcpLbl">My colors<button type="button" class="bcpEdit">Edit</button></div><div class="bcpGrid bcpFavs">${favsHtml()}</div></div>
      <div class="bcpFoot" style="margin-top:12px">
        <button type="button" class="bcpChip bcpWas" title="Go back to this color"><b style="background:${startHex}"></b>Before</button>
        <div class="bcpChip bcpNow"><b></b>Now</div>
        ${k === 'color' ? '' : '<div class="bcpChip bcpOnTab" title="Roughly how it looks on the tablet"><b></b>On tablet</div>'}
        <button type="button" class="bcpDone">Done</button></div>
      <div class="bcpWarn"></div>`;
  }

  function close() {
    if (!box) return;
    const b = box, changed = input && norm(input.value) !== startHex;
    box = null; b.classList.remove('show'); setTimeout(() => b.remove(), 160);
    document.removeEventListener('pointerdown', outside, true); document.removeEventListener('keydown', onKey, true);
    if (changed) fire('change');
    input = null;
  }
  const outside = (e) => { if (box && !box.contains(e.target) && e.target !== input) close(); };
  const onKey = (e) => { if (e.key === 'Escape' && box) { e.preventDefault(); e.stopPropagation(); close(); } };

  function open(el) {
    close();
    input = el; startHex = norm(el.value) || '#000000'; hsl = hexToHsl(startHex); stepsFrom(startHex);
    fire('focus'); // the app resets its undo grouping on focus, as with the system picker
    box = document.createElement('div'); box.id = 'blocColorPicker';
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Choose a color');
    document.body.appendChild(box);
    build();

    // place it beside the color box, kept on screen
    const r = el.getBoundingClientRect(), W = box.offsetWidth, H = box.offsetHeight;
    let x = r.left, y = r.bottom + 8;
    if (x + W > innerWidth - 8) x = Math.max(8, r.right - W);
    if (x + W > innerWidth - 8) x = innerWidth - W - 8;
    if (y + H > innerHeight - 8) y = r.top - H - 8;
    if (y < 8) y = Math.max(8, (innerHeight - H) / 2);
    box.style.left = x + 'px'; box.style.top = y + 'px';

    box.addEventListener('click', (e) => {
      const t = e.target;
      if (t.closest('.bcpX') || t.closest('.bcpDone')) return close();
      if (t.closest('.bcpWas')) return apply(startHex);
      if (t.closest('.bcpEdit')) { box.classList.toggle('editing'); t.textContent = box.classList.contains('editing') ? 'Finished' : 'Edit'; return; }
      if (t.closest('.bcpSave')) {
        const c = norm(input.value); const favs = loadFavs().filter(x => x !== c); favs.unshift(c); saveFavs(favs);
        box.querySelector('.bcpFavs').innerHTML = favsHtml(); paint(c);
        if (typeof showToast === 'function') showToast('Saved to My colors');
        return;
      }
      const sw = t.closest('.bcpSw'); if (!sw) return;
      if (sw.dataset.fav && (t.closest('.bcpDel') || box.classList.contains('editing'))) {
        saveFavs(loadFavs().filter(x => x !== sw.dataset.c)); box.querySelector('.bcpFavs').innerHTML = favsHtml(); paint(norm(input.value)); return;
      }
      apply(sw.dataset.c);
    });
    box.addEventListener('input', (e) => {
      const st = e.target.dataset && e.target.dataset.step;
      if (st) { step[st] = Number(e.target.value); apply(stepColor(), 'steps'); return; }
      const k = e.target.dataset && e.target.dataset.k; if (!k) return;
      hsl[k] = Number(e.target.value);
      if (tabletKind() === 'gray-eink' && strict()) hsl.s = 0;
      apply(hslToHex(hsl.h, hsl.s, hsl.l), true);
    });
    box.addEventListener('change', (e) => {
      if (!e.target.classList || !e.target.classList.contains('bcpOnlyBox')) return;
      T().setOnlyTablet(e.target.checked);
      const top = box.style.top; build(); box.style.top = top;
      if (e.target.checked) apply(input.value); else paint(norm(input.value));
    });

    paint(startHex);
    requestAnimationFrame(() => box && box.classList.add('show'));
    setTimeout(() => { document.addEventListener('pointerdown', outside, true); document.addEventListener('keydown', onKey, true); }, 0);
  }

  // Every color box, including ones drawn later (Properties, Restyle, Build a Planner, section tabs).
  document.addEventListener('click', (e) => {
    const el = e.target && e.target.closest && e.target.closest('input[type="color"]');
    if (!el || el.disabled || el.closest('#blocColorPicker')) return;
    e.preventDefault();
    if (box && input === el) return close();
    open(el);
  }, true);

  window.BlocColorPicker = { open, close, loadFavorites: loadFavs, hexToHsl, hslToHex };
})();
