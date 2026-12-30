import * as THREE from 'three';
import {
  canvasTex,
  CUT_Y,
  DUO,
  FLOOR_Y,
  GLSL_NOISE,
  ROOT_Y,
  TIP_Y,
  TRIO,
} from './geometry';
import { clamp, lerp, noise1D, rand, smoothstep, Spring } from './math';

export const NODES = 40;
export const RINGS = 330;
export const SIDES = 30;
export const TILE_LEN = 0.42;
export const FUSE_LEN = TIP_Y - ROOT_Y;
export const SEG_LEN = FUSE_LEN / (NODES - 1);
export const CUT_NODE = Math.round((CUT_Y - ROOT_Y) / SEG_LEN - 0.5);
export const CUT_S = (CUT_NODE + 0.5) * SEG_LEN;
export const CUT_RING = Math.floor((CUT_S / FUSE_LEN) * (RINGS - 1));
export const TWIST_RATE = (Math.PI * 2) / 0.74;
const STRAND_R = 0.082;
const STRAND_OFF = 0.079;

const FUSE_PALETTES: Record<number, [string, string, string]> = {
  [-1]: ['#e8482f', '255,150,110', '110,10,10'],
  1: ['#2f62e8', '150,190,255', '8,16,96'],
  0: ['#c02fd6', '246,170,255', '78,4,96'],
};

interface ProfilePt {
  psi: number;
  r: number;
  a: number;
  b: number;
  c: number;
}

interface Hair {
  r: number;
  psi: number;
  o: number;
  s: number;
  w: number;
}

export class Fuse {
  side: number;
  paint: string;
  lit: string;
  dark: string;
  duo: Spring;
  lock: Spring;
  out: number;
  lane: { cut: number; tip: number; z: number; cut2: number; tip2: number; z2: number; y: number };
  bx = new Float32Array(NODES);
  bz = new Float32Array(NODES);
  low = 1;
  k = 0;
  up: [number, number, number] = [0, 1, 0];
  lx = new Float32Array(CUT_NODE + 2);
  ly = new Float32Array(CUT_NODE + 2);
  lz = new Float32Array(CUT_NODE + 2);
  push = 1;
  away = 1;
  used = false;
  cut = false;
  ox = new Float32Array(NODES);
  p = new Float32Array(NODES * 3);
  q = new Float32Array(NODES * 3);
  root = new THREE.Vector3(0, ROOT_Y, 0);
  rootTilt = 0;
  grow = 1;
  dodge = 0;
  lean = 0;
  tremble = 0;
  t = 0;
  acc = 0;
  wilt = 0;
  sag = 0;
  cx = new Float32Array(RINGS * 3);
  e1 = new Float32Array(RINGS * 3);
  e2 = new Float32Array(RINGS * 3);
  tn = new Float32Array(RINGS * 3);
  pr: ProfilePt[] = [];
  u!: {
    uBurn: { value: number };
    uEmber: { value: number };
    uTime: { value: number };
    uPick: { value: number };
  };
  geo!: THREE.BufferGeometry;
  pos!: Float32Array;
  nor!: Float32Array;
  bridge!: { at: number; src: number[] };
  mesh!: THREE.Mesh;
  group!: THREE.Group;
  HN = 420;
  hair: Hair[] = [];
  hpos!: Float32Array;
  hgeo!: THREE.BufferGeometry;
  hairs!: THREE.LineSegments;
  tipTuft!: THREE.Mesh;
  lowTuft!: THREE.Mesh;
  upTuft!: THREE.Mesh;

  constructor(scene: THREE.Scene, side = -1) {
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
      y: ROOT_Y - TRIO.drop,
    };

    for (let i = 0; i < NODES; i++) {
      const s = i * SEG_LEN;
      this.ox[i] =
        side *
        ((s < CUT_S
          ? lerp(DUO.neck, DUO.cut, Math.sin((s / CUT_S) * (Math.PI / 2)))
          : lerp(DUO.cut, DUO.tip, smoothstep(CUT_S, FUSE_LEN, s))) -
          DUO.neck);
    }

