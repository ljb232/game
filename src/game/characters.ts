import * as THREE from 'three';
import {
  BOMB_R,
  DUO,
  FLOOR_Y,
  loft,
  makeMesh,
  registerSoot,
  roundedBox,
  setSootOwner,
  TRIO,
  tubeAlong,
  v3,
} from './geometry';
import { clamp, damp, DEG, lerp, noise1D, rand, Spring } from './math';
import { SWAP_ANIM } from './choreography';
import type { Sfx } from './audio';
import type { Bits, Smoke } from './vfx';
import type { Stage } from './stage';

const SPHERE_GEO = new THREE.SphereGeometry(1, 32, 24);
const WHITE_EYE_MAT = new THREE.MeshPhysicalMaterial({
  color: '#fffaf0',
  roughness: 0.22,
  clearcoat: 1,
  clearcoatRoughness: 0.12,
});
const PUPIL_MAT = new THREE.MeshPhysicalMaterial({
  color: '#0b0b10',
  roughness: 0.15,
  clearcoat: 1,
  clearcoatRoughness: 0.12,
});
const GLINT_MAT = new THREE.MeshBasicMaterial({ color: '#ffffff' });

const glossMat = (color: string, extra: THREE.MeshPhysicalMaterialParameters = {}) =>
  new THREE.MeshPhysicalMaterial({
    color,
    roughness: 0.34,
    clearcoat: 1,
    clearcoatRoughness: 0.12,
    ...extra,
  });

const makeGroup = (parent: THREE.Object3D, pos: [number, number, number] = [0, 0, 0]) => {
  const g = new THREE.Group();
  g.position.set(pos[0], pos[1], pos[2]);
  parent.add(g);
  return g;
};

const addPart = (
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  pos: [number, number, number] = [0, 0, 0],
  scale: [number, number, number] | null = null,
  castShadow = true,
) => {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(pos[0], pos[1], pos[2]);
  if (scale) m.scale.set(scale[0], scale[1], scale[2]);
  m.castShadow = castShadow;
  m.receiveShadow = true;
  parent.add(m);
  return m;
};

export interface BombStyle {
  who: string;
  color: string;
  lid: string;
}

export const COWARD_STYLES: BombStyle[] = [
  { who: 'c0', color: '#a3202c', lid: '#d2444a' },
  { who: 'c1', color: '#1f3f9e', lid: '#4a72d8' },
  { who: 'c2', color: '#571f8a', lid: '#8a4cc4' },
];

export const COWARD_TRAITS = [
  { calm: 'cheeks', scared: 'up', mouth: 'gasp', wide: 1.12, pup: 0.5, duck: 0.04, worry: 0.95, blush: true },
  { calm: 'nibble', scared: 'eyes', mouth: 'teeth', wide: 1.02, pup: 0.75, duck: 0.12, worry: 0.75, bags: true },
  { calm: 'belly', scared: 'head', mouth: 'teeth', wide: 1.06, pup: 0.6, duck: 0.3, worry: 0.6, plaster: true },
] as const;

export const POSES: Record<string, (s: number, d: number) => [number, number, number]> = {
  side: (s) => [s, -0.3, 0.36],
  nibble: (s) => [s * 0.2, -0.44, 1.02],
  eyes: (s) => [s * 0.36, 0.2, 1.1],
  up: (s) => [s, 0.72, 0.42],
  cheeks: (s) => [s * 0.66, -0.2, 0.86],
  head: (s) => [s * 0.56, 0.7, 0.74],
  wipe: (s, d) => (s === d ? [s * 0.5, 0.66, 0.98] : [s, -0.3, 0.36]),
  peek: (s, d) => (s === d ? [s * 0.36, 0.2, 1.1] : [s * 0.52, -0.3, 1.02]),
  belly: (s) => [s * 0.42, -0.5, 0.95],
  hug: (s, d) => [d * 0.86, s * 0.22 - 0.18, 0.62],
  pump: (s) => [s * 0.86, -0.2, 0.62],
};

interface EyeRef {
  e: THREE.Group;
  gl: THREE.Mesh;
  ball: THREE.Group;
  pu: THREE.Group;
  pm: THREE.Mesh;
  up: THREE.Mesh;
  lo: THREE.Mesh;
  s: number;
}

export class Bomb {
  who: string;
  side: number;
  ek: number;
  lidM: THREE.MeshPhysicalMaterial;
  white: THREE.MeshPhysicalMaterial;
  g: THREE.Group;
  body: THREE.Group;
  cap: THREE.Group;
  eyes: EyeRef[] = [];
  lookX = new Spring(0, 140, 0.8);
  lookY = new Spring(0, 140, 0.8);
  lidU = new Spring(0.2, 260, 0.85);
  lidL = new Spring(0, 220, 0.85);
  pup = new Spring(1, 200, 0.6);
  peek = new Spring(0, 240, 0.8);
  wide = new Spring(1, 200, 0.5);
  sq = new Spring(0, 260, 0.32);
  tilt = new Spring(0, 70, 0.28);
  px: Spring;
  lean: Spring;
  size: Spring;
  full: number;
  pz = new Spring(0, 110, 0.9);
  yaw = new Spring(0, 120, 0.8);
  duck = new Spring(0, 220, 0.55);
  hopV = 0;
  hop = 0;
  landed = 0;
  fear = 0;
  swell = 0;
  blinkT = 1.2;
  blink = 0;
  t = 0;
  shy = 0;
  capPop: { v: THREE.Vector3; w: number } | null = null;
  sweat = 0;
  beads: { m: THREE.Mesh; x: number; t: number }[];

