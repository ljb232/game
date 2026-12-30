import * as THREE from 'three';
import {
  FLOOR_Y,
  FOV,
  POSTER_BAND,
  VIEW_H,
  VIEW_W,
} from './geometry';
import { clamp, damp, DEG, lerp, noise1D, Spring } from './math';

export interface PosterBand {
  y: number;
  w: number;
  h: number;
  x?: number;
}

export class Stage {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  key!: THREE.DirectionalLight;
  rim!: THREE.DirectionalLight;
  fire!: THREE.PointLight;
  wallMat!: THREE.MeshStandardMaterial;
  contact: THREE.Mesh[] = [];
  isSoftwareGl: boolean;

  dim = 0;
  dimT = 0;
  dimK = 6;
  zoom = new Spring(1, 60, 0.9);
  fx = new Spring(0, 60, 0.9);
  fy = new Spring(0, 60, 0.9);
  roll = new Spring(0, 60, 0.7);
  duo = new Spring(0, 60, 1);
  tri = new Spring(0, 60, 1);
  crowd = new Spring(0, 60, 1);
  fin = new Spring(0, 38, 1);
  band: PosterBand | null = null;
  shake = 0;
  t = 0;
  calm = false;
  aspect = 0.5;
  w = 390;
  h = 844;

  constructor(canvas: HTMLCanvasElement) {
    this.isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return false;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return false;
      }
    })();

    const renderer = (this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    }));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1;
    renderer.shadowMap.enabled = !this.isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(FOV, 0.5, 1, 80);

    this.buildEnv();
    this.buildLights();
    this.buildBackdrop();
  }

  private buildEnv(): void {
    const envScene = new THREE.Scene();
    const box = new THREE.BoxGeometry(1, 1, 1);
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(20, 32, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        vertexShader:
          'varying vec3 p;void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader:
          'varying vec3 p;void main(){float h=p.y*.5+.5;vec3 c=mix(vec3(.035,.13,.13),vec3(.16,.36,.36),smoothstep(.1,.9,h));gl_FragColor=vec4(c,1.);}',
      }),
    );
    envScene.add(dome);

    const addPanel = (
      x: number,
      y: number,
      z: number,
      sx: number,
      sy: number,
      hex: string,
      gain: number,
    ) => {
      const m = new THREE.Mesh(
        box,
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(hex).multiplyScalar(gain),
        }),
      );
      m.position.set(x, y, z);
      m.scale.set(sx, sy, 0.1);
      m.lookAt(0, 0, 0);
      envScene.add(m);
    };

    addPanel(-8, 8, 8, 7, 7, '#fff6e8', 11);
    addPanel(10, 3, 5, 1.6, 12, '#ffe9cf', 9);
    addPanel(-11, -1, 0, 1.2, 10, '#cffaf2', 5);
    addPanel(2, 11, -6, 12, 2.4, '#ffffff', 7);
    addPanel(0, -10, 6, 14, 5, '#2f8f86', 0.9);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(envScene, 0.012).texture;
    pmrem.dispose();
    box.dispose();
  }

  private buildLights(): void {
    const key = (this.key = new THREE.DirectionalLight('#fff1dc', 2.6));
    key.position.set(-5.2, 9, 11);
    key.target.position.set(0, -0.6, 0);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, {
      left: -6,
      right: 6,
      top: 6.5,
      bottom: -6.5,
      near: 2,
      far: 32,
    });
    key.shadow.radius = 4;
    key.shadow.blurSamples = 10;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;

    this.rim = new THREE.DirectionalLight('#bffff4', 1.5);
    this.rim.position.set(5, 5, -7);

    this.fire = new THREE.PointLight('#ff9a3c', 0, 0, 1.7);
    this.scene.add(key, key.target, this.rim, this.fire);
  }

  private buildBackdrop(): void {
    const curve: [number, number][] = [];
    for (let i = 0; i <= 14; i++) {
      curve.push([lerp(14, -4.6 + 2.6, i / 14), FLOOR_Y]);
    }
    for (let i = 1; i <= 18; i++) {
      const a = (i / 18) * (Math.PI / 2);
      curve.push([
        -4.6 + 2.6 - Math.sin(a) * 2.6,
        FLOOR_Y + 2.6 - Math.cos(a) * 2.6,
      ]);
    }
    for (let i = 1; i <= 22; i++) {
      curve.push([-4.6, FLOOR_Y + 2.6 + (i / 22) * 15]);
    }

    const segs = 60;
    const width = 40;
    const pos: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const cCenter = new THREE.Color('#4bc4b8');
    const cMid = new THREE.Color('#1f8a8a');
    const cEdge = new THREE.Color('#0a444e');
    const tmp = new THREE.Color();

    curve.forEach(([z, y]) => {
      for (let s = 0; s <= segs; s++) {
        const x = (s / segs - 0.5) * width;
        pos.push(x, y, z);
        const dist =
          Math.hypot(
            x * 1.05,
            (y - 0.4) * 0.72 + (z > -4.6 + 0.3 ? (z - -4.6) * -0.12 : 0),
          ) / 5.6;
        if (dist < 0.5) tmp.copy(cCenter).lerp(cMid, clamp(dist * 2) ** 1.4);
        else tmp.copy(cMid).lerp(cEdge, clamp((dist - 0.5) * 1.5));
        col.push(tmp.r, tmp.g, tmp.b);
      }
    });

    for (let r = 0; r < curve.length - 1; r++) {
      for (let s = 0; s < segs; s++) {
        const a = r * (segs + 1) + s;
        const b = a + segs + 1;
        idx.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();

    this.wallMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.93,
      metalness: 0,
      envMapIntensity: 0.6,
    });
    const wall = new THREE.Mesh(geo, this.wallMat);
    wall.receiveShadow = true;
    this.scene.add(wall);

    const shadowGeo = new THREE.PlaneGeometry(4.4, 4.4);
    const shadowMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader:
        'varying vec2 v;void main(){v=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:
        'varying vec2 v;void main(){float d=length(v);gl_FragColor=vec4(0.,.07,.08,exp(-d*d*9.)*.85+exp(-d*d*3.2)*.22*(1.-smoothstep(.7,1.,d)));}',
    });
    const c0 = new THREE.Mesh(shadowGeo, shadowMat);
    c0.rotation.x = -Math.PI / 2;
    c0.position.set(0, FLOOR_Y + 0.012, 0);
    const c1 = c0.clone();
    const c2 = c0.clone();
    c1.position.y += 0.002;
    c2.position.y += 0.004;
    c1.visible = c2.visible = false;
    this.contact = [c0, c1, c2];
    this.scene.add(c0, c1, c2);
  }

  resize(w: number, h: number, dpr: number): void {
    this.w = w;
    this.h = h;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : dpr);
    this.renderer.setSize(w, h, false);
    this.aspect = this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  framed(w: number, h: number, band: PosterBand): { vh: number; y: number } {
    const scale = Math.min(band.h / POSTER_BAND.h, band.w / POSTER_BAND.w);
    const vh = h / scale;
    const y = POSTER_BAND.y - (0.5 - band.y / h) * vh;
    return { vh, y };
  }

  step(dt: number, _elapsed?: number): void {
    this.t += dt;
    this.dim = damp(this.dim, this.dimT, this.dimK, dt);
    const d = this.dim;
    this.key.intensity = lerp(2.6, 0.06, d);
    this.rim.intensity = lerp(1.5, 0.6, d);
    this.scene.environmentIntensity = lerp(0.92, 0.065, d);

    const zoom = this.zoom.step(dt);
    const fx = this.fx.step(dt);
    const fy = this.fy.step(dt);
    const roll = this.roll.step(dt);
    this.shake = damp(this.shake, 0, 5.5, dt);
    const shake = this.calm ? 0 : this.shake;
    const st = this.t * 24;
    const duo = this.duo.step(dt);
    const tri = this.tri.step(dt);
    const crowd = this.crowd.step(dt);
    const mixLayout = (arr: readonly [number, number, number]) =>
      lerp(lerp(arr[0], arr[1], duo), arr[2], tri);
    const fin = this.band ? this.fin.step(dt) : this.fin.set(0).x;

    const tilt = 7.5 * DEG;
    let vh =
      Math.max(
        mixLayout(VIEW_H),
        (mixLayout(VIEW_W) + crowd * lerp(0.36, 0.4, tri)) / this.aspect,
      ) / zoom;
    let cy = duo * 0.2;
    let cx = crowd * tri * (this.aspect < 0.7 ? 0.27 : 0.1);

    if (fin > 0 && this.band) {
      const f = this.framed(this.w, this.h, this.band);
      vh = lerp(vh, f.vh, fin);
      cy = lerp(cy, f.y, fin);
      cx = lerp(cx, -(this.band.x || 0) * f.vh * this.aspect, fin);
    }

    const dist = vh / 2 / Math.tan((FOV / 2) * DEG);
    const lookX = fx + cx + noise1D(this.t * 0.35, 1) * 0.05 + noise1D(st, 2) * shake;
    const lookY = fy + cy + noise1D(this.t * 0.31, 3) * 0.04 + noise1D(st, 4) * shake;

    this.camera.position.set(
      lookX + noise1D(this.t * 0.22, 5) * 0.35,
      lookY + Math.sin(tilt) * dist,
      Math.cos(tilt) * dist,
    );
    this.camera.up.set(Math.sin(roll + noise1D(st, 6) * shake * 0.06), 1, 0);
    this.camera.lookAt(lookX, lookY, 0);
  }

  captureBand<T>(
    w: number,
    h: number,
    band: PosterBand,
    draw: (canvas: HTMLCanvasElement) => T,
  ): T {
    const cam = this.camera;
    const saved = {
      a: cam.aspect,
      p: cam.position.clone(),
      q: cam.quaternion.clone(),
      r: this.renderer.getPixelRatio(),
    };
    const f = this.framed(w, h, band);
    const dist = f.vh / 2 / Math.tan((FOV / 2) * DEG);
    const tilt = 7.5 * DEG;
    try {
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(w, h, false);
      cam.aspect = w / h;
      cam.up.set(0, 1, 0);
      cam.position.set(0, f.y + Math.sin(tilt) * dist, Math.cos(tilt) * dist);
      cam.lookAt(0, f.y, 0);
      cam.updateProjectionMatrix();
      this.render();
      return draw(this.renderer.domElement);
    } finally {
      this.renderer.setPixelRatio(saved.r);
      this.renderer.setSize(this.w, this.h, false);
      cam.aspect = saved.a;
      cam.position.copy(saved.p);
      cam.quaternion.copy(saved.q);
      cam.updateProjectionMatrix();
      this.render();
    }
  }

  halfWidth(z = 0): number {
    return Math.tan((FOV / 2) * DEG) * (this.camera.position.z - z) * this.aspect;
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  project(x: number, y: number, z = 0): [number, number] {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    return [(v.x * 0.5 + 0.5) * this.w, (0.5 - v.y * 0.5) * this.h];
  }
}
