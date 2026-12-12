// Chromium-family adapter (Chrome, Edge, Brave, Vivaldi, Opera, Chromium, portable builds) over the public
// Chrome DevTools Protocol. Uses Node's built-in WebSocket: zero dependencies.
import { spawn } from 'node:child_process';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { sleep } from './util.mjs';
import { preludeSource } from './probe.mjs';

class Conn {
  constructor(ws) {
    this.ws = ws; this.id = 0; this.pending = new Map(); this.handlers = new Map(); this.closed = false;
    ws.addEventListener('message', (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id) { const p = this.pending.get(m.id); if (p) { this.pending.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); } }
      else if (m.method) for (const h of this.handlers.get(m.sessionId || '') || []) h(m.method, m.params);
    });
    ws.addEventListener('close', () => { this.closed = true; for (const p of this.pending.values()) p.rej(new Error('connection closed')); this.pending.clear(); });
  }
  send(method, params = {}, sessionId) {
    if (this.closed) return Promise.reject(new Error('connection closed'));
    const id = ++this.id; const msg = { id, method, params }; if (sessionId) msg.sessionId = sessionId;
    return new Promise((res, rej) => { this.pending.set(id, { res, rej }); this.ws.send(JSON.stringify(msg)); });
  }
  on(sessionId, h) { (this.handlers.get(sessionId) || this.handlers.set(sessionId, []).get(sessionId)).push(h); }
  off(sessionId) { this.handlers.delete(sessionId); }
}

const openWs = (url) => new Promise((res, rej) => { const ws = new WebSocket(url); ws.addEventListener('open', () => res(ws)); ws.addEventListener('error', () => rej(new Error('WebSocket: ' + url))); });

export const VARIANTS = {
  nowebgl: { desc: 'no WebGL/3D (GPU missing or blocked)', args: ['--disable-3d-apis'], emulated: true },
  nogpu: { desc: 'no GPU acceleration', args: ['--disable-gpu', '--disable-gpu-compositing'], emulated: true },
  lowend: { desc: '4× slower CPU + slow 4G network', cpu: 4, net: 'slow4g', emulated: true },
  legacyua: { desc: 'User-Agent vechi (doar antet; indicativ)', ua: 'Mozilla/5.0 (Windows NT 6.1; WOW64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/80.0.3987.162 Safari/537.36', emulated: true },
};

export async function launchChromium(spec, o = {}) {
  const dir = await mkdtemp(path.join(tmpdir(), 'oglinda-'));
  const soft = o.softGl ?? (process.platform === 'linux' && !process.env.DISPLAY);
  const args = ['--remote-debugging-port=0', `--user-data-dir=${dir}`, '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
    '--disable-extensions', '--disable-sync', '--disable-component-update', '--mute-audio', '--disable-dev-shm-usage', '--password-store=basic', '--use-mock-keychain',
    '--disable-features=Translate,MediaRouter', '--force-color-profile=srgb', '--font-render-hinting=none'];
  if (!o.headed) args.push('--headless=new');
  if (!o.keepScrollbars) args.push('--hide-scrollbars');
  if (typeof process.getuid === 'function' && process.getuid() === 0 || process.env.OGLINDA_NO_SANDBOX) args.push('--no-sandbox');
  if (soft) args.push('--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist');
  args.push(...(spec.variant?.args || []), 'about:blank');
  const proc = spawn(spec.exe, args, { stdio: ['ignore', 'ignore', 'pipe'] });
  let errTxt = ''; proc.stderr.on('data', (d) => { errTxt = (errTxt + d).slice(-2000); });
  let wsUrl = null;
  for (let i = 0; i < 150 && !wsUrl; i++) {
    if (proc.exitCode !== null) throw new Error('browser exited: ' + errTxt.split('\n').slice(-3).join(' '));
    try { const [port, p] = (await readFile(path.join(dir, 'DevToolsActivePort'), 'utf8')).split('\n'); if (port && p) wsUrl = `ws://127.0.0.1:${port}${p}`; } catch {}
    if (!wsUrl) await sleep(100);
  }
  if (!wsUrl) { proc.kill(); throw new Error('DevToolsActivePort missing: ' + errTxt.slice(-300)); }
  const conn = new Conn(await openWs(wsUrl));
  const ver = await conn.send('Browser.getVersion');
  const b = {
    family: 'chromium', conn, proc, version: ver.product, userAgent: ver.userAgent,
    async open(p) { return openPage(conn, spec, p); },
    async close() { try { await conn.send('Browser.close'); } catch {} try { conn.ws.close(); } catch {} setTimeout(() => proc.kill('SIGKILL'), 1500).unref(); await sleep(200); await rm(dir, { recursive: true, force: true, maxRetries: 3 }).catch(() => {}); },
  };
  return b;
}

const NET = { slow4g: { offline: false, latency: 150, downloadThroughput: 200000, uploadThroughput: 94000 } };

