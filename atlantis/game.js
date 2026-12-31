'use strict';
{
const $ = id => document.getElementById(id);
const TAU = Math.PI * 2, clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + Math.random() * (b - a);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ───────── 밸런스 값: 여기 숫자만 바꾸면 손맛이 바뀝니다 ───────── */
const MID = 10, FINAL = 25;                                                  // 중간 각성, 최종 진화에 필요한 스탯
const CORES = 2;                                                            // 적 하나가 떨어뜨리는 진화 코어 (코어 1개 = 스탯 1)
const AWAKE = { cost: .2, time: 8, atk: 1.4, spd: 1.2, charge: 1.6, need: 3 }; // 각성: 에너지 한 칸(20%) 소비, 3번마다 스탯 +1
const STAT = { en: 5, regen: .6, atk: .03, save: .02 };                       // 스탯 1당 상승량
const MOVE = { run: 235, acc: 2600, air: 1700, grav: 1700, jump: 610, jump2: 530, dash: 580, dashT: .16, dashCd: .55 };
const ENERGY = { max: 100, regen: 12 };
const GUN = [{ dmg: 6, cd: .2, speed: 640, r: 4 }, { dmg: 9, cd: .17, speed: 720, r: 6 }];
const CHARGE = { time: .65, dmg: 42, cost: 14 };                            // 에너지 중간 각성: 모아 쏘기
const SKILL = { dmg: 45, time: .2, speed: 950, cd: 3 };                     // 공격력 중간 각성: 고유 스킬
const SLOTS = [1, 2];                                                       // 적응성 중간 각성 전 / 후 슬롯 수
// 적의 공격 = 흡수할 수 있는 공격
const ABIL = {
  quake: { name: '지면 파동', from: '청동 게', col: '#ffa64a', cost: 22 },
  shock: { name: '전기 방전', from: '해파리', col: '#ffe066', cost: 20 },
  spine: { name: '가시 확산', from: '성게', col: '#ff8fbd', cost: 18 },
  orb:   { name: '추적 광구', from: '심해어', col: '#b6fff0', cost: 20 }
};
const BRANCH = [
  { k: 'e', name: '에너지', per: '에너지 최대치와 회복 속도', next: '작은 총이 조각난 긴 소총으로 변합니다. 사격을 길게 누르면 충전탄을 쏩니다.' },
  { k: 'a', name: '공격력', per: '모든 공격의 피해량', next: '고유 스킬 ‘공명 참격’을 얻습니다. 적을 베며 돌진하고 그동안 무적입니다.' },
  { k: 'd', name: '적응성', per: '흡수한 공격의 에너지 절약', next: '적의 공격을 담는 흡수 슬롯이 1개에서 2개로 늘어납니다.' }
];

/* ───────── 지형 ───────── */
const W = 3000, H = 1240;
const solids = [[-80,-600,80,2000],[W,-600,80,2000],[0,1000,900,300],[900,1090,600,210],[1500,1000,760,300],[2260,920,740,380],[1090,1035,90,55],[1950,945,100,55],[2050,875,95,125]]
  .map(([x,y,w,h]) => ({ x, y, w, h }));
const plats = [[240,905,190],[470,815,210],[220,725,180],[500,630,240],[785,725,150],[1000,905,160],[1225,825,170],[1030,730,160],[1240,635,170],[1580,905,180],[1790,810,200],[1590,715,180],[1870,620,220],[2320,825,180],[2560,735,220],[2340,640,180],[2620,545,230]]
  .map(([x,y,w]) => ({ x, y, w, h: 14 }));
const vents = [{ x: 1435, w: 52, y0: 560, y1: 1090 }, { x: 2176, w: 54, y0: 520, y1: 1000 }];
const spawns = [['crab',760,1000],['jelly',400,560],['urchin',585,815],['crab',1290,1090],['angler',1120,560],['urchin',1700,1000],['jelly',1900,520],['crab',1840,1000],['crab',2560,920],['urchin',2680,735],['angler',2440,480]];
const groundBelow = (x, y) => { let g = H; for (const s of solids) if (x > s.x && x < s.x + s.w && s.y >= y - 1 && s.y < g) g = s.y; return g; };

/* ───────── 상태 ───────── */
const G = { mode: 'title', t: 0, stat: { e: 0, a: 0, d: 0 }, evo: { e: 0, a: 0, d: 0 }, focus: 'e', awkN: 0, cores: 0, slots: [null, null], step: 0, zoom: 1.75, shake: 0, stop: 0, evoT: 0, evoK: null };
const P = { x: 330, y: 1000, w: 22, h: 46, vx: 0, vy: 0, face: 1, ground: true, hp: 100, en: 100, inv: 0, run: 0, aim: 0, jumps: 1, coyote: 0, dash: 0, dashCd: 0, gunCd: 0, charge: 0, skill: 0, skillCd: 0, slotCd: 0, dive: false, dead: 0, recoil: 0, drop: 0, sx: 1, sy: 0, hits: null, land: 0, awake: 0, raise: 0, armT: 0 };
const maxEn = () => ENERGY.max + STAT.en * G.stat.e, atk = () => (1 + STAT.atk * G.stat.a) * (P.awake > 0 ? AWAKE.atk : 1), spd = () => P.awake > 0 ? AWAKE.spd : 1, abCost = k => ABIL[k].cost * (1 - STAT.save * G.stat.d); // 적응성: 흡수한 공격의 에너지 소모 감소
let foes = [], shots = [], parts = [], items = [], rings = [];
const cam = { x: 0, y: 700, vw: 800, vh: 480 };
const held = {}, edge = {}, stick = { x: 0, y: 0 };
const take = a => edge[a] > 0 ? (edge[a] = 0, true) : false;

/* ───────── 소리 ───────── */
let ac = null, sound = true;
function tone(f, d, type = 'square', v = .05, to = f) {
  if (!ac || !sound) return; const n = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f, n); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), n + d);
  g.gain.setValueAtTime(v, n); g.gain.exponentialRampToValueAtTime(.0001, n + d); o.connect(g).connect(ac.destination); o.start(n); o.stop(n + d);
}
let nb = null;
function hiss(d, v = .08, f = 900) {
  if (!ac || !sound) return; const n = ac.currentTime;
  if (!nb) { nb = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const a = nb.getChannelData(0); for (let i = 0; i < a.length; i++) a[i] = Math.random() * 2 - 1; }
  const s = ac.createBufferSource(), q = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = nb; q.type = 'lowpass'; q.frequency.value = f;
  g.gain.setValueAtTime(v, n); g.gain.exponentialRampToValueAtTime(.0001, n + d); s.connect(q).connect(g).connect(ac.destination); s.start(n); s.stop(n + d);
}

/* ───────── 효과 ───────── */
function burst(x, y, col, n = 8, sp = 160, r = 3) { for (let i = 0; i < n; i++) { const a = rnd(0, TAU), v = rnd(.3, 1) * sp; parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: rnd(.5, 1) * r, col, t: 0, life: rnd(.25, .6) }); } }
function bubble(x, y, r = rnd(1.5, 4), life = rnd(1, 2.4)) { parts.push({ x, y, vx: rnd(-8, 8), vy: rnd(-70, -30), r, col: null, t: 0, life }); }
const ring = (x, y, r, col, life = .35, w = 5) => rings.push({ x, y, r, col, life, t: 0, w });
const shake = v => { if (!calm) G.shake = Math.max(G.shake, v); };
let hintT = 0;
function toast(s, t = 2.8) { hintT = t; $('hint').textContent = s; $('hint').className = 'pop'; $('hint').hidden = false; }

/* ───────── 충돌 ───────── */
function moveBody(b, dt, oneWay) {
  b.x += b.vx * dt; let wall = 0;
  for (const s of solids) if (b.x + b.w / 2 > s.x && b.x - b.w / 2 < s.x + s.w && b.y > s.y + .01 && b.y - b.h < s.y + s.h) {
    if (b.x < s.x + s.w / 2) { b.x = s.x - b.w / 2; wall = 1; } else { b.x = s.x + s.w + b.w / 2; wall = -1; } b.vx = 0;
  }
  const py = b.y; b.y += b.vy * dt; let g = false;
  for (const s of solids) if (b.x + b.w / 2 > s.x + .01 && b.x - b.w / 2 < s.x + s.w - .01 && b.y > s.y && b.y - b.h < s.y + s.h) {
    if (py <= s.y + 1) { b.y = s.y; g = true; b.vy = 0; } else if (b.vy < 0) { b.y = s.y + s.h + b.h; b.vy = 0; }
  }
  if (oneWay && b.vy >= 0) for (const s of plats) if (b.x + b.w / 2 > s.x && b.x - b.w / 2 < s.x + s.w && py <= s.y + .5 && b.y >= s.y) { b.y = s.y; b.vy = 0; g = true; }
  return { g, wall };
}
const inSolid = (x, y) => solids.some(s => x > s.x && x < s.x + s.w && y > s.y && y < s.y + s.h);
const floorAt = (x, y) => solids.some(s => x > s.x && x < s.x + s.w && Math.abs(s.y - y) < 3) || plats.some(s => x > s.x && x < s.x + s.w && Math.abs(s.y - y) < 3);

/* ───────── 플레이어 ───────── */
const axis = () => ({ x: clamp((held.right ? 1 : 0) - (held.left ? 1 : 0) + (Math.abs(stick.x) > .3 ? Math.sign(stick.x) : 0), -1, 1), y: clamp((held.down ? 1 : 0) - (held.up ? 1 : 0) + (Math.abs(stick.y) > .5 ? Math.sign(stick.y) : 0), -1, 1) });
const chest = () => ({ x: P.x + P.face * 2, y: P.y - 40 });
// 조준은 8방향, 가까운 각도에 적이 있으면 살짝 보정
function assist(a) {
  const c = chest(); let best = .34, out = a; const near = foes.some(f => !f.dead && Math.hypot(f.x - c.x, f.y - f.h / 2 - c.y) < 130); if (near) best = .62;
  for (const f of foes) { if (f.dead) continue; const dx = f.x - c.x, dy = f.y - f.h / 2 - c.y; if (Math.hypot(dx, dy) > 480) continue;
    const d = Math.abs(Math.atan2(Math.sin(Math.atan2(dy, dx) - a), Math.cos(Math.atan2(dy, dx) - a))); if (d < best) { best = d; out = Math.atan2(dy, dx); } }
  return out;
}
function muzzle(a) { const c = chest(), l = 26; return { x: c.x + Math.cos(a) * l, y: c.y + Math.sin(a) * l }; }
function fire(big) {
  const a = assist(P.aim), m = muzzle(a), g = GUN[G.evo.e]; P.shotA = a; P.shotT = .18; P.armT = 1.1;
  if (big) { shots.push({ x: m.x, y: m.y, vx: Math.cos(a) * 760, vy: Math.sin(a) * 760, r: 15, dmg: CHARGE.dmg, mine: 1, kind: 'big', life: 1.1, pierce: true, hit: new Set() });
    P.en -= CHARGE.cost; P.recoil = 1; P.vx -= Math.cos(a) * 190; P.vy -= Math.sin(a) * 130; { const tx = m.x + Math.cos(a) * 44, ty = m.y + Math.sin(a) * 44; ring(tx, ty, 34, '#8ff0dc'); burst(tx, ty, '#e9fff8', 10, 220); } shake(5); tone(240, .35, 'sawtooth', .08, 50); hiss(.3, .12, 1600); }
  else { shots.push({ x: m.x, y: m.y, vx: Math.cos(a) * g.speed, vy: Math.sin(a) * g.speed, r: g.r, dmg: g.dmg, mine: 1, kind: 'shot', life: .85 });
    P.recoil = .5; burst(m.x, m.y, '#ffffff', 2, 90, 2); tone(G.evo.e ? 420 : 720, .09, 'square', .035, 180); }
}
// 흡수한 공격: 적이 쓰는 것과 같은 공격을 플레이어 편으로 발동
function useAbility(i) {
  const k = G.slots[i]; if (i >= SLOTS[G.evo.d]) return toast(`적응성이 ${MID}이 되면 열리는 슬롯입니다`);
  if (!k) return toast('빈 슬롯입니다. 적을 쓰러뜨려 공격 조각을 얻으세요');
  if (P.slotCd > 0) return; const cost = abCost(k); if (P.en < cost) { toast('에너지가 부족합니다', 1.2); return tone(140, .12, 'square', .04); }
  P.en -= cost; P.slotCd = .45; P.armT = .6; if (G.step === 1) G.step = 2;
  const c = chest();
  if (k === 'shock') discharge(P.x, P.y - 24, 125, 24, 1);
  if (k === 'spine') { const a = assist(P.aim); P.shotA = a; P.shotT = .2; for (let j = -3; j <= 3; j++) spine(c.x, c.y, a + j * .15, 480, 9, 1); tone(900, .14, 'triangle', .07, 300); }
  if (k === 'orb') { for (let j = 0; j < 3; j++) orb(c.x, c.y - 14, P.aim - Math.PI / 2 * P.face + (j - 1) * .7, 11, 1); tone(500, .25, 'sine', .08, 900); }
  if (k === 'quake') { if (P.ground) slam(P.x, P.y, 26, 1); else { P.dive = true; P.vx = 0; P.vy = 950; } }
}
function discharge(x, y, r, dmg, mine) {
  ring(x, y, r, ABIL.shock.col, .4, 7); ring(x, y, r * .7, '#fff', .28, 3); shake(4); tone(110, .3, 'sawtooth', .07, 900); hiss(.2, .08, 4000);
  for (let i = 0; i < 9; i++) rings.push({ bolt: 1, x, y, a: i / 9 * TAU + rnd(-.2, .2), r, col: '#fff6c4', t: 0, life: .28 });
  if (mine) for (const f of foes) { if (!f.dead && Math.hypot(f.x - x, f.y - f.h / 2 - y) < r + f.w / 2) { hurtFoe(f, dmg, f.x - x); f.stun = 1.1; } }
  else if (Math.hypot(P.x - x, P.y - 23 - y) < r + 6) hurtMe(dmg, x);
}
const spine = (x, y, a, v, dmg, mine) => shots.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: 4, dmg, mine, kind: 'spine', life: 1.3 });
const orb = (x, y, a, dmg, mine) => shots.push({ x, y, vx: Math.cos(a) * 200, vy: Math.sin(a) * 200, r: 7, dmg, mine, kind: 'orb', life: mine ? 2.6 : 3.4 });
function slam(x, y, dmg, mine) {
  for (const d of [-1, 1]) shots.push({ x: x + d * 16, y, vx: d * (mine ? 380 : 250), vy: 0, r: 16, dmg, mine, kind: 'quake', life: mine ? .9 : 1.2, pierce: true, hit: new Set() });
  shake(7); burst(x, y - 4, '#f0e2c0', 12, 200); ring(x, y, 40, ABIL.quake.col); tone(90, .35, 'sine', .2, 30); hiss(.3, .16, 500);
}
function hurtMe(d, fromX) {
  if (P.inv > 0 || P.dead || G.mode !== 'play') return;
  P.hp -= d; P.inv = 1; P.vx = Math.sign(P.x - fromX || 1) * 220; P.vy = -200; P.charge = 0; shake(7); G.stop = .06; burst(P.x, P.y - 24, '#f0512d', 10); tone(200, .25, 'sawtooth', .08, 60);
  if (P.hp <= 0) { P.hp = 0; P.dead = 1.6; P.charge = 0; P.dive = false; burst(P.x, P.y - 24, '#f0e2c0', 26, 280, 5); ring(P.x, P.y - 24, 90, '#f0512d', .6); toast('기체가 파괴됐습니다. 출발점에서 복구합니다', 2); }
}
function updatePlayer(dt) {
  for (const k of ['armT', 'inv', 'dashCd', 'gunCd', 'skillCd', 'slotCd', 'drop', 'shotT', 'land']) if (P[k] > 0) P[k] -= dt;
  P.recoil = Math.max(0, P.recoil - dt * 6);
  if (P.dead) { P.dead -= dt; if (P.dead <= 0) { P.dead = 0; Object.assign(P, { x: 330, y: 1000, vx: 0, vy: 0, hp: 100, en: maxEn(), inv: 1.5, awake: 0 }); shots = shots.filter(s => s.mine); } return; }
  const i = axis(), run = MOVE.run * spd(); P.en = Math.min(maxEn(), P.en + (ENERGY.regen + STAT.regen * G.stat.e) * dt);
  if (P.awake > 0) { P.awake -= dt; if (Math.random() < dt * 22) parts.push({ x: P.x + rnd(-14, 14), y: P.y - rnd(0, 50), vx: 0, vy: rnd(-90, -40), r: rnd(1.5, 3), col: Math.random() < .5 ? '#ff8a66' : '#fff1c9', t: 0, life: .6 }); if (P.awake <= 0) tone(500, .3, 'sine', .06, 200); }
  if (take('awake')) awaken(); if (G.mode !== 'play') return;
  if (i.x && P.dash <= 0 && P.skill <= 0) P.face = i.x;
  P.aim = i.y && (i.y < 0 || !P.ground) ? (i.x ? Math.atan2(i.y, i.x) : i.y * Math.PI / 2) : (P.face > 0 ? 0 : Math.PI);

  // 흡수 조각: 빈 슬롯이면 자동 장착, 가득 찼으면 슬롯 버튼으로 교체
  const near = items.find(o => o.type === 'chip' && Math.hypot(o.x - P.x, o.y - P.y + 14) < 36); G.near = near;
  if (near) { const n = SLOTS[G.evo.d], free = G.slots.findIndex((s, j) => j < n && !s); if (free >= 0) install(near, free); }
  for (const j of [0, 1]) if (take('s' + (j + 1))) { if (G.near && j < SLOTS[G.evo.d]) install(G.near, j); else useAbility(j); }

  if (take('skill')) {
    if (!G.evo.a) toast(`공격력이 ${MID}이 되면 얻는 스킬입니다`);
    else if (P.skillCd <= 0) { P.skill = SKILL.time; P.skillCd = SKILL.cd; P.hits = new Set(); P.dive = false; P.dash = 0; P.sx = Math.cos(P.aim); P.sy = Math.sin(P.aim); P.ox = P.x; P.oy = P.y; tone(300, .25, 'sawtooth', .07, 1400); hiss(.2, .1, 5000); }
  }
  if (take('dash') && P.dashCd <= 0 && P.skill <= 0) { P.dash = MOVE.dashT; P.dashCd = MOVE.dashCd; P.dive = false; hiss(.16, .08, 2200); for (let k = 0; k < 6; k++) bubble(P.x - P.face * 10, P.y - rnd(6, 40)); }

  if (P.skill > 0) {
    P.skill -= dt; P.vx = P.sx * SKILL.speed; P.vy = P.sy * SKILL.speed; P.inv = Math.max(P.inv, .12);
    for (const f of foes) if (!f.dead && !P.hits.has(f) && Math.abs(f.x - P.x) < f.w / 2 + 34 && Math.abs(f.y - f.h / 2 - P.y + 23) < f.h / 2 + 34) { P.hits.add(f); hurtFoe(f, SKILL.dmg, P.sx); G.stop = .07; }
    if (P.skill <= 0) { P.vx *= .3; P.vy *= .25; rings.push({ cut: 1, x: P.ox, y: P.oy - 24, x2: P.x, y2: P.y - 24, t: 0, life: .3, col: '#ffb59c' }); }
  } else if (P.dash > 0) { P.dash -= dt; P.vx = P.face * MOVE.dash; P.vy = 0; P.inv = Math.max(P.inv, .05); if (P.dash <= 0) P.vx = P.face * run; }
  else {
    const a = P.ground ? MOVE.acc : MOVE.air, want = P.dive ? 0 : i.x * run; P.vx += clamp(want - P.vx, -a * dt, a * dt);
    P.vy = Math.min(P.dive ? 950 : 640, P.vy + MOVE.grav * dt * (P.vy < 0 && !held.jump ? 1.9 : 1));
    P.coyote = P.ground ? .09 : P.coyote - dt;
    if (edge.jump > 0 && !P.dive) {
      if (i.y > 0 && P.ground && plats.some(s => Math.abs(s.y - P.y) < 1 && P.x + 11 > s.x && P.x - 11 < s.x + s.w)) { edge.jump = 0; P.drop = .18; P.y += 2; P.ground = false; P.coyote = 0; }
      else if (P.coyote > 0) { edge.jump = 0; P.vy = -MOVE.jump; P.coyote = 0; P.ground = false; tone(260, .14, 'triangle', .07, 480); }
      else if (P.jumps > 0) { edge.jump = 0; P.jumps--; P.vy = -MOVE.jump2; ring(P.x, P.y, 22, '#8ff0dc', .3, 3); for (let k = 0; k < 7; k++) bubble(P.x + rnd(-8, 8), P.y); tone(360, .16, 'triangle', .07, 680); }
    }
    for (const v of vents) if (P.x > v.x && P.x < v.x + v.w && P.y > v.y0 && P.y <= v.y1 && !P.dive) { P.vy = Math.max(P.vy - 3900 * dt, -470); P.jumps = 1; P.ground = false; }
  }
  const was = P.ground, fall = P.vy, r = moveBody(P, dt, P.drop <= 0); P.ground = r.g;
  if (r.g) { P.jumps = 1; if (!was && fall > 260) { P.land = .12; for (let k = 0; k < 3; k++) bubble(P.x + rnd(-10, 10), P.y - 2, 2, .7); }
    if (P.dive) { P.dive = false; slam(P.x, P.y, 30, 1); } }
  if (P.y < 60) { P.y = 60; P.vy = Math.max(0, P.vy); }
  P.run += Math.abs(P.vx) * dt / 19;

  // 사격: 작은 총은 누르고 있으면 연사, 긴 소총은 누르고 있으면 충전
  if (G.evo.e) {
    if (take('shoot') && P.gunCd <= 0) { fire(false); P.gunCd = GUN[1].cd; }
    if (held.shoot) { const b = P.charge; P.charge = Math.min(1, P.charge + dt / CHARGE.time * (P.awake > 0 ? AWAKE.charge : 1)); if (b < 1 && P.charge >= 1) { ring(P.x, P.y - 24, 26, '#8ff0dc'); tone(880, .12, 'sine', .07, 1320); } }
    else { if (P.charge >= 1) { if (P.en >= CHARGE.cost) fire(true); else toast('에너지가 부족합니다', 1.2); } P.charge = 0; }
  } else if ((held.shoot || take('shoot')) && P.gunCd <= 0) { edge.shoot = 0; fire(false); P.gunCd = GUN[0].cd; }
  P.raise += ((P.armT > 0 || P.charge > .12 || (i.y && P.aim % Math.PI) ? 1 : 0) - P.raise) * Math.min(1, dt * 22);
}
// 각성: 잠시 강해지고, 세 번째마다 고른 방향의 스탯이 영구히 1 오른다
function awaken() {
  if (P.awake > 0) return; const cost = maxEn() * AWAKE.cost;
  if (P.en < cost) { toast('각성에는 에너지 한 칸이 필요합니다', 1.4); return tone(140, .12, 'square', .04); }
  P.en -= cost; P.awake = AWAKE.time; G.awkN++; if (G.step === 2) G.step = 3;
  ring(P.x, P.y - 26, 80, '#ff8a66', .5, 8); burst(P.x, P.y - 26, '#fff1c9', 18, 260, 3.5); shake(5); tone(330, .4, 'triangle', .1, 990); hiss(.3, .1, 3000);
  if (G.awkN >= AWAKE.need) { G.awkN = 0; const b = BRANCH.find(b => b.k === G.focus); if (G.stat[b.k] < FINAL) { toast(`각성 ${AWAKE.need}번 달성: ${b.name} 스탯이 영구히 1 올랐습니다`, 3.2); addStat(b.k, 1); } }
}
function addStat(k, n) { G.stat[k] = Math.min(FINAL, G.stat[k] + n); if (G.stat[k] >= MID && !G.evo[k]) { G.mode = 'evolve'; G.evoT = 0; G.evoK = k; P.vx = P.vy = 0; P.skill = P.dash = P.charge = 0; tone(120, .75, 'sawtooth', .06, 700); } }
function install(chip, j) {
  const old = G.slots[j]; G.slots[j] = chip.k; items.splice(items.indexOf(chip), 1); G.near = null;
  if (old) items.push({ type: 'chip', k: old, x: P.x, y: P.y - 20, vx: -P.face * 90, vy: -220, life: 25 });
  toast(`공격 흡수: ${ABIL[chip.k].name}. ${touch ? '흡수 버튼으로' : 'UI'[j] + ' 키로'} 사용하세요`);
  ring(P.x, P.y - 24, 50, ABIL[chip.k].col, .45); burst(P.x, P.y - 24, ABIL[chip.k].col, 14); tone(440, .12, 'triangle', .08, 880); setTimeout(() => tone(880, .2, 'triangle', .08, 1320), 90);
  if (G.step === 0) G.step = 1;
}

