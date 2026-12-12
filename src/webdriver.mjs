// WebKit adapter over classic W3C WebDriver (public standard): the local `safaridriver` (macOS) or `WebKitWebDriver` + MiniBrowser (WebKitGTK, Linux).
// STATUS: experimental — covered by test/mock-webdriver.mjs (fake server); NOT verified on a real Safari (needs macOS
// with "Allow Remote Automation" enabled: `safaridriver --enable`).
// Protocol limits (no CDP / BiDi): no colour-scheme, language, print, forced-colors, reduced-motion, JS-off, DPR or
// mobile emulation, and no network/console events. The runner therefore only schedules default-mode, light, desktop,
// no-lang cells for this family. The prelude (seeded Math.random, animation freeze, frame counter) is injected right
// after load, so errors thrown during page load are not captured.
import { spawn } from 'node:child_process';
import net from 'node:net';
import { sleep } from './util.mjs';
import { preludeSource } from './probe.mjs';
import { decodePng, encodePng } from './png.mjs';

const EL = 'element-6066-11e4-a52e-4f735466cecf';
const freePort = () => new Promise((res, rej) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); s.on('error', rej); });

// MiniBrowser ships next to WebKitWebDriver (or under /usr/lib/<arch>/webkit2gtk-*/ when the driver is symlinked into /usr/bin)
async function findMiniBrowser(driver) {
  const { access, realpath } = await import('node:fs/promises'); const path = await import('node:path');
  const dirs = new Set(); try { dirs.add(path.dirname(await realpath(driver))); } catch {} dirs.add(path.dirname(driver));
  const { readdir } = await import('node:fs/promises');
  for (const base of ['/usr/lib', '/usr/lib64', '/usr/libexec']) {
    let subs = []; try { subs = await readdir(base); } catch {}
    for (const sub of subs) { // /usr/lib/<arch-triplet>/webkit2gtk-4.x and /usr/lib64|libexec/webkit2gtk-4.x
      for (const root of [path.join(base, sub), base]) { try { for (const w of await readdir(root)) if (/^webkit2gtk-4\./.test(w)) dirs.add(path.join(root, w)); } catch {} }
    }
  }
  for (const d of dirs) { const p = path.join(d, 'MiniBrowser'); try { await access(p); return p; } catch {} }
  return 'MiniBrowser';
}

