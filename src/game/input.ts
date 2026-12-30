export const SLIDE_CFG = {
  pick: 24,
  flip: 28,
  across: 36,
  rest: 90,
  edge: 12,
};

export class LaneSlider {
  side = 0;
  x = 0;
  last = 0;
  width = Infinity;
  lanes = 2;
  from = 0;
  t = 0;

  private need(base: number, dir: number): number {
    const avail = dir > 0 ? this.width - this.x : this.x;
    return Math.min(base, Math.max(4, avail * 0.7));
  }

  begin(x: number, lanes = 2): void {
    this.side = 0;
    this.x = x;
    this.lanes = lanes;
    this.from = 0;
    this.t = 0;
    this.last = x;
  }

  move(x: number, now = 0): number {
    if (!Number.isFinite(x)) return this.side;
    const prev = this.last;
    this.last = x;
    if (this.lanes === 3) return this.move3(x, now, prev);
    const dx = x - this.x;
    if (this.side) {
      if (dx * this.side > 0) this.x = x;
      else if (Math.abs(dx) >= this.need(SLIDE_CFG.flip, -this.side)) {
        this.side = -this.side;
        this.x = x;
      }
    } else if (Math.abs(dx) >= this.need(SLIDE_CFG.pick, Math.sign(dx))) {
      this.side = Math.sign(dx);
      this.x = x;
    }
    return this.side;
  }

  private move3(x: number, now: number, prev: number): number {
    if (
      (x <= SLIDE_CFG.edge && x < prev) ||
      (x >= this.width - SLIDE_CFG.edge && x > prev)
    ) {
      this.side = x <= SLIDE_CFG.edge ? -1 : 1;
      this.x = x;
      this.from = 0;
      return this.side;
    }
    if (this.side) {
      const dx = x - this.x;
      if (dx * this.side > 0) {
        this.x = x;
        return this.side;
      }
      if (Math.abs(dx) < this.need(SLIDE_CFG.flip, -this.side)) {
        return this.side;
      }
      this.from = this.side;
      this.x += -this.side * this.need(SLIDE_CFG.flip, -this.side);
      this.side = 0;
      this.t = now;
    } else if (this.from && now && this.t && now - this.t > SLIDE_CFG.rest) {
      this.from = 0;
      this.x = prev;
    }
    const dx = x - this.x;
    const dir = Math.sign(dx);
    if (
      dir &&
      Math.abs(dx) >=
        this.need(dir === -this.from ? SLIDE_CFG.across : SLIDE_CFG.pick, dir)
    ) {
      this.side = dir;
      this.x = x;
      this.from = 0;
    }
    return this.side;
  }

  set(side: number): number {
    this.side = side;
    this.from = 0;
    return side;
  }

  key(dir: number): number {
    return this.set(
      this.lanes === 3
        ? Math.max(-1, Math.min(1, this.side + dir))
        : dir || this.side,
    );
  }
}

const CLOCK_CFG = { from: 250, keep: 50, void: 1500 };

export class GameClock {
  wall: number;
  lost = 0;
  gaps: { a: number; b: number; was: number }[] = [];

  constructor(now: number) {
    this.wall = now;
  }

  tick(now: number): void {
    const gap = now - this.wall;
    if (gap > CLOCK_CFG.from) {
      this.gaps.push({ a: this.wall, b: now, was: this.lost });
      if (this.gaps.length > 4) this.gaps.shift();
      this.lost += gap - CLOCK_CFG.keep;
    }
    if (gap > 0) this.wall = now;
  }

  at(now: number): number {
    for (const g of this.gaps) {
      if (now < g.b) {
        return (now > g.a ? g.a + Math.min(now - g.a, CLOCK_CFG.keep) : now) - g.was;
      }
    }
    return now - this.lost;
  }
}

export interface HoldCallbacks {
  start: (x: number, kind: string) => void;
  move: (x: number, now: number) => void;
  release: (now: number) => void;
  lost: () => void;
}

interface HeldPointer {
  id: number | string;
  kind: string;
  x: number;
  y: number;
  loose: { at: number; judge: boolean; wait: number } | null;
  liftX?: number;
}

export class HoldTracker {
  on: HoldCallbacks;
  held: HeldPointer | null = null;

  constructor(callbacks: HoldCallbacks) {
    this.on = callbacks;
  }

  press(
    id: number | string,
    kind: string,
    x = 0,
    canStart = true,
    y = 0,
  ): boolean {
    const cur = this.held;
    if (cur) {
      if (cur.id !== id && !cur.loose) return false;
      this.held = { id, kind, x, y, loose: null };
      if (!cur.loose) return false;
      this.move(id, x, 0);
      return true;
    }
    if (!canStart) return false;
    this.held = { id, kind, x, y, loose: null };
    this.on.start(x, kind);
    return true;
  }

  has(id: number | string): boolean {
    return !!this.held && this.held.id === id;
  }

  private isStale(h: HeldPointer, now: number): boolean {
    if (!now || !h.loose) return false;
    if (now - h.loose.at >= CLOCK_CFG.void) {
      this.drop();
      return true;
    }
    return false;
  }