async function openPage(c, spec, p) {
  const { browserContextId } = await c.send('Target.createBrowserContext', { disposeOnDetach: true });
  const { targetId } = await c.send('Target.createTarget', { url: 'about:blank', browserContextId, width: p.vp.w, height: p.vp.h });
  const { sessionId } = await c.send('Target.attachToTarget', { targetId, flatten: true });
  const s = (m, a) => c.send(m, a, sessionId);
  const log = []; const inflight = new Set(); let docStatus = null, mainReq = null, lastNet = Date.now();
  c.on(sessionId, (m, a) => {
    if (m === 'Runtime.consoleAPICalled' && (a.type === 'error' || a.type === 'assert')) log.push({ k: 'console', text: a.args.map((x) => x.value ?? x.description ?? '').join(' ').slice(0, 300) });
    else if (m === 'Runtime.exceptionThrown') log.push({ k: 'exception', text: (a.exceptionDetails.exception?.description || a.exceptionDetails.text || '').split('\n')[0].slice(0, 300) });
    else if (m === 'Log.entryAdded' && a.entry.level === 'error') log.push({ k: 'log', text: `${a.entry.text} ${a.entry.url || ''}`.slice(0, 300) });
    else if (m === 'Network.requestWillBeSent') { if (!['WebSocket', 'EventSource'].includes(a.type)) inflight.add(a.requestId); if (a.type === 'Document' && !mainReq) mainReq = a.requestId; lastNet = Date.now(); }
    else if (m === 'Network.loadingFinished') { inflight.delete(a.requestId); lastNet = Date.now(); }
    else if (m === 'Network.loadingFailed') { inflight.delete(a.requestId); lastNet = Date.now(); if (!a.canceled && !/ERR_BLOCKED_BY_CLIENT/.test(a.errorText)) log.push({ k: 'netfail', text: `${a.errorText} (${a.type})` }); }
    else if (m === 'Network.responseReceived') {
      if (a.type === 'Document' && a.requestId === mainReq) docStatus = a.response.status;
      else if (a.response.status >= 400 && !/favicon\.ico/.test(a.response.url)) log.push({ k: 'http', text: `${a.response.status} ${a.response.url.slice(0, 200)}` });
    }
  });
  for (const d of ['Page', 'Runtime', 'Log', 'Network']) await s(d + '.enable');
  await s('Emulation.setDeviceMetricsOverride', { width: p.vp.w, height: p.vp.h, deviceScaleFactor: p.vp.dpr, mobile: !!p.mobile, screenOrientation: { type: p.vp.w > p.vp.h ? 'landscapePrimary' : 'portraitPrimary', angle: 0 } });
  if (p.mobile) { try { await s('Emulation.setTouchEmulationEnabled', { enabled: true }); } catch {} }
  const ua = p.ua || spec.variant?.ua;
  const hdr = p.lang ? { acceptLanguage: p.lang } : {};
  if (ua || p.lang) await s('Emulation.setUserAgentOverride', { userAgent: ua || (await c.send('Browser.getVersion')).userAgent.replace('HeadlessChrome', 'Chrome'), ...hdr });
  if (p.lang) { await s('Network.setExtraHTTPHeaders', { headers: { 'Accept-Language': p.lang } }); try { await s('Emulation.setLocaleOverride', { locale: p.lang }); } catch {} }
  const feats = [{ name: 'prefers-color-scheme', value: p.scheme || 'light' }];
  if (p.reducedMotion) feats.push({ name: 'prefers-reduced-motion', value: 'reduce' });
  if (p.forcedColors) feats.push({ name: 'forced-colors', value: 'active' });
  await s('Emulation.setEmulatedMedia', { media: p.print ? 'print' : '', features: feats });
  if (p.cpu || spec.variant?.cpu) await s('Emulation.setCPUThrottlingRate', { rate: p.cpu || spec.variant.cpu });
  const net = p.net || spec.variant?.net; if (net) await s('Network.emulateNetworkConditions', NET[net]);
  if (p.block?.length) await s('Network.setBlockedURLs', { urls: p.block });
  if (p.noJs) await s('Emulation.setScriptExecutionDisabled', { value: true });
  await s('Page.addScriptToEvaluateOnNewDocument', { source: preludeSource(p.cfg || {}) });

  const page = {
    log, get status() { return docStatus; },
    async goto(url, timeout = 30000) {
      const loaded = new Promise((res) => { const h = (m) => { if (m === 'Page.loadEventFired') res(true); }; c.on(sessionId, h); setTimeout(() => res(false), timeout); });
      const r = await s('Page.navigate', { url });
      if (r.errorText) throw new Error(r.errorText);
      if (!(await loaded)) throw new Error('load timeout (' + timeout + ' ms)');
    },
    async idle(quiet = 500, max = 8000) { const t0 = Date.now(); while (Date.now() - t0 < max) { if (inflight.size === 0 && Date.now() - lastNet > quiet) return true; await sleep(100); } return false; },
    async eval(expr, timeout = 20000) {
      const r = await Promise.race([s('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, allowUnsafeEvalBlockedByCSP: true }), sleep(timeout).then(() => { throw new Error('evaluation timeout'); })]);
      if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception?.description || r.exceptionDetails.text || 'exception').split('\n')[0]);
      return r.result.value;
    },
    async screenshot(maxH = 6000) {
      const m = await s('Page.getLayoutMetrics'); const cs = m.cssContentSize || m.contentSize;
      const w = Math.max(1, Math.ceil(cs.width)), h = Math.min(Math.max(1, Math.ceil(cs.height)), maxH);
      const { data } = await s('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: w, height: h, scale: 1 } });
      return { png: Buffer.from(data, 'base64'), cssH: Math.ceil(cs.height), truncated: Math.ceil(cs.height) > maxH };
    },
    async close() { c.off(sessionId); try { await c.send('Target.closeTarget', { targetId }); } catch {} try { await c.send('Target.disposeBrowserContext', { browserContextId }); } catch {} },
  };
  return page;
}
