import {test} from "node:test";
import assert from "node:assert/strict";
import {defaults, benchmarkView, seededRandom, decode} from "../js/algorithm-config.js";
import {BatAlgorithm} from "../js/bat-algorithm.js";
import {sampleLandscape} from "../js/landscape.js";
import {createSurface} from "../js/landscape-3d.js";
import {createAnalyticsRecord, experimentJSON} from "../js/analytics.js";
import {readExperiment, comparisonCSV, MAX_FILE} from "../js/experiments.js";
import {createSimulation} from "../js/simulation.js";

// Independent forms, including 1 - cos(2a) = 2 sin²(a).
const objectives={
  sphere: {at:(x,y)=>x*x+y*y, optimum:0, bound:5.12, point:1.25},
  rastrigin: {at:(x,y)=>x*x+y*y+20*(Math.sin(Math.PI*x)**2+Math.sin(Math.PI*y)**2),
    optimum:0, bound:5.12, point:21.25},
  rosenbrock: {at:(x,y)=>Math.hypot(1-x,10*(x*x-y))**2, optimum:1, bound:2.048, point:156.5},
};
function close(a,b) {
  assert.ok(Math.abs(a-b)<=2e-13*Math.max(1,Math.abs(b)),a+" differs from "+b);
}

for (const [objective,{at,optimum,bound,point}] of Object.entries(objectives)) {
  test(objective+" matches independent values near the minimum and across a rectangular mesh",()=>{
    const view=benchmarkView({...defaults,objective});
    assert.deepEqual(view.bounds,[-bound,bound,-bound,bound]);
    assert.deepEqual(view.optimum,{position:[optimum,optimum],fitness:0});
    assert.equal(view.evaluate(optimum,optimum),0);
    close(view.evaluate(.5,-1),point);
    close(view.evaluate(optimum+1e-5,optimum-1e-5),at(optimum+1e-5,optimum-1e-5));
    const restricted=benchmarkView({...defaults,objective,bounds:[2,4,-2,-1]});
    assert.equal(restricted.outside,true);
    for (const size of [41,129]) {
      const {values}=sampleLandscape(restricted,size);
      for(const j of [0,size-1,(size-1)/2]) for(const i of [0,size-1,(size-1)/4])
        close(values[j][i],at(2+2*i/(size-1),-2+j/(size-1)));
    }
  });

  test(objective+" preserves accepted-state invariants and replay over multiple uint32 seeds",()=>{
    for (const seed of [0,42,2026,0xffffffff]) {
      const settings={...defaults,objective,seed,fixedSeed:true,bounds:[-3,2,-1,4],maxIterations:60,
        populationSize:17,minFrequency:.15,maxFrequency:2.6,initialLoudness:.85,initialPulseRate:.65,alpha:.93,gamma:.25};
      const plain=new BatAlgorithm(settings,seededRandom(seed));
      const tracked=new BatAlgorithm(settings,seededRandom(seed));
      const record=createAnalyticsRecord();
      let previous;
      for(let t=0;t<=60;t++){
        const result=t?tracked.step(t%17+1):tracked.initialize();
        const replay=t?plain.step():plain.initialize();
        record.ingest({result,settings});
        assert.deepEqual({...result,elapsedMs:0},{...replay,elapsedMs:0});
        assert.equal(result.population.length,17);
        assert.equal(result.best.fitness,Math.min(...result.population.map(b=>b.fitness)));
        let accepted=0;
        for(const [i,bat] of result.population.entries()){
          const [x,y]=bat.position;
          assert.ok(x>=-3 && x<=2 && y>=-1 && y<=4);
          close(bat.fitness,at(x,y));
          assert.ok(bat.frequency>=.15 && bat.frequency<=2.6);
          if(!t) {assert.deepEqual(bat.velocity,[0,0]);continue;}
          const before=previous.population[i];
          assert.ok(bat.fitness<=before.fitness);
          if(bat.fitness<before.fitness){
            accepted++;
            close(bat.loudness,.93*before.loudness);
            close(bat.pulseRate,.65*(1-Math.exp(-.25*t)));
          } else {
            assert.deepEqual(bat.position,before.position);
            assert.equal(bat.loudness,before.loudness);
            assert.equal(bat.pulseRate,before.pulseRate);
          }
        }
        if(t){
          const d=result.diagnostics;
          assert.ok(result.best.fitness<=previous.best.fitness);
          assert.equal(d.flight+d.local,17);
          assert.equal(d.accepted,accepted);
          assert.equal(d.rejected,17-accepted);
          assert.equal(d.bestUpdates,Number(result.best.fitness<previous.best.fitness));
          assert.equal(tracked.trace.best,previous.best);
          assert.equal(tracked.trace.meanLoudness,previous.averageLoudness);
        }
        previous=result;
      }
      assert.equal(tracked.step(),previous);
      assert.equal(tracked.history.length,61);
      assert.deepEqual(tracked.history.map(r=>r.bestFitness),record.history.map(r=>r.best));
      assert.equal(readExperiment(experimentJSON(record),"Replay").seed,seed);
    }
  });
}

