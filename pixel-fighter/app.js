// ===== Input, CPU AI, sound, menus, main loop =====
{
const $ = id => document.getElementById(id);
const cv = $('cv'), ctx = cv.getContext('2d');
const lo = document.createElement('canvas'); lo.width = W; lo.height = H;
const lctx = lo.getContext('2d'), img = lctx.createImageData(W, H);
const fb = new Buf(W, H); fb.p = new Uint32Array(img.data.buffer);
const BG = makeBG();

// ---------- sound ----------
const AU = { c: null, on: true, nb: null };
function auInit() {
  if (AU.c) { if (AU.c.state === 'suspended') AU.c.resume(); return; }
  try {
    const c = new (window.AudioContext || window.webkitAudioContext)(); AU.c = c;
    AU.m = c.createGain(); AU.m.gain.value = .45; AU.m.connect(c.destination);
    AU.nb = c.createBuffer(1, c.sampleRate, c.sampleRate); const d = AU.nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  } catch (e) { AU.c = null; }
}
function tone(type, f0, f1, dur, vol, at = 0) {
  const c = AU.c, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur); o.connect(g); g.connect(AU.m); o.start(t); o.stop(t + dur + .02);
}
function nz(dur, f0, f1, vol, q = 1) {
  const c = AU.c, t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
  s.buffer = AU.nb; f.type = 'bandpass'; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur); s.connect(f); f.connect(g); g.connect(AU.m); s.start(t); s.stop(t + dur);
}
const SFX = {
  swing: () => nz(.12, 2600, 700, .3, 1.3), swingH: () => nz(.2, 2000, 260, .4, 1),
  hit: () => { tone('square', 190, 60, .1, .22); nz(.08, 1400, 400, .35, .8); },
  hitH: () => { tone('square', 130, 40, .2, .28); nz(.16, 900, 180, .45, .7); },
  hitB: () => { tone('sawtooth', 90, 28, .5, .35); nz(.4, 700, 90, .55, .6); },
  block: () => { tone('triangle', 1500, 900, .08, .22); tone('square', 2400, 2100, .05, .06); },
  jump: () => tone('square', 280, 620, .08, .07), dash: () => nz(.16, 500, 2600, .22, .8), land: () => tone('sine', 130, 45, .14, .35),
  super: () => { tone('sawtooth', 220, 880, .5, .12); tone('square', 330, 1320, .5, .08); nz(.5, 300, 3200, .2, .5); },
  ko: () => { tone('sawtooth', 220, 40, .9, .28); nz(.7, 900, 80, .45, .5); },
  round: () => { tone('square', 440, 440, .09, .1); tone('square', 660, 660, .12, .1, .12); },
  fight: () => { tone('square', 523, 523, .25, .1); tone('square', 784, 784, .25, .08); tone('square', 1046, 1046, .3, .06, .05); },
  clink: () => tone('triangle', 2700, 2600, .2, .16)
};
const sfx = n => { if (AU.c && AU.on && SFX[n]) try { SFX[n](); } catch (e) {} };

// ---------- input ----------
const MAP1 = { KeyA: 'l', KeyD: 'r', KeyW: 'u', KeyS: 'd', KeyJ: 'a', KeyK: 's', KeyL: 'x', ShiftLeft: 'dash', Space: 'u' };
const MAP2 = { ArrowLeft: 'l', ArrowRight: 'r', ArrowUp: 'u', ArrowDown: 'd', Numpad1: 'a', Numpad2: 's', Numpad3: 'x', Numpad0: 'dash',
  Comma: 'a', Period: 's', Slash: 'x', ShiftRight: 'dash' };
