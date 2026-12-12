// Code injected into the pages under test. Both functions are serialised with toString(), so they must stay
// self-contained (no closures over module scope).

/* eslint-disable */
function prelude(cfg) {
  if (window.__og) return;
  const og = (window.__og = { frames: 0, errors: [], csp: [], ctx: [], lt: [], cls: 0, paint: {} });
  // determinism: seeded Math.random
  let s = (cfg.seed | 0) || 0x9e3779b9;
  Math.random = function () { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; };
  try {
    const gc = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (t, ...a) { const r = gc.call(this, t, ...a); og.ctx.push([String(t), !!r]); return r; };
  } catch (e) {}
  addEventListener('error', (e) => {
    if (e.target && e.target !== window) og.errors.push('resource: ' + (e.target.tagName || '') + ' ' + (e.target.src || e.target.href || ''));
    else og.errors.push(String(e.message) + ' @' + (e.filename || '') + ':' + (e.lineno || 0));
  }, true);
  addEventListener('unhandledrejection', (e) => og.errors.push('unhandled rejection: ' + String((e.reason && e.reason.message) || e.reason)));
  addEventListener('securitypolicyviolation', (e) => og.csp.push(e.violatedDirective + ' ← ' + (e.blockedURI || 'inline')));
  addEventListener('webglcontextcreationerror', (e) => og.errors.push('webgl: ' + (e.statusMessage || 'context creation failed')), true);
  const tick = () => { og.frames++; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  const po = (type, fn) => { try { new PerformanceObserver((l) => fn(l.getEntries())).observe({ type, buffered: true }); } catch (e) {} };
  po('longtask', (a) => a.forEach((e) => og.lt.push(Math.round(e.duration))));
  po('layout-shift', (a) => a.forEach((e) => { if (!e.hadRecentInput) og.cls += e.value; }));
  po('paint', (a) => a.forEach((e) => { og.paint[e.name] = Math.round(e.startTime); }));
  po('largest-contentful-paint', (a) => { og.lcp = Math.round(a[a.length - 1].startTime); });
  const sheets = [];
  if (!cfg.keepAnim) { try { const sh = new CSSStyleSheet(); sh.replaceSync('*,*::before,*::after{animation-duration:0s!important;animation-delay:0s!important;animation-iteration-count:1!important;transition:none!important;caret-color:transparent!important;scroll-behavior:auto!important}'); sheets.push(sh); } catch (e) {} }
  if (cfg.mask && cfg.mask.length) { try { const sh = new CSSStyleSheet(); sh.replaceSync(cfg.mask.join(',') + '{visibility:hidden!important}'); sheets.push(sh); } catch (e) {} }
  if (sheets.length) { try { document.adoptedStyleSheets = sheets; } catch (e) {} }
  if (cfg.noStorage) {
    for (const n of ['localStorage', 'sessionStorage']) { try { Object.defineProperty(window, n, { configurable: true, get() { throw new DOMException('Storage denied', 'SecurityError'); } }); } catch (e) {} }
    try { Object.defineProperty(document, 'cookie', { configurable: true, get() { return ''; }, set() {} }); } catch (e) {}
  }
}

function collect(cfg) {
  const og = window.__og || {}; const de = document.documentElement; const vw = cfg.vw || de.clientWidth || innerWidth, vh = innerHeight; // mobile emulation can stretch innerWidth to the content width
  const SKIP = new Set(['SCRIPT', 'STYLE', 'LINK', 'META', 'NOSCRIPT', 'BR', 'TEMPLATE', 'HEAD', 'TITLE', 'AREA', 'BASE']);
  const all = document.body ? [...document.body.querySelectorAll('*')].filter((e) => !SKIP.has(e.tagName)) : [];
  const memo = new Map();
  const keyOf = (e) => {
    if (e === document.body) return 'body';
    let k = memo.get(e); if (k) return k;
    const p = e.parentElement; const pk = p ? keyOf(p) : '';
    if (e.id && !/\d{3,}/.test(e.id)) k = pk + '>#' + e.id;
    else { let i = 1, s = e; while ((s = s.previousElementSibling)) if (s.tagName === e.tagName) i++; k = pk + '>' + e.tagName.toLowerCase() + ':' + i; }
    memo.set(e, k); return k;
  };
  const sel = (e) => { let s = e.tagName.toLowerCase(); if (e.id) s += '#' + e.id; else if (e.classList && e.classList.length) s += '.' + [...e.classList].slice(0, 2).join('.'); return s.slice(0, 70); };
  const R = new Map(); const sx = scrollX, sy = scrollY;
  for (const e of all) {
    const r = e.getBoundingClientRect(); if (r.width <= 0 || r.height <= 0) continue;
    const cs = getComputedStyle(e); if (cs.visibility === 'hidden' || cs.display === 'none') continue;
    R.set(e, { x: r.left + sx, y: r.top + sy, w: r.width, h: r.height, r: r.right, cs });
  }
  const els = [...R.keys()];
  const geometry = els.filter((e) => { const g = R.get(e); return g.w * g.h >= 100; }).slice(0, 600)
    .map((e) => { const g = R.get(e); return [keyOf(e), Math.round(g.x), Math.round(g.y), Math.round(g.w), Math.round(g.h)]; });
  const docW = Math.max(de.scrollWidth, document.body ? document.body.scrollWidth : 0);
  const overflowX = docW > vw + 1;
  const culprits = [];
  if (overflowX) for (const e of els) { const g = R.get(e); const p = e.parentElement; const pg = p && R.get(p); if (g.r > vw + 1 && (!pg || pg.r <= vw + 1)) { culprits.push(sel(e) + ' → ' + Math.round(g.r) + 'px'); if (culprits.length >= 8) break; } }
  const truncated = [];
  for (const e of els) {
    if (truncated.length >= 12) break; const cs = R.get(e).cs;
    if (!e.textContent || !e.textContent.trim()) continue;
    const clipX = (cs.overflowX === 'hidden' || cs.overflowX === 'clip') && e.scrollWidth > e.clientWidth + 1 && cs.textOverflow !== 'ellipsis';
    const clipY = (cs.overflowY === 'hidden' || cs.overflowY === 'clip') && e.scrollHeight > e.clientHeight + 2 && e.children.length === 0 && !/^(IMG|SVG|CANVAS|VIDEO)$/i.test(e.tagName);
    if (clipX || clipY) truncated.push(sel(e) + (clipX ? ' (x)' : ' (y)'));
  }
  const small = [];
  if (cfg.mobile) for (const e of document.querySelectorAll('a[href],button,input:not([type=hidden]),select,textarea,[role=button]')) {
    const g = R.get(e); if (!g || (e.tagName === 'A' && getComputedStyle(e).display === 'inline')) continue;
    if (g.w < 24 || g.h < 24) { small.push(sel(e) + ' ' + Math.round(g.w) + '×' + Math.round(g.h)); if (small.length >= 12) break; }
  }
  const canvas = [...document.querySelectorAll('canvas')].map((c) => ({ g: R.get(c) })).filter((c) => c.g).map((c) => ({ x: Math.round(c.g.x), y: Math.round(c.g.y), w: Math.round(c.g.w), h: Math.round(c.g.h) }));
  const fonts = []; try { document.fonts.forEach((f) => { if (f.status === 'error') fonts.push(f.family); }); } catch (e) {}
  const broken = [...document.images].filter((i) => i.complete && i.naturalWidth === 0 && (i.currentSrc || i.src)).map((i) => (i.currentSrc || i.src).slice(0, 120)).slice(0, 8);
  const links = [...new Set([...document.querySelectorAll('a[href]')].map((a) => a.href).filter((h) => /^https?:/.test(h) && new URL(h).origin === location.origin))].slice(0, 300);
  const ready = typeof window.__oglindaReady !== 'undefined' ? !!window.__oglindaReady : null;
  const nav = performance.getEntriesByType('navigation')[0];
  return {
    doc: { title: document.title, lang: de.lang, dir: getComputedStyle(de).direction, vw, vh, docW, docH: de.scrollHeight, dpr: devicePixelRatio, ua: navigator.userAgent, textLen: (document.body ? document.body.innerText : '').trim().length, viewportMeta: !!document.querySelector('meta[name=viewport]') },
    overflowX, culprits, truncated, small, canvas, fonts, broken, links, ready, geometry,
    og: { frames: og.frames || 0, errors: (og.errors || []).slice(0, 20), csp: (og.csp || []).slice(0, 10), ctx: og.ctx || [], lt: og.lt || [], cls: Math.round((og.cls || 0) * 1000) / 1000, paint: og.paint || {}, lcp: og.lcp || null },
    timing: nav ? { dcl: Math.round(nav.domContentLoadedEventEnd), load: Math.round(nav.loadEventEnd) } : null,
  };
}
/* eslint-enable */

export const preludeSource = (cfg) => `(${prelude.toString()})(${JSON.stringify(cfg)})`;
export const collectSource = (cfg) => `(${collect.toString()})(${JSON.stringify(cfg)})`;
export const collectFn = collect.toString();
