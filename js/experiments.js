import { BatAlgorithm } from "./bat-algorithm.js";
import { axes, benchmarkView, defaults, seededRandom, validate } from "./algorithm-config.js";
import { createAnalyticsRecord, csvCell, diagnosticKeys, distribution, experimentJSON, fields, percentage } from "./analytics.js";
import { getBenchmark } from "./optimization-functions.js";

export const LIMIT=4;
export const STORAGE_KEY="batsim.comparison.v1";
export const MAX_FILE=8_000_000;
const MAX_STORAGE=2_000_000;
const reasons=["Maximum iterations reached","Target fitness reached","Stagnation detected"];

function requireValue(ok,message) { if(!ok) throw RangeError(message); }
function object(value) { return value && typeof value==="object" && !Array.isArray(value); }

export function experimentName(value) {
  requireValue(typeof value==="string" && value.trim().length>0 && value.trim().length<=60,"Enter an experiment name of 1–60 characters.");
  return value.trim();
}

export function readExperiment(text,name) {
  requireValue(typeof text==="string" && text.length<=MAX_FILE,"Experiment exceeds the import size limit.");
  const doc=JSON.parse(text);
  requireValue(object(doc) && doc.version===1 && doc.runState==="completed","Choose a completed Phase 7 experiment (version 1).");
  // Version 1 has flat result, totals and history records. Don't walk arbitrary
  // imported trees or retain nested metadata in the comparison library.
  const resultKeys=["benchmark","seed","initialBest","best","improvement","improvementPercent","x","y",
    "optimumDistance","optimumOutside","iteration","proposals","accepted","elapsedMs","completionReason"];
  const matches=(value,keys)=>object(value) && Object.keys(value).length===keys.length && keys.every(key=>Object.hasOwn(value,key));
  requireValue(matches(doc,["version","runState","configuration","replaySeed","results","diagnostics","history"]) &&
    matches(doc.results,resultKeys) && matches(doc.diagnostics,diagnosticKeys) && object(doc.configuration) &&
    Object.keys(doc.configuration).every(key=>Object.hasOwn(defaults,key) || (key==="name" && typeof doc.configuration.name==="string")),
    "Invalid experiment structure.");
  const run=captureExperiment(doc,name);
  const view=benchmarkView(run.configuration);
  const [x,y]=view.optimum.position;
  const distance=Math.hypot(run.x-x,run.y-y);
  requireValue(doc.results.optimumOutside===view.outside && Number.isFinite(doc.results.optimumDistance) &&
    Math.abs(doc.results.optimumDistance-distance)<=1e-12*Math.max(1,distance) &&
    doc.results.improvementPercent===percentage(run.improvement,run.initialBest),"Inconsistent result measurements.");
  requireValue(diagnosticKeys.every(key=>doc.diagnostics[key]===run.history.reduce((sum,row)=>sum+(row[key]??0),0)),
    "Inconsistent cumulative diagnostics.");
  return run;
}

