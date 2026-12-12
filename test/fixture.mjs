// Local fixture site with deliberate traps. It is the ONLY thing CI crawls: no third-party sites, ever.
import http from 'node:http';

const css = `:root{color-scheme:light dark}
body{font:16px system-ui,sans-serif;margin:0;background:#fff;color:#111}
@media (prefers-color-scheme:dark){body{background:#111;color:#eee}}
header{display:flex;gap:1rem;padding:1rem;background:#246;flex-wrap:wrap}header a{color:#fff;padding:.2rem .4rem}
main{max-width:60rem;margin:0 auto;padding:1rem}h1{text-wrap:balance}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(12rem,1fr));gap:1rem}
.card{border:1px solid #888;padding:1rem;border-radius:.5rem}.card:has(img){border-color:#c33}
@layer base{.pill{border-radius:99px;padding:.1rem .6rem;background:#ddd;color:#111}}
.cq{container-type:inline-size}@container (min-width:400px){.cq p{columns:2}}
.hero{aspect-ratio:16/9;background:#8ab}
.bad{grid-template-columns:fantasy-fn(3);color:rgb(1 2 3 / nope)}
a:fake-pseudo-class{color:red}
.t{width:100px;white-space:nowrap;overflow:hidden}
.wide{width:900px;background:#fc8;height:40px}
.tiny{width:12px;height:12px;padding:0;font-size:8px}
.product{display:grid;grid-template-columns:1fr 1fr;gap:1rem}
form label{display:block;margin:.5rem 0}`;
const js = `const o={a:{b:[1,2,3]}};const v=structuredClone(o)?.a?.b.at(-1)??0;document.documentElement.dataset.v=v;window.__oglindaReady=window.__oglindaReady??true;`;
const nav = `<header><a href="/">Acasă</a><a href="/blog/">Blog</a><a href="/produs/1">Produse</a><a href="/contact">Contact</a></header>`;
const page = (title, main, extra = '', attrs = '') => `<!doctype html><html lang="ro"${attrs}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><link rel="stylesheet" href="/style.css">${extra}</head><body>${nav}<main>${main}</main><script src="/app.js"></script></body></html>`;

