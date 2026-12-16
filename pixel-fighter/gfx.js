// ===== Pixel raster engine: low-res buffer, primitives, pixel font, stage art =====
const W = 480, H = 270, FLOOR = 232;
const col = h => { const n = parseInt(h.slice(1), 16); return (0xff000000 | ((n & 255) << 16) | (n & 0xff00) | (n >> 16)) >>> 0; };
class Buf { constructor(w, h) { this.w = w; this.h = h; this.p = new Uint32Array(w * h); } clear(c = 0) { this.p.fill(c); } }
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const bay = (x, y) => BAYER[(y & 3) * 4 + (x & 3)];

function pset(b, x, y, c) { x |= 0; y |= 0; if (x >= 0 && y >= 0 && x < b.w && y < b.h) b.p[y * b.w + x] = c; }
function rect(b, x, y, w, h, c) {
  x = Math.round(x); y = Math.round(y);
  const x0 = Math.max(0, x), y0 = Math.max(0, y), x1 = Math.min(b.w, x + w), y1 = Math.min(b.h, y + h);
  for (let j = y0; j < y1; j++) b.p.fill(c, j * b.w + x0, j * b.w + Math.max(x0, x1));
}
function dith(b, x, y, w, h, c, lvl) { // lvl 0..16 coverage
  x = Math.round(x); y = Math.round(y);
  for (let j = Math.max(0, y); j < Math.min(b.h, y + h); j++)
    for (let i = Math.max(0, x); i < Math.min(b.w, x + w); i++) if (bay(i, j) < lvl) b.p[j * b.w + i] = c;
}
const BRUSH = {};
function brush(t) {
  if (BRUSH[t]) return BRUSH[t];
  const o = [], r = t / 2, c = (t - 1) / 2;
  for (let j = 0; j < t; j++) for (let i = 0; i < t; i++) if ((i - c) ** 2 + (j - c) ** 2 <= r * r + 0.3) o.push(i - Math.floor(c), j - Math.floor(c));
  return BRUSH[t] = o;
}
function line(b, x0, y0, x1, y1, c, t = 1) {
  x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let e = dx + dy; const br = t > 1 ? brush(t) : null;
  for (;;) {
    if (br) for (let k = 0; k < br.length; k += 2) pset(b, x0 + br[k], y0 + br[k + 1], c); else pset(b, x0, y0, c);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * e; if (e2 >= dy) { e += dy; x0 += sx; } if (e2 <= dx) { e += dx; y0 += sy; }
  }
}
function disc(b, cx, cy, r, c) {
  cx = Math.round(cx); cy = Math.round(cy);
  for (let j = -r; j <= r; j++) { const w = Math.floor(Math.sqrt(r * r + 0.6 - j * j)); rect(b, cx - w, cy + j, w * 2 + 1, 1, c); }
}
function ring(b, cx, cy, r, c) {
  const n = Math.max(12, r * 7);
  for (let i = 0; i < n; i++) { const a = i / n * 6.2832; pset(b, Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r), c); }
}
function tri(b, x0, y0, x1, y1, x2, y2, c, lvl = 16) {
  const pts = [[x0, y0], [x1, y1], [x2, y2]].sort((a, q) => a[1] - q[1]);
  const [a, m, z] = pts;
  const ys = Math.max(0, Math.ceil(a[1])), ye = Math.min(b.h - 1, Math.floor(z[1]));
  for (let y = ys; y <= ye; y++) {
    const xa = a[0] + (z[0] - a[0]) * ((y - a[1]) / ((z[1] - a[1]) || 1));
    const xb = y < m[1] ? a[0] + (m[0] - a[0]) * ((y - a[1]) / ((m[1] - a[1]) || 1)) : m[0] + (z[0] - m[0]) * ((y - m[1]) / ((z[1] - m[1]) || 1));
    const l = Math.round(Math.min(xa, xb)), r = Math.round(Math.max(xa, xb));
    if (lvl >= 16) rect(b, l, y, r - l + 1, 1, c);
    else for (let x = Math.max(0, l); x <= Math.min(b.w - 1, r); x++) if (bay(x, y) < lvl) b.p[y * b.w + x] = c;
  }
}
function quad(b, x0, y0, x1, y1, x2, y2, x3, y3, c, lvl = 16) { tri(b, x0, y0, x1, y1, x2, y2, c, lvl); tri(b, x0, y0, x2, y2, x3, y3, c, lvl); }
function outline(b, c) {
  const { w, h, p } = b, o = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    if (!p[i] && (p[i - 1] || p[i + 1] || p[i - w] || p[i + w])) o[i] = 1;
  }
  for (let i = 0; i < o.length; i++) if (o[i]) p[i] = c;
}
// copy non-empty pixels; ghost = dithered half, keep = coverage 0..16
function blit(d, s, dx, dy, ghost = 0) {
  dx = Math.round(dx); dy = Math.round(dy);
  for (let y = 0; y < s.h; y++) {
    const ty = y + dy; if (ty < 0 || ty >= d.h) continue;
    for (let x = 0; x < s.w; x++) {
      const c = s.p[y * s.w + x]; if (!c) continue;
      const tx = x + dx; if (tx < 0 || tx >= d.w) continue;
      if (ghost && bay(tx, ty) >= ghost) continue;
      d.p[ty * d.w + tx] = c;
    }
  }
}

