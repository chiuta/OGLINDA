// PNG decode/encode + block-wise perceptual diff. Zero dependencies (node:zlib only).
import zlib from 'node:zlib';

export function decodePng(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('PNG invalid');
  let p = 8, w, h, bd, ct, il, plte = null, trns = null; const idat = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p), type = buf.toString('latin1', p + 4, p + 8), d = buf.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); bd = d[8]; ct = d[9]; il = d[12]; }
    else if (type === 'IDAT') idat.push(d); else if (type === 'PLTE') plte = d; else if (type === 'tRNS') trns = d;
    p += 12 + len; if (type === 'IEND') break;
  }
  if (bd !== 8 || il !== 0 || ![0, 2, 3, 4, 6].includes(ct)) throw new Error('format PNG nesuportat');
  const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[ct]; const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = w * ch; const px = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], src = y * (stride + 1) + 1, dst = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? px[dst + x - ch] : 0, b = y ? px[dst - stride + x] : 0, c = x >= ch && y ? px[dst - stride + x - ch] : 0;
      let v = raw[src + x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      px[dst + x] = v & 255;
    }
  }
  const data = new Uint8Array(w * h * 4);
  for (let i = 0, n = w * h; i < n; i++) {
    let r, g, b, a = 255;
    if (ct === 6) { r = px[i * 4]; g = px[i * 4 + 1]; b = px[i * 4 + 2]; a = px[i * 4 + 3]; }
    else if (ct === 2) { r = px[i * 3]; g = px[i * 3 + 1]; b = px[i * 3 + 2]; }
    else if (ct === 0) r = g = b = px[i];
    else if (ct === 4) { r = g = b = px[i * 2]; a = px[i * 2 + 1]; }
    else { const k = px[i]; r = plte[k * 3]; g = plte[k * 3 + 1]; b = plte[k * 3 + 2]; a = trns && k < trns.length ? trns[k] : 255; }
    data[i * 4] = r; data[i * 4 + 1] = g; data[i * 4 + 2] = b; data[i * 4 + 3] = a;
  }
  return { w, h, data };
}

const chunk = (type, d) => {
  const t = Buffer.from(type, 'latin1'), len = Buffer.alloc(4); len.writeUInt32BE(d.length);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32(Buffer.concat([t, d])) >>> 0);
  return Buffer.concat([len, t, d, crc]);
};

export function encodePng(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 4 })), chunk('IEND', Buffer.alloc(0))]);
}

/** Block-wise diff. A block counts as different when >= `frac` of its pixels exceed the YIQ threshold (anti-aliasing
 *  noise on text edges rarely reaches that), so scores track real layout/rendering differences. */
export function blockDiff(A, B, { block = 16, thr = 35215 * 0.012, frac = 0.06, image = false } = {}) {
  const W = Math.max(A.w, B.w), H = Math.max(A.h, B.h), bw = Math.ceil(W / block), bh = Math.ceil(H / block);
  const cnt = new Uint32Array(bw * bh), tot = new Uint32Array(bw * bh);
  const out = image ? new Uint8Array(W * H * 4) : null; const a = A.data, b = B.data;
  const diffPx = image ? new Uint8Array(W * H) : null;
  for (let y = 0; y < H; y++) {
    const rowB = Math.floor(y / block) * bw;
    for (let x = 0; x < W; x++) {
      const bi = rowB + Math.floor(x / block); tot[bi]++;
      const inA = x < A.w && y < A.h, inB = x < B.w && y < B.h;
      let d = false;
      if (!inA || !inB) d = true;
      else {
        const i = (y * A.w + x) * 4, j = (y * B.w + x) * 4;
        const dr = a[i] - b[j], dg = a[i + 1] - b[j + 1], db = a[i + 2] - b[j + 2];
        if (dr | dg | db) {
          const Y = 0.299 * dr + 0.587 * dg + 0.114 * db, I = 0.596 * dr - 0.274 * dg - 0.322 * db, Q = 0.211 * dr - 0.523 * dg + 0.312 * db;
          d = 0.5053 * Y * Y + 0.299 * I * I + 0.1957 * Q * Q > thr;
        }
      }
      if (d) { cnt[bi]++; if (diffPx) diffPx[y * W + x] = 1; }
    }
  }
  let nd = 0, x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1; const flagged = new Uint8Array(bw * bh);
  for (let i = 0; i < cnt.length; i++) if (cnt[i] / tot[i] >= frac) { flagged[i] = 1; nd++; const bx = i % bw, by = (i / bw) | 0; x0 = Math.min(x0, bx); x1 = Math.max(x1, bx); y0 = Math.min(y0, by); y1 = Math.max(y1, by); }
  const res = { score: nd / (bw * bh), blocks: nd, bbox: nd ? [x0 * block, y0 * block, Math.min(W, (x1 + 1) * block), Math.min(H, (y1 + 1) * block)] : null, heightDelta: B.h - A.h };
  if (image) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 4; const bi = Math.floor(y / block) * bw + Math.floor(x / block);
      if (diffPx[y * W + x] && flagged[bi]) { out[o] = 255; out[o + 1] = 0; out[o + 2] = 80; out[o + 3] = 255; }
      else if (x < A.w && y < A.h) { const i = (y * A.w + x) * 4; const g = 0.3 * a[i] + 0.59 * a[i + 1] + 0.11 * a[i + 2]; const m = flagged[bi] ? 0.55 : 0.2; out[o] = out[o + 1] = out[o + 2] = 255 - (255 - g) * m; out[o + 3] = 255; }
      else { out[o] = 200; out[o + 1] = 200; out[o + 2] = 255; out[o + 3] = 255; }
    }
    res.image = encodePng(W, H, out);
  }
  return res;
}

/** True when the sampled area contains (almost) a single colour. */
export function isUniform(img, x, y, w, h, tol = 2) {
  const x0 = Math.max(0, x | 0), y0 = Math.max(0, y | 0), x1 = Math.min(img.w, (x + w) | 0), y1 = Math.min(img.h, (y + h) | 0);
  if (x1 <= x0 || y1 <= y0) return null;
  const first = ((y0 * img.w) + x0) * 4; const d = img.data;
  const n = 24;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const px = x0 + Math.floor(((x1 - x0 - 1) * i) / (n - 1)), py = y0 + Math.floor(((y1 - y0 - 1) * j) / (n - 1)); const o = (py * img.w + px) * 4;
    if (Math.abs(d[o] - d[first]) > tol || Math.abs(d[o + 1] - d[first + 1]) > tol || Math.abs(d[o + 2] - d[first + 2]) > tol) return false;
  }
  return true;
}