/* ───────── 적 ───────── */
const FOE = { crab: { hp: 44, w: 58, h: 36, k: 'quake' }, jelly: { hp: 30, w: 40, h: 44, k: 'shock' }, urchin: { hp: 34, w: 38, h: 34, k: 'spine' }, angler: { hp: 34, w: 48, h: 32, k: 'orb' } };
function makeFoe([kind, x, y]) { const d = FOE[kind]; return { kind, hx: x, hy: y, x, y, w: d.w, h: d.h, hp: d.hp, max: d.hp, k: d.k, vx: 0, vy: 0, face: -1, st: 'idle', t: rnd(0, 1), cd: rnd(.4, 1.2), ph: rnd(0, 9), flash: 0, stun: 0, dead: 0 }; }
function hurtFoe(f, d, dir) {
  f.hp -= d * atk(); f.flash = .06; f.seen = 1; if (f.kind !== 'urchin') f.push = Math.sign(dir || 1) * 90; burst(f.x, f.y - f.h / 2, '#fff', 4, 130, 2.5); tone(300, .06, 'square', .03, 150);
  if (f.hp > 0) return;
  f.dead = 11; const y = f.y - f.h / 2; burst(f.x, y, ABIL[f.k].col, 20, 240, 4); ring(f.x, y, 54, ABIL[f.k].col, .4); shake(5); G.stop = .05; hiss(.3, .14, 900); tone(180, .3, 'square', .06, 40);
  for (let i = 0; i < CORES; i++) items.push({ type: 'core', x: f.x, y, vx: rnd(-90, 90), vy: rnd(-300, -220), life: 40 });
  if (!G.slots.includes(f.k) && !items.some(o => o.k === f.k)) items.push({ type: 'chip', k: f.k, x: f.x, y, vx: rnd(-30, 30), vy: -200, life: 25 });
  if (Math.random() < .4) items.push({ type: 'heal', x: f.x, y, vx: rnd(-90, 90), vy: -220, life: 20 });
}
function updateFoe(f, dt) {
  if (f.dead) { f.dead -= dt; if (f.dead <= 0) { if (Math.hypot(P.x - f.hx, P.y - f.hy) < 260) f.dead = 1; else Object.assign(f, makeFoe([f.kind, f.hx, f.hy])); } return; }
  f.ph += dt; f.flash -= dt; if (f.push) { f.x = clamp(f.x + f.push * dt, 30, W - 30); f.push *= Math.pow(.002, dt); if (Math.abs(f.push) < 4) f.push = 0; }
  if (f.stun > 0) { f.stun -= dt; f.st = 'idle'; f.cd = Math.max(f.cd, .5); if (Math.random() < dt * 14) burst(f.x + rnd(-16, 16), f.y - rnd(0, f.h), ABIL.shock.col, 1, 60, 2); return; }
  const dx = P.x - f.x, dy = P.y - 23 - (f.y - f.h / 2), dist = Math.hypot(dx, dy), awake = !P.dead; f.t += dt; f.cd -= dt;
  const tell = t => { f.st = 'tell'; f.t = 0; f.tellT = t; }, done = cd => { f.st = 'idle'; f.t = 0; f.cd = cd; };
  if (f.kind === 'crab') {
    if (f.st === 'idle') { const chase = awake && Math.abs(dx) < 260 && Math.abs(dy) < 110; if (chase) f.face = Math.sign(dx) || 1; else if (Math.abs(f.x - f.hx) > 90) f.face = Math.sign(f.hx - f.x);
      const nx = f.x + f.face * 46 * dt; if (Math.abs(nx - f.hx) < 150 && floorAt(nx + f.face * 26, f.y) && !inSolid(nx + f.face * 30, f.y - 10)) f.x = nx; else if (!chase) f.face *= -1;
      if (chase && Math.abs(dx) < 220 && f.cd <= 0) tell(.7); }
    else if (f.t > f.tellT) { slam(f.x, f.y, 14, 0); done(1.7); }
  } else if (f.kind === 'jelly') {
    if (f.st === 'idle') { const c = awake && dist < 330, tx = c ? P.x : f.hx, ty = c ? P.y - 10 : f.hy, l = Math.hypot(tx - f.x, ty - f.y) || 1, v = l < 20 ? 0 : 52 * (1 + Math.sin(f.ph * 4) * .6);
      f.x += (tx - f.x) / l * v * dt; f.y += (ty - f.y) / l * v * dt; f.y = Math.min(f.y, groundBelow(f.x, f.y - 60) - 22); if (awake && dist < 100 && f.cd <= 0) tell(.8); }
    else if (f.t > f.tellT) { discharge(f.x, f.y - 22, 105, 14, 0); done(1.8); }
  } else if (f.kind === 'urchin') {
    if (awake && dist < 400) f.face = Math.sign(dx) || 1;
    if (f.st === 'idle') { if (awake && dist < 380 && f.cd <= 0) tell(.65); }
    else if (f.t > f.tellT) { const a = Math.atan2(dy, dx); for (let j = -2; j <= 2; j++) spine(f.x, f.y - 17, a + j * .24, 290, 10, 0); tone(700, .14, 'triangle', .06, 240); done(2.1); }
  } else {
    if (awake && dist < 440) { f.face = Math.sign(dx) || 1; const tx = P.x - f.face * 200, ty = P.y - 90; f.x += clamp(tx - f.x, -70, 70) * dt; f.y += clamp(ty - f.y, -60, 60) * dt; }
    else { f.x += clamp(f.hx - f.x, -40, 40) * dt; f.y += clamp(f.hy - f.y, -40, 40) * dt; }
    f.x = clamp(f.x, 40, W - 40); f.y = Math.min(f.y + Math.sin(f.ph * 2) * 8 * dt, groundBelow(f.x, f.y - 60) - 20);
    if (f.st === 'idle') { if (awake && dist < 400 && f.cd <= 0) tell(.7); }
    else if (f.t > f.tellT) { const a = Math.atan2(dy, dx); orb(f.x + f.face * 26, f.y - 38, a - .5, 11, 0); orb(f.x + f.face * 26, f.y - 38, a + .5, 11, 0); tone(420, .3, 'sine', .07, 760); done(2.8); }
  }
  if (awake && Math.abs(dx) < f.w / 2 + 6 && Math.abs(dy) < f.h / 2 + 16) hurtMe(8, f.x);
}

/* ───────── 투사체, 아이템 ───────── */
function updateShots(dt) {
  for (const s of shots) {
    s.life -= dt;
    if (s.kind === 'orb') { let tg = null; if (s.mine) { let b = 420; for (const f of foes) { const d = Math.hypot(f.x - s.x, f.y - f.h / 2 - s.y); if (!f.dead && d < b) { b = d; tg = { x: f.x, y: f.y - f.h / 2 }; } } } else if (!P.dead) tg = { x: P.x, y: P.y - 24 };
      if (tg) { const a = Math.atan2(s.vy, s.vx), w = Math.atan2(tg.y - s.y, tg.x - s.x), d = Math.atan2(Math.sin(w - a), Math.cos(w - a)), n = a + clamp(d, -(s.mine ? 7 : 1.7) * dt, (s.mine ? 7 : 1.7) * dt), v = s.mine ? 340 : 175; s.vx = Math.cos(n) * v; s.vy = Math.sin(n) * v; } }
    s.x += s.vx * dt; s.y += s.vy * dt;
    if (s.kind === 'quake') { if (!floorAt(s.x, s.y) || inSolid(s.x + Math.sign(s.vx) * 8, s.y - 6)) s.life = 0; if (Math.random() < dt * 30) burst(s.x, s.y - 4, '#f0e2c0', 1, 90, 3); }
    else if (inSolid(s.x, s.y)) { s.life = 0; burst(s.x, s.y, '#f0e2c0', 3, 90, 2); }
    if (s.life <= 0) continue;
    const cy = s.kind === 'quake' ? s.y - 14 : s.y;
    if (s.mine) { for (const f of foes) if (!f.dead && !(s.hit && s.hit.has(f)) && Math.abs(f.x - s.x) < f.w / 2 + s.r && Math.abs(f.y - f.h / 2 - cy) < f.h / 2 + s.r) { hurtFoe(f, s.dmg, s.vx); if (s.pierce) s.hit.add(f); else { s.life = 0; break; } } }
    else if (Math.abs(P.x - s.x) < 9 + s.r * .7 && Math.abs(P.y - 23 - cy) < 21 + s.r * .7 && P.inv <= 0 && !P.dead) { hurtMe(s.dmg, s.x - s.vx); if (!s.pierce) s.life = 0; }
  }
  shots = shots.filter(s => s.life > 0);
}
function updateItems(dt) {
  for (const o of items) {
    o.life -= dt; const dx = P.x - o.x, dy = P.y - 24 - o.y, d = Math.hypot(dx, dy);
    if (o.type !== 'chip' && !P.dead && d < 120 && o.life < 39.4) { o.vx = dx / d * 340; o.vy = dy / d * 340; o.x += o.vx * dt; o.y += o.vy * dt; }
    else { o.vy += 900 * dt; o.vx *= Math.pow(.2, dt); const b = { x: o.x, y: o.y + 9, w: 12, h: 18, vx: o.vx, vy: o.vy }; moveBody(b, dt, true); o.x = b.x; o.y = b.y - 9; o.vx = b.vx; o.vy = b.vy; }
    if (o.type !== 'chip' && !P.dead && d < 22) { o.life = 0;
      if (o.type === 'core') { G.cores++; tone(660, .1, 'triangle', .07, 990); burst(o.x, o.y, '#f0512d', 6); if (G.step < 2 && G.cores >= 4) G.step = 2; }
      else { P.hp = Math.min(100, P.hp + 20); tone(520, .16, 'sine', .08, 780); burst(o.x, o.y, '#8ff0dc', 8); } }
  }
  items = items.filter(o => o.life > 0);
}
function updateFx(dt) {
  for (const p of parts) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; if (p.col) { p.vx *= Math.pow(.05, dt); p.vy *= Math.pow(.05, dt); } else p.x += Math.sin(p.t * 6 + p.y * .05) * 10 * dt; }
  parts = parts.filter(p => p.t < p.life); for (const r of rings) r.t += dt; rings = rings.filter(r => r.t < r.life);
  for (const v of vents) if (Math.random() < dt * 26) parts.push({ x: rnd(v.x + 4, v.x + v.w - 4), y: v.y1 - 4, vx: 0, vy: rnd(-330, -220), r: rnd(1.5, 5), col: null, t: 0, life: rnd(1, 1.7) });
  if (Math.random() < dt * 5) bubble(cam.x + rnd(0, cam.vw), cam.y + cam.vh * rnd(.5, 1), rnd(1, 3), 3);
}
function tick(dt) {
  G.t += dt; for (const k in edge) if (edge[k] > 0) edge[k] -= dt;
  G.shake *= Math.pow(.002, dt); if (G.mode === 'menu') return;
  updateFx(dt);
  if (G.mode === 'evolve') { const b = G.evoT; G.evoT += dt; if (b < .75 && G.evoT >= .75) { G.evo[G.evoK] = 1; P.en = maxEn(); ring(P.x, P.y - 24, 130, '#fff', .6, 9); ring(P.x, P.y - 24, 90, '#f0512d', .5, 6); burst(P.x, P.y - 24, '#ffd9b0', 34, 330, 4); shake(9); tone(300, .6, 'triangle', .12, 1200); hiss(.5, .14, 3000); }
    if (G.evoT > 1.5) { G.mode = 'play'; P.inv = 1; toast({ e: '총이 긴 소총으로 변했습니다. 사격을 길게 눌러 충전하세요', a: '공명 참격을 얻었습니다. ' + (touch ? '스킬 버튼으로' : 'K 키로') + ' 사용하세요', d: '두 번째 흡수 슬롯이 열렸습니다' }[G.evoK], 3.6); if (Object.values(G.evo).every(Boolean)) G.step = 5; else G.step = Math.max(G.step, 4); } return; }
  if (G.mode !== 'play') return;
  if (G.stop > 0) { G.stop -= dt; return; }
  updatePlayer(dt); for (const f of foes) updateFoe(f, dt); updateShots(dt); updateItems(dt);
}

