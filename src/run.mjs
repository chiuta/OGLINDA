import { mkdir, writeFile, readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { discover, machineInfo } from './discover.mjs';
import { crawl, patternOf } from './crawl.mjs';
import { launchChromium, VARIANTS } from './cdp.mjs';
import { launchGecko } from './bidi.mjs';
import { launchWebkit } from './webdriver.mjs';
import { collectSource } from './probe.mjs';
import { buildApiProbe, buildSynProbe, buildCssProbe, classifyCss } from './features.mjs';
import { decodePng, blockDiff, isUniform } from './png.mjs';
import { geometryOutliers } from './consensus.mjs';
import { renderReport } from './report.mjs';
import { tr } from './i18n.mjs';
const T = tr('en');
const mk = (sev, code, a = {}) => ({ sev, code, a, msg: T('m_' + code.replace(/-/g, '_'), a) });
import { sha, parseViewport, list, sleep, esc } from './util.mjs';

export const PRESETS = {
  quick: { viewports: ['390x844', '1280x800'], schemes: ['light'], modes: ['default'] },
  standard: { viewports: ['360x740', '768x1024', '1280x800', '1920x1080'], schemes: ['light', 'dark'], modes: ['default'] },
  chaos: { viewports: ['320x568', '768x1024', '1280x800'], schemes: ['light', 'dark'], modes: ['default', 'print', 'nojs', 'forced-colors', 'reduced-motion', 'zoom200', 'slow', 'nofonts', 'noimages', 'nostorage'] },
};
const IMG = ['*.png', '*.jpg', '*.jpeg', '*.gif', '*.webp', '*.avif', '*.svg'], FONT = ['*.woff2', '*.woff', '*.ttf', '*.otf'];

function modeOpts(mode, vp) {
  switch (mode) {
    case 'print': return { print: true };
    case 'nojs': return { noJs: true };
    case 'forced-colors': return { forcedColors: true };
    case 'reduced-motion': return { reducedMotion: true };
    case 'zoom200': return { vp: { ...vp, w: Math.round(vp.w / 2), h: Math.round(vp.h / 2), dpr: vp.dpr * 2 } };
    case 'slow': return { net: 'slow4g', cpu: 4 };
    case 'nofonts': return { block: FONT };
    case 'noimages': return { block: IMG };
    case 'nostorage': return { storage: false };
    default: return {};
  }
}

const AUTOSCROLL = `(async()=>{const h=()=>document.documentElement.scrollHeight;let y=0;while(y<h()&&y<30000){scrollTo(0,y);await new Promise(r=>setTimeout(r,70));y+=Math.max(200,innerHeight*0.8)}scrollTo(0,0);await new Promise(r=>setTimeout(r,150));return true})()`;

async function pool(items, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; await fn(items[k], k); } }));
}