// ---- 3x5 pixel font ----
const GLY = {
  0: '111101101101111', 1: '010110010010111', 2: '111001111100111', 3: '111001111001111', 4: '101101111001001', 5: '111100111001111',
  6: '111100111101111', 7: '111001001010010', 8: '111101111101111', 9: '111101111001111', A: '010101111101101', B: '110101110101110',
  C: '011100100100011', D: '110101101101110', E: '111100110100111', F: '111100110100100', G: '011100101101011', H: '101101111101101',
  I: '111010010010111', J: '001001001101010', K: '101101110101101', L: '100100100100111', M: '101111111101101', N: '110101101101101',
  O: '010101101101010', P: '110101110100100', Q: '010101101110011', R: '110101110101101', S: '011100010001110', T: '111010010010010',
  U: '101101101101111', V: '101101101101010', W: '101101111111101', X: '101101010101101', Y: '101101010010010', Z: '111001010100111',
  '!': '010010010000010', '.': '000000000000010', '-': '000000111000000', ':': '000010000010000', '/': '001001010100100', ' ': '000000000000000',
  '%': '101001010100101', '+': '000010111010000'
};
const textW = (s, k = 1) => s.length * 4 * k - k;
function text(b, s, x, y, k, c, oc) {
  s = String(s).toUpperCase(); x = Math.round(x); y = Math.round(y);
  const draw = (ox, oy, cc) => {
    for (let n = 0; n < s.length; n++) {
      const g = GLY[s[n]] || GLY[' '];
      for (let i = 0; i < 15; i++) if (g[i] === '1') rect(b, ox + n * 4 * k + (i % 3) * k, oy + ((i / 3) | 0) * k, k, k, cc);
    }
  };
  if (oc) for (const [i, j] of [[-1, 0], [1, 0], [0, -1], [0, 1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) draw(x + i, y + j, oc);
  draw(x, y, c);
}

// ---- seeded rng ----
function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// ---- stage: dusk rooftops ----
const PLATS = [{ x1: 58, x2: 168, y: 172 }, { x1: 312, x2: 422, y: 172 }, { x1: 186, x2: 294, y: 120 }];
const SKY = ['#20102e', '#3b1546', '#62204f', '#93305a', '#c84a5c', '#ec6f5c', '#ff9a66', '#ffc27e'].map(col);
function skyAt(x, y) {
  const t = Math.min(0.999, Math.max(0, y / 200)) * (SKY.length - 1), k = Math.floor(t), f = t - k;
  return bay(x, y) < f * 16 ? SKY[Math.min(k + 1, SKY.length - 1)] : SKY[k];
}
function makeBG() {
  const b = new Buf(W, H), R = rng(7);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) b.p[y * W + x] = skyAt(x, y);
  // stars in upper sky
  for (let i = 0; i < 60; i++) { const x = R() * W | 0, y = R() * 70 | 0; pset(b, x, y, col(R() < .3 ? '#ffe9c4' : '#b07aa0')); }
  // setting sun with retro gaps
  const sx = 352, sy = 168;
  for (let j = -44; j <= 44; j++) {
    const yy = sy + j; const w = Math.floor(Math.sqrt(44 * 44 - j * j));
    const gap = j > 2 && ((j - 2) % 8) < Math.min(5, (j - 2) / 8 + 1);
    if (gap) continue;
    for (let i = -w; i <= w; i++) pset(b, sx + i, yy, j < -18 ? col('#fff0b8') : bay(sx + i, yy) < (j + 18) / 4 ? col('#ffb46a') : col('#ffd98e'));
  }
  // clouds
  for (const [cx, cy, cw] of [[90, 60, 120], [260, 44, 90], [420, 84, 100], [150, 110, 140]]) {
    for (let j = 0; j < 7; j++) { const w = cw * (1 - Math.abs(j - 3) / 4); dith(b, cx - w / 2 + j * 3, cy + j, w, 1, col(j < 3 ? '#ffb08a' : '#d1586a'), 11); }
  }
  // far mountains
  for (let x = 0; x < W; x++) {
    const h = 150 + 16 * Math.sin(x * 0.013) + 9 * Math.sin(x * 0.037 + 1.3) + 4 * Math.sin(x * 0.11);
    for (let y = Math.round(h); y < FLOOR; y++) b.p[y * W + x] = bay(x, y) < 3 ? col('#b2416a') : col('#9a3664');
  }
  // pagoda town
  let x = -10;
  while (x < W) {
    const w = 26 + R() * 40 | 0, top = 182 + R() * 22 | 0;
    rect(b, x, top, w, FLOOR - top, col('#5e1f4c'));
    rect(b, x, top, 2, FLOOR - top, col('#7a2c5a'));
    tri(b, x - 6, top + 1, x + w + 6, top + 1, x + w / 2, top - 9 - R() * 6, col('#481741'));
    line(b, x - 6, top + 1, x + w + 6, top + 1, col('#e5735f'));
    for (let wy = top + 5; wy < FLOOR - 4; wy += 7) for (let wx = x + 4; wx < x + w - 4; wx += 6) if (R() < .35) rect(b, wx, wy, 2, 3, col(R() < .5 ? '#ffc27a' : '#ff8a5c'));
    x += w + 4 + R() * 14 | 0;
  }
  // haze over town
  dith(b, 0, 196, W, 36, col('#c24a63'), 3);
  // hanging ropes for floating beams
  for (const p of PLATS) for (const rx of [p.x1 + 8, p.x2 - 8]) {
    for (let y = 0; y < p.y; y++) pset(b, rx + ((y >> 2) & 1), y, col(y < 70 ? '#2a1236' : '#3c1640'));
  }
  // beams
  for (const p of PLATS) {
    const w = p.x2 - p.x1;
    rect(b, p.x1 - 1, p.y - 1, w + 2, 9, col('#1a0a16'));
    rect(b, p.x1, p.y, w, 7, col('#8f3f39'));
    rect(b, p.x1, p.y, w, 1, col('#ffc27a'));
    rect(b, p.x1, p.y + 1, w, 1, col('#d0704c'));
    rect(b, p.x1, p.y + 5, w, 2, col('#5a2232'));
    for (let i = p.x1 + 6; i < p.x2; i += 14) rect(b, i, p.y + 2, 1, 3, col('#6e2c36'));
    for (const lx of [p.x1 + 3, p.x2 - 7]) { // lanterns
      rect(b, lx + 1, p.y + 7, 2, 2, col('#1a0a16'));
      rect(b, lx - 1, p.y + 9, 6, 8, col('#1a0a16')); rect(b, lx, p.y + 10, 4, 6, col('#ff5a36')); rect(b, lx + 1, p.y + 11, 2, 3, col('#ffd27a'));
    }
  }
  // main rooftop floor
  for (let y = FLOOR; y < H; y++) for (let xx = 0; xx < W; xx++) {
    const ry = (y - FLOOR) % 7, row = ((y - FLOOR) / 7) | 0, sx2 = (xx + row * 5) % 10;
    let c = '#2e1233';
    if (ry === 0) c = '#62254f'; else if (ry === 1) c = '#45193f'; else if (sx2 === 0) c = '#1f0b22';
    b.p[y * W + xx] = col(c);
  }
  rect(b, 0, FLOOR, W, 1, col('#ff9a6a'));
  rect(b, 0, FLOOR + 1, W, 1, col('#a63f55'));
  for (let xx = 0; xx < W; xx += 40) { rect(b, xx, FLOOR - 4, 3, 4, col('#1a0a16')); rect(b, xx + 1, FLOOR - 3, 1, 3, col('#ff9a6a')); }
  dith(b, 0, H - 14, W, 14, col('#140712'), 8);
  return b;
}