/* ───────── 도트 도구 ─────────
   모든 그림은 저해상도 캔버스(1도트 = 1월드 단위)에 정수 좌표로 그리고, 화면에는 정수 배율로만 확대합니다. */
const cv = $('cv'), C = cv.getContext('2d'), low = document.createElement('canvas'), L = low.getContext('2d'); let K = 2;
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const rgb = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const u32 = h => { const [r, g, b] = rgb(h); return (255 << 24 | b << 16 | g << 8 | r) >>> 0; };
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + .5) / 16), bay = (x, y) => BAYER[(y & 3) * 4 + (x & 3)];
const R = Math.round, soft = v => { const f = Math.floor(v), q = v - f; return f + clamp((q - .5) * 2.4 + .5, 0, .999); };
// 도트 도형: 가로줄 단위로 채운다
function pxPoly(c, pts, col) { c.fillStyle = col; let a = 1e9, b = -1e9; for (const p of pts) { a = Math.min(a, p[1]); b = Math.max(b, p[1]); }
  for (let y = R(a); y < R(b); y++) { const xs = []; for (let i = 0, n = pts.length; i < n; i++) { const p = pts[i], q = pts[(i + 1) % n]; if ((p[1] <= y + .5) !== (q[1] <= y + .5)) xs.push(p[0] + (y + .5 - p[1]) / (q[1] - p[1]) * (q[0] - p[0])); } xs.sort((m, n) => m - n); for (let i = 0; i + 1 < xs.length; i += 2) { const x = R(xs[i]), w = Math.max(1, R(xs[i + 1]) - x); c.fillRect(x, y, w, 1); } } }
function pxLine(c, x0, y0, x1, y1, w, col) { c.fillStyle = col; const n = Math.max(1, Math.abs(R(x1) - R(x0)), Math.abs(R(y1) - R(y0))); for (let i = 0; i <= n; i++) c.fillRect(R(lerp(x0, x1, i / n)), R(lerp(y0, y1, i / n)), w, w); }
function pxRing(c, x, y, r, w, col) { c.fillStyle = col; x = R(x); y = R(y); r = R(r); const n = Math.max(0, r - Math.max(1, R(w))); for (let d = -r; d <= r; d++) { const o = R(Math.sqrt(r * r - d * d)), i = Math.abs(d) < n ? R(Math.sqrt(n * n - d * d)) : 0; if (i) { c.fillRect(x - o, y + d, o - i, 1); c.fillRect(x + i, y + d, o - i, 1); } else c.fillRect(x - o, y + d, o * 2, 1); } }
function pxDisc(c, x, y, rx, ry, col) { c.fillStyle = col; x = R(x); y = R(y); for (let d = -R(ry); d < R(ry); d++) { const o = R(rx * Math.sqrt(Math.max(0, 1 - Math.pow((d + .5) / ry, 2)))); if (o) c.fillRect(x - o, y + d, o * 2, 1); } }
// 빛 번짐: 디더로 끊은 네 단계
const glowC = {}; let bk = null;
function glow(c, x, y, r, col, a = 1) {
  if (bk) { const m = c.getTransform(); bk.glows.push({ x: m.e / SS + (m.a * x + m.c * y) / SS - bk.ox, y: m.f / SS + (m.b * x + m.d * y) / SS - bk.oy, r, col, a }); return; }
  r = Math.max(4, R(r / 3) * 3); const id = col + r; let g = glowC[id];
  if (!g) { g = glowC[id] = mk(r * 2, r * 2); const q = g.getContext('2d'), im = q.createImageData(r * 2, r * 2), [R0, G0, B0] = rgb(col); for (let j = 0; j < r * 2; j++) for (let i = 0; i < r * 2; i++) { const d = 1 - Math.hypot(i + .5 - r, j + .5 - r) / r, l = d <= 0 ? 0 : Math.min(4, Math.floor(d * 4.4 + bay(i, j) * .9)); const o = (j * r * 2 + i) * 4; im.data[o] = R0; im.data[o + 1] = G0; im.data[o + 2] = B0; im.data[o + 3] = l * 34; } q.putImageData(im, 0, 0); }
  const o = c.globalAlpha; c.globalAlpha = o * R(clamp(a, 0, 1) * 5) / 5; c.drawImage(g, R(x) - r, R(y) - r); c.globalAlpha = o;
}
/* 스프라이트 굽기: 모형을 4배로 그린 뒤 칸마다 가장 많은 색을 골라 제한 팔레트 도트로 만들고 외곽선을 두른다 */
const SS = 4, big = mk(16, 16), B = big.getContext('2d', { willReadFrequently: true }), cache = new Map();
const PALS = {};
function pal(name, cols, strong = [], bare = []) { return PALS[name] = { bare: cols.map(k => bare.includes(k)), c: cols.map(rgb), u: cols.map(u32), w: cols.map(k => strong.includes(k) ? 1.45 : 1), lut: new Uint8Array(32768).fill(255) }; }
function near(p, r, g, b) { const k = (r >> 3) << 10 | (g >> 3) << 5 | b >> 3; let v = p.lut[k]; if (v === 255) { let m = 1e9; for (let i = 0; i < p.c.length; i++) { const q = p.c[i], d = (q[0] - r) ** 2 * .3 + (q[1] - g) ** 2 * .59 + (q[2] - b) ** 2 * .2; if (d < m) { m = d; v = i; } } p.lut[k] = v; } return v; }
function bake(key, w, h, ox, oy, p, fn, line = '#142630') {
  let s = cache.get(key); if (s) return s; if (cache.size > 900) cache.clear();
  if (big.width < w * SS || big.height < h * SS) { big.width = Math.max(big.width, w * SS); big.height = Math.max(big.height, h * SS); }
  B.setTransform(1, 0, 0, 1, 0, 0); B.globalAlpha = 1; B.clearRect(0, 0, w * SS, h * SS); B.setTransform(SS, 0, 0, SS, ox * SS, oy * SS); B.lineCap = B.lineJoin = 'round';
  s = { cv: mk(w, h), ox, oy, glows: [], marks: [] }; bk = s; B.save(); fn(B); B.restore(); bk = null;
  const src = B.getImageData(0, 0, w * SS, h * SS).data, id = new Int16Array(w * h).fill(-1), n = p.c.length, cnt = new Float32Array(n), W4 = w * SS;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { cnt.fill(0); let t = 0; for (let j = 0; j < SS; j++) for (let i = 0; i < SS; i++) { const o = ((y * SS + j) * W4 + x * SS + i) * 4; if (src[o + 3] < 110) t++; else { const v = near(p, src[o], src[o + 1], src[o + 2]); cnt[v] += p.w[v]; } } if (t > 9) continue; let m = 0, b = 0; for (let i = 0; i < n; i++) if (cnt[i] > m) { m = cnt[i]; b = i; } id[y * w + x] = b; }
  // 홀로 떨어진 점 정리
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const o = y * w + x, v = id[o]; if (v < 0 || p.w[v] > 1) continue; let same = 0; const c = {}; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (i || j) { const q = id[o + j * w + i]; if (q === v) same++; else c[q] = (c[q] || 0) + 1; } if (!same) id[o] = +Object.keys(c).sort((a, b) => c[b] - c[a])[0]; }
  const g = s.cv.getContext('2d'), im = g.createImageData(w, h), out = new Uint32Array(im.data.buffer), ln = line ? u32(line) : 0, ed = o => id[o] >= 0 && !p.bare[id[o]];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = y * w + x; if (id[o] >= 0) out[o] = p.u[id[o]]; else if (ln && ((x && ed(o - 1)) || (x < w - 1 && ed(o + 1)) || (y && ed(o - w)) || (y < h - 1 && ed(o + w)))) out[o] = ln; }
  for (const k of s.marks) { const rows = DOT[k.name], x0 = k.x - (rows[0].length >> 1), y0 = k.y - (rows.length >> 1), on = k.on.map(q => q ? u32(q) : 0); rows.forEach((q, j) => { for (let i = 0; i < q.length; i++) { const o = (y0 + j) * w + x0 + i; if (q[i] !== '.' && x0 + i >= 0 && x0 + i < w && y0 + j >= 0 && y0 + j < h && on.includes(out[o])) out[o] = u32((q[i] === 'c' || q[i] === 'm') && k.col ? k.col : DC[q[i]]); } }); }
  g.putImageData(im, 0, 0); cache.set(key, s); return s;
}
function white(s) { if (!s.wh) { s.wh = mk(s.cv.width, s.cv.height); const g = s.wh.getContext('2d'); g.drawImage(s.cv, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = '#ffffff'; g.fillRect(0, 0, s.wh.width, s.wh.height); } return s.wh; }
function blit(c, s, x, y, flip, flash) { c.save(); c.translate(R(x), R(y)); if (flip) c.scale(-1, 1); for (const g of s.glows) glow(c, g.x, g.y, g.r, g.col, g.a); c.drawImage(flash ? white(s) : s.cv, -s.ox, -s.oy); c.restore(); }
// 모형을 그릴 때 쓰는 벡터 도형
const box = (c, x, y, w, h, r, col) => { c.fillStyle = col; c.beginPath(); c.roundRect(x, y, w, h, r); c.fill(); };
const disc = (c, x, y, r, col) => { c.fillStyle = col; c.beginPath(); c.arc(x, y, Math.max(0, r), 0, TAU); c.fill(); };
const line = (c, pts, w, col) => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.stroke(); };
const poly = (c, pts, col) => { c.fillStyle = col; c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.closePath(); c.fill(); };
function joint(x1, y1, x2, y2, l, bend) { const dx = x2 - x1, dy = y2 - y1, d = Math.min(Math.hypot(dx, dy), l * 2 - .1) || .1, h = Math.sqrt(l * l - d * d / 4), n = Math.hypot(dx, dy) || 1; return [x1 + dx / n * d / 2 + dy / n * h * bend, y1 + dy / n * d / 2 - dx / n * h * bend]; }
// 작은 디테일은 자동으로 줄이지 않고 한 칸씩 직접 찍는다. on: 이 색 위에만 찍는다 (가려진 곳은 건너뜀)
const DOT = {
  face: ['.lllll........', 'llllllll.lllll', 'l.eeel...eeel.', '..ekwm...mkm..', '..mkmm...lll..', '...mm.........', '..............', '........t.....', '..q..q...q..q.', '.qqqqqlllqqqq.', '..............'],
  blink: ['..............', '..............', 'l.....l..l...l', '.lllll....lll.', '..............', '..............', '..............', '........t.....', '..q..q...q..q.', '.qqqqqlllqqqq.', '..............'],
  stitch: ['k.k....', '.k.....', 'k.k.k.k', '.....k.', '....k.k'],
  tri: ['...k...', '..kmk..', '..kmk..', '.kmwmk.', '.kmmmk.', 'kmmmmmk', 'kkkkkkk'],
  plus: ['.i.', 'iii', '.i.'], cat: ['i...i', 'ii.ii', 'iiiii', 'i.i.i', 'iiiii', '.iii.'],
  catBig: ['i.........i', 'ii.......ii', 'i.iiiiiii.i', 'i..i...i..i', 'i..i...i..i', 'i..i...i..i', 'i.........i', '.i.......i.', '..iiiiiii..'],
  slot: ['..kkk..', '..kck..', 'kkkckkk', 'kccwcck', 'kkkckkk', '..kck..', '..kkk..'], slot0: ['...c...', '...c...', '.......', 'cc...cc', '.......', '...c...', '...c...'] };
const DC = { h: '#e6d8fa', v: '#a992d4', k: '#142630', m: '#8ff0dc', w: '#ffffff', s: '#ffe9d6', p: '#ffab98', l: '#2b1b3d', L: '#2b1b3d', e: '#4a3560', q: '#a86a7a', t: '#e9b8a0', i: '#fff4df' };
const mark = (c, name, x, y, on, col) => { if (!bk) return; const m = c.getTransform(); bk.marks.push({ name, on, col, x: R(m.e / SS + (m.a * x + m.c * y) / SS), y: R(m.f / SS + (m.b * x + m.d * y) / SS) }); };
// 손으로 찍은 아이콘
const BM = {
  awake: 'X...........X|XX.........XX|XXX.......XXX|XXXXXXXXXXXXX|XXXXXXXXXXXXX|XXX.XXXXX.XXX|XXX.XXXXX.XXX|XXX.XXXXX.XXX|XXXXXXXXXXXXX|.XXXXXXXXXXX.|..XXXXXXXXX..|....XXXXX....',
  shock: '.....XXXX|....XXXX.|...XXXX..|..XXXX...|.XXXXXXX.|....XXX..|...XXX...|..XXX....|..XX.....|.XX......|.X.......',
  quake: '......XX......|......XX......|...X..XX..X...|...XXXXXXXX...|....XXXXXX....|.....XXXX.....|......XX......|..............|X..XX....XX..X|XXXXXX..XXXXXX|XXXXXXXXXXXXXX',
  spine: '........XX...|.......XXX...|.XX..XXX.....|..XXXX.......|..XXXXXXXXXXX|..XXXXXXXXXXX|..XXXX.......|.XX..XXX.....|.......XXX...|........XX...',
  orb: '.........XX..|........XXXX.|..XX...XXXXXX|.XX.....XXXX.|XX.......XX..|XX...........|XX....XX.....|.XXXXXXXX....|..XXXXXX.....|......XX.....',
  skill: '...........XX|..........XXX|.........XXX.|........XXX..|.......XXX...|......XXX....|.XX..XXX.....|..XXXXX......|...XXX.......|..XXXX.......|.XX..XX......|XX...........',
  dash: '......XX.....|XXXX..XXX....|.......XXX...|.XXXXX..XXX..|.........XXX.|.XXXXX..XXX..|.......XXX...|XXXX..XXX....|......XX.....',
  shoot0: 'XXXXXXXXXXXX.|XXXXXXXXXXXXX|XXXXXXXXXXXX.|XXXXX..X.....|XXXXX..X.....|XXXXXXX......|XXXX.........|XXXX.........|XXXX.........',
  shoot1: '...........X.X..|XXXXXX.X.X.X.X..|XXXXXX.X.X.X.XXX|XXXXXX.X.X.X.X..|XXXXXX.X.X.X.X..|..XXX...........|..XX............|..XX............',
  jump: '......X......|.....XXX.....|....XXXXX....|...XXX.XXX...|..XXX...XXX..|......X......|.....XXX.....|....XXXXX....|...XXX.XXX...|..XXX...XXX..',
  lock: '..XXXXX..|.XX...XX.|.XX...XX.|.XX...XX.|XXXXXXXXX|XXXXXXXXX|XXXX.XXXX|XXXX.XXXX|XXXXXXXXX|XXXXXXXXX',
  empty: 'XXX..XXX..XXX|X...........X|X...........X|.............|.............|X...........X|X...........X|X...........X|.............|.............|X...........X|X...........X|XXX..XXX..XXX' };
const mix = (a, b, t) => { const p = rgb(a), q = rgb(b); return '#' + p.map((v, i) => R(lerp(v, q[i], t)).toString(16).padStart(2, '0')).join(''); };
function stamp(c, name, x, y, col, dark = mix(col, '#1c3a4a', .38)) { const rows = BM[name].split('|'), h = rows.length, w = rows[0].length; x = R(x - w / 2); y = R(y - h / 2); rows.forEach((r, j) => { for (let i = 0; i < w; i++) if (r[i] === 'X') { const under = j === h - 1 || rows[j + 1][i] !== 'X'; c.fillStyle = under ? dark : col; c.fillRect(x + i, y + j, 1, 1); } }); }