  constructor(scene: THREE.Scene, side = -1, style: BombStyle | null = null) {
    this.who = style ? style.who : side < 0 ? 'left' : 'right';
    setSootOwner(this.who);
    this.side = side;
    const ek = (this.ek = style ? 1.16 : 1);
    const eyeDeg = style ? 18.5 : 21;

    const bodyMat = registerSoot(
      new THREE.MeshPhysicalMaterial({
        color: style ? style.color : '#0c0d12',
        roughness: 0.27,
        clearcoat: 1,
        clearcoatRoughness: 0.05,
      }),
    );
    const lidMat = (this.lidM = registerSoot(
      new THREE.MeshPhysicalMaterial({
        color: style ? style.lid : '#23252e',
        roughness: 0.4,
        clearcoat: 0.6,
        clearcoatRoughness: 0.2,
      }),
    ));
    const neckMat = registerSoot(
      new THREE.MeshPhysicalMaterial({
        color: '#3a3e49',
        metalness: 0.85,
        roughness: 0.3,
        clearcoat: 0.6,
      }),
    );
    const brass = registerSoot(
      new THREE.MeshPhysicalMaterial({
        color: '#f0b64a',
        metalness: 1,
        roughness: 0.25,
      }),
    );
    const white = (this.white = new THREE.MeshPhysicalMaterial({
      color: '#fffaf0',
      roughness: 0.22,
      clearcoat: 1,
      emissive: '#fffaf0',
      emissiveIntensity: 0.12,
    }));
    const pupilMat = new THREE.MeshPhysicalMaterial({
      color: '#08080a',
      roughness: 0.12,
      clearcoat: 1,
    });

    this.g = new THREE.Group();
    scene.add(this.g);
    this.body = new THREE.Group();
    this.g.add(this.body);
    this.g.position.set(0, FLOOR_Y, 0);
    this.body.position.y = BOMB_R;
    this.body.add(makeMesh(new THREE.SphereGeometry(BOMB_R, 72, 54), bodyMat));

    this.cap = new THREE.Group();
    this.body.add(this.cap);
    const ring = (y: number, d: number) => {
      const pts: number[][] = [];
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
          ring(1.05, 0.02),
        ]),
        neckMat,
      ),
    );
    const brassPts: number[][] = [];
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      brassPts.push([Math.cos(a) * 0.41, Math.sin(a) * 0.41, 0]);
    }
    const brassRing = tubeAlong(brassPts, 0.035, { seg: 12, loop: true });
    brassRing.rotateX(-Math.PI / 2);
    this.cap.add(makeMesh(brassRing, brass, [0, 0.965, 0]));

    for (const s of [-1, 1]) {
      const e = new THREE.Group();
      const yaw = s * eyeDeg * DEG;
      const pitch = 13 * DEG;
      const n = v3(
        Math.sin(yaw) * Math.cos(pitch),
        Math.sin(pitch),
        Math.cos(yaw) * Math.cos(pitch),
      );
      e.position.copy(n).multiplyScalar(BOMB_R * 0.965);
      e.lookAt(n.clone().multiplyScalar(4));
      this.body.add(e);

      const ball = new THREE.Group();
      ball.scale.set(0.225 * ek, 0.3 * ek, 0.11);
      e.add(ball);
      ball.add(makeMesh(new THREE.SphereGeometry(1, 40, 28), white, null, false));

      const pu = new THREE.Group();
      e.add(pu);
      const pm = makeMesh(new THREE.SphereGeometry(1, 28, 18), pupilMat, null, false);
      pm.scale.set(0.105, 0.13, 0.045);
      pu.add(pm);
      const gl = new THREE.Mesh(new THREE.SphereGeometry(0.03, 14, 10), GLINT_MAT);
      gl.position.set(-0.035, 0.05, 0.04);
      pu.add(gl);

      const makeLid = () => {
        const lidGeo = new THREE.SphereGeometry(1.07, 40, 16, 0, Math.PI * 2, 0, Math.PI / 2);
        const lm = makeMesh(lidGeo, lidMat, null, false);
        const wrap = new THREE.Group();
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

    const dropMat = new THREE.MeshPhysicalMaterial({
      color: '#bfefff',
      roughness: 0.04,
      clearcoat: 1,
      transparent: true,
      opacity: 0.9,
    });
    const dropGeo = new THREE.SphereGeometry(1, 14, 12);
    this.beads = [
      [-0.62, 0],
      [0.66, 0.45],
      [0.5, 0.8],
    ].map(([bx, bt]) => {
      const m = makeMesh(dropGeo, dropMat, null, false);
      m.visible = false;
      this.body.add(m);
      return { m, x: bx, t: bt };
    });

    setSootOwner('tools');
  }

  lookAt(x: number, y: number): void {
    this.lookX.t = clamp((x - this.px.x) * 0.42, -1, 1);
    this.lookY.t = clamp((y + 2.9) * 0.24, -1, 1);
  }

  jump(vy: number): void {
    if (this.hop <= 0.001) this.hopV = vy;
  }

  step(dt: number): void {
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
      this.duck,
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
    const breath = Math.sin(e * 2.1) * 0.008;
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
        this.lookY.x * 0.125 * this.ek + noise1D(e * 22, 43) * 0.006 * a,
        0.082 - (this.lookX.x ** 2 + this.lookY.x ** 2) * 0.012,
      );
      const u = this.pup.x * this.ek;
      eye.pm.scale.set(0.105 * u, 0.13 * u, 0.045);
      const d = eye.s > 0 ? Math.max(lidU, clamp(this.peek.x)) : lidU;
      eye.up.parent!.scale.set(0.232 * f, 0.31 * f, 0.125);
      eye.up.rotation.x = lerp(-1.62, 0.98, d);
      eye.pu.position.z -= 0.055 * (clamp((d - 0.1) / 0.7) ** 2 * (3 - 2 * clamp((d - 0.1) / 0.7)));
      eye.gl.visible = d < 0.62;
      eye.up.parent!.rotation.z = eye.s * lerp(0, -0.12, d);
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
        Math.sqrt(Math.max(0.02, 1 - mx * mx - (y * 0.72) ** 2)) * rad,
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

  get x(): number {
    return this.g.position.x;
  }

  neck(out: THREE.Vector3, upOut?: [number, number, number]): THREE.Vector3 {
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

  popCap(): void {
    this.capPop = { v: v3(rand(1.6, 2.6), rand(9, 11), rand(-1, -3)), w: rand(9, 14) };
  }

  restore(): void {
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
}

class MiniEye {
  g: THREE.Group;
  r: number;
  pu: THREE.Group;
  pm: THREE.Mesh;
  lm: THREE.Mesh;

  constructor(
    parent: THREE.Object3D,
    pos: [number, number, number],
    r: number,
    lidMat: THREE.Material,
  ) {
    this.g = makeGroup(parent, pos);
    this.r = r;
    addPart(this.g, SPHERE_GEO, WHITE_EYE_MAT, [0, 0, 0], [r, r * 1.18, r * 0.62], false);
    this.pu = makeGroup(this.g, [0, 0, r * 0.5]);
    this.pm = addPart(this.pu, SPHERE_GEO, PUPIL_MAT, [0, 0, 0], [r * 0.48, r * 0.58, r * 0.22], false);
    const gl = new THREE.Mesh(SPHERE_GEO, GLINT_MAT);
    gl.scale.setScalar(r * 0.13);
    gl.position.set(-r * 0.16, r * 0.22, r * 0.2);
    this.pu.add(gl);
    const lid = makeGroup(this.g);
    lid.scale.set(r * 1.06, r * 1.25, r * 0.74);
    this.lm = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2), lidMat);
    lid.add(this.lm);
  }

  set(lx: number, ly: number, wide: number, pup: number, lid: number): void {
    const r = this.r;
    this.g.scale.setScalar(wide);
    this.pu.position.set(clamp(lx, -1, 1) * r * 0.42, clamp(ly, -1, 1) * r * 0.45, r * 0.5);
    this.pm.scale.set(r * 0.48 * pup, r * 0.58 * pup, r * 0.22);
    this.lm.visible = lid > 0.02;
    this.lm.rotation.x = lerp(-1.6, 0.9, lid);
  }
}

class Visitor {
  g: THREE.Group;
  x = new Spring(0, 90, 0.62);
  y = new Spring(0, 90, 0.7);
  rz = new Spring(0, 90, 0.5);
  here = false;
  t = 0;
  was = 0;
  gone = 0;
  side = 1;
  home: [number, number] = [0, 0];
  away: [number, number] = [0, 0];
  shy = false;
  z = -0.95;
  sfx!: Sfx;
  bits!: Bits;

  constructor(scene: THREE.Scene) {
    this.g = new THREE.Group();
    this.g.visible = false;
    scene.add(this.g);
  }

