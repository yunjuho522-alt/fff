'use strict';
{
const $ = id => document.getElementById(id);
const TAU = Math.PI * 2, clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + Math.random() * (b - a);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ───────── 밸런스 값: 여기 숫자만 바꾸면 손맛이 바뀝니다 ───────── */
const EVO_COST = 3;
const MOVE = { run: 235, acc: 2600, air: 1700, grav: 1700, jump: 610, jump2: 530, dash: 580, dashT: .16, dashCd: .55 };
const ENERGY = [{ max: 100, regen: 12 }, { max: 150, regen: 19 }];          // 에너지 0 / 1단계
const GUN = [{ dmg: 6, cd: .2, speed: 640, r: 4 }, { dmg: 9, cd: .17, speed: 720, r: 6 }];
const CHARGE = { time: .65, dmg: 42, cost: 14 };                            // 에너지 1단계: 모아 쏘기
const SKILL = { dmg: 45, time: .2, speed: 950, cd: 3 };                     // 공격력 1단계: 고유 스킬
const SLOTS = [1, 2];                                                       // 적응성 0 / 1단계 슬롯 수
// 적의 공격 = 흡수할 수 있는 공격
const ABIL = {
  quake: { name: '지면 파동', from: '청동 게', col: '#ffa64a', cost: 22, icon: 'M3 25h24M15 5v12m-5-5 5 5 5-5M6 21l-3 4m21-4 3 4' },
  shock: { name: '전기 방전', from: '해파리', col: '#ffe066', cost: 20, icon: 'M17 3 8 17h7l-2 10 9-14h-7z' },
  spine: { name: '가시 확산', from: '성게', col: '#ff8fbd', cost: 18, icon: 'M4 15h22M4 13 22 4M4 17l18 9M22 12l4 3-4 3' },
  orb:   { name: '추적 광구', from: '심해어', col: '#b6fff0', cost: 20, icon: 'M9 19a4 4 0 1 0 .1 0M12 17C20 15 22 10 20 4m0 0-4 4m4-4 5 3' }
};
const BRANCH = [
  { k: 'e', name: '에너지', now: '손에 쥔 작은 권총', next: '권총이 팔을 감싸는 캐논으로 변합니다. 사격 버튼을 길게 누르면 관통하는 충전탄이 나가고, 에너지 최대치가 100에서 150으로 늘어납니다.' },
  { k: 'a', name: '공격력', now: '고유 스킬 없음', next: '고유 스킬 ‘공명 참격’을 얻습니다. 조준한 방향으로 적을 베며 돌진하고, 그동안 피해를 받지 않습니다.' },
  { k: 'd', name: '적응성', now: '흡수 슬롯 1개', next: '적의 공격을 담는 슬롯이 1개에서 2개로 늘어납니다.' }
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
const G = { mode: 'title', t: 0, evo: { e: 0, a: 0, d: 0 }, cores: 0, slots: [null, null], step: 0, zoom: 1.75, shake: 0, stop: 0, evoT: 0, evoK: null };
const P = { x: 330, y: 1000, w: 22, h: 46, vx: 0, vy: 0, face: 1, ground: true, hp: 100, en: 100, inv: 0, run: 0, aim: 0, jumps: 1, coyote: 0, dash: 0, dashCd: 0, gunCd: 0, charge: 0, skill: 0, skillCd: 0, slotCd: 0, dive: false, dead: 0, recoil: 0, drop: 0, sx: 1, sy: 0, hits: null, land: 0 };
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
const chest = () => ({ x: P.x + P.face * 3, y: P.y - 28 });
// 조준은 8방향, 가까운 각도에 적이 있으면 살짝 보정
function assist(a) {
  const c = chest(); let best = .34, out = a;
  for (const f of foes) { if (f.dead) continue; const dx = f.x - c.x, dy = f.y - f.h / 2 - c.y; if (Math.hypot(dx, dy) > 480) continue;
    const d = Math.abs(Math.atan2(Math.sin(Math.atan2(dy, dx) - a), Math.cos(Math.atan2(dy, dx) - a))); if (d < best) { best = d; out = Math.atan2(dy, dx); } }
  return out;
}
function muzzle(a) { const c = chest(), l = G.evo.e ? 33 : 24; return { x: c.x + Math.cos(a) * l, y: c.y + Math.sin(a) * l }; }
function fire(big) {
  const a = assist(P.aim), m = muzzle(a), g = GUN[G.evo.e]; P.shotA = a; P.shotT = .18;
  if (big) { shots.push({ x: m.x, y: m.y, vx: Math.cos(a) * 760, vy: Math.sin(a) * 760, r: 15, dmg: CHARGE.dmg, mine: 1, kind: 'big', life: 1.1, pierce: true, hit: new Set() });
    P.en -= CHARGE.cost; P.recoil = 1; P.vx -= Math.cos(a) * 190; P.vy -= Math.sin(a) * 130; ring(m.x, m.y, 34, '#8ff0dc'); burst(m.x, m.y, '#e9fff8', 10, 220); shake(5); tone(240, .35, 'sawtooth', .08, 50); hiss(.3, .12, 1600); }
  else { shots.push({ x: m.x, y: m.y, vx: Math.cos(a) * g.speed, vy: Math.sin(a) * g.speed, r: g.r, dmg: g.dmg, mine: 1, kind: 'shot', life: .85 });
    P.recoil = .5; burst(m.x, m.y, '#ffffff', 2, 90, 2); tone(G.evo.e ? 420 : 720, .09, 'square', .035, 180); }
}
// 흡수한 공격: 적이 쓰는 것과 같은 공격을 플레이어 편으로 발동
function useAbility(i) {
  const k = G.slots[i]; if (i >= SLOTS[G.evo.d]) return toast('적응성을 1단계로 진화하면 열리는 슬롯입니다');
  if (!k) return toast('빈 슬롯입니다. 적을 쓰러뜨려 공격 조각을 얻으세요');
  if (P.slotCd > 0) return; const A = ABIL[k]; if (P.en < A.cost) { toast('에너지가 부족합니다', 1.2); return tone(140, .12, 'square', .04); }
  P.en -= A.cost; P.slotCd = .45; if (G.step === 1) G.step = 2;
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
  for (const k of ['inv', 'dashCd', 'gunCd', 'skillCd', 'slotCd', 'drop', 'shotT', 'land']) if (P[k] > 0) P[k] -= dt;
  P.recoil = Math.max(0, P.recoil - dt * 6);
  if (P.dead) { P.dead -= dt; if (P.dead <= 0) { P.dead = 0; Object.assign(P, { x: 330, y: 1000, vx: 0, vy: 0, hp: 100, en: ENERGY[G.evo.e].max, inv: 1.5 }); shots = shots.filter(s => s.mine); } return; }
  const E = ENERGY[G.evo.e], i = axis(); P.en = Math.min(E.max, P.en + E.regen * dt);
  if (i.x && P.dash <= 0 && P.skill <= 0) P.face = i.x;
  P.aim = i.y && (i.y < 0 || !P.ground) ? (i.x ? Math.atan2(i.y, i.x) : i.y * Math.PI / 2) : (P.face > 0 ? 0 : Math.PI);

  // 흡수 조각: 빈 슬롯이면 자동 장착, 가득 찼으면 슬롯 버튼으로 교체
  const near = items.find(o => o.type === 'chip' && Math.hypot(o.x - P.x, o.y - P.y + 14) < 36); G.near = near;
  if (near) { const n = SLOTS[G.evo.d], free = G.slots.findIndex((s, j) => j < n && !s); if (free >= 0) install(near, free); }
  for (const j of [0, 1]) if (take('s' + (j + 1))) { if (G.near && j < SLOTS[G.evo.d]) install(G.near, j); else useAbility(j); }

  if (take('skill')) {
    if (!G.evo.a) toast('공격력을 1단계로 진화하면 쓸 수 있는 스킬입니다');
    else if (P.skillCd <= 0) { P.skill = SKILL.time; P.skillCd = SKILL.cd; P.hits = new Set(); P.dive = false; P.dash = 0; P.sx = Math.cos(P.aim); P.sy = Math.sin(P.aim); P.ox = P.x; P.oy = P.y; tone(300, .25, 'sawtooth', .07, 1400); hiss(.2, .1, 5000); }
  }
  if (take('dash') && P.dashCd <= 0 && P.skill <= 0) { P.dash = MOVE.dashT; P.dashCd = MOVE.dashCd; P.dive = false; hiss(.16, .08, 2200); for (let k = 0; k < 6; k++) bubble(P.x - P.face * 10, P.y - rnd(6, 40)); }

  if (P.skill > 0) {
    P.skill -= dt; P.vx = P.sx * SKILL.speed; P.vy = P.sy * SKILL.speed; P.inv = Math.max(P.inv, .12);
    for (const f of foes) if (!f.dead && !P.hits.has(f) && Math.abs(f.x - P.x) < f.w / 2 + 34 && Math.abs(f.y - f.h / 2 - P.y + 23) < f.h / 2 + 34) { P.hits.add(f); hurtFoe(f, SKILL.dmg, P.sx); G.stop = .07; }
    if (P.skill <= 0) { P.vx *= .3; P.vy *= .25; rings.push({ cut: 1, x: P.ox, y: P.oy - 24, x2: P.x, y2: P.y - 24, t: 0, life: .3, col: '#ffb59c' }); }
  } else if (P.dash > 0) { P.dash -= dt; P.vx = P.face * MOVE.dash; P.vy = 0; P.inv = Math.max(P.inv, .05); if (P.dash <= 0) P.vx = P.face * MOVE.run; }
  else {
    const a = P.ground ? MOVE.acc : MOVE.air, want = P.dive ? 0 : i.x * MOVE.run; P.vx += clamp(want - P.vx, -a * dt, a * dt);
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
  P.run += Math.abs(P.vx) * dt / 15;

  // 사격: 0단계는 누르고 있으면 연사, 1단계 캐논은 누르고 있으면 충전
  if (G.evo.e) {
    if (take('shoot') && P.gunCd <= 0) { fire(false); P.gunCd = GUN[1].cd; }
    if (held.shoot) { const b = P.charge; P.charge = Math.min(1, P.charge + dt / CHARGE.time); if (b < 1 && P.charge >= 1) { ring(P.x, P.y - 24, 26, '#8ff0dc'); tone(880, .12, 'sine', .07, 1320); } }
    else { if (P.charge >= 1) { if (P.en >= CHARGE.cost) fire(true); else toast('에너지가 부족합니다', 1.2); } P.charge = 0; }
  } else if ((held.shoot || take('shoot')) && P.gunCd <= 0) { edge.shoot = 0; fire(false); P.gunCd = GUN[0].cd; }
}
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
  f.hp -= d; f.flash = .1; f.seen = 1; if (f.kind !== 'urchin') f.push = Math.sign(dir || 1) * 90; burst(f.x, f.y - f.h / 2, '#fff', 4, 130, 2.5); tone(300, .06, 'square', .03, 150);
  if (f.hp > 0) return;
  f.dead = 11; const y = f.y - f.h / 2; burst(f.x, y, ABIL[f.k].col, 20, 240, 4); ring(f.x, y, 54, ABIL[f.k].col, .4); shake(5); G.stop = .05; hiss(.3, .14, 900); tone(180, .3, 'square', .06, 40);
  items.push({ type: 'core', x: f.x, y, vx: rnd(-60, 60), vy: -260, life: 40 });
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
      if (o.type === 'core') { G.cores++; tone(660, .1, 'triangle', .07, 990); burst(o.x, o.y, '#f0512d', 6); if (G.cores === EVO_COST) toast('진화 코어 3개를 모았습니다. 진화할 수 있어요'); }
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
  if (G.mode === 'evolve') { const b = G.evoT; G.evoT += dt; if (b < .75 && G.evoT >= .75) { G.evo[G.evoK] = 1; P.en = ENERGY[G.evo.e].max; ring(P.x, P.y - 24, 130, '#fff', .6, 9); ring(P.x, P.y - 24, 90, '#f0512d', .5, 6); burst(P.x, P.y - 24, '#ffd9b0', 34, 330, 4); shake(9); tone(300, .6, 'triangle', .12, 1200); hiss(.5, .14, 3000); }
    if (G.evoT > 1.5) { G.mode = 'play'; P.inv = 1; toast({ e: '팔이 캐논으로 변했습니다. 사격을 길게 눌러 충전하세요', a: '공명 참격을 얻었습니다. ' + (touch ? '스킬 버튼으로' : 'K 키로') + ' 사용하세요', d: '두 번째 흡수 슬롯이 열렸습니다' }[G.evoK], 3.6); if (G.step < 4) G.step = Object.values(G.evo).every(Boolean) ? 4 : 3; } return; }
  if (G.mode !== 'play') return;
  if (G.stop > 0) { G.stop -= dt; return; }
  updatePlayer(dt); for (const f of foes) updateFoe(f, dt); updateShots(dt); updateItems(dt);
}

/* ───────── 그리기 도구 ───────── */
const cv = $('cv'), C = cv.getContext('2d'); let S = 1;
const glowC = {};
function glow(c, x, y, r, col, a = 1) {
  let g = glowC[col]; if (!g) { g = glowC[col] = document.createElement('canvas'); g.width = g.height = 64; const q = g.getContext('2d'), h = q.createRadialGradient(32, 32, 0, 32, 32, 32); h.addColorStop(0, col); h.addColorStop(1, col + '00'); q.fillStyle = h; q.fillRect(0, 0, 64, 64); }
  const o = c.globalAlpha; c.globalAlpha = o * a; c.drawImage(g, x - r, y - r, r * 2, r * 2); c.globalAlpha = o;
}
const box = (c, x, y, w, h, r, col) => { c.fillStyle = col; c.beginPath(); c.roundRect(x, y, w, h, r); c.fill(); };
const disc = (c, x, y, r, col) => { c.fillStyle = col; c.beginPath(); c.arc(x, y, Math.max(0, r), 0, TAU); c.fill(); };
const line = (c, pts, w, col) => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.stroke(); };
const poly = (c, pts, col) => { c.fillStyle = col; c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.closePath(); c.fill(); };
// 두 마디 관절
function joint(x1, y1, x2, y2, l, bend) { const dx = x2 - x1, dy = y2 - y1, d = Math.min(Math.hypot(dx, dy), l * 2 - .1) || .1, h = Math.sqrt(l * l - d * d / 4), n = Math.hypot(dx, dy) || 1; return [x1 + dx / n * d / 2 + dy / n * h * bend, y1 + dy / n * d / 2 - dx / n * h * bend]; }

/* ───────── 로봇: 진화 상태가 그대로 겉모습이 됩니다 ───────── */
const IV = '#fbf3df', IV2 = '#cfc3a6', IV3 = '#9c937e', RD = '#f0512d', RD2 = '#b5341a', DK = '#1d3a42', MT = '#8ff0dc';
function drawRobot(c, r) {
  c.save(); c.translate(r.x, r.y); c.scale(r.face, 1); if (r.land > 0) c.scale(1 + r.land * .9, 1 - r.land * .9); c.lineCap = c.lineJoin = 'round';
  const a = r.face > 0 ? r.aim : Math.PI - r.aim, moving = r.ground && Math.abs(r.vx) > 30, bob = moving ? Math.abs(Math.sin(r.run)) * 2 : Math.sin(r.t * 2.4) * .7, lean = clamp(r.vx * r.face / 235, -1, 2.4) * .12;
  const foot = p => !r.ground ? [r.vy < 0 ? -3 + p * 5 : -2 + p * 7, r.vy < 0 ? -3 - (p > 0 ? 6 : 0) : -1 - (p > 0 ? 4 : 0)] : moving ? [Math.cos(r.run + (p > 0 ? 0 : Math.PI)) * 11, -Math.max(0, -Math.sin(r.run + (p > 0 ? 0 : Math.PI))) * 9] : [p * 5.5, 0];
  const leg = (p, up, lo, ft) => { const f = foot(p), hx = p * 2.6, hy = -18 + bob * .5, k = joint(hx, hy, f[0], f[1] - 4, 8.8, 1); line(c, [[hx, hy], k], 6, up); line(c, [k, [f[0], f[1] - 5]], 7, lo); poly(c, [[f[0] - 5, f[1]], [f[0] - 4, f[1] - 5], [f[0] + 3, f[1] - 6], [f[0] + 8.5, f[1] - 2], [f[0] + 8.5, f[1]]], ft); };
  leg(-1, IV3, IV3, DK);
  c.translate(0, -18 + bob); c.rotate(lean); c.translate(0, 18);
  // 등: 흡수 슬롯 포드 (적응성 0단계 1개, 1단계 2개)
  const pod = (x, y, rot, k) => { c.save(); c.translate(x, y); c.rotate(rot); box(c, -13, -4, 15, 8, 4, IV3); box(c, -13, -4, 15, 4, 3, IV2); if (k) glow(c, -11, 0, 13, ABIL[k].col, .9); disc(c, -11, 0, 3.6, DK); disc(c, -11, 0, 2.6, k ? ABIL[k].col : '#3f7078'); c.restore(); };
  pod(-7, -30, r.evo.d ? .5 : .15, r.slots[0]); if (r.evo.d) pod(-7, -24, -.35, r.slots[1]);
  // 뒤쪽 팔 (공격력 1단계: 공명 칼날)
  const sw = r.skill > 0 ? 9 : moving ? Math.cos(r.run) * 7 : -2, sh = [-3, -30], ha = r.skill > 0 ? [14, -27] : [sh[0] + sw, -17], el = joint(sh[0], sh[1], ha[0], ha[1], 7.5, -1);
  line(c, [sh, el, ha], 5.5, IV3);
  if (r.evo.a) { c.save(); c.translate(ha[0], ha[1]); c.rotate(r.skill > 0 ? 0 : 2.5); const L = r.skill > 0 ? 36 : 21; c.fillStyle = '#ffb59c'; c.beginPath(); c.moveTo(-4, -4); c.quadraticCurveTo(L * .6, -8, L, 1); c.quadraticCurveTo(L * .5, 1, -4, 4); c.fill(); c.fillStyle = RD; c.beginPath(); c.moveTo(-4, -1); c.quadraticCurveTo(L * .5, -1, L, 1); c.quadraticCurveTo(L * .5, 2, -4, 5); c.fill(); c.restore(); box(c, ha[0] - 4, ha[1] - 4, 8, 8, 3, RD2); }
  // 몸통
  box(c, -8, -20, 15, 6, 3, DK);
  c.fillStyle = IV2; c.beginPath(); c.moveTo(-10, -34); c.quadraticCurveTo(-11, -20, -6, -18); c.lineTo(6, -18); c.quadraticCurveTo(11, -22, 10, -34); c.closePath(); c.fill();
  c.fillStyle = IV; c.beginPath(); c.moveTo(-6, -35); c.quadraticCurveTo(-7, -23, -1, -20); c.lineTo(6, -20); c.quadraticCurveTo(11, -23, 10, -35); c.closePath(); c.fill();
  poly(c, [[-9.5, -35], [10, -35], [10.4, -30], [3, -25], [-9.8, -29]], RD);
  glow(c, 4, -28, 9, MT, .7); disc(c, 4, -28, 3.4, DK); disc(c, 4, -28, 2.3, MT);
  // 머리
  box(c, -4, -38, 8, 5, 2, DK);
  c.fillStyle = IV2; c.beginPath(); c.roundRect(-10, -52, 21, 16, [8, 8, 6, 6]); c.fill(); c.fillStyle = IV; c.beginPath(); c.roundRect(-6, -52, 17, 13, [6, 8, 4, 5]); c.fill();
  box(c, -1, -48, 13.5, 8, 3.5, DK); const bl = Math.sin(r.t * 1.3) > .985 ? .8 : 4.4; box(c, 3, -46 + (4.4 - bl) / 2, 2.6, bl, 1.2, MT); box(c, 8, -46 + (4.4 - bl) / 2, 2.6, bl, 1.2, MT);
  disc(c, -5, -43, 3.6, RD); disc(c, -5, -43, 1.5, RD2); line(c, [[-6, -51], [-9, -58]], 1.8, IV3); disc(c, -9, -59, 2, RD);
  if (r.evo.a) poly(c, [[-2, -52], [-9, -58], [6, -56], [10, -51]], RD);
  // 앞쪽 팔과 총 (에너지 0단계 권총, 1단계 캐논)
  const s2 = [1, -30]; c.save(); c.translate(s2[0], s2[1]); c.rotate(a - lean); const k = -r.recoil * 4;
  if (r.evo.e) {
    line(c, [[0, 0], [8 + k, 1]], 7, IV2); c.translate(8 + k, 0);
    c.fillStyle = IV2; c.beginPath(); c.moveTo(-3, -6); c.lineTo(8, -9); c.lineTo(21, -8); c.lineTo(21, 8); c.lineTo(8, 9); c.lineTo(-3, 6); c.closePath(); c.fill();
    c.fillStyle = IV; c.beginPath(); c.moveTo(-3, -6); c.lineTo(8, -9); c.lineTo(21, -8); c.lineTo(21, 1); c.lineTo(-3, 1); c.closePath(); c.fill();
    poly(c, [[2, -7.4], [8, -9], [8, 9], [2, 7.4]], RD); box(c, 10, -11.5, 8, 4, 1.5, DK); box(c, 11, -2, 7, 4, 2, MT);
    box(c, 20, -9.5, 5, 19, 2, DK); glow(c, 26, 0, 9 + r.charge * 16, MT, .5 + r.charge * .5); box(c, 23, -6, 3, 12, 1.5, MT);
    if (r.charge > .15) { disc(c, 31, 0, r.charge * 9, MT); disc(c, 31, 0, r.charge * 5.5, '#fff'); }
  } else {
    line(c, [[0, 0], [7 + k, 3], [13 + k, 1]], 5.5, IV); disc(c, 13 + k, 1, 3.4, DK);
    box(c, 11.5 + k, -1, 4, 7, 1.5, IV3); box(c, 11 + k, -4, 12, 5, 1.5, DK); box(c, 19 + k, -3, 4, 3, 1, MT);
  }
  c.restore(); disc(c, s2[0], s2[1], 5.2, IV2); disc(c, s2[0] + .8, s2[1] - .8, 4.2, RD);
  c.restore();
}
function legFront(c, r) { // 앞다리는 몸통보다 먼저 보이도록 따로
  c.save(); c.translate(r.x, r.y); c.scale(r.face, 1); c.lineCap = c.lineJoin = 'round';
  const moving = r.ground && Math.abs(r.vx) > 30, bob = moving ? Math.abs(Math.sin(r.run)) * 2 : Math.sin(r.t * 2.4) * .7;
  const f = !r.ground ? (r.vy < 0 ? [2, -9] : [5, -5]) : moving ? [Math.cos(r.run) * 11, -Math.max(0, -Math.sin(r.run)) * 9] : [5.5, 0], hx = 2.6, hy = -18 + bob * .5, k = joint(hx, hy, f[0], f[1] - 4, 8.8, 1);
  line(c, [[hx, hy], k], 6.5, IV2); line(c, [k, [f[0], f[1] - 5]], 7.5, IV); disc(c, k[0], k[1], 3, RD); poly(c, [[f[0] - 5, f[1]], [f[0] - 4, f[1] - 5], [f[0] + 3, f[1] - 6], [f[0] + 9, f[1] - 2], [f[0] + 9, f[1]]], RD); c.restore();
}
const robotView = () => ({ x: P.x, y: P.y, face: P.shotT > 0 && Math.abs(Math.cos(P.shotA)) > .1 ? Math.sign(Math.cos(P.shotA)) : P.face, aim: P.shotT > 0 ? P.shotA : P.aim, vx: P.vx, vy: P.vy, ground: P.ground, run: P.run, t: G.t, evo: G.evo, slots: G.slots, charge: G.evo.e ? P.charge : 0, recoil: P.recoil, skill: P.skill, land: Math.max(0, P.land) });

/* ───────── 적 그리기 ───────── */
function drawFoe(c, f) {
  c.save(); c.translate(f.x, f.y); c.lineCap = c.lineJoin = 'round'; const q = f.st === 'tell' ? clamp(f.t / f.tellT, 0, 1) : 0, col = ABIL[f.k].col, jit = q ? Math.sin(f.t * 60) * q * 1.5 : 0; c.translate(jit, 0); c.scale(f.face, 1);
  if (q) glow(c, 0, -f.h / 2, 34 + q * 34, col, q * .8);
  if (f.kind === 'crab') {
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const w = Math.sin(f.ph * 9 + i * 2 + s) * 3; line(c, [[s * (10 + i * 4), -12], [s * (20 + i * 6), -16 + i * 3], [s * (22 + i * 6) + w, 0]], 4, '#7a4a22'); }
    c.fillStyle = '#a5672c'; c.beginPath(); c.ellipse(0, -13, 27, 11, 0, 0, TAU); c.fill(); c.fillStyle = '#d6934a'; c.beginPath(); c.moveTo(-26, -14); c.bezierCurveTo(-24, -38, 24, -38, 26, -14); c.closePath(); c.fill(); c.fillStyle = '#f0bd74'; c.beginPath(); c.moveTo(-8, -31); c.bezierCurveTo(8, -36, 22, -28, 23, -18); c.bezierCurveTo(16, -28, 4, -30, -8, -31); c.fill();
    line(c, [[-16, -17], [-16, -23], [-8, -23], [-8, -19], [-12, -19]], 1.8, '#8a5426'); line(c, [[-3, -17], [-3, -24], [5, -24], [5, -19], [1, -19]], 1.8, '#8a5426');
    disc(c, 14, -15, 4.5, '#1d3a42'); disc(c, 15, -15, 2.4, q ? '#fff' : col);
    for (const s of [-1, 1]) { const y = -12 - q * 34; line(c, [[s * 22, -15], [s * 33, y + 4]], 5, '#a5672c'); c.save(); c.translate(s * 35, y); c.rotate(s * (.2 + q * -1.2)); c.fillStyle = '#e8792f'; c.beginPath(); c.arc(0, 0, 10, -.9, 4.3); c.lineTo(0, 0); c.fill(); c.restore(); }
  } else if (f.kind === 'jelly') {
    const p = Math.sin(f.ph * 4) * 2.5; for (let i = -3; i <= 3; i++) { c.strokeStyle = i % 2 ? '#ffd9f0' : '#d58ad0'; c.lineWidth = i % 2 ? 2 : 3.5; c.beginPath(); c.moveTo(i * 5, -20); c.quadraticCurveTo(i * 6 + Math.sin(f.ph * 3 + i) * 7, -6, i * 5 + Math.sin(f.ph * 3 + i + 1) * 7, 8 + (i % 2 ? 6 : 0)); c.stroke(); }
    c.fillStyle = '#c56fc2'; c.beginPath(); c.moveTo(-21 - p, -18); c.bezierCurveTo(-20, -50 + p, 20, -50 + p, 21 + p, -18); c.quadraticCurveTo(14, -23, 7, -18); c.quadraticCurveTo(0, -23, -7, -18); c.quadraticCurveTo(-14, -23, -21 - p, -18); c.fill(); c.fillStyle = '#f0b4e4'; c.beginPath(); c.moveTo(-4, -40 + p); c.bezierCurveTo(12, -41 + p, 17, -32, 17, -25); c.bezierCurveTo(11, -34, 4, -37, -4, -40 + p); c.fill();
    glow(c, 0, -28, 13, col, .9); disc(c, 0, -28, 4, '#fff6c4'); disc(c, 9, -25, 2.6, '#4a1f52');
  } else if (f.kind === 'urchin') {
    c.translate(0, -17); for (let i = 0; i < 16; i++) { const a = i / 16 * TAU + Math.sin(f.ph) * .05, l = 25 + (i % 2) * 5 + q * 7; poly(c, [[Math.cos(a - .13) * 12, Math.sin(a - .13) * 12], [Math.cos(a) * l, Math.min(17, Math.sin(a) * l)], [Math.cos(a + .13) * 12, Math.sin(a + .13) * 12]], i % 2 ? '#7c2f63' : '#b04482'); }
    disc(c, 0, 0, 16, '#5c2150'); disc(c, 3, -3, 12, '#83316c'); disc(c, 5, 0, 7, '#ffe3ef'); disc(c, 7.5, 0, 3.6 + q * 2, '#3b1033'); disc(c, 9, -1.5, 1.2, '#fff');
  } else {
    const tl = Math.sin(f.ph * 7) * 5; poly(c, [[-14, -16], [-32, -28 + tl], [-28, -16 + tl * .5], [-32, -4 + tl]], '#23656f'); c.fillStyle = '#113f4c'; c.beginPath(); c.ellipse(0, -16, 23, 15, 0, 0, TAU); c.fill(); c.fillStyle = '#2f7f88'; c.beginPath(); c.ellipse(-2, -21, 19, 9, .1, 0, TAU); c.fill();
    poly(c, [[-8, -29], [2, -40], [9, -28]], '#23656f'); c.fillStyle = '#0a2a33'; c.beginPath(); c.moveTo(24, -14); c.quadraticCurveTo(10, -13, 7, -9); c.quadraticCurveTo(14, -1, 22, -7); c.fill(); for (let i = 0; i < 4; i++) poly(c, [[10 + i * 3.4, -12.5], [12.5 + i * 3.4, -13], [11.4 + i * 3.4, -7.5]], '#f0e2c0');
    disc(c, 11, -20, 4.6, '#f0e2c0'); disc(c, 12.5, -20, 2.3, '#0a2a33'); c.strokeStyle = '#2f7f88'; c.lineWidth = 2; c.beginPath(); c.moveTo(4, -29); c.quadraticCurveTo(14, -48, 26, -38); c.stroke(); glow(c, 26, -37, 17 + q * 12, col); disc(c, 26, -37, 4.5 + q * 2, '#fff');
  }
  if (f.flash > 0) { c.globalAlpha = .55; c.fillStyle = '#fff'; c.beginPath(); c.ellipse(0, f.kind === 'urchin' ? 0 : -f.h / 2, f.w / 2, f.h / 2, 0, 0, TAU); c.fill(); }
  c.restore();
  if (f.hp < f.max) { const w = 40; box(c, f.x - w / 2, f.y - f.h - 22, w, 5, 2, '#06282f'); box(c, f.x - w / 2, f.y - f.h - 22, w * Math.max(0, f.hp / f.max), 5, 2, col); }
}

