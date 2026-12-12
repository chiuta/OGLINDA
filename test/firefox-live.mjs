// Live check of the Gecko adapter against a real Firefox. Skips (exit 0) when none is found.
// Usage: node test/firefox-live.mjs [/path/to/firefox]
import { discover } from '../src/discover.mjs';
import { launchGecko } from '../src/bidi.mjs';
import { startFixture } from './fixture.mjs';
const exe = process.argv[2] || process.env.OGLINDA_FIREFOX || (await discover()).find((b) => b.family === 'gecko')?.exe;
if (!exe) { console.log('skip: no Firefox found'); process.exit(0); }
let fails = 0; const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const fx = await startFixture(); const base = fx.url || `http://127.0.0.1:${fx.port}`;
const b = await launchGecko({ exe }, {}, {});
ok(/^Firefox \d+/.test(b.version), 'version: ' + b.version);
const pg = await b.open({ vp: { w: 390, h: 844, dpr: 2 }, cfg: {} });
await pg.goto(base + '/overflow'); await pg.idle();
const m = await pg.eval('({w:innerWidth,sw:document.documentElement.scrollWidth})');
ok(m.w === 390 && m.sw > 390, `viewport 390, overflow detected (scrollWidth ${m.sw})`);
ok(pg.status === 200 && pg.log.some((l) => l.k === 'http' && /^404 /.test(l.text)), 'status 200 + missing image 404 logged');
const fps = await pg.eval('new Promise(r=>{let n=0,t=performance.now();(function f(){n++;performance.now()-t>1000?r(n):requestAnimationFrame(f)})()})');
ok(fps > 20, `rAF not throttled (${fps} frames/s)`);
ok((await pg.screenshot()).png.subarray(1, 4).toString() === 'PNG', 'screenshot is a PNG');
await b.close(); fx.close?.();
console.log(fails ? `\n${fails} FAILED` : '\nFirefox live checks passed.'); process.exit(fails ? 1 : 0);