export async function run(url, o = {}, log = () => {}) {
  const t = tr(o.lang || 'en');
  const preset = PRESETS[o.preset || 'quick'] || PRESETS.quick;
  const vps = list(o.viewports, preset.viewports).map(parseViewport);
  const schemes = list(o.schemes, preset.schemes), modes = list(o.modes, preset.modes);
  const langs = list(o.langs, [null]);
  const extra = Object.fromEntries(list(o['browser-path'], []).map((s) => s.split(/=(.*)/s, 2)));
  const found = await discover({ extra, portableDirs: list(o['portable-dir'], []) });
  log(`${t('found')}: ${found.map((f) => `${f.id}${f.version ? ' ' + f.version : ''}`).join(', ') || '—'}`);
  const want = list(o.browsers, ['auto']);
  const specs = [];
  for (const w of want) {
    if (w === 'auto' || w === 'all') { for (const f of found) if (!specs.some((s) => s.key === f.id)) specs.push({ key: f.id, ...f }); continue; }
    const [id, v] = w.split(':'); const base = found.find((f) => f.id === id);
    if (!base) { log(`  ! ${id}: not found`); continue; }
    if (v && !VARIANTS[v]) { log(`  ! unknown variant: ${v} (${Object.keys(VARIANTS).join(', ')})`); continue; }
    specs.push({ key: w, ...base, variant: v ? VARIANTS[v] : null, emulated: !!v });
  }
  if (!specs.length) throw new Error(t('none_found'));

  // ---- crawl ----
  log(`${t('crawl_start')}: ${url}`);
  const site = o.pages ? await fromPages(url, o.pages) : await crawl(url, { max: +o.max || 200, delay: o.delay === undefined ? 150 : +o.delay, authorized: !!o.authorized, noRobots: !!o['no-robots'], noSitemap: !!o['no-sitemap'], no404: !!o['no-404'] }, log);
  if (site.limited) log('  ! ' + t('limited', { n: 10 }));
  log(`  ${t('crawl_done', { n: site.pages.length, c: site.clusters.length, r: site.reps.length })}`);
  if (site.robots.disallowedSkipped) log(`  ${site.robots.disallowedSkipped} ${t('robots_skip')}`);

  const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
  const root = path.resolve(o.out || 'oglinda-out');
  const runDir = path.join(root, `${stamp}-${new URL(url).hostname.replace(/[^\w.-]/g, '_')}`);
  await mkdir(path.join(runDir, 'shots'), { recursive: true }); await mkdir(path.join(runDir, 'diffs'), { recursive: true });

  const ctx = { timeout: (+o.timeout || 30) * 1000, ready: typeof o.ready === 'string' ? o.ready : null, readyTimeout: 8000, keepAnim: !!o['keep-animations'], mask: list(o.mask, []), jobs: +o.jobs || 2, headed: !!o.headed, keepScrollbars: !!o['keep-scrollbars'], maxH: +o['max-height'] || 6000, softGl: o['no-soft-gl'] ? false : o['soft-gl'] ? true : undefined };

  // ---- optional rendered crawl (SPA routes) ----
  if (o['render-crawl']) await renderCrawl(specs.find((s) => s.family === 'chromium'), site, ctx, +o.max || 200, log);

  // ---- build matrix ----
  const pageMeta = new Map(site.pages.map((p) => [p.url, p])); for (const c of site.clusters) for (const r of c.reps) if (pageMeta.has(r)) pageMeta.get(r).cluster = c.id;
  const targets = site.reps.length ? site.reps : [url];
  const groups = [];
  for (const u of targets) for (const vp of vps) for (const scheme of schemes) for (const lang of langs) for (const mode of modes) {
    const U = new URL(u); const g = { gid: sha(`${U.pathname}${U.search}|${vp.id}|${scheme}|${lang}|${mode}`), url: u, vp, scheme, lang, mode };
    groups.push(g);
  }
  const maxCells = +o['max-cells'] || 600; let sel = groups;
  if (groups.length * specs.length > maxCells) { const k = Math.max(1, Math.floor(maxCells / specs.length)); const step = groups.length / k; sel = Array.from({ length: k }, (_, i) => groups[Math.floor(i * step)]); log(`  ${t('capped', { n: sel.length * specs.length })}`); }
  const cells = [];
  let skippedPrint = 0, skippedWebkit = 0;
  for (const g of sel) for (const s of specs) {
    if (s.family === 'gecko' && g.mode === 'print') { skippedPrint++; continue; } // WebDriver BiDi cannot emulate print media
    if (s.family === 'webkit' && (g.mode !== 'default' || g.scheme !== 'light' || g.lang || g.vp.mobile || g.vp.w < 450)) { skippedWebkit++; continue; } // classic WebDriver: no emulation at all
    const U = new URL(g.url); const id = sha(`${s.key}|${g.gid}`);
    const m = pageMeta.get(g.url) || {};
    cells.push({ id, gid: g.gid, url: g.url, path: U.pathname + U.search, cluster: m.cluster || '-', browser: s.key, emulated: !!s.emulated, vp: g.vp.id, scheme: g.scheme, lang: g.lang, mode: g.mode, _vp: g.vp, _spec: s,
      label: `${s.key} ${g.vp.id} ${g.scheme}${g.lang ? ' ' + g.lang : ''}${g.mode !== 'default' ? ' ' + g.mode : ''}` });
  }
  if (skippedPrint) log(`  note: print mode skipped for Firefox (${skippedPrint} cells): WebDriver BiDi cannot emulate print media`);
  if (skippedWebkit) log(`  note: ${skippedWebkit} cells skipped for WebKit/Safari (classic WebDriver cannot emulate modes, dark scheme, languages or mobile, and desktop windows cannot be narrower than ~450px)`);
  log(t('cells', { n: cells.length, b: specs.length, g: sel.length }));

  // ---- execute ----
  const features = {}; const done = { n: 0 };
  const byEngine = new Map();
  for (const c of cells) { const s = c._spec; const ek = s.family === 'gecko' ? `${s.key}|${c.scheme}|${c.lang}|${c.mode === 'nojs'}|${c.mode === 'reduced-motion'}|${c.mode === 'forced-colors'}` : s.key; (byEngine.get(ek) || byEngine.set(ek, []).get(ek)).push(c); }
  for (const [ek, list_] of byEngine) {
    const spec = list_[0]._spec; let b;
    try { b = spec.family === 'webkit' ? await launchWebkit(spec, ctx) : spec.family === 'gecko' ? await launchGecko(spec, ctx, { scheme: list_[0].scheme, lang: list_[0].lang, noJs: list_[0].mode === 'nojs', reducedMotion: list_[0].mode === 'reduced-motion', forcedColors: list_[0].mode === 'forced-colors' }) : await launchChromium(spec, ctx); }
    catch (e) { for (const c of list_) { c.ok = false; c.issues = [mk('error', 'launch', { e: e.message })]; } log(`  ! ${ek}: ${e.message}`); continue; }
    if (!spec.version && b.version) spec.version = String(b.version).replace(/^\S+\s*/, '') || null;
    try {
      if (!features[spec.key]) features[spec.key] = await featureAudit(b, spec, site, targets[0]).catch((e) => ({ error: e.message, items: [] }));
      await pool(list_, spec.family === 'webkit' ? 1 : ctx.jobs, async (c) => { // classic WebDriver acts on the session's *current* window: no parallel cells
        let tries = 0;
        for (;;) {
          try { await doCell(b, c, ctx, runDir); break; }
          catch (e) { if (++tries > 1) { c.ok = false; c.issues = [mk('error', 'crash', { e: e.message })]; break; } await sleep(300); }
        }
        log(`  [${++done.n}/${cells.length}] ${c.label.padEnd(34)} ${c.path.slice(0, 40).padEnd(40)} ${c.ok ? (c.issues.length ? c.issues.length + ' issues' : '✓') : '✗ ' + (c.issues[0]?.msg || '')}`);
      });
    } finally { await b.close().catch(() => {}); }
  }

  // ---- analysis per group ----
  const byGroup = new Map(); for (const c of cells) (byGroup.get(c.gid) || byGroup.set(c.gid, []).get(c.gid)).push(c);
  let baseline = null;
  if (o.baseline) { try { baseline = JSON.parse(await readFile(path.join(path.resolve(o.baseline), 'data.json'), 'utf8')); baseline.dir = path.resolve(o.baseline); } catch { log('  ! baseline ilizibil'); } }
  for (const g of byGroup.values()) await analyseGroup(g, runDir, baseline);
  for (const c of cells) { delete c.geometry; delete c._vp; delete c._spec; }

  // ---- devices (from `oglinda lan`) ----
  const devices = []; const dd = path.join(root, 'devices');
  try {
    for (const f of await readdir(dd)) if (f.endsWith('.json')) {
      const rec = JSON.parse(await readFile(path.join(dd, f), 'utf8'));
      try { for (const s of await readdir(path.join(dd, rec.id))) { const i = parseInt(s, 10); if (rec.pages[i]) rec.pages[i].shots.push(`../devices/${rec.id}/${s}`); } } catch {}
      devices.push(rec);
    }
  } catch {}

  const counts = { error: 0, warn: 0, info: 0 };
  for (const c of cells) for (const i of c.issues || []) counts[i.sev]++;
  const data = {
    meta: { tool: 'OGLINDA 0.1.1', url, date: new Date().toISOString(), lang: o.lang || 'en', args: { preset: o.preset || 'quick', viewports: vps.map((v) => v.id), schemes, modes, langs, browsers: specs.map((s) => s.key) }, machine: machineInfo(), dir: runDir },
    browsers: specs.map((s) => ({ key: s.key, name: s.name, family: s.family, version: s.version, emulated: !!s.emulated, variant: s.variant?.desc || null, experimental: s.family === 'gecko' || s.family === 'webkit' })),
    site: { origin: site.origin, pages: site.pages, clusters: site.clusters, reps: site.reps, limited: site.limited, robots: site.robots, thirdParty: site.thirdParty, atrules: site.css.atrules },
    features, devices, cells, counts,
  };
  await writeFile(path.join(runDir, 'data.json'), JSON.stringify(data));
  await writeFile(path.join(runDir, 'report.html'), await renderReport(data, { dir: runDir, inline: !!o.inline, lang: o.lang || 'en' }));
  await writeFile(path.join(runDir, 'junit.xml'), junit(data, o.fail));
  await writeFile(path.join(root, 'latest.txt'), runDir);
  return { runDir, counts, data };
}