const ALT1 = { ArrowLeft: 'l', ArrowRight: 'r', ArrowUp: 'u', ArrowDown: 'd', KeyZ: 'a', KeyX: 's', KeyC: 'x', KeyV: 'dash' };
const held = [{}, {}];
function route(code) {
  if (!G) return null;
  if (MAP1[code]) return [0, MAP1[code]];
  if (G.o.mode === '2p') { if (MAP2[code]) return [1, MAP2[code]]; }
  else if (ALT1[code]) return [0, ALT1[code]];
  return null;
}
function pressAct(p, act) {
  if (!G || paused) return;
  const F = G.f[p], k = act === 'u' ? 'j' : act === 'dash' ? 'd' : act;
  if (k in F.buf) F.buf[k] = G.frame;
}
addEventListener('keydown', e => {
  if ((e.code === 'Escape' || e.code === 'KeyP') && G && screen === 'game') { e.preventDefault(); togglePause(); return; }
  if (screen !== 'game') return;
  const r = route(e.code); if (!r) return;
  e.preventDefault(); auInit();
  if (!e.repeat) { held[r[0]][r[1]] = 1; pressAct(r[0], r[1]); }
});
addEventListener('keyup', e => { const r = route(e.code); if (r) held[r[0]][r[1]] = 0; });
addEventListener('blur', () => { held[0] = {}; held[1] = {}; });
// touch pad -> player 1
for (const b of document.querySelectorAll('[data-k]')) {
  const act = b.dataset.k;
  const on = e => { e.preventDefault(); auInit(); b.classList.add('on'); held[0][act] = 1; pressAct(0, act); try { b.setPointerCapture(e.pointerId); } catch (x) {} };
  const off = e => { b.classList.remove('on'); held[0][act] = 0; };
  b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('lostpointercapture', off);
  b.addEventListener('contextmenu', e => e.preventDefault());
}
// gamepads
const padPrev = [{}, {}];
function pollPads() {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  let n = 0;
  for (const pd of pads) {
    if (!pd || n > 1) continue;
    const p = G && G.o.mode === '2p' ? n : 0, B = i => pd.buttons[i] && pd.buttons[i].pressed, ax = pd.axes;
    const s = { l: ax[0] < -.4 || B(14), r: ax[0] > .4 || B(15), u: ax[1] < -.55 || B(12) || B(0), d: ax[1] > .55 || B(13), a: B(2), s: B(3), dash: B(1) || B(4), x: B(5) || B(7) };
    const pv = padPrev[n];
    for (const k in s) { if (s[k] && !pv[k]) pressAct(p, k); if (s[k] !== pv[k]) held[p]['pad' + k] = s[k] ? 1 : 0; }
    padPrev[n] = s; n++;
  }
}
const H_ = (p, k) => held[p][k] || held[p]['pad' + k];

