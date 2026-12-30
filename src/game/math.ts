export const DEG = Math.PI / 180;

export const clamp = (n: number, min = 0, max = 1): number =>
  n < min ? min : n > max ? max : n;

export const lerp = (a: number, b: number, t: number): number =>
  a + (b - a) * t;

export const smoothstep = (e0: number, e1: number, x: number): number => {
  const t = clamp((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

export const damp = (a: number, b: number, lambda: number, dt: number): number =>
  a + (b - a) * (1 - Math.exp(-lambda * dt));

export const rand = (a = 1, b?: number): number =>
  b === undefined ? Math.random() * a : a + Math.random() * (b - a);

export const pick = <T,>(arr: readonly T[]): T =>
  arr[Math.floor(Math.random() * arr.length)];

export const easeOutBack = (x: number, s = 1.7): number => {
  const t = clamp(x) - 1;
  return t * t * ((s + 1) * t + s) + 1;
};

export class Spring {
  x: number;
  v = 0;
  t: number;
  k: number;
  z: number;

  constructor(value = 0, stiffness = 160, damping = 0.8) {
    this.x = value;
    this.t = value;
    this.k = stiffness;
    this.z = damping;
  }

  set(value: number): this {
    this.x = this.t = value;
    this.v = 0;
    return this;
  }

  to(target: number, stiffness?: number, damping?: number): this {
    this.t = target;
    if (stiffness !== undefined) this.k = stiffness;
    if (damping !== undefined) this.z = damping;
    return this;
  }

  step(dt: number): number {
    const steps = Math.max(1, Math.ceil(dt / 0.004));
    const h = dt / steps;
    const c = 2 * this.z * Math.sqrt(this.k);
    for (let i = 0; i < steps; i++) {
      this.v += ((this.t - this.x) * this.k - this.v * c) * h;
      this.x += this.v * h;
    }
    return this.x;
  }
}

const NOISE_TABLE = new Float32Array(512);
{
  let seed = 1337;
  for (let i = 0; i < 512; i++) {
    seed = (seed * 16807) % 2147483647;
    NOISE_TABLE[i] = (seed / 2147483647) * 2 - 1;
  }
}

export const noise1D = (x: number, seed = 0): number => {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  const off = seed * 37;
  return lerp(
    NOISE_TABLE[(i + off) & 511],
    NOISE_TABLE[(i + 1 + off) & 511],
    u,
  );
};
