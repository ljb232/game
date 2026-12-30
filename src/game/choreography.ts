import { clamp, lerp, rand } from './math';

export const DEFAULT_SEATS = [-1, 1, 0] as const;

export const SWAP_ANIM = {
  wind: 100,
  front: 0.92,
  back: -0.82,
};

const smooth01 = (t: number) => t * t * (3 - 2 * t);

export interface Beat {
  t: number;
  act: string;
  l?: number;
  s?: number;
  p?: number;
  k?: number;
  z?: number;
  dud?: number;
  on?: number;
  a?: number;
  b?: number;
  dur?: number;
  side?: number;
  shy?: boolean;
}

export class SwapQueue {
  from: number[] = [...DEFAULT_SEATS];
  to: number[] = [...DEFAULT_SEATS];
  t0 = 0;
  dur = 0;
  arc: number[] = [0, 0, 0];
  z0: number[] = [0, 0, 0];
  still: { c: number; z: number; k: number }[] | null = null;
  swaps = 0;

  constructor() {
    this.set();
  }

  set(seats: readonly number[] = DEFAULT_SEATS): this {
    this.from = [...seats];
    this.to = [...seats];
    this.t0 = this.dur = 0;
    this.arc = [0, 0, 0];
    this.z0 = [0, 0, 0];
    this.still = null;
    this.swaps = 0;
    return this;
  }

  at(idx: number, now: number): { c: number; z: number; k: number } {
    if (this.still) return this.still[idx];
    const k = this.dur ? smooth01(clamp((now - this.t0) / this.dur)) : 1;
    return {
      c: lerp(this.from[idx], this.to[idx], k),
      z: this.z0[idx] * (1 - k) + this.arc[idx] * Math.sin(Math.PI * k),
      k,
    };
  }

  busy(now: number): boolean {
    return !this.still && this.dur > 0 && now < this.t0 + this.dur;
  }

  swap(a: number, b: number, now: number, dur: number): boolean {
    if (this.still || this.busy(now) || a === b || Math.abs(this.to[a] - this.to[b]) !== 1) {
      return false;
    }
    this.from = [...this.to];
    this.to[a] = this.from[b];
    this.to[b] = this.from[a];
    this.arc = [0, 0, 0];
    this.arc[a] = SWAP_ANIM.front;
    this.arc[b] = SWAP_ANIM.back;
    this.z0 = [0, 0, 0];
    this.t0 = now;
    this.dur = dur;
    this.swaps++;
    return true;
  }

  stop(now: number): void {
    if (this.busy(now)) {
      this.still = [0, 1, 2].map((i) => this.at(i, now));
    }
  }

  home(now: number, dur = 220): this {
    const cur = [0, 1, 2].map((i) => this.at(i, now));
    const order = [0, 1, 2].sort((a, b) => cur[a].c - cur[b].c);
    this.still = null;
    this.from = cur.map((p) => p.c);
    this.z0 = cur.map((p) => p.z);
    this.arc = [0, 0, 0];
    order.forEach((bombIdx, seatIdx) => {
      this.to[bombIdx] = seatIdx - 1;
    });
    this.t0 = now;
    this.dur = dur;
    this.swaps = 0;
    return this;
  }

  side(idx: number, now: number): number {
    return Math.round(this.at(idx, now).c) + 0;
  }
}

const LANE_HYSTERESIS = 0.08;

export function snapLane(
  xs: number[],
  px: number,
  prev: number,
  spacing: number,
): number {
  if (prev >= 0 && Math.abs(xs[prev] - px) <= spacing * (0.5 + LANE_HYSTERESIS)) {
    return prev;
  }
  let best = 0;
  for (let i = 1; i < xs.length; i++) {
    if (Math.abs(xs[i] - px) < Math.abs(xs[best] - px) - 1e-6) best = i;
  }
  return best;
}

function addGuests(
  beats: Beat[],
  endT: number,
  delay: number,
  count: number,
  debut: boolean,
): void {
  const start = delay + 0.45;
  const hooks = beats.filter(
    (b) =>
      b.t >= start &&
      b.t < endT - 0.42 &&
      ((b.act === 'go' && (b.p ?? 0) > 0.85) || (b.act === 'strike' && b.dud)),
  );
  const chosen: number[] = [];
  for (let i = 0; i < count; i++) {
    let t =
      hooks.length && Math.random() < 0.5
        ? hooks[Math.floor(Math.random() * hooks.length)].t + rand(0, 0.12)
        : rand(start, endT - 0.3);
    if (chosen.some((prev) => Math.abs(prev - t) < 0.7)) {
      t = rand(start, endT - 0.3);
    }
    if (debut) t = delay + rand(0.5, 0.8) + i * 0.8;
    chosen.push(t);
    beats.push({
      t,
      act: 'guest',
      side: Math.random() < 0.5 ? -1 : 1,
      shy: !debut && Math.random() < 1 / 6,
    });
  }
  if (count === 2) {
    beats[beats.length - 1].side = -(beats[beats.length - 2].side ?? 1);
  }
  beats.sort((a, b) => a.t - b.t);
}