/* ───────── 배경: 한 번 만들어 두고 층마다 다르게 스크롤 ───────── */
let seed = 7; const sr = (a = 0, b = 1) => { seed = (seed * 16807) % 2147483647; return a + seed / 2147483647 * (b - a); };
function temple(p, x, w, h) { p.rect(x - 14, -10, w + 28, 12); p.rect(x - 7, -20, w + 14, 12); const n = Math.round(w / 34), cw = 13; for (let i = 0; i <= n; i++) { const cx = x + (w - cw) * i / n; p.rect(cx, -h, cw, h - 18); p.rect(cx - 3, -h, cw + 6, 6); } p.rect(x - 9, -h - 16, w + 18, 17); p.moveTo(x - 15, -h - 16); p.lineTo(x + w / 2, -h - 16 - w * .2); p.lineTo(x + w + 15, -h - 16); p.closePath(); }
function dome(p, x, w, h) { p.rect(x, -h, w, h); p.rect(x - 8, -h - 8, w + 16, 9); p.moveTo(x, -h - 8); p.bezierCurveTo(x, -h - w * .75, x + w, -h - w * .75, x + w, -h - 8); p.closePath(); p.rect(x + w / 2 - 3, -h - w * .75, 6, w * .3); }
function tower(p, x, w, h) { p.moveTo(x, 0); p.lineTo(x + w * .14, -h); p.lineTo(x + w * .86, -h); p.lineTo(x + w, 0); p.closePath(); p.rect(x, -h - 8, w, 9); p.moveTo(x + w * .1, -h - 8); p.lineTo(x + w / 2, -h - 8 - w * 1.3); p.lineTo(x + w * .9, -h - 8); p.closePath(); }
function arch(p, x, w, h) { p.moveTo(x, 0); p.lineTo(x, -h); p.lineTo(x + w, -h); p.lineTo(x + w, 0); p.lineTo(x + w - 18, 0); p.lineTo(x + w - 18, -h * .45); p.bezierCurveTo(x + w - 18, -h * .95, x + 18, -h * .95, x + 18, -h * .45); p.lineTo(x + 18, 0); p.closePath(); }
function kelp(p, x, h, w) { p.moveTo(x - w, 0); for (let i = 1; i <= 6; i++) { const y = -h * i / 6, s = i % 2 ? 1 : -1; p.quadraticCurveTo(x + s * w * 2.4, y + h / 12, x + (6 - i) / 6 * -w * .4, y); } for (let i = 5; i >= 0; i--) { const y = -h * i / 6, s = i % 2 ? 1 : -1; p.quadraticCurveTo(x + s * w * 1.1 + w, y - h / 12, x + w * (6 - i) / 6 + 1, y); } p.closePath(); }
const layers = [];
{ let p = new Path2D(); for (let x = -80; x < 1500;) { const k = sr(), w = sr(70, 170); if (k < .4) temple(p, x, w, sr(80, 150)); else if (k < .7) dome(p, x, w * .8, sr(70, 180)); else tower(p, x, 46, sr(190, 310)); x += w + sr(10, 46); } layers.push({ p, f: .16, col: '#6cc4b5', base: .8 });
  p = new Path2D(); for (let x = -60; x < 2100;) { const k = sr(), w = sr(120, 240); if (k < .45) temple(p, x, w, sr(120, 190)); else if (k < .75) arch(p, x, w * .7, sr(110, 200)); else dome(p, x, w * .6, sr(120, 200)); x += w + sr(50, 160); } layers.push({ p, f: .34, col: '#41a09c', base: .92 });
  p = new Path2D(); for (let x = 0; x < 2700; x += sr(90, 260)) { if (sr() < .55) for (let i = 0; i < 4; i++) kelp(p, x + i * 17, sr(70, 210), sr(4, 8)); else { const h = sr(60, 200); p.rect(x, -h, 26, h); p.rect(x - 6, -h - 8, 38, 9); } } layers.push({ p, f: .62, col: '#2a7f84', base: 1.04 }); }
