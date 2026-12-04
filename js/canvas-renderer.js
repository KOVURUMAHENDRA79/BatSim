import { createLandscapeLayer } from "./landscape-layer.js";
import { BatVisualState, nearestBat, SearchCamera } from "./canvas-state.js";
import { EchoField, drawEchoes } from "./echolocation.js";

const FLAP_FRAMES = 7;
const BACKGROUND_TRAILS = 28;
export const BAT_SHAPE = "M0 .64Q-.15 .34-.36 .43Q-.43 .1-.65 .27Q-.72-.01-1 .04Q-.9-.49-.53-.43Q-.34-.41-.2-.22L-.14-.33-.12-.55 0-.43 .12-.55 .14-.33 .2-.22Q.34-.41.53-.43Q.9-.49 1 .04Q.72-.01.65 .27Q.43 .1.36 .43Q.15 .34 0 .64Z";

function viewportFor(width, height) {
  const left = width < 420 ? 43 : 54;
  const top = width < 430 ? 85 : 65;
  return { left, top, width: width - left - 18, height: height - top - 32 };
}

function inside(view, x, y) {
  return x >= view.left && x <= view.left + view.width
    && y >= view.top && y <= view.top + view.height;
}

function clipPlot(ctx, view) {
  ctx.beginPath();
  ctx.rect(view.left, view.top, view.width, view.height);
  ctx.clip();
}

function line(ctx, x1, y1, x2, y2) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function circle(ctx, x, y, radius) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
}

function ticks(minimum, maximum, step) {
  const first = Math.ceil(minimum / step);
  const last = Math.floor(maximum / step);
  return Array.from({ length: Math.max(0, last - first + 1) }, (_, index) => (first + index) * step);
}

function tickFormat(value) {
  return String(Number(value.toPrecision(6))).replace("-", "−");
}

function paintBackground(ctx, width, height, camera, showGrid, paintLayer) {
  const view = camera.viewport;
  const right = view.left + view.width;
  const bottom = view.top + view.height;
  const [minimum, maximum, minY=minimum, maxY=maximum] = camera.bounds;
  const [leftBound, topBound] = camera.toScreen(minimum, maxY);
  const [rightBound, bottomBound] = camera.toScreen(maximum, minY);
  const [minimumX, maximumY] = camera.toWorld(view.left, view.top);
  const [maximumX, minimumY] = camera.toWorld(right, bottom);
  const [originX, originY] = camera.toScreen(0, 0);
  const illumination = ctx.createRadialGradient(width * 0.52, height * 0.52, 0, width * 0.52, height * 0.52, Math.max(width, height) * 0.68);
  illumination.addColorStop(0, "#11223a");
  illumination.addColorStop(1, "#080e1a");
  ctx.fillStyle = illumination;
  ctx.fillRect(0, 0, width, height);

  const idealStep = (width < 430 ? 39 : 52) / camera.scale;
  const magnitude = 10 ** Math.floor(Math.log10(idealStep));
  const mantissa = [1, 2, 5, 10].find((size) => size * magnitude >= idealStep);
  const step = mantissa * magnitude;
  const xTicks = ticks(minimumX, maximumX, step);
  const yTicks = ticks(minimumY, maximumY, step);

  ctx.save();
  clipPlot(ctx, view);
  ctx.fillStyle = "#32779515";
  ctx.fillRect(leftBound, topBound, rightBound - leftBound, bottomBound - topBound);
  paintLayer?.(ctx,camera);
  if (showGrid) {
    const minorStep = step / (mantissa === 2 ? 4 : 5);
    ctx.strokeStyle = "#213750";
    for (const value of ticks(minimumX, maximumX, minorStep)) {
      const [x] = camera.toScreen(value, 0);
      line(ctx, x, view.top, x, bottom);
    }
    for (const value of ticks(minimumY, maximumY, minorStep)) {
      const [, y] = camera.toScreen(0, value);
      line(ctx, view.left, y, right, y);
    }
    ctx.strokeStyle = "#28435b";
    for (const value of xTicks) {
      const [x] = camera.toScreen(value, 0);
      line(ctx, x, view.top, x, bottom);
    }
    for (const value of yTicks) {
      const [, y] = camera.toScreen(0, value);
      line(ctx, view.left, y, right, y);
    }
  }

  ctx.strokeStyle = "#6394ad";
  line(ctx, originX, view.top, originX, bottom);
  line(ctx, view.left, originY, right, originY);
  ctx.setLineDash([5, 4]);
  ctx.strokeStyle = "#8aa6c0";
  ctx.strokeRect(leftBound, topBound, rightBound - leftBound, bottomBound - topBound);
  ctx.restore();

  ctx.strokeStyle = "#3c627d";
  line(ctx, view.left, view.top, view.left, bottom);
  line(ctx, view.left, bottom, right, bottom);
  ctx.fillStyle = "#aabed6";
  ctx.font = "11px Consolas, monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  for (const value of xTicks) {
    const [x] = camera.toScreen(value, 0);
    line(ctx, x, bottom, x, bottom + 4);
    ctx.fillText(tickFormat(value), x, bottom + 8);
  }
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  for (const value of yTicks) {
    const [, y] = camera.toScreen(0, value);
    line(ctx, view.left - 4, y, view.left, y);
    ctx.fillText(tickFormat(value), view.left - 7, y);
  }
  ctx.fillStyle = "#77d8e4";
  ctx.font = "bold 12px Consolas, monospace";
  ctx.fillText("Y", view.left - 7, view.top - 13);
  ctx.textAlign = "left";
  ctx.fillText("X", right - 3, bottom + 24);
}

