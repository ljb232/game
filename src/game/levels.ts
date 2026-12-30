import { clamp, rand } from './math';

export interface LevelConfig {
  bombs: 1 | 2 | 3;
  lighters: 1 | 2 | 3;
  fuse: number;
  floor?: number;
  spice?: number;
  guests?: number;
  swaps?: [number, number];
  chase?: number;
  decoy?: number;
  boss?: boolean;
}

export interface SwapPlan {
  a: number;
  b: number;
  lit: boolean;
  at: number;
  dur: number;
}

export const SWAP_CFG = {
  at: [0.15, 0.26] as const,
  min: 120,
  dur: 0.19,
  durMin: 190,
  durMax: 340,
};

export function planSwap({
  target,
  seats,
  burn,
  chance = 0,
  decoy = 0,
  sure = false,
}: {
  target: number;
  seats: number[];
  burn: number;
  chance?: number;
  decoy?: number;
  sure?: boolean;
}): SwapPlan | null {
  const r = Math.random();
  const seat = seats[target];
  const side = Math.random() < 0.5 ? -1 : 1;
  const frac = rand(SWAP_CFG.at[0], SWAP_CFG.at[1]);
  const indexOfSeat = (s: number) => seats.indexOf(s);
  let pair: [number, number] | null = null;

  if (sure || r < chance) {
    pair = [target, indexOfSeat(seat ? 0 : side)];
  } else if (r < chance + decoy && seat) {
    pair =
      side < 0
        ? [indexOfSeat(0), indexOfSeat(-seat)]
        : [indexOfSeat(-seat), indexOfSeat(0)];
  }

  if (!pair) return null;
  return {
    a: pair[0],
    b: pair[1],
    lit: pair[0] === target,
    at: Math.round(Math.max(SWAP_CFG.min, burn * (sure ? 0.24 : frac))),
    dur: Math.round(
      Math.min(SWAP_CFG.durMax, Math.max(SWAP_CFG.durMin, burn * SWAP_CFG.dur)),
    ),
  };
}

export const RULES = {
  levels: [
    null,
    { bombs: 1, lighters: 1, fuse: 1200, spice: 0 },
    { bombs: 1, lighters: 1, fuse: 900, spice: 0 },
    { bombs: 2, lighters: 1, fuse: 1400, spice: 0 },
    { bombs: 2, lighters: 1, fuse: 1200, spice: 0.1, guests: 1 },
    {
      bombs: 3,
      lighters: 1,
      fuse: 1800,
      spice: 0,
      swaps: [1, 1] as [number, number],
      chase: 0.6,
      decoy: 0,
    },
    {
      bombs: 3,
      lighters: 1,
      fuse: 1420,
      spice: 0.5,
      swaps: [1, 2] as [number, number],
      chase: 0.6,
      decoy: 0.12,
    },
    { bombs: 2, lighters: 2, fuse: 1250, spice: 0.1 },
    { bombs: 2, lighters: 2, fuse: 1110, spice: 0.8 },
    {
      bombs: 3,
      lighters: 2,
      fuse: 1380,
      spice: 0.45,
      swaps: [1, 1] as [number, number],
      chase: 0.62,
      decoy: 0.12,
    },
    {
      bombs: 3,
      lighters: 3,
      fuse: 1300,
      spice: 0.7,
      swaps: [1, 2] as [number, number],
      chase: 0.65,
      decoy: 0.12,
      boss: true,
    },
  ] as (LevelConfig | null)[],
  kinds: {
    rush: { bombs: 2, lighters: 1, fuse: 840, floor: 410, guests: 2 },
    trio: {
      bombs: 3,
      lighters: 1,
      fuse: 1180,
      floor: 820,
      swaps: [1, 2] as [number, number],
      chase: 0.62,
      decoy: 0.14,
    },
    twins: { bombs: 2, lighters: 2, fuse: 880, floor: 420, guests: 1 },
    crowd: {
      bombs: 3,
      lighters: 2,
      fuse: 1220,
      floor: 850,
      swaps: [1, 2] as [number, number],
      chase: 0.62,
      decoy: 0.14,
    },
    boss: {
      bombs: 3,
      lighters: 3,
      fuse: 1250,
      floor: 880,
      swaps: [1, 2] as [number, number],
      chase: 0.66,
      decoy: 0.14,
      boss: true,
    },
  } as Record<string, LevelConfig & { floor: number }>,
  keep: 0.965,
  need: (level: number) => (level < 5 ? 1 : level === 10 ? 3 : 2),
  lucky: 140,
  clean: { 1: 0.35, 2: 0.42, 3: 0.42 } as Record<number, number>,
  ease: 0.16,
  easeMax: 3,
};

