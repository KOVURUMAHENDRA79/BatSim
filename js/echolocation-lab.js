import { BAT_SHAPE } from "./canvas-renderer.js";
import { drawEchoes, EchoField, pulseInterval, relativeFrequency, relativeLoudness, SAMPLE_LIMIT, SOURCE_LIMIT } from "./echolocation.js";

const conceptRange = Object.freeze({ minFrequency: 0, maxFrequency: 1, initialLoudness: 1 });
export const conceptDefaults = Object.freeze({ frequency: 0.45, loudness: 0.8, pulseRate: 0.55 });

export function waveformPath(channel, value) {
  if (channel === "pulse") {
    let path = "M0 39";
    const spacing = pulseInterval(value) / 14;
    if (Number.isFinite(spacing)) {
      for (let x = 8; x < 230; x += spacing) path += `H${x.toFixed(2)}v-26h5v26`;
    }
    return path + "H240";
  }
  const cycles = channel === "frequency" ? 1.5 + 6 * value : 3;
  const amplitude = channel === "loudness" ? 19 * value : 16;
  let path = "";
  for (let x = 0; x <= 240; x += 2) {
    const y = 26 - amplitude * Math.sin(2 * Math.PI * cycles * x / 240);
    path += `${x ? "L" : "M"}${x} ${y.toFixed(2)}`;
  }
  return path;
}

export function conceptAnimation(canvas, values) {
  const ctx = canvas.getContext("2d");
  const shape = new Path2D(BAT_SHAPE);
  const field = new EchoField();
  const source = [{ id: 1, position: [0, 0], ...values }];
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  let active = false;
  let visible = false;
  let paused = false;
  let frame = null;
  let previous = null;
  let time = 0;

  function schedule() {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    previous = null;
    if (active && visible && !document.hidden) frame = requestAnimationFrame(draw);
  }

  function draw(stamp) {
    frame = null;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const moving = !reduced.matches && !paused;
    if (moving && previous !== null) time += Math.min(stamp - previous, 100);
    previous = stamp;
    const center = [width / 2, height / 2];
    const camera = { bounds: [0, 1], scale: Math.min(width * 3, height * 4), toScreen: () => center };
    field.configure(1, "selected", 1);
    field.advance(time, source, conceptRange, 1, moving);
    if (reduced.matches && values.pulseRate > 0) {
      // A stationary example preserves the slider mappings without expanding rings.
      drawEchoes(ctx, [{ ...source[0], radius: 0.085, remaining: 1150, density: values.frequency }], camera, 1, 1);
    } else {
      drawEchoes(ctx, field.waves, camera, 1, 1);
    }
    ctx.save();
    ctx.translate(...center);
    ctx.scale(19, 19 * (reduced.matches ? 1 : 1 + 0.18 * Math.sin(time / 140)));
    ctx.fillStyle = "#8de5f4";
    ctx.fill(shape);
    ctx.restore();
    if (moving) frame = requestAnimationFrame(draw);
  }

  new ResizeObserver(schedule).observe(canvas);
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; schedule(); }).observe(canvas);
  reduced.addEventListener("change", () => { field.clear(); schedule(); });
  document.addEventListener("visibilitychange", schedule);
  return {
    activate(enabled) { active = enabled; schedule(); },
    pause(enabled) { paused = enabled; schedule(); },
    refresh() {
      Object.assign(source[0], values);
      if (values.pulseRate === 0) field.clear();
      // Explorer waves are illustrations, so slider edits can reshape them immediately.
      for (const wave of field.waves) {
        wave.density = values.frequency;
        wave.loudness = values.loudness;
      }
      schedule();
    },
  };
}

function setText(node, value) {
  if (node.textContent !== value) node.textContent = value;
}

