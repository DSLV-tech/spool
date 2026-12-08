/**
 * La musica di sottofondo, scritta come conti: per ogni livello una tonalità, un tempo e un giro di accordi.
 * Su ogni ottavo suona un arpeggio, sul primo e terzo tempo il basso, e una melodia breve che si ripete ogni
 * giro (scelta da un generatore con seme fisso: stesso livello, stessa melodia). Niente file audio.
 */
export interface Tune {
  bpm: number;
  /** Nota della tonica dell'arpeggio, in MIDI (60 = do centrale). */
  root: number;
  /** Gradi della scala maggiore degli accordi, uno per battuta. */
  chords: readonly number[];
  seed: number;
}

export const TUNES: readonly Tune[] = [
  { bpm: 92, root: 60, chords: [0, 5, 3, 4], seed: 7 }, // la sartoria: do, giro classico
  { bpm: 108, root: 62, chords: [0, 4, 5, 3], seed: 21 }, // la macchina: re, più svelta
  { bpm: 84, root: 65, chords: [0, 3, 1, 4], seed: 42 }, // l'asse: fa, calma
  { bpm: 100, root: 57, chords: [0, 4, 3, 4, 0, 5, 3, 4], seed: 77 }, // la scatola: la, giro lungo
  { bpm: 96, root: 64, chords: [0, 5, 1, 4], seed: 105 }, // il manichino: mi, sale
  { bpm: 112, root: 60, chords: [0, 4, 5, 3, 0, 4, 1, 4, 0, 3, 4, 0], seed: 2026 }, // il finale: do, giro lungo che torna
];

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
/** Ordine delle note dell'accordo nell'arpeggio, su otto ottavi. */
const ARPEGGIO = [0, 1, 2, 1, 0, 2, 1, 2];

/** Nota MIDI del grado `degree` della scala (anche oltre l'ottava). */
const scaleNote = (root: number, degree: number): number =>
  root + MAJOR[((degree % 7) + 7) % 7]! + 12 * Math.floor(degree / 7);

export interface Note {
  midi: number;
  /** Durata in ottavi. */
  length: number;
  voice: 'arpeggio' | 'basso' | 'melodia';
}

/** Generatore pseudo-casuale con seme (mulberry32): la melodia è sempre la stessa per lo stesso livello. */
function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** La melodia di un giro di accordi: per ogni ottavo, il grado (sopra l'accordo) o null se tace. */
export function melody(tune: Tune): (number | null)[] {
  const rnd = random(tune.seed);
  const steps: (number | null)[] = [];
  for (const chord of tune.chords) {
    for (let i = 0; i < 8; i++) {
      // Più probabile sui tempi forti; sempre una nota dell'accordo, un'ottava sopra l'arpeggio.
      const chance = i % 4 === 0 ? 0.7 : i % 2 === 0 ? 0.35 : 0.12;
      steps.push(rnd() < chance ? chord + [0, 2, 4][Math.floor(rnd() * 3)]! + 7 : null);
    }
  }
  return steps;
}

/** Le note da suonare all'ottavo numero `step` (da 0, all'infinito: il giro ricomincia). */
export function notesAt(tune: Tune, tuneMelody: (number | null)[], step: number): Note[] {
  const bar = Math.floor(step / 8) % tune.chords.length;
  const i = step % 8;
  const chord = tune.chords[bar]!;
  const notes: Note[] = [{ midi: scaleNote(tune.root, chord + ARPEGGIO[i]! * 2), length: 1, voice: 'arpeggio' }];
  if (i === 0 || i === 4) notes.push({ midi: scaleNote(tune.root - 24, chord), length: 4, voice: 'basso' });
  const m = tuneMelody[step % tuneMelody.length];
  if (m !== null && m !== undefined) notes.push({ midi: scaleNote(tune.root, m), length: 2, voice: 'melodia' });
  return notes;
}

export const midiToHz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);
