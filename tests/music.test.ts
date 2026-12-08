import { describe, expect, it } from 'vitest';
import { melody, midiToHz, notesAt, TUNES } from '../src/logic/music';

describe('musica', () => {
  const tune = TUNES[0]!;

  it('la melodia è sempre la stessa per lo stesso livello, diversa tra i livelli', () => {
    expect(melody(tune)).toEqual(melody(tune));
    expect(melody(tune)).not.toEqual(melody(TUNES[1]!));
    expect(melody(tune)).toHaveLength(tune.chords.length * 8);
  });

  it('basso sul primo e terzo tempo, arpeggio su ogni ottavo, e il giro ricomincia', () => {
    const m = melody(tune);
    const voices = (step: number) => notesAt(tune, m, step).map((n) => n.voice);
    expect(voices(0)).toContain('basso');
    expect(voices(4)).toContain('basso');
    expect(voices(1)).not.toContain('basso');
    for (let i = 0; i < 32; i++) expect(voices(i)).toContain('arpeggio');
    expect(notesAt(tune, m, 3)).toEqual(notesAt(tune, m, 3 + 32));
  });

  it('il primo accordo della sartoria è do maggiore', () => {
    const m = melody(tune);
    const arp = [0, 1, 2].map((i) => notesAt(tune, m, i)[0]!.midi % 12);
    expect(arp).toEqual([0, 4, 7]);
    expect(midiToHz(69)).toBe(440);
  });
});
