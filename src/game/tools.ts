import * as THREE from 'three';
import {
  bladeStrip,
  canvasTex,
  CUT_Y,
  DUO,
  loft,
  makeMesh,
  registerSoot,
  roundedBox,
  superellipseRing,
  TRIO,
  tubeAlong,
  v3,
} from './geometry';
import { clamp, DEG, lerp, noise1D, rand, smoothstep, Spring } from './math';

export class Scissors {
  g: THREE.Group;
  tilt: THREE.Group;
  up: THREE.Group;
  lo: THREE.Group;
  screw: THREE.Group;
  th = new Spring(34 * DEG, 190, 0.62);
  x = new Spring(0, 130, 0.7);
  y = new Spring(0, 130, 0.7);
  z = new Spring(0, 160, 0.8);
  ro = new Spring(0, 120, 0.6);
  hx = new Spring(-0.58, 200, 0.9);
  hy = new Spring(CUT_Y, 200, 0.9);
  hz = new Spring(0, 200, 0.9);
  hr = new Spring(0, 200, 0.9);
  flip = new Spring(-1, 200, 0.95);
  size = new Spring(0.95, 120, 1);
  tense = 0;
  t = 0;
  shut = false;
  shutT = 0;
  from = 0;
  side: number | string = 0;
  tri = false;

  constructor(scene: THREE.Scene) {
    const brush = canvasTex(
      256,
      64,
      (ctx, w, h) => {
        ctx.fillStyle = '#808080';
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
      { srgb: false, repeat: true },
    );
    brush.repeat.set(5, 1);

    const steel = registerSoot(
      new THREE.MeshPhysicalMaterial({
        color: '#f1f6f6',
        metalness: 1,
        roughness: 0.27,
        bumpMap: brush,
        bumpScale: 0.07,
      }),
    );
    const edge = registerSoot(
      new THREE.MeshPhysicalMaterial({
        color: '#ffffff',
        metalness: 1,
        roughness: 0.1,
      }),
    );
    const grip = registerSoot(
      new THREE.MeshPhysicalMaterial({
        color: '#f5361d',
        roughness: 0.32,
        clearcoat: 1,
        clearcoatRoughness: 0.12,
      }),
    );
    const brass = registerSoot(
      new THREE.MeshPhysicalMaterial({
        color: '#f0b64a',
        metalness: 1,
        roughness: 0.24,
      }),
    );
    const slot = new THREE.MeshStandardMaterial({ color: '#2b2018', roughness: 0.7 });

    const makeHalf = (lower: boolean) => {
      const grp = new THREE.Group();
      const thick = 0.085;
      const len = 1.86;
      const segs = 40;
      const bodyProfiles: number[][][] = [];
      const edgeProfiles: number[][][] = [];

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
          [x, y0 + h, 0.002],
          [x, y0 + bevel, 0.002],
        ]);
        edgeProfiles.push([
          [x, y0, 0.004],
          [x, y0 + bevel, z],
          [x, y0 + bevel, 0.002],
        ]);
      }
      grp.add(makeMesh(bladeStrip(bodyProfiles, 0.42), steel));
      grp.add(makeMesh(bladeStrip(edgeProfiles), edge));

      const fuller: number[][] = [];
      for (let i = 0; i <= 20; i++) {
        const k = i / 20;
        const x = lerp(0.32, 1.3, k);
        fuller.push([x, 0.155 - k * 0.03, thick * lerp(1, 0.5, x / len) - 0.004]);
      }
      grp.add(
        makeMesh(
          tubeAlong(
            fuller,
            fuller.map((_, i) => 0.014 * Math.sin((i / 20) * Math.PI) + 0.001),
            { seg: 8, flat: 0.5 },
          ),
          steel,
          null,
          false,
        ),
      );

      const cx = -1.27;
      const cy = lower ? -0.42 : -0.385;
      const rx = lower ? 0.47 : 0.4;
      const ry = lower ? 0.315 : 0.285;
      const rot = 0.2;
      const loopPt = (a: number, s = 1): [number, number, number] => {
        const px = Math.cos(a) * rx * s;
        const py = Math.sin(a) * ry * s;
        return [
          cx + px * Math.cos(rot) - py * Math.sin(rot),
          cy + px * Math.sin(rot) + py * Math.cos(rot),
          0.03,
        ];
      };

