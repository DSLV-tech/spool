/**
 * Tasti riassegnabili. Si salvano come `KeyboardEvent.code` (posizione del tasto, non la lettera): così
 * WASD resta a forma di croce anche su tastiere non QWERTY. Le frecce muovono sempre ed Esc mette sempre in
 * pausa: non si assegnano.
 */
export type KeyAction = 'forward' | 'back' | 'left' | 'right' | 'jump' | 'run' | 'thread' | 'camera' | 'respawn';
export type KeyMap = Record<KeyAction, string>;

export const KEY_ACTIONS: readonly KeyAction[] = ['forward', 'back', 'left', 'right', 'jump', 'run', 'thread', 'camera', 'respawn'];

export const DEFAULT_KEYS: KeyMap = {
  forward: 'KeyW',
  back: 'KeyS',
  left: 'KeyA',
  right: 'KeyD',
  jump: 'Space',
  run: 'ShiftLeft',
  thread: 'KeyE',
  camera: 'KeyQ',
  respawn: 'KeyR',
};

/** Tasti che non si possono assegnare: hanno già un compito fisso, o il browser li tiene per sé. */
export const RESERVED_KEYS = new Set(['Escape', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'MetaLeft', 'MetaRight', 'F5', 'F11', 'F12']);

export const isBindable = (code: string): boolean => code !== '' && !RESERVED_KEYS.has(code);

/**
 * Assegna `code` ad `action`. Se il tasto era già di un'altra azione, le due si scambiano i tasti: nessuna
 * azione resta senza tasto e nessun tasto fa due cose.
 */
export function rebind(keys: KeyMap, action: KeyAction, code: string): KeyMap {
  if (!isBindable(code)) return keys;
  const next = { ...keys };
  const owner = KEY_ACTIONS.find((a) => keys[a] === code);
  if (owner && owner !== action) next[owner] = keys[action];
  next[action] = code;
  return next;
}

/** Legge i tasti salvati; uno mancante, riservato o doppio torna a quello di partenza (tutti, se serve). */
export function parseKeys(value: unknown): KeyMap {
  if (typeof value !== 'object' || value === null) return { ...DEFAULT_KEYS };
  const d = value as Record<string, unknown>;
  const keys = { ...DEFAULT_KEYS };
  for (const a of KEY_ACTIONS) {
    const code = d[a];
    if (typeof code === 'string' && isBindable(code)) keys[a] = code;
  }
  const used = KEY_ACTIONS.map((a) => keys[a]);
  return new Set(used).size === used.length ? keys : { ...DEFAULT_KEYS };
}

/**
 * Nome breve di un tasto da mostrare: lettere e cifre come sono, i tasti speciali dal dizionario `names`
 * (nella lingua del gioco), il resto col suo codice.
 */
export function keyLabel(code: string, names: Partial<Record<string, string>> = {}): string {
  const named = names[code];
  if (named) return named;
  const letter = /^Key([A-Z])$/.exec(code) ?? /^Digit(\d)$/.exec(code) ?? /^Numpad(\d)$/.exec(code);
  if (letter) return letter[1]!;
  return code;
}
