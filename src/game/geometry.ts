import * as THREE from 'three';
import { DEG, lerp } from './math';

export const TIP_Y = 2.72;
export const ROOT_Y = -1.98;
export const CUT_Y = -1.02;
export const FLOOR_Y = -4.12;
export const BOMB_R = 1.03;

export const DUO = {
  bomb: 1.05,
  lean: 13 * DEG,
  neck: 0.81,
  cut: 0.7,
  tip: 0.86,
};

export const TRIO = {
  bomb: 1.55,
  lean: 4 * DEG,
  cut: 1.42,
  tip: 1.5,
  drop: 0.44,
  friend: 0.8,
  coward: 0.73,
};

export const LANE_LAYOUT = [
  null,
  { cut: 0, tip: 0, drop: 0 },
  { cut: DUO.cut, tip: DUO.tip, drop: 0 },
  { cut: TRIO.cut, tip: TRIO.tip, drop: TRIO.drop },
] as const;

export const VIEW_H = [10, 10.7, 10.9] as const;
export const VIEW_W = [4.66, 5.12, 5.42] as const;
export const FOV = 25;
export const POSTER_BAND = { y: -3.22, h: 2.5, w: 5.3 };

export const GLSL_NOISE = `float h31(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}float vn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}float fbm(vec3 p){return vn(p)*.55+vn(p*2.03+7.1)*.28+vn(p*4.1+3.7)*.17;}`;

export const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export const makeMesh = (
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  pos?: [number, number, number] | null,
  castShadow = true,
): THREE.Mesh => {
  const m = new THREE.Mesh(geo, mat);
  if (pos) m.position.set(pos[0], pos[1], pos[2]);
  m.castShadow = castShadow;
  m.receiveShadow = true;
  return m;
};

interface SootEntry {
  who: string;
  m: THREE.MeshPhysicalMaterial;
  c: THREE.Color;
  r: number;
  cc: number;
}

const sootEntries: SootEntry[] = [];
let currentSootWho = 'tools';
const SOOT_COLOR = new THREE.Color('#1b1718');

export const setSootOwner = (who: string): void => {
  currentSootWho = who;
};

export const registerSoot = <T extends THREE.MeshPhysicalMaterial>(mat: T): T => {
  sootEntries.push({
    who: currentSootWho,
    m: mat,
    c: mat.color.clone(),
    r: mat.roughness,
    cc: mat.clearcoat || 0,
  });
  return mat;
};

export const setSoot = (amount: number, who: string): void => {
  for (const e of sootEntries) {
    if (e.who === who) {
      e.m.color.copy(e.c).lerp(SOOT_COLOR, amount * 0.86);
      e.m.roughness = lerp(e.r, 0.95, amount);
      if (e.cc) e.m.clearcoat = e.cc * (1 - amount);
    }
  }
};

export function loft(
  rings: number[][][],
  { capA = true, capB = true, loop = false } = {},
): THREE.BufferGeometry {
  const sides = rings[0].length;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];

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
      const b = ((r + 1) % rows) * stride + s;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }

  const addCap = (ringPts: number[][], flip: boolean) => {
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
      const i2 = base + 1 + ((s + 1) % sides);
      if (flip) idx.push(base, i2, i1);
      else idx.push(base, i1, i2);
    }
  };

  if (!loop && capA) addCap(rings[0], true);
  if (!loop && capB) addCap(rings[rows - 1], false);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();

  const nor = geo.attributes.normal;
  for (let r = 0; r < rows; r++) {
    const i0 = r * stride;
    const i1 = i0 + sides;
    const n = new THREE.Vector3(
      nor.getX(i0) + nor.getX(i1),
      nor.getY(i0) + nor.getY(i1),
      nor.getZ(i0) + nor.getZ(i1),
    ).normalize();
    nor.setXYZ(i0, n.x, n.y, n.z);
    nor.setXYZ(i1, n.x, n.y, n.z);
  }
  return geo;
}

export function superellipseRing(
  y: number,
  w: number,
  d: number,
  n = 4,
  seg = 56,
  cx = 0,
  cz = 0,
): number[][] {
  const pts: number[][] = [];
  const exp = 2 / n;
  for (let i = 0; i < seg; i++) {
    const a = -(i / seg) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    pts.push([
      cx + Math.sign(ca) * Math.pow(Math.abs(ca), exp) * w * 0.5,
      y,
      cz + Math.sign(sa) * Math.pow(Math.abs(sa), exp) * d * 0.5,
    ]);
  }
  return pts;
}

export function roundedBox(
  y0: number,
  y1: number,
  w: number,
  d: number,
  {
    r = 0.05,
    r2,
    n = 4,
    seg = 56,
    steps = 6,
    open = false,
    bulge = 0,
  }: {
    r?: number;
    r2?: number;
    n?: number;
    seg?: number;
    steps?: number;
    open?: boolean;
    bulge?: number;
  } = {},
): THREE.BufferGeometry {
  const topR = r2 ?? r;
  const rings: number[][][] = [];
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 0.5;
    const shrink = 1 - Math.sin(a);
    rings.push(
      superellipseRing(
        y0 + r * (1 - Math.cos(a)),
        w - 2 * r * shrink,
        d - 2 * r * shrink,
        n,
        seg,
      ),
    );
  }
  if (bulge) {
    for (let i = 1; i < 10; i++) {
      const t = i / 10;
      const b = Math.sin(t * Math.PI) * bulge;
      rings.push(
        superellipseRing(lerp(y0 + r, y1 - topR, t), w + b, d + b, n, seg),
      );
    }
  }
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 0.5;
    const shrink = 1 - Math.cos(a);
    rings.push(
      superellipseRing(
        y1 - topR * (1 - Math.sin(a)),
        w - 2 * topR * shrink,
        d - 2 * topR * shrink,
        n,
        seg,
      ),
    );
  }
  return loft(rings, { capB: !open });
}

export function tubeAlong(
  pts: number[][],
  radius: number | number[],
  { seg = 20, loop = false, flat = 1 } = {},
): THREE.BufferGeometry {
  const count = pts.length;
  const rings: number[][][] = [];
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
    const ringPts: number[][] = [];
    for (let s = 0; s < seg; s++) {
      const a = (s / seg) * Math.PI * 2;
      const cx = Math.cos(a) * rad;
      const cz = Math.sin(a) * rad * flat;
      ringPts.push([
        pts[i][0] + nx * cx,
        pts[i][1] + ny * cx,
        (pts[i][2] || 0) + cz,
      ]);
    }
    rings.push(ringPts);
  }
  return loft(rings, { loop });
}

export function bladeStrip(
  profiles: number[][][],
  twist = 0,
): THREE.BufferGeometry {
  const sides = profiles[0].length;
  const rows = profiles.length;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];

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
      const i2 = base + 1 + ((s + 1) % sides);
      if (r === 0) idx.push(base, i2, i1);
      else idx.push(base, i1, i2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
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

export function canvasTex(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  { srgb = true, repeat = false } = {},
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

export function makeQuadGeo(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3),
  );
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

export function makeInstAttr(
  geo: THREE.BufferGeometry,
  name: string,
  arr: Float32Array,
  itemSize: number,
): THREE.InstancedBufferAttribute {
  const attr = new THREE.InstancedBufferAttribute(arr, itemSize).setUsage(
    THREE.DynamicDrawUsage,
  );
  geo.setAttribute(name, attr);
  return attr;
}