      const start = loopPt(0.42);
      const curve = new THREE.CatmullRomCurve3(
        [
          v3(-0.02, 0.045, 0.035),
          v3(-0.3, 0.045, 0.035),
          v3(-0.55, -0.03, 0.032),
          v3(start[0] + 0.05, start[1], 0.03),
          v3(...loopPt(0.95)),
          v3(...loopPt(1.35)),
        ],
        false,
        'catmullrom',
        0.5,
      );
      const neckPts: number[][] = [];
      const neckR: number[] = [];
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
            { seg: 22, flat: 0.42 },
          ),
          steel,
        ),
      );
      const gripR = neckR.slice(split);
      for (let i = 0; i < 4; i++) gripR[i] *= [0.86, 1.1, 1.16, 1.08][i];
      grp.add(makeMesh(tubeAlong(neckPts.slice(split), gripR, { seg: 24, flat: 0.78 }), grip));

      const loopPts: number[][] = [];
      for (let i = 0; i < 72; i++) loopPts.push(loopPt((i / 72) * Math.PI * 2));
      grp.add(
        makeMesh(
          tubeAlong(
            loopPts,
            loopPts.map((_, i) => 0.093 + 0.014 * Math.cos((i / 72) * Math.PI * 2 + 2.6)),
            { seg: 24, loop: true, flat: 0.92 },
          ),
          grip,
        ),
      );
      return grp;
    };

    this.g = new THREE.Group();
    this.tilt = new THREE.Group();
    this.tilt.rotation.x = -38 * DEG;
    this.g.add(this.tilt);
    this.g.scale.setScalar(0.95);
    scene.add(this.g);

    this.up = makeHalf(false);
    this.lo = new THREE.Group();
    const loHalf = makeHalf(true);
    loHalf.rotation.x = Math.PI;
    this.lo.add(loHalf);
    this.tilt.add(this.up, this.lo);

    const screw = (this.screw = new THREE.Group());
    const capRing = (y: number, r: number) => superellipseRing(y, r * 2, r * 2, 2, 36);
    const screwGeo = loft([
      capRing(0, 0.135),
      capRing(0.03, 0.135),
      capRing(0.05, 0.125),
      capRing(0.062, 0.1),
      capRing(0.066, 0.05),
    ]);
    screwGeo.rotateX(Math.PI / 2);
    screw.add(makeMesh(screwGeo, brass, [0, 0, 0.08]));
    const slotMesh = makeMesh(new THREE.BoxGeometry(0.2, 0.026, 0.02), slot, [0, 0, 0.142], false);
    slotMesh.rotation.z = 0.5;
    screw.add(slotMesh);
    this.up.add(screw);
  }

  get dir(): number {
    return this.flip.x < 0 ? 1 : -1;
  }

  stand(
    side: number | string,
    k = 1500,
    z = 0.86,
    trio = false,
    dx = 0,
    dz = 0,
  ): void {
    const prev = this.side;
    this.side = side;
    const set = (x: number, y: number, zz: number, r: number, s: number) => {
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
        0.68,
      );
      return;
    }
    this.tri = false;
    if (side === 'solo') {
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

  lock(): void {
    for (const sp of [this.hx, this.hy, this.hz, this.hr, this.flip]) {
      sp.k = 26000;
      sp.z = 1;
    }
    for (const sp of [this.x, this.y, this.z, this.ro]) {
      sp.x *= 0.3;
      sp.v = 0;
      sp.t = 0;
    }
  }

  open(deg: number, k = 190, z = 0.62): void {
    this.th.to(deg * DEG, k, z);
  }

  snap(): void {
    this.shut = true;
    this.shutT = 0;
    this.from = this.th.x;
  }

  reopen(): void {
    this.shut = false;
    this.th.x = Math.max(this.th.x, 0);
  }

  step(dt: number, realDt = dt): void {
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
      this.size,
    ]) {
      sp.step(dt);
    }

    let angle: number;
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
      this.hz.x + this.z.x + mid * 1.1,
    );
    this.tilt.rotation.x =
      -38 * DEG * (1 - 0.85 * clamp(this.hr.x / (Math.PI / 2)) * (this.tri ? 0.5 : 1));
    this.g.rotation.set(0, d * mid * 86 * DEG, d * (this.hr.x + this.ro.x + 2.5 * DEG));
    this.g.scale.set(d * s, s, s);
  }

  get closed(): boolean {
    return this.shut && this.shutT >= 0.03;
  }
}

export class Lighter {
  g: THREE.Group;
  fuel: THREE.ShaderMaterial;
  wheel: THREE.Group;
  lid: THREE.Group;
  x = new Spring(1.05, 60, 0.8);
  y = new Spring(3, 60, 0.8);
  zz = new Spring(0.1, 60, 0.8);
  rz = new Spring(30 * DEG, 60, 0.7);
  ry = new Spring(-14 * DEG, 50, 0.7);
  rx = new Spring(6 * DEG, 50, 0.7);
  lidA = new Spring(-112 * DEG, 260, 0.5);
  slosh = new Spring(0, 60, 0.12);
  flame = new Spring(0, 220, 0.75);
  size = new Spring(0.94, 90, 1);
  turn = new Spring(-1, 420, 0.85);
  tw = new THREE.Quaternion();
  up = v3(0, 1, 0);
  spin = 0;
  jit = 0.4;
  t = 0;
  nozzle = v3();
  wheelPos = v3();
  vel = v3();
  side: number | null = null;
  away = false;

