import { add, dot, len, scale, sub, type V3 } from './vec';

/**
 * Oscillazione appesi al filo: pendolo con filo inestensibile ma che si può allentare.
 * Ritorna la posizione voluta e la nuova velocità; il controller fisico gestisce poi gli urti.
 */
export function swingStep(
  pos: V3,
  vel: V3,
  anchor: V3,
  length: number,
  gravity: number,
  push: V3,
  dt: number,
): { pos: V3; vel: V3 } {
  let v = add(vel, scale(add({ x: 0, y: -gravity, z: 0 }, push), dt));
  let next = add(pos, scale(v, dt));
  const offset = sub(next, anchor);
  const d = len(offset);
  if (d > length && d > 0) {
    const dir = scale(offset, 1 / d);
    next = add(anchor, scale(dir, length));
    const outward = dot(v, dir);
    if (outward > 0) v = sub(v, scale(dir, outward));
  }
  return { pos: next, vel: scale(v, 0.998) };
}

/** Il punto d'aggancio più vicino entro il raggio, oppure null. */
export function nearestAnchor<T extends { pos: V3 }>(pos: V3, anchors: readonly T[], range: number): T | null {
  let best: T | null = null;
  let bestD = range;
  for (const a of anchors) {
    const d = len(sub(a.pos, pos));
    if (d <= bestD) {
      best = a;
      bestD = d;
    }
  }
  return best;
}
