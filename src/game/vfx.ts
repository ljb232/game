import * as THREE from 'three';
import { FLOOR_Y, GLSL_NOISE, makeInstAttr, makeQuadGeo } from './geometry';
import { clamp, easeOutBack, lerp, noise1D, rand, smoothstep } from './math';
import type { Stage } from './stage';

export class FlintSparks {
  n: number;
  i = 0;
  pos: Float32Array;
  vel: Float32Array;
  dat: Float32Array;
  life: Float32Array;
  max: Float32Array;
  g: Float32Array;
  drag: Float32Array;
  a: THREE.InstancedBufferAttribute[];
  u: { uRes: { value: THREE.Vector2 }; uStretch: { value: number } };
  m: THREE.Mesh;

  constructor(scene: THREE.Scene, count = 420) {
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
      makeInstAttr(geo, 'iPos', this.pos, 3),
      makeInstAttr(geo, 'iVel', this.vel, 3),
      makeInstAttr(geo, 'iDat', this.dat, 4),
    ];
    this.u = {
      uRes: { value: new THREE.Vector2(1, 1) },
      uStretch: { value: 0.026 },
    };

    const mat = new THREE.ShaderMaterial({
      uniforms: this.u,
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      toneMapped: false,
      vertexShader: `attribute vec3 iPos,iVel;attribute vec4 iDat;uniform vec2 uRes;uniform float uStretch;varying vec2 v;varying float h;varying float r;
        void main(){v=position.xy;h=iDat.x;mat4 pv=projectionMatrix*viewMatrix;vec4 a=pv*vec4(iPos,1.),b=pv*vec4(iPos-iVel*uStretch,1.);
        vec2 sa=a.xy/a.w*uRes,sb=b.xy/b.w*uRes,d=sa-sb;float L=length(d);d=L>.001?d/L:vec2(0.,1.);vec2 n=vec2(-d.y,d.x);float w=iDat.y*projectionMatrix[1][1]*uRes.y/a.w;r=w/(L+2.*w);
        vec2 p=mix(sb-d*w,sa+d*w,position.y)+n*position.x*w;gl_Position=iDat.x>0.?vec4(p/uRes*a.w,a.z,a.w):vec4(2.,2.,2.,1.);}`,
      fragmentShader: `varying vec2 v;varying float h;varying float r;void main(){float y=v.y;float cap=smoothstep(0.,r*1.2+.02,1.-y);float tail=pow(y,1.5);float x=abs(v.x);float core=exp(-x*x*9.),halo=exp(-x*x*2.4)*.35;
        vec3 hot=mix(vec3(1.,.16,.02),vec3(1.,.62,.16),smoothstep(.0,.45,h));hot=mix(hot,vec3(1.,.95,.78),smoothstep(.45,.95,h));
        float a=(core+halo)*tail*cap*smoothstep(0.,.22,h);gl_FragColor=vec4(hot*a*1.6,min(1.,a*1.1));}`,
    });
    this.m = new THREE.Mesh(geo, mat);
    this.m.frustumCulled = false;
    this.m.renderOrder = 20;
    scene.add(this.m);
  }

  emit(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life = 0.4,
    size = 0.016,
    grav = 9,
    drag = 1.4,
  ): void {
    const f = (this.i = (this.i + 1) % this.n);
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

  burst(
    origin: THREE.Vector3,
    count: number,
    speed: number,
    {
      dir = null,
      cone = 1,
      life = 0.4,
      size = 0.016,
      grav = 9,
      drag = 1.4,
    }: {
      dir?: number[] | null;
      cone?: number;
      life?: number;
      size?: number;
      grav?: number;
      drag?: number;
    } = {},
  ): void {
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
        drag,
      );
    }
  }

  step(dt: number): void {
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
}

interface SmokePuff {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  l: number;
  m: number;
  s0: number;
  s1: number;
  a: number;
  seed: number;
}

export class Smoke {
  n: number;
  i = 0;
  p: SmokePuff[];
  pos: Float32Array;
  dat: Float32Array;
  col: Float32Array;
  a: THREE.InstancedBufferAttribute[];
  u: { uL: { value: number } };
  m: THREE.Mesh;
  c = new THREE.Color();

