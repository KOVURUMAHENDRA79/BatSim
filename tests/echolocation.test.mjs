import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { BatAlgorithm } from "../js/bat-algorithm.js";
import { BatVisualState, SearchCamera } from "../js/canvas-state.js";
import { createSimulation } from "../js/simulation.js";
import { conceptAnimation, conceptDefaults, waveformPath } from "../js/echolocation-lab.js";
import { drawEchoes, EchoField, pulseInterval, relativeFrequency, relativeLoudness,
  sourceIndices, waveIntensity, WAVE_LIFE, WAVE_LIMIT } from "../js/echolocation.js";

const settings = { objective: "sphere", populationSize: 30, maxIterations: 100, minFrequency: 0,
  maxFrequency: 2, initialLoudness: 1, initialPulseRate: 0.5, alpha: 0.9, gamma: 0.9 };

test("frequency density uses configured endpoints and a finite fixed-range midpoint", () => {
  assert.deepEqual([3, 4, 5].map(f => relativeFrequency(f, 3, 5)), [0, 0.5, 1]);
  assert.equal(relativeFrequency(2, 2, 2), 0.5);
  const cycles = (n) => waveformPath("frequency", n).match(/ 26\.00/g).length;
  assert.ok(cycles(1) > cycles(0));
});

test("loudness amplitude and glow handle zero, large values and bounded intensity", () => {
  assert.equal(relativeLoudness(0, 0), 0);
  assert.equal(relativeLoudness(1, 2), 0.5);
  assert.ok(waveIntensity(0, 0) > 0);
  assert.ok(waveIntensity(0.2, 1) < waveIntensity(0.8, 1));
  assert.ok(waveIntensity(Number.MAX_VALUE, 100) < 1);
  assert.doesNotMatch(waveformPath("loudness", 0), /L\d+ (?!26\.00)/);
});

test("pulse interval shortens with rate, and zero produces a flat trace and no new waves", () => {
  assert.equal(pulseInterval(0), Infinity);
  assert.ok(pulseInterval(0.1) > pulseInterval(0.9));
  assert.equal(waveformPath("pulse", 0), "M0 39H240");
  const field = new EchoField();
  field.configure(1, "selected", 1);
  field.advance(0, [{ id: 1, pulseRate: 0 }], settings, 1, true);
  assert.equal(field.waves.length, 0);
});

test("large populations prioritize the selected bat, cap simultaneous waves and discard expired emissions", () => {
  const population = Array.from({ length: 1000 }, (_, i) => ({ id: i + 1, position: [i, 0], frequency: 1, loudness: 1, pulseRate: 1 }));
  assert.equal(sourceIndices(1000, "sampled", 997).length, 8);
  assert.deepEqual(sourceIndices(1000, "selected", null), []);
  const field = new EchoField();
  field.configure(1000, "all", 997);
  assert.equal(field.sources.length, 32);
  let peak = 0;
  for (let time = 0; time <= 4000; time += 16) {
    field.advance(time, population, settings, 997, true);
    peak = Math.max(peak, field.waves.length);
    assert.ok(field.waves.length <= WAVE_LIMIT);
  }
  assert.equal(peak, WAVE_LIMIT);
  assert.ok(field.waves.some(w => w.id === 997));
  field.advance(4000 + WAVE_LIFE, population, settings, 997, false);
  assert.equal(field.waves.length, 0);
});