function makeBatSprites(radius, scale) {
  const size = Math.ceil(radius * 2 + 10);
  const path = new Path2D(BAT_SHAPE);
  return Array.from({ length: FLAP_FRAMES }, (_, index) => {
    const sprite = document.createElement("canvas");
    sprite.width = sprite.height = Math.ceil(size * scale);
    const ctx = sprite.getContext("2d");
    ctx.translate(sprite.width / 2, sprite.height / 2);
    ctx.scale(radius * scale, radius * scale * (0.7 + 0.65 * index / (FLAP_FRAMES - 1)));
    ctx.shadowColor = "#45dff9";
    ctx.shadowBlur = 3 * scale;
    ctx.fillStyle = "#50d3ea";
    ctx.fill(path);
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "#adf0f5";
    ctx.lineWidth = 0.09;
    ctx.stroke(path);
    return { sprite, size };
  });
}

function drawTrajectory(ctx, camera, track, point, progress, selected) {
  const { history, from, to } = track;
  if (history.length < 2) return;

  ctx.strokeStyle = selected ? "#a9f1f9" : "#58d5f6";
  ctx.lineWidth = selected ? 1.75 : 0.9;
  let [x, y] = camera.toScreen(...history[0]);
  let lastDx = 0;
  let lastDy = 0;
  for (let index = 1; index < history.length; index++) {
    const atHead = index === history.length - 1 && progress < 1 && from !== to;
    const [nextX, nextY] = atHead ? [point.x, point.y] : camera.toScreen(...history[index]);
    ctx.globalAlpha = (selected ? 0.8 : 0.34) * index / (history.length - 1);
    line(ctx, x, y, nextX, nextY);
    lastDx = nextX - x;
    lastDy = nextY - y;
    x = nextX;
    y = nextY;
  }
  if (Math.hypot(lastDx, lastDy) > 8) {
    const angle = Math.atan2(lastDy, lastDx);
    const offset = selected ? 8 : 5;
    const arrowX = x - offset * Math.cos(angle);
    const arrowY = y - offset * Math.sin(angle);
    ctx.beginPath();
    ctx.moveTo(arrowX - 5 * Math.cos(angle - 0.55), arrowY - 5 * Math.sin(angle - 0.55));
    ctx.lineTo(arrowX, arrowY);
    ctx.lineTo(arrowX - 5 * Math.cos(angle + 0.55), arrowY - 5 * Math.sin(angle + 0.55));
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function drawLabels(ctx, projected, selectedId) {
  const occupied = new Set();
  let count = 0;
  ctx.font = "10px Consolas, monospace";
  ctx.fillStyle = "#c6e8f4";
  ctx.textAlign = "left";
  for (const point of projected) {
    if (!point.visible || point.id === selectedId) continue;
    const cell = Math.floor(point.x / 38) + ":" + Math.floor(point.y / 17);
    if (occupied.has(cell)) continue;
    occupied.add(cell);
    ctx.fillText("#" + point.id, point.x + 7, point.y - 6);
    if (++count === 36) break;
  }
}

function drawSolutionMarkers(ctx, camera, best, optimum, time, animated, format) {
  const view = camera.viewport;
  const label = (title, detail, x, y, color, leftSide, overrideY) => {
    ctx.font = "600 11px system-ui, sans-serif";
    const titleWidth = ctx.measureText(title).width;
    ctx.font = "10px Consolas, monospace";
    const w = 15 + Math.max(titleWidth, ...detail.map((text) => ctx.measureText(text).width));
    const h = 25 + detail.length * 13;
    const left = Math.max(view.left + 3, Math.min(view.left + view.width - w - 3, x + (leftSide ? -w - 13 : 13)));
    const top = Math.max(view.top + 4, Math.min(view.top + view.height - h - 3, overrideY ?? y + (leftSide ? -h - 13 : 13)));
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.6;
    line(ctx, x, y, Math.max(left, Math.min(left + w, x)), leftSide ? top + h : top);
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.roundRect(left, top, w, h, 5);
    ctx.fillStyle = "#0b1625f2";
    ctx.fill();
    ctx.strokeStyle = color + "80";
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.font = "600 11px system-ui, sans-serif";
    ctx.textBaseline = "top";
    ctx.textAlign = "left";
    ctx.fillText(title, left + 7, top + 6);
    ctx.fillStyle = "#d4e3f2";
    ctx.font = "10px Consolas, monospace";
    detail.forEach((text, index) => ctx.fillText(text, left + 7, top + 21 + 13 * index));
    return { left, top, w, h };
  };

  const bestPoint = best && camera.toScreen(...best.position);
  const optimumPoint = optimum && camera.toScreen(...optimum.position);
  let bestBox;
  if (bestPoint && inside(view, ...bestPoint)) {
    const [x, y] = bestPoint;
    ctx.strokeStyle = "#f4cd7490";
    ctx.setLineDash([3, 5]);
    line(ctx, view.left, y, x, y);
    line(ctx, x, y, x, view.top + view.height);
    ctx.setLineDash([]);
    const coordinates = best.position.map(format).join(", ");
    bestBox = label("Global Best", ["f = " + format(best.fitness), "(" + coordinates + ")"], x, y, "#ffda7b", true);
  }

  if (optimumPoint && inside(view, ...optimumPoint)) {
    const [x, y] = optimumPoint;
    ctx.strokeStyle = "#6ee7a6";
    circle(ctx, x, y, 9);
    ctx.stroke();
    line(ctx, x - 13, y, x + 13, y);
    line(ctx, x, y - 13, x, y + 13);
    const yTarget = bestBox && y + 13 < bestBox.top + bestBox.h && y + 51 > bestBox.top
      && x + 13 < bestBox.left + bestBox.w && x + 132 > bestBox.left
      ? (bestBox.top + bestBox.h + 44 < view.top + view.height ? bestBox.top + bestBox.h + 5 : bestBox.top - 43)
      : undefined;
    label("Known Global Optimum", ["(" + optimum.position.join(", ") + ")"], x, y, "#6ee7a6", false, yTarget);
  }

  if (bestPoint && inside(view, ...bestPoint)) {
    const [x, y] = bestPoint;
    const phase = animated ? (1 + Math.sin(time / 300)) / 2 : 0;
    ctx.strokeStyle = "#ffda7b";
    ctx.globalAlpha = 0.38 - phase * 0.14;
    circle(ctx, x, y, 10 + 3 * phase);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.moveTo(x, y - 6);
    ctx.lineTo(x + 6, y);
    ctx.lineTo(x, y + 6);
    ctx.lineTo(x - 6, y);
    ctx.closePath();
    ctx.fillStyle = "#ffd264";
    ctx.fill();
    ctx.strokeStyle = "#fff5cb";
    ctx.stroke();
  }
}

export function createCanvasRenderer({ canvas, benchmark, onInspect, onCamera, format, landscapeSample, onFitness = () => {} }) {
  const context = canvas.getContext("2d", { alpha: false });
  const background = document.createElement("canvas");
  const backgroundContext = background.getContext("2d", { alpha: false });
  const visual = new BatVisualState();
  const echoes = new EchoField();
  let echoSettings = { waves: true, mode: "sampled", intensity: 0.75 };
  let runSettings = null;
  const camera = new SearchCamera(benchmark.bounds);
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const options = { trails: true, grid: true, labels: false, optimum: true, points: false };
  let frame = null;
  const layer = landscapeSample && createLandscapeLayer(landscapeSample,format);
  let landscape;
  let backgroundDirty = true;
  let screenWidth = 0;
  let screenHeight = 0;
  let sprites = null;
  let spriteKey;
  let projected = [];
  let selectedId = null;
  let hoverId = null;

  function wake() {
    if (frame === null && context) frame = requestAnimationFrame(draw);
  }

  function refreshCamera() {
    onFitness(null);
    backgroundDirty = true;
    onCamera(camera.zoom);
    wake();
  }

  function draw(timestamp) {
    frame = null;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const dpr = window.devicePixelRatio || 1;
    const view = viewportFor(width, height);
    if (view.width <= 0 || view.height <= 0) return;

    if (width !== screenWidth || height !== screenHeight
      || canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      screenWidth = width;
      screenHeight = height;
      canvas.width = background.width = Math.round(width * dpr);
      canvas.height = background.height = Math.round(height * dpr);
      camera.setViewport(view);
      backgroundDirty = true;
      const sx = canvas.width / width;
      const sy = canvas.height / height;
      context.setTransform(sx, 0, 0, sy, 0, 0);
      backgroundContext.setTransform(sx, 0, 0, sy, 0, 0);
    }
    if (backgroundDirty) {
      paintBackground(backgroundContext, width, height, camera, options.grid, landscape && layer && ((ctx,view)=>layer(ctx,view,benchmark,landscape)));
      backgroundDirty = false;
    }
    context.drawImage(background, 0, 0, width, height);

    const time = visual.clock(timestamp);
    const progress = visual.progress(timestamp);
    const animated = visual.status === "running" && !visual.reducedMotion;
    const count = visual.tracks.length;
    const radius = Math.max(3.1, Math.min(width < 480 ? 6.8 : 8.5, 18 / Math.sqrt(Math.sqrt(count))));
    const scale = camera.scale;
    const screenX = camera.centerX - camera.x * scale;
    const screenY = camera.centerY + camera.y * scale;
    const eased = progress * (2 - progress);
    context.save();
    clipPlot(context, view);
    if (count && echoSettings.waves && !visual.reducedMotion && runSettings) {
      echoes.configure(count, echoSettings.mode, selectedId);
      echoes.advance(time, visual.result.population, runSettings, selectedId, animated);
      drawEchoes(context, echoes.waves, camera, selectedId, echoSettings.intensity);
    }
    for (let index = 0; index < count; index++) {
      const track = visual.tracks[index];
      const point = projected[index];
      point.x = screenX + (track.from[0] + (track.to[0] - track.from[0]) * eased) * scale;
      point.y = screenY - (track.from[1] + (track.to[1] - track.from[1]) * eased) * scale;
      point.visible = inside(view, point.x, point.y);
    }

    if (options.trails) {
      const stride = Math.max(1, Math.ceil(count / BACKGROUND_TRAILS));
      for (let index = 0; index < count; index += stride) {
        if (projected[index].id !== selectedId) drawTrajectory(context, camera, visual.tracks[index], projected[index], progress, false);
      }
      if (selectedId !== null) {
        const index = selectedId - 1;
        drawTrajectory(context, camera, visual.tracks[index], projected[index], progress, true);
      }
    }

    if (options.points) {
      const pointRadius = count > 220 ? 2 : 2.5;
      context.beginPath();
      context.fillStyle = "#69e6f0";
      for (const point of projected) {
        if (!point.visible) continue;
        context.moveTo(point.x + pointRadius, point.y);
        context.arc(point.x, point.y, pointRadius, 0, Math.PI * 2);
      }
      context.fill();
    } else if (count) {
      const key = radius + ":" + dpr;
      if (key !== spriteKey) {
        sprites = makeBatSprites(radius, dpr);
        spriteKey = key;
      }
      for (const point of projected) {
        if (!point.visible) continue;
        const phase = visual.reducedMotion ? 3 : Math.round(3 + 3 * Math.sin(time / 112 + point.id * 0.87));
        const { sprite, size } = sprites[phase];
        context.drawImage(sprite, point.x - size / 2, point.y - size / 2, size, size);
      }
    }

    if (options.labels) drawLabels(context, projected, selectedId);
    drawSolutionMarkers(context, camera, visual.best, options.optimum && !benchmark.outside ? benchmark.optimum : null, time, animated, format);

    const inspected = projected[(selectedId ?? hoverId) - 1];
    if (inspected?.visible) {
      circle(context, inspected.x, inspected.y, radius + 4);
      context.strokeStyle = "#c2f8ff";
      context.lineWidth = selectedId ? 1.7 : 1;
      context.stroke();
      if (selectedId && options.labels) {
        context.fillStyle = "#e2fbff";
        context.font = "bold 11px Consolas, monospace";
        context.textAlign = "left";
        context.fillText("Bat " + selectedId, inspected.x + 12, inspected.y - 10);
      }
    }
    context.restore();
    if (animated) wake();
  }

  function inspect(nextSelected, nextHover = null) {
    if (selectedId === nextSelected && hoverId === nextHover) return;
    selectedId = nextSelected;
    hoverId = nextHover;
    onInspect(selectedId, hoverId);
    wake();
  }

  const pointers = new Map();
  let dragged = false;
  const eventPoint = (event) => {
    const { left, top } = canvas.getBoundingClientRect();
    return { x: event.clientX - left, y: event.clientY - top };
  };

  canvas.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || pointers.size >= 2) return;
    const current = eventPoint(event);
    if (!inside(camera.viewport, current.x, current.y)) return;
    if (pointers.size === 0) dragged = false;
    onFitness(null);
    pointers.set(event.pointerId, current);
    if (pointers.size === 2) dragged = true;
    canvas.setPointerCapture(event.pointerId);
    inspect(selectedId);
  });

  canvas.addEventListener("pointermove", (event) => {
    const current = eventPoint(event);
    const previous = pointers.get(event.pointerId);
    const { x, y } = current;
    if (!previous) {
      if (!pointers.size && event.pointerType !== "touch") {
        inspect(selectedId, nearestBat(projected, x, y, 11));
        const point = landscape?.inspect && inside(camera.viewport,x,y) ? camera.toWorld(x,y) : null;
        const [minX,maxX,minY=minX,maxY=maxX] = camera.bounds;
        onFitness(point && point[0]>=minX && point[0]<=maxX && point[1]>=minY && point[1]<=maxY ? point : null);
      }
      return;
    }
    const dx = x - previous.x;
    const dy = y - previous.y;

    if (pointers.size === 2) {
      const other = [...pointers.entries()].find(([id]) => id !== event.pointerId)[1];
      const oldDistance = Math.hypot(previous.x - other.x, previous.y - other.y);
      const newDistance = Math.hypot(x - other.x, y - other.y);
      camera.pan(dx / 2, dy / 2);
      if (oldDistance > 1 && newDistance > 1) camera.zoomAt(newDistance / oldDistance, (x + other.x) / 2, (y + other.y) / 2);
    } else {
      if (!dragged && Math.hypot(dx, dy) < 5) return;
      dragged = true;
      camera.pan(dx, dy);
    }
    pointers.set(event.pointerId, current);
    refreshCamera();
  });

  canvas.addEventListener("pointerup", (event) => {
    if (!pointers.delete(event.pointerId) || dragged) return;
    const { x, y } = eventPoint(event);
    const hit = nearestBat(projected, x, y, event.pointerType === "touch" ? 17 : 11, selectedId);
    inspect(hit);
  });

  canvas.addEventListener("pointercancel", (event) => pointers.delete(event.pointerId));
  canvas.addEventListener("lostpointercapture", (event) => pointers.delete(event.pointerId));
  canvas.addEventListener("pointerleave", () => { inspect(selectedId); onFitness(null); });
  canvas.addEventListener("wheel", (event) => {
    const { x, y } = eventPoint(event);
    if (!inside(camera.viewport, x, y)) return;
    event.preventDefault();
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? screenHeight : 1);
    camera.zoomAt(Math.exp(-delta * 0.0015), x, y);
    refreshCamera();
  }, { passive: false });

  const panKeys = { ArrowLeft: [24, 0], ArrowRight: [-24, 0], ArrowUp: [0, 24], ArrowDown: [0, -24] };
  canvas.addEventListener("keydown", (event) => {
    if (Object.hasOwn(panKeys, event.key)) camera.pan(...panKeys[event.key]);
    else if (event.key === "+" || event.key === "=") camera.zoomAt(1.3);
    else if (event.key === "-") camera.zoomAt(1 / 1.3);
    else if (event.key === "0") camera.reset();
    else return;
    event.preventDefault();
    refreshCamera();
  });

  function refreshMotionPreference() {
    visual.setReducedMotion(reduced.matches);
    if (reduced.matches) echoes.clear();
    wake();
  }

  new ResizeObserver(wake).observe(canvas);
  window.addEventListener("resize", wake);
  reduced.addEventListener("change", refreshMotionPreference);
  refreshMotionPreference();

  return {
    get best() { return visual.best; },
    update(update) {
      const reset = !update.result || (update.result !== visual.result && update.result.iteration === 0);
      runSettings = update.settings;
      visual.update(update, performance.now());
      if (reset) {
        echoes.clear();
        projected = visual.tracks.map(({ id }) => ({ id, x: 0, y: 0, visible: false }));
        for (const id of pointers.keys()) {
          if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
        }
        pointers.clear();
        inspect(null);
      }
      wake();
    },
    setBenchmark(nextBenchmark) {
      benchmark = nextBenchmark;
      camera.setBounds(benchmark.bounds);
      refreshCamera();
    },
    setLandscape(settings) {
      landscape = settings;
      backgroundDirty = true;
      wake();
    },
    setOption(key, enabled) {
      options[key] = enabled;
      if (key === "grid") backgroundDirty = true;
      wake();
    },
    setEchoSettings(next) {
      echoSettings = next;
      if (!next.waves) echoes.clear();
      wake();
    },
    setTrailLimit(limit) {
      visual.setTrailLimit(limit);
      wake();
    },
    select(id) { inspect(id); },
    zoom(factor) {
      camera.zoomAt(factor);
      refreshCamera();
    },
    resetCamera() {
      camera.reset();
      refreshCamera();
    },
  };
}