  constructor(scene: THREE.Scene, count = 90) {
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
      seed: 0,
    }));
    this.pos = new Float32Array(count * 3);
    this.dat = new Float32Array(count * 4);
    this.col = new Float32Array(count * 3);
    const geo = makeQuadGeo();
    this.a = [
      makeInstAttr(geo, 'iPos', this.pos, 3),
      makeInstAttr(geo, 'iDat', this.dat, 4),
      makeInstAttr(geo, 'iCol', this.col, 3),
    ];
    this.u = { uL: { value: 1 } };

    const mat = new THREE.ShaderMaterial({
      uniforms: this.u,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      vertexShader:
        'attribute vec3 iPos,iCol;attribute vec4 iDat;varying vec2 v;varying vec4 d;varying vec3 c;void main(){v=vec2(position.x,position.y*2.-1.);d=iDat;c=iCol;vec4 m=viewMatrix*vec4(iPos,1.);m.xy+=v*iDat.y;gl_Position=iDat.x>0.?projectionMatrix*m:vec4(2.,2.,2.,1.);}',
      fragmentShader: `varying vec2 v;varying vec4 d;varying vec3 c;uniform float uL;${GLSL_NOISE}void main(){float n=fbm(vec3(v*1.6+d.w,d.w*3.+(1.-d.x)*1.2));float r=length(v);float a=smoothstep(1.,.15,r+(n-.5)*1.1)*smoothstep(1.,.6,r)*d.z;float l=.72+.4*(v.y*.5-v.x*.3+n-.4);gl_FragColor=vec4(c*l*uL,a);
      #include <colorspace_fragment>
      }`,
    });
    this.m = new THREE.Mesh(geo, mat);
    this.m.frustumCulled = false;
    this.m.renderOrder = 15;
    scene.add(this.m);
  }

  emit(
    x: number,
    y: number,
    z: number,
    {
      vx = 0,
      vy = 0.8,
      life = 1,
      s0 = 0.06,
      s1 = 0.4,
      a = 0.4,
      col = '#e8efe9',
    } = {},
  ): void {
    const f = (this.i = (this.i + 1) % this.n);
    this.p[f] = { x, y, z, vx, vy, l: life, m: life, s0, s1, a, seed: rand(50) };
    this.c.set(col);
    this.c.toArray(this.col, f * 3);
  }

  step(dt: number): void {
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
      this.dat[o] = Math.max(0.001, p.l / p.m);
      this.dat[o + 1] = lerp(p.s0, p.s1, Math.sqrt(t));
      this.dat[o + 2] = p.a * smoothstep(0, 0.12, t) * (1 - t) ** 1.2;
      this.dat[o + 3] = p.seed;
    }
    for (const attr of this.a) attr.needsUpdate = true;
  }

  clear(): void {
    for (const p of this.p) p.l = Math.min(p.l, 0.12);
  }
}

export class FuseSpark {
  halo: THREE.Mesh;
  core: THREE.Mesh;
  star: THREE.Mesh;
  on = false;
  k = 0;
  pop = 0;
  t = 0;
  p = new THREE.Vector3();
  acc = 0;
  power = 1;

  constructor(scene: THREE.Scene) {
    const mk = (frag: string, order: number) => {
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(2, 2),
        new THREE.ShaderMaterial({
          uniforms: { uT: { value: 0 }, uK: { value: 0 }, uR: { value: 0 } },
          transparent: true,
          depthWrite: false,
          depthTest: order > 25,
          blending: THREE.AdditiveBlending,
          toneMapped: false,
          vertexShader:
            'varying vec2 v;uniform float uR;void main(){v=uv*2.-1.;float s=length(modelMatrix[0].xyz);vec4 m=viewMatrix*vec4(modelMatrix[3].xyz,1.);float c=cos(uR),n=sin(uR);m.xy+=mat2(c,n,-n,c)*position.xy*s;m.z+=.3;gl_Position=projectionMatrix*m;}',
          fragmentShader: `varying vec2 v;uniform float uT,uK;${GLSL_NOISE}${frag}`,
        }),
      );
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      scene.add(mesh);
      return mesh;
    };

