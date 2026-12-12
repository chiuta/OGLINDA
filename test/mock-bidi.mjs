// Protocol-level test of the Gecko adapter against a tiny fake WebDriver BiDi server (no Firefox needed).
// It checks the exact command sequence and the event handling; it does NOT prove behaviour in a real Firefox.
import { writeFile, chmod, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { launchGecko } from '../src/bidi.mjs';

const FAKE = `#!/usr/bin/env node
const http=require('http'),crypto=require('crypto'),fs=require('fs');
const port=+process.argv.find(a=>a.startsWith('--remote-debugging-port=')).split('=')[1];
const prof=process.argv[process.argv.indexOf('--profile')+1];
const logf=process.env.MOCK_LOG;
const frame=(s)=>{const b=Buffer.from(s);const h=b.length<126?Buffer.from([0x81,b.length]):Buffer.from([0x81,126,b.length>>8,b.length&255]);return Buffer.concat([h,b]);};
http.createServer().on('upgrade',(req,sock)=>{
  if(req.url!=='/session'){sock.destroy();return;}
  const k=crypto.createHash('sha1').update(req.headers['sec-websocket-key']+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  sock.write('HTTP/1.1 101 Switching Protocols\\r\\nUpgrade: websocket\\r\\nConnection: Upgrade\\r\\nSec-WebSocket-Accept: '+k+'\\r\\n\\r\\n');
  let buf=Buffer.alloc(0);
  const reply=(o)=>sock.write(frame(JSON.stringify(o)));
  sock.on('data',(d)=>{buf=Buffer.concat([buf,d]);
    for(;;){ if(buf.length<2)return; let len=buf[1]&127,off=2; if(len===126){if(buf.length<4)return;len=buf.readUInt16BE(2);off=4;} if(buf.length<off+4+len)return;
      const mask=buf.slice(off,off+4),p=Buffer.from(buf.slice(off+4,off+4+len)); for(let i=0;i<p.length;i++)p[i]^=mask[i&3]; buf=buf.slice(off+4+len);
      if((buf.length>=0)&&p.length===0)continue; let m; try{m=JSON.parse(p.toString());}catch{continue;}
      fs.appendFileSync(logf,JSON.stringify({method:m.method,params:m.params})+'\\n');
      const R={'session.new':{sessionId:'s1',capabilities:{browserVersion:'999.0',userAgent:'Mock/1'}},'browsingContext.create':{context:'c1'},
        'browsingContext.navigate':{navigation:'n',url:m.params&&m.params.url},'script.addPreloadScript':{script:'p1'},
        'script.evaluate':{type:'success',result:{type:'string',value:JSON.stringify({ok:1})}},
        'browsingContext.captureScreenshot':{data:Buffer.from('PNG!').toString('base64')}}[m.method]||{};
      reply({type:'success',id:m.id,result:R});
      if(m.method==='browsingContext.navigate'){
        reply({type:'event',method:'log.entryAdded',params:{level:'error',type:'javascript',text:'boom',source:{context:'c1'}}});
        reply({type:'event',method:'network.responseCompleted',params:{context:'c1',response:{status:200,url:m.params.url}}});
        reply({type:'event',method:'network.responseCompleted',params:{context:'c1',response:{status:404,url:m.params.url+'x.png'}}});
      }
      if(m.method==='browser.close')setTimeout(()=>process.exit(0),50);
    }});
}).listen(port,'127.0.0.1');
`;

const dir = await mkdtemp(path.join(tmpdir(), 'oglinda-mock-'));
const exe = path.join(dir, 'fakefox'); const logf = path.join(dir, 'log.jsonl');
await writeFile(exe, FAKE); await chmod(exe, 0o755); process.env.MOCK_LOG = logf; await writeFile(logf, '');
let fails = 0; const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const b = await launchGecko({ exe, name: 'fakefox' }, {}, { scheme: 'dark', lang: 'ro' });
ok(b.version === 'Firefox 999.0', 'session.new → version read');
const pg = await b.open({ vp: { w: 390, h: 844, dpr: 2 }, cfg: {} });
await pg.goto('http://x.test/');
ok((await pg.eval('1')).ok === 1, 'script.evaluate result parsed');
ok((await pg.screenshot()).png.toString() === 'PNG!', 'screenshot decoded from base64');
await new Promise((r) => setTimeout(r, 100));
ok(pg.status === 200, 'main-document status from network.responseCompleted');
ok(pg.log.some((l) => l.k === 'exception' && l.text === 'boom'), 'log.entryAdded → exception');
ok(pg.log.some((l) => l.k === 'http' && /^404 /.test(l.text)), 'subresource 404 recorded');
await pg.close(); await b.close();
const calls = (await (await import('node:fs/promises')).readFile(logf, 'utf8')).trim().split('\n').map((l) => JSON.parse(l));
const seq = calls.map((c) => c.method);
ok(seq.slice(0, 7).join() === 'session.new,session.subscribe,browsingContext.create,browsingContext.activate,browsingContext.setViewport,script.addPreloadScript,browsingContext.navigate', 'command order: ' + seq.slice(0, 7).join(' → '));
const vp = calls.find((c) => c.method === 'browsingContext.setViewport').params;
ok(vp.viewport.width === 390 && vp.devicePixelRatio === 2, 'viewport + DPR sent');
ok(calls.find((c) => c.method === 'browsingContext.navigate').params.wait === 'complete', 'navigate waits for load');
ok(seq.includes('browser.close'), 'browser.close sent');
await rm(dir, { recursive: true, force: true });
console.log(fails ? `\n${fails} FAILED` : '\nAll BiDi protocol checks passed.'); process.exit(fails ? 1 : 0);
