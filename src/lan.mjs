// LAN device agent: lets ANY browser on your own network (an old iPhone, a smart TV, a Kindle…) take part in the test.
// The tool runs a small local server that (1) serves an agent page and (2) forwards everything else to YOUR site
// (a same-origin reverse proxy, so the agent can instrument pages). Nothing here touches GitHub or any third party.
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { crawl } from './crawl.mjs';
import { mayServe } from './claim.mjs';
import { collectFn, preludeSource } from './probe.mjs';
import { buildApiProbe, buildCssProbe, buildSynProbe, classifyCss } from './features.mjs';
import { sha } from './util.mjs';
import { dict, RTL } from './i18n.mjs';

const HOP = new Set(['connection', 'keep-alive', 'transfer-encoding', 'upgrade', 'content-length', 'content-encoding', 'content-security-policy', 'content-security-policy-report-only', 'strict-transport-security', 'x-frame-options', 'set-cookie']);

export const lanAddresses = () => Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i.address);

export async function startLan({ target, port = 7117, bind = '0.0.0.0', out = 'oglinda-out', max = 60, lang = 'en', log = () => {} }) {
  const AL = JSON.stringify({ start: dict(lang).a_start, sending: dict(lang).a_sending, done: dict(lang).a_done, error: dict(lang).a_error, rtl: RTL.has(lang), lang });
  const T = new URL(target);
  if (!(await mayServe(T.origin))) throw new Error(`The LAN proxy only serves local/private or claimed sites: run “oglinda claim ${T.origin}”, publish the token at /.well-known/oglinda.txt and retry.`);
  const site = await crawl(target, { max, authorized: true, delay: 50 }, log);
  const paths = site.reps.map((u) => { const x = new URL(u); return x.pathname + x.search; }).filter((p) => !p.startsWith('/__oglinda')).slice(0, 40);
  const plan = { name: T.host, paths, css: buildCssProbe(site.css.sel, site.css.decl), api: buildApiProbe(site.used.api), syn: buildSynProbe(site.used.syn) };
  const pin = randomBytes(4).toString('hex'); const devDir = path.resolve(out, 'devices'); await mkdir(devDir, { recursive: true });

  const server = http.createServer(async (req, res) => {
    try {
      const u = new URL(req.url, 'http://x');
      const cookies = Object.fromEntries((req.headers.cookie || '').split(/;\s*/).filter(Boolean).map((c) => c.split(/=(.*)/s, 2)));
      if (u.pathname === '/__oglinda/agent' && u.searchParams.get('k') === pin) { res.setHeader('set-cookie', `og=${pin}; Path=/; HttpOnly; SameSite=Lax`); }
      else if (cookies.og !== pin) { res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' }); return res.end('OGLINDA: access denied — open the address printed in the console (it contains the PIN).'); }
      if (u.pathname === '/__oglinda/agent') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'set-cookie': `og=${pin}; Path=/; HttpOnly; SameSite=Lax`, 'cache-control': 'no-store' }); return res.end(agentHtml(AL)); }
      if (u.pathname === '/__oglinda/plan.json') return json(res, plan);
      if (u.pathname === '/__oglinda/hook.js') return js(res, preludeSource({ seed: 1 }));
      if (u.pathname === '/__oglinda/collect.js') return js(res, 'window.__ogCollect=' + collectFn + ';');
      if (u.pathname === '/__oglinda/report' && req.method === 'POST') {
        const b = JSON.parse((await body(req)).toString('utf8'));
        const id = sha(b.device.ua + b.device.screen + b.device.time, 8);
        const items = [];
        try { items.push(...classifyCss(b.probes.css, site.css)); } catch {}
        for (const [n, ok] of Object.entries(b.probes.api?.r || {})) if (!ok) items.push({ sev: 'warn', kind: 'api', name: n, note: b.probes.api.secure ? undefined : 'insecure' });
        for (const [n, ok] of Object.entries(b.probes.syn || {})) if (!ok) items.push({ sev: 'error', kind: 'syntax', name: n });
        const rec = { id, device: b.device, features: items, pages: b.pages.map((p) => ({ ...p, shots: [] })) };
        await writeFile(path.join(devDir, `${id}.json`), JSON.stringify(rec));
        log(`  dispozitiv: ${b.device.ua.slice(0, 70)} → ${b.pages.length} pages, ${items.length} feature differences`);
        return json(res, { id });
      }
      if (u.pathname === '/__oglinda/upload' && req.method === 'POST') {
        const id = u.searchParams.get('id').replace(/\W/g, ''), i = +u.searchParams.get('i') | 0; const buf = await body(req, 20e6);
        const ext = buf[0] === 0x89 ? 'png' : buf[0] === 0xff ? 'jpg' : 'bin'; await mkdir(path.join(devDir, id), { recursive: true });
        const f = path.join(devDir, id, `${i}.${ext}`); await writeFile(f, buf); return json(res, { ok: true, file: f });
      }
      await proxy(req, res, T);
    } catch (e) { if (!res.headersSent) res.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' }); res.end('OGLINDA proxy: ' + e.message); }
  });
  await new Promise((r, j) => { server.once('error', j); server.listen(port, bind, r); });
  const real = server.address().port;
  const urls = (bind === '0.0.0.0' ? [...lanAddresses(), '127.0.0.1'] : [bind]).map((a) => `http://${a}:${real}/__oglinda/agent?k=${pin}`);
  return { server, pin, port: real, urls, plan, close: () => new Promise((r) => server.close(r)) };
}

