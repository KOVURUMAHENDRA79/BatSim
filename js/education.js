import { axes } from "./algorithm-config.js";
import { getBenchmark } from "./optimization-functions.js";
import { calculate, calculators, makeExample, n, vector } from "./education-math.js";

const byId=id=>document.getElementById(id);
function node(tag,text,className) {
  const el=document.createElement(tag);
  if(text!==undefined) el.textContent=text;
  if(className) el.className=className;
  return el;
}
const display=result=>Array.isArray(result)?vector(result):typeof result==="number"?n(result):result;
const outcome=flag=>flag?"Accepted":"Rejected";
const unavailable="Not applicable";

function rows(container,items) {
  container.replaceChildren(...items.map(([label,value])=>{
    const line=node("div");
    line.append(node("dt",label),node("dd",value));
    return line;
  }));
}

export function setupTraceInspector(inspector,requestTrace) {
  const panel=inspector.querySelector("#calculation-inspector");
  const values=panel.querySelector("#trace-values");
  const status=panel.querySelector("#trace-status");
  let selected=null, update=null, rendered=null;
  function render() {
    if (!panel.open) return;
    const trace=update?.trace;
    if (!selected || trace?.previous.id!==selected) {
      status.textContent=selected ? "Advance one iteration to capture calculations for bat #"+selected+"." : "Select a bat to capture its next completed iteration.";
      if (rendered) values.replaceChildren();
      rendered=null;
      return;
    }
    if(rendered===trace) return;
    rendered=trace;
    const {previous:p,best,beta,frequency,rawVelocity,velocity,rawFlight,flight,localDraw,local,
      samples,offsets,rawCandidate,candidate,fitness,acceptanceDraw,accept,iteration,meanLoudness}=trace;
    const current=update.result.population[selected-1];
    const cfg=update.settings;
    const [xmin,xmax,ymin,ymax]=axes(cfg);
    const benchmark=getBenchmark(cfg.objective);
    status.textContent="Bat #"+selected+" · Iteration "+iteration+" · "+outcome(accept);
    rows(values,[
      ["Starting position and velocity",vector(p.position)+" · "+vector(p.velocity)],
      ["Iteration-start best",vector(best.position)+" · fitness "+n(best.fitness)],
      ["Frequency · β = "+n(beta),n(cfg.minFrequency)+" + ("+n(cfg.maxFrequency)+" − "+n(cfg.minFrequency)+") × "+n(beta)+" = "+n(frequency)],
      ["Velocity",vector(p.velocity)+" + ("+vector(p.position)+" − "+vector(best.position)+") × "+n(frequency)+" = "+vector(rawVelocity)],
      ["Raw flight",vector(p.position)+" + "+vector(rawVelocity)+" = "+vector(rawFlight)],
      ["Bounded flight and stored velocity",vector(flight)+" · "+vector(velocity)],
      ["Local search",n(localDraw)+" > "+n(p.pulseRate)+" → "+(local?"local walk":"ordinary flight")],
      ["Local draws and perturbation",local ? "(2 × "+vector(samples)+" − 1) × "+n(meanLoudness)+" = "+vector(offsets) : unavailable],
      ["Search bounds","X ["+n(xmin)+", "+n(xmax)+"] · Y ["+n(ymin)+", "+n(ymax)+"]"],
      ["Candidate before → after clamping",vector(rawCandidate)+" → "+vector(candidate)],
      ["Objective fitness",benchmark.equation+" · F"+vector(candidate)+" = "+n(fitness)+" · previous "+n(p.fitness)],
      ["Acceptance rule",n(acceptanceDraw)+" < "+n(p.loudness)+" and "+n(fitness)+" < "+n(p.fitness)+" → "+outcome(accept)],
      ["Loudness",accept?n(cfg.alpha)+" × "+n(p.loudness)+" = "+n(current.loudness):n(p.loudness)+" retained"],
      ["Pulse rate",accept?n(p.pulseRate)+" → "+n(cfg.initialPulseRate)+" × (1 − exp(−"+n(cfg.gamma)+" × "+iteration+")) = "+n(current.pulseRate):n(p.pulseRate)+" retained"],
      ["Accepted state after iteration",vector(current.position)+" · fitness "+n(current.fitness)],
    ]);
  }
  panel.addEventListener("toggle",()=>{requestTrace(panel.open?selected:null);render();});
  return {
    select(id) {
      if(id===selected) return;
      selected=id;
      requestTrace(panel.open?id:null);
      render();
    },
    update(next) {update=next;render();},
  };
}

