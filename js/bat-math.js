export const interpolate = (low, high, sample) => low + (high - low) * sample;
export const velocityComponent = (old, position, best, frequency) => old + (position - best) * frequency;
export const move = (position, velocity) => position + velocity;
export const perturbation = (sample, meanLoudness) => (2 * sample - 1) * meanLoudness;
export const accepted = (draw, loudness, candidate, current) => draw < loudness && candidate < current;
export const nextLoudness = (alpha, loudness) => alpha * loudness;
export const nextPulse = (initial, gamma, iteration) => initial * -Math.expm1(-gamma * iteration);

