import { benchmarkView, defaults, runSummary } from "./algorithm-config.js";
import { createParameterControls, setupPreviews } from "./parameter-controls.js";
import { setupEducation } from "./education.js";
import { setupAnalytics } from "./analytics-view.js";
import { getBenchmark } from "./optimization-functions.js";
import { createSimulation } from "./simulation.js";
import { createSimulationView } from "./simulation-view.js";
import { setupExperimentLab } from "./experiment-lab.js";
import { setupClassroom } from "./classroom.js";
import { mountPresentation } from "./presentation.js";
import { setupFullscreen } from "./fullscreen.js";

const menuButton = document.querySelector("#menu-toggle");
const navigation = document.querySelector("#primary-navigation");
const navigationLinks = [...navigation.querySelectorAll("a:not(.button)")];
const destinations = [
  ...navigationLinks.map(link=>[document.getElementById(link.hash.slice(1)),link.hash]),
  ...["nature","classroom","applications","study-resources"].map(id=>[document.getElementById(id),"#how-it-works"]),
];
const configurationPanel = document.querySelector("#parameters-panel");
const compactWorkspace = matchMedia("(max-width: 760px)");
configurationPanel.open = !compactWorkspace.matches;
compactWorkspace.addEventListener("change", event=>{
  if (!configurationPanel.closest(".presenting") && !configurationPanel.contains(document.activeElement)) {
    configurationPanel.open = !event.matches;
  }
});
const mobileLayout = window.matchMedia("(max-width: 1080px)");

function setMenuOpen(open) {
  navigation.classList.toggle("is-open", open);
  menuButton.setAttribute("aria-expanded", String(open));
  menuButton.setAttribute("aria-label", open ? "Close navigation" : "Open navigation");
}

menuButton.addEventListener("click", () => {
  setMenuOpen(menuButton.getAttribute("aria-expanded") !== "true");
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && menuButton.getAttribute("aria-expanded") === "true") {
    setMenuOpen(false);
    menuButton.focus();
  }
});

mobileLayout.addEventListener("change", () => setMenuOpen(false));

navigation.addEventListener("click", (event) => {
  const link = event.target.closest("a");
  if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  setMenuOpen(false);

  const destination = document.getElementById(link.hash.slice(1));
  const focusTarget = (destination.matches("h1,h2,h3") ? destination : destination.querySelector("h1, h2, h3")) || document.querySelector("#main");
  focusTarget.setAttribute("tabindex", "-1");
  // Preserve native hash scrolling while moving focus to the destination.
  window.requestAnimationFrame(() => focusTarget.focus({ preventScroll: true }));
});

const header = document.querySelector(".site-header");
let scrollFrame = 0;

function updateCurrentLink() {
  scrollFrame = 0;
  const threshold = header.offsetHeight + 36;
  let active = "#home";
  let closest = -Infinity;
  for (const [destination,hash] of destinations) {
    const top = destination.getBoundingClientRect().top;
    if (top <= threshold && top >= closest) {closest=top;active=hash;}
  }
  if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2) active="#about";
  for (const link of navigationLinks) {
    if (link.hash===active) link.setAttribute("aria-current","location");
    else link.removeAttribute("aria-current");
  }
}

function requestNavigationUpdate() {
  if (!scrollFrame) scrollFrame = window.requestAnimationFrame(updateCurrentLink);
}

window.addEventListener("scroll", requestNavigationUpdate, { passive: true });
window.addEventListener("resize", requestNavigationUpdate);
updateCurrentLink();

const parameters = document.querySelector("#parameters");
const { objective, speed } = parameters.elements;
const simulationPanel = document.querySelector("#simulation-panel");
const simulationView = createSimulationView(simulationPanel, getBenchmark(objective.value), formatNumber, id=>simulation.traceBat(id));
const expandedView = setupFullscreen(
  simulationPanel,
  document.querySelector("#fullscreen"),
  document.querySelector("#expanded-simulation"),
  document.querySelector("#fullscreen-feedback")
);
const simulation = createSimulation(renderSimulation);
const plotEmpty = document.querySelector("#plot-empty");
const statusBadge = document.querySelector("#simulation-status");
const phaseBadge = document.querySelector("#algorithm-phase");
const runGuidance = document.querySelector("#run-guidance");
const runFeedback = document.querySelector("#run-feedback");
const progress = document.querySelector("#algorithm-progress");
const progressValue = document.querySelector("#progress-value");
const analytics = setupAnalytics(formatNumber);
const activityLog = document.querySelector("#activity-log");
const emptyActivity = activityLog.firstElementChild;
const metrics = [...document.querySelectorAll(".metric-list dd")];
const buttons = {
  start: document.querySelector("#start-run"),
  pause: document.querySelector("#pause-run"),
  resume: document.querySelector("#resume-run"),
  step: document.querySelector("#step-run"),
  reset: document.querySelector("#reset-run"),
};
const statusLabels = { idle: "Not started", running: "Running", paused: "Paused", completed: "Completed" };
const statusGuidance = {
  idle: "Step Forward initializes the population and advances one iteration.",
  running: "Animation speed can change during the run.",
  paused: "Step Forward advances one iteration. Reset unlocks the search parameters.",
  completed: "Start begins a new run with the current parameters.",
};
const activityLimit = 8;
let activeStatus;
let lastResult = null;
let lastDomain = "";
let snapshot = null;
function showDomain(config) {
  const domain = benchmarkView(config);
  const key = [domain.name,...domain.bounds].join("/");
  if (key !== lastDomain) { simulationView.setBenchmark(domain); lastDomain = key; }
}
const editor = createParameterControls(parameters,c => { if(simulation.status === "idle") showDomain(c); });
setupPreviews();
const experiments = setupExperimentLab(analytics.record, editor.read, formatNumber);
setupClassroom((configuration, landscape)=>{
  if (simulation.status==="running" || simulation.status==="paused") throw Error("Reset or finish the current run before loading a demonstration.");
  editor.apply(configuration);
  const mode=document.querySelector("#landscape-settings [name=mode]");
  mode.value=landscape;
  mode.dispatchEvent(new Event("input",{bubbles:true}));
  document.getElementById("view-2d").click();
});
mountPresentation(expandedView);
for (const id of ["copy-seed","copy-config"]) document.getElementById(id).onclick = async () => {
  if (!snapshot) return;
  const text = id === "copy-seed" ? String(snapshot.seed) : runSummary(snapshot);
  const feedback = document.getElementById("copy-feedback");
  try { await navigator.clipboard.writeText(text); feedback.textContent = "Copied."; }
  catch { feedback.textContent = "Clipboard unavailable. Select the text above to copy."; }
};


