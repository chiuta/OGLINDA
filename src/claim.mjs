import { randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { isPrivateHost } from './util.mjs';
import { UA } from './crawl.mjs';

const FILE = path.join(os.homedir(), '.oglinda', 'claims.json');
const load = async () => { try { return JSON.parse(await readFile(FILE, 'utf8')); } catch { return {}; } };

/** Ownership proof for public hosts: put the printed token at /.well-known/oglinda.txt. */
export async function makeClaim(origin) {
  const c = await load(); const token = c[origin] || randomBytes(18).toString('hex');
  c[origin] = token; await mkdir(path.dirname(FILE), { recursive: true }); await writeFile(FILE, JSON.stringify(c, null, 2));
  return { token, url: origin + '/.well-known/oglinda.txt' };
}

export async function verifyClaim(origin) {
  const token = (await load())[origin]; if (!token) return false;
  try { const r = await fetch(origin + '/.well-known/oglinda.txt', { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(10000) }); return r.ok && (await r.text()).includes(token); } catch { return false; }
}

/** Private/loopback hosts are always allowed; public ones need a verified claim. */
export const mayServe = async (origin) => isPrivateHost(new URL(origin).hostname) || verifyClaim(origin);
