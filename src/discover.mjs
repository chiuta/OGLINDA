import { execFile } from 'node:child_process';
import { access, readdir } from 'node:fs/promises';
import { constants } from 'node:fs';
import path from 'node:path';
import os from 'node:os';

// id, display name, family, per-platform candidates. Everything is looked up locally; nothing is downloaded.
const CATALOG = [
  { id: 'chrome', name: 'Google Chrome', family: 'chromium', linux: ['google-chrome', 'google-chrome-stable'], darwin: ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'], win: ['Google\\Chrome\\Application\\chrome.exe'] },
  { id: 'chromium', name: 'Chromium', family: 'chromium', linux: ['chromium', 'chromium-browser', '/snap/bin/chromium'], darwin: ['/Applications/Chromium.app/Contents/MacOS/Chromium'], win: ['Chromium\\Application\\chrome.exe'] },
  { id: 'edge', name: 'Microsoft Edge', family: 'chromium', linux: ['microsoft-edge', 'microsoft-edge-stable'], darwin: ['/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'], win: ['Microsoft\\Edge\\Application\\msedge.exe'] },
  { id: 'brave', name: 'Brave', family: 'chromium', linux: ['brave-browser', 'brave'], darwin: ['/Applications/Brave Browser.app/Contents/MacOS/Brave Browser'], win: ['BraveSoftware\\Brave-Browser\\Application\\brave.exe'] },
  { id: 'vivaldi', name: 'Vivaldi', family: 'chromium', linux: ['vivaldi', 'vivaldi-stable'], darwin: ['/Applications/Vivaldi.app/Contents/MacOS/Vivaldi'], win: ['Vivaldi\\Application\\vivaldi.exe'] },
  { id: 'opera', name: 'Opera', family: 'chromium', linux: ['opera'], darwin: ['/Applications/Opera.app/Contents/MacOS/Opera'], win: ['Opera\\opera.exe', 'Programs\\Opera\\opera.exe'] },
  { id: 'firefox', name: 'Mozilla Firefox', family: 'gecko', linux: ['firefox', 'firefox-esr'], darwin: ['/Applications/Firefox.app/Contents/MacOS/firefox'], win: ['Mozilla Firefox\\firefox.exe'] },
  { id: 'webkitgtk', name: 'WebKitGTK (MiniBrowser)', family: 'webkit', linux: ['WebKitWebDriver', '/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/WebKitWebDriver', '/usr/lib/x86_64-linux-gnu/webkit2gtk-4.0/WebKitWebDriver', '/usr/lib/aarch64-linux-gnu/webkit2gtk-4.1/WebKitWebDriver', '/usr/lib64/webkit2gtk-4.1/WebKitWebDriver', '/usr/libexec/webkit2gtk-4.1/WebKitWebDriver'] }, // Debian/Ubuntu: apt install webkit2gtk-driver
  { id: 'safari', name: 'Safari', family: 'webkit', darwin: ['/usr/bin/safaridriver'] }, // driver shipped with macOS; exe = the driver
];

const exists = async (p) => { try { await access(p, constants.X_OK); return true; } catch { return false; } };

async function which(cmd) {
  if (path.isAbsolute(cmd)) return (await exists(cmd)) ? cmd : null;
  for (const d of (process.env.PATH || '').split(path.delimiter)) {
    const p = path.join(d, cmd);
    if (d && (await exists(p))) return p;
  }
  return null;
}

const version = (exe) => new Promise((res) => {
  if (process.platform === 'win32') return res(null); // `--version` would open a window; CDP reports it after launch
  execFile(exe, ['--version'], { timeout: 4000 }, (e, out) => res(e ? null : (/[\d]+\.[\d.]+/.exec(out) || [null])[0]));
});

export async function discover({ extra = {}, portableDirs = [] } = {}) {
  const found = [];
  const plat = process.platform === 'win32' ? 'win' : process.platform === 'darwin' ? 'darwin' : 'linux';
  const roots = plat === 'win'
    ? [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean)
    : [];
  for (const b of CATALOG) {
    let exe = null;
    if (extra[b.id]) exe = (await exists(extra[b.id])) ? extra[b.id] : null;
    for (const c of b[plat] || []) {
      if (exe) break;
      if (plat === 'win') { for (const r of roots) { const p = path.join(r, c); if (await exists(p)) { exe = p; break; } } }
      else exe = await which(c);
    }
    if (exe) found.push({ id: b.id, name: b.name, family: b.family, exe, version: await version(exe) });
  }
  // custom names via --browser-path name=/path (e.g. an older portable Chrome kept in a PortableApps folder)
  for (const [id, exe] of Object.entries(extra)) {
    if (found.some((f) => f.id === id) || !(await exists(exe))) continue;
    found.push({ id, name: id, family: /firefox|gecko|librewolf|waterfox/i.test(exe) ? 'gecko' : 'chromium', exe, version: await version(exe) });
  }
  // portable suites (PortableApps.com, LiberKey) + user-given dirs (CUFAR, USB sticks, ...)
  const seenExe = new Set(found.map((f) => f.exe));
  for (const { root, tag } of await suiteRoots(portableDirs)) {
    for (const hit of await scanTree(root)) {
      if (seenExe.has(hit.exe)) continue; seenExe.add(hit.exe);
      let id = `${hit.id}@${tag}`; for (let n = 2; found.some((f) => f.id === id); n++) id = `${hit.id}@${tag}${n}`;
      found.push({ id, name: `${hit.name} (${tag === 'pa' ? 'PortableApps' : tag === 'lk' ? 'LiberKey' : 'portabil'}: ${hit.folder})`, family: hit.family, exe: hit.exe, version: await version(hit.exe), portable: true });
    }
  }
  return found;
}

export const machineInfo = () => ({ os: `${os.type()} ${os.release()}`, arch: os.arch(), cpus: os.cpus().length, node: process.version });

// ---------- portable suites ----------
const EXES = [ // exe file name (win / posix) -> id, family, display name
  [/^(chrome|google-chrome)(\.exe)?$/i, 'chrome', 'chromium', 'Chrome'], [/^chromium(\.exe)?$/i, 'chromium', 'chromium', 'Chromium'],
  [/^brave(\.exe)?$/i, 'brave', 'chromium', 'Brave'], [/^vivaldi(\.exe)?$/i, 'vivaldi', 'chromium', 'Vivaldi'], [/^opera(\.exe)?$/i, 'opera', 'chromium', 'Opera'],
  [/^msedge(\.exe)?$/i, 'edge', 'chromium', 'Edge'], [/^thorium(\.exe)?$/i, 'thorium', 'chromium', 'Thorium'], [/^iron(\.exe)?$/i, 'iron', 'chromium', 'Iron'],
  [/^firefox(\.exe)?$/i, 'firefox', 'gecko', 'Firefox'], [/^librewolf(\.exe)?$/i, 'librewolf', 'gecko', 'LibreWolf'], [/^waterfox(\.exe)?$/i, 'waterfox', 'gecko', 'Waterfox'], [/^floorp(\.exe)?$/i, 'floorp', 'gecko', 'Floorp'],
];
const SKIP_DIR = /^(data|other|profile|profiles|cache|\$pluginsdir|updates?|crashpad|locales|resources|swiftshader|node_modules|\.git)$/i;

async function suiteRoots(extraDirs) {
  const r = []; const add = async (root, tag) => { try { await readdir(root); r.push({ root, tag }); } catch {} };
  const win = process.platform === 'win32';
  const bases = [];
  if (win) for (let c = 65; c <= 90; c++) bases.push(String.fromCharCode(c) + ':\\');
  else { bases.push(os.homedir()); for (const m of ['/media', '/mnt', '/run/media', '/Volumes']) { try { for (const d of await readdir(m)) { bases.push(path.join(m, d)); try { for (const d2 of await readdir(path.join(m, d))) bases.push(path.join(m, d, d2)); } catch {} } } catch {} } }
  if (win) for (const e of ['USERPROFILE', 'LOCALAPPDATA', 'APPDATA']) if (process.env[e]) bases.push(process.env[e], path.join(process.env[e], 'Documents'));
  for (const b of bases) {
    for (const n of ['PortableApps', 'PortableApps.com']) await add(path.join(b, n), 'pa');
    for (const n of ['LiberKey', path.join('LiberKey', 'MyApps'), path.join('LiberKey', 'Apps'), 'MyApps']) await add(path.join(b, n), 'lk');
  }
  for (const [env, tag] of [['PORTABLEAPPS_DIR', 'pa'], ['LIBERKEY_DIR', 'lk']]) if (process.env[env]) await add(process.env[env], tag);
  for (const d of (process.env.OGLINDA_PORTABLE_ROOTS || '').split(path.delimiter).filter(Boolean).concat(extraDirs)) {
    const tag = /liberkey/i.test(d) ? 'lk' : /portableapps/i.test(d) ? 'pa' : 'dir'; await add(d, tag);
  }
  return r;
}

/** Bounded breadth-first search for browser executables below `root` (shallowest hit per application folder wins). */
async function scanTree(root, maxDepth = 6) {
  const hits = new Map(); const q = [[root, 0, null]]; let seen = 0;
  while (q.length && seen++ < 20000) {
    const [dir, depth, top] = q.shift(); let ents;
    try { ents = await readdir(dir, { withFileTypes: true }); } catch { continue; }
    for (const e of ents) {
      const full = path.join(dir, e.name);
      if (e.isDirectory() && depth < maxDepth && !SKIP_DIR.test(e.name)) q.push([full, depth + 1, top || e.name]);
      else if (e.isFile() || e.isSymbolicLink()) {
        const m = EXES.find((x) => x[0].test(e.name)); if (!m || (process.platform !== 'win32' && /\.exe$/i.test(e.name)) || !(await exists(full))) continue;
        const k = `${top}|${m[1]}`; if (!hits.has(k)) hits.set(k, { id: m[1], family: m[2], name: m[3], folder: (top || '').replace(/Portable$/i, ''), exe: full });
      }
    }
  }
  return [...hits.values()];
}
