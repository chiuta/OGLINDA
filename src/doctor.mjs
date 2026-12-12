// `oglinda doctor` — what can be tested on this machine, and what to install to test more.
import { discover } from './discover.mjs';
import { spawnSync } from 'node:child_process';
import os from 'node:os';

const has = (cmd) => spawnSync(process.platform === 'win32' ? 'where' : 'which', [cmd], { stdio: 'ignore' }).status === 0;
const HINT = {
  linux: {
    chromium: 'install Google Chrome / Chromium (or point to one with --browser-path chrome=/path)',
    gecko: 'install Firefox (a portable copy works: --browser-path firefox=/path/to/firefox)',
    webkit: 'sudo apt install webkit2gtk-driver xvfb   (Fedora: webkit2gtk4.1-devel + xorg-x11-server-Xvfb)',
  },
  darwin: { chromium: 'install Google Chrome / Edge / Brave', gecko: 'install Firefox', webkit: 'Safari is built in: run `safaridriver --enable` once, then Safari → Develop → Allow Remote Automation' },
  win32: { chromium: 'install Chrome or Edge (or use PortableApps.com / LiberKey copies — scanned automatically)', gecko: 'install Firefox (or a PortableApps.com / LiberKey copy)', webkit: 'no WebKit driver on Windows: not available' },
};

export async function doctor(log = console.log) {
  const found = await discover(); const plat = HINT[process.platform] ? process.platform : 'linux'; const out = [];
  const add = (ok, msg, hint) => { out.push({ ok, msg, hint }); log(`${ok === true ? '✓' : ok === false ? '✗' : '!'} ${msg}${hint ? `\n    → ${hint}` : ''}`); };
  const major = +process.versions.node.split('.')[0];
  add(major >= 24 ? true : null, `Node.js ${process.versions.node}${major >= 24 ? '' : ' (OGLINDA targets Node ≥ 24; it works on 22 but CI uses 24)'}`, major >= 24 ? '' : 'install the newest Node.js LTS');
  add(true, `${os.platform()} ${os.release()} · ${os.cpus().length} CPU · ${Math.round(os.totalmem() / 2 ** 30)} GB RAM`);
  for (const [fam, label] of [['chromium', 'Blink (Chrome/Edge/Brave/…)'], ['gecko', 'Gecko (Firefox)'], ['webkit', 'WebKit (Safari / WebKitGTK)']]) {
    const list = found.filter((b) => b.family === fam);
    if (list.length) add(true, `${label}: ${list.map((b) => `${b.name}${b.version ? ' ' + b.version : ''}`).join(', ')}`);
    else add(false, `${label}: not found`, HINT[plat][fam]);
  }
  const engines = new Set(found.map((b) => b.family)).size;
  add(engines >= 3 ? true : null, `${engines} engine(s) available — ${engines >= 3 ? 'visual and geometry consensus is meaningful' : engines === 2 ? 'with 2 engines a visual difference is reported once, as a warning (no majority)' : 'with 1 engine only per-page checks run, no cross-browser comparison'}`);
  if (process.platform === 'linux') {
    const display = process.env.DISPLAY || process.env.WAYLAND_DISPLAY;
    if (found.some((b) => b.family === 'webkit')) add(display ? true : has('xvfb-run') ? null : false, display ? 'display available (WebKitGTK can run)' : has('xvfb-run') ? 'no display: run as `xvfb-run -a oglinda …` for WebKitGTK' : 'no display and no xvfb-run: WebKitGTK cannot start', display || has('xvfb-run') ? '' : 'sudo apt install xvfb');
  }
  log(`\n${out.filter((o) => o.ok === false).length} problem(s), ${out.filter((o) => o.ok === null).length} note(s).`);
  return found.length ? 0 : 1;
}