const json = (res, o) => { res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(o)); };
const js = (res, s) => { res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' }); res.end(s); };
const body = (req, max = 5e6) => new Promise((res, rej) => { const a = []; let n = 0; req.on('data', (d) => { n += d.length; if (n > max) { rej(new Error('prea mare')); req.destroy(); } else a.push(d); }); req.on('end', () => res(Buffer.concat(a))); req.on('error', rej); });

async function proxy(req, res, T) {
  const headers = { 'accept-encoding': 'identity' };
  for (const k of ['accept', 'accept-language', 'user-agent', 'content-type', 'range']) if (req.headers[k]) headers[k] = req.headers[k];
  if (req.headers.cookie) headers.cookie = req.headers.cookie.split(/;\s*/).filter((c) => !c.startsWith('og=')).join('; ');
  const hasBody = !['GET', 'HEAD'].includes(req.method);
  // Destinația rămâne MEREU pe originea țintei: „//alt-host/x” sau o cerere în formă absolută („GET http://alt-host/”)
  // nu trebuie să transforme agentul LAN într-un proxy deschis către alte gazde (inclusiv 127.0.0.1 al acestui calculator).
  const asked = new URL(req.url, 'http://x'); const dest = new URL(T.origin); dest.pathname = asked.pathname; dest.search = asked.search;
  if (dest.origin !== T.origin) throw new Error('destination outside the tested site');
  const r = await fetch(dest, { method: req.method, headers, body: hasBody ? await body(req) : undefined, redirect: 'manual' });
  const out = {};
  for (const [k, v] of r.headers) if (!HOP.has(k.toLowerCase())) out[k] = v;
  if (out.location) out.location = out.location.replace(T.origin, '');
  const sc = r.headers.getSetCookie().map((c) => c.replace(/;\s*Domain=[^;]*/i, '').replace(/;\s*Secure/i, ''));
  if (sc.length) out['set-cookie'] = sc;
  const ct = r.headers.get('content-type') || '';
  if (/html|css|javascript/.test(ct)) {
    let t = await r.text(); t = t.split(T.origin).join('');
    if (/html/.test(ct)) t = /<head[^>]*>/i.test(t) ? t.replace(/<head[^>]*>/i, (m) => m + '<script src="/__oglinda/hook.js"></script>') : '<script src="/__oglinda/hook.js"></script>' + t;
    res.writeHead(r.status, out); return res.end(t);
  }
  res.writeHead(r.status, out); res.end(Buffer.from(await r.arrayBuffer()));
}

function agentHtml(AL) {
  return `<!doctype html><html lang="${JSON.parse(AL).lang}" dir="${JSON.parse(AL).rtl ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>OGLINDA agent</title>
<style>html,body{margin:0;height:100%;font:14px system-ui,sans-serif}iframe{position:fixed;inset:0;width:100vw;height:100vh;border:0;background:#fff}
#p{position:fixed;left:0;right:0;bottom:0;max-height:45vh;overflow:auto;background:rgba(10,14,20,.92);color:#e6edf3;padding:10px 12px;z-index:5}#p b{color:#7cc4ff}.e{color:#ff8a94}label{display:block;margin:6px 0}</style></head>
<body><div id="p"><b>OGLINDA</b> <span id="s"></span><div id="l"></div></div>
<script src="/__oglinda/collect.js"></script>
<script>
(async function(){
  var AL=${AL}, F=function(t,v){return t.replace(/\\{(\\w+)\\}/g,function(_,k){return v&&v[k]!==undefined?v[k]:''})};
  var $=function(i){return document.getElementById(i)}, S=function(t){$('s').textContent=t}, ev=(0,eval);
  S(AL.start); var plan=await (await fetch('/__oglinda/plan.json')).json(); var pages=[];
  var dev={ua:navigator.userAgent,screen:screen.width+'×'+screen.height,dpr:devicePixelRatio,vw:innerWidth,vh:innerHeight,lang:navigator.language,touch:('ontouchstart' in window)||navigator.maxTouchPoints>0,time:Date.now()};
  var probes={}; try{probes.css=ev(plan.css)}catch(e){probes.css={sel:[],decl:[],at:{}}} try{probes.api=ev(plan.api)}catch(e){probes.api={r:{}}} try{probes.syn=ev(plan.syn)}catch(e){probes.syn={}}
  var mobile=innerWidth<=500;
  for(var i=0;i<plan.paths.length;i++){
    var p=plan.paths[i]; S((i+1)+'/'+plan.paths.length+' '+p);
    var rec={path:p,ok:false};
    try{
      var f=document.createElement('iframe'); document.body.insertBefore(f,$('p'));
      await new Promise(function(res,rej){var t=setTimeout(function(){rej(new Error('timeout'))},25000); f.onload=function(){clearTimeout(t);res()}; f.src=p;});
      await new Promise(function(r){setTimeout(r,1400)});
      var w=f.contentWindow; for(var k=0;k<20&&typeof w.__oglindaReady!=='undefined'&&!w.__oglindaReady;k++) await new Promise(function(r){setTimeout(r,250)});
      var f1=w.__og?w.__og.frames:0; await new Promise(function(r){setTimeout(r,800)}); var f2=w.__og?w.__og.frames:0;
      var r=w.eval('('+window.__ogCollect.toString()+')({mobile:'+mobile+',vw:'+f.clientWidth+'})');
      rec={path:p,ok:true,fps:Math.round((f2-f1)/0.8*10)/10,overflowX:r.overflowX,culprits:r.culprits,truncated:r.truncated,small:r.small,errors:(r.og.errors||[]).concat((r.og.csp||[]).map(function(x){return 'CSP '+x})),broken:r.broken,docW:r.doc.docW,textLen:r.doc.textLen};
      f.remove();
    }catch(e){rec.error=String(e.message||e)}
    pages.push(rec);
  }
  S(AL.sending);
  var rr=await (await fetch('/__oglinda/report',{method:'POST',body:JSON.stringify({device:dev,probes:probes,pages:pages})})).json();
  window.__ogDevice=rr.id; S(F(AL.done,{ok:pages.filter(function(x){return x.ok}).length,n:pages.length}));
  var L=$('l'); pages.forEach(function(pg,i){var lb=document.createElement('label'); lb.textContent=pg.path+' '; if(!pg.ok){var e=document.createElement('span');e.className='e';e.textContent='✗ '+pg.error;lb.append(e)} var inp=document.createElement('input'); inp.type='file'; inp.accept='image/*'; inp.onchange=function(){ if(inp.files[0]) fetch('/__oglinda/upload?id='+rr.id+'&i='+i,{method:'POST',body:inp.files[0]}).then(function(){inp.insertAdjacentText('afterend',' ✓')}) }; lb.append(inp); L.append(lb)});
  window.__ogDone=true;
})().catch(function(e){document.getElementById('s').textContent=F(AL.error,{e:e.message}); window.__ogDone=true; window.__ogErr=String(e)});
</script></body></html>`;
}