    this.halo = mk(
      'void main(){float r=length(v);float a=exp(-r*r*7.)*.5+exp(-r*r*26.)*.5;a*=smoothstep(1.,.6,r);gl_FragColor=vec4(vec3(1.,.42,.1)*a*uK,1.);}',
      18,
    );
    this.core = mk(
      'void main(){float r=length(v);float n=fbm(vec3(v*3.,uT*9.));float a=smoothstep(.62,.12,r+(n-.5)*.55);vec3 c=mix(vec3(1.,.45,.08),vec3(1.,.97,.86),smoothstep(.15,.75,a));gl_FragColor=vec4(c*a*1.5*uK,1.);}',
      22,
    );
    this.star = mk(
      'void main(){float a=atan(v.y,v.x),r=length(v);float s=pow(abs(sin(a*3.+vn(vec3(uT*17.,1.,2.))*3.)),14.)+.8*pow(abs(sin(a*5.+1.+uT*7.)),22.);float l=.55+.45*vn(vec3(a*2.6,uT*21.,4.));a=s*smoothstep(l,0.,r)*.85+exp(-r*r*60.);gl_FragColor=vec4(mix(vec3(1.,.55,.16),vec3(1.,.95,.8),smoothstep(.4,.0,r))*a*uK,1.);}',
      23,
    );
  }

  ignite(): void {
    this.on = true;
    this.k = 1;
    this.pop = 1;
  }

  step(
    dt: number,
    stage: Stage,
    sparks: FlintSparks,
    smoke: Smoke,
    dir = 1,
  ): void {
    this.t += dt;
    this.pop = Math.max(0, this.pop - dt * 5.5);
    this.k = this.on ? 1 : Math.max(0, this.k - dt * 7);
    const flicker = 0.86 + 0.14 * noise1D(this.t * 31, 61) + 0.1 * noise1D(this.t * 67, 62);
    const a = this.k * this.power * flicker;
    const pop = this.pop;

    const place = (m: THREE.Mesh, sc: number, k: number) => {
      m.visible = this.k > 0.001;
      m.position.copy(this.p);
      m.scale.setScalar(sc);
      const mat = m.material as THREE.ShaderMaterial;
      mat.uniforms.uT.value = this.t;
      mat.uniforms.uK.value = k;
    };
    place(this.halo, 1.75 + pop * 1.5, a * 0.95);
    place(this.core, 0.3 + pop * 0.3, a);
    place(this.star, 0.62 + pop * 0.75 + 0.1 * noise1D(this.t * 40, 63), a);
    (this.star.material as THREE.ShaderMaterial).uniforms.uR.value =
      Math.floor(this.t * 26) * 1.7;

    stage.fire.position.set(this.p.x + 0.1, this.p.y + 0.05, this.p.z + 0.75);
    stage.fire.intensity = a * (13 + pop * 22);

    if (this.on) {
      for (this.acc += dt * 230; this.acc > 1; ) {
        this.acc--;
        const ang = rand(-1, 1) * 1.35 + (Math.PI / 2) * dir;
        const spd = rand(1.4, 6.4);
        sparks.emit(
          this.p.x + rand(-0.05, 0.05),
          this.p.y,
          this.p.z + 0.1,
          Math.cos(ang) * spd,
          Math.sin(ang) * spd,
          rand(-1, 2.4),
          rand(0.12, 0.5),
          rand(0.009, 0.021),
          10,
          2.2,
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
          col: '#c9b9a6',
        });
      }
    }
  }
}

export class LighterFlame {
  u: { uT: { value: number }; uK: { value: number }; uLean: { value: number } };
  m: THREE.Mesh;
  t = 0;
  lean = 0;