const front = new Path2D(); for (let x = -100; x < 4200; x += sr(180, 420)) { for (let i = 0; i < 3; i++) kelp(front, x + i * 24, sr(50, 120), sr(7, 12)); front.moveTo(x - 50, 0); front.quadraticCurveTo(x + 20, -sr(40, 80), x + 100, 0); front.closePath(); }
// 유적 지형 장식
const joints = new Path2D(), key = new Path2D(), cols = new Path2D(), flute = new Path2D(), coral = [new Path2D(), new Path2D(), new Path2D()];
for (const s of solids.slice(2)) {
  for (let y = s.y + 34, r = 0; y < s.y + s.h - 6; y += 38, r++) { joints.moveTo(s.x, y); joints.lineTo(s.x + s.w, y); for (let x = s.x + (r % 2 ? 40 : 80); x < s.x + s.w - 10; x += 80) { joints.moveTo(x, y); joints.lineTo(x, Math.min(y + 38, s.y + s.h)); } }
  for (let x = s.x + 8; x + 18 < s.x + s.w; x += 22) { const y = s.y + 12; key.moveTo(x, y + 13); key.lineTo(x, y); key.lineTo(x + 14, y); key.lineTo(x + 14, y + 9); key.lineTo(x + 6, y + 9); key.lineTo(x + 6, y + 5); }
}
for (const s of plats) { for (const x of [s.x + 16, s.x + s.w - 34]) { const g = groundBelow(x + 9, s.y); cols.rect(x, s.y + 14, 18, g - s.y - 14); cols.rect(x - 5, s.y + 14, 28, 7); cols.rect(x - 5, g - 8, 28, 8); for (const d of [5, 9, 13]) { flute.moveTo(x + d, s.y + 24); flute.lineTo(x + d, g - 11); } } }
for (const s of [...solids.slice(2), ...plats]) for (let x = s.x + sr(10, 60); x < s.x + s.w - 14; x += sr(50, 170)) { const p = coral[Math.floor(sr(0, 3))], h = sr(9, 22); for (let i = -2; i <= 2; i++) { p.moveTo(x, s.y + 1); p.quadraticCurveTo(x + i * 3, s.y - h * .5, x + i * 5, s.y - h * (1 - Math.abs(i) * .17)); } }

