import { Group, Vector3 } from 'three';
import {
  Bits,
  Blast,
  Bomb,
  buildPosterData,
  clamp,
  Confetti,
  COWARD_STYLES,
  cueAnimState,
  CUT_S,
  CUT_Y,
  damp,
  DEG,
  DUO,
  easeOutBack,
  endMood,
  FlintSparks,
  FLOOR_Y,
  fmt,
  Fuse,
  FUSE_LEN,
  FuseSpark,
  GameClock,
  HoldTracker,
  LANE_LAYOUT,
  LaneSlider,
  lerp,
  LevelDirector,
  Lighter,
  LighterFlame,
  mergeTut,
  noise1D,
  normalizeTut,
  pick,
  planDuo,
  planSolo,
  planSwap,
  planTrio,
  rand,
  RULES,
  Scissors,
  ScoreTracker,
  setSoot,
  Smoke,
  smoothstep,
  snapLane,
  Spring,
  SwapQueue,
  TIP_Y,
  TRIO,
  TrioDirector,
  TutorialState,
  Visitors,
  ZH,
} from '../shared/game-core.js';
import { Sfx } from '../shared/sfx.js';

// Exact tables from src/game/engine.ts
const LIGHTER_COLORS = ['#ffc21f', '#ff6fae', '#58c8ff'];
const SEATS = [-1, 1, 0];
const LANE_OF = { [-1]: 0, 1: 1, 0: 2 };
const ACTIVE_INDICES = [[], [0], [0, 1], [0, 1, 2]];
const LIGHTER_SIDES = {
  1: { 1: [-1] },
  2: { 1: [-1], 2: [-1, 1] },
  3: { 1: [0], 2: [-1, 1], 3: [-1, 0, 1] },
};
const LIGHTER_SIZE = {
  '11': 0.94,
  '21': 0.94,
  '31': 0.76,
  '22': 0.78,
  '32': 0.69,
  '33': 0.65,
};
const SOLO_LIGHTER_POSES = [
  [0, 1.32, 3.42, 10],
  [0.6, 0.86, 2.98, 42],
  [1, 0.5, 2.66, 66],
  [1.3, 0.235, 2.56, 74],
];
const DUO_LIGHTER_POSES = [
  [0, 0.05, 3.3, 5],
  [0.6, 0.27, 3, 20],
  [1, DUO.tip - 0.47, 2.7, 30],
  [1.3, DUO.tip - 0.235, 2.55, 41],
];
const TRIO_LIGHTER_POSES = [
  [0, 0.74, 0.66, 8],
  [0.6, 0.62, 0.24, 36],
  [1, 0.44, -0.05, 64],
  [1.3, 0.21, -0.15, 78],
];

const RETRY_WAIT = 650;
const CLEAR_WAIT = 780;
const SWAP_WIND = 100;
const CLOCK_VOID = 2600;

function cleanScore(val) {
  const n = Number(val);
  return Number.isFinite(n) && n > 0 && n < 1e9 ? Math.floor(n) : 0;
}

function formatNum(n) {
  return Math.max(0, Math.round(n)).toLocaleString('en-US');
}

function twistText(copy, kind) {
  return copy.twist?.[kind] || '';
}

async function getArchive() {
  try {
    if (typeof dy !== 'undefined' && typeof dy.loadArchive === 'function') {
      const res = await dy.loadArchive();
      if (res && res.ok && res.exist && typeof res.archive === 'string' && res.archive) {
        const parsed = JSON.parse(res.archive);
        return parsed && typeof parsed === 'object' ? parsed : null;
      }
      return null;
    }
  } catch {
    // ignore
  }
  return null;
}

function putArchive(data) {
  try {
    if (typeof dy !== 'undefined' && typeof dy.saveArchive === 'function') {
      const payload = JSON.stringify(data);
      const res = dy.saveArchive(payload);
      if (res && typeof res.catch === 'function') res.catch(() => {});
    }
  } catch {
    // ignore
  }
}