test("wave origin and parameter snapshots persist through motion, pause, zoom and pan", () => {
  const model = new BatAlgorithm(settings);
  const result = model.initialize();
  const visual = new BatVisualState();
  const field = new EchoField();
  const frame = (now, status) => {
    visual.update({ result, status, intervalMs: 100 }, now);
    field.advance(visual.clock(now), result.population, settings, 1, status === "running");
  };
  field.configure(30, "selected", 1);
  frame(20, "running");
  const wave = field.waves[0];
  const bat = result.population[0];
  assert.deepEqual(wave.position, bat.position);
  assert.notEqual(wave.position, bat.position);
  for (const key of ["frequency", "loudness", "pulseRate"]) assert.equal(wave[key], bat[key]);
  frame(120, "paused");
  const snapshot = structuredClone(field.waves);
  frame(9000, "paused");
  assert.deepEqual(field.waves, snapshot);
  frame(9100, "running");
  frame(9200, "running");
  assert.ok(wave.radius > snapshot[0].radius);
  const camera = new SearchCamera([-5.12, 5.12]);
  camera.setViewport({ left: 5, top: 5, width: 600, height: 400 });
  const arcs = [];
  const ctx = { save() {}, restore() {}, beginPath() {}, stroke() {}, arc: (x,y,r) => arcs.push([x,y,r]) };
  function checkProjection() {
    arcs.length = 0;
    drawEchoes(ctx, [wave], camera, 1, 1);
    assert.deepEqual(arcs[0].slice(0,2), camera.toScreen(...wave.position));
    return arcs[0][2];
  }
  const initialRadius = checkProjection();
  camera.zoomAt(2);
  camera.pan(31, -15);
  assert.equal(checkProjection(), 2 * initialRadius);
  field.clear();
  assert.equal(field.waves.length + field.phases.size, 0);
});

test("concept sliders and reduced motion redraw without scheduling hidden or duplicate animations", (t) => {
  const names = ["Path2D", "window", "document", "ResizeObserver", "IntersectionObserver", "requestAnimationFrame", "cancelAnimationFrame"];
  const previous = names.map(name => Object.getOwnPropertyDescriptor(globalThis, name));
  t.after(() => names.forEach((name, i) => {
    if (previous[i]) Object.defineProperty(globalThis, name, previous[i]);
    else delete globalThis[name];
  }));
  const frames = new Map();
  let serial = 0;
  const motion = new EventTarget();
  motion.matches = true;
  globalThis.window = { devicePixelRatio: 2, matchMedia: () => motion };
  globalThis.document = new EventTarget();
  globalThis.Path2D = class {};
  globalThis.ResizeObserver = class { observe() {} };
  globalThis.IntersectionObserver = class {
    constructor(callback) { this.callback = callback; }
    observe() { this.callback([{ isIntersecting: true }]); }
  };
  globalThis.requestAnimationFrame = cb => { frames.set(++serial, cb); return serial; };
  globalThis.cancelAnimationFrame = id => frames.delete(id);
  let circles = [];
  const ctx = new Proxy({ arc: (x, y, r) => circles.push(r) }, { get: (target, key) => target[key] ?? (() => {}) });
  const canvas = { clientWidth: 350, clientHeight: 180, getContext: () => ctx };
  const model = new BatAlgorithm(settings);
  const run = model.initialize();
  const snapshot = structuredClone(run);
  const values = { ...conceptDefaults };
  const demo = conceptAnimation(canvas, values);
  const draw = (time) => {
    assert.equal(frames.size, 1);
    const [[id, callback]] = frames;
    frames.delete(id);
    circles = [];
    callback(time);
    return [...circles];
  };
  demo.activate(true);
  const still = draw(10);
  assert.equal(still.length, 3);
  assert.equal(frames.size, 0);
  assert.equal(canvas.width, 700);
  assert.equal(canvas.height, 360);
  values.frequency = 1;
  values.loudness = 0.2;
  demo.refresh();
  assert.notDeepEqual(draw(100), still);
  values.pulseRate = 0;
  demo.refresh();
  assert.deepEqual(draw(150), []);
  motion.matches = false;
  motion.dispatchEvent(new Event("change"));
  values.pulseRate = 1;
  demo.refresh();
  draw(180);
  assert.equal(frames.size, 1);
  demo.pause(true);
  draw(220);
  assert.equal(frames.size, 0);
  demo.pause(false);
  demo.activate(false);
  assert.equal(frames.size, 0);
  assert.deepEqual(model.state, snapshot);
});

