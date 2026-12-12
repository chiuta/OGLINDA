// Validates every src/lang/*.txt: line count, index prefixes, placeholder sets, expected script.
import { readFileSync } from 'node:fs';
import { KEYS, LANGS } from '../src/i18n.mjs';
const rd = (c) => { try { return readFileSync(new URL(`../src/lang/${c}.txt`, import.meta.url), 'utf8').split(/\r?\n/).filter(Boolean); } catch { return null; } };
const en = rd('en'); const ph = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
const SCRIPT = { uk: /[Ѐ-ӿ]/, ru: /[Ѐ-ӿ]/, sr: /[Ѐ-ӿ]/, bg: /[Ѐ-ӿ]/, mk: /[Ѐ-ӿ]/, rue: /[Ѐ-ӿ]/, el: /[Ͱ-Ͽ]/, yi: /[֐-׿]/, hy: /[԰-֏]/ };
const NOLATIN = new Set(['uk', 'ru', 'sr', 'bg', 'mk', 'rue', 'el', 'yi', 'hy']);
let bad = 0; const err = (c, m) => { bad++; console.log(`✗ ${c}: ${m}`); };
console.log('keys:', KEYS.length);
for (const c of LANGS) {
  const L = rd(c); if (!L) { err(c, 'missing file'); continue; }
  if (L.length !== KEYS.length) err(c, `${L.length} lines, expected ${KEYS.length}`);
  L.forEach((line, i) => {
    const m = /^(\d+)\|(.*)$/.exec(line); if (!m || +m[1] !== i) return err(c, `line ${i}: bad prefix`);
    if (ph(m[2]) !== ph(en[i].replace(/^\d+\|/, ''))) err(c, `${KEYS[i]}: placeholders differ (${ph(m[2])} vs ${ph(en[i])})`);
    if (!m[2].trim()) err(c, `${KEYS[i]}: empty`);
    if (SCRIPT[c] && /^(matrix|types|compat|devices|errors|warns|all|close|raport|done)$/.test(KEYS[i]) && !SCRIPT[c].test(m[2])) err(c, `${KEYS[i]}: expected ${c} script`);
    if (NOLATIN.has(c) && /^[A-Za-z ]{6,}$/.test(m[2]) && !/^(API|CSS)$/.test(m[2])) err(c, `${KEYS[i]}: Latin text in non-Latin language`);
  });
}
console.log(bad ? `\n${bad} problems` : `\nOK: ${LANGS.length} languages × ${KEYS.length} keys`);
process.exit(bad ? 1 : 0);