  constructor(scene: THREE.Scene, color = '#ffc21f') {
    const bodyMat = registerSoot(
      new THREE.MeshPhysicalMaterial({
        color,
        roughness: 0.3,
        clearcoat: 1,
        clearcoatRoughness: 0.08,
      }),
    );
    const stripeMat = registerSoot(
      new THREE.MeshPhysicalMaterial({
        color: '#fff3d8',
        roughness: 0.35,
        clearcoat: 1,
        clearcoatRoughness: 0.1,
      }),
    );
    const chrome = registerSoot(
      new THREE.MeshPhysicalMaterial({
        color: '#e9eff0',
        metalness: 1,
        roughness: 0.16,
      }),
    );
    const inside = registerSoot(
      new THREE.MeshPhysicalMaterial({
        color: '#aab4b4',
        metalness: 1,
        roughness: 0.38,
        side: THREE.DoubleSide,
      }),
    );
    const wheelMat = registerSoot(
      new THREE.MeshPhysicalMaterial({
        color: '#4a4f55',
        metalness: 1,
        roughness: 0.42,
      }),
    );
    const dark = new THREE.MeshBasicMaterial({ color: '#0d1214' });

    const g = (this.g = new THREE.Group());
    g.scale.setScalar(0.94);
    scene.add(g);

    g.add(makeMesh(roundedBox(-1.62, -0.42, 0.88, 0.5, { r: 0.13, r2: 0.05, n: 4.2, bulge: 0.05 }), bodyMat));
    g.add(
      makeMesh(roundedBox(-1.4, -1.28, 0.932, 0.552, { r: 0.012, n: 4.2 }), stripeMat),
      makeMesh(roundedBox(-1.24, -1.2, 0.936, 0.556, { r: 0.01, n: 4.2 }), stripeMat),
    );
    g.add(makeMesh(roundedBox(-0.435, -0.36, 0.91, 0.53, { r: 0.022, n: 4.2 }), chrome));
    g.add(makeMesh(roundedBox(-1.665, -1.6, 0.66, 0.34, { r: 0.02, n: 4 }), chrome));

    const ringPts: number[][] = [];
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      ringPts.push([Math.cos(a) * 0.205, Math.sin(a) * 0.205, 0]);
    }
    g.add(makeMesh(tubeAlong(ringPts, 0.036, { seg: 14, loop: true }), chrome, [0, -0.8, 0.268]));

