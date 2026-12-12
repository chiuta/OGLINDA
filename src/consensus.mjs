import { median } from './util.mjs';

/** Layout consensus: no browser is "the reference". For every element key present in >= 2 cells of a group we take
 *  the median geometry, and flag cells that deviate (fonts differ a little, so tolerance scales with size).
 *  Descendants that merely inherit an ancestor's shift are folded into the ancestor. */
export function geometryOutliers(group) {
  const cells = group.filter((c) => c.geometry?.length);
  if (cells.length < 2) return new Map();
  const by = new Map();
  for (const c of cells) for (const [k, x, y, w, h] of c.geometry) { if (!by.has(k)) by.set(k, []); by.get(k).push({ id: c.id, x, y, w, h }); }
  const res = new Map(cells.map((c) => [c.id, []]));
  for (const [k, arr] of by) {
    if (arr.length < Math.max(2, Math.ceil(cells.length * 0.6))) continue;
    const m = { x: median(arr.map((a) => a.x)), y: median(arr.map((a) => a.y)), w: median(arr.map((a) => a.w)), h: median(arr.map((a) => a.h)) };
    const tw = Math.max(6, m.w * 0.03), th = Math.max(8, m.h * 0.04);
    for (const a of arr) {
      const d = { dx: Math.round(a.x - m.x), dy: Math.round(a.y - m.y), dw: Math.round(a.w - m.w), dh: Math.round(a.h - m.h) };
      if (Math.abs(d.dx) > tw || Math.abs(d.dy) > th || Math.abs(d.dw) > tw || Math.abs(d.dh) > th) res.get(a.id).push({ key: k, ...d, area: Math.round(m.w * m.h) });
    }
  }
  for (const [id, list] of res) {
    list.sort((a, b) => a.key.length - b.key.length);
    const kept = [];
    for (const o of list) {
      const anc = kept.find((p) => o.key.startsWith(p.key + '>') && Math.abs(o.dx - p.dx) < 4 && Math.abs(o.dy - p.dy) < 4);
      if (!anc) kept.push(o);
    }
    res.set(id, kept.sort((a, b) => b.area - a.area).slice(0, 15));
  }
  return res;
}
