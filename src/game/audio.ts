import { rand } from './math';

interface NoiseOpts {
  type?: BiquadFilterType;
  f0?: number;
  f1?: number;
  q?: number;
  g?: number;
  a?: number;
  buf?: AudioBuffer | null;
  off?: number;
}

interface OscOpts {
  f0?: number;
  f1?: number;
  g?: number;
  type?: OscillatorType;
  a?: number;
}

interface HissHandle {
  g: GainNode;
  s: AudioBufferSourceNode;
  k: AudioBufferSourceNode;
  f: BiquadFilterNode;
}

export class Sfx {
  ctx: AudioContext | null = null;
  out: GainNode | null = null;
  nb: AudioBuffer | null = null;
  gb: AudioBuffer | null = null;
  muted = false;
  hiss: HissHandle | null = null;

  private safe(fn: () => void): void {
    try {
      fn();
    } catch {
      // Ignore audio errors on restricted devices
    }
  }

  unlock(): void {
    try {
      if (!this.ctx) {
        const AC =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (!AC) return;
        const ctx = (this.ctx = new AC({ latencyHint: 'interactive' }));
        this.out = ctx.createGain();
        this.out.gain.setValueAtTime(this.muted ? 0 : 0.9, 0);

        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -12;
        comp.knee.value = 8;
        comp.ratio.value = 6;
        comp.attack.value = 0.002;
        comp.release.value = 0.12;

        const master = ctx.createGain();
        master.gain.value = 0.74;
        this.out.connect(comp);
        comp.connect(master);
        master.connect(ctx.destination);

        const len = ctx.sampleRate * 2;
        const nb = (this.nb = ctx.createBuffer(1, len, ctx.sampleRate));
        const nd = nb.getChannelData(0);
        let seed = 22222;
        for (let i = 0; i < len; i++) {
          seed = (seed * 16807) % 2147483647;
          nd[i] = (seed / 2147483647) * 2 - 1;
        }

        const gb = (this.gb = ctx.createBuffer(1, len, ctx.sampleRate));
        const gd = gb.getChannelData(0);
        let grain = 0;
        for (let i = 0; i < len; i++) {
          seed = (seed * 16807) % 2147483647;
          const r = seed / 2147483647;
          if (r > 0.9982) grain = 0.35 + (r - 0.9982) * 360;
          grain *= 0.982;
          seed = (seed * 16807) % 2147483647;
          gd[i] = grain * ((seed / 2147483647) * 2 - 1);
        }
      }
      if (this.ctx.state !== 'running') {
        this.ctx.resume().catch(() => {});
      }
    } catch {
      this.ctx = null;
    }
  }

  sleep(): void {
    this.stopHiss(0.02);
    try {
      this.ctx?.suspend().catch(() => {});
    } catch {
      // ignore
    }
  }

  mute(muted: boolean): void {
    this.muted = muted;
    if (this.ctx && this.out) {
      this.out.gain.setTargetAtTime(muted ? 0 : 0.9, this.ctx.currentTime, 0.015);
    }
  }

  private get t(): number {
    return (this.ctx?.currentTime ?? 0) + 0.002;
  }

  private n(
    time: number,
    dur: number,
    {
      type = 'bandpass',
      f0 = 2000,
      f1 = f0,
      q = 1,
      g = 0.3,
      a = 0.002,
      buf = this.nb,
      off = 0,
    }: NoiseOpts = {},
  ): void {
    const ctx = this.ctx;
    if (!ctx || !this.out || !buf) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(f0, time);
    filter.frequency.exponentialRampToValueAtTime(Math.max(20, f1), time + dur);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(1e-4, time);
    gain.gain.exponentialRampToValueAtTime(Math.max(1e-4, g), time + a);
    gain.gain.exponentialRampToValueAtTime(1e-4, time + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.out);
    src.start(time, off);
    src.stop(time + dur + 0.02);
  }