function exported(overrides={}) {
  const record=createAnalyticsRecord();
  const sim=createSimulation(update=>record.ingest(update));
  sim.step({...defaults,fixedSeed:true,maxIterations:4,...overrides});
  while(sim.status==="paused") sim.step();
  return JSON.parse(experimentJSON(record));
}

test("completed imports verify parameter ranges, totals, first stop and flat records",()=>{
  for(const config of [{target:100},{initialLoudness:0,patience:2},{patience:2,threshold:100},{}]){
    const doc=exported(config);
    assert.equal(readExperiment(JSON.stringify(doc),"Valid").iteration,doc.results.iteration);
  }
  const original=exported();
  for(const change of [
    d=>d.history[0].pulse=-1,d=>d.history[1].frequency=3,d=>d.history[1].loudness=2,
    d=>d.history[0].extra=[[[1]]],d=>d.results.accepted++,d=>d.diagnostics.local++,
    d=>delete d.diagnostics,d=>d.configuration.target=100,d=>d.configuration.patience=1,
    d=>delete d.results.optimumOutside,d=>d.results.optimumDistance=-1,d=>d.results.improvementPercent=300,
  ]){
    const doc=structuredClone(original);change(doc);
    assert.throws(()=>readExperiment(JSON.stringify(doc),"Invalid"));
  }
  assert.throws(()=>readExperiment(" ".repeat(MAX_FILE+1),"Large"),/size limit/);
  assert.throws(()=>decode(" ".repeat(16385)),/16 KB/);
  assert.throws(()=>decode('{"version":1,"configuration":'+"[".repeat(1000)+"0"+"]".repeat(1000)+"}"),/configuration fields/);
});

test("comparison CSV treats names as text and leaves signed coordinates numeric",()=>{
  const run=readExperiment(JSON.stringify(exported({bounds:[-3,-2,-2,-1]})),"A");
  for(const name of ["+Class","-Class","@Class"," =Class"]){
    const line=comparisonCSV([{...run,name}]).split("\r\n")[1];
    assert.ok(line.startsWith("'"+name+","));
    assert.equal(line.split(",")[6],String(run.x));
  }
});

test("rapid controller actions leave one timer and reset cancels all pending work",t=>{
  const queue=new Map();
  let id=0,latest;
  t.mock.method(globalThis,"setTimeout",callback=>{queue.set(++id,callback);return id;});
  t.mock.method(globalThis,"clearTimeout",key=>queue.delete(key));
  const sim=createSimulation(update=>latest=update);
  for(let i=0;i<10;i++){
    sim.start(defaults);sim.start(defaults);sim.setSpeed(i%2?4:.5);
    assert.equal(queue.size,1);
    sim.pause();sim.pause();sim.step();assert.equal(latest.result.iteration,1);
    sim.resume();sim.resume();assert.equal(queue.size,1);
    sim.reset();sim.reset();assert.equal(queue.size,0);
    assert.equal(latest.result,null);
  }
});

test("3D repaints markers over a cached mesh and invalidates it on view changes",t=>{
  const frames=new Map();
  let triangles=0, markers=0, handle=0;
  const context=methods=>new Proxy(methods,{get:(obj,key)=>obj[key]??(()=>{})});
  const layer=context({fill:()=>triangles++});
  const display=context({arc:()=>markers++});
  const buffer={getContext:()=>layer};
  const canvas=Object.assign(new EventTarget(),{clientWidth:500,clientHeight:300,closest:()=>null,getContext:()=>display});
  const mocks={
    window:{devicePixelRatio:1}, document:{createElement:()=>buffer}, ResizeObserver:class {observe(){}},
    requestAnimationFrame:fn=>{frames.set(++handle,fn);return handle;}, cancelAnimationFrame:id=>frames.delete(id),
  };
  for(const [key,value] of Object.entries(mocks)){
    const original=Object.getOwnPropertyDescriptor(globalThis,key);
    t.after(()=>{if(original)Object.defineProperty(globalThis,key,original);else delete globalThis[key];});
    globalThis[key]=value;
  }
  const surface=createSurface(canvas);
  const benchmark=benchmarkView(defaults);
  const data=sampleLandscape(benchmark,3);
  const state={benchmark,data,settings:{palette:"Viridis",scale:"linear",wireframe:false}};
  function paint(){
    assert.equal(frames.size,1);
    const draw=frames.values().next().value;
    frames.clear();draw(performance.now());
  }
  surface.update(state,true);paint();
  assert.equal(triangles,8);
  surface.update({...state,result:{population:[{id:1,position:[0,0],fitness:0}]}},true);paint();
  assert.deepEqual([triangles,markers],[8,1]);
  surface.changeZoom(1.2);surface.changeZoom(1.2);paint();
  assert.equal(triangles,16);
  surface.update({...state,settings:{...state.settings,wireframe:true}},true);paint();
  assert.equal(triangles,24);
  surface.reset();surface.hide();
  assert.deepEqual([frames.size,buffer.width,buffer.height],[0,0,0]);
  surface.update(state,true);paint();
  assert.equal(triangles,32);
});