  constructor(scene: THREE.Scene) {
    this.u = {
      uT: { value: 0 },
      uK: { value: 0 },
      uLean: { value: 0 },
    };
    const geo = new THREE.PlaneGeometry(2.6, 1.5);
    geo.translate(0, 0.6, 0);
    this.m = new THREE.Mesh(
      geo,
      new THREE.ShaderMaterial({
        uniforms: this.u,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        vertexShader:
          'varying vec2 v;void main(){v=vec2(position.x,position.y);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader: `varying vec2 v;uniform float uT,uK,uLean;${GLSL_NOISE}
        float body(vec2 p,float w,float h){float y=clamp(p.y/h,0.,1.);float r=w*pow(sin(3.1416*pow(y,.56)),.92)*(1.-y*.34);return r-abs(p.x)-step(1.,p.y/h)-step(p.y,-.0);}
        void main(){vec2 p=v;p.y+=.05;float y=max(p.y,0.);p.x-=uLean*y*y*1.5;p.x+=(vn(vec3(y*3.6-uT*7.5,uT*1.6,1.))-.5)*.2*smoothstep(.06,.7,y);float h=.88*uK*(.93+.1*vn(vec3(uT*9.,3.,2.)));
        float o=smoothstep(-.012,.035,body(p,.155*mix(.6,1.,uK),h)),i=smoothstep(-.02,.05,body(p-vec2(0.,.05),.095,h*.62));float q=y/max(h,.01);
        vec3 c=mix(vec3(1.,.72,.16),vec3(1.,.33,.05),smoothstep(.35,1.,q));c=mix(c,vec3(1.,.96,.74),i);c=mix(vec3(.12,.36,1.),c,smoothstep(.02,.24,q+.3*i));float a=o*mix(.62,.97,smoothstep(0.,.25,q));
        float gl=exp(-pow(length((p-vec2(0.,h*.42))*vec2(1.5,1.)),2.)*7.)*.3*uK;gl_FragColor=vec4(c*a*1.08+vec3(1.,.5,.15)*gl,a*.96);}`,
      }),
    );
    this.m.renderOrder = 17;
    this.m.frustumCulled = false;
    scene.add(this.m);
  }

  step(dt: number, k: number, pos: THREE.Vector3, vel: THREE.Vector3): void {
    this.t += dt;
    this.lean = lerp(this.lean, clamp(-vel.x * 0.28, -1.1, 1.1), 1 - Math.exp(-11 * dt));
    this.m.visible = k > 0.02;
    this.m.position.copy(pos);
    this.m.position.z += 0.02;
    this.u.uT.value = this.t;
    this.u.uK.value = clamp(k, 0, 1.25);
    this.u.uLean.value = this.lean;
  }
}

interface BlastPuff {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  s: number;
  d: number;
  cool: number;
  end: number;
  r: number;
  w: number;
  tone: number;
}

export class Blast {
  n: number;
  pos: Float32Array;
  dat: Float32Array;
  a: THREE.InstancedBufferAttribute[];
  u: { uL: { value: number } };
  m: THREE.Mesh;
  ringM: THREE.Mesh;
  p: BlastPuff[] = [];
  on = false;
  t = 0;
  c: [number, number] = [0, 0];

  constructor(scene: THREE.Scene, count = 46) {
    this.n = count;
    const base = new THREE.SphereGeometry(1, 14, 14);
    const pa = base.attributes.position;
    const bumps: THREE.Vector3[] = [];
    for (let i = 0; i < 26; i++) {
      const y = 1 - ((i + 0.5) / 26) * 2;
      const phi = i * 2.39996;
      const r = Math.sqrt(1 - y * y);
      bumps.push(
        new THREE.Vector3(Math.cos(phi) * r, y, Math.sin(phi) * r)
          .addScaledVector(new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)), 0.2)
          .normalize(),
      );
    }
    const disp = (d: THREE.Vector3) => {
      let m = 0;
      for (const b of bumps) {
        const d2 = d.distanceToSquared(b);
        m = Math.max(m, Math.sqrt(Math.max(0, 1 - d2 * 3.4)) * 0.3);
      }
      return 0.76 + m;
    };
    const na = new Float32Array(pa.count * 3);
    const dir = new THREE.Vector3();
    const o = new THREE.Vector3();
    const t1 = new THREE.Vector3();
    const t2 = new THREE.Vector3();
    const p1 = new THREE.Vector3();
    const p2 = new THREE.Vector3();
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
    base.setAttribute('normal', new THREE.BufferAttribute(na, 3));

    const inst = new THREE.InstancedBufferGeometry();
    inst.setAttribute('position', pa);
    inst.setAttribute('normal', base.attributes.normal);
    if (base.index) inst.setIndex(base.index);
    this.pos = new Float32Array(count * 4);
    this.dat = new Float32Array(count * 4);
    this.a = [
      makeInstAttr(inst, 'iPos', this.pos, 4),
      makeInstAttr(inst, 'iDat', this.dat, 4),
    ];
    this.u = { uL: { value: 1 } };

    this.m = new THREE.Mesh(
      inst,
      new THREE.ShaderMaterial({
        uniforms: this.u,
        toneMapped: false,
        vertexShader:
          'attribute vec4 iPos,iDat;varying vec3 nn,o;varying vec4 d;varying vec3 w;void main(){d=iDat;float a=iDat.w,c=cos(a),s=sin(a);mat3 r=mat3(c,s,0.,-s,c,0.,0.,0.,1.)*mat3(1.,0.,0.,0.,c,s,0.,-s,c);o=position+iDat.w*3.;nn=r*normal;vec3 p=r*position*iPos.w+iPos.xyz;w=p;gl_Position=iPos.w>.001?projectionMatrix*viewMatrix*vec4(p,1.):vec4(2.,2.,2.,1.);}',
        fragmentShader: `varying vec3 nn,o;varying vec4 d;varying vec3 w;uniform float uL;${GLSL_NOISE}void main(){float n=fbm(o*2.6);if(n<d.y)discard;vec3 N=normalize(nn);float l=dot(N,normalize(vec3(-.5,.75,.6)))*.5+.5;float f=max(0.,N.z);
        vec3 sm=mix(vec3(.13,.10,.13),mix(vec3(.62,.55,.52),vec3(.93,.87,.8),d.z),smoothstep(.12,.98,l));float h=clamp(d.x*1.5-.35+(n-.5)*1.1+f*.3*d.x,0.,1.);vec3 fi=mix(vec3(.86,.12,.03),vec3(1.,.5,.06),smoothstep(.05,.45,h));fi=mix(fi,vec3(1.,.86,.36),smoothstep(.45,.85,h));fi=mix(fi,vec3(1.,.97,.82),smoothstep(.85,1.,h*f+.08));
        vec3 c=mix(sm*uL,fi*(.82+.25*l),smoothstep(.04,.2,h));c=mix(c,vec3(1.,.45,.1),smoothstep(.05,.0,n-d.y)*step(.01,d.y)*step(.12,d.x));gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
        }`,
      }),
    );
    this.m.frustumCulled = false;
    this.m.visible = false;
    scene.add(this.m);

    this.ringM = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        uniforms: { uP: { value: 1 } },
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        vertexShader:
          'varying vec2 v;void main(){v=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader: `varying vec2 v;uniform float uP;${GLSL_NOISE}float star(vec2 p,float n,float s,float dep){float a=atan(p.y,p.x)/6.2832+.5,k=a*n,i=floor(k),f=abs(fract(k)-.5)*2.;float L=.66+.34*h31(vec3(i,s,3.));return L*(1.-dep*pow(f,.62))-length(p);}
        void main(){float w=fwidth(v.x)*1.5;float A=star(v,17.,1.,.5),B=star(v*1.32,17.,1.,.5),C=star(v*1.95,17.,1.,.45);vec3 c=vec3(1.,.27,.08);c=mix(c,vec3(1.,.76,.13),smoothstep(-w,w,B));c=mix(c,vec3(1.,.96,.82),smoothstep(-w,w,C));float hole=smoothstep(0.,.02,length(v)-uP*uP*1.05);gl_FragColor=vec4(c,smoothstep(-w,w,A)*hole);
        #include <colorspace_fragment>
        }`,
      }),
    );
    this.ringM.renderOrder = 14;
    this.ringM.visible = false;
    scene.add(this.ringM);
  }

  fire(x: number, y: number, z = 0): void {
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
        tone: Math.random(),
      });
    }
  }

  step(dt: number): void {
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
    (this.ringM.material as THREE.ShaderMaterial).uniforms.uP.value = clamp((r - 0.4) / 0.6);
    if (!alive) {
      this.on = false;
      this.m.visible = false;
    }
  }

  stop(): void {
    this.on = false;
    this.m.visible = false;
    this.ringM.visible = false;
  }
}

interface Bit {
  x?: number;
  y?: number;
  z?: number;
  vx?: number;
  vy?: number;
  vz?: number;
  s?: number;
  l: number;
  m?: number;
  g?: number;
  a?: number;
  b?: number;
  w?: number;
  u?: number;
  q?: number;
  z0?: number;
}

export class Bits {
  n: number;
  m: THREE.InstancedMesh;
  p: Bit[] = [];
  i = 0;
  o = new THREE.Object3D();
  c = new THREE.Color();

  constructor(scene: THREE.Scene, count = 70) {
    this.n = count;
    this.m = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.5, 1.6, 3, 7),
      new THREE.MeshStandardMaterial({ roughness: 0.8 }),
      count,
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

  emit(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    s: number,
    col: string,
    life = 1.2,
    grav = 14,
  ): void {
    const f = (this.i = (this.i + 1) % this.n);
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
      q: rand(0.5, 1.3),
    };
    this.m.setColorAt(f, this.c.set(col));
    if (this.m.instanceColor) this.m.instanceColor.needsUpdate = true;
  }

  step(dt: number): void {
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
      this.o.scale.set(r, r * (p.q ?? 1), r);
      this.o.updateMatrix();
      this.m.setMatrixAt(i, this.o.matrix);
    });
    this.m.instanceMatrix.needsUpdate = true;
  }
}

const CONFETTI_COLORS = [
  '#ff4f3a',
  '#ffc21f',
  '#fff4dc',
  '#3f7bff',
  '#ff5fa2',
  '#8a4dff',
  '#39d98a',
];

const BALLISTIC_GLSL = `uniform float uT,uGo;const float G=7.5;vec3 fly(vec3 p,vec3 v,float k,float t){float e=(1.-exp(-k*t))/k;return p+vec3(v.x*e,v.y*e-G/k*(t-e),v.z*e);}`;

export class Confetti {
  n: number;
  m: number;
  u: { uT: { value: number }; uGo: { value: number }; uFloor: { value: number } };
  on = false;
  t = 0;
  fade = 0;
  end = 0;
  c = new THREE.Color();
  A: Record<string, THREE.InstancedBufferAttribute>;
  B: Record<string, THREE.InstancedBufferAttribute>;
  a: THREE.Mesh;
  b: THREE.Mesh;

  constructor(scene: THREE.Scene, count = 300, ribbons = 14) {
    this.n = count;
    this.m = ribbons;
    this.u = {
      uT: { value: 0 },
      uGo: { value: 0 },
      uFloor: { value: FLOOR_Y + 0.03 },
    };

    const g1 = new THREE.InstancedBufferGeometry();
    g1.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3),
    );
    g1.setIndex([0, 1, 2, 0, 2, 3]);
    this.A = {
      aPos: makeInstAttr(g1, 'aPos', new Float32Array(count * 4), 4),
      aVel: makeInstAttr(g1, 'aVel', new Float32Array(count * 4), 4),
      aSpin: makeInstAttr(g1, 'aSpin', new Float32Array(count * 4), 4),
      aCol: makeInstAttr(g1, 'aCol', new Float32Array(count * 3), 3),
      aSize: makeInstAttr(g1, 'aSize', new Float32Array(count * 3), 3),
    };
    this.a = new THREE.Mesh(
      g1,
      new THREE.ShaderMaterial({
        uniforms: this.u,
        side: THREE.DoubleSide,
        transparent: true,
        toneMapped: false,
        vertexShader: `attribute vec4 aPos,aVel,aSpin;attribute vec3 aCol,aSize;varying vec3 vC;varying vec3 vN;varying float vA;${BALLISTIC_GLSL}uniform float uFloor;
        mat3 rot(vec3 a,float t){float c=cos(t),s=sin(t);vec3 k=a*(1.-c);return mat3(k.x*a+vec3(c,a.z*s,-a.y*s),k.y*a+vec3(-a.z*s,c,a.x*s),k.z*a+vec3(a.y*s,-a.x*s,c));}
        void main(){float t=uT-aPos.w;vec3 p=fly(aPos.xyz,aVel.xyz,aVel.w,max(t,0.));p.x+=sin(t*3.1+aSpin.w)*.16*smoothstep(.4,1.4,t);float down=step(p.y,uFloor+.05);p.y=max(p.y,uFloor+.02+aSize.z*.02);
        mat3 r=rot(normalize(aSpin.xyz),aSpin.w+t*(5.+abs(aSpin.x)*9.)*(1.-.7*smoothstep(.8,2.4,t)));vec3 q=position*vec3(aSize.xy,1.);q.z+=.25*aSize.x*position.x*position.x;q=mix(r*q,vec3(q.x,q.z,q.y),down*.85);
        vN=normalize(mix(r*vec3(-.5*position.x,0.,1.),vec3(0.,1.,0.),down*.85));vC=aCol;vA=uGo*smoothstep(0.,.05,t)*(1.-smoothstep(aSize.z+1.5,aSize.z+2.1,t));gl_Position=t>0.&&vA>.01?projectionMatrix*viewMatrix*vec4(p+q,1.):vec4(2.,2.,2.,1.);}`,
        fragmentShader: `varying vec3 vC,vN;varying float vA;void main(){vec3 N=normalize(vN);if(!gl_FrontFacing)N=-N;float d=abs(dot(N,normalize(vec3(-.4,.7,.6))));float s=pow(abs(dot(N,normalize(vec3(-.2,.45,.87)))),22.);gl_FragColor=vec4(vC*(.52+.62*d)+vec3(1.,.98,.9)*s*.75,vA);
        #include <colorspace_fragment>
        }`,
      }),
    );
    this.a.frustumCulled = false;
    this.a.renderOrder = 30;
    this.a.visible = false;
    scene.add(this.a);

    const segs = 34;
    const g2 = new THREE.InstancedBufferGeometry();
    const pos: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= segs; i++) {
      for (const s of [-1, 1]) pos.push(i / segs, s, 0);
    }
    for (let i = 0; i < segs; i++) {
      const o = i * 2;
      idx.push(o, o + 1, o + 2, o + 2, o + 1, o + 3);
    }
    g2.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g2.setIndex(idx);
    this.B = {
      aPos: makeInstAttr(g2, 'aPos', new Float32Array(ribbons * 4), 4),
      aVel: makeInstAttr(g2, 'aVel', new Float32Array(ribbons * 4), 4),
      aCol: makeInstAttr(g2, 'aCol', new Float32Array(ribbons * 3), 3),
      aCurl: makeInstAttr(g2, 'aCurl', new Float32Array(ribbons * 4), 4),
    };
    this.b = new THREE.Mesh(
      g2,
      new THREE.ShaderMaterial({
        uniforms: this.u,
        side: THREE.DoubleSide,
        transparent: true,
        toneMapped: false,
        vertexShader: `attribute vec4 aPos,aVel,aCurl;attribute vec3 aCol;varying vec3 vC;varying float vA,vL;${BALLISTIC_GLSL}
        void main(){float s=position.x,t=uT-aPos.w,q=max(t-s*aCurl.w,0.);vec3 p=fly(aPos.xyz,aVel.xyz,aVel.w,q);float a=s*aCurl.y*6.2832+aCurl.z+t*3.,grow=smoothstep(.0,.5,t)*(.35+.65*s);p.x+=cos(a)*aCurl.x*grow;p.y+=sin(a)*aCurl.x*.45*grow;p.z+=sin(a)*aCurl.x*grow;
        vL=.62+.38*cos(a);vC=aCol;vA=uGo*(1.-smoothstep(2.,2.6,t));vec4 e=projectionMatrix*viewMatrix*vec4(p,1.);e.y+=position.y*.052*projectionMatrix[1][1]*(1.-.5*s);gl_Position=t>0.&&vA>.01?e:vec4(2.,2.,2.,1.);}`,
        fragmentShader: `varying vec3 vC;varying float vA,vL;void main(){gl_FragColor=vec4(vC*vL*1.12,vA);
        #include <colorspace_fragment>
        }`,
      }),
    );
    this.b.frustumCulled = false;
    this.b.renderOrder = 31;
    this.b.visible = false;
    scene.add(this.b);
  }

  fire(hw: number, { k = 1, calm = false } = {}): void {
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
      bp.setXYZW(i, side * (hw + 0.1), -4.1, rand(-0.8, 1.8), i < ribCount ? (i % waves) * 0.42 + rand(0.12) : 1e6);
      bv.setXYZW(i, -side * Math.cos(ang) * spd * 0.6, Math.sin(ang) * spd, rand(-0.6, 0.6), rand(2.1, 2.7));
      this.c.set(CONFETTI_COLORS[(i * 3 + 1) % CONFETTI_COLORS.length]);
      bc.setXYZ(i, this.c.r, this.c.g, this.c.b);
      aCurl.setXYZW(i, rand(0.12, 0.24), rand(2.4, 4), rand(6.28), rand(0.24, 0.4));
    }

    for (const grp of [this.A, this.B]) {
      for (const attr of Object.values(grp)) attr.needsUpdate = true;
    }
  }

  clear(): void {
    if (this.on && !this.fade) this.fade = 1;
  }

  step(dt: number): void {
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
}