async function fromPages(url, file) {
  const urls = (await readFile(file, 'utf8')).split(/\r?\n/).map((s) => s.trim()).filter((s) => s && !s.startsWith('#'));
  const origin = new URL(url).origin;
  return { origin, limited: false, robots: { disallowedSkipped: 0 }, pages: urls.map((u) => ({ url: u, status: 200, src: 'list' })), clusters: [], reps: urls, css: { sel: [], decl: [], atrules: [] }, used: { api: [], syn: [] }, thirdParty: [] };
}

async function renderCrawl(spec, site, ctx, max, log) {
  if (!spec) return;
  const b = await launchChromium(spec, ctx); const known = new Set(site.pages.map((p) => new URL(p.url).pathname)); const pats = new Set(site.reps.map(patternOf)); let added = 0;
  try {
    for (const u of site.reps.slice(0, 40)) {
      const pg = await b.open({ vp: { w: 1280, h: 800, dpr: 1 }, cfg: { seed: 1 } });
      try {
        await pg.goto(u, ctx.timeout); await pg.idle(500, 5000);
        const links = await pg.eval(`[...new Set([...document.querySelectorAll('a[href]')].map(a=>a.href))].filter(h=>h.startsWith(location.origin))`);
        for (const l of links) { const x = new URL(l); x.hash = ''; if (known.has(x.pathname) || site.pages.length >= max || (site.allowed && !site.allowed(x.pathname))) continue; known.add(x.pathname); site.pages.push({ url: x.href, status: 200, src: 'render' }); if (!pats.has(patternOf(x.href))) { pats.add(patternOf(x.href)); site.reps.push(x.href); added++; } }
      } catch {} finally { await pg.close(); }
    }
  } finally { await b.close(); }
  log(`  render-crawl: +${added} new route types`);
}