const additional = [
  {title:"Population initialization", formula:"xⱼ = Lⱼ + (Uⱼ − Lⱼ) × uⱼ",
    symbols:"xⱼ is the starting coordinate on axis j, Lⱼ and Uⱼ are its limits, and uⱼ is a uniform random draw.",
    why:"Draw each coordinate and frequency independently. Set velocity to zero and copy the configured initial loudness and pulse rate.",
    example:"With L = −2, U = 2 and samples (0.75, 0.5), x = (1, 0)."},
  {title:"Objective-function evaluation",formula:"F(x, y) = x² + y²  (Sphere)",
    symbols:"F is the selected objective and x and y are the candidate’s coordinates.",
    why:"Evaluate starting positions and bounded trial positions. Lower objective values score better in BatSim.",
    example:"For Sphere, F(0.5, 0.25) = 0.25 + 0.0625 = 0.3125."},
  {title:"Global best tracking",formula:"i★ = arg minᵢ F(xᵢ)",
    symbols:"i★ is the index of the best bat, i ranges over the population, and xᵢ is bat i’s accepted position. Arg min returns the index of the smallest fitness.",
    why:"Scan accepted positions in population order. A tie keeps the first bat encountered. The next iteration uses this best as its common reference.",
    example:"With accepted fitnesses 0.3125 and 3.0625, the first bat supplies the best reference."},
  {title:"Termination conditions",formula:"F★ ≤ T  or  s ≥ P  or  t ≥ I",
    symbols:"F★ is best fitness, T is target fitness, s counts iterations since meaningful improvement, P is patience, t is the completed iteration, and I is the iteration cap.",
    why:"Target and stagnation are optional. Test target at initialization and later boundaries. A strict decrease from the reference by at least the configured threshold resets s and updates the reference. Target takes priority, then stagnation, then the cap.",
    example:"With only I = 1 enabled, t = 0 continues and t = 1 ends the run."},
];
const cards=[additional[0],...calculators.slice(0,4),additional[1],...calculators.slice(4),...additional.slice(2)];

const flow = [
  ["Start","t = 0","Read the run configuration and initialize the random generator."],
  ["Initialize",additional[0].formula,additional[0].why],
  ["Initial fitness",additional[1].formula,"Evaluate every starting position with the selected objective."],
  ["Select best",additional[2].formula,"Record the best starting point and test the enabled target before the first iteration."],
  ["Sample frequency",calculators[0].formula,calculators[0].why],
  ["Velocity and flight","v′ = v + (x − x★) × f; q = x + v′","Clamp the flight. If a coordinate crossed a wall, set that velocity component to zero."],
  ["Local-search decision","u > r","Yes → independently perturb the iteration-start best on each axis and clamp. No → keep the bounded flight. Both paths lead to evaluation."],
  ["Evaluate candidate","F(q)","Score the bounded candidate using the configured benchmark."],
  ["Acceptance decision",calculators[4].formula,"Yes → accept position and fitness and update loudness and pulse rate. No → retain those four values. Store frequency and adjusted velocity on both branches."],
  ["Update parameters","A′ = α × A; r′ = r₀ × (1 − exp(−γ × t))","Apply these parameter equations when acceptance passes."],
  ["Update best",additional[2].formula,"Once all bats have been processed, scan the accepted population."],
  ["Stop?",additional[3].formula,"Yes → present the final result. No → increment the iteration and take a new best and mean loudness snapshot."],
  ["Final result","(x★, F★)","Report the accepted best and stopping reason. The reason identifies the condition that ended the run."],
];

export const pseudocode = [
  "initialize each x within the configured rectangle using independent uniform draws",
  "initialize v ← (0, 0), f ← sampled frequency, A ← A₀, r ← r₀; evaluate F(x)",
  "record iteration 0 and scan for the first minimum; initialize stagnation reference",
  "if enabled target is met: return initialized result",
  "for t from 1 through iteration cap:",
  "  snapshot the iteration-start best x★ and population mean loudness Ā",
  "  for each bat in population order:",
  "    f ← f_min + (f_max − f_min) × draw()",
  "    v ← v + (x − x★) × f",
  "    flight ← clamp(x + v); zero each velocity component that crossed a wall",
  "    if draw() > r:",
  "      q ← clamp(x★ + (2 × independent_draw_per_axis() − 1) × Ā)",
  "    else: q ← flight",
  "    score ← F(q)",
  "    if draw() < A and score < F(x):",
  "      x ← q; fitness ← score; A ← α × A; r ← r₀ × (1 − exp(−γ × t))",
  "    retain the new f and wall-adjusted v in both branches",
  "  scan for the first minimum in the accepted population and record iteration t",
  "  if the best is strictly lower than the stagnation reference by at least the threshold:",
  "    update the reference and reset the counter; otherwise increment it",
  "  if any stopping condition is met: return result",
  "  priority: enabled target, enabled stagnation, then the iteration cap",
];

