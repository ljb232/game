import * as THREE from 'three';
import { Sfx } from './audio';
import {
  Bomb,
  COWARD_STYLES,
  TrioDirector,
  Visitors,
} from './characters';
import {
  Beat,
  planDuo,
  planSolo,
  planTrio,
  snapLane,
  SwapQueue,
} from './choreography';
import { CUT_S, FUSE_LEN, Fuse } from './fuse';
import {
  CUT_Y,
  DUO,
  FLOOR_Y,
  LANE_LAYOUT,
  setSoot,
  TIP_Y,
  TRIO,
} from './geometry';
import {
  COPY,
  fmt,
  Lang,
  POSTER_FONT_FAMILY,
} from './i18n';
import {
  cueAnimState,
  GameClock,
  HoldTracker,
  LaneSlider,
  mergeTut,
  normalizeTut,
  TutorialState,
  TutFlags,
} from './input';
import {
  FinalSummary,
  LevelDirector,
  planSwap,
  RULES,
  ScoreTracker,
  SwapPlan,
} from './levels';
import {
  clamp,
  damp,
  DEG,
  easeOutBack,
  lerp,
  noise1D,
  pick,
  rand,
  smoothstep,
  Spring,
} from './math';
import {
  buildPosterData,
  endMood,
  PosterData,
} from './poster';
import { PosterBand, Stage } from './stage';
import { Lighter, Scissors } from './tools';
import {
  Bits,
  Blast,
  Confetti,
  FlintSparks,
  FuseSpark,
  LighterFlame,
  Smoke,
} from './vfx';

const LIGHTER_COLORS = ['#ffc21f', '#ff6fae', '#58c8ff'] as const;
const SEATS = [-1, 1, 0] as const;
const LANE_OF: Record<number, number> = { [-1]: 0, 1: 1, 0: 2 };
const ACTIVE_INDICES: readonly (readonly number[])[] = [
  [],
  [0],
  [0, 1],
  [0, 1, 2],
];
const LIGHTER_SIDES: Record<number, Record<number, number[]>> = {
  1: { 1: [-1] },
  2: { 1: [-1], 2: [-1, 1] },
  3: { 1: [0], 2: [-1, 1], 3: [-1, 0, 1] },
};
const LIGHTER_SIZE: Record<string, number> = {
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
] as const;
const DUO_LIGHTER_POSES = [
  [0, 0.05, 3.3, 5],
  [0.6, 0.27, 3, 20],
  [1, DUO.tip - 0.47, 2.7, 30],
  [1.3, DUO.tip - 0.235, 2.55, 41],
] as const;
const TRIO_LIGHTER_POSES = [
  [0, 0.74, 0.66, 8],
  [0.6, 0.62, 0.24, 36],
  [1, 0.44, -0.05, 64],
  [1.3, 0.21, -0.15, 78],
] as const;

const RETRY_WAIT = 650;
const CLEAR_WAIT = 780;
const SWAP_WIND = 100;
const STORE_KEY = 'snip-on-spark';
const CLOCK_VOID = 2600;

interface SavedState {
  best?: number;
  high?: number;
  top?: number;
  lang?: string;
  mute?: boolean;
  tut?: Partial<TutFlags>;
}

interface VerdictData {
  win?: boolean;
  left?: number;
  react?: number;
  early?: number;
  lit?: boolean;
  late?: number;
  kind?: string;
  ran?: boolean;
  held?: boolean;
  practice?: boolean;
}

interface SettleInfo {
  clear: boolean;
  level: number;
  from: number;
  need: number;
  boss: boolean;
  slower: boolean;
  done?: boolean;
  practice?: boolean;
}

interface VerdictView {
  big: string[];
  whole?: boolean;
  label?: string;
  num?: number;
  unit?: string;
  sub?: string;
}

interface PlannedAct {
  T: number;
  beats: (Beat | { t: number; act: string; kind: string; side: number })[];
  end?: number;
  final?: string;
  home?: (number | null)[];
  seats?: number[];
}

function parseDareScore(search: string): number | null {
  try {
    const raw = new URLSearchParams(search).get('s');
    if (!raw) return null;
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 && n < 1e9 ? Math.floor(n) : null;
  } catch {
    return null;
  }
}

function cleanScore(val: unknown): number {
  const n = Number(val);
  return Number.isFinite(n) && n > 0 && n < 1e9 ? Math.floor(n) : 0;
}

function formatNum(n: number): string {
  return Math.max(0, Math.round(n)).toLocaleString('en-US');
}

function twistText(copy: (typeof COPY)[Lang], kind: string | number): string {
  return copy.twist?.[kind] || '';
}

