import assert from "node:assert/strict";
import { test } from "node:test";
import { axes, benchmarkView, decode, defaults, encode, presetName, presets, seededRandom, validate } from "../js/algorithm-config.js";
import { BatAlgorithm } from "../js/bat-algorithm.js";
import { SearchCamera } from "../js/canvas-state.js";
import { createSimulation } from "../js/simulation.js";
import { library } from "../js/config-storage.js";

for (const [name,preset] of Object.entries(presets)) {
  test(name+" survives the versioned JSON round trip",()=>{
    const config={...defaults,...preset,objective:"rosenbrock"};
    assert.deepEqual(decode(encode(config)),config);
    assert.equal(presetName(config),name);
  });
}

test("validation accepts unsigned seed endpoints and rejects invalid numeric combinations",()=>{
  for(const seed of [0,4294967295]) validate({...defaults,seed});
  for(const patch of [{seed:-1},{seed:4294967296},{seed:1.5},{seed:"42"},{populationSize:1001},
    {gamma:Infinity},{alpha:1.1},{minFrequency:3},{bounds:[1,0,0,2]},{bounds:[0,1,2,2]},
    {bounds:[0,1e200,-1,1]},{target:NaN},{patience:0},{patience:2.5},{threshold:-1}]) {
    assert.throws(()=>validate({...defaults,...patch}));
  }
});
test("invalid documents and extra fields cannot replace an existing configuration",()=>{
  let current=structuredClone(defaults);
  for(const input of ["{","{}", JSON.stringify({version:2,configuration:defaults}),
    JSON.stringify({version:1,configuration:{...defaults,objective:["sphere"]}}),
    JSON.stringify({version:1,configuration:{...defaults,onload:"alert(1)"}}),
    JSON.stringify({version:1,configuration:{...defaults,alpha:null}})]) {
    assert.throws(()=>{current=decode(input);});
    assert.deepEqual(current,defaults);
  }
});
test("bounded library validates records and handles collisions, deletion and write failure",()=>{
  let content=null, full=false;
  const storage={getItem:()=>content,setItem:(_,value)=>{if(full)throw Error("Quota");content=value;}};
  const lib=library(storage);
  lib.save("A",defaults);
  assert.throws(()=>lib.save("A",defaults));
  lib.rename("A","B");
  assert.deepEqual(lib.load("B"),defaults);
  full=true;
  assert.throws(()=>lib.delete("B"),/Quota/);
  assert.deepEqual(lib.names(),["B"]);
  full=false;
  lib.delete("B");
  for(let i=0;i<12;i++)lib.save(String(i),defaults);
  assert.throws(()=>lib.save("overflow",defaults));
  content="broken";
  assert.throws(()=>lib.names());
  assert.throws(()=>lib.save("new",defaults));
  assert.equal(content,"broken");
});

test("rectangular boundaries govern both axes, camera fitting and optimum visibility",()=>{
  for(const objective of ["sphere","rastrigin","rosenbrock"]) {
    const c={...defaults,objective,bounds:[2,3,-9,-4]};
    const model=new BatAlgorithm(c,seededRandom(42));
    assert.equal(benchmarkView(c).outside,true);
    assert.equal(benchmarkView({...c,bounds:[-1,1,-1,1]}).outside,false);
    const camera=new SearchCamera(axes(c));
    camera.setViewport({left:10,top:10,width:600,height:400});
    for(const point of [[2,-9],[3,-4]]) {
      const screen=camera.toScreen(...point);
      assert.ok(screen[0]>=10 && screen[0]<=610 && screen[1]>=10 && screen[1]<=410);
      const world=camera.toWorld(...screen);
      assert.ok(Math.hypot(world[0]-point[0],world[1]-point[1]) < 1e-12);
    }
    let state=model.initialize();
    for(;;) {
      for(const {position:[x,y]} of state.population) assert.ok(x>=2 && x<=3 && y>=-9 && y<=-4);
      if(state.completed)break;
      state=model.step();
    }
  }
});

function stepped(patch) {
  const c={...defaults,...patch};
  const model=new BatAlgorithm(c,seededRandom(42));
  let state=model.initialize();
  while(!state.completed) state=model.step();
  return state;
}
test("stopping reasons use target, stagnation, limit priority including generation zero",()=>{
  assert.equal(stepped({target:100}).iteration,0);
  assert.equal(stepped({initialLoudness:0,patience:3,maxIterations:3}).completionReason,"Stagnation detected");
  assert.equal(stepped({initialLoudness:0,patience:3,maxIterations:10}).iteration,3);
  assert.equal(stepped({target:-1,maxIterations:2}).completionReason,"Maximum iterations reached");
  const one=stepped({maxIterations:1});
  const tie=stepped({target:one.best.fitness,maxIterations:1,patience:1,threshold:1e6});
  assert.equal(tie.iteration,1);
  assert.equal(tie.completionReason,"Target fitness reached");
});
test("stagnation accumulates small decreases against the last meaningful best",()=>{
  const model=new BatAlgorithm({...defaults,threshold:.025,patience:8},seededRandom(42));
  let state=model.initialize(), reference=state.best.fitness, stale=0;
  while(!state.completed){
    state=model.step();
    if(reference-state.best.fitness>=.025){reference=state.best.fitness;stale=0;}else stale++;
    assert.equal(state.completed,stale>=8 || state.iteration===100);
  }
});
test("generated run seed replays all published mathematical states at a different scheduling speed",async()=>{
  function run(config,speed) {
    return new Promise(resolve=>{
      const states=[];
      const sim=createSimulation(({result,settings})=>{
        states.push([result.population,result.best,result.averageFitness]);
        if(result.completed)resolve({states,seed:settings.seed});
      });
      sim.setSpeed(speed);sim.start(config);
    });
  }
  const c={...defaults,maxIterations:4};
  const first=await run(c,4);
  const replay=await run({...c,bounds:axes(c),fixedSeed:true,seed:first.seed},2);
  assert.deepEqual(replay,first);
});
test("run snapshot isolates nested bounds and initialization targets stop continuous and step execution",()=>{
  for(const action of ["start","step"]) {
    let update;
    const sim=createSimulation(next=>update=next);
    const bounds=[-1,2,-3,4];
    sim[action]({...defaults,fixedSeed:true,seed:0,bounds,target:100});
    bounds[0]=0;
    assert.equal(update.settings.bounds[0],-1);
    assert.ok(Object.isFrozen(update.settings.bounds));
    assert.equal(update.status,"completed");
    assert.equal(update.result.iteration,0);
    sim.step();
    assert.equal(update.result.iteration,0);
    sim.reset();assert.equal(update.settings,null);
  }
});
