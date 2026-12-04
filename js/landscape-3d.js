import {color, normalise} from "./landscape.js";

export function createSurface(canvas) {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error("Canvas rendering is unavailable.");
  let azimuth = -0.65, tilt = 0.65, zoom = 1, drag, frame = null;
  let state, mesh, sampleKey, styleKey;
  const surface = document.createElement("canvas");
  const layer = surface.getContext("2d");
  if (!layer) throw Error("Surface rendering is unavailable.");
  let projectionKey;
  let lastPaint = -Infinity;
  let timer = null;

  function wake(immediate = false) {
    if (canvas.closest("[hidden]") || !state) return;
    if (immediate && timer!==null) { clearTimeout(timer); timer = null; }
    if (frame!==null || timer!==null) return;
    const delay = 120-(performance.now()-lastPaint);
    if (!immediate && delay>0) {
      timer = setTimeout(()=>{timer=null; wake(true);},delay);
    } else frame = requestAnimationFrame(draw);
  }

  function draw(timestamp) {
    frame = null;
    if (canvas.closest("[hidden]") || !state) return;
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height) return;
    lastPaint = timestamp;
    const dpr = Math.min(window.devicePixelRatio || 1,2);
    const pixelsX = Math.round(width*dpr), pixelsY = Math.round(height*dpr);
    if (canvas.width!==pixelsX || canvas.height!==pixelsY) {
      canvas.width = pixelsX; canvas.height = pixelsY;
    }
    ctx.setTransform(dpr,0,0,dpr,0,0);
    ctx.fillStyle = "#0a1423";
    ctx.fillRect(0,0,width,height);
    const {data,benchmark,result,best,selected,settings,showOptimum} = state;
    const {xs,ys,values,min,max,size} = data;
    const cx = Math.cos(azimuth), sx = Math.sin(azimuth), ct = Math.cos(tilt), st = Math.sin(tilt);
    const scale = Math.min(width,height)*0.30*zoom;
    const ratio = (value,low,high) => high===low ? 0 : (value-low)/(high-low);
    function project(x,y,fitness) {
      const u = 2*ratio(x,xs[0],xs.at(-1))-1;
      const v = 2*ratio(y,ys[0],ys.at(-1))-1;
      const z = ratio(fitness,min,max)*1.25;
      const along = u*sx+v*cx;
      return [width/2+scale*(u*cx-v*sx),height*0.61+scale*(along*st-z*ct),along*ct+z*st];
    }
    const nextStyle = settings.palette+settings.scale;
    if (sampleKey!==data || styleKey!==nextStyle) {
      mesh = [];
      for (let y=0;y<size-1;y++) for (let x=0;x<size-1;x++) {
        const a=y*size+x, b=a+1, c=a+size+1, d=a+size;
        for (const indices of [[a,b,c],[a,c,d]]) {
          const mean = indices.reduce((total,i)=>total+values[Math.floor(i/size)][i%size]/3,0);
          mesh.push({indices,fill:"rgb("+color(settings.palette,normalise(mean,min,max,settings.scale)).join(",")+")"});
        }
      }
      sampleKey=data; styleKey=nextStyle; projectionKey=null;
    }
    // A population update moves only the markers. Rasterize the sorted mesh
    // once per view, then release its projected vertices between frames.
    const key = [width,height,dpr,azimuth,tilt,zoom,settings.wireframe].join("/");
    if (key!==projectionKey) {
      const projected = values.flatMap((row,y)=>row.map((value,x)=>project(xs[x],ys[y],value)));
      const faces = mesh.map(({indices,fill})=>{
        const points=indices.map(i=>projected[i]);
        return {points,fill,depth:points.reduce((sum,p)=>sum+p[2]/3,0)};
      }).sort((a,b)=>a.depth-b.depth);
      surface.width=pixelsX;
      surface.height=pixelsY;
      layer.setTransform(dpr,0,0,dpr,0,0);
      layer.lineWidth=settings.wireframe ? 0.52 : 0.65;
      for (const {points:[a,b,c],fill} of faces) {
        layer.beginPath();layer.moveTo(a[0],a[1]);
        layer.lineTo(b[0],b[1]);layer.lineTo(c[0],c[1]);layer.closePath();
        layer.fillStyle=fill;layer.fill();
        layer.strokeStyle=settings.wireframe ? "#10203899" : fill;
        layer.stroke();
      }
      projectionKey=key;
    }
    ctx.drawImage(surface,0,0,pixelsX/dpr,pixelsY/dpr);
    const markers = [];
    function mark(position,fitness,fill,radius,shape) {
      const [x,y] = project(...position,fitness);
      markers.push({x,y,fill,radius,shape});
    }
    const bats = result?.population ?? [];
    const count = Math.min(bats.length,180);
    const selectedBat = bats.find(b=>b.id===selected);
    const indices = Array.from({length:count},(_,i)=>Math.floor(i*bats.length/count));
    if (selectedBat && !indices.includes(selectedBat.id-1)) indices[count-1]=selectedBat.id-1;
    for (const index of indices) {
      const bat = bats[index];
      if (bat.id!==selected) mark(bat.position,bat.fitness,"#65eaff",2.7,"circle");
    }
    const bat = selectedBat;
    if (bat) mark(bat.position,bat.fitness,"#e0baff",5,"circle");
    if (showOptimum && !benchmark.outside) mark(benchmark.optimum.position,benchmark.optimum.fitness,"#8affab",5,"square");
    if (best) mark(best.position,best.fitness,"#ffda72",6,"diamond");
    // Overlay exact projected positions so sampling error cannot hide a bat below a facet.
    function point({x,y,fill,radius,shape}) {
      ctx.beginPath();
      if (shape==="circle") ctx.arc(x,y,radius,0,2*Math.PI);
      else if (shape==="square") ctx.rect(x-radius,y-radius,2*radius,2*radius);
      else {
        ctx.moveTo(x,y-radius);ctx.lineTo(x+radius,y);ctx.lineTo(x,y+radius);ctx.lineTo(x-radius,y);ctx.closePath();
      }
      ctx.fillStyle=fill;ctx.fill();
      ctx.strokeStyle="#081522";ctx.lineWidth=1.4;ctx.stroke();
    }
    for (const marker of markers) point(marker);

    const base=project(xs[0],ys[0],min);
    ctx.strokeStyle="#bdd5e8";ctx.fillStyle="#e0edf8";ctx.font="12px system-ui";
    for (const [end,label] of [[project(xs.at(-1),ys[0],min),"X"],[project(xs[0],ys.at(-1),min),"Y"],[project(xs[0],ys[0],max),"Z · fitness"]]) {
      ctx.beginPath();ctx.moveTo(base[0],base[1]);ctx.lineTo(end[0],end[1]);ctx.stroke();
      ctx.fillText(label,Math.min(width-64,Math.max(6,end[0]+4)),Math.max(15,end[1]-5));
    }
    ctx.font="10px Consolas, monospace";
    for (const fraction of min===max ? [0] : [0,.5,1]) {
      const value=min*(1-fraction)+max*fraction;
      const [x,y]=project(xs[0],ys[0],value);
      ctx.fillText(Number(value.toPrecision(4)),Math.max(3,x-36),Math.max(14,y+12));
    }
  }

  function rotate(dx,dy) {
    azimuth += dx;
    tilt = Math.min(1.45,Math.max(.18,tilt+dy));
    wake(true);
  }
  function changeZoom(factor) { zoom = Math.min(3,Math.max(.55,zoom*factor)); wake(true); }
  function reset() { azimuth=-.65;tilt=.65;zoom=1;wake(true); }
  canvas.addEventListener("pointerdown",event=>{
    if (drag || event.button!==0) return;
    drag={id:event.pointerId,x:event.clientX,y:event.clientY};
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener("pointermove",event=>{
    if (drag?.id!==event.pointerId) return;
    rotate((event.clientX-drag.x)*.009,(event.clientY-drag.y)*.009);
    drag.x=event.clientX;drag.y=event.clientY;
  });
  for (const type of ["pointerup","pointercancel","lostpointercapture"]) canvas.addEventListener(type,()=>{drag=null;});
  canvas.addEventListener("wheel",event=>{event.preventDefault();changeZoom(Math.exp(-event.deltaY*.001));},{passive:false});
  canvas.addEventListener("keydown",event=>{
    const directions={ArrowLeft:[-.15,0],ArrowRight:[.15,0],ArrowUp:[0,-.12],ArrowDown:[0,.12]};
    if (Object.hasOwn(directions,event.key)) rotate(...directions[event.key]);
    else if (event.key==="+" || event.key==="=") changeZoom(1.2);
    else if (event.key==="-") changeZoom(1/1.2);
    else if (event.key==="0") reset();
    else return;
    event.preventDefault();
  });
  new ResizeObserver(()=>wake(true)).observe(canvas);
  return {
    update(next,immediate) {state=next;wake(immediate);},
    hide() {
      if(frame!==null) cancelAnimationFrame(frame);
      clearTimeout(timer);frame=timer=null;state=null;
      mesh=null;sampleKey=null;projectionKey=null;
      surface.width=surface.height=0;
    },
    changeZoom,reset,
  };
}