/* ───────── 주인공: 원본 스케치의 단발, 이마 바늘땀, 삼각형, 큰 후드, 가는 다리 ───────── */
const IV = '#fff4df', RD = '#f0512d', RD2 = '#bd3719', RD3 = '#ff7f5a', DK = '#1c2c38', DK2 = '#4c6877', MT = '#8ff0dc', HR = '#e6d8fa', HR2 = '#a992d4', HR3 = '#f8f1ff', SK = '#fdeee4', SK2 = '#ecc9c0', SK3 = '#c9949a', HR4 = '#7560a8', RD4 = '#7d2222', LG = '#2a4050', DK3 = '#31485a', GN = '#233a5e', GL = '#7f9fc4', HO = '#c4fff2';
const taper = (c, x1, y1, w1, x2, y2, w2, col) => { const a = Math.atan2(y2 - y1, x2 - x1) + Math.PI / 2, u = Math.cos(a) / 2, v = Math.sin(a) / 2; poly(c, [[x1 + u * w1, y1 + v * w1], [x2 + u * w2, y2 + v * w2], [x2 - u * w2, y2 - v * w2], [x1 - u * w1, y1 - v * w1]], col); };
// 에너지 중간 각성: 조각난 긴 소총. 충전하면 조각 사이가 벌어진다
function rifle(c, q) {
  const g = 2 + q * 1.8, sl = (x, w, t, b, k) => { poly(c, [[x + k, -t], [x + w + k, -t], [x + w - k, b], [x - k, b]], GN); poly(c, [[x + k, -t], [x + w + k, -t], [x + w + k * .5, -t + 2.2], [x + k * .5, -t + 2.2]], GL); };
  if (q > .1) line(c, [[4, -1.5], [58 + q * 16, -1.5]], 1 + q * 1.4, HO); if (q > .1) glow(c, 32, -2, 28, MT, q * .6);
  poly(c, [[-4, -5], [12, -6], [10, 5], [6, 5], [5, 1], [-4, 1]], GN); poly(c, [[-4, -5], [12, -6], [11.6, -3.6], [-4, -2.8]], GL);
  let x = 13 + g; for (let i = 0; i < 2; i++) { sl(x, 2.4, 5.4, 4 - i, .8); x += 2.4 + g; }
  poly(c, [[x + 1, -6], [x + 13, -6], [x + 12, -3], [x + 6, -2.6], [x + 4, .6], [x + 2, .8], [x + 1, 4], [x - 2, 4]], GN); poly(c, [[x + 1, -6], [x + 13, -6], [x + 12.4, -4], [x + .4, -4]], GL); x += 13 + g;
  for (let i = 0; i < 2; i++) { sl(x, 2.4, 8 - i, 2.4, 2); x += 2.4 + g; }
  box(c, x, -4, 12, 2.2, 0, GN); box(c, x, -4, 12, 1, 0, GL); x += 13;
  if (q > .15) { const e = x + 5; disc(c, e, -2.6, 2 + q * 6, MT); disc(c, e, -2.6, 1 + q * 3.6, '#ffffff'); glow(c, e, -2.6, 12 + q * 16, MT, .8); // 조준 홀로그램
    c.fillStyle = HO; c.fillRect(20, -23, 2, 13); c.fillRect(25, -10 - q * 10, 2, q * 10); c.fillRect(8, -17, 8, 1.2); c.fillRect(30, -19, 4, 1.2); c.fillRect(30, -14, 4, 1.2); }
}
function pistol(c) { poly(c, [[-1, -3.6], [12, -2.8], [17, -.6], [9, 1.2], [4, 1.4], [3, 6], [-1, 5.4]], DK); poly(c, [[-1, -3.6], [12, -2.8], [10, -1.4], [-1, -1.6]], DK2); box(c, 10, -1.6, 4, 1.6, .8, MT); }
/* 머리카락: 가닥 끝이 뾰족한 넓은 단발 */
const path = (c, col, f) => { c.fillStyle = col; c.beginPath(); f(c); c.closePath(); c.fill(); };
function hairBack(c, s) {
  path(c, HR4, c => { c.moveTo(-10, -62); c.bezierCurveTo(-9, -73, 14, -74, 14, -60); c.quadraticCurveTo(14, -53, 13, -47); c.lineTo(10, -50); c.lineTo(0, -46); c.lineTo(-4 + s, -43); c.lineTo(-6 + s, -46.5); c.lineTo(-11 + s * 1.4, -42); c.lineTo(-11 + s, -47); c.lineTo(-16 + s * 1.8, -44.5); c.quadraticCurveTo(-11, -52, -10, -62); });
  path(c, HR2, c => { c.moveTo(-10, -62); c.bezierCurveTo(-9, -72, 0, -72, 2, -70); c.lineTo(-2, -48); c.lineTo(-6 + s, -48); c.lineTo(-10.5 + s * 1.4, -44); c.lineTo(-10.6 + s, -48.5); c.lineTo(-14 + s * 1.6, -46.5); c.quadraticCurveTo(-10.6, -54, -10, -62); });
}
function hairFront(c, s) {
  // 정수리와 뒷머리 겉면
  path(c, HR, c => { c.moveTo(-10, -60); c.bezierCurveTo(-10.6, -73.6, 13.6, -75, 14, -61); c.lineTo(14.2, -54); c.lineTo(12.4, -49.5); c.lineTo(11.8, -59); c.lineTo(9.4, -61.4); c.lineTo(8.2, -58.4); c.lineTo(5.6, -63); c.lineTo(3, -58.2); c.lineTo(.6, -61.4); c.lineTo(-1.4, -57); c.lineTo(-1.2, -50); c.lineTo(-2.8 + s * .5, -43.6); c.lineTo(-5, -49); c.lineTo(-7 + s * .8, -46); c.lineTo(-8, -50.5); c.lineTo(-11.4 + s, -48); c.quadraticCurveTo(-9.4, -53, -10, -60); });
  c.lineCap = 'butt'; line(c, [[-5.4, -67], [-6.8, -60], [-6, -51]], 1.1, HR2); line(c, [[-1.6, -68], [-3.4, -61], [-3.4, -48]], 1.1, HR2); line(c, [[5, -68], [5.6, -61.4]], 1, HR2);
  c.lineCap = 'round'; line(c, [[-7.4, -64.4], [-4, -65.6]], 1.5, HR3); line(c, [[-1, -66.6], [3.4, -67]], 1.5, HR3);
  path(c, HR, c => { c.moveTo(1, -70); c.quadraticCurveTo(2, -78, -7 + s, -76.6); c.quadraticCurveTo(.4, -75, 4, -70); });
}
const curl = (c, x, y, s) => { for (let i = 0; i < 5; i++) { const q = x + s * (i + 1) * .45, w = 2.5 - i * .32; line(c, [[q - w, y + i * 2.9], [q + w, y + 1.5 + i * 2.9]], 3 - i * .38, i % 2 ? HR2 : HR); } };
const ears = (c, e) => { if (e <= .02) return; for (const [x, b] of [[-5, 1], [7, 0]]) { poly(c, [[x - 4.5, -68], [x - 2.6, -70 - 11 * e], [x + 4.4, -70]], b ? HR2 : HR); poly(c, [[x - 2.2, -69], [x - 1.8, -70 - 7 * e], [x + 2, -70]], RD3); } };
function drawRobot(c, r) {
  c.save(); c.translate(r.x, r.y); c.scale(r.face, 1); if (r.land > 0) c.scale(1 + r.land * .7, 1 - r.land * .7); c.lineCap = c.lineJoin = 'round';
  const a0 = r.face > 0 ? r.aim : Math.PI - r.aim, aim = Math.atan2(Math.sin(a0), Math.cos(a0)), moving = r.ground && Math.abs(r.vx) > 30, bob = moving ? Math.abs(Math.sin(r.run)) * 2.4 - 1 : Math.sin(r.t) * .6, fwd = clamp(r.vx * r.face / 235, -1, 2.4), sway = -fwd * 2.2 + Math.sin(r.t) * .7, up = r.ground ? 0 : clamp(-r.vy / 200, -2, 2);
  const e = Math.max(r.charge > .12 ? Math.min(1, r.charge * 2) : 0, r.awake > 0 ? 1 : 0), H = [HR, HR2, HR3, HR4, SK, SK2, DK, MT];
  // 차징: 등 뒤 삼각 홀로그램과 충전 케이블 꼬리
  if (r.charge > .12) { c.save(); const T = [[-8, -72], [-46 * e, -64], [-24, -14]]; c.beginPath(); T.forEach((p, i) => i ? c.lineTo(...p) : c.moveTo(...p)); c.closePath(); c.strokeStyle = HO; c.lineWidth = 1.5; c.stroke(); c.clip(); c.lineWidth = 1.2; c.beginPath(); for (let i = 0; i < 7; i++) { const x = -56 + i * 9 + r.t / TAU * 9; c.moveTo(x + 16, -74); c.lineTo(x, -8); } c.stroke(); c.restore(); }
  if (e > .02) { const w = Math.sin(r.t) * 2.5, L = e; c.strokeStyle = DK; c.lineWidth = 3.2; c.beginPath(); c.moveTo(-5, -29); c.bezierCurveTo(-13 * L - 5, -10, -30 * L - 4, -13, -29 * L - 3 + w, -27 * L - 16); c.stroke(); c.strokeStyle = r.awake > 0 ? RD3 : MT; c.lineWidth = 1; c.stroke(); c.save(); c.translate(-29 * L - 3 + w, -27 * L - 16); box(c, -3.4, -5, 6.8, 6, 1.4, DK); box(c, -2.4, -8.5, 1.5, 4, .4, HR2); box(c, .9, -8.5, 1.5, 4, .4, HR2); c.restore(); }
  // 흡수 슬롯: 등 뒤에 떠 있는 십자
  const slot = (x, y, k) => { y = R(y + Math.sin(r.t + x)); if (k) glow(c, x, y, 13, ABIL[k].col, .95); mark(c, k ? 'slot' : 'slot0', x, y, [0, '#142630'], k ? ABIL[k].col : '#2c5f6c'); };
  slot(-23, -56, r.slots[0]); if (r.evo.d) slot(-26, -43, r.slots[1]);
  // 길고 가는 다리, 끝이 뾰족한 부츠
  const foot = p => !r.ground ? (p > 0 ? (r.vy < 0 ? [6, -13] : [8, -7]) : (r.vy < 0 ? [-8, -1] : [-7, -4])) : moving ? [Math.cos(r.run + (p > 0 ? 0 : Math.PI)) * 16 - 1, -Math.max(0, -Math.sin(r.run + (p > 0 ? 0 : Math.PI))) * 12] : [p > 0 ? 5 : -5, 0];
  for (const p of [-1, 1]) { const f = foot(p), hx = p * 1.8 - .5, hy = -30 + bob, k = joint(hx, hy, f[0] - 1, f[1] - 3, 14, 1), col = p < 0 ? '#122029' : LG, tilt = moving ? clamp(-f[1] / 12, 0, 1) : r.ground ? 0 : .7;
    taper(c, hx, hy, 5.4, k[0], k[1], 3.2, col); disc(c, k[0], k[1], 1.6, col); taper(c, k[0], k[1], 3.4, f[0] - 1, f[1] - 3, 1.8, col); poly(c, [[f[0] - 2, f[1] - 5], [f[0], f[1] - 5], [f[0] + 4.4 - tilt * 3, f[1] - .4 + tilt * 3], [f[0] + 3.6 - tilt * 3, f[1] + tilt * 3], [f[0] - .4, f[1] - 1.4 + tilt], [f[0] - 1.2, f[1]], [f[0] - 2.2, f[1]]], col);
    if (p > 0) { line(c, [[hx + 1.4, hy + 4], [k[0] + .8, k[1] - 1]], 1, DK2); } }
  c.translate(0, -30 + bob); c.rotate(clamp(fwd, -1, 2.4) * .09); c.translate(0, 30);
  const hem = Math.sin(r.run) * (moving ? 1.6 : .3) - up, bk = sway * 1.2;
  curl(c, -9 + sway * .3, -48, sway); hairBack(c, sway * .7);
  // 재킷 안감과 찢어진 뒷자락
  path(c, RD4, c => { c.moveTo(-3, -46); c.quadraticCurveTo(-8, -36, -11 + bk, -27 + hem); [[-13, -16], [-9.4, -22], [-8, -17], [-5, -23.5], [-2, -21]].forEach(p => c.lineTo(p[0] + bk, p[1] + hem)); c.lineTo(8, -25); c.lineTo(5, -45); });
  // 뒤쪽 팔과 삼각 칼날
  { const sk = r.skill > 0, hx = sk ? 17 : (moving ? 4 - Math.cos(r.run) * 8 : 9), hy = sk ? -40 : -27; taper(c, 4, -43.5, 5, hx, hy, 9, RD2); disc(c, hx + (sk ? 3 : .6), hy + (sk ? 0 : 3), 2.2, SK);
    if (r.evo.a) { c.save(); c.translate(hx + (sk ? 5 : 1), hy + (sk ? 0 : 5)); c.rotate(sk ? 0 : 1.2); const L = sk ? 38 : 16; if (sk) glow(c, L * .5, 0, 30, RD3, .8); poly(c, [[0, -4], [L, 0], [0, 4], [3, 0]], DK); poly(c, [[3, -2.4], [L, 0], [4, 0]], sk ? '#ffffff' : RD3); c.restore(); } }
  // 목, 검은 상의, 반바지
  taper(c, 2.4, -49, 4.4, 1.8, -42, 4.8, SK3); path(c, DK, c => { c.moveTo(-3, -45); c.lineTo(6, -45); c.quadraticCurveTo(8, -40, 5.6, -35); c.lineTo(5.4, -29); c.lineTo(-4.6, -29); c.lineTo(-3.4, -36); }); line(c, [[2.4, -44], [5.6, -41]], 1, DK2);
  path(c, DK3, c => { c.moveTo(-4.6, -33); c.lineTo(5.6, -33); c.lineTo(6.6, -26); c.lineTo(1, -25); c.lineTo(-5, -26); }); line(c, [[-4, -32.6], [5.4, -32.6]], 1.3, IV);
  // 열린 재킷 앞자락
  path(c, RD2, c => { c.moveTo(5.4, -45); c.quadraticCurveTo(8.6, -36, 10.6 - bk * .3, -24 - hem * .5); c.lineTo(7, -23.4 - hem * .5); c.quadraticCurveTo(6.4, -34, 4.4, -44); });
  path(c, RD, c => { c.moveTo(-2, -46.4); c.quadraticCurveTo(-7, -37, -9 + bk * .8, -26 + hem * .8); c.lineTo(-5.4 + bk * .7, -23.6 + hem * .8); c.lineTo(-1 + bk * .3, -24.6 + hem * .5); c.quadraticCurveTo(1, -35, 1.6, -45); }); line(c, [[1.2, -43], [.4, -34], [-1 + bk * .3, -25.4 + hem * .5]], 1.2, IV);
  // 얼굴: 뾰족한 턱, 꿰맨 입 아래는 다른 판
  path(c, SK, c => { c.moveTo(-3, -62); c.lineTo(12.4, -62); c.quadraticCurveTo(13, -55, 11.6, -51.6); c.lineTo(7.4, -45.6); c.lineTo(5.6, -45.6); c.quadraticCurveTo(-1, -48.6, -3, -54); });
  path(c, SK2, c => { c.moveTo(-2, -51); c.lineTo(11.4, -51); c.lineTo(7.4, -45.6); c.lineTo(5.6, -45.6); c.quadraticCurveTo(0, -48, -2, -51); });
  ears(c, e); hairFront(c, sway * .7);
  mark(c, r.blink ? 'blink' : 'face', 6, -55, [SK, SK2], r.awake > 0 ? RD3 : MT); mark(c, 'stitch', 8, -64, H); mark(c, 'tri', 21, -50 + R(Math.sin(r.t)), [0], r.awake > 0 ? RD3 : MT);
  // 날카롭게 벌어진 깃
  poly(c, [[-1.6, -46], [-10.6, -47], [-5.6, -40], [1.4, -41]], RD3); poly(c, [[6, -43.6], [12.6, -45], [8, -38.6]], RD3);
  // 앞쪽 팔: 십자 무늬의 넓은 소매와 총
  const rest = r.evo.e ? .42 : 1.2, ang = lerp(rest + (moving ? Math.sin(r.run) * .16 : 0), aim, r.raise); c.save(); c.translate(-2.4, -41.5); c.rotate(ang); const k = -r.recoil * 4;
  c.save(); c.translate(17 + k, 0); if (r.evo.e) rifle(c, r.charge); else pistol(c); c.restore();
  path(c, RD2, c => { c.moveTo(-2.6, -2.6); c.quadraticCurveTo(7, -4, 16 + k, -4.6); c.lineTo(17.4 + k, 6.6); c.quadraticCurveTo(7, 8.4, -2.6, 3); }); path(c, RD, c => { c.moveTo(-2.6, -2.6); c.quadraticCurveTo(7, -4, 16 + k, -4.6); c.lineTo(17 + k, 3.4); c.quadraticCurveTo(7, 5, -2.6, 2); }); line(c, [[15.8 + k, -4], [17 + k, 6]], 1.4, IV);
  for (let i = 0; i < 3; i++) mark(c, 'plus', 1.6 + i * 4.6, i % 2 ? 1.6 : 0, [RD, RD2]); disc(c, 18.6 + k, -.4, 2.1, SK);
  c.restore(); mark(c, 'cat', -5.4 + bk * .6, -30 + hem * .5, [RD, RD2]); c.restore();
}
function drawBack(c, r) { // 진화 화면의 뒷모습
  c.save(); c.lineCap = c.lineJoin = 'round';
  for (const p of [-1, 1]) { taper(c, p * 3, -28, 5.4, p * 4.4, -15, 3.2, LG); taper(c, p * 4.4, -15, 3.2, p * 5.4, -3, 1.8, LG); poly(c, [[p * 4.4, -4], [p * 6.4, -4], [p * 6.8, 0], [p * 4.6, 0]], LG); }
  for (const p of [-1, 1]) { taper(c, p * 6, -42, 6, p * 13, -26, 10, RD2); disc(c, p * 13.6, -22, 2.4, SK); if (p > 0) for (let i = 0; i < 4; i++) mark(c, 'plus', 7 + i * 2, -39 + i * 4, [RD, RD2]); }
  path(c, RD, c => { c.moveTo(-6, -46); c.quadraticCurveTo(-8, -34, -10, -24); c.lineTo(3, -23); [[5, -15], [7, -21], [9, -17], [10.4, -24]].forEach(p => c.lineTo(...p)); c.quadraticCurveTo(8, -34, 6, -46); }); mark(c, 'catBig', 0, -33, [RD, RD2]); poly(c, [[-4, -47], [-12, -47], [-7, -42]], RD3); poly(c, [[4, -47], [12, -47], [7, -42]], RD3);
  path(c, HR2, c => { c.moveTo(-12, -60); c.bezierCurveTo(-12, -74, 12, -74, 12, -60); c.quadraticCurveTo(12, -52, 15, -45); c.lineTo(10, -47); c.lineTo(8, -43); c.lineTo(4, -46.4); c.lineTo(0, -42.6); c.lineTo(-4, -46.4); c.lineTo(-8, -43); c.lineTo(-10, -47); c.lineTo(-15, -45); c.quadraticCurveTo(-12, -52, -12, -60); });
  path(c, HR, c => { c.moveTo(-11, -60); c.bezierCurveTo(-11, -73, 11, -73, 11, -60); c.quadraticCurveTo(11, -54, 12.6, -48.6); c.lineTo(8.6, -50); c.lineTo(6, -46.6); c.lineTo(3, -50); c.lineTo(-1, -46.4); c.lineTo(-4, -50); c.lineTo(-7.6, -46.8); c.lineTo(-9, -50); c.lineTo(-13, -48.4); c.quadraticCurveTo(-11, -54, -11, -60); });
  line(c, [[0, -69], [-3, -61], [-3.4, -53]], 1.1, HR2); line(c, [[3, -68], [6, -60], [6, -53]], 1.1, HR2); line(c, [[-5, -67], [-8, -60], [-8, -53]], 1.1, HR2); line(c, [[-6, -64.6], [-1, -66], [4, -65.6]], 1.4, HR3); curl(c, 12.5, -47, 0); c.restore();
}
/* 초상화: 원본 일러스트의 얼굴을 크게 찍은 도트 (132×150) */
function drawPortrait(c, awake, blink) {
  c.lineCap = c.lineJoin = 'round'; const E = awake ? RD3 : MT, E2 = awake ? '#ffd0b8' : '#d8fff4', LA = '#2b1b3d';
  if (awake) for (const s of [-1, 1]) { poly(c, [[s * 40, -44], [s * 35, -82], [s * 12, -60]], HR); poly(c, [[s * 34, -52], [s * 32, -72], [s * 19, -59]], RD3); }
  // 뒷머리
  path(c, HR4, c => { c.moveTo(-41, -14); c.bezierCurveTo(-46, -78, 46, -78, 41, -14); c.quadraticCurveTo(42, 14, 52, 40); c.lineTo(41, 33); c.lineTo(38, 48); c.lineTo(28, 36); c.lineTo(-28, 36); c.lineTo(-36, 49); c.lineTo(-40, 34); c.lineTo(-53, 41); c.quadraticCurveTo(-42, 14, -41, -14); });
  // 목과 어깨
  path(c, SK2, c => { c.moveTo(-9, 24); c.lineTo(10, 24); c.lineTo(11, 48); c.lineTo(28, 58); c.lineTo(28, 80); c.lineTo(-28, 80); c.lineTo(-28, 58); c.lineTo(-10, 48); }); path(c, SK, c => { c.moveTo(-2, 46); c.lineTo(11, 48); c.lineTo(28, 58); c.lineTo(28, 70); c.lineTo(-26, 70); c.lineTo(-26, 58); c.lineTo(-10, 50); });
  poly(c, [[-9, 28], [2, 42], [-9, 46]], SK3); poly(c, [[10, 28], [2, 42], [10, 38]], SK3); line(c, [[-16, 58], [-4, 61]], 1.3, SK3); line(c, [[17, 58], [6, 61]], 1.3, SK3);
  path(c, DK, c => { c.moveTo(-30, 62); c.lineTo(-20, 64); c.quadraticCurveTo(0, 70, 20, 64); c.lineTo(30, 62); c.lineTo(30, 90); c.lineTo(-30, 90); }); line(c, [[-20, 66], [0, 70], [20, 66]], 1.4, DK2); for (const s of [-1, 1]) line(c, [[s * 18, 65], [s * 13, 50]], 2, DK);
  // 재킷과 날카로운 깃
  for (const s of [-1, 1]) { path(c, RD2, c => { c.moveTo(s * 20, 52); c.lineTo(s * 46, 60); c.quadraticCurveTo(s * 60, 66, s * 64, 92); c.lineTo(s * 22, 92); c.quadraticCurveTo(s * 26, 70, s * 20, 52); }); path(c, RD, c => { c.moveTo(s * 26, 54); c.lineTo(s * 46, 60); c.quadraticCurveTo(s * 58, 66, s * 62, 92); c.lineTo(s * 30, 92); c.quadraticCurveTo(s * 32, 70, s * 26, 54); }); path(c, RD3, c => { c.moveTo(s * 13, 40); c.lineTo(s * 53, 47); c.lineTo(s * 40, 74); c.quadraticCurveTo(s * 27, 60, s * 13, 40); }); path(c, RD, c => { c.moveTo(s * 13, 40); c.lineTo(s * 30, 54); c.lineTo(s * 40, 74); c.quadraticCurveTo(s * 25, 62, s * 13, 40); }); }
  for (const [x, y] of [[-50, 76], [-44, 84], [50, 76]]) { c.fillStyle = IV; c.fillRect(x - 3, y - 1, 7, 3); c.fillRect(x - 1, y - 3, 3, 7); }
  // 얼굴
  path(c, SK, c => { c.moveTo(-31, -30); c.lineTo(-30, 2); c.quadraticCurveTo(-28, 16, -20, 24); c.lineTo(-3, 38.6); c.quadraticCurveTo(0, 40, 3, 38.6); c.lineTo(20, 24); c.quadraticCurveTo(28, 16, 30, 2); c.lineTo(31, -30); });
  path(c, SK2, c => { c.moveTo(-26.5, 16); c.quadraticCurveTo(-12, 25, 0, 24.6); c.quadraticCurveTo(12, 25, 26.5, 15); c.quadraticCurveTo(24, 21, 20, 24); c.lineTo(3, 38.6); c.quadraticCurveTo(0, 40, -3, 38.6); c.lineTo(-20, 24); c.quadraticCurveTo(-25, 20, -26.5, 16); }); path(c, SK2, c => { c.moveTo(-31, -30); c.lineTo(31, -30); c.lineTo(30.6, -14); c.quadraticCurveTo(0, -20, -30.6, -14); });
  poly(c, [[-20, 24], [-3, 38.6], [3, 38.6], [8, 34], [-1, 35]], SK3);
  // 꿰맨 입
  c.strokeStyle = '#8c4a5e'; c.lineWidth = 1.4; c.beginPath(); c.moveTo(-26.5, 15.6); c.quadraticCurveTo(-12, 24.6, 0, 24.4); c.quadraticCurveTo(12, 24.6, 26.5, 14.6); c.stroke();
  const my = x => 24.4 - Math.pow(Math.abs(x) / 26.5, 2) * 9.2; for (const x of [-22, -17, -12, 12, 17, 22]) line(c, [[x - .6, my(x) - 3.4], [x + .6, my(x) + 2.6]], 1.4, LA); line(c, [[-6, 24.4], [-1, 23.4], [2, 24.6], [7, 24.2]], 2, LA);
  line(c, [[-1.4, 10], [-1.4, 13]], 1, SK3); line(c, [[1.6, 9.4], [1.6, 12.6]], 1, SK3); poly(c, [[-26, 11], [-17, 10], [-19, 14], [-25, 14]], '#ffc3b8'); poly(c, [[26, 10], [17, 10], [19, 13.6], [25, 13]], '#ffc3b8');
  // 크게 뜬 눈: 검은 흰자, 밝은 홍채, 꽃 모양 동공
  if (!blink) { c.save(); c.beginPath(); c.moveTo(-26.5, -3); c.quadraticCurveTo(-22, -13.4, -13, -12.4); c.quadraticCurveTo(-6, -11, -4.6, -2); c.quadraticCurveTo(-7, 6.6, -14, 7.4); c.quadraticCurveTo(-22, 7, -26.5, -3); c.fillStyle = LA; c.fill(); c.clip(); disc(c, -12.4, -2.4, 9.4, awake ? RD : '#3fb8ae'); disc(c, -12, -1.4, 8, E); disc(c, -11, 1.6, 5.4, E2); c.restore();
    for (const [x, y] of [[-12.4, -4.6], [-14.8, -.8], [-10, -.8]]) disc(c, x, y, 2.3, LA); disc(c, -12.4, -2, 1.1, '#ffffff'); c.fillStyle = '#ffffff'; c.fillRect(-18, -8, 3, 3); }
  line(c, blink ? [[-27, 1], [-20, 5], [-12, 5.4], [-5, 2]] : [[-27.4, -3], [-22, -11], [-13, -12.8], [-7, -10.4], [-3.6, -4]], 3, LA); poly(c, [[-25, -7], [-35, -10], [-27, -2]], LA); poly(c, [[-26, -3], [-34, -2], [-25.6, 1.6]], LA); poly(c, [[-22, -10.4], [-28, -16], [-18, -12]], LA);
  if (!blink) { line(c, [[-22, 5.4], [-14, 8.2], [-7, 5.4]], 1.4, LA); for (const x of [-20, -14.6, -9]) poly(c, [[x - 1.6, 6.6], [x + 1.6, 7.2], [x - .8, 11]], LA); } line(c, [[-24, -17], [-14, -18.4], [-6, -15.4]], 1.2, SK3);
  // 반쯤 감긴 눈
  c.save(); c.beginPath(); c.moveTo(5, .6); c.quadraticCurveTo(14, -5, 26, -1.4); c.quadraticCurveTo(20, 6, 12.6, 5.6); c.quadraticCurveTo(7, 5, 5, .6); c.fillStyle = LA; c.fill(); if (!blink) { c.clip(); disc(c, 15, 0, 6, awake ? RD : '#3fb8ae'); disc(c, 15, 1.6, 4.2, E); disc(c, 15, -.4, 1.8, LA); } c.restore();
  line(c, [[4, .4], [12, -4], [20, -4], [28, -2]], 3, LA); poly(c, [[24, -4.4], [36, -7], [28, -.4]], LA); poly(c, [[25, -1], [35, 1], [26, 2.4]], LA); line(c, [[7, 4.4], [13, 7], [21, 4.6]], 1.4, LA); for (const x of [10, 15, 20]) poly(c, [[x - 1.6, 5.4], [x + 1.6, 5.4], [x + 1, 9.6]], LA); line(c, [[6, -7], [15, -9.4], [25, -8]], 1.2, SK3);
  // 앞머리: 가운데가 갈라진 M자
  path(c, HR2, c => { c.moveTo(-40, -10); c.bezierCurveTo(-46, -74, 46, -74, 40, -10); c.lineTo(41, 20); c.quadraticCurveTo(42, 34, 46, 40); c.lineTo(36, 36); c.lineTo(32, 26); c.lineTo(30, -8); c.lineTo(24, -13); c.lineTo(20, -9); c.lineTo(13, -16); c.lineTo(8, -12); c.lineTo(1, -23); c.lineTo(-6, -10); c.lineTo(-11, -15); c.lineTo(-17, -8.6); c.lineTo(-22, -14); c.lineTo(-29, -7); c.lineTo(-31, 26); c.lineTo(-35, 40); c.lineTo(-39, 30); c.lineTo(-47, 37); c.quadraticCurveTo(-41, 18, -40, -10); });
  path(c, HR, c => { c.moveTo(-38, -14); c.bezierCurveTo(-42, -72, 44, -72, 39, -14); c.lineTo(39, 14); c.lineTo(35, 26); c.lineTo(32, -11); c.lineTo(24, -18); c.lineTo(20, -13.6); c.lineTo(12, -22); c.lineTo(8, -17); c.lineTo(1, -34); c.lineTo(-6, -15); c.lineTo(-11, -20); c.lineTo(-17, -13); c.lineTo(-22, -19); c.lineTo(-30, -11); c.lineTo(-33, 24); c.lineTo(-37, 12); });
  for (const q of [[[-3, -54], [-20, -42], [-22, -21]], [[0, -54], [-9, -40], [-10, -22]], [[4, -54], [14, -42], [13, -24]], [[8, -54], [27, -42], [25, -21]], [[-8, -55], [-32, -40], [-34, 8]], [[13, -55], [34, -40], [35.6, 8]]]) { c.strokeStyle = HR2; c.lineWidth = 1.3; c.beginPath(); c.moveTo(...q[0]); c.quadraticCurveTo(...q[1], ...q[2]); c.stroke(); }
  for (const q of [[-30, -37, -20, -43], [-15, -44, -7, -46], [10, -46, 17, -45], [22, -43, 29, -38]]) line(c, [[q[0], q[1]], [q[2], q[3]]], 3, HR3); path(c, HR, c => { c.moveTo(-3, -56); c.quadraticCurveTo(-1, -74, -21, -69); c.quadraticCurveTo(-5, -67, 5, -56); });
  // ×× 바늘땀
  line(c, [[11, -45], [29, -27]], 1.4, LA); for (const [x, y] of [[17, -39], [23.4, -32.6]]) { line(c, [[x - 4, y + 2.4], [x + 3.6, y - 2]], 1.6, LA); line(c, [[x - 1, y - 4], [x + 1, y + 4.4]], 1.6, LA); }
  // 어깨로 흘러내린 말린 머리
  for (let i = 0; i < 6; i++) { const x = 39 + Math.sin(i * .5) * 5, y = 30 + i * 7.4, w = 7.4 - i * .85; line(c, [[x - w, y], [x + w, y + 4]], 7.4 - i * .7, HR4); line(c, [[x - w + 1, y - .8], [x + w - 1, y + 2.6]], 5 - i * .5, i % 2 ? HR2 : HR); }
}
const robotView = () => { const s = P.shotT > 0; return { x: P.x, y: P.y, face: s && Math.abs(Math.cos(P.shotA)) > .1 ? Math.sign(Math.cos(P.shotA)) : P.face, aim: s ? P.shotA : P.aim, vx: P.vx, vy: P.vy, ground: P.ground, run: P.run, t: G.t, evo: G.evo, slots: G.slots, charge: G.evo.e ? P.charge : 0, recoil: P.recoil, skill: P.skill, land: Math.max(0, P.land), raise: s ? 1 : P.raise, awake: P.awake }; };

