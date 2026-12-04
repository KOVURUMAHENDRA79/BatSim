const benchmarks = Object.freeze({
  sphere: Object.freeze({
    name: "Sphere",
    equation: "f(x,y) = x² + y²",
    description: "A smooth, unimodal bowl with a single minimum. Its consistent slopes make it a useful starting benchmark.",
    evaluate: (x, y) => x ** 2 + y ** 2,
    bounds: Object.freeze([-5.12, 5.12]),
    optimum: Object.freeze({ position: Object.freeze([0, 0]), fitness: 0 }),
  }),
  rastrigin: Object.freeze({
    name: "Rastrigin",
    equation: "f(x,y) = 20 + x² + y² − 10cos(2πx) − 10cos(2πy)",
    description: "A multimodal surface with many regularly spaced local minima. A search can settle in a basin away from the global minimum.",
    evaluate: (x, y) => 20 + (x ** 2 - 10 * Math.cos(2 * Math.PI * x))
      + (y ** 2 - 10 * Math.cos(2 * Math.PI * y)),
    bounds: Object.freeze([-5.12, 5.12]),
    optimum: Object.freeze({ position: Object.freeze([0, 0]), fitness: 0 }),
  }),
  rosenbrock: Object.freeze({
    name: "Rosenbrock",
    equation: "f(x,y) = (1−x)² + 100(y−x²)²",
    description: "A narrow curved valley. Finding the valley can be easier than following it to the global minimum.",
    evaluate: (x, y) => (1 - x) ** 2 + 100 * (y - x ** 2) ** 2,
    bounds: Object.freeze([-2.048, 2.048]),
    optimum: Object.freeze({ position: Object.freeze([1, 1]), fitness: 0 }),
  }),
});

export function getBenchmark(name) {
  if (!Object.hasOwn(benchmarks, name)) {
    throw new RangeError("Choose a supported optimization function.");
  }
  return benchmarks[name];
}
