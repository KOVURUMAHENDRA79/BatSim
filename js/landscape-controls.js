import {getBenchmark} from "./optimization-functions.js";
import {color,fitnessAt,samplingCache} from "./landscape.js";

export function setupLandscapes(panel,initial,renderer,format,sample) {
  const form = panel.querySelector("#landscape-settings");
  const surfaceView = panel.querySelector("#surface-view");
  const canvas = panel.querySelector("#fitness-surface");
  const message = panel.querySelector("#surface-message");
  const plot = panel.querySelector(".plot-frame");
  const legend = panel.querySelector("#landscape-legend");
  const output = panel.querySelector("#fitness-reading");
  const info = document.querySelector("#benchmark-info");
  const inspectionPrompt = "Move the pointer over the search area to read fitness.";
  let benchmark = initial, result, best, selected, surface, settings, loading;
  const surfaceSample = samplingCache();

  function updateSurface(immediate=false) {
    if (surfaceView.hidden || !surface) return;
    const data = surfaceSample(benchmark,settings.resolution);
    const showOptimum = panel.querySelector("[data-plot-option=optimum]").getAttribute("aria-pressed")==="true";
    surface.update({data,benchmark,result,best,selected,settings,showOptimum},immediate);
    panel.querySelector("#surface-optimum").hidden = benchmark.outside || !showOptimum;
    const count = result?.population.length ?? 0;
    const markers = count>180 ? "Markers sample 180 of "+count+" bats. The selected bat is included.":count+" accepted bat positions";
    const text = benchmark.name+" · "+(result ? "Iteration "+result.iteration+" · " : "")+markers;
    const label = panel.querySelector("#surface-population");
    if (label.textContent!==text) label.textContent=text;
  }

  function renderLegend() {
    const is3d = !surfaceView.hidden;
    legend.hidden = !is3d && settings.mode==="grid";
    if (legend.hidden) return;
    const data = is3d ? surfaceSample(benchmark,settings.resolution) : sample(benchmark,129);
    const ramp = legend.querySelector("#fitness-ramp");
    ramp.hidden = !is3d && settings.mode==="contours";
    ramp.style.background = "linear-gradient(90deg,"+
      Array.from({length:5},(_,i)=>"rgb("+color(settings.palette,i/4).join(",")+")").join(",")+")";
    const levels = ramp.hidden
      ? Array.from({length:settings.density},(_,i)=>(i+1)/(settings.density+1))
      : [0,.25,.5,.75,1];
    legend.querySelector("#fitness-levels").replaceChildren(...levels.map(t=>{
      const item=document.createElement("span");
      item.textContent=format(fitnessAt(t,data,settings.scale));
      return item;
    }));
  }

  function resetInspection() {
    output.hidden = !settings.inspect || !surfaceView.hidden;
    if (output.textContent!==inspectionPrompt) output.textContent = inspectionPrompt;
  }

  function configure() {
    const f=form.elements;
    settings={mode:f.mode.value,palette:f.palette.value,scale:f.scale.value,opacity:+f.opacity.value,
      density:+f.density.value,labels:f.labels.checked,inspect:f.inspect.checked,
      resolution:+f.resolution.value,wireframe:f.wireframe.checked};
    panel.querySelector("#contour-levels").value=settings.density;
    renderer.setLandscape(settings);
    resetInspection();
    renderLegend();
    updateSurface(true);
  }

  function setBenchmark(next) {
    benchmark=next;
    const [a,b,c=a,d=b]=next.bounds;
    const [x,y]=next.optimum.position;
    const [low,high]=getBenchmark(next.name.toLowerCase()).bounds;
    info.replaceChildren(...[next.name,next.equation,next.description,
      "Recommended X and Y ["+low+", "+high+"]","Configured X ["+a+", "+b+"] · Y ["+c+", "+d+"]",
      "Unconstrained optimum ("+x+", "+y+") · Fitness "+next.optimum.fitness+(next.outside?" · Outside configured bounds":"")].map(text=>{
      const p=document.createElement("p");p.textContent=text;return p;
    }));
    resetInspection();
    renderLegend();
    updateSurface(true);
  }

  async function switchView(enable) {
    plot.hidden=enable;
    surfaceView.hidden=!enable;
    resetInspection();
    panel.querySelector("#view-2d").setAttribute("aria-pressed",String(!enable));
    panel.querySelector("#view-3d").setAttribute("aria-pressed",String(enable));
    const toolbar=panel.querySelector("#plot-toolbar");
    toolbar.classList.toggle("surface-mode",enable);
    renderLegend();
    if (!enable) {surface?.hide();return;}
    if (!surface) {
      message.hidden=false;
      message.textContent="Loading the 3D surface…";
      try {
        loading ??= import("./landscape-3d.js?v=11");
        const {createSurface}=await loading;
        if (surfaceView.hidden) return;
        surface ??= createSurface(canvas);
        message.hidden=false;
        message.textContent="X, Y and Z each use their own display range. Z is linear in objective fitness.";
        canvas.hidden=false;
      } catch {
        loading=null;
        canvas.hidden=true;
        message.hidden=false;
        message.textContent="3D rendering is unavailable. Select 2D Simulation to continue.";
      }
    }
    updateSurface(true);
  }

  form.addEventListener("input",configure);
  form.addEventListener("reset",()=>requestAnimationFrame(configure));
  form.addEventListener("submit",event=>event.preventDefault());
  panel.querySelector("#view-2d").onclick=()=>switchView(false);
  panel.querySelector("#view-3d").onclick=()=>switchView(true);
  panel.querySelector("#surface-in").onclick=()=>surface?.changeZoom(1.2);
  panel.querySelector("#surface-out").onclick=()=>surface?.changeZoom(1/1.2);
  panel.querySelector("#surface-reset").onclick=()=>surface?.reset();
  configure();
  setBenchmark(initial);
  return {
    setBenchmark,
    inspect(point) {
      if (!point) {resetInspection();return;}
      output.textContent="Sampled location · X "+format(point[0])+" · Y "+format(point[1])+" · Fitness "+format(benchmark.evaluate(...point));
    },
    update(next,globalBest,id,immediate) {result=next;best=globalBest;selected=id;updateSurface(immediate);},
  };
}