/* ───────── 적 그리기 ───────── */
function foeModel(c, kind, ab, ph, q) {
  c.save(); const col = ABIL[ab].col;
  if (kind === 'crab') {
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const w = Math.sin(ph * 9 + i * 2 + s) * 3; line(c, [[s * (10 + i * 4), -12], [s * (20 + i * 6), -16 + i * 3], [s * (22 + i * 6) + w, 0]], 4, '#7a4a22'); }
    c.fillStyle = '#a5672c'; c.beginPath(); c.ellipse(0, -13, 27, 11, 0, 0, TAU); c.fill(); c.fillStyle = '#d6934a'; c.beginPath(); c.moveTo(-26, -14); c.bezierCurveTo(-24, -38, 24, -38, 26, -14); c.closePath(); c.fill(); c.fillStyle = '#f0bd74'; c.beginPath(); c.moveTo(-8, -31); c.bezierCurveTo(8, -36, 22, -28, 23, -18); c.bezierCurveTo(16, -28, 4, -30, -8, -31); c.fill();
    line(c, [[-16, -17], [-16, -23], [-8, -23], [-8, -19], [-12, -19]], 1.8, '#8a5426'); line(c, [[-3, -17], [-3, -24], [5, -24], [5, -19], [1, -19]], 1.8, '#8a5426');
    disc(c, 14, -15, 4.5, '#1d3a42'); disc(c, 15, -15, 2.4, q ? '#fff' : col);
    for (const s of [-1, 1]) { const y = -12 - q * 34; line(c, [[s * 22, -15], [s * 33, y + 4]], 5, '#a5672c'); c.save(); c.translate(s * 35, y); c.rotate(s * (.2 + q * -1.2)); c.fillStyle = '#e8792f'; c.beginPath(); c.arc(0, 0, 10, -.9, 4.3); c.lineTo(0, 0); c.fill(); c.restore(); }
  } else if (kind === 'jelly') {
    const p = Math.sin(ph * 4) * 2.5; for (let i = -3; i <= 3; i++) { c.strokeStyle = i % 2 ? '#ffd9f0' : '#d58ad0'; c.lineWidth = i % 2 ? 2 : 3.5; c.beginPath(); c.moveTo(i * 5, -20); c.quadraticCurveTo(i * 6 + Math.sin(ph * 4 + i) * 7, -6, i * 5 + Math.sin(ph * 4 + i + 1) * 7, 8 + (i % 2 ? 6 : 0)); c.stroke(); }
    c.fillStyle = '#c56fc2'; c.beginPath(); c.moveTo(-21 - p, -18); c.bezierCurveTo(-20, -50 + p, 20, -50 + p, 21 + p, -18); c.quadraticCurveTo(14, -23, 7, -18); c.quadraticCurveTo(0, -23, -7, -18); c.quadraticCurveTo(-14, -23, -21 - p, -18); c.fill(); c.fillStyle = '#f0b4e4'; c.beginPath(); c.moveTo(-4, -40 + p); c.bezierCurveTo(12, -41 + p, 17, -32, 17, -25); c.bezierCurveTo(11, -34, 4, -37, -4, -40 + p); c.fill();
    glow(c, 0, -28, 13, col, .9); disc(c, 0, -28, 4, '#fff6c4'); disc(c, 9, -25, 2.6, '#4a1f52');
  } else if (kind === 'urchin') {
    c.translate(0, -17); for (let i = 0; i < 16; i++) { const a = i / 16 * TAU + Math.sin(ph) * .05, l = 25 + (i % 2) * 5 + q * 7; poly(c, [[Math.cos(a - .13) * 12, Math.sin(a - .13) * 12], [Math.cos(a) * l, Math.min(17, Math.sin(a) * l)], [Math.cos(a + .13) * 12, Math.sin(a + .13) * 12]], i % 2 ? '#7c2f63' : '#b04482'); }
    disc(c, 0, 0, 16, '#5c2150'); disc(c, 3, -3, 12, '#83316c'); disc(c, 5, 0, 7, '#ffe3ef'); disc(c, 7.5, 0, 3.6 + q * 2, '#3b1033'); disc(c, 9, -1.5, 1.2, '#fff');
  } else {
    const tl = Math.sin(ph * 7) * 5; poly(c, [[-14, -16], [-32, -28 + tl], [-28, -16 + tl * .5], [-32, -4 + tl]], '#23656f'); c.fillStyle = '#113f4c'; c.beginPath(); c.ellipse(0, -16, 23, 15, 0, 0, TAU); c.fill(); c.fillStyle = '#2f7f88'; c.beginPath(); c.ellipse(-2, -21, 19, 9, .1, 0, TAU); c.fill();
    poly(c, [[-8, -29], [2, -40], [9, -28]], '#23656f'); c.fillStyle = '#0a2a33'; c.beginPath(); c.moveTo(24, -14); c.quadraticCurveTo(10, -13, 7, -9); c.quadraticCurveTo(14, -1, 22, -7); c.fill(); for (let i = 0; i < 4; i++) poly(c, [[10 + i * 3.4, -12.5], [12.5 + i * 3.4, -13], [11.4 + i * 3.4, -7.5]], '#f0e2c0');
    disc(c, 11, -20, 4.6, '#f0e2c0'); disc(c, 12.5, -20, 2.3, '#0a2a33'); c.strokeStyle = '#2f7f88'; c.lineWidth = 2; c.beginPath(); c.moveTo(4, -29); c.quadraticCurveTo(14, -48, 26, -38); c.stroke(); glow(c, 26, -37, 17 + q * 12, col); disc(c, 26, -37, 4.5 + q * 2, '#fff');
  }
  c.restore();
}

