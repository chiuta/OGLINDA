// Live check of the WebKit adapter against a real WebKitGTK (WebKitWebDriver + MiniBrowser) or Safari. Skips if none.
// Linux: xvfb-run -a node test/webkit-live.mjs
import { discover } from '../src/discover.mjs';
import { launchWebkit } from '../src/webdriver.mjs';
import { startFixture } from './fixture.mjs';
const spec = (await discover()).find((b) => b.family === 'webkit');
if (!spec) { console.log('skip: no WebKit driver found'); process.exit(0); }
let fails = 0; const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const fx = await startFixture(); const base = fx.url || `http://127.0.0.1:${fx.port}`;
const b = await launchWebkit(spec, {});
console.log(spec.id, b.version);
const pg = await b.open({ vp: { w: 768, h: 1024, dpr: 1 }, cfg: {} });
await pg.goto(base + '/overflow'); await pg.idle();
const m = await pg.eval('({w:innerWidth,h:innerHeight,sw:document.documentElement.scrollWidth})');
console.log(JSON.stringify(m), 'status', pg.status, 'log', JSON.stringify(pg.log));
ok(m.w === 768, `viewport width fitted to 768 (got ${m.w})`);
ok(m.sw > 768, `overflow detected (scrollWidth ${m.sw})`);
ok(pg.status === 200, 'status 200');
const fps = await pg.eval('new Promise(r=>{let n=0,t=performance.now();(function f(){n++;performance.now()-t>1000?r(n):requestAnimationFrame(f)})()})');
ok(fps > 15, `rAF running (${fps} frames/s)`);
const s = await pg.screenshot(); ok(s.png.subarray(1, 4).toString() === 'PNG', `screenshot is a PNG (${s.png.length} bytes)`);
await pg.goto(base + '/'); await pg.idle(); const t = await pg.screenshot(); const top = (await import('../src/png.mjs')).decodePng(t.png);
ok(top.data[(10 * top.w + 10) * 4 + 2] > 80 && top.data[(10 * top.w + 10) * 4] < 80, 'stitched full-page screenshot: dark blue header at the top (no black band)');
await pg.goto(base + '/sticky'); await pg.idle(); const st = (await import('../src/png.mjs')).decodePng((await pg.screenshot()).png);
let bars = 0, inBar = false; for (let y = 0; y < st.h; y++) { const i = (y * st.w + 300) * 4; const red = st.data[i] > 190 && st.data[i + 1] < 70; if (red && !inBar) bars++; inBar = red; }
ok(bars === 1 && st.h > 1000, `position:fixed bar appears once in the stitched shot (bars=${bars}, height ${st.h})`);
await pg.close(); await b.close(); fx.close?.();
console.log(fails ? `\n${fails} FAILED` : '\nWebKit live checks passed.'); process.exit(fails ? 1 : 0);
