// Rules of the 시공 사례 row that flows by itself (app/lib/flowing-row.tsx). Pure, tested in tests/flowing-row.test.mjs.
// period: the width of one whole set of cards with their gaps. The set is repeated, so a position and the same position one
// period further look alike, and the row can jump between them without anybody seeing it.

// How many times the set is drawn: the row must still be full at its last position, one and a half periods in.
export const setsNeeded = (period: number, viewWidth: number) => (period > 0 ? Math.max(2, Math.ceil(1.5 + viewWidth / period)) : 1);

// Keeps a position between 0 and one and a half periods. Coming back to half a period (not to 0) leaves cards on both sides
// for a finger, whose swipe the browser moves without asking us.
export function loopPosition(position: number, period: number) {
  if (period <= 0) return 0;
  if (position >= 0 && position < period * 1.5) return position;
  const inside = ((position % period) + period) % period;
  return position < 0 || inside >= period / 2 ? inside : inside + period;
}

// The card edge an arrow goes to: the next one that way, or the one after when that edge is less than a quarter card off.
export function nextCardEdge(position: number, step: number, direction: 1 | -1) {
  if (step <= 0) return position;
  return direction > 0 ? (Math.floor(position / step + 0.25) + 1) * step : (Math.ceil(position / step - 0.25) - 1) * step;
}

// CSS pixels a second. A whole number of screen pixels per frame (at 60 a second) moves evenly; a fraction of one stutters.
export const flowSpeed = (pixelRatio: number) => {
  const ratio = pixelRatio > 0 ? pixelRatio : 1;
  return (60 * Math.max(1, Math.floor(ratio + 0.3))) / ratio;
};

// How fast the row leaves the hand: from the last tenth of a second of the drag, 0 when the mouse had stopped before letting go.
export function throwSpeed(samples: readonly { x: number; at: number }[], releasedAt: number) {
  const recent = samples.filter((sample) => releasedAt - sample.at <= 100);
  const first = recent[0];
  const last = recent[recent.length - 1];
  if (!first || !last || last.at - first.at < 8) return 0;
  return Math.max(-2600, Math.min(2600, ((first.x - last.x) / (last.at - first.at)) * 1000));
}
