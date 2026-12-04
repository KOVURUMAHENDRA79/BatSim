import { getBenchmark } from "./optimization-functions.js";
import { axes, validate } from "./algorithm-config.js";
import { accepted, interpolate, move, nextLoudness, nextPulse, perturbation, velocityComponent } from "./bat-math.js";
export { RUN_LIMITS } from "./algorithm-config.js";
export const hasOrderedFrequencyBounds = (a,b) => b >= a;

export class BatAlgorithm {
  #settings;
  #benchmark;
  #bounds;
  #reference;
  #stale = 0;
  #random;
  #state = null;
  #history = [];
  #trace = null;

  get trace() { return this.#trace; }

  constructor(settings, random = Math.random) {
    validate({ fixedSeed:false, seed:0, bounds:null, target:null, patience:null, threshold:0, ...settings });
    this.#bounds = [...axes(settings)];
    this.#settings = { ...settings };
    this.#benchmark = getBenchmark(settings.objective);
    this.#random = random;
  }

  get state() {
    return this.#state;
  }

  get history() {
    return this.#history.map((entry) => ({ ...entry }));
  }

  reset() {
    this.#state = null;
    this.#trace = null;
    this.#history = [];
  }

  #sampleFrequency(sample = this.#random()) {
    const { minFrequency, maxFrequency } = this.#settings;
    return interpolate(minFrequency, maxFrequency, sample);
  }

  initialize() {
    const startedAt = performance.now();
    this.reset();
    const { populationSize, initialLoudness, initialPulseRate } = this.#settings;
    const { evaluate } = this.#benchmark;
    const samplePosition = (i) => interpolate(this.#bounds[i], this.#bounds[i+1], this.#random());
    const population = Array.from({ length: populationSize }, (_, index) => {
      const position = [samplePosition(0), samplePosition(2)];
      return {
        id: index + 1,
        position,
        velocity: [0, 0],
        frequency: this.#sampleFrequency(),
        loudness: initialLoudness,
        pulseRate: initialPulseRate,
        fitness: evaluate(...position),
      };
    });
    return this.#record(population, 0, startedAt);
  }

  step(traceId = null) {
    const previous = this.#state;
    if (!previous) throw new Error("Initialize the population before advancing an iteration.");
    if (previous.completed) return previous;

    const startedAt = performance.now();
    const iteration = previous.iteration + 1;
    const { alpha, gamma, initialPulseRate } = this.#settings;
    const { evaluate } = this.#benchmark;
    const bestPosition = previous.best.position;
    const clamp = (coordinate, axis) => Math.min(this.#bounds[axis*2+1], Math.max(this.#bounds[axis*2], coordinate));
    const updatedPulseRate = nextPulse(initialPulseRate, gamma, iteration);
    this.#trace = null;
    const diagnostics = { flight: 0, local: 0, accepted: 0, rejected: 0, bestUpdates: 0 };

    // Every bat uses the same best position and mean loudness from the start of this iteration.
    const population = previous.population.map((bat) => {
      const trace = bat.id === traceId ? { iteration, previous: bat, best: previous.best, meanLoudness: previous.averageLoudness } : null;
      const beta = this.#random();
      const frequency = this.#sampleFrequency(beta);
      const velocity = bat.velocity.map((component, axis) => (
        velocityComponent(component, bat.position[axis], bestPosition[axis], frequency)
      ));
      const rawVelocity = trace && [...velocity];
      const rawFlight = trace && [];
      const flight = bat.position.map((coordinate, axis) => {
        const proposed = move(coordinate, velocity[axis]);
        if (trace) rawFlight.push(proposed);
        const bounded = clamp(proposed, axis);
        // Stop the component at a wall so rejected flights cannot accumulate outward velocity.
        if (bounded !== proposed) velocity[axis] = 0;
        return bounded;
      });

      const localDraw = this.#random();
      const local = localDraw > bat.pulseRate;
      diagnostics[local ? "local" : "flight"]++;
      const samples = trace && [];
      const offsets = trace && [];
      const rawCandidate = trace && [];
      const candidate = local
        ? bestPosition.map((coordinate, axis) => {
          const sample = this.#random();
          const offset = perturbation(sample, previous.averageLoudness);
          const proposed = move(coordinate, offset);
          if (trace) { samples.push(sample); offsets.push(offset); rawCandidate.push(proposed); }
          return clamp(proposed, axis);
        })
        : flight;
      const fitness = evaluate(...candidate);
      const acceptanceDraw = this.#random();
      const accept = accepted(acceptanceDraw, bat.loudness, fitness, bat.fitness);
      if (trace) {
        this.#trace = { ...trace, beta, frequency, rawVelocity, velocity, rawFlight, flight,
          localDraw, local, samples: local ? samples : null, offsets: local ? offsets : null,
          rawCandidate: local ? rawCandidate : rawFlight, candidate, fitness, acceptanceDraw, accept };
      }

      if (accept) {
        diagnostics.accepted++;
        return {
          ...bat,
          position: candidate,
          velocity,
          frequency,
          loudness: nextLoudness(alpha, bat.loudness),
          pulseRate: updatedPulseRate,
          fitness,
        };
      }
      diagnostics.rejected++;
      return { ...bat, velocity, frequency };
    });

    return this.#record(population, iteration, startedAt, diagnostics);
  }

  #record(population, iteration, startedAt, diagnostics = null) {
    let best = population[0];
    let averageFitness = 0;
    let averageLoudness = 0;
    let averagePulseRate = 0;

    population.forEach((bat, index) => {
      if (bat.fitness < best.fitness) best = bat;
      const count = index + 1;
      averageFitness += (bat.fitness - averageFitness) / count;
      averageLoudness += (bat.loudness - averageLoudness) / count;
      averagePulseRate += (bat.pulseRate - averagePulseRate) / count;
    });

    this.#history.push({ iteration, bestFitness: best.fitness, averageFitness });
    if (diagnostics) diagnostics.bestUpdates = Number(best.fitness < this.#state.best.fitness);
    const { target, patience, threshold = 0 } = this.#settings;
    if (!iteration || (best.fitness < this.#reference && this.#reference - best.fitness >= threshold)) {
      this.#reference = best.fitness;
      this.#stale = 0;
    } else this.#stale++;
    const reason = target != null && best.fitness <= target ? 'Target fitness reached'
      : patience && this.#stale >= patience ? 'Stagnation detected'
      : iteration >= this.#settings.maxIterations ? 'Maximum iterations reached' : null;
    this.#state = {
      diagnostics: diagnostics && Object.freeze(diagnostics),
      iteration,
      maxIterations: this.#settings.maxIterations,
      population,
      best,
      averageFitness,
      averageLoudness,
      averagePulseRate,
      elapsedMs: (this.#state?.elapsedMs ?? 0) + (performance.now() - startedAt),
      completionReason: reason,
      completed: Boolean(reason),
    };
    return this.#state;
  }
}