function getSettings() {
  try { return editor.read(); } catch (e) {
    runFeedback.hidden = false;
    runFeedback.textContent = e.message;
    if(expandedView.active) runFeedback.textContent += " Exit expanded view to edit.";
    return null;
  }
}

function formatNumber(value) {
  const magnitude = Math.abs(value);
  if (value === 0) return "0";
  if (magnitude < 0.001 || magnitude >= 10000) return value.toExponential(3);
  return String(Number(value.toFixed(4)));
}

function addActivity(message) {
  emptyActivity.remove();
  const entry = document.createElement("li");
  entry.textContent = message;
  activityLog.prepend(entry);
  if (activityLog.children.length > activityLimit) activityLog.lastElementChild.remove();
}

function updateControls(status) {
  const focusedButton = document.activeElement;
  const locked = status === "running" || status === "paused";
  editor.setLocked(locked);

  buttons.start.disabled = locked;
  buttons.pause.disabled = status !== "running";
  buttons.resume.disabled = status !== "paused";
  buttons.step.disabled = status !== "idle" && status !== "paused";
  buttons.reset.disabled = status === "idle";

  if (focusedButton?.disabled && Object.values(buttons).includes(focusedButton)) {
    const nextButton = status === "running" ? buttons.pause
      : status === "paused" ? buttons.resume
      : buttons.start;
    nextButton.focus({ preventScroll: true });
  }
}

function renderSimulation(update) {
  const { status, result, events } = update;
  if (snapshot !== update.settings) {
    snapshot = update.settings;
    if(snapshot) showDomain(snapshot);
    else { try {showDomain(editor.read());} catch {showDomain(defaults);} }
    document.getElementById("run-summary").textContent = snapshot ? runSummary(snapshot) : "Start or step to capture a configuration.";
    for(const id of ["copy-seed","copy-config"]) document.getElementById(id).disabled = !snapshot;
    document.getElementById("copy-feedback").textContent = "";
  }
  simulationView.update(update, statusLabels[status]);
  analytics.update(update);
  experiments.update();
  if(result?.completed) document.querySelector("#plot-completion").textContent = result.completionReason;
  if (activeStatus !== status) {
    statusBadge.textContent = statusLabels[status];
    statusBadge.dataset.state = status;
    phaseBadge.dataset.state = status;
    runGuidance.textContent = status === "completed" ? result.completionReason + ". Start begins a new run." : statusGuidance[status];
    updateControls(status);
    activeStatus = status;
  }
  phaseBadge.textContent = status !== "running" ? statusLabels[status]
    : result.iteration ? `Iteration ${result.iteration}` : "Initialized";

  if (!result || (result !== lastResult && result.iteration === 0)) {
    activityLog.replaceChildren(emptyActivity);
    runFeedback.hidden = true;
  }
  for (const message of events) addActivity(message);

  if (result !== lastResult || !result) {
    const iterationProgress = result ? result.iteration * 100 / result.maxIterations : 0;
    const values = result ? {
      iteration: `${result.iteration} / ${result.maxIterations}`,
      bestFitness: formatNumber(simulationView.best.fitness),
      bestX: formatNumber(simulationView.best.position[0]),
      bestY: formatNumber(simulationView.best.position[1]),
      averageFitness: formatNumber(result.averageFitness),
      activeBats: String(result.population.length),
      averageLoudness: formatNumber(result.averageLoudness),
      averagePulseRate: formatNumber(result.averagePulseRate),
      executionTime: result.elapsedMs >= 1000 ? `${(result.elapsedMs / 1000).toFixed(2)} s`
        : `${result.elapsedMs.toFixed(2)} ms`,
    } : {};
    for (const metric of metrics) metric.textContent = values[metric.id] ?? "—";
    progress.value = iterationProgress;
    progressValue.textContent = result ? `${Math.floor(iterationProgress)}%` : "—";
    progress.setAttribute("aria-valuetext", result
      ? `${result.iteration} of ${result.maxIterations} iterations` : "Not started");
    plotEmpty.hidden = Boolean(result);
    lastResult = result;
  }
}

speed.addEventListener("change", () => simulation.setSpeed(Number(speed.value)));

buttons.start.addEventListener("click", () => {
  const settings = getSettings();
  if (settings) {
    simulation.setSpeed(Number(speed.value));
    simulation.start(settings);
  }
});
buttons.pause.addEventListener("click", simulation.pause);
buttons.resume.addEventListener("click", simulation.resume);
buttons.step.addEventListener("click", () => {
  const settings = simulation.status === "idle" ? getSettings() : null;
  if (settings || simulation.status === "paused") simulation.step(settings);
});
buttons.reset.addEventListener("click", simulation.reset);

setupEducation();
simulation.reset();

