// Feature probes. Node builds plain-source probes (no eval inside the page for API/CSS checks) which run inside
// each real browser. Syntax checks need Function() so they are run on about:blank (no page CSP).
export const API = [
  ['IntersectionObserver', /IntersectionObserver/, "typeof IntersectionObserver==='function'"],
  ['ResizeObserver', /ResizeObserver/, "typeof ResizeObserver==='function'"],
  ['structuredClone', /structuredClone\s*\(/, "typeof structuredClone==='function'"],
  ['Array.prototype.at', /\.at\(\s*-?\d/, "typeof [].at==='function'"],
  ['String.prototype.replaceAll', /\.replaceAll\(/, "typeof ''.replaceAll==='function'"],
  ['Object.hasOwn', /Object\.hasOwn\(/, "typeof Object.hasOwn==='function'"],
  ['Array.prototype.findLast', /\.findLast(Index)?\(/, "typeof [].findLast==='function'"],
  ['Promise.withResolvers', /Promise\.withResolvers/, "typeof Promise.withResolvers==='function'"],
  ['AbortSignal.timeout', /AbortSignal\.timeout/, "typeof AbortSignal.timeout==='function'"],
  ['navigator.clipboard', /navigator\.clipboard/, "!!navigator.clipboard"],
  ['navigator.share', /navigator\.share\b/, "typeof navigator.share==='function'"],
  ['serviceWorker', /serviceWorker/, "'serviceWorker' in navigator"],
  ['OffscreenCanvas', /OffscreenCanvas/, "typeof OffscreenCanvas==='function'"],
  ['WebGL2', /webgl2|WebGL2RenderingContext/, "typeof WebGL2RenderingContext==='function'"],
  ['WebGPU', /navigator\.gpu/, "!!navigator.gpu"],
  ['requestIdleCallback', /requestIdleCallback/, "typeof requestIdleCallback==='function'"],
  ['View Transitions', /startViewTransition/, "typeof document.startViewTransition==='function'"],
  ['Intl.Segmenter', /Intl\.Segmenter/, "typeof Intl.Segmenter==='function'"],
  ['CompressionStream', /CompressionStream/, "typeof CompressionStream==='function'"],
  ['File System Access', /showOpenFilePicker|showSaveFilePicker/, "typeof showOpenFilePicker==='function'"],
  ['BroadcastChannel', /BroadcastChannel/, "typeof BroadcastChannel==='function'"],
  ['popover attribute', /\bpopover\b/, "'popover' in HTMLElement.prototype"],
  ['<dialog>.showModal', /showModal\(/, "typeof HTMLDialogElement==='function'&&typeof HTMLDialogElement.prototype.showModal==='function'"],
  ['Temporal', /Temporal\./, "typeof Temporal==='object'"],
  ['Web Share Target / Bluetooth', /navigator\.bluetooth/, "!!navigator.bluetooth"],
  ['WebAssembly', /WebAssembly/, "typeof WebAssembly==='object'"],
  ['SharedArrayBuffer', /SharedArrayBuffer/, "typeof SharedArrayBuffer==='function'"],
  ['ES modules in workers', /type:\s*['"]module['"]/, "true"],
];

export const SYN = [
  ['optional chaining ?.', /\w\?\.\w|\)\?\.|\]\?\./, 'var a={};return a?.b'],
  ['nullish ??', /\?\?(?!=)/, 'return 1??2'],
  ['logical assignment ??=', /\?\?=|\|\|=|&&=/, 'var a;a??=1;return a'],
  ['regex lookbehind', /\(\?<[=!]/, 'return /(?<=a)b/.test("ab")'],
  ['regex named groups', /\(\?<\w+>/, 'return /(?<x>a)/.exec("a").groups.x'],
  ['class fields', /\bstatic\s*\{|^\s*#\w+\s*[=;]/m, 'class A{x=1;#y=2;static{}};return new A().x'],
  ['BigInt literals', /\b\d+n\b/, 'return 1n+2n'],
];

const wrap = (s) => `try{return !!(${s})}catch(e){return false}`;

export function usedFeatures(jsText) {
  return { api: API.filter(([, re]) => re.test(jsText)).map((x) => x[0]), syn: SYN.filter(([, re]) => re.test(jsText)).map((x) => x[0]) };
}

export function buildApiProbe(names) {
  const parts = API.filter((a) => names.includes(a[0])).map(([n, , t]) => `r[${JSON.stringify(n)}]=(()=>{${wrap(t)}})();`);
  return `(()=>{const r={};${parts.join('')}return {secure:!!window.isSecureContext,r}})()`;
}

export function buildSynProbe(names) {
  const parts = SYN.filter((s) => names.includes(s[0])).map(([n, , src]) => `try{new Function(${JSON.stringify(src)});r[${JSON.stringify(n)}]=true}catch(e){r[${JSON.stringify(n)}]=false}`);
  return `(()=>{const r={};${parts.join(';')};return r})()`;
}

export function buildCssProbe(sel, decl) {
  return `(()=>{const S=${JSON.stringify(sel)},D=${JSON.stringify(decl)};
  const ok=typeof CSS!=='undefined'&&CSS.supports&&CSS.supports('selector(a)');
  const bs=ok?S.filter(s=>{try{return !CSS.supports('selector('+s+')')}catch(e){return true}}):[];
  const bd=D.filter(([p,v])=>{try{return !CSS.supports(p,v)}catch(e){return true}});
  const at={container:typeof CSSContainerRule==='function',layer:typeof CSSLayerBlockRule==='function',property:typeof CSSPropertyRule==='function',
    scope:typeof CSSScopeRule==='function',nesting:typeof CSSNestedDeclarations==='function'||(typeof CSSStyleRule==='function'&&'cssRules' in CSSStyleRule.prototype),
    startingStyle:typeof CSSStartingStyleRule==='function'};
  return {selApi:ok,sel:bs,decl:bd,at}})()`;
}

const vendor = /-(webkit|moz|ms|o)-/;
export function classifyCss(res, site) {
  const out = [];
  for (const s of res.sel || []) out.push({ sev: vendor.test(s) ? 'info' : 'warn', kind: 'selector', name: s });
  const okProps = new Set(site.decl.filter(([p, v]) => !(res.decl || []).some(([bp, bv]) => bp === p && bv === v)).map(([p]) => p));
  for (const [p, v] of res.decl || []) {
    out.push({ sev: vendor.test(p + v) || okProps.has(p) ? 'info' : 'warn', kind: 'declaration', name: `${p}: ${v}` });
  }
  const used = new Set(site.atrules || []);
  for (const [k, ok] of Object.entries(res.at || {})) {
    const map = { container: '@container', layer: '@layer', property: '@property', scope: '@scope', startingStyle: '@starting-style' };
    if (!ok && map[k] && used.has(map[k])) out.push({ sev: 'warn', kind: 'at-rule', name: map[k] });
    if (k === 'nesting' && !ok && site.nesting) out.push({ sev: 'warn', kind: 'css', name: 'CSS nesting' });
  }
  return out;
}
