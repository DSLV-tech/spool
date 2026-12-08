import { describe, expect, it } from 'vitest';
import { pushOut } from '../src/logic/push';

const box = { center: { x: 0, y: 1, z: 0 }, half: { x: 0.5, y: 1, z: 1 } };
const at = (x: number, y: number, z: number) => pushOut({ x, y, z }, 0.4, y - 0.75, y + 0.75, box);

describe('spinta fuori dai pezzi mobili', () => {
  it('lontano, sopra o appoggiato non spinge', () => {
    expect(at(2, 1, 0)).toEqual({ x: 0, y: 0, z: 0 });
    expect(at(0, 2.75, 0)).toEqual({ x: 0, y: 0, z: 0 });
  });
  it('accanto al bordo arretra quanto basta', () => {
    const p = at(0, 1, 1.2);
    expect(p.x).toBe(0);
    expect(p.z).toBeCloseTo(0.2);
  });
  it('col centro dentro esce dal lato meno affondato', () => {
    const p = at(0.3, 1, -0.2);
    expect(p).toEqual({ x: expect.closeTo(0.6), y: 0, z: 0 });
  });
  it('coi piedi appena sotto la cima sale sopra', () => {
    const p = at(0, 2.5, 0);
    expect(p.y).toBeCloseTo(0.25);
  });
});