// ---------- CPU ----------
class AI {
  constructor(F, lvl) { this.F = F; this.lvl = lvl; this.tick = 0; this.mx = 0; this.guardT = 0; this.seen = null; this.wait = 0; this.wantDown = 0; }
  act(k) { const F = this.F; F.buf[k] = F.G.frame; }
  think() {
    const F = this.F, O = F.opp, G = F.G, lv = [{ re: 24, gd: .12, ag: .35 }, { re: 13, gd: .45, ag: .6 }, { re: 6, gd: .78, ag: .85 }][this.lvl];
    const inp = { l: 0, r: 0, u: 0, d: 0 };
    if (G.phase !== 'fight') return inp;
    const dx = O.x - F.x, adx = Math.abs(dx), dy = O.y - F.y, dir = Math.sign(dx) || 1, R = Math.random;
    const reach = F.key === 'sera' ? 46 : 32;
    // guarding against attacks
    if (O.state === 'attack' && O.move !== this.seen) { this.seen = O.move; if (adx < 90 && R() < lv.gd) this.guardT = -lv.re; }
    if (O.state !== 'attack') this.seen = null;
    if (this.guardT < 0) { this.guardT++; if (this.guardT === 0) this.guardT = 22; }
    else if (this.guardT > 0) { this.guardT--; if (F.ground && (NEUTRAL.has(F.state) || F.state === 'block')) { inp.d = 1; return inp; } }
    // combo follow-ups
    if (F.state === 'attack') {
      const mv = F.move;
      if (mv.chain && F.hitAny && R() < .25 + lv.ag * .5) this.act('a');
      else if (mv.chain && !F.hitAny && R() < .06 * lv.ag) this.act('a');
      if (mv.cancel && F.hitAny && F.mf > mv.cancel[0] && R() < .05 * lv.ag) { if (F.meter >= 100 && R() < .5) this.act('x'); else { if (O.state === 'tumble' && O.y < F.y - 20) inp.u = 1; this.act('s'); } }
      return inp;
    }
    if (!NEUTRAL.has(F.state) && F.state !== 'dash') return inp;
    if (--this.tick > 0) { inp.l = this.mx < 0; inp.r = this.mx > 0; inp.d = this.wantDown; return inp; }
    this.tick = Math.round(lv.re * (.5 + R())); this.mx = 0; this.wantDown = 0;
    // super
    if (F.meter >= 100 && R() < .3 * lv.ag && (F.key === 'sera' || (adx < 140 && Math.abs(dy) < 30))) { this.act('x'); return inp; }
    // anti-air / juggle
    if (O.state === 'tumble' && adx < 44 && dy < -12 && R() < lv.ag) { inp.u = 1; this.act('s'); this.tick = 4; return inp; }
    // vertical chase
    if (dy < -34 && adx < 110) {
      this.mx = dir;
      if (F.ground) this.act('j'); else if (F.jumps > 0 && F.vy > -1) this.act('j');
      if (!F.ground && adx < 40 && R() < lv.ag) this.act('a');
      this.tick = 8; inp.l = this.mx < 0; inp.r = this.mx > 0; return inp;
    }
    if (dy > 30 && F.ground && F.y < FLOOR) { this.wantDown = 1; inp.d = 1; this.act('j'); this.mx = dir; this.tick = 6; return inp; }
    if (!F.ground && adx < 40 && dy > -10 && R() < lv.ag * .7) { this.act('a'); return inp; }
    // ground spacing
    if (adx > reach + 10) {
      this.mx = dir;
      if (adx > 140 && R() < .12) this.act('d');
      else if (adx > 60 && adx < 120 && R() < .14 * lv.ag) this.act('s');
      else if (adx > 50 && adx < 110 && R() < .08) { this.act('j'); this.tick = 12; }
    } else {
      const r = R();
      if (O.state === 'kd' || O.state === 'getup') this.mx = -dir * (r < .5 ? 1 : 0);
      else if (r < lv.ag * .8) this.act('a');
      else if (r < lv.ag * .9) { inp.u = 1; this.act('s'); }
      else if (r < .93) this.mx = -dir;
      else this.act('d');
    }
    inp.l = this.mx < 0; inp.r = this.mx > 0;
    return inp;
  }
}

