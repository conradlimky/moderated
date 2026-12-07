/** The Grade Predictor's drawings, built as SVG markup exactly as legacy moderated.html built them:
 * the ruler of a term's grades, the bell curve of a mod's class, the S/U ring and the eraser's
 * shavings. Each takes the width it is drawn at. */
import { esc, hash } from '@shared/common';
import { CURVE_MEAN, GRADES, LAST, NG, Phi, ZC, phi } from './curve';
import type { ModGrade, Stats } from './stats';
import { SU_Y1, type SuResult } from './su';
import type { GradeMod } from './types';
import { fmt, r2 } from './util';
import { S_OK } from './curve';

/** One graded mod on the ruler. `su`: S/U'd and shown as S or U. */
export interface RulerItem { m: GradeMod; g: Extract<ModGrade, { src: string }>; su: boolean }

/** The term's grades on a clear plastic ruler from 0 to 5, each mod a tag on a thread, with the
 * curve's mean and the cGPA cursor. Tags carry data-act="open" and the mod's id. */
export const rulerSvg = (width: number, list: RulerItem[], cg: number | null) => {
  const W = Math.max(300, width), pad = W < 600 ? 22 : 52, rTop = 20, rH = W < 600 ? 48 : 58, lineY = rTop + rH; // lineY = the ruler's measuring edge
  const X = (gp: number) => pad + gp / 5 * (W - 2 * pad);
  type It = RulerItem & { x: number; left: number; side: number; l: number };
  const items: It[] = list.map((i) => ({ ...i, x: X(i.g.gp!), left: 0, side: 1, l: 0 }));
  items.sort((a, b) => a.x - b.x);
  const tagW = W < 600 ? 78 : 96, gap = 7, rowH = 30, lanes: { l: number; r: number }[][] = [], threads: { x: number; l: number }[] = [];
  // each tag hangs to the side of its own vertical thread; pick the highest row where the tag
  // hits no other tag and no other thread, and its thread crosses no tag above it
  items.forEach((it) => {
    const side = it.x + gap + tagW <= W - 2 ? 1 : -1;
    it.left = side > 0 ? it.x + gap : it.x - gap - tagW; it.side = side;
    const hitsBox = (x: number, b: { l: number; r: number }) => x > b.l - 3 && x < b.r + 3;
    const boxOK = (l: number) => (lanes[l] || []).every((b) => it.left + tagW + 4 < b.l || it.left > b.r + 4);
    let l = -1;
    for (let k = 0; k <= lanes.length && l < 0; k++) {
      const above = lanes.slice(0, k).every((r) => r.every((b) => !hitsBox(it.x, b)));
      const noThread = threads.every((t) => t.l <= k || !hitsBox(t.x, { l: it.left, r: it.left + tagW }));
      if (boxOK(k) && above && noThread) l = k;
    }
    if (l < 0) { l = 0; while (!boxOK(l)) l++; } // no clean row: take the first free one; its thread runs behind the tags
    (lanes[l] = lanes[l] || []).push({ l: it.left, r: it.left + tagW });
    threads.push({ x: it.x, l }); it.l = l;
  });
  const H = Math.max(lineY + 56, lineY + 44 + lanes.length * rowH);
  let s = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="IBM Plex Mono, monospace">`;
  // a clear plastic ruler: the board shows through it, the scale is printed in white along the bottom edge
  s += `<rect x="4" y="${rTop}" width="${W - 8}" height="${rH}" rx="2" fill="rgba(255,255,255,.13)" stroke="rgba(255,255,255,.62)" stroke-width="1"/>`;
  for (let t = 0; t <= 50; t++) {
    const gp = t / 10, x = X(gp), len = t % 10 === 0 ? 18 : t % 5 === 0 ? 12 : 6;
    s += `<line x1="${x.toFixed(1)}" y1="${lineY}" x2="${x.toFixed(1)}" y2="${lineY - len}" stroke="#fff" stroke-opacity="${t % 5 === 0 ? 0.95 : 0.6}" stroke-width="${t % 10 === 0 ? 1.4 : 1}"/>`;
  }
  const ticks: [number, string][] = [[0, 'F'], [1, 'D'], [1.5, 'D+'], [2, 'C'], [2.5, 'C+'], [3, 'B-'], [3.5, 'B'], [4, 'B+'], [4.5, 'A-'], [5, 'A/A+']];
  ticks.forEach(([gp, l]) => {
    const x = X(gp);
    s += `<text x="${x}" y="${rTop + 17}" fill="#fff" font-size="${W < 600 ? 10 : 12.5}" text-anchor="middle" font-weight="600">${l}</text>`;
    if (W >= 600) s += `<text x="${x}" y="${rTop + 30}" fill="#d3dcff" font-size="9.5" text-anchor="middle">${gp.toFixed(1)}</text>`;
  });
  const xm = X(CURVE_MEAN);
  s += `<line x1="${xm}" y1="${rTop + 2}" x2="${xm}" y2="${lineY - 2}" stroke="rgb(var(--pin))" stroke-width="2.6" stroke-dasharray="1 4" stroke-linecap="round"/>`;
  const near = cg != null && Math.abs(X(cg) - xm) < 44;
  s += `<text x="${xm}" y="${near ? lineY + 13 : rTop - 4}" fill="#fff" font-size="10" text-anchor="middle">mean ${CURVE_MEAN.toFixed(2)}</text>`;
  items.forEach((it) => { // threads first, so tags sit on top
    const ty = lineY + 30 + it.l * rowH;
    s += `<path d="M${it.x} ${lineY} L${it.x} ${ty} L${it.side > 0 ? it.left : it.left + tagW} ${ty}" fill="none" stroke="rgba(255,255,255,.75)" stroke-width="1"/>`;
  });
  items.forEach((it) => { s += `<circle cx="${it.x}" cy="${lineY}" r="3.4" fill="#fff" stroke="rgb(var(--ink))" stroke-width="1"/>`; });
  items.forEach((it) => {
    const ty = lineY + 30 + it.l * rowH, ex = it.su, lab = `${it.m.code} ${ex ? (S_OK.has(it.g.g!) ? 'S' : 'U') : it.g.g}`;
    const fill = ex ? 'rgb(var(--felt))' : it.g.src === 'set' ? 'rgb(var(--tag))' : '#fff';
    const tc = ex || it.g.src === 'set' ? '#fff' : 'rgb(var(--ink))';
    s += `<g data-act="open" data-id="${it.m.id}" style="cursor:pointer"><rect x="${it.left}" y="${ty - 11}" width="${tagW}" height="22" rx="2" fill="${fill}" stroke="${ex ? 'rgba(255,255,255,.7)' : it.g.src === 'set' ? 'none' : 'rgb(var(--ink))'}" ${it.g.src === 'predicted' && !ex ? 'stroke-dasharray="3 2"' : ''}/>`;
    s += `<text x="${it.left + tagW / 2}" y="${ty + 4}" fill="${tc}" font-size="${W < 600 ? 10 : 11.5}" text-anchor="middle" font-weight="600">${esc(lab)}</text></g>`;
  });
  if (cg != null) { // cursor: an orange hairline across the ruler
    const x = X(cg);
    s += `<line x1="${x}" y1="${rTop - 5}" x2="${x}" y2="${lineY + 4}" stroke="rgb(var(--pin))" stroke-width="2.4"/>`;
    s += `<polygon points="${x - 6},${rTop - 10} ${x + 6},${rTop - 10} ${x},${rTop - 1}" fill="rgb(var(--pin))"/>`;
  }
  s += '</svg>';
  return s;
};

const pinSVG = (x: number, y: number, r: number) =>
  `<g><ellipse cx="${x + r * 0.5}" cy="${y + r * 0.9}" rx="${r * 0.9}" ry="${r * 0.45}" fill="rgba(0,0,0,.3)"/>
  <circle cx="${x}" cy="${y}" r="${r}" fill="rgb(var(--pin))" stroke="#9e2f03" stroke-width="1"/>
  <circle cx="${x - r * 0.32}" cy="${y - r * 0.34}" r="${r * 0.32}" fill="#ffc6a8"/></g>`;

/** The class as a dot plot under the bell curve, grade bands and cut-offs below it, and you as a
 * pin with your rank. `n`: the class size to draw (cohort, else 200). */
export const curveSvg = (width: number, st: Stats | null, n: number) => {
  const W = Math.max(300, width), narrow = W < 640;
  const H = narrow ? 260 : 330, pad = narrow ? 10 : 30, base = H - 58, amp = base - (narrow ? 58 : 66);
  const z0 = -3.2, z1 = 3.2, X = (z: number) => pad + (z - z0) / (z1 - z0) * (W - 2 * pad), Y = (z: number) => base - phi(z) / phi(0) * amp;
  const per = n > 360 ? Math.ceil(n / 360) : 1, dots = Math.round(n / per);
  const area = Math.sqrt(2 * Math.PI) * (W - 2 * pad) / (z1 - z0) * amp;
  const colW = Math.max(4, Math.min(22, Math.sqrt(area * 0.74 / dots))), cols = Math.floor((W - 2 * pad) / colW), cw = (W - 2 * pad) / cols;
  const counts: number[] = [];
  for (let c = 0; c < cols; c++) { const za = z0 + c * (z1 - z0) / cols, zb = z0 + (c + 1) * (z1 - z0) / cols; counts.push(Math.round(dots * Phi(zb)) - Math.round(dots * Phi(za))); }
  const maxC = Math.max(1, ...counts), step = Math.min(colW, (amp * 0.95) / maxC), rad = Math.max(1.1, Math.min(colW, step) / 2 - Math.max(0.55, colW * 0.08));
  const bandOf = (z: number) => { const i = ZC.findIndex((zc) => z >= zc); return i < 0 ? 9 : i; };
  let s = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="IBM Plex Mono, monospace">`;
  ZC.forEach((zc) => { const x = X(zc); s += `<line x1="${x}" y1="${Y(zc)}" x2="${x}" y2="${base + 4}" stroke="rgba(255,255,255,.22)" stroke-dasharray="2 3"/>`; });
  const zp = st && st.anyDone ? Math.max(z0 + 0.02, Math.min(z1 - 0.02, st.z)) : null;
  const myCol = zp != null ? Math.min(cols - 1, Math.floor((zp - z0) / (z1 - z0) * cols)) : -1;
  counts.forEach((cnt, c) => {
    const cx = pad + (c + 0.5) * cw, zc = z0 + (c + 0.5) * (z1 - z0) / cols, b = bandOf(zc);
    const fill = b % 2 ? 'rgba(255,255,255,.42)' : 'rgba(255,255,255,.86)';
    for (let j = 0; j < cnt; j++) { if (c === myCol && j === cnt - 1) continue; s += `<circle cx="${r2(cx)}" cy="${r2(base - step * (j + 0.5))}" r="${rad}" fill="${fill}"/>`; }
  });
  const zs: number[] = [];
  for (let z = z0; z <= z1 + 1e-9; z += 0.4) zs.push(+z.toFixed(2));
  ZC.forEach((z) => zs.push(z));
  zs.sort((a, b) => a - b);
  const pts = zs.map((z) => [X(z), Y(z) - 3]);
  const d = `M0 ${pts[0][1] + 2} ` + pts.map((p) => `L${r2(p[0])} ${r2(p[1])}`).join(' ') + ` L${W} ${pts[pts.length - 1][1] + 2}`;
  s += `<path d="${d}" fill="none" stroke="rgba(0,0,0,.3)" stroke-width="3" transform="translate(1.5 2.5)"/>`;
  s += `<path d="${d}" fill="none" stroke="rgb(var(--pin))" stroke-width="2.3" stroke-linejoin="round"/>`;
  zs.forEach((z) => { if (!ZC.includes(z)) s += `<circle cx="${X(z)}" cy="${Y(z) - 3}" r="2.1" fill="#d5dae6" stroke="#4d5675" stroke-width=".8"/>`; });
  ZC.forEach((z) => { s += `<circle cx="${X(z)}" cy="${Y(z) - 3}" r="4.2" fill="rgb(var(--tag))" stroke="#fff" stroke-width="1.2"/>`; });
  const edges = [z1, ...ZC, z0];
  for (let i = 0; i < NG; i++) {
    const xa = X(edges[i + 1]), xb = X(edges[i]), cx = (xa + xb) / 2, wd = xb - xa;
    const fs = wd < 26 ? 9 : 11.5, tw = Math.min(wd - 3, GRADES[i].g.length * fs * 0.66 + 12);
    const mine = st && st.anyDone && st.gi === i;
    s += `<rect x="${cx - tw / 2}" y="${base + 9}" width="${tw}" height="19" rx="1.5" fill="${mine ? 'rgb(var(--pin))' : 'rgb(var(--tag))'}"/>`;
    s += `<text x="${cx}" y="${base + 22.5}" fill="#fff" font-size="${fs}" font-weight="600" text-anchor="middle" letter-spacing=".5">${GRADES[i].g}</text>`;
    if (st && i < LAST && wd >= 40) s += `<text x="${X(ZC[i])}" y="${base + 44}" fill="#c8d3ff" font-size="10.5" text-anchor="middle">${fmt(st.cut[i])}</text>`;
  }
  if (zp != null && st) {
    const x = X(zp), y = Y(zp) - 3, myY = base - step * (counts[myCol] - 0.5);
    if (st.sd > 0.01) { const a = X(Math.max(z0, st.zLo)), b = X(Math.min(z1, st.zHi)); s += `<rect x="${a}" y="${base + 1}" width="${Math.max(2, b - a)}" height="5" fill="rgb(var(--pin))" opacity=".85"/>`; }
    s += `<circle cx="${pad + (myCol + 0.5) * cw}" cy="${myY}" r="${rad + 1.4}" fill="rgb(var(--pin))" stroke="#fff" stroke-width="1"/>`;
    const tw = narrow ? 118 : 150, tx = Math.min(W - tw - 4, Math.max(4, x - tw / 2)), ty = 6;
    s += `<path d="M${x} ${y} L${tx + tw / 2} ${ty + 40}" stroke="#fff" stroke-width="1.1"/>`;
    const rank = st.rank ? `#${String(st.rank).padStart(3, '0')} of ${st.n}` : `top ${fmt(st.top * 100)}%`;
    s += `<g><rect x="${tx}" y="${ty}" width="${tw}" height="40" fill="#fff" rx="1"/>
      <circle cx="${tx}" cy="${ty + 20}" r="5" fill="rgb(var(--felt))"/><circle cx="${tx + tw}" cy="${ty + 20}" r="5" fill="rgb(var(--felt))"/>
      <text x="${tx + tw / 2}" y="${ty + 18}" fill="rgb(var(--ink))" font-size="${narrow ? 13 : 15}" font-weight="600" text-anchor="middle">${rank}</text>
      <text x="${tx + tw / 2}" y="${ty + 32}" fill="rgb(var(--muted))" font-size="10" text-anchor="middle">top ${fmt(st.top * 100)}%</text></g>`;
    s += pinSVG(x, y, narrow ? 7 : 8.5);
  }
  s += '</svg>';
  return s;
};

