import { color, contours, fitnessAt, normalise } from "./landscape.js";

export function createLandscapeLayer(sample, format) {
  let raster, rasterKey, paths, pathKey;

  return function paint(ctx,camera,benchmark,settings) {
    const {mode,palette,scale,density,opacity,labels} = settings;
    if (mode==="grid" || !benchmark.evaluate) return;
    const data = sample(benchmark,129);
    const {size,values,min,max,xs,ys} = data;
    if (mode!=="contours") {
      if (rasterKey?.data!==data || rasterKey.palette!==palette || rasterKey.scale!==scale) {
        raster = document.createElement("canvas");
        raster.width = raster.height = size;
        const pixels = raster.getContext("2d");
        const image = pixels.createImageData(size,size);
        const lookup = Array.from({length:256},(_,i)=>[...color(palette,i/255),255]);
        for (let y=0;y<size;y++) for (let x=0;x<size;x++) {
          const index = Math.round(normalise(values[y][x],min,max,scale)*255);
          image.data.set(lookup[index],4*((size-1-y)*size+x));
        }
        pixels.putImageData(image,0,0);
        rasterKey = {data,palette,scale};
      }
      const [x,y] = camera.toScreen(xs[0],ys.at(-1));
      const [right,bottom] = camera.toScreen(xs.at(-1),ys[0]);
      ctx.save();
      ctx.beginPath();
      ctx.rect(x,y,right-x,bottom-y);
      ctx.clip();
      ctx.globalAlpha = opacity;
      // Raster pixel centers correspond to grid vertices, including the domain edges.
      const dx = (right-x)/(size-1), dy = (bottom-y)/(size-1);
      ctx.drawImage(raster,x-dx/2,y-dy/2,dx*size,dy*size);
      ctx.restore();
    }
    if (mode==="heatmap" || min===max) return;
    if (pathKey?.data!==data || pathKey.density!==density || pathKey.scale!==scale) {
      paths = Array.from({length:density},(_,i)=>{
        const value = fitnessAt((i+1)/(density+1),data,scale);
        return {value,segments:contours(data,value)};
      });
      pathKey = {data,density,scale};
    }
    const view = camera.viewport;
    const occupied = [];
    ctx.save();
    ctx.font = "11px Consolas, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    for (const {value,segments} of paths) {
      ctx.beginPath();
      for (const [a,b] of segments) {
        ctx.moveTo(...camera.toScreen(...a));
        ctx.lineTo(...camera.toScreen(...b));
      }
      ctx.strokeStyle = "#07101db8";
      ctx.lineWidth = 2.6;
      ctx.stroke();
      ctx.strokeStyle = "#e3f7f0cb";
      ctx.lineWidth = 1;
      ctx.stroke();
      if (!labels) continue;
      for (const [a,b] of segments) {
        const [x,y] = camera.toScreen((a[0]+b[0])/2,(a[1]+b[1])/2);
        if (x<view.left+48 || x>view.left+view.width-48 || y<view.top+14 || y>view.top+view.height-14) continue;
        if (occupied.some(([px,py])=>Math.abs(x-px)<85 && Math.abs(y-py)<26)) continue;
        occupied.push([x,y]);
        ctx.strokeStyle = "#091421";
        ctx.lineWidth = 4;
        ctx.strokeText(format(value),x,y);
        ctx.fillStyle = "#fff";
        ctx.fillText(format(value),x,y);
        break;
      }
    }
    ctx.restore();
  };
}