function drawScene() {
  const w = cam.vw, h = cam.vh, c = C; c.setTransform(S, 0, 0, S, 0, 0); c.lineCap = c.lineJoin = 'round';
  const depth = clamp(cam.y / 800, 0, 1), bg = c.createLinearGradient(0, -h * depth * .5, 0, h * 1.25); bg.addColorStop(0, '#d8f5d9'); bg.addColorStop(.35, '#93dcc8'); bg.addColorStop(.7, '#4fb0ab'); bg.addColorStop(1, '#22757d'); c.fillStyle = bg; c.fillRect(0, 0, w, h);
  c.fillStyle = '#ffffff'; for (let i = 0; i < 6; i++) { const x = w * (i * .2) - cam.x * .06 % 60 + (calm ? 0 : Math.sin(G.t * .3 + i * 1.7) * 18), q = 26 + i % 3 * 22; c.globalAlpha = .1 + (i % 2) * .05; c.beginPath(); c.moveTo(x, -10); c.lineTo(x + q, -10); c.lineTo(x + q - h * .35 + 20, h); c.lineTo(x - h * .35 - 40, h); c.fill(); } c.globalAlpha = 1;
  const my = H - h;
  for (const l of layers) { const by = h * l.base + (my - cam.y) * l.f * .55; c.save(); c.translate(-cam.x * l.f, by); c.fillStyle = l.col; c.fill(l.p); c.restore(); c.fillStyle = l.col; c.fillRect(0, by - 1, w, Math.max(0, h - by + 2)); }
  const sx = rnd(-1, 1) * G.shake * .6, sy = rnd(-1, 1) * G.shake * .6; c.save(); c.translate(-cam.x + sx, -cam.y + sy);
  // 상승 해류
  for (const v of vents) { const g = c.createLinearGradient(0, v.y0, 0, v.y1); g.addColorStop(0, '#ffffff00'); g.addColorStop(1, '#e9fff880'); c.fillStyle = g; c.fillRect(v.x, v.y0, v.w, v.y1 - v.y0); }
  c.fillStyle = '#86bfae'; c.fill(cols); c.strokeStyle = '#5f9f97'; c.lineWidth = 1.6; c.stroke(flute);
  c.lineWidth = 3; ['#f0512d', '#ff9fb4', '#1f6f6a'].forEach((k, i) => { c.strokeStyle = k; c.stroke(coral[i]); });
  for (const s of solids) { const g = c.createLinearGradient(0, s.y, 0, s.y + 210); g.addColorStop(0, '#dccb9f'); g.addColorStop(.35, '#a79c78'); g.addColorStop(1, '#2b5f62'); c.fillStyle = g; c.fillRect(s.x, s.y, s.w, s.h + (s.h > 200 ? 200 : 0)); }
  c.strokeStyle = '#5b573f45'; c.lineWidth = 1.6; c.stroke(joints); c.strokeStyle = '#a07f45'; c.lineWidth = 2; c.stroke(key);
  for (const s of solids.slice(2)) box(c, s.x - 3, s.y, s.w + 6, 7, 2, '#fdf3d6');
  for (const s of plats) { box(c, s.x, s.y, s.w, 14, 2, '#cdb988'); box(c, s.x - 4, s.y, s.w + 8, 7, 2, '#fdf3d6'); box(c, s.x + 6, s.y + 14, s.w - 12, 3, 0, '#8d8059'); }
  for (const v of vents) { c.fillStyle = '#1d3a42'; c.beginPath(); c.ellipse(v.x + v.w / 2, v.y1, v.w / 2, 5, 0, 0, TAU); c.fill(); }
  c.fillStyle = '#0a333d38'; for (const b of [P, ...foes]) if (!b.dead) { let g = groundBelow(b.x, b.y); for (const s of plats) if (b.x > s.x && b.x < s.x + s.w && s.y >= b.y - 2 && s.y < g) g = s.y; const d = g - b.y; if (d < 160) { c.beginPath(); c.ellipse(b.x, g + 2, (b.w * .6 + 4) * (1 - d / 220), 3.5, 0, 0, TAU); c.fill(); } }
  for (const f of foes) if (!f.dead && f.x > cam.x - 90 && f.x < cam.x + w + 90) drawFoe(c, f);
  drawItems(c); 
  if (!P.dead) { const r = robotView();
    if (P.skill > 0 || P.dash > 0) { const ux = P.skill > 0 ? P.sx : P.face, uy = P.skill > 0 ? P.sy : 0; for (let i = 4; i > 0; i--) { c.globalAlpha = .2 - i * .035; const g = { ...r, x: r.x - ux * i * 17, y: r.y - uy * i * 17 }; drawRobot(c, g); } c.globalAlpha = 1; }
    if (G.mode === 'evolve') { const q = clamp(G.evoT / .75, 0, 1); glow(c, P.x, P.y - 24, 50 + q * 70, '#fff1c9', G.evoT < .75 ? q : 1.5 - G.evoT); if (G.evoT < .75) for (let i = 0; i < 10; i++) { const a = i / 10 * TAU + G.evoT * 5, d = (1 - q) * 95 + 14; c.save(); c.translate(P.x + Math.cos(a) * d, P.y - 24 + Math.sin(a) * d); c.rotate(a * 2); box(c, -5, -3, 10, 6, 1.5, i % 2 ? RD : IV); c.restore(); } }
    if (!(P.inv > 0 && P.skill <= 0 && P.dash <= 0 && G.mode === 'play' && Math.floor(G.t * 18) % 2)) { drawRobot(c, r); legFront(c, r); } }
  drawShots(c); drawFx(c);
  if (G.near && G.mode === 'play') { const o = G.near, s = `${ABIL[o.k].name}: ${touch ? '흡수 버튼' : G.evo.d ? 'U / I' : 'U'} 눌러 교체`; c.font = '600 13px "IBM Plex Sans KR",sans-serif'; c.textAlign = 'center'; const tw = c.measureText(s).width + 18, tx = clamp(o.x, cam.x + tw / 2 + 6, cam.x + w - tw / 2 - 6); box(c, tx - tw / 2, o.y - 78, tw, 23, 5, '#f0e2c0'); c.fillStyle = '#2a2416'; c.fillText(s, tx, o.y - 62); }
  c.restore();
  c.save(); c.translate(-cam.x * 1.28, h + 34 + (my - cam.y) * 1.2); c.fillStyle = '#0f4852'; c.fill(front); c.restore();
}
function drawItems(c) {
  for (const o of items) { if (o.life < 4 && Math.floor(G.t * 8) % 2) continue; const y = o.y + Math.sin(G.t * 4 + o.x) * 2;
    if (o.type === 'core') { glow(c, o.x, y, 20, RD, .7); c.save(); c.translate(o.x, y); c.rotate(G.t * 1.5); poly(c, [[0, -8], [7, 0], [0, 8], [-7, 0]], RD); poly(c, [[0, -8], [7, 0], [0, 0]], '#ffc1a8'); c.restore(); }
    else if (o.type === 'heal') { glow(c, o.x, y, 14, MT, .8); box(c, o.x - 2, y - 6, 4, 12, 1, '#fff'); box(c, o.x - 6, y - 2, 12, 4, 1, '#fff'); }
    else { const A = ABIL[o.k]; glow(c, o.x, y - 10, 32, A.col, .9); c.save(); c.translate(o.x, y - 10); poly(c, [[0, -17], [15, -8], [15, 8], [0, 17], [-15, 8], [-15, -8]], DK); c.strokeStyle = A.col; c.lineWidth = 2; c.stroke(); c.scale(.62, .62); c.translate(-15, -15); c.lineWidth = 3; c.stroke(icons[o.k]); c.restore(); } }
}
const icons = {}; for (const k in ABIL) icons[k] = new Path2D(ABIL[k].icon);
function drawShots(c) {
  for (const s of shots) { const a = Math.atan2(s.vy, s.vx); c.save(); c.translate(s.x, s.y);
    if (s.kind === 'shot') { c.rotate(a); glow(c, 0, 0, s.r * 3.4, MT, .8); box(c, -s.r * 2.6, -s.r * .7, s.r * 4, s.r * 1.4, s.r, '#fff'); }
    else if (s.kind === 'big') { c.rotate(a); glow(c, -4, 0, 44, MT); poly(c, [[-52, 0], [-4, -12], [-4, 12]], MT); disc(c, 0, 0, 15, MT); disc(c, 2, 0, 10, '#fff'); }
    else if (s.kind === 'spine') { c.rotate(a); glow(c, 0, 0, 13, ABIL.spine.col, .7); poly(c, [[12, 0], [-9, -4], [-9, 4]], s.mine ? '#ffe3ef' : '#7c2f63'); poly(c, [[12, 0], [-9, -4], [-9, 0]], s.mine ? '#fff' : '#d85f9c'); }
    else if (s.kind === 'orb') { glow(c, 0, 0, 24, s.mine ? ABIL.orb.col : '#ffb0a0'); disc(c, 0, 0, 7, s.mine ? '#fff' : '#f0512d'); disc(c, -1.5, -1.5, 3.4, s.mine ? ABIL.orb.col : '#ffe3d6'); }
    else { const d = Math.sign(s.vx), q = 24 + Math.sin(G.t * 30) * 4; c.scale(d, 1); glow(c, 0, -12, 34, ABIL.quake.col, .7); c.fillStyle = s.mine ? '#fff0c9' : ABIL.quake.col; c.beginPath(); c.moveTo(-26, 0); c.quadraticCurveTo(2, -6, 6, -q - 10); c.quadraticCurveTo(20, -14, 14, 0); c.fill(); poly(c, [[-14, 0], [-8, -14], [-2, 0]], '#cdb988'); poly(c, [[0, 0], [8, -18], [12, 0]], '#dccb9f'); }
    c.restore(); }
}
function drawFx(c) {
  for (const p of parts) { const q = 1 - p.t / p.life; if (p.col) { c.globalAlpha = Math.min(1, q * 2); disc(c, p.x, p.y, p.r * q, p.col); } else { c.globalAlpha = Math.min(1, q * 3) * .75; c.strokeStyle = '#f4fffb'; c.lineWidth = 1.1; c.beginPath(); c.arc(p.x, p.y, p.r, 0, TAU); c.stroke(); } } c.globalAlpha = 1;
  for (const r of rings) { const q = r.t / r.life; c.globalAlpha = 1 - q;
    if (r.bolt) { const pts = [[r.x, r.y]]; for (let i = 1; i <= 5; i++) { const d = r.r * i / 5, a = r.a + rnd(-.25, .25); pts.push([r.x + Math.cos(a) * d, r.y + Math.sin(a) * d]); } line(c, pts, 5, ABIL.shock.col); line(c, pts, 2, '#fff'); }
    else if (r.cut) { const a = Math.atan2(r.y2 - r.y, r.x2 - r.x), l = Math.hypot(r.x2 - r.x, r.y2 - r.y), g = 15 * (1 - q); c.save(); c.translate(r.x, r.y); c.rotate(a); c.fillStyle = RD; c.beginPath(); c.moveTo(-10, 0); c.quadraticCurveTo(l * .6, -g * 2, l + 34, 0); c.quadraticCurveTo(l * .6, g, -10, 0); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.moveTo(10, 0); c.quadraticCurveTo(l * .6, -g, l + 30, 0); c.quadraticCurveTo(l * .6, g * .4, 10, 0); c.fill(); c.restore(); }
    else { c.strokeStyle = r.col; c.lineWidth = r.w * (1 - q) + .5; c.beginPath(); c.arc(r.x, r.y, r.r * (1 - Math.pow(1 - q, 3)), 0, TAU); c.stroke(); } } c.globalAlpha = 1;
}