export function createEchoLab(root, form, { select, setEchoSettings, format }) {
  const find = (selector) => root.querySelector(selector);
  const picker = find("#lab-bat");
  const info = find("#lab-source");
  const workbench = find("#concept-workbench");
  const modes = [...root.querySelectorAll("[data-lab-mode]")];
  const sliders = [...workbench.querySelectorAll("[data-concept]")];
  const cards = [...root.querySelectorAll("[data-signal]")].map((node) => ({
    node, key: node.dataset.signal, value: node.querySelector("strong"),
    reference: node.querySelector(".signal-reference"), relative: node.querySelector(".signal-relative"),
    trace: node.querySelector(".scope-trace"), progress: node.querySelector("progress"), last: null,
  }));
  const summary = document.querySelector("#echo-summary");
  const diagnostics = find("#proposal-details");
  const counts = [...diagnostics.querySelectorAll("[data-count]")];
  const diagnosticTitle = find("#diagnostic-title");
  const grid = find("#signal-grid");
  const selection = find("#lab-selection");
  const values = { ...conceptDefaults };
  const demo = conceptAnimation(find("#concept-canvas"), values);
  let mode = "live";
  let result = null;
  let settings = null;
  let selected = null;
  let options;
  let status = "idle";

  function renderSourceCount() {
    const count = result?.population.length ?? 0;
    const cap = options.mode === "all" ? SOURCE_LIMIT : SAMPLE_LIMIT;
    let sourceLabel = count ? `${Math.min(count, cap)} of ${count} wave sources` : `Up to ${cap} wave sources`;
    if (options.mode === "selected") sourceLabel = selected ? `Bat #${selected} waves` : "Select a wave source";
    setText(summary, options.waves ? sourceLabel : "Waves off");
  }

  function render() {
    if (!root.open) return;
    const count = result?.population.length ?? 0;
    const live = mode === "live";
    const bat = live ? result?.population[selected - 1] : values;
    const config = live ? settings : conceptRange;
    setText(info, !live ? "Educational concept demonstration — independent of the optimization engine."
      : bat ? `Bat #${bat.id} · Fitness ${format(bat.fitness)} · Iteration ${result.iteration} · ${status}`
      : count ? "Select a bat to see its current parameters and fitness." : "Start or step the simulation, then select a bat to inspect its signals.");
    grid.hidden = !bat;
    for (const card of cards) {
      card.node.hidden = !options[card.key];
      if (!bat || card.node.hidden) continue;
      let value, relative, reference, caption;
      if (card.key === "frequency") {
        value = bat.frequency;
        relative = relativeFrequency(value, config.minFrequency, config.maxFrequency);
        reference = `Range ${format(config.minFrequency)} – ${format(config.maxFrequency)}`;
        caption = config.minFrequency === config.maxFrequency ? "Fixed range" : `${Math.round(relative * 100)}% of range`;
      } else if (card.key === "loudness") {
        value = bat.loudness;
        relative = relativeLoudness(value, config.initialLoudness);
        reference = live ? `Initial loudness ${format(config.initialLoudness)}` : "Amplitude scale 0 – 1";
        caption = config.initialLoudness ? `${Math.round(relative * 100)}% ${live ? "of initial" : "of scale"}` : "Zero initial loudness";
        card.progress.value = relative;
      } else {
        value = relative = bat.pulseRate;
        reference = live ? `Initial pulse parameter ${format(config.initialPulseRate)} · ${Math.round(100 * value)}% rate` : `${Math.round(100 * value)}% of scale`;
        caption = value > 0 ? `${(pulseInterval(value) / 1000).toFixed(2)} visual s` : "No emissions";
      }
      setText(card.value, format(value));
      setText(card.reference, reference);
      setText(card.relative, caption);
      if (relative !== card.last) {
        card.trace.setAttribute("d", waveformPath(card.key, relative));
        card.last = relative;
      }
    }
    diagnostics.hidden = !live;
    if (live && diagnostics.open) {
      setText(diagnosticTitle, result?.diagnostics ? `Proposal counts · Iteration ${result.iteration}` : "Run an iteration to inspect its proposals.");
      for (const node of counts) setText(node, String(result?.diagnostics?.[node.dataset.count] ?? "—"));
    }
  }

  function readOptions() {
    const f = form.elements;
    options = { mode: f.mode.value, intensity: Number(f.intensity.value) / 100 };
    for (const key of ["waves", "frequency", "loudness", "pulse"]) options[key] = f[key].checked;
    setEchoSettings(options);
    renderSourceCount();
    render();
  }
  form.addEventListener("input", readOptions);
  // The native reset action restores values after dispatching its event.
  form.addEventListener("reset", () => requestAnimationFrame(readOptions));
  picker.addEventListener("change", () => select(Number(picker.value) || null));
  diagnostics.addEventListener("toggle", render);
  function switchMode(next) {
    mode = next;
    for (const button of modes) button.setAttribute("aria-pressed", String(button.dataset.labMode === mode));
    workbench.hidden = mode === "live";
    selection.hidden = mode !== "live";
    demo.activate(root.open && mode === "concept");
    render();
  }
  for (const button of modes) button.addEventListener("click", () => switchMode(button.dataset.labMode));
  root.addEventListener("toggle", (event) => { if (event.target === root) switchMode(mode); });
  function refreshConcept() {
    for (const input of sliders) {
      values[input.dataset.concept] = Number(input.value);
      input.parentElement.querySelector("output").value = input.value;
    }
    demo.refresh();
    render();
  }
  for (const input of sliders) input.addEventListener("input", refreshConcept);
  find("#concept-reset").addEventListener("click", () => {
    for (const input of sliders) input.value = conceptDefaults[input.dataset.concept];
    refreshConcept();
  });
  const play = find("#concept-play");
  play.addEventListener("click", () => {
    const paused = play.getAttribute("aria-pressed") === "false";
    play.setAttribute("aria-pressed", String(paused));
    setText(play, paused ? "Resume animation" : "Pause animation");
    demo.pause(paused);
  });
  readOptions();

  return {
    select(id) {
      selected = id;
      picker.value = id === null ? "" : String(id);
      renderSourceCount();
      if (mode === "live") render();
    },
    update(update) {
      const count = update.result?.population.length ?? 0;
      if (count !== (result?.population.length ?? 0)) {
        picker.replaceChildren(new Option("Select bat", ""));
        if (count) picker.append(...update.result.population.map(({ id }) => new Option(`Bat #${id}`, String(id))));
        picker.disabled = !count;
      }
      result = update.result;
      settings = update.settings;
      status = update.status;
      renderSourceCount();
      if (mode === "live") render();
    },
  };
}