/* ───────── 배경: 층마다 도트로 한 번 굽고 정수 칸으로 스크롤 ───────── */
let seed = 7; const sr = (a = 0, b = 1) => { seed = (seed * 16807) % 2147483647; return a + seed / 2147483647 * (b - a); }, si = (a, b) => Math.floor(sr(a, b + 1));
const SKY = ['#effbdc', '#d6f6d8', '#bdeed2', '#a3e4cb', '#89d7c4', '#70c8bc', '#59b8b3', '#46a7a9', '#36959d', '#2a828e', '#22707e'].map(u32);
let sky = null, skyT = -1;
function paintSky(w, h, t, off) { // 색 띠 사이를 디더로 잇고, 빛줄기는 한 단계 밝은 색으로
  if (!sky || sky.width !== w || sky.height !== h) { sky = mk(w, h); sky.q = sky.getContext('2d'); sky.im = sky.q.createImageData(w, h); sky.d = new Uint32Array(sky.im.data.buffer); }
  const d = sky.d, n = SKY.length, S0 = []; for (let i = 0; i < 6; i++) S0.push([w * i * .21 + Math.sin(t * .3 + i * 1.7) * 14 + 20, 16 + i % 3 * 16, i % 2 ? 1.1 : .7]);
  for (let y = 0; y < h; y++) { const base = (y / h + off) * (n - 2.2); for (let x = 0; x < w; x++) { let v = base; for (const s of S0) { const k = x + y * .42 - s[0]; if (k > -y * .06 && k < s[1] + y * .06) v -= s[2] * (1 - y / h * .8); } d[y * w + x] = SKY[clamp(Math.floor(soft(v) + bay(x, y)), 0, n - 1)]; } }
  sky.q.putImageData(sky.im, 0, 0);
}
function temple(p, d, x, w, h) { p.rect(x - 14, -8, w + 28, 9); p.rect(x - 7, -16, w + 14, 9); const n = Math.max(3, R(w / 26)), cw = 11; for (let i = 0; i <= n; i++) { const cx = R(x + (w - cw) * i / n); p.rect(cx, -h, cw, h - 14); p.rect(cx - 2, -h, cw + 4, 4); d.rect(cx + 3, -h + 6, 1, h - 26); d.rect(cx + 7, -h + 6, 1, h - 26); } p.rect(x - 8, -h - 12, w + 16, 13); for (let i = x - 4; i < x + w; i += 9) d.rect(R(i), -h - 8, 4, 5); p.moveTo(x - 14, -h - 12); p.lineTo(x + w / 2, -h - 12 - w * .2); p.lineTo(x + w + 14, -h - 12); p.closePath(); d.moveTo(x + w * .2, -h - 15); d.lineTo(x + w / 2, -h - 12 - w * .14); d.lineTo(x + w * .8, -h - 15); d.closePath(); }
function dome(p, d, x, w, h) { p.rect(x, -h, w, h); p.rect(x - 6, -h - 6, w + 12, 7); p.moveTo(x, -h - 6); p.bezierCurveTo(x, -h - w * .75, x + w, -h - w * .75, x + w, -h - 6); p.closePath(); p.rect(R(x + w / 2) - 2, -h - w * .72, 4, w * .3); for (let i = x + 9; i < x + w - 9; i += 15) { d.rect(R(i), -h + 12, 6, 14); if (h > 90) d.rect(R(i), -h + 42, 6, 14); } d.rect(x - 6, -h, w + 12, 1); }
function tower(p, d, x, w, h) { p.moveTo(x, 0); p.lineTo(x + w * .14, -h); p.lineTo(x + w * .86, -h); p.lineTo(x + w, 0); p.closePath(); p.rect(x, -h - 6, w, 7); p.moveTo(x + w * .1, -h - 6); p.lineTo(x + w / 2, -h - 6 - w * 1.3); p.lineTo(x + w * .9, -h - 6); p.closePath(); for (let y = -h + 16; y < -20; y += 34) d.rect(R(x + w / 2) - 3, y, 5, 13); d.rect(x + 4, -h + 5, w - 8, 1); }
function arch(p, d, x, w, h) { p.moveTo(x, 0); p.lineTo(x, -h); p.lineTo(x + w, -h); p.lineTo(x + w, 0); p.lineTo(x + w - 18, 0); p.lineTo(x + w - 18, -h * .45); p.bezierCurveTo(x + w - 18, -h * .95, x + 18, -h * .95, x + 18, -h * .45); p.lineTo(x + 18, 0); p.closePath(); d.rect(x, -h + 7, w, 1); for (let y = -h * .4; y < -6; y += 14) { d.rect(x, R(y), 18, 1); d.rect(x + w - 18, R(y), 18, 1); } }
function kelp(p, x, h, w) { p.moveTo(x - w, 0); for (let i = 1; i <= 6; i++) { const y = -h * i / 6, s = i % 2 ? 1 : -1; p.quadraticCurveTo(x + s * w * 2.4, y + h / 12, x + (6 - i) / 6 * -w * .4, y); } for (let i = 5; i >= 0; i--) { const y = -h * i / 6, s = i % 2 ? 1 : -1; p.quadraticCurveTo(x + s * w * 1.1 + w, y - h / 12, x + w * (6 - i) / 6 + 1, y); } p.closePath(); }
// 윤곽만 받아 위와 왼쪽은 밝게, 오른쪽은 어둡게, 아래는 물빛으로 흐려지게 칠한다
function pxLayer(w, h, p, det, ramp, fade) {
  const c = mk(w, h), g = c.getContext('2d', { willReadFrequently: true }); g.translate(0, h); g.fillStyle = '#000000'; g.fill(p); const a = g.getImageData(0, 0, w, h).data; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h); g.translate(0, h); g.fill(det); const b = g.getImageData(0, 0, w, h).data, im = g.createImageData(w, h), o = new Uint32Array(im.data.buffer), u = ramp.map(u32), on = (x, y) => x >= 0 && y >= 0 && x < w && (y >= h || a[(y * w + x) * 4 + 3] > 127);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (on(x, y)) { let v = 1.5; if (!on(x, y - 1) || !on(x - 1, y)) v = .5; else if (!on(x + 1, y) || !on(x + 2, y) || !on(x + 3, y)) v = 2.5; if (b[(y * w + x) * 4 + 3] > 127) v = 3; v -= Math.max(0, (y - h + fade) / fade) * 1.6; o[y * w + x] = u[clamp(Math.floor(v + bay(x, y) * .9 - .2), 0, 3)]; }
  g.putImageData(im, 0, 0); return c;
}
const layers = [];
{ let p = new Path2D(), d = new Path2D(); for (let x = -40; x < 1400;) { const k = sr(), w = R(sr(70, 150)); if (k < .4) temple(p, d, R(x), w, R(sr(70, 120))); else if (k < .7) dome(p, d, R(x), R(w * .7), R(sr(60, 150))); else tower(p, d, R(x), 38, R(sr(150, 230))); x += w + sr(8, 40); } layers.push({ c: pxLayer(1400, 320, p, d, ['#b4ead5', '#97dcca', '#82cfc1', '#6fc1b7'], 90), f: .16, base: .8, col: '#97dcca' });
  p = new Path2D(); d = new Path2D(); for (let x = -60; x < 1900;) { const k = sr(), w = R(sr(110, 210)); if (k < .45) temple(p, d, R(x), w, R(sr(90, 150))); else if (k < .75) arch(p, d, R(x), R(w * .7), R(sr(90, 160))); else dome(p, d, R(x), R(w * .55), R(sr(90, 150))); x += w + sr(40, 140); } layers.push({ c: pxLayer(1900, 260, p, d, ['#7fcfc0', '#5fb7af', '#4ca4a3', '#3d9197'], 80), f: .34, base: .92, col: '#5fb7af' });
  p = new Path2D(); d = new Path2D(); for (let x = 0; x < 2500; x += sr(80, 230)) { if (sr() < .55) for (let i = 0; i < 4; i++) kelp(p, x + i * 14, sr(50, 160), sr(3, 6)); else { const h = R(sr(50, 160)), q = R(x); p.rect(q, -h, 22, h); p.rect(q - 5, -h - 6, 32, 7); for (const i of [5, 10, 15]) d.rect(q + i, -h + 4, 1, h); } } layers.push({ c: pxLayer(2500, 180, p, d, ['#55aeaa', '#3b9197', '#2d7f89', '#246d7b'], 50), f: .62, base: 1.04, col: '#3b9197' }); }
const front = (() => { const p = new Path2D(); for (let x = 20; x < 4000; x += sr(170, 420)) { for (let i = 0; i < 3; i++) kelp(p, x + i * 20, sr(40, 96), sr(5, 9)); p.moveTo(x - 50, 0); p.quadraticCurveTo(x + 20, -sr(26, 52), x + 100, 0); p.closePath(); } return pxLayer(4000, 110, p, new Path2D(), ['#2b7480', '#1b5767', '#174b5b', '#123f50'], 1); })();

/* ───────── 지형 도트 ───────── */
const STONE = ['#fff6da', '#f3e2b6', '#e0c893', '#c6aa77', '#a38c67', '#7e7d64', '#57716a', '#3a5f66', '#294f5c', '#1e4150'].map(u32), COLD = ['#d3f0d2', '#a9d9c1', '#83c0b0', '#62a59f', '#48898e', '#357280'].map(u32);
const KEY = ['XXXXXXXX..', 'X......X..', 'X.XXXX.X..', 'X.X..X.X..', 'X.X.XX.X..', 'X.X....X..', 'X.XXXXXX..', 'X.........', 'XXXXXXXXXX'];
const world = mk(W, H);
{ const g = world.getContext('2d'), im = g.createImageData(W, H), D = new Uint32Array(im.data.buffer), put = (x, y, v) => { x |= 0; y |= 0; if (x >= 0 && y >= 0 && x < W && y < H) D[y * W + x] = v; };
  const hash = (a, b) => { let n = (a * 374761393 + b * 668265263) | 0; n = Math.imul(n ^ n >>> 13, 1274126177); return ((n ^ n >>> 16) >>> 0) / 4294967296; };
  // 기둥: 세로 홈이 있는 둥근 면
  const FL = [2, 1, 0, 1, 3, 1, 0, 1, 3, 1, 1, 2, 4, 2, 2, 3, 4, 5];
  for (const s of plats) for (const x of [s.x + 16, s.x + s.w - 34]) { const b = groundBelow(x + 9, s.y); for (let y = s.y + 14; y < b; y++) { const t = y - s.y - 14, e = b - 1 - y, cap = t < 9 || e < 9; for (let i = cap ? -5 : 0; i < (cap ? 23 : 18); i++) { let v = cap ? (t < 9 ? [4, 1, 1, 2, 4, 0, 1, 2, 5][t] : [3, 2, 1, 0, 4, 2, 1, 1, 4][e]) + (i > 16 ? 1 : 0) : FL[i] + (t < 16 ? 1 : 0); if (!cap && hash(x + (i >> 2), y >> 1) > .985) v += 1; if (!cap && (y - s.y) % 58 === 0) v = 5; put(x + i, y, COLD[clamp(Math.floor(v + (y > 1000 ? .5 : 0)), 0, 5)]); } } }
  // 산호와 해초 뿌리: 두 색으로 가지를 찍는다
  const CR = [['#ffb08c', '#f0512d', '#a8301b'], ['#ffd9e0', '#ff93ad', '#c4587d'], ['#bfe58f', '#5fae6d', '#2c7560'], ['#ffe9a8', '#f2b84b', '#b3742c']].map(a => a.map(u32));
  const coral = (x, y, h, r) => { const n = si(3, 5); for (let k = 0; k < n; k++) { let px = x, a = -Math.PI / 2 + (k - (n - 1) / 2) * .38; const l = h * (1 - Math.abs(k - (n - 1) / 2) * .16); let py = y; for (let t = 0; t < l; t++) { const w = t < l * .75 ? 3 : 2; for (let i = 0; i < w; i++) put(px + i, py, r[i === 0 ? 0 : i === w - 1 ? 2 : 1]); px += Math.cos(a) * (.4 + t / l); py -= 1; if (t === R(l * .55)) { let qx = px, qy = py; for (let q = 0; q < l * .35; q++) { put(qx, qy, r[1]); put(qx + 1, qy, r[2]); qx += k % 2 ? .7 : -.7; qy--; } } } put(px, py, r[0]); put(px + 1, py, r[0]); } };
  const jar = (x, y) => { const rows = ['..XXXX..', '...XX...', '.X.XX.X.', 'X.XXXX.X', 'X.XXXX.X', '.XXXXXX.', '.XXXXXX.', '.XXXXXX.', '.XXXXXX.', '..XXXX..', '..XXXX..', '...XX...', '..XXXX..'], q = ['#ffc79a', '#d9784a', '#9c4630'].map(u32); rows.forEach((r, j) => { for (let i = 0; i < 8; i++) if (r[i] === 'X') put(x + i, y - rows.length + j, j === 6 || j === 8 ? u32('#3a2c38') : q[i < 3 ? 0 : i < 5 ? 1 : 2]); }); };
  // 돌: 덮개돌, 번개무늬 띠, 벽돌. 아래로 갈수록 디더로 물빛에 잠긴다
  for (const s of solids.slice(2)) for (let y = s.y; y < H && y < s.y + s.h; y++) for (let x = s.x; x < s.x + s.w; x++) {
    const ly = y - s.y, lx = x - s.x, er = s.w - 1 - lx; let v;
    if (ly < 7) v = [0, 0, 1, 1, 1, 2, 4][ly] + (hash(x >> 3, y >> 1) > .93 ? 1 : 0) + (lx % 48 === 47 && ly > 1 ? 2 : 0);
    else if (ly < 25) { const fy = ly - 11, kx = lx - 4; v = ly === 7 ? 4 : ly < 9 || ly > 22 ? 2 : 2; if (ly === 9 || ly === 22) v = 3; if (fy >= 0 && fy < 9 && kx >= 0 && lx < s.w - 6 && KEY[fy][kx % 10] === 'X' && kx < Math.floor((s.w - 8) / 10) * 10) v = 4; if (ly === 24) v = 5; }
    else { const r = Math.floor((ly - 25) / 17), by = (ly - 25) % 17, bx = (lx + (r % 2 ? 17 : 0)) % 34, id = Math.floor((lx + (r % 2 ? 17 : 0)) / 34), n = hash(id + s.x, r); v = n > .55 ? 3 : 2; if (by === 0 || bx === 0) v = 5; else if (by === 1 || bx === 1) v -= 1; else if (by > 14 || bx > 31) v += 1; else if (hash(x >> 1, y >> 1) > .985) v += 1; if (n > .8 && Math.abs(bx - 12 - (by >> 1)) < 1 && by < 11) v = 5; }
    if (lx < 2 && v > 0) v -= 1; if (er < 2) v += 1; v += Math.max(0, ly - 30) / 36; if (y > 1130) v += (y - 1130) / 40; put(x, y, STONE[clamp(Math.floor(soft(v) + bay(x, y) * .98), 0, 9)]); }
  for (const s of solids.slice(2)) for (let x = s.x; x < s.x + s.w; x++) { const a = hash(x >> 2, s.y), n = a > .62 ? R((a - .62) * 30 * (.5 + hash(x, 3))) : 0; for (let i = 0; i < n; i++) put(x, s.y + 6 + i, u32(i < 2 ? '#8fce86' : i < n - 1 ? '#4f9f6d' : '#2f7361')); }
  for (const s of plats) for (let y = 0; y < 14; y++) for (let x = -4; x < s.w + 4; x++) { if (y > 6 && (x < 1 || x > s.w - 2)) continue; let v = y < 7 ? [0, 0, 1, 1, 2, 2, 4][y] + (hash((s.x + x) >> 3, y) > .92 ? 1 : 0) : y < 12 ? (x % 8 < 5 ? 2 : 4) + (y === 11 ? 1 : 0) : 5; if (x > s.w + 1) v++; put(s.x + x, s.y + y, STONE[clamp(v, 0, 9)]); }
  for (const s of plats) for (let x = 2; x < s.w - 2; x++) { const a = hash((s.x + x) >> 1, s.y + 5); if (a > .8) { const n = R((a - .8) * 70); for (let i = 0; i < n; i++) put(s.x + x, s.y + 13 + i, u32(i < n * .6 ? '#5fae6d' : '#2f7a63')); } }
  for (const s of [...solids.slice(2), ...plats]) for (let x = s.x + sr(8, 40); x < s.x + s.w - 16; x += sr(36, 130)) { if (vents.some(v => Math.abs(x - v.x - 26) < 46)) continue; if (sr() < .16) jar(R(x), s.y); else coral(R(x), s.y - 1, si(10, 22), CR[si(0, 3)]); }
  for (const v of vents) for (let y = -5; y < 3; y++) for (let x = -6; x < v.w + 6; x++) { const e = Math.hypot((x - v.w / 2) / (v.w / 2 + 6), y / 5); if (e < 1) put(v.x + x, v.y1 + y, e > .72 ? STONE[y < 0 ? 3 : 6] : STONE[9]); }
  g.putImageData(im, 0, 0); }
// 물결에 흔들리는 해초
const weeds = []; for (const s of [...solids.slice(2, 5), ...plats]) for (let x = s.x + sr(20, 80); x < s.x + s.w - 12; x += sr(70, 210)) if (!vents.some(v => Math.abs(x - v.x - 26) < 50)) weeds.push({ x: R(x), y: s.y, h: si(14, s.h > 20 ? 46 : 26), p: sr(0, 6) });
function drawWeeds(c, w, h) { for (const k of weeds) if (k.x > cam.x - 30 && k.x < cam.x + w + 30 && k.y > cam.y - 10 && k.y - k.h < cam.y + h) for (let b = 0; b < 3; b++) { const H1 = R(k.h * (1 - b * .24)); for (let i = 0; i < H1; i++) { const s = R(Math.sin(Math.floor(G.t * 8) / 8 * 1.6 + k.p + b + i * .13) * i * .11), x = k.x + (b - 1) * 4 + s, wd = i < H1 - 5 ? 2 : 1; c.fillStyle = i > H1 - 4 ? '#c9ea93' : b === 1 ? '#6fbd74' : '#3f8f6b'; c.fillRect(x, k.y - 1 - i, 1, 1); if (wd > 1) { c.fillStyle = b === 1 ? '#3f8f6b' : '#2c7061'; c.fillRect(x + 1, k.y - 1 - i, 1, 1); } } } }
// 멀리 헤엄치는 물고기 떼
const fish = Array.from({ length: 16 }, (_, i) => ({ g: i % 2, x: (i * 37) % 130, y: (i * 23) % 44, s: 8 + i % 2 * 5 }));
function drawFish(c, w) { for (const f of fish) { const d = f.g ? -1 : 1, x = R(((f.x + d * G.t * f.s + (f.g ? 300 : 0) - cam.x * .25) % (w + 180) + w + 180) % (w + 180) - 90), y = R((f.g ? 58 : 104) + f.y + Math.sin(G.t + f.x) * 3 - (cam.y - 700) * .2), t = Math.floor(G.t * 5 + f.x) % 2; c.fillStyle = f.g ? '#3d9197' : '#ff9a72'; c.fillRect(x, y, 5, 2); c.fillRect(x + 1, y - 1, 3, 1); c.fillRect(d > 0 ? x - 2 : x + 5, y - 1 + t, 2, 2); c.fillStyle = f.g ? '#2a7480' : '#fff1d0'; c.fillRect(x + 1, y + 1, 3, 1); } }
const ventC = vents.map(v => { const w = v.w, h = v.y1 - v.y0 + 8, c = mk(w, h), g = c.getContext('2d'); g.fillStyle = '#f2fff4'; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const e = Math.min(x, w - 1 - x) / 14; if (bay(x, y) < Math.min(.62, .1 + y / h * .6) * Math.min(1, e + .2)) g.fillRect(x, y, 1, 1); } return c; });