/* ───────── 화면, 카메라 ───────── */
let touch = matchMedia('(pointer:coarse)').matches; const setTouch = () => document.body.classList.toggle('touch', touch);
function resize() { const r = $('stage').getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2); cv.width = Math.max(1, Math.round(r.width * d)); cv.height = Math.max(1, Math.round(r.height * d)); }
function camera(dt) {
  G.zoom += ((G.mode === 'title' ? 1.75 : G.mode === 'evolve' ? 1.45 : 1) - G.zoom) * (1 - Math.pow(.02, dt));
  const base = Math.min(cv.height / 480, cv.width / 430); S = base * G.zoom; cam.vw = cv.width / S; cam.vh = cv.height / S;
  const port = cv.width < cv.height * 1.05, title = G.mode === 'title';
  let tx = P.x + (title ? 0 : P.face * 50) - cam.vw * (title && !port ? .74 : .5), ty = P.y - cam.vh * (title && port ? .34 : title ? .72 : .64);
  tx = cam.vw > W ? (W - cam.vw) / 2 : clamp(tx, 0, W - cam.vw); ty = clamp(ty, 0, Math.max(0, H - cam.vh));
  const k = title || camera.snap ? 1 : 1 - Math.pow(.006, dt); camera.snap = false; cam.x += (tx - cam.x) * k; cam.y += (ty - cam.y) * k;
}

