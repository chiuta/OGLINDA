// Gecko (Firefox) adapter over W3C WebDriver BiDi (public standard).
// STATUS: experimental — verified against Firefox 162 (headless, Linux) on the local fixture; protocol flow also covered by test/mock-bidi.mjs. WebGL is unavailable in headless Firefox without GPU.
// Per-launch preferences carry colour scheme / language / JS / reduced motion, so the runner launches one Firefox per
// distinct combination (see engineKey in run.mjs).
import { spawn } from 'node:child_process';
import net from 'node:net';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { sleep } from './util.mjs';
import { preludeSource } from './probe.mjs';

const freePort = () => new Promise((res, rej) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); s.on('error', rej); });

export async function launchGecko(spec, o = {}, prefsIn = {}) {
  const dir = await mkdtemp(path.join(tmpdir(), 'oglinda-ff-'));
  const prefs = {
    'browser.shell.checkDefaultBrowser': false, 'datareporting.policy.dataSubmissionEnabled': false, 'app.update.auto': false,
    'toolkit.telemetry.enabled': false, 'browser.startup.page': 0, 'layout.css.prefers-color-scheme.content-override': prefsIn.scheme === 'dark' ? 0 : 1,
    'intl.accept_languages': prefsIn.lang || 'en-US', 'ui.prefersReducedMotion': prefsIn.reducedMotion ? 1 : 0, 'javascript.enabled': !prefsIn.noJs,
    'privacy.resistFingerprinting': false, ...(prefsIn.forcedColors ? { 'browser.display.document_color_use': 2, 'ui.useAccessibilityTheme': 1 } : {}), 'media.autoplay.default': 5,
  };
  await writeFile(path.join(dir, 'user.js'), Object.entries(prefs).map(([k, v]) => `user_pref(${JSON.stringify(k)}, ${JSON.stringify(v)});`).join('\n'));
  const port = await freePort();
  const args = ['--no-remote', '--profile', dir, `--remote-debugging-port=${port}`];
  if (!o.headed) args.unshift('--headless');
  const proc = spawn(spec.exe, args, { stdio: ['ignore', 'ignore', 'pipe'] });
  let errTxt = ''; proc.stderr.on('data', (d) => { errTxt = (errTxt + d).slice(-2000); });
  let ws = null;
  for (let i = 0; i < 150 && !ws; i++) {
    if (proc.exitCode !== null) throw new Error('Firefox exited: ' + errTxt.slice(-300));
    try { ws = await new Promise((res, rej) => { const w = new WebSocket(`ws://127.0.0.1:${port}/session`); w.addEventListener('open', () => res(w)); w.addEventListener('error', () => rej(new Error('x'))); }); } catch { await sleep(200); }
  }
  if (!ws) { proc.kill(); throw new Error('cannot connect to WebDriver BiDi'); }
  let id = 0; const pend = new Map(); const listeners = [];
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.type === 'error' ? p.rej(new Error(m.message || m.error)) : p.res(m.result); }
    else if (m.method) for (const l of listeners) l(m.method, m.params);
  });
  const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pend.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
  const sess = await send('session.new', { capabilities: {} });
  await send('session.subscribe', { events: ['log.entryAdded', 'network.responseCompleted', 'network.fetchError'] });
  return {
    family: 'gecko', proc, version: 'Firefox ' + (sess.capabilities?.browserVersion || ''), userAgent: sess.capabilities?.userAgent || '',
    async open(p) {
      const { context } = await send('browsingContext.create', { type: 'window' });
      await send('browsingContext.activate', { context }).catch(() => {}); // foreground tab: background tabs get rAF throttled
      const log = []; let status = null, lastNet = Date.now(); let mainUrl = null;
      listeners.push((m, a) => {
        if (m === 'log.entryAdded' && a.level === 'error' && a.source?.context === context) log.push({ k: a.type === 'javascript' ? 'exception' : 'console', text: String(a.text).slice(0, 300) });
        else if (m === 'network.responseCompleted' && a.context === context) { lastNet = Date.now(); const st = a.response?.status, u = a.response?.url; if (u === mainUrl && status === null) status = st; else if (st >= 400 && !/favicon\.ico/.test(u)) log.push({ k: 'http', text: `${st} ${u}`.slice(0, 200) }); }
        else if (m === 'network.fetchError' && a.context === context) { lastNet = Date.now(); log.push({ k: 'netfail', text: a.errorText }); }
      });
      await send('browsingContext.setViewport', { context, viewport: { width: p.vp.w, height: p.vp.h }, devicePixelRatio: p.vp.dpr });
      await send('script.addPreloadScript', { functionDeclaration: `()=>{${preludeSource(p.cfg || {})}}`, contexts: [context] }).catch(() => {});
      return {
        log, get status() { return status; },
        async goto(url, timeout = 30000) { mainUrl = url; await Promise.race([send('browsingContext.navigate', { context, url, wait: 'complete' }), sleep(timeout).then(() => { throw new Error('load timeout'); })]); },
        async idle(quiet = 500, max = 8000) { const t0 = Date.now(); while (Date.now() - t0 < max) { if (Date.now() - lastNet > quiet) return true; await sleep(100); } return false; },
        async eval(expr) {
          const r = await send('script.evaluate', { expression: `(async()=>JSON.stringify(await (${expr})))()`, target: { context }, awaitPromise: true, resultOwnership: 'none' });
          if (r.type === 'exception') throw new Error(r.exceptionDetails?.text || 'exception');
          return r.result.value === undefined ? undefined : JSON.parse(r.result.value);
        },
        async screenshot() { const r = await send('browsingContext.captureScreenshot', { context, origin: 'document' }); return { png: Buffer.from(r.data, 'base64'), cssH: 0, truncated: false }; },
        async close() { try { await send('browsingContext.close', { context }); } catch {} },
      };
    },
    async close() { try { await send('browser.close'); } catch {} try { ws.close(); } catch {} setTimeout(() => proc.kill('SIGKILL'), 1500).unref(); await sleep(200); await rm(dir, { recursive: true, force: true, maxRetries: 3 }).catch(() => {}); },
  };
}