// ---------- game & screens ----------
let G = null, ais = [null, null], screen = 'title', paused = false;
const sel = { mode: 'cpu', p1: 'kai', p2: 'sera', diff: 1 };
function newGame(o) {
  G = new Game(Object.assign({ sfx: o.demo ? null : sfx, onEnd: o.demo ? () => newGame(o) : showEnd }, o));
  ais = [o.ai0 != null ? new AI(G.f[0], o.ai0) : null, o.ai1 != null ? new AI(G.f[1], o.ai1) : null];
}
function show(id) { for (const s of ['menu', 'sel', 'pause', 'end']) $(s).hidden = s !== id; $('stage').classList.toggle('panel', id === 'sel' || id === 'pause' || id === 'end'); }
function goTitle() {
  screen = 'title'; paused = false; show('menu');
  newGame({ mode: 'cpu', p1: Math.random() < .5 ? 'kai' : 'sera', p2: Math.random() < .5 ? 'sera' : 'kai', ai0: 1, ai1: 1, demo: 1 });
  $('menu').querySelector('button').focus({ preventScroll: true });
}
function goSel(mode) {
  if (mode) sel.mode = mode; screen = 'sel'; show('sel');
  $('p2lab').textContent = sel.mode === 'cpu' ? 'CPU' : sel.mode === 'train' ? '연습 상대' : '2P';
  $('diffRow').hidden = sel.mode !== 'cpu';
  renderSel(); save();
}
function start() {
  auInit(); screen = 'game'; paused = false; show(null);
  newGame({ mode: sel.mode, p1: sel.p1, p2: sel.p2, ai1: sel.mode === 'cpu' ? sel.diff : null });
  save(); cv.focus({ preventScroll: true });
}
function togglePause() {
  paused = !paused; show(paused ? 'pause' : null);
  if (paused) $('pause').querySelector('button').focus({ preventScroll: true });
}
function showEnd(g) {
  const w = g.matchWinner;
  $('endMsg').textContent = !w ? '무승부' : (g.o.mode === 'cpu' && w.id === 1 ? 'CPU' : (w.id + 1) + 'P') + ' 승리 · ' + w.ch.name;
  setTimeout(() => { if (G === g) { show('end'); $('end').querySelector('button').focus({ preventScroll: true }); } }, 600);
}
function renderSel() {
  for (const p of ['p1', 'p2']) for (const b of document.querySelectorAll(`[data-pick="${p}"]`)) b.setAttribute('aria-pressed', b.dataset.c === sel[p]);
  for (const b of document.querySelectorAll('[data-diff]')) b.setAttribute('aria-pressed', +b.dataset.diff === sel.diff);
}
for (const b of document.querySelectorAll('[data-mode]')) b.onclick = () => { auInit(); goSel(b.dataset.mode); };
for (const b of document.querySelectorAll('[data-pick]')) b.onclick = () => { sel[b.dataset.pick] = b.dataset.c; renderSel(); save(); };
for (const b of document.querySelectorAll('[data-diff]')) b.onclick = () => { sel.diff = +b.dataset.diff; renderSel(); save(); };
$('go').onclick = start; $('back').onclick = goTitle;
$('resume').onclick = togglePause; $('again').onclick = start;
for (const id of ['toSel', 'toSel2']) $(id).onclick = () => goSel();
for (const id of ['toTitle', 'toTitle2']) $(id).onclick = goTitle;
$('mute').onclick = () => { auInit(); AU.on = !AU.on; $('mute').setAttribute('aria-pressed', !AU.on); $('mute').textContent = AU.on ? '소리 켜짐' : '소리 꺼짐'; };
$('pauseBtn').onclick = () => { if (screen === 'game') togglePause(); };

// ---------- motion previews on the select screen ----------
const PV = {};
for (const c of document.querySelectorAll('canvas[data-pv]')) {
  const key = c.dataset.pv, ch = CHARS[key], b = new Buf(c.width, c.height), id = c.getContext('2d').createImageData(c.width, c.height);
  b.p = new Uint32Array(id.data.buffer);
  const list = ['idle', 'j1', 'j2', 'j3', 'skill', 'up', 'air', 'super'];
  PV[key] = { c, b, id, ch, list, i: 0, f: 0, chain: chainNew(ch.scarf ? 7 : 6, 3, 0, 0), lab: c.parentElement.querySelector('.mv') };
}
const PVBG = col('#2a0f24'), PVFL = col('#4a1a3c');
function drawPreviews() {
  for (const k in PV) {
    const v = PV[k], ch = v.ch, name = v.list[v.i];
    const keys = name === 'idle' ? ch.anims.idle : ch.moves[name].anim;
    const len = name === 'idle' ? 60 : animLen(keys) + 14;
    const pose = name === 'idle' ? sample(keys, v.f, 1) : sample(keys, Math.min(v.f, animLen(keys)));
    const air = name === 'air', j = solve(pose, ch.look, !air);
    const rx = v.b.w / 2, ry = v.b.h - 12 - (air ? 12 : 0);
    const anc = ch.scarf ? j.neck : hp(j, -4, 2);
    chainStep(v.chain, anc[0], anc[1], 1, v.f);
    v.b.clear(PVBG); rect(v.b, 0, v.b.h - 12, v.b.w, 12, PVFL); rect(v.b, 0, v.b.h - 12, v.b.w, 1, col('#ff9a6a'));
    const s = renderSprite(j, ch.look, 1, 0, { pts: v.chain.pts.map(p => ({ x: p.x, y: p.y })), c: ch.scarf ? ch.look.acc : ch.look.hair, cd: ch.scarf ? ch.look.accD : ch.look.hairD },
      name === 'super' && inR(v.f, ch.moves.super.hideW));
    blit(v.b, s, rx - SOX, ry - SOY);
    v.c.getContext('2d').putImageData(v.id, 0, 0);
    if (v.f === 0 && v.lab) v.lab.textContent = name === 'idle' ? '자세' : ch.moves[name].name;
    if (++v.f >= len) { v.f = 0; v.i = (v.i + 1) % v.list.length; }
  }
}

