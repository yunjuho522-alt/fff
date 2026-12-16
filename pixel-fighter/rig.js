// ===== Skeletal pose rig rendered as pixel art =====
// Angles (deg) are absolute: 0 = down, 90 = forward, 180 = up, -90 = back. t = torso lean, rot = whole-body spin.
const RAD = Math.PI / 180;
const KEYS = ['hx', 'hy', 't', 'hd', 'fa1', 'fa2', 'ba1', 'ba2', 'fl1', 'fl2', 'bl1', 'bl2', 'w', 'rot'];
const BASE = { hx: 0, hy: -15, t: 8, hd: 0, fa1: 30, fa2: 80, ba1: -10, ba2: 40, fl1: 22, fl2: -4, bl1: -24, bl2: -8, w: 120, rot: 0 };
const P = (o, base = BASE) => Object.assign({}, base, o);
const ease = t => t < .5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
function lerpPose(a, b, t) { const o = {}; for (const k of KEYS) o[k] = a[k] + (b[k] - a[k]) * t; return o; }
// keys: [[frames, pose, easing?], ...]
function sample(keys, f, loop) {
  let total = 0; for (const k of keys) total += k[0];
  if (loop) f %= total; else if (f >= total) return keys[keys.length - 1][1];
  let acc = 0;
  for (let i = 0; i < keys.length; i++) {
    const d = keys[i][0];
    if (f < acc + d) {
      const nx = keys[i + 1] ? keys[i + 1][1] : (loop ? keys[0][1] : keys[i][1]);
      const t = (f - acc) / d, e = keys[i][2] === 'lin' ? t : keys[i][2] === 'out' ? 1 - (1 - t) ** 3 : ease(t);
      return lerpPose(keys[i][1], nx, e);
    }
    acc += d;
  }
  return keys[keys.length - 1][1];
}
const animLen = keys => keys.reduce((s, k) => s + k[0], 0);

const dv = a => [Math.sin(a * RAD), Math.cos(a * RAD)];
const add = (p, a, l) => { const d = dv(a); return [p[0] + d[0] * l, p[1] + d[1] * l]; };
function solve(p, L, grounded) {
  const j = {};
  j.hip = [p.hx, p.hy];
  j.neck = add(j.hip, 180 - p.t, 11);
  j.head = add(j.neck, 180 - p.t - p.hd, 5);
  j.sh = [j.hip[0] + (j.neck[0] - j.hip[0]) * .86, j.hip[1] + (j.neck[1] - j.hip[1]) * .86];
  j.fe = add(j.sh, p.fa1, 6); j.fh = add(j.fe, p.fa2, 6);
  j.be = add(j.sh, p.ba1, 6); j.bh = add(j.be, p.ba2, 6);
  j.fk = add(j.hip, p.fl1, 8); j.ff = add(j.fk, p.fl2, 8);
  j.bk = add(j.hip, p.bl1, 8); j.bf = add(j.bk, p.bl2, 8);
  j.wb = add(j.fh, p.w, -L.butt); j.wt = add(j.fh, p.w, L.reach);
  if (p.rot) {
    const c = Math.cos(p.rot * RAD), s = Math.sin(p.rot * RAD), [ox, oy] = j.hip;
    for (const k in j) { const x = j[k][0] - ox, y = j[k][1] - oy; j[k] = [ox + x * c - y * s, oy + x * s + y * c]; }
  }
  // head frame: up & forward vectors
  const ux = j.head[0] - j.neck[0], uy = j.head[1] - j.neck[1], ul = Math.hypot(ux, uy) || 1;
  j.u = [ux / ul, uy / ul]; j.f = [-j.u[1], j.u[0]];
  if (grounded) {
    const m = Math.max(j.ff[1] + 1, j.bf[1] + 1, j.head[1] + 4, j.hip[1] + 2, j.neck[1] + 2, j.fk[1] + 2, j.bk[1] + 2, j.fh[1] + 1, j.bh[1] + 1);
    for (const k in j) if (k !== 'u' && k !== 'f') j[k] = [j[k][0], j[k][1] - m];
  }
  return j;
}
// point in head frame: a forward, b up
const hp = (j, a, b) => [j.head[0] + j.f[0] * a + j.u[0] * b, j.head[1] + j.f[1] * a + j.u[1] * b];

