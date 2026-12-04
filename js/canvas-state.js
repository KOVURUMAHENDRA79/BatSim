const MIN_ZOOM = 0.75;
const MAX_ZOOM = 16;

export class SearchCamera {
  constructor(bounds) {
    this.viewport = { left: 0, top: 0, width: 1, height: 1 };
    this.setBounds(bounds);
  }

  setBounds(bounds) {
    this.bounds = bounds;
    this.reset();
  }

  reset() {
    this.zoom = 1;
    this.x = (this.bounds[0] + this.bounds[1]) / 2;
    this.y = this.bounds.length === 4 ? (this.bounds[2] + this.bounds[3]) / 2 : this.x;
  }

  setViewport(viewport) {
    this.viewport = viewport;
  }

  get scale() {
    const [a,b,c=a,d=b] = this.bounds;
    return this.zoom * 0.94 * Math.min(this.viewport.width / (b-a), this.viewport.height / (d-c));
  }

  get centerX() {
    return this.viewport.left + this.viewport.width / 2;
  }

  get centerY() {
    return this.viewport.top + this.viewport.height / 2;
  }

  toScreen(x, y) {
    return [(x - this.x) * this.scale + this.centerX, this.centerY - (y - this.y) * this.scale];
  }

  toWorld(px, py) {
    return [(px - this.centerX) / this.scale + this.x, (this.centerY - py) / this.scale + this.y];
  }

  pan(dx, dy) {
    const scale = this.scale;
    this.x -= dx / scale;
    this.y += dy / scale;
  }

  zoomAt(factor, px = this.centerX, py = this.centerY) {
    const [x, y] = this.toWorld(px, py);
    this.zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, this.zoom * factor));
    const [newX, newY] = this.toScreen(x, y);
    this.pan(px - newX, py - newY);
  }
}

export function nearestBat(projected, x, y, radius, preferredId = null) {
  let best = null;
  let bestDistance = radius ** 2;
  for (const point of projected) {
    if (!point.visible) continue;
    const distance = (x - point.x) ** 2 + (y - point.y) ** 2;
    if (distance < bestDistance || (distance === bestDistance && point.id === preferredId)) {
      best = point.id;
      bestDistance = distance;
    }
  }
  return best;
}

export class BatVisualState {
  constructor(trailLimit = 12) {
    this.trailLimit = trailLimit;
    this.reducedMotion = false;
    this.clear();
  }

  clear(now = 0) {
    this.result = null;
    this.best = null;
    this.tracks = [];
    this.status = "idle";
    this.frozenAt = now;
    this.clockOffset = 0;
    this.moveStartedAt = 0;
    this.duration = 0;
    this.interval = 0;
  }

  clock(now) {
    return (this.frozenAt ?? now) - this.clockOffset;
  }

  progress(now) {
    if (!this.duration) return 1;
    return Math.max(0, Math.min(1, (this.clock(now) - this.moveStartedAt) / this.duration));
  }

  setTrailLimit(limit) {
    this.trailLimit = limit;
    for (const { history } of this.tracks) {
      if (history.length > limit) history.splice(0, history.length - limit);
    }
  }

  setReducedMotion(enabled) {
    this.reducedMotion = enabled;
    if (enabled) this.duration = 0;
  }

  update({ result, status, intervalMs }, now) {
    if (!result) {
      this.clear(now);
      return;
    }

    const newRun = !this.result || (result !== this.result && result.iteration === 0);
    if (newRun) this.clear(now);

    if (status === "running" && this.frozenAt !== null) {
      this.clockOffset += now - this.frozenAt;
      this.frozenAt = null;
    } else if (status !== "running" && this.frozenAt === null) {
      this.frozenAt = now;
    }
    this.status = status;

    if (result === this.result) {
      if (intervalMs !== this.interval && this.progress(now) < 1) {
        const progress = this.progress(now);
        this.duration = intervalMs * 0.85;
        this.moveStartedAt = this.clock(now) - progress * this.duration;
      }
      this.interval = intervalMs;
      return;
    }

    if (newRun) {
      this.tracks = result.population.map((bat) => {
        const position = [...bat.position];
        return { id: bat.id, from: position, to: position, history: [position] };
      });
    } else {
      for (const [index, bat] of result.population.entries()) {
        const track = this.tracks[index];
        track.from = track.to;
        if (bat.position[0] === track.to[0] && bat.position[1] === track.to[1]) continue;
        track.to = [...bat.position];
        track.history.push(track.to);
        if (track.history.length > this.trailLimit) track.history.shift();
      }
    }

    if (!this.best || result.best.fitness < this.best.fitness) {
      this.best = { id: result.best.id, position: [...result.best.position], fitness: result.best.fitness };
    }
    this.result = result;
    this.interval = intervalMs;
    this.moveStartedAt = this.clock(now);
    this.duration = !newRun && status === "running" && !this.reducedMotion ? intervalMs * 0.85 : 0;
  }
}
