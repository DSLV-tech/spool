import { describe, expect, it } from 'vitest';
import { ZIP, zipStart, zipStep } from '../src/logic/zipline';

const run = (length: number, slope: number, v0: number) => {
  let s = 0;
  let v = v0;
  let steps = 0;
  for (; steps < 6000; steps++) {
    const r = zipStep(s, v, length, slope, 32, 1 / 60);
    s = r.s;
    v = r.v;
    if (r.done) break;
  }
  return { s, v, seconds: steps / 60 };
};

describe('teleferica', () => {
  it('parte almeno alla velocità minima, mai oltre la massima', () => {
    expect(zipStart(0)).toBe(ZIP.minStart);
    expect(zipStart(-5)).toBe(ZIP.minStart);
    expect(zipStart(7)).toBe(7);
    expect(zipStart(99)).toBe(ZIP.maxSpeed);
  });
  it('in discesa accelera e arriva in fondo', () => {
    const r = run(30, 0.25, ZIP.minStart);
    expect(r.s).toBe(30);
    expect(r.v).toBeGreaterThan(ZIP.minStart);
    expect(r.v).toBeLessThanOrEqual(ZIP.maxSpeed);
    expect(r.seconds).toBeLessThan(5);
  });
  it('su un filo ripido non supera la velocità massima', () => {
    expect(run(200, 0.9, 0).v).toBe(ZIP.maxSpeed);
  });
  it('in piano l\'attrito frena ma non torna indietro', () => {
    const r = zipStep(5, 4, 30, 0, 32, 1 / 60);
    expect(r.v).toBeLessThan(4);
    expect(r.s).toBeGreaterThan(5);
    expect(zipStep(5, 0, 30, -0.3, 32, 1 / 60)).toEqual({ s: 5, v: 0, done: false });
  });
});
