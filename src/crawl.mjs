import { gunzipSync } from 'node:zlib';
import { sleep, isPrivateHost } from './util.mjs';
import { extractCss, compact } from './css.mjs';
import { usedFeatures } from './features.mjs';

export const UA = 'OGLINDA/0.1 (+https://github.com/chiuta/OGLINDA; local run by its operator)';
const SKIP_EXT = /\.(?:png|jpe?g|gif|webp|avif|svg|ico|css|m?js|json|xml|pdf|zip|gz|mp4|webm|mp3|woff2?|ttf|otf|txt|csv|rss|atom)(?:$|\?)/i;

async function get(url, { timeout = 15000, binary = false } = {}) {
  const r = await fetch(url, { headers: { 'user-agent': UA, accept: 'text/html,application/xhtml+xml,text/css,application/javascript,*/*;q=0.5' }, redirect: 'follow', signal: AbortSignal.timeout(timeout) });
  const buf = Buffer.from(await r.arrayBuffer());
  return { status: r.status, csp: r.headers.get('content-security-policy') || '', ct: r.headers.get('content-type') || '', url: r.url, buf, text: binary ? '' : buf.toString('utf8') };
}

// ---------- robots.txt ----------
export function parseRobots(txt) {
  const groups = []; let cur = null; const sitemaps = [];
  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim(); const m = /^([\w-]+)\s*:\s*(.*)$/.exec(line); if (!m) continue;
    const k = m[1].toLowerCase(), v = m[2].trim();
    if (k === 'user-agent') { if (!cur || cur.rules.length) { cur = { agents: [], rules: [], delay: 0 }; groups.push(cur); } cur.agents.push(v.toLowerCase()); }
    else if (k === 'sitemap') sitemaps.push(v);
    else if (cur && (k === 'allow' || k === 'disallow')) cur.rules.push([k, v]);
    else if (cur && k === 'crawl-delay') cur.delay = +v || 0;
  }
  const mine = groups.filter((g) => g.agents.includes('oglinda'));
  const use = mine.length ? mine : groups.filter((g) => g.agents.includes('*'));
  const rules = use.flatMap((g) => g.rules).filter(([, p]) => p).map(([t, p]) => ({ allow: t === 'allow', len: p.length, re: new RegExp('^' + p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$')) }));
  return { sitemaps, delay: Math.max(0, ...use.map((g) => g.delay)), allowed(pathname) {
    let best = null;
    for (const r of rules) if (r.re.test(pathname) && (!best || r.len > best.len || (r.len === best.len && r.allow))) best = r;
    return !best || best.allow;
  } };
}

// ---------- sitemap ----------
async function sitemapUrls(url, seen = new Set(), depth = 0) {
  if (seen.has(url) || seen.size > 20 || depth > 3) return [];
  seen.add(url);
  try {
    const r = await get(url, { binary: true });
    if (r.status !== 200) return [];
    const xml = (/\.gz(\?|$)/.test(url) ? gunzipSync(r.buf) : r.buf).toString('utf8');
    const locs = [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => m[1].replace(/&amp;/g, '&'));
    if (/<sitemapindex/i.test(xml)) { const out = []; for (const l of locs.slice(0, 20)) out.push(...await sitemapUrls(l, seen, depth + 1)); return out; }
    return locs.slice(0, 5000);
  } catch { return []; }
}

// ---------- structure fingerprint & clustering ----------
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
export function fingerprint(html, headers = {}) {
  const set = new Set(); const stack = [];
  if (/<script(?![^>]*\bsrc=)[^>]*>\s*\S/i.test(html)) set.add('@inline-script');
  if (headers.csp) set.add('@csp');
  for (const m of html.matchAll(/<script[^>]*\bsrc=["']([^"']+)/gi)) set.add('@src:' + m[1]);
  html = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/gi, '');
  for (const m of html.matchAll(/<(\/?)([a-z][a-z0-9-]*)([^>]*)>/gi)) {
    const tag = m[2].toLowerCase();
    if (m[1]) { const i = stack.lastIndexOf(tag); if (i >= 0) stack.length = i; continue; }
    const cls = /class\s*=\s*["']([^"' ]+)/i.exec(m[3])?.[1];
    const node = tag + (cls ? '.' + cls : '');
    set.add(stack.slice(-5).join('>') + '>' + node);
    if (!VOID.has(tag) && !/\/\s*$/.test(m[3])) stack.push(node);
  }
  return set;
}
const jac = (a, b) => { let i = 0; for (const x of a) if (b.has(x)) i++; const u = a.size + b.size - i; return u ? i / u : 1; };
export const dirOf = (u) => new URL(u).pathname.replace(/[^/]*$/, '');
export const patternOf = (u) => { const x = new URL(u); return x.pathname.split('/').map((s) => /^[0-9a-f]{8}-[0-9a-f]{4}-/.test(s) ? ':uuid' : s.replace(/\d+/g, '#')).join('/') || '/'; };

export function cluster(pages, perType = 2, smallAll = 4) {
  const cl = [];
  // boilerplate removal (document-frequency filter): header/nav/footer paths shared by >= 80% of pages carry no
  // information about the page TYPE and would make every page look alike
  const N = pages.length;
  if (N >= 5) {
    const df = new Map();
    for (const p of pages) for (const k of p.fp) df.set(k, (df.get(k) || 0) + 1);
    for (const p of pages) p.fp = new Set([...p.fp].filter((k) => df.get(k) < N * 0.8));
  }
  for (const p of pages.filter((x) => x.fp)) {
    let best = null, bs = 0;
    for (const c of cl) { const s = jac(p.fp, c.centroid.fp); const thr = dirOf(p.url) === dirOf(c.centroid.url) ? 0.72 : 0.9; if (s >= thr && s > bs) { best = c; bs = s; } }
    if (!best) { best = { id: 'T' + (cl.length + 1), centroid: p, members: [] }; cl.push(best); }
    best.members.push(p); p.cluster = best.id; p.sim = best === null ? 1 : jac(p.fp, best.centroid.fp);
  }
  for (const c of cl) {
    const m = [...c.members].sort((a, b) => b.fp.size - a.fp.size);
    // small clusters: every member is a representative (odd one-off pages hide in them); big ones: k-center
    // selection (heaviest first, then repeatedly the page least similar to those already chosen)
    const reps = c.members.length <= smallAll ? [...m] : [m[0]];
    while (reps.length < Math.min(perType, c.members.length)) {
      let best = null, bd = 2;
      for (const x of c.members) { if (reps.includes(x)) continue; const near = Math.max(...reps.map((r) => jac(x.fp, r.fp))); if (near < bd) { bd = near; best = x; } }
      reps.push(best);
    }
    c.reps = reps.map((x) => x.url); c.pattern = patternOf(c.centroid.url);
  }
  return cl;
}

// ---------- main crawl ----------
export async function crawl(startUrl, o = {}, log = () => {}) {
  const start = new URL(startUrl); const origin = start.origin;
  const priv = isPrivateHost(start.hostname);
  const limited = !priv && !o.authorized;
  const max = limited ? Math.min(o.max || 200, 10) : (o.max || 200);
  const delay = Math.max(o.delay ?? 150, limited ? 1000 : 0);
  let robots = { allowed: () => true, sitemaps: [], delay: 0 };
  if (!o.noRobots) { try { const r = await get(origin + '/robots.txt'); if (r.status === 200 && /text|plain/.test(r.ct + 'text')) robots = parseRobots(r.text); } catch {} }
  const wait = Math.max(delay, robots.delay * 1000);

  const queue = [{ url: start.href, src: 'seed' }]; const seen = new Set(); const pages = []; const skipped = [];
  const keyOf = (it) => { const x = new URL(it.url); x.hash = ''; return x.origin + x.pathname + (it.src === 'link' ? '' : x.search); };
  const norm = (u) => { const x = new URL(u); x.hash = ''; for (const k of [...x.searchParams.keys()]) if (/^(utm_|fbclid|gclid)/.test(k)) x.searchParams.delete(k); return x.href; };

  if (!o.noSitemap && !limited) {
    const maps = robots.sitemaps.length ? robots.sitemaps : [origin + '/sitemap.xml'];
    const seenMaps = new Set(); let n = 0;
    for (const m of maps) for (const u of await sitemapUrls(m, seenMaps)) { try { if (new URL(u).origin === origin) { queue.push({ url: norm(u), src: 'sitemap' }); n++; } } catch {} }
    log(`  sitemap: ${n} URL`);
  }
  const assets = { css: new Map(), js: new Map(), inlineCss: [], inlineJs: [] };
  while (queue.length && pages.length < max) {
    const item = queue.shift(); const { url, src } = item;
    const k = keyOf(item); if (seen.has(k)) continue; seen.add(k);
    const u = new URL(url);
    if (!robots.allowed(u.pathname + u.search)) { skipped.push(url); continue; }
    let r; try { r = await get(url); } catch (e) { pages.push({ url, status: 0, error: String(e.message), src }); continue; }
    await sleep(wait);
    const isHtml = /html/.test(r.ct);
    const page = { url: r.url !== url && new URL(r.url).origin === origin ? r.url : url, status: r.status, src, bytes: r.buf.length };
    pages.push(page);
    if (!isHtml) continue;
    page.fp = fingerprint(r.text, { csp: r.csp });
    const body = r.text.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/gi, '');
    page.title = /<title[^>]*>([^<]*)/i.exec(r.text)?.[1]?.trim().slice(0, 100) || '';
    for (const m of body.matchAll(/<a\s[^>]*href\s*=\s*["']([^"'#][^"']*)["']/gi)) {
      try { const l = new URL(m[1].replace(/&amp;/g, '&'), r.url); if (l.origin === origin && /^https?:$/.test(l.protocol) && !SKIP_EXT.test(l.pathname + l.search)) queue.push({ url: norm(l.href), src: 'link' }); } catch {}
    }
    for (const m of r.text.matchAll(/<link\s[^>]*rel\s*=\s*["']stylesheet["'][^>]*href\s*=\s*["']([^"']+)["']|<link\s[^>]*href\s*=\s*["']([^"']+)["'][^>]*rel\s*=\s*["']stylesheet["']/gi)) { try { assets.css.set(new URL(m[1] || m[2], r.url).href, null); } catch {} }
    for (const m of r.text.matchAll(/<script\s[^>]*src\s*=\s*["']([^"']+)["']/gi)) { try { assets.js.set(new URL(m[1], r.url).href, null); } catch {} }
    for (const m of r.text.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)) assets.inlineCss.push(m[1]);
    for (const m of r.text.matchAll(/<script(?![^>]*\bsrc=)(?![^>]*type\s*=\s*["'](?:application\/(?:ld\+)?json|importmap|speculationrules)["'])[^>]*>([\s\S]*?)<\/script>/gi)) assets.inlineJs.push(m[1]);
    log(`  [${pages.length}] ${r.status} ${new URL(page.url).pathname}`);
  }
  if (!o.no404) pages.push({ url: origin + '/__oglinda_404__' + Math.random().toString(36).slice(2, 6), status: 404, src: 'synthetic', synthetic: true });

  // static assets (same-origin only; third-party scripts are listed, not read)
  const third = []; let cssText = assets.inlineCss.join('\n'); let jsText = assets.inlineJs.join('\n');
  for (const [m, store, cap] of [[assets.css, 'css', 30], [assets.js, 'js', 40]]) {
    for (const u of [...m.keys()].slice(0, cap)) {
      if (new URL(u).origin !== origin) { third.push(u); continue; }
      try { const r = await get(u); if (r.status === 200) { if (store === 'css') cssText += '\n' + r.text; else jsText += '\n' + r.text; } } catch {}
    }
  }
  const css = compact(extractCss(cssText));
  const used = usedFeatures(jsText);

  const clusters = cluster(pages.filter((p) => p.status > 0 && p.status < 400 && p.fp));
  const reps = new Set(clusters.flatMap((c) => c.reps)); reps.add(start.href);
  for (const p of pages) if (p.synthetic) reps.add(p.url);
  const firstBroken = pages.find((p) => !p.synthetic && (p.status >= 400 || p.status === 0));
  if (firstBroken) reps.add(firstBroken.url);
  const repList = [...reps];
  for (const p of pages) delete p.fp; for (const c of clusters) { c.size = c.members.length; c.centroid = c.centroid.url; delete c.members; }
  return { origin, limited, allowed: robots.allowed, robots: { disallowedSkipped: skipped.length, delay: robots.delay }, pages, clusters, reps: repList, css, used, thirdParty: third };
}