const HERO = pal('hero', [IV, RD, RD2, RD3, DK, DK2, MT, HR, HR2, HR3, SK, SK2, HR4, RD4, DK3, SK3, LG, '#122029', '#ffffff', GN, GL, HO], [IV, DK, MT, HR3, GN, GL, HO], [GN, GL, HO, '#ffffff']);
const FACE = pal('face', [IV, RD, RD2, RD3, DK, DK2, MT, HR, HR2, HR3, HR4, SK, SK2, SK3, '#ffffff', '#2b1b3d', '#3fb8ae', '#d8fff4', '#ffd0b8', '#ffc3b8', '#8c4a5e'], ['#2b1b3d', '#ffffff', MT, SK3, '#8c4a5e']);
const portrait = (awake, blink) => bake('portrait' + !!awake + !!blink, 132, 176, 66, 86, FACE, c => drawPortrait(c, awake, blink));
function heroSprite(r, back) {
  const gun = r.evo.e, q = v => Math.max(0, Math.min(4, R(v * 4))) / 4, f = Math.floor(r.t * 7) % 6, run = R(r.run / TAU * 8) / 8 % 1, mv = Math.abs(r.vx) > 30, raise = R(r.raise * 2) / 2;
  let a = r.face > 0 ? r.aim : Math.PI - r.aim; a = R(Math.atan2(Math.sin(a), Math.cos(a)) / (Math.PI / 12)) * Math.PI / 12;
  const s = { ...r, x: 0, y: 0, face: 1, aim: raise ? a : 0, raise, run: r.ground && mv ? run * TAU : 0, t: f / 6 * TAU, vx: Math.abs(r.vx) > 400 ? 450 : mv ? 235 : 0, vy: r.ground ? 0 : r.vy < 0 ? -260 : 260, charge: q(r.charge), recoil: r.recoil > .3 ? .8 : 0, skill: r.skill > 0 ? 1 : 0, land: r.land > .04 ? .1 : 0, awake: r.awake > 0 ? 1 : 0, blink: !back && r.t % 3.4 < .13 };
  if (back) return bake('back', 64, 92, 32, 84, HERO, c => drawBack(c, s));
  const key = ['h', s.aim.toFixed(2), raise, s.run.toFixed(2), s.ground, f, s.vx, s.vy, s.charge, s.recoil, s.skill, s.land, s.awake, s.blink, gun, r.evo.a, r.evo.d, r.slots].join();
  const w = gun ? 210 : 120, h = gun ? 200 : 112, ox = gun ? 92 : 58, oy = gun ? 136 : 100; return bake(key, w, h, ox, oy, HERO, c => drawRobot(c, s));
}
const FS = { crab: [9, 4], jelly: [4, 6], urchin: [1, 1], angler: [7, 4] };
const FPAL = { crab: pal('crab', ['#7a4a22', '#a5672c', '#d6934a', '#f0bd74', '#8a5426', '#1d3a42', '#ffffff', '#e8792f', '#ffa64a', '#ffd79a'], ['#8a5426', '#1d3a42']), jelly: pal('jelly', ['#ffd9f0', '#d58ad0', '#c56fc2', '#f0b4e4', '#fff6c4', '#4a1f52', '#8f4a9c'], ['#4a1f52', '#fff6c4']), urchin: pal('urchin', ['#7c2f63', '#b04482', '#5c2150', '#83316c', '#ffe3ef', '#3b1033', '#ffffff', '#e07ab0'], ['#ffffff']), angler: pal('angler', ['#23656f', '#113f4c', '#2f7f88', '#0a2a33', '#f0e2c0', '#ffffff', '#5fb0ac', '#b6fff0'], ['#f0e2c0', '#ffffff']) };
function drawFoe(c, f) {
  const q = f.st === 'tell' ? Math.ceil(clamp(f.t / f.tellT, 0, 1) * 4) / 4 : 0, [k, n] = FS[f.kind], fr = Math.floor(f.ph * k / TAU * n) % n, col = ABIL[f.k].col;
  if (q) glow(c, f.x, f.y - f.h / 2, 30 + q * 34, col, .4 + q * .6);
  blit(c, bake([f.kind, fr, q].join(), 110, 90, 55, 74, FPAL[f.kind], m => foeModel(m, f.kind, f.k, fr / n * TAU / k, q)), f.x + (q > .4 ? Math.floor(f.t * 30) % 2 : 0), f.y, f.face < 0, f.flash > 0);
  if (f.hp < f.max) { const x = R(f.x) - 17, y = R(f.y - f.h) - 20; c.fillStyle = '#142630'; c.fillRect(x - 1, y - 1, 36, 6); c.fillStyle = '#3a5f66'; c.fillRect(x, y, 34, 4); c.fillStyle = col; c.fillRect(x, y, Math.max(0, R(34 * f.hp / f.max)), 4); c.fillStyle = '#fff6da'; c.fillRect(x, y, Math.max(0, R(34 * f.hp / f.max)), 1); }
}
function drawScene() {
  const w = cam.vw, h = cam.vh, c = L; if (low.width !== w || low.height !== h) { low.width = w; low.height = h; skyT = -1; }
  c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.imageSmoothingEnabled = false;
  const cx = cam.ix, cy = cam.iy, st = calm ? 0 : Math.floor(G.t * 6), off = clamp(R(cam.y / 60) / 12, 0, 1) * .3, id = st + off * 1000; if (skyT !== id) { skyT = id; paintSky(w, h, st / 6, off); } c.drawImage(sky, 0, 0);
  const my = H - h; layers.forEach((l, i) => { const by = R(h * l.base + (my - cam.y) * l.f * .55), x = R(-cam.x * l.f); c.drawImage(l.c, x, by - l.c.height); if (by < h) { c.fillStyle = l.col; c.fillRect(0, by, w, h - by); } if (!i) drawFish(c, w); });
  const k = G.shake * .5, sx = R(rnd(-k, k)), sy = R(rnd(-k, k)); c.save(); c.translate(-cx + sx, -cy + sy);
  c.globalAlpha = .55; vents.forEach((v, i) => { const s = Math.floor(G.t * 60) % 4; c.drawImage(ventC[i], 0, s, v.w, ventC[i].height - 8, v.x, v.y0, v.w, ventC[i].height - 8); }); c.globalAlpha = 1;
  c.drawImage(world, 0, 0); drawWeeds(c, w, h);
  c.globalAlpha = .28; for (const b of G.mode === 'title' ? foes : [P, ...foes]) if (!b.dead) { let g = groundBelow(b.x, b.y); for (const s of plats) if (b.x > s.x && b.x < s.x + s.w && s.y >= b.y - 2 && s.y < g) g = s.y; const d = g - b.y; if (d < 160) pxDisc(c, b.x, g + 2, (b.w * .6 + 4) * (1 - d / 220), 2.4, '#0a333d'); } c.globalAlpha = 1;
  for (const f of foes) if (!f.dead && f.x > cam.x - 90 && f.x < cam.x + w + 90) drawFoe(c, f);
  drawItems(c);
  if (!P.dead && G.mode !== 'title') { const r = robotView(), fl = r.face < 0;
    if (P.skill > 0 || P.dash > 0) { const ux = P.skill > 0 ? P.sx : P.face, uy = P.skill > 0 ? P.sy : 0, s = heroSprite(r); for (let i = 3; i > 0; i--) { c.globalAlpha = .55 - i * .13; c.save(); c.translate(R(P.x - ux * i * 20), R(P.y - uy * i * 20)); if (fl) c.scale(-1, 1); if (!s.gh) { s.gh = mk(s.cv.width, s.cv.height); const g = s.gh.getContext('2d'); g.drawImage(s.cv, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = '#8ff0dc'; g.fillRect(0, 0, 999, 999); } c.drawImage(s.gh, -s.ox, -s.oy); c.restore(); } c.globalAlpha = 1; }
    let flash = false; if (G.mode === 'evolve') { const q = clamp(G.evoT / .75, 0, 1); glow(c, P.x, P.y - 36, 48 + q * 60, '#fff1c9', G.evoT < .75 ? q : 1.5 - G.evoT); flash = G.evoT > .55 && G.evoT < .9; if (G.evoT < .75) for (let i = 0; i < 12; i++) { const a = i / 12 * TAU + G.evoT * 5, d = (1 - q) * 90 + 12, x = R(P.x + Math.cos(a) * d), y = R(P.y - 36 + Math.sin(a) * d); c.fillStyle = '#142630'; c.fillRect(x - 3, y - 3, 7, 7); c.fillStyle = i % 3 ? i % 3 > 1 ? RD : HR : MT; c.fillRect(x - 2, y - 2, 5, 5); c.fillStyle = '#ffffff'; c.fillRect(x - 2, y - 2, 2, 1); } }
    if (!(P.inv > 0 && P.skill <= 0 && P.dash <= 0 && G.mode === 'play' && Math.floor(G.t * 18) % 2)) { if (P.awake > 0) glow(c, P.x, P.y - 36, 51 + (Math.floor(G.t * 6) % 2) * 3, RD3, .75 * Math.min(1, P.awake)); blit(c, heroSprite(r), P.x, P.y + (r.ground ? 1 : 0), fl, flash); } }
  drawShots(c); drawFx(c);
  if (G.near && G.mode === 'play') { const o = G.near, s = `${ABIL[o.k].name}: ${touch ? '흡수 버튼' : G.evo.d ? 'U / I' : 'U'} 눌러 교체`; c.font = '12px Galmuri11,sans-serif'; c.textAlign = 'left'; const tw = Math.ceil(c.measureText(s).width) + 14, x = R(clamp(o.x - tw / 2, cx + 4, cx + w - tw - 4)), y = R(o.y) - 84; c.fillStyle = '#142630'; c.fillRect(x - 1, y - 1, tw + 2, 21); c.fillStyle = '#f3e2b6'; c.fillRect(x, y, tw, 19); c.fillStyle = '#fff6da'; c.fillRect(x, y, tw, 2); c.fillStyle = '#2a2416'; c.fillText(s, x + 7, y + 14); }
  c.restore(); c.drawImage(front, R(-cam.x * 1.28), R(h + 30 + (my - cam.y) * 1.2) - front.height);
  if (G.mode === 'title') { const tall = w < h * 1.05, y = (tall ? R(h * .5) : h) - 90 + (calm ? 0 : R(Math.sin(G.t * 1.4) + 1)); blit(c, portrait(false, G.t % 4 < .14), R(w * (tall ? .5 : .74)), y); if (tall) { c.fillStyle = '#0a333d'; c.fillRect(0, y + 90, w, h); } }
  C.setTransform(1, 0, 0, 1, 0, 0); C.imageSmoothingEnabled = false; C.drawImage(low, 0, 0, w * K, h * K);
}
function drawItems(c) {
  for (const o of items) { if (o.life < 4 && Math.floor(G.t * 8) % 2) continue; const x = R(o.x), y = R(o.y + Math.sin(G.t * 4 + o.x) * 2);
    if (o.type === 'core') { glow(c, x, y, 18, RD, .8); const w = [6, 4, 1, 4][Math.floor(G.t * 8 + o.x) % 4]; pxPoly(c, [[x, y - 9], [x + w + 2, y], [x, y + 9], [x - w - 1, y]], '#142630'); pxPoly(c, [[x, y - 7], [x + w, y], [x, y + 7], [x - w, y]], RD); pxPoly(c, [[x, y - 7], [x + w * .2, y], [x, y + 2], [x - w, y]], '#ffc1a8'); }
    else if (o.type === 'heal') { glow(c, x, y, 15, MT, .9); c.fillStyle = '#142630'; c.fillRect(x - 3, y - 7, 6, 14); c.fillRect(x - 7, y - 3, 14, 6); c.fillStyle = '#ffffff'; c.fillRect(x - 2, y - 6, 4, 12); c.fillRect(x - 6, y - 2, 12, 4); c.fillStyle = MT; c.fillRect(x - 6, y + 1, 12, 1); c.fillRect(x - 2, y + 5, 4, 1); }
    else { const A = ABIL[o.k], v = y - 10, hx = (r, col) => pxPoly(c, [[x, v - r], [x + r * .9, v - r * .5], [x + r * .9, v + r * .5], [x, v + r], [x - r * .9, v + r * .5], [x - r * .9, v - r * .5]], col); glow(c, x, v, 30, A.col, 1); hx(17, '#142630'); hx(16, A.col); hx(14, '#1c3a4a'); stamp(c, o.k, x, v, A.col); } }
}
const SPAL = pal('shot', ['#ffffff', MT, '#4fc9bd', '#ffe3ef', '#7c2f63', '#d85f9c', '#b6fff0', '#f0512d', '#ffe3d6', '#fff0c9', '#ffa64a', '#d9742c', '#c6aa77', '#e0c893']);
function drawShots(c) {
  for (const s of shots) { const n = 16, ai = (R(Math.atan2(s.vy, s.vx) / TAU * n) + n) % n, a = ai / n * TAU, f = Math.floor(G.t * 14) % 3;
    if (s.kind === 'shot') blit(c, bake('shot' + ai + s.r, 40, 40, 20, 20, SPAL, m => { glow(m, 0, 0, s.r * 3, MT, .9); m.rotate(a); box(m, -s.r * 2.6, -s.r * .7, s.r * 4, s.r * 1.4, s.r, MT); box(m, -s.r, -s.r * .5, s.r * 2.2, s.r, s.r, '#ffffff'); }, null), s.x, s.y);
    else if (s.kind === 'big') blit(c, bake('big' + ai + f, 130, 130, 65, 65, SPAL, m => { glow(m, 0, 0, 42, MT); m.rotate(a); poly(m, [[-58 + f * 5, 0], [-4, -13], [-4, 13]], '#4fc9bd'); poly(m, [[-40 - f * 4, 0], [-4, -8], [-4, 8]], MT); disc(m, 0, 0, 15, MT); disc(m, 2, 0, 10, '#ffffff'); }, null), s.x, s.y);
    else if (s.kind === 'spine') blit(c, bake('spine' + ai + !!s.mine, 40, 40, 20, 20, SPAL, m => { m.rotate(a); poly(m, [[13, 0], [-9, -4.5], [-9, 4.5]], s.mine ? '#ffe3ef' : '#7c2f63'); poly(m, [[13, 0], [-9, -4.5], [-9, 0]], s.mine ? '#ffffff' : '#d85f9c'); }), s.x, s.y);
    else if (s.kind === 'orb') { const col = s.mine ? ABIL.orb.col : '#ffb0a0'; glow(c, s.x, s.y, 21 + f * 3, col); const x = s.x, y = s.y; pxDisc(c, x, y, 8, 8, '#142630'); pxDisc(c, x, y, 7, 7, s.mine ? '#4fc9bd' : '#f0512d'); pxDisc(c, x - 1, y - 1, 5, 5, s.mine ? ABIL.orb.col : '#ff8a66'); pxDisc(c, x - 2, y - 2, 2, 2, '#ffffff'); }
    else blit(c, bake('quake' + f + !!s.mine, 70, 60, 35, 52, SPAL, m => { const q = 22 + f * 4, l = s.mine; glow(m, 0, -12, 33, ABIL.quake.col, .8); m.fillStyle = l ? '#ffa64a' : '#d9742c'; m.beginPath(); m.moveTo(-27, 0); m.quadraticCurveTo(2, -6, 6, -q - 10); m.quadraticCurveTo(21, -14, 15, 0); m.fill(); m.fillStyle = l ? '#fff0c9' : '#ffa64a'; m.beginPath(); m.moveTo(-20, 0); m.quadraticCurveTo(4, -5, 7, -q); m.quadraticCurveTo(16, -12, 11, 0); m.fill(); poly(m, [[-14, 0], [-8, -13], [-2, 0]], '#c6aa77'); poly(m, [[0, 0], [8, -17], [12, 0]], '#e0c893'); }), s.x, s.y, s.vx < 0); }
}
function drawFx(c) {
  for (const p of parts) { const q = 1 - p.t / p.life, x = R(p.x), y = R(p.y); if (p.col) { const s = Math.max(1, R(p.r * 1.7 * q)); c.fillStyle = p.col; c.fillRect(x, y, s, s); } else if (q > .1) { const r = p.r < 2 ? 1 : p.r < 3.4 ? 2 : 3; c.fillStyle = '#f4fffb'; if (r === 1) c.fillRect(x, y, 2, 2); else { const n = r * 2 + (r > 2 ? 1 : 0), e = r - 1; c.fillRect(x + e, y, n + 1 - e * 2, 1); c.fillRect(x + e, y + n, n + 1 - e * 2, 1); c.fillRect(x, y + e, 1, n + 1 - e * 2); c.fillRect(x + n, y + e, 1, n + 1 - e * 2); if (e > 1) { c.fillRect(x + 1, y + 1, 1, 1); c.fillRect(x + n - 1, y + 1, 1, 1); c.fillRect(x + 1, y + n - 1, 1, 1); c.fillRect(x + n - 1, y + n - 1, 1, 1); } c.fillRect(x + 2, y + 2, 1, 1); } } }
  for (const r of rings) { const q = r.t / r.life; if (q > .72 && Math.floor(G.t * 40) % 2) continue;
    if (r.bolt) { let px = r.x, py = r.y; for (let i = 1; i <= 5; i++) { const d = r.r * i / 5, a = r.a + rnd(-.25, .25), x = r.x + Math.cos(a) * d, y = r.y + Math.sin(a) * d; pxLine(c, px, py, x, y, 3, ABIL.shock.col); pxLine(c, px + 1, py + 1, x + 1, y + 1, 1, '#ffffff'); px = x; py = y; } }
    else if (r.cut) { const a = Math.atan2(r.y2 - r.y, r.x2 - r.x), l = Math.hypot(r.x2 - r.x, r.y2 - r.y) + 34, g = 16 * (1 - q), at = (d, o) => [r.x + Math.cos(a) * d - Math.sin(a) * o, r.y + Math.sin(a) * d + Math.cos(a) * o]; pxPoly(c, [at(-12, 0), at(l * .55, -g), at(l, 0), at(l * .55, g * .5)], RD); pxPoly(c, [at(8, 0), at(l * .6, -g * .6), at(l - 6, 0), at(l * .6, g * .2)], '#ffffff'); }
    else pxRing(c, r.x, r.y, r.r * (1 - Math.pow(1 - q, 3)), r.w * (1 - q) + 1, r.col); }
}

/* ───────── 화면, 카메라 ───────── */
let touch = matchMedia('(pointer:coarse)').matches; const setTouch = () => document.body.classList.toggle('touch', touch);
function resize() { const r = $('stage').getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 3); cv.width = Math.max(1, R(r.width * d)); cv.height = Math.max(1, R(r.height * d)); camera.snap = true; }
function camera(dt) {
  const title = G.mode === 'title', port = cv.width < cv.height * 1.05; K = Math.max(1, R(Math.min(cv.height / 330, cv.width / 380))) + (title ? 1 : 0); cam.vw = Math.ceil(cv.width / K); cam.vh = Math.ceil(cv.height / K);
  let tx = P.x + (title ? 0 : P.face * 40) - cam.vw * (title && !port ? .74 : .5), ty = P.y - cam.vh * (title && port ? .34 : title ? .72 : .66);
  tx = clamp(tx, 0, W - cam.vw); ty = clamp(ty, 0, Math.max(0, H - cam.vh));
  const k = title || camera.snap ? 1 : 1 - Math.pow(.006, dt); if (dt) camera.snap = false; cam.x += (tx - cam.x) * k; cam.y += (ty - cam.y) * k;
  cam.ix = R(P.x) - R(P.x - cam.x); cam.iy = R(P.y) - R(P.y - cam.y); // 주인공이 화면에서 떨리지 않게 칸을 맞춘다
}

