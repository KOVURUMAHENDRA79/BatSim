// All times are visual-clock milliseconds. Radii are fractions of the search width.
export const SAMPLE_LIMIT = 8;
export const SOURCE_LIMIT = 32;
export const WAVE_LIMIT = 64;
export const WAVE_LIFE = 1400;
export const unit = (n) => Math.min(1, Math.max(0, n));

export function relativeFrequency(value, min, max) {
  return max === min ? 0.5 : unit((value - min) / (max - min));
}

export function relativeLoudness(value, initial) {
  return initial > 0 ? unit(value / initial) : 0;
}

export function waveIntensity(loudness, gain) {
  return (0.25 + 0.55 * (1 - 1 / (1 + loudness))) * (0.35 + 0.65 * unit(gain));
}

export function pulseInterval(rate) {
  return rate > 0 ? 1800 - 1450 * unit(rate) : Infinity;
}

export function sourceIndices(count, mode, selectedId) {
  const limit = mode === "selected" ? 1 : mode === "all" ? SOURCE_LIMIT : SAMPLE_LIMIT;
  const indices = new Set();
  if (selectedId > 0 && selectedId <= count) indices.add(selectedId - 1);
  if (mode !== "selected") {
    const size = Math.min(count, limit);
    for (let i = 0; indices.size < size; i++) indices.add(Math.floor(i * count / size));
  }
  return [...indices];
}

export class EchoField {
  constructor() { this.clear(); }

  clear() {
    this.waves = [];
    this.phases = new Map();
    this.sources = [];
    this.sourceKey = "";
    this.lastTime = null;
  }

  configure(count, mode, selectedId) {
    const key = [count, mode, selectedId].join("/");
    if (key === this.sourceKey) return;
    this.sourceKey = key;
    this.sources = sourceIndices(count, mode, selectedId);
    const eligible = new Set(this.sources.map((index) => index + 1));
    this.waves = this.waves.filter((wave) => eligible.has(wave.id));
    for (const id of this.phases.keys()) if (!eligible.has(id)) this.phases.delete(id);
  }

  advance(time, population, settings, selectedId, running) {
    // A suspended tab never replays a backlog of missed visual emissions.
    const elapsed = this.lastTime === null ? 0 : Math.max(0, Math.min(100, time - this.lastTime));
    this.lastTime = time;
    let retained = 0;
    for (const wave of this.waves) {
      const age = Math.max(0, time - wave.emittedAt);
      if (age >= WAVE_LIFE) continue;
      wave.radius = 0.012 + 0.13 * age / WAVE_LIFE;
      wave.remaining = WAVE_LIFE - age;
      this.waves[retained++] = wave;
    }
    this.waves.length = retained;
    if (!running) return;
    for (const index of this.sources) {
      const bat = population[index];
      if (bat.pulseRate <= 0) {
        this.phases.delete(bat.id);
        continue;
      }
      // Deterministically stagger sources without touching the optimizer's RNG.
      const initial = bat.id === selectedId ? 1 : (bat.id * 0.61803398875) % 1;
      const phase = (this.phases.get(bat.id) ?? initial) + elapsed / pulseInterval(bat.pulseRate);
      this.phases.set(bat.id, phase % 1);
      if (phase < 1) continue;
      if (this.waves.length >= WAVE_LIMIT) {
        const replace = this.waves.findIndex((wave) => wave.id !== selectedId);
        if (replace < 0 && bat.id !== selectedId) continue;
        this.waves.splice(Math.max(0, replace), 1);
      }
      this.waves.push({
        id: bat.id, position: [...bat.position], emittedAt: time, frequency: bat.frequency,
        loudness: bat.loudness, pulseRate: bat.pulseRate, radius: 0.012, remaining: WAVE_LIFE,
        density: relativeFrequency(bat.frequency, settings.minFrequency, settings.maxFrequency),
      });
    }
  }
}

export function drawEchoes(ctx, waves, camera, selectedId, gain) {
  const span = (camera.bounds[1] - camera.bounds[0]) * camera.scale;
  ctx.save();
  for (const wave of waves) {
    const selected = wave.id === selectedId;
    const [x, y] = camera.toScreen(...wave.position);
    const spacing = span * (0.014 - 0.01 * wave.density);
    ctx.strokeStyle = selected ? "#d6aeff" : wave.id % 2 ? "#46dff5" : "#66aaff";
    ctx.shadowColor = ctx.strokeStyle;
    const strength = waveIntensity(wave.loudness, gain);
    ctx.shadowBlur = selected ? 4 * strength : 0;
    ctx.lineWidth = selected ? 1.55 : 1;
    for (let ring = 0; ring < 3; ring++) {
      const radius = wave.radius * span - spacing * ring;
      if (radius <= 0) break;
      ctx.globalAlpha = strength * (wave.remaining / WAVE_LIFE) * (1 - ring * 0.21);
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.restore();
}

