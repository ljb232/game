// src/game/math.ts
var DEG = Math.PI / 180;
var clamp = (n, min = 0, max = 1) => n < min ? min : n > max ? max : n;
var lerp = (a, b, t) => a + (b - a) * t;
var smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};
var damp = (a, b, lambda, dt) => a + (b - a) * (1 - Math.exp(-lambda * dt));
var rand = (a = 1, b) => b === void 0 ? Math.random() * a : a + Math.random() * (b - a);
var pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
var easeOutBack = (x, s = 1.7) => {
  const t = clamp(x) - 1;
  return t * t * ((s + 1) * t + s) + 1;
};
var Spring = class {
  constructor(value = 0, stiffness = 160, damping = 0.8) {
    this.v = 0;
    this.x = value;
    this.t = value;
    this.k = stiffness;
    this.z = damping;
  }
  set(value) {
    this.x = this.t = value;
    this.v = 0;
    return this;
  }
  to(target, stiffness, damping) {
    this.t = target;
    if (stiffness !== void 0) this.k = stiffness;
    if (damping !== void 0) this.z = damping;
    return this;
  }
  step(dt) {
    const steps = Math.max(1, Math.ceil(dt / 4e-3));
    const h = dt / steps;
    const c = 2 * this.z * Math.sqrt(this.k);
    for (let i = 0; i < steps; i++) {
      this.v += ((this.t - this.x) * this.k - this.v * c) * h;
      this.x += this.v * h;
    }
    return this.x;
  }
};
var NOISE_TABLE = new Float32Array(512);
{
  let seed = 1337;
  for (let i = 0; i < 512; i++) {
    seed = seed * 16807 % 2147483647;
    NOISE_TABLE[i] = seed / 2147483647 * 2 - 1;
  }
}
var noise1D = (x, seed = 0) => {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  const off = seed * 37;
  return lerp(
    NOISE_TABLE[i + off & 511],
    NOISE_TABLE[i + 1 + off & 511],
    u
  );
};

// src/game/geometry.ts
import * as THREE from "three";
var TIP_Y = 2.72;
var ROOT_Y = -1.98;
var CUT_Y = -1.02;
var FLOOR_Y = -4.12;
var BOMB_R = 1.03;
var DUO = {
  bomb: 1.05,
  lean: 13 * DEG,
  neck: 0.81,
  cut: 0.7,
  tip: 0.86
};
var TRIO = {
  bomb: 1.55,
  lean: 4 * DEG,
  cut: 1.42,
  tip: 1.5,
  drop: 0.44,
  friend: 0.8,
  coward: 0.73
};
var LANE_LAYOUT = [
  null,
  { cut: 0, tip: 0, drop: 0 },
  { cut: DUO.cut, tip: DUO.tip, drop: 0 },
  { cut: TRIO.cut, tip: TRIO.tip, drop: TRIO.drop }
];
var VIEW_H = [10, 10.7, 10.9];
var VIEW_W = [4.66, 5.12, 5.42];
var FOV = 25;
var POSTER_BAND = { y: -3.22, h: 2.5, w: 5.3 };
var GLSL_NOISE = `float h31(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}float vn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}float fbm(vec3 p){return vn(p)*.55+vn(p*2.03+7.1)*.28+vn(p*4.1+3.7)*.17;}`;
var v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
var makeMesh = (geo, mat, pos, castShadow = true) => {
  const m = new THREE.Mesh(geo, mat);
  if (pos) m.position.set(pos[0], pos[1], pos[2]);
  m.castShadow = castShadow;
  m.receiveShadow = true;
  return m;
};
var sootEntries = [];
var currentSootWho = "tools";
var SOOT_COLOR = new THREE.Color("#1b1718");
var setSootOwner = (who) => {
  currentSootWho = who;
};
var registerSoot = (mat) => {
  sootEntries.push({
    who: currentSootWho,
    m: mat,
    c: mat.color.clone(),
    r: mat.roughness,
    cc: mat.clearcoat || 0
  });
  return mat;
};
var setSoot = (amount, who) => {
  for (const e of sootEntries) {
    if (e.who === who) {
      e.m.color.copy(e.c).lerp(SOOT_COLOR, amount * 0.86);
      e.m.roughness = lerp(e.r, 0.95, amount);
      if (e.cc) e.m.clearcoat = e.cc * (1 - amount);
    }
  }
};
function loft(rings, { capA = true, capB = true, loop = false } = {}) {
  const sides = rings[0].length;
  const pos = [];
  const uv = [];
  const idx = [];
  rings.forEach((ringPts, rIdx) => {
    for (let s = 0; s <= sides; s++) {
      const p = ringPts[s % sides];
      pos.push(p[0], p[1], p[2]);
      uv.push(s / sides, rIdx / (rings.length - 1));
    }
  });
  const stride = sides + 1;
  const rows = rings.length;
  for (let r = 0; r < rows - (loop ? 0 : 1); r++) {
    for (let s = 0; s < sides; s++) {
      const a = r * stride + s;
      const b = (r + 1) % rows * stride + s;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const addCap = (ringPts, flip) => {
    const center = [0, 0, 0];
    ringPts.forEach((p) => {
      center[0] += p[0] / sides;
      center[1] += p[1] / sides;
      center[2] += p[2] / sides;
    });
    const base = pos.length / 3;
    pos.push(center[0], center[1], center[2]);
    uv.push(0.5, 0.5);
    ringPts.forEach((p) => {
      pos.push(p[0], p[1], p[2]);
      uv.push(0.5, 0.5);
    });
    for (let s = 0; s < sides; s++) {
      const i1 = base + 1 + s;
      const i2 = base + 1 + (s + 1) % sides;
      if (flip) idx.push(base, i2, i1);
      else idx.push(base, i1, i2);
    }
  };
  if (!loop && capA) addCap(rings[0], true);
  if (!loop && capB) addCap(rings[rows - 1], false);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const nor = geo.attributes.normal;
  for (let r = 0; r < rows; r++) {
    const i0 = r * stride;
    const i1 = i0 + sides;
    const n = new THREE.Vector3(
      nor.getX(i0) + nor.getX(i1),
      nor.getY(i0) + nor.getY(i1),
      nor.getZ(i0) + nor.getZ(i1)
    ).normalize();
    nor.setXYZ(i0, n.x, n.y, n.z);
    nor.setXYZ(i1, n.x, n.y, n.z);
  }
  return geo;
}
function superellipseRing(y, w, d, n = 4, seg = 56, cx = 0, cz = 0) {
  const pts = [];
  const exp = 2 / n;
  for (let i = 0; i < seg; i++) {
    const a = -(i / seg) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    pts.push([
      cx + Math.sign(ca) * Math.pow(Math.abs(ca), exp) * w * 0.5,
      y,
      cz + Math.sign(sa) * Math.pow(Math.abs(sa), exp) * d * 0.5
    ]);
  }
  return pts;
}
function roundedBox(y0, y1, w, d, {
  r = 0.05,
  r2,
  n = 4,
  seg = 56,
  steps = 6,
  open = false,
  bulge = 0
} = {}) {
  const topR = r2 ?? r;
  const rings = [];
  for (let i = 0; i <= steps; i++) {
    const a = i / steps * Math.PI * 0.5;
    const shrink = 1 - Math.sin(a);
    rings.push(
      superellipseRing(
        y0 + r * (1 - Math.cos(a)),
        w - 2 * r * shrink,
        d - 2 * r * shrink,
        n,
        seg
      )
    );
  }
  if (bulge) {
    for (let i = 1; i < 10; i++) {
      const t = i / 10;
      const b = Math.sin(t * Math.PI) * bulge;
      rings.push(
        superellipseRing(lerp(y0 + r, y1 - topR, t), w + b, d + b, n, seg)
      );
    }
  }
  for (let i = 0; i <= steps; i++) {
    const a = i / steps * Math.PI * 0.5;
    const shrink = 1 - Math.cos(a);
    rings.push(
      superellipseRing(
        y1 - topR * (1 - Math.sin(a)),
        w - 2 * topR * shrink,
        d - 2 * topR * shrink,
        n,
        seg
      )
    );
  }
  return loft(rings, { capB: !open });
}
function tubeAlong(pts, radius, { seg = 20, loop = false, flat = 1 } = {}) {
  const count = pts.length;
  const rings = [];
  for (let i = 0; i < count; i++) {
    const prev = pts[loop ? (i - 1 + count) % count : Math.max(0, i - 1)];
    const next = pts[loop ? (i + 1) % count : Math.min(count - 1, i + 1)];
    let dx = next[0] - prev[0];
    let dy = next[1] - prev[1];
    const len = Math.hypot(dx, dy) || 1;
    dx /= len;
    dy /= len;
    const nx = -dy;
    const ny = dx;
    const rad = Array.isArray(radius) ? radius[i] : radius;
    const ringPts = [];
    for (let s = 0; s < seg; s++) {
      const a = s / seg * Math.PI * 2;
      const cx = Math.cos(a) * rad;
      const cz = Math.sin(a) * rad * flat;
      ringPts.push([
        pts[i][0] + nx * cx,
        pts[i][1] + ny * cx,
        (pts[i][2] || 0) + cz
      ]);
    }
    rings.push(ringPts);
  }
  return loft(rings, { loop });
}
function bladeStrip(profiles, twist = 0) {
  const sides = profiles[0].length;
  const rows = profiles.length;
  const pos = [];
  const uv = [];
  const idx = [];
  for (let s = 0; s < sides; s++) {
    const base = pos.length / 3;
    for (let r = 0; r < rows; r++) {
      const p0 = profiles[r][s];
      const p1 = profiles[r][(s + 1) % sides];
      pos.push(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2]);
      uv.push(r / rows, 0, r / rows, 1);
      if (r < rows - 1) {
        const i = base + r * 2;
        idx.push(i, i + 2, i + 1, i + 1, i + 2, i + 3);
      }
    }
  }
  for (const r of [0, rows - 1]) {
    const ringPts = profiles[r];
    const center = [0, 0, 0];
    ringPts.forEach((p) => {
      center[0] += p[0] / sides;
      center[1] += p[1] / sides;
      center[2] += p[2] / sides;
    });
    const base = pos.length / 3;
    pos.push(center[0], center[1], center[2]);
    uv.push(0.5, 0.5);
    ringPts.forEach((p) => {
      pos.push(p[0], p[1], p[2]);
      uv.push(0.5, 0.5);
    });
    for (let s = 0; s < sides; s++) {
      const i1 = base + 1 + s;
      const i2 = base + 1 + (s + 1) % sides;
      if (r === 0) idx.push(base, i2, i1);
      else idx.push(base, i1, i2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  if (twist) {
    const nor = geo.attributes.normal;
    const v = new THREE.Vector3();
    for (let i = 0; i < sides * 2; i++) {
      v.fromBufferAttribute(nor, i);
      v.y += i % 2 ? twist : -twist * 0.55;
      v.x += ((i >> 1) / sides - 0.5) * 0.35;
      v.normalize();
      nor.setXYZ(i, v.x, v.y, v.z);
    }
  }
  return geo;
}
function canvasTex(w, h, draw, { srgb = true, repeat = false } = {}) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}
function makeQuadGeo() {
  const g = new THREE.BufferGeometry();
  g.setAttribute(
    "position",
    new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)
  );
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}
function makeInstAttr(geo, name, arr, itemSize) {
  const attr = new THREE.InstancedBufferAttribute(arr, itemSize).setUsage(
    THREE.DynamicDrawUsage
  );
  geo.setAttribute(name, attr);
  return attr;
}

// src/game/levels.ts
var SWAP_CFG = {
  at: [0.15, 0.26],
  min: 120,
  dur: 0.19,
  durMin: 190,
  durMax: 340
};
function planSwap({
  target,
  seats,
  burn,
  chance = 0,
  decoy = 0,
  sure = false
}) {
  const r = Math.random();
  const seat = seats[target];
  const side = Math.random() < 0.5 ? -1 : 1;
  const frac = rand(SWAP_CFG.at[0], SWAP_CFG.at[1]);
  const indexOfSeat = (s) => seats.indexOf(s);
  let pair = null;
  if (sure || r < chance) {
    pair = [target, indexOfSeat(seat ? 0 : side)];
  } else if (r < chance + decoy && seat) {
    pair = side < 0 ? [indexOfSeat(0), indexOfSeat(-seat)] : [indexOfSeat(-seat), indexOfSeat(0)];
  }
  if (!pair) return null;
  return {
    a: pair[0],
    b: pair[1],
    lit: pair[0] === target,
    at: Math.round(Math.max(SWAP_CFG.min, burn * (sure ? 0.24 : frac))),
    dur: Math.round(
      Math.min(SWAP_CFG.durMax, Math.max(SWAP_CFG.durMin, burn * SWAP_CFG.dur))
    )
  };
}
var RULES = {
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
      swaps: [1, 1],
      chase: 0.6,
      decoy: 0
    },
    {
      bombs: 3,
      lighters: 1,
      fuse: 1420,
      spice: 0.5,
      swaps: [1, 2],
      chase: 0.6,
      decoy: 0.12
    },
    { bombs: 2, lighters: 2, fuse: 1250, spice: 0.1 },
    { bombs: 2, lighters: 2, fuse: 1110, spice: 0.8 },
    {
      bombs: 3,
      lighters: 2,
      fuse: 1380,
      spice: 0.45,
      swaps: [1, 1],
      chase: 0.62,
      decoy: 0.12
    },
    {
      bombs: 3,
      lighters: 3,
      fuse: 1300,
      spice: 0.7,
      swaps: [1, 2],
      chase: 0.65,
      decoy: 0.12,
      boss: true
    }
  ],
  kinds: {
    rush: { bombs: 2, lighters: 1, fuse: 840, floor: 410, guests: 2 },
    trio: {
      bombs: 3,
      lighters: 1,
      fuse: 1180,
      floor: 820,
      swaps: [1, 2],
      chase: 0.62,
      decoy: 0.14
    },
    twins: { bombs: 2, lighters: 2, fuse: 880, floor: 420, guests: 1 },
    crowd: {
      bombs: 3,
      lighters: 2,
      fuse: 1220,
      floor: 850,
      swaps: [1, 2],
      chase: 0.62,
      decoy: 0.14
    },
    boss: {
      bombs: 3,
      lighters: 3,
      fuse: 1250,
      floor: 880,
      swaps: [1, 2],
      chase: 0.66,
      decoy: 0.14,
      boss: true
    }
  },
  keep: 0.965,
  need: (level) => level < 5 ? 1 : level === 10 ? 3 : 2,
  lucky: 140,
  clean: { 1: 0.35, 2: 0.42, 3: 0.42 },
  ease: 0.16,
  easeMax: 3
};
var HAND_LEVELS = RULES.levels.length - 1;
var LevelDirector = class {
  constructor(startLevel = 1, rng = Math.random) {
    this.cuts = 0;
    this.ease = 0;
    this.miss = 0;
    this.duels = 0;
    this.trios = 0;
    this.fresh = true;
    this.kinds = {};
    this.runs = 0;
    this.rng = rng;
    this.level = startLevel;
  }
  reset() {
    this.level = 1;
    this.cuts = this.ease = this.miss = 0;
    this.fresh = true;
    this.kinds = {};
    this.runs++;
  }
  kindFor(lv) {
    if (this.kinds[lv]) return this.kinds[lv];
    const base = HAND_LEVELS + 1 + Math.floor((lv - HAND_LEVELS - 1) / 5) * 5;
    const bag = ["rush", "trio", "twins", "crowd"];
    for (let i = 3; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [bag[i], bag[j]] = [bag[j], bag[i]];
    }
    [...bag, "boss"].forEach((k, idx) => {
      this.kinds[base + idx] ||= k;
    });
    return this.kinds[lv];
  }
  at(lv = this.level) {
    if (lv <= HAND_LEVELS) {
      return { kind: lv, ...RULES.levels[lv] };
    }
    const kind = this.kindFor(lv);
    const cfg = RULES.kinds[kind];
    return {
      kind,
      ...cfg,
      fuse: Math.max(cfg.floor, cfg.fuse * RULES.keep ** (lv - HAND_LEVELS - 1)),
      spice: clamp(0.6 + (lv - HAND_LEVELS) * 0.04)
    };
  }
  burn(lv = this.level, ease = lv === this.level ? this.ease : 0) {
    return Math.round(this.at(lv).fuse * (1 + RULES.ease * ease) / 10) * 10;
  }
  get bombs() {
    return this.at().bombs;
  }
  get lighters() {
    return this.at().lighters;
  }
  get two() {
    return this.bombs > 1;
  }
  get need() {
    return RULES.need(this.level);
  }
  next(rng = this.rng) {
    const level = this.level;
    const spec = this.at();
    if (spec.bombs > 1) this.duels++;
    if (spec.bombs === 3) this.trios++;
    const debut = this.fresh && level === 4;
    const guests = spec.guests ? debut ? 1 : rng() < 0.55 ? spec.guests > 1 && rng() < 0.5 ? 2 : 1 : 0 : 0;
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
      first: spec.bombs === 2 && this.duels === 1 || spec.bombs === 3 && this.trios === 1,
      gentle: this.miss >= 2,
      guests,
      debut,
      quick: this.runs > 0,
      swaps: spec.swaps ?? null,
      chase: spec.chase ?? 0,
      decoy: spec.decoy ?? 0,
      sure: level === 5 && !this.cuts
    };
  }
  settle(res) {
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
      slower: !res.win && this.burn() > prevBurn
    };
  }
};
var cutPoints = (streak) => 100 + Math.min(100, 10 * Math.max(0, streak - 1));
var ScoreTracker = class {
  constructor() {
    this.score = 0;
    this.lives = 3;
    this.cuts = 0;
    this.streak = 0;
    this.longest = 0;
    this.reached = 1;
    this.bosses = 0;
    this.fastest = null;
    this.misses = [];
    this.final = null;
  }
  get over() {
    return this.lives <= 0;
  }
  win({
    react,
    valid = true,
    clear = 0,
    boss = false
  }) {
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
  lose(kind, ms = null, lit = null, ran = false) {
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
        misses: Object.freeze(this.misses.map((m) => Object.freeze({ ...m })))
      });
    }
    return this.lives;
  }
};
function pickTale(summary) {
  const count = (kind) => summary.misses.filter((m) => m.kind === kind).length;
  const last = summary.misses[summary.misses.length - 1] ?? {
    kind: "",
    ms: null,
    lit: null,
    ran: false
  };
  const near = last.kind === "late" && last.ms !== null && last.ms < 100 ? Math.max(1, Math.round(last.ms)) : 0;
  if (!summary.cuts) {
    if (count("early") === 3) return { key: "zeroEarly" };
    if (count("wrong") === 3) return { key: "zeroWrong" };
    if (count("none") + count("held") === 3) return { key: "zeroStill" };
    return { key: "zero" };
  }
  if (near) return { key: "near", n: near, l: summary.reached };
  if (summary.bosses) return { key: "boss", n: summary.cuts, l: summary.reached };
  if (count("wrong") === 3) return { key: "wrong3" };
  if (count("early") === 3) return { key: "early3" };
  if (summary.longest >= 10) return { key: "chain", n: summary.longest };
  if (summary.reached === 10) return { key: "atBoss", n: summary.cuts };
  if (last.kind === "wrong")
    return { key: last.ran ? "ran" : "wrong", l: summary.reached };
  if (last.kind === "early") return { key: "early", l: summary.reached };
  if (last.kind === "none" || last.kind === "held")
    return { key: "still", l: summary.reached };
  if (summary.fastest !== null && summary.fastest <= 230)
    return { key: "quick", n: summary.fastest };
  if (summary.reached <= 2) return { key: "rookie", n: summary.cuts };
  if (summary.reached <= 4) return { key: "junior", n: summary.cuts };
  if (summary.reached <= 7) return { key: "guard", n: summary.cuts };
  return { key: "pro", n: summary.cuts };
}

