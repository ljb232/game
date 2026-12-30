/// <reference path="./.dy/dy.d.ts" />

import { createFeed } from './scenes/feed.js';
import { createView } from './view.js';

const ready = dy.deferFeedReady();
const requestDetail = () => dy.enterDetail();
if (typeof dy.setPreferredFramesPerSecond === 'function') dy.setPreferredFramesPerSecond(60);

const canvas = document.getElementById('game');
const view = createView(canvas);
const sharedState = {};

let snapshot = null;
let safeAreaSub = null;
let wanted;
let active;
let activeName = '';
let detail;
let detailRequest;
let loadFailed = false;
let loadProgress = 0;
let readySent = false;
let detailPreloaded = false;
let paused = true;
let last = performance.now();
let animationTime = last / 1000;
let frameId = null;

function prefetchDetailIfFeed() {
  if (detailPreloaded || paused || activeName !== 'feed' || wanted !== 'feed') return;
  detailPreloaded = true;
  loadDetailModule().catch((error) => {
    detailPreloaded = false;
    console.warn('[先别剪] 详情分包预加载失败', error);
  });
}

function layout() {
  active?.cancel?.();
  const metrics = view.layout(snapshot, wanted || 'feed');
  active?.resize?.(metrics.width, metrics.height);
}

function unmountActive() {
  const prev = active;
  if (!prev) return;
  prev.cancel?.();
  prev.unmount?.();
  view.scene.remove(prev.group);
  if (prev === detail && typeof dy !== 'undefined') {
    dy.disposePlatform?.({ sceneOnly: true });
  }
  active = null;
  activeName = '';
}

function mount(scene) {
  if (active === scene) return;
  unmountActive();
  active = scene;
  activeName = wanted;
  view.scene.add(scene.group);
  active.mount?.();
}

function loadDetailModule() {
  return import('./scenes/detail.js');
}

const feed = createFeed(sharedState, view);

function syncScene() {
  if (wanted === 'feed') {
    mount(feed);
    return;
  }
  if (detail) {
    mount(detail);
    return;
  }
  if (active && activeName !== wanted) {
    unmountActive();
  }
  loadProgress = Math.max(loadProgress, 0.15);
  view.drawHud(
    'loading',
    {
      progress: loadProgress,
      message: loadFailed ? '加载失败 · 点击重试' : `正在加载 · ${Math.round(loadProgress * 100)}%`,
    },
    { immediate: true },
  );
  if (!paused) view.render();
  if (detail || detailRequest || loadFailed) return;

  detailRequest = loadDetailModule()
    .then((module) => {
      loadProgress = 0.65;
      view.drawHud(
        'loading',
        { progress: loadProgress, message: `正在加载 · ${Math.round(loadProgress * 100)}%` },
        { immediate: true },
      );
      return module.createDetail(sharedState, view);
    })
    .then((scene) => {
      loadProgress = 1;
      detail = scene;
    })
    .catch((error) => {
      console.warn('[先别剪] 详情加载失败', error);
      loadFailed = wanted === 'detail';
    })
    .finally(() => {
      detailRequest = null;
      if (wanted === 'detail') syncScene();
    });
}

let enteringDetail = false;
for (const type of ['click', 'pointerdown', 'pointermove', 'pointerup', 'pointercancel']) {
  canvas.addEventListener(type, (event) => {
    if (paused) return;
    const info = view.input(event);
    if (wanted === 'detail' && loadFailed && (type === 'click' || type === 'pointerup')) {
      loadFailed = false;
      syncScene();
      return;
    }
    if (activeName !== wanted) return;
    const action = active.input(type, info, event);
    if (wanted === 'feed' && action === 'enter-detail' && requestDetail && !enteringDetail) {
      enteringDetail = true;
      requestDetail()
        .catch((error) => {
          console.warn('[先别剪] 进入详情失败', error);
        })
        .finally(() => {
          enteringDetail = false;
        });
    }
  });
}

safeAreaSub = dy.watchSafeArea((next) => {
  snapshot = next;
  if (wanted) layout();
});

dy.onLifecycleChange((nextState) => {
  const wasPaused = paused;
  paused = !nextState.visible;
  const next = nextState.scene ?? 'feed';
  const sceneChanged = next !== wanted;
  if (sceneChanged) {
    wanted = next;
    loadFailed = false;
    loadProgress = 0;
  }
  if (paused) {
    active?.cancel?.();
    if (frameId !== null) cancelAnimationFrame(frameId);
    frameId = null;
    return;
  }
  if (wasPaused) last = performance.now();
  if (sceneChanged || activeName !== wanted) {
    layout();
    syncScene();
  }
  if (readySent && nextState.type === 'show') setTimeout(prefetchDetailIfFeed, 0);
  scheduleFrame();
});

window.addEventListener('resize', () => {
  if (!safeAreaSub?.supportsChanges) snapshot = dy.refreshSafeArea();
  if (wanted) layout();
});

async function loadFont() {
  const path = 'fonts/NotoSansSC-Subset.ttf';
  let family = dy.loadFont?.(path);
  if (!family && typeof FontFace === 'function' && document.fonts) {
    const face = await new FontFace('SnipZh', 'url(' + path + ')').load();
    document.fonts.add(face);
    family = face.family;
  }
  if (family) {
    view.setFont(JSON.stringify(family));
    active?.onFontReady?.();
  }
}

function scheduleFrame() {
  if (!paused && frameId === null) frameId = requestAnimationFrame(frame);
}

function frame(now) {
  frameId = null;
  if (paused) return;
  const elapsed = Math.max(0, (now - last) / 1000);
  last = now;
  animationTime += elapsed;
  active?.update?.(animationTime, Math.min(0.05, elapsed));
  view.render();
  if (!readySent && active && activeName === wanted) {
    readySent = true;
    ready();
    setTimeout(() => {
      loadFont().catch((error) => console.warn('[font] 中文字体加载失败', error));
      prefetchDetailIfFeed();
    }, 0);
  }
  scheduleFrame();
}

let disposed = false;

function dispose() {
  if (disposed) return;
  disposed = true;
  if (frameId !== null) {
    cancelAnimationFrame(frameId);
    frameId = null;
  }
  paused = true;
  safeAreaSub?.unsubscribe();
  safeAreaSub = null;
  active?.cancel?.();
  active?.unmount?.();
  if (detail) {
    view.scene.remove(detail.group);
    detail.dispose?.();
    detail = null;
  }
  view.scene.remove(feed.group);
  feed.dispose?.();
  view.dispose?.();
  if (typeof dy !== 'undefined') dy.disposePlatform?.({ sceneOnly: false });
}

window.addEventListener('pagehide', (event) => {
  if (event && event.persisted) return;
  dispose();
});
window.addEventListener('pageshow', (event) => {
  if (!event || !event.persisted || disposed) return;
  paused = false;
  last = performance.now();
  scheduleFrame();
});