export function planSolo({
  opening = false,
  calm = false,
  bluff = false,
  quick = false,
  delay = 0,
} = {}): { T: number; beats: Beat[] } {
  const r = Math.random();
  let T: number;
  if (opening) T = rand(2, 3);
  else if (calm) T = quick ? rand(0.8, 1.7) : rand(1.1, 2.2);
  else if (bluff && r < 0.85) T = quick ? rand(1.35, 2.3) : rand(1.7, 2.9);
  else if (r < 0.1) T = rand(0.55, 1);
  else if (r < 0.8) T = rand(1, 3.3);
  else if (r < 0.95) T = rand(3.3, 4.6);
  else T = rand(4.6, 6.2);

  const beats: Beat[] = [];
  let cursor = delay;
  let pos = 0;
  T += delay;
  const push = (t: number, act: string, extra: Partial<Beat> = {}) =>
    beats.push({ t, act, ...extra });

  const endings = [
    {
      d: 0.2,
      w: 3,
      go: (t: number) => {
        push(t, 'go', { p: 1.3, k: 620, z: 0.9 });
        push(t + 0.1, 'strike');
      },
    },
    {
      d: 0.6,
      w: 2,
      go: (t: number) => {
        push(t, 'go', { p: 0.35, k: 150 });
        push(t + 0.38, 'go', { p: 1.3, k: 560, z: 0.9 });
        push(t + 0.5, 'strike');
      },
    },
    {
      d: 0.95,
      w: 2,
      go: (t: number) => {
        push(t, 'strike');
        push(t + 0.03, 'flame', { on: 1 });
        push(t + 0.12, 'go', { p: 1.3, k: 26, z: 1 });
      },
    },
    {
      d: 0.58,
      w: 2,
      go: (t: number) => {
        push(t, 'go', { p: 1.08, k: 300 });
        push(t + 0.14, 'strike');
        push(t + 0.36, 'strike');
        push(t + 0.46, 'go', { p: 1.3, k: 520, z: 0.9 });
        push(t + 0.56, 'strike');
      },
    },
    {
      d: rand(0.7, 1.15),
      w: 2,
      go: (t: number, d: number) => {
        push(t, 'go', { p: 0.98, k: 160 });
        push(t + 0.12, 'strike');
        push(t + 0.15, 'flame', { on: 1 });
        push(t + d - 0.15, 'go', { p: 1.3, k: 520, z: 0.9 });
      },
    },
  ].filter((e, i) => e.d < T - delay - 0.1 && (!calm || i < 2));

  let w = Math.random() * endings.reduce((a, b) => a + b.w, 0);
  let end = endings[0];
  for (const e of endings) {
    w -= e.w;
    if (w <= 0) {
      end = e;
      break;
    }
  }
  const endAt = T - end.d;

  const moves = [
    {
      n: 'lean',
      d: [0.24, 0.5] as [number, number],
      w: 3,
      ok: () => pos < 0.6,
      go: () => {
        pos = rand(0.5, 0.8);
        push(cursor, 'go', { p: pos, k: rand(40, 130) });
      },
    },
    {
      n: 'close',
      d: [0.26, 0.55] as [number, number],
      w: 3,
      ok: () => pos > 0.3 && pos < 1,
      go: () => {
        pos = rand(0.94, 1.06);
        push(cursor, 'go', { p: pos, k: rand(60, 320) });
      },
    },
    {
      n: 'freeze',
      d: [0.28, 0.75] as [number, number],
      w: 2.2,
      ok: () => true,
      go: () => push(cursor, 'freeze'),
    },
    {
      n: 'dud',
      d: [0.26, 0.42] as [number, number],
      w: 4,
      ok: () => pos > 0.45,
      go: () => push(cursor + 0.04, 'strike', { dud: 1 }),
    },
    {
      n: 'duds',
      d: [0.42, 0.5] as [number, number],
      w: 1.5,
      ok: () => pos > 0.85,
      go: () => {
        push(cursor + 0.02, 'strike', { dud: 1 });
        push(cursor + 0.22, 'strike', { dud: 1 });
      },
    },
    {
      n: 'tease',
      d: [0.55, 0.95] as [number, number],
      w: 3,
      ok: () => pos < 1,
      go: (d: number) => {
        pos = rand(0.45, 0.75);
        push(cursor, 'strike');
        push(cursor + 0.03, 'flame', { on: 1 });
        push(cursor + 0.06, 'go', { p: pos, k: 60 });
        push(cursor + d - 0.14, 'flame', { on: 0 });
      },
    },
    {
      n: 'brush',
      d: [0.62, 0.9] as [number, number],
      w: 3,
      ok: () => pos > 0.4,
      go: (d: number) => {
        push(cursor, 'strike');
        push(cursor + 0.03, 'flame', { on: 1 });
        push(cursor + 0.12, 'go', { p: 1, k: 380, z: 0.95 });
        push(cursor + d - 0.26, 'go', { p: 0.05, k: 230 });
        push(cursor + d - 0.12, 'flame', { on: 0 });
        pos = 0.05;
      },
    },
    {
      n: 'back',
      d: [0.22, 0.42] as [number, number],
      w: 2,
      ok: () => pos > 0.6,
      go: () => {
        pos = rand(-0.2, 0.2);
        push(cursor, 'go', { p: pos, k: rand(90, 240) });
      },
    },
    {
      n: 'away',
      d: [0.5, 0.8] as [number, number],
      w: 1.1,
      ok: () => pos < 0.7,
      go: () => {
        pos = 0.1;
        push(cursor, 'away');
      },
    },
    {
      n: 'clack',
      d: [0.24, 0.34] as [number, number],
      w: 1,
      ok: () => pos < 0.8,
      go: (d: number) => {
        push(cursor, 'lid', { on: 0 });
        push(cursor + d * 0.55, 'lid', { on: 1 });
      },
    },
  ].filter(
    (m) =>
      !calm || ['lean', 'close', 'freeze', 'back', 'clack', 'dud'].includes(m.n),
  );

  let last = '';
  const runMove = (m: (typeof moves)[number], d: number) => {
    m.go(d);
    cursor += d;
    last = m.n;
  };

  const script = bluff
    ? Math.random() < 0.5
      ? ['close', 'dud', 'brush']
      : ['tease', 'close', 'dud']
    : opening
      ? ['close', 'dud']
      : [];

  for (const name of script) {
    const m = moves.find((x) => x.n === name);
    if (!m) continue;
    const d = m.d[0] + 0.04;
    if (name === 'close') pos = 0.5;
    if (cursor + d < endAt) runMove(m, d);
  }

  for (let i = 0; i < 30; i++) {
    const rem = endAt - cursor;
    const opts = moves.filter((m) => m.n !== last && m.ok() && m.d[0] <= rem);
    if (!opts.length) break;
    let pickW = opts.reduce((a, b) => a + b.w, 0) * Math.random();
    let chosen = opts[0];
    for (const o of opts) {
      pickW -= o.w;
      if (pickW <= 0) {
        chosen = o;
        break;
      }
    }
    runMove(chosen, Math.min(rem, rand(chosen.d[0], chosen.d[1])));
  }

  end.go(endAt, end.d);
  beats.sort((a, b) => a.t - b.t);
  return { T, beats };
}