function setupWalkthrough() {
  const {initial,final,trace,settings}=makeExample();
  const other=makeExample(2).trace;
  const p=trace.previous;
  const current=final.population[0];
  const list=bats=>bats.map(b=>"Bat "+b.id+" "+vector(b.position)+" · F = "+n(b.fitness)).join(" | ");
  const stages=[
    ["Initialize solutions","Draw X and Y independently within both bounds. Both velocities start at zero.",[["X draws","0.75 and 0.9375"],["X substitution","−2 + 4 × 0.75 = 1; −2 + 4 × 0.9375 = 1.75"],["Y draw for both","−2 + 4 × 0.5 = 0"],["Positions",initial.population.map(b=>vector(b.position)).join(" and ")]]],
    ["Evaluate initial fitness","Sphere squares the coordinates and adds them.",[["Bat 1","1² + 0² = 1"],["Bat 2","1.75² + 0² = 3.0625"]]],
    ["Identify the best-known solution","The same best and mean loudness are used by both bats for this iteration.",[["Best",vector(initial.best.position)+" · F = "+n(initial.best.fitness)],["Mean loudness",n(trace.meanLoudness)]]],
    ["Generate frequency","Both iteration frequency samples are 0.5.",[["Substitution","0 + (2 − 0) × 0.5"],["Frequency",n(trace.frequency)]]],
    ["Calculate velocity","Position differences are measured against the iteration-start best.",[["Bat 1","(0, 0) + ((1, 0) − (1, 0)) × 1 = "+vector(trace.rawVelocity)],["Bat 2","(0, 0) + ((1.75, 0) − (1, 0)) × 1 = "+vector(other.rawVelocity)]]],
    ["Generate a flight proposal","BatSim clamps the flight before drawing for the local branch.",[["Bat 1",vector(p.position)+" + "+vector(trace.rawVelocity)+" = "+vector(trace.rawFlight)],["Bat 2",vector(other.previous.position)+" + "+vector(other.rawVelocity)+" = "+vector(other.rawFlight)],["Bat 2 after clamping",vector(other.flight)+" · stored velocity "+vector(other.velocity)]]],
    ["Test the local-search condition","Each bat tests its own draw against its current pulse rate.",[["Bat 1","0.75 > 0.5 → local walk"],["Bat 2","0.25 > 0.5 is false → ordinary flight"]]],
    ["Apply local search","Only bat 1 draws two perturbation samples.",[["Perturbation","(2 × "+vector(trace.samples)+" − 1) × 1 = "+vector(trace.offsets)],["Local proposal",vector(trace.best.position)+" + "+vector(trace.offsets)+" = "+vector(trace.rawCandidate)]]],
    ["Verify search boundaries","The local candidate is clamped independently. Bat 2 keeps the flight already clipped in step 6.",[["Bat 1",vector(trace.rawCandidate)+" → "+vector(trace.candidate)],["Bat 2",vector(other.rawCandidate)+" → "+vector(other.candidate)]]],
    ["Evaluate candidate fitness","Evaluate the positions inside the search rectangle.",[["Bat 1","0.5² + 0.25² = "+n(trace.fitness)],["Bat 2","2² + 0² = "+n(other.fitness)]]],
    ["Evaluate acceptance","Both pass the loudness gate. Only bat 1 passes strict improvement.",[["Bat 1","0.25 < 1 and 0.3125 < 1 → "+outcome(trace.accept)],["Bat 2","0.25 < 1 and 4 < 3.0625 → "+outcome(other.accept)]]],
    ["Update loudness and pulse rate","Bat 1 updates on acceptance. Bat 2 retains loudness and pulse rate.",[["Bat 1 loudness",n(settings.alpha)+" × 1 = "+n(current.loudness)],["Bat 1 pulse","0.5 × (1 − exp(−0.5 × 1)) ≈ "+n(current.pulseRate)],["Bat 2 loudness and pulse","1 · 0.5"]]],
    ["Update the best-known solution","Re-scan the accepted population after both bats have been processed.",[["Accepted population",list(final.population)],["New best",vector(final.best.position)+" · F = "+n(final.best.fitness)]]],
    ["Check stopping conditions","The target and stagnation conditions are off in this example.",[["Iteration cap","1 ≥ 1"],["Completion reason",final.completionReason]]],
  ];
  let index=0;
  const points=byId("walk-points");
  function dot(position,label,css) {
    const ns="http://www.w3.org/2000/svg";
    const [x,y]=position;
    const circle=document.createElementNS(ns,"circle");
    const text=document.createElementNS(ns,"text");
    circle.setAttribute("cx",160+x*40);circle.setAttribute("cy",110-y*40);
    circle.setAttribute("r","5");circle.setAttribute("class",css);
    text.setAttribute("x",166+x*40);text.setAttribute("y",103-y*40);text.textContent=label;
    points.append(circle,text);
  }
  function render() {
    const [title,description,items]=stages[index];
    byId("walk-progress").textContent="Step "+(index+1)+" of "+stages.length;
    byId("walk-stage").textContent=title;
    byId("walk-description").textContent=description;
    rows(byId("walk-values"),items);
    byId("walk-prev").disabled=index===0;
    byId("walk-next").disabled=index===stages.length-1;
    points.replaceChildren();
    const bats=index>=11?final.population:initial.population;
    for(const bat of bats) dot(bat.position,"Bat "+bat.id,bat.id===1?"walk-best":"walk-bat");
    if(index>=5 && index<=10) dot(other.candidate,"Flight","walk-proposal");
    if(index>=7 && index<=10) dot(trace.candidate,"Local","walk-proposal");
    byId("walk-caption").textContent=index>=11?"Accepted population after iteration 1.":index>=5?"Starting positions and the bounded proposals introduced so far.":"Starting population. Each axis spans −2 to 2.";
  }
  for(const [id,change] of [["walk-prev",()=>index-1],["walk-next",()=>index+1],["walk-restart",()=>0]]) {
    byId(id).onclick=()=>{index=change();render();};
  }
  render();
}

