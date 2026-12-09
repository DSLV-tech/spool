import { DEFAULT_KEYS, type KeyMap } from './logic/keys';
import { radialDeadzone } from './logic/stick';

export type Action = 'jump' | 'thread' | 'respawn' | 'pause' | 'camera';

/** Le azioni a pressione singola che hanno un tasto riassegnabile (le altre sono tenute: movimento e corsa). */
const PRESS_ACTIONS = ['jump', 'thread', 'respawn', 'camera'] as const;
const ARROWS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

// Mappa standard dei gamepad: 0 = A, 2 = X, 3 = Y, 4 = LB, 7 = RT, 9 = Start, 11 = clic dello stick destro.
const PAD_ACTIONS: Array<[number, Action]> = [
  [0, 'jump'],
  [2, 'thread'],
  [3, 'respawn'],
  [9, 'pause'],
  [4, 'camera'],
  [11, 'camera'],
];
const DEADZONE = 0.18;

/**
 * Tastiera, mouse, gamepad e comandi touch (`src/touch.ts` li scrive qui) in un solo posto. Le pressioni restano in coda finché il passo fisso
 * del gioco non le consuma, così un tasto premuto tra due passi non va perso.
 */
export class Input {
  private keys = new Set<string>();
  private pressed = new Set<Action>();
  private padPrev: boolean[] = [];
  private padMove = { x: 0, y: 0 };
  private padLook = { x: 0, y: 0 };
  private padJump = false;
  private padRun = false;
  private mouseDX = 0;
  private mouseDY = 0;
  private touchMove = { x: 0, y: 0 };
  private touchRun = false;
  private touchJump = false;
  private touchLookX = 0;
  private touchLookY = 0;
  private keymap: KeyMap = { ...DEFAULT_KEYS };
  /** Chi aspetta il prossimo tasto per riassegnarlo (le impostazioni dei comandi): quel tasto non gioca. */
  private capture: ((code: string) => void) | null = null;

  constructor(private readonly lockTarget: HTMLElement) {
    addEventListener('keydown', (e) => {
      if (this.capture) {
        e.preventDefault();
        e.stopPropagation();
        const take = this.capture;
        this.capture = null;
        take(e.code);
        return;
      }
      // Frecce e salto non devono far scorrere la pagina.
      if (ARROWS.has(e.code) || e.code === this.keymap.jump) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      const action = PRESS_ACTIONS.find((a) => this.keymap[a] === e.code);
      if (action) this.pressed.add(action);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    addEventListener('mousemove', (e) => {
      if (document.pointerLockElement !== this.lockTarget) return;
      this.mouseDX += e.movementX;
      this.mouseDY += e.movementY;
    });
    addEventListener('mousedown', (e) => {
      if (document.pointerLockElement === this.lockTarget && e.button === 0) this.pressed.add('thread');
    });
  }

  setKeys(keys: KeyMap): void {
    this.keymap = { ...keys };
    this.keys.clear();
  }

  /** Il prossimo tasto premuto va a `take` invece che al gioco; `null` smette di aspettarlo. */
  captureNextKey(take: ((code: string) => void) | null): void {
    this.capture = take;
  }

  /** Da chiamare una volta per frame: legge il primo gamepad collegato. */
  poll(): void {
    const pad = navigator.getGamepads?.().find((p) => p?.connected) ?? null;
    if (!pad) {
      this.padMove = { x: 0, y: 0 };
      this.padLook = { x: 0, y: 0 };
      this.padJump = this.padRun = false;
      return;
    }
    const move = radialDeadzone(pad.axes[0] ?? 0, -(pad.axes[1] ?? 0), DEADZONE);
    this.padMove = { x: move.x, y: move.y };
    this.padLook = radialDeadzone(pad.axes[2] ?? 0, pad.axes[3] ?? 0, DEADZONE);
    const down = pad.buttons.map((b) => b.pressed);
    for (const [index, action] of PAD_ACTIONS) {
      if (down[index] && !this.padPrev[index]) this.pressed.add(action);
    }
    this.padJump = down[0] ?? false;
    this.padRun = (down[7] ?? false) || (down[5] ?? false);
    this.padPrev = down;
  }

  /** Direzione voluta: x a destra, y in avanti, lunghezza al massimo 1. */
  move(): { x: number; y: number } {
    const k = (code: string) => (this.keys.has(code) ? 1 : 0);
    const m = this.keymap;
    // Un tasto vale una volta sola anche se si tengono giù sia la lettera sia la freccia.
    const dx = Math.min(1, k(m.right) + k('ArrowRight')) - Math.min(1, k(m.left) + k('ArrowLeft'));
    const dy = Math.min(1, k(m.forward) + k('ArrowUp')) - Math.min(1, k(m.back) + k('ArrowDown'));
    let x = dx + this.padMove.x + this.touchMove.x;
    let y = dy + this.padMove.y + this.touchMove.y;
    const l = Math.hypot(x, y);
    if (l > 1) {
      x /= l;
      y /= l;
    }
    return { x, y };
  }

  jumpHeld(): boolean {
    return this.keys.has(this.keymap.jump) || this.padJump || this.touchJump;
  }

  runHeld(): boolean {
    // Col tasto di partenza (Maiusc sinistro) vale anche il destro.
    const shift = this.keymap.run === 'ShiftLeft' && this.keys.has('ShiftRight');
    return this.keys.has(this.keymap.run) || shift || this.padRun || this.touchRun;
  }

  consume(action: Action): boolean {
    return this.pressed.delete(action);
  }

  /** Pressione finta, per il bot di collaudo. */
  press(action: Action): void {
    this.pressed.add(action);
  }

  /** Levetta virtuale: direzione (x a destra, y in avanti) e se è spinta fino al bordo. */
  setTouchMove(x: number, y: number, run: boolean): void {
    this.touchMove = { x, y };
    this.touchRun = run;
  }

  /** Pulsante touch del salto tenuto premuto (il salto è più alto finché lo si tiene). */
  setTouchJump(held: boolean): void {
    this.touchJump = held;
  }

  /** Trascinamento della camera col dito, in radianti. */
  addTouchLook(x: number, y: number): void {
    this.touchLookX += x;
    this.touchLookY += y;
  }

  /** Lascia tutti i comandi touch, per esempio quando il gioco va in pausa con un dito ancora giù. */
  releaseTouch(): void {
    this.setTouchMove(0, 0, false);
    this.touchJump = false;
    this.touchLookX = this.touchLookY = 0;
  }

  clearPressed(): void {
    this.pressed.clear();
  }

  /** Spostamento della camera dall'ultimo frame: mouse in pixel, levetta destra e dito già scalati. */
  takeLook(dt: number): { x: number; y: number } {
    const look = {
      x: this.mouseDX * 0.0025 + this.padLook.x * 2.6 * dt + this.touchLookX,
      y: this.mouseDY * 0.0025 + this.padLook.y * 1.8 * dt + this.touchLookY,
    };
    this.mouseDX = this.mouseDY = 0;
    this.touchLookX = this.touchLookY = 0;
    return look;
  }
}