async function featureAudit(b, spec, site, home) {
  const pg = await b.open({ vp: { w: 1280, h: 800, dpr: 1 }, cfg: {} });
  try {
    const css = await pg.eval(buildCssProbe(site.css.sel, site.css.decl)).catch(() => ({ sel: [], decl: [], at: {} }));
    const syn = site.used.syn.length ? await pg.eval(buildSynProbe(site.used.syn)).catch(() => ({})) : {};
    let api = { r: {}, secure: true };
    if (site.used.api.length) { try { await pg.goto(home, 20000); api = await pg.eval(buildApiProbe(site.used.api)); } catch {} }
    const items = classifyCss(css, site.css);
    for (const [n, ok] of Object.entries(api.r)) if (!ok) items.push({ sev: 'warn', kind: 'api', name: n, note: api.secure ? undefined : 'insecure' });
    for (const [n, ok] of Object.entries(syn)) if (!ok) items.push({ sev: 'error', kind: 'syntax', name: n });
    return { version: b.version, ua: b.userAgent, emulated: !!spec.emulated, probed: { selectors: site.css.sel.length, declarations: site.css.decl.length, apis: site.used.api.length, syntax: site.used.syn.length }, items };
  } finally { await pg.close(); }
}

async function doCell(b, c, ctx, runDir) {
  const mo = modeOpts(c.mode, c._vp);
  const vp = mo.vp || c._vp;
  const o = { vp, mobile: c._vp.mobile, scheme: c.scheme, lang: c.lang, ...mo, cfg: { seed: 1, keepAnim: ctx.keepAnim, mask: ctx.mask, noStorage: mo.storage === false } };
  const page = await b.open(o);
  const issues = []; c.issues = issues; c.ok = true;
  try {
    let res = null;
    try { await page.goto(c.url, ctx.timeout); } catch (e) { c.ok = false; issues.push(mk('error', 'nav', { e: e.message })); }
    if (c.ok) {
      await page.idle(500, 8000);
      if (c.mode !== 'nojs') {
        const expr = ctx.ready || '(typeof window.__oglindaReady==="undefined"?true:!!window.__oglindaReady)';
        const dl = Date.now() + ctx.readyTimeout; let ready = false;
        while (Date.now() < dl) { try { if (await page.eval(expr)) { ready = true; break; } } catch {} await sleep(250); }
        if (!ready) issues.push(mk('error', 'not-ready', { s: ctx.readyTimeout / 1000 }));
        await page.eval(AUTOSCROLL).catch(() => {}); await page.idle(400, 3000);
        const f1 = await page.eval('window.__og?window.__og.frames:0').catch(() => 0); await sleep(1200); const f2 = await page.eval('window.__og?window.__og.frames:0').catch(() => 0);
        c.fps = Math.round(((f2 - f1) / 1.2) * 10) / 10;
        if (page.actualVp && Math.abs(page.actualVp.w - vp.w) > 1) c.vpActual = page.actualVp;
        res = await page.eval(collectSource({ mobile: c._vp.mobile, vw: page.actualVp?.w || vp.w }));
      }
    }
    c.status = page.status;
    const shot = await page.screenshot(ctx.maxH);
    c.shot = `shots/${c.id}.png`; await writeFile(path.join(runDir, c.shot), shot.png);
    if (shot.truncated) issues.push(mk('info', 'tall', { max: ctx.maxH, h: shot.cssH }));
    if (res) fold(c, res, page.log, issues);
    else for (const l of page.log.slice(0, 5)) issues.push({ sev: l.k === 'http' || l.k === 'netfail' ? 'warn' : 'error', code: l.k, msg: l.text });
    if (c.status >= 400 && !/__oglinda_404__/.test(c.url)) issues.push({ sev: 'error', code: 'status', msg: `HTTP ${c.status}` });
  } finally { await page.close(); }
}

