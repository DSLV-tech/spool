/**
 * Risoluzione dinamica: sceglie il pixel ratio del renderer guardando la durata media dei frame.
 *
 * - Si parte da 1 (o meno, se lo schermo non arriva a 1) e si sale a scalini finché il gioco regge i 60 fps.
 * - Se la media di una finestra scende sotto `minFps`, si scende di uno scalino subito.
 * - Si sale solo dopo `climbWindows` finestre di fila a pieno ritmo. Se uno scalino appena raggiunto
 *   fa crollare gli fps, quello scalino resta bloccato per un po', con attesa che raddoppia a ogni
 *   fallimento: così non si oscilla avanti e indietro ogni secondo.
 * - Il frame dopo un cambio (si riallocano i target) e i frame lunghissimi (tab in secondo piano,
 *   caricamento di un livello) non contano.
 *
 * Con il vsync non si vede quanto margine c'è sopra i 60 fps: per questo si sale per tentativi.
 */
export interface ResolutionOptions {
  /** Pixel ratio massimo: quello dello schermo, al massimo 2. */
  max: number;
  /** Pixel ratio minimo: sotto, il gioco diventa illeggibile. */
  min?: number;
  /** Ampiezza degli scalini. */
  step?: number;
  /** Durata di una finestra di misura, in secondi. */
  window?: number;
  /** Sotto questa media si scende. */
  minFps?: number;
  /** Sopra questa media la finestra conta come "a pieno ritmo". */
  fullFps?: number;
  /** Finestre a pieno ritmo di fila prima di provare a salire. */
  climbWindows?: number;
  /** Attesa iniziale (s) prima di riprovare uno scalino che ha fallito; raddoppia a ogni fallimento. */
  backoff?: number;
}

/** Frame più lunghi di così sono intoppi (tab nascosta, caricamenti), non carico di rendering. */
const HICCUP = 0.25;

export class DynamicResolution {
  readonly levels: number[];
  private index: number;
  private sum = 0;
  private frames = 0;
  private elapsed = 0;
  private goodWindows = 0;
  private skip = 1;
  /** Tempo (s) dall'avvio, per le attese dei livelli bloccati. */
  private clock = 0;
  /** Per ogni scalino: fino a quando è bloccato e quanto durerà il prossimo blocco. */
  private blockedUntil: number[];
  private nextBackoff: number[];
  /** Scalino appena raggiunto salendo, sotto prova per due finestre. */
  private probation = 0;

  private readonly window: number;
  private readonly minFps: number;
  private readonly fullFps: number;
  private readonly climbWindows: number;

  constructor(options: ResolutionOptions) {
    const min = Math.min(options.min ?? 0.75, options.max);
    const step = options.step ?? 0.25;
    this.levels = [];
    for (let r = min; r < options.max - 1e-6; r += step) this.levels.push(r);
    this.levels.push(options.max);
    const start = this.levels.findIndex((r) => r >= Math.min(1, options.max) - 1e-6);
    this.index = start === -1 ? this.levels.length - 1 : start;
    this.window = options.window ?? 1;
    this.minFps = options.minFps ?? 50;
    this.fullFps = options.fullFps ?? 57;
    this.climbWindows = options.climbWindows ?? 2;
    this.blockedUntil = this.levels.map(() => 0);
    this.nextBackoff = this.levels.map(() => options.backoff ?? 5);
  }

  get pixelRatio(): number {
    return this.levels[this.index]!;
  }

  /** Da chiamare a ogni frame con la sua durata. Restituisce il nuovo pixel ratio quando cambia, se no null. */
  update(dt: number): number | null {
    this.clock += dt;
    if (this.skip > 0 || dt > HICCUP) {
      this.skip = Math.max(0, this.skip - 1);
      return null;
    }
    this.sum += dt;
    this.frames++;
    this.elapsed += dt;
    if (this.elapsed < this.window) return null;

    const fps = this.frames / this.sum;
    this.sum = this.elapsed = this.frames = 0;

    if (fps < this.minFps) {
      this.goodWindows = 0;
      if (this.probation > 0) {
        // Lo scalino appena provato non regge: bloccalo, e la prossima volta aspetta il doppio.
        this.blockedUntil[this.index] = this.clock + this.nextBackoff[this.index]!;
        this.nextBackoff[this.index]! *= 2;
        this.probation = 0;
      }
      return this.move(-1);
    }
    if (this.probation > 0) this.probation--;
    if (fps < this.fullFps) {
      this.goodWindows = 0;
      return null;
    }
    this.goodWindows++;
    const up = this.index + 1;
    if (this.goodWindows < this.climbWindows || up >= this.levels.length) return null;
    if (this.clock < this.blockedUntil[up]!) return null;
    this.goodWindows = 0;
    this.probation = 2;
    return this.move(1);
  }

  private move(delta: number): number | null {
    const next = Math.min(this.levels.length - 1, Math.max(0, this.index + delta));
    if (next === this.index) return null;
    this.index = next;
    this.skip = 1;
    return this.pixelRatio;
  }
}
