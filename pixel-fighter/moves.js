// ===== Characters: keyframed motions + frame data =====
// hit: f=[first,last] active frames, box=[x,y,w,h] from feet (facing right), kb=[x,y] knockback, stun, stop (hitstop)
const BIG = [-480, -300, 960, 420];

function commonAnims(B, wGuard, wDash) {
  const p = o => P(o, B);
  return {
    idle: [[26, p({})], [26, p({ hy: -14, t: B.t + 3, fa1: B.fa1 - 5, w: B.w - 4 })]],
    walk: [
      [7, p({ t: B.t + 6, fl1: 36, fl2: 2, bl1: -30, bl2: -26 })], [7, p({ t: B.t + 6, fl1: 8, fl2: -22, bl1: -4, bl2: -2 })],
      [7, p({ t: B.t + 6, fl1: -30, fl2: -26, bl1: 36, bl2: 2 })], [7, p({ t: B.t + 6, fl1: -4, fl2: -2, bl1: 8, bl2: -22 })]],
    jump: [[1, p({ hy: -16, t: 4, fl1: 72, fl2: -12, bl1: 4, bl2: -72, fa1: B.fa1 + 40, fa2: B.fa2 + 30, w: B.w + 30 })]],
    fall: [[1, p({ fl1: 32, fl2: 10, bl1: -30, bl2: -22, fa1: B.fa1 + 25, ba1: -80, ba2: -60, t: 2 })]],
    flip: [[9, p({ fl1: 100, fl2: -20, bl1: 70, bl2: -40, t: 30, rot: 0 }), 'lin'], [9, p({ fl1: 100, fl2: -20, bl1: 70, bl2: -40, t: 30, rot: 180 }), 'lin'], [1, p({ fl1: 100, fl2: -20, bl1: 70, bl2: -40, t: 30, rot: 360 })]],
    land: [[6, p({ hy: -11, t: 18, fl1: 48, fl2: -26, bl1: -46, bl2: -14 })]],
    dash: [[1, p({ t: 42, hy: -12, fl1: 62, fl2: 8, bl1: -62, bl2: -34, fa1: -45, fa2: -25, ba1: -60, ba2: -40, w: wDash })]],
    guard: [[1, p(wGuard)]],
    block: [[1, p(Object.assign({}, wGuard, { t: -14, hx: -2 }))]],
    hit: [[3, p({ t: -24, hd: -14, hx: -3, fa1: -30, fa2: -10, ba1: -70, ba2: -40, w: 225 })], [12, p({ t: -14, hd: -8, hx: -2, fa1: -20, fa2: 0, ba1: -50, ba2: -20, w: 210 })]],
    tumble: [[1, p({ rot: -40, t: -20, hd: -10, fl1: 40, fl2: 62, bl1: -10, bl2: 30, fa1: -120, fa2: -90, ba1: -150, ba2: -120, w: 250 })]],
    kd: [[1, p({ rot: -90, t: 0, hy: -4, fl1: 14, fl2: 4, bl1: -6, bl2: -4, fa1: -20, fa2: -10, ba1: -10, ba2: 0, w: -40 })]],
    getup: [[10, p({ rot: -90, t: 0, hy: -4, fl1: 14, fl2: 4, bl1: -6, bl2: -4, fa1: -20, fa2: -10, w: -40 })], [10, p({ hy: -10, t: 32, fl1: 82, fl2: -10, bl1: -62, bl2: 0, fa1: 20, fa2: 40, w: 60 })], [1, p({})]],
    ko: [[1, p({ rot: -90, t: 0, hy: -4, fl1: 14, fl2: 4, bl1: -6, bl2: -4, fa1: -20, fa2: -10, ba1: -10, ba2: 0, w: -40 })]],
  };
}

const KAI_B = P({});
const kp = o => P(o, KAI_B);
const SERA_B = P({ t: 4, fa1: 45, fa2: 86, ba1: 35, ba2: 95, w: 98 });
const sp = o => P(o, SERA_B);

