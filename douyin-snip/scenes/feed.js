import { Group } from 'three';
import {
  Bomb,
  clamp,
  DEG,
  FlintSparks,
  Fuse,
  lerp,
  Lighter,
  LighterFlame,
  rand,
  Scissors,
  Smoke,
  smoothstep,
  ZH,
} from '../shared/game-core.js';
import { Sfx } from '../shared/sfx.js';

// Exact solo lighter pose table from src/game/engine.ts
const SOLO_LIGHTER_POSES = [
  [0, 1.32, 3.42, 10],
  [0.6, 0.86, 2.98, 42],
  [1, 0.5, 2.66, 66],
  [1.3, 0.235, 2.56, 74],
];

export function createFeed(sharedState, view) {
  const group = new Group();
  const bomb = new Bomb(group, -1);
  const fuse = new Fuse(group, -1);
  const scissors = new Scissors(group);
  const lighter = new Lighter(group, '#ffc21f');
  const flame = new LighterFlame(group);
  const sparks = new FlintSparks(group, 120);
  const smoke = new Smoke(group, 36);
  const sfx = new Sfx({ feedOnly: true });

  const stage = view.stage;
  let simTime = 0;
  let entryPressed = false;
  let demoCd = 0.55;
  let demoStep = 0;
  let timers = [];

  const after = (sec, fn) => {
    timers.push({ at: simTime + sec, fn });
  };

  const moveLighter = (p, k = 60, z = 0.8) => {
    const table = SOLO_LIGHTER_POSES;
    let idx = 0;
    while (idx < table.length - 2 && p > table[idx + 1][0]) idx++;
    const a = table[idx];
    const b = table[idx + 1];
    const u = clamp((p - a[0]) / (b[0] - a[0]), -0.3, 1);
    const rx = lerp(a[1], b[1], u);
    const ry = lerp(a[2], b[2], u);
    const ang = lerp(a[3], b[3], u);
    lighter.face(-1, 200);
    lighter.pose(rx, ry, ang, k, z);
    lighter.ry.to((p > 0.8 ? -10 : -20) * DEG);
    lighter.jit = p > 1.2 ? 0.15 : p > 0.8 ? 0.45 : 1;
  };

  const strike = (dud = false) => {
    lighter.spin = -38;
    lighter.kick(rand(0.2, 0.7), rand(-0.6, 0.3), rand(-1.6, -0.6));
    sparks.burst(lighter.wheelPos, dud ? 26 : 12, 4.6, {
      dir: [-0.75 * lighter.dir, 0.35, 0.3],
      cone: 0.75,
      life: 0.3,
      size: 0.021,
      grav: 9,
    });
    if (dud) {
      smoke.emit(lighter.nozzle.x, lighter.nozzle.y + 0.05, 0.2, {
        life: 0.55,
        s0: 0.03,
        s1: 0.2,
        a: 0.26,
        vy: 1.1,
      });
    }
  };

  const setFlame = (on) => {
    lighter.flame.to(on ? 1 : 0, on ? 420 : 900, on ? 0.5 : 1);
    if (!on) {
      smoke.emit(lighter.nozzle.x, lighter.nozzle.y + 0.1, 0.2, {
        life: 0.65,
        s0: 0.04,
        s1: 0.2,
        a: 0.28,
        vy: 1.1,
      });
    }
  };

  const flinch = (gain = 0.75) => {
    scissors.th.v -= 10 * gain;
    scissors.x.v += rand(0.9, 2.0) * gain;
    scissors.ro.v += rand(-1.3, 1.3) * gain;
    bomb.sq.v -= 1.4 * gain;
    bomb.blink = 1;
    fuse.lean += 0.11 * gain;
  };

  const resetPose = () => {
    timers = [];
    demoStep = 0;
    demoCd = 0.55;
    bomb.restore();
    bomb.px.set(0);
    bomb.pz.set(0);
    bomb.hop = 0;
    bomb.hopV = 0;
    bomb.lean.set(0);
    bomb.size.set(bomb.full);
    bomb.g.visible = true;
    bomb.step(0);

    fuse.reset();
    fuse.group.visible = true;
    fuse.lowTuft.visible = false;
    fuse.upTuft.visible = false;
    fuse.duo.set(0);
    fuse.lock.set(0);
    fuse.u.uBurn.value = 99;
    fuse.u.uPick.value = 0;
    bomb.neck(fuse.root, fuse.up);
    fuse.step(0);
    fuse.skin();

    scissors.g.visible = true;
    scissors.reopen();
    scissors.stand('solo', 420, 0.85, false);
    scissors.th.set(38 * DEG);
    scissors.open(44, 120, 0.5);
    scissors.tense = 0.25;
    scissors.step(0, 0);

    lighter.g.visible = true;
    lighter.size.set(0.94);
    lighter.setLid(true);
    lighter.flame.set(0.92);
    // Start in an unmistakable hero frame near the fuse tip with flame ON nozzle
    moveLighter(0.82, 160, 0.9);
    lighter.x.set(SOLO_LIGHTER_POSES[1][1] + (SOLO_LIGHTER_POSES[2][1] - SOLO_LIGHTER_POSES[1][1]) * 0.55);
    lighter.y.set(SOLO_LIGHTER_POSES[1][2] + (SOLO_LIGHTER_POSES[2][2] - SOLO_LIGHTER_POSES[1][2]) * 0.55);
    lighter.rz.set(lerp(SOLO_LIGHTER_POSES[1][3], SOLO_LIGHTER_POSES[2][3], 0.55) * DEG);
    lighter.turn.set(-1);
    lighter.step(0);
    flame.step(0, lighter.flame.x, lighter.nozzle, lighter.vel);
    flame.m.scale.setScalar(1);
    bomb.lookAt(lighter.nozzle.x * 0.8, Math.min(lighter.nozzle.y, 4.5));
  };

  resetPose();

  const runDemo = () => {
    const step = demoStep++ % 6;
    demoCd = rand(0.75, 1.2);
    if (step === 0) {
      moveLighter(rand(0.82, 0.98), 38);
      setFlame(true);
      scissors.open(50, 65, 0.6);
    } else if (step === 1) {
      strike(true);
      after(0.05, () => flinch(0.7));
      demoCd = 0.6;
    } else if (step === 2) {
      setFlame(false);
      scissors.open(12, 800, 0.8);
      after(0.1, () => scissors.open(50, 260, 0.45));
      scissors.x.v += 3.5;
      scissors.ro.v += 1.6;
      after(0.08, () => {
        lighter.kick(4, 3, -5);
        moveLighter(rand(0.08, 0.28), 85);
      });
      demoCd = 1.05;
    } else if (step === 3) {
      lighter.setLid(false, 420);
      after(0.18, () => lighter.setLid(true));
      moveLighter(rand(0.35, 0.58), 55);
    } else if (step === 4) {
      moveLighter(0.9, 32, 0.95);
      after(0.28, () => {
        strike(false);
        setFlame(true);
      });
      demoCd = 1.3;
    } else {
      lighter.kick(rand(0.5, 1.1), 1, -1);
      moveLighter(rand(0.2, 0.42), 95);
      after(0.3, () => scissors.open(38, 65, 0.7));
    }
  };

  return {
    group,
    name: 'feed',
    mount() {
      stage.duo.set(0);
      stage.tri.set(0);
      stage.crowd.set(0);
      stage.dim = 0;
      stage.dimT = 0;
      stage.band = null;
      stage.fin.set(0);
      stage.zoom.set(0.86);
      stage.fx.set(0);
      stage.fy.set(-0.35);
      stage.contact[0].visible = true;
      stage.contact[1].visible = false;
      stage.contact[2].visible = false;
      sparks.u.uRes.value.set(view.width || 390, view.height || 844);
      resetPose();
      view.drawHud(
        'feed',
        {
          titleChars: ZH.title,
          message: '',
          entryLabel: '开始挑战',
          entryPressed,
          simTime,
        },
        { immediate: true },
      );
    },
    resize(w, h) {
      sparks.u.uRes.value.set(w, h);
    },
    unmount() {
      entryPressed = false;
      stage.fire.intensity = 0;
    },
    cancel() {
      entryPressed = false;
    },
    onFontReady() {
      view.drawHud(
        'feed',
        {
          titleChars: ZH.title,
          message: '',
          entryLabel: '开始挑战',
          entryPressed,
          simTime,
        },
        { immediate: true },
      );
    },
    input(type, info) {
      if (type === 'pointerdown' && info.entryHit) {
        entryPressed = true;
        sfx.tick();
        view.drawHud(
          'feed',
          {
            titleChars: ZH.title,
            message: '',
            entryLabel: '开始挑战',
            entryPressed: true,
            simTime,
          },
          { immediate: true },
        );
        return null;
      }
      if (type === 'pointercancel') {
        entryPressed = false;
        return null;
      }
      if (type === 'pointerup') {
        const shouldEnter = entryPressed && info.entryHit;
        entryPressed = false;
        if (shouldEnter) {
          sfx.tick();
          return 'enter-detail';
        }
        return null;
      }
      if (type === 'click' && info.entryHit) {
        entryPressed = false;
        sfx.tick();
        return 'enter-detail';
      }
      return null;
    },
    update(_t, dt) {
      simTime += dt;
      for (let i = 0; i < timers.length; i++) {
        if (timers[i].at <= simTime) timers.splice(i--, 1)[0].fn();
      }
      demoCd -= dt;
      if (demoCd <= 0) runDemo();

      lighter.step(dt);
      const dist = Math.hypot(lighter.nozzle.x - 0, lighter.nozzle.y - 2.35);
      const near = 1 - smoothstep(0.42, 1.35, dist);
      bomb.lookAt(lighter.nozzle.x * 0.8, Math.min(lighter.nozzle.y, 4.5));
      bomb.fear = near * 0.38;
      bomb.step(dt);
      bomb.neck(fuse.root, fuse.up);
      fuse.rootTilt = -bomb.g.rotation.z;
      fuse.lean = near * 0.2;
      fuse.tremble = near * 0.35;
      fuse.step(dt);
      fuse.skin();

      scissors.step(dt, dt);
      flame.step(dt, lighter.flame.x, lighter.nozzle, lighter.vel);
      flame.m.scale.setScalar(lerp(1, lighter.size.x / 0.94, 0.8));

      stage.fire.position.set(lighter.nozzle.x - 0.1 * lighter.dir, lighter.nozzle.y + 0.4, 0.8);
      stage.fire.intensity = lighter.flame.x * 3.2;

      sparks.step(dt);
      smoke.step(dt);

      stage.contact[0].visible = true;
      stage.contact[0].position.set(bomb.x, -3.5 + 0.012, bomb.pz.x);
      stage.contact[0].scale.setScalar(bomb.size.x / (1 + bomb.hop * 0.5));
      stage.step(dt);

      view.drawHud('feed', {
        titleChars: ZH.title,
        message: '',
        entryLabel: '开始挑战',
        entryPressed,
        simTime,
        activeMotion: true,
      });
    },
    dispose() {
      sfx.dispose();
      timers = [];
    },
  };
}