export const HAND_LEVELS = RULES.levels.length - 1; // 10

export interface RoundSpec {
  level: number;
  kind: number | string;
  bombs: 1 | 2 | 3;
  lighters: 1 | 2 | 3;
  two: boolean;
  boss: boolean;
  burn: number;
  spice: number;
  fresh: boolean;
  first: boolean;
  gentle: boolean;
  guests: number;
  debut: boolean;
  quick: boolean;
  swaps: [number, number] | null;
  chase: number;
  decoy: number;
  sure: boolean;
}

export class LevelDirector {
  rng: () => number;
  level: number;
  cuts = 0;
  ease = 0;
  miss = 0;
  duels = 0;
  trios = 0;
  fresh = true;
  kinds: Record<number, string> = {};
  runs = 0;

  constructor(startLevel = 1, rng: () => number = Math.random) {
    this.rng = rng;
    this.level = startLevel;
  }

  reset(): void {
    this.level = 1;
    this.cuts = this.ease = this.miss = 0;
    this.fresh = true;
    this.kinds = {};
    this.runs++;
  }

  private kindFor(lv: number): string {
    if (this.kinds[lv]) return this.kinds[lv];
    const base = HAND_LEVELS + 1 + Math.floor((lv - HAND_LEVELS - 1) / 5) * 5;
    const bag = ['rush', 'trio', 'twins', 'crowd'];
    for (let i = 3; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [bag[i], bag[j]] = [bag[j], bag[i]];
    }
    [...bag, 'boss'].forEach((k, idx) => {
      this.kinds[base + idx] ||= k;
    });
    return this.kinds[lv];
  }

  at(lv = this.level): LevelConfig & { kind: number | string } {
    if (lv <= HAND_LEVELS) {
      return { kind: lv, ...(RULES.levels[lv] as LevelConfig) };
    }
    const kind = this.kindFor(lv);
    const cfg = RULES.kinds[kind];
    return {
      kind,
      ...cfg,
      fuse: Math.max(cfg.floor, cfg.fuse * RULES.keep ** (lv - HAND_LEVELS - 1)),
      spice: clamp(0.6 + (lv - HAND_LEVELS) * 0.04),
    };
  }

  burn(
    lv = this.level,
    ease = lv === this.level ? this.ease : 0,
  ): number {
    return Math.round((this.at(lv).fuse * (1 + RULES.ease * ease)) / 10) * 10;
  }

  get bombs(): 1 | 2 | 3 {
    return this.at().bombs;
  }

  get lighters(): 1 | 2 | 3 {
    return this.at().lighters;
  }

  get two(): boolean {
    return this.bombs > 1;
  }

  get need(): number {
    return RULES.need(this.level);
  }

  next(rng: () => number = this.rng): RoundSpec {
    const level = this.level;
    const spec = this.at();
    if (spec.bombs > 1) this.duels++;
    if (spec.bombs === 3) this.trios++;
    const debut = this.fresh && level === 4;
    const guests = spec.guests
      ? debut
        ? 1
        : rng() < 0.55
          ? spec.guests > 1 && rng() < 0.5
            ? 2
            : 1
          : 0
      : 0;

    return {
      level,
      kind: spec.kind,
      bombs: spec.bombs,
      lighters: spec.lighters,
      two: spec.bombs > 1,
      boss: !!spec.boss,
      burn: this.burn(),
      spice: spec.spice ?? 0,
      fresh: this.fresh,
      first:
        (spec.bombs === 2 && this.duels === 1) ||
        (spec.bombs === 3 && this.trios === 1),
      gentle: this.miss >= 2,
      guests,
      debut,
      quick: this.runs > 0,
      swaps: spec.swaps ?? null,
      chase: spec.chase ?? 0,
      decoy: spec.decoy ?? 0,
      sure: level === 5 && !this.cuts,
    };
  }

  settle(res: { win: boolean; early?: boolean }): {
    clear: boolean;
    level: number;
    from: number;
    need: number;
    boss: boolean;
    slower: boolean;
  } {
    const prevBurn = this.burn();
    const from = this.level;
    const need = this.need;
    this.fresh = false;
    let clear = false;

    if (res.win) {
      this.miss = 0;
      this.cuts++;
      clear = this.cuts >= need;
      this.ease = Math.max(0, this.ease - 1);
      if (clear) {
        this.level++;
        this.cuts = 0;
        this.fresh = true;
      }
    } else {
      this.miss++;
      if (!res.early || this.miss > 1) {
        this.ease = Math.min(RULES.easeMax, this.ease + 1);
      }
    }

    return {
      clear,
      level: this.level,
      from,
      need,
      boss: !!this.at(from).boss,
      slower: !res.win && this.burn() > prevBurn,
    };
  }
}