  come(side: number, home: [number, number], away: [number, number], shy: boolean): void {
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

  go(k = 70): void {
    if (!this.gone) {
      this.gone = 1e-6;
      this.x.to(this.away[0], k, 1);
      this.y.to(this.away[1], k, 1);
    }
  }

  hide(): void {
    this.here = false;
    this.g.visible = false;
  }

  at(time: number, fn: () => void): void {
    if (this.was < time && this.t >= time) fn();
  }

  start(): void {}
  act(_dt: number, _look: THREE.Vector3): void {}

  step(dt: number, look: THREE.Vector3): void {
    this.was = this.t;
    this.t += dt;
    if (this.gone) this.gone += dt;
    this.act(dt, look);
    this.g.position.set(this.x.step(dt), this.y.step(dt), this.z);
    this.g.rotation.z = this.rz.step(dt);
    if ((this.gone > 0.2 && Math.abs(this.x.x - this.away[0]) < 0.12) || this.gone > 1.6) {
      this.hide();
    }
  }
}

class DuckVisitor extends Visitor {
  b: THREE.Group;
  head: THREE.Group;
  lo: THREE.Group;
  gog: THREE.Group;
  wings: THREE.Group[];
  eyes: MiniEye[];
  down = new Spring(0, 420, 0.5);
  ear = [new Spring(0, 200, 0.5), new Spring(0, 200, 0.5)];
  duck = new Spring(0, 160, 0.6);
  wide = 1;

