import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { allDicts, NAMES, RTL, LANGS } from './i18n.mjs';

const read = (f) => readFile(new URL(f, import.meta.url), 'utf8');

/** Single-file, offline report. The CSP below makes network access impossible: the report cannot phone home. */
export async function renderReport(data, { dir, inline = false, lang = 'ro' } = {}) {
  const d = structuredClone(data);
  if (inline) {
    for (const c of d.cells) for (const k of ['shot']) if (c[k]) { try { c[k] = 'data:image/png;base64,' + (await readFile(path.join(dir, c[k]))).toString('base64'); } catch {} }
    for (const c of d.cells) for (const o of [c.diff, c.baseline]) if (o?.file) { try { o.file = 'data:image/png;base64,' + (await readFile(path.join(dir, o.file))).toString('base64'); } catch {} }
  }
  const json = JSON.stringify(d).replace(/</g, '\\u003c').replace(/[\u2028\u2029]/g, (c) => '\\u' + c.charCodeAt(0).toString(16));
  const ALL = JSON.stringify(allDicts()).replace(/</g, '\\u003c');
  return `<!doctype html>
<html lang="${lang}" dir="${RTL.has(lang) ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src * data: blob:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<title>OGLINDA — ${new URL(d.meta.url).host}</title>
<style>${await read('./viewer.css')}</style></head>
<body><div id="app"></div><dialog id="dlg"></dialog>
<script>const D=${json};const ALL=${ALL};const NAMES=${JSON.stringify(NAMES)};const RTLS=${JSON.stringify([...RTL])};let LANG=${JSON.stringify(LANGS.includes(lang) ? lang : 'en')};let L=ALL[LANG];
${await read('./viewer.js')}</script></body></html>`;
}