export function captureExperiment(doc,name) {
  name=experimentName(name);
  requireValue(doc?.version===1 && doc.runState==="completed" && object(doc.configuration) && object(doc.results),"Only completed experiments can be captured.");
  const configuration=validate(Object.fromEntries(Object.keys(defaults).map(key=>[key,doc.configuration[key]])));
  const source=doc.results;
  const benchmark=getBenchmark(configuration.objective);
  const seed=configuration.seed;
  requireValue(seed===doc.replaySeed && seed===source.seed && source.benchmark===benchmark.name,"The benchmark or seed is inconsistent.");
  requireValue(Number.isInteger(source.iteration) && source.iteration>=0 && source.iteration<=configuration.maxIterations
    && Array.isArray(doc.history) && doc.history.length===source.iteration+1,"The convergence history is incomplete.");
  let previous=Infinity, reference=Infinity, stale=0;
  const {minFrequency,maxFrequency,initialLoudness,initialPulseRate,target,patience,threshold}=configuration;
  const history=doc.history.map((row,index)=>{
    requireValue(object(row) && row.iteration===index && Object.keys(row).length===fields.length,"Invalid history iteration.");
    const snapshot=Object.fromEntries(fields.map(([key])=>[key,row[key]]));
    requireValue(fields.slice(1,7).every(([key])=>Number.isFinite(snapshot[key])) &&
      snapshot.best>=0 && snapshot.best<=previous && snapshot.best<=snapshot.average && snapshot.average<=snapshot.worst &&
      snapshot.frequency>=minFrequency && snapshot.frequency<=maxFrequency &&
      snapshot.loudness>=0 && snapshot.loudness<=initialLoudness && snapshot.pulse>=0 && snapshot.pulse<=initialPulseRate &&
      (index || (snapshot.loudness===initialLoudness && snapshot.pulse===initialPulseRate)),
      "Invalid fitness or parameter history.");
    requireValue(diagnosticKeys.every(key=>index===0 ? snapshot[key]===null :
      Number.isSafeInteger(snapshot[key]) && snapshot[key]>=0) && (!index ||
      (snapshot.flight+snapshot.local===configuration.populationSize &&
       snapshot.accepted+snapshot.rejected===configuration.populationSize && snapshot.bestUpdates===Number(snapshot.best<previous) &&
       snapshot.bestUpdates<=snapshot.accepted)),
      "Invalid proposal diagnostics.");
    // Check the first stopping boundary from the recorded bests without replaying the optimizer.
    if (!index || (snapshot.best<reference && reference-snapshot.best>=threshold)) {
      reference=snapshot.best;
      stale=0;
    } else stale++;
    const stop=target!==null && snapshot.best<=target ? reasons[1]
      : patience!==null && stale>=patience ? reasons[2]
      : index===configuration.maxIterations ? reasons[0] : null;
    requireValue(index===source.iteration ? stop && stop===source.completionReason : !stop,
      "The history does not match the stopping conditions.");
    previous=snapshot.best;
    return snapshot;
  });
  const [a,b,c,d]=axes(configuration);
  requireValue([source.x,source.y,source.elapsedMs].every(Number.isFinite) && source.elapsedMs>=0 &&
    source.x>=a && source.x<=b && source.y>=c && source.y<=d,"Invalid best coordinates or computation time.");
  const final=history.at(-1);
  const initialBest=history[0].best;
  const reason=source.completionReason;
  const evaluated=benchmark.evaluate(source.x,source.y);
  requireValue(source.best===final.best && source.initialBest===initialBest &&
    Math.abs(evaluated-final.best)<=1e-12*Math.max(1,Math.abs(final.best)),
    "The final result or stopping reason is inconsistent.");
  const accepted=history.reduce((total,row)=>total+(row.accepted??0),0);
  requireValue(source.accepted===accepted && source.proposals===source.iteration*configuration.populationSize &&
    source.improvement===initialBest-final.best,"Inconsistent result totals.");
  return {name,configuration,seed,benchmark:benchmark.name,history,initialBest,best:final.best,average:final.average,
    x:source.x,y:source.y,iteration:source.iteration,improvement:initialBest-final.best,
    elapsedMs:source.elapsedMs,completionReason:reason,accepted,proposals:source.iteration*configuration.populationSize};
}

export function storedExperiments(storage) {
  const raw=storage.getItem(STORAGE_KEY);
  if (raw===null) return [];
  requireValue(raw.length<=MAX_STORAGE,"The saved comparison exceeds its storage limit.");
  const list=JSON.parse(raw);
  requireValue(Array.isArray(list) && list.length<=LIMIT,"Invalid saved comparison.");
  return list.map(run=>captureExperiment({version:1,runState:"completed",configuration:run.configuration,replaySeed:run.seed,results:run,history:run.history},run.name));
}

export function saveExperiments(storage,runs) {
  requireValue(runs.length<=LIMIT,"The lab holds up to four experiments.");
  const text=JSON.stringify(runs);
  requireValue(text.length<=MAX_STORAGE,"The comparison is too large to save locally.");
  storage.setItem(STORAGE_KEY,text);
}