/* ───────── 화면 정보와 메뉴 ───────── */
const ACTS = [['s1', 'U', '흡수 1'], ['s2', 'I', '흡수 2'], ['skill', 'K', '스킬'], ['dash', 'L', '대시'], ['shoot', 'J', '사격'], ['jump', 'Space', '점프']];
const IC = { empty: 'M15 4l10 6v10l-10 6-10-6V10z', lock: 'M8 14h14v11H8zM11 14v-4a4 4 0 0 1 8 0v4', skill: 'M4 26 22 4c4 8 0 16-12 18M4 20l6 6', dash: 'M4 9h10M2 15h12M4 21h10M17 7l8 8-8 8', shoot0: 'M4 10h20v6H13l-2 9H6l1-9H4z', shoot1: 'M3 11l6-3h12v14H9l-6-3zM21 6h4v18h-4zM9 8v14', jump: 'M6 15l9-9 9 9M6 24l9-9 9 9' };
$('acts').innerHTML = ACTS.map(([a, k, n]) => `<button data-a="${a}" tabindex="-1" aria-label="${n}"><em></em><svg viewBox="0 0 30 30"><path/></svg><span><kbd>${k}</kbd><b class="nm" style="font-weight:600">${n}</b></span></button>`).join('');
const btn = {}; for (const b of $('acts').children) btn[b.dataset.a] = { b, p: b.querySelector('path'), e: b.querySelector('em') };
const last = {}; btn.dash.p.setAttribute('d', IC.dash); btn.jump.p.setAttribute('d', IC.jump); const set = (k, v, f) => { if (last[k] !== v) { last[k] = v; f(v); } };
function hud(dt) {
  const E = ENERGY[G.evo.e]; set('hp', Math.round(P.hp), v => $('hpBar').querySelector('b').style.transform = `scaleX(${v / 100})`); set('en', Math.round(P.en / E.max * 100), v => $('enBar').querySelector('b').style.transform = `scaleX(${v / 100})`);
  set('emax', E.max, v => $('bars').style.setProperty('--w', v === 100 ? '250px' : '320px'));
  const left = BRANCH.some(b => !G.evo[b.k]); set('core', `진화 · 코어 ${G.cores}`, v => $('evoBtn').textContent = v); set('rdy', left && G.cores >= EVO_COST, v => $('evoBtn').className = v ? 'ready' : '');
  for (const j of [0, 1]) { const open = j < SLOTS[G.evo.d], k = G.slots[j], B = btn['s' + (j + 1)]; set('s' + j, !open ? 'lock' : k || 'empty', v => { B.p.setAttribute('d', ABIL[v] ? ABIL[v].icon : IC[v]); B.b.style.color = ABIL[v] ? ABIL[v].col : ''; B.b.classList.toggle('lock', !ABIL[v]); B.b.setAttribute('aria-label', `흡수 ${j + 1}: ${ABIL[v] ? ABIL[v].name : open ? '비어 있음' : '잠김'}`); });
    set('sc' + j, k && open && P.en < ABIL[k].cost ? 1 : 0, v => B.e.style.transform = `scaleY(${v * .75})`); }
  set('sk', G.evo.a, v => { btn.skill.p.setAttribute('d', v ? IC.skill : IC.lock); btn.skill.b.classList.toggle('lock', !v); }); set('gun', G.evo.e, v => btn.shoot.p.setAttribute('d', IC['shoot' + v]));
  set('skc', Math.round(clamp(P.skillCd / SKILL.cd, 0, 1) * 40) / 40, v => btn.skill.e.style.transform = `scaleY(${v})`);
  for (const [a] of ACTS) set('on' + a, !!held[a], v => btn[a].b.classList.toggle('on', v));
  if (hintT > 0) { hintT -= dt; last.hint = null; } else if (G.mode === 'play') set('hint', [
    '적을 쓰러뜨리면 공격 조각이 떨어집니다. 닿으면 그 공격을 흡수해요',
    touch ? '흡수 1 버튼으로 흡수한 공격을 써 보세요' : 'U 키로 흡수한 공격을 써 보세요', touch ? '코어 3개를 모아 위쪽 진화 버튼을 누르세요' : '코어 3개를 모아 E 키로 진화하세요', '코어를 더 모아 다른 계열도 진화하세요', ''][G.step], v => { $('hint').className = ''; $('hint').textContent = v; $('hint').hidden = !v; });
}
let pvK = null;
function openEvo() { if (G.mode !== 'play' || P.dead) return; G.mode = 'menu'; for (const k in held) held[k] = 0; P.charge = 0; $('evo').hidden = false; $('hint').hidden = true; hintT = 0; last.hint = null; renderEvo(); $('evoX').focus(); }
function closeEvo() { $('evo').hidden = true; G.mode = 'play'; document.activeElement.blur(); for (const k in edge) edge[k] = 0; }
function renderEvo() {
  $('coreTx').textContent = `가진 진화 코어 ${G.cores}개. 1단계 진화에는 ${EVO_COST}개가 듭니다.`;
  $('brs').innerHTML = BRANCH.map(b => { const on = G.evo[b.k]; return `<div class="br" data-k="${b.k}"><div><h3>${b.name}<span class="st" role="img" aria-label="3단계 중 ${on}단계"><i class="${on ? 'f' : 'x'}"></i><i class="x"></i><i class="x"></i></span></h3><p>${on ? '1단계 완료. ' : `현재: ${b.now}. 1단계: `}${b.next}</p></div><button ${on || G.cores < EVO_COST ? 'disabled' : ''}>${on ? '진화함' : G.cores < EVO_COST ? '코어 부족' : '진화하기'}</button></div>`; }).join('');
  for (const d of $('brs').children) { const k = d.dataset.k; d.onpointerenter = () => pvK = k; d.onpointerleave = () => pvK = null; d.onfocusin = () => pvK = k; d.querySelector('button').onclick = () => { if (G.cores < EVO_COST || G.evo[k]) return; G.cores -= EVO_COST; closeEvo(); G.mode = 'evolve'; G.evoT = 0; G.evoK = k; P.vx = P.vy = 0; tone(120, .75, 'sawtooth', .06, 700); }; }
}
function drawPreview() {
  const v = $('pv'), d = Math.min(devicePixelRatio || 1, 2), w = Math.round(v.clientWidth * d), h = Math.round(v.clientHeight * d); if (v.width !== w || v.height !== h) { v.width = w; v.height = h; }
  const c = v.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, w, h); const k = Math.min(h / 78, w / 84); c.setTransform(k, 0, 0, k, w / 2 - 6 * k, h / 2 + 32 * k); c.fillStyle = '#0a333d50'; c.beginPath(); c.ellipse(0, 1, 26, 4, 0, 0, TAU); c.fill();
  const r = { ...robotView(), x: 0, y: 0, face: 1, aim: 0, vx: 0, vy: 0, ground: true, charge: 0, recoil: 0, skill: 0, land: 0, evo: pvK ? { ...G.evo, [pvK]: 1 } : G.evo }; drawRobot(c, r); legFront(c, r);
}

