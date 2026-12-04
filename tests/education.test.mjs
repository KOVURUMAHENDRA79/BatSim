import assert from "node:assert/strict";
import {test} from "node:test";
import { BatAlgorithm } from "../js/bat-algorithm.js";
import { createSimulation } from "../js/simulation.js";
import { defaults, seededRandom } from "../js/algorithm-config.js";
import { calculate, makeExample } from "../js/education-math.js";

test("seven calculators use BatSim equations and reject invalid inputs",()=>{
  assert.equal(calculate("frequency",[1,5,.25]).result,2);
  assert.deepEqual(calculate("velocity",[1,2,4,7,3,10,2]).result,[3,-4]);
  assert.deepEqual(calculate("position",[10,5,3,-4]).result,[13,1]);
  assert.deepEqual(calculate("local",[1,0,.25,.625,1]).result,[.5,.25]);
  assert.equal(calculate("acceptance",[1,.3,.5,.49]).result,"Accepted");
  assert.equal(calculate("acceptance",[1,.3,.5,.5]).result,"Rejected");
  assert.equal(calculate("acceptance",[1,1,.5,.49]).result,"Rejected");
  assert.equal(calculate("loudness",[.9,1]).result,.9);
  assert.equal(calculate("pulse",[.5,.5,1]).result,.5*-Math.expm1(-.5));
  for (const [id,inputs] of [["frequency",[2,1,.5]],["position",[NaN,0,0,0]],["pulse",[.5,1,1.5]],["pulse",[.5,1,0]],["loudness",[1.2,1]],["local",[0,0,-1,.5,1]]]) {
    assert.throws(()=>calculate(id,inputs),RangeError);
  }
});

test("Sphere walkthrough records both branches, clamped flight and strict acceptance",()=>{
  const {initial,final,trace}=makeExample();
  assert.deepEqual(initial.population.map(b=>[b.position,b.fitness]),[[[1,0],1],[[1.75,0],3.0625]]);
  assert.equal(trace.beta,.5);
  assert.equal(trace.frequency,1);
  assert.equal(trace.localDraw,.75);
  assert.equal(trace.local,true);
  assert.deepEqual(trace.samples,[.25,.625]);
  assert.deepEqual(trace.offsets,[-.5,.25]);
  assert.deepEqual(trace.candidate,[.5,.25]);
  assert.equal(trace.fitness,.3125);
  assert.equal(trace.acceptanceDraw,.25);
  assert.equal(trace.accept,true);
  assert.equal(final.best.fitness,.3125);
  assert.equal(final.best.loudness,.9);
  assert.equal(final.best.pulseRate,.5*-Math.expm1(-.5));
  assert.equal(final.completionReason,"Maximum iterations reached");
  const rejected=makeExample(2).trace;
  assert.deepEqual(rejected.rawFlight,[2.5,0]);
  assert.deepEqual(rejected.flight,[2,0]);
  assert.deepEqual(rejected.velocity,[0,0]);
  assert.equal(rejected.local,false);
  assert.equal(rejected.samples,null);
  assert.equal(rejected.offsets,null);
  assert.equal(rejected.accept,false);
});

test("live simulation publishes just the requested iteration trace without changing the episode",()=>{
  let publication;
  const sim=createSimulation(update=>{publication=update;});
  sim.step({...defaults,fixedSeed:true,seed:0});
  assert.equal(publication.trace,null);
  sim.traceBat(7);
  const previous=publication.result.population[6];
  const oldBest=publication.result.best;
  sim.step();
  assert.equal(publication.trace.previous,previous);
  assert.equal(publication.trace.best,oldBest);
  assert.equal(publication.trace.iteration,2);
  sim.traceBat(null);
  sim.step();
  assert.equal(publication.trace,null);
  sim.reset();
  assert.equal(publication.trace,null);
});

for (const objective of ["sphere","rastrigin","rosenbrock"]) {
  test(objective+" traces and educational runs preserve seeded iteration results",()=>{
    const settings={...defaults,objective};
    const tracked=new BatAlgorithm(settings,seededRandom(37));
    const reference=new BatAlgorithm(settings,seededRandom(37));
    tracked.initialize();
    reference.initialize();
    for (let i=0;i<settings.maxIterations;i++) {
      const id=i%settings.populationSize+1;
      const a=tracked.step(id), b=reference.step();
      calculate("frequency",[0,2,.5]);
      makeExample();
      assert.equal(tracked.trace.previous.id,id);
      assert.equal(tracked.trace.iteration,a.iteration);
      assert.deepEqual(a.population,b.population);
      assert.deepEqual(a.best,b.best);
      assert.deepEqual(a.diagnostics,b.diagnostics);
      assert.equal(a.completionReason,b.completionReason);
    }
    assert.deepEqual(tracked.history,reference.history);
  });
}

