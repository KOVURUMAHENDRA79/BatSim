import assert from "node:assert/strict";
import { test } from "node:test";
import { BatAlgorithm } from "../js/bat-algorithm.js";
import { createCanvasRenderer } from "../js/canvas-renderer.js";
import { BatVisualState, nearestBat, SearchCamera } from "../js/canvas-state.js";
import { setupFullscreen } from "../js/fullscreen.js";
import { getBenchmark } from "../js/optimization-functions.js";

const settings = {
  populationSize: 30, maxIterations: 100, minFrequency: 0, maxFrequency: 2,
  initialLoudness: 1, initialPulseRate: 0.5, alpha: 0.9, gamma: 0.9,
};

function seededRandom(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

function pointIsNear(actual, expected) {
  for (let axis = 0; axis < 2; axis++) {
    assert.ok(Math.abs(actual[axis] - expected[axis]) < 1e-10, `${actual} differs from ${expected}`);
  }
}

function makeSnapshot(iteration, position, fitness = 5, id = 1) {
  const bat = { id, position, fitness };
  return { iteration, best: bat, population: [bat] };
}

function update(visual, result, status, now, intervalMs = 100) {
  visual.update({ result, status, intervalMs }, now);
}

test("camera transforms are invertible and keep the same scale on both axes for all benchmarks", () => {
  for (const objective of ["sphere", "rastrigin", "rosenbrock"]) {
    const camera = new SearchCamera(getBenchmark(objective).bounds);
    for (const size of [[700, 365], [271, 510]]) {
      camera.setViewport({ left: 43, top: 65, width: size[0], height: size[1] });
      const origin = camera.toScreen(0, 0);
      pointIsNear(camera.toScreen(1, 1), [origin[0] + camera.scale, origin[1] - camera.scale]);
      pointIsNear(camera.toWorld(...camera.toScreen(1.3, -0.8)), [1.3, -0.8]);
      assert.ok(camera.toScreen(camera.bounds[0], camera.bounds[1])[0] > camera.viewport.left);
    }
  }
});

test("wheel zoom keeps its anchor and midpoint pan plus zoom preserves pinch alignment", () => {
  const camera = new SearchCamera([-5.12, 5.12]);
  camera.setViewport({ left: 54, top: 65, width: 590, height: 320 });
  const anchor = camera.toWorld(185, 130);
  camera.zoomAt(2.5, 185, 130);
  pointIsNear(camera.toWorld(185, 130), anchor);
  camera.pan(28, -44);
  camera.zoomAt(1.35, 213, 86);
  pointIsNear(camera.toScreen(...anchor), [213, 86]);
  camera.zoomAt(1e5, 213, 86);
  assert.equal(camera.zoom, 16);
  pointIsNear(camera.toScreen(...anchor), [213, 86]);
  camera.reset();
  assert.equal(camera.zoom, 1);
  pointIsNear(camera.toWorld(camera.centerX, camera.centerY), [0, 0]);
});

test("hit testing uses the projected positions and skips clipped bats", () => {
  const points = [
    { id: 9, x: 61, y: 80, visible: false },
    { id: 1, x: 60, y: 81, visible: true },
    { id: 2, x: 60, y: 81, visible: true },
    { id: 3, x: 78, y: 80, visible: true },
  ];
  assert.equal(nearestBat(points, 61, 80, 11), 1);
  assert.equal(nearestBat(points, 61, 80, 11, 2), 2);
  assert.equal(nearestBat(points, 66, 80, 5), null);
  assert.equal(nearestBat(points, 70, 80, 11), 3);
});

test("animation keeps accepted endpoints, freezes, resumes and retimes without jumping", () => {
  const visual = new BatVisualState();
  const initial = makeSnapshot(0, [-2, 1]);
  const next = makeSnapshot(1, [1, 0], 1);
  update(visual, initial, "running", 100);
  update(visual, next, "running", 200);
  assert.deepEqual(visual.tracks[0].from, [-2, 1]);
  assert.deepEqual(visual.tracks[0].to, [1, 0]);
  assert.equal(visual.progress(200), 0);
  assert.equal(visual.progress(242.5), 0.5);
  update(visual, next, "paused", 242.5);
  assert.equal(visual.progress(940), 0.5);
  assert.equal(visual.clock(940), 242.5);
  update(visual, next, "running", 1200, 50);
  assert.equal(visual.progress(1200), 0.5);
  assert.equal(visual.progress(1222), 1);
  const stepped = makeSnapshot(2, [0, 0], 0);
  update(visual, next, "paused", 1260);
  update(visual, stepped, "paused", 1300);
  assert.equal(visual.progress(1300), 1);
  assert.deepEqual(visual.tracks[0].to, [0, 0]);
});

test("reduced motion snaps to the accepted state and does not replay previous motion", () => {
  const visual = new BatVisualState();
  update(visual, makeSnapshot(0, [-1, 2]), "running", 0);
  update(visual, makeSnapshot(1, [1, 0], 1), "running", 100);
  assert.ok(visual.progress(120) < 1);
  visual.setReducedMotion(true);
  assert.equal(visual.progress(120), 1);
  update(visual, makeSnapshot(2, [0.5, 0.5], 0.5), "running", 200);
  assert.equal(visual.progress(200), 1);
  visual.setReducedMotion(false);
  assert.equal(visual.progress(200), 1);
});

test("trails contain bounded accepted history, and best coordinates survive fitness ties", () => {
  const visual = new BatVisualState(3);
  update(visual, makeSnapshot(0, [4, 0], 16), "paused", 0);
  for (let iteration = 1; iteration <= 4; iteration++) {
    update(visual, makeSnapshot(iteration, [4 - iteration, 0], (4 - iteration) ** 2), "paused", iteration);
  }
  assert.deepEqual(visual.tracks[0].history, [[2, 0], [1, 0], [0, 0]]);
  const tied = { ...makeSnapshot(5, [0, 0], 0), best: { id: 2, position: [0, 1], fitness: 0 } };
  update(visual, tied, "paused", 5);
  assert.deepEqual(visual.best, { id: 1, position: [0, 0], fitness: 0 });
  assert.equal(visual.tracks[0].history.length, 3);
  visual.setTrailLimit(2);
  assert.deepEqual(visual.tracks[0].history, [[1, 0], [0, 0]]);
  update(visual, null, "idle", 6);
  assert.deepEqual(visual.tracks, []);
  assert.equal(visual.best, null);
});

test("a fitter local candidate rejected by loudness never appears in visual positions or trails", () => {
  const draws = [(1 + 5.12) / 10.24, 0.5, 0.2, 0.8, 0.75, 0, 0.5, 0.75];
  const algorithm = new BatAlgorithm({ ...settings, objective: "sphere", populationSize: 1, initialLoudness: 0.5 }, () => draws.shift());
  const visual = new BatVisualState();
  const first = algorithm.initialize();
  const expected = [...first.population[0].position];
  update(visual, first, "running", 0);
  update(visual, algorithm.step(), "running", 100);
  assert.deepEqual(visual.tracks[0].from, expected);
  assert.deepEqual(visual.tracks[0].to, expected);
  assert.deepEqual(visual.tracks[0].history, [expected]);
});

test("identical seeds produce identical mathematical results with visualization on or off", () => {
  for (const objective of ["sphere", "rastrigin", "rosenbrock"]) {
    const viewed = new BatAlgorithm({ ...settings, objective }, seededRandom(789));
    const unviewed = new BatAlgorithm({ ...settings, objective }, seededRandom(789));
    const benchmark = getBenchmark(objective);
    const camera = new SearchCamera(benchmark.bounds);
    const visual = new BatVisualState(24);
    viewed.initialize();
    unviewed.initialize();
    for (let index = 0; index <= settings.maxIterations; index++) {
      const viewState = index ? viewed.step() : viewed.state;
      const plain = index ? unviewed.step() : unviewed.state;
      Object.freeze(viewState);
      for (const bat of viewState.population) {
        Object.freeze(bat.position);
        Object.freeze(bat.velocity);
        Object.freeze(bat);
      }
      update(visual, viewState, "running", index * 83, 83);
      visual.setTrailLimit(index % 2 ? 12 : 24);
      visual.setReducedMotion(index % 2 === 0);
      camera.zoomAt(index % 2 ? 1.3 : 1 / 1.3);
      camera.toScreen(...benchmark.optimum.position);
      camera.toScreen(...visual.tracks[0].to);
      assert.deepEqual(viewState.population, plain.population);
      assert.deepEqual(viewState.best, plain.best);
      assert.deepEqual(visual.tracks.map((track) => track.to), plain.population.map((bat) => bat.position));
    }
    assert.deepEqual(viewed.history, unviewed.history);
  }
});

test("fullscreen uses native mode when it succeeds and returns to the original panel after a rejection", async (t) => {
  const oldDocument = globalThis.document;
  const doc = new EventTarget();
  doc.fullscreenEnabled = true;
  const panel = { before() {} };
  doc.createComment = () => ({ after: (node) => { assert.equal(node, panel); restored = true; } });
  const button = new EventTarget();
  button.classList = { toggle() {} };
  button.setAttribute = (_, label) => { button.label = label; };
  button.focus = () => { button.focused = true; };
  const dialog = new EventTarget();
  dialog.open = false;
  dialog.append = (node) => assert.equal(node, panel);
  dialog.showModal = () => { dialog.open = true; };
  dialog.close = () => { dialog.open = false; dialog.dispatchEvent(new Event("close")); };
  let restored = false;
  let reject = false;
  panel.requestFullscreen = async () => {
    if (reject) throw new Error("Fullscreen not allowed");
    doc.fullscreenElement = panel;
    doc.dispatchEvent(new Event("fullscreenchange"));
  };
  doc.exitFullscreen = async () => {
    doc.fullscreenElement = null;
    doc.dispatchEvent(new Event("fullscreenchange"));
  };
  globalThis.document = doc;
  t.after(() => { globalThis.document = oldDocument; });
  const manager = setupFullscreen(panel, button, dialog, { textContent: "" });
  const click = async () => {
    button.dispatchEvent(new Event("click"));
    await Promise.resolve();
  };
  await click();
  assert.equal(button.label, "Exit fullscreen");
  assert.equal(dialog.open, false);
  assert.equal(manager.active, true);
  await click();
  assert.equal(manager.active, false);
  reject = true;
  await click();
  assert.equal(button.label, "Exit expanded view");
  assert.equal(dialog.open, true);
  await click();
  assert.equal(button.label, "Enter fullscreen");
  assert.ok(restored && button.focused);
});

test("the renderer applies touch gestures and stops continuous frames when reduced motion is enabled", (t) => {
  const globals = ["window", "document", "ResizeObserver", "requestAnimationFrame"];
  const previous = new Map(globals.map((name) => [name, globalThis[name]]));
  t.after(() => {
    for (const [name, value] of previous) globalThis[name] = value;
  });

  const ctx = new Proxy({
    createRadialGradient: () => ({ addColorStop() {} }),
    measureText: (text) => ({ width: text.length * 6 }),
  }, {
    get(target, key) { return target[key] ?? (() => {}); },
  });
  const canvas = new EventTarget();
  canvas.clientWidth = 600;
  canvas.clientHeight = 400;
  canvas.getContext = () => ctx;
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0 });
  canvas.setPointerCapture = () => {};
  const sash = new EventTarget();
  sash.matches = false;
  globalThis.window = new EventTarget();
  window.matchMedia = () => sash;
  globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
  globalThis.ResizeObserver = class { observe() {} };
  const frames = [];
  globalThis.requestAnimationFrame = (callback) => frames.push(callback);
  const draw = () => { assert.equal(frames.length, 1); frames.shift()(performance.now()); };

  const zooms = [];
  const selections = [];
  const { bounds } = getBenchmark("sphere");
  const renderer = createCanvasRenderer({
    canvas, benchmark: { bounds }, onInspect: (...ids) => selections.push(ids),
    onCamera: (zoom) => zooms.push(zoom), format: String,
  });
  renderer.setOption("points", true);
  renderer.update({ result: makeSnapshot(0, [0, 0], 0), status: "running", intervalMs: 100 });
  draw();
  assert.equal(frames.length, 1);
  sash.matches = true;
  sash.dispatchEvent(new Event("change"));
  draw();
  assert.equal(frames.length, 0, "reduced motion must render only on invalidation");
  renderer.update({ result: makeSnapshot(1, [0, 0], 0), status: "paused", intervalMs: 100 });
  draw();

  const pointer = (type, id, x, y, pointerType = "touch") => {
    const event = new Event(type);
    Object.assign(event, { pointerId: id, clientX: x, clientY: y, pointerType, button: 0 });
    canvas.dispatchEvent(event);
  };
  const center = [318, 216.5];
  pointer("pointermove", 1, ...center, "mouse");
  assert.deepEqual(selections.at(-1), [null, 1]);
  pointer("pointerdown", 1, ...center);
  pointer("pointerup", 1, ...center);
  assert.deepEqual(selections.at(-1), [1, null]);

  pointer("pointerdown", 1, 260, 215);
  pointer("pointermove", 1, 285, 220);
  pointer("pointerup", 1, 285, 220);
  assert.equal(zooms.at(-1), 1);
  assert.deepEqual(selections.at(-1), [1, null], "panning must not select or clear a bat");
  draw();
  pointer("pointerdown", 1, 220, 220);
  pointer("pointerdown", 2, 320, 220);
  pointer("pointermove", 2, 370, 220);
  pointer("pointerup", 2, 370, 220);
  pointer("pointerup", 1, 220, 220);
  assert.equal(zooms.at(-1), 1.5);
  assert.deepEqual(selections.at(-1), [1, null], "pinching must not select or clear a bat");
  draw();
});
