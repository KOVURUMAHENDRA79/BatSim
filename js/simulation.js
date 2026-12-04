import { generateSeed, seededRandom } from "./algorithm-config.js";
import { BatAlgorithm } from "./bat-algorithm.js";

const ITERATIONS_PER_SECOND = 12;

export function createSimulation(onUpdate) {
  let algorithm = null;
  let traceId = null;
  let runSettings = null;
  let status = "idle";
  let stepTimer = null;
  let lastReportedBest = Infinity;
  let speed = 1;

  function intervalMs() {
    return 1000 / (ITERATIONS_PER_SECOND * speed);
  }

  function publish(events = []) {
    onUpdate({ status, result: algorithm?.state ?? null, settings: runSettings, events, trace: algorithm?.trace ?? null, intervalMs: intervalMs() });
  }

  function initialize(settings, nextStatus) {
    const seed = settings.fixedSeed ? settings.seed : generateSeed();
    runSettings = Object.freeze({ ...settings, seed, bounds: settings.bounds ? Object.freeze([...settings.bounds]) : null });
    const nextAlgorithm = new BatAlgorithm(runSettings, seededRandom(seed));
    const result = nextAlgorithm.initialize();
    algorithm = nextAlgorithm;
    status = result.completed ? 'completed' : nextStatus;
    lastReportedBest = result.best.fitness;
    publish(["Simulation initialized.", `${result.population.length} bats generated.`, ...(result.completed ? [result.completionReason] : [])]);
  }

  function advance() {
    const result = algorithm.step(traceId);
    const events = [];
    // The table and statistics advance every time. Keep the activity log readable at high speed.
    const logInterval = Math.min(25, Math.ceil(result.maxIterations / 5));
    if (status === "paused" || result.iteration === 1 || result.iteration % logInterval === 0 || result.completed) {
      let message = `Iteration ${result.iteration} completed.`;
      if (result.best.fitness < lastReportedBest) {
        message += ` Best fitness improved to ${Number(result.best.fitness.toPrecision(5))}.`;
        lastReportedBest = result.best.fitness;
      }
      events.push(message);
    }
    if (result.completed) {
      status = "completed";
      events.push(result.completionReason);
    }
    publish(events);
  }

  function scheduleStep() {
    stepTimer = setTimeout(() => {
      stepTimer = null;
      if (status !== "running") return;
      advance();
      if (status === "running") scheduleStep();
    }, intervalMs());
  }

  function cancelStep() {
    clearTimeout(stepTimer);
    stepTimer = null;
  }

  return {
    get status() { return status; },
    traceBat(id) { traceId = id; },
    start(settings) {
      if (status !== "idle" && status !== "completed") return;
      initialize(settings, "running");
      if (status === "running") scheduleStep();
    },
    pause() {
      if (status !== "running") return;
      cancelStep();
      status = "paused";
      publish(["Simulation paused."]);
    },
    resume() {
      if (status !== "paused") return;
      status = "running";
      publish(["Simulation resumed."]);
      scheduleStep();
    },
    step(settings) {
      if (status === "idle") {
        initialize(settings, "paused");
      }
      if (status === "paused") advance();
    },
    reset() {
      cancelStep();
      algorithm = null;
      traceId = null;
      runSettings = null;
      status = "idle";
      publish();
    },
    setSpeed(multiplier) {
      if (!Number.isFinite(multiplier) || multiplier <= 0 || multiplier === speed) return;
      speed = multiplier;
      if (status === "running") {
        cancelStep();
        scheduleStep();
      }
      if (status === "running" || status === "paused") publish();
    },
  };
}
