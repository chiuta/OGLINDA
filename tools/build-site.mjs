// Builds docs/index.html (single-file presentation page, 27 languages) from README texts.
import { readFileSync, writeFileSync } from 'node:fs';
const L = 'en ro fr it es pt de hu uk rmy tr crh ru sr sk bg hr el yi cs pl hy rue sq mk eo la'.split(' ');
const NAMES = { en:'English', ro:'Română', fr:'Français', it:'Italiano', es:'Español', pt:'Português', de:'Deutsch', hu:'Magyar', uk:'Українська', rmy:'Romani', tr:'Türkçe', crh:'Qırımtatarca', ru:'Русский', sr:'Српски', sk:'Slovenčina', bg:'Български', hr:'Hrvatski', el:'Ελληνικά', yi:'ייִדיש', cs:'Čeština', pl:'Polski', hy:'Հայերեն', rue:'Русинська', sq:'Shqip', mk:'Македонски', eo:'Esperanto', la:'Latina' };
const EN = { desc: 'Local-first cross-browser rendering test: crawls every page of a site, groups them by type and renders them in the browsers installed on your device (including PortableApps.com and LiberKey), then compares the results.', quick: 'Quick start', note: 'No hosted service; an unclaimed public host is limited to 10 pages.', docs: 'Full documentation', repo: 'Source on GitHub' };
const RO = { desc: 'Test de afișare cross-browser, local-first: parcurge toate paginile unui site, le grupează pe tipuri și le randează în browserele instalate pe dispozitivul tău (inclusiv PortableApps.com și LiberKey), apoi compară rezultatele.', quick: 'Pornire rapidă', note: 'Fără serviciu găzduit; un host public nerevendicat e limitat la 10 pagini.', docs: 'Documentație completă', repo: 'Cod sursă pe GitHub' };
function fromReadme(c) {
  const s = readFileSync(`docs/i18n/README.${c}.md`, 'utf8').split('\n');
  const i = s.findIndex(l => l.startsWith('<div')); const body = s.slice(i + 1);
  const desc = body.find(l => l.trim() && !l.startsWith('#') && !l.startsWith('```'));
  const quick = (body.find(l => l.startsWith('## ')) || '## ').slice(3);
  const codeEnd = body.indexOf('```', body.indexOf('```') + 1);
  const note = body.slice(codeEnd + 1).find(l => l.trim() && !l.startsWith('Apache') && !l.includes('README.md') && !l.startsWith('</div>') && !l.startsWith('>'));
  const docsLine = body.find(l => l.includes('README.md')) || '';
  return { desc, quick, note, docs: docsLine.split(':')[0] };
}
const T = {};
for (const c of L) T[c] = c === 'en' ? EN : c === 'ro' ? RO : { ...EN, ...fromReadme(c), repo: EN.repo };
for (const c of L) if (c !== 'en' && c !== 'ro' && (!T[c].desc || !T[c].note)) throw new Error('parse ' + c);
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const sections = L.map(c => `<section lang="${c}" dir="${c === 'yi' ? 'rtl' : 'ltr'}" hidden data-l="${c}"><p class="lead">${esc(T[c].desc)}</p><h2>${esc(T[c].quick)}</h2><pre dir="ltr">node bin/oglinda.mjs discover\nnode bin/oglinda.mjs run https://example.com --lang ${c}\nnode bin/oglinda.mjs lan http://localhost:3000 --lang ${c}</pre><p>${esc(T[c].note)}</p><p><a href="https://github.com/chiuta/OGLINDA">${c === 'en' || c === 'ro' ? esc(T[c].repo) : 'GitHub'}</a> · <a href="${c === 'ro' ? '../README.ro.md' : c === 'en' ? '../README.md' : 'i18n/README.' + c + '.md'}">README (${c})</a>${c !== 'en' && c !== 'ro' ? '<br><small>⚠ machine translation, not reviewed / traducere automată, nerevizuită</small>' : ''}</p></section>`).join('\n');
const opts = L.map(c => `<option value="${c}">${NAMES[c]}</option>`).join('');
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>OGLINDA — local-first cross-browser tester</title><meta name="description" content="${esc(EN.desc)}"><style>:root{color-scheme:light dark}body{font:17px/1.55 system-ui,sans-serif;max-width:46rem;margin:0 auto;padding:1.5rem}h1{font-size:2.6rem;margin:.2em 0}.lead{font-size:1.15rem}pre{background:#8882;padding:1rem;border-radius:8px;overflow:auto}select{font:inherit;padding:.3rem}table{border-collapse:collapse;width:100%}td,th{border:1px solid #8886;padding:.35rem .5rem;text-align:left;font-size:.9rem}a{color:#2a6fdb}</style></head><body><header><a href="prezentare.html">▶ Slides</a> <select id="l" aria-label="Language">${opts}</select><h1>OGLINDA</h1></header><main>
${sections}
<h2 dir="ltr">Engines</h2><table dir="ltr"><tr><th>Engine</th><th>Protocol</th><th>Status</th></tr><tr><td>Blink — Chrome, Edge, Brave, Vivaldi, Opera</td><td>CDP</td><td>verified</td></tr><tr><td>Gecko — Firefox, LibreWolf, Waterfox</td><td>WebDriver BiDi</td><td>verified (Firefox 162)</td></tr><tr><td>WebKitGTK (Linux)</td><td>WebDriver</td><td>verified (2.52)</td></tr><tr><td>Safari (macOS)</td><td>WebDriver</td><td>experimental, untested on real Safari</td></tr></table>
<p dir="ltr"><small>Apache-2.0 · alexio@trom.tf · clean-room, no tracking, no third-party requests.</small></p></main>
<script>(function(){var s=document.getElementById('l'),a=${JSON.stringify(L)};function set(c){if(a.indexOf(c)<0)c='en';s.value=c;document.documentElement.lang=c;document.documentElement.dir=c==='yi'?'rtl':'ltr';document.querySelectorAll('section').forEach(function(e){e.hidden=e.dataset.l!==c});try{localStorage.setItem('oglinda-lang',c)}catch(e){}}var c='';try{c=localStorage.getItem('oglinda-lang')||''}catch(e){}if(!c)c=((navigator.language||'en').toLowerCase().split('-')[0]);s.onchange=function(){set(s.value)};set(c)})();</script><noscript><style>section[hidden]{display:block}</style></noscript></body></html>`;
writeFileSync('docs/index.html', html); writeFileSync('docs/.nojekyll', '');
console.log('docs/index.html', html.length, 'bytes');