export function comparison(runList) {
  const first=runList[0]?.configuration;
  const warnings=[];
  if(!first) return {overlay:false,warnings};
  const differs=read=>runList.some(run=>JSON.stringify(read(run.configuration))!==JSON.stringify(read(first)));
  const overlay=!differs(c=>c.objective);
  if (!overlay) warnings.push("Objectives differ. The fitness curves are available individually.");
  if (differs(axes)) warnings.push("Search boundaries differ.");
  if (differs(c=>c.populationSize)) warnings.push("Population sizes differ.");
  if (differs(c=>c.maxIterations)) warnings.push("Iteration budgets differ.");
  if (differs(c=>[c.target,c.patience,c.threshold])) warnings.push("Stopping conditions differ.");
  return {overlay,warnings};
}

export const evaluationCount = (iteration, populationSize) => (iteration+1)*populationSize;

export function comparisonCSV(runs) {
  const columns=["Experiment","Benchmark","Seed","Initial best","Final best","Final average","Best X","Best Y","Iterations","Evaluations","Improvement","Computation (ms)","Completion reason"];
  const safe=name=>/^[\s]*[=+@\-]/.test(name) ? "'"+name : name;
  return [columns,...runs.map(run=>[safe(run.name),run.benchmark,run.seed,run.initialBest,run.best,run.average,run.x,run.y,
    run.iteration,evaluationCount(run.iteration,run.configuration.populationSize),run.improvement,run.elapsedMs,run.completionReason])]
    .map(row=>row.map(csvCell).join(",")).join("\r\n")+"\r\n";
}

export function repeatedSeeds(base,count) {
  requireValue(Number.isInteger(base) && base>=0 && base<=0xffffffff,"Enter a base seed from 0 to 4294967295.");
  requireValue([3,5,10].includes(count),"Choose 3, 5, or 10 runs.");
  return Array.from({length:count},(_,i)=>(base+Math.imul(i,0x9e3779b9))>>>0);
}

export function repeatStatistics(runs) {
  if (!runs.length) return null;
  const stats=distribution(runs.map(run=>({fitness:run.best})),Math.min(runs.length,8));
  const mean=key=>runs.reduce((total,run)=>total+run[key]/runs.length,0);
  return {...stats,iterations:mean("iteration"),elapsedMs:mean("elapsedMs")};
}

export async function executeRepeated(config,base,count,{signal,onProgress=()=>{},yieldTask=()=>new Promise(resolve=>setTimeout(resolve,0))}={}) {
  validate(config);
  const seeds=repeatedSeeds(base,count);
  requireValue(count*evaluationCount(config.maxIterations,config.populationSize)<=2_000_000,
    "Budget exceeds 2,000,000 objective evaluations. Reduce runs, population, or the iteration cap.");
  const runs=[];
  let interrupted=null;
  for(const seed of seeds) {
    if(signal?.aborted) break;
    const settings={...config,seed,fixedSeed:true};
    const engine=new BatAlgorithm(settings,seededRandom(seed));
    const record=createAnalyticsRecord();
    record.ingest({settings,result:engine.initialize()});
    while(!record.latest.completed && !signal?.aborted) {
      const start=performance.now();
      let batch=0;
      do {
        record.ingest({settings,result:engine.step()});
        batch++;
      } while(!record.latest.completed && batch<32 && performance.now()-start<10);
      onProgress(runs.length,record.latest.iteration,seed);
      await yieldTask();
    }
    if (record.latest.completed) {
      runs.push({...record.summary(),average:record.history.at(-1).average,configuration:settings});
      onProgress(runs.length,null,seed);
      await yieldTask();
    } else interrupted={...record.summary(),average:record.history.at(-1).average,configuration:settings};
  }
  return {version:1,baseSeed:base,requested:count,cancelled:runs.length<count,runs,interrupted,statistics:repeatStatistics(runs)};
}

export function captureRecord(record,name) {
  return readExperiment(experimentJSON(record),name);
}

