import { extremaPoints } from "./analytics.js";

const ink="#e2edf9";
const grid="#344964";
const axisNumber = value => {
  if (value===0) return "0";
  return Math.abs(value)<.01 || Math.abs(value)>=1e4 ? value.toExponential(1) : String(Number(value.toPrecision(4)));
};

function surface(canvas) {
  const width=canvas.clientWidth, height=canvas.clientHeight;
  if (!width || !height) return null;
  const ctx=canvas.getContext("2d");
  if (!ctx) return null;
  const dpi=Math.min(devicePixelRatio || 1,2);
  const w=Math.round(width*dpi), h=Math.round(height*dpi);
  if (canvas.width!==w || canvas.height!==h) {canvas.width=w;canvas.height=h;}
  ctx.setTransform(w/width,0,0,h/height,0,0);
  ctx.fillStyle="#0a1423";ctx.fillRect(0,0,width,height);
  const large=Boolean(canvas.closest(".presenting"));
  ctx.fillStyle=ink;
  ctx.font=(large ? "600 14px" : "12px")+" system-ui";
  return {ctx,width,height,left:large?73:64,right:width-19,top:26,bottom:height-47};
}

function axes(plot,xTicks,yTicks,xTitle,yTitle) {
  const {ctx,left,right,top,bottom,height}=plot;
  ctx.textAlign="right";ctx.textBaseline="middle";
  for (const [y,label] of yTicks) {
    ctx.strokeStyle=grid;ctx.beginPath();ctx.moveTo(left,y);ctx.lineTo(right,y);ctx.stroke();
    ctx.fillStyle=ink;ctx.fillText(label,left-7,y);
  }
  ctx.textAlign="center";
  for (const [x,label] of xTicks) ctx.fillText(label,x,bottom+13);
  ctx.fillText(xTitle,(left+right)/2,height-9);
  ctx.textAlign="left";ctx.fillText(yTitle,left,10);
}

export function drawSeries(canvas, history, series, {log=false,reference=null,selected=null,yTitle="Objective fitness",includeLegend=false,xTitle="Iteration"}={}) {
  const plot=surface(canvas);
  if (!plot || (!history.length && !series.some(item=>item.history?.length))) return null;
  if (includeLegend) {plot.bottom-=38;plot.height-=38;}
  const {ctx,left,right,top,bottom,width}=plot;
  const last=Math.max(history.at(-1)?.iteration??0,...series.map(item=>item.history?.at(-1)?.iteration??0));
  const transform=log ? value=>Math.sign(value)*Math.log1p(Math.abs(value)) : value=>value;
  const inverse=log ? value=>Math.sign(value)*Math.expm1(Math.abs(value)) : value=>value;
  const groups=series.map(item=>({...item,points:extremaPoints(item.history??history,item.key,Math.max(20,Math.floor(width/4)))}));
  let min=reference??Infinity,max=reference??-Infinity;
  for (const item of groups) for (const row of item.points) {
    min=Math.min(min,row[item.key]);max=Math.max(max,row[item.key]);
  }
  const hasValues=min!==Infinity;
  if (!hasValues) {min=0;max=1;}
  const low=transform(min), high=transform(max);
  const x=iteration=>last ? left+(right-left)*iteration/last : (left+right)/2;
  const y=value=>high===low ? (top+bottom)/2 : bottom-(bottom-top)*(transform(value)-low)/(high-low);
  const xTicks=[...new Set(Array.from({length:width<370?3:5},(_,i)=>Math.round(last*i/(width<370?2:4))))].map(i=>[x(i),i]);
  const yTicks=max===min ? [[y(min),axisNumber(min)]] : Array.from({length:5},(_,i)=>{
    const t=i/4, value=i===0?min:i===4?max:inverse(low*(1-t)+high*t);
    return [bottom-(bottom-top)*t,axisNumber(value)];
  });
  axes(plot,xTicks,yTicks,xTitle,yTitle);
  ctx.save();ctx.beginPath();ctx.rect(left-4,top-4,right-left+8,bottom-top+8);ctx.clip();
  if (reference!==null) {
    ctx.setLineDash([5,4]);ctx.strokeStyle="#8ee9a6";
    ctx.beginPath();ctx.moveTo(left,y(reference));ctx.lineTo(right,y(reference));ctx.stroke();ctx.setLineDash([]);
  }
  for (const {key,color,points,dash} of groups) {
    ctx.strokeStyle=ctx.fillStyle=color;ctx.lineWidth=2;
    ctx.setLineDash(dash??[]);
    ctx.beginPath();
    points.forEach((row,i)=>i ? ctx.lineTo(x(row.iteration),y(row[key])) : ctx.moveTo(x(row.iteration),y(row[key])));
    ctx.stroke();
    const row=points.at(-1);
    ctx.beginPath();ctx.arc(x(row.iteration),y(row[key]),2.8,0,Math.PI*2);ctx.fill();
  }
  ctx.setLineDash([]);
  if (selected!==null) {
    ctx.strokeStyle="#cad9ea";ctx.lineWidth=1;
    ctx.beginPath();ctx.moveTo(x(selected),top);ctx.lineTo(x(selected),bottom);ctx.stroke();
  }
  ctx.restore();
  if (!hasValues) {ctx.textAlign="center";ctx.fillText("Enable a fitness series",x(last/2),(top+bottom)/2);}
  if (includeLegend) {
    const entries=[...series,...(reference===null?[]:[{label:"Known optimum",color:"#8ee9a6"}])];
    ctx.textAlign="left";
    entries.forEach(({label,color},i)=>{
      ctx.fillStyle=color;
      ctx.fillText(label,10+(i%2)*Math.floor(width/2),plot.height+7+Math.floor(i/2)*14);
    });
  }
  return {iterationAt:px=>Math.min(last,Math.max(0,Math.round((px-left)*last/(right-left))))};
}

export function drawHistogram(canvas, stats, countLabel="Number of bats") {
  const plot=surface(canvas);
  if (!plot || !stats) return;
  const {ctx,left,right,top,bottom}=plot;
  const {bins,min,max}=stats;
  const peak=Math.max(...bins.map(bin=>bin.count));
  const ceiling=Math.max(4,Math.ceil(peak/4)*4);
  const y=count=>bottom-(bottom-top)*count/ceiling;
  const binWidth=(right-left)/bins.length;
  axes(plot,min===max ? [[(left+right)/2,axisNumber(min)]]
    : [[left,axisNumber(min)],[(left+right)/2,axisNumber(min+(max-min)/2)],[right,axisNumber(max)]],
    Array.from({length:5},(_,i)=>[y(ceiling*i/4),ceiling*i/4]),"Fitness intervals",countLabel);
  ctx.fillStyle="#60ddeb";
  bins.forEach(({count},i)=>ctx.fillRect(left+i*binWidth+2,y(count),Math.max(1,binWidth-4),bottom-y(count)));
}

