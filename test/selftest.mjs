import http from 'node:http';
// End-to-end self-test against the local fixture (needs at least one Chromium-family browser installed).
import { readFile, mkdtemp, rm, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { startFixture } from './fixture.mjs';
import { discover } from '../src/discover.mjs';
import { crawl } from '../src/crawl.mjs';
import { run } from '../src/run.mjs';
import { startLan } from '../src/lan.mjs';
import { launchChromium } from '../src/cdp.mjs';
import { decodePng, encodePng, blockDiff } from '../src/png.mjs';
import { geometryOutliers } from '../src/consensus.mjs';
import { extractCss } from '../src/css.mjs';

export async function selftest(log = console.error) {
  let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(`${c ? '  ✓' : '  ✗'} ${m}`); };
  const browsers = (await discover()).filter((b) => b.family === 'chromium');

  // --- pure units ---
  const w = 40, h = 40, a = new Uint8Array(w * h * 4).fill(255), b = new Uint8Array(w * h * 4).fill(255);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const i = (y * w + x) * 4; b[i] = 0; b[i + 1] = 0; }
  const A = decodePng(encodePng(w, h, a)), B = decodePng(encodePng(w, h, b));
  const d = blockDiff(A, B);
  ok(A.w === w && Math.abs(d.score - 1 / 9) < 1e-9, 'PNG encode/decode + diff pe blocuri (1 bloc din 9)');
  const out = geometryOutliers([{ id: 'x', geometry: [['body>div:1', 0, 0, 100, 50], ['body>div:1>p:1', 0, 0, 100, 20]] }, { id: 'y', geometry: [['body>div:1', 0, 0, 100, 50], ['body>div:1>p:1', 0, 0, 100, 20]] }, { id: 'z', geometry: [['body>div:1', 0, 40, 100, 50], ['body>div:1>p:1', 0, 40, 100, 20]] }]);
  ok(out.get('z').length === 1 && !out.get('x').length, 'geometry consensus: a deviation is reported once (descendants are folded)');
  const css = extractCss('a:hover{color:red}@media (min-width:1px){.x{display:grid;&:hover{color:blue}}}@supports (display:foo){.guard{display:foo}}');
  ok(css.selectors.has('a:hover') && css.selectors.has('.x') && !css.selectors.has('.guard') && css.nesting, 'CSS parser: selectors, @media, @supports as a guard, nesting');

  if (!browsers.length) { console.log('  – niciun browser Chromium: omit testele end-to-end'); return fails ? 1 : 0; }
  const fx = await startFixture(); const tmp = await mkdtemp(path.join(tmpdir(), 'og-selftest-'));
  try {
    // --- crawl ---
    const site = await crawl(fx.url + '/', { max: 100, delay: 0 }, () => {});
    const paths = site.pages.map((p) => new URL(p.url).pathname);
    ok(paths.includes('/orfan'), 'sitemap: the orphan page was discovered');
    ok(!paths.includes('/privat/secret') && site.robots.disallowedSkipped >= 1, 'robots.txt respectat (/privat/ nevizitat)');
    const blog = site.clusters.find((c) => c.pattern === '/blog/post-#');
    ok(blog && blog.size === 8 && blog.reps.length <= 2, `page types: 8 posts → one type, ${blog?.reps.length} representatives`);
    ok(site.clusters.length >= 5 && site.reps.length < site.pages.length, `${site.pages.length} pagini → ${site.clusters.length} tipuri → ${site.reps.length} reprezentative`);

    // --- run: two engines "real" + variant without WebGL ---
    const first = browsers[0].id;
    const r = await run(fx.url + '/', { out: tmp, browsers: `${first},${first}:nowebgl`, viewports: '390x844,1280x800', schemes: 'light,dark', jobs: 3, delay: 0, lang: 'en' }, log);
    const cells = r.data.cells; const f = (p, b, vp, sch = 'light') => cells.find((c) => c.path === p && c.browser === b && c.vp === vp && c.scheme === sch);
    const has = (c, code) => (c?.issues || []).some((i) => i.code === code);
    ok(cells.length >= 40 && cells.every((c) => c.shot), `${cells.length} celule cu capturi`);
    ok(has(f('/overflow', first, '390x844'), 'overflow-x') && !has(f('/overflow', first, '1280x800'), 'overflow-x'), 'horizontal overflow detected only at 390px');
    ok(has(f('/overflow', first, '390x844'), 'truncated') && has(f('/overflow', first, '390x844'), 'tap'), 'truncated text + small touch targets detected');
    ok(has(f('/canvas-stuck', first, '1280x800'), 'not-ready'), 'page stuck at start (ready=false) detected');
    ok(has(f('/csp', first, '1280x800'), 'csp'), 'CSP violation recorded');
    ok(has(f('/overflow', first, '1280x800'), 'img') || has(f('/overflow', first, '1280x800'), 'http'), 'missing image / HTTP 404 reported');
    const cn = f('/canvas', `${first}:nowebgl`, '1280x800');
    ok(has(cn, 'webgl') && has(cn, 'canvas-blank'), 'no-WebGL variant: getContext=null + blank canvas detected');
    ok(!has(f('/canvas', first, '1280x800'), 'canvas-blank'), 'with software WebGL: the canvas has content');
    ok(cn?.diff?.score > 0.005, `visual difference between variants on /canvas (${((cn?.diff?.score || 0) * 100).toFixed(1)}%)`);
    const dk = f('/', first, '1280x800', 'dark'), lt = f('/', first, '1280x800', 'light');
    const dd = blockDiff(decodePng(await readFile(path.join(r.runDir, dk.shot))), decodePng(await readFile(path.join(r.runDir, lt.shot))));
    ok(dd.score > 0.5, 'dark scheme produces a different screenshot from light');
    const items = r.data.features[first]?.items || [];
    ok(items.some((i) => i.kind === 'selector' && /fake-pseudo/.test(i.name)) && items.some((i) => i.kind === 'declaration' && /fantasy-fn/.test(i.name)), 'CSS audit in the real engine: non-existent selector/declaration flagged');
    ok(!items.some((i) => /has\(/.test(i.name)), ':has() is supported by Chrome and therefore not flagged');
    ok((await readdir(r.runDir)).includes('report.html') && (await readFile(path.join(r.runDir, 'report.html'), 'utf8')).includes('OGLINDA'), 'report.html generat');

    // --- render-crawl finds SPA routes ---
    const r2 = await run(fx.url + '/', { out: tmp, browsers: first, viewports: '1280x800', 'render-crawl': true, delay: 0, 'no-404': true }, log);
    ok(r2.data.cells.some((c) => c.path.startsWith('/spa-route/')), 'render-crawl: JS-created routes were discovered');

    // --- LAN agent driven by a headless Chrome acting as the "device" ---
    const lan = await startLan({ target: fx.url + '/', port: 0, bind: '127.0.0.1', out: tmp, log: () => {} });
    const b = await launchChromium(browsers[0], { softGl: undefined });
    try {
      const pg = await b.open({ vp: { w: 390, h: 800, dpr: 2 }, mobile: true, cfg: {} });
      await pg.goto(lan.urls[0], 20000);
      let done = false; for (let i = 0; i < 120 && !done; i++) { done = await pg.eval('!!window.__ogDone'); if (!done) await new Promise((r2_) => setTimeout(r2_, 500)); }
      const dev = await readdir(path.join(tmp, 'devices')); const rec = JSON.parse(await readFile(path.join(tmp, 'devices', dev.find((x) => x.endsWith('.json'))), 'utf8'));
      ok(done && rec.pages.length >= 5 && rec.pages.some((p) => p.path === '/overflow' && p.overflowX), `LAN agent: ${rec.pages.length} pages tested through the proxy on a "device", overflow detected on the phone`);
      const bad = await fetch(lan.urls[0].replace(/k=\w+/, 'k=gresit')); ok(bad.status === 403, 'LAN agent: access denied without PIN');
      // the proxy must stay on the tested origin: "//other-host/x" and absolute-form requests must not reach other hosts
      const other = http.createServer((q, s2) => s2.end('OTHER-HOST-SECRET')); await new Promise((r2_) => other.listen(0, '127.0.0.1', r2_));
      const rawGet = (p2) => new Promise((res2) => { http.get({ host: '127.0.0.1', port: lan.port, path: p2, headers: { cookie: `og=${lan.pin}` } }, (r3) => { let t2 = ''; r3.on('data', (c2) => { t2 += c2; }); r3.on('end', () => res2(t2)); }).on('error', () => res2('')); });
      const esc1 = await rawGet(`//127.0.0.1:${other.address().port}/x`), esc2 = await rawGet(`http://127.0.0.1:${other.address().port}/x`);
      other.close(); ok(!esc1.includes('OTHER-HOST-SECRET') && !esc2.includes('OTHER-HOST-SECRET'), 'LAN agent: the proxy never leaves the tested origin (//host and absolute-form requests)');
      await pg.close();
    } finally { await b.close(); await lan.close(); }
  } finally { await fx.close(); await rm(tmp, { recursive: true, force: true }); }
  console.log(fails ? `\nFAILED: ${fails} checks` : '\nAll checks passed.');
  return fails ? 1 : 0;
}
