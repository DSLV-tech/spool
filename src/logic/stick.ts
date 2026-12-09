/**
 * Zona morta di una levetta (gamepad o tocco), misurata sul raggio e non asse per asse: una zona morta per asse
 * è un quadrato che taglia le diagonali e incolla il movimento agli assi. Oltre la zona morta la spinta riparte da 0
 * e arriva a 1 sul bordo, così si può camminare piano; la lunghezza non supera mai 1.
 */
export function radialDeadzone(x: number, y: number, deadzone: number): { x: number; y: number } {
  const length = Math.hypot(x, y);
  if (length <= deadzone) return { x: 0, y: 0 };
  const strength = (Math.min(1, length) - deadzone) / (1 - deadzone);
  return { x: (x / length) * strength, y: (y / length) * strength };
}