export async function launchWebkit(spec, o = {}) {
  const port = await freePort();
  const gtkDriver = spec.id === 'webkitgtk' || /WebKitWebDriver/i.test(spec.exe);
  const proc = spawn(spec.exe, gtkDriver ? [`--port=${port}`] : ['--port', String(port)], { stdio: ['ignore', 'ignore', 'pipe'] });
  let errTxt = ''; proc.stderr.on('data', (d) => { errTxt = (errTxt + d).slice(-1500); });
  const base = `http://127.0.0.1:${port}`;
  const call = async (method, p, body) => {
    const r = await fetch(base + p, { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.value?.error) throw new Error(j.value?.message || j.value?.error || `HTTP ${r.status}`);
    return j.value;
  };
  let ready = false;
  for (let i = 0; i < 100 && !ready; i++) {
    if (proc.exitCode !== null) throw new Error('WebDriver server exited: ' + errTxt.slice(-300));
    try { await call('GET', '/status'); ready = true; } catch { await sleep(100); }
  }
  if (!ready) { proc.kill(); throw new Error('WebDriver server did not start'); }
  let sess;
  const isGtk = gtkDriver;
  const caps = isGtk
    ? { browserName: 'MiniBrowser', pageLoadStrategy: 'normal', 'webkitgtk:browserOptions': { binary: await findMiniBrowser(spec.exe), args: ['--automation'] } }
    : { browserName: 'safari', pageLoadStrategy: 'normal' };
  try { sess = await call('POST', '/session', { capabilities: { alwaysMatch: caps } }); }
  catch (e) { proc.kill(); throw new Error(e.message + (isGtk ? ' (needs a display: run under xvfb-run on a headless machine)' : ' (enable with: safaridriver --enable; Safari → Develop → Allow Remote Automation)')); }
  const S = `/session/${sess.sessionId}`;
  const sc = (method, p, body) => call(method, S + p, body);
  await sc('POST', '/timeouts', { script: 60000, pageLoad: 60000 }).catch(() => {});
  const asyncWrap = (expr) => `const cb=arguments[arguments.length-1];(async()=>JSON.stringify(await (${expr})))().then(cb,(e)=>cb('__OGERR__'+(e&&e.message||e)));`;
  return {
    family: 'webkit', proc, version: (isGtk ? 'WebKitGTK ' : 'Safari ') + (sess.capabilities?.browserVersion || ''), userAgent: '',
    async open(p) {
      const w = await sc('POST', '/window/new', { type: 'window' });
      await sc('POST', '/window', { handle: w.handle });
      const log = []; let status = null; const handle = w.handle;
      const run = async (expr) => {
        const r = await sc('POST', '/execute/async', { script: asyncWrap(expr), args: [] });
        if (typeof r === 'string' && r.startsWith('__OGERR__')) throw new Error(r.slice(9));
        return r === null || r === undefined ? undefined : JSON.parse(r);
      };
      const drain = async () => { try { const e = await run('(()=>{const a=window.__ogErr||[];window.__ogErr=[];return a})()'); for (const t of e || []) log.push({ k: 'exception', text: String(t).slice(0, 300) }); } catch {} };
      const fitViewport = async () => { // window rect != viewport, and resizing is asynchronous: iterate with settle time
        let r = await sc('POST', '/window/rect', { width: p.vp.w, height: p.vp.h + 120 });
        for (let i = 0; i < 6; i++) {
          await sleep(i ? 200 : 120);
          const m = await run('({w:innerWidth,h:innerHeight})').catch(() => null); if (!m) return;
          if (m.w === p.vp.w && m.h === p.vp.h) return;
          r = await sc('GET', '/window/rect');
          await sc('POST', '/window/rect', { width: Math.max(1, r.width + (p.vp.w - m.w)), height: Math.max(1, r.height + (p.vp.h - m.h)) });
        }
      };
      await fitViewport().catch(() => {});
      await sleep(150); const actualVp = await run('({w:innerWidth,h:innerHeight})').catch(() => null);
      return {
        log, actualVp, get status() { return status; },
        async goto(url, timeout = 30000) {
          await Promise.race([sc('POST', '/url', { url }), sleep(timeout).then(() => { throw new Error('load timeout'); })]);
          await run(`(()=>{window.__ogErr=[];addEventListener('error',(e)=>window.__ogErr.push(e.message));addEventListener('unhandledrejection',(e)=>window.__ogErr.push('unhandled rejection: '+(e.reason&&e.reason.message||e.reason)));})()`).catch(() => {});
          await run(`(()=>{${preludeSource(p.cfg || {})}})()`).catch(() => {});
          await run(`(()=>{const st=document.createElement('style');st.textContent='::-webkit-scrollbar{display:none}html{scrollbar-width:none}';document.documentElement.appendChild(st)})()`).catch(() => {}); // overlay scrollbars would show up in the screenshots
          status = await run('fetch(location.href,{method:"HEAD",cache:"no-store"}).then(r=>r.status)').catch(() => null);
        },
        async idle(quiet = 500, max = 8000) { // no network events: wait until the resource list stops growing
          const t0 = Date.now(); let n = -1, since = Date.now();
          while (Date.now() - t0 < max) { const c = await run('performance.getEntriesByType("resource").length').catch(() => n); if (c !== n) { n = c; since = Date.now(); } else if (Date.now() - since > quiet) { await drain(); return true; } await sleep(100); }
          await drain(); return false;
        },
        async eval(expr) { return run(expr); },
        async screenshot(maxH = 6000) {
          // The element screenshot of <html> is unreliable in WebKitGTK (black band), so: viewport shots, scrolled and stitched.
          // position:fixed/sticky elements repeat in every slice (known limitation of scroll-stitching).
          await drain();
          const shot = async () => decodePng(Buffer.from(await sc('GET', '/screenshot'), 'base64'));
          const m = await run('({h:Math.ceil(Math.max(document.documentElement.scrollHeight,document.body?document.body.scrollHeight:0)),vh:innerHeight,vw:innerWidth})');
          const total = Math.max(1, Math.min(m.h, maxH));
          const scrollTo = async (y) => run(`(async()=>{scrollTo(0,${y});await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));return Math.round(scrollY)})()`);
          await scrollTo(0); await sleep(60);
          let t = await shot(); const sc_ = t.w / m.vw; const W = t.w, H = Math.round(total * sc_);
          if (total <= m.vh) { await scrollTo(0); const png = H >= t.h ? encodePng(t.w, t.h, t.data) : encodePng(W, H, t.data.subarray(0, W * H * 4)); return { png, cssH: m.h, truncated: m.h > maxH }; }
          // fixed/sticky elements would repeat in every slice: after the first slice they are hidden (a full-page shot shows them once, at the top)
          await run(`(()=>{for(const e of document.querySelectorAll('*')){const p=getComputedStyle(e).position;if(p==='fixed'||p==='sticky'){e.setAttribute('data-og-vis',e.style.visibility||'-');e.style.setProperty('visibility','hidden','important')}}})()`).catch(() => {});
          const out = new Uint8Array(W * H * 4); let filled = 0;
          for (let y = 0; filled < H; y = Math.min(y + m.vh, Math.max(0, total - m.vh))) {
            const ay = (await scrollTo(y)) ?? y; await sleep(60); if (filled) t = await shot();
            const start = Math.round(ay * sc_); const from = filled - start; // first row of this tile that is still missing
            const rows = Math.min(t.h - from, H - filled); if (rows <= 0 || from < 0) { if (from < 0) { filled = start; continue; } break; }
            out.set(t.data.subarray(from * W * 4, (from + rows) * W * 4), filled * W * 4); filled += rows;
            if (y >= total - m.vh) break;
          }
          await run(`(()=>{for(const e of document.querySelectorAll('[data-og-vis]')){const v=e.getAttribute('data-og-vis');e.style.removeProperty('visibility');if(v!=='-')e.style.visibility=v;e.removeAttribute('data-og-vis')}})()`).catch(() => {});
          await scrollTo(0);
          return { png: encodePng(W, H, out), cssH: m.h, truncated: m.h > maxH };
        },
        async close() { try { await sc('DELETE', '/window'); const hs = await sc('GET', '/window/handles'); if (hs[0]) await sc('POST', '/window', { handle: hs[0] }); } catch {} void handle; },
      };
    },
    async close() { try { await call('DELETE', S); } catch {} setTimeout(() => proc.kill('SIGKILL'), 1000).unref(); await sleep(100); },
  };
}
