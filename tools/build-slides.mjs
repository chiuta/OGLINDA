// Builds docs/prezentare.html — interactive slide presentation, 27 languages, from existing translations (no new strings).
import { readFileSync, writeFileSync } from 'node:fs';
const L = 'en ro fr it es pt de hu uk rmy tr crh ru sr sk bg hr el yi cs pl hy rue sq mk eo la'.split(' ');
const NAMES = { en:'English', ro:'Română', fr:'Français', it:'Italiano', es:'Español', pt:'Português', de:'Deutsch', hu:'Magyar', uk:'Українська', rmy:'Romani', tr:'Türkçe', crh:'Qırımtatarca', ru:'Русский', sr:'Српски', sk:'Slovenčina', bg:'Български', hr:'Hrvatski', el:'Ελληνικά', yi:'ייִדיש', cs:'Čeština', pl:'Polski', hy:'Հայերեն', rue:'Русинська', sq:'Shqip', mk:'Македонски', eo:'Esperanto', la:'Latina' };
const idx = { matrix:0, types:1, compat:2, devices:3, run:4, problems:17, nodev:19, side:22, slider:23, blink:24, pages:15, reps:16 };
const site = readFileSync('docs/index.html', 'utf8');
const D = {};
for (const c of L) {
  const rows = readFileSync(`src/lang/${c}.txt`, 'utf8').split('\n').filter(Boolean).map(l => l.slice(l.indexOf('|') + 1).replace(/\\n/g, '\n'));
  const o = {}; for (const k in idx) o[k] = rows[idx[k]];
  const m = site.match(new RegExp(`<section lang="${c}"[^>]*><p class="lead">(.*?)</p><h2>(.*?)</h2>.*?</pre><p>(.*?)</p>`, 's'));
  o.desc = m[1].replace(/&lt;/g, '<').replace(/&amp;/g, '&'); o.quick = m[2]; o.note = m[3].replace(/&lt;/g, '<').replace(/&amp;/g, '&');
  D[c] = o;
}
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>OGLINDA</title>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:">
<style>
:root{color-scheme:light dark;--a:#2a6fdb;--b:#d9432f;--bg:#fff;--fg:#14171c;--m:#8885}
@media(prefers-color-scheme:dark){:root{--bg:#12151a;--fg:#e8eaee;--a:#6aa3ff;--b:#ff7a66}}
*{box-sizing:border-box}html,body{height:100%;margin:0}body{background:var(--bg);color:var(--fg);font:clamp(15px,2.2vmin,22px)/1.5 system-ui,sans-serif;overflow:hidden}
header{position:fixed;inset:0 0 auto 0;display:flex;gap:.5rem;align-items:center;padding:.5rem .8rem;z-index:5}header b{flex:1;letter-spacing:.2em}
select,button{font:inherit;color:inherit;background:var(--bg);border:1px solid var(--m);border-radius:8px;padding:.25em .7em;cursor:pointer}button[aria-pressed=true]{background:var(--a);color:#fff;border-color:var(--a)}
main{height:100%}.s{position:absolute;inset:0;padding:4rem 6vw 4.5rem;display:none;flex-direction:column;justify-content:center;gap:1rem;overflow:auto}.s.on{display:flex}
h1{font-size:clamp(2.5rem,12vmin,7rem);margin:0;letter-spacing:.12em}h2{font-size:clamp(1.5rem,5vmin,3rem);margin:0}.lead{max-width:44rem}
pre{background:var(--m);padding:1rem;border-radius:10px;overflow:auto;direction:ltr;text-align:left}
nav{position:fixed;inset:auto 0 0 0;display:flex;justify-content:center;align-items:center;gap:.6rem;padding:.7rem}nav i{width:.7rem;height:.7rem;border-radius:50%;background:var(--m);cursor:pointer}nav i.on{background:var(--a);transform:scale(1.4)}
.grid{display:grid;gap:4px;direction:ltr}.grid div{padding:.35em .2em;text-align:center;border-radius:6px;background:var(--m);font-size:.8em;cursor:pointer}.grid .h{background:none;font-weight:700;cursor:default}.grid .ok{background:#2e9e5b55}.grid .w{background:#e0a80055}.grid .e{background:#d9432f66}
.dots{display:flex;flex-wrap:wrap;gap:6px;max-width:34rem;direction:ltr}.dots span{width:1.5rem;height:1.5rem;border-radius:50%;background:var(--m);transition:all .5s}.dots.g span{border-radius:5px}.dots.g span.rep{background:var(--a)}
.eng{display:flex;gap:.6rem;flex-wrap:wrap;direction:ltr}.card{border:2px solid var(--m);border-radius:12px;padding:.8rem 1rem;min-width:11rem}.card.on{border-color:var(--a)}.card small{display:block;opacity:.75}
.dev{display:flex;align-items:center;gap:1rem;direction:ltr;font-size:2.4em}.dev em{flex:1;border-top:3px dashed var(--a);position:relative;height:0}.dev em:after{content:"";position:absolute;top:-8px;width:13px;height:13px;border-radius:50%;background:var(--a);animation:mv 2s linear infinite}@keyframes mv{from{left:0}to{left:calc(100% - 13px)}}@media(prefers-reduced-motion:reduce){.dev em:after{animation:none;left:45%}}
.cmp{position:relative;display:flex;gap:1rem;direction:ltr}.pg{flex:1;min-height:9rem;border-radius:10px;border:2px solid var(--m);padding:.7rem;background:var(--bg)}.pg .bar{height:.9rem;background:var(--a);border-radius:4px;width:60%}.pg .btn{display:inline-block;margin-top:.8rem;padding:.4rem 1rem;border-radius:6px;background:#2e9e5b;color:#fff}.pg.b .btn{margin-left:2.2rem;margin-top:1.4rem;background:var(--b)}.pg .t{margin-top:.6rem;height:.5rem;background:var(--m);border-radius:3px}
.ovl{position:relative;direction:ltr;max-width:22rem}.ovl .pg{position:absolute;inset:0}.ovl .top{clip-path:inset(0 var(--c,50%) 0 0)}.ovl{min-height:10rem}.ovl input{position:absolute;left:0;right:0;bottom:-2rem;width:100%}
</style></head><body>
<header><b>OGLINDA</b><select id="l" aria-label="Language">${L.map(c => `<option value="${c}">${NAMES[c]}</option>`).join('')}</select><button id="f" aria-label="Fullscreen">⛶</button></header>
<main id="m">
<section class="s on"><h1>OGLINDA</h1><p class="lead" id="t0"></p></section>
<section class="s"><h2 id="t1"></h2><div class="grid" id="mx"></div><p id="mxi"></p></section>
<section class="s"><h2 id="t2"></h2><p id="t2n"></p><div class="dots" id="dt"></div><div><button id="grp" aria-pressed="false">24 → 12 → 14</button></div></section>
<section class="s"><h2 id="t3"></h2><div class="eng" id="en"></div><p id="eni" dir="ltr"></p></section>
<section class="s"><h2 id="t4"></h2><div class="dev"><span>💻</span><em></em><span>📱</span></div><p id="t4n"></p></section>
<section class="s"><h2 id="t5"></h2><div><button data-m="0" aria-pressed="true" id="b0"></button> <button data-m="1" aria-pressed="false" id="b1"></button> <button data-m="2" aria-pressed="false" id="b2"></button></div><div id="v"></div></section>
<section class="s"><h2 id="t6"></h2><pre>node bin/oglinda.mjs discover\nnode bin/oglinda.mjs run https://example.com --lang <span id="lc">en</span>\nnode bin/oglinda.mjs lan http://localhost:3000</pre><p id="t6n"></p><p dir="ltr"><a href="https://github.com/chiuta/OGLINDA" style="color:var(--a)">github.com/chiuta/OGLINDA</a> · Apache-2.0</p></section>
</main><nav id="nv"></nav>
<script>
var D=${JSON.stringify(D)},A=${JSON.stringify(L)},$=function(i){return document.getElementById(i)},n=0,S=document.querySelectorAll('.s'),lang='en';
var BR=['Blink','Gecko','WebKit'],PG=['/','/blog','/blog/1','/shop','/shop/p/1','/about','/404'],V=['1280×800','390×844'];
var ENG=[['Blink','Chrome · Edge · Brave · Vivaldi · Opera','CDP'],['Gecko','Firefox · LibreWolf · Waterfox','WebDriver BiDi'],['WebKit','WebKitGTK · Safari','WebDriver']];
function el(t,c,x){var e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e}
function build(){
 var g=$('mx');g.innerHTML='';g.style.gridTemplateColumns='7rem repeat('+BR.length+',1fr)';g.appendChild(el('div','h',''));BR.forEach(function(b){g.appendChild(el('div','h',b))});
 PG.forEach(function(p,i){g.appendChild(el('div','h',p));BR.forEach(function(b,j){var c=el('div',((i*3+j)%7==4)?'w':(p=='/404'&&j==2?'e':'ok'),'✓');c.onclick=function(){$('mxi').textContent=p+' · '+b+' · '+V[(i+j)%2]+' · '+c.className.replace('ok','OK').replace('w','!').replace('e','✗')};g.appendChild(c)})});
 var d=$('dt');d.innerHTML='';for(var i=0;i<24;i++)d.appendChild(el('span'));
 var e=$('en');e.innerHTML='';ENG.forEach(function(x,i){var c=el('button','card');c.appendChild(el('b','',x[0]));c.appendChild(el('small','',x[1]));c.onclick=function(){[].forEach.call(e.children,function(k){k.classList.remove('on')});c.classList.add('on');$('eni').textContent=x[0]+' → '+x[2]};e.appendChild(c)});
 view(0)}
function view(m){var v=$('v');v.innerHTML='';[0,1,2].forEach(function(i){$('b'+i).setAttribute('aria-pressed',i==m)});
 function pg(c){var p=el('div','pg '+c);p.appendChild(el('div','bar'));p.appendChild(el('div','t'));p.appendChild(el('div','t'));p.appendChild(el('span','btn','OK'));return p}
 if(m==0){var w=el('div','cmp');w.appendChild(pg('a'));w.appendChild(pg('b'));v.appendChild(w)}
 if(m==1){var o=el('div','ovl');o.appendChild(pg('b'));var t=pg('a');t.classList.add('top');o.appendChild(t);var r=el('input');r.type='range';r.min=0;r.max=100;r.value=50;r.setAttribute('aria-label',D[lang].slider);r.oninput=function(){o.style.setProperty('--c',(100-r.value)+'%')};o.appendChild(r);v.appendChild(o)}
 if(m==2){var o2=el('div','ovl');var a=pg('a'),b=pg('b');b.style.visibility='hidden';o2.appendChild(a);o2.appendChild(b);var on=false;var bt=el('button','',D[lang].blink);bt.setAttribute('aria-pressed','false');bt.style.marginTop='.5rem';bt.onclick=function(){on=!on;a.style.visibility=on?'hidden':'visible';b.style.visibility=on?'visible':'hidden';bt.setAttribute('aria-pressed',on)};v.appendChild(o2);v.appendChild(bt)}}
function setL(c){if(A.indexOf(c)<0)c='en';lang=c;var d=D[c];$('l').value=c;document.documentElement.lang=c;document.documentElement.dir=c=='yi'?'rtl':'ltr';
 $('t0').textContent=d.desc;$('t1').textContent=d.matrix;$('t2').textContent=d.types;$('t2n').textContent=d.pages+' → '+d.reps;$('t3').textContent=d.compat;$('t4').textContent=d.devices;$('t4n').textContent=d.nodev;$('t5').textContent=d.problems;$('b0').textContent=d.side;$('b1').textContent=d.slider;$('b2').textContent=d.blink;$('t6').textContent=d.quick;$('t6n').textContent=d.note;$('lc').textContent=c;
 view(0);try{localStorage.setItem('oglinda-lang',c)}catch(e){}}
function go(i){n=Math.max(0,Math.min(S.length-1,i));S.forEach(function(s,k){s.classList.toggle('on',k==n)});[].forEach.call($('nv').children,function(d,k){d.classList.toggle('on',k==n)});try{history.replaceState(null,'','#'+(n+1))}catch(e){}}
S.forEach(function(s,k){var d=el('i');d.onclick=function(){go(k)};$('nv').appendChild(d)});
var rtl=function(){return document.documentElement.dir=='rtl'};
document.onkeydown=function(e){if(e.target.tagName=='SELECT'||e.target.type=='range')return;var k=e.key;if(k=='ArrowRight'||k=='PageDown'||k==' ')go(n+(rtl()&&k=='ArrowRight'?-1:1));else if(k=='ArrowLeft'||k=='PageUp')go(n+(rtl()?1:-1));else if(k=='Home')go(0);else if(k=='End')go(S.length-1)};
var x0=null;document.addEventListener('touchstart',function(e){x0=e.touches[0].clientX},{passive:true});document.addEventListener('touchend',function(e){if(x0==null)return;var dx=e.changedTouches[0].clientX-x0;if(Math.abs(dx)>60)go(n+(dx<0?1:-1)*(rtl()?-1:1));x0=null},{passive:true});
$('l').onchange=function(){setL($('l').value)};$('f').onclick=function(){document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen&&document.documentElement.requestFullscreen()};
[0,1,2].forEach(function(i){$('b'+i).onclick=function(){view(i)}});
$('grp').onclick=function(){var d=$('dt'),on=d.classList.toggle('g');this.setAttribute('aria-pressed',on);[].forEach.call(d.children,function(s,k){s.classList.toggle('rep',on&&k%2==0)})};
var c='';try{c=localStorage.getItem('oglinda-lang')||''}catch(e){}if(!c)c=(navigator.language||'en').toLowerCase().split('-')[0];
build();setL(c);go((parseInt(location.hash.slice(1))||1)-1);
</script></body></html>`;
writeFileSync('docs/prezentare.html', html); console.log('docs/prezentare.html', html.length);