export function planDuo({
  target,
  delay = 0,
  spice = 0,
  first = false,
  guests = 0,
  debut = false,
  quick = false,
  brisk = false,
}: {
  target: number;
  delay?: number;
  spice?: number;
  first?: boolean;
  guests?: number;
  debut?: boolean;
  quick?: boolean;
  brisk?: boolean;
}): { T: number; beats: Beat[]; end: number; final: string } {
  const goalSide = target ? 1 : -1;
  const pace = lerp(1.22, 0.9, spice);
  const r = Math.random();
  let T: number;
  if (first) T = rand(2.5, 3.4);
  else if (brisk) T = quick ? rand(1.3, 2.3) : rand(1.5, 2.8);
  else if (r < 0.1) T = rand(0.8, 1.3);
  else if (r < 0.8) T = rand(1.3, 3.6);
  else if (r < 0.95) T = rand(3.6, 4.8);
  else T = rand(4.8, 6.2);
  if (guests && T < 2) T = rand(2, 3.8);
  if (debut) T = quick ? rand(2.1, 2.9) : rand(3, 4);
  T += delay;

  const beats: Beat[] = [];
  let cursor = delay;
  let pos = 0;
  let side = Math.random() < 0.5 ? -1 : 1;
  let broke = false;
  const push = (t: number, act: string, extra: Partial<Beat> = {}) =>
    beats.push({ t, act, s: side, ...extra });
  const flip = () => {
    side = -side;
    return side;
  };

  const endings = [
    {
      n: 'direct',
      d: 0.3,
      w: 3,
      go: (t: number) => {
        push(t, 'go', { s: goalSide, p: 1.3, k: 560, z: 0.9 });
        push(t + 0.2, 'strike', { s: goalSide });
      },
    },
    {
      n: 'bluff',
      d: 0.72,
      w: 2 + spice * 2,
      go: (t: number) => {
        push(t, 'go', { s: -goalSide, p: 1.08, k: 380 });
        push(t + 0.2, 'strike', { s: -goalSide, dud: 1 });
        push(t + 0.44, 'go', { s: goalSide, p: 1.3, k: 560, z: 0.9 });
        push(t + 0.63, 'strike', { s: goalSide });
      },
    },
    {
      n: 'sweep',
      d: 0.95,
      w: 2,
      go: (t: number) => {
        push(t, 'strike');
        push(t + 0.03, 'flame', { on: 1 });
        push(t + 0.1, 'go', { s: -goalSide, p: 1.02, k: 260 });
        push(t + 0.6, 'go', { s: goalSide, p: 1.3, k: 330, z: 0.95 });
      },
    },
    {
      n: 'stutter',
      d: 0.66,
      w: 2,
      go: (t: number) => {
        push(t, 'go', { s: goalSide, p: 1.08, k: 360 });
        push(t + 0.2, 'strike', { s: goalSide, dud: 1 });
        push(t + 0.42, 'strike', { s: goalSide, dud: 1 });
        push(t + 0.52, 'go', { s: goalSide, p: 1.3, k: 520, z: 0.9 });
        push(t + 0.6, 'strike', { s: goalSide });
      },
    },
    {
      n: 'linger',
      d: rand(0.75, 1.15),
      w: 2.5,
      go: (t: number, d: number) => {
        push(t, 'go', { s: goalSide, p: 0.98, k: 190 });
        push(t + 0.12, 'strike', { s: goalSide });
        push(t + 0.15, 'flame', { s: goalSide, on: 1 });
        push(t + d - 0.16, 'go', { s: goalSide, p: 1.3, k: 520, z: 0.9 });
      },
    },
  ].filter(
    (e) =>
      e.d < T - delay - 0.1 &&
      (!first || e.n === 'direct' || e.n === 'linger' || e.n === 'sweep'),
  );

  let w = Math.random() * endings.reduce((a, b) => a + b.w, 0);
  let end = endings[0];
  for (const e of endings) {
    w -= e.w;
    if (w <= 0) {
      end = e;
      break;
    }
  }
  const endAt = T - end.d;

  const moves = [
    {
      n: 'lean',
      d: [0.26, 0.5] as [number, number],
      w: 2.5,
      ok: () => pos < 0.6,
      go: () => {
        if (Math.random() < 0.5) flip();
        pos = rand(0.5, 0.8);
        push(cursor, 'go', { p: pos, k: rand(60, 150) });
      },
    },
    {
      n: 'close',
      d: [0.28, 0.5] as [number, number],
      w: 2.5,
      ok: () => pos > 0.3 && pos < 0.95,
      go: () => {
        pos = rand(0.95, 1.08);
        push(cursor, 'go', { p: pos, k: rand(110, 340) });
      },
    },
    {
      n: 'hop',
      d: [0.32, 0.52] as [number, number],
      w: 4,
      ok: () => pos > 0.45,
      go: () => {
        flip();
        pos = rand(0.92, 1.07);
        push(cursor, 'go', { p: pos, k: rand(220, 420) });
      },
    },
    {
      n: 'shuffle',
      d: [0.7, 0.95] as [number, number],
      w: 0.8 + spice * 2,
      ok: () => pos > 0.45,
      go: (d: number) => {
        for (let i = 0; i < 3; i++) {
          flip();
          pos = rand(0.8, 1);
          push(cursor + (d * i) / 3, 'go', { p: pos, k: 420 });
        }
      },
    },
    {
      n: 'freeze',
      d: [0.3, 0.7] as [number, number],
      w: 1.8,
      ok: () => pos > 0.4,
      go: () => push(cursor, 'freeze'),
    },
    {
      n: 'dud',
      d: [0.3, 0.42] as [number, number],
      w: 4,
      ok: () => pos > 0.45,
      go: () => push(cursor + 0.04, 'strike', { dud: 1 }),
    },
    {
      n: 'tease',
      d: [0.6, 0.95] as [number, number],
      w: 2,
      ok: () => pos < 1,
      go: (d: number) => {
        if (Math.random() < 0.5) flip();
        pos = rand(0.5, 0.8);
        push(cursor, 'strike');
        push(cursor + 0.03, 'flame', { on: 1 });
        push(cursor + 0.06, 'go', { p: pos, k: 90 });
        push(cursor + d - 0.14, 'flame', { on: 0 });
      },
    },
    {
      n: 'past',
      d: [0.95, 1.2] as [number, number],
      w: 2.4,
      ok: () => pos > 0.4,
      go: (d: number) => {
        push(cursor, 'strike');
        push(cursor + 0.03, 'flame', { on: 1 });
        push(cursor + 0.12, 'go', { p: 1, k: 380, z: 0.95 });
        flip();
        push(cursor + d * 0.45, 'go', { p: 1, k: 300, z: 0.95 });
        pos = 0.2;
        push(cursor + d - 0.24, 'go', { p: pos, k: 230 });
        push(cursor + d - 0.12, 'flame', { on: 0 });
      },
    },
    {
      n: 'back',
      d: [0.24, 0.42] as [number, number],
      w: 1.3,
      ok: () => pos > 0.6,
      go: () => {
        pos = rand(0, 0.25);
        push(cursor, 'go', { p: pos, k: rand(90, 240) });
      },
    },
    {
      n: 'clack',
      d: [0.26, 0.36] as [number, number],
      w: 0.8,
      ok: () => pos < 0.8,
      go: (d: number) => {
        push(cursor, 'lid', { on: 0 });
        push(cursor + d * 0.55, 'lid', { on: 1 });
      },
    },
    {
      n: 'broken',
      d: [1.5, 1.7] as [number, number],
      w: 0.9 * (spice > 0.05 ? 1 : 0),
      ok: () => !broke,
      go: () => {
        broke = true;
        pos = 0.7;
        for (const t of [0, 0.2, 0.4]) push(cursor + t, 'strike', { dud: 1 });
        push(cursor + 0.62, 'sulk');
        push(cursor + 1.3, 'perk');
      },
    },
  ].filter((m) => m.w > 0);

  let last = '';
  const runMove = (m: (typeof moves)[number], d: number) => {
    m.go(d);
    cursor += d;
    last = m.n;
  };

  if (first) {
    for (const name of ['lean', 'dud', 'hop']) {
      const m = moves.find((x) => x.n === name);
      if (m && cursor + m.d[1] < endAt) runMove(m, m.d[1]);
    }
  }

  for (let i = 0; i < 30; i++) {
    const rem = endAt - cursor;
    const opts = moves.filter(
      (m) => m.n !== last && m.ok() && m.d[0] * pace <= rem,
    );
    if (!opts.length) break;
    let pickW = opts.reduce((a, b) => a + b.w, 0) * Math.random();
    let chosen = opts[0];
    for (const o of opts) {
      pickW -= o.w;
      if (pickW <= 0) {
        chosen = o;
        break;
      }
    }
    runMove(chosen, Math.min(rem, rand(chosen.d[0], chosen.d[1]) * pace));
  }

  end.go(endAt, end.d);
  beats.sort((a, b) => a.t - b.t);
  if (guests) addGuests(beats, T, delay, guests, debut);
  return { T, beats, end: endAt, final: end.n };
}

