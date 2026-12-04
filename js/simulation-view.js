import { samplingCache } from "./landscape.js";
import { setupLandscapes } from "./landscape-controls.js";
import { setupTraceInspector } from "./education.js";
import { createCanvasRenderer } from "./canvas-renderer.js";
import { createEchoLab } from "./echolocation-lab.js";

export function createSimulationView(panel, initialBenchmark, formatNumber, requestTrace) {
  const canvas = panel.querySelector("#search-space");
  const inspector = panel.querySelector(".bat-inspector");
  const picker = inspector.querySelector("#inspect-bat");
  const clear = inspector.querySelector("#clear-inspection");
  const target = inspector.querySelector("#inspector-target");
  const fields = [...inspector.querySelectorAll("[data-bat-value]")];
  const zoomLevel = panel.querySelector("#zoom-level");
  const objectiveName = panel.querySelector("#plot-objective");
  const statusText = panel.querySelector("#plot-status");
  const iteration = panel.querySelector("#plot-iteration");
  const population = panel.querySelector("#plot-population");
  const bestFitness = panel.querySelector("#plot-best-fitness");
  const completion = panel.querySelector("#plot-completion");
  let benchmark = initialBenchmark;
  let result = null;
  let selectedId = null;
  let hoverId = null;

  function setText(element, text) {
    if (element.textContent !== text) element.textContent = text;
  }

  function updateCanvasLabel() {
    const [min, max, minY=min, maxY=max] = benchmark.bounds;
    const count = result?.population.length;
    canvas.setAttribute("aria-label", `${benchmark.name} search plot. X bounds are ${min} to ${max}. Y bounds are ${minY} to ${maxY}.`
      + (count ? ` The plot shows ${count} bats and the best solution found.` : " The population is empty."));
  }

  function renderInspector() {
    const id = selectedId ?? hoverId;
    const bat = result?.population[id - 1];
    const mode = selectedId ? "Selected" : "Hovering over";
    setText(target, bat ? `${mode} bat #${bat.id}` : "Hover over a bat or select one.");
    const values = bat && {
      x: bat.position[0],
      y: bat.position[1],
      vx: bat.velocity[0],
      vy: bat.velocity[1],
      frequency: bat.frequency,
      loudness: bat.loudness,
      pulseRate: bat.pulseRate,
      fitness: bat.fitness,
      distance: Math.hypot(
        bat.position[0] - benchmark.optimum.position[0],
        bat.position[1] - benchmark.optimum.position[1],
      ),
    };
    for (const field of fields) setText(field, values ? formatNumber(values[field.dataset.batValue]) : "—");
  }

  function inspect(selected, hovered) {
    if (selectedId !== selected) lab.select(selected);
    if (selectedId !== selected) landscapes.update(result,renderer.best,selected,true);
    calculation.select(selected);
    selectedId = selected;
    hoverId = hovered;
    picker.value = selected === null ? "" : String(selected);
    clear.disabled = selected === null;
    renderInspector();
  }

  const calculation = setupTraceInspector(inspector,requestTrace);
  const sample = samplingCache();
  const renderer = createCanvasRenderer({
    canvas, benchmark, format: formatNumber, onInspect: inspect, landscapeSample: sample,
    onFitness: point=>landscapes.inspect(point),
    onCamera: (zoom) => setText(zoomLevel, Math.round(zoom * 100) + "%"),
  });
  const landscapes = setupLandscapes(panel,benchmark,renderer,formatNumber,sample);
  const lab = createEchoLab(document.querySelector("#echo-lab"), panel.querySelector("#echo-options"), {
    select: renderer.select, setEchoSettings: renderer.setEchoSettings, format: formatNumber,
  });

  for (const button of panel.querySelectorAll("[data-plot-option]")) {
    button.addEventListener("click", () => {
      const enabled = button.getAttribute("aria-pressed") !== "true";
      const option = button.dataset.plotOption;
      button.setAttribute("aria-pressed", String(enabled));
      renderer.setOption(option, enabled);
      if (option === "optimum") {
        panel.querySelector("#optimum-legend").hidden = !enabled || benchmark.outside;
        landscapes.update(result,renderer.best,selectedId,true);
      }
    });
  }
  panel.querySelector("#zoom-in").addEventListener("click", () => renderer.zoom(1.3));
  panel.querySelector("#zoom-out").addEventListener("click", () => renderer.zoom(1 / 1.3));
  panel.querySelector("#reset-camera").addEventListener("click", renderer.resetCamera);
  panel.querySelector("#trail-length").addEventListener("change", (event) => renderer.setTrailLimit(Number(event.target.value)));
  picker.addEventListener("change", () => renderer.select(Number(picker.value) || null));
  clear.addEventListener("click", () => {
    renderer.select(null);
    picker.focus({ preventScroll: true });
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && (selectedId !== null || hoverId !== null)) renderer.select(null);
  });

  updateCanvasLabel();

  return {
    get best() { return renderer.best; },
    update(update, statusLabel) {
      const previous = result;
      result = update.result;
      renderer.update(update);
      lab.update(update);
      calculation.update(update);
      landscapes.update(result,renderer.best,selectedId,update.status!=="running");
      statusText.dataset.state = update.status;
      setText(statusText, statusLabel);
      completion.hidden = update.status !== "completed";

      if (result === previous) return;
      if (result?.population.length !== previous?.population.length) {
        picker.replaceChildren(new Option("Select bat", ""));
        if (result) {
          const choices = result.population.map(({ id }) => new Option(`Bat #${id}`, String(id)));
          picker.append(...choices);
        }
        picker.disabled = !result;
        updateCanvasLabel();
      }
      setText(iteration, result ? `${result.iteration} / ${result.maxIterations}` : "—");
      setText(population, result ? String(result.population.length) : "—");
      setText(bestFitness, result ? formatNumber(renderer.best.fitness) : "—");
      if (selectedId !== null || hoverId !== null) renderInspector();
    },
    setBenchmark(nextBenchmark) {
      benchmark = nextBenchmark;
      renderer.setBenchmark(benchmark);
      landscapes.setBenchmark(benchmark);
      panel.querySelector('#outside-optimum').hidden = !benchmark.outside;
      panel.querySelector('#optimum-legend').hidden = benchmark.outside || panel.querySelector('[data-plot-option=optimum]').getAttribute('aria-pressed') !== 'true';
      setText(objectiveName, benchmark.name);
      updateCanvasLabel();
    },
  };
}
