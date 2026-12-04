import { getBenchmark } from "./optimization-functions.js";

export const RUN_LIMITS = Object.freeze({populationSize: 1000, maxIterations: 10000});
export const standard = Object.freeze({populationSize:30,maxIterations:100,minFrequency:0,maxFrequency:2,initialLoudness:1,initialPulseRate:0.5,alpha:0.9,gamma:0.9});
export const presets = Object.freeze({
  "Standard Configuration": standard,
  "Quick Classroom Demo": {...standard,populationSize:15,maxIterations:50},
  "Broad Search Configuration": {...standard,populationSize:50,maxIterations:150,maxFrequency:3,initialPulseRate:0.2,alpha:0.98,gamma:0.2},
  "Refinement-Oriented Configuration": {...standard,maxIterations:150,maxFrequency:1,initialLoudness:0.8,initialPulseRate:0.2,alpha:0.95,gamma:0.2},
  "Large Population Experiment": {...standard,populationSize:200,maxIterations:200,alpha:0.95,gamma:0.5},
});
export const defaults = Object.freeze({...standard,objective:"sphere",fixedSeed:false,seed:42,bounds:null,target:null,patience:null,threshold:0});
export function generateSeed() { return crypto.getRandomValues(new Uint32Array(1))[0]; }
export function seededRandom(seed) {
  return () => { seed = (Math.imul(seed,1664525) + 1013904223) >>> 0; return seed / 2 ** 32; };
}
export function axes(config) {
  const b = config.bounds ?? getBenchmark(config.objective).bounds;
  return b.length === 4 ? b : [...b,...b];
}
export function benchmarkView(config) {
  const benchmark = getBenchmark(config.objective);
  const bounds = axes(config);
  const [x,y] = benchmark.optimum.position;
  return {...benchmark,bounds,outside:x<bounds[0] || x>bounds[1] || y<bounds[2] || y>bounds[3]};
}
function requireValue(condition,message) { if (!condition) throw new RangeError(message); }
export function validate(config) {
  requireValue(typeof config.objective === "string", "Choose a supported optimization function.");
  const benchmark = getBenchmark(config.objective);
  for (const [key,limit] of Object.entries(RUN_LIMITS)) requireValue(Number.isInteger(config[key]) && config[key]>=1 && config[key]<=limit,key+" must be an integer from 1 to "+limit+".");
  for (const key of Object.keys(standard)) requireValue(Number.isFinite(config[key]) && config[key]>=0,key+" must be finite and nonnegative.");
  requireValue(config.maxFrequency>=config.minFrequency,"Maximum frequency must be at least the minimum.");
  requireValue(config.alpha<=1 && config.initialPulseRate<=1,"Alpha and initial pulse must be between 0 and 1.");
  requireValue(typeof config.fixedSeed==="boolean" && Number.isInteger(config.seed) && config.seed>=0 && config.seed<=4294967295,"Use an integer seed from 0 to 4294967295.");
  requireValue(config.target===null || Number.isFinite(config.target),"Target fitness must be finite.");
  requireValue(config.patience===null || (Number.isSafeInteger(config.patience) && config.patience>0),"Stagnation window must be a positive integer.");
  requireValue(Number.isFinite(config.threshold) && config.threshold>=0,"Minimum improvement must be finite and nonnegative.");
  requireValue(config.bounds===null || (Array.isArray(config.bounds) && config.bounds.length===4 && config.bounds.every(Number.isFinite)),"Enter four finite bounds.");
  const [a,b,c,d] = axes(config);
  requireValue(a<b && c<d,"Each minimum bound must be below its maximum.");
  const span=Math.max(b-a,d-c);
  requireValue(Number.isFinite(span*config.maxFrequency) && Number.isFinite(span*1e5) && Number.isFinite(1e5/span) && [a,b,Math.min(b,Math.max(a,0))].every(x=>[c,d].every(y=>Number.isFinite(benchmark.evaluate(x,y)))),"Bounds or frequency exceed the safe numerical range.");
  return config;
}
function exactKeys(object,keys) {
  requireValue(object && typeof object==="object" && !Array.isArray(object) && Object.keys(object).length===keys.length && keys.every(k=>Object.hasOwn(object,k)),"Unexpected or missing configuration fields.");
}
export function encode(config) { return JSON.stringify({version:1,configuration:validate(config)},null,2); }
export function decode(text) {
  requireValue(typeof text==="string" && text.length<=16384,"Configuration exceeds 16 KB.");
  const doc=JSON.parse(text);
  exactKeys(doc,["version","configuration"]);
  requireValue(doc.version===1,"Unsupported configuration version.");
  exactKeys(doc.configuration,Object.keys(defaults));
  return validate(doc.configuration);
}
export function presetName(c) {
  return Object.keys(presets).find(name=>Object.keys(standard).every(k=>presets[name][k]===c[k])) ?? "Custom Configuration";
}
export function runSummary(c) {
  const [a,b,d,e]=axes(c);
  return [c.name ?? presetName(c),getBenchmark(c.objective).name+" · Seed "+c.seed,
    c.populationSize+" bats · "+c.maxIterations+" iterations",
    "Frequency ["+c.minFrequency+", "+c.maxFrequency+"]",
    "Initial loudness "+c.initialLoudness+" · Initial pulse "+c.initialPulseRate,
    "Alpha "+c.alpha+" · Gamma "+c.gamma,
    "X ["+a+", "+b+"] · Y ["+d+", "+e+"]",
    "Target "+(c.target??"off")+" · Stagnation "+(c.patience ? c.patience+" iterations, minimum improvement "+c.threshold : "off")].join("\n");
}
