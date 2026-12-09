/**
 * La teleferica: un filo teso fra due punti, con una carrucola (un rocchetto) a cui si aggancia il filo di Spool.
 * Appesi, si scende lungo il filo: la pendenza accelera, l'attrito tiene la velocità sotto un massimo. In fondo
 * ci si stacca da soli con lo slancio della corsa; si può anche saltare via prima.
 */
export const ZIP = {
  /** Velocità massima lungo il filo (m/s). */
  maxSpeed: 15,
  /** Velocità minima alla partenza: anche fermi, la carrucola parte. */
  minStart: 3,
  /** Attrito della carrucola (1/s): frena in proporzione alla velocità. */
  drag: 0.25,
  /** Quanto sta Spool sotto la carrucola (dal punto d'aggancio al suo centro). */
  hang: 1.9,
  /** Spinta in su quando ci si stacca, in fondo o saltando. */
  releaseLift: 5,
  /** Velocità (m/s) con cui la carrucola, lasciata, torna in cima. */
  returnSpeed: 9,
};

/** Velocità di partenza: quella di Spool lungo il filo (`along`, m/s), ma almeno `ZIP.minStart`. */
export function zipStart(along: number): number {
  return Math.min(ZIP.maxSpeed, Math.max(ZIP.minStart, along));
}

/**
 * Un passo lungo il filo. `s` è la distanza percorsa dalla cima, `length` la lunghezza del filo, `slope` il seno
 * della pendenza (positivo in discesa). Ritorna la nuova posizione e velocità; `done` quando si arriva in fondo.
 */
export function zipStep(
  s: number,
  v: number,
  length: number,
  slope: number,
  gravity: number,
  dt: number,
): { s: number; v: number; done: boolean } {
  const accel = gravity * slope - ZIP.drag * v;
  const next = Math.min(ZIP.maxSpeed, Math.max(0, v + accel * dt));
  const at = Math.min(length, s + next * dt);
  return { s: at, v: next, done: at >= length };
}
