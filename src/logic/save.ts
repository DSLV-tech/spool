/**
 * Salvataggio locale: per ogni livello miglior tempo e record di bottoni, più quanti livelli sono sbloccati.
 * Un dato rovinato non blocca il gioco: si riparte da zero.
 */
export interface LevelRecord {
  bestTime: number | null;
  bestButtons: number;
  /** Quanti bottoni ha il livello, scritto a ogni traguardo (0 se mai finito, o finito prima che lo si salvasse). */
  buttonsTotal: number;
  /** Trovato il bottone d'oro nascosto del livello (vale anche senza arrivare al traguardo). */
  secret: boolean;
}

export interface SaveData {
  /** Record per indice di livello (0 = primo). */
  levels: LevelRecord[];
  /** Quanti livelli si possono giocare: il primo è sempre aperto. */
  unlocked: number;
}

/** Le chiavi tengono il vecchio nome del gioco (Rocchetto): cambiarle farebbe perdere i salvataggi. */
export const SAVE_KEY = 'rocchetto.salvataggio.v2';
/** Formato del primo rilascio, con un solo livello: lo si legge ancora per non perdere il record. */
export const LEGACY_KEY = 'rocchetto.salvataggio.v1';

const emptyRecord = (): LevelRecord => ({ bestTime: null, bestButtons: 0, buttonsTotal: 0, secret: false });
export const emptySave = (): SaveData => ({ levels: [], unlocked: 1 });

function parseRecord(value: unknown): LevelRecord {
  if (typeof value !== 'object' || value === null) return emptyRecord();
  const d = value as Record<string, unknown>;
  return {
    bestTime: typeof d.bestTime === 'number' && d.bestTime > 0 ? d.bestTime : null,
    bestButtons: typeof d.bestButtons === 'number' && d.bestButtons >= 0 ? Math.floor(d.bestButtons) : 0,
    buttonsTotal: typeof d.buttonsTotal === 'number' && d.buttonsTotal >= 0 ? Math.floor(d.buttonsTotal) : 0,
    secret: d.secret === true,
  };
}

function parse(raw: string | null): unknown {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function readSave(storage: Pick<Storage, 'getItem'>): SaveData {
  const data = parse(storage.getItem(SAVE_KEY));
  if (typeof data === 'object' && data !== null) {
    const d = data as Record<string, unknown>;
    const levels = Array.isArray(d.levels) ? d.levels.map(parseRecord) : [];
    const unlocked = typeof d.unlocked === 'number' && d.unlocked >= 1 ? Math.floor(d.unlocked) : 1;
    return { levels, unlocked };
  }
  const legacy = parse(storage.getItem(LEGACY_KEY));
  if (typeof legacy === 'object' && legacy !== null) {
    const record = parseRecord(legacy);
    // Chi aveva un record del primo livello l'aveva finito: il secondo è aperto.
    return { levels: [record], unlocked: record.bestTime === null ? 1 : 2 };
  }
  return emptySave();
}

/**
 * Da dove riprende "Gioca" nel menu iniziale: il primo livello aperto e mai finito. Partita nuova se non c'è
 * ancora nessun record; finita se i livelli sono tutti finiti, e allora si ricomincia dal primo.
 */
export function resumeLevel(save: SaveData, levelCount: number): { level: number; kind: 'nuovo' | 'continua' | 'finito' } {
  const open = Math.min(save.unlocked, levelCount);
  for (let i = 0; i < open; i++) {
    if (recordOf(save, i).bestTime === null) return { level: i, kind: i === 0 && open === 1 ? 'nuovo' : 'continua' };
  }
  return open < levelCount ? { level: open - 1, kind: 'continua' } : { level: 0, kind: 'finito' };
}

export function recordOf(save: SaveData, level: number): LevelRecord {
  return save.levels[level] ?? emptyRecord();
}

/**
 * Unisce un traguardo al salvataggio: tempo più basso, più bottoni, e apre il livello dopo
 * (senza superare `levelCount`).
 */
export function recordFinish(
  prev: SaveData,
  level: number,
  time: number,
  buttons: number,
  levelCount: number,
  buttonsTotal = 0,
): SaveData {
  const levels = [...prev.levels];
  while (levels.length <= level) levels.push(emptyRecord());
  const old = levels[level]!;
  levels[level] = {
    ...old,
    bestTime: old.bestTime === null ? time : Math.min(old.bestTime, time),
    bestButtons: Math.max(old.bestButtons, buttons),
    buttonsTotal: Math.max(old.buttonsTotal, buttonsTotal),
  };
  return { levels, unlocked: Math.min(levelCount, Math.max(prev.unlocked, level + 2)) };
}

/** Cancella record, livelli sbloccati e fantasmi: si riparte come la prima volta. */
export function eraseSave(storage: Pick<Storage, 'removeItem'>, keys: readonly string[]): void {
  for (const key of [SAVE_KEY, LEGACY_KEY, ...keys]) {
    try {
      storage.removeItem(key);
    } catch {
      // Storage disattivato: non c'era niente da cancellare.
    }
  }
}

export function writeSave(storage: Pick<Storage, 'setItem'>, data: SaveData): void {
  try {
    storage.setItem(SAVE_KEY, JSON.stringify(data));
  } catch {
    // Spazio pieno o storage disattivato: si gioca lo stesso, senza record.
  }
}

/** Segna trovato il bottone d'oro del livello. */
export function recordSecret(prev: SaveData, level: number): SaveData {
  const levels = [...prev.levels];
  while (levels.length <= level) levels.push(emptyRecord());
  levels[level] = { ...levels[level]!, secret: true };
  return { ...prev, levels };
}

/** Quanti bottoni d'oro sono stati trovati in tutto. */
export const secretsFound = (save: SaveData): number => save.levels.filter((l) => l.secret).length;
