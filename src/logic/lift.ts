/**
 * Corsa di un ascensore che si ferma ai capi: sosta in basso, salita, sosta in alto, discesa.
 * Le durate sono in secondi. Il valore va da −1 (in basso) a +1 (in alto), come un seno, così si usa
 * al posto di `Math.sin` nelle piattaforme mobili. Partenze e arrivi sono addolciti (smoothstep).
 */
export interface LiftTiming {
  low: number;
  up: number;
  high: number;
  down: number;
}

export const liftPeriod = (k: LiftTiming): number => k.low + k.up + k.high + k.down;

/** Posizione al tempo `t`: il ciclo comincia con la sosta in basso. */
export function liftWave(t: number, k: LiftTiming): number {
  const period = liftPeriod(k);
  let p = ((t % period) + period) % period;
  if (p < k.low) return -1;
  p -= k.low;
  if (p < k.up) return -1 + 2 * smooth(p / k.up);
  p -= k.up;
  if (p < k.high) return 1;
  p -= k.high;
  return 1 - 2 * smooth(p / k.down);
}

const smooth = (x: number): number => x * x * (3 - 2 * x);
