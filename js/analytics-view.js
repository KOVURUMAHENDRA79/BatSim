import { createAnalyticsRecord, distribution, experimentJSON, fields, historyCSV, percentage } from "./analytics.js";
import { drawHistogram, drawSeries } from "./charts.js";
import { getBenchmark } from "./optimization-functions.js";

const fitness = [
  {key:"best",label:"Best",color:"#ffcf72"},
  {key:"average",label:"Average",color:"#62dfed",dash:[7,3]},
  {key:"worst",label:"Worst",color:"#c5a4ff",dash:[2,4]},
];
const parameters = [
  {key:"frequency",label:"Mean frequency",color:"#62dfed"},
  {key:"loudness",label:"Mean loudness",color:"#ffcf72"},
  {key:"pulse",label:"Mean pulse rate",color:"#c5a4ff"},
];

export function setupAnalytics(format) {
  const find=id=>document.getElementById(id);
  const record=createAnalyticsRecord();
  const canvas=find("convergence-chart");
  const histogram=find("fitness-histogram");
  const tooltip=find("graph-tooltip");
  const historyPanel=find("history-panel");
  const evolution=document.querySelector(".evolution-panel");
  const curves=new Map([...document.querySelectorAll("[data-curve]")].map(input=>[input.dataset.curve,input]));
  const exports=[...document.querySelectorAll("[data-export]")];
  const pageSize=15;
  let pending=null, inspected=null, mapping=null, pageEnd=null, lastPainted=null, stats=null, status="idle";

  function wake() {
    if (pending===null) pending=requestAnimationFrame(()=>{
      pending=null;
      paint();
    });
  }

  function element(tag,text) {
    const node=document.createElement(tag);
    node.textContent=text;
    return node;
  }
  const number=value=>value==null?"—":format(value);
  const percent=value=>value==null?"—":value.toFixed(2)+"%";
  function metrics(id,entries) {
    find(id).replaceChildren(...entries.map(([label,value])=>{
      const row=document.createElement("div");
      row.append(element("dt",label),element("dd",value));
      return row;
    }));
  }
  function tableRow(values,heading=false) {
    const row=document.createElement("tr");
    values.forEach(value=>{
      const cell=element(heading?"th":"td",value);
      if (heading) cell.scope="col";
      row.append(cell);
    });
    return row;
  }
  find("history-head").append(tableRow(fields.map(([,label])=>label),true));

  function renderHistory() {
    const {history}=record;
    find("history-count").textContent=history.length+" records";
    if (!historyPanel.open) return;
    const end=pageEnd??history.length;
    const start=Math.max(0,end-pageSize);
    const rows=history.slice(start,end).reverse().map(row=>tableRow(fields.map(([key])=>number(row[key]))));
    if (!rows.length) {
      const row=tableRow(["No recorded iterations."]);
      row.firstChild.colSpan=fields.length;
      rows.push(row);
    }
    find("fitness-history").replaceChildren(...rows);
    const page=find("history-page");
    page.setAttribute("aria-live",status==="running" && pageEnd===null?"off":"polite");
    const label=end?"Iterations "+history[start].iteration+"–"+history[end-1].iteration:"No history";
    if (page.textContent!==label) page.textContent=label;
    find("history-older").disabled=start===0;
    find("history-newer").disabled=end===history.length;
    find("history-latest").disabled=pageEnd===null;
  }
  find("history-older").onclick=()=>{
    pageEnd=(pageEnd??record.history.length)-pageSize;renderHistory();
  };
  find("history-newer").onclick=()=>{
    pageEnd+=pageSize;
    if (pageEnd>=record.history.length) pageEnd=null;
    renderHistory();
  };
  find("history-latest").onclick=()=>{pageEnd=null;renderHistory();};
  historyPanel.addEventListener("toggle",renderHistory);

  function chart() {
    const show=fitness.filter(({key})=>curves.get(key).checked);
    const reference=record.config && curves.get("reference").checked ? getBenchmark(record.config.objective).optimum.fitness : null;
    mapping=drawSeries(canvas,record.history,show,{
      log:find("fitness-scale").value==="log",selected:inspected,reference,
    });
    const row=record.history[inspected];
    tooltip.hidden=!row;
    if (row) {
      const text=["Iteration "+row.iteration,...show.map(item=>item.label+" "+number(row[item.key])),
        ...(reference===null?[]:["Known optimum "+number(reference)])].join(" · ");
      if (tooltip.textContent!==text) tooltip.textContent=text;
    }
  }

  function renderResults() {
    const s=record.summary();
    find("analytics-result-state").textContent=s
      ? s.completionReason ? "Final result · "+s.completionReason : "Current result · "+status
      : "Start or step to record a result.";
    metrics("analytics-results",s?[
      ["Benchmark",s.benchmark],["Random seed",s.seed],["Initial best",number(s.initialBest)],["Best fitness",number(s.best)],
      ["Absolute improvement",number(s.improvement)],["Percentage improvement",s.improvementPercent===null?"Undefined (initial fitness is zero)":percent(s.improvementPercent)],
      ["Best X",number(s.x)],["Best Y",number(s.y)],
      [s.optimumOutside?"Distance to unconstrained optimum (outside bounds)":"Distance to unconstrained optimum",number(s.optimumDistance)],
      ["Completed iterations",s.iteration],["Total proposals",s.proposals],["Accepted proposals",s.accepted],
      ["Engine computation",number(s.elapsedMs)+" ms"],
    ]:[]);
  }

  function renderPopulation() {
    const row=record.history.at(-1), totals=record.totals;
    const current=row?.flight==null?null:row.flight+row.local;
    const total=totals.flight+totals.local;
    find("diagnostic-iteration").textContent=!row?"No iteration recorded.":current===null?"Iteration 0 · Initialization has no proposals.":"Iteration "+row.iteration;
    const diagnostics=fields.slice(7).map(([key,label])=>[label,row?.[key]??"—",row?totals[key]:"—"]);
    for (const [key,label] of [["accepted","Acceptance"],["rejected","Rejection"],["local","Local-search share"]]) {
      diagnostics.push([label,percent(percentage(row?.[key],current)),percent(percentage(totals[key],total))]);
    }
    find("analytics-diagnostics").replaceChildren(...diagnostics.map(values=>tableRow(values)));
    stats=record.latest?distribution(record.latest.population):null;
    metrics("distribution-stats",stats?[
      ["Minimum",number(stats.min)],["Maximum",number(stats.max)],["Mean",number(stats.mean)],["Median",number(stats.median)],
      ["Population standard deviation",number(stats.deviation)],
    ]:[]);
    if (find("histogram-data").open) renderBins();
    renderHistory();
  }

  function renderBins() {
    const bins=stats?.bins??[];
    const edge=value=>String(value);
    find("histogram-bins").replaceChildren(...bins.map((bin,i)=>element("li",
      bin.low===bin.high ? edge(bin.low)+" · "+bin.count+" bats" :
      "["+edge(bin.low)+", "+edge(bin.high)+(i===bins.length-1?"]":")")+" · "+bin.count+" bats")));
  }
  find("histogram-data").addEventListener("toggle",renderBins);

  function paint() {
    const hasData=Boolean(record.latest);
    canvas.hidden=histogram.hidden=find("evolution-plots").hidden=find("histogram-data").hidden=!hasData;
    for (const id of ["convergence-empty","distribution-empty","evolution-empty"]) find(id).hidden=hasData;
    for (const button of exports) button.disabled=!hasData || (button.dataset.export==="png" && !canvas.toBlob);
    if (record.latest!==lastPainted) {renderPopulation();lastPainted=record.latest;}
    renderResults();
    chart();
    if (!hasData) return;
    drawHistogram(histogram,stats);
    if (evolution.open) for (const item of parameters) {
      drawSeries(evolution.querySelector('[data-evolution="'+item.key+'"]'),record.history,[item],{yTitle:item.label});
    }
  }

  function inspect(iteration) {
    if (inspected===iteration) return;
    inspected=iteration;
    chart();
  }
  function pointer(event) {
    if (mapping) inspect(mapping.iterationAt(event.clientX-canvas.getBoundingClientRect().left));
  }
  canvas.addEventListener("pointermove",pointer);
  canvas.addEventListener("pointerdown",pointer);
  canvas.addEventListener("pointerleave",()=>inspect(null));
  canvas.addEventListener("blur",()=>inspect(null));
  canvas.addEventListener("keydown",event=>{
    if (!record.history.length) return;
    const last=record.history.length-1;
    if (event.key==="Escape") inspect(null);
    else if (event.key==="Home") inspect(0);
    else if (event.key==="End") inspect(last);
    else if (event.key==="ArrowLeft" || event.key==="ArrowRight") {
      inspect(Math.max(0,Math.min(last,(inspected??last)+(event.key==="ArrowLeft"?-1:1))));
    } else return;
    find("chart-announcement").textContent=inspected===null?"Inspection cleared.":tooltip.textContent;
    event.preventDefault();
  });
  for (const input of [...curves.values(),find("fitness-scale")]) input.addEventListener("change",chart);
  evolution.addEventListener("toggle",wake);
  const observer=new ResizeObserver(wake);
  observer.observe(canvas);observer.observe(histogram);observer.observe(evolution);

  function download(blob,name) {
    const url=URL.createObjectURL(blob);
    const link=element("a","");
    link.href=url;link.download=name;link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  for (const button of exports) button.onclick=()=>{
    if (!record.latest) return;
    const feedback=find("analytics-export-feedback");
    feedback.textContent="";
    const kind=button.dataset.export;
    const partial=!record.latest.completed;
    const name="batsim-"+record.config.objective+"-"+record.config.seed+(partial?"-partial":"");
    if (kind==="csv") {
      download(new Blob([historyCSV(record.history,partial)],{type:"text/csv"}),name+".csv");
      feedback.textContent="History CSV download requested.";
    }
    if (kind==="json") {
      download(new Blob([experimentJSON(record)],{type:"application/json"}),name+".json");
      feedback.textContent="Experiment JSON download requested.";
    }
    if (kind==="png") {
      drawSeries(canvas,record.history,fitness.filter(({key})=>curves.get(key).checked),{
        log:find("fitness-scale").value==="log",
        reference:curves.get("reference").checked?getBenchmark(record.config.objective).optimum.fitness:null,
        yTitle:record.summary().benchmark+" · "+(partial?"Partial":"Completed")+" · Seed "+record.config.seed,
        includeLegend:true,
      });
      canvas.toBlob(blob=>{
        if (blob) {
          download(blob,name+".png");
          feedback.textContent="Chart PNG download requested.";
        }
        else feedback.textContent="Chart image unavailable.";
      });
      chart();
    }
  };
  wake();
  return {
    get record() {return record;},
    update(update) {
      if (record.config!==update.settings) {
        inspected=null;pageEnd=null;
        find("chart-announcement").textContent="";
        find("analytics-export-feedback").textContent="";
      }
      const changed=record.ingest(update);
      if (changed || status!==update.status) {status=update.status;wake();}
    },
  };
}