export function startGame(root: HTMLElement): () => void {
  const getEl = <T extends HTMLElement = HTMLElement>(id: string): T =>
    root.querySelector(`#${id}`) as T;

  const gameEl = root;
  const canvas = getEl<HTMLCanvasElement>('c');
  const flashEl = getEl('flash');
  const muteBtn = getEl<HTMLButtonElement>('mute');

  const lang: Lang = 'zh';
  const getCopy = () => COPY[lang];

  let stage: Stage;
  try {
    stage = new Stage(canvas);
  } catch {
    const nogl = getEl('nogl');
    nogl.textContent = getCopy().nogl.join('');
    nogl.hidden = false;
    return () => {};
  }

  const scene = stage.scene;
  const fuses = SEATS.map((side) => new Fuse(scene, side));
  const normalBombs = [new Bomb(scene, -1), new Bomb(scene, 1)];
  const cowardBombs = SEATS.map((side, i) => new Bomb(scene, side, COWARD_STYLES[i]));
  const bombs: Bomb[] = [normalBombs[0], normalBombs[1], cowardBombs[2]];
  const exitingBombs: Bomb[] = [];
  const swaps = new SwapQueue();
  const fuseGrow = SEATS.map(() => new Spring(1, 260, 0.62));
  const scissors = new Scissors(scene);
  const lighters = LIGHTER_COLORS.map((col) => new Lighter(scene, col));
  const lighterPose = [0, 0, 0];
  const primaryLighter = lighters[0];
  const sparks = new FlintSparks(scene);
  const smoke = new Smoke(scene);
  const fuseSpark = new FuseSpark(scene);
  const lighterFlames = lighters.map(() => new LighterFlame(scene));
  const blast = new Blast(scene);
  const bits = new Bits(scene);
  const confetti = new Confetti(scene);
  const sfx = new Sfx();
  const visitors = new Visitors(scene, sfx, bits);
  const trio = new TrioDirector(scene, bombs, cowardBombs, {
    sfx,
    smoke,
    bits,
  });

  const levelDir = new LevelDirector();
  const slider = new LaneSlider();
  const tut = new TutorialState();
  const dareScore = parseDareScore(window.location.search);
  const calm =
    typeof window !== 'undefined' &&
    !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  visitors.calm = trio.calm = stage.calm = calm;

  trio.sideOf = (i: number) => sideOf(i);

  for (const b of [normalBombs[1], ...cowardBombs]) b.g.visible = false;
  for (const i of [1, 2]) {
    fuses[i].group.visible = false;
    lighters[i].g.visible = false;
  }

  let tracker = new ScoreTracker();
  const clock = new GameClock(performance.now());
  let nowGame = clock.at(performance.now());
  let lastPerf = performance.now();
  let simTime = 0;

  interface Scheduled {
    at: number;
    fn: () => void;
    boom?: boolean;
  }
  let timers: Scheduled[] = [];
  const after = (sec: number, fn: () => void): Scheduled => {
    const item: Scheduled = { at: simTime + sec, fn };
    timers.push(item);
    return item;
  };

  const state = {
    s: 'idle' as 'idle' | 'armed' | 'burning' | 'cut' | 'through' | 'whiff' | 'boom' | 'over',
    two: false,
    n: 1,
    m: 1,
    target: 0,
    lane: 0 as number | null,
    pick: 0,
    chase: null as SwapPlan | null,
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
    hold: null as null | {
      at: number;
      startAt: number;
      guard: boolean;
      x: number;
      y: number;
      via: string;
    },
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
    act: null as PlannedAct | null,
    verdict: null as VerdictData | null,
    next: {
      clear: false,
      level: 1,
      from: 1,
      need: 1,
      boss: false,
      slower: false,
      done: false,
      practice: false,
    } as SettleInfo,
    got: null as { cut: number; bonus: number; streak: number } | null,
    passed: false,
    tutDirty: false,
    dirty: false,
    boomed: -1,
    wrongAt: -1,
    fuse: false,
    free: false,
    wait: null as null | 'sever' | 'wrong',
    gaze: null as null | { x: number; y: number; who: number; until: number },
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
  const sideOf = (i: number) =>
    state.n === 3 ? swaps.side(i, nowGame) : SEATS[i];
  const zOf = (i: number) =>
    state.n === 3 && i >= 0 ? swaps.at(i, nowGame).z : 0;
  const cutX = (i: number) =>
    i < 0
      ? 0
      : (state.n === 3 ? swaps.at(i, nowGame).c : SEATS[i]) *
        LANE_LAYOUT[state.n]!.cut;
  const tipX = (i: number) =>
    (state.n === 3 ? swaps.at(i, nowGame).c : SEATS[i]) *
    LANE_LAYOUT[state.n]!.tip;
  const cutY = () => CUT_Y - LANE_LAYOUT[state.n]!.drop;
  const tipY = () => TIP_Y - LANE_LAYOUT[state.n]!.drop;
  const isCrowd = () => state.n === 3 || state.m > 1;

  const tmpVec = new THREE.Vector3();
  const eyeVec = new THREE.Vector3();
  const sparkPos: [number, number, number] = [0, 0, 0];
  let fuseHistory: { t: number; x: number[] }[] = [];
  let histTime = 0;

  const histAt = (t: number): number[] => {
    for (let i = fuseHistory.length - 1; i > 0; i--) {
      if (fuseHistory[i].t <= t) return fuseHistory[i].x;
    }
    return fuseHistory.length
      ? fuseHistory[0].x
      : SEATS.map((_, i) => swaps.at(i, nowGame).c * TRIO.cut);
  };

  const pickAt = (t = Infinity): number => {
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

  const lighterDist = (bombIdx: number, l: Lighter) =>
    Math.hypot(l.nozzle.x - tipX(bombIdx), l.nozzle.y - tipY());

  const nearestLighter = (bombIdx: number) => {
    let best = 0;
    for (let i = 1; i < state.m; i++) {
      if (lighterDist(bombIdx, lighters[i]) < lighterDist(bombIdx, lighters[best])) {
        best = i;
      }
    }
    return best;
  };

  const burnPos = (t: number) =>
    FUSE_LEN - ((t - state.t0) / state.burn) * (FUSE_LEN - CUT_S);

  const fuseSag = SEATS.map(() => ({ x: 0, t: 0 }));
  const sootMap: Record<string, { x: number; t: number; v: number }> = {
    tools: { x: 0, t: 0, v: 0 },
    left: { x: 0, t: 0, v: 0 },
    right: { x: 0, t: 0, v: 0 },
  };
  for (const st of COWARD_STYLES) sootMap[st.who] = { x: 0, t: 0, v: 0 };

  const applySoot = (who: string, val: number) => {
    const entry = sootMap[who];
    entry.x = entry.v = val;
    setSoot(val, who);
    if (who === 'tools') {
      for (const l of lighters) l.fuel.uniforms.uSoot.value = val;
    }
  };

  const poseScissors = (
    lane: number | 'solo',
    k?: number,
    z?: number,
    ox?: number,
    oz?: number,
  ) => {
    scissors.stand(lane, k, z, state.n === 3, ox, oz);
  };

  const trackScissors = (idx: number) => {
    if (state.n === 3 && idx >= 0 && state.lane !== null) {
      const l = state.lane;
      poseScissors(l, 1500, 0.86, cutX(idx) - l * TRIO.cut, zOf(idx));
    }
  };

  const pullLighters = (k = 70) => {
    for (const [i, l] of activeLighters().entries()) {
      lighterPose[i] = 0;
      l.jit = 1;
      l.pose(
        l.x.t + (l.dir > 0 ? 0.5 : -0.5),
        8.6 + i * 0.3,
        l.dir * 22,
        k,
        1,
      );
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

  const moveLighter = (
    p: number,
    k = 60,
    z = 0.8,
    side?: number | null,
    li = 0,
  ) => {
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
      l.pose(
        s * LANE_LAYOUT[state.n]!.tip + dir * rx,
        tipY() + ry,
        dir * ang,
        k,
        z,
      );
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
    const dir: [number, number, number] = [-0.75 * l.dir, 0.35, 0.3];
    sparks.burst(l.wheelPos, dud ? 30 : 12, 4.6, {
      dir,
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

  const setFlame = (on: boolean, li = 0) => {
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

  const bombX = (n: number, i: number) => (n === 2 ? SEATS[i] * DUO.bomb : 0);

  const dropIn = (i: number, h: number) => {
    const b = bombs[i];
    b.hop = h;
    b.hopV = -7;
    if (h > 0.9) fuses[i].lock.set(0);
  };

  const triggerSwap = (a: number, b: number, dur: number, lit = false): boolean => {
    if (state.n !== 3 || swaps.busy(nowGame) || !swaps.swap(a, b, nowGame + SWAP_WIND, dur)) {
      return false;
    }
    for (const [idx, isFront] of [
      [a, true],
      [b, false],
    ] as const) {
      trio.flee(idx, swaps.to[idx] - swaps.from[idx], dur, isFront, lit && isFront);
    }
    return true;
  };

  const swapCast = (nextN: number, prevN: number): boolean => {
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

  const setupStage = (n: number, m: number) => {
    const prevN = state.n;
    const prevM = state.m;
    const multi = n > 1;
    const active = ACTIVE_INDICES[n];
    const castChanged = swapCast(n, prevN);

    state.n = n;
    state.m = m;
    state.two = multi;
    gameEl.classList.toggle('two', multi);
    gameEl.classList.toggle('three', n === 3);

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
      if (active.some((idx) => bombs[idx] === exitingBombs[i])) {
        exitingBombs.splice(i, 1);
      }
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

  // --- Idle demos ---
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
      const idxAt = (sd: number) => SEATS.findIndex((_, i) => sideOf(i) === sd);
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
        state.m === 1
          ? sides[Math.floor(rand(sides.length))]
          : (l.side ?? sides[i % sides.length]);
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

  // --- End screen summary controller ---
  const endEl = getEl('end');
  const shareCtrl = {
    on: false,
    lang: 'en' as Lang,
    data: null as null | { f: FinalSummary; info: { high: number; top: number; beat: number | null } },
    words: null as PosterData | null,
    up: 0,
    armed: 0,
    t: 0,
    low: false,
    keys: new Set<string>(),
    held: null as Set<string> | null,
    byKey: false,
    pressed: null as null | { id: number; b: Element | null; at: number },

    bumpArm() {
      const t = performance.now();
      if (this.on && t < this.armed) {
        this.armed = Math.max(this.armed, Math.min(t + 500, this.up + 6000));
      }
    },

    allowClick(e: MouseEvent) {
      if (!this.on || performance.now() < this.armed) return false;
      if (e.detail === 0) {
        return !this.held || (!this.held.has('Enter') && !this.held.has('Space'));
      }
      const p = this.pressed;
      this.pressed = null;
      return !!p && p.at >= this.armed && p.b === e.currentTarget;
    },

    trapTab(e: KeyboardEvent) {
      const list = [getEl('again'), muteBtn].filter(
        (el) => !(el as HTMLButtonElement).disabled,
      );
      if (!list.length) return;
      const idx = list.indexOf(document.activeElement as HTMLElement);
      e.preventDefault();
      const next =
        idx < 0
          ? e.shiftKey
            ? list.length - 1
            : 0
          : (idx + (e.shiftKey ? -1 : 1) + list.length) % list.length;
      list[next].focus();
    },

    show(l: Lang, f: FinalSummary, info: { high: number; top: number; beat: number | null }) {
      this.on = true;
      this.lang = l;
      this.data = { f, info };
      this.up = performance.now();
      this.armed = this.up + 650;
      this.held = new Set(this.keys);
      this.pressed = null;
      this.t = 0;
      endEl.classList.add('on');
      this.say(l);
      if (document.activeElement && document.activeElement !== document.body) {
        (document.activeElement as HTMLElement).blur();
      }
    },

    hide() {
      if (!this.on) return;
      this.on = false;
      endEl.classList.remove('on', 'live');
      endEl.style.opacity = '0';
      this.data = null;
      if (document.activeElement && endEl.contains(document.activeElement)) {
        (document.activeElement as HTMLElement).blur();
      }
    },

    revise(patch: Partial<{ high: number; top: number; beat: number | null }>) {
      if (this.on && this.data) {
        this.data.info = { ...this.data.info, ...patch };
        this.say(this.lang);
      }
    },

    say(l: Lang) {
      this.lang = l;
      if (!this.on || !this.data) return;
      const { f, info } = this.data;
      const w = (this.words = buildPosterData(l, f, info));
      const c = COPY[l];
      getEl('et').textContent = w.title;
      getEl('es').textContent = w.story;
      getEl('el').textContent = w.label;
      getEl('ep').textContent = w.score;
      getEl('er').textContent = w.record;
      getEl('er').classList.toggle('hit', w.hit);
      getEl('eb').textContent = w.versus;
      getEl('eb').hidden = !w.versus;
      getEl('eb').classList.toggle('won', w.beaten);
      w.stats.forEach(([label, val], idx) => {
        getEl(`t${idx + 1}`).textContent = label;
        getEl(`k${idx + 1}`).textContent = val;
      });
      w.more.forEach(([label, val], idx) => {
        const el = getEl(`m${idx + 1}`);
        el.textContent = label;
        const b = document.createElement('b');
        b.textContent = val;
        el.append(b);
      });
      getEl('again').textContent = c.end.again;
      this.fit();
    },

    fit() {
      if (!this.on) return;
      const maxW = getEl('sum').clientWidth * (this.low ? 1 : 0.94);
      for (const id of ['et', 'es', 'ep', 'er', 'eb', 'ek', 'em']) {
        const el = getEl(id);
        el.style.zoom = '';
        el.style.fontSize = '';
        const sw = el.scrollWidth;
        if (sw > maxW && maxW > 0) {
          const fs = parseFloat(getComputedStyle(el).fontSize);
          if (id === 'ek' || id === 'em') {
            el.style.zoom = String(Math.max(0.6, maxW / sw));
          } else {
            el.style.fontSize = `${(fs * maxW) / sw}px`;
          }
        }
      }
      if (!this.low) {
        const ep = getEl('ep');
        const gap =
          getEl('act').getBoundingClientRect().top -
          getEl('sum').getBoundingClientRect().bottom;
        const h = ep.offsetHeight;
        if (gap < 106 && h) {
          ep.style.fontSize = `${
            parseFloat(getComputedStyle(ep).fontSize) * Math.max(0.72, 1 - (106 - gap) / h)
          }px`;
        }
      }
    },

    band(w: number, h: number): PosterBand {
      if (this.low) return { y: h * 0.56, h: h * 0.62, w: w * 0.5, x: 0.25 };
      const sumRect = getEl('sum').getBoundingClientRect();
      const actRect = getEl('act').getBoundingClientRect();
      const top = endEl.getBoundingClientRect().top;
      const y1 = sumRect.bottom - top + 6;
      const y2 = actRect.top - top - 12;
      const bh = Math.max(82, y2 - y1);
      return { y: y1 + bh / 2, h: bh, w: Math.min(w, h * 0.72) };
    },

    step(dt: number) {
      if (!this.on) return;
      this.t += dt;
      endEl.style.opacity = String(Math.min(1, this.t / 0.28));
      if (this.t < 1.2) {
        const sc = 1 + 0.5 * (1 - Math.min(1, this.t / 0.32)) ** 3;
        getEl('ep').style.transform = `scale(${sc.toFixed(3)})`;
      }
      if (!endEl.classList.contains('live') && performance.now() >= this.armed) {
        endEl.classList.add('live');
        if (this.byKey && !this.keys.size) getEl('again').focus();
      }
      if (this.held?.size) {
        for (const code of this.held) {
          if (!this.keys.has(code)) this.held.delete(code);
        }
      }
    },
  };

  // --- HUD controller ---
  const hud = (() => {
    const els = {
      hud: getEl('hud'),
      t: getEl('title'),
      v: getEl('verdict'),
      b: getEl('big'),
      n: getEl('num'),
      l: getEl('lab'),
      u: getEl('unit'),
      s: getEl('sub'),
      cue: getEl('holdCue'),
      ctHalo: getEl('ctHalo'),
      ctPad: getEl('ctPad'),
      ctPadOn: getEl('ctPadOn'),
      ctFinger: getEl('ctFinger'),
      cmGlow: getEl('cmGlow'),
      cmBody: getEl('cmBody'),
      cmLeft: getEl('cmLeft'),
      cmLeftOn: getEl('cmLeftOn'),
      halo: getEl('holdHalo'),
      h: getEl('hint'),
      pts: getEl('pts'),
      ch: getEl('chain'),
      hs: [...getEl('hearts').children] as SVGElement[],
      hw: getEl('hearts'),
      goal: getEl('goal'),
      gl: getEl('gl'),
      gn: getEl('gn'),
      rec: getEl('rec'),
      kbs2: getEl('kbs2'),
      kb2: getEl('kb2'),
      g: getEl('gain'),
      g1: getEl('g1'),
      g2: getEl('g2'),
      stops: [...getEl('stops').children] as SVGElement[],
      lv: getEl('lv'),
      lp: getEl('lp'),
      ln: getEl('ln'),
      lq: getEl('lq'),
      pips: getEl('pips'),
      ks: getEl('ks'),
      kn: getEl('kn'),
      kbs: getEl('kbs'),
      kb: getEl('kb'),
      p: getEl('pace'),
      pn: getEl('pn'),
      live: getEl('live'),
      a: getEl('aim'),
      knob: getEl('knob'),
      rip: getEl('ripple'),
      al: getEl('al'),
      ar: getEl('ar'),
      m: getEl('mark'),
      ring: getEl('ring'),
      rc: getEl('rc'),
    };
    const anim = {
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
      free: 1,
      s: '',
      since: 0,
      l: 0,
      c: 0,
      n: 0,
      g: 9,
      gx: 0,
      gy: 0,
      crack: -1,
      ct: 9,
      hb: 0,
      cue: 0,
      ph: 0,
      goPop: 0,
      r: 0,
      rq: 0,
      off: false,
      cueOff: true,
    };

    let verdictFn: ((c: (typeof COPY)[Lang]) => VerdictView | null) | null = null;
    let hintKey = '';
    let hintN = 0;
    let curLevel = 1;
    let curCuts = 0;
    let curNeed = 1;
    let aimMode: 'off' | 'demo' | 'ask' | 'live' = 'off';
    let aimSide = 0;
    let markIdx = -1;
    let paceMs = 0;
    let livesShown = 3;
    let langBottom = 50;

    els.cue.dataset.mode = tut.mode;

    const isCjk = () => true;
    const wrapGlyphs = (parts: string[], whole?: boolean) =>
      (isCjk() && !whole ? [...parts.join('')] : parts)
        .map((ch) => `<i${/^\d+$/.test(ch) ? ' class="num"' : ''}>${ch}</i>`)
        .join('');
    const hintText = (c: (typeof COPY)[Lang]) =>
      hintKey === 'twist'
        ? twistText(c, levelDir.at(hintN).kind)
        : fmt(c[hintKey] ?? '', { n: hintKey === 'dare' ? formatNum(hintN) : hintN });

    const fitHint = () => {
      els.h.style.fontSize = '';
      const maxW = (gameEl.clientWidth || window.innerWidth) - 16;
      if (maxW <= 0 || !els.h.textContent) return;
      const cueW = anim.cueOff ? 0 : els.cue.getBoundingClientRect().width + 10;
      const avail = Math.max(80, maxW - cueW);
      const w = els.h.getBoundingClientRect().width;
      if (w > avail) {
        const fs = parseFloat(getComputedStyle(els.h).fontSize) || 14;
        els.h.style.fontSize = `${Math.max(11, fs * (avail / w)).toFixed(2)}px`;
      }
    };

    const setHintClasses = (k: string) => {
      els.h.classList.toggle('go-now', k === 'releaseNow');
      els.h.classList.toggle('lead', k === 'firstHoldTouch' || k === 'firstHoldMouse');
    };

    const fitBig = (el: HTMLElement, parts: string[], wide: boolean, whole?: boolean) => {
      const len = isCjk()
        ? whole && !wide
          ? parts.length
          : [...parts.join('')].length
        : 0;
      const sz = wide
        ? isCjk()
          ? Math.min(15.5, 84 / len)
          : 17.5
        : isCjk()
          ? Math.min(el === els.t ? 18 : 23, (el === els.t ? 74 : 46) / len)
          : 17;
      el.style.fontSize = `calc(var(--u)*${sz})`;
      const u = parseFloat(gameEl.style.getPropertyValue('--u')) || 3.9;
      const cap = (wide ? 88 : 38.5) * u;
      const w = el.offsetWidth;
      if (w > cap) el.style.fontSize = `calc(var(--u)*${(sz * cap) / w})`;
    };

    const renderVerdict = () => {
      const c = getCopy();
      const v = verdictFn?.(c) ?? null;
      if (!v) {
        els.v.style.opacity = '0';
        els.live.textContent = '';
        return;
      }
      const num = v.num !== undefined ? Math.max(1, Math.round(v.num)) : null;
      els.b.innerHTML = wrapGlyphs(v.big, v.whole);
      els.l.textContent = v.label || '';
      els.n.textContent = num !== null ? String(num) : '';
      els.u.textContent = v.unit === undefined ? c.ms : v.unit;
      (els.n.parentNode as HTMLElement).style.display = num === null ? 'none' : '';
      (els.n.parentNode as HTMLElement).classList.toggle('go', v.unit !== undefined);
      els.s.textContent = v.sub || '';
      els.s.style.display = v.sub ? '' : 'none';
      fitBig(els.b, v.big, state.two, v.whole);
      gameEl.style.setProperty('--k', '1');
      if (num !== null && !state.two) {
        const u = parseFloat(gameEl.style.getPropertyValue('--u')) || 3.9;
        const w = els.u.offsetLeft + els.u.offsetWidth - els.n.offsetLeft;
        if (w > 38.5 * u) {
          gameEl.style.setProperty('--k', String((38.5 * u) / w));
        }
      }
      els.live.textContent = [
        v.whole ? fmt(c.levelIs, { n: curLevel }) : v.big.join(isCjk() ? '' : ' '),
        num === null
          ? ''
          : `${v.label || ''} ${num} ${v.unit === undefined ? c.ms : v.unit}`,
        v.sub || '',
      ]
        .filter(Boolean)
        .join(isCjk() ? '，' : '. ');
    };

    const squeeze = () => {
      const cls = els.hud.classList;
      const right = dareScore === null ? els.rec : els.goal;
      cls.remove('q1', 'q2', 'q3');
      if (right.hidden) return;
      for (const q of ['q1', 'q2', 'q3']) {
        const leftRect = (state.streak < 2 ? els.pts : els.ch).getBoundingClientRect();
        const rightRect = right.getBoundingClientRect();
        if (!rightRect.width || leftRect.right + 8 <= rightRect.left || leftRect.bottom <= rightRect.top) {
          return;
        }
        cls.add(q);
      }
    };

    return {
      title(on: boolean) {
        anim.t.to(on ? 1 : 0, on ? 90 : 320, 1);
      },
      verdict(fn: ((c: (typeof COPY)[Lang]) => VerdictView | null) | null) {
        verdictFn = fn;
        if (fn) anim.v = 0;
        renderVerdict();
      },
      say(key: string, n?: number | string) {
        els.live.textContent = fmt(getCopy()[key] ?? '', { n: n ?? '' });
      },
      hint(key: string, target: number, delay = 0, n = 0, instant = false) {
        if (key) {
          const changed = key !== hintKey || n !== hintN;
          hintKey = key;
          hintN = n;
          setHintClasses(key);
          if (changed) {
            els.h.textContent = hintText(getCopy());
            anim.h = instant ? 1 : 0;
            if (key === 'releaseNow') anim.goPop = 1;
            fitHint();
          }
        } else if (!target) {
          hintKey = '';
          hintN = 0;
          els.h.textContent = '';
          setHintClasses('');
        }
        anim.hT = target;
        anim.hD = instant ? 0 : delay;
        if (target) {
          if (instant) {
            anim.h = 1;
            els.h.style.opacity = '1';
          }
        } else {
          anim.h = 0;
          els.h.style.opacity = '0';
        }
      },
      hintKey: () => hintKey,
      setMode(mode: 'mouse' | 'touch') {
        els.cue.dataset.mode = mode;
        const adapted = tut.adaptHintKey(hintKey);
        if (adapted && adapted !== hintKey) {
          hintKey = adapted;
          setHintClasses(adapted);
          els.h.textContent = hintText(getCopy());
          fitHint();
        }
      },
      pressHold(x = gameEl.clientWidth / 2, y = gameEl.clientHeight * 0.78) {
        els.halo.style.left = `${x}px`;
        els.halo.style.top = `${y}px`;
        anim.ph = Math.max(anim.ph, 0.35);
      },
      cancelHold() {
        anim.ph = 0;
        els.halo.style.opacity = '0';
      },
      shortTap() {
        this.hint('tapShort', 1, 0, 0, true);
        anim.n = 1.35;
        sfx.tick();
      },
      nudge() {
        anim.n = 1;
        if (pendingVerdict) this.hint('wait', 1);
        if (hintKey) {
          anim.hT = 1;
          anim.hD = 0;
          anim.h = Math.max(anim.h, 0.6);
        }
      },
      wait(x = gameEl.clientWidth / 2, y = gameEl.clientHeight * 0.74) {
        anim.r = 1;
        anim.rq = 0;
        els.ring.style.left = `${x}px`;
        els.ring.style.top = `${y}px`;
      },
      score() {
        const txt = formatNum(tracker.score);
        if (els.pts.textContent !== txt) {
          els.pts.textContent = txt;
          anim.k = 1;
        }
        els.kn.textContent = String(state.streak);
        els.ch.classList.toggle('no', state.streak < 2);
        els.kb.textContent = formatNum(state.high);
        els.kbs.hidden = els.kb.hidden = !state.high;
        els.kb2.textContent = String(state.best);
        els.rec.hidden = dareScore !== null || (!state.high && !state.best);
        els.goal.hidden = dareScore === null;
        if (dareScore !== null) {
          els.gn.textContent = formatNum(dareScore);
          els.goal.classList.toggle('met', tracker.score > dareScore);
        }
        squeeze();
      },
      squeeze,
      gain(g: { cut: number; bonus: number }, pickIdx: number) {
        els.g1.textContent = `+${g.cut}`;
        els.g2.textContent = g.bonus ? `+${g.bonus}` : '';
        anim.g = -0.1;
        const pt = stage.project(cutX(pickIdx), cutY() + 0.5);
        anim.gx = clamp(pt[0], 60, gameEl.clientWidth - 60);
        anim.gy = pt[1];
        this.say('plus', g.cut + g.bonus);
      },
      hearts(lives: number, silent = false) {
        if (lives < livesShown && !silent) {
          anim.crack = lives;
          anim.ct = 0;
        }
        livesShown = lives;
        els.hs.forEach((h, i) => h.classList.toggle('off', i >= lives));
        els.hw.setAttribute('aria-label', fmt(getCopy().hearts, { n: lives }));
      },
      beat() {
        anim.hb = 1;
      },
      fresh() {
        anim.g = 9;
        els.g.style.opacity = '0';
      },
      level(lv: number, cuts: number, need: number, pipPop = false) {
        const c = getCopy();
        canvas.setAttribute(
          'aria-label',
          state.n === 3 ? c.sceneThree : state.two ? c.sceneTwo : c.scene,
        );
        if (lv !== curLevel) anim.l = 1;
        if (pipPop) anim.c = 1;
        curLevel = lv;
        curCuts = cuts;
        curNeed = need;
        els.ln.textContent = String(lv);
        els.pips.innerHTML = Array.from(
          { length: need },
          (_, i) => `<i${i < cuts ? ' class="on"' : ''}></i>`,
        ).join('');
        els.lv.setAttribute(
          'aria-label',
          `${fmt(c.levelIs, { n: lv })}, ${fmt(c.cuts, { n: need - cuts })}`,
        );
      },
      pace(ms: number) {
        if (ms !== paceMs) anim.p = 1;
        paceMs = ms;
        this.words(true);
      },
      aim(mode: 'off' | 'demo' | 'ask' | 'live', side = 0) {
        if (mode !== aimMode && mode !== 'demo') anim.x.v = 0;
        aimMode = mode;
        aimSide = side;
      },
      mark(idx: number) {
        markIdx = idx;
        anim.m = 0;
      },
      words(paceOnly = false) {
        const c = getCopy();
        langBottom = muteBtn.getBoundingClientRect().bottom;
        els.p.style.display = paceMs ? '' : 'none';
        els.pn.textContent = `${(paceMs / 1000).toFixed(2)}${isCjk() ? '' : ' '}${c.sec}`;
        els.p.setAttribute('aria-label', fmt(c.pace, { n: (paceMs / 1000).toFixed(2) }));
        if (paceOnly) return;
        els.t.innerHTML = wrapGlyphs(c.title);
        els.t.setAttribute('aria-label', c.name);
        fitBig(els.t, c.title, false);
        els.ks.textContent = els.kbs2.textContent = c.streak;
        els.kbs.textContent = c.best;
        els.gl.textContent = c.target;
        els.hw.setAttribute('aria-label', fmt(c.hearts, { n: livesShown }));
        if (hintKey) {
          els.h.textContent = hintText(c);
          fitHint();
        }
        els.lp.textContent = c.pre;
        els.lq.textContent = c.post;
        els.lq.style.display = c.post ? '' : 'none';
        this.level(curLevel, curCuts, curNeed);
        renderVerdict();
        squeeze();
      },
      step(dt: number) {
        const ty = anim.t.step(dt);
        els.t.style.opacity = String(clamp(ty * 1.2 - 0.1));
        els.t.style.visibility = ty < 0.05 ? 'hidden' : '';
        [...els.t.children].forEach((ch, i) => {
          (ch as HTMLElement).style.transform = `translate3d(${
            (1 - ty) * -40 * (1 + i * 0.25)
          }px,${noise1D(simTime * 0.6, i + 70) * 1.5}px,0) rotate(${
            noise1D(simTime * 0.5, i + 80) * 1.6
          }deg)`;
        });

        if (verdictFn) {
          anim.v += dt;
          els.v.style.opacity = '1';
          [...els.b.children].forEach((ch, i) => {
            const p = clamp((anim.v - i * 0.07) / 0.2);
            (ch as HTMLElement).style.opacity = p > 0 ? '1' : '0';
            (ch as HTMLElement).style.transform = `scale(${lerp(
              1.75,
              1,
              easeOutBack(p, 2),
            )}) rotate(${lerp(i ? 9 : -9, i ? 2 : -3, p)}deg)`;
          });
          const subP = clamp((anim.v - 0.2) / 0.16);
          const row = els.n.parentNode as HTMLElement;
          row.style.opacity = els.s.style.opacity = String(subP);
          row.style.transform = `translate3d(${(1 - subP) * -14}px,0,0)`;
        }

        anim.hD -= dt;
        if (anim.hD <= 0) anim.h = damp(anim.h, anim.hT, 9, dt);
        const goNow = hintKey === 'releaseNow' && anim.hT > 0;
        anim.goPop = damp(anim.goPop, 0, 12, dt);
        els.h.style.opacity = String(
          goNow ? anim.h : anim.h * (0.8 + 0.2 * Math.sin(simTime * 3.2)),
        );
        anim.n = damp(anim.n, 0, 9, dt);
        const pressing = !!(state.hold && !state.hold.guard && holdTracker.held);
        anim.ph = damp(anim.ph, pressing ? 1 : 0, pressing ? 26 : 16, dt);
        els.h.style.transform = `translate3d(0,${(1 - anim.h) * 10}px,0) scale(${(
          1 +
          0.14 * anim.n +
          0.22 * anim.goPop -
          0.04 * anim.ph
        ).toFixed(3)})`;

        if (anim.ph > 0.01) {
          els.halo.style.opacity = String(anim.ph);
          const s = lerp(1.12, 0.92, anim.ph) * (1 + 0.03 * Math.sin(simTime * 12));
          els.halo.style.transform = `translate(-50%,-50%) scale(${s.toFixed(3)})`;
        } else {
          els.halo.style.opacity = '0';
        }

        const showCue =
          tut.showIdleCue({
            state: state.s,
            level: levelDir.level,
            readyForRetry: nowGame >= state.retryAt,
          }) &&
          !state.over &&
          !goNow &&
          anim.hT > 0;
        anim.cue = showCue
          ? damp(anim.cue, 1, 10, dt)
          : canAct()
            ? 0
            : damp(anim.cue, 0, 18, dt);
        const cueOff = anim.cue < 0.02 && !showCue;
        if (anim.cueOff !== cueOff) {
          anim.cueOff = cueOff;
          els.cue.classList.toggle('off', cueOff);
          fitHint();
        }
        if (!cueOff) {
          const cs = cueAnimState(simTime, {
            active: !!(state.hold && holdTracker.held),
            calm,
          });
          const p = cs.press;
          els.cue.style.opacity = String(anim.cue);
          els.cue.style.transform = `translate3d(0,${(1 - anim.cue) * 8}px,0) scale(${(
            1 +
            0.16 * anim.n
          ).toFixed(3)})`;
          if (tut.mode === 'touch') {
            els.ctFinger.setAttribute(
              'transform',
              `translate(${(2.6 * (1 - p)).toFixed(2)} ${(4.6 * (1 - p)).toFixed(2)}) scale(${(
                1.03 -
                0.07 * p
              ).toFixed(3)})`,
            );
            els.ctPad.setAttribute(
              'transform',
              `translate(24 16.5) scale(${(1 - 0.06 * p).toFixed(3)}) translate(-24 -16.5)`,
            );
            els.ctPadOn.setAttribute('opacity', clamp(p * 0.92).toFixed(2));
            els.ctHalo.setAttribute('opacity', (0.14 + 0.78 * cs.glow).toFixed(2));
            els.ctHalo.setAttribute(
              'transform',
              `translate(24 17) scale(${(0.84 + 0.24 * cs.glow).toFixed(3)}) translate(-24 -17)`,
            );
          } else {
            els.cmBody.setAttribute('transform', `translate(0 ${(1.4 * p).toFixed(2)})`);
            els.cmLeft.setAttribute('transform', `translate(0 ${(1.9 * p).toFixed(2)})`);
            els.cmLeftOn.setAttribute('opacity', clamp(p).toFixed(2));
            els.cmGlow.setAttribute('opacity', (0.12 + 0.72 * cs.glow).toFixed(2));
            els.cmGlow.setAttribute(
              'transform',
              `translate(21 18) scale(${(0.82 + 0.24 * cs.glow).toFixed(3)}) translate(-21 -18)`,
            );
          }
        }

        anim.l = damp(anim.l, 0, 3.2, dt);
        els.ln.style.transform = `scale(${1 + anim.l * 0.6})`;
        anim.c = damp(anim.c, 0, 5, dt);
        if (anim.c > 0.01 && curCuts) {
          const pip = els.pips.children[curCuts - 1] as HTMLElement | undefined;
          if (pip) pip.style.transform = `scale(${1 + anim.c * 1.3})`;
        }
        anim.k = damp(anim.k, 0, 6, dt);
        els.pts.style.transform = `scale(${1 + anim.k * 0.45})`;
        els.kn.style.transform = `scale(${1 + anim.k * 0.5})`;
        anim.p = damp(anim.p, 0, 4, dt);
        els.p.style.opacity = String(1 - anim.lo);
        els.rec.style.opacity = String(anim.lo * 0.86);

        if (anim.g < 1.2) {
          anim.g += dt;
          const p = clamp(anim.g / 0.16);
          const a = anim.g < 0 ? 0 : 1 - smoothstep(0.75, 1.1, anim.g);
          els.g.style.opacity = String(a);
          els.g.style.transform = `translate3d(${anim.gx}px,${
            anim.gy - 34 * smoothstep(0, 1.1, anim.g)
          }px,0) translate(-50%,-50%) scale(${lerp(1.7, 1, easeOutBack(p, 2))})`;
          els.g2.style.opacity = String(clamp((anim.g - 0.18) / 0.12));
        }

        anim.hb = damp(anim.hb, 0, 7, dt);
        if (anim.ct < 0.9) anim.ct += dt;
        els.hs.forEach((h, i) => {
          const cracking = i === anim.crack && anim.ct < 0.9;
          const sc = cracking
            ? 1 + 0.9 * Math.sin(clamp(anim.ct / 0.3) * Math.PI)
            : 1 + (livesShown === 1 && i === 0 ? anim.hb * 0.3 : 0);
          h.style.transform = `scale(${sc.toFixed(3)}) rotate(${
            cracking ? (Math.sin(anim.ct * 60) * 14 * (1 - anim.ct)).toFixed(1) : 0
          }deg)`;
          (h.lastElementChild as SVGElement).style.opacity = String(
            cracking && anim.ct > 0.08 ? 1 - smoothstep(0.6, 0.9, anim.ct) : 0,
          );
          h.classList.toggle('off', i >= livesShown && !(cracking && anim.ct < 0.42));
        });
        els.p.style.transform = `scale(${1 + anim.p * 0.55})`;

        const waiting = !!(state.hold && state.hold.guard && holdTracker.held);
        if (waiting) {
          anim.rq = clamp(
            (nowGame - state.askedAt) / Math.max(1, state.hold!.startAt - state.askedAt),
          );
        }
        anim.r = waiting ? 1 : damp(anim.r, 0, 11, dt);
        if (anim.r > 0.01) {
          els.ring.style.opacity = String(anim.r);
          els.ring.style.transform = `translate(-50%,-50%) scale(${
            waiting ? 1 + 0.12 * anim.n : 1 + (1 - anim.r) * 0.5
          })`;
          els.rc.style.strokeDashoffset = String(100 * (1 - anim.rq));
        } else {
          els.ring.style.opacity = '0';
        }

        const aimOn = aimMode !== 'off';
        anim.a = damp(anim.a, aimOn ? 1 : 0, aimOn ? 8 : 16, dt);
        els.a.style.opacity = String(anim.a);
        if (anim.a > 0.01) {
          const target = aimMode === 'ask' ? Math.sin(simTime * 3.4) : aimSide;
          anim.x.to(target, aimMode === 'live' ? 900 : 160, 0.8);
          const x = anim.x.step(dt);
          const lit = (dir: number) => clamp(x * dir * 1.6 - 0.35);
          const pulse = 0.5 + 0.5 * Math.sin(simTime * 5);
          els.knob.setAttribute('transform', `translate(${(x * 33).toFixed(1)} 0)`);
          els.rip.setAttribute('r', (10 + (aimMode === 'live' ? 2 : 6 * pulse)).toFixed(1));
          els.rip.setAttribute(
            'opacity',
            aimMode === 'live' ? '0.35' : (0.8 * (1 - pulse)).toFixed(2),
          );
          for (const [i, stop] of els.stops.entries()) {
            stop.setAttribute(
              'opacity',
              state.n === 3 ? (Math.abs(x - i + 1) < 0.35 ? '0' : '0.8') : '0',
            );
          }
          for (const [el, dir] of [
            [els.al, -1],
            [els.ar, 1],
          ] as const) {
            const g = lit(dir);
            el.setAttribute('stroke', g > 0.5 ? '#ffcf3a' : '#fff4dc');
            el.setAttribute('transform', `translate(${(dir * g * 4).toFixed(1)} 0)`);
            el.setAttribute(
              'opacity',
              (0.55 + 0.45 * Math.max(g, aimMode === 'ask' ? pulse : 0)).toFixed(2),
            );
          }
        }

        if (markIdx >= 0) {
          anim.m += dt;
          const pIn = clamp(anim.m / 0.13);
          const pOut = clamp((anim.m - 1.5) / 0.3);
          const pt = stage.project(cutX(markIdx), cutY() + 0.62);
          const half = els.m.clientWidth / 2;
          els.m.style.opacity = String(pIn > 0 ? 1 - pOut : 0);
          els.m.style.transform = `translate3d(${pt[0] - half}px,${pt[1] - half}px,0) scale(${lerp(
            2.1,
            1,
            easeOutBack(pIn, 2.2),
          )}) rotate(${lerp(-24, -5, pIn)}deg)`;
        } else {
          els.m.style.opacity = '0';
        }

        if (anim.s !== state.s) {
          anim.s = state.s;
          anim.since = 0;
        }
        anim.since += dt;
        const canShowLang =
          state.s === 'idle' ||
          state.s === 'over' ||
          ((state.s === 'cut' || state.s === 'boom') && anim.since > 1);
        anim.free =
          canShowLang &&
          (anim.free > 0.2 ||
            state.s === 'over' ||
            activeLighters().every((l) => {
              const py = stage.project(l.g.position.x, l.g.position.y + 0.45)[1];
              return py > langBottom || py < -20;
            }))
            ? anim.free + dt
            : 0;
        const hideLang = anim.free <= 0.2;
        anim.lo = damp(anim.lo, hideLang ? 0 : 1, hideLang ? 22 : 8, dt);
        anim.off = hideLang;
      },
    };
  })();

  // --- Round lifecycle ---
  let pendingAt = 0;
  let pendingVerdict: (() => void) | null = null;
  let whiffIdx = -1;
  let glowTrack = 0;

  const enterIdle = (overrideHint?: string) => {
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
            big: c.level.map((s: string) => fmt(s, { n: lv })),
            whole: true,
            sub: twistText(c, levelDir.at(lv).kind),
          }),
    );
    hud.aim(state.two ? 'demo' : 'off', 0);
    const key =
      overrideHint ||
      tut.idleHint({ level: lv, bombs: state.n, beat: dareScore, cuts: tracker.cuts });
    hud.hint(key, 1, 0, key === 'dare' ? dareScore ?? 0 : 0);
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

    const planned: PlannedAct =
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
    hud.score();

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

  const steerLane = (side: number) => {
    if (side === state.lane) return;
    state.lane = side;
    const p = (state.pick = pickAt());
    poseScissors(side);
    scissors.th.v += 6;
    sfx.swish();
    hud.aim('live', side);
    hud.say(['pickLeft', 'pickRight', 'pickMid'][LANE_OF[side]]);
    if (p >= 0) {
      bombs[p].sq.v -= 1.6;
      if (state.n < 3 || state.s === 'armed') bombs[p].blink = 1;
    }
    if (tut.shouldTeachSlide(levelDir.level, state.n) && state.s === 'armed') {
      hud.hint('then', 1);
    }
  };

  const igniteFuse = (live: boolean) => {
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

  const settleRound = (res: { win: boolean; left?: number; react?: number; early?: boolean }) => {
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
      const prevScore = tracker.score;
      state.got = tracker.win({
        react: res.react ?? 0,
        valid: (res.react ?? 0) >= RULES.lucky,
        clear: state.next.clear ? state.next.from : 0,
        boss: state.next.boss,
      });
      state.passed = dareScore !== null && prevScore <= dareScore && tracker.score > dareScore;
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

  const burstSnipBits = (idx: number) => {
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

  const scheduleVerdict = (delayMs: number, retryDelay: number) => {
    const v = state.verdict || {};
    const two = state.two;
    const litLane = state.litLane;
    const next = state.next;
    const cutsShown = next.clear ? next.need : levelDir.cuts;
    const passed = state.passed;
    const lives = tracker.lives;
    pendingAt = nowGame + delayMs;
    pendingVerdict = () => {
      hud.verdict((c) => buildVerdictView(c, v, two, litLane, next));
      hud.score();
      hud.level(next.from, cutsShown, next.need, !!v.win);
      hud.aim('off');
      if (!v.win && !v.practice) sfx.crack();
      if (passed) {
        hud.hint('passed', 1);
      } else if (next.clear) {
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

  const buildVerdictView = (
    c: (typeof COPY)[Lang],
    v: VerdictData,
    _two: boolean,
    litLane: number,
    next: SettleInfo,
  ): VerdictView => {
    if (v.win && next.clear) {
      return {
        big: next.boss ? c.bossDown : c.cleared,
        whole: next.boss,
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

  const onSever = () => {
    const idx = state.pick;
    const f = fuses[idx];
    const b = bombs[idx];
    const v = state.verdict!;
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

  const failOther = (kind: 'none' | 'wrong', react: number, ran = false) => {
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

  const failEarly = (now: number) => {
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
        l.x.t += tipX(state.target) - s * LANE_LAYOUT[state.n]!.tip;
        bombs[state.target].lookAt(tipX(state.target), 3);
      });
      after(1.24, () => strikeLighter(false, li));
      after(1.3, () => {
        state.burn = 620;
        igniteFuse(false);
      });
    }
  };

  let blastIntensity = 0;
  let blastX = 0;
  let flashAlpha = 0;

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

  const onRelease = (now: number) => {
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
      sparks.burst(
        tmpVec.set(cutX(state.pick) + 0.2, cutY(), zOf(state.pick) + 0.2),
        8,
        3,
        { life: 0.2 },
      );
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
    gameEl.classList.add('over');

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
    const visibleOld = ACTIVE_INDICES[prevN]
      .map((i) => bombs[i])
      .filter((b) => b.g.visible);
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
    shareCtrl.show(lang, final, { high: prevHigh, top: state.top, beat: dareScore });
    if (final.score > state.high) {
      state.high = final.score;
      state.mine = final.score;
    }
    saveState();
    if (mood === 'party') state.partyAt = nowGame + 250;
    stage.fin.set(0).to(1, 34, 1);
    stage.band = shareCtrl.band(stage.w, stage.h);
  };

  const restartGame = () => {
    if (state.s !== 'over') return;
    shareCtrl.hide();
    gameEl.classList.remove('over');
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

  // --- Persistence ---
  const userTouched = { lang: false, mute: false };
  const readLocal = (): SavedState | null => {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? (parsed as SavedState) : null;
    } catch {
      return null;
    }
  };
  let hydrated = false;
  const applySaved = (raw: SavedState | null) => {
    if (raw && cleanScore(raw.best) > state.best) {
      state.best = cleanScore(raw.best);
      hud.score();
    }
    if (raw && cleanScore(raw.top) > state.top) {
      state.top = cleanScore(raw.top);
      shareCtrl.revise({ top: state.top });
    }
    if (raw && cleanScore(raw.high) > state.high) {
      if (state.s === 'over' && cleanScore(raw.high) !== state.mine && shareCtrl.data && cleanScore(raw.high) > shareCtrl.data.info.high) {
        shareCtrl.revise({ high: cleanScore(raw.high) });
      }
      state.high = cleanScore(raw.high);
      hud.score();
    }
    if (raw && tut.adopt(raw) && state.s === 'idle') {
      const curKey = hud.hintKey();
      if (curKey !== 'broke' && curKey !== 'tapShort') {
        const nextKey = tut.idleHint({
          level: levelDir.level,
          bombs: state.n,
          beat: dareScore,
          cuts: tracker.cuts,
        });
        hud.hint(nextKey, 1, 0, nextKey === 'dare' ? dareScore ?? 0 : 0);
      }
    }
    if (raw && !hydrated && !userTouched.mute && typeof raw.mute === 'boolean' && raw.mute !== sfx.muted) {
      sfx.mute(raw.mute);
      syncMuteBtn();
    }
    hydrated = true;
  };
  const saveState = (patch: Partial<SavedState> = {}) => {
    try {
      const cur = readLocal() || {};
      const next: SavedState = {
        mute: typeof cur.mute === 'boolean' ? cur.mute : sfx.muted,
        ...patch,
        best: state.best,
        high: state.high,
        top: state.top,
        tut: mergeTut(normalizeTut(cur), tut.state),
      };
      localStorage.setItem(STORE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota / privacy errors
    }
  };

  // --- Mute & Chinese copy init ---
  const syncMuteBtn = () => {
    muteBtn.setAttribute('aria-pressed', String(sfx.muted));
    muteBtn.setAttribute('aria-label', sfx.muted ? getCopy().unmute : getCopy().mute);
  };

  const initCopy = () => {
    const c = getCopy();
    document.documentElement.lang = c.html;
    document.title = c.page;
    getEl('nogl').textContent = c.nogl.join('');
    syncMuteBtn();
    hud.words();
    trio.words(c.notMe, POSTER_FONT_FAMILY);
  };

  // --- Input handling ---
  const eventTs = (e: { timeStamp: number }) => {
    const t = performance.now();
    const ts = e.timeStamp;
    return ts > 0 && ts <= t && t - ts < 3000 ? ts : t;
  };
  const isControl = (target: EventTarget | null) =>
    target instanceof Element &&
    !!target.closest('button,a,textarea,select,#sheet,#lang,#bar');
  const setPointerMode = (mode: 'mouse' | 'touch') => {
    if (tut.setMode(mode)) hud.setMode(tut.mode);
  };

  let pendingPress: null | { x: number; y: number; via: string } = null;
  const holdTracker = new HoldTracker({
    start(x) {
      slider.begin(x, levelDir.bombs);
      sfx.unlock();
      const t = performance.now();
      clock.tick(t);
      nowGame = clock.at(t);
      const guard = nowGame < state.retryAt;
      const p = pendingPress || {
        x: gameEl.clientWidth / 2,
        y: gameEl.clientHeight * 0.78,
        via: 'touch',
      };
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

  // Wire end screen buttons & events
  const onEndPointerDown = (e: PointerEvent) => {
    shareCtrl.pressed = {
      id: e.pointerId,
      b: (e.target as Element).closest('button,a'),
      at: performance.now(),
    };
    e.stopPropagation();
  };
  const onEndPointerCancel = (e: PointerEvent) => {
    if (shareCtrl.pressed?.id === e.pointerId) shareCtrl.pressed = null;
  };
  const onGlobalKeyDownCap = (e: KeyboardEvent) => {
    if (!e.repeat) {
      shareCtrl.keys.add(e.code);
      shareCtrl.bumpArm();
    }
    shareCtrl.byKey = true;
    if (shareCtrl.on && e.code === 'Tab') shareCtrl.trapTab(e);
  };
  const onGlobalKeyUpCap = (e: KeyboardEvent) => {
    shareCtrl.keys.delete(e.code);
  };
  const onGlobalBlurCap = () => shareCtrl.keys.clear();
  const onGlobalPointerDownCap = () => {
    shareCtrl.byKey = false;
    shareCtrl.bumpArm();
  };

  endEl.addEventListener('pointerdown', onEndPointerDown, true);
  endEl.addEventListener('pointercancel', onEndPointerCancel, true);
  window.addEventListener('keydown', onGlobalKeyDownCap, true);
  window.addEventListener('keyup', onGlobalKeyUpCap, true);
  window.addEventListener('blur', onGlobalBlurCap);
  window.addEventListener('pointerdown', onGlobalPointerDownCap, true);

  const wireBtn = (id: string, fn: () => void) => {
    const el = getEl(id);
    const handler = (e: MouseEvent) => {
      if (!shareCtrl.allowClick(e)) {
        e.preventDefault();
        return;
      }
      sfx.tick();
      fn();
    };
    el.addEventListener('click', handler);
    return () => el.removeEventListener('click', handler);
  };
  const unbindBtns = [
    wireBtn('again', () => {
      if (shareCtrl.on) restartGame();
    }),
  ];

  // --- Gameplay pointer / touch / keyboard listeners ---
  const onPointerDown = (e: PointerEvent) => {
    if (e.pointerType === 'touch') setPointerMode('touch');
    else if (e.pointerType === 'mouse' || e.pointerType === 'pen') setPointerMode('mouse');
    if (isControl(e.target) || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    if (state.over) {
      sfx.unlock();
      return;
    }
    pendingPress = { x: e.clientX, y: e.clientY, via: e.pointerType };
    const started = holdTracker.press(
      `p${e.pointerId}`,
      e.pointerType,
      e.clientX,
      e.isPrimary,
      e.clientY,
    );
    pendingPress = null;
    if (started) {
      try {
        gameEl.setPointerCapture(e.pointerId);
      } catch {
        // ignore capture errors
      }
    }
  };
  const onPointerMove = (e: PointerEvent) => {
    const pid = `p${e.pointerId}`;
    if (!holdTracker.has(pid)) return;
    if (e.pointerType === 'mouse' && e.buttons === 0) {
      holdTracker.drop();
      return;
    }
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
    for (const ev of evs.length ? evs : [e]) {
      holdTracker.move(pid, ev.clientX, ev.timeStamp);
    }
  };
  const onPointerUp = (e: PointerEvent) => {
    holdTracker.release(`p${e.pointerId}`, eventTs(e), e.clientX);
  };
  const onPointerCancel = (e: PointerEvent) => {
    if (holdTracker.has(`p${e.pointerId}`)) holdTracker.drop();
  };
  const onLostCapture = (e: PointerEvent) => {
    holdTracker.slip(`p${e.pointerId}`);
  };
  const onTouchEnd = (e: TouchEvent) => {
    if (e.touches && !e.touches.length) {
      holdTracker.lifted(
        eventTs(e),
        e.changedTouches[0]?.clientX,
        e.timeStamp,
      );
    }
  };
  const onTouchCancel = (e: TouchEvent) => {
    if (e.touches && !e.touches.length) holdTracker.taken(e.timeStamp);
  };
  const onTouchGuard = (e: TouchEvent) => {
    if (!isControl(e.target) && e.cancelable) e.preventDefault();
  };

  const holdKeys = new Set(['Space', 'Enter']);
  const dirKeys: Record<string, number> = {
    ArrowLeft: -1,
    KeyA: -1,
    ArrowRight: 1,
    KeyD: 1,
    ArrowDown: 0,
    ArrowUp: 0,
    KeyS: 0,
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey || isControl(e.target)) return;
    if (e.code in dirKeys && holdTracker.held) {
      e.preventDefault();
      const d = dirKeys[e.code];
      const side =
        !d && slider.lanes === 3
          ? slider.set(0)
          : e.repeat && slider.lanes === 3
            ? slider.side
            : slider.key(d);
      if ((side || state.n === 3) && state.two && canAct()) steerLane(side);
      return;
    }
    if (holdKeys.has(e.code)) {
      e.preventDefault();
      setPointerMode('mouse');
      if (!state.over && !e.repeat) {
        pendingPress = {
          x: gameEl.clientWidth / 2,
          y: gameEl.clientHeight * 0.78,
          via: 'key',
        };
        holdTracker.press(`k${e.code}`, 'key', 0, true, 0);
        pendingPress = null;
      }
    }
  };
  const onKeyUp = (e: KeyboardEvent) => {
    if (holdKeys.has(e.code)) holdTracker.release(`k${e.code}`, eventTs(e));
  };
  const onBlockDefault = (e: Event) => {
    if (e.target instanceof Element && e.target.closest('#pimg,#stext,#slink,#lang')) return;
    e.preventDefault();
  };
  const onBlur = () => interrupt();
  const onPageHide = () => {
    interrupt();
    sfx.sleep();
  };
  const onVisibility = () => {
    if (document.hidden) {
      interrupt();
      sfx.sleep();
    } else {
      sfx.unlock();
    }
  };
  const onMuteClick = (e: MouseEvent) => {
    userTouched.mute = true;
    sfx.mute(!sfx.muted);
    syncMuteBtn();
    saveState({ mute: sfx.muted });
    if (e.detail) muteBtn.blur();
  };
  const onContextLost = (e: Event) => {
    e.preventDefault();
    interrupt();
  };

  gameEl.addEventListener('pointerdown', onPointerDown);
  gameEl.addEventListener('pointermove', onPointerMove);
  gameEl.addEventListener('pointerup', onPointerUp);
  gameEl.addEventListener('pointercancel', onPointerCancel);
  gameEl.addEventListener('lostpointercapture', onLostCapture);
  gameEl.addEventListener('touchstart', onTouchGuard, { passive: false });
  gameEl.addEventListener('touchmove', onTouchGuard, { passive: false });
  gameEl.addEventListener('touchend', onTouchGuard, { passive: false });
  window.addEventListener('touchend', onTouchEnd);
  window.addEventListener('touchcancel', onTouchCancel);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  for (const ev of ['contextmenu', 'selectstart', 'dragstart', 'gesturestart', 'dblclick']) {
    document.addEventListener(ev, onBlockDefault);
  }
  window.addEventListener('blur', onBlur);
  window.addEventListener('pagehide', onPageHide);
  document.addEventListener('visibilitychange', onVisibility);
  muteBtn.addEventListener('click', onMuteClick);
  canvas.addEventListener('webglcontextlost', onContextLost);

  // --- Resize / Portrait & Landscape Layout ---
  let dpr = Math.min(window.devicePixelRatio || 1, 2);
  let avgFrame = 0;
  let frameSamples = 0;
  let dprDrops = 0;
  let lastHeartBeat = 0;
  let bandTick = 0;

  const resize = () => {
    const w = gameEl.clientWidth || window.innerWidth;
    const h = gameEl.clientHeight || window.innerHeight;
    stage.resize(w, h, dpr);
    slider.width = w;
    sparks.u.uRes.value.set(w, h);
    const col = Math.min(w, h * 0.62);
    gameEl.style.setProperty('--col', `${col}px`);
    gameEl.style.setProperty('--u', `${Math.min(col, Math.max(h * 0.5, 242)) / 100}px`);
    gameEl.style.setProperty('--edge', `${col < 340 ? (w - col) / 2 : 0}px`);
    gameEl.classList.toggle('wide', col < 340 && w > h * 1.3);
    shareCtrl.low = h < 480 && w > h * 1.2;
    gameEl.classList.toggle('low', shareCtrl.low);
    hud.words();
    shareCtrl.fit();
    if (state.s === 'over') stage.band = shareCtrl.band(w, h);
  };
  const onOrientation = () => {
    oriTimer = window.setTimeout(resize, 120);
  };
  let oriTimer = 0;
  window.addEventListener('resize', resize);
  window.visualViewport?.addEventListener('resize', resize);
  window.addEventListener('orientationchange', onOrientation);

  // --- Boot & Shader Warmup ---
  initCopy();
  applySaved(readLocal());
  resize();
  {
    const hidden: THREE.Object3D[] = [];
    scene.traverse((obj) => {
      if (!obj.visible) {
        hidden.push(obj);
        obj.visible = true;
      }
    });
    stage.step(0, 0);
    for (const b of [normalBombs[1], ...cowardBombs]) b.step(0);
    for (const i of [0, 1, 2]) {
      bombs[i].step(0);
      bombs[i].neck(fuses[i].root);
      fuses[i].reset();
      fuses[i].lowTuft.visible = fuses[i].upTuft.visible = true;
      fuses[i].skin();
    }
    stage.render();
    for (const f of fuses) f.lowTuft.visible = f.upTuft.visible = false;
    for (const obj of hidden) obj.visible = false;
  }

  hud.level(1, 0, 1);
  hud.score();
  hud.hearts(3, true);
  moveLighter(0.35, 60);
  primaryLighter.kick(-2.4, -1, 2);
  scissors.th.set(30 * DEG);
  scissors.open(42, 90, 0.45);
  {
    const key = tut.idleHint({ level: 1, bombs: 1, beat: dareScore, cuts: 0 });
    hud.hint(key, 1, 0.25, key === 'dare' ? dareScore ?? 0 : 0);
  }
  document.fonts?.load &&
    Promise.all(
      [
        ['SnipEn', 'A'],
        ['SnipZh', '先'],
      ].map(([fam, ch]) => document.fonts.load(`40px ${fam}`, ch)),
    ).then(
      () => {
        hud.words();
        trio.words(getCopy().notMe, POSTER_FONT_FAMILY);
      },
      () => {},
    );

  // --- Main loop ---
  const syncTrioFuse = (i: number) => {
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

  const getEyeTarget = (i: number): THREE.Vector3 => {
    const l = lighters[nearestLighter(i)];
    eyeVec.set(l.nozzle.x, Math.min(l.nozzle.y, 4.5), 0);
    return eyeVec;
  };

  let rafId = 0;
  let disposed = false;

  const tick = () => {
    if (disposed) return;
    rafId = requestAnimationFrame(tick);

    const perfNow = performance.now();
    const rawMs = perfNow - lastPerf;
    const realDt = Math.min(rawMs / 1000, 0.05);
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
      if (timers[i].at <= simTime) {
        timers.splice(i--, 1)[0].fn();
      }
    }

    if (state.s === 'armed' && state.act) {
      const elapsed = (nowGame - state.at) / 1000;
      while (
        state.s === 'armed' &&
        state.bi < state.act.beats.length &&
        state.act.beats[state.bi].t <= elapsed
      ) {
        const beat = state.act.beats[state.bi++] as Beat & {
          kind?: string;
          side?: number;
          a?: number;
          b?: number;
          dur?: number;
          l?: number;
          p?: number;
          k?: number;
          z?: number;
          s?: number;
          dud?: boolean;
          on?: boolean;
        };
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
        if (g && nowGame < g.until && (g.who < 0 || g.who === i)) {
          bombs[i].lookAt(g.x, g.y);
        } else {
          bombs[i].lookAt(eye.x * (state.two ? 1 : 0.8), eye.y);
        }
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
        x: fuses.map((f, i) => (f.cut ? cutX(i) : (f.at(CUT_S, sparkPos) as number[])[0])),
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

    let hottest: Lighter | null = null;
    lighters.forEach((l, i) => {
      lighterFlames[i].step(dt, l.g.visible ? l.flame.x : 0, l.nozzle, l.vel);
      lighterFlames[i].m.scale.setScalar(lerp(1, l.size.x / 0.94, 0.8));
      if (l.flame.x > 0.05 && (!hottest || l.flame.x > hottest.flame.x)) hottest = l;
    });
    if (!fuseSpark.on && !blastIntensity && hottest) {
      const hl = hottest as Lighter;
      stage.fire.position.set(hl.nozzle.x - 0.1 * hl.dir, hl.nozzle.y + 0.4, 0.8);
      stage.fire.intensity = hl.flame.x * 3.2;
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
      if (shareCtrl.t < 1.5 || ++bandTick % 30 === 0) {
        stage.band = shareCtrl.band(stage.w, stage.h);
      }
    } else if (stage.band && stage.fin.t === 0 && stage.fin.x < 0.004) {
      stage.band = null;
    }

    stage.step(dt, realDt);
    const dimLight = lerp(1, 0.2, stage.dim);
    smoke.u.uL.value = lerp(1, 0.45, stage.dim);
    blast.u.uL.value = dimLight;
    for (const l of lighters) l.fuel.uniforms.uL.value = lerp(1, 0.4, stage.dim);
    for (const b of bombs) b.white.emissiveIntensity = lerp(0.1, 0.32, stage.dim);

    flashAlpha = Math.max(0, flashAlpha - realDt * 2.6);
    flashEl.style.opacity = String(flashAlpha);
    hud.step(realDt);
    stage.render();

    if (state.fresh) {
      state.fresh = false;
      if (state.s === 'burning') state.t0 = clock.at(performance.now());
    }

    if (!canAct()) {
      avgFrame = avgFrame * 0.97 + rawMs * 0.03;
      if (++frameSamples > 120 && avgFrame > 21 && dprDrops < 2 && rawMs < 60) {
        dprDrops++;
        frameSamples = 0;
        dpr *= 0.8;
        resize();
      }
    }
  };

  rafId = requestAnimationFrame(tick);

  return () => {
    disposed = true;
    cancelAnimationFrame(rafId);
    clearTimeout(oriTimer);
    endEl.removeEventListener('pointerdown', onEndPointerDown, true);
    endEl.removeEventListener('pointercancel', onEndPointerCancel, true);
    window.removeEventListener('keydown', onGlobalKeyDownCap, true);
    window.removeEventListener('keyup', onGlobalKeyUpCap, true);
    window.removeEventListener('blur', onGlobalBlurCap);
    window.removeEventListener('pointerdown', onGlobalPointerDownCap, true);
    unbindBtns.forEach((u) => u());
    gameEl.removeEventListener('pointerdown', onPointerDown);
    gameEl.removeEventListener('pointermove', onPointerMove);
    gameEl.removeEventListener('pointerup', onPointerUp);
    gameEl.removeEventListener('pointercancel', onPointerCancel);
    gameEl.removeEventListener('lostpointercapture', onLostCapture);
    gameEl.removeEventListener('touchstart', onTouchGuard);
    gameEl.removeEventListener('touchmove', onTouchGuard);
    gameEl.removeEventListener('touchend', onTouchGuard);
    window.removeEventListener('touchend', onTouchEnd);
    window.removeEventListener('touchcancel', onTouchCancel);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    for (const ev of ['contextmenu', 'selectstart', 'dragstart', 'gesturestart', 'dblclick']) {
      document.removeEventListener(ev, onBlockDefault);
    }
    window.removeEventListener('blur', onBlur);
    window.removeEventListener('pagehide', onPageHide);
    document.removeEventListener('visibilitychange', onVisibility);
    muteBtn.removeEventListener('click', onMuteClick);
    canvas.removeEventListener('webglcontextlost', onContextLost);
    window.removeEventListener('resize', resize);
    window.visualViewport?.removeEventListener('resize', resize);
    window.removeEventListener('orientationchange', onOrientation);
    sfx.sleep();
    stage.renderer.dispose();
  };
}