export function planTrio({
  target,
  bombs = 3,
  lighters = 1,
  delay = 0,
  spice = 0,
  first = false,
  guests = 0,
  boss = false,
  seats = DEFAULT_SEATS,
  swaps = null,
}: {
  target: number;
  bombs?: number;
  lighters?: number;
  delay?: number;
  spice?: number;
  first?: boolean;
  guests?: number;
  boss?: boolean;
  seats?: readonly number[];
  swaps?: [number, number] | null;
}): {
  T: number;
  beats: Beat[];
  end: number;
  final: string;
  home: (number | null)[];
  seats: number[];
} {
  const curSeats = [...seats];
  let swapsLeft =
    bombs === 3 && swaps
      ? swaps[0] + Math.floor(Math.random() * (swaps[1] - swaps[0] + 1))
      : 0;
  const swapDur = lerp(0.36, 0.25, spice);
  const swapSlot = 0.3 + SWAP_ANIM.wind / 1000 + swapDur + 0.16;
  const lanes = bombs === 3 ? [-1, 0, 1] : [-1, 1];
  const goalSeat = () => curSeats[target];
  const lIdx = Array.from({ length: lighters }, (_, i) => i);
  const pace = lerp(1.2, 0.9, spice);
  const solo = lighters === 1;
  const r = Math.random();
  let T: number;
  if (first) T = rand(3, 4);
  else if (r < 0.1) T = rand(0.9, 1.4);
  else if (r < 0.82) T = rand(1.4, 3.5);
  else if (r < 0.96) T = rand(3.5, 4.6);
  else T = rand(4.6, 5.8);
  if (guests && T < 2) T = rand(2, 3.6);
  if (swapsLeft) T = Math.max(T, 0.75 + swapsLeft * swapSlot + (boss ? 1.1 : 0) + rand(0, 0.8));
  T += delay;

  const shuffled = [...lanes];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  const atSeat: (number | null)[] = shuffled.slice(0, lighters);
  const home = [...atSeat];
  const prox = lIdx.map(() => 0);
  const beats: Beat[] = [];
  let cursor = delay;
  let broke = false;

  const push = (t: number, act: string, l: number, extra: Partial<Beat> = {}) =>
    beats.push({ t, act, l, s: atSeat[l] ?? undefined, ...extra });
  const anyL = () => Math.floor(Math.random() * lighters);
  const otherSeat = (l: number) => {
    const opts = lanes.filter((s) => s !== atSeat[l]);
    return opts[Math.floor(Math.random() * opts.length)];
  };
  const moveL = (
    t: number,
    l: number,
    toSeat: number,
    p: number,
    k: number,
    z?: number,
  ) => {
    const occ = atSeat.indexOf(toSeat);
    if (occ >= 0 && occ !== l) {
      atSeat[occ] = atSeat[l];
      prox[occ] = Math.min(prox[occ], 0.55);
      push(t, 'go', occ, { p: prox[occ], k: Math.min(k, 260), z: 0.85 });
    }
    atSeat[l] = toSeat;
    prox[l] = p;
    push(t, 'go', l, { p, k, z });
  };
  const goalLighter = () => {
    const found = atSeat.indexOf(goalSeat());
    return found >= 0 ? found : anyL();
  };

  const endings = [
    {
      n: 'direct',
      d: 0.32,
      w: 3,
      go: (t: number) => {
        const l = goalLighter();
        moveL(t, l, goalSeat(), 1.3, 540, 0.9);
        push(t + 0.22, 'strike', l);
      },
    },
    {
      n: 'bluff',
      d: 0.78,
      w: (solo ? 3 : 2) + spice * 2,
      go: (t: number) => {
        const l = goalLighter();
        const f = solo
          ? l
          : lIdx.filter((i) => i !== l)[Math.floor(Math.random() * (lighters - 1))];
        if (solo && atSeat[l] === goalSeat()) {
          moveL(t, l, otherSeat(l), 1.06, 400);
        } else {
          prox[f] = 1.06;
          push(t, 'go', f, { p: 1.06, k: 380 });
        }
        push(t + 0.22, 'strike', f, { dud: 1 });
        moveL(t + 0.46, l, goalSeat(), 1.3, 540, 0.9);
        push(t + 0.67, 'strike', l);
      },
    },
    {
      n: 'stutter',
      d: 0.7,
      w: 2,
      go: (t: number) => {
        const l = goalLighter();
        moveL(t, l, goalSeat(), 1.06, 360);
        push(t + 0.22, 'strike', l, { dud: 1 });
        push(t + 0.44, 'strike', l, { dud: 1 });
        push(t + 0.55, 'go', l, { p: 1.3, k: 520, z: 0.9 });
        push(t + 0.63, 'strike', l);
      },
    },
    {
      n: 'linger',
      d: rand(0.78, 1.15),
      w: 2.2,
      go: (t: number, d: number) => {
        const l = goalLighter();
        moveL(t, l, goalSeat(), 0.98, 210);
        push(t + 0.14, 'strike', l);
        push(t + 0.17, 'flame', l, { on: 1 });
        push(t + d - 0.17, 'go', l, { p: 1.3, k: 520, z: 0.9 });
      },
    },
    {
      n: 'decoy',
      d: rand(0.86, 1.2),
      w: solo ? 0 : 2.2 * (lanes.length - 1),
      go: (t: number, d: number) => {
        const l = goalLighter();
        const f = lIdx.filter((i) => i !== l)[
          Math.floor(Math.random() * (lighters - 1))
        ];
        if (atSeat[l] !== goalSeat()) moveL(t - 0.02, l, goalSeat(), rand(0.3, 0.6), 200);
        prox[f] = 0.98;
        push(t, 'go', f, { p: 0.98, k: 210 });
        push(t + 0.14, 'strike', f);
        push(t + 0.17, 'flame', f, { on: 1 });
        push(t + d - 0.32, 'go', l, { p: 1.3, k: 540, z: 0.9 });
        push(t + d - 0.1, 'strike', l);
      },
    },
    {
      n: 'sweep',
      d: 1,
      w: solo ? 2.2 * (lanes.length - 1) : 0,
      go: (t: number) => {
        const s0 = atSeat[0] === goalSeat() ? otherSeat(0) : (atSeat[0] ?? -1);
        push(t, 'strike', 0);
        push(t + 0.03, 'flame', 0, { on: 1 });
        moveL(t + 0.1, 0, s0, 1, 300);
        moveL(t + 0.62, 0, goalSeat(), 1.3, 340, 0.95);
      },
    },
    {
      n: 'chorus',
      d: 0.95,
      w: solo ? 0 : 1 + spice * 3,
      go: (t: number) => {
        const l = goalLighter();
        moveL(t - 0.02, l, goalSeat(), 0.7, 240);
        for (const i of lIdx) {
          push(t + 0.02 * i, 'strike', i);
          push(t + 0.03 + 0.02 * i, 'flame', i, { on: 1 });
          if (i !== l) prox[i] = 1;
          push(t + 0.24, 'go', i, { p: 0.98, k: 200, z: 0.95 });
        }
        push(t + 0.76, 'go', l, { p: 1.3, k: 460, z: 0.92 });
      },
    },
    {
      n: 'sub',
      d: 1.75,
      w: solo || first ? 0 : 1.1,
      go: (t: number) => {
        const f = anyL();
        moveL(t, f, lanes[Math.floor(Math.random() * lanes.length)], 1.02, 260);
        for (const off of [0.24, 0.44, 0.64]) push(t + off, 'strike', f, { dud: 1 });
        push(t + 0.84, 'sulk', f);
        atSeat[f] = null;
        push(t + 1.2, 'exit', f);
        let l = atSeat.indexOf(goalSeat());
        if (l < 0) {
          const rest = lIdx.filter((i) => i !== f);
          l = rest[Math.floor(Math.random() * rest.length)];
        }
        moveL(t + 1.42, l, goalSeat(), 1.3, 520, 0.9);
        push(t + 1.62, 'strike', l);
      },
    },
  ].filter(
    (e) =>
      e.w > 0 &&
      e.d < T - delay - 0.1 - swapsLeft * swapSlot &&
      (!first || ['direct', 'linger'].includes(e.n)),
  );

  let w = Math.random() * endings.reduce((a, b) => a + b.w, 0);
  let end = endings[0];
  for (const e of endings) {
    w -= e.w;
    if (w <= 0) {
      end = e;
      break;
    }
  }
  const endAt = T - end.d;
  let cur = anyL();
  const pickL = () => {
    cur = solo || Math.random() < 0.3 ? cur : anyL();
    return cur;
  };

  const moves = [
    {
      n: 'lean',
      d: [0.24, 0.45] as [number, number],
      w: 2.5,
      ok: () => prox[cur] < 0.6,
      go: () => {
        prox[cur] = rand(0.5, 0.8);
        push(cursor, 'go', cur, { p: prox[cur], k: rand(60, 150) });
      },
    },
    {
      n: 'close',
      d: [0.28, 0.5] as [number, number],
      w: 2.6,
      ok: () => prox[cur] < 0.95,
      go: () => {
        prox[cur] = rand(0.95, 1.06);
        push(cursor, 'go', cur, { p: prox[cur], k: rand(110, 340) });
      },
    },
    {
      n: 'hop',
      d: [0.36, 0.56] as [number, number],
      w: solo ? 4.5 : 2 + spice,
      ok: () => true,
      go: () => moveL(cursor, cur, otherSeat(cur), rand(0.88, 1.05), rand(200, 380)),
    },
    {
      n: 'tour',
      d: [0.95, 1.2] as [number, number],
      w: solo && bombs === 3 ? 1 + spice * 2 : 0,
      ok: () => true,
      go: (d: number) => {
        const order = Math.random() < 0.5 ? lanes : [...lanes].reverse();
        order.forEach((s, i) => moveL(cursor + (d * i) / 3, 0, s, rand(0.86, 1), 400));
      },
    },
    {
      n: 'freeze',
      d: [0.3, 0.65] as [number, number],
      w: 1.4,
      ok: () => true,
      go: () => {
        for (const i of lIdx) push(cursor, 'freeze', i);
      },
    },
    {
      n: 'dud',
      d: [0.28, 0.42] as [number, number],
      w: 3.6,
      ok: () => prox[cur] > 0.45,
      go: () => push(cursor + 0.04, 'strike', cur, { dud: 1 }),
    },
    {
      n: 'duds',
      d: [0.45, 0.6] as [number, number],
      w: solo ? 0 : 1.5 + spice * 2,
      ok: () => true,
      go: () => {
        for (const i of lIdx) {
          if (prox[i] < 0.6) {
            prox[i] = 0.85;
            push(cursor, 'go', i, { p: 0.85, k: 300 });
          }
          push(cursor + 0.12 + i * (Math.random() < 0.5 ? 0 : 0.1), 'strike', i, { dud: 1 });
        }
      },
    },
    {
      n: 'tease',
      d: [0.6, 0.95] as [number, number],
      w: 2,
      ok: () => prox[cur] < 1,
      go: (d: number) => {
        prox[cur] = rand(0.5, 0.8);
        push(cursor, 'strike', cur);
        push(cursor + 0.03, 'flame', cur, { on: 1 });
        push(cursor + 0.06, 'go', cur, { p: prox[cur], k: 90 });
        push(cursor + d - 0.14, 'flame', cur, { on: 0 });
      },
    },
    {
      n: 'brush',
      d: [0.7, 0.95] as [number, number],
      w: 2,
      ok: () => true,
      go: (d: number) => {
        push(cursor, 'strike', cur);
        push(cursor + 0.03, 'flame', cur, { on: 1 });
        push(cursor + 0.12, 'go', cur, { p: 1, k: 360, z: 0.95 });
        prox[cur] = 0.15;
        push(cursor + d - 0.24, 'go', cur, { p: prox[cur], k: 230 });
        push(cursor + d - 0.12, 'flame', cur, { on: 0 });
      },
    },
    {
      n: 'unison',
      d: [1, 1.25] as [number, number],
      w: solo ? 0 : 0.8 + spice * 2.2,
      ok: () => true,
      go: (d: number) => {
        for (const i of lIdx) {
          const st = cursor + i * 0.05;
          push(st, 'strike', i);
          push(st + 0.03, 'flame', i, { on: 1 });
          push(st + 0.1, 'go', i, { p: 0.98, k: 260, z: 0.95 });
          prox[i] = 0.2;
          push(cursor + d - 0.26, 'go', i, { p: 0.2, k: 230 });
          push(cursor + d - 0.14, 'flame', i, { on: 0 });
        }
      },
    },
    {
      n: 'back',
      d: [0.22, 0.4] as [number, number],
      w: 1.1,
      ok: () => prox[cur] > 0.6,
      go: () => {
        prox[cur] = rand(0, 0.25);
        push(cursor, 'go', cur, { p: prox[cur], k: rand(90, 240) });
      },
    },
    {
      n: 'broken',
      d: [1.5, 1.75] as [number, number],
      w: first ? 0 : 0.9,
      ok: () => !broke,
      go: () => {
        broke = true;
        const p = (prox[cur] = 0.7);
        push(cursor, 'go', cur, { p, k: 260 });
        for (const off of [0.1, 0.3, 0.5]) push(cursor + off, 'strike', cur, { dud: 1 });
        push(cursor + 0.72, 'sulk', cur);
        push(cursor + 1.35, 'perk', cur);
      },
    },
  ].filter((m) => m.w > 0);

  let remSwaps = swapsLeft;
  const swapMove = {
    n: 'swap',
    go: () => {
      const pair = [
        [-1, 0],
        [0, -1],
        [0, 1],
        [1, 0],
      ][Math.floor(Math.random() * 4)];
      const a = curSeats.indexOf(pair[0]);
      const b = curSeats.indexOf(pair[1]);
      const atT = cursor + 0.3;
      let l = atSeat.indexOf(pair[0]);
      if (l < 0) l = cur;
      if (atSeat[l] !== pair[0]) moveL(cursor, l, pair[0], 0.97, 320);
      else {
        prox[l] = 0.97;
        push(cursor, 'go', l, { p: 0.97, k: 300 });
      }
      push(atT, 'swap', l, { a, b, dur: swapDur * 1000 });
      for (const i of lIdx) {
        if (atSeat[i] === pair[0] || atSeat[i] === pair[1]) {
          prox[i] = 0.2;
          push(atT + 0.03, 'go', i, { p: 0.2, k: 210 });
        }
      }
      curSeats[a] = pair[1];
      curSeats[b] = pair[0];
      remSwaps--;
    },
  };

  let last = '';
  const run = (m: { n: string; go: (d: number) => void }, d: number) => {
    m.go(d);
    cursor += d;
    last = m.n;
  };

  if (first) {
    for (const name of remSwaps ? ['close'] : ['close', 'dud', 'hop']) {
      const m = moves.find((x) => x.n === name);
      if (m && cursor + m.d[1] < endAt - remSwaps * swapSlot) run(m, m.d[1]);
    }
  }
  if (boss && endAt - cursor > 1.2 + remSwaps * swapSlot) {
    const u = moves.find((x) => x.n === 'unison');
    if (u) run(u, 1.05);
  }

  for (let i = 0; i < 40; i++) {
    pickL();
    if (remSwaps && (first || Math.random() < 0.5 || endAt - cursor < remSwaps * swapSlot + 0.5)) {
      run(swapMove, swapSlot);
      continue;
    }
    const rem = endAt - cursor - remSwaps * swapSlot;
    const opts = moves.filter((m) => m.n !== last && m.ok() && m.d[0] * pace <= rem);
    if (!opts.length) {
      if (remSwaps) {
        run(swapMove, swapSlot);
        continue;
      }
      break;
    }
    let pickW = opts.reduce((a, b) => a + b.w, 0) * Math.random();
    let chosen = opts[0];
    for (const o of opts) {
      pickW -= o.w;
      if (pickW <= 0) {
        chosen = o;
        break;
      }
    }
    run(chosen, Math.min(rem, rand(chosen.d[0], chosen.d[1]) * pace));
  }

  end.go(endAt, end.d);
  beats.sort((a, b) => a.t - b.t);
  if (guests) addGuests(beats, T, delay, guests, false);
  return { T, beats, end: endAt, final: end.n, home, seats: curSeats };
}