  move(id: number | string, x: number, now = 0): void {
    const h = this.held;
    if (!this.has(id) || !h || this.isStale(h, now)) return;
    if (!Number.isFinite(x)) return;
    h.x = x;
    this.on.move(x, now);
  }

  private setLoose(
    h: HeldPointer,
    judge: boolean,
    now = 0,
    wait = 40,
  ): void {
    if (this.isStale(h, now)) return;
    if (h.loose && (!judge || h.loose.judge)) return;
    h.loose = { at: performance.now(), judge, wait };
  }

  release(
    id: number | string,
    now: number,
    x?: number,
  ): void {
    const h = this.held;
    if (!this.has(id) || !h || this.isStale(h, now)) return;
    if (x !== undefined) this.move(id, x, now);
    this.held = null;
    this.on.release(now);
  }

  slip(id: number | string): void {
    if (this.has(id) && this.held) this.setLoose(this.held, false);
  }

  lifted(now: number, x?: number, ts = 0): void {
    const h = this.held;
    if (!h || h.kind !== 'touch' || this.isStale(h, ts)) return;
    if (Number.isFinite(x)) h.liftX = x;
    this.setLoose(h, true, now, 40);
  }

  taken(now = 0): void {
    const h = this.held;
    if (!h || h.kind !== 'touch' || this.isStale(h, now)) return;
    if (!(h.loose && h.loose.judge)) {
      h.loose = { at: performance.now(), judge: false, wait: 40 };
    }
  }

  drop(): void {
    if (this.held) {
      this.held = null;
      this.on.lost();
    }
  }

  step(): void {
    const h = this.held;
    const l = h?.loose;
    if (!h || !l || performance.now() - l.at < l.wait) return;
    if (l.judge) {
      this.release(h.id, l.at, h.liftX);
    } else {
      this.drop();
    }
  }
}

export interface TutFlags {
  won1: boolean;
  seen2: boolean;
  seen3: boolean;
  seen5: boolean;
}

export const EMPTY_TUT: TutFlags = Object.freeze({
  won1: false,
  seen2: false,
  seen3: false,
  seen5: false,
});

export function normalizeTut(raw: unknown): TutFlags {
  if (!raw || typeof raw !== 'object') return { ...EMPTY_TUT };
  const obj = raw as Record<string, unknown>;
  const t =
    obj.tut && typeof obj.tut === 'object'
      ? (obj.tut as Record<string, unknown>)
      : obj;
  return {
    won1: !!t.won1,
    seen2: !!t.seen2,
    seen3: !!t.seen3,
    seen5: !!t.seen5,
  };
}

export function mergeTut(a: TutFlags | null, b: TutFlags | null): TutFlags {
  const x = a ?? EMPTY_TUT;
  const y = b ?? EMPTY_TUT;
  return {
    won1: !!(x.won1 || y.won1),
    seen2: !!(x.seen2 || y.seen2),
    seen3: !!(x.seen3 || y.seen3),
    seen5: !!(x.seen5 || y.seen5),
  };
}

export function detectPointerMode(): 'mouse' | 'touch' {
  try {
    if (window.matchMedia) {
      if (window.matchMedia('(pointer: coarse)').matches) return 'touch';
      if (window.matchMedia('(pointer: fine)').matches) return 'mouse';
    }
  } catch {
    // ignore
  }
  return 'ontouchstart' in window ? 'touch' : 'mouse';
}

export function cueAnimState(
  time: number,
  { active = false, calm = false } = {},
): { press: number; glow: number } {
  if (active) return { press: 1.12, glow: 1 };
  if (calm) return { press: 0.9, glow: 0.6 };
  const phase = (time % 1.45) / 1.45;
  if (phase < 0.22) {
    const k = phase / 0.22;
    return { press: k * k, glow: 0.25 + k * 0.75 };
  }
  if (phase < 0.76) {
    const k = (phase - 0.22) / 0.54;
    return { press: 1, glow: 0.85 + Math.sin(k * Math.PI * 2) * 0.15 };
  }
  const k = (phase - 0.76) / 0.24;
  return { press: 1 - k * k, glow: 0.25 + (1 - k) * 0.55 };
}

export class TutorialState {
  won1: boolean;
  seen2: boolean;
  seen3: boolean;
  seen5: boolean;
  mode: 'mouse' | 'touch';

  constructor(flags: TutFlags = EMPTY_TUT, mode: 'mouse' | 'touch' = detectPointerMode()) {
    this.won1 = !!flags.won1;
    this.seen2 = !!flags.seen2;
    this.seen3 = !!flags.seen3;
    this.seen5 = !!flags.seen5;
    this.mode = mode === 'mouse' ? 'mouse' : 'touch';
  }

  get state(): TutFlags {
    return {
      won1: this.won1,
      seen2: this.seen2,
      seen3: this.seen3,
      seen5: this.seen5,
    };
  }

  adopt(raw: unknown): boolean {
    const next = mergeTut(this.state, normalizeTut(raw));
    const changed =
      next.won1 !== this.won1 ||
      next.seen2 !== this.seen2 ||
      next.seen3 !== this.seen3 ||
      next.seen5 !== this.seen5;
    this.won1 = next.won1;
    this.seen2 = next.seen2;
    this.seen3 = next.seen3;
    this.seen5 = next.seen5;
    return changed;
  }