  constructor(scene: THREE.Scene) {
    super(scene);
    this.z = -0.95;
    const b = (this.b = makeGroup(this.g));
    const yel = glossMat('#ffd21f');
    const org = glossMat('#ff7f1a');
    const pink = glossMat('#ff3f86', { roughness: 0.25 });
    const lens = glossMat('#9fe9ff', {
      roughness: 0.05,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    addPart(b, SPHERE_GEO, yel, [0, -0.42, -0.02], [0.52, 0.44, 0.44]);
    const head = (this.head = makeGroup(b, [0, 0.28, 0.02]));
    addPart(head, SPHERE_GEO, yel, [0, 0, 0], [0.43, 0.41, 0.41]);
    for (const [x, y, rz] of [
      [0, 0.44, 0.1],
      [0.07, 0.42, -0.6],
      [-0.06, 0.42, 0.75],
    ]) {
      addPart(head, SPHERE_GEO, yel, [x, y, 0], [0.045, 0.13, 0.05]).rotation.z = rz;
    }
    const up = makeGroup(head, [0, -0.1, 0.34]);
    addPart(up, SPHERE_GEO, org, [0, 0.02, 0.1], [0.2, 0.06, 0.2]);
    this.lo = makeGroup(head, [0, -0.13, 0.33]);
    addPart(this.lo, SPHERE_GEO, org, [0, -0.03, 0.08], [0.165, 0.045, 0.17]);
    this.eyes = [-1, 1].map((s) => new MiniEye(head, [s * 0.155, 0.1, 0.345], 0.105, yel));

    const gog = (this.gog = makeGroup(head));
    const lp: number[][] = [];
    const strap: number[][] = [];
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      lp.push([Math.cos(a) * 0.155, Math.sin(a) * 0.165, 0]);
      strap.push([Math.cos(a) * 0.425, Math.sin(a) * 0.425, 0]);
    }
    const ringGeo = tubeAlong(lp, 0.036, { seg: 12, loop: true });
    for (const s of [-1, 1]) {
      const p = makeGroup(gog, [s * 0.168, 0.1, 0.42]);
      p.rotation.y = s * 0.3;
      addPart(p, ringGeo, pink);
      const gl = new THREE.Mesh(new THREE.CircleGeometry(0.15, 28), lens);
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

  start(): void {
    this.down.set(0);
    this.ear[0].set(0);
    this.ear[1].set(0);
    this.duck.set(0);
    this.wide = 1;
  }

  act(dt: number, look: THREE.Vector3): void {
    const i = this.t;
    if (this.shy) {
      this.at(0.55, () => {
        this.down.to(1);
        this.sfx.squeak();
      });
      this.at(0.75, () => this.go(120));
    } else {
      this.at(0.3, () => (this.duck.v += 1.5));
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
}

class CrabVisitor extends Visitor {
  b: THREE.Group;
  mouth: THREE.Mesh;
  eyes: { k: THREE.Group; e: MiniEye }[];
  legs: THREE.Group[] = [];
  arms: { a: THREE.Group; f: THREE.Group; s: number }[];
  flag: THREE.Group;
  fg: THREE.PlaneGeometry;
  f0: Float32Array;
  fm: THREE.Mesh;
  rise = new Spring(0, 40, 0.75);
  guard = new Spring(1, 180, 0.6);
  jabs = [new Spring(0, 520, 0.55), new Spring(0, 520, 0.55)];
  scared = 0;

  constructor(scene: THREE.Scene) {
    super(scene);
    this.z = -0.95;
    const b = (this.b = makeGroup(this.g));
    const pink = glossMat('#ff86a8');
    const dark = glossMat('#e85a86');
    const blue = glossMat('#2a55f0', { roughness: 0.28 });
    const cream = glossMat('#fff6e2');
    const cloth = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.8, side: THREE.DoubleSide });
    addPart(b, SPHERE_GEO, pink, [0, 0, 0], [0.52, 0.35, 0.36]);
    addPart(b, SPHERE_GEO, dark, [0, -0.1, 0.02], [0.47, 0.27, 0.35]);
    for (const [x, y] of [
      [-0.2, 0.2],
      [0.02, 0.26],
      [0.22, 0.17],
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
        { seg: 8 },
      ),
      PUPIL_MAT,
      [0, -0.13, 0.36],
      null,
      false,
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
              [s * 0.13, -0.28, 0],
            ],
            [0.045, 0.045, 0.035, 0.015],
            { seg: 10 },
          ),
          dark,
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
    addPart(this.flag, roundedBox(0, 1.25, 0.045, 0.045, { r: 0.015, n: 2, seg: 12 }), glossMat('#c98a4b'));
    this.fg = new THREE.PlaneGeometry(0.62, 0.42, 10, 4);
    this.fg.translate(0.31, 0, 0);
    this.f0 = new Float32Array(this.fg.attributes.position.array);
    this.fm = addPart(this.flag, this.fg, cloth, [0.02, 1, 0]);
  }

  start(): void {
    this.rise.set(0);
    this.guard.set(1);
    this.jabs[0].set(0);
    this.jabs[1].set(0);
    this.scared = 0;
  }

  private jab(idx: number): void {
    this.jabs[idx].v += 26;
    this.sfx.jab();
    this.x.v -= this.side * 0.6;
  }

  act(dt: number, look: THREE.Vector3): void {
    const i = this.t;
    const front = this.side < 0 ? 1 : 0;
    if (this.shy) {
      this.at(0.4, () => this.jab(front));
      this.at(0.62, () => (this.scared = 1));
      this.at(0.74, () => this.go(130));
    } else {
      for (const [t, idx] of [
        [0.34, front],
        [0.5, 1 - front],
        [0.72, front],
      ] as const) {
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
      this.side * 0.05 + (sc ? noise1D(i * 24, 73) * 0.03 : Math.sin(i * 11) * 0.05),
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
        0.06 + Math.max(0, j) * 0.42,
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
          Math.sin(bx * 8 - i * 12) * 0.075 * (bx / 0.6),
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
}

class ToastVisitor extends Visitor {
  b: THREE.Group;
  eyes: MiniEye[];
  mouth: THREE.Mesh;
  arm2: THREE.Group;
  dome: THREE.Group;
  flip = new Spring(1, 300, 0.34);
  speed = 2.9;
  vy = -2.9;
  py = 6.6;
  turned = 0;

  constructor(scene: THREE.Scene) {
    super(scene);
    this.z = -1.25;
    const b = (this.b = makeGroup(this.g));
    const crust = glossMat('#b8672a', { roughness: 0.55, clearcoat: 0.3 });
    const crumb = glossMat('#ffdf9f', { roughness: 0.7, clearcoat: 0.15 });
    const dark = glossMat('#5a2c14', { roughness: 0.4 });

    const toastShape = (s: number) => {
      const sh = new THREE.Shape();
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

    const bodyGeo = new THREE.ExtrudeGeometry(toastShape(1), {
      depth: 0.12,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.045,
      bevelSegments: 5,
      curveSegments: 18,
    });
    bodyGeo.translate(0, 0, -0.06);
    addPart(b, bodyGeo, crust);
    const faceGeo = new THREE.ExtrudeGeometry(toastShape(0.88), {
      depth: 0.01,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.012,
      bevelSegments: 3,
      curveSegments: 18,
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
            [s * 0.21, 0.045, 0],
          ],
          [0.03, 0.045, 0.03, 0.008],
          { seg: 10 },
        ),
        dark,
        [s * 0.005, -0.1, 0.14],
        null,
        false,
      );
    }
    this.mouth = addPart(b, SPHERE_GEO, dark, [0, -0.215, 0.12], [0.03, 0.02, 0.02], false);
    const arm = makeGroup(b, [0.36, -0.05, 0]);
    addPart(arm, tubeAlong([[0, 0, 0], [0.12, 0.05, 0.02], [0.15, 0.22, 0.04]], [0.04, 0.036, 0.036], { seg: 10 }), crust);
    this.arm2 = makeGroup(b, [-0.36, -0.05, 0]);
    addPart(this.arm2, tubeAlong([[0, 0, 0], [-0.1, -0.09, 0.02], [-0.12, -0.22, 0.04]], [0.04, 0.036, 0.03], { seg: 10 }), crust);

    const umb = makeGroup(b, [0.5, 0.18, 0.04]);
    addPart(umb, roundedBox(-0.3, 1, 0.04, 0.04, { r: 0.015, n: 2, seg: 12 }), dark);
    const hook: number[][] = [];
    for (let i = 0; i <= 8; i++) {
      const a = Math.PI + (i / 8) * Math.PI;
      hook.push([0.06 + Math.cos(a) * 0.06, -0.29 + Math.sin(a) * 0.07, 0]);
    }
    addPart(umb, tubeAlong(hook, 0.026, { seg: 10 }), glossMat('#ff4f3a'));

    const panels = 8;
    const uSeg = 6;
    const vSeg = 6;
    const pos: number[] = [];
    const col: number[] = [];
    const cPur = new THREE.Color('#7a45f5');
    const cCrm = new THREE.Color('#fff4dc');
    const pt = (u: number, v: number) => {
      const a = (u / uSeg) * ((Math.PI * 2) / panels);
      const t = v / vSeg;
      const sc = 1 - 0.09 * Math.sin(((u / uSeg) % 1 || (u % uSeg === 0 ? 0 : 1)) * Math.PI) * t;
      return [
        Math.cos(a) * t * 0.66 * sc,
        -0.42 * t * t + 0.03 * Math.sin(((u % uSeg) / uSeg) * Math.PI) * t * t,
        Math.sin(a) * t * 0.66 * sc,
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
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    dg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    dg.computeVertexNormals();
    this.dome = makeGroup(umb, [0, 0.98, 0]);
    addPart(
      this.dome,
      dg,
      new THREE.MeshPhysicalMaterial({
        vertexColors: true,
        roughness: 0.5,
        clearcoat: 0.5,
        side: THREE.DoubleSide,
      }),
    );
    addPart(umb, SPHERE_GEO, glossMat('#ff4f3a'), [0, 1.02, 0], [0.04, 0.05, 0.04]);
  }

  start(): void {
    this.flip.set(1);
    this.vy = -this.speed;
    this.py = this.away[1];
    this.x.set(this.home[0]);
    this.rz.set(0);
    this.turned = 0;
    this.g.scale.x = 1;
  }

  private invert(): void {
    if (!this.turned) {
      this.turned = this.t;
      this.flip.to(-0.92, 300, 0.3);
      this.vy = 1.1;
      this.sfx.fwip();
    }
  }

  go(): void {
    this.gone = this.gone || 1e-6;
    this.invert();
  }

  step(dt: number, look: THREE.Vector3): void {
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
        this.turned ? (s < 0.22 ? 1 : -0.6) : look.y,
        w,
        1 - p * 0.5,
        this.turned ? 0 : 0.5,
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
          i % 2 ? '#ffdf9f' : '#b8672a',
          rand(0.5, 0.9),
          13,
        );
      }
      this.sfx.jab();
      this.hide();
    }
  }
}

export class Visitors {
  calm = false;
  all: Record<string, Visitor>;
  last = '';
  look = v3();

  constructor(scene: THREE.Scene, sfx: Sfx, bits: Bits) {
    this.all = {
      duck: new DuckVisitor(scene),
      crab: new CrabVisitor(scene),
      toast: new ToastVisitor(scene),
    };
    for (const v of Object.values(this.all)) {
      v.sfx = sfx;
      v.bits = bits;
    }
  }

  get here(): Visitor[] {
    return Object.values(this.all).filter((v) => v.here);
  }

  come(side: number, shy: boolean, stage: Stage, force = ''): [number, number] | null {
    const opts = Object.keys(this.all).filter(
      (k) => !this.all[k].here && (force ? k === force : k !== this.last),
    );
    if (!opts.length) return null;
    const key = (this.last = opts[Math.floor(Math.random() * opts.length)]);
    const v = this.all[key];
    const hw = stage.halfWidth(v.z);
    const x = Math.min(hw - (shy ? 0.12 : 0.5), 2.75);
    const dy = rand(-0.18, 0.18);
    if (key === 'toast') {
      (v as ToastVisitor).speed = (shy ? 4.4 : 2.9) * (this.calm ? 0.8 : 1);
      const tx = side * Math.min(hw - 0.55, 2.3);
      v.side = side;
      v.come(side, [tx, shy ? 3 : 1.7 + dy], [tx, 6.6], shy);
      return [tx, 2.4];
    }
    const home: [number, number] = [side * x, (key === 'duck' ? 1 : 0.95) + dy];
    v.come(side, home, [side * (hw + 0.95), home[1] - 0.25], shy);
    return home;
  }

  startle(): void {
    for (const v of this.here) v.go(160);
  }

  leave(): void {
    for (const v of this.here) v.go(110);
  }

  reset(): void {
    for (const v of this.here) v.hide();
  }

  step(dt: number, target: { x: number; y: number }): void {
    for (const v of this.here) {
      const p = v.g.position;
      this.look.set((target.x - p.x) * 0.45, (target.y - p.y - 0.3) * 0.5, 0);
      v.step(dt, this.look);
    }
  }
}

interface HandRef {
  g: THREE.Group;
  s: number;
  x: Spring;
  y: Spring;
  z: Spring;
  pose: string;
}

export class CowardRig {
  b: Bomb;
  hands: HandRef[];
  feet: { g: THREE.Group; s: number }[];
  brows: { g: THREE.Group; s: number }[];
  teeth: THREE.Group;
  jaw: THREE.Group[];
  gasp: THREE.Mesh;
  grin: THREE.Group;
  dir = 1;
  worry: number;
  mouth = 'teeth';
  run = 0;
  wave = false;
  phase = rand(6);
  t = 0;
  m: Record<string, number> = { teeth: 1, gasp: 0, grin: 0 };

  constructor(bomb: Bomb, trait: (typeof COWARD_TRAITS)[number]) {
    this.b = bomb;
    const body = bomb.body;
    const skin = glossMat('#fff1d6', { roughness: 0.5 });
    const shoe = glossMat('#ff5a3c');
    const sole = glossMat('#fffaf0', { roughness: 0.25 });
    const mouthIn = glossMat('#2a0716', { roughness: 0.6, clearcoat: 0.3 });
    const browMat = glossMat('#120616', { roughness: 0.5 });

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
        pose: 'side',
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
      addPart(g, roundedBox(-0.15, 0.15, 0.075, 0.075, { r: 0.034, n: 2, seg: 16 }), browMat, [0, 0, 0], null, false).rotation.z =
        Math.PI / 2;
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
          [(i - 1.5) * 0.09, 0, -Math.abs(i - 1.5) * 0.012 + ji * 0.002],
          null,
          false,
        );
      }
    }

    this.gasp = addPart(body, SPHERE_GEO, mouthIn, [0, -0.24, 0.97], [0.1, 0.13, 0.06], false);
    this.grin = makeGroup(body, [0, -0.13, 1]);
    this.grin.rotation.x = 10 * DEG;
    const gs = new THREE.Shape();
    gs.moveTo(-0.2, 0);
    gs.quadraticCurveTo(0, 0.035, 0.2, 0);
    gs.bezierCurveTo(0.17, -0.27, -0.17, -0.27, -0.2, 0);
    addPart(
      this.grin,
      new THREE.ExtrudeGeometry(gs, {
        depth: 0.02,
        bevelEnabled: true,
        bevelThickness: 0.015,
        bevelSize: 0.015,
        bevelSegments: 2,
        curveSegments: 16,
      }),
      mouthIn,
      [0, 0, -0.02],
      null,
      false,
    );
    addPart(this.grin, SPHERE_GEO, glossMat('#ff6f86'), [0, -0.135, 0.005], [0.095, 0.055, 0.03], false);
    addPart(this.grin, roundedBox(-0.045, 0, 0.27, 0.03, { r: 0.012, n: 3, seg: 20 }), sole, [0, -0.005, 0.01], null, false);

    if ('plaster' in trait && trait.plaster) {
      const p = makeGroup(body, [0.68, -0.18, 0.78]);
      p.rotation.set(0.2, 0.72, -0.5);
      addPart(p, roundedBox(-0.17, 0.17, 0.13, 0.035, { r: 0.05, r2: 0.05, n: 2.6, seg: 24 }), glossMat('#ffcfa0', { roughness: 0.6 }), [0, 0, 0.02], null, false);
      addPart(p, roundedBox(-0.055, 0.055, 0.1, 0.035, { r: 0.02, n: 4, seg: 20 }), glossMat('#ffe6c8', { roughness: 0.7 }), [0, 0, 0.032], null, false);
    }
    if ('blush' in trait && trait.blush) {
      for (const s of [-1, 1]) {
        addPart(body, SPHERE_GEO, glossMat('#ff8f7a', { roughness: 0.7, clearcoat: 0 }), [s * 0.62, -0.17, 0.79], [0.15, 0.09, 0.03], false).rotation.set(
          0.17,
          s * 0.66,
          0,
        );
      }
    }
    if ('bags' in trait && trait.bags) {
      for (const { e } of bomb.eyes) {
        addPart(e, SPHERE_GEO, bomb.lidM, [0, -0.31, 0.012], [0.19, 0.075, 0.06], false);
      }
    }

    this.worry = trait.worry;
  }

