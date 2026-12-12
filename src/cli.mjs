import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs, list } from './util.mjs';
import { tr, detectLang } from './i18n.mjs';
import { discover } from './discover.mjs';
import { crawl } from './crawl.mjs';
import { run } from './run.mjs';
import { renderReport } from './report.mjs';
import { startLan } from './lan.mjs';
import { makeClaim } from './claim.mjs';
import { writeFile } from 'node:fs/promises';

const HELP_OPTS = `  --preset quick|standard|chaos          (default quick)
  --browsers auto|chrome,firefox,chrome:nowebgl   variants: nowebgl, nogpu, lowend, legacyua
  --viewports 390x844,1280x800@2         (@N = DPR)       --schemes light,dark
  --modes default,print,nojs,forced-colors,reduced-motion,zoom200,slow,nofonts,noimages,nostorage
  --langs en,ar,ja                       Accept-Language per cell
  --max 200  --max-cells 600  --jobs 2   --timeout 30
  --ready "window.app&&app.ready"        "page started" condition (or window.__oglindaReady)
  --mask ".ad,.clock"                    elements hidden for determinism
  --render-crawl                         discover SPA routes by rendering pages
  --pages list.txt                       use exactly these URLs (no crawl)
  --baseline <run-dir>                   regressions against a previous run
  --browser-path chrome=/path,old=/x     --portable-dir <dir>   (in addition to PortableApps.com and LiberKey, auto-scanned on all drives)
  --authorized                           the site is yours (full crawl on a public host)
  --out oglinda-out  --inline  --lang <code>  --fail error|warn  --headed  --no-robots(!)`;
const HELP_CMDS = [['discover', '', 'h_discover'], ['crawl', '<url>', 'h_crawl'], ['run', '<url> [options]', 'h_run'], ['report', '<run-dir>', 'h_report'], ['lan', '<url>', 'h_lan'], ['claim', '<origin>', 'h_claim'], ['doctor', '', 'h_doctor'], ['selftest', '', 'h_selftest']];
function helpText(lang) {
  const t = tr(lang || 'en'); const rows = HELP_CMDS.map(([c, a, k]) => `  ${('oglinda ' + c + ' ' + a).padEnd(34)} ${t(k)}`).join('\n');
  return `OGLINDA 0.1.0 — Apache-2.0\n\n${rows}\n\n${t('h_opts')}\n${HELP_OPTS}`;
}

export async function main(argv) {
  const o = parseArgs(argv); const cmd = o._.shift(); o.lang = o.lang && o.lang !== true ? o.lang : detectLang(); const t = tr(o.lang);
  const log = (s) => { if (!o.quiet) console.error(s); };
  if (!cmd || o.help || cmd === 'help') { console.log(helpText(o.lang)); return 0; }
  const extra = Object.fromEntries(list(o['browser-path'], []).map((s) => s.split(/=(.*)/s, 2)));
  if (cmd === 'discover') {
    const f = await discover({ extra, portableDirs: list(o['portable-dir'], []) });
    if (o.json) console.log(JSON.stringify(f, null, 2)); else if (!f.length) console.log(t('none_found')); else for (const b of f) console.log(`${b.id.padEnd(14)} ${b.family.padEnd(9)} ${(b.version || '?').padEnd(14)} ${b.exe}`);
    return 0;
  }
  if (cmd === 'crawl') {
    const r = await crawl(need(o), { max: +o.max || 200, authorized: !!o.authorized, noRobots: !!o['no-robots'] }, log);
    if (o.json) console.log(JSON.stringify(r, null, 2));
    else { for (const c of r.clusters) console.log(t('c_cluster', { id: c.id, n: String(c.size).padStart(4), p: c.pattern.padEnd(28), r: c.reps.map((u) => new URL(u).pathname).join(', ') })); console.log('\n' + t('c_sum', { n: r.pages.length, c: r.clusters.length, r: r.reps.length, s: r.robots.disallowedSkipped })); }
    return 0;
  }
  if (cmd === 'run') {
    const r = await run(need(o), o, log);
    console.log(`\n${t('done', { e: r.counts.error, w: r.counts.warn, i: r.counts.info })}\n${t('raport')}: ${path.join(r.runDir, 'report.html')}`);
    const bad = o.fail === 'warn' ? r.counts.error + r.counts.warn : o.fail ? r.counts.error : 0;
    return bad ? 1 : 0;
  }
  if (cmd === 'report') {
    const dir = path.resolve(o._[0] || (await readFile(path.join(o.out || 'oglinda-out', 'latest.txt'), 'utf8')).trim());
    const data = JSON.parse(await readFile(path.join(dir, 'data.json'), 'utf8'));
    await writeFile(path.join(dir, 'report.html'), await renderReport(data, { dir, inline: !!o.inline, lang: o.lang || data.meta.lang }));
    console.log(path.join(dir, 'report.html')); return 0;
  }
  if (cmd === 'claim') { const origin = new URL(need(o)).origin; const c = await makeClaim(origin); console.log(t('c_claim', { url: c.url, token: c.token, origin })); return 0; }
  if (cmd === 'lan') {
    const s = await startLan({ target: need(o), port: +o.port || 7117, bind: o.bind || '0.0.0.0', out: o.out || 'oglinda-out', max: +o.max || 60, lang: o.lang, log });
    console.log('\n' + t('c_lan', { urls: s.urls.map((u) => '  ' + u).join('\n'), pin: s.pin, n: s.plan.paths.length, dir: path.resolve(o.out || 'oglinda-out', 'devices') }));
    await new Promise(() => {}); return 0;
  }
  if (cmd === 'doctor') { const { doctor } = await import('./doctor.mjs'); return doctor(log); }
  if (cmd === 'selftest') { const { selftest } = await import('../test/selftest.mjs'); return selftest(log); }
  console.error(helpText(o.lang)); return 2;
}
const need = (o) => { const u = o._[0]; if (!u) throw new Error('missing URL'); return /^[a-z]+:\/\//i.test(u) ? u : 'https://' + u; };