/* ───────── 입력 ───────── */
const KEYS = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', Space: 'jump', KeyZ: 'jump', KeyJ: 'shoot', KeyX: 'shoot', KeyK: 'skill', KeyC: 'skill', KeyL: 'dash', ShiftLeft: 'dash', ShiftRight: 'dash', KeyU: 's1', Digit1: 's1', KeyI: 's2', Digit2: 's2' };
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
$('tCore').onclick = () => { G.cores += 3; renderEvo(); }; $('tReset').onclick = () => { G.evo = { e: 0, a: 0, d: 0 }; G.slots[1] = null; P.en = Math.min(P.en, 100); P.charge = P.skillCd = 0; renderEvo(); };

/* ───────── 시작 ───────── */
let prev = 0, acc = 0; const DT = 1 / 120;
function frame(now) { const dt = Math.min(.05, (now - prev) / 1000 || 0); prev = now; acc += dt; while (acc >= DT) { tick(DT); acc -= DT; } camera(dt); drawScene(); if (G.mode !== 'title') hud(dt); if (G.mode === 'menu') drawPreview(); requestAnimationFrame(frame); }
function boot(d) {
  if (d && d.evo) { Object.assign(G.evo, d.evo); G.cores = d.cores | 0; G.slots = (d.slots || []).map(k => ABIL[k] ? k : null); while (G.slots.length < 2) G.slots.push(null); G.step = d.step | 0; }
  foes = spawns.map(makeFoe); setTouch(); resize(); new ResizeObserver(resize).observe($('stage')); camera.snap = true; requestAnimationFrame(frame);
}
const hot = window.claude && window.claude.hot; if (hot && hot.snapshot) hot.snapshot(() => ({ evo: G.evo, cores: G.cores, slots: G.slots, step: G.step }));
if (hot && hot.ready) hot.ready(boot); else boot(hot && hot.data);
window.atlantis = { G, P, get foes() { return foes; }, get items() { return items; }, get shots() { return shots; } }; // 디버그용
}
