import type { V3 } from './vec';

/**
 * Il fantasma del giro migliore: la strada di Spool campionata 10 volte al secondo, in centimetri interi.
 * Si salva solo la posizione (non i comandi): il fantasma si vede soltanto, non deve rifare la fisica, e
 * resta giusto anche se un domani si ritocca un livello. Un minuto di giro occupa una decina di kB.
 */
export const GHOST_RATE = 10;
/** Oltre questa durata non si registra più (un giro lunghissimo non riempie lo storage). */
export const GHOST_MAX_SECONDS = 600;
export const GHOST_KEY = 'rocchetto.fantasmi.v1';

export interface Ghost {
  /** Durata del giro, in secondi. */
  time: number;
  /** x, y, z in centimetri per ogni campione, uno ogni 1/GHOST_RATE s a partire da 0. */
  samples: number[];
}

/** Raccoglie i campioni mentre si gioca: `add` va chiamata a ogni passo fisso, prende quelli che servono. */
export class GhostRecorder {
  private samples: number[] = [];

  reset(): void {
    this.samples = [];
  }

  /** `time` è il tempo di gioco dopo il passo, `pos` dove sta Spool in quel momento. */
  add(time: number, pos: V3): void {
    const count = this.samples.length / 3;
    if (time * GHOST_RATE + 1e-6 < count || count >= GHOST_MAX_SECONDS * GHOST_RATE) return;
    this.samples.push(Math.round(pos.x * 100), Math.round(pos.y * 100), Math.round(pos.z * 100));
  }

  finish(time: number): Ghost {
    return { time, samples: [...this.samples] };
  }
}

/** Dove sta il fantasma al tempo `time`, interpolando fra due campioni; null prima dell'inizio o a giro finito. */
export function ghostAt(ghost: Ghost, time: number): V3 | null {
  const count = ghost.samples.length / 3;
  if (count === 0 || time < 0 || time > ghost.time) return null;
  const f = Math.min(time * GHOST_RATE, count - 1);
  const i = Math.floor(f);
  const j = Math.min(i + 1, count - 1);
  const k = f - i;
  const s = ghost.samples;
  const at = (n: number, axis: number) => s[n * 3 + axis]! / 100;
  // Un salto lungo fra due campioni è un ritorno al ditale (o a un'altra tappa): niente scivolata, si salta lì.
  const jump = Math.hypot(at(j, 0) - at(i, 0), at(j, 1) - at(i, 1), at(j, 2) - at(i, 2)) > 4;
  const t = jump ? Math.round(k) : k;
  return {
    x: at(i, 0) + (at(j, 0) - at(i, 0)) * t,
    y: at(i, 1) + (at(j, 1) - at(i, 1)) * t,
    z: at(i, 2) + (at(j, 2) - at(i, 2)) * t,
  };
}

function parseGhost(value: unknown): Ghost | null {
  if (typeof value !== 'object' || value === null) return null;
  const d = value as Record<string, unknown>;
  const { time, samples } = d;
  if (typeof time !== 'number' || !(time > 0) || !Array.isArray(samples) || samples.length % 3 !== 0) return null;
  if (!samples.every((n) => Number.isFinite(n))) return null;
  return { time, samples: samples as number[] };
}

/** I fantasmi per indice di livello; quelli rovinati si scartano. */
export function readGhosts(storage: Pick<Storage, 'getItem'>): (Ghost | null)[] {
  try {
    const data: unknown = JSON.parse(storage.getItem(GHOST_KEY) ?? '[]');
    return Array.isArray(data) ? data.map(parseGhost) : [];
  } catch {
    return [];
  }
}

export function writeGhosts(storage: Pick<Storage, 'setItem'>, ghosts: (Ghost | null)[]): void {
  try {
    storage.setItem(GHOST_KEY, JSON.stringify(ghosts));
  } catch {
    // Spazio pieno: si gioca senza fantasma nuovo.
  }
}
