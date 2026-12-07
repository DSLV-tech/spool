/**
 * Colonna di vapore: spinge in su chi ci sta dentro e lo tiene sospeso in cima.
 * Funzione pura, chiamata dopo la gravità del passo: la velocità verticale non scende sotto quella del vapore.
 */
export const STEAM_RISE = 9;
/** Metri sotto la cima in cui la spinta comincia a calare. */
const EASE = 4;
/** Sopra la cima si scende piano: si galleggia. */
const SINK = -2.5;

/** Velocità verticale minima per chi sta `height` metri sopra la base di una colonna alta `columnHeight`. */
export function steamVelocity(vy: number, height: number, columnHeight: number): number {
  const fromTop = columnHeight - height;
  const target = fromTop >= EASE ? STEAM_RISE : Math.max(SINK, (STEAM_RISE * fromTop) / EASE);
  return Math.max(vy, target);
}
