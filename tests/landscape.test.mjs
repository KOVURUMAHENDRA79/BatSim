import assert from "node:assert/strict";
import {test} from "node:test";
import {sampleLandscape,samplingCache,normalise,fitnessAt,contours} from "../js/landscape.js";
import {benchmarkView,defaults,seededRandom} from "../js/algorithm-config.js";
import {BatAlgorithm} from "../js/bat-algorithm.js";
import {SearchCamera} from "../js/canvas-state.js";

test("landscape evaluates actual benchmark values in rectangular world coordinates",()=>{
  for (const objective of ["sphere","rastrigin","rosenbrock"]) {
    const b=benchmarkView({...defaults,objective,bounds:[-2,6,-3,1]});
    const s=sampleLandscape(b,5);
    assert.deepEqual(s.xs,[-2,0,2,4,6]);
    assert.deepEqual(s.ys,[-3,-2,-1,0,1]);
    for (let y=0;y<5;y++) for (let x=0;x<5;x++) assert.equal(s.values[y][x],b.evaluate(s.xs[x],s.ys[y]));
  }
});

test("linear and logarithmic mapping round-trip actual values including zero",()=>{
  for (const scale of ["linear","log"]) {
    for (const value of [0,.5,1,20,100]) {
      assert.ok(Math.abs(fitnessAt(normalise(value,0,100,scale),{min:0,max:100},scale)-value)<1e-11);
    }
    assert.equal(normalise(0,0,0,scale),.5);
    assert.equal(fitnessAt(0,{min:0,max:100},scale),0);
  }
  assert.ok(normalise(10,0,100,"log")>normalise(10,0,100,"linear"));
});

test("contours interpolate a plane and project correctly through rectangular camera transforms",()=>{
  const bounds=[-2,6,-3,1];
  const data=sampleLandscape({bounds,evaluate:x=>x},5);
  const paths=contours(data,1);
  assert.equal(paths.length,4);
  const view=new SearchCamera(bounds);
  view.setViewport({left:40,top:10,width:700,height:420});
  view.zoomAt(2,150,200);
  view.pan(22,-13);
  for (const p of paths.flat()) {
    assert.equal(p[0],1);
    const [x,y]=view.toWorld(...view.toScreen(...p));
    assert.ok(Math.hypot(x-p[0],y-p[1])<1e-12);
  }
});

test("ambiguous contours follow the bilinear saddle and resolve an exact crossing",()=>{
  const cell=values=>({xs:[0,1],ys:[0,1],values,size:2});
  const crossing=contours(cell([[1,-1],[-1,1]]),0);
  assert.equal(crossing.length,4);
  for (const segment of crossing) assert.deepEqual(segment[1],[.5,.5]);
  const positive=contours(cell([[3,-1],[-1,3]]),0);
  assert.deepEqual(positive[0],[[.75,0],[1,.25]]);
  const negative=contours(cell([[1,-3],[-3,1]]),0);
  assert.deepEqual(negative[0],[[.25,0],[0,.25]]);
});

test("samples are reused by domain and resolution, invalidated by boundary or benchmark changes",()=>{
  let calls=0;
  const b={name:"Counted",bounds:[-4,4,-1,1],evaluate:x=>{calls++;return x*x;}};
  const cached=samplingCache();
  const first=cached(b,5);
  assert.equal(cached(b,5),first);
  assert.equal(calls,25);
  cached(b,7);
  assert.equal(calls,74);
  assert.notEqual(cached({...b,bounds:[-5,4,-1,1]},5),first);
  assert.equal(calls,99);
  cached({...b,name:"Other"},5);
  assert.equal(calls,124);
});

test("all three seeded optimizers agree with and without landscape calculations",()=>{
  for (const objective of ["sphere","rastrigin","rosenbrock"]) {
    const config={...defaults,objective,maxIterations:30};
    const withView=new BatAlgorithm(config,seededRandom(789));
    const control=new BatAlgorithm(config,seededRandom(789));
    const cache=samplingCache();
    const benchmark=benchmarkView(config);
    let a=withView.initialize(), b=control.initialize();
    while (!a.completed) {
      const sample=cache(benchmark,25);
      contours(sample,fitnessAt(.5,sample,"log"));
      benchmark.evaluate(...a.best.position);
      a=withView.step(); b=control.step();
      assert.deepEqual(a.population,b.population);
      assert.deepEqual(a.best,b.best);
    }
    assert.deepEqual(withView.history,control.history);
  }
});

