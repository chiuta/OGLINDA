// Tiny tolerant CSS walker (no dependencies). Extracts selectors, declarations and at-rules so that the
// browsers themselves can be asked "do you support this?" at run time (CSS.supports) — truth comes from the engine,
// not from a database.
export function extractCss(text, out = { selectors: new Set(), decls: new Map(), atrules: new Set(), nesting: false }) {
  text = text.replace(/\/\*[\s\S]*?\*\//g, '');
  walk(text, out, false, false);
  return out;
}

function walk(text, out, inRule, guarded) {
  let i = 0;
  while (i < text.length) {
    const start = i;
    let depth = 0, q = null;
    for (; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '\\') i++; else if (c === q) q = null; }
      else if (c === '"' || c === "'") q = c;
      else if (c === '(' || c === '[') depth++;
      else if (c === ')' || c === ']') depth--;
      else if (depth <= 0 && (c === ';' || c === '{' || c === '}')) break;
    }
    const head = text.slice(start, i).trim();
    if (i >= text.length) { if (head && inRule && !guarded) decl(head, out); break; }
    const c = text[i];
    if (c === '{') {
      let d = 1, j = i + 1, qq = null;
      for (; j < text.length && d > 0; j++) {
        const ch = text[j];
        if (qq) { if (ch === '\\') j++; else if (ch === qq) qq = null; }
        else if (ch === '"' || ch === "'") qq = ch;
        else if (ch === '{') d++;
        else if (ch === '}') d--;
      }
      rule(head, text.slice(i + 1, j - 1), out, inRule, guarded);
      i = j;
    } else if (c === ';') { if (head && inRule && !head.startsWith('@') && !guarded) decl(head, out); i++; }
    else i++;
  }
}

function rule(head, body, out, inRule, guarded) {
  if (head.startsWith('@')) {
    const name = /^@([\w-]+)/.exec(head)?.[1] || '';
    out.atrules.add('@' + name);
    if (['media', 'layer', 'container', 'scope', 'document', 'starting-style'].includes(name)) walk(body, out, inRule, guarded);
    else if (name === 'supports') walk(body, out, inRule, true); // guarded by feature query: not a compat problem
    return;
  }
  if (inRule) out.nesting = true;
  if (!guarded) for (const s of splitTop(head)) if (s && !s.includes('&')) out.selectors.add(s.trim());
  walk(body, out, true, guarded);
}

function splitTop(s) {
  const r = []; let d = 0, cur = '';
  for (const c of s) {
    if (c === '(' || c === '[') d++; else if (c === ')' || c === ']') d--;
    if (c === ',' && d === 0) { r.push(cur.trim()); cur = ''; } else cur += c;
  }
  r.push(cur.trim());
  return r;
}

function decl(head, out) {
  const m = /^([-\w]+)\s*:\s*([\s\S]+)$/.exec(head);
  if (!m || m[1].startsWith('--')) return;
  const v = m[2].replace(/\s*!important\s*$/i, '').trim();
  if (!v || /\bvar\(|\benv\(/.test(v)) return;
  const k = m[1].toLowerCase() + '\u0000' + v;
  out.decls.set(k, (out.decls.get(k) || 0) + 1);
}

/** Cap volume: keep every selector, and at most `perProp` distinct values per property. */
export function compact(out, { maxSel = 3000, perProp = 25 } = {}) {
  const per = new Map(), decl = [];
  for (const k of out.decls.keys()) {
    const [p, v] = k.split('\u0000');
    const n = per.get(p) || 0;
    if (n < perProp) { per.set(p, n + 1); decl.push([p, v]); }
  }
  return { sel: [...out.selectors].slice(0, maxSel), decl, atrules: [...out.atrules], nesting: out.nesting };
}
