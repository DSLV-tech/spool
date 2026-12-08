/** Impostazioni salvate nel browser, separate dai record. Un dato rovinato torna ai valori predefiniti. */
export interface Settings {
  /** Sfocatura dello sfondo: è l'effetto più caro, chi ha una GPU debole la spegne. */
  depthOfField: boolean;
  /** Il fantasma del giro più veloce. */
  ghost: boolean;
  /** La musica di sottofondo (gli effetti restano). */
  music: boolean;
  /** La camera torna da sola alle spalle di Spool mentre cammina (`src/logic/camera.ts`). */
  autoCamera: boolean;
  /** Indice in `THREAD_COLORS` del colore di Spool e del suo filo. */
  threadColor: number;
}

/** Colori del filo: il primo c'è sempre, gli altri si sbloccano uno per ogni bottone d'oro trovato. */
export const THREAD_COLORS = [
  { name: 'rosso', hex: '#c8372d' },
  { name: 'blu', hex: '#2f6fd1' },
  { name: 'verde', hex: '#3f9a4a' },
  { name: 'oro', hex: '#e0a526' },
  { name: 'viola', hex: '#8a4fc9' },
  { name: 'rosa', hex: '#e0679a' },
  { name: 'turchese', hex: '#2aa39a' },
] as const;

/** Tiene il vecchio nome del gioco (Rocchetto), come le chiavi del salvataggio. */
export const SETTINGS_KEY = 'rocchetto.impostazioni.v1';

export const defaultSettings = (): Settings => ({ depthOfField: true, ghost: true, music: true, autoCamera: true, threadColor: 0 });

export function readSettings(storage: Pick<Storage, 'getItem'>): Settings {
  const settings = defaultSettings();
  try {
    const data: unknown = JSON.parse(storage.getItem(SETTINGS_KEY) ?? 'null');
    if (typeof data === 'object' && data !== null) {
      const d = data as Record<string, unknown>;
      for (const key of ['depthOfField', 'ghost', 'music', 'autoCamera'] as const) {
        const value = d[key];
        if (typeof value === 'boolean') settings[key] = value;
      }
      const color = d.threadColor;
      if (typeof color === 'number' && Number.isInteger(color) && color >= 0 && color < THREAD_COLORS.length) {
        settings.threadColor = color;
      }
    }
  } catch {
    // JSON rovinato: valori predefiniti.
  }
  return settings;
}

export function writeSettings(storage: Pick<Storage, 'setItem'>, settings: Settings): void {
  try {
    storage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Storage pieno o disattivato: l'impostazione vale solo per questa visita.
  }
}

/** Quanti colori si possono scegliere con `secrets` bottoni d'oro trovati. */
export const unlockedColors = (secrets: number): number => Math.min(THREAD_COLORS.length, 1 + secrets);