export async function createDetail(sharedState, view) {
  const group = new Group();
  const stage = view.stage;
  const getCopy = () => ZH;
  const calm = false;

  const fuses = SEATS.map((side) => new Fuse(group, side));
  const normalBombs = [new Bomb(group, -1), new Bomb(group, 1)];
  const cowardBombs = SEATS.map((side, i) => new Bomb(group, side, COWARD_STYLES[i]));
  const bombs = [normalBombs[0], normalBombs[1], cowardBombs[2]];
  const exitingBombs = [];
  const swaps = new SwapQueue();
  const fuseGrow = SEATS.map(() => new Spring(1, 260, 0.62));
  const scissors = new Scissors(group);
  const lighters = LIGHTER_COLORS.map((col) => new Lighter(group, col));
  const lighterPose = [0, 0, 0];
  const primaryLighter = lighters[0];
  const sparks = new FlintSparks(group);
  const smoke = new Smoke(group);
  const fuseSpark = new FuseSpark(group);
  const lighterFlames = lighters.map(() => new LighterFlame(group));
  const blast = new Blast(group);
  const bits = new Bits(group);
  const confetti = new Confetti(group);
  const sfx = new Sfx({ feedOnly: false });
  const visitors = new Visitors(group, sfx, bits);
  const trio = new TrioDirector(group, bombs, cowardBombs, { sfx, smoke, bits });

  const levelDir = new LevelDirector();
  const slider = new LaneSlider();
  const tut = new TutorialState();
  tut.setMode('touch');
  visitors.calm = trio.calm = stage.calm = calm;

  let tracker = new ScoreTracker();
  const clock = new GameClock(performance.now());
  let nowGame = clock.at(performance.now());
  let lastPerf = performance.now();
  let simTime = 0;

  let timers = [];
  const after = (sec, fn) => {
    const item = { at: simTime + sec, fn, boom: false };
    timers.push(item);
    return item;
  };

  const state = {
    s: 'idle',
    two: false,
    n: 1,
    m: 1,
    target: 0,
    lane: 0,
    pick: 0,
    chase: null,
    ran: false,
    litLane: 0,
    streak: 0,
    best: 0,
    high: 0,
    mine: 0,
    top: 1,
    rounds: 0,
    queued: false,
    askedAt: 0,
    hold: null,
    practice: false,
    retryAt: 0,
    ts: 1,
    tsT: 1,
    tsK: 8,
    burnS: 99,
    vel: 0,
    t0: 0,
    at: 0,
    burn: 900,
    ignited: false,
    fresh: false,
    bi: 0,
    still: Infinity,
    kindDone: -1,
    act: null,
    verdict: null,
    next: {
      clear: false,
      level: 1,
      from: 1,
      need: 1,
      boss: false,
      slower: false,
      done: false,
      practice: false,
    },
    got: null,
    passed: false,
    tutDirty: false,
    dirty: false,
    boomed: -1,
    wrongAt: -1,
    fuse: false,
    free: false,
    wait: null,
    gaze: null,
    over: false,
    endAt: 0,
    partyAt: 0,
    teach: false,
  };

  const canAct = () =>
    state.s === 'armed' ||
    state.s === 'burning' ||
    (state.s === 'through' && !state.verdict);
  const activeIdx = () => ACTIVE_INDICES[state.n];
  const activeLighters = () => lighters.slice(0, state.m);
  const sideOf = (i) => (state.n === 3 ? swaps.side(i, nowGame) : SEATS[i]);
  trio.sideOf = sideOf;
  const zOf = (i) => (state.n === 3 && i >= 0 ? swaps.at(i, nowGame).z : 0);
  const cutX = (i) =>
    i < 0 ? 0 : (state.n === 3 ? swaps.at(i, nowGame).c : SEATS[i]) * LANE_LAYOUT[state.n].cut;
  const tipX = (i) =>
    (state.n === 3 ? swaps.at(i, nowGame).c : SEATS[i]) * LANE_LAYOUT[state.n].tip;
  const cutY = () => CUT_Y - LANE_LAYOUT[state.n].drop;
  const tipY = () => TIP_Y - LANE_LAYOUT[state.n].drop;
  const isCrowd = () => state.n === 3 || state.m > 1;

  for (const b of [normalBombs[1], ...cowardBombs]) b.g.visible = false;
  for (const i of [1, 2]) {
    fuses[i].group.visible = false;
    lighters[i].g.visible = false;
  }

  const tmpVec = new Vector3();
  const eyeVec = new Vector3();
  const sparkPos = [0, 0, 0];
  let fuseHistory = [];
  let histTime = 0;

  const histAt = (t) => {
    for (let i = fuseHistory.length - 1; i > 0; i--) {
      if (fuseHistory[i].t <= t) return fuseHistory[i].x;
    }
    return fuseHistory.length
      ? fuseHistory[0].x
      : SEATS.map((_, i) => swaps.at(i, nowGame).c * TRIO.cut);
  };

  const pickAt = (t = Infinity) => {
    if (state.n === 1) return 0;
    if (state.lane === null) return -1;
    if (state.n === 2) return LANE_OF[state.lane];
    return snapLane(
      histAt(t),
      state.lane * TRIO.cut,
      state.ignited ? state.target : -1,
      TRIO.cut,
    );
  };

  const lighterDist = (bombIdx, l) =>
    Math.hypot(l.nozzle.x - tipX(bombIdx), l.nozzle.y - tipY());

  const nearestLighter = (bombIdx) => {
    let best = 0;
    for (let i = 1; i < state.m; i++) {
      if (lighterDist(bombIdx, lighters[i]) < lighterDist(bombIdx, lighters[best])) best = i;
    }
    return best;
  };

  const burnPos = (t) => FUSE_LEN - ((t - state.t0) / state.burn) * (FUSE_LEN - CUT_S);

  const fuseSag = SEATS.map(() => ({ x: 0, t: 0 }));
  const sootMap = {
    tools: { x: 0, t: 0, v: 0 },
    left: { x: 0, t: 0, v: 0 },
    right: { x: 0, t: 0, v: 0 },
  };
  for (const st of COWARD_STYLES) sootMap[st.who] = { x: 0, t: 0, v: 0 };

  const applySoot = (who, val) => {
    const entry = sootMap[who];
    if (!entry) return;
    entry.x = entry.v = val;
    setSoot(val, who);
    if (who === 'tools') {
      for (const l of lighters) l.fuel.uniforms.uSoot.value = val;
    }
  };

  const poseScissors = (lane, k, z, ox, oz) => {
    scissors.stand(lane, k, z, state.n === 3, ox, oz);
  };

  const trackScissors = (idx) => {
    if (state.n === 3 && idx >= 0 && state.lane !== null) {
      const l = state.lane;
      poseScissors(l, 1500, 0.86, cutX(idx) - l * TRIO.cut, zOf(idx));
    }
  };

  const pullLighters = (k = 70) => {
    for (const [i, l] of activeLighters().entries()) {
      lighterPose[i] = 0;
      l.jit = 1;
      l.pose(l.x.t + (l.dir > 0 ? 0.5 : -0.5), 8.6 + i * 0.3, l.dir * 22, k, 1);
    }
  };

  const pullBack = (side = 0, k = 60, z = 0.7, y = 2.28) => {
    if (isCrowd()) {
      pullLighters();
      return;
    }
    lighterPose[0] = 0;
    primaryLighter.jit = 1;
    primaryLighter.pose(side * 0.04, y, -side * 6, k, z);
  };

  // Exact 1:1 port of moveLighter from src/game/engine.ts
  const moveLighter = (p, k = 60, z = 0.8, side = null, li = 0) => {
    const l = lighters[li];
    const s = side == null ? (l.side ?? -1) : side;
    const table = isCrowd()
      ? TRIO_LIGHTER_POSES
      : state.two
        ? DUO_LIGHTER_POSES
        : SOLO_LIGHTER_POSES;
    let idx = 0;
    while (idx < table.length - 2 && p > table[idx + 1][0]) idx++;
    const a = table[idx];
    const b = table[idx + 1];
    const u = clamp((p - a[0]) / (b[0] - a[0]), -0.3, 1);
    const rx = lerp(a[1], b[1], u);
    const ry = lerp(a[2], b[2], u);
    const ang = lerp(a[3], b[3], u);
    if (isCrowd()) {
      const dir =
        state.n === 2 ? s : state.m > 1 ? 1 : s > 0 ? -1 : s < 0 || l.x.x > 0 ? 1 : -1;
      l.side = s;
      l.face(-dir);
      l.pose(s * LANE_LAYOUT[state.n].tip + dir * rx, tipY() + ry, dir * ang, k, z);
    } else if (state.two) {
      l.side = s;
      l.face(s);
      l.pose(s * rx, ry, -s * ang, k, z);
    } else {
      l.face(-1, 200);
      l.pose(rx, ry, ang, k, z);
    }
    lighterPose[li] = p;
    l.ry.to((p > 0.8 ? -10 : -20) * DEG);
    l.jit = p > 1.2 ? 0.15 : p > 0.8 ? 0.45 : 1;
  };

  const strikeLighter = (dud = false, li = 0) => {
    const l = lighters[li];
    l.spin = -38;
    l.kick(rand(0.2, 0.7), rand(-0.6, 0.3), rand(-1.6, -0.6));
    sfx.strike(dud ? 0.8 : 1);
    sparks.burst(l.wheelPos, dud ? 30 : 12, 4.6, {
      dir: [-0.75 * l.dir, 0.35, 0.3],
      cone: 0.75,
      life: 0.3,
      size: 0.021,
      grav: 9,
    });
    if (dud) {
      smoke.emit(l.nozzle.x, l.nozzle.y + 0.05, 0.2, {
        life: 0.55,
        s0: 0.03,
        s1: 0.2,
        a: 0.26,
        vy: 1.1,
      });
    }
  };

  const setFlame = (on, li = 0) => {
    const l = lighters[li];
    if (!on && !l.flame.t) return;
    l.flame.to(on ? 1 : 0, on ? 420 : 900, on ? 0.5 : 1);
    if (on) {
      sfx.flame();
    } else {
      smoke.emit(l.nozzle.x, l.nozzle.y + 0.1, 0.2, {
        life: 0.7,
        s0: 0.04,
        s1: 0.22,
        a: 0.3,
        vy: 1.2,
      });
    }
  };

  const extinguishAll = () => {
    for (let i = 0; i < 3; i++) setFlame(false, i);
  };

  const flinch = (gain = 1) => {
    scissors.th.v -= (state.two ? 8 : 12) * gain;
    const mul = state.two && state.pick < 0 ? 0.35 : 1;
    scissors.x.v += rand(1, 2.4) * gain * mul;
    scissors.ro.v += rand(-1.6, 1.6) * gain;
    scissors.y.v += rand(-0.8, 1.2) * gain;
    stage.shake = Math.max(stage.shake, 0.03 * gain);
    for (const i of activeIdx()) {
      bombs[i].sq.v -= 1.5 * gain;
      bombs[i].blink = 1;
      fuses[i].lean += 0.12 * gain;
    }
  };

  const bombX = (n, i) => (n === 2 ? SEATS[i] * DUO.bomb : 0);

  const dropIn = (i, h) => {
    const b = bombs[i];
    b.hop = h;
    b.hopV = -7;
    if (h > 0.9) fuses[i].lock.set(0);
  };

  const triggerSwap = (a, b, dur, lit = false) => {
    if (state.n !== 3 || swaps.busy(nowGame) || !swaps.swap(a, b, nowGame + SWAP_WIND, dur)) {
      return false;
    }
    for (const [idx, isFront] of [[a, true], [b, false]]) {
      trio.flee(idx, swaps.to[idx] - swaps.from[idx], dur, isFront, lit && isFront);
    }
    return true;
  };

  const swapCast = (nextN, prevN) => {
    if ((nextN === 3) === (prevN === 3)) return false;
    for (const i of ACTIVE_INDICES[prevN]) {
      const b = bombs[i];
      if (b.g.visible) {
        b.hop = Math.max(b.hop, 0.02);
        b.hopV = rand(19, 23);
        b.swell = 0;
        b.sweat = 0;
        exitingBombs.push(b);
      }
    }
    const cast = nextN === 3 ? cowardBombs : [normalBombs[0], normalBombs[1], cowardBombs[2]];
    cast.forEach((b, i) => {
      bombs[i] = b;
    });
    return true;
  };

  // --- HUD animation state (Canvas2D mirror of src/game/engine.ts hud) ---
  const hud = {
    t: new Spring(1, 90, 0.9),
    v: 9,
    h: 0,
    hT: 1,
    hD: 0,
    k: 0,
    p: 0,
    x: new Spring(0, 520, 0.8),
    a: 0,
    m: 9,
    lo: 1,
    n: 0,
    c: 0,
    l: 0,
    g: 9,
    gx: 0,
    gy: 0,
    g1: '',
    g2: '',
    crack: -1,
    ct: 9,
    hb: 0,
    cue: 0,
    ph: 0,
    phX: 0,
    phY: 0,
    goPop: 0,
    r: 0,
    rq: 0,
    rX: 0,
    rY: 0,
    verdictFn: null,
    verdictView: null,
    hintKey: '',
    hintN: 0,
    hintText: '',
    curLevel: 1,
    curCuts: 0,
    curNeed: 1,
    aimMode: 'off',
    aimSide: 0,
    markIdx: -1,
    paceMs: 0,
    livesShown: 3,
    title(on) {
      this.t.to(on ? 1 : 0, on ? 90 : 320, 1);
    },
    verdict(fn) {
      this.verdictFn = fn;
      this.verdictView = fn ? fn(getCopy()) : null;
      if (fn) this.v = 0;
    },
    hint(key, target, delay = 0, n = 0, instant = false) {
      if (key) {
        const changed = key !== this.hintKey || n !== this.hintN;
        this.hintKey = key;
        this.hintN = n;
        if (changed) {
          const c = getCopy();
          this.hintText =
            key === 'twist'
              ? twistText(c, levelDir.at(n).kind)
              : fmt(c[key] ?? '', { n: key === 'dare' ? formatNum(n) : n });
          this.h = instant ? 1 : 0;
          if (key === 'releaseNow') this.goPop = 1;
        }
      } else if (!target) {
        this.hintKey = '';
        this.hintN = 0;
        this.hintText = '';
      }
      this.hT = target;
      this.hD = instant ? 0 : delay;
      if (target && instant) this.h = 1;
      else if (!target) this.h = 0;
    },
    pressHold(x, y) {
      this.phX = x;
      this.phY = y;
      this.ph = Math.max(this.ph, 0.35);
    },
    cancelHold() {
      this.ph = 0;
    },
    shortTap() {
      this.hint('tapShort', 1, 0, 0, true);
      this.n = 1.35;
      sfx.tick();
    },
    nudge() {
      this.n = 1;
      if (pendingVerdict) this.hint('wait', 1);
      if (this.hintKey) {
        this.hT = 1;
        this.hD = 0;
        this.h = Math.max(this.h, 0.6);
      }
    },
    wait(x, y) {
      this.r = 1;
      this.rq = 0;
      this.rX = x;
      this.rY = y;
    },
    score() {
      this.k = 1;
    },
    gain(g, pickIdx) {
      this.g1 = `+${g.cut}`;
      this.g2 = g.bonus ? `+${g.bonus}` : '';
      this.g = -0.1;
      const pt = stage.project(cutX(pickIdx), cutY() + 0.5);
      this.gx = clamp(pt[0], 60, Math.max(60, view.width - 60));
      this.gy = pt[1];
    },
    hearts(lives, silent = false) {
      if (lives < this.livesShown && !silent) {
        this.crack = lives;
        this.ct = 0;
      }
      this.livesShown = lives;
    },
    beat() {
      this.hb = 1;
    },
    fresh() {
      this.g = 9;
    },
    level(lv, cuts, need, pipPop = false) {
      if (lv !== this.curLevel) this.l = 1;
      if (pipPop) this.c = 1;
      this.curLevel = lv;
      this.curCuts = cuts;
      this.curNeed = need;
    },
    pace(ms) {
      if (ms !== this.paceMs) this.p = 1;
      this.paceMs = ms;
    },
    aim(mode, side = 0) {
      if (mode !== this.aimMode && mode !== 'demo') this.x.v = 0;
      this.aimMode = mode;
      this.aimSide = side;
    },
    mark(idx) {
      this.markIdx = idx;
      this.m = 0;
    },
  };

  // --- End screen summary controller ---
  const shareCtrl = {
    on: false,
    data: null,
    words: null,
    up: 0,
    armed: 0,
    t: 0,
    pressed: false,
    show(f, info) {
      this.on = true;
      this.data = { f, info };
      this.up = performance.now();
      this.armed = this.up + 650;
      this.t = 0;
      this.pressed = false;
      this.words = buildPosterData('zh', f, info);
    },
    hide() {
      this.on = false;
      this.data = null;
      this.words = null;
      this.pressed = false;
    },
    revise(patch) {
      if (this.on && this.data) {
        this.data.info = { ...this.data.info, ...patch };
        this.words = buildPosterData('zh', this.data.f, this.data.info);
      }
    },
    step(dt) {
      if (!this.on) return;
      this.t += dt;
    },
  };

  const setupStage = (n, m) => {
    const prevN = state.n;
    const prevM = state.m;
    const multi = n > 1;
    const active = ACTIVE_INDICES[n];
    const castChanged = swapCast(n, prevN);

    state.n = n;
    state.m = m;
    state.two = multi;

    if (castChanged || n < 3) swaps.set();
    else swaps.home(nowGame);

    fuseHistory = [];
    trio.reset(n);
    stage.duo.to(multi ? 1 : 0, 70, 1);
    stage.tri.to(n === 3 ? 1 : 0, 60, 1);
    stage.crowd.to(m > 1 ? 1 : 0, 60, 1);
    fuses[0].duo.to(multi ? 1 : 0);

    if (n < 3) {
      for (const i of active) {
        const b = bombs[i];
        const s = SEATS[i];
        b.px.to(bombX(n, i), 130, 0.72);
        b.lean.to(multi ? s * DUO.lean : 0, 90, 0.45);
        b.size.to(b.full, 90, 0.9);
      }
    }

    for (let i = exitingBombs.length - 1; i >= 0; i--) {
      if (active.some((idx) => bombs[idx] === exitingBombs[i])) exitingBombs.splice(i, 1);
    }

    for (const i of active) {
      if (castChanged || i >= prevN) {
        const b = bombs[i];
        const s = SEATS[i];
        b.px.set(n === 3 ? s * TRIO.bomb : bombX(n, i));
        b.pz.set(0);
        b.lean
          .set(n === 3 ? s * TRIO.lean : multi ? s * DUO.lean * 2.2 : 0)
          .to(n === 3 ? s * TRIO.lean : multi ? s * DUO.lean : 0, 60, 0.35);
        b.size.set(b.full);
        b.restore();
        dropIn(i, n === 3 ? 8 + [0, 3.4, 1.7][i] : 7 + i);
        b.hopV = -9;
        b.g.visible = true;
        b.step(0);
        fuses[i].lock.set(0);
        b.neck(fuses[i].root, fuses[i].up);
        fuses[i].used = true;
      }
    }

    if (n === 3 && castChanged) trio.arrive();
    if (n < 2 && prevN === 2) {
      bombs[1].px.to(4.6, 60, 1);
      dropIn(1, 0.02);
      bombs[1].hopV = 5;
    }

    for (const i of [0, 1, 2]) {
      const f = fuses[i];
      const b = bombs[i];
      const on = active.includes(i);
      const leaving = !on && !castChanged && ACTIVE_INDICES[prevN].includes(i);
      const falling = on && b.hop > 3;
      if (f.used && on) {
        f.reset();
        f.lowTuft.visible = f.upTuft.visible = false;
        f.grow = 0.16;
        fuseGrow[i].set(0.16).to(1, 260, 0.78);
      }
      if (!on && !leaving) f.group.visible = false;
      if (falling) {
        state.boomed = state.boomed === i ? -1 : state.boomed;
        continue;
      }
      b.restore();
      if (!on && !leaving) b.g.visible = false;
      b.sq.v = -5;
      b.tilt.set(0);
      b.pup.to(1);
      b.peek.set(0);
      b.wide.to(1);
      b.lidU.to(0.12);
      b.lidL.to(0);
      b.white.color.set('#fffaf0');
      if (state.boomed === i && on) dropIn(i, n === 3 ? 0.85 : 1.7);
      if (n < 3 && i < 2) f.lock.to(0, 200, 1);
    }

    lighters.forEach((l, i) => {
      const on = i < m;
      const sz = LIGHTER_SIZE[`${n}${m}`] ?? 0.94;
      l.size.to(sz, 90, 1);
      if (on && (i >= prevM || !l.g.visible)) {
        l.g.visible = true;
        l.size.set(sz);
        const side = LIGHTER_SIDES[n][m][i];
        l.x.set(side * 1.4);
        l.y.set(7.2);
        l.side = side;
        l.setLid(true);
        l.step(0);
      } else if (!on && i < prevM) {
        l.pose(l.x.x, 8, 0, 50, 1);
        setFlame(false, i);
      } else if (!on) {
        l.g.visible = false;
      }
    });

    for (const k in sootMap) sootMap[k].t = 0;
    if (sootMap.tools.x < 0.5) sootMap.tools.x = 0;
    fuseSpark.on = false;
    fuseSpark.k = 0;
    blast.stop();
    smoke.clear();
    hud.mark(-1);
    state.boomed = -1;
    state.wrongAt = -1;
    scissors.g.visible = true;
    scissors.reopen();
    scissors.x.to(0, 130, 0.7);
    scissors.y.to(0);
    scissors.z.to(0, 160, 0.8);
    scissors.ro.to(0, 120, 0.6);
    poseScissors(multi ? 0 : 'solo', 420, 0.85);
    state.burnS = 99;
    state.dirty = false;
    for (const s of fuseSag) s.t = 0;
    if (sootMap.tools.v !== 0) {
      for (const k in sootMap) applySoot(k, 0);
    }
  };

  let idleCd = 0.35;
  let idleStep = 0;

  const runSoloDemo = () => {
    const step = idleStep++ % 7;
    const b = bombs[0];
    idleCd = rand(0.7, 1.25);
    if (step === 0) {
      moveLighter(rand(0.8, 0.95), 34);
      scissors.open(50, 60, 0.6);
    } else if (step === 1) {
      strikeLighter(true);
      after(0.05, () => flinch(0.8));
      idleCd = 0.55;
    } else if (step === 2) {
      scissors.open(9, 900, 0.8);
      after(0.1, () => scissors.open(50, 260, 0.45));
      scissors.x.v += 4;
      scissors.ro.v += 2;
      after(0.07, () => {
        primaryLighter.kick(5, 4, -7);
        moveLighter(rand(-0.2, 0.05), 90);
      });
      idleCd = 1.1;
    } else if (step === 3) {
      primaryLighter.setLid(false, 420);
      after(0.16, () => primaryLighter.setLid(true));
      moveLighter(rand(0.3, 0.6), 50);
    } else if (step === 4) {
      moveLighter(0.95, 26, 1);
      after(0.6, () => scissors.open(50, 120, 0.6));
      idleCd = 1.35;
    } else if (step === 5) {
      primaryLighter.kick(rand(0.6, 1.4), 1, -1);
      moveLighter(rand(0, 0.3), 110);
      after(0.3, () => scissors.open(36, 60, 0.7));
    } else {
      scissors.x.v += 1.4;
      scissors.open(rand(34, 44), 90, 0.6);
      b.lookX.t = -0.4;
    }
  };

  const runDuoDemo = () => {
    const step = idleStep++ % 6;
    idleCd = 0.75;
    if (step === 0) {
      scissors.stand(-1, 420, 0.8);
      hud.aim('demo', -1);
      after(0.2, () => moveLighter(0.8, 60, 0.8, -1));
      scissors.open(46, 120, 0.5);
      idleCd = 0.95;
    } else if (step === 1) {
      strikeLighter(true);
      after(0.05, () => flinch(0.7));
      idleCd = 0.6;
    } else if (step === 2) {
      scissors.stand(1, 420, 0.8);
      hud.aim('demo', 1);
      after(0.3, () => moveLighter(0.8, 90, 0.75, 1));
      scissors.open(46, 120, 0.5);
      idleCd = 1.15;
    } else if (step === 3) {
      moveLighter(0.9, 200, 0.75, -1);
      idleCd = 0.6;
    } else if (step === 4) {
      primaryLighter.setLid(false, 420);
      after(0.16, () => primaryLighter.setLid(true));
      moveLighter(rand(0, 0.2), 70);
      idleCd = 0.5;
    } else {
      scissors.stand(0, 420, 0.8);
      hud.aim('demo', 0);
      scissors.open(26, 90, 0.6);
      idleCd = 0.8;
    }
  };

  const runCrowdDemo = () => {
    const isTrio = state.n === 3;
    const step = idleStep++ % 6;
    const sides = isTrio ? [-1, 0, 1] : [-1, 1];
    const picked = Math.floor(rand(state.m));
    idleCd = 0.85;
    if (step === 1 || step === 4) {
      strikeLighter(true, picked);
      after(0.05, () => flinch(0.5));
      idleCd = 0.6;
      return;
    }
    if (isTrio && step === 2 && !trio.script) {
      const side = Math.random() < 0.5 ? -1 : 1;
      const idxAt = (sd) => SEATS.findIndex((_, i) => sideOf(i) === sd);
      triggerSwap(idxAt(side), idxAt(0), 340);
      idleCd = 1.1;
      return;
    }
    const lane = isTrio ? [-1, 0, 0, 1, 0, 0][step] : [-1, 0, 1, 0, 0, 0][step];
    poseScissors(lane, 420, 0.8);
    hud.aim('demo', lane);
    scissors.open(isTrio || lane ? 44 : 26, 120, 0.5);
    for (const [i, l] of activeLighters().entries()) {
      const s =
        state.m === 1 ? sides[Math.floor(rand(sides.length))] : (l.side ?? sides[i % sides.length]);
      after(0.1 + i * 0.12, () =>
        moveLighter(i === picked ? rand(0.6, 0.9) : rand(0, 0.3), 70, 0.8, s, i),
      );
    }
  };

  const runIdleDemo = () => {
    if (isCrowd()) runCrowdDemo();
    else if (state.two) runDuoDemo();
    else runSoloDemo();
  };

  // --- Persistence via dy.loadArchive / dy.saveArchive ---
  let hydrated = false;
  let userTouchedMute = false;
  let lastSavedData = {};

  const applySaved = (raw) => {
    if (raw && typeof raw === 'object') {
      lastSavedData = raw;
      if (cleanScore(raw.best) > state.best) state.best = cleanScore(raw.best);
      if (cleanScore(raw.top) > state.top) {
        state.top = cleanScore(raw.top);
        shareCtrl.revise({ top: state.top });
      }
      if (cleanScore(raw.high) > state.high) {
        if (
          state.s === 'over' &&
          cleanScore(raw.high) !== state.mine &&
          shareCtrl.data &&
          cleanScore(raw.high) > shareCtrl.data.info.high
        ) {
          shareCtrl.revise({ high: cleanScore(raw.high) });
        }
        state.high = cleanScore(raw.high);
      }
      if (tut.adopt(raw) && state.s === 'idle') {
        const curKey = hud.hintKey;
        if (curKey !== 'broke' && curKey !== 'tapShort') {
          const nextKey = tut.idleHint({
            level: levelDir.level,
            bombs: state.n,
            beat: null,
            cuts: tracker.cuts,
          });
          hud.hint(nextKey, 1, 0, 0);
        }
      }
      if (!hydrated && !userTouchedMute && typeof raw.mute === 'boolean') {
        sfx.mute(raw.mute);
      }
    }
    hydrated = true;
  };

  const saveState = (patch = {}) => {
    const next = {
      mute: typeof lastSavedData.mute === 'boolean' ? lastSavedData.mute : sfx.muted,
      ...lastSavedData,
      ...patch,
      best: state.best,
      high: state.high,
      top: state.top,
      tut: mergeTut(normalizeTut(lastSavedData), tut.state),
    };
    lastSavedData = next;
    putArchive(next);
  };

  // --- Round lifecycle ---
  let pendingAt = 0;
  let pendingVerdict = null;
  let whiffIdx = -1;
  let glowTrack = 0;
  let blastIntensity = 0;
  let blastX = 0;
  let flashAlpha = 0;

  const enterIdle = (overrideHint) => {
    state.s = 'idle';
    state.verdict = null;
    state.fuse = false;
    state.wait = null;
    state.hold = null;
    state.queued = false;
    state.practice = false;
    pendingVerdict = null;
    fuseSpark.on = false;
    sfx.stopHiss(0.03);
    timers = [];
    visitors.leave();

    const lv = levelDir.level;
    const n = levelDir.bombs;
    const m = levelDir.lighters;
    const grew = n > state.n;
    if (state.dirty || state.n !== n || state.m !== m) {
      setupStage(n, m);
    } else {
      trio.reset(n);
      swaps.home(nowGame);
    }

    stage.dimT = 0;
    stage.dimK = 7;
    extinguishAll();
    activeLighters().forEach((_, i) =>
      moveLighter(0.2, 60, 0.8, isCrowd() ? LIGHTER_SIDES[state.n][state.m][i] : undefined, i),
    );
    poseScissors(state.two ? 0 : 'solo', 300);
    scissors.open(state.n === 2 ? 26 : 38);
    scissors.tense = 0.15;
    state.tsT = 1;
    stage.zoom.to(1);
    stage.fx.to(0);
    stage.fy.to(0);
    idleStep = 0;

    hud.level(lv, levelDir.cuts, levelDir.need);
    hud.title(lv === 1 && !levelDir.cuts);
    hud.verdict(
      lv === 1
        ? null
        : (c) => ({
            big: c.level.map((s) => fmt(s, { n: lv })),
            whole: true,
            sub: twistText(c, levelDir.at(lv).kind),
          }),
    );
    hud.aim(state.two ? 'demo' : 'off', 0);
    const key =
      overrideHint ||
      tut.idleHint({ level: lv, bombs: state.n, beat: null, cuts: tracker.cuts });
    hud.hint(key, 1, 0, 0);
    idleCd = grew && n === 3 ? 2.6 : 0.6;
  };

  const startRound = () => {
    lastPerf = performance.now();
    clock.tick(lastPerf);
    nowGame = clock.at(lastPerf);
    const opening = state.rounds === 0;
    const wasDirty = state.dirty;
    const spec = levelDir.next();
    const n = spec.bombs;
    const prevN = state.n;
    const grew = n > prevN;
    const grewTrio = grew && n === 3;
    const fallingTrio = n === 3 && bombs.some((b) => b.hop > 0.5);

    state.rounds++;
    timers = [];
    sfx.stopHiss(0.03);
    visitors.reset();
    confetti.clear();
    hud.fresh();
    state.partyAt = 0;

    if (wasDirty || n !== state.n || spec.lighters !== state.m) {
      setupStage(n, spec.lighters);
    } else {
      swaps.home(nowGame);
      if (!fallingTrio) trio.reset(n);
    }

    state.s = 'armed';
    state.verdict = null;
    state.queued = false;
    state.hold = null;
    state.practice = tut.isFirstWinProtected(spec.level);
    state.fuse = state.free = false;
    state.wait = null;
    state.gaze = null;
    pendingVerdict = null;
    whiffIdx = -1;
    state.ts = state.tsT = 1;
    state.at = nowGame;
    state.ignited = false;
    state.burn = spec.burn;
    state.bi = 0;
    state.still = Infinity;
    state.target = n === 1 ? 0 : Math.floor(Math.random() * n);
    state.lane = n === 2 ? null : 0;
    state.ran = false;
    fuseHistory = [];
    state.pick = pickAt();

    const seats = [...swaps.to];
    const delay =
      grewTrio || fallingTrio
        ? spec.first
          ? 1.7
          : 1.15
        : grew
          ? 1
          : n < prevN
            ? 0.85
            : wasDirty
              ? 0.3
              : 0.12;
    const gentle = spec.first || spec.gentle;

    const planned =
      n === 1
        ? planSolo({
            opening,
            calm: spec.level === 1,
            bluff: spec.level === 2,
            quick: spec.quick,
            delay,
          })
        : isCrowd()
          ? planTrio({
              target: state.target,
              bombs: n,
              lighters: spec.lighters,
              spice: spec.spice,
              first: gentle,
              guests: spec.guests,
              boss: spec.boss && spec.fresh,
              delay,
              seats,
              swaps: spec.swaps,
            })
          : planDuo({
              target: state.target,
              spice: spec.spice,
              first: gentle,
              guests: spec.guests,
              debut: spec.debut,
              quick: spec.quick,
              brisk: spec.level === 3,
              delay,
            });
    planned.beats.push(
      ...trio.plan({
        T: planned.T,
        delay,
        n,
        guests: spec.guests,
        opening: grewTrio,
      }),
    );
    planned.beats.sort((a, b) => a.t - b.t);
    state.act = planned;

    state.chase =
      n === 3 && planned.seats
        ? planSwap({
            target: state.target,
            seats: planned.seats,
            burn: spec.burn,
            chance: spec.chase,
            decoy: spec.decoy,
            sure: spec.sure,
          })
        : null;

    stage.dimT = 0;
    stage.dimK = 9;
    stage.zoom.to(1.015, 40, 1);
    stage.fx.to(0, 40, 1);
    stage.fy.to(0, 40, 1);
    extinguishAll();
    activeLighters().forEach((l, i) => {
      l.setLid(true);
      moveLighter(
        rand(0, 0.35),
        90,
        0.8,
        isCrowd() ? (planned.home?.[i] ?? undefined) : undefined,
        i,
      );
    });
    poseScissors(n > 1 ? 0 : 'solo', 420, 0.85);
    scissors.open(n === 2 ? 34 : n === 3 ? 46 : 52, 260, 0.4);
    if (n === 1) {
      scissors.x.v += 3.2;
      scissors.ro.v += 1.2;
    }
    scissors.tense = 0.5;
    sfx.creak();
    hud.title(false);
    hud.verdict(null);
    hud.pace(state.burn);
    hud.level(spec.level, levelDir.cuts, levelDir.need);

    const teachSlide = tut.shouldTeachSlide(spec.level, n);
    const armedHint = tut.armedHint({
      level: spec.level,
      bombs: n,
      fresh: spec.fresh,
      grew,
    });
    state.teach = tut.shouldTeachChase(spec.level, n);
    if (n === 3) {
      hud.aim('live', 0);
      hud.hint(armedHint.key, armedHint.key ? 1 : 0, armedHint.delay, armedHint.n);
    } else if (n === 2) {
      hud.aim(teachSlide ? 'ask' : 'live', 0);
      hud.hint(armedHint.key, armedHint.key ? 1 : 0, armedHint.delay, armedHint.n);
    } else {
      hud.aim('off');
      hud.hint(armedHint.key, armedHint.key ? 1 : 0, armedHint.delay, armedHint.n);
    }

    if (n > 1 && holdTracker.held && slider.side) steerLane(slider.side);
  };

  const steerLane = (side) => {
    if (side === state.lane) return;
    state.lane = side;
    const p = (state.pick = pickAt());
    poseScissors(side);
    scissors.th.v += 6;
    sfx.swish();
    hud.aim('live', side);
    if (p >= 0) {
      bombs[p].sq.v -= 1.6;
      if (state.n < 3 || state.s === 'armed') bombs[p].blink = 1;
    }
    if (tut.shouldTeachSlide(levelDir.level, state.n) && state.s === 'armed') {
      hud.hint('then', 1);
    }
  };

  const igniteFuse = (live) => {
    const t = state.target;
    const f = fuses[t];
    const b = bombs[t];
    const li = nearestLighter(t);
    const l = lighters[li];
    f.used = true;
    if (live) state.s = 'burning';
    state.ignited = true;
    state.fresh = true;
    state.burnS = FUSE_LEN - 0.02;
    state.t0 = nowGame;
    lighters.forEach((_, i) => {
      if (i !== li) setFlame(false, i);
    });
    setFlame(true, li);
    l.flame.set(1);
    visitors.startle();
    f.at(FUSE_LEN - 0.03, sparkPos);
    fuseSpark.p.set(sparkPos[0], sparkPos[1], sparkPos[2]);
    fuseSpark.ignite();
    sparks.burst(fuseSpark.p, 46, 7.5, { life: 0.42, size: 0.018 });
    stage.dim = Math.max(stage.dim, 0.62);
    stage.dimT = state.two ? 0.9 : 0.93;
    stage.dimK = 22;
    stage.zoom.to(state.two ? 1.035 : 1.06, 220, 0.8);
    stage.fy.to(0.1, 90, 1);
    stage.shake = 0.05;
    sfx.ignite();
    sfx.race(state.burn / 1000);
    if (state.n < 3) {
      b.pup.to(0.5);
      b.wide.to(1.14);
      b.lidU.to(0);
      b.fear = 0.9;
    }
    b.blink = 0;
    scissors.tense = state.two ? 0.8 : 1.5;
    if (live) {
      if (state.practice) hud.hint('releaseNow', 1, 0, 0, true);
      else hud.hint('', 0);
    }
    trio.fire(t);
    if (state.n < 3) {
      for (const i of activeIdx()) {
        if (i !== t) {
          const other = bombs[i];
          other.wide.to(1.06);
          other.lidU.to(0.06);
          other.lidL.to(0);
          other.pup.to(0.8);
          other.fear = 0.2;
          other.sweat = 0;
        }
      }
    }
    after(0.07, () => {
      if (isCrowd()) {
        l.kick(1.4, 2.5, -3);
        pullLighters(state.n === 3 ? 110 : 85);
      } else if (state.two) {
        primaryLighter.kick(1.4, 1.5, -3);
        pullBack(-SEATS[t], 90);
      } else {
        primaryLighter.kick(4.5, 2.5, -5);
        moveLighter(-0.1, 110, 0.7);
      }
    });
    after(state.two ? 0.17 : 0.3, () => extinguishAll());
    after(0.36, () => {
      for (const ll of activeLighters()) ll.setLid(false, 500);
      sfx.lid(false);
    });
  };

  const settleRound = (res) => {
    const v = state.verdict || {};
    const freeRetry = !res.win && (state.practice || !!v.practice);
    state.tutDirty = false;
    if (freeRetry) {
      state.next = {
        clear: false,
        level: levelDir.level,
        from: levelDir.level,
        need: levelDir.need,
        boss: false,
        slower: false,
        done: false,
        practice: true,
      };
      state.got = null;
      state.passed = false;
      state.streak = tracker.streak;
      hud.hearts(tracker.lives, true);
      return;
    }
    state.next = levelDir.settle(res);
    const kind = res.win
      ? 'win'
      : res.early
        ? 'early'
        : v.kind
          ? v.kind
          : v.late !== undefined
            ? 'late'
            : 'held';
    state.got = null;
    state.passed = false;
    if (res.win) {
      state.got = tracker.win({
        react: res.react ?? 0,
        valid: (res.react ?? 0) >= RULES.lucky,
        clear: state.next.clear ? state.next.from : 0,
        boss: state.next.boss,
      });
      state.top = Math.max(state.top, levelDir.level);
      state.tutDirty = tut.recordWin(state.next.from, {
        clear: state.next.clear,
        ran: state.ran,
      });
      if (state.got) hud.gain(state.got, state.pick);
    } else {
      tracker.lose(
        kind,
        kind === 'late' ? (v.late ?? null) : kind === 'early' ? (v.early ?? null) : null,
        state.litLane,
        !!v.ran,
      );
      if (tracker.over) {
        state.over = true;
        state.queued = false;
        state.hold = null;
        hud.cancelHold();
        state.retryAt = Infinity;
        state.endAt = nowGame + 7000;
        state.next.done = true;
      }
    }
    state.streak = tracker.streak;
    hud.hearts(tracker.lives);
  };

  const snapScissors = () => {
    scissors.snap();
    scissors.lock();
  };

  // EXACT 10-arg bits.emit call (fixes the _BufferGeometry NaN crash!)
  const burstSnipBits = (idx) => {
    const x = cutX(idx);
    const y = cutY();
    const z = zOf(idx);
    for (let i = 0; i < 22; i++) {
      bits.emit(
        x + rand(-0.1, 0.1),
        y + rand(-0.06, 0.08),
        z + rand(-0.1, 0.15),
        rand(-2.6, 3.4),
        rand(-1, 4.2),
        rand(-1, 2.5),
        rand(0.014, 0.034),
        pick(['#f6e6c6', '#ead5ae', fuses[idx].paint, '#fff4dc']),
        rand(0.6, 1.3),
        9,
      );
    }
  };

  const buildVerdictView = (c, v, litLane, next) => {
    if (v.win && next.clear) {
      return {
        big: next.boss ? c.bossDown : c.cleared,
        whole: next.boss,
        isGo: true,
        label: c.nextIs,
        num: next.level,
        unit: c.nextPost,
        sub: fmt(c.react, { n: Math.round(v.react ?? 0) }),
      };
    }
    if (v.win) {
      const left = v.left ?? 0;
      const react = v.react ?? 0;
      return {
        big:
          left < 60
            ? c.phew
            : react < RULES.lucky
              ? c.lucky
              : left < 200
                ? c.snipped
                : c.clean,
        label: c.left,
        num: left,
        unit: c.ms,
        sub: fmt(c.react, { n: Math.round(react) }),
      };
    }
    if (v.practice) {
      if (v.early !== undefined) return { big: c.tutEarly, sub: c.tutEarlySub };
      if (v.late !== undefined) return { big: c.tutLate, sub: c.tutLateSub };
      return { big: c.tutHeld, sub: c.tutHeldSub };
    }
    if (v.early !== undefined) {
      return {
        big: c.early,
        sub:
          v.early > 60 && !v.lit
            ? fmt(c.earlyBy, { n: (v.early / 1000).toFixed(1) })
            : c.earlyYet,
      };
    }
    if (v.late !== undefined) {
      return {
        big: c.late,
        label: v.late < 60 ? c.lateNear : c.lateBy,
        num: v.late,
        unit: c.ms,
      };
    }
    if (v.kind === 'wrong') {
      return {
        big: c.wrong,
        sub: v.ran ? c.ranOff : [c.litLeft, c.litRight, c.litMid][litLane],
      };
    }
    if (v.kind === 'none') {
      return { big: c.none, sub: c.noneSub };
    }
    return { big: c.boom, sub: c.held };
  };

  const scheduleVerdict = (delayMs, retryDelay) => {
    const v = state.verdict || {};
    const litLane = state.litLane;
    const next = state.next;
    const cutsShown = next.clear ? next.need : levelDir.cuts;
    const lives = tracker.lives;
    pendingAt = nowGame + delayMs;
    pendingVerdict = () => {
      hud.verdict((c) => buildVerdictView(c, v, litLane, next));
      hud.score();
      hud.level(next.from, cutsShown, next.need, !!v.win);
      hud.aim('off');
      if (!v.win && !v.practice) sfx.crack();
      if (next.clear) {
        const key = tut.clearHint(next.level);
        hud.hint(key, 1, 0.35, key === 'twist' ? next.level : 0);
      } else if (v.win) {
        hud.hint('more', 1, retryDelay, next.need - cutsShown);
      } else {
        hud.hint(
          tut.retryHint({
            practice: !!v.practice,
            done: !!next.done,
            lives,
            slower: next.slower,
          }),
          1,
          retryDelay,
          next.level,
        );
      }
    };
  };

  const onSever = () => {
    const idx = state.pick;
    const f = fuses[idx];
    const b = bombs[idx];
    const v = state.verdict;
    const two = state.two;
    const side = sideOf(idx) || -scissors.dir;
    const cleared = state.next.clear;
    state.wait = null;
    f.sever(1, two ? side : 1, two ? 0.009 : 0.004, two ? 0.45 : 1);
    const close = (v.left ?? 999) < (two ? 130 : 110);
    fuseSag[idx].t = 1;
    burstSnipBits(idx);
    if (close) sparks.burst(fuseSpark.p, 60, 8, { life: 0.55, size: 0.018 });
    state.ts = cleared ? 0.3 : close ? 0.1 : 0.2;
    state.tsT = 1;
    state.tsK = cleared ? 5 : close ? 1.7 : 3.2;
    stage.shake = 0.07;
    stage.zoom.to(cleared ? 1.08 : two ? (close ? 1.24 : 1.16) : close ? 1.4 : 1.24, 420, 0.85);
    stage.fy.to(cutY() * (cleared ? 0.2 : close ? 0.62 : 0.45), 420, 0.9);
    stage.fx.to(cutX(idx) * (cleared ? 0.2 : 0.5), 300, 1);
    sfx.race(0.2);
    stage.dimT = 0.72;
    stage.dimK = 5;
    if (state.n < 3) {
      b.lidU.set(1);
      b.peek.set(1);
      b.fear = 0.5;
    }
    after(cleared ? 0.05 : 0.12, () => {
      stage.dimT = 0;
      stage.dimK = cleared ? 7 : 2.6;
    });
    after(cleared ? 0.18 : 0.3, () => {
      stage.zoom.to(1, 26, 1);
      stage.fy.to(0, 26, 1);
      stage.fx.to(0, 26, 1);
    });
    trio.won(idx, cleared);
    if (state.n < 3) {
      after(cleared ? 0.2 : 0.42, () => {
        b.fear = 0;
        b.pup.to(1);
        b.wide.to(1);
        b.lidU.to(0.05);
      });
      after(cleared ? 0.3 : 0.7, () => b.peek.to(0));
    }
    if (!cleared) {
      after(0.95, () => {
        if (state.n < 3) {
          b.lidU.to(0.32);
          b.lidL.to(0.62);
        }
        b.sq.v -= 2.2;
        b.tilt.v += 1.1;
        sfx.sigh();
        const sz = b.size.x;
        for (let i = 0; i < 5; i++) {
          after(i * 0.05, () =>
            smoke.emit(b.x + 0.1 + i * 0.05, FLOOR_Y + 0.52 * sz, 1.15 * sz, {
              vx: 1.9 + i * 0.15,
              vy: 0.1,
              life: 0.95,
              s0: 0.1,
              s1: 0.46 * sz,
              a: 0.72,
              col: '#ffffff',
            }),
          );
        }
      });
    }
    if (isCrowd()) {
      pullLighters(130);
      return;
    }
    if (two) after(0.03, () => pullBack(SEATS[idx], 130, 0.85, 1.4));
    after(two ? 0.45 : 0.35, () => {
      primaryLighter.setLid(true);
      primaryLighter.kick(1, two ? 0 : 1.6, -2);
      if (!two) moveLighter(-0.05, 70);
    });
    after(0.85, () => {
      primaryLighter.setLid(false, 90);
      if (two) pullBack(-SEATS[idx], 24, 0.6, 1.72);
      else primaryLighter.pose(1.16, 2.92, 10, 24, 0.6);
    });
    if (two && !cleared) {
      const other = bombs[1 - idx];
      other.pup.to(0.75);
      after(0.5, () => {
        other.wide.to(1);
        other.pup.to(1);
        other.lidU.to(0);
        other.jump(4.2);
      });
      after(1.05, () => {
        other.lidL.to(0.5);
        other.tilt.v -= SEATS[idx] * 1.2;
      });
    }
  };

  const onWrongSever = () => {
    const p = state.pick;
    const t = state.target;
    const pb = bombs[p];
    const tb = bombs[t];
    const side = sideOf(p) || -scissors.dir;
    state.wait = null;
    state.wrongAt = p;
    fuses[p].sever(1.15, side, 0.009, 0.4);
    fuseSag[p].t = 1;
    burstSnipBits(p);
    hud.mark(p);
    state.ts = 0.05;
    state.tsT = 1;
    state.tsK = 2.6;
    stage.shake = 0.08;
    stage.dimT = 0.8;
    stage.dimK = 9;
    stage.zoom.to(1.13, 420, 0.85);
    stage.fx.to(cutX(p) * 0.32, 300, 1);
    stage.fy.to(-0.35, 300, 1);
    trio.wrong(p);
    pb.lidU.set(0);
    pb.wide.to(1.22, 300, 0.4);
    pb.pup.to(0.6);
    pb.fear = 0.3;
    pb.sq.v -= 3;
    tb.fear = 0;
    tb.lidU.to(0.5);
    tb.wide.to(1);
    tb.pup.to(0.9);
    after(0.16, () => {
      if (state.s === 'through') {
        stage.fx.to(cutX(t) * 0.25, 60, 1);
        stage.fy.to(-0.2, 60, 1);
        pb.wide.to(1.05);
      }
    });
  };

  const failOther = (kind, react, ran = false) => {
    state.s = 'through';
    state.verdict = { kind, ran };
    state.dirty = true;
    state.retryAt = nowGame + RETRY_WAIT;
    state.free = true;
    if (kind === 'wrong') state.wait = 'wrong';
    settleRound({ win: false, react });
    snapScissors();
    trackScissors(state.pick);
    sfx.snip(kind === 'wrong');
    state.burnS = clamp(burnPos(nowGame), 0.03, FUSE_LEN);
    state.vel = Math.max((FUSE_LEN - CUT_S) / (state.burn / 1000), state.burnS / 0.95);
    if (kind === 'wrong') {
      scheduleVerdict(260, 0.8);
      return;
    }
    sparks.burst(tmpVec.set(0, cutY() + 0.6, 0.6), 12, 3.4, { life: 0.22, size: 0.012 });
    scissors.y.v += 3;
    state.ts = 0.35;
    state.tsT = 1;
    state.tsK = 4;
    for (const b of bombs) {
      b.lookAt(0, -1.6);
      b.wide.to(1.16);
    }
    scheduleVerdict(140, 0.9);
  };

  const failEarly = (now) => {
    const early = Math.max(0, state.at + (state.act?.T ?? 0) * 1000 - now);
    const p = state.pick;
    const lit = state.ignited;
    const isTrio = state.n === 3;
    const li = nearestLighter(state.target);
    const l = lighters[li];
    state.s = 'whiff';
    state.dirty = true;
    state.verdict = { early, lit, practice: state.practice };
    state.retryAt = nowGame + RETRY_WAIT;
    settleRound({ win: false, early: true });
    visitors.leave();
    trio.gasp();
    snapScissors();
    if (p < 0) {
      scissors.y.to(-0.3, 330, 0.72);
    } else {
      trackScissors(p);
      scissors.x.to(isTrio ? 0.45 : state.two ? -1.05 : -1.18, 330, 0.72);
      if (isTrio) scissors.y.to(-0.5, 330, 0.72);
      scissors.z.to(0.12, 400, 0.8);
      fuses[p].dodge = 1;
      fuses[p].push = state.two ? -(sideOf(p) || -scissors.dir) * 0.4 : 1;
      whiffIdx = p;
    }
    sfx.snip(false);
    stage.shake = 0.05;
    stage.zoom.to(state.two ? 1.05 : 1.1, 200, 0.8);
    stage.fy.to(-0.25, 120, 1);
    scissors.tense = 0.2;
    if (state.n < 3) {
      for (const i of activeIdx()) {
        const b = bombs[i];
        b.wide.to(1.12);
        b.pup.to(0.7);
        b.lidU.to(0);
        b.lidL.to(0);
        b.fear = 0;
        b.sweat = 0;
      }
    }
    if (p >= 0) {
      after(0.04, () =>
        sparks.burst(tmpVec.set(cutX(p) + 0.25, cutY() + 0.05, 0.3), 14, 3.6, {
          life: 0.24,
          size: 0.012,
        }),
      );
    }
    scheduleVerdict(170, 0.5);
    if (!lit) {
      extinguishAll();
      after(0.16, () => {
        scissors.ro.to(-13 * DEG, 60, 0.35);
        if (isCrowd()) {
          activeLighters().forEach((_, i) => moveLighter(0.15, 120, 0.8, undefined, i));
        } else if (state.two) {
          pullBack(0, 120, 0.8);
        } else {
          moveLighter(0.2, 120);
        }
        whiffIdx = -1;
        stage.zoom.to(1, 40, 1);
        stage.fy.to(0, 40, 1);
      });
      for (let i = 0; i < 3; i++) {
        after(0.42 + i * 0.17, () => {
          for (const ll of activeLighters()) {
            ll.setLid(false, 900);
            ll.kick(0, 1.6, 1.4);
          }
          sfx.lid(false);
        });
        after(0.5 + i * 0.17, () => {
          for (const ll of activeLighters()) ll.setLid(true, 700);
        });
      }
      after(1.05, () => {
        const s = sideOf(state.target);
        moveLighter(1.3, 240, 0.95, s, li);
        l.x.t += tipX(state.target) - s * LANE_LAYOUT[state.n].tip;
        bombs[state.target].lookAt(tipX(state.target), 3);
      });
      after(1.24, () => strikeLighter(false, li));
      after(1.3, () => {
        state.burn = 620;
        igniteFuse(false);
      });
    }
  };

  // EXACT 10-arg bits.emit call inside explode!
  const explode = () => {
    if (state.wait === 'wrong') onWrongSever();
    const hadVerdict = !!state.verdict;
    if (!hadVerdict && state.practice) {
      state.verdict = { held: true, practice: true };
    }
    const t = state.target;
    const b = bombs[t];
    const x = b.x;
    const y = FLOOR_Y + 1.37 * b.size.x;
    const two = state.two;
    const sz = b.size.x;
    state.s = 'boom';
    state.dirty = true;
    state.boomed = t;
    state.streak = 0;
    state.wait = null;
    if (!hadVerdict) settleRound({ win: false, react: 1e6 });
    state.retryAt = Math.max(state.retryAt, nowGame + (hadVerdict ? 250 : 600));
    if (state.over) state.endAt = nowGame + 1350;
    fuseSpark.on = false;
    fuseSpark.k = 0;
    sfx.stopHiss(0.01);
    sfx.boom();
    trio.blown(t);
    b.swell = 0;
    b.popCap();
    fuses[t].group.visible = false;
    fuses[t].used = true;
    blast.fire(x, y, b.pz.x);
    sparks.burst(tmpVec.set(x, y + 0.35, 0.4), 120, 15, {
      life: 0.8,
      size: 0.022,
      grav: 11,
    });
    for (let i = 0; i < 34; i++) {
      const a = rand(0.1, 3.04);
      bits.emit(
        x + rand(-0.3, 0.3),
        y + 0.35,
        rand(-0.3, 0.6),
        Math.cos(a) * rand(2, 8),
        Math.sin(a) * rand(4, 12),
        rand(-1, 3.5),
        rand(0.025, 0.06),
        pick(['#f5361d', '#ffc21f', '#fff3d8', state.n === 3 ? COWARD_STYLES[t].color : '#20222a', '#f6e6c6']),
        rand(0.9, 1.7),
        15,
      );
    }
    stage.dim = 0.25;
    stage.dimT = 0;
    stage.dimK = 5;
    blastX = x;
    blastIntensity = 1;
    flashAlpha = calm ? 0.12 : 0.42;
    stage.shake = 0.42;
    stage.zoom.set(1.09);
    stage.zoom.to(1, 60, 0.6);
    stage.fx.to(0, 40, 1);
    stage.fy.to(0, 40, 1);
    state.ts = 0.35;
    state.tsT = 1;
    state.tsK = 6;
    sootMap.tools.t = sootMap[b.who].t = 1;
    scissors.x.to(-0.02, 60, 0.42);
    scissors.x.v -= 6;
    scissors.y.v += 9;
    scissors.ro.v += 5;
    scissors.ro.to(9 * DEG, 40, 0.3);
    scissors.y.to(0.1, 60, 0.4);
    if (isCrowd()) {
      pullLighters();
    } else {
      primaryLighter.kick(two ? 0 : 5, two ? 4 : 9, two ? -5 : -14);
      if (two) pullBack(sideOf(t), 30, 0.4);
      else primaryLighter.pose(1.18, 3.25, 4, 30, 0.4);
    }
    primaryLighter.setLid(true, 60);
    for (const l of lighters) l.flame.set(0);
    b.pup.to(0.62);
    b.wide.to(1.1);
    b.lidU.set(1);
    b.lidL.to(0);
    b.fear = 0;
    b.sq.v = -5;
    b.lookX.to(0);
    b.lookY.to(0);
    after(0.95, () => {
      b.lidU.to(0);
      b.blinkT = 0.4;
    });
    after(1.75, () => {
      b.lidU.to(0.34);
      b.lookX.to(two ? -(sideOf(t) || 1) * 0.8 : -0.7);
    });
    for (let i = 0; i < 9; i++) {
      after(0.8 + i * 0.22, () =>
        smoke.emit(x + rand(-0.25, 0.25), y + 0.65, 0.3, {
          life: 1.6,
          s0: 0.12,
          s1: 0.5 * sz,
          a: 0.42,
          vy: 1.3,
          col: '#6d6664',
        }),
      );
    }
    for (const i of activeIdx()) {
      if (i === t) continue;
      const other = bombs[i];
      const dx = sideOf(i) - sideOf(t) || 1;
      const dir = Math.sign(dx);
      sootMap[other.who].t = Math.abs(dx) > 1 ? 0.24 : 0.36;
      fuses[i].lean = 1.7;
      if (state.n === 3) continue;
      other.tilt.v -= dir * 5;
      other.jump(5);
      other.sq.v = -4;
      other.lidU.set(1);
      other.lidL.to(0);
      other.pup.to(0.55);
      other.wide.to(1.2);
      other.fear = 0;
      other.lookX.to(0);
      other.lookY.to(0);
      after(0.9, () => {
        other.lidU.to(0);
        other.blinkT = 0.5;
      });
      after(1.5, () => {
        other.lookX.to(-dir);
        other.lookY.to(-0.1);
      });
      after(2.3, () => {
        other.lookX.to(dir * 0.8);
        other.lookY.to(0.5);
        other.lidU.to(0.3);
        other.wide.to(1);
      });
    }
    if (hadVerdict) {
      if (pendingVerdict) pendingAt = Math.min(pendingAt, nowGame + 120);
    } else {
      scheduleVerdict(260, 0.3);
    }
  };

  const onRelease = (now) => {
    if (!canAct()) return;
    const left = state.t0 + state.burn - now;
    const react = now - state.t0;
    state.pick = pickAt(now);
    state.litLane = LANE_OF[sideOf(state.target)];
    const ranOff = state.ran && swaps.from[state.target] === state.lane;
    swaps.stop(histTime);
    if (state.practice) hud.hint('', 0);
    if (state.s === 'armed' || react < 0) {
      failEarly(now);
      return;
    }
    if (state.pick < 0) {
      failOther('none', react);
      return;
    }
    if (state.pick !== state.target) {
      failOther('wrong', react, ranOff);
      return;
    }
    state.dirty = true;
    state.retryAt = nowGame + RETRY_WAIT;
    if (left > 0) {
      state.s = 'cut';
      state.wait = 'sever';
      state.verdict = { win: true, left, react };
      if (state.fuse) {
        state.fuse = false;
        timers = timers.filter((item) => !item.boom);
      }
      state.burnS = Math.max(CUT_S + 0.03, burnPos(now));
      settleRound({ win: true, left, react });
      if (state.streak > state.best || state.next.clear || state.tutDirty) {
        state.best = Math.max(state.best, state.streak);
        saveState();
      }
      if (state.next.clear) {
        state.partyAt = nowGame + 210;
        state.retryAt = nowGame + (state.next.boss ? 1000 : CLEAR_WAIT);
      }
      snapScissors();
      trackScissors(state.pick);
      if (!state.two) scissors.x.v += 2.4;
      sfx.snip(true);
      scheduleVerdict(left < (state.two ? 130 : 110) ? 290 : 200, 1);
      if (state.next.clear) {
        after(2.7, () => {
          if (state.s === 'cut' && !holdTracker.held) enterIdle();
        });
      }
    } else {
      state.s = 'through';
      state.verdict = { late: -left, practice: state.practice };
      settleRound({ win: false, react });
      snapScissors();
      trackScissors(state.pick);
      if (!state.two) scissors.x.v += 2;
      sfx.snip(false);
      sparks.burst(tmpVec.set(cutX(state.pick) + 0.2, cutY(), zOf(state.pick) + 0.2), 8, 3, {
        life: 0.2,
      });
      scheduleVerdict(420, 0.4);
    }
  };

  const onLostHold = () => {
    state.queued = false;
    if (state.hold) {
      state.hold = null;
      hud.cancelHold();
    }
    if (canAct()) {
      state.dirty = true;
      enterIdle('broke');
    }
  };

  const interrupt = () => {
    if (holdTracker.held) holdTracker.drop();
    else onLostHold();
  };

  const showGameOver = () => {
    const final = tracker.final;
    if (!final) return;
    state.s = 'over';
    state.endAt = 0;
    timers = [];
    pendingVerdict = null;
    state.ts = state.tsT = 1;
    visitors.leave();
    const prevHigh = state.high;
    const mood = endMood(final, prevHigh);
    const prevN = state.n;

    fuseSpark.on = false;
    fuseSpark.k = 0;
    sfx.stopHiss(0.03);
    extinguishAll();
    hud.aim('off');
    hud.hint('', 0);
    hud.mark(-1);
    hud.title(false);
    hud.verdict(null);

    for (const f of fuses) {
      f.group.visible = false;
      f.used = true;
    }
    scissors.g.visible = false;
    for (const l of activeLighters()) l.pose(l.x.x, 8.4, 0, 60, 1);
    stage.dimT = 0;
    stage.dimK = 6;
    stage.zoom.to(1, 40, 1);
    stage.fx.to(0, 40, 1);
    stage.fy.to(0, 40, 1);

    const reachedCrowd = final.reached >= 4;
    const visibleOld = ACTIVE_INDICES[prevN].map((i) => bombs[i]).filter((b) => b.g.visible);
    const row = reachedCrowd
      ? prevN === 3
        ? [0, 1, 2]
            .sort((a, b) => swaps.at(a, nowGame).c - swaps.at(b, nowGame).c)
            .map((i) => cowardBombs[i])
        : [cowardBombs[0], cowardBombs[2], cowardBombs[1]]
      : [normalBombs[0], cowardBombs[2], normalBombs[1]];

    for (const b of visibleOld) {
      if (!row.includes(b)) {
        b.hop = Math.max(b.hop, 0.02);
        b.hopV = rand(19, 23);
        exitingBombs.push(b);
      }
    }
    [row[0], row[2], row[1]].forEach((b, i) => {
      bombs[i] = b;
    });
    row.forEach((b, i) => {
      const seat = i - 1;
      const px = seat * TRIO.bomb;
      const sz = normalBombs.includes(b) ? TRIO.friend : b.full;
      if (b.capPop) {
        b.capPop = null;
        b.cap.position.set(0, 0, 0);
        b.cap.rotation.set(0, 0, 0);
      }
      b.pz.to(seat ? 0 : 0.22, 110, 0.9);
      if (visibleOld.includes(b)) {
        b.size.to(sz, 90, 0.9);
        b.px.to(px, 110, 0.9);
        return;
      }
      b.restore();
      b.size.set(sz);
      b.tilt.set(0);
      if (mood === 'peek' && !seat) {
        b.hop = b.hopV = 0;
        b.px.set(4.2);
        b.pz.set(-1.05);
      } else {
        b.px.set(px);
        b.pz.set(seat ? 0 : 0.22);
        b.hop = 7 + i * 1.2;
        b.hopV = -5;
      }
    });
    for (const b of row) {
      sootMap[b.who].t = Math.max(
        sootMap[b.who].t > 0.9 ? 0.5 : sootMap[b.who].t,
        normalBombs.includes(b) ? 0.62 : 0.14,
      );
    }
    trio.tableau(mood, row);
    state.top = Math.max(state.top, final.reached);
    shareCtrl.show(final, { high: prevHigh, top: state.top, beat: null });
    if (final.score > state.high) {
      state.high = final.score;
      state.mine = final.score;
    }
    saveState();
    if (mood === 'party') state.partyAt = nowGame + 250;
    stage.fin.set(0).to(1, 34, 1);
    stage.band = view.endBand();
  };

  const restartGame = () => {
    if (state.s !== 'over') return;
    shareCtrl.hide();
    tracker = new ScoreTracker();
    state.over = false;
    state.queued = false;
    state.hold = null;
    state.practice = false;
    holdTracker.drop();
    hud.cancelHold();
    state.retryAt = 0;
    state.endAt = state.partyAt = 0;
    state.streak = 0;
    state.got = null;
    state.dirty = true;
    levelDir.reset();
    confetti.clear();
    stage.fin.to(0, 60, 1);
    for (const l of lighters) l.y.x = Math.max(l.y.x, 6);
    state.boomed = -1;
    swaps.set();
    const keepSolo = bombs.includes(normalBombs[0]) ? 1 : 0;
    for (const b of bombs) {
      if (!(keepSolo && b === normalBombs[0]) && !exitingBombs.includes(b)) {
        b.hop = Math.max(b.hop, 0.02);
        b.hopV = rand(19, 23);
        exitingBombs.push(b);
      }
    }
    [normalBombs[0], normalBombs[1], cowardBombs[2]].forEach((b, i) => {
      bombs[i] = b;
    });
    state.n = keepSolo;
    for (const k in sootMap) sootMap[k].x = sootMap[k].t = 0;
    enterIdle();
    hud.hearts(tracker.lives, true);
    hud.score();
  };

  // --- Input handling (HoldTracker + LaneSlider) ---
  let pendingPress = null;
  const holdTracker = new HoldTracker({
    start(x) {
      slider.begin(x, levelDir.bombs);
      sfx.unlock();
      const t = performance.now();
      clock.tick(t);
      nowGame = clock.at(t);
      const guard = nowGame < state.retryAt;
      const p = pendingPress || { x: view.width / 2, y: view.height * 0.78, via: 'touch' };
      pendingPress = null;
      state.queued = true;
      state.askedAt = nowGame;
      state.hold = {
        at: nowGame,
        startAt: Math.max(nowGame + 300, state.retryAt),
        guard,
        x: p.x,
        y: p.y,
        via: p.via,
      };
      if (guard) {
        scissors.y.v += 2.4;
        hud.nudge();
        hud.wait(p.x, p.y);
      } else {
        scissors.y.v -= 0.9;
        hud.pressHold(p.x, p.y);
      }
    },
    move(x, now) {
      const side = slider.move(x, now);
      if ((side || state.n === 3) && state.two && canAct()) steerLane(side);
    },
    release(now) {
      const h = state.hold;
      state.queued = false;
      state.hold = null;
      const t = performance.now();
      clock.tick(t);
      nowGame = clock.at(t);
      if (!canAct()) {
        if (h) {
          hud.cancelHold();
          if (!h.guard || !pendingVerdict) hud.shortTap();
          if (state.s === 'idle') idleCd = Math.max(idleCd, 0.55);
        }
        return;
      }
      onRelease(clock.at(now));
    },
    lost: onLostHold,
  });

  const syncTrioFuse = (i) => {
    const cur = swaps.at(i, nowGame);
    const prev = swaps.at(i, nowGame - 36);
    const b = bombs[i];
    b.px.set(cur.c * TRIO.bomb);
    b.pz.set(cur.z);
    b.lean.t = cur.c * TRIO.lean + b.shy;
    fuses[i].lay(
      cur.c * TRIO.cut,
      cur.c * TRIO.tip,
      cur.z,
      prev.c * TRIO.cut,
      prev.c * TRIO.tip,
      prev.z,
    );
  };

  const getEyeTarget = (i) => {
    const l = lighters[nearestLighter(i)];
    eyeVec.set(l.nozzle.x, Math.min(l.nozzle.y, 4.5), 0);
    return eyeVec;
  };

  // Initial load from archive & warm up
  const saved = await getArchive();
  applySaved(saved);
  trio.words(ZH.notMe, view.getFont());
  slider.width = view.width || 390;
  sparks.u.uRes.value.set(view.width || 390, view.height || 844);

  // Initial hero pose
  hud.level(1, 0, 1);
  hud.hearts(3, true);
  moveLighter(0.35, 60);
  primaryLighter.kick(-2.4, -1, 2);
  scissors.th.set(30 * DEG);
  scissors.open(42, 90, 0.45);
  {
    const key = tut.idleHint({ level: 1, bombs: 1, beat: null, cuts: 0 });
    hud.hint(key, 1, 0.25, 0);
  }

  let animSince = 0;
  let animState = '';
  let lastHeartBeat = 0;
  let bandTick = 0;
  let lastHudPush = 0;

  const pushHud = (realDt, immediate = false) => {
    // Advance HUD springs/animations
    const ty = hud.t.step(realDt);
    const titleAlpha = clamp(ty * 1.2 - 0.1);

    if (hud.verdictFn) hud.v += realDt;
    hud.hD -= realDt;
    if (hud.hD <= 0) hud.h = damp(hud.h, hud.hT, 9, realDt);
    const goNow = hud.hintKey === 'releaseNow' && hud.hT > 0;
    hud.goPop = damp(hud.goPop, 0, 12, realDt);
    hud.n = damp(hud.n, 0, 9, realDt);
    const pressing = !!(state.hold && !state.hold.guard && holdTracker.held);
    hud.ph = damp(hud.ph, pressing ? 1 : 0, pressing ? 26 : 16, realDt);

    const showCue =
      tut.showIdleCue({
        state: state.s,
        level: levelDir.level,
        readyForRetry: nowGame >= state.retryAt,
      }) &&
      !state.over &&
      !goNow &&
      hud.hT > 0;
    hud.cue = showCue ? damp(hud.cue, 1, 10, realDt) : canAct() ? 0 : damp(hud.cue, 0, 18, realDt);
    const cs = cueAnimState(simTime, {
      active: !!(state.hold && holdTracker.held),
      calm,
    });

    hud.l = damp(hud.l, 0, 3.2, realDt);
    hud.c = damp(hud.c, 0, 5, realDt);
    hud.k = damp(hud.k, 0, 6, realDt);
    hud.p = damp(hud.p, 0, 4, realDt);

    if (hud.g < 1.2) hud.g += realDt;
    hud.hb = damp(hud.hb, 0, 7, realDt);
    if (hud.ct < 0.9) hud.ct += realDt;

    const waiting = !!(state.hold && state.hold.guard && holdTracker.held);
    if (waiting) {
      hud.rq = clamp((nowGame - state.askedAt) / Math.max(1, state.hold.startAt - state.askedAt));
    }
    hud.r = waiting ? 1 : damp(hud.r, 0, 11, realDt);

    const aimOn = hud.aimMode !== 'off';
    hud.a = damp(hud.a, aimOn ? 1 : 0, aimOn ? 8 : 16, realDt);
    if (hud.a > 0.01) {
      const target = hud.aimMode === 'ask' ? Math.sin(simTime * 3.4) : hud.aimSide;
      hud.x.to(target, hud.aimMode === 'live' ? 900 : 160, 0.8);
      hud.x.step(realDt);
    }

    let markObj = null;
    if (hud.markIdx >= 0) {
      hud.m += realDt;
      const pIn = clamp(hud.m / 0.13);
      const pOut = clamp((hud.m - 1.5) / 0.3);
      const pt = stage.project(cutX(hud.markIdx), cutY() + 0.62);
      markObj = {
        x: pt[0],
        y: pt[1],
        opacity: pIn > 0 ? 1 - pOut : 0,
        scale: lerp(2.1, 1, easeOutBack(pIn, 2.2)),
        deg: lerp(-24, -5, pIn),
      };
    }

    if (animState !== state.s) {
      animState = state.s;
      animSince = 0;
    }
    animSince += realDt;
    const canShowRec =
      state.s === 'idle' ||
      state.s === 'over' ||
      ((state.s === 'cut' || state.s === 'boom') && animSince > 1);
    hud.lo = damp(hud.lo, canShowRec ? 1 : 0, canShowRec ? 8 : 22, realDt);

    let gainObj = null;
    if (hud.g < 1.2) {
      const p = clamp(hud.g / 0.16);
      gainObj = {
        g1: hud.g1,
        g2: hud.g2,
        x: hud.gx,
        y: hud.gy - 34 * smoothstep(0, 1.1, hud.g),
        alpha: hud.g < 0 ? 0 : 1 - smoothstep(0.75, 1.1, hud.g),
        scale: lerp(1.7, 1, easeOutBack(p, 2)),
        g2Alpha: clamp((hud.g - 0.18) / 0.12),
      };
    }

    const nowPerf = performance.now();
    if (!immediate && nowPerf - lastHudPush < 32) return;
    lastHudPush = nowPerf;

    const endLive = shareCtrl.on && nowPerf >= shareCtrl.armed;
    const endOpacity = shareCtrl.on ? Math.min(1, shareCtrl.t / 0.28) : 0;
    const epScale =
      shareCtrl.on && shareCtrl.t < 1.2
        ? 1 + 0.5 * (1 - Math.min(1, shareCtrl.t / 0.32)) ** 3
        : 1;

    view.drawHud(
      'detail',
      {
        simTime,
        over: state.s === 'over',
        two: state.two,
        bombs: state.n,
        muted: sfx.muted,
        flashAlpha,
        titleChars: ZH.title,
        titleAlpha,
        lvPre: ZH.pre,
        lvPost: ZH.post,
        level: hud.curLevel,
        cuts: hud.curCuts,
        need: hud.curNeed,
        lnScale: 1 + hud.l * 0.6,
        pipScale: 1 + hud.c * 1.3,
        paceText: hud.paceMs ? `${(hud.paceMs / 1000).toFixed(2)}${ZH.sec}` : '',
        paceAlpha: 1 - hud.lo,
        paceScale: 1 + hud.p * 0.55,
        lives: hud.livesShown,
        crackIdx: hud.crack,
        crackT: hud.ct,
        scoreText: formatNum(tracker.score),
        ptsScale: 1 + hud.k * 0.45,
        streak: state.streak,
        streakLabel: ZH.streak,
        knScale: 1 + hud.k * 0.5,
        high: state.high,
        highText: formatNum(state.high),
        best: state.best,
        bestLabel: ZH.best,
        recAlpha: hud.lo,
        verdict: hud.verdictView,
        verdictAlpha: hud.verdictFn ? 1 : 0,
        verdictTime: hud.v,
        hintKey: hud.hintKey,
        hintText: hud.hintText,
        hintAlpha: hud.h,
        hintDisplayAlpha: goNow ? hud.h : hud.h * (0.8 + 0.2 * Math.sin(simTime * 3.2)),
        hintScale: 1 + 0.14 * hud.n + 0.22 * hud.goPop - 0.04 * hud.ph,
        cueAlpha: hud.cue,
        cuePress: cs.press,
        cueGlow: cs.glow,
        aim: hud.a > 0.01 ? { mode: hud.aimMode, x: hud.x.x, alpha: hud.a } : null,
        mark: markObj,
        gain: gainObj,
        holdHalo:
          hud.ph > 0.01
            ? {
                x: hud.phX,
                y: hud.phY,
                alpha: hud.ph,
                scale: lerp(1.12, 0.92, hud.ph) * (1 + 0.03 * Math.sin(simTime * 12)),
              }
            : null,
        ring:
          hud.r > 0.01
            ? {
                x: hud.rX,
                y: hud.rY,
                alpha: hud.r,
                scale: waiting ? 1 + 0.12 * hud.n : 1 + (1 - hud.r) * 0.5,
                progress: hud.rq,
              }
            : null,
        endWords: shareCtrl.words,
        endOpacity,
        epScale,
        endLive,
        endLiveTime: shareCtrl.t,
        againLabel: ZH.end.again,
        againPressed: shareCtrl.pressed,
        activeMotion: true,
      },
      { immediate },
    );
  };

  return {
    group,
    name: 'detail',
    mount() {
      lastPerf = performance.now();
      clock.tick(lastPerf);
      nowGame = clock.at(lastPerf);
      slider.width = view.width || 390;
      sparks.u.uRes.value.set(view.width || 390, view.height || 844);
      stage.contact[0].visible = true;
      stage.contact[1].visible = false;
      stage.contact[2].visible = false;
      if (state.s === 'over') {
        stage.band = view.endBand();
        stage.fin.set(1);
      } else {
        stage.band = null;
        stage.fin.set(0);
      }
      pushHud(0, true);
    },
    resize(w, h) {
      slider.width = w;
      sparks.u.uRes.value.set(w, h);
      if (state.s === 'over') stage.band = view.endBand();
    },
    unmount() {
      interrupt();
      sfx.sleep();
      stage.fire.intensity = 0;
      stage.band = null;
      stage.fin.set(0);
    },
    cancel() {
      interrupt();
    },
    onFontReady() {
      trio.words(ZH.notMe, view.getFont());
      pushHud(0, true);
    },
    input(type, info, event) {
      if (type === 'pointerdown') {
        if (info.muteHit) {
          userTouchedMute = true;
          sfx.mute(!sfx.muted);
          saveState({ mute: sfx.muted });
          pushHud(0, true);
          return null;
        }
        if (state.s === 'over') {
          if (info.againHit && performance.now() >= shareCtrl.armed) {
            shareCtrl.pressed = true;
            pushHud(0, true);
          }
          return null;
        }
        if (event?.pointerType === 'mouse' && event.button !== 0) return null;
        pendingPress = { x: info.x, y: info.y, via: event?.pointerType || 'touch' };
        const pid = `p${event?.pointerId ?? 0}`;
        holdTracker.press(pid, event?.pointerType || 'touch', info.x, event?.isPrimary !== false, info.y);
        pendingPress = null;
        return null;
      }
      if (type === 'pointermove') {
        const pid = `p${event?.pointerId ?? 0}`;
        if (!holdTracker.has(pid)) return null;
        holdTracker.move(pid, info.x, event?.timeStamp || performance.now());
        return null;
      }
      if (type === 'pointerup') {
        if (state.s === 'over') {
          const hit = shareCtrl.pressed && info.againHit && performance.now() >= shareCtrl.armed;
          shareCtrl.pressed = false;
          if (hit) {
            sfx.tick();
            restartGame();
          }
          pushHud(0, true);
          return null;
        }
        const pid = `p${event?.pointerId ?? 0}`;
        holdTracker.release(pid, performance.now(), info.x);
        return null;
      }
      if (type === 'pointercancel') {
        shareCtrl.pressed = false;
        const pid = `p${event?.pointerId ?? 0}`;
        if (holdTracker.has(pid)) holdTracker.drop();
        return null;
      }
      return null;
    },
    update(_t, _dtClamp) {
      const perfNow = performance.now();
      const rawMs = perfNow - lastPerf;
      const realDt = Math.min(Math.max(0, rawMs / 1000), 0.05);
      lastPerf = perfNow;
      clock.tick(perfNow);
      nowGame = clock.at(perfNow);

      if (rawMs > CLOCK_VOID && (canAct() || state.hold)) interrupt();
      holdTracker.step();

      if (pendingVerdict && nowGame >= pendingAt) {
        const fn = pendingVerdict;
        pendingVerdict = null;
        fn();
      }
      if (
        state.hold &&
        holdTracker.held &&
        !holdTracker.held.loose &&
        !state.over &&
        nowGame >= state.hold.startAt
      ) {
        state.hold = null;
        hud.cancelHold();
        startRound();
      }
      if (state.endAt && nowGame >= state.endAt && state.s !== 'over') showGameOver();
      if (state.partyAt && nowGame >= state.partyAt) {
        state.partyAt = 0;
        const big = state.s === 'over' || !!state.next?.boss;
        confetti.fire(stage.halfWidth(0), { k: big ? 2 : 1, calm });
        sfx.party(big ? 1.25 : 1);
      }

      state.ts = state.ts + (state.tsT - state.ts) * (1 - Math.exp(-state.tsK * realDt));
      const dt = realDt * state.ts;
      simTime += dt;

      for (let i = 0; i < timers.length; i++) {
        if (timers[i].at <= simTime) timers.splice(i--, 1)[0].fn();
      }

      // ALL beat actions (exact port of engine.ts)
      if (state.s === 'armed' && state.act) {
        const elapsed = (nowGame - state.at) / 1000;
        while (
          state.s === 'armed' &&
          state.bi < state.act.beats.length &&
          state.act.beats[state.bi].t <= elapsed
        ) {
          const beat = state.act.beats[state.bi++];
          if (beat.act === 'guest') {
            const home = visitors.come(beat.side ?? 1, !!beat.shy, stage);
            if (home) {
              state.gaze = {
                x: home[0],
                y: home[1],
                who: Math.random() < 0.3 ? -1 : home[0] < 0 ? 0 : 1,
                until: nowGame + rand(450, 800),
              };
            }
            continue;
          }
          if (beat.act === 'bit') {
            trio.play(beat.kind || 'cover', beat.side ?? 0);
            continue;
          }
          if (beat.act === 'swap') {
            triggerSwap(beat.a ?? 0, beat.b ?? 1, beat.dur ?? 340);
            continue;
          }
          state.still = beat.act === 'freeze' ? nowGame : Infinity;
          const li = beat.l || 0;
          const l = lighters[li];
          if (beat.act === 'go') {
            moveLighter((beat.p ?? 0) + rand(-0.03, 0.03), beat.k || 60, beat.z || 0.8, beat.s, li);
          } else if (beat.act === 'strike') {
            strikeLighter(!!beat.dud, li);
            if (beat.dud) flinch((lighterPose[li] > 0.8 ? 1 : 0.6) * (state.m > 1 ? 0.7 : 1));
          } else if (beat.act === 'flame') {
            setFlame(!!beat.on, li);
          } else if (beat.act === 'freeze') {
            l.jit = 0;
            l.x.to(l.x.x);
            l.y.to(l.y.x);
            l.rz.to(l.rz.x);
            l.x.v = l.y.v = l.rz.v = 0;
          } else if (beat.act === 'away') {
            moveLighter(-0.15, 80);
            primaryLighter.ry.to(38 * DEG);
            primaryLighter.rz.to(6 * DEG);
          } else if (beat.act === 'sulk') {
            l.jit = 0.1;
            l.y.to(l.y.x - 0.42, 26, 0.7);
            l.rz.to(l.rz.t + l.dir * 0.42, 30, 0.5);
            l.setLid(false, 60);
            setFlame(false, li);
            for (let j = 0; j < 4; j++) {
              after(j * 0.09, () =>
                smoke.emit(l.nozzle.x, l.nozzle.y + 0.05, 0.25, {
                  life: 0.8,
                  s0: 0.05,
                  s1: 0.26,
                  a: 0.42,
                  vy: 1,
                  col: '#c9c3bd',
                }),
              );
            }
            sfx.sputter();
          } else if (beat.act === 'perk') {
            l.setLid(true, 300);
            l.kick(0.4, 5, -9);
            moveLighter(0.45, 160, 0.5, undefined, li);
            sfx.lid(true);
          } else if (beat.act === 'exit') {
            l.jit = 1;
            l.pose(l.x.x + l.dir * 0.4, 7.4, l.dir * 40, 34, 1);
            l.side = null;
          } else if (beat.act === 'lid') {
            l.setLid(!!beat.on, 420);
            if (!beat.on) sfx.lid(false);
          }
        }
        if (elapsed >= state.act.T) igniteFuse(true);
      } else if (state.s === 'idle' && !state.hold) {
        idleCd -= dt;
        if (idleCd <= 0) runIdleDemo();
      }

      if (
        state.s === 'burning' &&
        state.chase &&
        !state.fresh &&
        nowGame >= state.t0 + state.chase.at - SWAP_WIND
      ) {
        const ch = state.chase;
        state.chase = null;
        if (triggerSwap(ch.a, ch.b, ch.dur, ch.lit) && ch.lit) {
          state.ran = true;
          if (state.teach) hud.hint('chase', 1);
        }
      }

      const targetFuse = fuses[state.target];
      const targetBomb = bombs[state.target];
      if (state.s === 'burning') {
        state.burnS = burnPos(nowGame);
        if (nowGame >= state.t0 + state.burn) {
          state.s = 'through';
          if (state.practice) hud.hint('', 0);
        }
      } else if (state.s === 'through' || (state.s === 'whiff' && state.ignited)) {
        state.burnS = state.free ? state.burnS - state.vel * dt : burnPos(nowGame);
        if (state.wait === 'wrong' && scissors.closed) onWrongSever();
        if (state.free && !state.wait && state.kindDone !== state.t0 && state.burnS < 1.5) {
          state.kindDone = state.t0;
          targetBomb.lidU.to(0);
          targetBomb.wide.to(1.2);
          targetBomb.pup.to(0.45);
          targetBomb.fear = 1.3;
          trio.doomed(state.target);
        }
        if (state.burnS <= 0.02 && !state.fuse) {
          state.fuse = true;
          fuseSpark.on = false;
          sfx.stopHiss(0.02);
          state.s = 'through';
          targetBomb.pup.to(0.36);
          targetBomb.wide.to(1.24);
          targetBomb.lidU.to(0);
          targetBomb.fear = 1.6;
          targetBomb.sq.v -= 1.5;
          sfx.gulp();
          stage.zoom.to(state.two ? 1.08 : 1.13, 130, 0.9);
          stage.fy.to(-0.55, 130, 0.95);
          stage.fx.to(cutX(state.target) * 0.35, 130, 1);
          after(0.27, () => {
            state.fuse = false;
            explode();
          }).boom = true;
        }
        state.burnS = Math.max(0, state.burnS);
      } else if (state.s === 'cut' && state.burnS < 90) {
        if (state.wait === 'sever' && scissors.closed) onSever();
        if (state.burnS > CUT_S + 0.005) {
          state.burnS = Math.max(
            CUT_S,
            state.burnS - Math.max((FUSE_LEN - CUT_S) / (state.burn / 1000), 4.4) * dt * 1.15,
          );
        } else if (fuseSpark.on) {
          fuseSpark.on = false;
          sfx.stopHiss(0.2);
          sfx.fizz();
          targetFuse.at(CUT_S + 0.02, sparkPos, true);
          for (let i = 0; i < 6; i++) {
            smoke.emit(sparkPos[0], sparkPos[1], sparkPos[2], {
              life: rand(0.8, 1.4),
              s0: 0.08,
              s1: rand(0.3, 0.5),
              a: 0.45,
              vy: rand(0.6, 1.8),
              vx: rand(-0.6, 0.6),
              col: '#d9cfc2',
            });
          }
          sparks.burst(tmpVec.set(sparkPos[0], sparkPos[1], sparkPos[2]), 20, 4, { life: 0.4 });
        }
        if (!fuseSpark.on) {
          targetFuse.u.uEmber.value = damp(targetFuse.u.uEmber.value, 0, 1.6, dt);
        }
      }

      if (state.fuse) targetBomb.swell = damp(targetBomb.swell, 0.13, 9, dt);

      for (const l of lighters) {
        if (l.g.visible) {
          l.step(dt);
          if (l.y.x > 7 && l.y.t > 7.6) l.g.visible = false;
        }
      }

      const near = activeIdx().map(
        (i) =>
          1 -
          smoothstep(
            state.two ? 0.34 : 0.42,
            state.two ? 0.95 : 1.25,
            Math.min(...activeLighters().map((l) => lighterDist(i, l))),
          ),
      );
      const maxNear = near.length ? Math.max(...near) : 0;
      const maxFlame = Math.max(...activeLighters().map((l) => l.flame.x));
      const lastHeart = tracker.lives === 1 && !state.over;

      if (state.s === 'armed') {
        glowTrack = damp(glowTrack, maxNear, maxNear > glowTrack ? 9 : 3.5, dt);
        const freezeP = clamp((nowGame - state.still) / 650);
        const undecided = state.lane === null;
        scissors.tense = lerp(0.3, 1.25, glowTrack) + maxFlame * 0.4;
        scissors.th.to(
          (undecided
            ? lerp(24, 33, glowTrack)
            : state.two
              ? lerp(36, 47, glowTrack)
              : lerp(37, 56, glowTrack)) *
            DEG -
            freezeP * 13 * DEG,
          state.two ? 260 : 150,
          0.55,
        );
        if (state.two) {
          scissors.x.to(
            undecided ? 0 : lerp(-0.08, 0.06, glowTrack) * (state.n === 3 ? 0.6 : 1),
            90,
            0.6,
          );
        } else {
          scissors.x.to(lerp(-0.2, 0.12, glowTrack), 90, 0.6);
        }
        scissors.y.to(
          lerp(-0.1, 0.07, glowTrack) * (state.n === 3 ? 0.5 : 1) +
            noise1D(simTime * 1.4, 90) * 0.05,
          90,
          0.7,
        );
        scissors.ro.to(
          (lerp(-6, 3, glowTrack) * (state.two ? 0.5 : 1) + noise1D(simTime * 1.1, 91) * 2.4) * DEG,
          70,
          0.6,
        );
        for (const i of activeIdx()) {
          if (trio.holds(i)) continue;
          const b = bombs[i];
          const nr = near[i];
          const chosen = state.two && i === state.pick ? 0.16 : 0;
          b.fear = nr * 0.5 + maxFlame * 0.25 * nr + chosen + (lastHeart ? 0.14 : 0);
          b.lidU.t = lerp(0.13, 0, Math.max(nr, chosen * 3, lastHeart ? 0.8 : 0));
          b.wide.t = 1 + nr * 0.06 + (lastHeart ? 0.05 : 0);
          b.pup.t = lerp(lastHeart ? 0.86 : 1, 0.72, nr);
          b.sweat = lastHeart ? 1 : 0;
        }
        const zoomK = state.two ? 0.4 : 1;
        stage.zoom.to(1 + glowTrack * 0.085 * zoomK, 30, 1);
        stage.fy.to(glowTrack * 0.2 * zoomK, 30, 1);
        stage.fx.to(state.two ? 0 : glowTrack * 0.05, 30, 1);
        if (lastHeart && nowGame >= lastHeartBeat) {
          lastHeartBeat = nowGame + lerp(900, 640, glowTrack);
          sfx.pulse();
          hud.beat();
        }
      }

      if (state.s === 'armed' || state.s === 'idle' || state.s === 'whiff') {
        for (const i of activeIdx()) {
          if (trio.holds(i)) continue;
          const g = state.gaze;
          const eye = getEyeTarget(i);
          if (g && nowGame < g.until && (g.who < 0 || g.who === i)) bombs[i].lookAt(g.x, g.y);
          else bombs[i].lookAt(eye.x * (state.two ? 1 : 0.8), eye.y);
        }
      }

      trio.step(dt, {
        s: state.s,
        near,
        eye: getEyeTarget,
        fire: fuseSpark.on ? fuseSpark.p : null,
        last: lastHeart,
      });

      if (state.n === 3 && state.s !== 'over') {
        for (const i of activeIdx()) syncTrioFuse(i);
      }

      for (const i of [0, 1, 2]) {
        const f = fuses[i];
        const b = bombs[i];
        const contact = stage.contact[i];
        if (!b.g.visible) {
          contact.visible = false;
          continue;
        }
        const nr = near[i] || 0;
        f.out = state.n === 3 ? sideOf(i) : SEATS[i];
        f.lean = damp(f.lean, (nr * 0.22 + maxFlame * nr * 0.2) * (f.out ? 1 : 0.5), 9, dt);
        f.tremble = state.s === 'burning' && i === state.target ? 0.5 : nr * 0.5;
        f.dodge = damp(f.dodge, whiffIdx === i ? 1 : 0, whiffIdx === i ? 60 : 12, dt);
        fuseSag[i].x = damp(fuseSag[i].x, fuseSag[i].t, 14, dt);
        f.sag = fuseSag[i].x;
        b.step(dt);
        if (b.landed) {
          if (b.landed > 6 && state.s !== 'over') {
            sfx.thud(state.n === 3 ? 0.9 : 1.3);
            stage.shake = Math.max(stage.shake, 0.07);
            if (state.n === 3) {
              trio.landed(i);
            } else if (i) {
              bombs[0].jump(3.2);
              bombs[0].blink = 1;
            }
          }
          b.landed = 0;
        }
        if (state.n === 3) f.lock.to(b.hop < 0.7 ? 1 : 0, 130, 1);
        b.neck(f.root, f.up);
        f.rootTilt = -b.g.rotation.z;
        f.grow = fuseGrow[i].step(dt);
        f.u.uBurn.value = i === state.target && state.burnS <= FUSE_LEN ? state.burnS : 99;
        f.wilt = 1;
        f.u.uPick.value = damp(
          f.u.uPick.value,
          state.two && canAct() && i === state.pick ? 1 : 0,
          18,
          realDt,
        );
        if (f.group.visible) {
          f.step(dt);
          f.skin();
        }
        contact.visible = true;
        contact.position.x = b.x;
        contact.position.z = b.pz.x;
        contact.scale.setScalar(b.size.x / (1 + b.hop * 0.5));
      }

      if (state.s !== 'over' && state.n < 2 && bombs[1].g.visible && bombs[1].px.x > 4.2) {
        bombs[1].g.visible = fuses[1].group.visible = stage.contact[1].visible = false;
      }

      for (let i = exitingBombs.length - 1; i >= 0; i--) {
        const b = exitingBombs[i];
        b.hopV = Math.max(b.hopV, 17);
        b.step(dt);
        b.landed = 0;
        if (b.hop > 9.5) {
          b.g.visible = false;
          exitingBombs.splice(i, 1);
        }
      }

      if (state.n === 3 && state.s !== 'over') {
        histTime = nowGame;
        fuseHistory.push({
          t: nowGame,
          x: fuses.map((f, i) => (f.cut ? cutX(i) : f.at(CUT_S, sparkPos)[0])),
        });
        while (fuseHistory.length > 2 && fuseHistory[1].t < nowGame - 700) {
          fuseHistory.shift();
        }
        if (canAct()) state.pick = pickAt();
      }

      scissors.step(dt, realDt);

      if (fuseSpark.on || fuseSpark.k > 0) {
        targetFuse.at(clamp(state.burnS, 0, FUSE_LEN), sparkPos);
        if (fuseSpark.on) fuseSpark.p.set(sparkPos[0], sparkPos[1], sparkPos[2] + 0.02);
        if (fuseSpark.on || state.s === 'cut') {
          for (const i of activeIdx()) {
            if (trio.holds(i) || (state.s === 'cut' && state.next.clear)) continue;
            if (state.wrongAt === i && state.burnS > 1.5) {
              bombs[i].lookAt(cutX(i), 0);
            } else if (
              state.free &&
              state.verdict?.kind === 'wrong' &&
              i === state.target &&
              state.burnS > 1.5
            ) {
              bombs[i].lookX.t = Math.sign(sideOf(state.pick) - sideOf(i)) * 0.9;
              bombs[i].lookY.t = 0.45;
            } else {
              bombs[i].lookAt(fuseSpark.p.x, fuseSpark.p.y);
            }
          }
        }
      }

      fuseSpark.step(dt, stage, sparks, smoke, 1);
      if (blastIntensity > 0) {
        blastIntensity = Math.max(0, blastIntensity - dt * 3);
        stage.fire.intensity = 150 * blastIntensity * blastIntensity;
        stage.fire.position.set(blastX, cutY() - 0.98, 2.4);
      }

      let hottest = null;
      lighters.forEach((l, i) => {
        lighterFlames[i].step(dt, l.g.visible ? l.flame.x : 0, l.nozzle, l.vel);
        lighterFlames[i].m.scale.setScalar(lerp(1, l.size.x / 0.94, 0.8));
        if (l.flame.x > 0.05 && (!hottest || l.flame.x > hottest.flame.x)) hottest = l;
      });
      if (!fuseSpark.on && !blastIntensity && hottest) {
        stage.fire.position.set(hottest.nozzle.x - 0.1 * hottest.dir, hottest.nozzle.y + 0.4, 0.8);
        stage.fire.intensity = hottest.flame.x * 3.2;
      }

      visitors.step(dt, lighters[nearestLighter(0)].nozzle);
      confetti.step(realDt);
      sparks.step(dt);
      smoke.step(dt);
      blast.step(dt);
      bits.step(dt);

      for (const k in sootMap) {
        const s = sootMap[k];
        if (s.v !== s.t) {
          applySoot(k, Math.abs(s.x - s.t) < 0.01 ? s.t : damp(s.x, s.t, 30, dt));
        }
      }

      if (state.s === 'over') {
        shareCtrl.step(realDt);
        if (shareCtrl.t < 1.5 || ++bandTick % 30 === 0) stage.band = view.endBand();
      } else if (stage.band && stage.fin.t === 0 && stage.fin.x < 0.004) {
        stage.band = null;
      }

      stage.step(dt);
      const dimLight = lerp(1, 0.2, stage.dim);
      smoke.u.uL.value = lerp(1, 0.45, stage.dim);
      blast.u.uL.value = dimLight;
      for (const l of lighters) l.fuel.uniforms.uL.value = lerp(1, 0.4, stage.dim);
      for (const b of bombs) b.white.emissiveIntensity = lerp(0.1, 0.32, stage.dim);

      flashAlpha = Math.max(0, flashAlpha - realDt * 2.6);
      pushHud(realDt);

      if (state.fresh) {
        state.fresh = false;
        if (state.s === 'burning') state.t0 = clock.at(performance.now());
      }
    },
    dispose() {
      sfx.dispose();
      timers = [];
    },
  };
}