const CHARS = {
  kai: {
    name: '카이', tag: 'KAI', title: '진홍 머플러의 검객', look: LOOKS.kai, speed: 1.75, jump: 6.7, scarf: true,
    anims: Object.assign(commonAnims(KAI_B, { hy: -11, t: -4, fl1: 52, fl2: -22, bl1: -42, bl2: -4, fa1: 70, fa2: 150, ba1: 40, ba2: 120, w: 176 }, -118), {
      win: [[20, kp({ t: -6, fa1: 165, fa2: 178, w: 182, ba1: -24, ba2: 18 })], [20, kp({ t: -3, hy: -14, fa1: 160, fa2: 172, w: 178, ba1: -20, ba2: 24 })]]
    }),
    moves: {
      j1: {
        name: '횡베기', anim: [
          [5, kp({ t: -4, hx: -1, fa1: 150, fa2: 175, w: 205, ba1: -30, ba2: 10 })],
          [3, kp({ t: 20, hx: 3, fa1: 95, fa2: 95, w: 95, ba1: -40, ba2: -20, fl1: 40, fl2: -10, bl1: -40 }), 'lin'],
          [4, kp({ t: 26, hx: 4, fa1: 50, fa2: 30, w: 15, ba1: -50, ba2: -30, fl1: 45, fl2: -15, bl1: -45 })],
          [10, kp({ t: 18, hx: 3, fa1: 45, fa2: 50, w: 40, fl1: 40, fl2: -10, bl1: -40 })]],
        hits: [{ f: [5, 8], box: [2, -36, 32, 32], dmg: 40, kb: [2.2, -0.6], stun: 18, stop: 5 }],
        vel: [[1, 1.6]], chain: ['j2', 7, 21], cancel: [6, 21], trail: [4, 9], sfx: [[4, 'swing']]
      },
      j2: {
        name: '역풍베기', anim: [
          [4, kp({ t: 28, hx: 3, fa1: 20, fa2: 10, w: -10, fl1: 40, fl2: -10, bl1: -40, ba1: -40 })],
          [3, kp({ t: 5, hx: 5, fa1: 110, fa2: 140, w: 150, fl1: 40, fl2: -10, bl1: -40, ba1: -60 }), 'lin'],
          [4, kp({ t: -8, hx: 5, fa1: 160, fa2: 180, w: 195, fl1: 40, fl2: -10, bl1: -40, ba1: -70, ba2: -40 })],
          [12, kp({ t: 0, hx: 3, fa1: 140, fa2: 150, w: 170, fl1: 30 })]],
        hits: [{ f: [4, 8], box: [0, -50, 30, 50], dmg: 45, kb: [1.2, -3.4], stun: 22, stop: 5 }],
        vel: [[1, 1.4]], chain: ['j3', 7, 22], cancel: [6, 22], trail: [3, 9], sfx: [[3, 'swing']]
      },
      j3: {
        name: '낙화참', anim: [
          [8, kp({ t: -12, hy: -17, fa1: 175, fa2: 195, w: 215, ba1: 160, ba2: 180, fl1: 30, fl2: -10, bl1: -30 })],
          [3, kp({ t: 30, hx: 6, fa1: 100, fa2: 80, w: 70, ba1: 60, ba2: 80, fl1: 55, fl2: -10, bl1: -55, bl2: -10 }), 'lin'],
          [5, kp({ t: 42, hx: 8, hy: -11, fa1: 55, fa2: 20, w: 5, ba1: 40, ba2: 30, fl1: 65, fl2: -5, bl1: -60, bl2: -20 })],
          [14, kp({ t: 30, hx: 6, hy: -12, fa1: 50, fa2: 30, w: 15, fl1: 55, fl2: -10, bl1: -50 })]],
        hits: [{ f: [8, 12], box: [2, -42, 36, 44], dmg: 70, kb: [4.8, -3.6], stun: 30, stop: 9, launch: 1, shake: 4 }],
        vel: [[2, 2.6]], cancel: [12, 28], trail: [7, 13], sfx: [[7, 'swingH']], ev: { 11: (F, G) => G.dust(F.x + F.facing * 26, F.y, 6) }
      },
      air: {
        name: '공중 선풍', air: 1, anim: [
          [3, kp({ fa1: 150, fa2: 170, w: 200, fl1: 70, fl2: -10, bl1: 10, bl2: -70 }), 'lin'],
          [12, kp({ fa1: 100, fa2: 100, w: 100, fl1: 80, fl2: -10, bl1: 30, bl2: -60, t: 20, rot: 0 }), 'lin'],
          [8, kp({ fa1: 100, fa2: 100, w: 100, fl1: 80, fl2: -10, bl1: 30, bl2: -60, t: 20, rot: 360 })]],
        hits: [{ f: [4, 8], box: [-20, -46, 50, 46], dmg: 22, kb: [1.8, -2.6], stun: 18, stop: 4 },
               { f: [9, 14], box: [-20, -46, 50, 46], dmg: 24, kb: [2.4, -2.8], stun: 18, stop: 4 }],
        trail: [3, 15], landCancel: 1, sfx: [[3, 'swing'], [9, 'swing']]
      },
      skill: {
        name: '질풍참', air: 1, anim: [
          [6, kp({ t: 35, hy: -11, fa1: -50, fa2: -30, w: -110, ba1: -20, ba2: 10, fl1: 60, fl2: -5, bl1: -55, bl2: -20 })],
          [8, kp({ t: 45, hy: -11, hx: 6, fa1: -60, fa2: -40, w: -120, fl1: 70, fl2: 0, bl1: -70, bl2: -30 }), 'lin'],
          [4, kp({ t: 30, hx: 6, fa1: 100, fa2: 100, w: 95, ba1: -60, fl1: 60, fl2: -5, bl1: -60 })],
          [14, kp({ t: 20, hx: 3, fa1: 70, fa2: 60, w: 60, fl1: 40, fl2: -10, bl1: -40 })]],
        hits: [{ f: [6, 16], box: [-8, -36, 38, 34], dmg: 80, kb: [3.6, -3], stun: 26, stop: 7, shake: 3 }],
        vel: [[6, 7.6], [15, 1]], float: [0, 18], ghost: [6, 16], pass: [6, 16], trail: [13, 18], sfx: [[6, 'dash'], [14, 'swing']]
      },
      up: {
        name: '승룡참', air: 1, anim: [
          [3, kp({ t: 20, hy: -11, fa1: 10, fa2: 0, w: -20, fl1: 60, fl2: -10, bl1: -50, bl2: -10 })],
          [5, kp({ t: -5, fa1: 150, fa2: 170, w: 175, fl1: 70, fl2: -20, bl1: -10, bl2: -30, ba1: -60 }), 'out'],
          [10, kp({ t: -10, fa1: 175, fa2: 185, w: 185, fl1: 40, fl2: 20, bl1: -20, bl2: -10, rot: 0 }), 'lin'],
          [10, kp({ t: 0, fa1: 150, fa2: 160, w: 170, fl1: 30, bl1: -30, rot: 360 })]],
        hits: [{ f: [3, 7], box: [-2, -54, 30, 56], dmg: 35, kb: [0.8, -7], stun: 26, stop: 5, launch: 1 },
               { f: [8, 16], box: [-14, -60, 38, 52], dmg: 30, kb: [1.5, -5.6], stun: 30, stop: 5, launch: 1 }],
        vel: [[3, 1.8, -7.6]], inv: [1, 6], trail: [3, 18], sfx: [[3, 'swingH']]
      },
      super: {
        name: '천뢰일섬', super: 1, anim: [
          [30, kp({ t: 12, hy: -12, fa1: 40, fa2: 100, w: -70, ba1: 50, ba2: 100, fl1: 52, fl2: -6, bl1: -52, bl2: -12 })],
          [12, kp({ t: 46, hy: -11, hx: 6, fa1: -60, fa2: -40, w: -120, fl1: 70, fl2: 0, bl1: -70, bl2: -30 }), 'lin'],
          [6, kp({ t: 30, hx: 6, fa1: 110, fa2: 110, w: 100, ba1: -60, fl1: 60, fl2: -5, bl1: -60 })],
          [40, kp({ t: 8, hx: 2, fa1: 30, fa2: 100, w: -80, ba1: 40, ba2: 95, fl1: 40, fl2: -8, bl1: -40 })],
          [6, kp({ t: 5, fa1: 20, fa2: 95, w: -95, ba1: 40, ba2: 92 })],
          [14, kp({ t: 5, fa1: 20, fa2: 95, w: -95, ba1: 40, ba2: 92 })]],
        hits: [{ f: [30, 42], box: [-12, -42, 44, 42], dmg: 40, kb: [0.3, -0.3], stun: 90, stop: 4, id: 1 },
          ...[50, 56, 62, 68, 74, 80].map((f, i) => ({ f: [f, f], box: BIG, req: 1, dmg: 22, kb: [0, -0.3], stun: 70, stop: 3, slash: 1, unblock: 1 })),
          { f: [94, 94], box: BIG, req: 1, dmg: 70, kb: [5, -5], stun: 40, stop: 16, launch: 1, shake: 7, unblock: 1, big: 1 }],
        vel: [[30, 12], [42, 0]], pass: [30, 44], inv: [0, 100], ghost: [30, 44], trail: [42, 48], float: [0, 100],
        sfx: [[30, 'dash'], [42, 'swingH'], [93, 'clink']]
      }
    }
  },
  sera: {
    name: '세라', tag: 'SERA', title: '하늘빛 창술사', look: LOOKS.sera, speed: 1.6, jump: 6.9, pony: true,
    anims: Object.assign(commonAnims(SERA_B, { hy: -11, t: -4, fl1: 52, fl2: -22, bl1: -42, bl2: -4, fa1: 60, fa2: 140, ba1: 40, ba2: 120, w: 168 }, -80), {
      win: [[22, sp({ t: -4, fa1: 20, fa2: 110, ba1: -30, ba2: 10, w: 180, hx: 0 })], [22, sp({ t: -2, hy: -14, fa1: 22, fa2: 112, ba1: -40, ba2: 0, w: 180 })]]
    }),
    moves: {
      j1: {
        name: '찌르기', anim: [
          [5, sp({ t: -4, hx: -3, fa1: 20, fa2: 70, ba1: 10, ba2: 80, w: 94 })],
          [3, sp({ t: 16, hx: 5, fa1: 85, fa2: 90, ba1: 70, ba2: 88, w: 92, fl1: 45, fl2: -10, bl1: -45 }), 'out'],
          [12, sp({ t: 12, hx: 4, fa1: 75, fa2: 88, ba1: 60, ba2: 88, w: 93, fl1: 40, fl2: -10, bl1: -40 })]],
        hits: [{ f: [5, 8], box: [12, -32, 40, 12], dmg: 34, kb: [2.4, -0.4], stun: 16, stop: 5 }],
        vel: [[1, 1]], chain: ['j2', 7, 19], cancel: [6, 19], trail: [4, 8], sfx: [[4, 'swing']]
      },
      j2: {
        name: '횡소', anim: [
          [5, sp({ t: -10, hx: -1, fa1: 160, fa2: 175, ba1: 150, ba2: 170, w: 200, fl1: 30 })],
          [4, sp({ t: 20, hx: 4, fa1: 90, fa2: 80, ba1: 80, ba2: 70, w: 70, fl1: 45, fl2: -10, bl1: -45 }), 'lin'],
          [3, sp({ t: 26, hx: 5, fa1: 55, fa2: 40, ba1: 50, ba2: 30, w: 20, fl1: 50, fl2: -10, bl1: -50 })],
          [12, sp({ t: 18, hx: 4, fa1: 55, fa2: 60, w: 40, fl1: 40, fl2: -10, bl1: -40 })]],
        hits: [{ f: [5, 10], box: [2, -54, 46, 56], dmg: 40, kb: [2, -2], stun: 20, stop: 6 }],
        vel: [[1, 1.2]], chain: ['j3', 9, 22], cancel: [8, 22], trail: [4, 11], sfx: [[4, 'swing']]
      },
      j3: {
        name: '선풍창', anim: [
          [4, sp({ t: 0, fa1: 90, fa2: 95, ba1: 80, ba2: 95, w: 90 })],
          [18, sp({ t: 10, hx: 4, fa1: 90, fa2: 95, ba1: 80, ba2: 95, w: 90 }), 'lin'],
          [12, sp({ t: 10, hx: 4, fa1: 90, fa2: 95, ba1: 80, ba2: 95, w: 810, fl1: 40, fl2: -10, bl1: -40 })]],
        hits: [{ f: [5, 9], box: [-30, -46, 62, 46], dmg: 22, kb: [0.8, -1.2], stun: 22, stop: 4 },
               { f: [11, 15], box: [-30, -46, 62, 46], dmg: 22, kb: [0.8, -1.2], stun: 22, stop: 4 },
               { f: [17, 22], box: [-30, -46, 62, 46], dmg: 30, kb: [4.2, -4.2], stun: 28, stop: 7, launch: 1, shake: 3 }],
        vel: [[4, 1.8]], cancel: [22, 32], trail: [4, 23], sfx: [[4, 'swing'], [10, 'swing'], [16, 'swingH']]
      },
      air: {
        name: '낙하창', air: 1, anim: [
          [5, sp({ t: -10, fa1: 150, fa2: 170, ba1: 140, ba2: 170, w: 190, fl1: 60, fl2: -10, bl1: 0, bl2: -60 })],
          [4, sp({ t: 30, fa1: 60, fa2: 40, ba1: 50, ba2: 40, w: 40, fl1: 20, fl2: -20, bl1: -30, bl2: -40, rot: 20 }), 'out'],
          [30, sp({ t: 30, fa1: 60, fa2: 40, ba1: 50, ba2: 40, w: 40, fl1: 20, fl2: -20, bl1: -30, bl2: -40, rot: 20 })]],
        hits: [{ f: [5, 40], box: [4, -16, 30, 22], dmg: 45, kb: [3, -3.2], stun: 24, stop: 6, launch: 1 }],
        vel: [[5, 3, 5.5]], landCancel: 1, trail: [4, 9], sfx: [[4, 'swingH']]
      },
      skill: {
        name: '관통창', air: 1, anim: [
          [8, sp({ t: -8, hx: -4, hy: -13, fa1: 0, fa2: 60, ba1: -10, ba2: 70, w: 92, fl1: 40, fl2: -10, bl1: -40, bl2: -10 })],
          [4, sp({ t: 30, hx: 6, hy: -11, fa1: 90, fa2: 90, ba1: 85, ba2: 90, w: 90, fl1: 70, fl2: 0, bl1: -70, bl2: -30 }), 'out'],
          [8, sp({ t: 30, hx: 6, hy: -11, fa1: 90, fa2: 90, ba1: 85, ba2: 90, w: 90, fl1: 70, fl2: 0, bl1: -70, bl2: -30 })],
          [14, sp({ t: 20, hx: 4, fa1: 80, fa2: 88, w: 92, fl1: 50, fl2: -10, bl1: -50 })]],
        hits: [{ f: [9, 18], box: [10, -34, 54, 14], dmg: 72, kb: [5, -1.8], stun: 24, stop: 8, shake: 3 }],
        vel: [[8, 6.5], [18, 0.5]], float: [0, 20], ghost: [8, 18], trail: [8, 18], sfx: [[8, 'dash']]
      },
      up: {
        name: '비상창', air: 1, anim: [
          [4, sp({ t: 20, hy: -11, fa1: 30, fa2: 10, ba1: 20, ba2: 0, w: 10, fl1: 60, fl2: -10, bl1: -50 })],
          [16, sp({ t: -5, fa1: 170, fa2: 180, ba1: 160, ba2: 180, w: 90, fl1: 60, fl2: -10, bl1: 0, bl2: -60 }), 'lin'],
          [8, sp({ t: -5, fa1: 170, fa2: 180, ba1: 160, ba2: 180, w: 1170, fl1: 40, fl2: 10, bl1: -20, bl2: -30 })]],
        hits: [{ f: [4, 8], box: [-28, -74, 56, 56], dmg: 24, kb: [0.4, -5.5], stun: 24, stop: 4, launch: 1 },
               { f: [9, 13], box: [-28, -74, 56, 56], dmg: 24, kb: [0.4, -5.5], stun: 24, stop: 4, launch: 1 },
               { f: [14, 19], box: [-28, -74, 56, 56], dmg: 28, kb: [1.5, -6], stun: 28, stop: 6, launch: 1 }],
        vel: [[4, 1.2, -7.2]], inv: [1, 5], trail: [4, 20], sfx: [[4, 'swing'], [10, 'swing'], [15, 'swing']]
      },
      super: {
        name: '천창난무', super: 1, anim: [
          [30, sp({ t: -6, fa1: 175, fa2: 180, ba1: 20, ba2: 60, w: 182, fl1: 30, bl1: -30 })],
          [6, sp({ t: 18, fa1: 120, fa2: 110, ba1: -30, ba2: 0, w: 130, fl1: 70, fl2: -10, bl1: 0, bl2: -60 }), 'out'],
          [50, sp({ t: 4, fa1: 160, fa2: 170, ba1: -40, ba2: -10, w: 170, fl1: 60, fl2: -10, bl1: 0, bl2: -60 })],
          [14, sp({ t: 4, fa1: 160, fa2: 170, ba1: -40, ba2: -10, w: 170 })]],
        hits: [], hideW: [36, 90], inv: [0, 40], float: [30, 80],
        vel: [[30, 0, -4.5], [36, 0, 0]], sfx: [[34, 'swingH']],
        ev: { 36: (F, G) => G.spearRain(F) }
      }
    }
  }
};
