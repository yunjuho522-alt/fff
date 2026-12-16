// ===== Fighters, combat, effects, rendering =====
const GRAV = 0.32, MAXHP = 1000;
const NEUTRAL = new Set(['idle', 'walk', 'guard', 'land', 'jump', 'fall', 'flip']);
const inR = (f, r) => r && f >= r[0] && f <= r[1];
const C_ = {
  white: col('#ffffff'), spark: col('#fff1a8'), spark2: col('#ff8a3d'), blue: col('#9fe7ff'), dark: col('#160a14'),
  shadow: col('#1a0a18'), hp: col('#ffd15c'), hpLow: col('#ff4a3a'), dmg: col('#ff5a36'), barBg: col('#2a0f24'),
  meter: col('#5fd4ff'), meterFull: col('#ffffff'), frame: col('#f6d7b0'), dim: col('#000000')
};

class Fighter {
  constructor(G, id, key, x, facing) {
    this.G = G; this.id = id; this.key = key; this.ch = CHARS[key]; this.L = this.ch.look;
    this.wins = 0; this.meter = 0; this.reset(x, facing);
  }
  reset(x, facing) {
    Object.assign(this, { x, y: FLOOR, vx: 0, vy: 0, facing, hp: MAXHP, dhp: MAXHP, state: 'intro', t: 0, move: null, mv: '', mf: 0,
      ground: true, jumps: 1, airSkill: true, airDash: true, stun: 0, stop: 0, inv: 0, flash: 0, combo: 0, drop: 0, launched: false,
      hitAny: false, done: new Set(), conn: new Set(), trail: [], ghosts: [], j: null, in: {}, buf: { a: -99, s: -99, x: -99, d: -99, j: -99 }, py: FLOOR });
    const c = this.ch.scarf ? [7, 3, this.L.acc, this.L.accD] : [6, 3, this.L.hair, this.L.hairD];
    this.chain = chainNew(c[0], c[1], x, FLOOR - 30); this.chain.c = c[2]; this.chain.cd = c[3];
  }
  press(k) { const G = this.G; if (G.frame - this.buf[k] <= 7) { this.buf[k] = -99; return true; } return false; }
  set(s) { this.state = s; this.t = 0; }
  doMove(name) {
    let mv = this.ch.moves[name];
    if (!this.ground && !mv.air) { if (name === 'j1') { name = 'air'; mv = this.ch.moves.air; } else if (!mv.super) return false; }
    if (this.ground && name === 'air') return false;
    if (!this.ground && (name === 'skill' || name === 'up')) { if (!this.airSkill) return false; this.airSkill = false; }
    if (name === 'up') this.buf.j = -99;
    if (mv.super) { if (this.meter < 100) return false; this.meter = 0; this.G.startSuper(this, mv); }
    const o = this.opp; if (Math.abs(o.x - this.x) > 2) this.facing = Math.sign(o.x - this.x);
    this.move = mv; this.mv = name; this.mf = -1; this.done.clear(); this.conn.clear(); this.hitAny = false; this.trail = [];
    if (mv.float && mv.float[0] === 0 && !this.ground) this.vy = 0;
    this.set('attack'); return true;
  }
  neutralActions(dirX) {
    const i = this.in;
    if (this.press('x') && this.meter >= 100 && this.doMove('super')) return true;
    if (this.press('s') && this.doMove(i.u ? 'up' : 'skill')) return true;
    if (this.press('a') && this.doMove(this.ground ? 'j1' : 'air')) return true;
    if (this.press('d') && (this.ground || this.airDash)) {
      if (!this.ground) { this.airDash = false; }
      this.dashDir = dirX || this.facing; this.set('dash'); this.G.sfx('dash');
      if (this.ground) this.G.dust(this.x, this.y, 3, -this.dashDir);
      return true;
    }
    const jb = this.G.frame - this.buf.j;
    if (jb <= 7 && (jb >= 2 || !this.ground)) {
      this.buf.j = -99;
      if (this.ground) {
        if (i.d && this.y < FLOOR) { this.drop = 14; this.ground = false; this.y += 2; this.set('fall'); return true; }
        this.vy = -this.ch.jump; this.ground = false; this.vx = dirX * this.ch.speed * 1.1; this.set('jump'); this.G.sfx('jump'); this.G.dust(this.x, this.y, 3); return true;
      } else if (this.jumps > 0) {
        this.jumps--; this.vy = -this.ch.jump * .86; this.vx = dirX * this.ch.speed; this.set('flip'); this.G.sfx('jump'); return true;
      }
    }
    return false;
  }
  update() {
    const G = this.G, i = this.in, mvAllowed = G.phase === 'fight';
    const dirX = (i.r ? 1 : 0) - (i.l ? 1 : 0);
    this.t++; if (this.inv > 0) this.inv--; if (this.flash > 0) this.flash--; if (this.drop > 0) this.drop--;
    let grav = true;
    switch (this.state) {
      case 'intro': case 'win': this.vx *= .8; break;
      case 'idle': case 'walk': case 'land': case 'guard':
        if (this.state === 'land' && this.t > 5) this.set('idle');
        if (mvAllowed && this.neutralActions(dirX)) break;
        if (mvAllowed && i.d) { if (this.state !== 'guard') this.set('guard'); this.vx *= .6; break; }
        if (this.state === 'guard') this.set('idle');
        const tv = mvAllowed ? dirX * this.ch.speed : 0;
        this.vx += (tv - this.vx) * .35;
        if (this.state !== 'land') { const s = Math.abs(this.vx) > .3 ? 'walk' : 'idle'; if (s !== this.state) this.set(s); }
        break;
      case 'jump': case 'fall': case 'flip':
        if (this.state === 'jump' && this.vy >= 0) this.set('fall');
        if (this.state === 'flip' && this.t > 18) this.set('fall');
        if (mvAllowed && this.neutralActions(dirX)) break;
        this.vx += dirX * .28; this.vx = Math.max(-this.ch.speed * 1.15, Math.min(this.ch.speed * 1.15, this.vx));
        if (!dirX) this.vx *= .97;
        if (i.d && this.vy > 0) this.vy += .2;
        break;
      case 'dash': {
        const n = this.ground ? 13 : 11;
        this.vx = this.dashDir * Math.max(1, 6 - this.t * .38); if (!this.ground) { grav = this.t > 9; if (!grav) this.vy = 0; }
        if (this.t >= 2 && this.t <= 8) this.inv = Math.max(this.inv, 1);
        if (this.t % 2 === 0) this.addGhost();
        if (this.t >= n) this.set(this.ground ? 'idle' : 'fall');
        break;
      }
      case 'attack': this.attackStep(); grav = !inR(this.mf, this.move && this.move.float); break;
      case 'block': this.stun--; this.vx *= .85; if (this.stun <= 0) this.set(i.d ? 'guard' : 'idle'); break;
      case 'hit': this.stun--; this.vx *= .86; if (!this.ground) this.set('tumble'); else if (this.stun <= 0) { this.combo = 0; this.set('idle'); } break;
      case 'tumble': this.stun--; if (this.stun <= 0 && !this.launched && this.vy > -1) { this.combo = 0; this.set('flip'); this.jumps = 0; } break;
      case 'kd': this.inv = 2; this.vx *= .8; if (this.t > 34 && this.G.phase === 'fight') this.set('getup'); break;
      case 'getup': this.inv = 2; if (this.t > 20) { this.inv = 8; this.set('idle'); } break;
      case 'ko': this.vx *= this.ground ? .85 : 1; break;
    }
    // physics
    if (!this.ground && grav) this.vy = Math.min(7.2, this.vy + (this.state === 'tumble' || this.state === 'ko' ? GRAV * .9 : GRAV));
    this.py = this.y; this.x += this.vx; this.y += this.vy;
    if (this.x < 10 || this.x > W - 10) {
      if ((this.state === 'tumble' || this.state === 'ko') && Math.abs(this.vx) > 2.5) { this.vx = -this.vx * .45; this.G.dust(this.x, this.y - 20, 4); this.G.shake = Math.max(this.G.shake, 2); }
      this.x = Math.max(10, Math.min(W - 10, this.x));
    }
    if (this.ground) {
      if (!this.supported()) { this.ground = false; if (NEUTRAL.has(this.state) || this.state === 'dash') this.set('fall'); }
      if (this.state === 'hit' || this.state === 'block' || this.state === 'kd') this.vx *= .9;
    } else if (this.vy >= 0) {
      let land = null;
      if (this.y >= FLOOR) land = FLOOR;
      else if (!this.drop) for (const p of PLATS) if (this.py <= p.y && this.y >= p.y && this.x >= p.x1 - 3 && this.x <= p.x2 + 3) land = p.y;
      if (land !== null) this.onLand(land);
    }
    // weapon trail + chain
    this.updateTrail();
  }
  supported() { if (this.y >= FLOOR) return true; return PLATS.some(p => Math.abs(this.y - p.y) < .5 && this.x >= p.x1 - 3 && this.x <= p.x2 + 3); }
  onLand(y) {
    const v = this.vy; this.y = y; this.vy = 0; this.ground = true; this.jumps = 1; this.airSkill = true; this.airDash = true;
    const s = this.state;
    if (s === 'jump' || s === 'fall' || s === 'flip') { this.set('land'); this.G.dust(this.x, y, 2); }
    else if (s === 'dash') this.set('idle');
    else if (s === 'attack' && this.move.landCancel && this.mf > 3) { this.set('land'); this.G.dust(this.x, y, 4); this.G.sfx('land'); }
    else if (s === 'tumble') {
      if (v > 4.5 && this.launched) { this.vy = -v * .38; this.ground = false; this.y -= 1; this.launched = false; this.G.dust(this.x, y, 5); this.G.sfx('land'); this.G.shake = Math.max(this.G.shake, 2); }
      else { this.combo = 0; this.set('kd'); this.G.dust(this.x, y, 6); this.G.sfx('land'); }
    } else if (s === 'ko') { if (v > 3) { this.vy = -v * .35; this.ground = false; this.y -= 1; } this.G.dust(this.x, y, 5); }
  }
  attackStep() {
    const mv = this.move; this.mf++;
    const f = this.mf, G = this.G;
    if (mv.vel) {
      let last = null, nxt = null;
      for (const v of mv.vel) { if (v[0] <= f) last = v; else if (!nxt) nxt = v; }
      if (last && last[0] === f) { this.vx = last[1] * this.facing; if (last[2] !== undefined) { this.vy = last[2]; if (last[2] < 0) this.ground = false; } }
      else if (!last || !nxt) { if (this.ground) this.vx *= .8; }
    } else if (this.ground) this.vx *= .8;
    if (mv.ev && mv.ev[f]) mv.ev[f](this, G);
    if (mv.sfx) for (const s of mv.sfx) if (s[0] === f) G.sfx(s[1]);
    if (inR(f, mv.inv)) this.inv = Math.max(this.inv, 1);
    if (inR(f, mv.ghost) && f % 2 === 0) this.addGhost();
    if (G.phase === 'fight') {
      if (mv.chain && inR(f, [mv.chain[1], mv.chain[2]]) && this.press('a')) { this.doMove(mv.chain[0]); return; }
      if (mv.cancel && this.hitAny && inR(f, mv.cancel)) {
        if (this.meter >= 100 && this.press('x') && this.doMove('super')) return;
        if (this.press('s') && this.doMove(this.in.u ? 'up' : 'skill')) return;
      }
    }
    if (f >= animLen(mv.anim)) { this.move = null; this.set(this.ground ? 'idle' : 'fall'); }
  }
  addGhost() { if (this.j) this.ghosts.push({ j: this.j, x: this.x, y: this.y, fc: this.facing, life: 12 }); }
  hurt() {
    const s = this.state;
    if (s === 'kd' || s === 'getup' || s === 'ko' || s === 'intro' || s === 'win') return null;
    if (s === 'guard' || s === 'block') return [this.x - 7, this.y - 27, 14, 27];
    if (s === 'tumble') return [this.x - 9, this.y - 30, 18, 26];
    return [this.x - 7, this.y - 36, 14, 36];
  }
  pose() {
    const A = this.ch.anims, s = this.state, t = this.t;
    switch (s) {
      case 'walk': return sample(A.walk, t * Math.max(.6, Math.abs(this.vx) / this.ch.speed), 1);
      case 'guard': return sample(A.guard, 0); case 'block': return sample(A.block, 0);
      case 'jump': return sample(A.jump, 0); case 'fall': return sample(A.fall, 0);
      case 'flip': return sample(A.flip, t); case 'land': return sample(A.land, 0);
      case 'dash': return sample(A.dash, 0);
      case 'attack': return sample(this.move.anim, Math.max(0, this.mf));
      case 'hit': return sample(A.hit, t);
      case 'tumble': { const p = sample(A.tumble, 0); return this.launched ? P({ rot: -40 - t * 9 }, p) : p; }
      case 'kd': return sample(A.kd, 0); case 'getup': return sample(A.getup, t);
      case 'ko': return this.ground ? sample(A.ko, 0) : P({ rot: -40 - t * 7 }, sample(A.tumble, 0));
      case 'win': return sample(A.win, t, 1);
      default: return sample(A.idle, t, 1);
    }
  }
  solveNow() {
    const air = !this.ground || this.state === 'tumble';
    this.j = solve(this.pose(), this.L, !air);
    return this.j;
  }
  weaponPts() {
    const j = this.j || this.solveNow(), w = p => [this.x + p[0] * this.facing, this.y + p[1]];
    const k = this.L.weapon === 'spear' ? .62 : .42, a = [j.fh[0] + (j.wt[0] - j.fh[0]) * k, j.fh[1] + (j.wt[1] - j.fh[1]) * k];
    return [w(a), w(j.wt)];
  }
  updateTrail() {
    const j = this.solveNow();
    const on = this.state === 'attack' && inR(this.mf, this.move.trail);
    if (on) { const [a, b] = this.weaponPts(); this.trail.push({ a, b }); if (this.trail.length > 5) this.trail.shift(); }
    else if (this.trail.length) this.trail.shift();
    const anc = this.ch.scarf ? j.neck : hp(j, -4, 2);
    chainStep(this.chain, this.x + anc[0] * this.facing, this.y + anc[1], this.facing, this.G.frame);
    for (const g of this.ghosts) g.life--;
    this.ghosts = this.ghosts.filter(g => g.life > 0);
  }
  draw(fb) {
    const j = this.j || this.solveNow(), L = this.L, G = this.G;
    // ghosts
    for (const g of this.ghosts) { const s = renderSprite(g.j, L, g.fc, L.trail, null); blit(fb, s, g.x - SOX + G.ox, g.y - SOY + G.oy, Math.round(g.life / 12 * 9)); }
    // trail
    const tr = this.trail;
    for (let k = 1; k < tr.length; k++) {
      const p = tr[k - 1], q = tr[k], age = tr.length - k;
      const c = age <= 1 ? C_.white : L.trail, lv = age <= 1 ? 16 : age === 2 ? 12 : age === 3 ? 7 : 4;
      quad(fb, p.a[0] + G.ox, p.a[1] + G.oy, p.b[0] + G.ox, p.b[1] + G.oy, q.b[0] + G.ox, q.b[1] + G.oy, q.a[0] + G.ox, q.a[1] + G.oy, c, lv);
      line(fb, p.b[0] + G.ox, p.b[1] + G.oy, q.b[0] + G.ox, q.b[1] + G.oy, C_.white, 1);
    }
    const ch = { pts: this.chain.pts.map(p => ({ x: p.x - this.x, y: p.y - this.y })), c: this.chain.c, cd: this.chain.cd };
    const mono = this.flash > 3 ? C_.white : (this.inv > 0 && this.state === 'getup' && (G.frame & 2)) ? col('#ffd0e0') : 0;
    const noW = this.state === 'attack' && inR(this.mf, this.move.hideW);
    const s = renderSprite(j, L, this.facing, mono, ch, noW);
    blit(fb, s, Math.round(this.x) - SOX + G.ox, Math.round(this.y) - SOY + G.oy);
    if (this.meter >= 100 && G.frame % 6 === 0) G.fx.push({ k: 'spark', x: this.x + (Math.random() - .5) * 18, y: this.y - Math.random() * 36, vx: 0, vy: -.6, life: 14, c: L.trail });
  }
}

