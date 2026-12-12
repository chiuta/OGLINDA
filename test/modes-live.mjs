// Verifies that emulated modes really reach the page, in every browser found (Chromium family + Firefox).
import { discover } from '../src/discover.mjs';
import { launchChromium } from '../src/cdp.mjs';
import { launchGecko } from '../src/bidi.mjs';
import { startFixture } from './fixture.mjs';
const fx = await startFixture(); const base = fx.url || `http://127.0.0.1:${fx.port}`;
const extra = process.env.OGLINDA_FIREFOX ? { firefox: process.env.OGLINDA_FIREFOX } : {};
const specs = (await discover({ extra })).filter((s) => ['chromium', 'gecko'].includes(s.family));
let fails = 0; const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const Q = `({fc:matchMedia('(forced-colors: active)').matches, rm:matchMedia('(prefers-reduced-motion: reduce)').matches, dark:matchMedia('(prefers-color-scheme: dark)').matches, js:true, print:matchMedia('print').matches, dpr:devicePixelRatio, w:innerWidth})`;
for (const spec of specs) {
  console.log(spec.name || spec.id, spec.family);
  const launch = (pr) => spec.family === 'gecko' ? launchGecko(spec, {}, pr) : launchChromium(spec, {});
  const run = async (pr, open) => { const b = await launch(pr); try { const pg = await b.open({ vp: { w: 800, h: 600, dpr: 1 }, cfg: {}, ...open }); await pg.goto(base + '/'); return await pg.eval(Q); } finally { await b.close(); } };
  const base0 = await run({}, {});
  ok(!base0.fc && !base0.rm && !base0.dark, 'default: no forced-colors / reduced-motion / dark');
  ok((await run({ scheme: 'dark' }, { scheme: 'dark' })).dark, 'dark scheme reaches the page');
  ok((await run({ reducedMotion: true }, { reducedMotion: true })).rm, 'reduced-motion reaches the page');
  ok((await run({ forcedColors: true }, { forcedColors: true })).fc, 'forced-colors reaches the page');
  if (spec.family !== 'gecko') ok((await run({}, { print: true })).print, 'print media reaches the page');
  else console.log('  – print: not emulable via WebDriver BiDi (cells skipped by the runner)');
}
fx.close?.(); console.log(fails ? `\n${fails} FAILED` : '\nMode checks passed.'); process.exit(fails ? 1 : 0);