function fold(c, r, logs, issues) {
  const seen = new Set(); const add = (sev, code, msg, a) => { const k = code + (a ? JSON.stringify(a) : msg); if (!seen.has(k) && issues.length < 40) { seen.add(k); issues.push(a ? mk(sev, code, a) : { sev, code, msg }); } };
  c.geometry = r.geometry; c.doc = { title: r.doc.title, lang: r.doc.lang, dir: r.doc.dir, docW: r.doc.docW, docH: r.doc.docH, dpr: r.doc.dpr, textLen: r.doc.textLen, ua: r.doc.ua };
  c.timing = { ...(r.timing || {}), fcp: r.og.paint['first-contentful-paint'] ?? null, lcp: r.og.lcp, cls: r.og.cls, longTasks: r.og.lt.length, longest: Math.max(0, ...r.og.lt) };
  c.canvas = r.canvas; c.links = r.links;
  for (const l of logs) { if (l.k === 'exception' || l.k === 'console') add('error', l.k, l.text); else if (l.k === 'http') add('warn', 'http', l.text); else if (l.k === 'netfail') add('warn', 'netfail', l.text); else if (l.k === 'log' && !/^Failed to load resource/.test(l.text)) add('warn', 'log', l.text); }
  for (const e of r.og.errors) if (/^webgl|^unhandled rejection/.test(e)) add('error', 'js', e);
  for (const e of r.og.csp) add('warn', 'csp', 'CSP: ' + e);
  if (r.og.ctx.some(([t, ok]) => /webgl|webgpu/i.test(t) && !ok)) add('warn', 'webgl', '', {});
  if (r.overflowX) add('warn', 'overflow-x', '', { doc: r.doc.docW, vw: r.doc.vw, c: r.culprits.join('; ') });
  for (const x of r.truncated) add('info', 'truncated', '', { x });
  if (r.small.length) add('info', 'tap', '', { n: r.small.length, x: r.small.slice(0, 4).join('; ') });
  for (const x of r.broken) add('warn', 'img', '', { x });
  for (const x of r.fonts) add('warn', 'font', '', { x });
  if (c.fps !== undefined && c.fps < 8) add('warn', 'fps', '', { n: c.fps });
  if (c.timing.longest > 500) add('warn', 'longtask', '', { n: c.timing.longest });
  if (c.timing.cls > 0.1) add('info', 'cls', `CLS ${c.timing.cls}`);
  if (r.doc.textLen < 20 && !r.canvas.length) add('warn', 'empty', '', {});
}

