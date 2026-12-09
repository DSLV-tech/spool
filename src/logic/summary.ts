import { medalFor, MEDALS, type Medal, type MedalTimes } from './medals';
import { recordOf, type SaveData } from './save';

/** Riepilogo di tutta la partita, per la schermata dei titoli di coda. */
export interface GameSummary {
  levels: { time: number | null; medal: Medal | null; buttons: number; buttonsTotal: number; secret: boolean }[];
  /** Somma dei tempi migliori; null se manca un livello. */
  totalTime: number | null;
  medals: Record<Medal, number>;
  secrets: number;
  buttons: number;
  /** Bottoni di tutti i livelli finiti almeno una volta (dei vecchi salvataggi non si sa: contano 0). */
  buttonsTotal: number;
}

export function gameSummary(save: SaveData, medalTimes: readonly MedalTimes[]): GameSummary {
  const levels = medalTimes.map((times, i) => {
    const r = recordOf(save, i);
    return { time: r.bestTime, medal: medalFor(r.bestTime, times), buttons: r.bestButtons, buttonsTotal: r.buttonsTotal, secret: r.secret };
  });
  const medals = Object.fromEntries(MEDALS.map((m) => [m, levels.filter((l) => l.medal === m).length])) as Record<Medal, number>;
  const finished = levels.every((l) => l.time !== null);
  return {
    levels,
    totalTime: finished ? levels.reduce((sum, l) => sum + (l.time ?? 0), 0) : null,
    medals,
    secrets: levels.filter((l) => l.secret).length,
    buttons: levels.reduce((sum, l) => sum + l.buttons, 0),
    buttonsTotal: levels.reduce((sum, l) => sum + l.buttonsTotal, 0),
  };
}

/** Il gioco è finito se l'ultimo livello ha un tempo: da lì si aprono i titoli di coda anche dal menu. */
export const gameFinished = (save: SaveData, levelCount: number): boolean => recordOf(save, levelCount - 1).bestTime !== null;
