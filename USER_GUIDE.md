# BatSim user guide

## Launch and choose a benchmark

On Windows, run [Start_BatSim.bat](Start_BatSim.bat) with Python 3.8 or newer installed. The console prints the address and opens your default browser. Stop it with **Ctrl+C**. You can also follow the [manual server instructions](README.md#run-locally).

In **Simulator → Algorithm Parameters**, choose **Sphere** for a smooth bowl, **Rastrigin** for many local minima, or **Rosenbrock** for a narrow curved valley. The objective scores each position. Smaller fitness is better within the same benchmark. A known unconstrained optimum can sit outside your custom search rectangle.

## Set up and run an experiment

1. Choose a preset such as **Standard Configuration** or **Quick Classroom Demo**, then set population and maximum iterations as needed.
2. In **Advanced Mode**, expand the relevant panels for frequency, loudness, pulse parameters, fixed seed, custom X/Y bounds, or optional early stops. **Manage configurations** can save named settings to your browser or import and export configuration JSON.
3. Use **Start** for continuous updates, **Pause** to freeze the run, and **Resume** to continue. **Step Forward** advances exactly one iteration, initializing first when idle. **Reset** clears the run and keeps the settings. Parameters lock while running or paused.
4. Read the captured seed and completion reason in the run results. Target and stagnation stops can finish ahead of the cap. Neither criterion establishes global optimality. Replay with the same recorded seed and settings.

## Explore positions and landscapes

- Open **Landscape settings** and choose **Heatmap**, **Contours**, or **Heatmap and contours**. Use the legend to read values and **Inspect sampled fitness** for a pointwise estimate from the cursor coordinates.
- Select **3D Fitness Landscape** to view the sampled surface. Z is linear in objective fitness. Drag or use the arrow keys to rotate, then use the zoom and reset controls. In 2D, drag to pan, scroll or pinch to zoom, or use the camera buttons.
- The cyan markers show bats, the gold diamond shows the best solution found, and the green target marks the known optimum when in bounds. Trails show accepted positions. Rendering can interpolate movement between accepted states.
- Hover, click, tap, or use **Select bat** to inspect accepted coordinates, velocity, and fitness. Open **Show Calculations** for a selected bat and advance one iteration to see its real draws, branch, candidate, objective evaluation, and acceptance decision. Escape clears the selection.
- The **Echolocation Laboratory** illustrates frequency with ring spacing, loudness with intensity, and pulse rate with visual emission intervals. **Live Algorithm Data** shows a selected bat’s values. **Concept Explorer** has independent sliders. Waves are silent, are capped for readability, and have no effect on optimization.

## Read and export results

- **Convergence Graph** records initialization at iteration zero and each completed iteration. The best line can improve or stay flat. Average and worst lines summarize the accepted population. Toggle curves and choose linear or logarithmic-style display. Hover, tap, or use the focused chart’s arrow keys for individual values.
- **Fitness History**, **Fitness Distribution**, and **Search Diagnostics** show recorded values and proposal counts. A flat best line means the run found no better accepted value in that interval.
- **Optimization Results** offers **History CSV**, **Experiment JSON**, and **Chart PNG**. Partial runs are labeled. JSON includes the recorded seed and settings. Save downloads you want to keep beyond this browser session.

## Compare and repeat

In **Experiment Comparison Lab**, save a completed run or import a completed experiment JSON. The lab holds four runs. Compare curves within an objective and check the bounds, population, stopping rules, and budgets before interpreting differences. The evaluation axis includes initialization. The lab exports comparison CSV or JSON.

In **Repeated Experiments**, choose a configuration, base seed, and 3, 5, or 10 runs. The distinct seeds derive from the base seed. The batch budget is two million objective evaluations. **Cancel** retains completed runs, and the summary uses completed runs only. You can download the batch JSON.

## Present to a class

Use **Presentation mode** for the active simulator and convergence chart, and **Fullscreen** for larger display. If native fullscreen is unavailable, BatSim expands the app in the page. Exit fullscreen before leaving presentation mode with Escape or the exit control. Finish or reset an active run before loading a guided classroom demonstration. See the [5–7 minute demonstration guide](DEMO_GUIDE.md).

The surface and contours approximate the continuous function between samples. The simulator uses the full population for search and analytics even when visual markers, trails, or waves are sampled. Read the [QA report](QA_REPORT.md) for browser coverage.