/** The eraser on the S/U card: the exposed rubber wears down as S/U units are used, and one
 * shaving per unit S/U'd piles up in a heap whose shape follows the count. */
export const eraserParts = (used: number) => {
  const worn = Math.round(6 + 26 * (1 - Math.min(1, used / SU_Y1)));
  const n = Math.min(30, used);
  // each end gets a triangular heap: rows fill from the bottom, each row one shorter, centred on the row below,
  // with spacing, slope and jitter drawn from the count so the heap changes shape as it grows
  const pile = (side: 'l' | 'r', count: number) => {
    if (!count) return '';
    const seed = hash('heap' + side + count), sp = 6 + ((seed >>> 3) % 12) / 10, rh = 4.6 + ((seed >>> 7) % 14) / 10, lean = ((seed >>> 11) % 7 - 3) * 0.35;
    let b = 1;
    while (b * (b + 1) / 2 < count) b++;
    const Wd = Math.ceil(b * sp + 10), Hd = Math.ceil(b * rh + 10);
    let sh = '', i = 0;
    for (let row = 0; row < b && i < count; row++) {
      const k = b - row, x0 = Wd / 2 - (k - 1) * sp / 2 + row * lean;
      for (let col = 0; col < k && i < count; col++, i++) {
        const h = hash('shav' + side + count + '.' + i), cx = x0 + col * sp + ((h >>> 5) % 5 - 2) * 0.35, cy = Hd - 3.5 - row * rh + ((h >>> 8) % 5 - 2) * 0.3;
        const a0 = ((h >>> 11) % 360) * Math.PI / 180, a1 = a0 + Math.PI * (1.1 + ((h >>> 20) % 5) / 10), r = 2.9;
        const p = (a: number) => `${(cx + r * Math.cos(a)).toFixed(1)} ${(cy + r * Math.sin(a)).toFixed(1)}`;
        sh += `<path d="M${p(a0)} A${r} ${r} 0 1 1 ${p(a1)}" fill="none" stroke="${i % 3 ? 'rgb(var(--pin))' : 'rgb(var(--pin-l))'}" stroke-width="2.4" stroke-linecap="round"/>`;
      }
    }
    const ov = Math.round(Wd * 0.38); // the heap overlaps the rubber end
    return `<svg class="shav ${side}" style="${side === 'l' ? 'right' : 'left'}:calc(100% - ${ov}px)" viewBox="0 0 ${Wd} ${Hd}" width="${Wd}" height="${Hd}">${sh}</svg>`;
  };
  return { worn, shavings: pile('r', n) };
};