  private o(
    time: number,
    dur: number,
    { f0 = 200, f1 = f0, g = 0.3, type = 'sine', a = 0.001 }: OscOpts = {},
  ): void {
    const ctx = this.ctx;
    if (!ctx || !this.out) return;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, time);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), time + dur);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(1e-4, time);
    gain.gain.exponentialRampToValueAtTime(Math.max(1e-4, g), time + a);
    gain.gain.exponentialRampToValueAtTime(1e-4, time + dur);

    osc.connect(gain);
    gain.connect(this.out);
    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  private metal(time: number, freq: number, gain: number, dur: number): void {
    [1, 2.76, 5.4, 8.93].forEach((ratio, idx) =>
      this.o(time, dur / (1 + idx * 0.6), {
        f0: freq * ratio,
        g: gain / (1 + idx * 0.9),
      }),
    );
  }

  strike(scale = 1): void {
    this.safe(() => {
      if (!this.ctx) return;
      const t = this.t;
      for (let i = 0; i < 6; i++) {
        this.n(t + i * 0.011, 0.022, {
          f0: 2600 + i * 520,
          q: 1.1,
          g: 1.5 * scale * (1 - i * 0.07),
          off: i * 0.13,
        });
      }
      this.n(t + 0.05, 0.09, {
        type: 'highpass',
        f0: 5200,
        f1: 7600,
        q: 0.6,
        g: 0.42 * scale,
      });
      this.metal(t, 1240, 0.09 * scale, 0.05);
    });
  }

  flame(): void {
    this.safe(() => {
      if (!this.ctx) return;
      this.n(this.t, 0.22, {
        type: 'lowpass',
        f0: 380,
        f1: 900,
        q: 0.8,
        g: 0.7,
        a: 0.03,
      });
    });
  }

  lid(open: boolean): void {
    this.safe(() => {
      if (!this.ctx) return;
      const t = this.t;
      this.metal(t, open ? 1830 : 1320, open ? 0.16 : 0.22, open ? 0.13 : 0.08);
      this.n(t, 0.03, { f0: open ? 4200 : 2300, q: 1, g: 0.6 });
    });
  }

  creak(): void {
    this.safe(() => {
      if (!this.ctx) return;
      const t = this.t;
      this.n(t, 0.12, { f0: 1500, f1: 3400, q: 5, g: 0.6, a: 0.03 });
      this.metal(t + 0.1, 2350, 0.05, 0.08);
    });
  }

  ignite(): void {
    this.safe(() => {
      const ctx = this.ctx;
      if (!ctx || !this.out || !this.nb || !this.gb) return;
      const t = this.t;
      this.n(t, 0.09, {
        type: 'highpass',
        f0: 1800,
        f1: 5200,
        q: 0.5,
        g: 0.75,
      });
      this.o(t, 0.07, { f0: 420, f1: 130, g: 0.32 });
      this.stopHiss(0.01);

      const g = ctx.createGain();
      g.gain.setValueAtTime(1e-4, t);
      g.gain.exponentialRampToValueAtTime(0.13, t + 0.02);

      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.Q.value = 0.55;
      f.frequency.setValueAtTime(3600, t);

      const s = ctx.createBufferSource();
      s.buffer = this.nb;
      s.loop = true;
      s.connect(f);
      f.connect(g);

      const k = ctx.createBufferSource();
      k.buffer = this.gb;
      k.loop = true;
      const kg = ctx.createGain();
      kg.gain.value = 1.5;
      k.connect(kg);
      kg.connect(g);

      g.connect(this.out);
      s.start(t);
      k.start(t);
      this.hiss = { g, s, k, f };
    });
  }

  race(dur: number): void {
    this.safe(() => {
      if (!this.hiss || !this.ctx) return;
      const t = this.t;
      this.hiss.f.frequency.exponentialRampToValueAtTime(7200, t + dur);
      this.hiss.g.gain.exponentialRampToValueAtTime(0.25, t + dur);
    });
  }

  stopHiss(fade = 0.12): void {
    const h = this.hiss;
    if (!h || !this.ctx) return;
    this.hiss = null;
    const t = this.t;
    try {
      h.g.gain.cancelScheduledValues(t);
      h.g.gain.setTargetAtTime(1e-4, t, fade / 3);
      h.s.stop(t + fade * 2.5 + 0.03);
      h.k.stop(t + fade * 2.5 + 0.03);
    } catch {
      // ignore
    }
  }

  swish(): void {
    this.safe(() => {
      if (!this.ctx) return;
      const t = this.t;
      this.n(t, 0.09, { f0: 1500, f1: 5600, q: 1.3, g: 0.6, a: 0.03 });
      this.metal(t + 0.05, 2620, 0.07, 0.06);
    });
  }

  snip(wet = true): void {
    this.safe(() => {
      if (!this.ctx) return;
      const t = this.t;
      this.n(t, 0.045, { f0: 2400, f1: 7800, q: 1.6, g: 1.3, a: 0.004 });
      const snap = t + 0.036;
      this.n(snap, 0.03, { type: 'highpass', f0: 3000, q: 0.7, g: 1.3 });
      this.metal(snap, wet ? 1710 : 2140, wet ? 0.24 : 0.34, wet ? 0.13 : 0.4);
      this.o(snap, 0.07, { f0: 260, f1: 90, g: wet ? 0.95 : 0.35 });
      if (wet) {
        this.n(snap + 0.004, 0.06, {
          type: 'lowpass',
          f0: 1500,
          f1: 500,
          g: 0.4,
        });
      }
    });
  }

  fizz(): void {
    this.safe(() => {
      if (!this.ctx) return;
      this.n(this.t, 0.5, {
        type: 'highpass',
        f0: 6400,
        f1: 2400,
        q: 0.5,
        g: 0.3,
        a: 0.01,
      });
    });
  }

  sigh(): void {
    this.safe(() => {
      if (!this.ctx) return;
      this.n(this.t, 0.55, { f0: 1050, f1: 360, q: 1.2, g: 0.8, a: 0.12 });
    });
  }

  gulp(): void {
    this.safe(() => {
      if (!this.ctx) return;
      const t = this.t;
      this.o(t, 0.09, { f0: 240, f1: 420, g: 0.45, a: 0.012 });
      this.o(t + 0.1, 0.1, { f0: 330, f1: 150, g: 0.5, a: 0.012 });
    });
  }

  thud(scale = 1): void {
    this.safe(() => {
      if (!this.ctx) return;
      const t = this.t;
      this.o(t, 0.12, { f0: 150, f1: 58, g: 0.5 * scale });
      this.n(t, 0.05, { type: 'lowpass', f0: 900, f1: 300, g: 0.2 * scale });
    });
  }

  squeak(): void {
    this.safe(() => {
      if (!this.ctx) return;
      const t = this.t;
      this.o(t, 0.09, { f0: 780, f1: 1320, g: 0.13, a: 0.012 });
      this.o(t + 0.11, 0.12, { f0: 1240, f1: 700, g: 0.12, a: 0.012 });
    });
  }

  jab(): void {
    this.safe(() => {
      if (!this.ctx) return;
      const t = this.t;
      this.n(t, 0.06, {
        type: 'lowpass',
        f0: 900,
        f1: 260,
        g: 0.3,
        a: 0.004,
      });
      this.o(t, 0.06, { f0: 210, f1: 110, g: 0.12 });
    });
  }

  fwip(): void {
    this.safe(() => {
      if (!this.ctx) return;
      this.n(this.t, 0.1, { f0: 700, f1: 3000, q: 1.4, g: 0.35, a: 0.02 });
    });
  }

  patter(): void {
    this.safe(() => {
      if (!this.ctx) return;
      const t = this.t;
      for (let i = 0; i < 5; i++) {
        const at = t + i * 0.052;
        this.n(at, 0.03, {
          type: 'lowpass',
          f0: 1300 - (i % 2) * 400,
          f1: 420,
          g: 0.24,
          a: 0.002,
          off: i * 0.17,
        });
        this.o(at, 0.03, { f0: 230 - (i % 2) * 40, f1: 130, g: 0.07 });
      }
    });
  }

  party(scale = 1): void {
    this.safe(() => {
      if (!this.ctx) return;
      const t = this.t;
      for (const [off, mul] of [
        [0, 1],
        [0.085, 1.18],
      ] as const) {
        this.o(t + off, 0.09, {
          f0: 420 * mul,
          f1: 95,
          g: 0.42 * scale,
          type: 'triangle',
        });
        this.n(t + off, 0.035, {
          type: 'highpass',
          f0: 1500,
          f1: 3600,
          q: 0.6,
          g: 0.75 * scale,
        });
        this.n(t + off + 0.02, 0.55, {
          f0: 3800 * mul,
          f1: 1700,
          q: 0.5,
          g: 0.3 * scale,
          a: 0.02,
          off: off * 9,
        });
      }
      for (let i = 0; i < 26; i++) {
        this.n(t + 0.3 + rand(1.25), 0.02, {
          f0: rand(4200, 7600),
          q: 1.4,
          g: 0.06 * scale,
          off: rand(1.8),
        });
      }
      for (let i = 0; i < 6; i++) {
        let at = t + 0.22 + i * 0.045;
        const step = rand(0.125, 0.165);
        const freq = rand(950, 1750);
        for (let j = 0; j < 9 * scale; j++) {
          this.n(at, 0.028, {
            f0: freq * rand(0.92, 1.08),
            q: 1.5,
            g: (0.4 - j * 0.034) * rand(0.6, 1),
            a: 0.0015,
            off: rand(1.8),
          });
          at += step * rand(0.9, 1.12);
        }
      }
    });
  }

  pulse(): void {
    this.safe(() => {
      if (!this.ctx) return;
      const t = this.t;
      this.o(t, 0.13, { f0: 74, f1: 44, g: 0.5, a: 0.012 });
      this.o(t + 0.17, 0.12, { f0: 62, f1: 40, g: 0.34, a: 0.012 });
    });
  }

  crack(): void {
    this.safe(() => {
      if (!this.ctx) return;
      const t = this.t;
      this.n(t, 0.03, { f0: 1900, q: 1.2, g: 0.5 });
      this.n(t + 0.045, 0.05, { f0: 900, f1: 420, q: 1.6, g: 0.42 });
    });
  }

  sputter(): void {
    this.safe(() => {
      if (!this.ctx) return;
      const t = this.t;
      for (let i = 0; i < 4; i++) {
        this.n(t + i * 0.1, 0.05, {
          type: 'lowpass',
          f0: 900 - i * 160,
          f1: 260,
          g: 0.36 - i * 0.07,
          a: 0.004,
          off: i * 0.3,
        });
      }
    });
  }

  tick(): void {
    this.safe(() => {
      if (!this.ctx) return;
      this.n(this.t, 0.018, { f0: 2600, q: 2, g: 0.32 });
    });
  }

  boom(): void {
    this.safe(() => {
      if (!this.ctx) return;
      const t = this.t;
      this.o(t, 0.75, { f0: 128, f1: 31, g: 0.9, a: 0.004 });
      this.o(t, 0.22, { f0: 310, f1: 60, g: 0.4, type: 'triangle' });
      this.n(t, 0.09, { type: 'lowpass', f0: 6500, f1: 1200, g: 0.8 });
      this.n(t + 0.01, 1.25, {
        type: 'lowpass',
        f0: 1500,
        f1: 120,
        q: 0.6,
        g: 0.75,
        a: 0.02,
      });
      for (let i = 0; i < 7; i++) {
        this.n(t + 0.32 + i * 0.09 + (i % 3) * 0.03, 0.04, {
          f0: 700 + ((i * 577) % 900),
          q: 2,
          g: 0.3 * (1 - i / 9),
          off: i * 0.2,
        });
      }
    });
  }
}