  pose(name: string, dir = this.dir, k = 200): void {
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

  step(dt: number): void {
    const e = (this.t += dt);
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
      const p = h.pose === 'pump' ? Math.sin(this.phase + (h.s > 0 ? Math.PI : 0)) : 0;
      h.g.position.set(
        x + noise1D(e * 30, 81 + h.s) * 0.02 * f,
        y + noise1D(e * 27, 83 + h.s) * 0.025 * f + wv * Math.sin(e * 19 + h.s * 0.7) * 0.16 + p * 0.24,
        z + p * 0.2,
      );
      h.g.rotation.z = -h.s * (0.2 + clamp(y) * 0.5);
    }

    for (const ft of this.feet) {
      const s = Math.sin(this.phase + (ft.s > 0 ? Math.PI : 0));
      ft.g.position.set(
        ft.s * 0.34 * r,
        0.085 * r + Math.max(0, s) * 0.2 * run * r + (b.hop > 0.02 ? -0.05 : 0),
        (0.42 - 0.1 * b.duck.x) * r + Math.cos(this.phase + (ft.s > 0 ? Math.PI : 0)) * 0.13 * run * r,
      );
      ft.g.scale.setScalar(r);
      ft.g.rotation.set(-0.25 * Math.max(0, s) * run, b.yaw.x + ft.s * 0.28, 0);
    }

    if (run > 0.35) b.sq.v += Math.sin(this.phase * 2) * 7 * run * dt;
    for (const br of this.brows) {
      br.g.rotation.z = -br.s * lerp(0.2, 0.62, this.worry) + noise1D(e * 20, 85) * 0.04 * f;
      br.g.position.y = lerp(0.36, 0.45, this.worry) * b.wide.x + 0.02;
    }

    for (const k of ['teeth', 'gasp', 'grin'] as const) {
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
}

class BlameSign {
  g: THREE.Group;
  cv: HTMLCanvasElement;
  tex: THREE.CanvasTexture;
  rise = new Spring(0, 150, 0.5);
  dir = 1;
  words = 'NOT ME!';
  font = 'Fredoka, system-ui, sans-serif';
  x = 0;
  y = -1.6;
  s = 1;
  t = 0;

  constructor(scene: THREE.Scene) {
    this.g = new THREE.Group();
    this.g.visible = false;
    scene.add(this.g);
    this.cv = document.createElement('canvas');
    this.cv.width = 620;
    this.cv.height = 320;
    this.tex = new THREE.CanvasTexture(this.cv);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    addPart(this.g, roundedBox(-1.1, 0.05, 0.08, 0.06, { r: 0.02, n: 2, seg: 12 }), glossMat('#c98a4b'));
    addPart(this.g, roundedBox(-0.42, 0.42, 1.56, 0.06, { r: 0.04, n: 3, seg: 20 }), glossMat('#fff4dc', { roughness: 0.65 }), [0, 0.42, 0]);
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(1.46, 0.75),
      new THREE.MeshBasicMaterial({ map: this.tex, transparent: true }),
    );
    face.position.set(0, 0.42, 0.036);
    this.g.add(face);
    this.paint(this.words, this.font, 1);
  }

  paint(words: string, font: string, dir = this.dir): void {
    this.words = words;
    this.font = font;
    this.dir = dir;
    const ctx = this.cv.getContext('2d')!;
    ctx.clearRect(0, 0, 620, 320);
    let size = 128;
    do {
      ctx.font = `900 ${size}px ${font}`;
      size -= 6;
    } while (ctx.measureText(words).width > 520 && size > 30);
    ctx.fillStyle = '#3a1420';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(words, 310, 122);
    ctx.save();
    ctx.translate(310, 238);
    ctx.scale(dir, 1);
    ctx.fillStyle = '#f5361d';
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

  show(x: number, y: number, dir: number, s = 1): void {
    this.x = x;
    this.y = y;
    this.s = s;
    if (dir !== this.dir) this.paint(this.words, this.font, dir);
    this.g.visible = true;
    this.rise.set(0).to(1, 150, 0.5);
    this.t = 0;
  }

  drop(): void {
    this.rise.to(0, 220, 1);
  }

  step(dt: number): void {
    if (!this.g.visible) return;
    const e = this.rise.step(dt);
    this.t += dt;
    this.g.position.set(this.x, lerp(FLOOR_Y - 0.3, this.y, e), -0.85);
    this.g.rotation.z = -this.dir * 0.09 + Math.sin(this.t * 7.5) * 0.05 * clamp(e);
    this.g.scale.setScalar(this.s);
    if (e < 0.03 && this.rise.t === 0) this.g.visible = false;
  }
}

interface CowardEntry {
  i: number;
  b: Bomb;
  N: (typeof COWARD_TRAITS)[number];
  o: CowardRig;
  script: string;
  want: string;
  look: number;
  till: number;
}

export class TrioDirector {
  bombs: Bomb[];
  cows: Bomb[];
  sfx: Sfx;
  smoke: Smoke;
  bits: Bits;
  co: CowardEntry[];
  sign: BlameSign;
  n = 1;
  q: { at: number; fn: () => void; who: number }[] = [];
  t = 0;
  script = '';
  until = [0, 0];
  bag: string[] = [];
  old: string[] = [];
  last = '';
  calm = false;
  mood = 'glare';
  row: Bomb[] = [];
  pal: (CowardEntry | null)[] = [];
  wiped = false;
  hopAt = 0;
  nextGlance = 1;
  sideOf: (i: number) => number = (i) => [-1, 1, 0][i] ?? 0;

  constructor(
    scene: THREE.Scene,
    bombs: Bomb[],
    cows: Bomb[],
    deps: { sfx: Sfx; smoke: Smoke; bits: Bits },
  ) {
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
      script: '',
      want: '',
      look: 0,
      till: 0,
    }));
    this.sign = new BlameSign(scene);
  }