/* ───────── 화면 정보와 메뉴 ───────── */
const ACTS = [['awake', 'Q', '각성'], ['s1', 'U', '흡수 1'], ['s2', 'I', '흡수 2'], ['skill', 'K', '스킬'], ['dash', 'L', '대시'], ['shoot', 'J', '사격'], ['jump', 'Space', '점프']];
$('acts').innerHTML = ACTS.map(([a, k, n]) => `<button data-a="${a}" tabindex="-1" aria-label="${n}"><em></em><canvas width="16" height="16"></canvas><span><kbd>${k}</kbd><b class="nm" style="font-weight:600">${n}</b></span></button>`).join('');
$('acts').firstElementChild.insertAdjacentHTML('beforeend', '<s><u></u><u></u><u></u></s>');
const btn = {}; for (const b of $('acts').children) btn[b.dataset.a] = { b, p: b.querySelector('canvas').getContext('2d'), e: b.querySelector('em') };
const last = {}; const icon = (B, n, col = '#f4fff0') => { B.p.clearRect(0, 0, 16, 16); stamp(B.p, n, 8, 8, col); }; icon(btn.dash, 'dash'); icon(btn.jump, 'jump'); icon(btn.awake, 'awake', '#fff6da'); const set = (k, v, f) => { if (last[k] !== v) { last[k] = v; f(v); } };
function hud(dt) {
  const E = { max: maxEn() }; set('hp', Math.round(P.hp), v => $('hpBar').querySelector('b').style.transform = `scaleX(${v / 100})`); set('en', Math.round(P.en / E.max * 100), v => $('enBar').querySelector('b').style.transform = `scaleX(${v / 100})`);
  set('emax', E.max, v => $('bars').style.setProperty('--w', 230 + (v - 100) * .8 + 'px')); set('awk', G.awkN, v => { btn.awake.b.style.setProperty('--n', v); btn.awake.b.setAttribute('aria-label', `각성, 영구 상승까지 ${v}/${AWAKE.need}`); [...btn.awake.b.querySelectorAll('u')].forEach((u, i) => u.className = i < v ? 'f' : ''); });
  set('awT', P.awake > 0 ? Math.ceil(P.awake / AWAKE.time * 40) / 40 : 0, v => { btn.awake.b.classList.toggle('hot', v > 0); btn.awake.e.style.transform = `scaleY(${v ? 1 - v : 0})`; });
  set('core', `진화 · 코어 ${G.cores}`, v => $('evoBtn').textContent = v); set('rdy', BRANCH.some(b => !G.evo[b.k] && G.stat[b.k] + G.cores >= MID), v => $('evoBtn').className = v ? 'ready' : '');
  for (const j of [0, 1]) { const open = j < SLOTS[G.evo.d], k = G.slots[j], B = btn['s' + (j + 1)]; set('s' + j, !open ? 'lock' : k || 'empty', v => { icon(B, v, ABIL[v] ? ABIL[v].col : '#7fa9a8'); B.b.classList.toggle('lock', !ABIL[v]); B.b.setAttribute('aria-label', `흡수 ${j + 1}: ${ABIL[v] ? ABIL[v].name : open ? '비어 있음' : '잠김'}`); });
    set('sc' + j, k && open && P.en < abCost(k) ? 1 : 0, v => B.e.style.transform = `scaleY(${v * .75})`); }
  set('sk', G.evo.a, v => { icon(btn.skill, v ? 'skill' : 'lock', v ? '#ffb59c' : '#7fa9a8'); btn.skill.b.classList.toggle('lock', !v); }); set('gun', G.evo.e, v => icon(btn.shoot, 'shoot' + v));
  set('skc', Math.round(clamp(P.skillCd / SKILL.cd, 0, 1) * 40) / 40, v => btn.skill.e.style.transform = `scaleY(${v})`);
  for (const [a] of ACTS) set('on' + a, !!held[a], v => btn[a].b.classList.toggle('on', v));
  if (hintT > 0) { hintT -= dt; last.hint = null; } else if (G.mode === 'play') set('hint', [
    '적을 쓰러뜨리면 공격 조각이 떨어집니다. 닿으면 그 공격을 흡수해요',
    touch ? '흡수 1 버튼으로 흡수한 공격을 써 보세요' : 'U 키로 흡수한 공격을 써 보세요', (touch ? '각성 버튼을' : 'Q 키를') + ' 눌러 각성해 보세요. 에너지 한 칸을 쓰고 잠시 강해집니다',
    `적이 주는 코어를 모아 ${touch ? '위쪽 진화 버튼으로' : 'E 키로'} 스탯을 올리세요`, `스탯이 ${MID}이 되면 중간 각성합니다. 다른 계열도 올려 보세요`, ''][G.step], v => { $('hint').className = ''; $('hint').textContent = v; $('hint').hidden = !v; });
}
let pvK = null;
function openEvo() { if (G.mode !== 'play' || P.dead) return; G.mode = 'menu'; for (const k in held) held[k] = 0; P.charge = 0; $('evo').hidden = false; $('hint').hidden = true; hintT = 0; last.hint = null; renderEvo(); $('evoX').focus(); }
function closeEvo() { $('evo').hidden = true; G.mode = 'play'; document.activeElement.blur(); for (const k in edge) edge[k] = 0; }
function invest(k, n) { n = Math.min(n, G.cores, FINAL - G.stat[k]); if (n <= 0) return; G.cores -= n; tone(520, .1, 'triangle', .07, 780); if (!G.evo[k] && G.stat[k] + n >= MID) closeEvo(); addStat(k, n); if (G.mode === 'menu') renderEvo(); }
const VX = { e: [130, 34], d: [44, 176], a: [216, 176] }, TC = [130, 128.7], at = (k, q) => [lerp(TC[0], VX[k][0], q), lerp(TC[1], VX[k][1], q)], tri = f => ['e', 'a', 'd'].map(k => at(k, f(k)).join()).join(' ');
function renderEvo() {
  $('coreTx').textContent = `가진 진화 코어 ${G.cores}개. 코어 1개로 스탯이 1 오릅니다.`;
  $('tri').innerHTML = `<polygon points="${tri(() => 1)}" fill="#1c6a74" stroke="#8ff0dc" stroke-width="2"/><polygon points="${tri(() => MID / FINAL)}" fill="none" stroke="#f0e2c0" stroke-width="1.5" stroke-dasharray="4 4"/><polygon points="${tri(k => Math.max(.03, G.stat[k] / FINAL))}" fill="#f0512dcc" stroke="#ff9a7c" stroke-width="2"/>` +
    BRANCH.map(b => { const [x, y] = VX[b.k], on = G.focus === b.k; return `<g data-k="${b.k}" tabindex="0" role="button" aria-pressed="${on}" aria-label="각성 방향 ${b.name}"><rect x="${x - 24}" y="${y - 24}" width="48" height="48" fill="transparent"/><rect x="${x - 8}" y="${y - 8}" width="16" height="16" fill="${on ? '#f0512d' : '#0a333d'}" stroke="#f0e2c0" stroke-width="3"/><text x="${x}" y="${b.k === 'e' ? y - 17 : y + 28}" text-anchor="middle">「${b.name}」</text></g>`; }).join('');
  for (const g of $('tri').querySelectorAll('g')) { const f = () => { G.focus = g.dataset.k; renderEvo(); $('tri').querySelector(`[data-k=${G.focus}]`).focus({ preventScroll: true }); }; g.onclick = f; g.onkeydown = e => { if (e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); f(); } }; }
  $('focTx').textContent = `각성 ${AWAKE.need}번마다 ${BRANCH.find(b => b.k === G.focus).name}이 영구히 1 오릅니다 (지금 ${G.awkN}번). 꼭짓점을 누르면 방향이 바뀝니다.`.replace('에너지이', '에너지가');
  $('brs').innerHTML = BRANCH.map(b => { const v = G.stat[b.k], goal = v < MID ? MID : FINAL, no = !G.cores || v >= FINAL ? 'disabled' : ''; return `<div class="br" data-k="${b.k}"><div><h3>${b.name} <span>${v} / ${FINAL}</span></h3><div class="mt" role="img" aria-label="${FINAL} 중 ${v}"><b style="width:${v / FINAL * 100}%"></b><i style="left:${MID / FINAL * 100}%"></i></div><p>${v < MID ? `<strong>${MID} 중간 각성:</strong> ${b.next}` : `중간 각성 완료. ${b.per} 효과가 계속 커집니다. ${FINAL} 최종 진화 효과는 아직 정해지지 않았습니다.`}</p></div><div class="bt"><button ${no} data-n="1">+1</button><button ${no} data-n="${goal - v}">${v >= FINAL ? '최대' : goal + '까지'}</button></div></div>`; }).join('');
  for (const d of $('brs').children) { const k = d.dataset.k; d.onpointerenter = e => { if (e.pointerType === 'mouse') pvK = k; }; d.onpointerleave = () => pvK = null; for (const b of d.querySelectorAll('button')) b.onclick = () => invest(k, +b.dataset.n); }
}
let pvBg = null;
function drawPreview() { // 초상화와 전신. 전신은 옆모습과 뒷모습을 번갈아 보여 준다
  const v = $('pv'), d = Math.min(devicePixelRatio || 1, 3), w = R(v.clientWidth * d), h = R(v.clientHeight * d); if (v.width !== w || v.height !== h) { v.width = w; v.height = h; pvBg = null; }
  const c = v.getContext('2d'), tall = h > w, k = Math.max(1, Math.floor(tall ? Math.min(h / 254, w / 132) : Math.min(h / 150, w / 226))), pw = Math.ceil(w / k), ph = Math.ceil(h / k), cut = tall ? ph - 96 : ph; c.setTransform(k, 0, 0, k, 0, 0); c.imageSmoothingEnabled = false;
  if (!pvBg) { pvBg = mk(pw, ph); const q = pvBg.getContext('2d'), im = q.createImageData(pw, ph), D = new Uint32Array(im.data.buffer); for (let y = 0; y < ph; y++) for (let x = 0; x < pw; x++) D[y * pw + x] = SKY[clamp(Math.floor(soft(3 + y / ph * 5) + bay(x, y)), 0, 10)]; q.putImageData(im, 0, 0); }
  c.drawImage(pvBg, 0, 0); const px = tall ? R(pw / 2) : 68; blit(c, portrait(P.awake > 0, G.t % 4 < .14), px, cut - 90);
  if (tall) { c.drawImage(pvBg, 0, cut, pw, ph - cut, 0, cut, pw, ph - cut); c.fillStyle = '#142630'; c.fillRect(0, cut, pw, 2); }
  const x = tall ? R(pw / 2) : pw - 50, y = ph - 10; c.globalAlpha = .3; pxDisc(c, x, y + 1, 20, 3, '#0a333d'); c.globalAlpha = 1;
  const r = { ...robotView(), face: 1, aim: 0, raise: pvK === 'e' ? 1 : 0, awake: 0, vx: 0, vy: 0, ground: true, charge: 0, recoil: 0, skill: 0, land: 0, evo: pvK ? { ...G.evo, [pvK]: 1 } : G.evo }; blit(c, heroSprite(r, !pvK && G.t % 6 > 4), x - (pvK === 'e' ? 22 : 0), y);
}

/* ───────── 입력 ───────── */
const KEYS = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', Space: 'jump', KeyZ: 'jump', KeyJ: 'shoot', KeyX: 'shoot', KeyK: 'skill', KeyC: 'skill', KeyL: 'dash', ShiftLeft: 'dash', ShiftRight: 'dash', KeyQ: 'awake', KeyU: 's1', Digit1: 's1', KeyI: 's2', Digit2: 's2' };
const press = a => { held[a] = 1; edge[a] = .13; }, release = a => { held[a] = 0; };
addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code === 'KeyE' || e.code === 'Escape') { if (e.repeat) return; if (G.mode === 'menu') closeEvo(); else if (e.code === 'KeyE') openEvo(); return; }
  if (G.mode !== 'play' && G.mode !== 'evolve') return; const a = KEYS[e.code]; if (!a) return; e.preventDefault(); if (!e.repeat) press(a);
});
addEventListener('keyup', e => { const a = KEYS[e.code]; if (a) release(a); });
addEventListener('blur', () => { for (const k in held) held[k] = 0; });
addEventListener('pointerdown', e => { if (e.pointerType === 'touch' && !touch) { touch = true; setTouch(); resize(); } }, true);
addEventListener('contextmenu', e => { if (touch) e.preventDefault(); });
for (const a in btn) { const b = btn[a].b; b.onpointerdown = e => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch {} press(a); }; b.onpointerup = b.onpointercancel = () => release(a); }
{ const s = $('stick'), n = s.firstElementChild; const mv = e => { const r = s.getBoundingClientRect(); let x = (e.clientX - r.left - r.width / 2) / 50, y = (e.clientY - r.top - r.height / 2) / 50; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } stick.x = x; stick.y = y; n.style.transform = `translate(${x * 38}px,${y * 38}px)`; };
  s.onpointerdown = e => { e.preventDefault(); try { s.setPointerCapture(e.pointerId); } catch {} s.dataset.on = 1; mv(e); }; s.onpointermove = e => { if (s.dataset.on) mv(e); }; s.onpointerup = s.onpointercancel = () => { delete s.dataset.on; stick.x = stick.y = 0; n.style.transform = ''; }; }
$('start').onclick = () => { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); } catch {} G.mode = 'play'; $('title').hidden = true; $('hud').hidden = $('acts').hidden = false; $('start').blur(); tone(220, .5, 'triangle', .08, 660); };
$('evoBtn').onclick = () => { openEvo(); }; $('evoX').onclick = closeEvo;
$('snd').onclick = e => { sound = !sound; e.target.textContent = sound ? '소리 켬' : '소리 끔'; e.target.setAttribute('aria-pressed', sound); e.target.blur(); };
$('tCore').onclick = () => { G.cores += 10; renderEvo(); }; $('tReset').onclick = () => { G.evo = { e: 0, a: 0, d: 0 }; G.stat = { e: 0, a: 0, d: 0 }; G.awkN = 0; G.slots[1] = null; P.en = Math.min(P.en, 100); P.awake = P.charge = P.skillCd = 0; renderEvo(); };

/* ───────── 시작 ───────── */
let prev = 0, acc = 0; const DT = 1 / 120;
function frame(now) { const dt = Math.min(.05, (now - prev) / 1000 || 0); prev = now; acc += dt; while (acc >= DT) { tick(DT); acc -= DT; } camera(dt); drawScene(); if (G.mode !== 'title') hud(dt); if (G.mode === 'menu') drawPreview(); requestAnimationFrame(frame); }
function boot(d) {
  if (d && d.evo) { Object.assign(G.evo, d.evo); for (const k in G.stat) G.stat[k] = d.stat ? d.stat[k] | 0 : d.evo[k] ? MID : 0; G.awkN = d.awkN | 0; if (G.stat[d.focus] >= 0) G.focus = d.focus; P.en = maxEn(); G.cores = d.cores | 0; G.slots = (d.slots || []).map(k => ABIL[k] ? k : null); while (G.slots.length < 2) G.slots.push(null); G.step = d.step | 0; }
  if (document.fonts) document.fonts.load('12px Galmuri11', '흡수').catch(() => {});
  foes = spawns.map(makeFoe); setTouch(); resize(); new ResizeObserver(resize).observe($('stage')); camera.snap = true; requestAnimationFrame(frame);
}
const hot = window.claude && window.claude.hot; if (hot && hot.snapshot) hot.snapshot(() => ({ stat: G.stat, awkN: G.awkN, focus: G.focus, evo: G.evo, cores: G.cores, slots: G.slots, step: G.step }));
if (hot && hot.ready) hot.ready(boot); else boot(hot && hot.data);
window.atlantis = { G, P, hero: heroSprite, portrait, blit, bake, cache, get foes() { return foes; }, get items() { return items; }, get shots() { return shots; } }; // 디버그용
}
