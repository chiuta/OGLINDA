import { createHash } from 'node:crypto';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const sha = (s, n = 10) => createHash('sha1').update(String(s)).digest('hex').slice(0, n);
export const median = (a) => {
  const b = [...a].sort((x, y) => x - y), n = b.length;
  return n ? (n % 2 ? b[(n - 1) / 2] : (b[n / 2 - 1] + b[n / 2]) / 2) : 0;
};

const BOOL = new Set(['headed', 'authorized', 'inline', 'keep-animations', 'keep-scrollbars', 'render-crawl',
  'json', 'help', 'no-robots', 'quiet', 'verbose', 'no-sitemap', 'no-404', 'soft-gl', 'no-soft-gl', 'fail']);

export function parseArgs(argv) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { o._.push(a); continue; }
    const [k, v] = a.slice(2).split(/=(.*)/s, 2);
    if (v !== undefined) o[k] = v;
    else if (BOOL.has(k)) o[k] = true;
    else if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) o[k] = argv[++i];
    else o[k] = true;
  }
  return o;
}

export const list = (v, d) => (v === undefined || v === true ? d : String(v).split(',').map((s) => s.trim()).filter(Boolean));

/** "390x844", "390x844@3" (dpr), "390x844m" (force mobile) */
export function parseViewport(s) {
  const m = /^(\d+)x(\d+)(?:@([\d.]+))?(m)?$/.exec(s);
  if (!m) throw new Error('viewport invalid: ' + s);
  return { id: s, w: +m[1], h: +m[2], dpr: m[3] ? +m[3] : 1, mobile: !!m[4] || +m[1] <= 500 };
}

export const isPrivateHost = (h) => {
  h = h.replace(/^\[|\]$/g, '').toLowerCase();
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.test')) return true;
  // prefixele numerice contează doar pentru adrese IP literale: „10.exemplu.com” sau „127.exemplu.com” sunt gazde publice
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h)) return /^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h) || /^169\.254\./.test(h);
  return h === '::1' || (h.includes(':') && /^f[cd][0-9a-f]{2}:/.test(h));
};

export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