const routes = {
  '/': () => page('Acasă', `<h1>Oglinda de test: o pagină principală cu titlu destul de lung ca să se echilibreze</h1><div class="grid">${[1, 2, 3, 4, 5, 6].map((n) => `<div class="card"><a href="/produs/${n}">Produs ${n}</a></div>`).join('')}</div>
    <p><a href="/rtl">RTL</a> <a href="/canvas">Canvas</a> <a href="/canvas-stuck">Blocat</a> <a href="/overflow">Overflow</a> <a href="/spa">SPA</a> <a href="/csp">CSP</a> <a href="/privat/secret">privat</a></p><div class="cq"><p>${'Text lung de test. '.repeat(30)}</p></div><span class="pill">pastilă</span>`),
  '/blog/': () => page('Blog', `<h1>Blog</h1><ul>${[1, 2, 3, 4, 5, 6, 7, 8].map((n) => `<li><a href="/blog/post-${n}">Articol ${n}</a></li>`).join('')}</ul>`),
  '/contact': () => page('Contact', `<h1>Contact</h1><form><label>Nume <input name="n"></label><label>E-mail <input type="email" name="e"></label><label>Mesaj <textarea name="m"></textarea></label><button>Trimite</button></form>`),
  '/rtl': () => page('RTL', `<h1>שלום עולם</h1><p>${'טקסט בדיקה '.repeat(40)}</p><div class="grid"><div class="card">א</div><div class="card">ב</div></div>`, '', ' dir="rtl" lang="yi"'),
  '/canvas': () => page('Canvas', `<h1>WebGL</h1><canvas id="c" width="320" height="200" style="width:320px;height:200px"></canvas><script>
    const c=document.getElementById('c');const gl=c.getContext('webgl');
    if(gl){gl.enable(gl.SCISSOR_TEST);[[0,0,160,100,1,0,0],[160,0,160,100,0,1,0],[0,100,160,100,0,0,1],[160,100,160,100,1,1,0]].forEach(([x,y,w,h,r,g,b])=>{gl.scissor(x,y,w,h);gl.clearColor(r,g,b,1);gl.clear(gl.COLOR_BUFFER_BIT)});}
    window.__oglindaReady=true;</script>`),
  '/canvas-stuck': () => page('Canvas blocat', `<h1>Se pregătește imaginea…</h1><p>Se încarcă motorul grafic.</p><section><details><summary>x</summary></details></section><script>window.__oglindaReady=false;</script>`),
  '/sticky': () => page('Sticky', `<div style="position:fixed;top:0;left:0;right:0;height:50px;background:#c33;color:#fff;z-index:9">FIXED BAR</div><div style="height:60px"></div><h1>Pagina cu bară fixă</h1>${Array.from({ length: 40 }, (_, i) => `<p>Paragraf ${i + 1}. Text lung de test. Text lung de test. Text lung de test.</p>`).join('')}`),
  '/overflow': () => page('Overflow', `<h1>Capcane de layout</h1><div class="wide">900px fix</div><div class="t">Acest text este mult prea lung pentru cutia lui</div><button class="tiny">x</button><img src="/img/lipsa.png" alt="lipsă">`),
  '/spa': () => page('SPA', `<h1>SPA</h1><div id="app"></div><script>setTimeout(()=>{document.getElementById('app').innerHTML=[1,2,3].map(n=>'<a href="/spa-route/'+n+'">rută '+n+'</a>').join(' ')},50)</script>`),
  '/csp': () => ({ h: { 'content-security-policy': "script-src 'self'" }, b: page('CSP', `<h1>CSP</h1><script>document.title='inline-ruleaza'</script>`) }),
  '/orfan': () => page('Orfan', `<h1>Pagină orfană (doar în sitemap)</h1>`),
  '/privat/secret': () => page('Privat', `<h1>Nu ar trebui vizitat</h1>`),
  '/style.css': () => ({ t: 'text/css', b: css }), '/app.js': () => ({ t: 'text/javascript', b: js }),
  '/img/hero.svg': () => ({ t: 'image/svg+xml', b: '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><rect width="200" height="100" fill="#48a"/><circle cx="100" cy="50" r="30" fill="#fc3"/></svg>' }),
};

export function startFixture() {
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x'); const host = req.headers.host; let r;
    if (u.pathname === '/robots.txt') r = { t: 'text/plain', b: `User-agent: *\nDisallow: /privat/\nSitemap: http://${host}/sitemap.xml\n` };
    else if (u.pathname === '/sitemap.xml') r = { t: 'application/xml', b: `<?xml version="1.0"?><urlset>${['/', '/orfan', '/blog/', '/blog/post-1'].map((p) => `<url><loc>http://${host}${p}</loc></url>`).join('')}</urlset>` };
    else if (routes[u.pathname]) r = routes[u.pathname]();
    else if (/^\/blog\/post-\d+$/.test(u.pathname)) { const n = u.pathname.split('-')[1]; r = page(`Articol ${n}`, `<article><h1>Articol ${n}</h1><p class="lead">Rezumat ${n}.</p><img src="/img/hero.svg" alt="" width="200" height="100"><p>${'Conținut. '.repeat(40)}</p></article><aside class="card">Legate</aside>`); }
    else if (/^\/produs\/\d+$/.test(u.pathname)) { const n = u.pathname.split('/')[2]; r = page(`Produs ${n}`, `<section class="product"><div class="hero"></div><div><h1>Produs ${n}</h1><ul class="specs"><li>Greutate</li><li>Culoare</li></ul><p class="price">${n}9 lei</p><button>Cumpără</button></div></section>`); }
    else if (/^\/spa-route\/\d+$/.test(u.pathname)) r = page('Rută', `<table><tr><th>a</th><td>b</td></tr></table>`);
    if (!r) { res.writeHead(404, { 'content-type': 'text/html; charset=utf-8' }); return res.end(page('404', `<h1>Pagina nu există</h1>`)); }
    if (typeof r === 'string') r = { b: r };
    res.writeHead(200, { 'content-type': (r.t || 'text/html') + '; charset=utf-8', ...(r.h || {}) }); res.end(r.b);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((r) => server.close(r)) })));
}
