import * as THREE from 'three';
import {
  clamp,
  damp,
  DEG,
  FLOOR_Y,
  FOV,
  lerp,
  noise1D,
  POSTER_BAND,
  Spring,
  VIEW_H,
  VIEW_W,
} from './game-core.js';

// Faithful 1:1 port of src/game/stage.ts adapted for Three.js r160
// (emulates scene.environmentIntensity via material.envMapIntensity scaling).
export class StudioStage {
  constructor(renderer, scene, { isSoftwareGl = false } = {}) {
    this.renderer = renderer;
    this.scene = scene;
    this.isSoftwareGl = isSoftwareGl;
    this.camera = new THREE.PerspectiveCamera(FOV, 0.5, 1, 80);

    this.dim = 0;
    this.dimT = 0;
    this.dimK = 6;
    this.zoom = new Spring(1, 60, 0.9);
    this.fx = new Spring(0, 60, 0.9);
    this.fy = new Spring(0, 60, 0.9);
    this.roll = new Spring(0, 60, 0.7);
    this.duo = new Spring(0, 60, 1);
    this.tri = new Spring(0, 60, 1);
    this.crowd = new Spring(0, 60, 1);
    this.fin = new Spring(0, 38, 1);
    this.band = null;
    this.shake = 0;
    this.t = 0;
    this.calm = false;
    this.aspect = 0.5;
    this.w = 390;
    this.h = 844;
    this._envFactor = 0.92;
    this._trackedMats = new WeakMap();
    this._lastEnvApplied = -1;
    this._projVec = new THREE.Vector3();

    this.root = new THREE.Group();
    this.scene.add(this.root);

    this.buildEnv();
    this.buildLights();
    this.buildBackdrop();
  }

  buildEnv() {
    try {
      const envScene = new THREE.Scene();
      const box = new THREE.BoxGeometry(1, 1, 1);
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(20, 24, 12),
        new THREE.ShaderMaterial({
          side: THREE.BackSide,
          vertexShader:
            'varying vec3 p;void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
          fragmentShader:
            'varying vec3 p;void main(){float h=p.y*.5+.5;vec3 c=mix(vec3(.035,.13,.13),vec3(.16,.36,.36),smoothstep(.1,.9,h));gl_FragColor=vec4(c,1.);}',
        }),
      );
      envScene.add(dome);

      const addPanel = (x, y, z, sx, sy, hex, gain) => {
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
      this.envRT = pmrem.fromScene(envScene, 0.012);
      this.scene.environment = this.envRT.texture;
      pmrem.dispose();
      box.dispose();
      dome.geometry.dispose();
      dome.material.dispose();
    } catch {
      // Fallback ambient fill if PMREM is unavailable
      const amb = new THREE.HemisphereLight('#c7faf0', '#0a444e', 1.1);
      this.root.add(amb);
    }
  }

  buildLights() {
    const key = (this.key = new THREE.DirectionalLight('#fff1dc', 2.6));
    key.position.set(-5.2, 9, 11);
    key.target.position.set(0, -0.6, 0);
    key.castShadow = !this.isSoftwareGl;
    key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, {
      left: -6,
      right: 6,
      top: 6.5,
      bottom: -6.5,
      near: 2,
      far: 32,
    });
    key.shadow.radius = 3;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;

    this.rim = new THREE.DirectionalLight('#bffff4', 1.5);
    this.rim.position.set(5, 5, -7);

    this.fire = new THREE.PointLight('#ff9a3c', 0, 0, 1.7);
    this.root.add(key, key.target, this.rim, this.fire);
  }

  buildBackdrop() {
    const curve = [];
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

    const segs = 48;
    const width = 40;
    const pos = [];
    const col = [];
    const idx = [];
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
    this.root.add(wall);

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
    this.root.add(c0, c1, c2);
  }

  _applyEnvIntensity(intensity) {
    if (Math.abs(intensity - this._lastEnvApplied) < 0.006) return;
    this._lastEnvApplied = intensity;
    this.scene.traverse((obj) => {
      const mat = obj.material;
      if (!mat) return;
      const mats = Array.isArray(mat) ? mat : [mat];
      for (const m of mats) {
        if (m && typeof m.envMapIntensity === 'number') {
          let base = this._trackedMats.get(m);
          if (base === undefined) {
            base = m.envMapIntensity;
            this._trackedMats.set(m, base);
          }
          m.envMapIntensity = base * intensity;
        }
      }
    });
  }

  resize(w, h) {
    this.w = Math.max(1, w);
    this.h = Math.max(1, h);
    this.aspect = this.camera.aspect = this.w / this.h;
    this.camera.updateProjectionMatrix();
  }

  framed(w, h, band) {
    const scale = Math.min(band.h / POSTER_BAND.h, band.w / POSTER_BAND.w);
    const vh = h / Math.max(1, scale);
    const y = POSTER_BAND.y - (0.5 - band.y / Math.max(1, h)) * vh;
    return { vh, y };
  }

  step(dt) {
    this.t += dt;
    this.dim = damp(this.dim, this.dimT, this.dimK, dt);
    const d = this.dim;
    this.key.intensity = lerp(2.6, 0.06, d);
    this.rim.intensity = lerp(1.5, 0.6, d);
    this._envFactor = lerp(0.92, 0.065, d);
    this._applyEnvIntensity(this._envFactor);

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
    const mixLayout = (arr) => lerp(lerp(arr[0], arr[1], duo), arr[2], tri);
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

  halfWidth(z = 0) {
    return Math.tan((FOV / 2) * DEG) * (this.camera.position.z - z) * this.aspect;
  }

  project(x, y, z = 0) {
    this._projVec.set(x, y, z).project(this.camera);
    return [(this._projVec.x * 0.5 + 0.5) * this.w, (0.5 - this._projVec.y * 0.5) * this.h];
  }

  dispose() {
    this.envRT?.dispose?.();
    this.scene.environment = null;
    this.scene.remove(this.root);
  }
}
