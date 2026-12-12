// Protocol-level test of the WebKit/Safari adapter against a fake classic-WebDriver HTTP server (no Safari needed).
import { writeFile, chmod, mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { launchWebkit } from '../src/webdriver.mjs';
import { encodePng, decodePng } from '../src/png.mjs';

const FAKE = `#!/usr/bin/env node
const http=require('http'),fs=require('fs');
const pa=process.argv.find(a=>a.startsWith('--port='));const port=+(pa?pa.split('=')[1]:process.argv[process.argv.indexOf('--port')+1]); const logf=process.env.MOCK_LOG; let errs=['boom'];
const send=(res,v)=>{res.setHeader('content-type','application/json');res.end(JSON.stringify({value:v}));};
http.createServer((req,res)=>{let b='';req.on('data',d=>b+=d);req.on('end',()=>{
  const body=b?JSON.parse(b):{}; fs.appendFileSync(logf,JSON.stringify({m:req.method,u:req.url,b:body})+'\\n');
  const u=req.url.replace(/^\\/session\\/s1/,'');
  if(req.url==='/status')return send(res,{ready:true});
  if(req.method==='POST'&&req.url==='/session')return send(res,{sessionId:'s1',capabilities:{browserVersion:'99.1'}});
  if(u==='/window/new')return send(res,{handle:'h2',type:'window'});
  if(u==='/window/rect'&&req.method==='GET')return send(res,{width:500,height:900,x:0,y:0});
  if(u==='/screenshot')return send(res,process.env.MOCK_PNG);
  if(u==='/window/handles')return send(res,['h1']);
  if(u==='/execute/async'){const s=body.script;
    if(s.includes('scrollHeight'))return send(res,'{"h":4,"vh":4,"vw":4}');
    if(s.includes('scrollTo('))return send(res,'0');
    if(s.includes('innerWidth'))return send(res,'{"w":390,"h":844}');
    if(s.includes('fetch(location.href'))return send(res,'200');
    if(s.includes('getEntriesByType'))return send(res,'3');
    if(s.includes('__ogErr||[]')){const e=errs;errs=[];return send(res,JSON.stringify(e));}
    if(s.includes('JSON.stringify(await (1+1))'))return send(res,'{"v":2}');
    return send(res,null);}
  send(res,null);
});}).listen(port,'127.0.0.1');
`;
const dir = await mkdtemp(path.join(tmpdir(), 'oglinda-mockwd-'));
const exe = path.join(dir, 'fakedriver'); const logf = path.join(dir, 'log.jsonl');
await writeFile(exe, FAKE); await chmod(exe, 0o755); process.env.MOCK_LOG = logf; process.env.MOCK_PNG = encodePng(4, 4, new Uint8Array(4 * 4 * 4).fill(200)).toString('base64'); await writeFile(logf, '');
let fails = 0; const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const b = await launchWebkit({ exe, name: 'fake' }, {});
ok(b.version === 'Safari 99.1', 'session created, version read');
const pg = await b.open({ vp: { w: 390, h: 844, dpr: 1 }, cfg: {} });
await pg.goto('http://x.test/');
ok(pg.status === 200, 'main-document status via in-page HEAD fetch');
ok((await pg.eval('1+1')).v === 2, 'async execute result parsed');
ok(await pg.idle(150, 3000) === true, 'idle() settles when the resource list stops growing');
ok(pg.log.some((l) => l.k === 'exception' && l.text === 'boom'), 'in-page error hook drained into log');
const shot = decodePng((await pg.screenshot()).png); ok(shot.w === 4 && shot.h === 4, 'viewport screenshot returned as PNG (page fits one viewport)');
await pg.close(); await b.close();
const bg = await launchWebkit({ exe, id: 'webkitgtk', name: 'gtk' }, {}); await bg.close();
const calls = (await readFile(logf, 'utf8')).trim().split('\n').map((l) => JSON.parse(l));
const urls = calls.map((c) => `${c.m} ${c.u.replace('/session/s1', '')}`);
ok(urls[1] === 'POST /session' && urls.includes('POST /window/new'), 'session + new window created');
ok(urls.some((u) => u === 'POST /window/rect'), 'window rect set for the requested viewport');
const sessions = calls.filter((c) => c.m === 'POST' && c.u === '/session');
ok(sessions[0].b.capabilities.alwaysMatch.browserName === 'safari', 'Safari capabilities');
ok(sessions[1].b.capabilities.alwaysMatch.browserName === 'MiniBrowser' && sessions[1].b.capabilities.alwaysMatch['webkitgtk:browserOptions'].args.includes('--automation'), 'WebKitGTK capabilities (MiniBrowser + --automation)');
ok(calls.find((c) => c.u.endsWith('/url')).b.url === 'http://x.test/', 'navigate sent');
ok(urls.includes('DELETE /session/s1') || urls.some((u) => u.startsWith('DELETE ')), 'session deleted on close');
await rm(dir, { recursive: true, force: true });
console.log(fails ? `\n${fails} FAILED` : '\nAll WebDriver protocol checks passed.'); process.exit(fails ? 1 : 0);