// ---- chains (scarf, ponytail) in world space ----
function chainNew(n, seg, x, y) { const pts = []; for (let i = 0; i < n; i++) pts.push({ x, y: y + i * seg, px: x, py: y + i * seg }); return { pts, seg }; }
function chainStep(ch, ax, ay, facing, t) {
  const p = ch.pts; p[0].x = ax; p[0].y = ay; p[0].px = ax; p[0].py = ay;
  for (let i = 1; i < p.length; i++) {
    const q = p[i], vx = (q.x - q.px) * .84, vy = (q.y - q.py) * .84;
    q.px = q.x; q.py = q.y;
    q.x += vx - facing * .09 + Math.sin(t * .15 + i) * .05; q.y += vy + .13;
  }
  for (let it = 0; it < 3; it++) for (let i = 1; i < p.length; i++) {
    const a = p[i - 1], b = p[i], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, k = (d - ch.seg) / d;
    b.x -= dx * k; b.y -= dy * k;
  }
}
function chainSnap(ch, ax, ay) { for (const q of ch.pts) { q.x = q.px = ax; q.y = q.py = ay; } }

// ---- looks ----
const LOOKS = {
  kai: {
    skin: '#f2c29b', skinD: '#c98a6a', hair: '#ff7a3d', hairD: '#c4422e', cloth: '#efe6d6', clothD: '#b9a99a',
    pants: '#3b2a4a', pantsD: '#271a33', shoe: '#1c1220', acc: '#ff3b3b', accD: '#a81f35', band: '#ffffff',
    metal: '#e9f3ff', metalD: '#8aa0c0', grip: '#5a2a2a', guard: '#ffcc4d', reach: 19, butt: 3, weapon: 'sword', trail: '#bfe6ff'
  },
  sera: {
    skin: '#f5cfae', skinD: '#cf9878', hair: '#3fd0b8', hairD: '#1f8a86', cloth: '#2f4fb3', clothD: '#203680',
    pants: '#1f2a5c', pantsD: '#141b3d', shoe: '#120f22', acc: '#ffcc4d', accD: '#c08a26', band: '#ffcc4d',
    metal: '#fff4c8', metalD: '#d9a441', grip: '#7a4a2a', guard: '#ff5a36', reach: 26, butt: 13, weapon: 'spear', trail: '#ffe7a0'
  }
};
for (const k in LOOKS) for (const c in LOOKS[k]) if (typeof LOOKS[k][c] === 'string' && LOOKS[k][c][0] === '#') LOOKS[k][c] = col(LOOKS[k][c]);
const OUTL = col('#160a14');