export const cutPoints = (streak: number): number =>
  100 + Math.min(100, 10 * Math.max(0, streak - 1));

export interface MissRecord {
  kind: string;
  ms: number | null;
  lit: number | null;
  ran: boolean;
}

export interface FinalSummary {
  score: number;
  reached: number;
  cuts: number;
  longest: number;
  fastest: number | null;
  bosses: number;
  misses: readonly MissRecord[];
}

export class ScoreTracker {
  score = 0;
  lives = 3;
  cuts = 0;
  streak = 0;
  longest = 0;
  reached = 1;
  bosses = 0;
  fastest: number | null = null;
  misses: MissRecord[] = [];
  final: FinalSummary | null = null;

  get over(): boolean {
    return this.lives <= 0;
  }

  win({
    react,
    valid = true,
    clear = 0,
    boss = false,
  }: {
    react: number;
    valid?: boolean;
    clear?: number;
    boss?: boolean;
  }): { cut: number; bonus: number; streak: number } | null {
    if (this.over) return null;
    this.cuts++;
    this.streak++;
    this.longest = Math.max(this.longest, this.streak);
    const cut = cutPoints(this.streak);
    const bonus = clear ? 50 * clear : 0;
    this.score += cut + bonus;
    if (valid && Number.isFinite(react)) {
      if (this.fastest === null || react < this.fastest) this.fastest = react;
    }
    if (clear) {
      this.reached = Math.max(this.reached, clear + 1);
      if (boss) this.bosses++;
    }
    return { cut, bonus, streak: this.streak };
  }

  lose(
    kind: string,
    ms: number | null = null,
    lit: number | null = null,
    ran = false,
  ): number {
    if (this.over) return this.lives;
    this.lives--;
    this.streak = 0;
    this.misses.push({ kind, ms, lit, ran });
    if (this.over) {
      this.final = Object.freeze({
        score: this.score,
        reached: this.reached,
        cuts: this.cuts,
        longest: this.longest,
        fastest: this.fastest === null ? null : Math.max(1, Math.round(this.fastest)),
        bosses: this.bosses,
        misses: Object.freeze(this.misses.map((m) => Object.freeze({ ...m }))),
      });
    }
    return this.lives;
  }
}

export function pickTale(summary: FinalSummary): {
  key: string;
  n?: number;
  l?: number;
} {
  const count = (kind: string) =>
    summary.misses.filter((m) => m.kind === kind).length;
  const last = summary.misses[summary.misses.length - 1] ?? {
    kind: '',
    ms: null,
    lit: null,
    ran: false,
  };
  const near =
    last.kind === 'late' && last.ms !== null && last.ms < 100
      ? Math.max(1, Math.round(last.ms))
      : 0;

  if (!summary.cuts) {
    if (count('early') === 3) return { key: 'zeroEarly' };
    if (count('wrong') === 3) return { key: 'zeroWrong' };
    if (count('none') + count('held') === 3) return { key: 'zeroStill' };
    return { key: 'zero' };
  }
  if (near) return { key: 'near', n: near, l: summary.reached };
  if (summary.bosses) return { key: 'boss', n: summary.cuts, l: summary.reached };
  if (count('wrong') === 3) return { key: 'wrong3' };
  if (count('early') === 3) return { key: 'early3' };
  if (summary.longest >= 10) return { key: 'chain', n: summary.longest };
  if (summary.reached === 10) return { key: 'atBoss', n: summary.cuts };
  if (last.kind === 'wrong')
    return { key: last.ran ? 'ran' : 'wrong', l: summary.reached };
  if (last.kind === 'early') return { key: 'early', l: summary.reached };
  if (last.kind === 'none' || last.kind === 'held')
    return { key: 'still', l: summary.reached };
  if (summary.fastest !== null && summary.fastest <= 230)
    return { key: 'quick', n: summary.fastest };
  if (summary.reached <= 2) return { key: 'rookie', n: summary.cuts };
  if (summary.reached <= 4) return { key: 'junior', n: summary.cuts };
  if (summary.reached <= 7) return { key: 'guard', n: summary.cuts };
  return { key: 'pro', n: summary.cuts };
}