async function analyseGroup(g, runDir, baseline) {
  const ok = g.filter((c) => c.shot); if (!ok.length) return;
  const imgs = new Map();
  for (const c of ok) { try { imgs.set(c.id, decodePng(await readFile(path.join(runDir, c.shot)))); } catch (e) { c.issues.push(mk('info', 'decode', { e: e.message })); } }
  for (const c of ok) {
    const im = imgs.get(c.id); if (!im) continue;
    if (isUniform(im, 0, 0, im.w, im.h) === true && c.mode !== 'nojs') c.issues.push(mk('warn', 'blank'));
    const dpr = c.doc?.dpr || 1;
    for (const k of c.canvas || []) if (isUniform(im, k.x * dpr, k.y * dpr, k.w * dpr, k.h * dpr) === true) { c.issues.push(mk('error', 'canvas-blank', { x: k.x, y: k.y, w: k.w, h: k.h })); break; }
  }
  // consensus geometry
  const out = geometryOutliers(g);
  for (const c of g) { c.outliers = out.get(c.id) || []; if (c.outliers.length) { const o0 = c.outliers[0]; c.issues.push(mk('warn', 'layout', { n: c.outliers.length, k: o0.key.split('>').slice(-2).join('>'), dx: o0.dx, dy: o0.dy, dw: o0.dw, dh: o0.dh })); } }
  // pixel consensus
  const ids = ok.map((c) => c.id).filter((i) => imgs.has(i));
  if (ids.length >= 2) {
    const sc = new Map(); const key = (a, b) => (a < b ? a + b : b + a);
    const anchors = ids.length > 8 ? ids.slice(0, 4) : ids;
    for (const a of anchors) for (const b of ids) if (a !== b && !sc.has(key(a, b))) sc.set(key(a, b), blockDiff(imgs.get(a), imgs.get(b)).score);
    const tot = (i) => anchors.reduce((s, a) => s + (a === i ? 0 : sc.get(key(a, i)) ?? 0), 0);
    const medoid = ids.length === 2 ? ids[0] : [...ids].sort((x, y) => tot(x) - tot(y))[0];
    for (const id of ids) {
      const c = ok.find((x) => x.id === id);
      if (id === medoid && ids.length > 2) { c.consensus = true; continue; }
      const ref = id === medoid ? ids[1] : medoid;
      const d = blockDiff(imgs.get(ref), imgs.get(id), { image: true });
      const rc = ok.find((x) => x.id === ref);
      c.diff = { vs: rc.id, vsLabel: rc.label, score: round(d.score), bbox: d.bbox, heightDelta: d.heightDelta };
      if (d.score > 0.002) { c.diff.file = `diffs/${c.id}.png`; await writeFile(path.join(runDir, c.diff.file), d.image); }
      if (d.score >= 0.03 && !(ids.length === 2 && id === ids[0])) { /* two browsers only: one finding, on the second cell; severity capped at warn (no majority to say who is wrong) */ const x = mk(d.score >= 0.2 && ids.length > 2 ? 'error' : 'warn', 'visual-diff', { p: (d.score * 100).toFixed(1), ref: ids.length > 2 ? '@consensus' : rc.label, d: d.heightDelta || 0 }); x.msg = x.msg.replace('@consensus', T('w_consensus')) + (d.heightDelta ? ' ' + '(' + T('m_height_delta', { d: d.heightDelta }) + ')' : ''); c.issues.push(x); }
    }
  }
  // baseline
  if (baseline) for (const c of ok) {
    const prev = baseline.cells.find((x) => x.id === c.id && x.shot); const im = imgs.get(c.id); if (!prev || !im) continue;
    try { const d = blockDiff(decodePng(await readFile(path.join(baseline.dir, prev.shot))), im, { image: true });
      c.baseline = { score: round(d.score), bbox: d.bbox }; if (d.score > 0.002) { c.baseline.file = `diffs/b-${c.id}.png`; await writeFile(path.join(runDir, c.baseline.file), d.image); }
      if (d.score >= 0.03) c.issues.push(mk('warn', 'regression', { p: (d.score * 100).toFixed(1) })); } catch {}
  }
  for (const k of imgs.keys()) imgs.delete(k);
}
const round = (x) => Math.round(x * 10000) / 10000;

function junit(data, fail) {
  const sev = fail === 'warn' ? ['error', 'warn'] : ['error'];
  const by = new Map(); for (const c of data.cells) (by.get(c.browser) || by.set(c.browser, []).get(c.browser)).push(c);
  let x = '<?xml version="1.0" encoding="UTF-8"?>\n<testsuites>\n';
  for (const [b, cs] of by) {
    x += `<testsuite name="${esc(b)}" tests="${cs.length}" failures="${cs.filter((c) => (c.issues || []).some((i) => sev.includes(i.sev))).length}">\n`;
    for (const c of cs) { const bad = (c.issues || []).filter((i) => sev.includes(i.sev)); x += `<testcase classname="${esc(b)}" name="${esc(c.label + ' ' + c.path)}">${bad.length ? `<failure message="${esc(bad[0].msg)}">${esc(bad.map((i) => `[${i.sev}] ${i.msg}`).join('\n'))}</failure>` : ''}</testcase>\n`; }
    x += '</testsuite>\n';
  }
  return x + '</testsuites>\n';
}