    this.fuel = new THREE.ShaderMaterial({
      uniforms: {
        uA: { value: 0 },
        uL: { value: 1 },
        uT: { value: 0 },
        uSoot: { value: 0 },
      },
      vertexShader:
        'varying vec2 p;void main(){p=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec2 p;uniform float uA,uL,uT,uSoot;void main(){float c=cos(uA),s=sin(uA);vec2 q=vec2(c*p.x-s*p.y,s*p.x+c*p.y);float w=.06*sin(q.x*5.+uT*5.)*.5;float l=smoothstep(.03,-.03,q.y-.12-w);
        vec3 air=mix(vec3(.30,.16,.06),vec3(.09,.04,.02),length(p));vec3 liq=mix(vec3(1.,.36,.05),vec3(.62,.12,.02),clamp(-q.y*.7+.2,0.,1.));vec3 col=mix(air,liq,l);col+=smoothstep(.06,.0,abs(q.y-.12-w))*vec3(1.,.7,.3)*.55;
        float gl=smoothstep(.5,.44,length(p-vec2(-.25,.33))*1.35)*smoothstep(-.1,.7,p.y);col+=gl*.4;col*=mix(.55,1.1,smoothstep(1.,.5,length(p)));gl_FragColor=vec4(mix(col*uL,vec3(.02),uSoot*.8),1.);
        #include <colorspace_fragment>
        }`,
    });
    const fuelDisc = new THREE.Mesh(new THREE.CircleGeometry(0.2, 40), this.fuel);
    fuelDisc.position.set(0, -0.8, 0.277);
    g.add(fuelDisc);

    const cx = -0.1;
    g.add(
      makeMesh(roundedBox(-0.38, 0.03, 0.42, 0.32, { r: 0.01, r2: 0.012, n: 4, open: true }), chrome, [cx, 0, 0]),
      makeMesh(roundedBox(-0.36, 0.02, 0.36, 0.26, { r: 0.01, n: 4, open: true }), inside, [cx, 0, 0], false),
    );
    const holeGeo = new THREE.CircleGeometry(0.03, 18);
    const holeRim = new THREE.TorusGeometry(0.032, 0.007, 6, 18);
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < (r === 1 ? 3 : 2); c++) {
        const hx = cx + (c - (r === 1 ? 1 : 0.5)) * 0.115;
        const hy = -0.285 + r * 0.1;
        const hole = new THREE.Mesh(holeGeo, dark);
        hole.position.set(hx, hy, 0.163);
        g.add(hole, makeMesh(holeRim, chrome, [hx, hy, 0.162], false));
      }
    }
    g.add(makeMesh(roundedBox(-0.3, -0.03, 0.1, 0.1, { r: 0.03, n: 2, seg: 18 }), stripeMat, [cx, 0, 0]));

    const teeth = 30;
    const gearRing = (z: number, s: number) => {
      const pts: number[][] = [];
      for (let i = 0; i < teeth * 2; i++) {
        const a = (i / (teeth * 2)) * Math.PI * 2;
        const rad = (i % 2 ? 0.148 : 0.17) * s;
        pts.push([Math.cos(a) * rad, Math.sin(a) * rad, z]);
      }
      return pts;
    };
    const gearGeo = loft([gearRing(-0.1, 0.8), gearRing(-0.085, 1), gearRing(0.085, 1), gearRing(0.1, 0.8)]).toNonIndexed();
    gearGeo.computeVertexNormals();
    this.wheel = new THREE.Group();
    this.wheel.position.set(0.245, -0.2, 0);
    this.wheel.add(makeMesh(gearGeo, wheelMat));
    const hub = roundedBox(-0.13, 0.13, 0.13, 0.13, { r: 0.02, n: 2, seg: 20 });
    hub.rotateX(Math.PI / 2);
    this.wheel.add(makeMesh(hub, chrome));
    this.wheel.add(makeMesh(new THREE.BoxGeometry(0.018, 0.09, 0.012), dark, [0, 0, 0.13], false));
    g.add(this.wheel);

    for (const z of [0.128, -0.128]) {
      g.add(
        makeMesh(roundedBox(-0.38, -0.14, 0.13, 0.03, { r: 0.012, n: 3, seg: 24 }), chrome, [
          0.245,
          0,
          z > 0 ? 0.118 : -0.118,
        ]),
      );
    }

    this.lid = new THREE.Group();
    this.lid.position.set(0.44, -0.36, 0);
    const lidInner = new THREE.Group();
    lidInner.position.set(-0.44, 0.36, 0);
    this.lid.add(lidInner);
    lidInner.add(
      makeMesh(roundedBox(-0.36, 0.13, 0.88, 0.5, { r: 0.012, r2: 0.12, n: 4.2, open: false }), bodyMat),
    );
    const mouth = makeMesh(
      new THREE.ShapeGeometry(
        new THREE.Shape(superellipseRing(0, 0.76, 0.38, 4.2, 48).map((p) => new THREE.Vector2(p[0], -p[2]))),
      ),
      dark,
      [0, -0.3615, 0],
      false,
    );
    mouth.rotation.x = Math.PI / 2;
    lidInner.add(mouth);
    lidInner.add(makeMesh(roundedBox(-0.375, -0.33, 0.9, 0.52, { r: 0.012, n: 4.2 }), chrome));
    g.add(this.lid);

    const hinge = roundedBox(-0.2, 0.2, 0.09, 0.09, { r: 0.02, n: 2, seg: 18 });
    hinge.rotateX(Math.PI / 2);
    g.add(makeMesh(hinge, chrome, [0.455, -0.36, 0]));
  }

  pose(x: number, y: number, deg: number, k = 60, z = 0.8): void {
    this.x.to(x, k, z);
    this.y.to(y, k, z);
    this.rz.to(deg * DEG, k * 0.9, z * 0.9);
  }

  face(dir: number, k = 420): void {
    this.turn.to(dir, k);
  }

  get dir(): number {
    return this.turn.x < 0 ? 1 : -1;
  }

  kick(vx: number, vy: number, vr = 0): void {
    this.x.v += vx * this.dir;
    this.y.v += vy;
    this.rz.v += vr * this.dir;
  }

  setLid(open: boolean, k = 260): void {
    this.lidA.to(open ? -112 * DEG : 0, k, open ? 0.42 : 0.9);
  }

  step(dt: number): void {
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
      this.size,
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
      this.rz.x + noise1D(e * 1.3, 36) * 0.07 * j,
    );
    const rz = g.rotation.z;
    g.quaternion.multiply(
      this.tw.setFromAxisAngle(this.up, d * (1 - Math.min(1, Math.abs(this.turn.x))) * 90 * DEG),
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
}
