# BatSim – Interactive Bat Algorithm Optimization Simulator

BatSim is a browser-based simulator for learning Nature Inspired Computing. It connects the Bat Algorithm’s equations to candidate movement, accepted positions, and measured optimization results. Choose a benchmark and iteration budget, then watch a seeded search or inspect it one iteration at a time.

![BatSim desktop simulator with the search plot and run statistics](screenshots/batsim-phase10-simulator-desktop.jpg)

## How the search works

Real bats use echoes to sense their surroundings. The Bat Algorithm borrows the ideas of frequency, loudness, and pulse rate to control a population of trial solutions. BatSim samples a frequency, generates a bounded flight or a local walk near the iteration-start best, and evaluates the resulting candidate. Acceptance requires improved fitness for that bat and a random draw below its loudness. Accepted moves update loudness and pulse rate. Lower fitness is better.

BatSim uses a reproducible 2D variant with rectangular clamping, shared iteration-start snapshots, strict per-bat improvement checks, and optional early stopping. The echo rings and waveforms illustrate algorithm parameters. The visualization is silent and has no effect on search decisions.

## Features

- Run, pause, resume, or single-step experiments with presets, custom bounds, and replayable seeds.
- Explore accepted positions, trails, heatmaps, contours, and an interactive 3D landscape.
- Inspect individual bats and the actual arithmetic of a completed iteration.
- Read convergence, fitness distributions, parameter history, and proposal diagnostics. Export CSV, JSON, or a PNG of the convergence chart.
- Compare completed experiments, run repeated trials, and teach with equations, calculators, a worked example, guided demos, a quiz, and presentation mode.

## Benchmarks

| Function | Objective in two dimensions | Default interval on each axis | Known unconstrained minimum |
| --- | --- | --- | --- |
| Sphere | x² + y² | [−5.12, 5.12] | (0, 0) → 0 |
| Rastrigin | 20 + x² + y² − 10 cos(2πx) − 10 cos(2πy) | [−5.12, 5.12] | (0, 0) → 0 |
| Rosenbrock | (1 − x)² + 100(y − x²)² | [−2.048, 2.048] | (1, 1) → 0 |

## Run locally

Download or clone the project. On Windows with Python 3.8 or newer, double-click [Start_BatSim.bat](Start_BatSim.bat). It starts or reuses a loopback server, opens your default browser, and prints the URL. If another service occupies port 8000, the launcher reports the alternate port. Stop the server with **Ctrl+C** in its original console.

You can also run a static server from the project directory.

```sh
python -m http.server 8000 --bind 127.0.0.1
```

Open [http://127.0.0.1:8000/](http://127.0.0.1:8000/) in a modern browser. Use HTTP or HTTPS so the browser can load JavaScript modules.

## Reproduce an experiment

1. In **Advanced Mode**, enable **Fixed seed** and enter an unsigned decimal seed from 0 through 4294967295.
2. Keep the same benchmark, bounds, population, coefficients, iteration cap, and optional stopping rules.
3. Run the experiment and download **Experiment JSON** from **Optimization Results**. It includes the actual seed, configuration, diagnostics, and history.
4. To replay an automatically seeded run, use its recorded actual seed with **Fixed seed** enabled. Playback speed and visualization choices leave the mathematical sequence unchanged. Engine timing varies.

## Stack and architecture

BatSim uses static HTML, CSS, JavaScript modules, Canvas 2D, SVG, and browser APIs. Icons and artwork are bundled locally. Python can serve the site locally and Node.js runs the tests. The site requires no build step or backend.

| Location | Responsibility |
| --- | --- |
| `index.html`, `css/`, `assets/` | Interface, responsive styling, illustration, and icons |
| `js/bat-algorithm.js`, `js/bat-math.js`, `js/optimization-functions.js` | Search engine, scalar equations, and benchmark evaluators |
| `js/simulation.js`, `js/algorithm-config.js`, `js/parameter-controls.js` | Run lifecycle, validation, reproducible seeds, and settings |
| `js/canvas-*.js`, `js/landscape*.js`, `js/echolocation*.js` | Accepted-state rendering, objective sampling, camera, and echo illustrations |
| `js/analytics*.js`, `js/charts.js`, `js/experiments.js` | History, charts, exports, comparison, and repeated trials |
| `js/education*.js`, `js/classroom.js`, `js/presentation.js` | Worked examples, calculators, and teaching controls |
| `tests/` | Engine baselines, state invariants, and frontend regression tests |

## Tests and guides

Run the suite with Node.js 22 or newer.

```sh
node --test
```

- [User guide](USER_GUIDE.md)
- [Classroom demonstration guide](DEMO_GUIDE.md)
- [Phase 11 QA report](QA_REPORT.md)

## Limitations

Search is stochastic. A target, stagnation stop, or iteration limit does not certify global optimality. A custom rectangle can exclude the known optimum. The 2D contours and 3D mesh approximate the function between grid samples. The 3D view draws up to 180 bat markers while analytics use the full population. Browser-local storage is subject to quota and availability, so export records you need to keep. See the QA report for verified browser and accessibility coverage.

## GitHub Pages

The release supports branch publishing from `main` and the repository root. A public URL will be listed here once deployment has been verified.

## Reference and credits

Xin-She Yang, *A New Metaheuristic Bat-Inspired Algorithm*, Nature Inspired Cooperative Strategies for Optimization, 2010, pp. 65–74. [Original paper](https://arxiv.org/abs/1004.4170)

Local Lucide icons include their [license and notices](assets/LUCIDE-LICENSE.txt).