export function setupEducation() {
  const flowList=byId("math-flow");
  const buttons=flow.map(([label,formula,description],index)=>{
    const button=node("button",label,"plot-tool");
    button.type="button";
    const item=node("li");
    const branch = {3:"Target met → Final result",6:"Local walk or flight → Evaluate",8:"Reject → Keep accepted state",11:"Continue → Sample frequency"}[index];
    const stage=node("div");
    stage.append(button);
    if (branch) stage.append(node("small",branch,"flow-branch"));
    item.append(stage);flowList.append(item);
    button.onclick=()=>{
      buttons.forEach((b,i)=>b.setAttribute("aria-pressed",String(i===index)));
      byId("flow-explanation").replaceChildren(node("strong",label),node("code",formula,"math-equation"),node("p",description));
    };
    return button;
  });
  buttons[0].click();
  for(const card of cards) {
    const disclosure=node("details",undefined,"math-disclosure");
    const example=card.example ?? (()=> {
      const {steps,result}=calculate(card.id,card.inputs.map(field=>field.value));
      return steps[0]+" → "+display(result);
    })();
    disclosure.append(node("summary",card.title),node("code",card.formula,"math-equation"),
      node("p",card.symbols),node("p",card.why),node("p",example,"worked-value"));
    byId("equation-cards").append(disclosure);
  }
  const picker=byId("calculator-picker");
  picker.append(...calculators.map(c=>new Option(c.title,c.id)));
  function calculator() {
    const c=calculators.find(item=>item.id===picker.value);
    const inputs=node("div",undefined,"calculator-inputs");
    const fields=c.inputs.map(field=>{
      const label=node("label",field.label,"field");
      const el=node("input");
      el.type="number";el.step=field.integer?"1":"any";el.value=field.value;
      if(field.min!==undefined) el.min=field.min;
      if(field.max!==undefined) el.max=field.max;
      label.append(el);inputs.append(label);return el;
    });
    const output=node("div",undefined,"math-readout");
    output.setAttribute("aria-live","polite");
    function render() {
      try {
        const {steps,result}=calculate(c.id,fields.map(el=>el.valueAsNumber));
        output.replaceChildren(...steps.map(s=>node("p",s)),node("strong","Result · "+display(result)));
      } catch(error) {output.replaceChildren(node("p",error.message,"form-error"));}
    }
    inputs.addEventListener("input",render);
    byId("calculator-body").replaceChildren(node("code",c.formula,"math-equation"),node("p",c.symbols),inputs,output,node("p",c.why));
    render();
  }
  picker.addEventListener("change",calculator);
  calculator();
  setupWalkthrough();
  for(const line of pseudocode) {
    const li=node("li");
    const code=node("code");
    for(const chunk of line.split(/(\b(?:initialize|if|else|return|for|record|priority|otherwise)\b)/g)) {
      if (/^(initialize|if|else|return|for|record|priority|otherwise)$/.test(chunk)) code.append(node("b",chunk));
      else code.append(document.createTextNode(chunk));
    }
    li.append(code);byId("pseudocode-lines").append(li);
  }
  byId("copy-pseudocode").onclick=async()=>{
    try {await navigator.clipboard.writeText(pseudocode.join("\n"));byId("pseudocode-status").textContent="Copied pseudocode.";}
    catch {byId("pseudocode-status").textContent="Clipboard unavailable. Select the lines below to copy them.";}
  };
}