test("actual branch counters distinguish a local acceptance from a rejected flight", () => {
  const draws = [(1 + 5.12) / 10.24, .5, .5, (2 + 5.12) / 10.24, .5, .5, .5, .75, 0, .5, .25, .5, .25, .25];
  const model = new BatAlgorithm({ ...settings, populationSize: 2, initialLoudness: .5 }, () => draws.shift());
  assert.equal(model.initialize().diagnostics, null);
  assert.deepEqual(model.step().diagnostics, { flight: 1, local: 1, accepted: 1, rejected: 1, bestUpdates: 1 });
  assert.equal(draws.length, 0);
});

test("controller publishes frozen run configuration through pause, resume, step, completion and reset", () => {
  let update;
  const sim = createSimulation(next => { update = next; });
  const inputs = { ...settings, maxIterations: 2 };
  sim.start(inputs);
  inputs.maxFrequency = 99;
  assert.equal(update.settings.maxFrequency, 2);
  assert.ok(Object.isFrozen(update.settings));
  sim.pause();
  sim.resume();
  assert.equal(update.status, "running");
  sim.pause();
  sim.step();
  assert.equal(update.result.iteration, 1);
  assert.equal(update.status, "paused");
  sim.step();
  assert.equal(update.status, "completed");
  sim.step();
  assert.equal(update.result.iteration, 2);
  sim.reset();
  assert.equal(update.result, null);
  assert.equal(update.settings, null);
});

// Digests captured on Node 24 before adding Phase 4 instrumentation. Include every
// full population, every best bat, and the full fitness history. Exclude wall time.
const baseline = {
  sphere: "5629795915b5fb7395b425cb12c3af29c9810b2eefda53ca3a6ede2cddb794c1",
  rastrigin: "676726bfa1778eaa3233a44b0bffdee366e5230cdd1c7f3648848bdbfb72f4ce",
  rosenbrock: "67ed8eb673a06f11799282fe2cbf220315c0ff2eac3ab289e9d0a95030cc01e6",
};
for (const objective of Object.keys(baseline)) {
  test(`${objective} matches the pre-instrumentation run and the run with signal rendering disabled`, () => {
    function build() {
      let seed = 789;
      return new BatAlgorithm({ ...settings, objective }, () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 2 ** 32;
      });
    }
    const plain = build();
    const viewed = build();
    const field = new EchoField();
    const concept = { ...conceptDefaults };
    const hash = createHash("sha256");
    let previous = null;
    for (let i = 0; i <= settings.maxIterations; i++) {
      const state = i ? viewed.step() : viewed.initialize();
      const reference = i ? plain.step() : plain.initialize();
      const selected = 1 + i % settings.populationSize;
      const bat = state.population[selected - 1];
      field.configure(state.population.length, "all", selected);
      field.advance(i * 90, state.population, settings, selected, true);
      waveformPath("frequency", relativeFrequency(bat.frequency, 0, 2));
      waveformPath("loudness", relativeLoudness(bat.loudness, 1));
      waveformPath("pulse", bat.pulseRate);
      concept.frequency = 1 - i / settings.maxIterations;
      waveformPath("frequency", concept.frequency);
      assert.deepEqual(state.population, reference.population);
      assert.deepEqual(state.best, reference.best);
      if (previous) {
        const { local, flight, accepted, rejected, bestUpdates } = state.diagnostics;
        assert.equal(local + flight, settings.populationSize);
        assert.equal(rejected + accepted, settings.populationSize);
        assert.equal(accepted, state.population.filter((bat, j) => bat.fitness < previous.population[j].fitness).length);
        assert.equal(bestUpdates, Number(state.best.fitness < previous.best.fitness));
      }
      hash.update(JSON.stringify([state.population, state.best]));
      previous = state;
    }
    assert.deepEqual(viewed.history, plain.history);
    hash.update(JSON.stringify(viewed.history));
    assert.equal(hash.digest("hex"), baseline[objective]);
  });
}