  words(text: string, font: string): void {
    this.sign.paint(text, font);
  }

  at(delay: number, fn: () => void, who = -1): void {
    this.q.push({ at: this.t + delay, fn, who });
  }

  private clearWho(who: number): void {
    this.q = this.q.filter((e) => e.who !== who);
  }

  private clearAll(): void {
    this.q = [];
    this.until = [0, 0];
    this.sign.drop();
  }

  holds(idx: number): boolean {
    return this.n === 3 || this.script === 'end' || this.t < (this.until[idx] ?? 0);
  }

  private hold(idx: number, dur: number): void {
    this.until[idx] = this.t + dur;
  }

  reset(n: number): void {
    this.n = n;
    this.clearAll();
    this.script = '';
    this.nextGlance = this.t + rand(0.5, 1);
    for (const c of this.co) {
      c.script = c.want = '';
      c.till = 0;
      c.o.wave = false;
      c.o.run = 0;
      c.o.mouth = c.N.mouth === 'gasp' ? 'teeth' : c.N.mouth;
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
    opening = false,
  }: {
    T: number;
    delay: number;
    n: number;
    guests?: number;
    opening?: boolean;
  }): { t: number; act: string; kind: string; side: number }[] {
    const out: { t: number; act: string; kind: string; side: number }[] = [];
    if (n === 3 && !opening) {
      const nextBit = () => {
        if (!this.bag.length) {
          this.bag = ['cover', 'shrink', 'sweat', 'yelp', 'cover', 'sweat'];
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
        out.push({ t, act: 'bit', kind: nextBit(), side: Math.floor(Math.random() * 3) });
      }
    }
    if (n === 2 && !guests && Math.random() < 0.34) {
      if (!this.old.length) {
        this.old = Math.random() < 0.5 ? ['sign', 'fake', 'sign', 'fake'] : ['fake', 'sign', 'fake', 'sign'];
      }
      out.push({
        t: delay + rand(0.3, Math.max(0.35, T - delay - 1.2)),
        act: 'bit',
        kind: this.old.pop()!,
        side: Math.random() < 0.5 ? 0 : 1,
      });
    }
    return out;
  }

  play(kind: string, who: number): void {
    if (kind === 'sign' || kind === 'fake') {
      if (this.n === 2) {
        if (kind === 'sign') this.doSign(who);
        else this.doFake(who);
      }
      return;
    }
    const c = this.co[who];
    if (this.n === 3 && c && !c.script && this.bombs[c.i] === c.b) {
      c.script = kind;
      const dir = Math.random() < 0.5 ? -1 : 1;
      if (kind === 'cover') this.doCover(c, dir);
      else if (kind === 'shrink') this.doShrink(c, dir);
      else if (kind === 'sweat') this.doSweat(c, dir);
      else if (kind === 'yelp') this.doYelp(c, dir);
    }
  }

  private done(c: CowardEntry, dur: number): void {
    this.at(
      dur,
      () => {
        c.script = c.want = '';
        c.o.worry = c.N.worry;
        c.b.tilt.t = 0;
      },
      c.i,
    );
  }

  private doSign(idx: number): void {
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

  private doFake(idx: number): void {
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

  private doCover(c: CowardEntry, dir: number): void {
    c.o.worry = 1;
    c.o.pose('eyes', dir, 320);
    c.b.duck.to(0.26);
    c.b.fear = 1;
    c.o.mouth = 'teeth';
    c.b.lidU.to(0.7);
    this.at(0.55, () => {
      c.o.pose('peek', dir, 170);
      c.b.lidU.to(0);
      c.b.wide.to(1.28);
      c.b.pup.to(0.55);
    }, c.i);
    this.at(1, () => {
      c.o.pose('eyes', dir, 420);
      c.b.lidU.to(0.7);
      c.b.duck.to(0.4);
    }, c.i);
    this.done(c, 1.4);
  }

  private doShrink(c: CowardEntry, dir: number): void {
    c.b.sq.v += 3;
    c.b.wide.to(1.3);
    c.o.mouth = 'gasp';
    this.at(0.14, () => {
      c.b.duck.to(0.95, 340, 0.5);
      c.o.pose('head', dir, 320);
      c.o.mouth = 'teeth';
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

  private doSweat(c: CowardEntry, dir: number): void {
    c.b.sweat = 1;
    c.o.worry = 1;
    c.b.fear = 0.5;
    c.o.pose('belly', dir);
    this.at(0.35, () => {
      c.o.pose('wipe', dir, 160);
      this.sfx.gulp();
      c.b.sq.v -= 2;
      c.b.lidU.to(0.4);
    }, c.i);
    this.at(0.85, () => {
      c.o.pose('nibble');
      c.b.lidU.to(0);
    }, c.i);
    this.done(c, 1.2);
  }

  private doYelp(c: CowardEntry, _dir: number): void {
    c.o.worry = 1;
    c.o.mouth = 'gasp';
    c.o.pose('up', 1, 380);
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
      c.o.pose('nibble');
      c.o.mouth = 'teeth';
    }, c.i);
    this.done(c, 0.95);
  }

  flee(idx: number, dir: number, durMs: number, isFront: boolean, lit = false): void {
    const c = this.co[idx];
    if (!c) return;
    const { b, o } = c;
    const wind = SWAP_ANIM.wind / 1000;
    const end = wind + durMs / 1000;
    this.clearWho(idx);
    c.script = 'flee';
    c.till = 0;
    o.worry = 1;
    o.mouth = 'gasp';
    b.lidU.to(0);
    b.lidL.to(0);
    b.wide.to(1.32, 340, 0.5);
    b.pup.to(isFront ? 0.45 : 0.6);
    b.fear = lit ? 1.5 : 1;
    b.duck.to(isFront ? 0.5 : 0.36, 520, 0.7);
    b.tilt.to(dir * 0.1, 260, 0.7);
    b.lookX.to(dir);
    b.lookY.to(0.05);
    o.pose(isFront ? 'up' : 'head', dir, 420);
    o.wave = isFront;
    if (isFront) this.sfx.squeak();

    this.at(wind, () => {
      b.duck.to(-0.08, 420, 0.6);
      b.tilt.to(-dir * 0.2, 260, 0.75);
      b.yaw.to(dir * 0.7, 240, 0.8);
      b.jump(lit ? 2.7 : 2.3);
      o.run = 1.5;
      if (isFront) this.sfx.patter();
      else o.pose('pump', dir, 380);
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
        col: '#d6efe9',
      });
      if (lit) {
        c.script = 'fire';
        return;
      }
      o.wave = false;
      o.pose(c.N.calm, dir, 200);
      o.mouth = 'teeth';
      c.till = this.t + 0.5;
      c.look = -dir;
    }, idx);

    if (!lit) {
      this.at(end + 0.45, () => {
        c.script = this.script === 'fire' ? 'fire' : '';
        c.want = '';
      }, idx);
    }
  }

  arrive(): void {
    this.script = 'arrive';
    for (const c of this.co) {
      c.script = 'arrive';
      c.o.pose('up', 1, 400);
      c.o.wave = true;
      c.o.mouth = 'gasp';
      c.o.worry = 1;
      c.b.wide.to(1.3);
      c.b.pup.to(0.6);
      c.b.lidU.to(0);
      c.b.lookX.to(0);
      c.b.lookY.to(-1);
    }
  }

  landed(idx: number): void {
    const c = this.co[idx];
    if (!c || c.script !== 'arrive') return;
    const { b, o, N } = c;
    o.wave = false;
    b.duck.x = 0.7;
    b.duck.v = 0;
    b.duck.to(0, 150, 0.28);
    o.pose('belly', 1);
    b.lidU.to(0.6);
    if (this.co.every((x) => x === c || x.script !== 'arrive')) this.script = '';
    c.script = 'landed';
    for (const other of this.co) {
      if (other !== c && other.script !== 'arrive') {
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
      o.mouth = 'teeth';
    }, idx);
    this.at(0.55, () => {
      b.lookY.to(0.9);
      b.lookX.to(0);
      o.mouth = N.mouth;
      o.pose(N.calm);
      this.sfx.gulp();
    }, idx);
    this.at(0.8, () => {
      c.script = c.want = '';
    }, idx);
  }

  fire(idx: number): void {
    this.clearAll();
    this.script = 'fire';
    if (this.n < 3) {
      this.script = '';
      return;
    }
    for (const c of this.co) {
      const { b, o, N, i } = c;
      const d = Math.sign(this.sideOf(idx) - this.sideOf(i));
      c.script = 'fire';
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
        o.mouth = 'gasp';
        o.pose('up', 1, 420);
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
        o.pose(N.scared === 'up' ? 'cheeks' : N.scared === 'eyes' ? 'nibble' : N.scared, d || 1, 260);
      }
    }
  }

  won(idx: number, celebrate: boolean): void {
    this.clearAll();
    this.script = 'won';
    if (this.n < 3) {
      if (!celebrate) return;
      const ids = this.n > 1 ? [0, 1] : [0];
      for (const i of ids) {
        const b = this.bombs[i];
        for (let r = 0; r < 4; r++) {
          this.at(0.3 + r * 0.44 + i * 0.2, () => {
            if (this.script === 'won') {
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
      const delay = self ? (celebrate ? 0.96 : 1.1) : 0.34 + 0.16 * Math.abs(this.sideOf(c.i));
      c.script = 'won';
      o.wave = false;
      o.run = 0;
      b.sweat = 0;
      b.shy = 0;
      b.yaw.to(0);
      b.tilt.t = 0;
      if (self) {
        b.fear = 1.5;
        b.duck.to(0.45, 260, 0.55);
        o.pose('eyes', 1, 420);
        o.mouth = 'teeth';
        b.lidU.to(0.75);
        this.at(celebrate ? 0.5 : 0.6, () => {
          o.pose('peek', 1, 200);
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
        o.mouth = 'gasp';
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
        o.mouth = 'grin';
        o.pose('up', 1, 300);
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
            o.pose(self ? 'belly' : 'side');
            b.lidL.to(0.3);
          }, c.i);
        }
      }, c.i);
    }
  }

  wrong(idx: number): void {
    if (this.n < 3) return;
    const c = this.co[idx];
    if (!c) return;
    this.clearWho(idx);
    c.script = 'spared';
    c.o.wave = false;
    c.o.run = 0;
    c.o.mouth = 'gasp';
    c.o.pose('up', 1, 420);
    c.b.fear = 0.3;
    c.b.lookX.to(0);
    c.b.lookY.to(-0.1);
    this.at(0.55, () => c.o.pose('cheeks'), idx);
  }

  doomed(idx: number): void {
    if (this.n < 3) return;
    const c = this.co[idx];
    if (!c) return;
    c.o.wave = false;
    c.o.run = 0;
    c.o.mouth = 'gasp';
    c.o.pose('head', 1, 420);
    c.b.duck.to(0.5, 300, 0.6);
  }

  blown(idx: number): void {
    this.clearAll();
    this.script = 'blown';
    if (this.n < 3) return;
    for (const c of this.co) {
      const { b, o } = c;
      c.script = 'blown';
      o.wave = false;
      o.run = 0;
      b.sweat = 0;
      b.shy = 0;
      b.yaw.to(0);
      b.tilt.t = 0;
      b.duck.to(0);
      if (c.i === idx) {
        o.mouth = 'gasp';
        o.worry = 0.7;
        o.pose('side');
        this.at(1, () => (o.mouth = 'teeth'), idx);
        this.at(1.8, () => o.pose('wipe', 1, 90), idx);
        continue;
      }
      const d = Math.sign(this.sideOf(idx) - this.sideOf(c.i)) || 1;
      b.fear = 0;
      b.jump(6);
      b.tilt.v += d * 5.4;
      b.wide.to(1.3);
      b.pup.to(0.5);
      b.lidU.to(0);
      o.mouth = 'gasp';
      o.pose('up', 1, 300);
      this.at(0.9, () => {
        b.duck.to(0.4);
        o.pose('eyes', 1, 260);
        b.lidU.to(0.7);
        b.fear = 1;
      }, c.i);
      this.at(1.6, () => {
        o.pose('peek', d, 140);
        b.lidU.to(0);
        o.mouth = 'teeth';
        b.lookX.to(d * 0.95);
        b.lookY.to(0.1);
      }, c.i);
      this.at(2.4, () => {
        b.fear = 0.4;
        o.pose('nibble');
      }, c.i);
    }
  }

  gasp(): void {
    this.clearAll();
    this.script = 'gasp';
    if (this.n < 3) return;
    for (const c of this.co) {
      const { b, o } = c;
      c.script = 'gasp';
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
      o.mouth = 'gasp';
      o.pose('belly', 1, 300);
      this.at(0.5 + c.i * 0.07, () => {
        o.mouth = 'teeth';
        b.fear = 1.2;
        o.pose(c.N.scared, 1, 260);
        if (c.N.scared === 'eyes') b.lidU.to(0.7);
      }, c.i);
    }
  }

  tableau(mood: string, row: Bomb[]): void {
    this.clearAll();
    this.until = [1e9, 1e9];
    this.script = 'end';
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
      c.script = 'end';
      c.o.wave = false;
      c.o.run = 0;
      c.o.mouth = 'teeth';
      c.o.worry = 1;
      b.lookX.to(0);
      b.lookY.to(0.15);
      b.lidU.to(0);
      b.wide.to(1.2);
      b.pup.to(0.8);
    }

    const [left, mid, right] = row;
    if (mood === 'party') {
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
        c.o.mouth = 'grin';
        c.o.worry = 0;
        c.o.pose('up', 1);
        b.pup.to(1.1);
        b.lidL.to(0.35);
        b.lookX.to(0);
        b.lookY.to(0.3);
        b.tilt.t = (idx - 1) * 0.06;
      }
    } else if (mood === 'peek') {
      const m = this.pal[1];
      mid.px.to(0.62);
      mid.pz.to(-1.05);
      mid.duck.to(0.05);
      mid.lean.to(-0.2);
      mid.fear = 0.35;
      m?.o.pose('hug', 1);
      mid.lookX.to(-0.4);
      left.lookX.to(0);
      left.lookY.to(0.05);
      right.lookX.to(-0.8);
    } else if (mood === 'zero') {
      const m = this.pal[1];
      mid.duck.to(0.12);
      m?.o.pose('eyes', 1);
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
          c.o.pose(side < 0 ? 'cheeks' : 'head', -side);
          c.o.mouth = side < 0 ? 'gasp' : 'teeth';
          c.b.duck.to(side < 0 ? 0.04 : 0.26);
          c.b.lookX.to(-side * 0.9);
        } else {
          c.b.duck.to(0.16);
          c.o.pose('nibble');
          c.b.lookY.to(0.05);
        }
      }
    }
  }

