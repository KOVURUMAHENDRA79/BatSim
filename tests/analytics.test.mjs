import assert from "node:assert/strict";
import {test} from "node:test";
import { BatAlgorithm } from "../js/bat-algorithm.js";
import {defaults,seededRandom} from "../js/algorithm-config.js";
import {createAnalyticsRecord,csvCell,distribution,experimentJSON,extremaPoints,historyCSV,percentage} from "../js/analytics.js";

const population = values=>values.map(fitness=>({fitness}));
test("histogram counts every accepted fitness and reports population statistics",()=>{
  const result=distribution(population([1,2,3,4]));
  assert.equal(result.bins.reduce((sum,bin)=>sum+bin.count,0),4);
  assert.deepEqual([result.min,result.max,result.mean,result.median],[1,4,2.5,2.5]);
  assert.ok(Math.abs(result.deviation-Math.sqrt(1.25))<1e-14);
  const identical=distribution(population(Array(1000).fill(0)));
  assert.deepEqual(identical.bins,[{low:0,high:0,count:1000}]);
  assert.equal(identical.deviation,0);
  const tiny=distribution(population([0,1e-200,2e-200]));
  assert.equal(tiny.bins.reduce((sum,bin)=>sum+bin.count,0),3);
  assert.ok(tiny.deviation>0);
  assert.equal(distribution(population([1,1+Number.EPSILON])).bins.length,1);
});

test("iteration zero, repeated publications, single steps, new runs and resets record exact history",()=>{
  const model=new BatAlgorithm(defaults,seededRandom(42));
  const record=createAnalyticsRecord();
  const settings={...defaults};
  const publish=result=>record.ingest({result,settings});
  const initial=model.initialize();
  publish(initial);
  assert.equal(publish(initial),false);
  assert.equal(record.history[0].accepted,null);
  const step=model.step();
  publish(step);
  publish(step);
  assert.deepEqual(record.history.map(x=>x.iteration),[0,1]);
  assert.equal(record.totals.accepted,step.diagnostics.accepted);
  const types=record.totals.flight+record.totals.local;
  assert.equal(types,30);
  assert.ok(Math.abs(percentage(record.totals.accepted,types)+percentage(record.totals.rejected,types)-100)<1e-12);
  assert.equal(percentage(0,0),null);
  const summary=record.summary();
  assert.equal(summary.improvement,initial.best.fitness-step.best.fitness);
  assert.equal(summary.improvementPercent,percentage(summary.improvement,initial.best.fitness));
  record.ingest({result:model.initialize(),settings:{...settings}});
  assert.equal(record.history.length,1);
  record.ingest({result:null,settings:null});
  assert.equal(record.history.length,0);
  assert.equal(record.summary(),null);
});

test("exports preserve actual seed, zero fitness, diagnostics and reproducible snapshot",()=>{
  const settings={...defaults,seed:0,target:0};
  const result=new BatAlgorithm(settings,()=>.5).initialize();
  const record=createAnalyticsRecord();
  record.ingest({result,settings});
  assert.equal(record.summary().improvementPercent,null);
  const json=JSON.parse(experimentJSON(record));
  assert.equal(json.version,1);
  assert.equal(json.runState,"completed");
  assert.equal(json.replaySeed,0);
  assert.deepEqual(json.configuration,settings);
  assert.equal(json.history[0].best,0);
  assert.equal(json.results.completionReason,"Target fitness reached");
  assert.match(historyCSV(record.history,true),/\r\n0,0,0,0,1,1,0\.5,,,,,,Partial\r\n$/);
  assert.equal(csvCell('a,"b"\n'),'"a,""b""\n"');
});

test("chart downsampling retains chronological extrema and endpoints",()=>{
  const history=Array.from({length:10001},(_,iteration)=>({iteration,best:iteration===9998?-100:1,average:iteration===573?1000:2}));
  for (const [key,index] of [["best",9998],["average",573]]) {
    const sampled=extremaPoints(history,key,70);
    assert.ok(sampled.length<=142);
    assert.equal(sampled[0],history[0]);
    assert.equal(sampled.at(-1),history.at(-1));
    assert.ok(sampled.includes(history[index]));
    assert.ok(sampled.every((row,i)=>i===0 || row.iteration>sampled[i-1].iteration));
  }
});

for (const objective of ["sphere","rastrigin","rosenbrock"]) {
  test(objective+" has identical seeded results with analytics recorded or disabled",()=>{
    const settings={...defaults,objective};
    const viewed=new BatAlgorithm(settings,seededRandom(789));
    const plain=new BatAlgorithm(settings,seededRandom(789));
    const record=createAnalyticsRecord();
    let a=viewed.initialize(), b=plain.initialize();
    for (;;) {
      record.ingest({result:a,settings});
      distribution(a.population);
      extremaPoints(record.history,"best",20);
      assert.deepEqual(a.population,b.population);
      assert.deepEqual(a.best,b.best);
      if (a.completed) break;
      a=viewed.step();b=plain.step();
    }
    assert.deepEqual(viewed.history,plain.history);
    assert.deepEqual(record.history.map(r=>[r.iteration,r.best,r.average]),plain.history.map(r=>[r.iteration,r.bestFitness,r.averageFitness]));
  });
}

