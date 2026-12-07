/** Impostazioni grafiche salvate nel browser, separate dai record. Un dato rovinato torna ai valori predefiniti. */
export interface Settings {
  /** Sfocatura dello sfondo: è l'effetto più caro, chi ha una GPU debole la spegne. */
  depthOfField: boolean;
}

/** Tiene il vecchio nome del gioco (Rocchetto), come le chiavi del salvataggio. */
export const SETTINGS_KEY = 'rocchetto.impostazioni.v1';

export const defaultSettings = (): Settings => ({ depthOfField: true });

export function readSettings(storage: Pick<Storage, 'getItem'>): Settings {
  const settings = defaultSettings();
  try {
    const data: unknown = JSON.parse(storage.getItem(SETTINGS_KEY) ?? 'null');
    if (typeof data === 'object' && data !== null) {
      const d = data as Record<string, unknown>;
      if (typeof d.depthOfField === 'boolean') settings.depthOfField = d.depthOfField;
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
