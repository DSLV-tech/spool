import { describe, expect, it } from 'vitest';
import { ghostAt, GhostRecorder, readGhosts, writeGhosts } from '../src/logic/ghost';
import { medalFor, nextMedal } from '../src/logic/medals';

describe('fantasma', () => {
  it('registra 10 campioni al secondo da passi di 1/60 e li rivede interpolando', () => {
    const rec = new GhostRecorder();
    rec.add(0, { x: 0, y: 0, z: 0 });
    for (let i = 1; i <= 60; i++) rec.add(i / 60, { x: i / 60, y: 1, z: -2 * (i / 60) });
    const ghost = rec.finish(1);
    expect(ghost.samples.length / 3).toBe(11);
    const p = ghostAt(ghost, 0.55)!;
    expect(p.x).toBeCloseTo(0.55, 2);
    expect(p.z).toBeCloseTo(-1.1, 2);
    expect(ghostAt(ghost, 1.2)).toBeNull();
  });

  it('un ritorno al ditale non diventa una scivolata', () => {
    const ghost = { time: 1, samples: [0, 0, 0, 1000, 0, 0] };
    expect(ghostAt(ghost, 0.04)!.x).toBe(0);
    expect(ghostAt(ghost, 0.06)!.x).toBe(10);
  });

  it('salva, rilegge e scarta i fantasmi rovinati', () => {
    const store = new Map<string, string>();
    const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
    writeGhosts(storage, [null, { time: 3, samples: [1, 2, 3] }, { time: 2, samples: [1, 2] } as never]);
    expect(readGhosts(storage)).toEqual([null, { time: 3, samples: [1, 2, 3] }, null]);
    store.set('rocchetto.fantasmi.v1', '{rotto');
    expect(readGhosts(storage)).toEqual([]);
  });
});

describe('medaglie', () => {
  const times = [50, 65, 100] as const;
  it('sceglie la medaglia dal tempo, soglia compresa', () => {
    expect(medalFor(50, times)).toBe('oro');
    expect(medalFor(50.1, times)).toBe('argento');
    expect(medalFor(100, times)).toBe('bronzo');
    expect(medalFor(140, times)).toBeNull();
    expect(medalFor(null, times)).toBeNull();
  });
  it('dice la prossima medaglia da prendere', () => {
    expect(nextMedal(null, times)).toEqual({ medal: 'bronzo', limit: 100 });
    expect(nextMedal(70, times)).toEqual({ medal: 'argento', limit: 65 });
    expect(nextMedal(60, times)).toEqual({ medal: 'oro', limit: 50 });
    expect(nextMedal(45, times)).toBeNull();
  });
});