  private stepEnd(): void {
    const t = this.t % 7;
    const mid = this.row[1];
    const midC = this.pal[1];
    if (this.mood === 'party') {
      if (this.t > this.hopAt) {
        this.hopAt = this.t + rand(0.5, 1.1);
        this.row[Math.floor(rand(3))]?.jump(rand(2.2, 3.4));
      }
      return;
    }
    if (this.mood === 'glare') {
      if (!midC) return;
      mid.lookX.t = t < 2.4 ? -0.95 : t < 4.6 ? 0.95 : 0;
      mid.lookY.t = t < 4.6 ? 0.05 : 0.2;
      const wipe = t > 5.2 && t < 6.4;
      if (wipe !== this.wiped) {
        this.wiped = wipe;
        midC.o.pose(wipe ? 'wipe' : 'nibble', 1, 120);
      }
    } else if (this.mood === 'peek') {
      mid.px.t = t < 4.8 ? 0.62 : t < 5.8 ? 0.95 : 0.62;
      mid.lookX.t = t < 3 ? -0.4 : 0.1;
    } else {
      const peek = t > 3 && t < 5;
      if (peek !== this.wiped) {
        this.wiped = peek;
        midC?.o.pose(peek ? 'peek' : 'eyes', 1, 140);
        mid.lidU.to(peek ? 0 : 0.6);
      }
    }
  }

