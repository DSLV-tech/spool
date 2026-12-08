/**
 * Rientro automatico della camera: mentre Spool cammina e il giocatore non tocca la camera, l'angolo
 * della camera (`yaw`, la camera sta in direzione (sin yaw, cos yaw) da Spool) torna piano dietro la
 * direzione di marcia. Così i salti si vedono di fronte anche senza girarla a mano.
 */
export const AUTO_CAMERA = {
  /** Secondi senza toccare la camera prima che si muova da sola: chi la gira a mano decide lui. */
  idle: 0.8,
  /** Sotto questa velocità (m/s) non si gira: chi si aggiusta sul bordo non fa ruotare il mondo. */
  minSpeed: 1.5,
  /** Rapidità del rientro a piena corsa (1/s): basta per seguire una curva, non per strappare. */
  rate: 0.9,
  /**
   * Oltre questo scarto (radianti) Spool sta tornando verso la camera: vuole tornare indietro, e la camera
   * non deve girargli attorno. Sotto `giveUp - fade` il rientro è pieno, in mezzo sfuma.
   */
  giveUp: 2.4,
  fade: 0.6,
  /** Rapidità del ricentramento a comando (1/s): un quarto di secondo circa. */
  snapRate: 12,
} as const;

/** Angolo riportato tra −π e π. */
export const wrapAngle = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** L'angolo della camera che sta alle spalle di chi va in direzione (vx, vz). */
export const yawBehind = (vx: number, vz: number): number => Math.atan2(-vx, -vz);

/**
 * Un passo del rientro automatico. `lookIdle`: secondi dall'ultimo movimento della camera a mano;
 * `fullSpeed`: la velocità a cui il rientro è pieno (la corsa).
 */
export function autoYaw(yaw: number, vx: number, vz: number, fullSpeed: number, lookIdle: number, dt: number): number {
  const speed = Math.hypot(vx, vz);
  if (speed < AUTO_CAMERA.minSpeed || lookIdle < AUTO_CAMERA.idle) return yaw;
  const diff = wrapAngle(yawBehind(vx, vz) - yaw);
  const away = Math.min(1, Math.max(0, (AUTO_CAMERA.giveUp - Math.abs(diff)) / AUTO_CAMERA.fade));
  const k = AUTO_CAMERA.rate * Math.min(1, speed / fullSpeed) * away;
  return yaw + diff * (1 - Math.exp(-dt * k));
}