    this.buildProfile();
    this.buildMesh(scene);
    this.reset();
  }

  private buildProfile(): void {
    const sector = (Math.PI * 2) / 3;
    const radAt = (psi: number) => {
      let a = ((psi % sector) + sector) % sector;
      if (a > sector / 2) a -= sector;
      return (
        STRAND_OFF * Math.cos(a) +
        Math.sqrt(Math.max(1e-6, STRAND_R * STRAND_R - (STRAND_OFF * Math.sin(a)) ** 2))
      );
    };
    for (let i = 0; i <= SIDES; i++) {
      const psi = (i / SIDES) * Math.PI * 2;
      const r = radAt(psi);
      const dr = (radAt(psi + 0.01) - radAt(psi - 0.01)) / 0.02;
      const n = [r, -dr, dr * TWIST_RATE * r];
      const len = Math.hypot(n[0], n[1], n[2]);
      this.pr.push({ psi, r, a: n[0] / len, b: n[1] / len, c: n[2] / len });
    }
  }

  private buildMesh(scene: THREE.Scene): void {
    const drawTex = (
      ctx: CanvasRenderingContext2D,
      w: number,
      h: number,
      bump: boolean,
    ) => {
      const cols = bump
        ? ['#8a8a8a', '#8a8a8a', '#8a8a8a']
        : ['#f3e3c2', '#ead5ae', this.paint];
      for (let m = 0; m < 3; m++) {
        const x0 = (m * w) / 3;
        const bw = w / 3;
        ctx.save();
        ctx.beginPath();
        ctx.rect(x0, 0, bw, h);
        ctx.clip();
        ctx.fillStyle = cols[m];
        ctx.fillRect(x0, 0, bw, h);
        for (let i = 0; i < 150; i++) {
          const y = (i / 150) * h * 1.6 - h * 0.3 + rand(-3, 3);
          const a = Math.random();
          ctx.strokeStyle = bump
            ? i % 3
              ? `rgba(255,255,255,${0.2 + a * 0.35})`
              : `rgba(0,0,0,${0.3 + a * 0.4})`
            : m === 2
              ? i % 3
                ? `rgba(${this.lit},${0.1 + a * 0.25})`
                : `rgba(${this.dark},${0.15 + a * 0.3})`
              : i % 3
                ? `rgba(255,252,238,${0.15 + a * 0.4})`
                : `rgba(132,92,48,${0.1 + a * 0.26})`;
          ctx.lineWidth = rand(1, 3.6);
          for (const off of [-h, 0, h]) {
            ctx.beginPath();
            ctx.moveTo(x0 - 4, y + off + 34);
            ctx.quadraticCurveTo(x0 + bw / 2, y + off + rand(8, 18), x0 + bw + 4, y + off - 20);
            ctx.stroke();
          }
        }
        if (!bump) {
          const g = ctx.createLinearGradient(x0, 0, x0 + bw, 0);
          g.addColorStop(0, 'rgba(48,22,8,.72)');
          g.addColorStop(0.24, 'rgba(48,22,8,0)');
          g.addColorStop(0.76, 'rgba(48,22,8,0)');
          g.addColorStop(1, 'rgba(48,22,8,.72)');
          ctx.fillStyle = g;
          ctx.fillRect(x0, 0, bw, h);
        }
        ctx.restore();
      }
    };

    const map = canvasTex(384, 256, (c, w, h) => drawTex(c, w, h, false), {
      repeat: true,
    });
    const bump = canvasTex(384, 256, (c, w, h) => drawTex(c, w, h, true), {
      srgb: false,
      repeat: true,
    });

    this.u = {
      uBurn: { value: 99 },
      uEmber: { value: 1 },
      uTime: { value: 0 },
      uPick: { value: 0 },
    };

    const mat = new THREE.MeshStandardMaterial({
      map,
      bumpMap: bump,
      bumpScale: 1.6,
      roughness: 0.86,
    });
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.u);
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>\nattribute float aS;varying float vS;varying float vPsi;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>\nvS=aS;vPsi=uv.x;`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>\nvarying float vS;varying float vPsi;uniform float uBurn,uEmber,uTime,uPick;\n${GLSL_NOISE}`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          vec3 rq=vec3(cos(vPsi*6.283)*1.6,sin(vPsi*6.283)*1.6,vS*9.);
          float rn=fbm(rq*1.7);
          float bd=vS-uBurn+(rn-.5)*.2;
          float burnt=smoothstep(-.015,.035,bd);
          diffuseColor.rgb*=mix(vec3(1.),vec3(.42,.2,.1),smoothstep(-.34,0.,bd));
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.018,.014,.014)+.05*rn*rn,burnt);`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          float crk=smoothstep(.42,.72,fbm(rq*3.1+vec3(0.,0.,uTime*1.3)));
          float em=burnt*exp(-max(bd,0.)*3.1);
          totalEmissiveRadiance+=uPick*(1.-burnt)*diffuseColor.rgb*(.07+.42*exp(-(vS-${CUT_S.toFixed(2)})*(vS-${CUT_S.toFixed(2)})*3.4));
          totalEmissiveRadiance+=uEmber*(vec3(5.,.8,.07)*em*(.05+1.25*crk)+vec3(9.,5.2,1.7)*exp(-abs(bd)*26.));`,
        );
    };

    const verts = RINGS * (SIDES + 1);
    const geo = (this.geo = new THREE.BufferGeometry());
    this.pos = new Float32Array(verts * 3);
    this.nor = new Float32Array(verts * 3);
    const uv = new Float32Array(verts * 2);
    const aS = new Float32Array(verts);
    const idx: number[] = [];

    for (let r = 0; r < RINGS; r++) {
      for (let s = 0; s <= SIDES; s++) {
        const i = r * (SIDES + 1) + s;
        const dist = (r / (RINGS - 1)) * FUSE_LEN;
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
      'position',
      new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage),
    );
    geo.setAttribute(
      'normal',
      new THREE.BufferAttribute(this.nor, 3).setUsage(THREE.DynamicDrawUsage),
    );
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setAttribute('aS', new THREE.BufferAttribute(aS, 1));
    geo.setIndex(idx);
    this.bridge = {
      at: CUT_RING * SIDES * 6,
      src: idx.slice(CUT_RING * SIDES * 6, (CUT_RING + 1) * SIDES * 6),
    };

    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.group = new THREE.Group();
    this.group.add(this.mesh);
    scene.add(this.group);

    for (let i = 0; i < this.HN; i++) {
      this.hair.push({
        r: Math.floor(rand(2, RINGS - 3)),
        psi: rand(Math.PI * 2),
        o: rand(0.02, 0.06),
        s: rand(-0.06, 0.06),
        w: rand(-0.35, 0.35),
      });
    }
    this.hpos = new Float32Array(this.HN * 6);
    const hgeo = (this.hgeo = new THREE.BufferGeometry());
    hgeo.setAttribute(
      'position',
      new THREE.BufferAttribute(this.hpos, 3).setUsage(THREE.DynamicDrawUsage),
    );
    this.hairs = new THREE.LineSegments(
      hgeo,
      new THREE.LineBasicMaterial({
        color: '#fff0d2',
        transparent: true,
        opacity: 0.5,
      }),
    );
    this.hairs.frustumCulled = false;
    this.group.add(this.hairs);

    const makeTuft = (count: number, len: number, spread: number) => {
      const pos: number[] = [];
      const nor: number[] = [];
      const col: number[] = [];
      const tri: number[] = [];
      const c = new THREE.Color();
      for (let i = 0; i < count; i++) {
        const ang = rand(Math.PI * 2);
        const r0 = Math.sqrt(Math.random()) * 0.12;
        const r1 = r0 + rand(0.2, 1) * spread;
        const h = len * rand(0.45, 1);
        const rad = rand(0.008, 0.016);
        const twist = rand(-0.5, 0.5);
        const steps = [
          [0, r0],
          [0.5, lerp(r0, r1, 0.35)],
          [1, r1],
        ];
        c.set(i % 3 === 0 ? this.paint : Math.random() < 0.5 ? '#f8ead0' : '#e3cda4');
        const base = pos.length / 3;
        steps.forEach(([t, rr], stIdx) => {
          const a = ang + twist * t;
          const x = Math.cos(a) * rr;
          const z = Math.sin(a) * rr;
          const y = h * t - 0.02;
          const w = rad * (1 - t * 0.75);
          for (let k = 0; k < 3; k++) {
            const ka = (k / 3) * 6.283;
            pos.push(x + Math.cos(ka) * w, y, z + Math.sin(ka) * w);
            nor.push(Math.cos(ka), 0.2, Math.sin(ka));
            col.push(c.r, c.g, c.b);
          }
          if (stIdx < 2) {
            for (let k = 0; k < 3; k++) {
              const a0 = base + stIdx * 3 + k;
              const a1 = base + stIdx * 3 + ((k + 1) % 3);
              tri.push(a0, a0 + 3, a1, a1, a0 + 3, a1 + 3);
            }
          }
        });
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(tri);
      const m = new THREE.Mesh(
        g,
        new THREE.MeshStandardMaterial({
          vertexColors: true,
          roughness: 0.9,
          side: THREE.DoubleSide,
        }),
      );
      m.castShadow = true;
      this.group.add(m);
      return m;
    };

    this.tipTuft = makeTuft(80, 0.2, 0.05);
    this.lowTuft = makeTuft(110, 0.17, 0.16);
    this.upTuft = makeTuft(110, 0.17, 0.16);
  }

  restX(s: number): number {
    return (
      -(this.side || 0.6) * Math.sin(s * 1.15 + 0.4) * 0.05 * smoothstep(0, 1.2, s) +
      noise1D(this.t * 0.7 + s * 0.35 + this.side * 9, 7) * 0.035 * (s / FUSE_LEN)
    );
  }

  reset(): void {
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

  private setBridge(connected: boolean): void {
    const idx = this.geo.index!;
    const arr = idx.array as Uint16Array | Uint32Array;
    for (let i = 0; i < this.bridge.src.length; i++) {
      arr[this.bridge.at + i] = connected ? this.bridge.src[i] : 0;
    }
    idx.needsUpdate = true;
  }

  sever(scale = 1, sideMul = 1, zKick = 0.004, yMul = 1): void {
    this.cut = this.used = true;
    this.setBridge(false);
    this.lowTuft.visible = this.upTuft.visible = true;
    for (let i = 0; i < NODES; i++) {
      const o = i * 3;
      if (i > CUT_NODE) {
        const a = (i - CUT_NODE) / (NODES - CUT_NODE);
        this.q[o] -= (0.0105 - 0.0052 * a) * scale * sideMul;
        this.q[o + 1] -= (0.0225 - 0.004 * a) * scale * yMul;
        this.q[o + 2] -= zKick * scale;
      } else {
        const a = i / CUT_NODE;
        this.q[o] += 0.012 * a * scale * sideMul;
        this.q[o + 1] += 0.004 * a * scale;
      }
    }
  }

  lay(
    cut: number,
    tip: number,
    z: number,
    cut2 = cut,
    tip2 = tip,
    z2 = z,
  ): void {
    Object.assign(this.lane, { cut, tip, z, cut2, tip2, z2 });
    if (this.lock.x > 0.5 && !this.cut) this.shiftLane();
    else this.recordBase();
  }

  private recordBase(): void {
    for (let i = 0; i < NODES; i++) {
      this.bx[i] = this.laneX(i);
      this.bz[i] = this.laneZ(i);
    }
  }

  private topFrac(i: number): number {
    return i <= CUT_NODE ? 0 : smoothstep(CUT_S, FUSE_LEN, i * SEG_LEN);
  }

  private laneX(i: number): number {
    const l = this.lane;
    const f = this.topFrac(i);
    return lerp(lerp(l.cut, l.tip, f), lerp(l.cut2, l.tip2, f), f);
  }

  private laneZ(i: number): number {
    return lerp(this.lane.z, this.lane.z2, this.topFrac(i));
  }

  private shiftLane(): void {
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

  private updateLock(): void {
    const k = (this.k = this.cut ? 0 : this.lock.x);
    if (k <= 0.001) {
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
      const t = Math.min(1, (i * SEG_LEN) / CUT_S);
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
          this.lz[i] - this.lz[i - 1],
        );
      }
    }
    this.low = lerp(1, total / (CUT_S * Math.max(g, 0.05)), k);
  }

  private targetX(i: number, s: number): number {
    const x = this.root.x + this.restX(s) + this.ox[i] * this.duo.x;
    return this.k <= 0.001
      ? x
      : lerp(x, i <= CUT_NODE ? this.lx[i] : this.laneX(i) + this.restX(s), this.k);
  }

  private targetY(i: number, s: number): number {
    const y = this.root.y + s * this.grow;
    return this.k <= 0.001
      ? y
      : lerp(
          y,
          i <= CUT_NODE
            ? this.ly[i]
            : lerp(this.root.y, this.lane.y, this.grow) + s * this.grow,
          this.k,
        );
  }

  private targetZ(i: number): number {
    return this.k <= 0.001
      ? this.root.z
      : lerp(this.root.z, i <= CUT_NODE ? this.lz[i] : this.laneZ(i), this.k);
  }

  step(dt: number): void {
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

  private substep(dt: number): void {
    const { p, q, k } = this;
    const seg = SEG_LEN * this.grow;
    const lowSeg = seg * this.low;
    const burn = this.u.uBurn.value;
    const dt2 = dt * dt;

    for (let i = 1; i < NODES; i++) {
      const o = i * 3;
      const s = i * SEG_LEN;
      const free = this.cut && i > CUT_NODE;
      const damp = free ? 0.9985 : 0.968;
      const vx = (p[o] - q[o]) * damp;
      const vy = (p[o + 1] - q[o + 1]) * damp;
      const vz = (p[o + 2] - q[o + 2]) * damp;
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
        ax =
          (this.targetX(i, s) +
            dg * 0.5 * this.push +
            (this.out || this.push * 0.5) * this.lean * h * h * 0.34 * this.away * (1 - k * 0.5) +
            this.rootTilt * s * (1 - k) -
            this.wilt * over * over * 0.05 +
            noise1D(this.t * 30 + i * 0.6 + this.side * 5, 11) * this.tremble * 0.03 * h -
            p[o]) *
          stiff;
        ay =
          ((this.cut
            ? this.root.y + s * this.grow * (1 - this.sag * 0.2)
            : this.targetY(i, s)) -
            over * over * 0.02 * this.wilt -
            p[o + 1]) *
          stiff;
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
          i < CUT_NODE ? (this.cut ? seg * (1 - this.sag * 0.2) : lowSeg) : seg,
          1,
        );
      }
      for (let i = 0; i < NODES - 3; i++) {
        if ((i <= CUT_NODE && i + 3 > CUT_NODE && (this.cut || k > 0.01)) || (k > 0.01 && i < CUT_NODE)) {
          continue;
        }
        this.constrain(i, i + 3, seg * 3, this.cut && i > CUT_NODE ? 0.16 : 0.3);
      }
    }
  }

  private constrain(a: number, b: number, rest: number, weight: number): void {
    const p = this.p;
    const ia = a * 3;
    const ib = b * 3;
    let dx = p[ib] - p[ia];
    let dy = p[ib + 1] - p[ia + 1];
    let dz = p[ib + 2] - p[ia + 2];
    const len = Math.hypot(dx, dy, dz) || 1e-6;
    const diff = ((len - rest) / len) * weight;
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

  at(s: number, out: number[] | THREE.Vector3, upper = s >= CUT_S): number[] | THREE.Vector3 {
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
    const set = (arr: number[] | THREE.Vector3, c: number, val: number) => {
      if (arr instanceof THREE.Vector3) {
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
      const val =
        0.5 *
        (2 * p[p1 + c] +
          (p[p2 + c] - p[p0 + c]) * t +
          (2 * p[p0 + c] - 5 * p[p1 + c] + 4 * p[p2 + c] - p[p3 + c]) * t2 +
          (3 * p[p1 + c] - p[p0 + c] - 3 * p[p2 + c] + p[p3 + c]) * t3);
      set(out, c, val);
    }
    return out;
  }

  skin(): void {
    const { cx, e1, e2, tn, pos, nor, pr } = this;
    const stride = SIDES + 1;
    const burn = this.u.uBurn.value;
    const tmp = [0, 0, 0];

    for (let r = 0; r < RINGS; r++) {
      this.at((r / (RINGS - 1)) * FUSE_LEN, tmp, r > CUT_RING);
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

      const s = (r / (RINGS - 1)) * FUSE_LEN;
      const over = s - burn;
      let sc = 1;
      if (over > 0) {
        sc =
          lerp(1, 0.46 + 0.16 * noise1D(s * 7, 13), smoothstep(0, 0.3, over)) *
          (1 - smoothstep(1.5, 3.4, over + 0.3 * noise1D(s * 5, 15)));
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
      const s = (h.r / (RINGS - 1)) * FUSE_LEN;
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
        this.hpos[vi + 3 + k] =
          cx[o + k] + e1[o + k] * c1 * tipR + e2[o + k] * s1 * tipR + tn[o + k] * h.s * alive;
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
    const mat = this.upTuft.material as THREE.MeshStandardMaterial;
    mat.color.setRGB(lerp(1, 0.05, heat), lerp(1, 0.035, heat), lerp(1, 0.03, heat));
    mat.emissive.setRGB(
      1.4 * heat * this.u.uEmber.value,
      0.28 * heat * this.u.uEmber.value,
      0.03 * heat,
    );
  }

  private placeTuft(mesh: THREE.Mesh, ringIdx: number, dir: number): void {
    const o = ringIdx * 3;
    const y = new THREE.Vector3(this.tn[o] * dir, this.tn[o + 1] * dir, this.tn[o + 2] * dir);
    const z = new THREE.Vector3(this.e2[o], this.e2[o + 1], this.e2[o + 2]);
    const x = new THREE.Vector3().crossVectors(y, z).normalize();
    z.crossVectors(x, y);
    mesh.matrixAutoUpdate = false;
    mesh.matrix.makeBasis(x, y, z).setPosition(this.cx[o], this.cx[o + 1], this.cx[o + 2]);
  }
}
