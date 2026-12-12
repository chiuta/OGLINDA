(function () {
  const $ = (s, r = document) => r.querySelector(s);
  const h = (tag, a, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(a || {})) { if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v); }
    for (const k of kids.flat()) if (k != null && k !== false) e.append(k.nodeType ? k : document.createTextNode(String(k)));
    return e;
  };
  const cells = D.cells, browsers = D.browsers, app = $('#app');
  const sevN = (c, s) => (c.issues || []).filter((i) => i.sev === s).length;
  const groups = new Map(); for (const c of cells) (groups.get(c.gid) || groups.set(c.gid, []).get(c.gid)).push(c);
  const G = [...groups.values()].sort((a, b) => a[0].path.localeCompare(b[0].path) || a[0].vp.localeCompare(b[0].vp));
  const uniq = (k) => [...new Set(cells.map((c) => c[k]).filter(Boolean))];
  const st = { tab: 'matrix', q: '', only: false, vp: '', scheme: '', mode: '', sev: '' };
  const tabs = ['matrix', 'types', 'compat', 'devices', 'run'];
  const F = (t, a) => String(t).replace(/\{(\w+)\}/g, (_, k) => (a && a[k] !== undefined ? a[k] : ''));
  const KL = { selector: 'k_selector', declaration: 'k_declaration', 'at-rule': 'k_atrule', api: 'k_api', syntax: 'k_syntax', css: 'k_css' };
  const kl = (k) => L[KL[k]] || k;
  const fmt = (i) => { const k = 'm_' + i.code.replace(/-/g, '_'); if (!i.a || !L[k]) return i.msg; let t = F(L[k], i.a); if (i.code === 'visual-diff') { t = t.replace('@consensus', L.w_consensus); if (i.a.d) t += ' (' + F(L.m_height_delta, { d: i.a.d }) + ')'; } return t; };

  function render() {
    app.replaceChildren(head(), h('nav', {}, tabs.map((t) => h('button', { class: t === st.tab ? 'on' : '', onclick: () => { st.tab = t; render(); } }, L[t]))), h('main', {}, st.tab === 'matrix' ? matrix() : st.tab === 'types' ? types() : st.tab === 'compat' ? compat() : st.tab === 'devices' ? devices() : run()));
  }
  function head() {
    const c = D.counts;
    return h('header', {}, h('h1', {}, 'OGLINDA', h('small', {}, D.meta.url)), h('span', { class: 'chip err' }, c.error + ' ' + L.errors), h('span', { class: 'chip warn' }, c.warn + ' ' + L.warns), h('span', { class: 'chip info' }, c.info + ' ' + L.infos),
      h('span', { class: 'chip' }, cells.length + ' ' + L.cellsT), h('span', { class: 'chip' }, new Date(D.meta.date).toLocaleString()),
      h('select', { 'aria-label': 'language', onchange: (e) => { LANG = e.target.value; L = ALL[LANG]; document.documentElement.lang = LANG; document.documentElement.dir = RTLS.includes(LANG) ? 'rtl' : 'ltr'; render(); } }, Object.keys(ALL).map((c) => h('option', { value: c, selected: c === LANG }, NAMES[c]))));
  }
  const sel = (key, vals, label) => h('select', { onchange: (e) => { st[key] = e.target.value; render(); } }, h('option', { value: '' }, label + ': ' + L.all), vals.map((v) => h('option', { value: v, selected: st[key] === v }, v)));
  function bar() {
    return h('div', { class: 'bar' }, h('input', { type: 'search', placeholder: L.search, value: st.q, oninput: (e) => { st.q = e.target.value; clearTimeout(bar.t); bar.t = setTimeout(() => { render(); const i = $('input[type=search]'); i.focus(); i.setSelectionRange(1e4, 1e4); }, 250); } }),
      sel('vp', uniq('vp'), L.f_viewport), sel('scheme', uniq('scheme'), L.f_scheme), sel('mode', uniq('mode'), L.f_mode),
      h('label', {}, h('input', { type: 'checkbox', checked: st.only, onchange: (e) => { st.only = e.target.checked; render(); } }), ' ' + L.onlyIssues));
  }
  function badges(c) {
    const e = sevN(c, 'error'), w = sevN(c, 'warn');
    return h('div', { class: 'bd' }, e ? h('span', { class: 'e' }, '✗' + e) : null, w ? h('span', { class: 'w' }, '⚠' + w) : null, c.diff && c.diff.score >= 0.003 ? h('span', { class: 'd' }, 'Δ' + (c.diff.score * 100).toFixed(1) + '%') : null);
  }
  function matrix() {
    const rows = G.filter((g) => (!st.vp || g[0].vp === st.vp) && (!st.scheme || g[0].scheme === st.scheme) && (!st.mode || g[0].mode === st.mode) && (!st.q || g[0].path.toLowerCase().includes(st.q.toLowerCase())) && (!st.only || g.some((c) => (c.issues || []).some((i) => i.sev !== 'info'))));
    const t = h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'URL'), browsers.map((b) => h('th', {}, b.key, b.emulated ? h('div', { class: 'emu' }, L.emulated) : h('div', { class: 'm mut' }, (b.version || '').slice(0, 24) + (b.experimental ? ' · exp.' : ''))))))
      , h('tbody', {}, rows.map((g) => h('tr', { class: 'row' }, h('td', {}, h('div', { class: 'p' }, g[0].path), h('div', { class: 'm' }, g[0].cluster + ' · ' + g[0].vp + ' · ' + g[0].scheme + (g[0].lang ? ' · ' + g[0].lang : '') + (g[0].mode !== 'default' ? ' · ' + g[0].mode : ''))),
        browsers.map((b) => { const c = g.find((x) => x.browser === b.key); return h('td', {}, !c ? '' : h('div', { class: 'th' + (c.shot ? '' : ' none'), onclick: () => open(g) }, c.shot ? h('img', { src: c.shot, loading: 'lazy' }) : L.shotsMissing, badges(c))); })))));
    return h('div', {}, bar(), rows.length ? t : h('p', { class: 'mut' }, '—'));
  }
  function types() {
    const cl = D.site.clusters;
    return h('div', {}, h('p', { class: 'mut' }, D.site.pages.length + ' ' + L.pagesT), h('table', {}, h('thead', {}, h('tr', {}, ['#', 'pattern', L.members, L.reps, L.issuesT].map((x) => h('th', {}, x)))),
      h('tbody', {}, cl.map((c) => { const cc = cells.filter((x) => x.cluster === c.id); return h('tr', {}, h('td', {}, c.id), h('td', {}, h('code', {}, c.pattern)), h('td', {}, c.size), h('td', {}, c.reps.map((r) => h('div', {}, h('code', {}, new URL(r).pathname)))), h('td', {}, h('span', { class: 'chip err' }, cc.reduce((s, x) => s + sevN(x, 'error'), 0)), ' ', h('span', { class: 'chip warn' }, cc.reduce((s, x) => s + sevN(x, 'warn'), 0)))); }))));
  }
  function compat() {
    const rows = new Map();
    for (const b of browsers) for (const it of (D.features[b.key]?.items || [])) { const k = it.kind + '\u0000' + it.name; if (!rows.has(k)) rows.set(k, { kind: it.kind, name: it.name + (it.note ? ' (' + L.w_insecure + ')' : ''), by: {} }); rows.get(k).by[b.key] = it.sev; }
    const R = [...rows.values()].sort((a, b) => a.kind.localeCompare(b.kind));
    return h('div', {}, h('p', { class: 'mut' }, browsers.map((b) => { const f = D.features[b.key]; return f && f.probed ? F(L.m_probed, { b: b.key, s: f.probed.selectors, d: f.probed.declarations, a: f.probed.apis, y: f.probed.syntax }) : null; }).filter(Boolean).join(' · ')),
      R.length ? h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, L.feature), browsers.map((b) => h('th', {}, b.key)))), h('tbody', {}, R.map((r) => h('tr', {}, h('td', {}, h('span', { class: 'mut' }, kl(r.kind) + ' '), h('code', {}, r.name)), browsers.map((b) => h('td', {}, r.by[b.key] ? h('span', { class: 's-' + r.by[b.key] + ' no' }, '✗') : '✓')))))) : h('p', { class: 'chip ok' }, '✓'));
  }
  function devices() {
    if (!D.devices.length) return h('p', { class: 'mut' }, L.noDev);
    return h('div', {}, D.devices.map((d) => h('section', {}, h('h3', {}, d.device.ua.slice(0, 110)), h('p', { class: 'mut' }, `${d.device.screen} · dpr ${d.device.dpr} · viewport ${d.device.vw}×${d.device.vh} · ${d.device.lang} · ${new Date(d.device.time).toLocaleString()}`),
      h('ul', { class: 'iss' }, (d.features || []).map((f) => h('li', { class: 's-' + f.sev }, kl(f.kind) + ': ', h('code', {}, f.name + (f.note ? ' (' + L.w_insecure + ')' : ''))))),
      h('table', {}, h('tbody', {}, d.pages.map((p) => h('tr', {}, h('td', {}, h('code', {}, p.path)), h('td', {}, p.ok ? '' : h('span', { class: 'no' }, '✗ ' + (p.error || ''))), h('td', {}, [p.overflowX ? '⚠ overflow-x' : '', ...(p.errors || []).map((e) => '✗ ' + e)].filter(Boolean).join(' · ')), h('td', {}, (p.shots || []).map((s) => h('a', { href: s, target: '_blank' }, '📷'))))))))));
  }
  function run() {
    const m = D.meta;
    return h('div', {}, h('pre', {}, JSON.stringify({ ...m, pagesCrawled: D.site.pages.length, robotsSkipped: D.site.robots.disallowedSkipped, limitedMode: D.site.limited, thirdPartyScriptsNotScanned: D.site.thirdParty.length, browsers: D.browsers }, null, 2)));
  }

  // ---------- group dialog ----------
  const dlg = $('#dlg');
  function open(g) {
    let tab = 'side'; const real = g.filter((c) => c.shot);
    const A = { a: real[0]?.id, b: real[1]?.id || real[0]?.id };
    const body = h('div', { class: 'db' });
    const tabsEl = h('div', { class: 'dh' }, h('h3', {}, g[0].path + '  ·  ' + g[0].vp + ' · ' + g[0].scheme + (g[0].mode !== 'default' ? ' · ' + g[0].mode : '')), ...['side', 'swipe', 'blink', 'diff', 'issuesT', 'geom'].map((t) => h('button', { 'data-t': t, onclick: () => { tab = t; draw(); } }, L[t])), h('button', { onclick: () => dlg.close() }, L.close));
    const pick = (k) => h('select', { onchange: (e) => { A[k] = e.target.value; draw(); } }, real.map((c) => h('option', { value: c.id, selected: A[k] === c.id }, c.browser)));
    const by = (id) => g.find((c) => c.id === id);
    const fig = (c, src) => h('figure', {}, h('figcaption', {}, c.browser + (c.emulated ? ' (' + L.emulated + ')' : '') + (c.consensus ? ' ★' : '') + (c.diff ? ` · ${(c.diff.score * 100).toFixed(1)}% ${L.vsMedoid}` : '')), h('img', { src: src || c.shot }));
    function draw() {
      for (const b of tabsEl.querySelectorAll('button[data-t]')) b.classList.toggle('on', b.dataset.t === tab);
      let el;
      if (tab === 'side') el = h('div', { class: 'side' }, real.map((c) => fig(c)));
      else if (tab === 'swipe') {
        const top = h('img', { class: 'top', src: by(A.a).shot }), r = h('input', { type: 'range', min: 0, max: 100, value: 50, oninput: (e) => { top.style.clipPath = `inset(0 ${100 - e.target.value}% 0 0)`; } }); top.style.clipPath = 'inset(0 50% 0 0)';
        el = h('div', {}, h('p', {}, 'A ', pick('a'), ' ↔ B ', pick('b')), h('div', { class: 'sw' }, h('img', { src: by(A.b).shot }), top), r);
      } else if (tab === 'blink') {
        const img = h('img', { src: by(A.a).shot }); let on = true, tm = null;
        const flip = () => { on = !on; img.src = by(on ? A.a : A.b).shot; };
        el = h('div', { class: 'one' }, h('p', {}, pick('a'), ' ⇄ ', pick('b'), ' ', h('button', { class: 'btn', onclick: flip }, '⇄'), ' ', h('label', {}, h('input', { type: 'checkbox', onchange: (e) => { clearInterval(tm); if (e.target.checked) tm = setInterval(flip, 650); } }), ' auto')), img);
        dlg.addEventListener('close', () => clearInterval(tm), { once: true });
      } else if (tab === 'diff') {
        const dd = g.filter((c) => c.diff?.file || c.baseline?.file);
        el = dd.length ? h('div', { class: 'side' }, dd.flatMap((c) => [c.diff?.file ? fig(c, c.diff.file) : null, c.baseline?.file ? h('figure', {}, h('figcaption', {}, c.browser + ' · ' + L.baseline + ' ' + (c.baseline.score * 100).toFixed(1) + '%'), h('img', { src: c.baseline.file })) : null])) : h('p', { class: 'chip ok' }, '✓');
      } else if (tab === 'issuesT') {
        const meta = (c) => '  HTTP ' + c.status + (c.fps != null ? ' · ' + c.fps + ' fps' : '') + (c.timing && c.timing.fcp ? ' · FCP ' + c.timing.fcp + 'ms' : '') + (c.timing && c.timing.longest ? ' · long task ' + c.timing.longest + 'ms' : '');
        el = h('div', {}, g.map((c) => h('section', {}, h('h4', {}, c.browser, c.status ? h('span', { class: 'mut' }, meta(c)) : null), (c.issues || []).length ? h('ul', { class: 'iss' }, c.issues.map((i) => h('li', { class: 's-' + i.sev }, '[' + i.sev + '] ', fmt(i)))) : h('span', { class: 'chip ok' }, '✓'))));
      } else {
        el = h('div', {}, g.map((c) => h('section', {}, h('h4', {}, c.browser), (c.outliers || []).length ? h('table', {}, h('tbody', {}, c.outliers.map((o) => h('tr', {}, h('td', {}, h('code', {}, o.key)), h('td', {}, `Δx ${o.dx} Δy ${o.dy} Δw ${o.dw} Δh ${o.dh}`))))) : h('span', { class: 'chip ok' }, '✓'))));
      }
      body.replaceChildren(el);
    }
    dlg.replaceChildren(tabsEl, body); draw(); dlg.showModal();
  }
  render();
})();
