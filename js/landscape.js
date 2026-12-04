export const palettes = {
  Viridis: [[68,1,84],[59,82,139],[33,145,140],[94,201,98],[253,231,37]],
  Cividis: [[0,32,77],[52,68,110],[124,124,120],[186,169,106],[255,233,69]],
  Inferno: [[12,8,35],[87,16,110],[188,51,82],[249,139,10],[252,255,164]],
};

export function sampleLandscape(benchmark, size) {
  const [minX,maxX,minY=minX,maxY=maxX] = benchmark.bounds;
  const xs = Array.from({length:size}, (_,i) => minX + (maxX-minX)*(i/(size-1)));
  const ys = Array.from({length:size}, (_,i) => minY + (maxY-minY)*(i/(size-1)));
  const values = ys.map(y => xs.map(x => benchmark.evaluate(x,y)));
  let min = Infinity, max = -Infinity;
  for (const row of values) for (const value of row) {
    min = Math.min(min,value);
    max = Math.max(max,value);
  }
  return {xs,ys,values,min,max,size};
}

export function samplingCache() {
  let domain;
  const samples = new Map();
  return (benchmark,size) => {
    const key = [benchmark.name,...benchmark.bounds].join("/");
    if (key !== domain) { samples.clear(); domain = key; }
    if (!samples.has(size)) samples.set(size,sampleLandscape(benchmark,size));
    return samples.get(size);
  };
}

function transform(value, scale) {
  return scale === "log" ? Math.sign(value)*Math.log1p(Math.abs(value)) : value;
}

export function normalise(value,min,max,scale) {
  const low = transform(min,scale), high = transform(max,scale);
  return high === low ? 0.5 : Math.max(0,Math.min(1,(transform(value,scale)-low)/(high-low)));
}

export function fitnessAt(fraction,{min,max},scale) {
  if (fraction === 0) return min;
  if (fraction === 1) return max;
  const value = transform(min,scale)*(1-fraction)+transform(max,scale)*fraction;
  return scale === "log" ? Math.sign(value)*Math.expm1(Math.abs(value)) : value;
}

export function color(palette, fraction) {
  const stops = palettes[palette];
  const offset = fraction*(stops.length-1);
  const index = Math.min(stops.length-2,Math.floor(offset));
  return stops[index].map((v,i) => Math.round(v+(stops[index+1][i]-v)*(offset-index)));
}

export function contours(sample, level) {
  const {xs,ys,values,size} = sample;
  const segments = [];
  for (let j=0;j<size-1;j++) for (let i=0;i<size-1;i++) {
    const corners = [[xs[i],ys[j]],[xs[i+1],ys[j]],[xs[i+1],ys[j+1]],[xs[i],ys[j+1]]];
    const v = [values[j][i],values[j][i+1],values[j+1][i+1],values[j+1][i]];
    const edges = [];
    for (let e=0;e<4;e++) {
      const next = (e+1)%4;
      if ((v[e]>=level)===(v[next]>=level)) continue;
      const fraction = (level-v[e])/(v[next]-v[e]);
      edges.push(corners[e].map((start,axis)=>start+(corners[next][axis]-start)*fraction));
    }
    if (edges.length===2) segments.push(edges);
    if (edges.length===4) {
      // Asymptotic decider for the bilinear cell. Scale before multiplying.
      const delta = v.map(value=>value-level);
      const magnitude = Math.max(...delta.map(Math.abs));
      const [a,b,c,d] = delta.map(value=>value/magnitude);
      const determinant = a*c-b*d;
      if (determinant===0) {
        const denominator = a-b+c-d;
        const saddle = [xs[i]+(xs[i+1]-xs[i])*(a-d)/denominator,ys[j]+(ys[j+1]-ys[j])*(a-b)/denominator];
        for (const edge of edges) segments.push([edge,saddle]);
      } else if (determinant>0) segments.push([edges[0],edges[1]],[edges[2],edges[3]]);
      else segments.push([edges[0],edges[3]],[edges[1],edges[2]]);
    }
  }
  return segments;
}

