import { axes, decode, defaults, encode, generateSeed, presetName, presets, standard, validate } from "./algorithm-config.js";
import { getBenchmark } from "./optimization-functions.js";
import { library } from "./config-storage.js";

const definitions = {
  populationSize:["Population size",1,1000,1,"N candidate solutions are evaluated per iteration. Larger populations can cover more space at greater computational cost. Smaller populations cost less. Coverage alone gives no guarantee of improvement."],
  maxIterations:["Maximum iterations",1,10000,1,"The search stops by t = T. A larger T permits more proposals, a smaller T finishes sooner. Additional trials do not guarantee global convergence."],
  minFrequency:["Minimum frequency",0,5,.01,"fᵢ = f_min + (f_max − f_min)β with uniform β. Raising the lower bound removes lower frequencies. Lowering it admits smaller velocity increments. vᵢ gains (xᵢ − x_best)fᵢ, whose direction depends on the positions."],
  maxFrequency:["Maximum frequency",0,5,.01,"fᵢ = f_min + (f_max − f_min)β. Raising the upper bound permits larger increments in vᵢ += (xᵢ − x_best)fᵢ. Lowering it narrows the range. Equal bounds fix frequency. Direction depends on position and prior velocity."],
  initialLoudness:["Initial loudness",0,2,.01,"A₀ initializes every bat. Acceptance requires improved fitness and U < Aᵢ. Higher loudness also widens the local walk x_best + ε × mean(A). Lower values narrow it. Above one the random gate always passes, but fitness must still improve."],
  initialPulseRate:["Initial pulse parameter",0,1,.01,"r₀ initializes rᵢ and scales r₀(1 − exp(−γt)) on acceptance. Local search runs when U > rᵢ. Raising r₀ generally lowers that branch probability, lowering it raises it. The current rate depends on prior acceptances."],
  alpha:["Alpha (α)",0,1,.01,"A_next = α × Aᵢ on acceptance. Near one, loudness decays slowly. Near zero it drops quickly. Rejection leaves loudness unchanged."],
  gamma:["Gamma (γ)",0,5,.01,"r_next = r₀(1 − exp(−γt)) on acceptance. Higher γ approaches r₀ sooner, lower γ more slowly. At γ = 0 the update gives zero. Rejected proposals retain their rate."]
};
const descriptions=["Balanced starting values for a classroom run.","Fewer bats and iterations for a shorter demonstration.","A wider frequency range and slower loudness decay.","A narrower frequency range and lower initial loudness.","More candidates per iteration and a longer run.","Manually configured experiment."];
export function createParameterControls(form,onChange) {
  const f=form.elements;
  const feedback=document.querySelector("#settings-feedback");
  const sliders=new Map();
  let locked=false;
  let revision=0;
  for (const group of form.querySelectorAll("[data-fields]")) {
    for (const key of group.dataset.fields.split(" ")) {
      const [label,min,max,step,help]=definitions[key];
      const box=document.createElement("div");
      const limited=["minFrequency","maxFrequency","initialLoudness","gamma"].includes(key);
      box.innerHTML=`<label class="field" for="${key}">${label}<input id="${key}" name="${key}" type="number" min="${min}" ${limited?"":'max="'+max+'"'} step="${step===1?"1":"any"}" value="${standard[key]}"></label>
        <input class="config-slider" type="range" aria-label="${label} slider" min="${min}" max="${max}" step="${step}">
        <details class="parameter-help"><summary>About ${label.toLowerCase()}</summary><p><output></output> · ${help}</p></details>`;
      if(limited) box.insertAdjacentHTML("beforeend",`<small>Slider ${min}–${max}. Type for a wider range.</small>`);
      group.append(box);
      const slider=box.querySelector("input[type=range]");
      sliders.set(key,{slider,output:box.querySelector("output")});
      slider.addEventListener("input",()=>{f[key].value=slider.value;});
    }
  }
  const custom="Custom Configuration";
  for(const name of [...Object.keys(presets),custom]) f.preset.add(new Option(name,name));
  function describe() {
    document.querySelector("#preset-description").textContent=descriptions[f.preset.selectedIndex]+" "+f.populationSize.value+" bats · "+f.maxIterations.value+" iterations.";
  }
  function sync() {
    for(const [key,{slider,output}] of sliders) {
      const field=f[key];
      slider.value=field.value;
      slider.setAttribute("aria-valuetext",slider.value);
      output.value=definitions[key][0]+" = "+(field.value || "—");
    }
    for(let i=0;i<4;i++) f["bound"+i].disabled=locked || !f.customBounds.checked;
    f.target.disabled=locked || !f.useTarget.checked;
    f.patience.disabled=f.threshold.disabled=locked || !f.useStagnation.checked;
    describe();
  }
  function recommended() {
    const [a,b]=getBenchmark(f.objective.value).bounds;
    [a,b,a,b].forEach((v,i)=>f["bound"+i].value=v);
  }
  function read() {
    if(!/^\d+$/.test(f.seed.value)) throw Error("Enter the random seed as unsigned decimal digits.");
    const c=Object.fromEntries(Object.keys(standard).map(k=>[k,f[k].valueAsNumber]));
    return validate({...c,objective:f.objective.value,fixedSeed:f.fixedSeed.checked,seed:Number(f.seed.value),
      bounds:f.customBounds.checked ? Array.from({length:4},(_,i)=>f["bound"+i].valueAsNumber) : null,
      target:f.useTarget.checked?f.target.valueAsNumber:null,patience:f.useStagnation.checked?f.patience.valueAsNumber:null,
      threshold:f.useStagnation.checked?f.threshold.valueAsNumber:0});
  }
  function changed() {
    revision++;
    sync();
    try {const c=read();feedback.textContent="";onChange(c);} catch(e) {feedback.textContent=e.message;}
  }
  function apply(c) {
    validate(c);
    if(locked) throw Error("Reset the current run before changing its configuration.");
    for(const k of Object.keys(standard)) f[k].value=c[k];
    f.preset.value=presetName(c); f.objective.value=c.objective;
    f.seed.value=c.seed; f.fixedSeed.checked=c.fixedSeed; f.customBounds.checked=Boolean(c.bounds);
    axes(c).forEach((v,i)=>f["bound"+i].value=v);
    f.useTarget.checked=c.target!==null; f.target.value=c.target??0;
    f.useStagnation.checked=c.patience!==null; f.patience.value=c.patience??20; f.threshold.value=c.threshold;
    changed();
  }
  form.addEventListener("submit",e=>e.preventDefault());
  form.addEventListener("input",e=>{
    if(locked || e.target.type==="file" || [f.speed,f.saved,f.recordName].includes(e.target)) return;
    if(e.target===f.preset && Object.hasOwn(presets,f.preset.value)) {
      for(const [k,v] of Object.entries(presets[f.preset.value])) f[k].value=v;
    } else if(Object.hasOwn(standard,e.target.name) || e.target.classList.contains("config-slider")) f.preset.value=custom;
    if((e.target===f.objective || e.target===f.customBounds) && !f.customBounds.checked) recommended();
    changed();
  });
  for(const advanced of [true,false]) {
    document.querySelector(advanced?"#advanced-mode":"#basic-mode").onclick=()=>{
      for(const el of form.querySelectorAll("[data-advanced]")) el.hidden=!advanced;
      document.querySelector("#advanced-mode").setAttribute("aria-pressed",advanced);
      document.querySelector("#basic-mode").setAttribute("aria-pressed",!advanced);
    };
  }
  form.querySelector("#generate-seed").onclick=()=>{f.seed.value=generateSeed();f.fixedSeed.checked=true;changed();};
  form.querySelector("#restore-bounds").onclick=()=>{f.customBounds.checked=false;recommended();changed();};
  form.querySelector("#algorithm-defaults").onclick=()=>apply(defaults);
  const store=()=>library(window.localStorage);
  function refresh(name) {
    const names=store().names();
    f.saved.replaceChildren(new Option("Choose a saved configuration",""),...names.map(n=>new Option(n,n)));
    if(name) f.saved.value=name;
  }
  function failure(e) {feedback.textContent="Configuration error. "+e.message;}
  const file=form.querySelector("#config-file");
  file.onchange=async()=>{
    const selected=file.files[0], start=++revision;
    file.value="";
    if(!selected) return;
    try {
      if(selected.size>16384) throw Error("File exceeds 16 KB.");
      const config=decode(await selected.text());
      if(revision!==start || locked) throw Error("The configuration or run changed during import. Choose the file again.");
      apply(config);feedback.textContent="Configuration imported.";
    } catch(e){failure(e);}
  };
  for(const btn of form.querySelectorAll("[data-action]")) btn.onclick=()=>{
    if(locked) return;
    const name=f.recordName.value.trim(),saved=f.saved.value;
    try {
      switch(btn.dataset.action) {
        case "Save": store().save(name,read()); refresh(name); break;
        case "Load": apply(store().load(saved)); f.recordName.value=saved; break;
        case "Rename": store().rename(saved,name); refresh(name); break;
        case "Delete": if(!confirm("Delete saved configuration “"+saved+"”?"))return;store().delete(saved);refresh();break;
        case "Import": file.click();return;
        case "Export": {
          const url=URL.createObjectURL(new Blob([encode(read())],{type:"application/json"}));
          const a=document.createElement("a");a.href=url;a.download="batsim-configuration.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);break;
        }
      }
      feedback.textContent=btn.dataset.action+" complete.";
    } catch(e){failure(e);}
  };
  recommended();sync();
  try {refresh();} catch(e){failure(e);}
  return {apply,read:()=>({...read(),name:f.preset.value}),setLocked(value) {
    revision++;locked=value;
    for(const el of form.querySelectorAll("button,input,select")) if(![f.speed,form.querySelector("#advanced-mode"),form.querySelector("#basic-mode")].includes(el)) el.disabled=locked;
    sync();
  }};
}

export function setupPreviews() {
  for(const panel of document.querySelectorAll("[data-preview]")) {
    const inputs=[...panel.querySelectorAll("input")], output=panel.querySelector("output"), line=panel.querySelector(".preview-line");
    function draw() {
      const [base,factor,end]=inputs.map(el=>el.valueAsNumber);
      if(inputs.some(el=>!el.validity.valid || !Number.isFinite(el.valueAsNumber))) {
        output.value="Enter valid values to draw the curve.";line.removeAttribute("d");return;
      }
      const loud=panel.dataset.preview==="0";
      const fraction=t=>loud ? factor**t : -Math.expm1(-factor*t);
      const points=Math.min(120,end);
      const path=Array.from({length:points+1},(_,i)=>{
        const t=points?Math.round(end*i/points):0;
        return (i?"L":"M")+(4+292*t/(end||1))+" "+(74-68*(base?fraction(t):0));
      }).join(" ");
      line.setAttribute("d",path);
      output.value=(loud?"Accepted updates":"Iteration")+" 0–"+end+" · Vertical scale 0–"+base+" · Final value "+Number((base*fraction(end)).toPrecision(5));
    }
    panel.addEventListener("input",draw);draw();
  }
}
