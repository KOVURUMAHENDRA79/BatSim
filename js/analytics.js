import { benchmarkView } from "./algorithm-config.js";

export const fields = [
  ["iteration","Iteration"], ["best","Best fitness"], ["average","Average fitness"], ["worst","Worst fitness"],
  ["frequency","Mean frequency"], ["loudness","Mean loudness"], ["pulse","Mean pulse rate"],
  ["flight","Ordinary proposals"], ["local","Local-search proposals"], ["accepted","Accepted proposals"],
  ["rejected","Rejected proposals"], ["bestUpdates","Best improvements"],
];
export const diagnosticKeys = fields.slice(7).map(([key])=>key);
const zeroCounts = () => Object.fromEntries(diagnosticKeys.map(key=>[key,0]));

export function distribution(population, count=12) {
  const values = population.map(bat=>bat.fitness).sort((a,b)=>a-b);
  if (!values.length) return null;
  const min=values[0], max=values.at(-1), range=max-min;
  // Scale before squaring to preserve both very large and very small spreads.
  const scale=range || 1;
  let meanOffset=0, squares=0;
  for (const [index,value] of values.entries()) {
    const position=(value-min)/scale;
    const delta=position-meanOffset;
    meanOffset+=delta/(index+1);
    squares+=delta*(position-meanOffset);
  }
  const middle=Math.floor(values.length/2);
  const median=values.length%2 ? values[middle] : values[middle-1]+(values[middle]-values[middle-1])/2;
  const binCount=range ? count : 1;
  const boundaries=Array.from({length:binCount+1},(_,i)=>min+range*(i/binCount));
  if (range && boundaries.some((value,i)=>i>0 && value<=boundaries[i-1])) {
    boundaries.splice(0,boundaries.length,min,max);
  }
  const bins=boundaries.slice(0,-1).map((low,i)=>({low,high:boundaries[i+1],count:0}));
  for (const value of values) {
    const index=bins.findIndex((bin,i)=>i===bins.length-1 || value<bin.high);
    bins[index].count++;
  }
  return {min,max,mean:min+scale*meanOffset,median,deviation:scale*Math.sqrt(Math.max(0,squares/values.length)),bins};
}

export const percentage = (part,total) => total ? part/total*100 : null;

export function createAnalyticsRecord() {
  const history=[];
  let config=null, latest=null, totals=zeroCounts(), best=null;
  return {
    history,
    get latest() {return latest;},
    get totals() {return totals;},
    get config() {return config;},
    ingest({result,settings}) {
      if (result===latest && settings===config) return false;
      if (!result || settings!==config) {history.length=0;totals=zeroCounts();best=null;}
      latest=result;
      config=settings;
      if (!result) return true;
      let frequency=0, worst=-Infinity;
      result.population.forEach((bat,i)=>{
        frequency+=(bat.frequency-frequency)/(i+1);
        worst=Math.max(worst,bat.fitness);
      });
      if (!best || result.best.fitness<best.fitness) best={fitness:result.best.fitness,position:[...result.best.position]};
      const diagnostics=result.diagnostics;
      if (diagnostics) for (const key of diagnosticKeys) totals[key]+=diagnostics[key];
      history.push({iteration:result.iteration,best:best.fitness,average:result.averageFitness,worst,frequency,
        loudness:result.averageLoudness,pulse:result.averagePulseRate,
        ...Object.fromEntries(diagnosticKeys.map(key=>[key,diagnostics?.[key]??null]))});
      return true;
    },
    summary() {
      if (!latest) return null;
      const benchmark=benchmarkView(config);
      const initial=history[0].best;
      const improvement=initial-best.fitness;
      const [x,y]=best.position;
      const [optX,optY]=benchmark.optimum.position;
      return {benchmark:benchmark.name,seed:config.seed,initialBest:initial,best:best.fitness,improvement,
        improvementPercent:percentage(improvement,Math.abs(initial)),x,y,
        optimumDistance:Math.hypot(x-optX,y-optY),optimumOutside:benchmark.outside,
        iteration:latest.iteration,proposals:totals.flight+totals.local,accepted:totals.accepted,
        elapsedMs:latest.elapsedMs,completionReason:latest.completionReason};
    },
  };
}

export function csvCell(value) {
  const text=String(value??"");
  return /[",\r\n]/.test(text) ? '"'+text.replaceAll('"','""')+'"' : text;
}

export function historyCSV(history, partial) {
  const columns=[...fields.map(([,label])=>label),"Run state"];
  return [columns,...history.map(row=>[...fields.map(([key])=>row[key]),partial?"Partial":"Completed"])]
    .map(row=>row.map(csvCell).join(",")).join("\r\n")+"\r\n";
}

export function experimentJSON(record) {
  return JSON.stringify({version:1,runState:record.latest.completed?"completed":"partial",
    configuration:record.config, replaySeed:record.config.seed, results:record.summary(),
    diagnostics:record.totals,history:record.history},null,2);
}

// Each bucket retains its observed extrema in time order. Endpoints are always drawn.
export function extremaPoints(history,key,budget) {
  if (history.length<=budget*2+2) return history;
  const points=[history[0]];
  const span=history.length-2;
  for (let i=0;i<budget;i++) {
    const start=1+Math.floor(i*span/budget), end=1+Math.floor((i+1)*span/budget);
    let min=start,max=start;
    for (let j=start+1;j<end;j++) {
      if (history[j][key]<history[min][key]) min=j;
      if (history[j][key]>history[max][key]) max=j;
    }
    points.push(history[Math.min(min,max)]);
    if (min!==max) points.push(history[Math.max(min,max)]);
  }
  points.push(history.at(-1));
  return points;
}