  step(
    dt: number,
    {
      s,
      near,
      eye,
      fire,
      last,
    }: {
      s: string;
      near: number[];
      eye: (i: number) => THREE.Vector3;
      fire: THREE.Vector3 | null;
      last: boolean;
    },
  ): void {
    this.t += dt;
    for (let i = 0; i < this.q.length; i++) {
      if (this.q[i].at <= this.t) {
        this.q.splice(i--, 1)[0].fn();
      }
    }
    this.sign.step(dt);
    if (this.script === 'end') this.stepEnd();

    if (this.n === 3 && this.script !== 'end' && (s === 'armed' || s === 'idle')) {
      const maxNear = Math.max(...near);
      if (this.t > this.nextGlance) {
        this.nextGlance = this.t + rand(0.9, 1.9);
        const bySide = (sd: number) => this.co.find((c) => this.sideOf(c.i) === sd);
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
        c.b.fear = (s === 'armed' ? 0.2 : 0.1) + d * 0.75 + maxNear * 0.25 + (last ? 0.12 : 0);
        c.b.wide.t = c.N.wide + d * 0.18 + maxNear * 0.05;
        c.b.pup.t = lerp(0.95, c.N.pup, d);
        c.b.lidU.t = 0;
        c.b.lidL.t = 0;
        c.o.worry = damp(c.o.worry, lerp(c.N.worry, 1, maxNear), 6, dt);
        c.o.mouth = d > 0.5 ? c.N.mouth : 'teeth';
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
          c.o.pose(want === 'eyes' ? 'peek' : want, 1);
        }
      }
    }

    if (this.n === 3 && fire && (this.script === 'fire' || this.script === 'gasp')) {
      for (const c of this.co) {
        if (c.script !== 'flee' && c.script !== 'spared') {
          c.b.lookAt(fire.x, fire.y);
        }
      }
    }

    for (const c of this.co) {
      if (c.b.g.visible) c.o.step(dt);
    }
  }
}
