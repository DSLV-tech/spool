import { describe, expect, it } from 'vitest';
import { AUTO_CAMERA, autoYaw, wrapAngle, yawBehind } from '../src/logic/camera';

const dt = 1 / 60;
/** Gira per `seconds` con velocità costante e ritorna l'angolo finale. */
const run = (yaw: number, vx: number, vz: number, seconds: number, idle = 5) => {
  for (let t = 0; t < seconds; t += dt) yaw = autoYaw(yaw, vx, vz, 9, idle, dt);
  return yaw;
};

describe('camera automatica', () => {
  it('sta alle spalle di chi va avanti (verso −z con yaw 0)', () => {
    expect(yawBehind(0, -1)).toBeCloseTo(0);
    expect(wrapAngle(yawBehind(1, 0) - -Math.PI / 2)).toBeCloseTo(0);
  });

  it('chi corre di lato si ritrova la camera alle spalle, piano', () => {
    const after1 = run(0, 9, 0, 1);
    const target = yawBehind(9, 0);
    expect(Math.abs(wrapAngle(target - after1))).toBeLessThan(Math.PI / 2 * 0.5); // più di metà strada in 1 s
    expect(Math.abs(wrapAngle(target - after1))).toBeGreaterThan(0.2); // ma senza strappi
    expect(Math.abs(wrapAngle(target - run(0, 9, 0, 6)))).toBeLessThan(0.01);
  });

  it('non si muove mentre si gira la camera a mano, da fermi o andando verso la camera', () => {
    expect(run(0, 9, 0, 1, AUTO_CAMERA.idle - 0.1)).toBe(0);
    expect(run(0, 0.5, 0, 1)).toBe(0);
    expect(run(0, 0, 9, 1)).toBe(0); // verso +z: dritti contro la camera
  });

  it('camminando gira più piano che correndo', () => {
    expect(Math.abs(run(0, 4, 0, 0.5))).toBeLessThan(Math.abs(run(0, 9, 0, 0.5)));
  });
});