// ---------- render to screen ----------
function fit() {
  const r = cv.getBoundingClientRect(), d = Math.min(3, devicePixelRatio || 1);
  const w = Math.round(r.width * d), h = Math.round(r.height * d);
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
}
function present() {
  fit();
  lctx.putImageData(img, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(lo, 0, 0, cv.width, cv.height);
  const k = G && G.cutin;
  if (k && k.t < 40 && k.t > 2) {
    const s = cv.width / W, fs = Math.round(22 * s);
    ctx.font = `${fs}px "Do Hyeon", "Noto Sans KR", sans-serif`; ctx.textBaseline = 'middle';
    ctx.textAlign = k.side ? 'right' : 'left';
    const x = k.side ? cv.width - 24 * s - (40 - k.t) * s * .4 : 24 * s + (40 - k.t) * s * .4, y = 96 * s;
    ctx.lineWidth = 4 * s; ctx.strokeStyle = '#160a14'; ctx.strokeText(k.name, x, y); ctx.fillStyle = '#fff'; ctx.fillText(k.name, x, y);
  }
}

// ---------- main loop ----------
let acc = 0, last = performance.now(), slowTick = 0;
function tick() {
  pollPads();
  if (screen === 'sel') drawPreviews();
  if (!G || paused) return;
  for (let p = 0; p < 2; p++) {
    const F = G.f[p];
    if (ais[p]) F.in = ais[p].think();
    else if (G.o.mode === 'train' && p === 1) F.in = { d: trainGuard() };
    else F.in = { l: H_(p, 'l'), r: H_(p, 'r'), u: H_(p, 'u'), d: H_(p, 'd') };
  }
  if (G.slow > 0) { G.slow--; if (++slowTick % 3) return; }
  G.step();
}
function frame(now) {
  acc += Math.min(100, now - last); last = now;
  while (acc >= 1000 / 60) { acc -= 1000 / 60; tick(); }
  if (G) { G.draw(fb, BG); present(); }
  requestAnimationFrame(frame);
}
const trainGuard = () => $('tguard').checked ? 1 : 0;

// ---------- move list ----------
const INPUT = { j1: 'J', j2: 'J J', j3: 'J J J', air: '공중 J', skill: 'K', up: 'W + K', super: 'L (SP 가득)' };
$('moves').innerHTML = Object.entries(CHARS).map(([k, c]) => `<section><h3>${c.name} <small>${c.title}</small></h3><ul>${
  Object.entries(c.moves).map(([m, v]) => `<li><span>${v.name}</span><kbd>${INPUT[m]}</kbd></li>`).join('')}</ul></section>`).join('');

// ---------- keep selections across page reloads ----------
function save() { try { window.claude?.hot?.snapshot?.(() => ({ sel })); } catch (e) {} }
const boot = d => { if (d && d.sel) Object.assign(sel, d.sel); renderSel(); goTitle(); requestAnimationFrame(frame); };
window.claude?.hot?.ready ? window.claude.hot.ready(boot) : boot(window.claude?.hot?.data ?? {});
window.__dbg = () => G;
window.__sim = (n, o) => { if (o) { screen = 'game'; show(null); newGame(o); } for (let i = 0; i < n; i++) { tick(); if (G) G.draw(fb, BG); } return G; };
}