// draw a solved rig into sprite buffer b with root at (ox,oy)
function drawRig(b, j, L, fc, ox, oy, mono, chain, noW) {
  const X = p => ox + p[0] * fc, Y = p => oy + p[1];
  const C = c => mono || c;
  const ln = (a, q, c, t) => line(b, X(a), Y(a), X(q), Y(q), C(c), t);
  if (chain) { // behind body
    const pts = chain.pts;
    for (let i = 1; i < pts.length; i++) {
      const t = i < 3 ? 3 : i < pts.length - 2 ? 2 : 1;
      line(b, ox + pts[i - 1].x, oy + pts[i - 1].y, ox + pts[i].x, oy + pts[i].y, C(i % 2 ? chain.c : chain.cd), t);
    }
  }
  const spear = L.weapon === 'spear';
  const weapon = () => {
    if (noW) return;
    if (spear) {
      ln(j.wb, j.fh, L.grip, 2);
      const tipBase = [j.fh[0] + (j.wt[0] - j.fh[0]) * .78, j.fh[1] + (j.wt[1] - j.fh[1]) * .78];
      ln(j.fh, tipBase, L.grip, 2);
      ln(tipBase, j.wt, L.metal, 2);
      pset(b, X(tipBase), Y(tipBase), C(L.guard)); pset(b, X(tipBase) + 1, Y(tipBase), C(L.guard));
    } else {
      ln(j.wb, j.fh, L.grip, 2);
      const g = add(j.fh, 0, 0); pset(b, X(g), Y(g), C(L.guard));
      ln(j.fh, j.wt, L.metal, 1);
      const m = [j.fh[0] + (j.wt[0] - j.fh[0]) * .35, j.fh[1] + (j.wt[1] - j.fh[1]) * .35];
      ln(j.fh, m, L.metalD, 1);
    }
  };
  // back arm
  ln(j.sh, j.be, L.clothD, 3); ln(j.be, j.bh, L.skinD, 2);
  // back leg
  ln(j.hip, j.bk, L.pantsD, 4); ln(j.bk, j.bf, L.pantsD, 3); line(b, X(j.bf), Y(j.bf), X(j.bf) + 2 * fc, Y(j.bf), C(L.shoe), 2);
  if (spear) weapon();
  // torso
  ln(j.hip, j.neck, L.cloth, 6);
  const tb = [j.hip[0] - j.f[0] * 2, j.hip[1] - j.f[1] * 2], nb = [j.neck[0] - j.f[0] * 2, j.neck[1] - j.f[1] * 2];
  ln(tb, nb, L.clothD, 2);
  ln([j.hip[0] - j.f[0] * 3, j.hip[1] - j.f[1] * 3 - 1], [j.hip[0] + j.f[0] * 3, j.hip[1] + j.f[1] * 3 - 1], L.acc, 2);
  // front leg
  ln(j.hip, j.fk, L.pants, 4); ln(j.fk, j.ff, L.pants, 3); line(b, X(j.ff), Y(j.ff), X(j.ff) + 2 * fc, Y(j.ff), C(L.shoe), 2);
  // head + hair
  const hc = j.head;
  if (L.weapon === 'sword') {
    for (const [a, q] of [[-8, 2], [-7, 6], [-3, 8], [1, 7]]) { const tp = hp(j, a, q); tri(b, X(hp(j, -3, 1)), Y(hp(j, -3, 1)), X(hp(j, 1, 3)), Y(hp(j, 1, 3)), X(tp), Y(tp), C(L.hair)); }
    disc(b, X(hc), Y(hc), 4, C(L.hair));
    const fcn = hp(j, 1.2, -1); disc(b, X(fcn), Y(fcn), 3, C(L.skin));
    ln(hp(j, -4, 1), hp(j, 4, 2), L.band, 1);
    const tail = hp(j, -6, 0); ln(hp(j, -4, 1), tail, L.band, 1);
  } else {
    disc(b, X(hc), Y(hc), 4, C(L.hair));
    const fcn = hp(j, 1.2, -1); disc(b, X(fcn), Y(fcn), 3, C(L.skin));
    ln(hp(j, -1, 3), hp(j, 4, 2), L.hair, 2);
    ln(hp(j, -4, 2), hp(j, -4, -4), L.hair, 2);
    const pin = hp(j, -3, 3); pset(b, X(pin), Y(pin), C(L.band));
  }
  if (!mono) { const e = hp(j, 2.6, 0); pset(b, X(e), Y(e), OUTL); }
  // front arm
  ln(j.sh, j.fe, L.cloth, 3); ln(j.fe, j.fh, L.skin, 2);
  if (!spear) weapon();
  disc(b, X(j.fh), Y(j.fh), 1, C(L.skin));
}

// render fighter-ish into a sprite buffer and return it (shared buffer)
const SPR = new Buf(160, 128), SOX = 80, SOY = 100;
function renderSprite(j, L, fc, mono, chain, noW) {
  SPR.clear(); drawRig(SPR, j, L, fc, SOX, SOY, mono, chain, noW);
  if (!mono) outline(SPR, OUTL);
  return SPR;
}
