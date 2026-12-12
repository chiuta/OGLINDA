// i18n for 27 languages. Each src/lang/<code>.txt has one string per line, in KEYS order, as "NN|text".
// Missing/invalid lines fall back to English. Validate with: node tools/check-i18n.mjs
import { readFileSync } from 'node:fs';

export const KEYS = ['matrix', 'types', 'compat', 'devices', 'run', 'errors', 'warns', 'infos', 'cellsT', 'pagesT', 'search', 'all', 'onlyIssues', 'emulated', 'shotsMissing',
  'members', 'reps', 'issuesT', 'feature', 'noDev', 'vsMedoid', 'baseline', 'side', 'swipe', 'blink', 'diff', 'geom', 'close',
  'found', 'none_found', 'crawl_start', 'crawl_done', 'robots_skip', 'limited', 'cells', 'capped', 'done', 'raport',
  'm_launch', 'm_crash', 'm_nav', 'm_not_ready', 'm_tall', 'm_webgl', 'm_overflow_x', 'm_truncated', 'm_tap', 'm_img', 'm_font', 'm_fps', 'm_longtask', 'm_empty', 'm_decode',
  'm_blank', 'm_canvas_blank', 'm_layout', 'm_visual_diff', 'm_regression', 'w_consensus', 'm_height_delta', 'w_insecure', 'm_probed',
  'k_selector', 'k_declaration', 'k_atrule', 'k_api', 'k_syntax', 'k_css', 'a_start', 'a_sending', 'a_done', 'a_error', 'c_cluster', 'c_sum', 'c_claim', 'c_lan', 'f_viewport', 'f_scheme', 'f_mode', 'h_discover', 'h_crawl', 'h_run', 'h_report', 'h_lan', 'h_claim', 'h_doctor', 'h_selftest', 'h_opts'];

export const LANGS = ['en', 'ro', 'fr', 'it', 'es', 'pt', 'de', 'hu', 'uk', 'rmy', 'tr', 'crh', 'ru', 'sr', 'sk', 'bg', 'hr', 'el', 'yi', 'cs', 'pl', 'hy', 'rue', 'sq', 'mk', 'eo', 'la'];
export const NAMES = { en: 'English', ro: 'Română', fr: 'Français', it: 'Italiano', es: 'Español', pt: 'Português', de: 'Deutsch', hu: 'Magyar', uk: 'Українська', rmy: 'Romani', tr: 'Türkçe', crh: 'Qırımtatarca', ru: 'Русский', sr: 'Српски', sk: 'Slovenčina', bg: 'Български', hr: 'Hrvatski', el: 'Ελληνικά', yi: 'ייִדיש', cs: 'Čeština', pl: 'Polski', hy: 'Հայերեն', rue: 'Русиньскый', sq: 'Shqip', mk: 'Македонски', eo: 'Esperanto', la: 'Latina' };
export const RTL = new Set(['yi', 'ar', 'he', 'fa', 'ur']);

const cache = {};
export function load(code) {
  if (cache[code]) return cache[code];
  let txt; try { txt = readFileSync(new URL(`./lang/${code}.txt`, import.meta.url), 'utf8'); } catch { return (cache[code] = {}); }
  const d = {};
  for (const line of txt.split(/\r?\n/)) { const m = /^(\d+)\|(.*)$/.exec(line); if (m && KEYS[+m[1]]) d[KEYS[+m[1]]] = m[2].replace(/\\n/g, '\n'); }
  return (cache[code] = d);
}
export const dict = (lang) => ({ ...load('en'), ...load(lang) });
export const allDicts = () => Object.fromEntries(LANGS.map((c) => [c, dict(c)]));
export function tr(lang = 'ro') { const d = dict(lang); return (k, v = {}) => String(d[k] ?? k).replace(/\{(\w+)\}/g, (_, n) => v[n] ?? ''); }
export function detectLang(env = process.env) {
  // first usable of: OGLINDA_LANG, LC_ALL, LC_MESSAGES, LANG, LANGUAGE (colon list), then the runtime's own locale; default English
  const cands = [env.OGLINDA_LANG, env.LC_ALL, env.LC_MESSAGES, env.LANG, ...(env.LANGUAGE || '').split(':')];
  try { cands.push(Intl.DateTimeFormat().resolvedOptions().locale); } catch {}
  for (const raw of cands) {
    if (!raw || /^(c|posix)$/i.test(raw)) continue;
    const code = raw.toLowerCase().split(/[._@:\-]/)[0];
    if (LANGS.includes(code)) return code;
  }
  return 'en';
}