  setMode(mode: string): boolean {
    const norm = mode === 'mouse' ? 'mouse' : 'touch';
    if (norm === this.mode) return false;
    this.mode = norm;
    return true;
  }

  isFirstWinProtected(level: number): boolean {
    return !this.won1 && level === 1;
  }

  shouldTeachSlide(level: number, bombs: number): boolean {
    return bombs === 2 && level === 3 && !this.seen3;
  }

  shouldTeachChase(level: number, bombs: number): boolean {
    return bombs === 3 && level === 5 && !this.seen5;
  }

  recordWin(
    level: number,
    { clear = false, ran = false }: { clear?: boolean; ran?: boolean } = {},
  ): boolean {
    let changed = false;
    if (level === 1 && !this.won1) {
      this.won1 = true;
      changed = true;
    }
    if (level === 2 && clear && !this.seen2) {
      this.seen2 = true;
      changed = true;
    }
    if (level === 3 && clear && !this.seen3) {
      this.seen3 = true;
      changed = true;
    }
    if (level === 5 && (clear || ran) && !this.seen5) {
      this.seen5 = true;
      changed = true;
    }
    return changed;
  }

  idleHint({
    level,
    bombs,
    beat = null,
    cuts = 0,
  }: {
    level: number;
    bombs: number;
    beat?: number | null;
    cuts?: number;
  }): string {
    const m = this.mode === 'mouse';
    if (this.isFirstWinProtected(level))
      return m ? 'firstHoldMouse' : 'firstHoldTouch';
    if (level === 1 && beat !== null && !cuts) return 'dare';
    if (level === 2 && !this.seen2) return 'guide2';
    if (level === 3 && !this.seen3) return m ? 'guide3Mouse' : 'guide3Touch';
    if (level === 5 && !this.seen5) return m ? 'guide5Mouse' : 'guide5Touch';
    if (bombs === 3) return m ? 'holdThreeMouse' : 'holdThree';
    if (bombs === 2) return m ? 'holdTwoMouse' : 'holdTwo';
    return m ? 'holdOneMouse' : 'holdOne';
  }

  clearHint(level: number): string {
    const m = this.mode === 'mouse';
    if (level === 2 && !this.seen2) return 'guide2';
    if (level === 3 && !this.seen3) return m ? 'guide3Mouse' : 'guide3Touch';
    if (level === 5 && !this.seen5) return m ? 'guide5Mouse' : 'guide5Touch';
    return 'twist';
  }

  armedHint({
    level,
    bombs,
    fresh,
    grew = false,
  }: {
    level: number;
    bombs: number;
    fresh: boolean;
    grew?: boolean;
  }): { key: string; delay: number; n: number } {
    const m = this.mode === 'mouse';
    if (this.isFirstWinProtected(level)) {
      return { key: 'holdWaitFire', delay: 0.04, n: 0 };
    }
    if (level === 2 && !this.seen2) {
      return { key: 'guide2', delay: 0.08, n: 0 };
    }
    if (this.shouldTeachSlide(level, bombs)) {
      return {
        key: m ? 'guide3Mouse' : 'guide3Touch',
        delay: grew ? 0.35 : 0.08,
        n: 0,
      };
    }
    if (this.shouldTeachChase(level, bombs)) {
      return { key: 'slide3', delay: grew ? 0.55 : 0.1, n: 0 };
    }
    if (fresh && level > 1 && level !== 2 && level !== 3 && level !== 5) {
      return { key: 'twist', delay: 0.3, n: level };
    }
    return { key: '', delay: 0, n: 0 };
  }

  retryHint({
    practice = false,
    done = false,
    lives = 3,
    slower = false,
  }): string {
    if (practice) return this.mode === 'mouse' ? 'tutRetryMouse' : 'tutRetryTouch';
    if (done) return 'gone';
    if (lives === 1) return 'lastHeart';
    if (slower) return 'slower';
    return 'retry';
  }

  showIdleCue({
    state,
    level,
    readyForRetry = false,
  }: {
    state: string;
    level: number;
    readyForRetry?: boolean;
  }): boolean {
    if (!this.isFirstWinProtected(level)) return false;
    return (
      state === 'idle' ||
      ((state === 'whiff' || state === 'boom') && readyForRetry)
    );
  }

  adaptHintKey(key: string): string {
    const m = this.mode === 'mouse';
    const pairs: [string, string][] = [
      ['firstHoldTouch', 'firstHoldMouse'],
      ['holdOne', 'holdOneMouse'],
      ['holdTwo', 'holdTwoMouse'],
      ['holdThree', 'holdThreeMouse'],
      ['guide3Touch', 'guide3Mouse'],
      ['guide5Touch', 'guide5Mouse'],
      ['tutRetryTouch', 'tutRetryMouse'],
    ];
    for (const [touch, mouse] of pairs) {
      if (key === touch || key === mouse) return m ? mouse : touch;
    }
    return key;
  }
}
