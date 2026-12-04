import assert from "node:assert/strict";
import {test} from "node:test";
import {createSimulation} from "../js/simulation.js";
import {createAnalyticsRecord,experimentJSON} from "../js/analytics.js";
import {defaults} from "../js/algorithm-config.js";
import {captureRecord,comparison,comparisonCSV,evaluationCount,executeRepeated,readExperiment,repeatedSeeds,repeatStatistics,saveExperiments,storedExperiments} from "../js/experiments.js";
import {questions,quizScore} from "../js/classroom.js";
import {setupPresentation} from "../js/presentation.js";

function completed(configuration={}) {
  const record=createAnalyticsRecord();
  const simulation=createSimulation(update=>record.ingest(update));
  simulation.step({...defaults,maxIterations:2,seed:37,fixedSeed:true,...configuration});
  simulation.step();
  return record;
}
test("capture and compare completed runs, including evaluation budgets and local persistence",()=>{
  const a=captureRecord(completed(),"Baseline");
  const b=captureRecord(completed({populationSize:20,maxIterations:2,bounds:[-2,2,-3,3],target:-1}),"Variant");
  const c=captureRecord(completed({objective:"rosenbrock"}),"Valley");
  assert.equal(a.history.length,3);
  assert.equal(a.average,a.history.at(-1).average);
  assert.equal(evaluationCount(a.iteration,a.configuration.populationSize),90);
  assert.equal(comparison([a,b]).overlay,true);
  assert.deepEqual(comparison([a,b]).warnings,["Search boundaries differ.","Population sizes differ.","Stopping conditions differ."]);
  assert.equal(comparison([a,c]).overlay,false);
  assert.match(comparisonCSV([{...a,name:'=test,"one"'}]),/"'=test,""one"""/);
  let saved=null;
  const store={getItem:()=>saved,setItem:(_,value)=>saved=value};
  saveExperiments(store,[a,b]);
  assert.deepEqual(storedExperiments(store),[a,b]);
  assert.throws(()=>saveExperiments(store,[a,b,c,a,b]),/four/);
});
test("experiment import rejects partial, malformed, inconsistent, and fabricated history",()=>{
  const record=completed();
  const source=experimentJSON(record);
  assert.equal(readExperiment(source,"Import").seed,37);
  assert.throws(()=>readExperiment("{","Import"),SyntaxError);
  for (const change of [
    d=>d.runState="partial",d=>d.version=2,d=>d.replaySeed=0,d=>d.configuration.alpha=2,
    d=>d.history.pop(),d=>d.history[1].iteration=2,d=>d.history[1].best=1e20,
    d=>d.history[1].accepted=1000,d=>d.results.x=999,
  ]) {
    const doc=JSON.parse(source);change(doc);
    assert.throws(()=>readExperiment(JSON.stringify(doc),"Import"));
  }
});
test("repeated seeds reproduce all mathematical results and isolate the main run",async()=>{
  assert.equal(new Set(repeatedSeeds(0xffffffff,10)).size,10);
  const config={...defaults,maxIterations:4,populationSize:10};
  const main=completed();
  const initial=main.latest;
  const saved=JSON.stringify(main.history);
  const run=()=>executeRepeated(config,0xffffffff,3,{yieldTask:async()=>{}});
  const a=await run(), b=await run();
  const math=batch=>batch.runs.map(({elapsedMs,...result})=>result);
  assert.deepEqual(math(a),math(b));
  assert.deepEqual(a.runs.map(run=>run.seed),repeatedSeeds(0xffffffff,3));
  assert.equal(main.latest,initial);
  assert.equal(JSON.stringify(main.history),saved);
  const stats=repeatStatistics([{best:1,iteration:2,elapsedMs:3},{best:3,iteration:4,elapsedMs:7}]);
  assert.deepEqual([stats.min,stats.max,stats.mean,stats.median,stats.deviation,stats.iterations,stats.elapsedMs],[1,3,2,2,1,3,5]);
  assert.equal(stats.bins.reduce((sum,bin)=>sum+bin.count,0),2);
});
test("repeated run cancellation retains completed runs and enforces the requested budget",async()=>{
  const abort=new AbortController();
  const batch=await executeRepeated({...defaults,maxIterations:2},42,5,{signal:abort.signal,
    onProgress(done,iteration) {if(done===1 && iteration===null)abort.abort();},yieldTask:async()=>{}});
  assert.equal(batch.cancelled,true);
  assert.equal(batch.runs.length,1);
  const interrupt=new AbortController();
  const partial=await executeRepeated({...defaults,maxIterations:100},42,3,{
    signal:interrupt.signal,onProgress:()=>interrupt.abort(),yieldTask:async()=>{},
  });
  assert.equal(partial.runs.length,0);
  assert.ok(partial.interrupted.iteration>0);
  assert.equal(partial.statistics,null);
  await assert.rejects(executeRepeated({...defaults,populationSize:1000,maxIterations:10000},42,10),/Budget/);
});
test("quiz records correct answers and identifies misses",()=>{
  assert.equal(questions.length,15);
  assert.ok(questions.every(question=>question[1].length===4));
  const answers=questions.map(question=>question[2]);
  assert.equal(quizScore(answers).percent,100);
  answers[4]=(answers[4]+1)%4;
  assert.equal(quizScore(answers).correct,14);
  assert.deepEqual(quizScore(answers).incorrect,[4]);
});
test("presentation toggles the existing workspace and leaves a running model untouched",()=>{
  const simulation=createSimulation(()=>{});
  simulation.start({...defaults,fixedSeed:true});
  const context=new EventTarget();
  const root={ownerDocument:context,classList:{toggle(name,value){assert.equal(name,"presenting");this.active=value;}}};
  const enter={focus(){},setAttribute(){}},exit={focus(){}};
  const fullscreen={active:false};
  const mode=setupPresentation(root,enter,exit,fullscreen);
  enter.onclick();
  assert.equal(mode.active,true);
  fullscreen.active=true;
  exit.onclick();
  assert.equal(mode.active,true);
  fullscreen.active=false;
  const escape=new Event("keydown");Object.defineProperty(escape,"key",{value:"Escape"});
  context.dispatchEvent(escape);
  assert.equal(mode.active,false);
  assert.equal(simulation.status,"running");
  simulation.pause();
});

