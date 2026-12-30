// Pooled HTMLAudioElement SFX player (zero Web Audio API, no el.preload assignment).
const DETAIL_BASE = 'detail/assets/sfx/';
const FEED_TAP_SRC = 'assets/sfx/tap.mp3';

function makePool(src, size = 2, volume = 1, loop = false) {
  const items = [];
  let idx = 0;
  function create() {
    const el = new Audio(src);
    el.loop = loop;
    el.volume = Math.max(0, Math.min(1, volume));
    return el;
  }
  return {
    play(rate = 1, volScale = 1) {
      try {
        while (items.length < size) items.push(create());
        const el = items[idx % items.length];
        idx += 1;
        el.currentTime = 0;
        el.volume = Math.max(0, Math.min(1, volume * volScale));
        if (typeof el.playbackRate === 'number' && Number.isFinite(rate)) {
          el.playbackRate = Math.max(0.5, Math.min(2, rate));
        }
        const p = el.play();
        if (p && typeof p.catch === 'function') p.catch(() => {});
        return el;
      } catch {
        return null;
      }
    },
    stop() {
      for (const el of items) {
        try {
          el.pause();
          el.currentTime = 0;
        } catch {
          // ignore
        }
      }
    },
    setVolume(v) {
      for (const el of items) {
        try {
          el.volume = Math.max(0, Math.min(1, v));
        } catch {
          // ignore
        }
      }
    },
  };
}

export class Sfx {
  constructor({ feedOnly = false } = {}) {
    this.muted = false;
    this.feedOnly = feedOnly;
    this.pools = new Map();
    this.hissEl = null;
    this.tapPool = makePool(FEED_TAP_SRC, 2, 0.72);
    if (!feedOnly) {
      const defs = [
        ['strike', 3, 0.85],
        ['flame', 2, 0.75],
        ['lid_open', 2, 0.78],
        ['lid_close', 2, 0.82],
        ['creak', 2, 0.72],
        ['ignite', 2, 0.92],
        ['hiss', 1, 0.65, true],
        ['swish', 2, 0.7],
        ['snip_wet', 2, 0.95],
        ['snip_dry', 2, 0.9],
        ['fizz', 2, 0.8],
        ['sigh', 2, 0.82],
        ['gulp', 2, 0.85],
        ['thud', 2, 0.88],
        ['squeak', 2, 0.7],
        ['jab', 2, 0.72],
        ['fwip', 2, 0.72],
        ['patter', 2, 0.68],
        ['party', 2, 0.9],
        ['pulse', 2, 0.72],
        ['crack', 2, 0.92],
        ['sputter', 2, 0.8],
        ['tick', 3, 0.75],
        ['boom', 2, 1.0],
      ];
      for (const [name, count, vol, loop] of defs) {
        this.pools.set(name, makePool(`${DETAIL_BASE}${name}.mp3`, count, vol, Boolean(loop)));
      }
    }
  }

  _play(name, rate = 1, vol = 1) {
    if (this.muted) return null;
    if (this.feedOnly) return this.tapPool.play(rate, vol);
    const pool = this.pools.get(name);
    return pool ? pool.play(rate, vol) : null;
  }

  unlock() {}

  sleep() {
    this.stopHiss(0.02);
  }

  mute(muted) {
    this.muted = Boolean(muted);
    if (this.muted) {
      this.stopHiss(0.01);
      this.tapPool.stop();
      for (const p of this.pools.values()) p.stop();
    }
  }

  strike(scale = 1) {
    this._play('strike', 0.96 + Math.random() * 0.1, scale);
  }

  flame() {
    this._play('flame', 0.96 + Math.random() * 0.08, 1);
  }

  lid(open) {
    this._play(open ? 'lid_open' : 'lid_close', 0.96 + Math.random() * 0.08, 1);
  }

  creak() {
    this._play('creak', 1, 1);
  }

  ignite() {
    this._play('ignite', 1, 1);
  }

  race(dur = 1) {
    if (this.muted || this.feedOnly) return;
    const rate = Math.max(0.75, Math.min(1.5, 1.18 - dur * 0.18));
    this.hissEl = this._play('hiss', rate, 0.85);
  }

  stopHiss() {
    const p = this.pools.get('hiss');
    if (p) p.stop();
    this.hissEl = null;
  }

  swish() {
    this._play('swish', 0.94 + Math.random() * 0.14, 1);
  }

  snip(wet = true) {
    this._play(wet ? 'snip_wet' : 'snip_dry', 1, 1);
  }

  fizz() {
    this._play('fizz', 1, 1);
  }

  sigh() {
    this._play('sigh', 1, 1);
  }

  gulp() {
    this._play('gulp', 1, 1);
  }

  thud(scale = 1) {
    this._play('thud', 0.95 + Math.random() * 0.1, Math.min(1, scale));
  }

  squeak() {
    this._play('squeak', 0.95 + Math.random() * 0.15, 1);
  }

  jab() {
    this._play('jab', 1, 1);
  }

  fwip() {
    this._play('fwip', 0.95 + Math.random() * 0.15, 1);
  }

  patter() {
    this._play('patter', 0.95 + Math.random() * 0.12, 1);
  }

  party(scale = 1) {
    this._play('party', 1, Math.min(1, scale));
  }

  pulse() {
    this._play('pulse', 1, 1);
  }

  crack() {
    this._play('crack', 1, 1);
  }

  sputter() {
    this._play('sputter', 1, 1);
  }

  tick() {
    if (this.feedOnly) {
      this._play('tap', 1, 1);
      return;
    }
    this._play('tick', 1, 1);
  }

  boom() {
    this._play('boom', 1, 1);
  }

  dispose() {
    this.stopHiss();
    this.tapPool.stop();
    for (const p of this.pools.values()) p.stop();
    this.pools.clear();
  }
}