class Game {
  constructor(o) {
    this.o = o; this.frame = 0; this.fx = []; this.proj = []; this.petals = [];
    this.f = [new Fighter(this, 0, o.p1, 150, 1), new Fighter(this, 1, o.p2, 330, -1)];
    this.f[0].opp = this.f[1]; this.f[1].opp = this.f[0];
    this.round = 1; this.shake = 0; this.ox = 0; this.oy = 0; this.freeze = null; this.slow = 0; this.flashT = 0; this.cutin = null;
    for (let i = 0; i < 26; i++) this.petals.push({ x: Math.random() * W, y: Math.random() * H, s: .3 + Math.random() * .6, p: Math.random() * 6 });
    this.startRound();
  }
  startRound() {
    this.f[0].reset(150, 1); this.f[1].reset(330, -1);
    this.timer = 99 * 60; this.phase = this.o.mode === 'train' ? 'fight' : 'intro'; this.pt = 0; this.proj = []; this.fx = []; this.winner = null;
    if (this.phase === 'fight') for (const F of this.f) F.set('idle');
  }
  sfx(n) { if (this.o.sfx) this.o.sfx(n); }
  dust(x, y, n, dir = 0) { for (let i = 0; i < n; i++) this.fx.push({ k: 'dust', x: x + (Math.random() - .5) * 10, y: y - 2, vx: (Math.random() - .5) * 1.4 + dir * .8, vy: -Math.random() * .7, life: 16 + Math.random() * 8, r: 2 + Math.random() * 2 }); }
  sparks(x, y, dir, n, c) {
    for (let i = 0; i < n; i++) { const a = (Math.random() - .5) * 2.4, sp = 2 + Math.random() * 4; this.fx.push({ k: 'spark', x, y, vx: Math.cos(a) * sp * dir, vy: Math.sin(a) * sp - 1, life: 10 + Math.random() * 8, c: i % 3 ? c : C_.white }); }
    this.fx.push({ k: 'ring', x, y, r: 3, life: 10, c });
  }
  startSuper(F, mv) {
    this.freeze = { who: F, t: 30 }; this.flashT = 4; this.cutin = { name: mv.name, t: 0, side: F.id, L: F.L };
    this.sfx('super');
  }
  spearRain(F) {
    const T = F.opp, base = T.x;
    for (let i = 0; i < 10; i++) {
      const k = i % 2 ? 4.5 + (i >> 1) : 4.5 - (i >> 1) - 1;
      this.proj.push({ x: Math.max(14, Math.min(W - 14, base + (k - 4.5) * 22 + (Math.random() - .5) * 6)), y: -24, vy: 10, delay: 4 + i * 4, owner: F, big: 0,
        h: { dmg: 24, kb: [0, -1.6], stun: 26, stop: 3, box: [-3, -16, 6, 32] } });
    }
    this.proj.push({ x: base, y: -60, vy: 12, delay: 56, owner: F, big: 1, home: 1, h: { dmg: 80, kb: [3, -5.5], stun: 36, stop: 14, launch: 1, shake: 7, box: [-8, -44, 16, 88], big: 1 } });
  }
  ko(B, A) {
    B.set('ko'); B.vx = (A ? A.facing : -B.facing) * 3.2; B.vy = -4.2; B.ground = false; B.move = null;
    if (this.o.mode === 'train') return;
    this.phase = 'ko'; this.pt = 0; this.slow = 70; this.flashT = 6; this.winner = A; this.sfx('ko');
  }
  applyHit(A, B, h, dir, cx, cy) {
    const blocking = !h.unblock && (B.state === 'guard' || B.state === 'block') && B.ground && B.facing === -dir;
    A.hitAny = true;
    if (blocking) {
      B.hp -= Math.round(h.dmg * .08); B.set('block'); B.stun = Math.round(h.stun * .7) + 2; B.vx = dir * (h.kb[0] * .7 + 1);
      A.stop = Math.max(2, h.stop - 2); B.stop = A.stop; B.meter = Math.min(100, B.meter + 3); A.meter = Math.min(100, A.meter + 2);
      this.sparks(cx, cy, -dir, 6, C_.blue); this.sfx('block');
      if (B.hp <= 0) { B.hp = 0; this.ko(B, A); }
      return;
    }
    const wasAir = !B.ground, inStun = B.state === 'hit' || B.state === 'tumble';
    B.combo = inStun ? B.combo + 1 : 1;
    const sc = Math.max(.35, 1 - .09 * (B.combo - 1)), dmg = Math.round(h.dmg * sc);
    B.hp -= dmg; A.meter = Math.min(100, A.meter + dmg * .14); B.meter = Math.min(100, B.meter + dmg * .07);
    if (h.id) A.conn.add(h.id);
    B.move = null; B.stun = Math.round(h.stun * Math.max(.55, 1 - .035 * (B.combo - 1)));
    B.vx = dir * h.kb[0]; B.vy = h.kb[1]; B.facing = -dir; B.flash = 6;
    if (!wasAir && !h.launch && h.kb[1] > -2.5) { B.vy = 0; B.set('hit'); }
    else { B.set('tumble'); B.ground = false; B.y -= 1; B.launched = !!h.launch; if (wasAir && B.vy > -2.2) B.vy = -2.2; }
    A.stop = h.stop; B.stop = h.stop;
    this.shake = Math.max(this.shake, h.shake || (h.dmg >= 60 ? 3 : 1));
    this.sparks(cx, cy, dir, h.big ? 24 : 11, h.dmg >= 60 ? C_.spark2 : C_.spark);
    if (h.slash) this.fx.push({ k: 'slash', x: B.x + (Math.random() - .5) * 10, y: B.y - 20 + (Math.random() - .5) * 10, a: Math.random() * 3.14, len: 46, life: 8 });
    if (h.big) this.flashT = 4;
    this.sfx(h.big ? 'hitB' : h.dmg >= 60 ? 'hitH' : 'hit');
    if (B.hp <= 0) { B.hp = 0; this.ko(B, A); }
  }
  checkHits() {
    for (const A of this.f) {
      if (A.state !== 'attack' || A.stop > 0) continue;
      const B = A.opp, mv = A.move, hb = B.hurt();
      if (!hb || B.inv > 0) continue;
      mv.hits.forEach((h, idx) => {
        if (A.done.has(idx) || !inR(A.mf, h.f) || (h.req && !A.conn.has(h.req))) return;
        const bx = h.box, x = A.facing > 0 ? A.x + bx[0] : A.x - bx[0] - bx[2], y = A.y + bx[1];
        if (x < hb[0] + hb[2] && x + bx[2] > hb[0] && y < hb[1] + hb[3] && y + bx[3] > hb[1]) {
          A.done.add(idx);
          const cx = Math.max(hb[0], Math.min(hb[0] + hb[2], A.x + A.facing * 14)), cy = Math.max(hb[1] + 4, Math.min(hb[1] + hb[3] - 4, A.y - 22));
          this.applyHit(A, B, h, A.facing, h.req ? B.x : cx, h.req ? B.y - 20 : cy);
        }
      });
    }
  }
  updateProj() {
    for (const p of this.proj) {
      if (p.delay > 0) { p.delay--; if (p.home && p.delay === 10) p.x = p.owner.opp.x; continue; }
      p.y += p.vy;
      const B = p.owner.opp, hb = B.hurt(), b = p.h.box;
      if (!p.hit && hb && B.inv <= 0 && p.x + b[0] < hb[0] + hb[2] && p.x + b[0] + b[2] > hb[0] && p.y + b[1] < hb[1] + hb[3] && p.y + b[1] + b[3] > hb[1]) {
        p.hit = 1; const dir = Math.sign(B.x - p.x) || p.owner.facing;
        this.applyHit(p.owner, B, p.h, dir, B.x, p.y + 8); p.owner.stop = 0;
      }
      if (p.y + b[1] + b[3] >= FLOOR) { p.dead = 1; this.dust(p.x, FLOOR, p.big ? 10 : 3); if (p.big) { this.shake = Math.max(this.shake, 4); this.sfx('land'); } }
    }
    this.proj = this.proj.filter(p => !p.dead);
  }
  push() {
    const [a, b] = this.f;
    const skip = F => F.state === 'kd' || F.state === 'ko' || F.state === 'getup' || (F.state === 'attack' && inR(F.mf, F.move.pass)) || F.state === 'dash';
    if (skip(a) || skip(b) || Math.abs(a.y - b.y) > 30) return;
    const dx = b.x - a.x, ov = 14 - Math.abs(dx);
    if (ov > 0) { const s = dx === 0 ? (a.id ? -1 : 1) : Math.sign(dx); a.x -= s * ov / 2; b.x += s * ov / 2; a.x = Math.max(10, Math.min(W - 10, a.x)); b.x = Math.max(10, Math.min(W - 10, b.x)); }
  }
  step() {
    this.frame++;
    if (this.freeze) {
      const F = this.freeze.who; if (F.stop > 0) F.stop--; else F.update();
      if (this.cutin) this.cutin.t++;
      if (--this.freeze.t <= 0) this.freeze = null;
      this.updateFx(); return;
    }
    if (this.cutin && ++this.cutin.t > 60) this.cutin = null;
    for (const F of this.f) {
      if (F.stop > 0) { F.stop--; continue; }
      if (NEUTRAL.has(F.state) || F.state === 'block') { const d = F.opp.x - F.x; if (Math.abs(d) > 3 && F.state !== 'jump' && F.state !== 'flip') F.facing = Math.sign(d); }
      F.update();
    }
    this.checkHits(); this.updateProj(); this.push();
    for (const F of this.f) F.dhp += (F.hp - F.dhp) * (F.state === 'hit' || F.state === 'tumble' ? .02 : .08);
    this.updateFx(); this.flow();
  }
  flow() {
    const ph = this.phase; this.pt++;
    if (ph === 'intro') { if (this.pt === 1) this.sfx('round'); if (this.pt === 70) this.sfx('fight'); if (this.pt >= 100) { this.phase = 'fight'; for (const F of this.f) F.set('idle'); } }
    else if (ph === 'fight') {
      if (this.o.mode === 'train') {
        const d = this.f[1]; this.f[0].meter = Math.min(100, this.f[0].meter + .5);
        if (d.state === 'idle' || d.state === 'guard') { if ((d.rest = (d.rest || 0) + 1) > 50) d.hp = Math.min(MAXHP, d.hp + 40); } else d.rest = 0;
        for (const F of this.f) if (F.state === 'ko' && F.ground) { F.hp = MAXHP; F.set('getup'); }
        return;
      }
      if (--this.timer <= 0) {
        this.timer = 0; this.phase = 'ko'; this.pt = 0; this.timeUp = 1; this.sfx('ko');
        const [a, b] = this.f; this.winner = a.hp === b.hp ? null : a.hp > b.hp ? a : b;
      }
    } else if (ph === 'ko') {
      if (this.pt === 140) { if (this.winner && this.winner.state !== 'ko') { this.winner.move = null; this.winner.set('win'); } }
      if (this.pt === 150 && this.winner) this.winner.wins++;
      if (this.pt >= 250) {
        this.timeUp = 0;
        const w = this.f.find(F => F.wins >= 2);
        if (w || this.round >= 5) { this.phase = 'end'; this.pt = 0; this.matchWinner = w || null; if (this.o.onEnd) this.o.onEnd(this); }
        else { this.round++; this.startRound(); }
      }
    }
  }
  updateFx() {
    for (const e of this.fx) {
      e.life--;
      if (e.k === 'spark') { e.x += e.vx; e.y += e.vy; e.vy += .18; e.vx *= .9; }
      else if (e.k === 'dust') { e.x += e.vx; e.y += e.vy; e.vx *= .92; e.r += .12; }
      else if (e.k === 'ring') e.r += 2;
    }
    this.fx = this.fx.filter(e => e.life > 0);
    for (const p of this.petals) { p.y += p.s; p.x -= p.s * .6 + Math.sin((this.frame + p.p * 40) * .03) * .3; if (p.y > H) { p.y = -4; p.x = Math.random() * W + 60; } if (p.x < -4) p.x = W + 4; }
  }
  // ---- rendering into pixel frame buffer ----
  draw(fb, bg) {
    this.shake *= .85; if (this.shake < .4) this.shake = 0;
    this.ox = this.shake ? Math.round((Math.random() - .5) * this.shake * 2) : 0; this.oy = this.shake ? Math.round((Math.random() - .5) * this.shake * 2) : 0;
    fb.p.set(bg.p);
    if (this.ox || this.oy) { fb.clear(C_.dark); blit(fb, bg, this.ox, this.oy); }
    // lantern flicker
    for (const p of PLATS) for (const lx of [p.x1 + 3, p.x2 - 7]) if ((this.frame + lx) % 50 < 25) rect(fb, lx + 1 + this.ox, p.y + 12 + this.oy, 2, 2, C_.spark);
    for (const p of this.petals) rect(fb, p.x, p.y, 2, 1, (p.p > 3) ? col('#ffb3c4') : col('#ff8aa6'));
    if (this.freeze || (this.cutin && this.cutin.t < 40)) dith(fb, 0, 0, W, H, C_.dim, this.freeze ? 10 : 6);
    // shadows
    for (const F of this.f) {
      let gy = FLOOR; for (const p of PLATS) if (F.y <= p.y + 1 && F.x >= p.x1 - 3 && F.x <= p.x2 + 3 && p.y < gy) gy = p.y;
      const d = Math.min(1, (gy - F.y) / 80), w = Math.round(9 - d * 5);
      dith(fb, F.x - w + this.ox, gy - 1 + this.oy, w * 2, 2, C_.shadow, 12);
    }
    // markers for incoming spears
    for (const p of this.proj) if (p.delay > 0 && p.delay < 24 && (this.frame & 2)) rect(fb, p.x - 3 + this.ox, FLOOR - 1 + this.oy, 6, 1, C_.hpLow);
    // draw fighters, attacker on top
    const order = [...this.f].sort((a, b) => (a.state === 'attack') - (b.state === 'attack'));
    for (const F of order) F.draw(fb);
    for (const p of this.proj) if (p.delay <= 0) this.drawSpear(fb, p);
    this.drawFx(fb);
    if (this.flashT > 0) { this.flashT--; dith(fb, 0, 0, W, H, C_.white, this.flashT * 3); }
    if (this.cutin && this.cutin.t < 40) {
      const k = this.cutin, y = 96, h = Math.min(30, k.t * 4);
      rect(fb, 0, y - h / 2, W, h, k.L.accD); dith(fb, 0, y - h / 2, W, h, k.L.acc, 8);
      rect(fb, 0, y - h / 2, W, 1, C_.white); rect(fb, 0, y + h / 2 - 1, W, 1, C_.white);
      for (let i = 0; i < 8; i++) { const lx = ((k.t * 14 + i * 70) % (W + 80)) - 40; rect(fb, k.side ? W - lx : lx, y - 8 + (i % 4) * 5, 22, 1, C_.white); }
    }
    this.drawHud(fb);
  }
  drawSpear(fb, p) {
    const L = p.owner.L, x = p.x + this.ox, y = p.y + this.oy, n = p.big ? 3 : 1, len = p.big ? 44 : 16;
    dith(fb, x - n, y - len - 26, n * 2 + 1, 26, L.trail, 6);
    line(fb, x, y - len, x, y + len * .4, OUTL, 2 * n + 2); line(fb, x, y - len, x, y + len * .4, L.grip, 2 * n);
    tri(fb, x - 2 * n - 1, y + len * .4, x + 2 * n + 1, y + len * .4, x, y + len, OUTL);
    tri(fb, x - 2 * n, y + len * .4 + 1, x + 2 * n, y + len * .4 + 1, x, y + len - 2, L.metal);
    rect(fb, x - 2 * n, y + len * .4 - 1, 4 * n + 1, 2, L.guard);
  }
  drawFx(fb) {
    const ox = this.ox, oy = this.oy;
    for (const e of this.fx) {
      if (e.k === 'spark') line(fb, e.x + ox, e.y + oy, e.x - e.vx * .8 + ox, e.y - e.vy * .8 + oy, e.c, e.life > 8 ? 2 : 1);
      else if (e.k === 'dust') dith(fb, e.x - e.r + ox, e.y - e.r + oy, e.r * 2, e.r * 2, col('#f3c9b0'), Math.min(12, e.life));
      else if (e.k === 'ring') { ring(fb, e.x + ox, e.y + oy, e.r, e.c); if (e.life > 6) ring(fb, e.x + ox, e.y + oy, e.r - 1, C_.white); }
      else if (e.k === 'slash') {
        const dx = Math.cos(e.a) * e.len, dy = Math.sin(e.a) * e.len, t = e.life > 5 ? 3 : e.life > 2 ? 2 : 1;
        line(fb, e.x - dx + ox, e.y - dy + oy, e.x + dx + ox, e.y + dy + oy, OUTL, t + 2);
        line(fb, e.x - dx + ox, e.y - dy + oy, e.x + dx + ox, e.y + dy + oy, C_.white, t);
      }
    }
  }
  drawHud(fb) {
    const [a, b] = this.f, train = this.o.mode === 'train';
    const bar = (F, x, dirR) => {
      const w = 190, hpw = Math.round(w * Math.max(0, F.hp) / MAXHP), dw = Math.round(w * Math.max(0, F.dhp) / MAXHP);
      rect(fb, x - 2, 8, w + 4, 12, C_.dark); rect(fb, x - 1, 9, w + 2, 10, C_.frame); rect(fb, x, 10, w, 8, C_.barBg);
      const fx = n => dirR ? x + w - n : x;
      rect(fb, fx(dw), 10, dw, 8, C_.dmg);
      rect(fb, fx(hpw), 10, hpw, 8, F.hp < 300 && (this.frame & 8) ? C_.hpLow : C_.hp);
      rect(fb, fx(hpw), 10, hpw, 2, col('#fff2b8'));
      const nm = F.ch.tag, label = this.o.mode === 'cpu' && F.id === 1 ? 'CPU' : 'P' + (F.id + 1);
      text(fb, nm, dirR ? x + w - textW(nm, 1) : x, 23, 1, C_.white, C_.dark);
      text(fb, label, dirR ? x : x + w - textW(label, 1), 23, 1, F.id ? col('#9fe7ff') : col('#ff9a6a'), C_.dark);
      for (let i = 0; i < 2; i++) { const px = dirR ? x + w - 30 - i * 8 : x + 26 + i * 8; rect(fb, px, 23, 5, 5, C_.dark); rect(fb, px + 1, 24, 3, 3, i < F.wins ? C_.hp : C_.barBg); }
      // meter
      const mw = 96, my = 256, mx = dirR ? W - 16 - mw : 16, mv = Math.round(mw * F.meter / 100);
      rect(fb, mx - 2, my - 2, mw + 4, 9, C_.dark); rect(fb, mx, my, mw, 5, C_.barBg);
      rect(fb, dirR ? mx + mw - mv : mx, my, mv, 5, F.meter >= 100 ? ((this.frame & 4) ? C_.meterFull : C_.meter) : C_.meter);
      text(fb, F.meter >= 100 ? 'SP MAX' : 'SP', dirR ? mx - 4 - textW(F.meter >= 100 ? 'SP MAX' : 'SP') : mx + mw + 4, my, 1, F.meter >= 100 ? C_.white : C_.meter, C_.dark);
      if (F.opp.combo >= 2 && (F.opp.state === 'hit' || F.opp.state === 'tumble')) {
        const s = F.opp.combo + ' HITS';
        text(fb, s, dirR ? W - 16 - textW(s, 2) : 16, 58, 2, C_.hp, C_.dark);
      }
    };
    bar(a, 16, 0); bar(b, W - 16 - 190, 1);
    // timer
    rect(fb, 224, 6, 32, 20, C_.dark); rect(fb, 225, 7, 30, 18, C_.barBg);
    const tt = train ? '--' : String(Math.ceil(this.timer / 60)).padStart(2, '0');
    text(fb, tt, 240 - textW(tt, 2) / 2, 11, 2, C_.white);
    // banners
    const big = (s, y, c = C_.white, k = 4) => text(fb, s, W / 2 - textW(s, k) / 2, y, k, c, C_.dark);
    if (this.phase === 'intro') {
      if (this.pt < 66) big('ROUND ' + this.round, 100 - Math.max(0, 10 - this.pt) * 3);
      else big('FIGHT!', 100, C_.hp, 6);
    } else if (this.phase === 'ko' || this.phase === 'end') {
      if (this.pt < 140 && this.phase === 'ko') big(this.timeUp ? 'TIME' : 'K.O.', 96, this.timeUp ? C_.white : C_.hpLow, 6);
      else { const w = this.phase === 'end' ? this.matchWinner : this.winner; const s = !w ? 'DRAW' : (this.o.mode === 'cpu' && w.id === 1 ? 'CPU' : 'P' + (w.id + 1)) + ' WINS'; big(s, 96, C_.hp, 4); }
    }
    if (train) text(fb, 'TRAINING', W / 2 - textW('TRAINING') / 2, 30, 1, C_.meter, C_.dark);
  }
}
