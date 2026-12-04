import assert from "node:assert/strict";
import { test } from "node:test";
import { BatAlgorithm } from "../js/bat-algorithm.js";
import { getBenchmark } from "../js/optimization-functions.js";

const defaults = {
  objective: "sphere",
  populationSize: 30,
  maxIterations: 100,
  minFrequency: 0,
  maxFrequency: 2,
  initialLoudness: 1,
  initialPulseRate: 0.5,
  alpha: 0.9,
  gamma: 0.9,
};

function seededRandom(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

function sequenceRandom(values) {
  let index = 0;
  return () => {
    assert.ok(index < values.length, "unexpected extra random draw");
    return values[index++];
  };
}

function assertNear(actual, expected, tolerance = 1e-12) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} differs from ${expected}`);
}

test("benchmark functions match known values, optima, and bounds", () => {
  for (const [name, corner, knownFitness, optimum] of [
    ["sphere", 5.12, 2, [0, 0]],
    ["rastrigin", 5.12, 2, [0, 0]],
    ["rosenbrock", 2.048, 100, [1, 1]],
  ]) {
    const benchmark = getBenchmark(name);
    const example = name === "rosenbrock" ? [1, 0] : [1, 1];
    assert.equal(benchmark.evaluate(...example), knownFitness);
    assert.deepEqual(benchmark.bounds, [-corner, corner]);
    assert.deepEqual(benchmark.optimum.position, optimum);
    assert.equal(benchmark.evaluate(...optimum), benchmark.optimum.fitness);
  }
  assert.equal(getBenchmark("rastrigin").evaluate(0.5, 0.5), 40.5);
});

test("one iteration applies the velocity, local search, and accepted-bat update rules", () => {
  const coordinateSample = (position) => (position + 5.12) / 10.24;
  const random = sequenceRandom([
    coordinateSample(1), 0.5, 0.5, // Initial position (1, 0) and frequency.
    coordinateSample(2), 0.5, 0.5, // Initial position (2, 0) and frequency.
    0.5, 0.75, 0, 0.5, 0.25, // Local candidate near the first bat improves and is accepted.
    0.5, 0.25, 0.25, // Second bat uses its flight proposal, which has worse fitness.
  ]);
  const model = new BatAlgorithm({
    ...defaults, populationSize: 2, minFrequency: 1, maxFrequency: 3, initialLoudness: 0.5,
  }, random);
  const initial = model.initialize();
  assert.deepEqual(initial.population.map((bat) => bat.velocity), [[0, 0], [0, 0]]);
  const { population: [accepted, rejected], best, iteration } = model.step();
  assert.equal(iteration, 1);
  assert.equal(accepted.frequency, 2);
  assertNear(accepted.position[0], 0.5);
  assertNear(accepted.position[1], 0);
  assertNear(accepted.fitness, 0.25);
  assertNear(accepted.loudness, 0.45);
  assertNear(accepted.pulseRate, 0.5 * (1 - Math.exp(-0.9)));
  assert.equal(best, accepted);
  assertNear(rejected.velocity[0], 2);
  assertNear(rejected.position[0], 2);
  assertNear(rejected.fitness, 4);
  assert.equal(rejected.loudness, 0.5);
  assert.equal(rejected.pulseRate, 0.5);
});

test("an improved candidate is rejected when the loudness test fails", () => {
  const random = sequenceRandom([(1 + 5.12) / 10.24, 0.5, 0.2, 0.8, 0.75, 0, 0.5, 0.75]);
  const model = new BatAlgorithm({ ...defaults, populationSize: 1, initialLoudness: 0.5 }, random);
  const initial = model.initialize();
  const result = model.step();
  assert.deepEqual(result.best.position, initial.best.position);
  assert.equal(result.best.fitness, initial.best.fitness);
  assert.equal(result.best.loudness, initial.best.loudness);
  assert.equal(result.best.pulseRate, initial.best.pulseRate);
  assert.equal(result.best.frequency, 1.6);
});

for (const objective of ["sphere", "rastrigin", "rosenbrock"]) {
  test(`${objective} improves and preserves search invariants across three seeded runs`, () => {
    const { bounds: [minimum, maximum], evaluate } = getBenchmark(objective);
    for (const seed of [42, 100, 12345]) {
      const model = new BatAlgorithm({ ...defaults, objective }, seededRandom(seed));
      const first = model.initialize();
      let previous = first;
      for (let iteration = 0; iteration <= defaults.maxIterations; iteration++) {
        const result = iteration === 0 ? first : model.step();
        assert.equal(result.iteration, iteration);
        assert.equal(result.population.length, defaults.populationSize);
        assert.ok(result.best.fitness <= previous.best.fitness);
        assert.equal(result.best.fitness, Math.min(...result.population.map((bat) => bat.fitness)));
        assert.ok(result.elapsedMs >= previous.elapsedMs && Number.isFinite(result.elapsedMs));
        for (const [index, bat] of result.population.entries()) {
          assert.ok(bat.position.every((value) => value >= minimum && value <= maximum));
          assert.ok(bat.velocity.every(Number.isFinite));
          assert.ok(bat.frequency >= defaults.minFrequency && bat.frequency <= defaults.maxFrequency);
          assert.ok(bat.pulseRate >= 0 && bat.pulseRate <= 1);
          assert.ok(bat.loudness >= 0 && bat.loudness <= previous.population[index].loudness);
          assert.equal(bat.fitness, evaluate(...bat.position));
          assert.ok(bat.fitness <= previous.population[index].fitness);
        }
        previous = result;
      }
      assert.ok(previous.completed);
      assert.ok(previous.best.fitness < first.best.fitness);
      if (objective === "sphere") assert.ok(Math.hypot(...previous.best.position) < 0.05);
      assert.equal(model.step(), previous);
      assert.equal(model.history.length, defaults.maxIterations + 1);
      assert.equal(model.history.at(-1).bestFitness, previous.best.fitness);
      assertNear(model.history.at(-1).averageFitness, previous.averageFitness);
    }
  });
}

test("invalid settings are rejected and a reset clears the run and its history", () => {
  for (const overrides of [
    { populationSize: 0 }, { populationSize: 2.5 }, { populationSize: 1001 },
    { maxIterations: 10001 }, { minFrequency: 3, maxFrequency: 2 },
    { gamma: NaN }, { initialLoudness: -1 }, { initialPulseRate: 1.2 },
    { maxFrequency: Infinity }, { alpha: 1.2 }, { objective: "invalid" },
  ]) {
    assert.throws(() => new BatAlgorithm({ ...defaults, ...overrides }), RangeError);
  }
  const model = new BatAlgorithm({ ...defaults, maxIterations: 1 }, seededRandom(42));
  assert.throws(() => model.step(), /Initialize/);
  const initial = model.initialize();
  assert.equal(model.step().iteration, 1);
  assert.equal(model.history.length, 2);
  model.reset();
  assert.equal(model.state, null);
  assert.deepEqual(model.history, []);
  const restarted = model.initialize();
  assert.equal(restarted.iteration, 0);
  assert.equal(model.history.length, 1);
  assert.notDeepEqual(restarted.population, initial.population);
});
