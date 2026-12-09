import { radialDeadzone } from './stick';

/**
 * Conti dei comandi touch, senza DOM: la levetta virtuale e il campo visivo per gli schermi in verticale.
 */

/** Sotto questa frazione del raggio la levetta non muove (il pollice trema). */
export const STICK_DEADZONE = 0.15;
/** Oltre questa frazione del raggio si corre: la levetta spinta fino al bordo vale il tasto di corsa. */
export const STICK_RUN = 0.92;

/**
 * Direzione della levetta dal punto in cui il dito si è appoggiato a dove sta ora (pixel dello schermo,
 * y in giù). Ritorna x a destra e y in avanti, lunghezza al massimo 1, e se si corre.
 */
export function stickVector(dx: number, dy: number, radius: number): { x: number; y: number; run: boolean } {
  const v = radialDeadzone(dx / radius, -dy / radius, STICK_DEADZONE);
  return { x: v.x, y: v.y, run: Math.hypot(dx, dy) / radius >= STICK_RUN };
}

/**
 * Campo visivo verticale (gradi) per il rapporto larghezza/altezza dello schermo. In orizzontale resta
 * `base`; in verticale si allarga finché l'angolo orizzontale vale almeno `minHorizontal`, fino a `max`:
 * con 55° fissi un telefono in verticale vedeva solo una striscia davanti a Spool.
 */
export function verticalFov(aspect: number, base = 55, minHorizontal = 62, max = 90): number {
  const toRad = Math.PI / 180;
  const needed = (2 * Math.atan(Math.tan((minHorizontal * toRad) / 2) / aspect)) / toRad;
  return Math.min(max, Math.max(base, needed));
}