// src/game/fuse.ts
import * as THREE2 from "three";
var NODES = 40;
var RINGS = 330;
var SIDES = 30;
var TILE_LEN = 0.42;
var FUSE_LEN = TIP_Y - ROOT_Y;
var SEG_LEN = FUSE_LEN / (NODES - 1);
var CUT_NODE = Math.round((CUT_Y - ROOT_Y) / SEG_LEN - 0.5);
var CUT_S = (CUT_NODE + 0.5) * SEG_LEN;
var CUT_RING = Math.floor(CUT_S / FUSE_LEN * (RINGS - 1));
var TWIST_RATE = Math.PI * 2 / 0.74;
var STRAND_R = 0.082;
var STRAND_OFF = 0.079;
var FUSE_PALETTES = {
  [-1]: ["#e8482f", "255,150,110", "110,10,10"],
  1: ["#2f62e8", "150,190,255", "8,16,96"],
  0: ["#c02fd6", "246,170,255", "78,4,96"]
};
var Fuse = class {
  constructor(scene, side = -1) {
    this.bx = new Float32Array(NODES);
    this.bz = new Float32Array(NODES);
    this.low = 1;
    this.k = 0;
    this.up = [0, 1, 0];
    this.lx = new Float32Array(CUT_NODE + 2);
    this.ly = new Float32Array(CUT_NODE + 2);
    this.lz = new Float32Array(CUT_NODE + 2);
    this.push = 1;
    this.away = 1;
    this.used = false;
    this.cut = false;
    this.ox = new Float32Array(NODES);
    this.p = new Float32Array(NODES * 3);
    this.q = new Float32Array(NODES * 3);
    this.root = new THREE2.Vector3(0, ROOT_Y, 0);
    this.rootTilt = 0;
    this.grow = 1;
    this.dodge = 0;
    this.lean = 0;
    this.tremble = 0;
    this.t = 0;
    this.acc = 0;
    this.wilt = 0;
    this.sag = 0;
    this.cx = new Float32Array(RINGS * 3);
    this.e1 = new Float32Array(RINGS * 3);
    this.e2 = new Float32Array(RINGS * 3);
    this.tn = new Float32Array(RINGS * 3);
    this.pr = [];
    this.HN = 420;
    this.hair = [];
    this.side = side;
    const pal = FUSE_PALETTES[side] ?? FUSE_PALETTES[-1];
    this.paint = pal[0];
    this.lit = pal[1];
    this.dark = pal[2];
    this.duo = new Spring(side === 1 ? 1 : 0, 90, 0.9);
    this.lock = new Spring(side ? 0 : 1, 120, 1);
    this.out = side;
    this.lane = {
      cut: side * TRIO.cut,
      tip: side * TRIO.tip,
      z: 0,
      cut2: side * TRIO.cut,
      tip2: side * TRIO.tip,
      z2: 0,
      y: ROOT_Y - TRIO.drop
    };
    for (let i = 0; i < NODES; i++) {
      const s = i * SEG_LEN;
      this.ox[i] = side * ((s < CUT_S ? lerp(DUO.neck, DUO.cut, Math.sin(s / CUT_S * (Math.PI / 2))) : lerp(DUO.cut, DUO.tip, smoothstep(CUT_S, FUSE_LEN, s))) - DUO.neck);
    }
    this.buildProfile();
    this.buildMesh(scene);
    this.reset();
  }
  buildProfile() {
    const sector = Math.PI * 2 / 3;
    const radAt = (psi) => {
      let a = (psi % sector + sector) % sector;
      if (a > sector / 2) a -= sector;
      return STRAND_OFF * Math.cos(a) + Math.sqrt(Math.max(1e-6, STRAND_R * STRAND_R - (STRAND_OFF * Math.sin(a)) ** 2));
    };
    for (let i = 0; i <= SIDES; i++) {
      const psi = i / SIDES * Math.PI * 2;
      const r = radAt(psi);
      const dr = (radAt(psi + 0.01) - radAt(psi - 0.01)) / 0.02;
      const n = [r, -dr, dr * TWIST_RATE * r];
      const len = Math.hypot(n[0], n[1], n[2]);
      this.pr.push({ psi, r, a: n[0] / len, b: n[1] / len, c: n[2] / len });
    }
  }
  buildMesh(scene) {
    const drawTex = (ctx, w, h, bump2) => {
      const cols = bump2 ? ["#8a8a8a", "#8a8a8a", "#8a8a8a"] : ["#f3e3c2", "#ead5ae", this.paint];
      for (let m = 0; m < 3; m++) {
        const x0 = m * w / 3;
        const bw = w / 3;
        ctx.save();
        ctx.beginPath();
        ctx.rect(x0, 0, bw, h);
        if (typeof ctx.clip === "function") ctx.clip();
        ctx.fillStyle = cols[m];
        ctx.fillRect(x0, 0, bw, h);
        for (let i = 0; i < 150; i++) {
          const y = i / 150 * h * 1.6 - h * 0.3 + rand(-3, 3);
          const a = Math.random();
          ctx.strokeStyle = bump2 ? i % 3 ? `rgba(255,255,255,${0.2 + a * 0.35})` : `rgba(0,0,0,${0.3 + a * 0.4})` : m === 2 ? i % 3 ? `rgba(${this.lit},${0.1 + a * 0.25})` : `rgba(${this.dark},${0.15 + a * 0.3})` : i % 3 ? `rgba(255,252,238,${0.15 + a * 0.4})` : `rgba(132,92,48,${0.1 + a * 0.26})`;
          ctx.lineWidth = rand(1, 3.6);
          for (const off of [-h, 0, h]) {
            ctx.beginPath();
            ctx.moveTo(x0 - 4, y + off + 34);
            ctx.quadraticCurveTo(x0 + bw / 2, y + off + rand(8, 18), x0 + bw + 4, y + off - 20);
            ctx.stroke();
          }
        }
        if (!bump2) {
          const g = ctx.createLinearGradient(x0, 0, x0 + bw, 0);
          g.addColorStop(0, "rgba(48,22,8,.72)");
          g.addColorStop(0.24, "rgba(48,22,8,0)");
          g.addColorStop(0.76, "rgba(48,22,8,0)");
          g.addColorStop(1, "rgba(48,22,8,.72)");
          ctx.fillStyle = g;
          ctx.fillRect(x0, 0, bw, h);
        }
        ctx.restore();
      }
    };
    const map = canvasTex(384, 256, (c, w, h) => drawTex(c, w, h, false), {
      repeat: true
    });
    const bump = canvasTex(384, 256, (c, w, h) => drawTex(c, w, h, true), {
      srgb: false,
      repeat: true
    });
    this.u = {
      uBurn: { value: 99 },
      uEmber: { value: 1 },
      uTime: { value: 0 },
      uPick: { value: 0 }
    };
    const mat = new THREE2.MeshStandardMaterial({
      map,
      bumpMap: bump,
      bumpScale: 1.6,
      roughness: 0.86
    });
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.u);
      shader.vertexShader = shader.vertexShader.replace(
        "#include <common>",
        `#include <common>
attribute float aS;varying float vS;varying float vPsi;`
      ).replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
vS=aS;vPsi=uv.x;`
      );
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <common>",
        `#include <common>
varying float vS;varying float vPsi;uniform float uBurn,uEmber,uTime,uPick;
${GLSL_NOISE}`
      ).replace(
        "#include <color_fragment>",
        `#include <color_fragment>
          vec3 rq=vec3(cos(vPsi*6.283)*1.6,sin(vPsi*6.283)*1.6,vS*9.);
          float rn=fbm(rq*1.7);
          float bd=vS-uBurn+(rn-.5)*.2;
          float burnt=smoothstep(-.015,.035,bd);
          diffuseColor.rgb*=mix(vec3(1.),vec3(.42,.2,.1),smoothstep(-.34,0.,bd));
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.018,.014,.014)+.05*rn*rn,burnt);`
      ).replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
          float crk=smoothstep(.42,.72,fbm(rq*3.1+vec3(0.,0.,uTime*1.3)));
          float em=burnt*exp(-max(bd,0.)*3.1);
          totalEmissiveRadiance+=uPick*(1.-burnt)*diffuseColor.rgb*(.07+.42*exp(-(vS-${CUT_S.toFixed(2)})*(vS-${CUT_S.toFixed(2)})*3.4));
          totalEmissiveRadiance+=uEmber*(vec3(5.,.8,.07)*em*(.05+1.25*crk)+vec3(9.,5.2,1.7)*exp(-abs(bd)*26.));`
      );
    };
    const verts = RINGS * (SIDES + 1);
    const geo = this.geo = new THREE2.BufferGeometry();
    this.pos = new Float32Array(verts * 3);
    this.nor = new Float32Array(verts * 3);
    const uv = new Float32Array(verts * 2);
    const aS = new Float32Array(verts);
    const idx = [];
    for (let r = 0; r < RINGS; r++) {
      for (let s = 0; s <= SIDES; s++) {
        const i = r * (SIDES + 1) + s;
        const dist = r / (RINGS - 1) * FUSE_LEN;
        uv[i * 2] = s / SIDES + 1 / 6;
        uv[i * 2 + 1] = dist / TILE_LEN;
        aS[i] = dist;
      }
    }
    for (let r = 0; r < RINGS - 1; r++) {
      for (let s = 0; s < SIDES; s++) {
        const a = r * (SIDES + 1) + s;
        const b = a + SIDES + 1;
        idx.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
    geo.setAttribute(
      "position",
      new THREE2.BufferAttribute(this.pos, 3).setUsage(THREE2.DynamicDrawUsage)
    );
    geo.setAttribute(
      "normal",
      new THREE2.BufferAttribute(this.nor, 3).setUsage(THREE2.DynamicDrawUsage)
    );
    geo.setAttribute("uv", new THREE2.BufferAttribute(uv, 2));
    geo.setAttribute("aS", new THREE2.BufferAttribute(aS, 1));
    geo.setIndex(idx);
    this.bridge = {
      at: CUT_RING * SIDES * 6,
      src: idx.slice(CUT_RING * SIDES * 6, (CUT_RING + 1) * SIDES * 6)
    };
    this.mesh = new THREE2.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.group = new THREE2.Group();
    this.group.add(this.mesh);
    scene.add(this.group);
    for (let i = 0; i < this.HN; i++) {
      this.hair.push({
        r: Math.floor(rand(2, RINGS - 3)),
        psi: rand(Math.PI * 2),
        o: rand(0.02, 0.06),
        s: rand(-0.06, 0.06),
        w: rand(-0.35, 0.35)
      });
    }
    this.hpos = new Float32Array(this.HN * 6);
    const hgeo = this.hgeo = new THREE2.BufferGeometry();
    hgeo.setAttribute(
      "position",
      new THREE2.BufferAttribute(this.hpos, 3).setUsage(THREE2.DynamicDrawUsage)
    );
    this.hairs = new THREE2.LineSegments(
      hgeo,
      new THREE2.LineBasicMaterial({
        color: "#fff0d2",
        transparent: true,
        opacity: 0.5
      })
    );
    this.hairs.frustumCulled = false;
    this.group.add(this.hairs);
    const makeTuft = (count, len, spread) => {
      const pos = [];
      const nor = [];
      const col = [];
      const tri = [];
      const c = new THREE2.Color();
      for (let i = 0; i < count; i++) {
        const ang = rand(Math.PI * 2);
        const r0 = Math.sqrt(Math.random()) * 0.12;
        const r1 = r0 + rand(0.2, 1) * spread;
        const h = len * rand(0.45, 1);
        const rad = rand(8e-3, 0.016);
        const twist = rand(-0.5, 0.5);
        const steps = [
          [0, r0],
          [0.5, lerp(r0, r1, 0.35)],
          [1, r1]
        ];
        c.set(i % 3 === 0 ? this.paint : Math.random() < 0.5 ? "#f8ead0" : "#e3cda4");
        const base = pos.length / 3;
        steps.forEach(([t, rr], stIdx) => {
          const a = ang + twist * t;
          const x = Math.cos(a) * rr;
          const z = Math.sin(a) * rr;
          const y = h * t - 0.02;
          const w = rad * (1 - t * 0.75);
          for (let k = 0; k < 3; k++) {
            const ka = k / 3 * 6.283;
            pos.push(x + Math.cos(ka) * w, y, z + Math.sin(ka) * w);
            nor.push(Math.cos(ka), 0.2, Math.sin(ka));
            col.push(c.r, c.g, c.b);
          }
          if (stIdx < 2) {
            for (let k = 0; k < 3; k++) {
              const a0 = base + stIdx * 3 + k;
              const a1 = base + stIdx * 3 + (k + 1) % 3;
              tri.push(a0, a0 + 3, a1, a1, a0 + 3, a1 + 3);
            }
          }
        });
      }
      const g = new THREE2.BufferGeometry();
      g.setAttribute("position", new THREE2.Float32BufferAttribute(pos, 3));
      g.setAttribute("normal", new THREE2.Float32BufferAttribute(nor, 3));
      g.setAttribute("color", new THREE2.Float32BufferAttribute(col, 3));
      g.setIndex(tri);
      const m = new THREE2.Mesh(
        g,
        new THREE2.MeshStandardMaterial({
          vertexColors: true,
          roughness: 0.9,
          side: THREE2.DoubleSide
        })
      );
      m.castShadow = true;
      this.group.add(m);
      return m;
    };
    this.tipTuft = makeTuft(80, 0.2, 0.05);
    this.lowTuft = makeTuft(110, 0.17, 0.16);
    this.upTuft = makeTuft(110, 0.17, 0.16);
  }
  restX(s) {
    return -(this.side || 0.6) * Math.sin(s * 1.15 + 0.4) * 0.05 * smoothstep(0, 1.2, s) + noise1D(this.t * 0.7 + s * 0.35 + this.side * 9, 7) * 0.035 * (s / FUSE_LEN);
  }
  reset() {
    this.cut = this.used = false;
    this.grow = 1;
    this.dodge = 0;
    this.lean = 0;
    this.wilt = 0;
    this.u.uBurn.value = 99;
    this.u.uEmber.value = 1;
    this.mesh.visible = this.hairs.visible = true;
    this.group.visible = true;
    this.tipTuft.visible = true;
    this.lowTuft.visible = this.upTuft.visible = false;
    this.setBridge(true);
    this.updateLock();
    for (let i = 0; i < NODES; i++) {
      const s = i * SEG_LEN;
      this.p[i * 3] = this.targetX(i, s);
      this.p[i * 3 + 1] = this.targetY(i, s);
      this.p[i * 3 + 2] = this.targetZ(i);
    }
    this.q.set(this.p);
    this.recordBase();
  }
  setBridge(connected) {
    const idx = this.geo.index;
    const arr = idx.array;
    for (let i = 0; i < this.bridge.src.length; i++) {
      arr[this.bridge.at + i] = connected ? this.bridge.src[i] : 0;
    }
    idx.needsUpdate = true;
  }
  sever(scale = 1, sideMul = 1, zKick = 4e-3, yMul = 1) {
    this.cut = this.used = true;
    this.setBridge(false);
    this.lowTuft.visible = this.upTuft.visible = true;
    for (let i = 0; i < NODES; i++) {
      const o = i * 3;
      if (i > CUT_NODE) {
        const a = (i - CUT_NODE) / (NODES - CUT_NODE);
        this.q[o] -= (0.0105 - 52e-4 * a) * scale * sideMul;
        this.q[o + 1] -= (0.0225 - 4e-3 * a) * scale * yMul;
        this.q[o + 2] -= zKick * scale;
      } else {
        const a = i / CUT_NODE;
        this.q[o] += 0.012 * a * scale * sideMul;
        this.q[o + 1] += 4e-3 * a * scale;
      }
    }
  }
  lay(cut, tip, z, cut2 = cut, tip2 = tip, z2 = z) {
    Object.assign(this.lane, { cut, tip, z, cut2, tip2, z2 });
    if (this.lock.x > 0.5 && !this.cut) this.shiftLane();
    else this.recordBase();
  }
  recordBase() {
    for (let i = 0; i < NODES; i++) {
      this.bx[i] = this.laneX(i);
      this.bz[i] = this.laneZ(i);
    }
  }
  topFrac(i) {
    return i <= CUT_NODE ? 0 : smoothstep(CUT_S, FUSE_LEN, i * SEG_LEN);
  }
  laneX(i) {
    const l = this.lane;
    const f = this.topFrac(i);
    return lerp(lerp(l.cut, l.tip, f), lerp(l.cut2, l.tip2, f), f);
  }
  laneZ(i) {
    return lerp(this.lane.z, this.lane.z2, this.topFrac(i));
  }
  shiftLane() {
    for (let i = 1; i < NODES; i++) {
      const o = i * 3;
      const nx = this.laneX(i);
      const nz = this.laneZ(i);
      const dx = nx - this.bx[i];
      const dz = nz - this.bz[i];
      this.bx[i] = nx;
      this.bz[i] = nz;
      if (dx || dz) {
        this.p[o] += dx;
        this.q[o] += dx;
        this.p[o + 2] += dz;
        this.q[o + 2] += dz;
      }
    }
  }
  updateLock() {
    const k = this.k = this.cut ? 0 : this.lock.x;
    if (k <= 1e-3) {
      this.low = 1;
      return;
    }
    const r = this.root;
    const g = this.grow;
    const by = lerp(r.y, this.lane.y, g);
    const tx = this.lane.cut + this.restX(CUT_S);
    const ty = by + CUT_S * g;
    const span = Math.hypot(tx - r.x, ty - r.y, this.lane.z - r.z) * 0.95;
    const up = this.up;
    let total = 0;
    for (let i = 0; i <= CUT_NODE + 1; i++) {
      const t = Math.min(1, i * SEG_LEN / CUT_S);
      const t2 = t * t;
      const t3 = t2 * t;
      const h00 = 2 * t3 - 3 * t2 + 1;
      const h10 = t3 - 2 * t2 + t;
      const h01 = 3 * t2 - 2 * t3;
      const h11 = t3 - t2;
      this.lx[i] = h00 * r.x + h10 * span * up[0] + h01 * tx;
      this.ly[i] = h00 * r.y + h10 * span * up[1] + h01 * ty + h11 * span;
      this.lz[i] = h00 * r.z + h10 * span * up[2] + h01 * this.lane.z;
      if (i) {
        total += Math.hypot(
          this.lx[i] - this.lx[i - 1],
          this.ly[i] - this.ly[i - 1],
          this.lz[i] - this.lz[i - 1]
        );
      }
    }
    this.low = lerp(1, total / (CUT_S * Math.max(g, 0.05)), k);
  }
  targetX(i, s) {
    const x = this.root.x + this.restX(s) + this.ox[i] * this.duo.x;
    return this.k <= 1e-3 ? x : lerp(x, i <= CUT_NODE ? this.lx[i] : this.laneX(i) + this.restX(s), this.k);
  }
  targetY(i, s) {
    const y = this.root.y + s * this.grow;
    return this.k <= 1e-3 ? y : lerp(
      y,
      i <= CUT_NODE ? this.ly[i] : lerp(this.root.y, this.lane.y, this.grow) + s * this.grow,
      this.k
    );
  }
  targetZ(i) {
    return this.k <= 1e-3 ? this.root.z : lerp(this.root.z, i <= CUT_NODE ? this.lz[i] : this.laneZ(i), this.k);
  }
  step(dt) {
    this.duo.step(dt);
    this.lock.step(dt);
    this.updateLock();
    this.t += dt;
    this.u.uTime.value = this.t;
    this.acc = Math.min(this.acc + dt, 0.05);
    const fixed = 1 / 240;
    while (this.acc >= fixed) {
      this.acc -= fixed;
      this.substep(fixed);
    }
  }
  substep(dt) {
    const { p, q, k } = this;
    const seg = SEG_LEN * this.grow;
    const lowSeg = seg * this.low;
    const burn = this.u.uBurn.value;
    const dt2 = dt * dt;
    for (let i = 1; i < NODES; i++) {
      const o = i * 3;
      const s = i * SEG_LEN;
      const free = this.cut && i > CUT_NODE;
      const damp2 = free ? 0.9985 : 0.968;
      const vx = (p[o] - q[o]) * damp2;
      const vy = (p[o + 1] - q[o + 1]) * damp2;
      const vz = (p[o + 2] - q[o + 2]) * damp2;
      let ax = 0;
      let ay = 0;
      let az = 0;
      if (free) {
        ay = -13;
        ax = noise1D(this.t * 3 + i * 0.2, 9) * 1.5;
      } else {
        const dd = (s - CUT_S) / 1.05;
        const dg = this.dodge * Math.exp(-dd * dd);
        const h = smoothstep(0.4, FUSE_LEN, s);
        const over = Math.max(0, s - burn);
        const stiff = lerp(520, 210, s / FUSE_LEN);
        ax = (this.targetX(i, s) + dg * 0.5 * this.push + (this.out || this.push * 0.5) * this.lean * h * h * 0.34 * this.away * (1 - k * 0.5) + this.rootTilt * s * (1 - k) - this.wilt * over * over * 0.05 + noise1D(this.t * 30 + i * 0.6 + this.side * 5, 11) * this.tremble * 0.03 * h - p[o]) * stiff;
        ay = ((this.cut ? this.root.y + s * this.grow * (1 - this.sag * 0.2) : this.targetY(i, s)) - over * over * 0.02 * this.wilt - p[o + 1]) * stiff;
        az = (this.targetZ(i) - dg * 0.62 - p[o + 2]) * stiff;
      }
      q[o] = p[o];
      q[o + 1] = p[o + 1];
      q[o + 2] = p[o + 2];
      p[o] += vx + ax * dt2;
      p[o + 1] += vy + ay * dt2;
      p[o + 2] += vz + az * dt2;
      if (free && p[o + 1] < FLOOR_Y + 0.15) {
        p[o + 1] = FLOOR_Y + 0.15;
        q[o] = lerp(q[o], p[o], 0.12);
        q[o + 1] = p[o + 1] + vy * 0.2;
      }
    }
    p[0] = this.root.x;
    p[1] = this.root.y;
    p[2] = this.root.z;
    for (let it = 0; it < 5; it++) {
      for (let i = 0; i < NODES - 1; i++) {
        if (this.cut && i === CUT_NODE) continue;
        this.constrain(
          i,
          i + 1,
          i < CUT_NODE ? this.cut ? seg * (1 - this.sag * 0.2) : lowSeg : seg,
          1
        );
      }
      for (let i = 0; i < NODES - 3; i++) {
        if (i <= CUT_NODE && i + 3 > CUT_NODE && (this.cut || k > 0.01) || k > 0.01 && i < CUT_NODE) {
          continue;
        }
        this.constrain(i, i + 3, seg * 3, this.cut && i > CUT_NODE ? 0.16 : 0.3);
      }
    }
  }
  constrain(a, b, rest, weight) {
    const p = this.p;
    const ia = a * 3;
    const ib = b * 3;
    let dx = p[ib] - p[ia];
    let dy = p[ib + 1] - p[ia + 1];
    let dz = p[ib + 2] - p[ia + 2];
    const len = Math.hypot(dx, dy, dz) || 1e-6;
    const diff = (len - rest) / len * weight;
    const wa = a === 0 ? 0 : 0.5;
    const wb = a === 0 ? 1 : 0.5;
    dx *= diff;
    dy *= diff;
    dz *= diff;
    p[ia] += dx * wa;
    p[ia + 1] += dy * wa;
    p[ia + 2] += dz * wa;
    p[ib] -= dx * wb;
    p[ib + 1] -= dy * wb;
    p[ib + 2] -= dz * wb;
  }
  at(s, out, upper = s >= CUT_S) {
    const p = this.p;
    const f = clamp(s / SEG_LEN, 0, NODES - 1);
    let i0 = 0;
    let i1 = NODES - 1;
    if (this.cut) {
      if (upper) i0 = CUT_NODE + 1;
      else i1 = CUT_NODE;
    }
    const idx = clamp(Math.floor(f), i0, i1 - 1);
    const t = f - idx;
    const p0 = Math.max(i0, idx - 1) * 3;
    const p1 = idx * 3;
    const p2 = (idx + 1) * 3;
    const p3 = Math.min(i1, idx + 2) * 3;
    const set = (arr, c, val) => {
      if (arr instanceof THREE2.Vector3) {
        if (c === 0) arr.x = val;
        else if (c === 1) arr.y = val;
        else arr.z = val;
      } else {
        arr[c] = val;
      }
    };
    if (t < 0 || t > 1) {
      for (let c = 0; c < 3; c++) set(out, c, lerp(p[p1 + c], p[p2 + c], t));
      return out;
    }
    const t2 = t * t;
    const t3 = t2 * t;
    for (let c = 0; c < 3; c++) {
      const val = 0.5 * (2 * p[p1 + c] + (p[p2 + c] - p[p0 + c]) * t + (2 * p[p0 + c] - 5 * p[p1 + c] + 4 * p[p2 + c] - p[p3 + c]) * t2 + (3 * p[p1 + c] - p[p0 + c] - 3 * p[p2 + c] + p[p3 + c]) * t3);
      set(out, c, val);
    }
    return out;
  }
  skin() {
    const { cx, e1, e2, tn, pos, nor, pr } = this;
    const stride = SIDES + 1;
    const burn = this.u.uBurn.value;
    const tmp = [0, 0, 0];
    for (let r = 0; r < RINGS; r++) {
      this.at(r / (RINGS - 1) * FUSE_LEN, tmp, r > CUT_RING);
      cx[r * 3] = tmp[0];
      cx[r * 3 + 1] = tmp[1];
      cx[r * 3 + 2] = tmp[2];
    }
    for (let r = 0; r < RINGS; r++) {
      const lo = this.cut && r > CUT_RING ? CUT_RING + 1 : 0;
      const hi = this.cut && r <= CUT_RING ? CUT_RING : RINGS - 1;
      const a = Math.max(lo, r - 1) * 3;
      const b = Math.min(hi, r + 1) * 3;
      const o = r * 3;
      let tx = cx[b] - cx[a];
      let ty = cx[b + 1] - cx[a + 1];
      let tz = cx[b + 2] - cx[a + 2];
      let len = Math.hypot(tx, ty, tz) || 1;
      tx /= len;
      ty /= len;
      tz /= len;
      let nx = ty;
      let ny = -tx;
      len = Math.hypot(nx, ny) || 1;
      nx /= len;
      ny /= len;
      const bx = ny * tz;
      const by = -nx * tz;
      const bz = nx * ty - ny * tx;
      tn[o] = tx;
      tn[o + 1] = ty;
      tn[o + 2] = tz;
      e1[o] = nx;
      e1[o + 1] = ny;
      e1[o + 2] = 0;
      e2[o] = -bx;
      e2[o + 1] = -by;
      e2[o + 2] = -bz;
      const s = r / (RINGS - 1) * FUSE_LEN;
      const over = s - burn;
      let sc = 1;
      if (over > 0) {
        sc = lerp(1, 0.46 + 0.16 * noise1D(s * 7, 13), smoothstep(0, 0.3, over)) * (1 - smoothstep(1.5, 3.4, over + 0.3 * noise1D(s * 5, 15)));
      }
      if (this.cut) {
        const d = Math.abs(s - CUT_S);
        sc *= 1 + 0.16 * Math.exp(-d * 16);
      }
      if (r === RINGS - 1 || r === 0) sc *= 0.8;
      const tw = TWIST_RATE * s;
      const ct = Math.cos(tw);
      const st = Math.sin(tw);
      for (let i = 0; i <= SIDES; i++) {
        const pt = pr[i];
        const cp = Math.cos(pt.psi);
        const sp = Math.sin(pt.psi);
        const c = cp * ct - sp * st;
        const si = sp * ct + cp * st;
        const rad = pt.r * sc;
        const vi = (r * stride + i) * 3;
        const ux = nx * c - bx * si;
        const uy = ny * c - by * si;
        const uz = -bz * si;
        const vx = -nx * si - bx * c;
        const vy = -ny * si - by * c;
        const vz = -bz * c;
        pos[vi] = cx[o] + ux * rad;
        pos[vi + 1] = cx[o + 1] + uy * rad;
        pos[vi + 2] = cx[o + 2] + uz * rad;
        nor[vi] = ux * pt.a + vx * pt.b + tx * pt.c;
        nor[vi + 1] = uy * pt.a + vy * pt.b + ty * pt.c;
        nor[vi + 2] = uz * pt.a + vz * pt.b + tz * pt.c;
      }
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.normal.needsUpdate = true;
    for (let i = 0; i < this.HN; i++) {
      const h = this.hair[i];
      const o = h.r * 3;
      const s = h.r / (RINGS - 1) * FUSE_LEN;
      const vi = i * 6;
      const c0 = Math.cos(h.psi);
      const s0 = Math.sin(h.psi);
      const c1 = Math.cos(h.psi + h.w);
      const s1 = Math.sin(h.psi + h.w);
      const baseR = 0.13;
      const alive = s < burn - 0.05 ? 1 : 0;
      const tipR = baseR + h.o * alive;
      for (let k = 0; k < 3; k++) {
        this.hpos[vi + k] = cx[o + k] + e1[o + k] * c0 * baseR * alive + e2[o + k] * s0 * baseR * alive;
        this.hpos[vi + 3 + k] = cx[o + k] + e1[o + k] * c1 * tipR + e2[o + k] * s1 * tipR + tn[o + k] * h.s * alive;
      }
    }
    this.hgeo.attributes.position.needsUpdate = true;
    this.placeTuft(this.tipTuft, RINGS - 1, 1);
    if (this.cut) {
      this.placeTuft(this.lowTuft, CUT_RING, 1);
      this.placeTuft(this.upTuft, CUT_RING + 1, -1);
    }
    if (burn < FUSE_LEN + 0.02) this.tipTuft.visible = false;
    const heat = this.cut ? 1 - smoothstep(0, 0.12, burn - CUT_S) : 0;
    const mat = this.upTuft.material;
    mat.color.setRGB(lerp(1, 0.05, heat), lerp(1, 0.035, heat), lerp(1, 0.03, heat));
    mat.emissive.setRGB(
      1.4 * heat * this.u.uEmber.value,
      0.28 * heat * this.u.uEmber.value,
      0.03 * heat
    );
  }
  placeTuft(mesh, ringIdx, dir) {
    const o = ringIdx * 3;
    const y = new THREE2.Vector3(this.tn[o] * dir, this.tn[o + 1] * dir, this.tn[o + 2] * dir);
    const z = new THREE2.Vector3(this.e2[o], this.e2[o + 1], this.e2[o + 2]);
    const x = new THREE2.Vector3().crossVectors(y, z).normalize();
    z.crossVectors(x, y);
    mesh.matrixAutoUpdate = false;
    mesh.matrix.makeBasis(x, y, z).setPosition(this.cx[o], this.cx[o + 1], this.cx[o + 2]);
  }
};

// src/game/tools.ts
import * as THREE3 from "three";
var Scissors = class {
  constructor(scene) {
    this.th = new Spring(34 * DEG, 190, 0.62);
    this.x = new Spring(0, 130, 0.7);
    this.y = new Spring(0, 130, 0.7);
    this.z = new Spring(0, 160, 0.8);
    this.ro = new Spring(0, 120, 0.6);
    this.hx = new Spring(-0.58, 200, 0.9);
    this.hy = new Spring(CUT_Y, 200, 0.9);
    this.hz = new Spring(0, 200, 0.9);
    this.hr = new Spring(0, 200, 0.9);
    this.flip = new Spring(-1, 200, 0.95);
    this.size = new Spring(0.95, 120, 1);
    this.tense = 0;
    this.t = 0;
    this.shut = false;
    this.shutT = 0;
    this.from = 0;
    this.side = 0;
    this.tri = false;
    const brush = canvasTex(
      256,
      64,
      (ctx, w, h) => {
        ctx.fillStyle = "#808080";
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 900; i++) {
          const g = Math.random() * 255;
          ctx.strokeStyle = `rgba(${g},${g},${g},.22)`;
          const x = rand(w);
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x + rand(-3, 3), h);
          ctx.stroke();
        }
      },
      { srgb: false, repeat: true }
    );
    brush.repeat.set(5, 1);
    const steel = registerSoot(
      new THREE3.MeshPhysicalMaterial({
        color: "#f1f6f6",
        metalness: 1,
        roughness: 0.27,
        bumpMap: brush,
        bumpScale: 0.07
      })
    );
    const edge = registerSoot(
      new THREE3.MeshPhysicalMaterial({
        color: "#ffffff",
        metalness: 1,
        roughness: 0.1
      })
    );
    const grip = registerSoot(
      new THREE3.MeshPhysicalMaterial({
        color: "#f5361d",
        roughness: 0.32,
        clearcoat: 1,
        clearcoatRoughness: 0.12
      })
    );
    const brass = registerSoot(
      new THREE3.MeshPhysicalMaterial({
        color: "#f0b64a",
        metalness: 1,
        roughness: 0.24
      })
    );
    const slot = new THREE3.MeshStandardMaterial({ color: "#2b2018", roughness: 0.7 });
    const makeHalf = (lower) => {
      const grp = new THREE3.Group();
      const thick = 0.085;
      const len = 1.86;
      const segs = 40;
      const bodyProfiles = [];
      const edgeProfiles = [];
      for (let i = 0; i <= segs; i++) {
        const k = i / segs;
        const x = lerp(-0.3, len, k);
        const t = clamp(x / len);
        const y0 = -0.035 + 0.02 * t;
        const h = (0.3 * Math.pow(1 - Math.pow(t, 2.5), 0.8) + 0.014) * smoothstep(-0.62, 0.12, x);
        const bevel = Math.min(0.1, h * 0.45);
        const topBevel = Math.min(0.022, h * 0.2);
        const z = thick * lerp(1, 0.5, t);
        bodyProfiles.push([
          [x, y0 + bevel, z],
          [x, y0 + h - topBevel, z],
          [x, y0 + h, z - topBevel],
          [x, y0 + h, 2e-3],
          [x, y0 + bevel, 2e-3]
        ]);
        edgeProfiles.push([
          [x, y0, 4e-3],
          [x, y0 + bevel, z],
          [x, y0 + bevel, 2e-3]
        ]);
      }
      grp.add(makeMesh(bladeStrip(bodyProfiles, 0.42), steel));
      grp.add(makeMesh(bladeStrip(edgeProfiles), edge));
      const fuller = [];
      for (let i = 0; i <= 20; i++) {
        const k = i / 20;
        const x = lerp(0.32, 1.3, k);
        fuller.push([x, 0.155 - k * 0.03, thick * lerp(1, 0.5, x / len) - 4e-3]);
      }
      grp.add(
        makeMesh(
          tubeAlong(
            fuller,
            fuller.map((_, i) => 0.014 * Math.sin(i / 20 * Math.PI) + 1e-3),
            { seg: 8, flat: 0.5 }
          ),
          steel,
          null,
          false
        )
      );
      const cx = -1.27;
      const cy = lower ? -0.42 : -0.385;
      const rx = lower ? 0.47 : 0.4;
      const ry = lower ? 0.315 : 0.285;
      const rot = 0.2;
      const loopPt = (a, s = 1) => {
        const px = Math.cos(a) * rx * s;
        const py = Math.sin(a) * ry * s;
        return [
          cx + px * Math.cos(rot) - py * Math.sin(rot),
          cy + px * Math.sin(rot) + py * Math.cos(rot),
          0.03
        ];
      };
      const start = loopPt(0.42);
      const curve = new THREE3.CatmullRomCurve3(
        [
          v3(-0.02, 0.045, 0.035),
          v3(-0.3, 0.045, 0.035),
          v3(-0.55, -0.03, 0.032),
          v3(start[0] + 0.05, start[1], 0.03),
          v3(...loopPt(0.95)),
          v3(...loopPt(1.35))
        ],
        false,
        "catmullrom",
        0.5
      );
      const neckPts = [];
      const neckR = [];
      for (let i = 0; i <= 40; i++) {
        const k = i / 40;
        const pt = curve.getPoint(k);
        neckPts.push([pt.x, pt.y, pt.z]);
        neckR.push(lerp(0.15, 0.1, smoothstep(0, 0.55, k)) * lerp(1, 0.8, smoothstep(0.75, 1, k)));
      }
      const split = 11;
      grp.add(
        makeMesh(
          tubeAlong(
            neckPts.slice(0, split + 1),
            neckR.slice(0, split + 1).map((r) => r * 0.9),
            { seg: 22, flat: 0.42 }
          ),
          steel
        )
      );
      const gripR = neckR.slice(split);
      for (let i = 0; i < 4; i++) gripR[i] *= [0.86, 1.1, 1.16, 1.08][i];
      grp.add(makeMesh(tubeAlong(neckPts.slice(split), gripR, { seg: 24, flat: 0.78 }), grip));
      const loopPts = [];
      for (let i = 0; i < 72; i++) loopPts.push(loopPt(i / 72 * Math.PI * 2));
      grp.add(
        makeMesh(
          tubeAlong(
            loopPts,
            loopPts.map((_, i) => 0.093 + 0.014 * Math.cos(i / 72 * Math.PI * 2 + 2.6)),
            { seg: 24, loop: true, flat: 0.92 }
          ),
          grip
        )
      );
      return grp;
    };
    this.g = new THREE3.Group();
    this.tilt = new THREE3.Group();
    this.tilt.rotation.x = -38 * DEG;
    this.g.add(this.tilt);
    this.g.scale.setScalar(0.95);
    scene.add(this.g);
    this.up = makeHalf(false);
    this.lo = new THREE3.Group();
    const loHalf = makeHalf(true);
    loHalf.rotation.x = Math.PI;
    this.lo.add(loHalf);
    this.tilt.add(this.up, this.lo);
    const screw = this.screw = new THREE3.Group();
    const capRing = (y, r) => superellipseRing(y, r * 2, r * 2, 2, 36);
    const screwGeo = loft([
      capRing(0, 0.135),
      capRing(0.03, 0.135),
      capRing(0.05, 0.125),
      capRing(0.062, 0.1),
      capRing(0.066, 0.05)
    ]);
    screwGeo.rotateX(Math.PI / 2);
    screw.add(makeMesh(screwGeo, brass, [0, 0, 0.08]));
    const slotMesh = makeMesh(new THREE3.BoxGeometry(0.2, 0.026, 0.02), slot, [0, 0, 0.142], false);
    slotMesh.rotation.z = 0.5;
    screw.add(slotMesh);
    this.up.add(screw);
  }
  get dir() {
    return this.flip.x < 0 ? 1 : -1;
  }
  stand(side, k = 1500, z = 0.86, trio = false, dx = 0, dz = 0) {
    const prev = this.side;
    this.side = side;
    const set = (x, y, zz, r, s) => {
      this.hx.to(x, k, z);
      this.hy.to(y, k, z);
      this.hz.to(zz, k, z);
      this.hr.to(r, k, z);
      this.size.to(s, 160, 1);
    };
    if (trio) {
      const sNum = Number(side);
      const dir = sNum || (this.flip.t < 0 ? -1 : 1);
      const ang = (sNum ? 46 : 40) * DEG;
      const off = 0.4;
      if (this.tri) this.flip.to(dir, k, z);
      else this.flip.set(dir);
      this.tri = true;
      set(
        sNum * TRIO.cut + dx + dir * off * Math.cos(ang),
        CUT_Y - TRIO.drop - off * Math.sin(ang),
        (sNum ? 0 : 0.05) + dz,
        ang,
        0.68
      );
      return;
    }
    this.tri = false;
    if (side === "solo") {
      set(-0.58, CUT_Y, 0, 0, 0.95);
      this.flip.to(-1, k, z);
    } else if (side === 0) {
      set(0, CUT_Y - 0.2, 1.05, Math.PI / 2, 0.78);
    } else {
      const sNum = Number(side);
      set(sNum * (DUO.cut + 0.5), CUT_Y, 0, 0, 0.8);
      if (prev === 0) this.flip.set(sNum);
      else this.flip.to(sNum, k, z);
    }
  }
  lock() {
    for (const sp of [this.hx, this.hy, this.hz, this.hr, this.flip]) {
      sp.k = 26e3;
      sp.z = 1;
    }
    for (const sp of [this.x, this.y, this.z, this.ro]) {
      sp.x *= 0.3;
      sp.v = 0;
      sp.t = 0;
    }
  }
  open(deg, k = 190, z = 0.62) {
    this.th.to(deg * DEG, k, z);
  }
  snap() {
    this.shut = true;
    this.shutT = 0;
    this.from = this.th.x;
  }
  reopen() {
    this.shut = false;
    this.th.x = Math.max(this.th.x, 0);
  }
  step(dt, realDt = dt) {
    this.t += dt;
    for (const sp of [
      this.x,
      this.y,
      this.z,
      this.ro,
      this.hx,
      this.hy,
      this.hz,
      this.hr,
      this.flip,
      this.size
    ]) {
      sp.step(dt);
    }
    let angle;
    if (this.shut) {
      this.shutT += realDt;
      const p = clamp(this.shutT / 0.042);
      angle = lerp(this.from, -1.5 * DEG, p * p);
      if (p >= 1) {
        angle += Math.sin((this.shutT - 0.042) * 70) * 2.2 * DEG * Math.exp(-(this.shutT - 0.042) * 15);
      }
      this.th.x = angle;
      this.th.v = 0;
    } else {
      angle = this.th.step(dt) + noise1D(this.t * 26, 21) * this.tense * 0.9 * DEG;
    }
    const jitter = this.tense * 0.011;
    this.up.rotation.z = angle / 2;
    this.lo.rotation.z = -angle / 2;
    this.screw.rotation.z = -angle * 0.5;
    const d = this.dir;
    const mid = 1 - Math.min(1, Math.abs(this.flip.x));
    const s = this.size.x;
    this.g.position.set(
      this.hx.x + d * this.x.x + noise1D(this.t * 24, 22) * jitter,
      this.hy.x + this.y.x + noise1D(this.t * 27, 23) * jitter,
      this.hz.x + this.z.x + mid * 1.1
    );
    this.tilt.rotation.x = -38 * DEG * (1 - 0.85 * clamp(this.hr.x / (Math.PI / 2)) * (this.tri ? 0.5 : 1));
    this.g.rotation.set(0, d * mid * 86 * DEG, d * (this.hr.x + this.ro.x + 2.5 * DEG));
    this.g.scale.set(d * s, s, s);
  }
  get closed() {
    return this.shut && this.shutT >= 0.03;
  }
};
var Lighter = class {
  constructor(scene, color = "#ffc21f") {
    this.x = new Spring(1.05, 60, 0.8);
    this.y = new Spring(3, 60, 0.8);
    this.zz = new Spring(0.1, 60, 0.8);
    this.rz = new Spring(30 * DEG, 60, 0.7);
    this.ry = new Spring(-14 * DEG, 50, 0.7);
    this.rx = new Spring(6 * DEG, 50, 0.7);
    this.lidA = new Spring(-112 * DEG, 260, 0.5);
    this.slosh = new Spring(0, 60, 0.12);
    this.flame = new Spring(0, 220, 0.75);
    this.size = new Spring(0.94, 90, 1);
    this.turn = new Spring(-1, 420, 0.85);
    this.tw = new THREE3.Quaternion();
    this.up = v3(0, 1, 0);
    this.spin = 0;
    this.jit = 0.4;
    this.t = 0;
    this.nozzle = v3();
    this.wheelPos = v3();
    this.vel = v3();
    this.side = null;
    this.away = false;
    const bodyMat = registerSoot(
      new THREE3.MeshPhysicalMaterial({
        color,
        roughness: 0.3,
        clearcoat: 1,
        clearcoatRoughness: 0.08
      })
    );
    const stripeMat = registerSoot(
      new THREE3.MeshPhysicalMaterial({
        color: "#fff3d8",
        roughness: 0.35,
        clearcoat: 1,
        clearcoatRoughness: 0.1
      })
    );
    const chrome = registerSoot(
      new THREE3.MeshPhysicalMaterial({
        color: "#e9eff0",
        metalness: 1,
        roughness: 0.16
      })
    );
    const inside = registerSoot(
      new THREE3.MeshPhysicalMaterial({
        color: "#aab4b4",
        metalness: 1,
        roughness: 0.38,
        side: THREE3.DoubleSide
      })
    );
    const wheelMat = registerSoot(
      new THREE3.MeshPhysicalMaterial({
        color: "#4a4f55",
        metalness: 1,
        roughness: 0.42
      })
    );
    const dark = new THREE3.MeshBasicMaterial({ color: "#0d1214" });
    const g = this.g = new THREE3.Group();
    g.scale.setScalar(0.94);
    scene.add(g);
    g.add(makeMesh(roundedBox(-1.62, -0.42, 0.88, 0.5, { r: 0.13, r2: 0.05, n: 4.2, bulge: 0.05 }), bodyMat));
    g.add(
      makeMesh(roundedBox(-1.4, -1.28, 0.932, 0.552, { r: 0.012, n: 4.2 }), stripeMat),
      makeMesh(roundedBox(-1.24, -1.2, 0.936, 0.556, { r: 0.01, n: 4.2 }), stripeMat)
    );
    g.add(makeMesh(roundedBox(-0.435, -0.36, 0.91, 0.53, { r: 0.022, n: 4.2 }), chrome));
    g.add(makeMesh(roundedBox(-1.665, -1.6, 0.66, 0.34, { r: 0.02, n: 4 }), chrome));
    const ringPts = [];
    for (let i = 0; i < 48; i++) {
      const a = i / 48 * Math.PI * 2;
      ringPts.push([Math.cos(a) * 0.205, Math.sin(a) * 0.205, 0]);
    }
    g.add(makeMesh(tubeAlong(ringPts, 0.036, { seg: 14, loop: true }), chrome, [0, -0.8, 0.268]));
    this.fuel = new THREE3.ShaderMaterial({
      uniforms: {
        uA: { value: 0 },
        uL: { value: 1 },
        uT: { value: 0 },
        uSoot: { value: 0 }
      },
      vertexShader: "varying vec2 p;void main(){p=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader: `varying vec2 p;uniform float uA,uL,uT,uSoot;void main(){float c=cos(uA),s=sin(uA);vec2 q=vec2(c*p.x-s*p.y,s*p.x+c*p.y);float w=.06*sin(q.x*5.+uT*5.)*.5;float l=smoothstep(.03,-.03,q.y-.12-w);
        vec3 air=mix(vec3(.30,.16,.06),vec3(.09,.04,.02),length(p));vec3 liq=mix(vec3(1.,.36,.05),vec3(.62,.12,.02),clamp(-q.y*.7+.2,0.,1.));vec3 col=mix(air,liq,l);col+=smoothstep(.06,.0,abs(q.y-.12-w))*vec3(1.,.7,.3)*.55;
        float gl=smoothstep(.5,.44,length(p-vec2(-.25,.33))*1.35)*smoothstep(-.1,.7,p.y);col+=gl*.4;col*=mix(.55,1.1,smoothstep(1.,.5,length(p)));gl_FragColor=vec4(mix(col*uL,vec3(.02),uSoot*.8),1.);
        #include <colorspace_fragment>
        }`
    });
    const fuelDisc = new THREE3.Mesh(new THREE3.CircleGeometry(0.2, 40), this.fuel);
    fuelDisc.position.set(0, -0.8, 0.277);
    g.add(fuelDisc);
    const cx = -0.1;
    g.add(
      makeMesh(roundedBox(-0.38, 0.03, 0.42, 0.32, { r: 0.01, r2: 0.012, n: 4, open: true }), chrome, [cx, 0, 0]),
      makeMesh(roundedBox(-0.36, 0.02, 0.36, 0.26, { r: 0.01, n: 4, open: true }), inside, [cx, 0, 0], false)
    );
    const holeGeo = new THREE3.CircleGeometry(0.03, 18);
    const holeRim = new THREE3.TorusGeometry(0.032, 7e-3, 6, 18);
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < (r === 1 ? 3 : 2); c++) {
        const hx = cx + (c - (r === 1 ? 1 : 0.5)) * 0.115;
        const hy = -0.285 + r * 0.1;
        const hole = new THREE3.Mesh(holeGeo, dark);
        hole.position.set(hx, hy, 0.163);
        g.add(hole, makeMesh(holeRim, chrome, [hx, hy, 0.162], false));
      }
    }
    g.add(makeMesh(roundedBox(-0.3, -0.03, 0.1, 0.1, { r: 0.03, n: 2, seg: 18 }), stripeMat, [cx, 0, 0]));
    const teeth = 30;
    const gearRing = (z, s) => {
      const pts = [];
      for (let i = 0; i < teeth * 2; i++) {
        const a = i / (teeth * 2) * Math.PI * 2;
        const rad = (i % 2 ? 0.148 : 0.17) * s;
        pts.push([Math.cos(a) * rad, Math.sin(a) * rad, z]);
      }
      return pts;
    };
    const gearGeo = loft([gearRing(-0.1, 0.8), gearRing(-0.085, 1), gearRing(0.085, 1), gearRing(0.1, 0.8)]).toNonIndexed();
    gearGeo.computeVertexNormals();
    this.wheel = new THREE3.Group();
    this.wheel.position.set(0.245, -0.2, 0);
    this.wheel.add(makeMesh(gearGeo, wheelMat));
    const hub = roundedBox(-0.13, 0.13, 0.13, 0.13, { r: 0.02, n: 2, seg: 20 });
    hub.rotateX(Math.PI / 2);
    this.wheel.add(makeMesh(hub, chrome));
    this.wheel.add(makeMesh(new THREE3.BoxGeometry(0.018, 0.09, 0.012), dark, [0, 0, 0.13], false));
    g.add(this.wheel);
    for (const z of [0.128, -0.128]) {
      g.add(
        makeMesh(roundedBox(-0.38, -0.14, 0.13, 0.03, { r: 0.012, n: 3, seg: 24 }), chrome, [
          0.245,
          0,
          z > 0 ? 0.118 : -0.118
        ])
      );
    }
    this.lid = new THREE3.Group();
    this.lid.position.set(0.44, -0.36, 0);
    const lidInner = new THREE3.Group();
    lidInner.position.set(-0.44, 0.36, 0);
    this.lid.add(lidInner);
    lidInner.add(
      makeMesh(roundedBox(-0.36, 0.13, 0.88, 0.5, { r: 0.012, r2: 0.12, n: 4.2, open: false }), bodyMat)
    );
    const mouth = makeMesh(
      new THREE3.ShapeGeometry(
        new THREE3.Shape(superellipseRing(0, 0.76, 0.38, 4.2, 48).map((p) => new THREE3.Vector2(p[0], -p[2])))
      ),
      dark,
      [0, -0.3615, 0],
      false
    );
    mouth.rotation.x = Math.PI / 2;
    lidInner.add(mouth);
    lidInner.add(makeMesh(roundedBox(-0.375, -0.33, 0.9, 0.52, { r: 0.012, n: 4.2 }), chrome));
    g.add(this.lid);
    const hinge = roundedBox(-0.2, 0.2, 0.09, 0.09, { r: 0.02, n: 2, seg: 18 });
    hinge.rotateX(Math.PI / 2);
    g.add(makeMesh(hinge, chrome, [0.455, -0.36, 0]));
  }
  pose(x, y, deg, k = 60, z = 0.8) {
    this.x.to(x, k, z);
    this.y.to(y, k, z);
    this.rz.to(deg * DEG, k * 0.9, z * 0.9);
  }
  face(dir, k = 420) {
    this.turn.to(dir, k);
  }
  get dir() {
    return this.turn.x < 0 ? 1 : -1;
  }
  kick(vx, vy, vr = 0) {
    this.x.v += vx * this.dir;
    this.y.v += vy;
    this.rz.v += vr * this.dir;
  }
  setLid(open, k = 260) {
    this.lidA.to(open ? -112 * DEG : 0, k, open ? 0.42 : 0.9);
  }
  step(dt) {
    this.t += dt;
    const e = this.t;
    const j = this.jit;
    for (const sp of [
      this.x,
      this.y,
      this.zz,
      this.rz,
      this.ry,
      this.rx,
      this.lidA,
      this.flame,
      this.turn,
      this.size
    ]) {
      sp.step(dt);
    }
    if (this.lidA.x > 0) {
      this.lidA.x = 0;
      this.lidA.v *= -0.3;
    }
    const x = this.x.x + (noise1D(e * 0.9, 31) * 0.06 + noise1D(e * 2.7, 32) * 0.02) * j;
    const y = this.y.x + (noise1D(e * 1.1, 33) * 0.07 + noise1D(e * 3.1, 34) * 0.018) * j;
    const g = this.g;
    const px = g.position.x;
    const py = g.position.y;
    g.position.set(x, y, this.zz.x);
    if (dt > 0) this.vel.set((x - px) / dt, (y - py) / dt, 0);
    const d = this.dir;
    g.rotation.set(
      this.rx.x,
      d * (this.ry.x + noise1D(e * 0.8, 35) * 0.08 * j),
      this.rz.x + noise1D(e * 1.3, 36) * 0.07 * j
    );
    const rz = g.rotation.z;
    g.quaternion.multiply(
      this.tw.setFromAxisAngle(this.up, d * (1 - Math.min(1, Math.abs(this.turn.x))) * 90 * DEG)
    );
    const s = this.size.x;
    g.scale.set(s * d, s, s);
    this.lid.rotation.z = this.lidA.x;
    this.wheel.rotation.z += this.spin * dt;
    this.spin *= Math.exp(-7 * dt);
    this.slosh.v += clamp(this.vel.x, -12, 12) * 0.35 * dt * 12;
    this.slosh.t = 0;
    this.slosh.step(dt);
    this.fuel.uniforms.uA.value = d * rz + clamp(this.slosh.x, -0.7, 0.7);
    this.fuel.uniforms.uT.value = e;
    g.updateMatrixWorld();
    this.nozzle.set(-0.1, 0, 0).applyMatrix4(g.matrixWorld);
    this.wheelPos.set(0.14, -0.06, 0.1).applyMatrix4(g.matrixWorld);
  }
};

// src/game/vfx.ts
import * as THREE4 from "three";
var FlintSparks = class {
  constructor(scene, count = 420) {
    this.i = 0;
    this.n = count;
    this.pos = new Float32Array(count * 3);
    this.vel = new Float32Array(count * 3);
    this.dat = new Float32Array(count * 4);
    this.life = new Float32Array(count);
    this.max = new Float32Array(count);
    this.g = new Float32Array(count);
    this.drag = new Float32Array(count);
    const geo = makeQuadGeo();
    this.a = [
      makeInstAttr(geo, "iPos", this.pos, 3),
      makeInstAttr(geo, "iVel", this.vel, 3),
      makeInstAttr(geo, "iDat", this.dat, 4)
    ];
    this.u = {
      uRes: { value: new THREE4.Vector2(1, 1) },
      uStretch: { value: 0.026 }
    };
    const mat = new THREE4.ShaderMaterial({
      uniforms: this.u,
      side: THREE4.DoubleSide,
      transparent: true,
      depthWrite: false,
      blending: THREE4.CustomBlending,
      blendSrc: THREE4.OneFactor,
      blendDst: THREE4.OneMinusSrcAlphaFactor,
      toneMapped: false,
      vertexShader: `attribute vec3 iPos,iVel;attribute vec4 iDat;uniform vec2 uRes;uniform float uStretch;varying vec2 v;varying float h;varying float r;
        void main(){v=position.xy;h=iDat.x;mat4 pv=projectionMatrix*viewMatrix;vec4 a=pv*vec4(iPos,1.),b=pv*vec4(iPos-iVel*uStretch,1.);
        vec2 sa=a.xy/a.w*uRes,sb=b.xy/b.w*uRes,d=sa-sb;float L=length(d);d=L>.001?d/L:vec2(0.,1.);vec2 n=vec2(-d.y,d.x);float w=iDat.y*projectionMatrix[1][1]*uRes.y/a.w;r=w/(L+2.*w);
        vec2 p=mix(sb-d*w,sa+d*w,position.y)+n*position.x*w;gl_Position=iDat.x>0.?vec4(p/uRes*a.w,a.z,a.w):vec4(2.,2.,2.,1.);}`,
      fragmentShader: `varying vec2 v;varying float h;varying float r;void main(){float y=v.y;float cap=smoothstep(0.,r*1.2+.02,1.-y);float tail=pow(y,1.5);float x=abs(v.x);float core=exp(-x*x*9.),halo=exp(-x*x*2.4)*.35;
        vec3 hot=mix(vec3(1.,.16,.02),vec3(1.,.62,.16),smoothstep(.0,.45,h));hot=mix(hot,vec3(1.,.95,.78),smoothstep(.45,.95,h));
        float a=(core+halo)*tail*cap*smoothstep(0.,.22,h);gl_FragColor=vec4(hot*a*1.6,min(1.,a*1.1));}`
    });
    this.m = new THREE4.Mesh(geo, mat);
    this.m.frustumCulled = false;
    this.m.renderOrder = 20;
    scene.add(this.m);
  }
  emit(x, y, z, vx, vy, vz, life = 0.4, size = 0.016, grav = 9, drag = 1.4) {
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z) || !Number.isFinite(vx) || !Number.isFinite(vy) || !Number.isFinite(vz) || !Number.isFinite(life) || life <= 0 || !Number.isFinite(size)) return;
    const f = this.i = (this.i + 1) % this.n;
    const o = f * 3;
    this.pos[o] = x;
    this.pos[o + 1] = y;
    this.pos[o + 2] = z;
    this.vel[o] = vx;
    this.vel[o + 1] = vy;
    this.vel[o + 2] = vz;
    this.life[f] = this.max[f] = life;
    this.dat[f * 4 + 1] = size;
    this.g[f] = grav;
    this.drag[f] = drag;
  }
  burst(origin, count, speed, {
    dir = null,
    cone = 1,
    life = 0.4,
    size = 0.016,
    grav = 9,
    drag = 1.4
  } = {}) {
    for (let i = 0; i < count; i++) {
      const a = rand(Math.PI * 2);
      const u = rand(-1, 1);
      const d = Math.sqrt(1 - u * u);
      let vx = Math.cos(a) * d;
      let vy = Math.sin(a) * d;
      let vz = u * 0.6;
      if (dir) {
        vx = dir[0] + vx * cone;
        vy = dir[1] + vy * cone;
        vz = (dir[2] || 0) + vz * cone;
      }
      const sp = speed * rand(0.25, 1.1);
      this.emit(
        origin.x,
        origin.y,
        origin.z,
        vx * sp,
        vy * sp,
        vz * sp,
        life * rand(0.4, 1.25),
        size * rand(0.6, 1.4),
        grav,
        drag
      );
    }
  }
  step(dt) {
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) {
        this.dat[i * 4] = 0;
        continue;
      }
      this.life[i] -= dt;
      const o = i * 3;
      const k = Math.exp(-this.drag[i] * dt);
      this.vel[o] *= k;
      this.vel[o + 1] = this.vel[o + 1] * k - this.g[i] * dt;
      this.vel[o + 2] *= k;
      this.pos[o] += this.vel[o] * dt;
      this.pos[o + 1] += this.vel[o + 1] * dt;
      this.pos[o + 2] += this.vel[o + 2] * dt;
      if (this.pos[o + 1] < FLOOR_Y + 0.02 && this.vel[o + 1] < 0) {
        this.pos[o + 1] = FLOOR_Y + 0.02;
        this.vel[o + 1] *= -0.42;
        this.vel[o] *= 0.7;
      }
      this.dat[i * 4] = Math.max(0, this.life[i] / this.max[i]);
    }
    for (const attr of this.a) attr.needsUpdate = true;
  }
};
var Smoke = class {
  constructor(scene, count = 90) {
    this.i = 0;
    this.c = new THREE4.Color();
    this.n = count;
    this.p = Array.from({ length: count }, () => ({
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      l: 0,
      m: 1,
      s0: 0,
      s1: 0,
      a: 0,
      seed: 0
    }));
    this.pos = new Float32Array(count * 3);
    this.dat = new Float32Array(count * 4);
    this.col = new Float32Array(count * 3);
    const geo = makeQuadGeo();
    this.a = [
      makeInstAttr(geo, "iPos", this.pos, 3),
      makeInstAttr(geo, "iDat", this.dat, 4),
      makeInstAttr(geo, "iCol", this.col, 3)
    ];
    this.u = { uL: { value: 1 } };
    const mat = new THREE4.ShaderMaterial({
      uniforms: this.u,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      vertexShader: "attribute vec3 iPos,iCol;attribute vec4 iDat;varying vec2 v;varying vec4 d;varying vec3 c;void main(){v=vec2(position.x,position.y*2.-1.);d=iDat;c=iCol;vec4 m=viewMatrix*vec4(iPos,1.);m.xy+=v*iDat.y;gl_Position=iDat.x>0.?projectionMatrix*m:vec4(2.,2.,2.,1.);}",
      fragmentShader: `varying vec2 v;varying vec4 d;varying vec3 c;uniform float uL;${GLSL_NOISE}void main(){float n=fbm(vec3(v*1.6+d.w,d.w*3.+(1.-d.x)*1.2));float r=length(v);float a=smoothstep(1.,.15,r+(n-.5)*1.1)*smoothstep(1.,.6,r)*d.z;float l=.72+.4*(v.y*.5-v.x*.3+n-.4);gl_FragColor=vec4(c*l*uL,a);
      #include <colorspace_fragment>
      }`
    });
    this.m = new THREE4.Mesh(geo, mat);
    this.m.frustumCulled = false;
    this.m.renderOrder = 15;
    scene.add(this.m);
  }
  emit(x, y, z, {
    vx = 0,
    vy = 0.8,
    life = 1,
    s0 = 0.06,
    s1 = 0.4,
    a = 0.4,
    col = "#e8efe9"
  } = {}) {
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z) || !Number.isFinite(life) || life <= 0) return;
    const f = this.i = (this.i + 1) % this.n;
    this.p[f] = { x, y, z, vx: Number.isFinite(vx) ? vx : 0, vy: Number.isFinite(vy) ? vy : 0.8, l: life, m: life, s0, s1, a, seed: rand(50) };
    this.c.set(col);
    this.c.toArray(this.col, f * 3);
  }
  step(dt) {
    for (let i = 0; i < this.n; i++) {
      const p = this.p[i];
      const o = i * 4;
      if (p.l <= 0) {
        this.dat[o] = 0;
        continue;
      }
      p.l -= dt;
      const t = clamp(1 - p.l / p.m);
      p.vx *= Math.exp(-1.5 * dt);
      p.vy = lerp(p.vy, 0.7, 1 - Math.exp(-1.2 * dt));
      p.x += (p.vx + noise1D(p.seed + p.l * 1.7, 51) * 0.35) * dt;
      p.y += p.vy * dt;
      this.pos[i * 3] = p.x;
      this.pos[i * 3 + 1] = p.y;
      this.pos[i * 3 + 2] = p.z;
      this.dat[o] = Math.max(1e-3, p.l / p.m);
      this.dat[o + 1] = lerp(p.s0, p.s1, Math.sqrt(t));
      this.dat[o + 2] = p.a * smoothstep(0, 0.12, t) * (1 - t) ** 1.2;
      this.dat[o + 3] = p.seed;
    }
    for (const attr of this.a) attr.needsUpdate = true;
  }
  clear() {
    for (const p of this.p) p.l = Math.min(p.l, 0.12);
  }
};
var FuseSpark = class {
  constructor(scene) {
    this.on = false;
    this.k = 0;
    this.pop = 0;
    this.t = 0;
    this.p = new THREE4.Vector3();
    this.acc = 0;
    this.power = 1;
    const mk = (frag, order) => {
      const mesh = new THREE4.Mesh(
        new THREE4.PlaneGeometry(2, 2),
        new THREE4.ShaderMaterial({
          uniforms: { uT: { value: 0 }, uK: { value: 0 }, uR: { value: 0 } },
          transparent: true,
          depthWrite: false,
          depthTest: order > 25,
          blending: THREE4.AdditiveBlending,
          toneMapped: false,
          vertexShader: "varying vec2 v;uniform float uR;void main(){v=uv*2.-1.;float s=length(modelMatrix[0].xyz);vec4 m=viewMatrix*vec4(modelMatrix[3].xyz,1.);float c=cos(uR),n=sin(uR);m.xy+=mat2(c,n,-n,c)*position.xy*s;m.z+=.3;gl_Position=projectionMatrix*m;}",
          fragmentShader: `varying vec2 v;uniform float uT,uK;${GLSL_NOISE}${frag}`
        })
      );
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      scene.add(mesh);
      return mesh;
    };
    this.halo = mk(
      "void main(){float r=length(v);float a=exp(-r*r*7.)*.5+exp(-r*r*26.)*.5;a*=smoothstep(1.,.6,r);gl_FragColor=vec4(vec3(1.,.42,.1)*a*uK,1.);}",
      18
    );
    this.core = mk(
      "void main(){float r=length(v);float n=fbm(vec3(v*3.,uT*9.));float a=smoothstep(.62,.12,r+(n-.5)*.55);vec3 c=mix(vec3(1.,.45,.08),vec3(1.,.97,.86),smoothstep(.15,.75,a));gl_FragColor=vec4(c*a*1.5*uK,1.);}",
      22
    );
    this.star = mk(
      "void main(){float a=atan(v.y,v.x),r=length(v);float s=pow(abs(sin(a*3.+vn(vec3(uT*17.,1.,2.))*3.)),14.)+.8*pow(abs(sin(a*5.+1.+uT*7.)),22.);float l=.55+.45*vn(vec3(a*2.6,uT*21.,4.));a=s*smoothstep(l,0.,r)*.85+exp(-r*r*60.);gl_FragColor=vec4(mix(vec3(1.,.55,.16),vec3(1.,.95,.8),smoothstep(.4,.0,r))*a*uK,1.);}",
      23
    );
  }
  ignite() {
    this.on = true;
    this.k = 1;
    this.pop = 1;
  }
  step(dt, stage, sparks, smoke, dir = 1) {
    this.t += dt;
    this.pop = Math.max(0, this.pop - dt * 5.5);
    this.k = this.on ? 1 : Math.max(0, this.k - dt * 7);
    const flicker = 0.86 + 0.14 * noise1D(this.t * 31, 61) + 0.1 * noise1D(this.t * 67, 62);
    const a = this.k * this.power * flicker;
    const pop = this.pop;
    const place = (m, sc, k) => {
      m.visible = this.k > 1e-3;
      m.position.copy(this.p);
      m.scale.setScalar(sc);
      const mat = m.material;
      mat.uniforms.uT.value = this.t;
      mat.uniforms.uK.value = k;
    };
    place(this.halo, 1.75 + pop * 1.5, a * 0.95);
    place(this.core, 0.3 + pop * 0.3, a);
    place(this.star, 0.62 + pop * 0.75 + 0.1 * noise1D(this.t * 40, 63), a);
    this.star.material.uniforms.uR.value = Math.floor(this.t * 26) * 1.7;
    stage.fire.position.set(this.p.x + 0.1, this.p.y + 0.05, this.p.z + 0.75);
    stage.fire.intensity = a * (13 + pop * 22);
    if (this.on) {
      for (this.acc += dt * 230; this.acc > 1; ) {
        this.acc--;
        const ang = rand(-1, 1) * 1.35 + Math.PI / 2 * dir;
        const spd = rand(1.4, 6.4);
        sparks.emit(
          this.p.x + rand(-0.05, 0.05),
          this.p.y,
          this.p.z + 0.1,
          Math.cos(ang) * spd,
          Math.sin(ang) * spd,
          rand(-1, 2.4),
          rand(0.12, 0.5),
          rand(9e-3, 0.021),
          10,
          2.2
        );
      }
      if (Math.random() < dt * 26) {
        smoke.emit(this.p.x, this.p.y + 0.15, this.p.z - 0.05, {
          life: rand(0.7, 1.3),
          s0: 0.05,
          s1: rand(0.22, 0.42),
          a: 0.32,
          vx: rand(-0.4, 0.4),
          vy: rand(1, 2.2),
          col: "#c9b9a6"
        });
      }
    }
  }
};
var LighterFlame = class {
  constructor(scene) {
    this.t = 0;
    this.lean = 0;
    this.u = {
      uT: { value: 0 },
      uK: { value: 0 },
      uLean: { value: 0 }
    };
    const geo = new THREE4.PlaneGeometry(2.6, 1.5);
    geo.translate(0, 0.6, 0);
    this.m = new THREE4.Mesh(
      geo,
      new THREE4.ShaderMaterial({
        uniforms: this.u,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        blending: THREE4.CustomBlending,
        blendSrc: THREE4.OneFactor,
        blendDst: THREE4.OneMinusSrcAlphaFactor,
        vertexShader: "varying vec2 v;void main(){v=vec2(position.x,position.y);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
        fragmentShader: `varying vec2 v;uniform float uT,uK,uLean;${GLSL_NOISE}
        float body(vec2 p,float w,float h){float y=clamp(p.y/h,0.,1.);float r=w*pow(sin(3.1416*pow(y,.56)),.92)*(1.-y*.34);return r-abs(p.x)-step(1.,p.y/h)-step(p.y,-.0);}
        void main(){vec2 p=v;p.y+=.05;float y=max(p.y,0.);p.x-=uLean*y*y*1.5;p.x+=(vn(vec3(y*3.6-uT*7.5,uT*1.6,1.))-.5)*.2*smoothstep(.06,.7,y);float h=.88*uK*(.93+.1*vn(vec3(uT*9.,3.,2.)));
        float o=smoothstep(-.012,.035,body(p,.155*mix(.6,1.,uK),h)),i=smoothstep(-.02,.05,body(p-vec2(0.,.05),.095,h*.62));float q=y/max(h,.01);
        vec3 c=mix(vec3(1.,.72,.16),vec3(1.,.33,.05),smoothstep(.35,1.,q));c=mix(c,vec3(1.,.96,.74),i);c=mix(vec3(.12,.36,1.),c,smoothstep(.02,.24,q+.3*i));float a=o*mix(.62,.97,smoothstep(0.,.25,q));
        float gl=exp(-pow(length((p-vec2(0.,h*.42))*vec2(1.5,1.)),2.)*7.)*.3*uK;gl_FragColor=vec4(c*a*1.08+vec3(1.,.5,.15)*gl,a*.96);}`
      })
    );
    this.m.renderOrder = 17;
    this.m.frustumCulled = false;
    scene.add(this.m);
  }
  step(dt, k, pos, vel) {
    this.t += dt;
    this.lean = lerp(this.lean, clamp(-vel.x * 0.28, -1.1, 1.1), 1 - Math.exp(-11 * dt));
    this.m.visible = k > 0.02;
    this.m.position.copy(pos);
    this.m.position.z += 0.02;
    this.u.uT.value = this.t;
    this.u.uK.value = clamp(k, 0, 1.25);
    this.u.uLean.value = this.lean;
  }
};
var Blast = class {
  constructor(scene, count = 46) {
    this.p = [];
    this.on = false;
    this.t = 0;
    this.c = [0, 0];
    this.n = count;
    const base = new THREE4.SphereGeometry(1, 14, 14);
    const pa = base.attributes.position;
    const bumps = [];
    for (let i = 0; i < 26; i++) {
      const y = 1 - (i + 0.5) / 26 * 2;
      const phi = i * 2.39996;
      const r = Math.sqrt(1 - y * y);
      bumps.push(
        new THREE4.Vector3(Math.cos(phi) * r, y, Math.sin(phi) * r).addScaledVector(new THREE4.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)), 0.2).normalize()
      );
    }
    const disp = (d) => {
      let m = 0;
      for (const b of bumps) {
        const d2 = d.distanceToSquared(b);
        m = Math.max(m, Math.sqrt(Math.max(0, 1 - d2 * 3.4)) * 0.3);
      }
      return 0.76 + m;
    };
    const na = new Float32Array(pa.count * 3);
    const dir = new THREE4.Vector3();
    const o = new THREE4.Vector3();
    const t1 = new THREE4.Vector3();
    const t2 = new THREE4.Vector3();
    const p1 = new THREE4.Vector3();
    const p2 = new THREE4.Vector3();
    for (let i = 0; i < pa.count; i++) {
      dir.fromBufferAttribute(pa, i).normalize();
      const r = disp(dir);
      o.copy(dir).multiplyScalar(r);
      t1.set(dir.y, -dir.x, 0.01).normalize();
      t1.addScaledVector(dir, -t1.dot(dir)).normalize();
      t2.crossVectors(dir, t1);
      p1.copy(dir).addScaledVector(t1, 0.02).normalize();
      p1.multiplyScalar(disp(p1)).sub(o);
      p2.copy(dir).addScaledVector(t2, 0.02).normalize();
      p2.multiplyScalar(disp(p2)).sub(o);
      p1.cross(p2).normalize();
      if (p1.dot(dir) < 0) p1.negate();
      na.set([p1.x, p1.y, p1.z], i * 3);
      pa.setXYZ(i, o.x, o.y, o.z);
    }
    base.setAttribute("normal", new THREE4.BufferAttribute(na, 3));
    const inst = new THREE4.InstancedBufferGeometry();
    inst.setAttribute("position", pa);
    inst.setAttribute("normal", base.attributes.normal);
    if (base.index) inst.setIndex(base.index);
    this.pos = new Float32Array(count * 4);
    this.dat = new Float32Array(count * 4);
    this.a = [
      makeInstAttr(inst, "iPos", this.pos, 4),
      makeInstAttr(inst, "iDat", this.dat, 4)
    ];
    this.u = { uL: { value: 1 } };
    this.m = new THREE4.Mesh(
      inst,
      new THREE4.ShaderMaterial({
        uniforms: this.u,
        toneMapped: false,
        vertexShader: "attribute vec4 iPos,iDat;varying vec3 nn,o;varying vec4 d;varying vec3 w;void main(){d=iDat;float a=iDat.w,c=cos(a),s=sin(a);mat3 r=mat3(c,s,0.,-s,c,0.,0.,0.,1.)*mat3(1.,0.,0.,0.,c,s,0.,-s,c);o=position+iDat.w*3.;nn=r*normal;vec3 p=r*position*iPos.w+iPos.xyz;w=p;gl_Position=iPos.w>.001?projectionMatrix*viewMatrix*vec4(p,1.):vec4(2.,2.,2.,1.);}",
        fragmentShader: `varying vec3 nn,o;varying vec4 d;varying vec3 w;uniform float uL;${GLSL_NOISE}void main(){float n=fbm(o*2.6);if(n<d.y)discard;vec3 N=normalize(nn);float l=dot(N,normalize(vec3(-.5,.75,.6)))*.5+.5;float f=max(0.,N.z);
        vec3 sm=mix(vec3(.13,.10,.13),mix(vec3(.62,.55,.52),vec3(.93,.87,.8),d.z),smoothstep(.12,.98,l));float h=clamp(d.x*1.5-.35+(n-.5)*1.1+f*.3*d.x,0.,1.);vec3 fi=mix(vec3(.86,.12,.03),vec3(1.,.5,.06),smoothstep(.05,.45,h));fi=mix(fi,vec3(1.,.86,.36),smoothstep(.45,.85,h));fi=mix(fi,vec3(1.,.97,.82),smoothstep(.85,1.,h*f+.08));
        vec3 c=mix(sm*uL,fi*(.82+.25*l),smoothstep(.04,.2,h));c=mix(c,vec3(1.,.45,.1),smoothstep(.05,.0,n-d.y)*step(.01,d.y)*step(.12,d.x));gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
        }`
      })
    );
    this.m.frustumCulled = false;
    this.m.visible = false;
    scene.add(this.m);
    this.ringM = new THREE4.Mesh(
      new THREE4.PlaneGeometry(2, 2),
      new THREE4.ShaderMaterial({
        uniforms: { uP: { value: 1 } },
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        vertexShader: "varying vec2 v;void main(){v=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
        fragmentShader: `varying vec2 v;uniform float uP;${GLSL_NOISE}float star(vec2 p,float n,float s,float dep){float a=atan(p.y,p.x)/6.2832+.5,k=a*n,i=floor(k),f=abs(fract(k)-.5)*2.;float L=.66+.34*h31(vec3(i,s,3.));return L*(1.-dep*pow(f,.62))-length(p);}
        void main(){float w=fwidth(v.x)*1.5;float A=star(v,17.,1.,.5),B=star(v*1.32,17.,1.,.5),C=star(v*1.95,17.,1.,.45);vec3 c=vec3(1.,.27,.08);c=mix(c,vec3(1.,.76,.13),smoothstep(-w,w,B));c=mix(c,vec3(1.,.96,.82),smoothstep(-w,w,C));float hole=smoothstep(0.,.02,length(v)-uP*uP*1.05);gl_FragColor=vec4(c,smoothstep(-w,w,A)*hole);
        #include <colorspace_fragment>
        }`
      })
    );
    this.ringM.renderOrder = 14;
    this.ringM.visible = false;
    scene.add(this.ringM);
  }
  fire(x, y, z = 0) {
    this.on = true;
    this.t = 0;
    this.m.visible = true;
    this.p = [];
    this.c = [x, y];
    for (let i = 0; i < this.n; i++) {
      const core = i < 14;
      const a = rand(Math.PI * 2);
      const sp = core ? rand(0.2, 1.6) : rand(3.2, 9.6);
      const dx = Math.cos(a);
      const dy = Math.sin(a) * 0.8 + 0.35;
      this.p.push({
        x: x + dx * 0.25,
        y: y + dy * 0.25,
        z: z + rand(-0.6, core ? 1.2 : 0.8),
        vx: dx * sp,
        vy: dy * sp,
        s: core ? rand(0.8, 1.3) : rand(0.3, 0.8),
        d: core ? 0 : rand(0, 0.05),
        cool: rand(0.34, 0.62),
        end: core ? rand(0.85, 1.35) : rand(0.7, 1.5),
        r: rand(6.28),
        w: rand(-0.8, 0.8),
        tone: Math.random()
      });
    }
  }
  step(dt) {
    if (!this.on) return;
    this.t += dt;
    let alive = false;
    this.p.forEach((p, i) => {
      const age = this.t - p.d;
      const o = i * 4;
      if (age < 0 || age > p.end) {
        this.pos[o + 3] = 0;
        if (age < 0) alive = true;
        return;
      }
      alive = true;
      const k = Math.exp(-4.6 * dt);
      p.vx *= k;
      p.vy = p.vy * k + 0.9 * dt;
      p.x += p.vx * dt;
      p.y = Math.max(FLOOR_Y + p.s * 0.45, p.y + p.vy * dt);
      p.r += p.w * dt;
      const sc = easeOutBack(age / 0.17, 1.3) * (1 + age * 0.22);
      this.pos[o] = p.x;
      this.pos[o + 1] = p.y;
      this.pos[o + 2] = p.z;
      this.pos[o + 3] = p.s * sc;
      this.dat[o] = clamp(1 - age / p.cool);
      this.dat[o + 1] = smoothstep(0.34, 1, age / p.end) * 0.86;
      this.dat[o + 2] = p.tone;
      this.dat[o + 3] = p.r;
    });
    for (const attr of this.a) attr.needsUpdate = true;
    const r = clamp(this.t / 0.3);
    this.ringM.visible = r < 1;
    this.ringM.position.set(this.c[0], this.c[1] + 0.3, -1);
    this.ringM.scale.setScalar(4.3 * easeOutBack(r / 0.42, 1.2));
    this.ringM.rotation.z = 0.2 + r * 0.12;
    this.ringM.material.uniforms.uP.value = clamp((r - 0.4) / 0.6);
    if (!alive) {
      this.on = false;
      this.m.visible = false;
    }
  }
  stop() {
    this.on = false;
    this.m.visible = false;
    this.ringM.visible = false;
  }
};
var Bits = class {
  constructor(scene, count = 70) {
    this.p = [];
    this.i = 0;
    this.o = new THREE4.Object3D();
    this.c = new THREE4.Color();
    this.n = count;
    this.m = new THREE4.InstancedMesh(
      new THREE4.CylinderGeometry(0.5, 1.6, 3, 7),
      new THREE4.MeshStandardMaterial({ roughness: 0.8 }),
      count
    );
    this.m.castShadow = true;
    this.m.frustumCulled = false;
    scene.add(this.m);
    for (let i = 0; i < count; i++) {
      this.p.push({ l: 0 });
      this.o.scale.setScalar(0);
      this.o.updateMatrix();
      this.m.setMatrixAt(i, this.o.matrix);
      this.m.setColorAt(i, this.c);
    }
  }
  emit(x, y, z, vx, vy, vz, s, col, life = 1.2, grav = 14) {
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z) || !Number.isFinite(vx) || !Number.isFinite(vy) || !Number.isFinite(vz) || !Number.isFinite(s) || s <= 0 || !Number.isFinite(life) || life <= 0 || !Number.isFinite(grav)) return;
    if (typeof col !== "string" && typeof col !== "number") col = "#ffc21f";
    const f = this.i = (this.i + 1) % this.n;
    this.p[f] = {
      x,
      y,
      z,
      vx,
      vy,
      vz,
      s,
      l: life,
      m: life,
      g: grav,
      a: rand(6),
      b: rand(6),
      w: rand(-14, 14),
      u: rand(-14, 14),
      q: rand(0.5, 1.3)
    };
    this.m.setColorAt(f, this.c.set(col));
    if (this.m.instanceColor) this.m.instanceColor.needsUpdate = true;
  }
  step(dt) {
    this.p.forEach((p, i) => {
      if (p.l <= 0) {
        if (!p.z0) {
          this.o.scale.setScalar(0);
          this.o.updateMatrix();
          this.m.setMatrixAt(i, this.o.matrix);
          p.z0 = 1;
        }
        return;
      }
      p.l -= dt;
      const k = Math.exp(-1.2 * dt);
      p.vx = (p.vx ?? 0) * k;
      p.vz = (p.vz ?? 0) * k;
      p.vy = (p.vy ?? 0) * k - (p.g ?? 14) * dt;
      p.x = (p.x ?? 0) + p.vx * dt;
      p.y = (p.y ?? 0) + p.vy * dt;
      p.z = (p.z ?? 0) + p.vz * dt;
      const s = p.s ?? 0.05;
      if (p.y < FLOOR_Y + s) {
        p.y = FLOOR_Y + s;
        p.vy *= -0.35;
        p.vx *= 0.6;
        p.w = (p.w ?? 0) * 0.5;
        p.u = (p.u ?? 0) * 0.5;
      }
      p.a = (p.a ?? 0) + (p.w ?? 0) * dt;
      p.b = (p.b ?? 0) + (p.u ?? 0) * dt;
      this.o.position.set(p.x, p.y, p.z);
      this.o.rotation.set(p.a, p.b, p.a * 0.5);
      const r = s * smoothstep(0, 0.25, p.l / (p.m ?? 1));
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z) || !Number.isFinite(r)) {
        p.l = 0; this.o.scale.setScalar(0); this.o.updateMatrix(); this.m.setMatrixAt(i, this.o.matrix); p.z0 = 1; return;
      }
      this.o.scale.set(r, r * (p.q ?? 1), r);
      this.o.updateMatrix();
      this.m.setMatrixAt(i, this.o.matrix);
    });
    this.m.instanceMatrix.needsUpdate = true;
  }
};
var CONFETTI_COLORS = [
  "#ff4f3a",
  "#ffc21f",
  "#fff4dc",
  "#3f7bff",
  "#ff5fa2",
  "#8a4dff",
  "#39d98a"
];
var BALLISTIC_GLSL = `uniform float uT,uGo;const float G=7.5;vec3 fly(vec3 p,vec3 v,float k,float t){float e=(1.-exp(-k*t))/k;return p+vec3(v.x*e,v.y*e-G/k*(t-e),v.z*e);}`;
var Confetti = class {
  constructor(scene, count = 300, ribbons = 14) {
    this.on = false;
    this.t = 0;
    this.fade = 0;
    this.end = 0;
    this.c = new THREE4.Color();
    this.n = count;
    this.m = ribbons;
    this.u = {
      uT: { value: 0 },
      uGo: { value: 0 },
      uFloor: { value: FLOOR_Y + 0.03 }
    };
    const g1 = new THREE4.InstancedBufferGeometry();
    g1.setAttribute(
      "position",
      new THREE4.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)
    );
    g1.setIndex([0, 1, 2, 0, 2, 3]);
    this.A = {
      aPos: makeInstAttr(g1, "aPos", new Float32Array(count * 4), 4),
      aVel: makeInstAttr(g1, "aVel", new Float32Array(count * 4), 4),
      aSpin: makeInstAttr(g1, "aSpin", new Float32Array(count * 4), 4),
      aCol: makeInstAttr(g1, "aCol", new Float32Array(count * 3), 3),
      aSize: makeInstAttr(g1, "aSize", new Float32Array(count * 3), 3)
    };
    this.a = new THREE4.Mesh(
      g1,
      new THREE4.ShaderMaterial({
        uniforms: this.u,
        side: THREE4.DoubleSide,
        transparent: true,
        toneMapped: false,
        vertexShader: `attribute vec4 aPos,aVel,aSpin;attribute vec3 aCol,aSize;varying vec3 vC;varying vec3 vN;varying float vA;${BALLISTIC_GLSL}uniform float uFloor;
        mat3 rot(vec3 a,float t){float c=cos(t),s=sin(t);vec3 k=a*(1.-c);return mat3(k.x*a+vec3(c,a.z*s,-a.y*s),k.y*a+vec3(-a.z*s,c,a.x*s),k.z*a+vec3(a.y*s,-a.x*s,c));}
        void main(){float t=uT-aPos.w;vec3 p=fly(aPos.xyz,aVel.xyz,aVel.w,max(t,0.));p.x+=sin(t*3.1+aSpin.w)*.16*smoothstep(.4,1.4,t);float down=step(p.y,uFloor+.05);p.y=max(p.y,uFloor+.02+aSize.z*.02);
        mat3 r=rot(normalize(aSpin.xyz),aSpin.w+t*(5.+abs(aSpin.x)*9.)*(1.-.7*smoothstep(.8,2.4,t)));vec3 q=position*vec3(aSize.xy,1.);q.z+=.25*aSize.x*position.x*position.x;q=mix(r*q,vec3(q.x,q.z,q.y),down*.85);
        vN=normalize(mix(r*vec3(-.5*position.x,0.,1.),vec3(0.,1.,0.),down*.85));vC=aCol;vA=uGo*smoothstep(0.,.05,t)*(1.-smoothstep(aSize.z+1.5,aSize.z+2.1,t));gl_Position=t>0.&&vA>.01?projectionMatrix*viewMatrix*vec4(p+q,1.):vec4(2.,2.,2.,1.);}`,
        fragmentShader: `varying vec3 vC,vN;varying float vA;void main(){vec3 N=normalize(vN);if(!gl_FrontFacing)N=-N;float d=abs(dot(N,normalize(vec3(-.4,.7,.6))));float s=pow(abs(dot(N,normalize(vec3(-.2,.45,.87)))),22.);gl_FragColor=vec4(vC*(.52+.62*d)+vec3(1.,.98,.9)*s*.75,vA);
        #include <colorspace_fragment>
        }`
      })
    );
    this.a.frustumCulled = false;
    this.a.renderOrder = 30;
    this.a.visible = false;
    scene.add(this.a);
    const segs = 34;
    const g2 = new THREE4.InstancedBufferGeometry();
    const pos = [];
    const idx = [];
    for (let i = 0; i <= segs; i++) {
      for (const s of [-1, 1]) pos.push(i / segs, s, 0);
    }
    for (let i = 0; i < segs; i++) {
      const o = i * 2;
      idx.push(o, o + 1, o + 2, o + 2, o + 1, o + 3);
    }
    g2.setAttribute("position", new THREE4.Float32BufferAttribute(pos, 3));
    g2.setIndex(idx);
    this.B = {
      aPos: makeInstAttr(g2, "aPos", new Float32Array(ribbons * 4), 4),
      aVel: makeInstAttr(g2, "aVel", new Float32Array(ribbons * 4), 4),
      aCol: makeInstAttr(g2, "aCol", new Float32Array(ribbons * 3), 3),
      aCurl: makeInstAttr(g2, "aCurl", new Float32Array(ribbons * 4), 4)
    };
    this.b = new THREE4.Mesh(
      g2,
      new THREE4.ShaderMaterial({
        uniforms: this.u,
        side: THREE4.DoubleSide,
        transparent: true,
        toneMapped: false,
        vertexShader: `attribute vec4 aPos,aVel,aCurl;attribute vec3 aCol;varying vec3 vC;varying float vA,vL;${BALLISTIC_GLSL}
        void main(){float s=position.x,t=uT-aPos.w,q=max(t-s*aCurl.w,0.);vec3 p=fly(aPos.xyz,aVel.xyz,aVel.w,q);float a=s*aCurl.y*6.2832+aCurl.z+t*3.,grow=smoothstep(.0,.5,t)*(.35+.65*s);p.x+=cos(a)*aCurl.x*grow;p.y+=sin(a)*aCurl.x*.45*grow;p.z+=sin(a)*aCurl.x*grow;
        vL=.62+.38*cos(a);vC=aCol;vA=uGo*(1.-smoothstep(2.,2.6,t));vec4 e=projectionMatrix*viewMatrix*vec4(p,1.);e.y+=position.y*.052*projectionMatrix[1][1]*(1.-.5*s);gl_Position=t>0.&&vA>.01?e:vec4(2.,2.,2.,1.);}`,
        fragmentShader: `varying vec3 vC;varying float vA,vL;void main(){gl_FragColor=vec4(vC*vL*1.12,vA);
        #include <colorspace_fragment>
        }`
      })
    );
    this.b.frustumCulled = false;
    this.b.renderOrder = 31;
    this.b.visible = false;
    scene.add(this.b);
  }
  fire(hw, { k = 1, calm = false } = {}) {
    const { aPos, aVel, aSpin, aCol, aSize } = this.A;
    const waves = k > 1 ? 3 : 1;
    const count = calm ? 46 : Math.min(this.n, k > 1 ? this.n : 190);
    const ribCount = calm ? 0 : k > 1 ? this.m : 8;
    this.t = 0;
    this.on = true;
    this.fade = 0;
    this.end = 3.4 + (waves - 1) * 0.42;
    this.u.uGo.value = 1;
    for (let i = 0; i < this.n; i++) {
      const side = i % 2 ? 1 : -1;
      const wv = i % waves;
      const r = Math.random();
      const z = lerp(-1.6, 3.6, r * r);
      const t0 = i < count ? wv * 0.42 + rand(0.07) + (side > 0 ? 0.085 : 0) : 1e6;
      const ang = rand(52, 86) * (Math.PI / 180);
      const spd = rand(7, 25) * (0.8 + 0.25 * r);
      const sz = rand(0.045, 0.1);
      if (calm) {
        aPos.setXYZW(i, rand(-hw, hw), rand(4.5, 7), z * 0.5, i < count ? rand(0.5) : 1e6);
        aVel.setXYZW(i, 0, -0.5, 0, 3.2);
      } else {
        aPos.setXYZW(i, side * (hw + 0.15), rand(-4.4, -3.7), z, t0);
        aVel.setXYZW(i, -side * Math.cos(ang) * spd * 0.62, Math.sin(ang) * spd, rand(-1.5, 1.5), rand(1.9, 3.1));
      }
      aSpin.setXYZW(i, rand(-1, 1), rand(-1, 1), rand(-1, 1) + 0.01, rand(6.28));
      this.c.set(CONFETTI_COLORS[Math.floor(rand(CONFETTI_COLORS.length))]);
      aCol.setXYZ(i, this.c.r, this.c.g, this.c.b);
      aSize.setXYZ(i, sz, sz * rand(0.55, 1.7), rand(1));
    }
    for (let i = 0; i < this.m; i++) {
      const side = i % 2 ? 1 : -1;
      const { aPos: bp, aVel: bv, aCol: bc, aCurl } = this.B;
      const ang = rand(56, 80) * (Math.PI / 180);
      const spd = rand(17, 27);
      bp.setXYZW(i, side * (hw + 0.1), -4.1, rand(-0.8, 1.8), i < ribCount ? i % waves * 0.42 + rand(0.12) : 1e6);
      bv.setXYZW(i, -side * Math.cos(ang) * spd * 0.6, Math.sin(ang) * spd, rand(-0.6, 0.6), rand(2.1, 2.7));
      this.c.set(CONFETTI_COLORS[(i * 3 + 1) % CONFETTI_COLORS.length]);
      bc.setXYZ(i, this.c.r, this.c.g, this.c.b);
      aCurl.setXYZW(i, rand(0.12, 0.24), rand(2.4, 4), rand(6.28), rand(0.24, 0.4));
    }
    for (const grp of [this.A, this.B]) {
      for (const attr of Object.values(grp)) attr.needsUpdate = true;
    }
  }
  clear() {
    if (this.on && !this.fade) this.fade = 1;
  }
  step(dt) {
    if (!this.on) return;
    this.t += dt;
    if (this.fade) {
      this.fade = Math.max(0, this.fade - dt * 3.4);
      this.u.uGo.value = this.fade;
      if (!this.fade) this.t = this.end + 1;
    }
    this.on = this.t < this.end;
    this.u.uT.value = this.t;
    this.a.visible = this.b.visible = this.on;
  }
};

// src/game/characters.ts
import * as THREE5 from "three";

// src/game/choreography.ts
var DEFAULT_SEATS = [-1, 1, 0];
var SWAP_ANIM = {
  wind: 100,
  front: 0.92,
  back: -0.82
};
var smooth01 = (t) => t * t * (3 - 2 * t);
var SwapQueue = class {
  constructor() {
    this.from = [...DEFAULT_SEATS];
    this.to = [...DEFAULT_SEATS];
    this.t0 = 0;
    this.dur = 0;
    this.arc = [0, 0, 0];
    this.z0 = [0, 0, 0];
    this.still = null;
    this.swaps = 0;
    this.set();
  }
  set(seats = DEFAULT_SEATS) {
    this.from = [...seats];
    this.to = [...seats];
    this.t0 = this.dur = 0;
    this.arc = [0, 0, 0];
    this.z0 = [0, 0, 0];
    this.still = null;
    this.swaps = 0;
    return this;
  }
  at(idx, now) {
    if (this.still) return this.still[idx];
    const k = this.dur ? smooth01(clamp((now - this.t0) / this.dur)) : 1;
    return {
      c: lerp(this.from[idx], this.to[idx], k),
      z: this.z0[idx] * (1 - k) + this.arc[idx] * Math.sin(Math.PI * k),
      k
    };
  }
  busy(now) {
    return !this.still && this.dur > 0 && now < this.t0 + this.dur;
  }
  swap(a, b, now, dur) {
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
  stop(now) {
    if (this.busy(now)) {
      this.still = [0, 1, 2].map((i) => this.at(i, now));
    }
  }
  home(now, dur = 220) {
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
  side(idx, now) {
    return Math.round(this.at(idx, now).c) + 0;
  }
};
var LANE_HYSTERESIS = 0.08;
function snapLane(xs, px, prev, spacing) {
  if (prev >= 0 && Math.abs(xs[prev] - px) <= spacing * (0.5 + LANE_HYSTERESIS)) {
    return prev;
  }
  let best = 0;
  for (let i = 1; i < xs.length; i++) {
    if (Math.abs(xs[i] - px) < Math.abs(xs[best] - px) - 1e-6) best = i;
  }
  return best;
}
function addGuests(beats, endT, delay, count, debut) {
  const start = delay + 0.45;
  const hooks = beats.filter(
    (b) => b.t >= start && b.t < endT - 0.42 && (b.act === "go" && (b.p ?? 0) > 0.85 || b.act === "strike" && b.dud)
  );
  const chosen = [];
  for (let i = 0; i < count; i++) {
    let t = hooks.length && Math.random() < 0.5 ? hooks[Math.floor(Math.random() * hooks.length)].t + rand(0, 0.12) : rand(start, endT - 0.3);
    if (chosen.some((prev) => Math.abs(prev - t) < 0.7)) {
      t = rand(start, endT - 0.3);
    }
    if (debut) t = delay + rand(0.5, 0.8) + i * 0.8;
    chosen.push(t);
    beats.push({
      t,
      act: "guest",
      side: Math.random() < 0.5 ? -1 : 1,
      shy: !debut && Math.random() < 1 / 6
    });
  }
  if (count === 2) {
    beats[beats.length - 1].side = -(beats[beats.length - 2].side ?? 1);
  }
  beats.sort((a, b) => a.t - b.t);
}
function planSolo({
  opening = false,
  calm = false,
  bluff = false,
  quick = false,
  delay = 0
} = {}) {
  const r = Math.random();
  let T;
  if (opening) T = rand(2, 3);
  else if (calm) T = quick ? rand(0.8, 1.7) : rand(1.1, 2.2);
  else if (bluff && r < 0.85) T = quick ? rand(1.35, 2.3) : rand(1.7, 2.9);
  else if (r < 0.1) T = rand(0.55, 1);
  else if (r < 0.8) T = rand(1, 3.3);
  else if (r < 0.95) T = rand(3.3, 4.6);
  else T = rand(4.6, 6.2);
  const beats = [];
  let cursor = delay;
  let pos = 0;
  T += delay;
  const push = (t, act, extra = {}) => beats.push({ t, act, ...extra });
  const endings = [
    {
      d: 0.2,
      w: 3,
      go: (t) => {
        push(t, "go", { p: 1.3, k: 620, z: 0.9 });
        push(t + 0.1, "strike");
      }
    },
    {
      d: 0.6,
      w: 2,
      go: (t) => {
        push(t, "go", { p: 0.35, k: 150 });
        push(t + 0.38, "go", { p: 1.3, k: 560, z: 0.9 });
        push(t + 0.5, "strike");
      }
    },
    {
      d: 0.95,
      w: 2,
      go: (t) => {
        push(t, "strike");
        push(t + 0.03, "flame", { on: 1 });
        push(t + 0.12, "go", { p: 1.3, k: 26, z: 1 });
      }
    },
    {
      d: 0.58,
      w: 2,
      go: (t) => {
        push(t, "go", { p: 1.08, k: 300 });
        push(t + 0.14, "strike");
        push(t + 0.36, "strike");
        push(t + 0.46, "go", { p: 1.3, k: 520, z: 0.9 });
        push(t + 0.56, "strike");
      }
    },
    {
      d: rand(0.7, 1.15),
      w: 2,
      go: (t, d) => {
        push(t, "go", { p: 0.98, k: 160 });
        push(t + 0.12, "strike");
        push(t + 0.15, "flame", { on: 1 });
        push(t + d - 0.15, "go", { p: 1.3, k: 520, z: 0.9 });
      }
    }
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
      n: "lean",
      d: [0.24, 0.5],
      w: 3,
      ok: () => pos < 0.6,
      go: () => {
        pos = rand(0.5, 0.8);
        push(cursor, "go", { p: pos, k: rand(40, 130) });
      }
    },
    {
      n: "close",
      d: [0.26, 0.55],
      w: 3,
      ok: () => pos > 0.3 && pos < 1,
      go: () => {
        pos = rand(0.94, 1.06);
        push(cursor, "go", { p: pos, k: rand(60, 320) });
      }
    },
    {
      n: "freeze",
      d: [0.28, 0.75],
      w: 2.2,
      ok: () => true,
      go: () => push(cursor, "freeze")
    },
    {
      n: "dud",
      d: [0.26, 0.42],
      w: 4,
      ok: () => pos > 0.45,
      go: () => push(cursor + 0.04, "strike", { dud: 1 })
    },
    {
      n: "duds",
      d: [0.42, 0.5],
      w: 1.5,
      ok: () => pos > 0.85,
      go: () => {
        push(cursor + 0.02, "strike", { dud: 1 });
        push(cursor + 0.22, "strike", { dud: 1 });
      }
    },
    {
      n: "tease",
      d: [0.55, 0.95],
      w: 3,
      ok: () => pos < 1,
      go: (d) => {
        pos = rand(0.45, 0.75);
        push(cursor, "strike");
        push(cursor + 0.03, "flame", { on: 1 });
        push(cursor + 0.06, "go", { p: pos, k: 60 });
        push(cursor + d - 0.14, "flame", { on: 0 });
      }
    },
    {
      n: "brush",
      d: [0.62, 0.9],
      w: 3,
      ok: () => pos > 0.4,
      go: (d) => {
        push(cursor, "strike");
        push(cursor + 0.03, "flame", { on: 1 });
        push(cursor + 0.12, "go", { p: 1, k: 380, z: 0.95 });
        push(cursor + d - 0.26, "go", { p: 0.05, k: 230 });
        push(cursor + d - 0.12, "flame", { on: 0 });
        pos = 0.05;
      }
    },
    {
      n: "back",
      d: [0.22, 0.42],
      w: 2,
      ok: () => pos > 0.6,
      go: () => {
        pos = rand(-0.2, 0.2);
        push(cursor, "go", { p: pos, k: rand(90, 240) });
      }
    },
    {
      n: "away",
      d: [0.5, 0.8],
      w: 1.1,
      ok: () => pos < 0.7,
      go: () => {
        pos = 0.1;
        push(cursor, "away");
      }
    },
    {
      n: "clack",
      d: [0.24, 0.34],
      w: 1,
      ok: () => pos < 0.8,
      go: (d) => {
        push(cursor, "lid", { on: 0 });
        push(cursor + d * 0.55, "lid", { on: 1 });
      }
    }
  ].filter(
    (m) => !calm || ["lean", "close", "freeze", "back", "clack", "dud"].includes(m.n)
  );
  let last = "";
  const runMove = (m, d) => {
    m.go(d);
    cursor += d;
    last = m.n;
  };
  const script = bluff ? Math.random() < 0.5 ? ["close", "dud", "brush"] : ["tease", "close", "dud"] : opening ? ["close", "dud"] : [];
  for (const name of script) {
    const m = moves.find((x) => x.n === name);
    if (!m) continue;
    const d = m.d[0] + 0.04;
    if (name === "close") pos = 0.5;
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
function planDuo({
  target,
  delay = 0,
  spice = 0,
  first = false,
  guests = 0,
  debut = false,
  quick = false,
  brisk = false
}) {
  const goalSide = target ? 1 : -1;
  const pace = lerp(1.22, 0.9, spice);
  const r = Math.random();
  let T;
  if (first) T = rand(2.5, 3.4);
  else if (brisk) T = quick ? rand(1.3, 2.3) : rand(1.5, 2.8);
  else if (r < 0.1) T = rand(0.8, 1.3);
  else if (r < 0.8) T = rand(1.3, 3.6);
  else if (r < 0.95) T = rand(3.6, 4.8);
  else T = rand(4.8, 6.2);
  if (guests && T < 2) T = rand(2, 3.8);
  if (debut) T = quick ? rand(2.1, 2.9) : rand(3, 4);
  T += delay;
  const beats = [];
  let cursor = delay;
  let pos = 0;
  let side = Math.random() < 0.5 ? -1 : 1;
  let broke = false;
  const push = (t, act, extra = {}) => beats.push({ t, act, s: side, ...extra });
  const flip = () => {
    side = -side;
    return side;
  };
  const endings = [
    {
      n: "direct",
      d: 0.3,
      w: 3,
      go: (t) => {
        push(t, "go", { s: goalSide, p: 1.3, k: 560, z: 0.9 });
        push(t + 0.2, "strike", { s: goalSide });
      }
    },
    {
      n: "bluff",
      d: 0.72,
      w: 2 + spice * 2,
      go: (t) => {
        push(t, "go", { s: -goalSide, p: 1.08, k: 380 });
        push(t + 0.2, "strike", { s: -goalSide, dud: 1 });
        push(t + 0.44, "go", { s: goalSide, p: 1.3, k: 560, z: 0.9 });
        push(t + 0.63, "strike", { s: goalSide });
      }
    },
    {
      n: "sweep",
      d: 0.95,
      w: 2,
      go: (t) => {
        push(t, "strike");
        push(t + 0.03, "flame", { on: 1 });
        push(t + 0.1, "go", { s: -goalSide, p: 1.02, k: 260 });
        push(t + 0.6, "go", { s: goalSide, p: 1.3, k: 330, z: 0.95 });
      }
    },
    {
      n: "stutter",
      d: 0.66,
      w: 2,
      go: (t) => {
        push(t, "go", { s: goalSide, p: 1.08, k: 360 });
        push(t + 0.2, "strike", { s: goalSide, dud: 1 });
        push(t + 0.42, "strike", { s: goalSide, dud: 1 });
        push(t + 0.52, "go", { s: goalSide, p: 1.3, k: 520, z: 0.9 });
        push(t + 0.6, "strike", { s: goalSide });
      }
    },
    {
      n: "linger",
      d: rand(0.75, 1.15),
      w: 2.5,
      go: (t, d) => {
        push(t, "go", { s: goalSide, p: 0.98, k: 190 });
        push(t + 0.12, "strike", { s: goalSide });
        push(t + 0.15, "flame", { s: goalSide, on: 1 });
        push(t + d - 0.16, "go", { s: goalSide, p: 1.3, k: 520, z: 0.9 });
      }
    }
  ].filter(
    (e) => e.d < T - delay - 0.1 && (!first || e.n === "direct" || e.n === "linger" || e.n === "sweep")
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
      n: "lean",
      d: [0.26, 0.5],
      w: 2.5,
      ok: () => pos < 0.6,
      go: () => {
        if (Math.random() < 0.5) flip();
        pos = rand(0.5, 0.8);
        push(cursor, "go", { p: pos, k: rand(60, 150) });
      }
    },
    {
      n: "close",
      d: [0.28, 0.5],
      w: 2.5,
      ok: () => pos > 0.3 && pos < 0.95,
      go: () => {
        pos = rand(0.95, 1.08);
        push(cursor, "go", { p: pos, k: rand(110, 340) });
      }
    },
    {
      n: "hop",
      d: [0.32, 0.52],
      w: 4,
      ok: () => pos > 0.45,
      go: () => {
        flip();
        pos = rand(0.92, 1.07);
        push(cursor, "go", { p: pos, k: rand(220, 420) });
      }
    },
    {
      n: "shuffle",
      d: [0.7, 0.95],
      w: 0.8 + spice * 2,
      ok: () => pos > 0.45,
      go: (d) => {
        for (let i = 0; i < 3; i++) {
          flip();
          pos = rand(0.8, 1);
          push(cursor + d * i / 3, "go", { p: pos, k: 420 });
        }
      }
    },
    {
      n: "freeze",
      d: [0.3, 0.7],
      w: 1.8,
      ok: () => pos > 0.4,
      go: () => push(cursor, "freeze")
    },
    {
      n: "dud",
      d: [0.3, 0.42],
      w: 4,
      ok: () => pos > 0.45,
      go: () => push(cursor + 0.04, "strike", { dud: 1 })
    },
    {
      n: "tease",
      d: [0.6, 0.95],
      w: 2,
      ok: () => pos < 1,
      go: (d) => {
        if (Math.random() < 0.5) flip();
        pos = rand(0.5, 0.8);
        push(cursor, "strike");
        push(cursor + 0.03, "flame", { on: 1 });
        push(cursor + 0.06, "go", { p: pos, k: 90 });
        push(cursor + d - 0.14, "flame", { on: 0 });
      }
    },
    {
      n: "past",
      d: [0.95, 1.2],
      w: 2.4,
      ok: () => pos > 0.4,
      go: (d) => {
        push(cursor, "strike");
        push(cursor + 0.03, "flame", { on: 1 });
        push(cursor + 0.12, "go", { p: 1, k: 380, z: 0.95 });
        flip();
        push(cursor + d * 0.45, "go", { p: 1, k: 300, z: 0.95 });
        pos = 0.2;
        push(cursor + d - 0.24, "go", { p: pos, k: 230 });
        push(cursor + d - 0.12, "flame", { on: 0 });
      }
    },
    {
      n: "back",
      d: [0.24, 0.42],
      w: 1.3,
      ok: () => pos > 0.6,
      go: () => {
        pos = rand(0, 0.25);
        push(cursor, "go", { p: pos, k: rand(90, 240) });
      }
    },
    {
      n: "clack",
      d: [0.26, 0.36],
      w: 0.8,
      ok: () => pos < 0.8,
      go: (d) => {
        push(cursor, "lid", { on: 0 });
        push(cursor + d * 0.55, "lid", { on: 1 });
      }
    },
    {
      n: "broken",
      d: [1.5, 1.7],
      w: 0.9 * (spice > 0.05 ? 1 : 0),
      ok: () => !broke,
      go: () => {
        broke = true;
        pos = 0.7;
        for (const t of [0, 0.2, 0.4]) push(cursor + t, "strike", { dud: 1 });
        push(cursor + 0.62, "sulk");
        push(cursor + 1.3, "perk");
      }
    }
  ].filter((m) => m.w > 0);
  let last = "";
  const runMove = (m, d) => {
    m.go(d);
    cursor += d;
    last = m.n;
  };
  if (first) {
    for (const name of ["lean", "dud", "hop"]) {
      const m = moves.find((x) => x.n === name);
      if (m && cursor + m.d[1] < endAt) runMove(m, m.d[1]);
    }
  }
  for (let i = 0; i < 30; i++) {
    const rem = endAt - cursor;
    const opts = moves.filter(
      (m) => m.n !== last && m.ok() && m.d[0] * pace <= rem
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
function planTrio({
  target,
  bombs = 3,
  lighters = 1,
  delay = 0,
  spice = 0,
  first = false,
  guests = 0,
  boss = false,
  seats = DEFAULT_SEATS,
  swaps = null
}) {
  const curSeats = [...seats];
  let swapsLeft = bombs === 3 && swaps ? swaps[0] + Math.floor(Math.random() * (swaps[1] - swaps[0] + 1)) : 0;
  const swapDur = lerp(0.36, 0.25, spice);
  const swapSlot = 0.3 + SWAP_ANIM.wind / 1e3 + swapDur + 0.16;
  const lanes = bombs === 3 ? [-1, 0, 1] : [-1, 1];
  const goalSeat = () => curSeats[target];
  const lIdx = Array.from({ length: lighters }, (_, i) => i);
  const pace = lerp(1.2, 0.9, spice);
  const solo = lighters === 1;
  const r = Math.random();
  let T;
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
  const atSeat = shuffled.slice(0, lighters);
  const home = [...atSeat];
  const prox = lIdx.map(() => 0);
  const beats = [];
  let cursor = delay;
  let broke = false;
  const push = (t, act, l, extra = {}) => beats.push({ t, act, l, s: atSeat[l] ?? void 0, ...extra });
  const anyL = () => Math.floor(Math.random() * lighters);
  const otherSeat = (l) => {
    const opts = lanes.filter((s) => s !== atSeat[l]);
    return opts[Math.floor(Math.random() * opts.length)];
  };
  const moveL = (t, l, toSeat, p, k, z) => {
    const occ = atSeat.indexOf(toSeat);
    if (occ >= 0 && occ !== l) {
      atSeat[occ] = atSeat[l];
      prox[occ] = Math.min(prox[occ], 0.55);
      push(t, "go", occ, { p: prox[occ], k: Math.min(k, 260), z: 0.85 });
    }
    atSeat[l] = toSeat;
    prox[l] = p;
    push(t, "go", l, { p, k, z });
  };
  const goalLighter = () => {
    const found = atSeat.indexOf(goalSeat());
    return found >= 0 ? found : anyL();
  };
  const endings = [
    {
      n: "direct",
      d: 0.32,
      w: 3,
      go: (t) => {
        const l = goalLighter();
        moveL(t, l, goalSeat(), 1.3, 540, 0.9);
        push(t + 0.22, "strike", l);
      }
    },
    {
      n: "bluff",
      d: 0.78,
      w: (solo ? 3 : 2) + spice * 2,
      go: (t) => {
        const l = goalLighter();
        const f = solo ? l : lIdx.filter((i) => i !== l)[Math.floor(Math.random() * (lighters - 1))];
        if (solo && atSeat[l] === goalSeat()) {
          moveL(t, l, otherSeat(l), 1.06, 400);
        } else {
          prox[f] = 1.06;
          push(t, "go", f, { p: 1.06, k: 380 });
        }
        push(t + 0.22, "strike", f, { dud: 1 });
        moveL(t + 0.46, l, goalSeat(), 1.3, 540, 0.9);
        push(t + 0.67, "strike", l);
      }
    },
    {
      n: "stutter",
      d: 0.7,
      w: 2,
      go: (t) => {
        const l = goalLighter();
        moveL(t, l, goalSeat(), 1.06, 360);
        push(t + 0.22, "strike", l, { dud: 1 });
        push(t + 0.44, "strike", l, { dud: 1 });
        push(t + 0.55, "go", l, { p: 1.3, k: 520, z: 0.9 });
        push(t + 0.63, "strike", l);
      }
    },
    {
      n: "linger",
      d: rand(0.78, 1.15),
      w: 2.2,
      go: (t, d) => {
        const l = goalLighter();
        moveL(t, l, goalSeat(), 0.98, 210);
        push(t + 0.14, "strike", l);
        push(t + 0.17, "flame", l, { on: 1 });
        push(t + d - 0.17, "go", l, { p: 1.3, k: 520, z: 0.9 });
      }
    },
    {
      n: "decoy",
      d: rand(0.86, 1.2),
      w: solo ? 0 : 2.2 * (lanes.length - 1),
      go: (t, d) => {
        const l = goalLighter();
        const f = lIdx.filter((i) => i !== l)[Math.floor(Math.random() * (lighters - 1))];
        if (atSeat[l] !== goalSeat()) moveL(t - 0.02, l, goalSeat(), rand(0.3, 0.6), 200);
        prox[f] = 0.98;
        push(t, "go", f, { p: 0.98, k: 210 });
        push(t + 0.14, "strike", f);
        push(t + 0.17, "flame", f, { on: 1 });
        push(t + d - 0.32, "go", l, { p: 1.3, k: 540, z: 0.9 });
        push(t + d - 0.1, "strike", l);
      }
    },
    {
      n: "sweep",
      d: 1,
      w: solo ? 2.2 * (lanes.length - 1) : 0,
      go: (t) => {
        const s0 = atSeat[0] === goalSeat() ? otherSeat(0) : atSeat[0] ?? -1;
        push(t, "strike", 0);
        push(t + 0.03, "flame", 0, { on: 1 });
        moveL(t + 0.1, 0, s0, 1, 300);
        moveL(t + 0.62, 0, goalSeat(), 1.3, 340, 0.95);
      }
    },
    {
      n: "chorus",
      d: 0.95,
      w: solo ? 0 : 1 + spice * 3,
      go: (t) => {
        const l = goalLighter();
        moveL(t - 0.02, l, goalSeat(), 0.7, 240);
        for (const i of lIdx) {
          push(t + 0.02 * i, "strike", i);
          push(t + 0.03 + 0.02 * i, "flame", i, { on: 1 });
          if (i !== l) prox[i] = 1;
          push(t + 0.24, "go", i, { p: 0.98, k: 200, z: 0.95 });
        }
        push(t + 0.76, "go", l, { p: 1.3, k: 460, z: 0.92 });
      }
    },
    {
      n: "sub",
      d: 1.75,
      w: solo || first ? 0 : 1.1,
      go: (t) => {
        const f = anyL();
        moveL(t, f, lanes[Math.floor(Math.random() * lanes.length)], 1.02, 260);
        for (const off of [0.24, 0.44, 0.64]) push(t + off, "strike", f, { dud: 1 });
        push(t + 0.84, "sulk", f);
        atSeat[f] = null;
        push(t + 1.2, "exit", f);
        let l = atSeat.indexOf(goalSeat());
        if (l < 0) {
          const rest = lIdx.filter((i) => i !== f);
          l = rest[Math.floor(Math.random() * rest.length)];
        }
        moveL(t + 1.42, l, goalSeat(), 1.3, 520, 0.9);
        push(t + 1.62, "strike", l);
      }
    }
  ].filter(
    (e) => e.w > 0 && e.d < T - delay - 0.1 - swapsLeft * swapSlot && (!first || ["direct", "linger"].includes(e.n))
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
      n: "lean",
      d: [0.24, 0.45],
      w: 2.5,
      ok: () => prox[cur] < 0.6,
      go: () => {
        prox[cur] = rand(0.5, 0.8);
        push(cursor, "go", cur, { p: prox[cur], k: rand(60, 150) });
      }
    },
    {
      n: "close",
      d: [0.28, 0.5],
      w: 2.6,
      ok: () => prox[cur] < 0.95,
      go: () => {
        prox[cur] = rand(0.95, 1.06);
        push(cursor, "go", cur, { p: prox[cur], k: rand(110, 340) });
      }
    },
    {
      n: "hop",
      d: [0.36, 0.56],
      w: solo ? 4.5 : 2 + spice,
      ok: () => true,
      go: () => moveL(cursor, cur, otherSeat(cur), rand(0.88, 1.05), rand(200, 380))
    },
    {
      n: "tour",
      d: [0.95, 1.2],
      w: solo && bombs === 3 ? 1 + spice * 2 : 0,
      ok: () => true,
      go: (d) => {
        const order = Math.random() < 0.5 ? lanes : [...lanes].reverse();
        order.forEach((s, i) => moveL(cursor + d * i / 3, 0, s, rand(0.86, 1), 400));
      }
    },
    {
      n: "freeze",
      d: [0.3, 0.65],
      w: 1.4,
      ok: () => true,
      go: () => {
        for (const i of lIdx) push(cursor, "freeze", i);
      }
    },
    {
      n: "dud",
      d: [0.28, 0.42],
      w: 3.6,
      ok: () => prox[cur] > 0.45,
      go: () => push(cursor + 0.04, "strike", cur, { dud: 1 })
    },
    {
      n: "duds",
      d: [0.45, 0.6],
      w: solo ? 0 : 1.5 + spice * 2,
      ok: () => true,
      go: () => {
        for (const i of lIdx) {
          if (prox[i] < 0.6) {
            prox[i] = 0.85;
            push(cursor, "go", i, { p: 0.85, k: 300 });
          }
          push(cursor + 0.12 + i * (Math.random() < 0.5 ? 0 : 0.1), "strike", i, { dud: 1 });
        }
      }
    },
    {
      n: "tease",
      d: [0.6, 0.95],
      w: 2,
      ok: () => prox[cur] < 1,
      go: (d) => {
        prox[cur] = rand(0.5, 0.8);
        push(cursor, "strike", cur);
        push(cursor + 0.03, "flame", cur, { on: 1 });
        push(cursor + 0.06, "go", cur, { p: prox[cur], k: 90 });
        push(cursor + d - 0.14, "flame", cur, { on: 0 });
      }
    },
    {
      n: "brush",
      d: [0.7, 0.95],
      w: 2,
      ok: () => true,
      go: (d) => {
        push(cursor, "strike", cur);
        push(cursor + 0.03, "flame", cur, { on: 1 });
        push(cursor + 0.12, "go", cur, { p: 1, k: 360, z: 0.95 });
        prox[cur] = 0.15;
        push(cursor + d - 0.24, "go", cur, { p: prox[cur], k: 230 });
        push(cursor + d - 0.12, "flame", cur, { on: 0 });
      }
    },
    {
      n: "unison",
      d: [1, 1.25],
      w: solo ? 0 : 0.8 + spice * 2.2,
      ok: () => true,
      go: (d) => {
        for (const i of lIdx) {
          const st = cursor + i * 0.05;
          push(st, "strike", i);
          push(st + 0.03, "flame", i, { on: 1 });
          push(st + 0.1, "go", i, { p: 0.98, k: 260, z: 0.95 });
          prox[i] = 0.2;
          push(cursor + d - 0.26, "go", i, { p: 0.2, k: 230 });
          push(cursor + d - 0.14, "flame", i, { on: 0 });
        }
      }
    },
    {
      n: "back",
      d: [0.22, 0.4],
      w: 1.1,
      ok: () => prox[cur] > 0.6,
      go: () => {
        prox[cur] = rand(0, 0.25);
        push(cursor, "go", cur, { p: prox[cur], k: rand(90, 240) });
      }
    },
    {
      n: "broken",
      d: [1.5, 1.75],
      w: first ? 0 : 0.9,
      ok: () => !broke,
      go: () => {
        broke = true;
        const p = prox[cur] = 0.7;
        push(cursor, "go", cur, { p, k: 260 });
        for (const off of [0.1, 0.3, 0.5]) push(cursor + off, "strike", cur, { dud: 1 });
        push(cursor + 0.72, "sulk", cur);
        push(cursor + 1.35, "perk", cur);
      }
    }
  ].filter((m) => m.w > 0);
  let remSwaps = swapsLeft;
  const swapMove = {
    n: "swap",
    go: () => {
      const pair = [
        [-1, 0],
        [0, -1],
        [0, 1],
        [1, 0]
      ][Math.floor(Math.random() * 4)];
      const a = curSeats.indexOf(pair[0]);
      const b = curSeats.indexOf(pair[1]);
      const atT = cursor + 0.3;
      let l = atSeat.indexOf(pair[0]);
      if (l < 0) l = cur;
      if (atSeat[l] !== pair[0]) moveL(cursor, l, pair[0], 0.97, 320);
      else {
        prox[l] = 0.97;
        push(cursor, "go", l, { p: 0.97, k: 300 });
      }
      push(atT, "swap", l, { a, b, dur: swapDur * 1e3 });
      for (const i of lIdx) {
        if (atSeat[i] === pair[0] || atSeat[i] === pair[1]) {
          prox[i] = 0.2;
          push(atT + 0.03, "go", i, { p: 0.2, k: 210 });
        }
      }
      curSeats[a] = pair[1];
      curSeats[b] = pair[0];
      remSwaps--;
    }
  };
  let last = "";
  const run = (m, d) => {
    m.go(d);
    cursor += d;
    last = m.n;
  };
  if (first) {
    for (const name of remSwaps ? ["close"] : ["close", "dud", "hop"]) {
      const m = moves.find((x) => x.n === name);
      if (m && cursor + m.d[1] < endAt - remSwaps * swapSlot) run(m, m.d[1]);
    }
  }
  if (boss && endAt - cursor > 1.2 + remSwaps * swapSlot) {
    const u = moves.find((x) => x.n === "unison");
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

// src/game/characters.ts
var SPHERE_GEO = new THREE5.SphereGeometry(1, 32, 24);
var WHITE_EYE_MAT = new THREE5.MeshPhysicalMaterial({
  color: "#fffaf0",
  roughness: 0.22,
  clearcoat: 1,
  clearcoatRoughness: 0.12
});
var PUPIL_MAT = new THREE5.MeshPhysicalMaterial({
  color: "#0b0b10",
  roughness: 0.15,
  clearcoat: 1,
  clearcoatRoughness: 0.12
});
var GLINT_MAT = new THREE5.MeshBasicMaterial({ color: "#ffffff" });
var glossMat = (color, extra = {}) => new THREE5.MeshPhysicalMaterial({
  color,
  roughness: 0.34,
  clearcoat: 1,
  clearcoatRoughness: 0.12,
  ...extra
});
var makeGroup = (parent, pos = [0, 0, 0]) => {
  const g = new THREE5.Group();
  g.position.set(pos[0], pos[1], pos[2]);
  parent.add(g);
  return g;
};
var addPart = (parent, geo, mat, pos = [0, 0, 0], scale = null, castShadow = true) => {
  const m = new THREE5.Mesh(geo, mat);
  m.position.set(pos[0], pos[1], pos[2]);
  if (scale) m.scale.set(scale[0], scale[1], scale[2]);
  m.castShadow = castShadow;
  m.receiveShadow = true;
  parent.add(m);
  return m;
};
var COWARD_STYLES = [
  { who: "c0", color: "#a3202c", lid: "#d2444a" },
  { who: "c1", color: "#1f3f9e", lid: "#4a72d8" },
  { who: "c2", color: "#571f8a", lid: "#8a4cc4" }
];
var COWARD_TRAITS = [
  { calm: "cheeks", scared: "up", mouth: "gasp", wide: 1.12, pup: 0.5, duck: 0.04, worry: 0.95, blush: true },
  { calm: "nibble", scared: "eyes", mouth: "teeth", wide: 1.02, pup: 0.75, duck: 0.12, worry: 0.75, bags: true },
  { calm: "belly", scared: "head", mouth: "teeth", wide: 1.06, pup: 0.6, duck: 0.3, worry: 0.6, plaster: true }
];
var POSES = {
  side: (s) => [s, -0.3, 0.36],
  nibble: (s) => [s * 0.2, -0.44, 1.02],
  eyes: (s) => [s * 0.36, 0.2, 1.1],
  up: (s) => [s, 0.72, 0.42],
  cheeks: (s) => [s * 0.66, -0.2, 0.86],
  head: (s) => [s * 0.56, 0.7, 0.74],
  wipe: (s, d) => s === d ? [s * 0.5, 0.66, 0.98] : [s, -0.3, 0.36],
  peek: (s, d) => s === d ? [s * 0.36, 0.2, 1.1] : [s * 0.52, -0.3, 1.02],
  belly: (s) => [s * 0.42, -0.5, 0.95],
  hug: (s, d) => [d * 0.86, s * 0.22 - 0.18, 0.62],
  pump: (s) => [s * 0.86, -0.2, 0.62]
};
var Bomb = class {
  constructor(scene, side = -1, style = null) {
    this.eyes = [];
    this.lookX = new Spring(0, 140, 0.8);
    this.lookY = new Spring(0, 140, 0.8);
    this.lidU = new Spring(0.2, 260, 0.85);
    this.lidL = new Spring(0, 220, 0.85);
    this.pup = new Spring(1, 200, 0.6);
    this.peek = new Spring(0, 240, 0.8);
    this.wide = new Spring(1, 200, 0.5);
    this.sq = new Spring(0, 260, 0.32);
    this.tilt = new Spring(0, 70, 0.28);
    this.pz = new Spring(0, 110, 0.9);
    this.yaw = new Spring(0, 120, 0.8);
    this.duck = new Spring(0, 220, 0.55);
    this.hopV = 0;
    this.hop = 0;
    this.landed = 0;
    this.fear = 0;
    this.swell = 0;
    this.blinkT = 1.2;
    this.blink = 0;
    this.t = 0;
    this.shy = 0;
    this.capPop = null;
    this.sweat = 0;
    this.who = style ? style.who : side < 0 ? "left" : "right";
    setSootOwner(this.who);
    this.side = side;
    const ek = this.ek = style ? 1.16 : 1;
    const eyeDeg = style ? 18.5 : 21;
    const bodyMat = registerSoot(
      new THREE5.MeshPhysicalMaterial({
        color: style ? style.color : "#0c0d12",
        roughness: 0.27,
        clearcoat: 1,
        clearcoatRoughness: 0.05
      })
    );
    const lidMat = this.lidM = registerSoot(
      new THREE5.MeshPhysicalMaterial({
        color: style ? style.lid : "#23252e",
        roughness: 0.4,
        clearcoat: 0.6,
        clearcoatRoughness: 0.2
      })
    );
    const neckMat = registerSoot(
      new THREE5.MeshPhysicalMaterial({
        color: "#3a3e49",
        metalness: 0.85,
        roughness: 0.3,
        clearcoat: 0.6
      })
    );
    const brass = registerSoot(
      new THREE5.MeshPhysicalMaterial({
        color: "#f0b64a",
        metalness: 1,
        roughness: 0.25
      })
    );
    const white = this.white = new THREE5.MeshPhysicalMaterial({
      color: "#fffaf0",
      roughness: 0.22,
      clearcoat: 1,
      emissive: "#fffaf0",
      emissiveIntensity: 0.12
    });
    const pupilMat = new THREE5.MeshPhysicalMaterial({
      color: "#08080a",
      roughness: 0.12,
      clearcoat: 1
    });
    this.g = new THREE5.Group();
    scene.add(this.g);
    this.body = new THREE5.Group();
    this.g.add(this.body);
    this.g.position.set(0, FLOOR_Y, 0);
    this.body.position.y = BOMB_R;
    this.body.add(makeMesh(new THREE5.SphereGeometry(BOMB_R, 72, 54), bodyMat));
    this.cap = new THREE5.Group();
    this.body.add(this.cap);
    const ring = (y, d) => {
      const pts = [];
      for (let i = 0; i < 48; i++) {
        const a = -(i / 48) * Math.PI * 2;
        pts.push([Math.cos(a) * d * 0.5, y, Math.sin(a) * d * 0.5]);
      }
      return pts;
    };
    this.cap.add(
      makeMesh(
        loft([
          ring(0.86, 0.78),
          ring(0.94, 0.82),
          ring(0.965, 0.8),
          ring(0.97, 0.7),
          ring(1.1, 0.66),
          ring(1.13, 0.6),
          ring(1.135, 0.42),
          ring(1.07, 0.36),
          ring(1.05, 0.02)
        ]),
        neckMat
      )
    );
    const brassPts = [];
    for (let i = 0; i < 48; i++) {
      const a = i / 48 * Math.PI * 2;
      brassPts.push([Math.cos(a) * 0.41, Math.sin(a) * 0.41, 0]);
    }
    const brassRing = tubeAlong(brassPts, 0.035, { seg: 12, loop: true });
    brassRing.rotateX(-Math.PI / 2);
    this.cap.add(makeMesh(brassRing, brass, [0, 0.965, 0]));
    for (const s of [-1, 1]) {
      const e = new THREE5.Group();
      const yaw = s * eyeDeg * DEG;
      const pitch = 13 * DEG;
      const n = v3(
        Math.sin(yaw) * Math.cos(pitch),
        Math.sin(pitch),
        Math.cos(yaw) * Math.cos(pitch)
      );
      e.position.copy(n).multiplyScalar(BOMB_R * 0.965);
      e.lookAt(n.clone().multiplyScalar(4));
      this.body.add(e);
      const ball = new THREE5.Group();
      ball.scale.set(0.225 * ek, 0.3 * ek, 0.11);
      e.add(ball);
      ball.add(makeMesh(new THREE5.SphereGeometry(1, 40, 28), white, null, false));
      const pu = new THREE5.Group();
      e.add(pu);
      const pm = makeMesh(new THREE5.SphereGeometry(1, 28, 18), pupilMat, null, false);
      pm.scale.set(0.105, 0.13, 0.045);
      pu.add(pm);
      const gl = new THREE5.Mesh(new THREE5.SphereGeometry(0.03, 14, 10), GLINT_MAT);
      gl.position.set(-0.035, 0.05, 0.04);
      pu.add(gl);
      const makeLid = () => {
        const lidGeo = new THREE5.SphereGeometry(1.07, 40, 16, 0, Math.PI * 2, 0, Math.PI / 2);
        const lm = makeMesh(lidGeo, lidMat, null, false);
        const wrap = new THREE5.Group();
        wrap.scale.set(0.225 * ek, 0.3 * ek, 0.125);
        wrap.add(lm);
        e.add(wrap);
        return lm;
      };
      this.eyes.push({ e, gl, ball, pu, pm, up: makeLid(), lo: makeLid(), s });
    }
    this.px = new Spring(side > 0 ? DUO.bomb : 0, 110, 0.8);
    this.lean = new Spring(side > 0 ? DUO.lean : 0, 90, 0.6);
    this.full = style ? TRIO.coward : side < 0 ? 1 : 0.97;
    this.size = new Spring(this.full, 90, 0.9);
    const dropMat = new THREE5.MeshPhysicalMaterial({
      color: "#bfefff",
      roughness: 0.04,
      clearcoat: 1,
      transparent: true,
      opacity: 0.9
    });
    const dropGeo = new THREE5.SphereGeometry(1, 14, 12);
    this.beads = [
      [-0.62, 0],
      [0.66, 0.45],
      [0.5, 0.8]
    ].map(([bx, bt]) => {
      const m = makeMesh(dropGeo, dropMat, null, false);
      m.visible = false;
      this.body.add(m);
      return { m, x: bx, t: bt };
    });
    setSootOwner("tools");
  }
  lookAt(x, y) {
    this.lookX.t = clamp((x - this.px.x) * 0.42, -1, 1);
    this.lookY.t = clamp((y + 2.9) * 0.24, -1, 1);
  }
  jump(vy) {
    if (this.hop <= 1e-3) this.hopV = vy;
  }
  step(dt) {
    this.t += dt;
    const e = this.t;
    for (const sp of [
      this.lookX,
      this.lookY,
      this.lidU,
      this.lidL,
      this.pup,
      this.peek,
      this.wide,
      this.sq,
      this.tilt,
      this.px,
      this.lean,
      this.size,
      this.pz,
      this.yaw,
      this.duck
    ]) {
      sp.step(dt);
    }
    this.hopV -= 26 * dt;
    this.hop += this.hopV * dt;
    if (this.hop < 0) {
      this.landed = -this.hopV;
      if (this.hopV < -0.8) this.sq.v -= this.hopV * -0.35;
      this.hop = 0;
      this.hopV = 0;
    }
    if (this.fear < 0.8) this.blinkT -= dt;
    if (this.blinkT < 0) {
      this.blink = 1;
      this.blinkT = rand(1.4, 3.8);
    }
    this.blink = Math.max(0, this.blink - dt * 7);
    const bl = Math.sin(clamp(this.blink) * Math.PI);
    const breath = Math.sin(e * 2.1) * 8e-3;
    const squash = clamp(this.sq.x + breath, -0.3, 0.3) - clamp(this.duck.x, -0.2, 0.7) * 0.42;
    const sc = (1 + this.swell) * this.size.x * (1 - clamp(this.duck.x) * 0.06);
    this.body.scale.set((1 - squash * 0.5) * sc, (1 + squash) * sc, (1 - squash * 0.5) * sc);
    this.body.position.y = BOMB_R * (1 + squash) * sc;
    const a = this.fear;
    this.g.position.set(this.px.x + noise1D(e * 34, 41) * 0.022 * a, FLOOR_Y + this.hop, this.pz.x);
    this.body.rotation.z = this.lean.x;
    this.g.rotation.z = this.tilt.x + noise1D(e * 29, 42) * 0.018 * a;
    this.body.rotation.y = this.yaw.x + this.lookX.x * 0.1;
    this.body.rotation.x = -this.lookY.x * 0.07;
    const lidU = clamp(this.lidU.x + bl, 0, 1);
    const lidL = clamp(this.lidL.x, 0, 1);
    for (const eye of this.eyes) {
      const f = this.wide.x * this.ek;
      eye.ball.scale.set(0.225 * f, 0.3 * f, 0.11);
      eye.pu.position.set(
        (this.lookX.x * 0.085 + eye.s * -0.012) * this.ek,
        this.lookY.x * 0.125 * this.ek + noise1D(e * 22, 43) * 6e-3 * a,
        0.082 - (this.lookX.x ** 2 + this.lookY.x ** 2) * 0.012
      );
      const u = this.pup.x * this.ek;
      eye.pm.scale.set(0.105 * u, 0.13 * u, 0.045);
      const d = eye.s > 0 ? Math.max(lidU, clamp(this.peek.x)) : lidU;
      eye.up.parent.scale.set(0.232 * f, 0.31 * f, 0.125);
      eye.up.rotation.x = lerp(-1.62, 0.98, d);
      eye.pu.position.z -= 0.055 * (clamp((d - 0.1) / 0.7) ** 2 * (3 - 2 * clamp((d - 0.1) / 0.7)));
      eye.gl.visible = d < 0.62;
      eye.up.parent.rotation.z = eye.s * lerp(0, -0.12, d);
      eye.lo.rotation.x = Math.PI + lerp(1.62, -0.15, lidL);
      eye.up.visible = d > 0.02;
      eye.lo.visible = lidL > 0.02;
    }
    for (const b of this.beads) {
      if (this.sweat > 0.02 || b.t % 1 > 0.05) {
        b.t += dt * (0.55 + 0.25 * b.x);
      } else {
        b.m.visible = false;
        continue;
      }
      const p = b.t % 1;
      const y = lerp(0.95, -0.35, p * p * 0.9 + p * 0.1);
      const rad = BOMB_R * 1.012;
      const ringR = Math.sqrt(Math.max(0, 1 - y * y * 0.6));
      const ss = (p < 0.22 ? p / 0.22 : p > 0.86 ? (1 - p) / 0.14 : 1) * Math.max(this.sweat, 0.4);
      b.m.visible = ss > 0.03;
      const mx = b.x * ringR * 1.05;
      b.m.position.set(
        mx * rad,
        y * rad * 0.72,
        Math.sqrt(Math.max(0.02, 1 - mx * mx - (y * 0.72) ** 2)) * rad
      );
      b.m.scale.set(0.06 * ss, 0.088 * ss, 0.05 * ss);
      b.m.rotation.z = mx * 0.3;
    }
    if (this.capPop) {
      this.capPop.v.y -= 15 * dt;
      this.cap.position.addScaledVector(this.capPop.v, dt);
      this.cap.rotation.x += this.capPop.w * dt;
      this.cap.rotation.z += this.capPop.w * 0.7 * dt;
    }
  }
  get x() {
    return this.g.position.x;
  }
  neck(out, upOut) {
    this.g.updateMatrixWorld();
    if (upOut) {
      const m = this.body.matrixWorld.elements;
      const len = Math.hypot(m[4], m[5], m[6]) || 1;
      upOut[0] = m[4] / len;
      upOut[1] = m[5] / len;
      upOut[2] = m[6] / len;
    }
    return out.set(0, 1.06, 0).applyMatrix4(this.body.matrixWorld);
  }
  popCap() {
    this.capPop = { v: v3(rand(1.6, 2.6), rand(9, 11), rand(-1, -3)), w: rand(9, 14) };
  }
  restore() {
    this.capPop = null;
    this.cap.position.set(0, 0, 0);
    this.cap.rotation.set(0, 0, 0);
    this.swell = 0;
    this.fear = 0;
    this.sweat = 0;
    this.duck.to(0);
    this.yaw.to(0);
    this.pz.to(0);
    this.shy = 0;
    this.g.visible = true;
  }
};
var MiniEye = class {
  constructor(parent, pos, r, lidMat) {
    this.g = makeGroup(parent, pos);
    this.r = r;
    addPart(this.g, SPHERE_GEO, WHITE_EYE_MAT, [0, 0, 0], [r, r * 1.18, r * 0.62], false);
    this.pu = makeGroup(this.g, [0, 0, r * 0.5]);
    this.pm = addPart(this.pu, SPHERE_GEO, PUPIL_MAT, [0, 0, 0], [r * 0.48, r * 0.58, r * 0.22], false);
    const gl = new THREE5.Mesh(SPHERE_GEO, GLINT_MAT);
    gl.scale.setScalar(r * 0.13);
    gl.position.set(-r * 0.16, r * 0.22, r * 0.2);
    this.pu.add(gl);
    const lid = makeGroup(this.g);
    lid.scale.set(r * 1.06, r * 1.25, r * 0.74);
    this.lm = new THREE5.Mesh(new THREE5.SphereGeometry(1, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2), lidMat);
    lid.add(this.lm);
  }
  set(lx, ly, wide, pup, lid) {
    const r = this.r;
    this.g.scale.setScalar(wide);
    this.pu.position.set(clamp(lx, -1, 1) * r * 0.42, clamp(ly, -1, 1) * r * 0.45, r * 0.5);
    this.pm.scale.set(r * 0.48 * pup, r * 0.58 * pup, r * 0.22);
    this.lm.visible = lid > 0.02;
    this.lm.rotation.x = lerp(-1.6, 0.9, lid);
  }
};
var Visitor = class {
  constructor(scene) {
    this.x = new Spring(0, 90, 0.62);
    this.y = new Spring(0, 90, 0.7);
    this.rz = new Spring(0, 90, 0.5);
    this.here = false;
    this.t = 0;
    this.was = 0;
    this.gone = 0;
    this.side = 1;
    this.home = [0, 0];
    this.away = [0, 0];
    this.shy = false;
    this.z = -0.95;
    this.g = new THREE5.Group();
    this.g.visible = false;
    scene.add(this.g);
  }
  come(side, home, away, shy) {
    this.side = side;
    this.home = home;
    this.away = away;
    this.shy = shy;
    this.t = 0;
    this.was = 0;
    this.gone = 0;
    this.here = true;
    this.g.visible = true;
    this.x.set(away[0]);
    this.y.set(away[1]);
    this.x.to(home[0], 95, 0.6);
    this.y.to(home[1], 95, 0.7);
    this.rz.set(-side * 0.5).to(0, 80, 0.42);
    this.start();
  }
  go(k = 70) {
    if (!this.gone) {
      this.gone = 1e-6;
      this.x.to(this.away[0], k, 1);
      this.y.to(this.away[1], k, 1);
    }
  }
  hide() {
    this.here = false;
    this.g.visible = false;
  }
  at(time, fn) {
    if (this.was < time && this.t >= time) fn();
  }
  start() {
  }
  act(_dt, _look) {
  }
  step(dt, look) {
    this.was = this.t;
    this.t += dt;
    if (this.gone) this.gone += dt;
    this.act(dt, look);
    this.g.position.set(this.x.step(dt), this.y.step(dt), this.z);
    this.g.rotation.z = this.rz.step(dt);
    if (this.gone > 0.2 && Math.abs(this.x.x - this.away[0]) < 0.12 || this.gone > 1.6) {
      this.hide();
    }
  }
};
var DuckVisitor = class extends Visitor {
  constructor(scene) {
    super(scene);
    this.down = new Spring(0, 420, 0.5);
    this.ear = [new Spring(0, 200, 0.5), new Spring(0, 200, 0.5)];
    this.duck = new Spring(0, 160, 0.6);
    this.wide = 1;
    this.z = -0.95;
    const b = this.b = makeGroup(this.g);
    const yel = glossMat("#ffd21f");
    const org = glossMat("#ff7f1a");
    const pink = glossMat("#ff3f86", { roughness: 0.25 });
    const lens = glossMat("#9fe9ff", {
      roughness: 0.05,
      transparent: true,
      opacity: 0.42,
      depthWrite: false
    });
    addPart(b, SPHERE_GEO, yel, [0, -0.42, -0.02], [0.52, 0.44, 0.44]);
    const head = this.head = makeGroup(b, [0, 0.28, 0.02]);
    addPart(head, SPHERE_GEO, yel, [0, 0, 0], [0.43, 0.41, 0.41]);
    for (const [x, y, rz] of [
      [0, 0.44, 0.1],
      [0.07, 0.42, -0.6],
      [-0.06, 0.42, 0.75]
    ]) {
      addPart(head, SPHERE_GEO, yel, [x, y, 0], [0.045, 0.13, 0.05]).rotation.z = rz;
    }
    const up = makeGroup(head, [0, -0.1, 0.34]);
    addPart(up, SPHERE_GEO, org, [0, 0.02, 0.1], [0.2, 0.06, 0.2]);
    this.lo = makeGroup(head, [0, -0.13, 0.33]);
    addPart(this.lo, SPHERE_GEO, org, [0, -0.03, 0.08], [0.165, 0.045, 0.17]);
    this.eyes = [-1, 1].map((s) => new MiniEye(head, [s * 0.155, 0.1, 0.345], 0.105, yel));
    const gog = this.gog = makeGroup(head);
    const lp = [];
    const strap = [];
    for (let i = 0; i < 36; i++) {
      const a = i / 36 * Math.PI * 2;
      lp.push([Math.cos(a) * 0.155, Math.sin(a) * 0.165, 0]);
      strap.push([Math.cos(a) * 0.425, Math.sin(a) * 0.425, 0]);
    }
    const ringGeo = tubeAlong(lp, 0.036, { seg: 12, loop: true });
    for (const s of [-1, 1]) {
      const p = makeGroup(gog, [s * 0.168, 0.1, 0.42]);
      p.rotation.y = s * 0.3;
      addPart(p, ringGeo, pink);
      const gl = new THREE5.Mesh(new THREE5.CircleGeometry(0.15, 28), lens);
      gl.renderOrder = 3;
      p.add(gl);
    }
    addPart(gog, SPHERE_GEO, pink, [0, 0.11, 0.455], [0.05, 0.026, 0.03], false);
    const strapGeo = tubeAlong(strap, 0.032, { seg: 10, loop: true, flat: 1.7 });
    strapGeo.rotateX(Math.PI / 2);
    addPart(gog, strapGeo, pink, [0, 0.08, 0]);
    this.wings = [-1, 1].map((s) => {
      const w = makeGroup(b, [s * 0.44, -0.2, 0.08]);
      addPart(w, SPHERE_GEO, yel, [0, -0.25, 0], [0.12, 0.3, 0.2]);
      return w;
    });
  }
  start() {
    this.down.set(0);
    this.ear[0].set(0);
    this.ear[1].set(0);
    this.duck.set(0);
    this.wide = 1;
  }
  act(dt, look) {
    const i = this.t;
    if (this.shy) {
      this.at(0.55, () => {
        this.down.to(1);
        this.sfx.squeak();
      });
      this.at(0.75, () => this.go(120));
    } else {
      this.at(0.3, () => this.duck.v += 1.5);
      this.at(0.62, () => {
        this.down.to(1, 520, 0.42);
        this.sfx.squeak();
        this.duck.to(0.12);
      });
      this.at(0.86, () => {
        this.ear.forEach((e) => e.to(1));
        this.duck.to(0.3);
      });
      this.at(1.75, () => {
        this.ear[this.side < 0 ? 1 : 0].to(0.66, 60, 0.9);
        this.duck.to(0.1, 60, 0.9);
      });
      this.at(2.15, () => {
        this.ear[this.side < 0 ? 1 : 0].to(1);
        this.duck.to(0.42);
      });
      this.at(2.4, () => this.go());
    }
    const s = this.down.step(dt);
    const d = this.duck.step(dt);
    const jit = s * (this.gone ? 0.4 : 1);
    this.wide = damp(this.wide, i > 0.4 ? 1.22 : 1, 14, dt);
    this.gog.position.y = lerp(0.24, 0, s);
    this.gog.rotation.x = lerp(-0.42, 0, s);
    this.gog.position.z = lerp(-0.1, 0, s);
    this.wings.forEach((w, idx) => {
      const sign = idx ? 1 : -1;
      const e = this.ear[idx].step(dt);
      w.rotation.z = sign * (lerp(0.25, 2.72, e) + Math.sin(i * 9 + idx) * 0.08 * (1 - e));
      w.position.y = lerp(-0.2, -0.02, clamp(e));
      w.position.z = lerp(0.08, 0.16, clamp(e));
    });
    this.head.position.y = 0.28 - d * 0.3 + noise1D(i * 26, 71) * 0.012 * jit;
    this.head.rotation.set(d * 0.12, -this.side * 0.42, noise1D(i * 23, 72) * 0.03 * jit - this.side * 0.05);
    this.b.rotation.y = -this.side * 0.25;
    this.lo.rotation.x = clamp(s) * (0.35 + 0.12 * Math.sin(i * 40));
    this.b.scale.y = 1 - d * 0.12;
    const lid = this.ear[0].x > 0.7 && this.ear[1].x > 0.7 ? 0.35 : i < 0.35 ? 0.3 : 0;
    for (const eye of this.eyes) eye.set(look.x, look.y, this.wide, lerp(1, 0.55, clamp(s)), lid);
  }
};
var CrabVisitor = class extends Visitor {
  constructor(scene) {
    super(scene);
    this.legs = [];
    this.rise = new Spring(0, 40, 0.75);
    this.guard = new Spring(1, 180, 0.6);
    this.jabs = [new Spring(0, 520, 0.55), new Spring(0, 520, 0.55)];
    this.scared = 0;
    this.z = -0.95;
    const b = this.b = makeGroup(this.g);
    const pink = glossMat("#ff86a8");
    const dark = glossMat("#e85a86");
    const blue = glossMat("#2a55f0", { roughness: 0.28 });
    const cream = glossMat("#fff6e2");
    const cloth = new THREE5.MeshPhysicalMaterial({ color: "#ffffff", roughness: 0.8, side: THREE5.DoubleSide });
    addPart(b, SPHERE_GEO, pink, [0, 0, 0], [0.52, 0.35, 0.36]);
    addPart(b, SPHERE_GEO, dark, [0, -0.1, 0.02], [0.47, 0.27, 0.35]);
    for (const [x, y] of [
      [-0.2, 0.2],
      [0.02, 0.26],
      [0.22, 0.17]
    ]) {
      addPart(b, SPHERE_GEO, dark, [x, y, 0.24], [0.045, 0.035, 0.03], false);
    }
    this.mouth = addPart(
      b,
      tubeAlong(
        Array.from({ length: 9 }, (_, i) => {
          const a = lerp(0.35, Math.PI - 0.35, i / 8);
          return [Math.cos(a) * 0.1, Math.sin(a) * 0.055, 0];
        }),
        0.017,
        { seg: 8 }
      ),
      PUPIL_MAT,
      [0, -0.13, 0.36],
      null,
      false
    );
    this.eyes = [-1, 1].map((s) => {
      const k = makeGroup(b, [s * 0.16, 0.27, 0.12]);
      k.rotation.z = -s * 0.14;
      addPart(k, roundedBox(-0.05, 0.22, 0.07, 0.07, { r: 0.02, n: 2, seg: 16 }), pink);
      return { k, e: new MiniEye(k, [0, 0.32, 0.02], 0.13, pink) };
    });
    for (const s of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const leg = makeGroup(b, [s * (0.22 + i * 0.1), -0.22, 0.06 - i * 0.05]);
        addPart(
          leg,
          tubeAlong(
            [
              [0, 0, 0],
              [s * 0.1, -0.06, 0],
              [s * 0.15, -0.17, 0],
              [s * 0.13, -0.28, 0]
            ],
            [0.045, 0.045, 0.035, 0.015],
            { seg: 10 }
          ),
          dark
        );
        this.legs.push(leg);
      }
    }
    this.arms = [-1, 1].map((s) => {
      const a = makeGroup(b, [s * 0.44, 0.02, 0.12]);
      addPart(a, roundedBox(0, 0.34, 0.11, 0.11, { r: 0.03, n: 2, seg: 16 }), pink).rotation.z = -s * 0.7;
      const f = makeGroup(a, [s * 0.26, 0.3, 0.06]);
      addPart(f, SPHERE_GEO, blue, [0, 0.12, 0.04], [0.2, 0.21, 0.21]);
      addPart(f, SPHERE_GEO, blue, [-s * 0.16, 0.09, 0.13], [0.075, 0.12, 0.085]).rotation.z = s * 0.5;
      addPart(f, roundedBox(-0.12, 0, 0.25, 0.25, { r: 0.03, n: 2, seg: 24 }), cream);
      return { a, f, s };
    });
    this.flag = makeGroup(b, [0, -0.3, -0.3]);
    addPart(this.flag, roundedBox(0, 1.25, 0.045, 0.045, { r: 0.015, n: 2, seg: 12 }), glossMat("#c98a4b"));
    this.fg = new THREE5.PlaneGeometry(0.62, 0.42, 10, 4);
    this.fg.translate(0.31, 0, 0);
    this.f0 = new Float32Array(this.fg.attributes.position.array);
    this.fm = addPart(this.flag, this.fg, cloth, [0.02, 1, 0]);
  }
  start() {
    this.rise.set(0);
    this.guard.set(1);
    this.jabs[0].set(0);
    this.jabs[1].set(0);
    this.scared = 0;
  }
  jab(idx) {
    this.jabs[idx].v += 26;
    this.sfx.jab();
    this.x.v -= this.side * 0.6;
  }
  act(dt, look) {
    const i = this.t;
    const front = this.side < 0 ? 1 : 0;
    if (this.shy) {
      this.at(0.4, () => this.jab(front));
      this.at(0.62, () => this.scared = 1);
      this.at(0.74, () => this.go(130));
    } else {
      for (const [t, idx] of [
        [0.34, front],
        [0.5, 1 - front],
        [0.72, front]
      ]) {
        this.at(t, () => this.jab(idx));
      }
      this.at(0.98, () => {
        this.scared = 1;
        this.guard.to(0, 60, 0.9);
      });
      this.at(1.22, () => this.rise.to(1));
      this.at(2.5, () => {
        this.go(26);
        this.rise.to(1.12);
      });
    }
    const r = this.rise.step(dt);
    const g = this.guard.step(dt);
    const sc = this.scared;
    this.b.position.y = sc ? 0 : Math.abs(Math.sin(i * 11)) * 0.07;
    this.b.rotation.set(
      0.06,
      -this.side * 0.28,
      this.side * 0.05 + (sc ? noise1D(i * 24, 73) * 0.03 : Math.sin(i * 11) * 0.05)
    );
    this.legs.forEach((leg, idx) => {
      leg.rotation.z = Math.sin(i * 22 + idx * 1.7) * (sc && !this.gone ? 0.05 : 0.3);
    });
    this.arms.forEach((arm, idx) => {
      const j = this.jabs[idx].step(dt);
      const drop = 1 - g;
      arm.f.position.set(
        arm.s * lerp(0.26, 0.2, j) - this.side * Math.max(0, j) * 0.34,
        lerp(0.3, 0.1, drop) + 0.04 * Math.sin(i * 11 + idx * 2) * g,
        0.06 + Math.max(0, j) * 0.42
      );
      arm.f.rotation.z = -arm.s * lerp(0.15, 0.9, drop);
    });
    this.flag.position.set(-this.side * 0.1, lerp(-1.15, 0.05, r), -0.3);
    this.flag.rotation.z = this.side * 0.1 + Math.sin(i * 5.2) * 0.16 * clamp(r);
    this.flag.visible = r > 0.02;
    this.fm.scale.x = -this.side;
    if (this.flag.visible) {
      const pos = this.fg.attributes.position;
      for (let k = 0; k < pos.count; k++) {
        const bx = this.f0[k * 3];
        pos.setXYZ(
          k,
          bx,
          this.f0[k * 3 + 1] + Math.sin(bx * 6 - i * 11) * 0.03 * (bx / 0.6),
          Math.sin(bx * 8 - i * 12) * 0.075 * (bx / 0.6)
        );
      }
      pos.needsUpdate = true;
      this.fg.computeVertexNormals();
    }
    this.mouth.scale.y = sc ? 1.3 : -0.9;
    for (const { k, e } of this.eyes) {
      k.scale.y = damp(k.scale.y, sc ? 1.28 : 0.92, 16, dt);
      e.set(look.x, look.y, sc ? 1.12 : 1, sc ? 0.42 : 1, sc ? 0 : 0.38);
    }
  }
};
var ToastVisitor = class extends Visitor {
  constructor(scene) {
    super(scene);
    this.flip = new Spring(1, 300, 0.34);
    this.speed = 2.9;
    this.vy = -2.9;
    this.py = 6.6;
    this.turned = 0;
    this.z = -1.25;
    const b = this.b = makeGroup(this.g);
    const crust = glossMat("#b8672a", { roughness: 0.55, clearcoat: 0.3 });
    const crumb = glossMat("#ffdf9f", { roughness: 0.7, clearcoat: 0.15 });
    const dark = glossMat("#5a2c14", { roughness: 0.4 });
    const toastShape = (s) => {
      const sh = new THREE5.Shape();
      const w = 0.36 * s;
      const y0 = -0.4 * s;
      const y1 = 0.16 * s;
      sh.moveTo(-w * 0.86, y0);
      sh.lineTo(w * 0.86, y0);
      sh.quadraticCurveTo(w, y0, w, y0 + 0.12 * s);
      sh.lineTo(w, y1);
      sh.bezierCurveTo(w * 1.42, y1 + 0.12 * s, w * 1.16, y1 + 0.36 * s, w * 0.45, y1 + 0.27 * s);
      sh.quadraticCurveTo(0, y1 + 0.2 * s, -w * 0.45, y1 + 0.27 * s);
      sh.bezierCurveTo(-w * 1.16, y1 + 0.36 * s, -w * 1.42, y1 + 0.12 * s, -w, y1);
      sh.lineTo(-w, y0 + 0.12 * s);
      sh.quadraticCurveTo(-w, y0, -w * 0.86, y0);
      return sh;
    };
    const bodyGeo = new THREE5.ExtrudeGeometry(toastShape(1), {
      depth: 0.12,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.045,
      bevelSegments: 5,
      curveSegments: 18
    });
    bodyGeo.translate(0, 0, -0.06);
    addPart(b, bodyGeo, crust);
    const faceGeo = new THREE5.ExtrudeGeometry(toastShape(0.88), {
      depth: 0.01,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.012,
      bevelSegments: 3,
      curveSegments: 18
    });
    faceGeo.translate(0, 0, 0.095);
    addPart(b, faceGeo, crumb, [0, 0, 0], null, false);
    this.eyes = [-1, 1].map((s) => new MiniEye(b, [s * 0.135, 0.08, 0.13], 0.088, crumb));
    for (const s of [-1, 1]) {
      addPart(
        b,
        tubeAlong(
          [
            [0, 0, 0],
            [s * 0.07, 0.022, 0],
            [s * 0.15, -0.012, 0],
            [s * 0.21, 0.045, 0]
          ],
          [0.03, 0.045, 0.03, 8e-3],
          { seg: 10 }
        ),
        dark,
        [s * 5e-3, -0.1, 0.14],
        null,
        false
      );
    }
    this.mouth = addPart(b, SPHERE_GEO, dark, [0, -0.215, 0.12], [0.03, 0.02, 0.02], false);
    const arm = makeGroup(b, [0.36, -0.05, 0]);
    addPart(arm, tubeAlong([[0, 0, 0], [0.12, 0.05, 0.02], [0.15, 0.22, 0.04]], [0.04, 0.036, 0.036], { seg: 10 }), crust);
    this.arm2 = makeGroup(b, [-0.36, -0.05, 0]);
    addPart(this.arm2, tubeAlong([[0, 0, 0], [-0.1, -0.09, 0.02], [-0.12, -0.22, 0.04]], [0.04, 0.036, 0.03], { seg: 10 }), crust);
    const umb = makeGroup(b, [0.5, 0.18, 0.04]);
    addPart(umb, roundedBox(-0.3, 1, 0.04, 0.04, { r: 0.015, n: 2, seg: 12 }), dark);
    const hook = [];
    for (let i = 0; i <= 8; i++) {
      const a = Math.PI + i / 8 * Math.PI;
      hook.push([0.06 + Math.cos(a) * 0.06, -0.29 + Math.sin(a) * 0.07, 0]);
    }
    addPart(umb, tubeAlong(hook, 0.026, { seg: 10 }), glossMat("#ff4f3a"));
    const panels = 8;
    const uSeg = 6;
    const vSeg = 6;
    const pos = [];
    const col = [];
    const cPur = new THREE5.Color("#7a45f5");
    const cCrm = new THREE5.Color("#fff4dc");
    const pt = (u, v) => {
      const a = u / uSeg * (Math.PI * 2 / panels);
      const t = v / vSeg;
      const sc = 1 - 0.09 * Math.sin((u / uSeg % 1 || (u % uSeg === 0 ? 0 : 1)) * Math.PI) * t;
      return [
        Math.cos(a) * t * 0.66 * sc,
        -0.42 * t * t + 0.03 * Math.sin(u % uSeg / uSeg * Math.PI) * t * t,
        Math.sin(a) * t * 0.66 * sc
      ];
    };
    for (let u = 0; u < panels * uSeg; u++) {
      for (let v = 0; v < vSeg; v++) {
        const c = Math.floor(u / uSeg) % 2 ? cCrm : cPur;
        const q = [pt(u, v), pt(u + 1, v), pt(u + 1, v + 1), pt(u, v + 1)];
        for (const idx of [0, 1, 2, 0, 2, 3]) {
          pos.push(...q[idx]);
          col.push(c.r, c.g, c.b);
        }
      }
    }
    const dg = new THREE5.BufferGeometry();
    dg.setAttribute("position", new THREE5.Float32BufferAttribute(pos, 3));
    dg.setAttribute("color", new THREE5.Float32BufferAttribute(col, 3));
    dg.computeVertexNormals();
    this.dome = makeGroup(umb, [0, 0.98, 0]);
    addPart(
      this.dome,
      dg,
      new THREE5.MeshPhysicalMaterial({
        vertexColors: true,
        roughness: 0.5,
        clearcoat: 0.5,
        side: THREE5.DoubleSide
      })
    );
    addPart(umb, SPHERE_GEO, glossMat("#ff4f3a"), [0, 1.02, 0], [0.04, 0.05, 0.04]);
  }
  start() {
    this.flip.set(1);
    this.vy = -this.speed;
    this.py = this.away[1];
    this.x.set(this.home[0]);
    this.rz.set(0);
    this.turned = 0;
    this.g.scale.x = 1;
  }
  invert() {
    if (!this.turned) {
      this.turned = this.t;
      this.flip.to(-0.92, 300, 0.3);
      this.vy = 1.1;
      this.sfx.fwip();
    }
  }
  go() {
    this.gone = this.gone || 1e-6;
    this.invert();
  }
  step(dt, look) {
    this.was = this.t;
    this.t += dt;
    if (this.gone) this.gone += dt;
    if (!this.turned && this.py < this.home[1]) this.invert();
    const s = this.turned ? this.t - this.turned : 0;
    if (this.turned) {
      if (s < 0.42 && !this.gone) this.vy = damp(this.vy, 0, 11, dt);
      else this.vy -= 21 * dt;
    } else {
      this.vy = damp(this.vy, -this.speed + Math.sin(this.t * 2.6) * 0.3, 6, dt);
    }
    this.py += this.vy * dt;
    const sway = Math.sin(this.t * 2.6 + 1) * (this.turned ? 0.25 : 1);
    const p = clamp(s * 5);
    const panic = s > 0.3 ? 1 : 0;
    this.flip.step(dt);
    this.dome.scale.set(1 - 0.08 * p, this.flip.x, 1 - 0.08 * p);
    this.g.position.set(this.home[0] + sway * 0.1, this.py, this.z);
    this.g.rotation.set(0, -this.side * 0.3, sway * 0.11 + panic * noise1D(this.t * 20, 74) * 0.12);
    const dir = this.home[0] > 0 ? -1 : 1;
    this.b.scale.x = dir;
    const w = 1 + p * 0.35;
    for (const eye of this.eyes) {
      eye.set(
        dir * (this.turned && s < 0.42 ? 0.5 : look.x),
        this.turned ? s < 0.22 ? 1 : -0.6 : look.y,
        w,
        1 - p * 0.5,
        this.turned ? 0 : 0.5
      );
    }
    this.mouth.scale.set(0.03 + p * 0.02, 0.02 + p * 0.05, 0.02);
    this.arm2.rotation.z = -panic * (1.9 + Math.sin(this.t * 34) * 0.5);
    if (this.py < FLOOR_Y - 0.2) {
      for (let i = 0; i < 7; i++) {
        this.bits.emit(
          this.home[0] + rand(-0.2, 0.2),
          FLOOR_Y + 0.2,
          this.z,
          rand(-1.4, 1.4),
          rand(2, 5),
          rand(-0.5, 1),
          rand(0.02, 0.05),
          i % 2 ? "#ffdf9f" : "#b8672a",
          rand(0.5, 0.9),
          13
        );
      }
      this.sfx.jab();
      this.hide();
    }
  }
};
var Visitors = class {
  constructor(scene, sfx, bits) {
    this.calm = false;
    this.last = "";
    this.look = v3();
    this.all = {
      duck: new DuckVisitor(scene),
      crab: new CrabVisitor(scene),
      toast: new ToastVisitor(scene)
    };
    for (const v of Object.values(this.all)) {
      v.sfx = sfx;
      v.bits = bits;
    }
  }
  get here() {
    return Object.values(this.all).filter((v) => v.here);
  }
  come(side, shy, stage, force = "") {
    const opts = Object.keys(this.all).filter(
      (k) => !this.all[k].here && (force ? k === force : k !== this.last)
    );
    if (!opts.length) return null;
    const key = this.last = opts[Math.floor(Math.random() * opts.length)];
    const v = this.all[key];
    const hw = stage.halfWidth(v.z);
    const x = Math.min(hw - (shy ? 0.12 : 0.5), 2.75);
    const dy = rand(-0.18, 0.18);
    if (key === "toast") {
      v.speed = (shy ? 4.4 : 2.9) * (this.calm ? 0.8 : 1);
      const tx = side * Math.min(hw - 0.55, 2.3);
      v.side = side;
      v.come(side, [tx, shy ? 3 : 1.7 + dy], [tx, 6.6], shy);
      return [tx, 2.4];
    }
    const home = [side * x, (key === "duck" ? 1 : 0.95) + dy];
    v.come(side, home, [side * (hw + 0.95), home[1] - 0.25], shy);
    return home;
  }
  startle() {
    for (const v of this.here) v.go(160);
  }
  leave() {
    for (const v of this.here) v.go(110);
  }
  reset() {
    for (const v of this.here) v.hide();
  }
  step(dt, target) {
    for (const v of this.here) {
      const p = v.g.position;
      this.look.set((target.x - p.x) * 0.45, (target.y - p.y - 0.3) * 0.5, 0);
      v.step(dt, this.look);
    }
  }
};
var CowardRig = class {
  constructor(bomb, trait) {
    this.dir = 1;
    this.mouth = "teeth";
    this.run = 0;
    this.wave = false;
    this.phase = rand(6);
    this.t = 0;
    this.m = { teeth: 1, gasp: 0, grin: 0 };
    this.b = bomb;
    const body = bomb.body;
    const skin = glossMat("#fff1d6", { roughness: 0.5 });
    const shoe = glossMat("#ff5a3c");
    const sole = glossMat("#fffaf0", { roughness: 0.25 });
    const mouthIn = glossMat("#2a0716", { roughness: 0.6, clearcoat: 0.3 });
    const browMat = glossMat("#120616", { roughness: 0.5 });
    this.hands = [-1, 1].map((s) => {
      const g = makeGroup(body);
      addPart(g, SPHERE_GEO, skin, [0, 0, 0], [0.19, 0.2, 0.17]);
      addPart(g, SPHERE_GEO, skin, [-s * 0.14, 0.1, 0.05], [0.075, 0.105, 0.075]);
      return {
        g,
        s,
        x: new Spring(s, 200, 0.62),
        y: new Spring(-0.3, 200, 0.62),
        z: new Spring(0.36, 200, 0.8),
        pose: "side"
      };
    });
    this.feet = [-1, 1].map((s) => {
      const g = makeGroup(bomb.g);
      addPart(g, SPHERE_GEO, shoe, [0, 0, 0.05], [0.17, 0.1, 0.25]);
      addPart(g, SPHERE_GEO, sole, [0, -0.045, 0.05], [0.178, 0.06, 0.262]);
      return { g, s };
    });
    this.brows = bomb.eyes.map(({ e, s }) => {
      const g = makeGroup(e, [0, 0.4, 0.02]);
      addPart(g, roundedBox(-0.15, 0.15, 0.075, 0.075, { r: 0.034, n: 2, seg: 16 }), browMat, [0, 0, 0], null, false).rotation.z = Math.PI / 2;
      return { g, s };
    });
    this.teeth = makeGroup(body, [0, -0.2, 0.985]);
    this.teeth.rotation.x = 12 * DEG;
    addPart(this.teeth, roundedBox(-0.1, 0.1, 0.44, 0.1, { r: 0.045, n: 3, seg: 28 }), mouthIn, [0, 0, -0.02], null, false);
    this.jaw = [makeGroup(this.teeth, [0, 0.036, 0.03]), makeGroup(this.teeth, [0, -0.036, 0.03])];
    for (const [ji, jg] of this.jaw.entries()) {
      for (let i = 0; i < 4; i++) {
        addPart(
          jg,
          roundedBox(-0.03, 0.03, 0.082, 0.05, { r: 0.012, n: 3, seg: 16, steps: 3 }),
          sole,
          [(i - 1.5) * 0.09, 0, -Math.abs(i - 1.5) * 0.012 + ji * 2e-3],
          null,
          false
        );
      }
    }
    this.gasp = addPart(body, SPHERE_GEO, mouthIn, [0, -0.24, 0.97], [0.1, 0.13, 0.06], false);
    this.grin = makeGroup(body, [0, -0.13, 1]);
    this.grin.rotation.x = 10 * DEG;
    const gs = new THREE5.Shape();
    gs.moveTo(-0.2, 0);
    gs.quadraticCurveTo(0, 0.035, 0.2, 0);
    gs.bezierCurveTo(0.17, -0.27, -0.17, -0.27, -0.2, 0);
    addPart(
      this.grin,
      new THREE5.ExtrudeGeometry(gs, {
        depth: 0.02,
        bevelEnabled: true,
        bevelThickness: 0.015,
        bevelSize: 0.015,
        bevelSegments: 2,
        curveSegments: 16
      }),
      mouthIn,
      [0, 0, -0.02],
      null,
      false
    );
    addPart(this.grin, SPHERE_GEO, glossMat("#ff6f86"), [0, -0.135, 5e-3], [0.095, 0.055, 0.03], false);
    addPart(this.grin, roundedBox(-0.045, 0, 0.27, 0.03, { r: 0.012, n: 3, seg: 20 }), sole, [0, -5e-3, 0.01], null, false);
    if ("plaster" in trait && trait.plaster) {
      const p = makeGroup(body, [0.68, -0.18, 0.78]);
      p.rotation.set(0.2, 0.72, -0.5);
      addPart(p, roundedBox(-0.17, 0.17, 0.13, 0.035, { r: 0.05, r2: 0.05, n: 2.6, seg: 24 }), glossMat("#ffcfa0", { roughness: 0.6 }), [0, 0, 0.02], null, false);
      addPart(p, roundedBox(-0.055, 0.055, 0.1, 0.035, { r: 0.02, n: 4, seg: 20 }), glossMat("#ffe6c8", { roughness: 0.7 }), [0, 0, 0.032], null, false);
    }
    if ("blush" in trait && trait.blush) {
      for (const s of [-1, 1]) {
        addPart(body, SPHERE_GEO, glossMat("#ff8f7a", { roughness: 0.7, clearcoat: 0 }), [s * 0.62, -0.17, 0.79], [0.15, 0.09, 0.03], false).rotation.set(
          0.17,
          s * 0.66,
          0
        );
      }
    }
    if ("bags" in trait && trait.bags) {
      for (const { e } of bomb.eyes) {
        addPart(e, SPHERE_GEO, bomb.lidM, [0, -0.31, 0.012], [0.19, 0.075, 0.06], false);
      }
    }
    this.worry = trait.worry;
  }
  pose(name, dir = this.dir, k = 200) {
    this.dir = dir;
    const fn = POSES[name] ?? POSES.side;
    for (const h of this.hands) {
      h.pose = name;
      const p = fn(h.s, dir);
      h.x.to(p[0], k);
      h.y.to(p[1], k);
      h.z.to(p[2], k);
    }
  }
  step(dt) {
    const e = this.t += dt;
    const b = this.b;
    const f = b.fear;
    const r = b.size.x;
    const wv = this.wave ? 1 : 0;
    const run = Math.min(1.5, this.run);
    this.phase += dt * 26 * (0.4 + run);
    for (const h of this.hands) {
      const x = h.x.step(dt);
      const y = h.y.step(dt);
      const z = h.z.step(dt);
      const p = h.pose === "pump" ? Math.sin(this.phase + (h.s > 0 ? Math.PI : 0)) : 0;
      h.g.position.set(
        x + noise1D(e * 30, 81 + h.s) * 0.02 * f,
        y + noise1D(e * 27, 83 + h.s) * 0.025 * f + wv * Math.sin(e * 19 + h.s * 0.7) * 0.16 + p * 0.24,
        z + p * 0.2
      );
      h.g.rotation.z = -h.s * (0.2 + clamp(y) * 0.5);
    }
    for (const ft of this.feet) {
      const s = Math.sin(this.phase + (ft.s > 0 ? Math.PI : 0));
      ft.g.position.set(
        ft.s * 0.34 * r,
        0.085 * r + Math.max(0, s) * 0.2 * run * r + (b.hop > 0.02 ? -0.05 : 0),
        (0.42 - 0.1 * b.duck.x) * r + Math.cos(this.phase + (ft.s > 0 ? Math.PI : 0)) * 0.13 * run * r
      );
      ft.g.scale.setScalar(r);
      ft.g.rotation.set(-0.25 * Math.max(0, s) * run, b.yaw.x + ft.s * 0.28, 0);
    }
    if (run > 0.35) b.sq.v += Math.sin(this.phase * 2) * 7 * run * dt;
    for (const br of this.brows) {
      br.g.rotation.z = -br.s * lerp(0.2, 0.62, this.worry) + noise1D(e * 20, 85) * 0.04 * f;
      br.g.position.y = lerp(0.36, 0.45, this.worry) * b.wide.x + 0.02;
    }
    for (const k of ["teeth", "gasp", "grin"]) {
      this.m[k] = damp(this.m[k], this.mouth === k ? 1 : 0, 26, dt);
    }
    const chatter = 0.5 + 0.5 * Math.sin(e * 46) * clamp(0.25 + f);
    this.teeth.visible = this.m.teeth > 0.04;
    this.teeth.scale.set(1, this.m.teeth, 1);
    this.jaw[0].position.y = 0.032 + 0.018 * chatter;
    this.jaw[1].position.y = -0.032 - 0.018 * chatter;
    this.gasp.visible = this.m.gasp > 0.04;
    const gb = 1 + 0.12 * Math.sin(e * 31) * clamp(f);
    this.gasp.scale.set(0.115 * this.m.gasp, 0.16 * this.m.gasp * gb, 0.06);
    this.grin.visible = this.m.grin > 0.04;
    this.grin.scale.setScalar(this.m.grin);
  }
};
var BlameSign = class {
  constructor(scene) {
    this.rise = new Spring(0, 150, 0.5);
    this.dir = 1;
    this.words = "NOT ME!";
    this.font = "Fredoka, system-ui, sans-serif";
    this.x = 0;
    this.y = -1.6;
    this.s = 1;
    this.t = 0;
    this.g = new THREE5.Group();
    this.g.visible = false;
    scene.add(this.g);
    this.cv = document.createElement("canvas");
    this.cv.width = 620;
    this.cv.height = 320;
    this.tex = new THREE5.CanvasTexture(this.cv);
    this.tex.colorSpace = THREE5.SRGBColorSpace;
    addPart(this.g, roundedBox(-1.1, 0.05, 0.08, 0.06, { r: 0.02, n: 2, seg: 12 }), glossMat("#c98a4b"));
    addPart(this.g, roundedBox(-0.42, 0.42, 1.56, 0.06, { r: 0.04, n: 3, seg: 20 }), glossMat("#fff4dc", { roughness: 0.65 }), [0, 0.42, 0]);
    const face = new THREE5.Mesh(
      new THREE5.PlaneGeometry(1.46, 0.75),
      new THREE5.MeshBasicMaterial({ map: this.tex, transparent: true })
    );
    face.position.set(0, 0.42, 0.036);
    this.g.add(face);
    this.paint(this.words, this.font, 1);
  }
  paint(words, font, dir = this.dir) {
    this.words = words;
    this.font = font;
    this.dir = dir;
    const ctx = this.cv.getContext("2d");
    ctx.clearRect(0, 0, 620, 320);
    let size = 128;
    do {
      ctx.font = `900 ${size}px ${font}`;
      size -= 6;
    } while (ctx.measureText(words).width > 520 && size > 30);
    ctx.fillStyle = "#3a1420";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(words, 310, 122);
    ctx.save();
    ctx.translate(310, 238);
    ctx.scale(dir, 1);
    ctx.fillStyle = "#f5361d";
    ctx.beginPath();
    ctx.moveTo(-190, -17);
    ctx.lineTo(70, -17);
    ctx.lineTo(70, -52);
    ctx.lineTo(190, 0);
    ctx.lineTo(70, 52);
    ctx.lineTo(70, 17);
    ctx.lineTo(-190, 17);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    this.tex.needsUpdate = true;
  }
  show(x, y, dir, s = 1) {
    this.x = x;
    this.y = y;
    this.s = s;
    if (dir !== this.dir) this.paint(this.words, this.font, dir);
    this.g.visible = true;
    this.rise.set(0).to(1, 150, 0.5);
    this.t = 0;
  }
  drop() {
    this.rise.to(0, 220, 1);
  }
  step(dt) {
    if (!this.g.visible) return;
    const e = this.rise.step(dt);
    this.t += dt;
    this.g.position.set(this.x, lerp(FLOOR_Y - 0.3, this.y, e), -0.85);
    this.g.rotation.z = -this.dir * 0.09 + Math.sin(this.t * 7.5) * 0.05 * clamp(e);
    this.g.scale.setScalar(this.s);
    if (e < 0.03 && this.rise.t === 0) this.g.visible = false;
  }
};
var TrioDirector = class {
  constructor(scene, bombs, cows, deps) {
    this.n = 1;
    this.q = [];
    this.t = 0;
    this.script = "";
    this.until = [0, 0];
    this.bag = [];
    this.old = [];
    this.last = "";
    this.calm = false;
    this.mood = "glare";
    this.row = [];
    this.pal = [];
    this.wiped = false;
    this.hopAt = 0;
    this.nextGlance = 1;
    this.sideOf = (i) => [-1, 1, 0][i] ?? 0;
    this.bombs = bombs;
    this.cows = cows;
    this.sfx = deps.sfx;
    this.smoke = deps.smoke;
    this.bits = deps.bits;
    this.co = cows.map((b, i) => ({
      i,
      b,
      N: COWARD_TRAITS[i],
      o: new CowardRig(b, COWARD_TRAITS[i]),
      script: "",
      want: "",
      look: 0,
      till: 0
    }));
    this.sign = new BlameSign(scene);
  }
  words(text, font) {
    this.sign.paint(text, font);
  }
  at(delay, fn, who = -1) {
    this.q.push({ at: this.t + delay, fn, who });
  }
  clearWho(who) {
    this.q = this.q.filter((e) => e.who !== who);
  }
  clearAll() {
    this.q = [];
    this.until = [0, 0];
    this.sign.drop();
  }
  holds(idx) {
    return this.n === 3 || this.script === "end" || this.t < (this.until[idx] ?? 0);
  }
  hold(idx, dur) {
    this.until[idx] = this.t + dur;
  }
  reset(n) {
    this.n = n;
    this.clearAll();
    this.script = "";
    this.nextGlance = this.t + rand(0.5, 1);
    for (const c of this.co) {
      c.script = c.want = "";
      c.till = 0;
      c.o.wave = false;
      c.o.run = 0;
      c.o.mouth = c.N.mouth === "gasp" ? "teeth" : c.N.mouth;
      c.o.worry = c.N.worry;
      c.o.pose(c.N.calm);
      c.b.duck.to(c.N.duck * 0.5);
      c.b.yaw.to(0);
      c.b.tilt.to(0, 70, 0.28);
      c.b.shy = 0;
      c.b.sweat = 0;
    }
  }
  plan({
    T,
    delay,
    n,
    guests = 0,
    opening = false
  }) {
    const out = [];
    if (n === 3 && !opening) {
      const nextBit = () => {
        if (!this.bag.length) {
          this.bag = ["cover", "shrink", "sweat", "yelp", "cover", "sweat"];
          for (let i = this.bag.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [this.bag[i], this.bag[j]] = [this.bag[j], this.bag[i]];
          }
        }
        const idx = this.bag.findIndex((k) => k !== this.last);
        this.last = this.bag.splice(Math.max(0, idx), 1)[0];
        return this.last;
      };
      for (let t = delay + rand(0.1, 0.5), c = 0; t < T - 0.7 && c < 3; t += rand(0.9, 1.5), c++) {
        out.push({ t, act: "bit", kind: nextBit(), side: Math.floor(Math.random() * 3) });
      }
    }
    if (n === 2 && !guests && Math.random() < 0.34) {
      if (!this.old.length) {
        this.old = Math.random() < 0.5 ? ["sign", "fake", "sign", "fake"] : ["fake", "sign", "fake", "sign"];
      }
      out.push({
        t: delay + rand(0.3, Math.max(0.35, T - delay - 1.2)),
        act: "bit",
        kind: this.old.pop(),
        side: Math.random() < 0.5 ? 0 : 1
      });
    }
    return out;
  }
  play(kind, who) {
    if (kind === "sign" || kind === "fake") {
      if (this.n === 2) {
        if (kind === "sign") this.doSign(who);
        else this.doFake(who);
      }
      return;
    }
    const c = this.co[who];
    if (this.n === 3 && c && !c.script && this.bombs[c.i] === c.b) {
      c.script = kind;
      const dir = Math.random() < 0.5 ? -1 : 1;
      if (kind === "cover") this.doCover(c, dir);
      else if (kind === "shrink") this.doShrink(c, dir);
      else if (kind === "sweat") this.doSweat(c, dir);
      else if (kind === "yelp") this.doYelp(c, dir);
    }
  }
  done(c, dur) {
    this.at(
      dur,
      () => {
        c.script = c.want = "";
        c.o.worry = c.N.worry;
        c.b.tilt.t = 0;
      },
      c.i
    );
  }
  doSign(idx) {
    const b = this.bombs[idx];
    const dir = idx ? 1 : -1;
    if (this.t < this.until[idx]) return;
    this.hold(idx, 1.9);
    this.sign.show(b.x + dir * 0.72, -1.62, -dir, 0.88);
    this.sfx.fwip();
    b.sq.v += 2;
    b.lookX.to(dir * 0.75);
    b.lookY.to(0.75);
    b.lidU.to(0.3);
    b.wide.to(1);
    b.tilt.v += dir * 0.8;
    this.at(1.5, () => {
      this.sign.drop();
      b.lookX.to(-dir * 0.6);
      b.lookY.to(0.1);
    });
  }
  doFake(idx) {
    const b = this.bombs[idx];
    const dir = idx ? -1 : 1;
    const other = this.bombs[1 - idx];
    if (this.t < this.until[idx]) return;
    this.hold(idx, 1.75);
    b.wide.to(1.24, 300, 0.4);
    b.lookX.to(-dir * 0.12);
    b.lookY.to(1.1, 300);
    b.pup.to(0.5);
    b.lidU.to(0);
    b.fear = 1.2;
    b.sq.v += 3;
    this.sfx.gulp();
    b.sweat = 1;
    this.hold(1 - idx, 1);
    other.lookX.to(-dir * 0.9);
    other.lookY.to(0.3);
    other.wide.to(1.12);
    this.at(0.72, () => {
      b.fear = 0;
      b.sweat = 0;
      b.wide.to(1);
      b.pup.to(1);
      b.lookX.to(dir * 0.95);
      b.lookY.to(0.05);
      b.lidU.to(0.42);
      b.lidL.to(0.3);
      b.tilt.v += dir * 1.4;
      other.lidU.to(0.4);
    });
    this.at(1.6, () => b.lidL.to(0));
  }
  doCover(c, dir) {
    c.o.worry = 1;
    c.o.pose("eyes", dir, 320);
    c.b.duck.to(0.26);
    c.b.fear = 1;
    c.o.mouth = "teeth";
    c.b.lidU.to(0.7);
    this.at(0.55, () => {
      c.o.pose("peek", dir, 170);
      c.b.lidU.to(0);
      c.b.wide.to(1.28);
      c.b.pup.to(0.55);
    }, c.i);
    this.at(1, () => {
      c.o.pose("eyes", dir, 420);
      c.b.lidU.to(0.7);
      c.b.duck.to(0.4);
    }, c.i);
    this.done(c, 1.4);
  }
  doShrink(c, dir) {
    c.b.sq.v += 3;
    c.b.wide.to(1.3);
    c.o.mouth = "gasp";
    this.at(0.14, () => {
      c.b.duck.to(0.95, 340, 0.5);
      c.o.pose("head", dir, 320);
      c.o.mouth = "teeth";
      c.b.fear = 1.2;
    }, c.i);
    this.at(0.75, () => {
      c.b.duck.to(0.7);
      c.b.lookX.to(dir);
    }, c.i);
    this.at(1, () => c.b.lookX.to(-dir), c.i);
    this.at(1.25, () => {
      c.b.duck.to(c.N.duck, 260, 0.32);
      c.b.jump(2.4);
    }, c.i);
    this.done(c, 1.45);
  }
  doSweat(c, dir) {
    c.b.sweat = 1;
    c.o.worry = 1;
    c.b.fear = 0.5;
    c.o.pose("belly", dir);
    this.at(0.35, () => {
      c.o.pose("wipe", dir, 160);
      this.sfx.gulp();
      c.b.sq.v -= 2;
      c.b.lidU.to(0.4);
    }, c.i);
    this.at(0.85, () => {
      c.o.pose("nibble");
      c.b.lidU.to(0);
    }, c.i);
    this.done(c, 1.2);
  }
  doYelp(c, _dir) {
    c.o.worry = 1;
    c.o.mouth = "gasp";
    c.o.pose("up", 1, 380);
    c.o.wave = true;
    c.b.wide.to(1.34, 320, 0.4);
    c.b.pup.to(0.45);
    c.b.jump(3);
    c.b.fear = 1;
    this.sfx.squeak();
    for (const o of this.co) {
      if (o !== c && !o.script) {
        o.till = this.t + 0.5;
        o.look = Math.sign(this.sideOf(c.i) - this.sideOf(o.i));
        this.at(0.12, () => {
          o.b.jump(2);
          o.b.wide.v += 1.4;
        }, o.i);
      }
    }
    this.at(0.5, () => {
      c.o.wave = false;
      c.o.pose("nibble");
      c.o.mouth = "teeth";
    }, c.i);
    this.done(c, 0.95);
  }
  flee(idx, dir, durMs, isFront, lit = false) {
    const c = this.co[idx];
    if (!c) return;
    const { b, o } = c;
    const wind = SWAP_ANIM.wind / 1e3;
    const end = wind + durMs / 1e3;
    this.clearWho(idx);
    c.script = "flee";
    c.till = 0;
    o.worry = 1;
    o.mouth = "gasp";
    b.lidU.to(0);
    b.lidL.to(0);
    b.wide.to(1.32, 340, 0.5);
    b.pup.to(isFront ? 0.45 : 0.6);
    b.fear = lit ? 1.5 : 1;
    b.duck.to(isFront ? 0.5 : 0.36, 520, 0.7);
    b.tilt.to(dir * 0.1, 260, 0.7);
    b.lookX.to(dir);
    b.lookY.to(0.05);
    o.pose(isFront ? "up" : "head", dir, 420);
    o.wave = isFront;
    if (isFront) this.sfx.squeak();
    this.at(wind, () => {
      b.duck.to(-0.08, 420, 0.6);
      b.tilt.to(-dir * 0.2, 260, 0.75);
      b.yaw.to(dir * 0.7, 240, 0.8);
      b.jump(lit ? 2.7 : 2.3);
      o.run = 1.5;
      if (isFront) this.sfx.patter();
      else o.pose("pump", dir, 380);
    }, idx);
    this.at(end, () => {
      o.run = 0;
      b.tilt.to(0, 150, 0.6);
      b.yaw.to(0, 160, 0.6);
      b.sq.v -= 4;
      b.duck.to(c.N.duck, 240, 0.4);
      if (isFront) this.sfx.thud(0.5);
      this.smoke.emit(b.x + dir * 0.4, FLOOR_Y + 0.12, 0.7, {
        vx: dir * 1.2,
        vy: 0.25,
        life: 0.5,
        s0: 0.08,
        s1: 0.32,
        a: 0.34,
        col: "#d6efe9"
      });
      if (lit) {
        c.script = "fire";
        return;
      }
      o.wave = false;
      o.pose(c.N.calm, dir, 200);
      o.mouth = "teeth";
      c.till = this.t + 0.5;
      c.look = -dir;
    }, idx);
    if (!lit) {
      this.at(end + 0.45, () => {
        c.script = this.script === "fire" ? "fire" : "";
        c.want = "";
      }, idx);
    }
  }
  arrive() {
    this.script = "arrive";
    for (const c of this.co) {
      c.script = "arrive";
      c.o.pose("up", 1, 400);
      c.o.wave = true;
      c.o.mouth = "gasp";
      c.o.worry = 1;
      c.b.wide.to(1.3);
      c.b.pup.to(0.6);
      c.b.lidU.to(0);
      c.b.lookX.to(0);
      c.b.lookY.to(-1);
    }
  }
  landed(idx) {
    const c = this.co[idx];
    if (!c || c.script !== "arrive") return;
    const { b, o, N } = c;
    o.wave = false;
    b.duck.x = 0.7;
    b.duck.v = 0;
    b.duck.to(0, 150, 0.28);
    o.pose("belly", 1);
    b.lidU.to(0.6);
    if (this.co.every((x) => x === c || x.script !== "arrive")) this.script = "";
    c.script = "landed";
    for (const other of this.co) {
      if (other !== c && other.script !== "arrive") {
        const d = Math.sign(this.sideOf(other.i) - this.sideOf(idx)) || 1;
        other.b.tilt.v -= d * 3;
        other.b.jump(2.6);
        other.b.lookX.to(-d);
      }
    }
    this.at(0.22, () => {
      b.lidU.to(0);
      b.wide.to(1.2);
      b.lookY.to(0.05);
      b.lookX.to(this.sideOf(idx) ? -this.sideOf(idx) : 1);
      o.mouth = "teeth";
    }, idx);
    this.at(0.55, () => {
      b.lookY.to(0.9);
      b.lookX.to(0);
      o.mouth = N.mouth;
      o.pose(N.calm);
      this.sfx.gulp();
    }, idx);
    this.at(0.8, () => {
      c.script = c.want = "";
    }, idx);
  }
  fire(idx) {
    this.clearAll();
    this.script = "fire";
    if (this.n < 3) {
      this.script = "";
      return;
    }
    for (const c of this.co) {
      const { b, o, N, i } = c;
      const d = Math.sign(this.sideOf(idx) - this.sideOf(i));
      c.script = "fire";
      o.worry = 1;
      b.lidU.to(0);
      b.lidL.to(0);
      b.tilt.t = 0;
      b.yaw.to(0);
      o.run = 0;
      if (i === idx) {
        b.wide.to(1.36, 320, 0.4);
        b.pup.to(0.42);
        b.sweat = 1;
        b.duck.to(0.05);
        b.jump(3.4);
        b.fear = 1.6;
        b.shy = 0;
        o.mouth = "gasp";
        o.pose("up", 1, 420);
        o.wave = true;
        o.run = 0.7;
      } else {
        b.wide.to(1.24, 300, 0.5);
        b.pup.to(0.62);
        b.fear = 0.9;
        b.shy = -d * 0.1;
        b.duck.to(N.duck + 0.12);
        o.wave = false;
        o.mouth = N.mouth;
        o.pose(N.scared === "up" ? "cheeks" : N.scared === "eyes" ? "nibble" : N.scared, d || 1, 260);
      }
    }
  }
  won(idx, celebrate) {
    this.clearAll();
    this.script = "won";
    if (this.n < 3) {
      if (!celebrate) return;
      const ids = this.n > 1 ? [0, 1] : [0];
      for (const i of ids) {
        const b = this.bombs[i];
        for (let r = 0; r < 4; r++) {
          this.at(0.3 + r * 0.44 + i * 0.2, () => {
            if (this.script === "won") {
              b.jump(4.6 - r * 0.4);
              b.tilt.v += (r + i) % 2 ? 2.6 : -2.6;
              b.lidL.to(0.5);
              b.lidU.to(0);
              b.wide.to(1.04);
              b.pup.to(1.1);
              b.lookX.to(r % 2 ? 0.4 : -0.4);
              b.lookY.to(0.7);
            }
          });
        }
        this.at(2.3, () => b.lidL.to(0));
      }
      return;
    }
    for (const c of this.co) {
      const { b, o } = c;
      const self = c.i === idx;
      const delay = self ? celebrate ? 0.96 : 1.1 : 0.34 + 0.16 * Math.abs(this.sideOf(c.i));
      c.script = "won";
      o.wave = false;
      o.run = 0;
      b.sweat = 0;
      b.shy = 0;
      b.yaw.to(0);
      b.tilt.t = 0;
      if (self) {
        b.fear = 1.5;
        b.duck.to(0.45, 260, 0.55);
        o.pose("eyes", 1, 420);
        o.mouth = "teeth";
        b.lidU.to(0.75);
        this.at(celebrate ? 0.5 : 0.6, () => {
          o.pose("peek", 1, 200);
          b.lidU.to(0);
          b.fear = 0.3;
          b.lookX.to(-0.8);
          b.lookY.to(0.3);
          b.wide.to(1.15);
          b.duck.to(0.2);
        }, c.i);
        this.at(celebrate ? 0.74 : 0.85, () => b.lookX.to(0.9), c.i);
      } else {
        const d = Math.sign(this.sideOf(idx) - this.sideOf(c.i));
        o.mouth = "gasp";
        b.fear = 0.4;
        b.lookX.to(d);
        b.lookY.to(0.1);
      }
      this.at(delay, () => {
        b.fear = 0;
        b.duck.to(0, 260, 0.35);
        b.wide.to(1.1);
        b.pup.to(1.12);
        b.lidL.to(0.42);
        b.lookX.to(0);
        b.lookY.to(0.5);
        o.worry = 0;
        o.mouth = "grin";
        o.pose("up", 1, 300);
        b.jump(celebrate ? 5 : self ? 3.2 : 2.4);
        if (self) this.sfx.squeak();
        if (celebrate) {
          o.wave = true;
          for (let r = 1; r < 5; r++) {
            this.at(r * 0.42, () => {
              b.jump(4.6 - r * 0.3);
              b.tilt.v += (r + c.i) % 2 ? 3 : -3;
            }, c.i);
          }
        } else {
          this.at(0.9, () => {
            o.pose(self ? "belly" : "side");
            b.lidL.to(0.3);
          }, c.i);
        }
      }, c.i);
    }
  }
  wrong(idx) {
    if (this.n < 3) return;
    const c = this.co[idx];
    if (!c) return;
    this.clearWho(idx);
    c.script = "spared";
    c.o.wave = false;
    c.o.run = 0;
    c.o.mouth = "gasp";
    c.o.pose("up", 1, 420);
    c.b.fear = 0.3;
    c.b.lookX.to(0);
    c.b.lookY.to(-0.1);
    this.at(0.55, () => c.o.pose("cheeks"), idx);
  }
  doomed(idx) {
    if (this.n < 3) return;
    const c = this.co[idx];
    if (!c) return;
    c.o.wave = false;
    c.o.run = 0;
    c.o.mouth = "gasp";
    c.o.pose("head", 1, 420);
    c.b.duck.to(0.5, 300, 0.6);
  }
  blown(idx) {
    this.clearAll();
    this.script = "blown";
    if (this.n < 3) return;
    for (const c of this.co) {
      const { b, o } = c;
      c.script = "blown";
      o.wave = false;
      o.run = 0;
      b.sweat = 0;
      b.shy = 0;
      b.yaw.to(0);
      b.tilt.t = 0;
      b.duck.to(0);
      if (c.i === idx) {
        o.mouth = "gasp";
        o.worry = 0.7;
        o.pose("side");
        this.at(1, () => o.mouth = "teeth", idx);
        this.at(1.8, () => o.pose("wipe", 1, 90), idx);
        continue;
      }
      const d = Math.sign(this.sideOf(idx) - this.sideOf(c.i)) || 1;
      b.fear = 0;
      b.jump(6);
      b.tilt.v += d * 5.4;
      b.wide.to(1.3);
      b.pup.to(0.5);
      b.lidU.to(0);
      o.mouth = "gasp";
      o.pose("up", 1, 300);
      this.at(0.9, () => {
        b.duck.to(0.4);
        o.pose("eyes", 1, 260);
        b.lidU.to(0.7);
        b.fear = 1;
      }, c.i);
      this.at(1.6, () => {
        o.pose("peek", d, 140);
        b.lidU.to(0);
        o.mouth = "teeth";
        b.lookX.to(d * 0.95);
        b.lookY.to(0.1);
      }, c.i);
      this.at(2.4, () => {
        b.fear = 0.4;
        o.pose("nibble");
      }, c.i);
    }
  }
  gasp() {
    this.clearAll();
    this.script = "gasp";
    if (this.n < 3) return;
    for (const c of this.co) {
      const { b, o } = c;
      c.script = "gasp";
      o.wave = false;
      o.run = 0;
      b.shy = 0;
      b.yaw.to(0);
      b.tilt.t = 0;
      b.duck.to(0.2);
      b.wide.to(1.3);
      b.pup.to(0.6);
      b.lidU.to(0);
      b.lookX.to(0);
      b.lookY.to(-0.2);
      o.mouth = "gasp";
      o.pose("belly", 1, 300);
      this.at(0.5 + c.i * 0.07, () => {
        o.mouth = "teeth";
        b.fear = 1.2;
        o.pose(c.N.scared, 1, 260);
        if (c.N.scared === "eyes") b.lidU.to(0.7);
      }, c.i);
    }
  }
  tableau(mood, row) {
    this.clearAll();
    this.until = [1e9, 1e9];
    this.script = "end";
    this.n = 3;
    this.mood = mood;
    this.row = row;
    this.pal = row.map((b) => this.co.find((c) => c.b === b) || null);
    this.wiped = false;
    for (const [idx, b] of row.entries()) {
      const c = this.pal[idx];
      const side = idx - 1;
      b.fear = 0;
      b.swell = 0;
      b.sweat = 0;
      b.shy = 0;
      b.duck.to(0);
      b.yaw.to(0);
      b.lean.to(-side * 4 * DEG);
      b.tilt.t = 0;
      b.lidL.to(0);
      if (!c) {
        b.wide.to(1);
        b.pup.to(0.95);
        b.lidU.to(0.34);
        b.lookX.to(-side * 1.05);
        b.lookY.to(-0.05);
        continue;
      }
      c.script = "end";
      c.o.wave = false;
      c.o.run = 0;
      c.o.mouth = "teeth";
      c.o.worry = 1;
      b.lookX.to(0);
      b.lookY.to(0.15);
      b.lidU.to(0);
      b.wide.to(1.2);
      b.pup.to(0.8);
    }
    const [left, mid, right] = row;
    if (mood === "party") {
      for (const [idx, b] of row.entries()) {
        const c = this.pal[idx];
        if (!c) {
          b.lidU.to(0.06);
          b.lidL.to(0.42);
          b.lookX.to(-(idx - 1) * 0.3);
          b.lookY.to(0.5);
          b.tilt.t = (idx - 1) * 0.05;
          continue;
        }
        c.o.mouth = "grin";
        c.o.worry = 0;
        c.o.pose("up", 1);
        b.pup.to(1.1);
        b.lidL.to(0.35);
        b.lookX.to(0);
        b.lookY.to(0.3);
        b.tilt.t = (idx - 1) * 0.06;
      }
    } else if (mood === "peek") {
      const m = this.pal[1];
      mid.px.to(0.62);
      mid.pz.to(-1.05);
      mid.duck.to(0.05);
      mid.lean.to(-0.2);
      mid.fear = 0.35;
      m?.o.pose("hug", 1);
      mid.lookX.to(-0.4);
      left.lookX.to(0);
      left.lookY.to(0.05);
      right.lookX.to(-0.8);
    } else if (mood === "zero") {
      const m = this.pal[1];
      mid.duck.to(0.12);
      m?.o.pose("eyes", 1);
      mid.lidU.to(0.6);
      mid.fear = 0.3;
      for (const b of [left, right]) {
        b.lookX.to(0);
        b.lookY.to(0.12);
        b.lidU.to(0.46);
        b.lidL.to(0.12);
      }
    } else {
      for (const [idx, c] of this.pal.entries()) {
        if (!c) continue;
        const side = idx - 1;
        c.b.fear = 0.4;
        c.b.sweat = idx === 1 ? 1 : 0.6;
        if (side) {
          c.o.pose(side < 0 ? "cheeks" : "head", -side);
          c.o.mouth = side < 0 ? "gasp" : "teeth";
          c.b.duck.to(side < 0 ? 0.04 : 0.26);
          c.b.lookX.to(-side * 0.9);
        } else {
          c.b.duck.to(0.16);
          c.o.pose("nibble");
          c.b.lookY.to(0.05);
        }
      }
    }
  }
  stepEnd() {
    const t = this.t % 7;
    const mid = this.row[1];
    const midC = this.pal[1];
    if (this.mood === "party") {
      if (this.t > this.hopAt) {
        this.hopAt = this.t + rand(0.5, 1.1);
        this.row[Math.floor(rand(3))]?.jump(rand(2.2, 3.4));
      }
      return;
    }
    if (this.mood === "glare") {
      if (!midC) return;
      mid.lookX.t = t < 2.4 ? -0.95 : t < 4.6 ? 0.95 : 0;
      mid.lookY.t = t < 4.6 ? 0.05 : 0.2;
      const wipe = t > 5.2 && t < 6.4;
      if (wipe !== this.wiped) {
        this.wiped = wipe;
        midC.o.pose(wipe ? "wipe" : "nibble", 1, 120);
      }
    } else if (this.mood === "peek") {
      mid.px.t = t < 4.8 ? 0.62 : t < 5.8 ? 0.95 : 0.62;
      mid.lookX.t = t < 3 ? -0.4 : 0.1;
    } else {
      const peek = t > 3 && t < 5;
      if (peek !== this.wiped) {
        this.wiped = peek;
        midC?.o.pose(peek ? "peek" : "eyes", 1, 140);
        mid.lidU.to(peek ? 0 : 0.6);
      }
    }
  }
  step(dt, {
    s,
    near,
    eye,
    fire,
    last
  }) {
    this.t += dt;
    for (let i = 0; i < this.q.length; i++) {
      if (this.q[i].at <= this.t) {
        this.q.splice(i--, 1)[0].fn();
      }
    }
    this.sign.step(dt);
    if (this.script === "end") this.stepEnd();
    if (this.n === 3 && this.script !== "end" && (s === "armed" || s === "idle")) {
      const maxNear = Math.max(...near);
      if (this.t > this.nextGlance) {
        this.nextGlance = this.t + rand(0.9, 1.9);
        const bySide = (sd) => this.co.find((c) => this.sideOf(c.i) === sd);
        const a = bySide(0);
        const b = bySide(Math.random() < 0.5 ? -1 : 1);
        if (a && b && !a.script && !b.script) {
          const sd = this.sideOf(b.i);
          a.look = sd;
          b.look = -sd;
          a.till = b.till = this.t + rand(0.34, 0.55);
          a.b.blink = b.b.blink = 1;
        }
      }
      for (const c of this.co) {
        if (c.script) {
          if (this.t < c.till) {
            c.b.lookX.t = c.look * 1.05;
            c.b.lookY.t = 0;
          }
          continue;
        }
        const d = near[c.i] || 0;
        const target = eye(c.i);
        c.b.fear = (s === "armed" ? 0.2 : 0.1) + d * 0.75 + maxNear * 0.25 + (last ? 0.12 : 0);
        c.b.wide.t = c.N.wide + d * 0.18 + maxNear * 0.05;
        c.b.pup.t = lerp(0.95, c.N.pup, d);
        c.b.lidU.t = 0;
        c.b.lidL.t = 0;
        c.o.worry = damp(c.o.worry, lerp(c.N.worry, 1, maxNear), 6, dt);
        c.o.mouth = d > 0.5 ? c.N.mouth : "teeth";
        c.b.duck.t = c.N.duck * (0.4 + 0.6 * maxNear) + d * 0.12;
        c.b.sweat = d > 0.45 || last || c.i === 1 ? 1 : 0;
        c.b.shy = -clamp(target.x - c.b.x, -1, 1) * 0.12 * d;
        if (this.t < c.till) {
          c.b.lookX.t = c.look * 1.05;
          c.b.lookY.t = 0;
        } else {
          c.b.lookAt(target.x, target.y);
        }
        const want = d > 0.55 ? c.N.scared : c.N.calm;
        if (c.want !== want) {
          c.want = want;
          c.o.pose(want === "eyes" ? "peek" : want, 1);
        }
      }
    }
    if (this.n === 3 && fire && (this.script === "fire" || this.script === "gasp")) {
      for (const c of this.co) {
        if (c.script !== "flee" && c.script !== "spared") {
          c.b.lookAt(fire.x, fire.y);
        }
      }
    }
    for (const c of this.co) {
      if (c.b.g.visible) c.o.step(dt);
    }
  }
};

// src/game/input.ts
var SLIDE_CFG = {
  pick: 24,
  flip: 28,
  across: 36,
  rest: 90,
  edge: 12
};
var LaneSlider = class {
  constructor() {
    this.side = 0;
    this.x = 0;
    this.last = 0;
    this.width = Infinity;
    this.lanes = 2;
    this.from = 0;
    this.t = 0;
  }
  need(base, dir) {
    const avail = dir > 0 ? this.width - this.x : this.x;
    return Math.min(base, Math.max(4, avail * 0.7));
  }
  begin(x, lanes = 2) {
    this.side = 0;
    this.x = x;
    this.lanes = lanes;
    this.from = 0;
    this.t = 0;
    this.last = x;
  }
  move(x, now = 0) {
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
  move3(x, now, prev) {
    if (x <= SLIDE_CFG.edge && x < prev || x >= this.width - SLIDE_CFG.edge && x > prev) {
      this.side = x <= SLIDE_CFG.edge ? -1 : 1;
      this.x = x;
      this.from = 0;
      return this.side;
    }
    if (this.side) {
      const dx2 = x - this.x;
      if (dx2 * this.side > 0) {
        this.x = x;
        return this.side;
      }
      if (Math.abs(dx2) < this.need(SLIDE_CFG.flip, -this.side)) {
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
    if (dir && Math.abs(dx) >= this.need(dir === -this.from ? SLIDE_CFG.across : SLIDE_CFG.pick, dir)) {
      this.side = dir;
      this.x = x;
      this.from = 0;
    }
    return this.side;
  }
  set(side) {
    this.side = side;
    this.from = 0;
    return side;
  }
  key(dir) {
    return this.set(
      this.lanes === 3 ? Math.max(-1, Math.min(1, this.side + dir)) : dir || this.side
    );
  }
};
var CLOCK_CFG = { from: 250, keep: 50, void: 1500 };
var GameClock = class {
  constructor(now) {
    this.lost = 0;
    this.gaps = [];
    this.wall = now;
  }
  tick(now) {
    const gap = now - this.wall;
    if (gap > CLOCK_CFG.from) {
      this.gaps.push({ a: this.wall, b: now, was: this.lost });
      if (this.gaps.length > 4) this.gaps.shift();
      this.lost += gap - CLOCK_CFG.keep;
    }
    if (gap > 0) this.wall = now;
  }
  at(now) {
    for (const g of this.gaps) {
      if (now < g.b) {
        return (now > g.a ? g.a + Math.min(now - g.a, CLOCK_CFG.keep) : now) - g.was;
      }
    }
    return now - this.lost;
  }
};
var HoldTracker = class {
  constructor(callbacks) {
    this.held = null;
    this.on = callbacks;
  }
  press(id, kind, x = 0, canStart = true, y = 0) {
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
  has(id) {
    return !!this.held && this.held.id === id;
  }
  isStale(h, now) {
    if (!now || !h.loose) return false;
    if (now - h.loose.at >= CLOCK_CFG.void) {
      this.drop();
      return true;
    }
    return false;
  }
  move(id, x, now = 0) {
    const h = this.held;
    if (!this.has(id) || !h || this.isStale(h, now)) return;
    if (!Number.isFinite(x)) return;
    h.x = x;
    this.on.move(x, now);
  }
  setLoose(h, judge, now = 0, wait = 40) {
    if (this.isStale(h, now)) return;
    if (h.loose && (!judge || h.loose.judge)) return;
    h.loose = { at: performance.now(), judge, wait };
  }
  release(id, now, x) {
    const h = this.held;
    if (!this.has(id) || !h || this.isStale(h, now)) return;
    if (x !== void 0) this.move(id, x, now);
    this.held = null;
    this.on.release(now);
  }
  slip(id) {
    if (this.has(id) && this.held) this.setLoose(this.held, false);
  }
  lifted(now, x, ts = 0) {
    const h = this.held;
    if (!h || h.kind !== "touch" || this.isStale(h, ts)) return;
    if (Number.isFinite(x)) h.liftX = x;
    this.setLoose(h, true, now, 40);
  }
  taken(now = 0) {
    const h = this.held;
    if (!h || h.kind !== "touch" || this.isStale(h, now)) return;
    if (!(h.loose && h.loose.judge)) {
      h.loose = { at: performance.now(), judge: false, wait: 40 };
    }
  }
  drop() {
    if (this.held) {
      this.held = null;
      this.on.lost();
    }
  }
  step() {
    const h = this.held;
    const l = h?.loose;
    if (!h || !l || performance.now() - l.at < l.wait) return;
    if (l.judge) {
      this.release(h.id, l.at, h.liftX);
    } else {
      this.drop();
    }
  }
};
var EMPTY_TUT = Object.freeze({
  won1: false,
  seen2: false,
  seen3: false,
  seen5: false
});
function normalizeTut(raw) {
  if (!raw || typeof raw !== "object") return { ...EMPTY_TUT };
  const obj = raw;
  const t = obj.tut && typeof obj.tut === "object" ? obj.tut : obj;
  return {
    won1: !!t.won1,
    seen2: !!t.seen2,
    seen3: !!t.seen3,
    seen5: !!t.seen5
  };
}
function mergeTut(a, b) {
  const x = a ?? EMPTY_TUT;
  const y = b ?? EMPTY_TUT;
  return {
    won1: !!(x.won1 || y.won1),
    seen2: !!(x.seen2 || y.seen2),
    seen3: !!(x.seen3 || y.seen3),
    seen5: !!(x.seen5 || y.seen5)
  };
}
function detectPointerMode() {
  try {
    if (window.matchMedia) {
      if (window.matchMedia("(pointer: coarse)").matches) return "touch";
      if (window.matchMedia("(pointer: fine)").matches) return "mouse";
    }
  } catch {
  }
  return "ontouchstart" in window ? "touch" : "mouse";
}
function cueAnimState(time, { active = false, calm = false } = {}) {
  if (active) return { press: 1.12, glow: 1 };
  if (calm) return { press: 0.9, glow: 0.6 };
  const phase = time % 1.45 / 1.45;
  if (phase < 0.22) {
    const k2 = phase / 0.22;
    return { press: k2 * k2, glow: 0.25 + k2 * 0.75 };
  }
  if (phase < 0.76) {
    const k2 = (phase - 0.22) / 0.54;
    return { press: 1, glow: 0.85 + Math.sin(k2 * Math.PI * 2) * 0.15 };
  }
  const k = (phase - 0.76) / 0.24;
  return { press: 1 - k * k, glow: 0.25 + (1 - k) * 0.55 };
}
var TutorialState = class {
  constructor(flags = EMPTY_TUT, mode = detectPointerMode()) {
    this.won1 = !!flags.won1;
    this.seen2 = !!flags.seen2;
    this.seen3 = !!flags.seen3;
    this.seen5 = !!flags.seen5;
    this.mode = mode === "mouse" ? "mouse" : "touch";
  }
  get state() {
    return {
      won1: this.won1,
      seen2: this.seen2,
      seen3: this.seen3,
      seen5: this.seen5
    };
  }
  adopt(raw) {
    const next = mergeTut(this.state, normalizeTut(raw));
    const changed = next.won1 !== this.won1 || next.seen2 !== this.seen2 || next.seen3 !== this.seen3 || next.seen5 !== this.seen5;
    this.won1 = next.won1;
    this.seen2 = next.seen2;
    this.seen3 = next.seen3;
    this.seen5 = next.seen5;
    return changed;
  }
  setMode(mode) {
    const norm = mode === "mouse" ? "mouse" : "touch";
    if (norm === this.mode) return false;
    this.mode = norm;
    return true;
  }
  isFirstWinProtected(level) {
    return !this.won1 && level === 1;
  }
  shouldTeachSlide(level, bombs) {
    return bombs === 2 && level === 3 && !this.seen3;
  }
  shouldTeachChase(level, bombs) {
    return bombs === 3 && level === 5 && !this.seen5;
  }
  recordWin(level, { clear = false, ran = false } = {}) {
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
    cuts = 0
  }) {
    const m = this.mode === "mouse";
    if (this.isFirstWinProtected(level))
      return m ? "firstHoldMouse" : "firstHoldTouch";
    if (level === 1 && beat !== null && !cuts) return "dare";
    if (level === 2 && !this.seen2) return "guide2";
    if (level === 3 && !this.seen3) return m ? "guide3Mouse" : "guide3Touch";
    if (level === 5 && !this.seen5) return m ? "guide5Mouse" : "guide5Touch";
    if (bombs === 3) return m ? "holdThreeMouse" : "holdThree";
    if (bombs === 2) return m ? "holdTwoMouse" : "holdTwo";
    return m ? "holdOneMouse" : "holdOne";
  }
  clearHint(level) {
    const m = this.mode === "mouse";
    if (level === 2 && !this.seen2) return "guide2";
    if (level === 3 && !this.seen3) return m ? "guide3Mouse" : "guide3Touch";
    if (level === 5 && !this.seen5) return m ? "guide5Mouse" : "guide5Touch";
    return "twist";
  }
  armedHint({
    level,
    bombs,
    fresh,
    grew = false
  }) {
    const m = this.mode === "mouse";
    if (this.isFirstWinProtected(level)) {
      return { key: "holdWaitFire", delay: 0.04, n: 0 };
    }
    if (level === 2 && !this.seen2) {
      return { key: "guide2", delay: 0.08, n: 0 };
    }
    if (this.shouldTeachSlide(level, bombs)) {
      return {
        key: m ? "guide3Mouse" : "guide3Touch",
        delay: grew ? 0.35 : 0.08,
        n: 0
      };
    }
    if (this.shouldTeachChase(level, bombs)) {
      return { key: "slide3", delay: grew ? 0.55 : 0.1, n: 0 };
    }
    if (fresh && level > 1 && level !== 2 && level !== 3 && level !== 5) {
      return { key: "twist", delay: 0.3, n: level };
    }
    return { key: "", delay: 0, n: 0 };
  }
  retryHint({
    practice = false,
    done = false,
    lives = 3,
    slower = false
  }) {
    if (practice) return this.mode === "mouse" ? "tutRetryMouse" : "tutRetryTouch";
    if (done) return "gone";
    if (lives === 1) return "lastHeart";
    if (slower) return "slower";
    return "retry";
  }
  showIdleCue({
    state,
    level,
    readyForRetry = false
  }) {
    if (!this.isFirstWinProtected(level)) return false;
    return state === "idle" || (state === "whiff" || state === "boom") && readyForRetry;
  }
  adaptHintKey(key) {
    const m = this.mode === "mouse";
    const pairs = [
      ["firstHoldTouch", "firstHoldMouse"],
      ["holdOne", "holdOneMouse"],
      ["holdTwo", "holdTwoMouse"],
      ["holdThree", "holdThreeMouse"],
      ["guide3Touch", "guide3Mouse"],
      ["guide5Touch", "guide5Mouse"],
      ["tutRetryTouch", "tutRetryMouse"]
    ];
    for (const [touch, mouse] of pairs) {
      if (key === touch || key === mouse) return m ? mouse : touch;
    }
    return key;
  }
};

// src/game/i18n.ts
var COPY = {
  "en": {
    "html": "en",
    "page": "Don't Snip Yet!",
    "title": [
      "DON'T",
      "SNIP",
      "YET!"
    ],
    "name": "Don't Snip Yet!",
    "firstHoldTouch": "Hold screen, don't let go!",
    "firstHoldMouse": "Hold left click, don't let go!",
    "tapShort": "Keep holding!",
    "holdWaitFire": "Keep holding until it lights\u2026",
    "releaseNow": "LET GO!",
    "holdOne": "Hold to start",
    "holdOneMouse": "Hold left click",
    "wait": "Not yet\u2026",
    "level": [
      "LEVEL",
      "{n}"
    ],
    "levelIs": "Level {n}",
    "pre": "Level",
    "post": "",
    "cuts": "{n} to go",
    "holdTwo": "Hold and slide",
    "holdTwoMouse": "Hold click and slide",
    "holdThree": "Hold and slide",
    "holdThreeMouse": "Hold click and slide",
    "guide2": "Watch for bluffs, wait for fire!",
    "guide3Touch": "Hold and slide to pick a fuse",
    "guide3Mouse": "Hold click and slide to pick",
    "guide5Touch": "Hold and slide. Follow the spark!",
    "guide5Mouse": "Hold click. Follow the spark!",
    "tutEarly": [
      "TOO",
      "EARLY"
    ],
    "tutEarlySub": "Wait for real fire first",
    "tutLate": [
      "A BIT",
      "LATE"
    ],
    "tutLateSub": "Let go right when it lights",
    "tutHeld": [
      "HELD",
      "ON"
    ],
    "tutHeldSub": "Let go once it catches fire",
    "tutRetryTouch": "Free retry. Hold to try again.",
    "tutRetryMouse": "Free retry. Hold left click.",
    "twist": {
      "2": "Now it bluffs",
      "3": "Two bombs. Pick a side.",
      "4": "Don't mind the visitors",
      "5": "Three cowards. They run!",
      "6": "They run even faster",
      "7": "Two lighters, one real fire",
      "8": "They bluff together now",
      "9": "Three cowards, two lighters",
      "10": "BOSS: three on three",
      "rush": "Two bombs, short fuse",
      "trio": "Three cowards, short fuse",
      "twins": "Twin lighters are back",
      "crowd": "Three cowards, two lighters",
      "boss": "The boss is back, faster"
    },
    "slide": "Slide left or right",
    "slide3": "Slide left or right to switch",
    "chase": "Follow the spark!",
    "then": "Let go when one lights",
    "streak": "Streak",
    "best": "Best",
    "points": "Score",
    "ms": "ms",
    "sec": "s",
    "left": "Time left",
    "react": "Reaction {n} ms",
    "phew": [
      "PHEW!"
    ],
    "lucky": [
      "LUCKY!"
    ],
    "snipped": [
      "GOT",
      "IT!"
    ],
    "clean": [
      "CLEAN!"
    ],
    "cleared": [
      "CLEARED!"
    ],
    "bossDown": [
      "BOSS",
      "DOWN!"
    ],
    "nextIs": "Next: level",
    "nextPost": "",
    "early": [
      "TOO",
      "SOON"
    ],
    "earlyBy": "{n} s before it lit",
    "earlyYet": "It wasn't lit yet",
    "late": [
      "TOO",
      "LATE"
    ],
    "lateBy": "Missed by",
    "lateNear": "Only",
    "boom": [
      "BOOM!"
    ],
    "held": "You never let go",
    "wrong": [
      "WRONG",
      "ONE!"
    ],
    "litLeft": "The left one was lit",
    "litRight": "The right one was lit",
    "litMid": "The middle one was lit",
    "ranOff": "It ran off with the spark",
    "none": [
      "PICK",
      "ONE!"
    ],
    "noneSub": "Slide left or right first",
    "more": "{n} more to clear the level",
    "retry": "Hold to retry this level",
    "slower": "Hold to retry. A little slower.",
    "lastHeart": "Last heart! Hold to retry.",
    "gone": "No hearts left",
    "broke": "Interrupted. That one is free.",
    "hearts": "Hearts left: {n}",
    "plus": "Plus {n}",
    "target": "To beat",
    "passed": "You passed your friend!",
    "dare": "A friend scored {n}. Beat it!",
    "notMe": "NOT ME!",
    "end": {
      "label": "Your score",
      "first": "First record!",
      "record": "New record!",
      "tie": "Ties your record",
      "short": "{n} short of your best",
      "none": "No score yet. It gets easier.",
      "reached": "Reached",
      "level": "Level {n}",
      "longest": "Best streak",
      "row": "{n} in a row",
      "cuts": "Cuts",
      "fastest": "Fastest",
      "top": "Highest level",
      "msec": "{n} ms",
      "dash": "none",
      "again": "Play again",
      "share": "Share score",
      "over": "You beat your friend by {n}",
      "even": "Dead even with your friend: {n}",
      "under": "{n} short of your friend",
      "close": "Close"
    },
    "share": {
      "title": "Share your score",
      "making": "Drawing your picture\u2026",
      "failed": "The picture didn't work out. The words still do.",
      "send": "Send to a friend",
      "save": "Save picture",
      "copy": "Copy text and link",
      "copied": "Copied",
      "manual": "Select the text and copy it",
      "downloadHint": "No download? Press and hold or right-click the picture to save it.",
      "long": "Press and hold or right-click the picture to save it.",
      "noShare": "Sharing didn't open. Save the picture or copy the text.",
      "alt": "Score picture",
      "text": "I scored {n} in Don't Snip Yet! Level {l}, best streak {k}. Beat me: ",
      "text0": "I scored 0 in Don't Snip Yet! The bombs send their thanks. Beat me: ",
      "dare": "Can you beat me?",
      "link": "Challenge link"
    },
    "tale": {
      "zero": [
        "The bombs say thanks",
        "Three tries, three bangs, zero cuts."
      ],
      "zeroEarly": [
        "Snipped thin air",
        "Three times, before anything was lit."
      ],
      "zeroWrong": [
        "Loyal to the wrong one",
        "Three fires, three innocent fuses cut."
      ],
      "zeroStill": [
        "Hands of stone",
        "The fuse burned down. You watched."
      ],
      "near": [
        "{n} ms too late",
        "So close. The bomb still made it on time."
      ],
      "boss": [
        "Boss defused",
        "Three lighters bluffed. You cut the right one."
      ],
      "atBoss": [
        "Fell to the boss",
        "Three bombs, three lighters, one bad idea."
      ],
      "wrong3": [
        "Always the wrong one",
        "Three cuts, three innocent fuses."
      ],
      "early3": [
        "Faster than fire",
        "Jumped the gun all three times."
      ],
      "chain": [
        "{n} cuts in a row",
        "Then the bombs got their turn."
      ],
      "wrong": [
        "Wrong wire, right spirit",
        "A perfectly innocent fuse is gone."
      ],
      "ran": [
        "Outrun by a bomb",
        "It took the spark along. You stayed behind."
      ],
      "early": [
        "Quicker than the lighter",
        "You cut first. The fire came later."
      ],
      "still": [
        "Held on too long",
        "The scissors were ready. You were not."
      ],
      "quick": [
        "{n} ms reflexes",
        "Fast hands. The bomb was unimpressed."
      ],
      "rookie": [
        "Trainee bomb tickler",
        "Three cowards are still waiting to meet you."
      ],
      "junior": [
        "Apprentice snipper",
        "A little further and the cowards show up."
      ],
      "guard": [
        "Coward herder",
        "Three scared bombs, and one of you."
      ],
      "pro": [
        "Professional nerves",
        "{n} fuses cut. The bombs remember every one."
      ]
    },
    "langs": "Language",
    "auto": "Auto",
    "mute": "Mute",
    "unmute": "Turn sound on",
    "pace": "Fuse time {n} seconds",
    "pickLeft": "Left",
    "pickRight": "Right",
    "pickMid": "Middle",
    "scene": "An upright fuse with a lighter at the top and a bomb at the bottom. Open scissors wait in between.",
    "sceneTwo": "Two bombs side by side, each with its own upright fuse. Lighters hover at the tips. One pair of scissors waits below.",
    "sceneThree": "Three bombs side by side, each with its own upright fuse. All three are scared and change places. Lighters hover at the tips. One pair of scissors waits below.",
    "nogl": [
      "This device can't show 3D.",
      "Try another browser."
    ]
  },
  "zh": {
    "html": "zh-CN",
    "page": "\u5148\u522B\u526A\uFF01",
    "title": [
      "\u5148",
      "\u522B",
      "\u526A",
      "\uFF01"
    ],
    "name": "\u5148\u522B\u526A\uFF01",
    "firstHoldTouch": "\u957F\u6309\u5C4F\u5E55\uFF0C\u522B\u677E\u624B\uFF01",
    "firstHoldMouse": "\u6309\u4F4F\u9F20\u6807\u5DE6\u952E\uFF0C\u522B\u677E\u5F00\uFF01",
    "tapShort": "\u6309\u4F4F\u4E0D\u653E\u54E6\uFF01",
    "holdWaitFire": "\u7EE7\u7EED\u6309\u4F4F\uFF0C\u7B49\u5F15\u7EBF\u7740\u706B\u2026\u2026",
    "releaseNow": "\u677E\u624B\uFF01",
    "holdOne": "\u957F\u6309\u5F00\u59CB",
    "holdOneMouse": "\u6309\u4F4F\u5DE6\u952E\u5F00\u59CB",
    "wait": "\u522B\u6025",
    "level": [
      "\u7B2C",
      "{n}",
      "\u5173"
    ],
    "levelIs": "\u7B2C {n} \u5173",
    "pre": "\u7B2C",
    "post": "\u5173",
    "cuts": "\u8FD8\u5DEE {n} \u6B21",
    "holdTwo": "\u957F\u6309\u5DE6\u53F3\u6ED1",
    "holdTwoMouse": "\u6309\u4F4F\u5DE6\u952E\u5DE6\u53F3\u6ED1",
    "holdThree": "\u957F\u6309\u6ED1\u9009\u5F15\u7EBF",
    "holdThreeMouse": "\u6309\u4F4F\u5DE6\u952E\u6ED1\u9009\u5F15\u7EBF",
    "guide2": "\u5C0F\u5FC3\u5047\u52A8\u4F5C\uFF0C\u771F\u7740\u706B\u518D\u677E\uFF01",
    "guide3Touch": "\u6309\u4F4F\u5DE6\u53F3\u6ED1\u52A8\uFF0C\u9009\u62E9\u5F15\u7EBF",
    "guide3Mouse": "\u6309\u4F4F\u5DE6\u952E\u5DE6\u53F3\u6ED1\uFF0C\u9009\u62E9\u5F15\u7EBF",
    "guide5Touch": "\u6309\u4F4F\u5DE6\u53F3\u6ED1\uFF0C\u8FFD\u7740\u706B\u82B1\u526A",
    "guide5Mouse": "\u6309\u4F4F\u5DE6\u952E\u6ED1\u52A8\uFF0C\u8FFD\u7740\u706B\u82B1\u526A",
    "tutEarly": [
      "\u592A\u65E9\u4E86"
    ],
    "tutEarlySub": "\u7B49\u5F15\u7EBF\u771F\u7740\u706B\u518D\u677E",
    "tutLate": [
      "\u6162\u4E86\u70B9"
    ],
    "tutLateSub": "\u770B\u5230\u300C\u677E\u624B\uFF01\u300D\u7ACB\u523B\u653E",
    "tutHeld": [
      "\u5FD8\u677E\u624B"
    ],
    "tutHeldSub": "\u7740\u706B\u540E\u8981\u9A6C\u4E0A\u677E\u624B",
    "tutRetryTouch": "\u4E0D\u6263\u5FC3\uFF0C\u957F\u6309\u5C4F\u5E55\u91CD\u8BD5",
    "tutRetryMouse": "\u4E0D\u6263\u5FC3\uFF0C\u6309\u4F4F\u5DE6\u952E\u91CD\u8BD5",
    "twist": {
      "2": "\u6253\u706B\u673A\u5B66\u4F1A\u865A\u6643\u4E86",
      "3": "\u4E24\u9897\u70B8\u5F39\uFF0C\u9009\u4E00\u8FB9",
      "4": "\u6709\u5BA2\u4EBA\u6765\uFF0C\u522B\u5206\u5FC3",
      "5": "\u4E09\u4E2A\u80C6\u5C0F\u9B3C\uFF0C\u4F1A\u6362\u4F4D\u7F6E",
      "6": "\u8DD1\u5F97\u66F4\u5FEB\u4E86",
      "7": "\u4E24\u4E2A\u6253\u706B\u673A\uFF0C\u53EA\u6709\u4E00\u4E2A\u6765\u771F\u7684",
      "8": "\u5B83\u4FE9\u4E00\u8D77\u865A\u6643",
      "9": "\u4E09\u4E2A\u80C6\u5C0F\u9B3C\uFF0C\u4E24\u4E2A\u6253\u706B\u673A",
      "10": "BOSS\uFF1A\u4E09\u5BF9\u4E09",
      "rush": "\u4E24\u9897\u70B8\u5F39\uFF0C\u5F15\u7EBF\u66F4\u77ED",
      "trio": "\u4E09\u4E2A\u80C6\u5C0F\u9B3C\uFF0C\u5F15\u7EBF\u66F4\u77ED",
      "twins": "\u4E24\u4E2A\u6253\u706B\u673A\u53C8\u6765\u4E86",
      "crowd": "\u4E09\u4E2A\u80C6\u5C0F\u9B3C\uFF0C\u4E24\u4E2A\u6253\u706B\u673A",
      "boss": "BOSS \u53C8\u6765\u4E86\uFF0C\u66F4\u5FEB"
    },
    "slide": "\u5DE6\u53F3\u6ED1\uFF0C\u9009\u4E00\u6839",
    "slide3": "\u5DE6\u53F3\u6ED1\uFF0C\u6362\u4E00\u6839",
    "chase": "\u8FFD\u7740\u706B\u82B1\u526A\uFF01",
    "then": "\u7B49\u4E00\u6839\u7740\u4E86\u518D\u677E",
    "streak": "\u8FDE\u526A",
    "best": "\u6700\u9AD8",
    "points": "\u5F97\u5206",
    "ms": "\u6BEB\u79D2",
    "sec": "\u79D2",
    "left": "\u8FD8\u5269",
    "react": "\u53CD\u5E94 {n} \u6BEB\u79D2",
    "phew": [
      "\u9669\u80DC"
    ],
    "lucky": [
      "\u8499\u4E2D"
    ],
    "snipped": [
      "\u526A\u65AD"
    ],
    "clean": [
      "\u7A33\u4E86"
    ],
    "cleared": [
      "\u8FC7\u5173\uFF01"
    ],
    "bossDown": [
      "\u62FF\u4E0BBOSS\uFF01"
    ],
    "nextIs": "\u63A5\u4E0B\u6765 \u7B2C",
    "nextPost": "\u5173",
    "early": [
      "\u62A2\u526A"
    ],
    "earlyBy": "\u79BB\u70B9\u706B\u8FD8\u6709 {n} \u79D2",
    "earlyYet": "\u8FD8\u6CA1\u70B9\u7740",
    "late": [
      "\u665A\u4E86"
    ],
    "lateBy": "\u6162\u4E86",
    "lateNear": "\u53EA\u5DEE",
    "boom": [
      "\u70B8\u4E86"
    ],
    "held": "\u6CA1\u677E\u624B",
    "wrong": [
      "\u526A\u9519\u4E86\uFF01"
    ],
    "litLeft": "\u7740\u7684\u662F\u5DE6\u8FB9\u90A3\u6839",
    "litRight": "\u7740\u7684\u662F\u53F3\u8FB9\u90A3\u6839",
    "litMid": "\u7740\u7684\u662F\u4E2D\u95F4\u90A3\u6839",
    "ranOff": "\u5B83\u5E26\u7740\u706B\u82B1\u8DD1\u4E86",
    "none": [
      "\u6CA1\u9009\uFF01"
    ],
    "noneSub": "\u5148\u5DE6\u53F3\u6ED1\uFF0C\u9009\u4E00\u6839",
    "more": "\u518D\u526A\u65AD {n} \u6B21\u5C31\u8FC7\u5173",
    "retry": "\u6309\u4F4F\uFF0C\u91CD\u8BD5\u8FD9\u4E00\u5173",
    "slower": "\u6309\u4F4F\u91CD\u8BD5\uFF0C\u653E\u6162\u4E00\u70B9",
    "lastHeart": "\u6700\u540E\u4E00\u9897\u5FC3\uFF01\u6309\u4F4F\u91CD\u8BD5",
    "gone": "\u4E09\u9897\u5FC3\u7528\u5B8C\u4E86",
    "broke": "\u521A\u624D\u88AB\u6253\u65AD\uFF0C\u4E0D\u7B97",
    "hearts": "\u8FD8\u5269 {n} \u9897\u5FC3",
    "plus": "\u52A0 {n} \u5206",
    "target": "\u76EE\u6807",
    "passed": "\u8D85\u8FC7\u597D\u53CB\u4E86\uFF01",
    "dare": "\u597D\u53CB\u62FF\u4E86 {n} \u5206\uFF0C\u6765\u8D85\u8FC7\u5B83",
    "notMe": "\u4E0D\u662F\u6211\uFF01",
    "end": {
      "label": "\u672C\u5C40\u5F97\u5206",
      "first": "\u9996\u4E2A\u7EAA\u5F55\uFF01",
      "record": "\u65B0\u7EAA\u5F55\uFF01",
      "tie": "\u8FFD\u5E73\u4E2A\u4EBA\u6700\u9AD8\u5206",
      "short": "\u79BB\u4E2A\u4EBA\u6700\u9AD8\u5206\u8FD8\u5DEE {n}",
      "none": "\u8FD8\u6CA1\u6709\u5F97\u5206\uFF0C\u4E0B\u4E00\u5C40\u4F1A\u6709\u7684",
      "reached": "\u5230\u8FBE",
      "level": "\u7B2C {n} \u5173",
      "longest": "\u6700\u957F\u8FDE\u526A",
      "row": "{n} \u8FDE",
      "cuts": "\u526A\u5BF9",
      "fastest": "\u6700\u5FEB\u53CD\u5E94",
      "top": "\u5386\u53F2\u6700\u9AD8",
      "msec": "{n} \u6BEB\u79D2",
      "dash": "\u65E0",
      "again": "\u518D\u6765\u4E00\u6B21",
      "share": "\u5206\u4EAB\u6210\u7EE9",
      "over": "\u6BD4\u597D\u53CB\u591A {n} \u5206\uFF01",
      "even": "\u548C\u597D\u53CB\u6253\u5E73\uFF0C\u90FD\u662F {n} \u5206",
      "under": "\u79BB\u597D\u53CB\u8FD8\u5DEE {n} \u5206",
      "close": "\u5173\u95ED"
    },
    "share": {
      "title": "\u5206\u4EAB\u6210\u7EE9",
      "making": "\u6B63\u5728\u753B\u6210\u7EE9\u56FE\u2026",
      "failed": "\u6210\u7EE9\u56FE\u6CA1\u753B\u6210\uFF0C\u6587\u5B57\u8FD8\u80FD\u5206\u4EAB",
      "send": "\u53D1\u7ED9\u670B\u53CB",
      "save": "\u4FDD\u5B58\u56FE\u7247",
      "copy": "\u590D\u5236\u6587\u5B57\u548C\u94FE\u63A5",
      "copied": "\u5DF2\u590D\u5236",
      "manual": "\u9009\u4E2D\u4E0B\u9762\u7684\u6587\u5B57\u590D\u5236",
      "downloadHint": "\u6CA1\u770B\u5230\u4E0B\u8F7D\uFF1F\u957F\u6309\u4E0A\u56FE\u6216\u53F3\u952E\u53E6\u5B58\u4E3A",
      "long": "\u957F\u6309\u4E0A\u56FE\u6216\u53F3\u952E\u4FDD\u5B58\u539F\u56FE",
      "noShare": "\u6CA1\u80FD\u6253\u5F00\u5206\u4EAB\uFF0C\u53EF\u4EE5\u5B58\u56FE\u6216\u590D\u5236\u6587\u5B57",
      "alt": "\u6210\u7EE9\u56FE",
      "text": "\u300A\u5148\u522B\u526A\uFF01\u300B\u6211\u62FF\u4E86 {n} \u5206\uFF0C\u5230\u4E86\u7B2C {l} \u5173\uFF0C\u6700\u957F {k} \u8FDE\u526A\u3002\u6765\u8D85\u8FC7\u6211\uFF1A",
      "text0": "\u300A\u5148\u522B\u526A\uFF01\u300B\u6211\u62FF\u4E86 0 \u5206\uFF0C\u70B8\u5F39\u4EEC\u5411\u6211\u81F4\u8C22\u3002\u6765\u8D85\u8FC7\u6211\uFF1A",
      "dare": "\u4F60\u80FD\u8D85\u8FC7\u6211\u5417\uFF1F",
      "link": "\u6311\u6218\u94FE\u63A5"
    },
    "tale": {
      "zero": [
        "\u70B8\u5F39\uFF1A\u8C22\u8C22\u60E0\u987E",
        "\u4E09\u6B21\u673A\u4F1A\uFF0C\u4E09\u58F0\u5DE8\u54CD\uFF0C\u4E00\u6839\u6CA1\u526A\u65AD"
      ],
      "zeroEarly": [
        "\u526A\u4E86\u4E09\u6B21\u7A7A\u6C14",
        "\u706B\u8FD8\u6CA1\u70B9\uFF0C\u526A\u5200\u5148\u52A8\u4E86"
      ],
      "zeroWrong": [
        "\u4E13\u526A\u6CA1\u7740\u706B\u7684",
        "\u4E09\u6B21\u7740\u706B\uFF0C\u4E09\u6B21\u526A\u4E86\u65C1\u8FB9\u90A3\u6839"
      ],
      "zeroStill": [
        "\u770B\u7740\u5B83\u70E7\u5B8C",
        "\u526A\u5200\u51C6\u5907\u597D\u4E86\uFF0C\u624B\u6CA1\u52A8"
      ],
      "near": [
        "\u53EA\u6162\u4E86 {n} \u6BEB\u79D2",
        "\u7B2C {l} \u5173\uFF0C\u706B\u6BD4\u526A\u5200\u5148\u5230\u4E00\u6B65"
      ],
      "boss": [
        "BOSS \u88AB\u4F60\u526A\u4E86",
        "\u4E09\u4E2A\u6253\u706B\u673A\u4E00\u8D77\u6F14\uFF0C\u6CA1\u9A97\u5230\u4F60"
      ],
      "atBoss": [
        "\u5012\u5728 BOSS \u9762\u524D",
        "\u4E09\u9897\u70B8\u5F39\uFF0C\u4E09\u4E2A\u6253\u706B\u673A\uFF0C\u4E00\u6B21\u624B\u6296"
      ],
      "wrong3": [
        "\u6B21\u6B21\u526A\u9519\u7EBF",
        "\u4E09\u9897\u5FC3\uFF0C\u5168\u7ED9\u4E86\u6CA1\u7740\u706B\u7684\u90A3\u6839"
      ],
      "early3": [
        "\u6BD4\u6253\u706B\u673A\u8FD8\u6025",
        "\u4E09\u6B21\u90FD\u662F\u706B\u6CA1\u70B9\u5C31\u526A"
      ],
      "chain": [
        "\u4E00\u53E3\u6C14\u526A\u4E86 {n} \u6839",
        "\u7136\u540E\u8F6E\u5230\u70B8\u5F39\u4E86"
      ],
      "wrong": [
        "\u526A\u9519\u7EBF\uFF0C\u52C7\u6C14\u53EF\u5609",
        "\u90A3\u6839\u5F15\u7EBF\u771F\u7684\u662F\u65E0\u8F9C\u7684"
      ],
      "ran": [
        "\u88AB\u70B8\u5F39\u8DD1\u8D62\u4E86",
        "\u5B83\u5E26\u7740\u706B\u82B1\u6362\u4E86\u4F4D\u7F6E\uFF0C\u4F60\u6CA1\u8DDF\u4E0A"
      ],
      "early": [
        "\u624B\u6BD4\u706B\u5FEB",
        "\u526A\u5200\u5148\u5230\uFF0C\u706B\u540E\u5230"
      ],
      "still": [
        "\u634F\u5F97\u592A\u7D27\u4E86",
        "\u526A\u5200\u5728\u7B49\u4F60\u677E\u624B\uFF0C\u70B8\u5F39\u6CA1\u7B49"
      ],
      "quick": [
        "\u53CD\u5E94 {n} \u6BEB\u79D2",
        "\u624B\u662F\u771F\u5FEB\uFF0C\u70B8\u5F39\u4E5F\u662F\u771F\u54CD"
      ],
      "rookie": [
        "\u5B9E\u4E60\u62C6\u5F39\u5458",
        "\u4E09\u4E2A\u80C6\u5C0F\u9B3C\u8FD8\u7B49\u7740\u89C1\u4F60"
      ],
      "junior": [
        "\u89C1\u4E60\u62C6\u5F39\u5458",
        "\u518D\u5F80\u524D\u4E00\u70B9\uFF0C\u80C6\u5C0F\u9B3C\u4EEC\u5C31\u6765\u4E86"
      ],
      "guard": [
        "\u80C6\u5C0F\u9B3C\u7684\u4FDD\u9556",
        "\u4E09\u9897\u90FD\u6015\uFF0C\u53EA\u6709\u4F60\u6562\u52A8\u526A\u5200"
      ],
      "pro": [
        "\u62C6\u5F39\u8001\u624B",
        "\u526A\u5BF9 {n} \u6839\uFF0C\u70B8\u5F39\u90FD\u8BB0\u5F97\u4F60"
      ]
    },
    "langs": "\u8BED\u8A00",
    "auto": "\u8DDF\u968F\u7CFB\u7EDF",
    "mute": "\u9759\u97F3",
    "unmute": "\u6253\u5F00\u58F0\u97F3",
    "pace": "\u5F15\u7EBF {n} \u79D2",
    "pickLeft": "\u5DE6",
    "pickRight": "\u53F3",
    "pickMid": "\u4E2D",
    "scene": "\u4E00\u6839\u7AD6\u7740\u7684\u5F15\u7EBF\uFF0C\u4E0A\u7AEF\u662F\u6253\u706B\u673A\uFF0C\u4E0B\u7AEF\u662F\u70B8\u5F39\uFF0C\u4E00\u628A\u526A\u5200\u5F20\u5F00\u5200\u53E3\u7B49\u5728\u4E2D\u95F4",
    "sceneTwo": "\u4E24\u9897\u70B8\u5F39\u5E76\u6392\uFF0C\u5404\u6709\u4E00\u6839\u7AD6\u7740\u7684\u5F15\u7EBF\u3002\u6253\u706B\u673A\u505C\u5728\u7EBF\u5934\u65C1\u8FB9\uFF0C\u4E00\u628A\u526A\u5200\u7B49\u5728\u4E0B\u9762",
    "sceneThree": "\u4E09\u9897\u70B8\u5F39\u5E76\u6392\uFF0C\u5404\u6709\u4E00\u6839\u7AD6\u7740\u7684\u5F15\u7EBF\uFF0C\u4E09\u9897\u90FD\u5F88\u5BB3\u6015\uFF0C\u4F1A\u4E92\u76F8\u6362\u4F4D\u7F6E\u3002\u6253\u706B\u673A\u505C\u5728\u7EBF\u5934\u65C1\u8FB9\uFF0C\u4E00\u628A\u526A\u5200\u7B49\u5728\u4E0B\u9762",
    "nogl": [
      "\u8FD9\u53F0\u8BBE\u5907\u6253\u4E0D\u5F00 3D \u753B\u9762\uFF0C",
      "\u6362\u4E2A\u6D4F\u89C8\u5668\u518D\u8BD5\u8BD5\u3002"
    ]
  },
  "ja": {
    "html": "ja",
    "page": "\u307E\u3060\u5207\u308B\u306A\uFF01",
    "title": [
      "\u307E",
      "\u3060",
      "\u5207",
      "\u308B",
      "\u306A",
      "\uFF01"
    ],
    "name": "\u307E\u3060\u5207\u308B\u306A\uFF01",
    "firstHoldTouch": "\u9577\u62BC\u3057\u3057\u305F\u307E\u307E\u3001\u96E2\u3055\u306A\u3044\u3067\uFF01",
    "firstHoldMouse": "\u5DE6\u30AF\u30EA\u30C3\u30AF\u9577\u62BC\u3057\u3001\u96E2\u3055\u306A\u3044\u3067\uFF01",
    "tapShort": "\u62BC\u3057\u7D9A\u3051\u3066\u306D\uFF01",
    "holdWaitFire": "\u305D\u306E\u307E\u307E\u9577\u62BC\u3057\u3001\u706B\u304C\u3064\u304F\u307E\u3067\u2026",
    "releaseNow": "\u96E2\u305B\uFF01",
    "holdOne": "\u9577\u62BC\u3057\u3067\u30B9\u30BF\u30FC\u30C8",
    "holdOneMouse": "\u5DE6\u9577\u62BC\u3057\u3067\u30B9\u30BF\u30FC\u30C8",
    "wait": "\u307E\u3060\u307E\u3060\u2026",
    "level": [
      "\u30B9\u30C6\u30FC\u30B8",
      "{n}"
    ],
    "levelIs": "\u30B9\u30C6\u30FC\u30B8{n}",
    "pre": "\u30B9\u30C6\u30FC\u30B8",
    "post": "",
    "cuts": "\u3042\u3068{n}\u56DE",
    "holdTwo": "\u9577\u62BC\u3057\u3057\u3066\u5DE6\u53F3\u306B\u6ED1\u3089\u3059",
    "holdTwoMouse": "\u5DE6\u9577\u62BC\u3057\u3067\u5DE6\u53F3\u306B\u6ED1\u3089\u3059",
    "holdThree": "\u9577\u62BC\u3057\u3067\u5DE6\u53F3\u306B\u5207\u66FF",
    "holdThreeMouse": "\u5DE6\u9577\u62BC\u3057\u3067\u5DE6\u53F3\u306B\u5207\u66FF",
    "guide2": "\u30D5\u30A7\u30A4\u30F3\u30C8\u6CE8\u610F\uFF01\u672C\u7269\u306E\u706B\u3067\u96E2\u305D\u3046",
    "guide3Touch": "\u9577\u62BC\u3057\u306E\u307E\u307E\u5DE6\u53F3\u306B\u52D5\u304B\u3057\u3066\u9078\u3076",
    "guide3Mouse": "\u5DE6\u9577\u62BC\u3057\u3067\u5DE6\u53F3\u306B\u52D5\u304B\u3057\u3066\u9078\u3076",
    "guide5Touch": "\u9577\u62BC\u3057\u3067\u5DE6\u53F3\u306B\u52D5\u304B\u3057\u706B\u82B1\u3092\u8FFD\u3046",
    "guide5Mouse": "\u5DE6\u9577\u62BC\u3057\u3067\u52D5\u304B\u3057\u706B\u82B1\u3092\u8FFD\u3046",
    "tutEarly": [
      "\u65E9\u3059\u304E"
    ],
    "tutEarlySub": "\u706B\u304C\u3064\u3044\u3066\u304B\u3089\u96E2\u305D\u3046",
    "tutLate": [
      "\u304A\u3057\u3044"
    ],
    "tutLateSub": "\u300C\u96E2\u305B\uFF01\u300D\u3067\u3059\u3050\u96E2\u305D\u3046",
    "tutHeld": [
      "\u96E2\u3057\u5FD8\u308C"
    ],
    "tutHeldSub": "\u706B\u304C\u3064\u3044\u305F\u3089\u3059\u3050\u96E2\u305D\u3046",
    "tutRetryTouch": "\u30CF\u30FC\u30C8\u6E1B\u3089\u305A\uFF01\u9577\u62BC\u3057\u3067\u518D\u6311\u6226",
    "tutRetryMouse": "\u30CF\u30FC\u30C8\u6E1B\u3089\u305A\uFF01\u5DE6\u9577\u62BC\u3057\u3067\u518D\u6311\u6226",
    "twist": {
      "2": "\u30D5\u30A7\u30A4\u30F3\u30C8\u304C\u6765\u308B\u3088",
      "3": "\u7206\u5F3E\u306F2\u3064\u3002\u3069\u3063\u3061\u304B\u9078\u307C\u3046",
      "4": "\u5909\u306A\u304A\u5BA2\u306F\u6C17\u306B\u3057\u306A\u3044",
      "5": "\u5F31\u866B\u304C3\u4EBA\u3001\u5834\u6240\u3092\u304B\u308F\u308B\u3088",
      "6": "\u3082\u3063\u3068\u901F\u304F\u9003\u3052\u308B",
      "7": "\u30E9\u30A4\u30BF\u30FC2\u3064\u3001\u672C\u7269\u306E\u706B\u306F1\u3064",
      "8": "2\u3064\u305D\u308D\u3063\u3066\u30D5\u30A7\u30A4\u30F3\u30C8",
      "9": "\u5F31\u866B3\u4EBA\u3001\u30E9\u30A4\u30BF\u30FC2\u3064",
      "10": "\u30DC\u30B9\uFF1A3\u5BFE3",
      "rush": "\u7206\u5F3E2\u3064\u3001\u77ED\u3044\u5C0E\u706B\u7DDA",
      "trio": "\u5F31\u866B3\u4EBA\u3001\u77ED\u3044\u5C0E\u706B\u7DDA",
      "twins": "\u30E9\u30A4\u30BF\u30FC2\u3064\u3001\u3075\u305F\u305F\u3073",
      "crowd": "\u5F31\u866B3\u4EBA\u3001\u30E9\u30A4\u30BF\u30FC2\u3064",
      "boss": "\u30DC\u30B9\u518D\u3073\u3002\u3082\u3063\u3068\u901F\u3044"
    },
    "slide": "\u5DE6\u53F3\u306B\u52D5\u304B\u3057\u3066\u9078\u3076",
    "slide3": "\u5DE6\u53F3\u306B\u52D5\u304B\u3057\u3066\u5207\u308A\u304B\u3048",
    "chase": "\u706B\u82B1\u3092\u8FFD\u3063\u3066\u5207\u308C\uFF01",
    "then": "\u706B\u304C\u3064\u3044\u305F\u3089\u96E2\u3059",
    "streak": "\u9023\u7D9A",
    "best": "\u6700\u9AD8",
    "points": "\u30B9\u30B3\u30A2",
    "ms": "\u30DF\u30EA\u79D2",
    "sec": "\u79D2",
    "left": "\u6B8B\u308A",
    "react": "\u53CD\u5FDC {n}\u30DF\u30EA\u79D2",
    "phew": [
      "\u30AE\u30EA\u30AE\u30EA\uFF01"
    ],
    "lucky": [
      "\u307E\u3050\u308C\uFF01"
    ],
    "snipped": [
      "\u5207\u308C\u305F\uFF01"
    ],
    "clean": [
      "\u304A\u898B\u4E8B\uFF01"
    ],
    "cleared": [
      "\u30AF\u30EA\u30A2\uFF01"
    ],
    "bossDown": [
      "\u30DC\u30B9\u6483\u7834\uFF01"
    ],
    "nextIs": "\u6B21\u306F\u30B9\u30C6\u30FC\u30B8",
    "nextPost": "",
    "early": [
      "\u65E9\u3059\u304E\uFF01"
    ],
    "earlyBy": "\u7740\u706B\u306E{n}\u79D2\u524D",
    "earlyYet": "\u307E\u3060\u706B\u306F\u3064\u3044\u3066\u306A\u3044",
    "late": [
      "\u9045\u3044\uFF01"
    ],
    "lateBy": "\u9045\u308C",
    "lateNear": "\u308F\u305A\u304B",
    "boom": [
      "\u30C9\u30AB\u30F3\uFF01"
    ],
    "held": "\u6307\u3092\u96E2\u3055\u306A\u304B\u3063\u305F",
    "wrong": [
      "\u305D\u3063\u3061\u3058\u3083\u306A\u3044\uFF01"
    ],
    "litLeft": "\u706B\u304C\u3064\u3044\u305F\u306E\u306F\u5DE6",
    "litRight": "\u706B\u304C\u3064\u3044\u305F\u306E\u306F\u53F3",
    "litMid": "\u706B\u304C\u3064\u3044\u305F\u306E\u306F\u771F\u3093\u4E2D",
    "ranOff": "\u706B\u82B1\u3054\u3068\u9003\u3052\u3089\u308C\u305F",
    "none": [
      "\u9078\u3093\u3067\u306A\u3044\uFF01"
    ],
    "noneSub": "\u5148\u306B\u5DE6\u53F3\u306B\u52D5\u304B\u3057\u3066\u9078\u3076",
    "more": "\u3042\u3068{n}\u56DE\u3067\u30AF\u30EA\u30A2",
    "retry": "\u9577\u62BC\u3057\u3067\u540C\u3058\u30B9\u30C6\u30FC\u30B8\u306B\u518D\u6311\u6226",
    "slower": "\u9577\u62BC\u3057\u3067\u518D\u6311\u6226\u3002\u5C11\u3057\u3086\u3063\u304F\u308A",
    "lastHeart": "\u6700\u5F8C\u306E\u30CF\u30FC\u30C8\uFF01\u9577\u62BC\u3057\u3067\u518D\u6311\u6226",
    "gone": "\u30CF\u30FC\u30C8\u304C\u306A\u304F\u306A\u3063\u305F",
    "broke": "\u4E2D\u65AD\u3057\u305F\u306E\u3067\u30CE\u30FC\u30AB\u30A6\u30F3\u30C8",
    "hearts": "\u6B8B\u308A\u30CF\u30FC\u30C8{n}",
    "plus": "{n}\u70B9\u30D7\u30E9\u30B9",
    "target": "\u76EE\u6A19",
    "passed": "\u53CB\u3060\u3061\u3092\u8D85\u3048\u305F\uFF01",
    "dare": "\u53CB\u3060\u3061\u306F{n}\u70B9\u3002\u8D85\u3048\u3066\u307F\u3088\u3046",
    "notMe": "\u3061\u304C\u3046\u3088\uFF01",
    "end": {
      "label": "\u4ECA\u56DE\u306E\u30B9\u30B3\u30A2",
      "first": "\u521D\u8A18\u9332\uFF01",
      "record": "\u65B0\u8A18\u9332\uFF01",
      "tie": "\u81EA\u5DF1\u30D9\u30B9\u30C8\u3068\u30BF\u30A4",
      "short": "\u81EA\u5DF1\u30D9\u30B9\u30C8\u307E\u3067\u3042\u3068{n}",
      "none": "\u307E\u30600\u70B9\u3002\u6B21\u306F\u304D\u3063\u3068\u5207\u308C\u308B",
      "reached": "\u5230\u9054",
      "level": "\u30B9\u30C6\u30FC\u30B8{n}",
      "longest": "\u6700\u9577\u9023\u7D9A",
      "row": "{n}\u9023\u7D9A",
      "cuts": "\u6210\u529F",
      "fastest": "\u6700\u901F\u53CD\u5FDC",
      "top": "\u6700\u9AD8\u5230\u9054",
      "msec": "{n}\u30DF\u30EA\u79D2",
      "dash": "\u306A\u3057",
      "again": "\u3082\u3046\u4E00\u56DE",
      "share": "\u30B9\u30B3\u30A2\u3092\u30B7\u30A7\u30A2",
      "over": "\u53CB\u3060\u3061\u306B{n}\u70B9\u5DEE\u3067\u52DD\u3061\uFF01",
      "even": "\u53CB\u3060\u3061\u3068\u540C\u70B9\u3001{n}\u70B9",
      "under": "\u53CB\u3060\u3061\u307E\u3067\u3042\u3068{n}\u70B9",
      "close": "\u9589\u3058\u308B"
    },
    "share": {
      "title": "\u30B9\u30B3\u30A2\u3092\u30B7\u30A7\u30A2",
      "making": "\u753B\u50CF\u3092\u4F5C\u3063\u3066\u3044\u307E\u3059\u2026",
      "failed": "\u753B\u50CF\u306F\u4F5C\u308C\u307E\u305B\u3093\u3067\u3057\u305F\u3002\u6587\u7AE0\u306F\u9001\u308C\u307E\u3059",
      "send": "\u53CB\u3060\u3061\u306B\u9001\u308B",
      "save": "\u753B\u50CF\u3092\u4FDD\u5B58",
      "copy": "\u6587\u7AE0\u3068\u30EA\u30F3\u30AF\u3092\u30B3\u30D4\u30FC",
      "copied": "\u30B3\u30D4\u30FC\u3057\u307E\u3057\u305F",
      "manual": "\u4E0B\u306E\u6587\u7AE0\u3092\u9078\u3093\u3067\u30B3\u30D4\u30FC",
      "downloadHint": "\u30C0\u30A6\u30F3\u30ED\u30FC\u30C9\u3067\u304D\u306A\u3044\u5834\u5408\u306F\u753B\u50CF\u3092\u9577\u62BC\u3057\u3001\u307E\u305F\u306F\u53F3\u30AF\u30EA\u30C3\u30AF\u3057\u3066\u4FDD\u5B58",
      "long": "\u753B\u50CF\u3092\u9577\u62BC\u3057\u3001\u307E\u305F\u306F\u53F3\u30AF\u30EA\u30C3\u30AF\u3057\u3066\u4FDD\u5B58",
      "noShare": "\u30B7\u30A7\u30A2\u3092\u958B\u3051\u307E\u305B\u3093\u3067\u3057\u305F\u3002\u4FDD\u5B58\u304B\u30B3\u30D4\u30FC\u3092\u3069\u3046\u305E",
      "alt": "\u30B9\u30B3\u30A2\u753B\u50CF",
      "text": "\u300C\u307E\u3060\u5207\u308B\u306A\uFF01\u300D\u3067{n}\u70B9\u3002\u30B9\u30C6\u30FC\u30B8{l}\u307E\u3067\u3001\u6700\u9577{k}\u9023\u7D9A\u3002\u8D85\u3048\u3066\u307F\u3066\uFF1A",
      "text0": "\u300C\u307E\u3060\u5207\u308B\u306A\uFF01\u300D\u30670\u70B9\u3002\u7206\u5F3E\u306B\u611F\u8B1D\u3055\u308C\u307E\u3057\u305F\u3002\u8D85\u3048\u3066\u307F\u3066\uFF1A",
      "dare": "\u3053\u306E\u30B9\u30B3\u30A2\u3001\u8D85\u3048\u3089\u308C\u308B\uFF1F",
      "link": "\u6311\u6226\u30EA\u30F3\u30AF"
    },
    "tale": {
      "zero": [
        "\u7206\u5F3E\u300C\u6BCE\u5EA6\u3069\u3046\u3082\u300D",
        "3\u56DE\u6311\u6226\u30013\u56DE\u30C9\u30AB\u30F3\u3001\u6210\u529F\u30BC\u30ED"
      ],
      "zeroEarly": [
        "\u7A7A\u6C17\u30923\u56DE\u5207\u3063\u305F",
        "\u706B\u304C\u3064\u304F\u524D\u306B\u30CF\u30B5\u30DF\u304C\u52D5\u3044\u305F"
      ],
      "zeroWrong": [
        "\u3068\u306A\u308A\u3070\u304B\u308A\u5207\u308B\u4EBA",
        "3\u56DE\u3068\u3082\u3001\u71C3\u3048\u3066\u306A\u3044\u307B\u3046\u3092\u5207\u3063\u305F"
      ],
      "zeroStill": [
        "\u898B\u5B88\u308A\u3059\u304E\u305F",
        "\u30CF\u30B5\u30DF\u306F\u5F85\u3063\u3066\u3044\u305F\u3002\u6307\u306F\u52D5\u304B\u306A\u304B\u3063\u305F"
      ],
      "near": [
        "{n}\u30DF\u30EA\u79D2\u3060\u3051\u9045\u523B",
        "\u30B9\u30C6\u30FC\u30B8{l}\u3002\u706B\u306E\u307B\u3046\u304C\u4E00\u8DB3\u65E9\u304B\u3063\u305F"
      ],
      "boss": [
        "\u30DC\u30B9\u3092\u5207\u308A\u629C\u3051\u305F",
        "3\u3064\u306E\u30E9\u30A4\u30BF\u30FC\u306E\u829D\u5C45\u3092\u898B\u7834\u3063\u305F"
      ],
      "atBoss": [
        "\u30DC\u30B9\u306E\u524D\u3067\u6563\u308B",
        "\u7206\u5F3E3\u3064\u3001\u30E9\u30A4\u30BF\u30FC3\u3064\u3001\u624B\u3076\u308C1\u56DE"
      ],
      "wrong3": [
        "3\u56DE\u3068\u3082\u3061\u304C\u3046\u7DDA",
        "\u30CF\u30FC\u30C83\u3064\u3001\u7121\u5B9F\u306E\u5C0E\u706B\u7DDA\u306B\u3055\u3055\u3052\u305F"
      ],
      "early3": [
        "\u30E9\u30A4\u30BF\u30FC\u3088\u308A\u305B\u3063\u304B\u3061",
        "3\u56DE\u3068\u3082\u706B\u304C\u3064\u304F\u524D\u306B\u5207\u3063\u305F"
      ],
      "chain": [
        "\u4E00\u6C17\u306B{n}\u672C\u5207\u3063\u305F",
        "\u305D\u306E\u3042\u3068\u306F\u7206\u5F3E\u306E\u756A"
      ],
      "wrong": [
        "\u3061\u304C\u3046\u7DDA\u3001\u3044\u3044\u5EA6\u80F8",
        "\u3042\u306E\u5C0E\u706B\u7DDA\u306F\u7121\u5B9F\u3060\u3063\u305F"
      ],
      "ran": [
        "\u7206\u5F3E\u306B\u9003\u3052\u5207\u3089\u308C\u305F",
        "\u706B\u82B1\u3054\u3068\u5834\u6240\u3092\u304B\u308F\u3063\u305F\u3002\u8FFD\u3044\u3064\u3051\u306A\u304B\u3063\u305F"
      ],
      "early": [
        "\u706B\u3088\u308A\u901F\u3044\u624B",
        "\u30CF\u30B5\u30DF\u304C\u5148\u3001\u706B\u306F\u3042\u3068"
      ],
      "still": [
        "\u306B\u304E\u308A\u3057\u3081\u3059\u304E",
        "\u30CF\u30B5\u30DF\u306F\u5F85\u3063\u305F\u3002\u7206\u5F3E\u306F\u5F85\u305F\u306A\u304B\u3063\u305F"
      ],
      "quick": [
        "\u53CD\u5FDC{n}\u30DF\u30EA\u79D2",
        "\u624B\u306F\u901F\u3044\u3002\u7206\u5F3E\u3082\u3046\u308B\u3055\u3044"
      ],
      "rookie": [
        "\u7206\u5F3E\u51E6\u7406\u306E\u898B\u7FD2\u3044",
        "\u5F31\u866B3\u4EBA\u304C\u307E\u3060\u5F85\u3063\u3066\u3044\u308B"
      ],
      "junior": [
        "\u304B\u3051\u3060\u3057\u51E6\u7406\u73ED",
        "\u3082\u3046\u5C11\u3057\u3067\u5F31\u866B\u305F\u3061\u306B\u4F1A\u3048\u308B"
      ],
      "guard": [
        "\u5F31\u866B\u306E\u30DC\u30C7\u30A3\u30FC\u30AC\u30FC\u30C9",
        "3\u3064\u3068\u3082\u3075\u308B\u3048\u3066\u3044\u305F\u3002\u30CF\u30B5\u30DF\u306F\u304D\u307F\u3060\u3051"
      ],
      "pro": [
        "\u51E6\u7406\u73ED\u306E\u30D9\u30C6\u30E9\u30F3",
        "{n}\u672C\u5207\u3063\u305F\u3002\u7206\u5F3E\u306F\u307F\u3093\u306A\u899A\u3048\u3066\u3044\u308B"
      ]
    },
    "langs": "\u8A00\u8A9E",
    "auto": "\u81EA\u52D5",
    "mute": "\u97F3\u3092\u6D88\u3059",
    "unmute": "\u97F3\u3092\u51FA\u3059",
    "pace": "\u5C0E\u706B\u7DDA {n}\u79D2",
    "pickLeft": "\u5DE6",
    "pickRight": "\u53F3",
    "pickMid": "\u771F\u3093\u4E2D",
    "scene": "\u307E\u3063\u3059\u3050\u7ACB\u3063\u305F\u5C0E\u706B\u7DDA\u3002\u4E0A\u306B\u30E9\u30A4\u30BF\u30FC\u3001\u4E0B\u306B\u7206\u5F3E\u3001\u9593\u306B\u958B\u3044\u305F\u30CF\u30B5\u30DF",
    "sceneTwo": "\u4E26\u3093\u30602\u3064\u306E\u7206\u5F3E\u306B\u3001\u5C0E\u706B\u7DDA\u304C1\u672C\u305A\u3064\u3002\u5148\u7AEF\u306E\u305D\u3070\u306B\u30E9\u30A4\u30BF\u30FC\u3001\u4E0B\u306B\u30CF\u30B5\u30DF",
    "sceneThree": "\u4E26\u3093\u30603\u3064\u306E\u7206\u5F3E\u306B\u3001\u5C0E\u706B\u7DDA\u304C1\u672C\u305A\u3064\u30023\u3064\u3068\u3082\u304A\u3073\u3048\u3066\u3044\u3066\u3001\u5834\u6240\u3092\u304B\u308F\u308B\u3002\u5148\u7AEF\u306E\u305D\u3070\u306B\u30E9\u30A4\u30BF\u30FC\u3001\u4E0B\u306B\u30CF\u30B5\u30DF",
    "nogl": [
      "\u3053\u306E\u7AEF\u672B\u3067\u306F3D\u3092\u8868\u793A\u3067\u304D\u307E\u305B\u3093\u3002",
      "\u5225\u306E\u30D6\u30E9\u30A6\u30B6\u3067\u304A\u8A66\u3057\u304F\u3060\u3055\u3044\u3002"
    ]
  }
};
function fmt(str, vars = {}) {
  return String(str).replace(
    /\{(\w+)\}/g,
    (_, k) => vars[k] !== void 0 ? String(vars[k]) : ""
  );
}

// src/game/poster.ts
var POSTER_SITE = "snip-on-spark.pages.dev";
function buildPosterData(lang, summary, {
  high = 0,
  top = 1,
  beat = null
} = {}) {
  const copy = COPY[lang];
  const end = copy.end;
  const tale = pickTale(summary);
  const pair = copy.tale[tale.key] ?? ["", ""];
  const fill = (s) => fmt(s, {
    n: tale.n !== void 0 ? Number(tale.n).toLocaleString("en-US") : "",
    l: tale.l ?? ""
  });
  const num = (n) => Math.max(0, Math.floor(n)).toLocaleString("en-US");
  const hit = summary.score > high;
  const url = "";
  return {
    lang,
    title: fill(pair[0]),
    story: fill(pair[1]),
    label: end.label,
    score: num(summary.score),
    hit,
    record: hit ? high ? end.record : end.first : !summary.score && !high ? end.none : summary.score === high ? end.tie : fmt(end.short, { n: num(high - summary.score) }),
    versus: beat === null ? "" : summary.score > beat ? fmt(end.over, { n: num(summary.score - beat) }) : summary.score === beat ? fmt(end.even, { n: num(beat) }) : fmt(end.under, { n: num(beat - summary.score) }),
    beaten: beat !== null && summary.score > beat,
    stats: [
      [end.reached, fmt(end.level, { n: summary.reached })],
      [end.longest, fmt(end.row, { n: summary.longest })]
    ],
    more: [
      [end.cuts, String(summary.cuts)],
      [
        end.fastest,
        summary.fastest === null ? end.dash : fmt(end.msec, { n: summary.fastest })
      ],
      [end.top, fmt(end.level, { n: top })]
    ],
    name: copy.name,
    dare: copy.share.dare,
    host: POSTER_SITE,
    link: url,
    text: summary.score ? fmt(copy.share.text, {
      n: num(summary.score),
      l: summary.reached,
      k: summary.longest
    }) : copy.share.text0
  };
}
var endMood = (summary, high) => summary.score ? summary.reached < 5 ? "peek" : summary.score > high ? "party" : "glare" : "zero";
export {
  Bits,
  Blast,
  Bomb,
  COPY,
  COWARD_STYLES,
  CUT_S,
  CUT_Y,
  Confetti,
  DEG,
  DUO,
  EMPTY_TUT,
  FLOOR_Y,
  FOV,
  FUSE_LEN,
  FlintSparks,
  Fuse,
  FuseSpark,
  GameClock,
  HoldTracker,
  LANE_LAYOUT,
  LaneSlider,
  LevelDirector,
  Lighter,
  LighterFlame,
  POSTER_BAND,
  ROOT_Y,
  RULES,
  Scissors,
  ScoreTracker,
  Smoke,
  Spring,
  SwapQueue,
  TIP_Y,
  TRIO,
  TrioDirector,
  TutorialState,
  VIEW_H,
  VIEW_W,
  Visitors,
  buildPosterData,
  clamp,
  cueAnimState,
  cutPoints,
  damp,
  easeOutBack,
  endMood,
  fmt,
  lerp,
  mergeTut,
  noise1D,
  normalizeTut,
  pick,
  pickTale,
  planDuo,
  planSolo,
  planSwap,
  planTrio,
  rand,
  setSoot,
  smoothstep,
  snapLane
};

export const ZH = COPY.zh;