/** The S/U ring: one mark per S/U unit of Year 1; S/U'd units solid orange, planned units pale. */
export const ringSvg = (su: SuResult) => {
  const used = su.y1 + su.later;
  const N = SU_Y1, c = 100, rad = 80, k = Math.min(used, N), kp = Math.min(N, used + su.planned), step = 2 * Math.PI / N, half = step * 0.3;
  const pt = (a: number) => `${(c + rad * Math.cos(a)).toFixed(2)} ${(c + rad * Math.sin(a)).toFixed(2)}`;
  let g = '';
  for (let i = 0; i < N; i++) {
    const a0 = -Math.PI / 2 + i * step + half, a1 = -Math.PI / 2 + (i + 1) * step - half, am = -Math.PI / 2 + (i + 0.5) * step;
    g += i < kp ? `<path d="M${pt(a0)} A${rad} ${rad} 0 0 1 ${pt(a1)}" fill="none" stroke="${i < k ? 'rgb(var(--pin))' : '#ffc4a8'}" stroke-width="6" stroke-linecap="round"/>`
      : `<circle cx="${(c + rad * Math.cos(am)).toFixed(2)}" cy="${(c + rad * Math.sin(am)).toFixed(2)}" r="2" fill="#c3c9d8"/>`;
  }
  return `<svg viewBox="0 0 200 200" width="200" height="200">${g}</svg>`;
};
