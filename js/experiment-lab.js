import {library} from "./config-storage.js";
import {axes, defaults, presets} from "./algorithm-config.js";
import {drawSeries,drawHistogram} from "./charts.js";
import {captureRecord, comparison, comparisonCSV, evaluationCount, executeRepeated, experimentName, LIMIT, MAX_FILE,
  readExperiment, saveExperiments, storedExperiments} from "./experiments.js";

const colors=["#ffce75","#6be1ed","#cbb2ff","#99edac"];
const dashes=[[],[7,3],[2,4],[10,3,2,3]];
const get=id=>document.getElementById(id);

function node(tag,text) {
  const element=document.createElement(tag);
  if(text!==undefined) element.textContent=text;
  return element;
}
function button(text,action) {
  const element=node("button",text);
  element.type="button";element.className="plot-tool";element.onclick=action;
  return element;
}
function row(values,heading=false) {
  const tr=node("tr");
  tr.append(...values.map(value=>{
    const cell=node(heading?"th":"td",typeof value==="object"?"":String(value));
    if(heading) cell.scope="col";
    if(typeof value==="object") cell.append(value);
    return cell;
  }));
  return tr;
}
function download(text,type,name) {
  const url=URL.createObjectURL(new Blob([text],{type}));
  const link=node("a");
  link.href=url;link.download=name;link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

export function setupExperimentLab(record,readConfig,format) {
  const name=get("experiment-name"), status=get("experiment-status"), table=get("experiment-table");
  const chart=get("comparison-chart"), legend=get("comparison-legend");
  const file=get("experiment-file"), single=get("comparison-single");
  const clearDialog=get("clear-comparison-dialog"), clearButton=get("experiment-clear");
  let runs=[];
  try {runs=storedExperiments(localStorage);}
  catch {status.textContent="Local comparison data could not be loaded. You can still use this session.";}

  function commit(next,message) {
    runs=next;
    try {saveExperiments(localStorage,runs);status.textContent=message;}
    catch {status.textContent=message+" Local storage is unavailable or full. Export to retain this comparison.";}
    render();
    refreshSources();
  }
  function append(run) {
    if(runs.length>=LIMIT) throw Error("The lab holds four experiments. Remove one before adding another.");
    commit([...runs,run],"Added "+run.name+".");
    name.value="";
  }
  function protect(action) {
    try {action();}
    catch(error) {status.textContent=error.message;}
  }

  function renderChart() {
    const {overlay}=comparison(runs);
    const evaluate=get("comparison-axis").value==="evaluations";
    const series=runs.flatMap((run,i)=>{
      if(!overlay && i!==Number(single.value)) return [];
      const history=evaluate?run.history.map(row=>({...row,iteration:evaluationCount(row.iteration,run.configuration.populationSize)})):run.history;
      return [{key:"best",label:run.name,color:colors[i],dash:dashes[i],history,index:i}];
    });
    chart.hidden=!series.length;
    legend.replaceChildren(...series.map(item=>{
      const entry=node("li",(item.index+1)+". "+item.label);
      entry.style.setProperty("--curve-color",item.color);
      return entry;
    }));
    if(series.length) drawSeries(chart,[],series,{xTitle:evaluate?"Objective evaluations":"Iteration",yTitle:"Historical best fitness"});
  }

  function render() {
    const {overlay,warnings}=comparison(runs);
    get("comparison-warnings").textContent=warnings.join(" ");
    get("comparison-single-label").hidden=overlay || !runs.length;
    const viewed=Number(single.value)||0;
    single.replaceChildren(...runs.map((run,i)=>new Option(run.name,i)));
    single.value=String(Math.min(viewed,runs.length-1));
    const head=node("thead"), body=node("tbody");
    head.append(row(["Experiment","Benchmark / seed","Initial best","Final best","Final average","Best (X, Y)","Iterations","Evaluations","Improvement","Engine ms","Completion","Actions"],true));
    runs.forEach((run,i)=>{
      const actions=node("div");actions.className="classroom-controls";
      const rename=button("Rename",()=>protect(()=>{
        const renamed=experimentName(name.value);
        commit(runs.map((old,j)=>j===i?{...old,name:renamed}:old),"Renamed experiment.");
        name.value="";
      }));
      rename.setAttribute("aria-label","Rename "+run.name+" using the Experiment name field");
      const remove=button("Remove",()=>commit(runs.filter((_,j)=>j!==i),"Removed "+run.name+"."));
      remove.setAttribute("aria-label","Remove "+run.name);
      const details=node("details");details.append(node("summary","Configuration"),node("pre",JSON.stringify(run.configuration,null,2)));
      actions.append(rename,remove,details);
      body.append(row([(i+1)+". "+run.name,run.benchmark+" / "+run.seed,format(run.initialBest),format(run.best),format(run.average),
        "("+format(run.x)+", "+format(run.y)+")",run.iteration,evaluationCount(run.iteration,run.configuration.populationSize),
        format(run.improvement),format(run.elapsedMs),run.completionReason,actions]));
    });
    if(!runs.length) {
      const empty=row(["Save a completed simulator run or import a completed Phase 7 export."]);
      empty.firstChild.colSpan=12;body.append(empty);
    }
    table.replaceChildren(head,body);
    for(const id of ["experiment-clear","comparison-csv","comparison-json"]) get(id).disabled=!runs.length;
    update();
    renderChart();
  }

  function update() {get("experiment-capture").disabled=!record.latest?.completed || runs.length>=LIMIT;}
  get("experiment-capture").onclick=()=>protect(()=>append(captureRecord(record,name.value || record.summary().benchmark+" "+record.config.seed)));
  clearButton.onclick=()=>{
    clearDialog.returnValue="";
    clearDialog.showModal();
  };
  clearDialog.addEventListener("close",()=>{
    if (clearDialog.returnValue==="clear") {
      commit([],"Comparison cleared.");
      name.focus();
    } else clearButton.focus();
  });
  get("experiment-import").onclick=()=>file.click();
  file.onchange=async()=>{
    const selected=file.files[0];file.value="";
    if(!selected) return;
    try {
      if(selected.size>MAX_FILE) throw Error("Experiment exceeds the import size limit.");
      append(readExperiment(await selected.text(),name.value || selected.name.replace(/\.json$/i,"").slice(0,60)));
    } catch(error) {status.textContent=error.message;}
  };
  get("comparison-csv").onclick=()=>{
    download(comparisonCSV(runs),"text/csv","batsim-comparison.csv");
    status.textContent="Comparison CSV download requested.";
  };
  get("comparison-json").onclick=()=>{
    download(JSON.stringify({version:1,experiments:runs},null,2),"application/json","batsim-comparison.json");
    status.textContent="Comparison JSON download requested.";
  };
  get("comparison-axis").onchange=single.onchange=renderChart;

  const source=get("repeat-source"), progress=get("repeat-progress"), repeatStatus=get("repeat-status");
  const histogram=get("repeat-histogram");
  let batch=null, controller=null, sources=new Map();
  function refreshSources() {
    const previous=source.value;
    sources=new Map([["current",()=>readConfig()]]);
    const options=[new Option("Current simulator configuration","current")];
    function add(value,label,load) {sources.set(value,load);options.push(new Option(label,value));}
    for(const [preset,values] of Object.entries(presets)) {
      add("preset:"+preset,preset,()=>({...defaults,...values,objective:document.querySelector("#objective").value}));
    }
    for(const [index,run] of runs.entries()) add("run:"+index,"Experiment · "+run.name,()=>run.configuration);
    try {
      const saved=library(localStorage);
      for(const key of saved.names()) add("saved:"+key,"Saved · "+key,()=>saved.load(key));
    } catch { /* Keep the built-in and comparison configurations available. */ }
    source.replaceChildren(...options);
    source.value=sources.has(previous)?previous:"current";
  }

  function renderBatch() {
    const {runs:results,statistics,interrupted}=batch;
    const observed=interrupted?[...results,interrupted]:results;
    const table=node("table"), head=node("thead"), body=node("tbody");
    head.append(row(["Seed","Final best","Iterations","Engine ms","Completion"],true));
    body.append(...observed.map(run=>row([run.seed,format(run.best),run.iteration,format(run.elapsedMs),run.completionReason??"Interrupted"])));
    table.append(head,body);
    get("repeat-results").replaceChildren(...(observed.length?[table]:[]));
    get("repeat-summary").replaceChildren(...(statistics?[
      ["Best final fitness",statistics.min],["Worst final fitness",statistics.max],["Mean final fitness",statistics.mean],
      ["Median final fitness",statistics.median],["Population standard deviation",statistics.deviation],
      ["Mean iterations",statistics.iterations],["Mean engine ms",statistics.elapsedMs],
    ].map(([label,value])=>{
      const item=node("div");item.append(node("dt",label),node("dd",format(value)));return item;
    }):[]));
    histogram.hidden=!statistics;
    get("repeat-export").disabled=!observed.length;
    if(statistics) drawHistogram(histogram,statistics,"Number of runs");
  }

  get("repeat-refresh").onclick=refreshSources;
  source.addEventListener("focus",refreshSources);
  get("repeat-cancel").onclick=()=>{controller?.abort();repeatStatus.textContent="Cancelling after the current computation batch…";};
  get("repeat-start").onclick=async()=>{
    if(controller) return;
    const count=Number(get("repeat-count").value);
    controller=new AbortController();
    const start=get("repeat-start"), cancel=get("repeat-cancel");
    start.disabled=true;cancel.disabled=false;progress.max=count;progress.value=0;
    try {
      const config=sources.get(source.value)();
      batch=await executeRepeated(config,get("repeat-seed").valueAsNumber,count,{
        signal:controller.signal,
        onProgress(completed,iteration,seed) {
          progress.value=completed;
          repeatStatus.textContent=completed+" of "+count+" runs complete"+(iteration===null?"":" · Seed "+seed+" · Iteration "+iteration);
        },
      });
      repeatStatus.textContent=(batch.cancelled?"Cancelled · ":"Completed · ")+batch.runs.length+" of "+count+" completed runs retained."+(batch.interrupted?" The interrupted run is listed separately from the summary.":"");
      renderBatch();
    } catch(error) {repeatStatus.textContent=error.message;}
    finally {controller=null;start.disabled=false;cancel.disabled=true;}
  };
  get("repeat-export").onclick=()=>{
    if (!batch) return;
    download(JSON.stringify(batch,null,2),"application/json","batsim-repeated-experiments.json");
    get("repeat-export-status").textContent="Batch JSON download requested.";
  };
  const observer=new ResizeObserver(()=>{renderChart();if(batch?.statistics) drawHistogram(histogram,batch.statistics,"Number of runs");});
  observer.observe(chart);observer.observe(histogram);
  render();refreshSources();
  return {update};
}

