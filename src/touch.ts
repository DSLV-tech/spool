import type { Action, Input } from './input';
import { stickVector } from './logic/touch';

/** Raggio della levetta virtuale, in pixel CSS: il pollice la porta al bordo senza stirarsi. */
const STICK_RADIUS = 56;
/** Radianti di camera per pixel trascinato: un po' più del mouse, lo schermo è piccolo. */
const LOOK_SPEED = 0.006;
/** Frazione sinistra dello schermo che fa nascere la levetta; il resto gira la camera. */
const STICK_ZONE = 0.45;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/**
 * Comandi per telefono e tablet: levetta che nasce dove si appoggia il pollice a sinistra, camera col dito
 * a destra, pulsanti Salta e Filo in basso a destra, Pausa e Ritorno al ditale in alto. Scrivono in `Input`
 * come tastiera e gamepad, così il gioco non sa da dove arriva un comando.
 *
 * Il modo touch si accende al primo tocco e si spegne al primo clic del mouse (portatili con schermo touch):
 * la classe `modo-tocco` sul documento mostra i comandi e la guida giusta nel titolo.
 */
export class TouchControls {
  private readonly layer = $('tocco');
  private readonly zone = $('zona-tocco');
  private readonly stick = $('levetta');
  private readonly knob = $('pomello');
  private readonly threadButton = $<HTMLButtonElement>('tasto-filo');
  private active = false;
  private stickId: number | null = null;
  private stickStart = { x: 0, y: 0 };
  private lookId: number | null = null;
  private lookLast = { x: 0, y: 0 };
  private enabledNow: boolean;
  /** Per ogni pulsante, le dita che lo tengono premuto. */
  private readonly held = new Map<HTMLButtonElement, Set<number>>();

  constructor(
    private readonly input: Input,
    /** Chiamata quando si passa da tocco a mouse o viceversa. */
    private readonly onModeChange: (touch: boolean) => void = () => {},
  ) {
    this.enabledNow = matchMedia('(pointer: coarse)').matches;
    document.documentElement.classList.toggle('modo-tocco', this.enabledNow);
    addEventListener(
      'pointerdown',
      (e) => {
        if (e.pointerType === 'touch') this.setEnabled(true);
        else if (e.pointerType === 'mouse') this.setEnabled(false);
      },
      { capture: true },
    );

    this.zone.addEventListener('pointerdown', (e) => this.down(e));
    this.zone.addEventListener('pointermove', (e) => this.move(e));
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
      this.zone.addEventListener(type, (e) => this.up(e));
    }

    for (const button of this.layer.querySelectorAll<HTMLButtonElement>('[data-tocco]')) {
      const action = button.dataset.tocco as Action;
      this.held.set(button, new Set());
      button.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        button.setPointerCapture(e.pointerId);
        this.held.get(button)!.add(e.pointerId);
        button.classList.add('premuto');
        this.input.press(action);
        if (action === 'jump') this.input.setTouchJump(true);
      });
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
        button.addEventListener(type, (e) => this.releaseButton(button, e.pointerId));
      }
      // Niente menu del tasto destro o lente su pressione lunga.
      button.addEventListener('contextmenu', (e) => e.preventDefault());
    }
    this.zone.addEventListener('contextmenu', (e) => e.preventDefault());

    // Sopra i comandi il browser non deve fare niente di suo: niente zoom con due tocchi o con le dita,
    // niente lente o selezione su pressione lunga, niente scorrimento. Safari su iPhone non rispetta del tutto
    // `touch-action: none` né `user-scalable`: l'unico modo sicuro è annullare gli eventi touch (non passivi).
    // Gli eventi pointer, che usano i comandi, arrivano lo stesso.
    for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel'] as const) {
      this.layer.addEventListener(type, (e) => e.cancelable && e.preventDefault(), { passive: false });
    }
    // Rete di sicurezza: su un telefono vero a volte il rilascio del dito non arriva come evento pointer, e il
    // pulsante (o la levetta) restava premuto. Gli eventi touch dicono quali dita sono ancora sullo schermo e
    // dove si erano appoggiate: tutto ciò che non ne ha più nessuna sopra viene rilasciato.
    for (const type of ['touchend', 'touchcancel'] as const) {
      addEventListener(type, (e) => this.sync(e.touches), { capture: true });
    }
    addEventListener('blur', () => this.reset());
    // Zoom con due dita su Safari (eventi solo WebKit) e doppio tocco, mentre si gioca.
    for (const type of ['gesturestart', 'gesturechange', 'gestureend', 'dblclick']) {
      document.addEventListener(type, (e) => this.active && e.preventDefault(), { passive: false });
    }
  }

  /** Vero quando si gioca col tocco (e non col mouse). */
  get enabled(): boolean {
    return this.enabledNow;
  }

  /** I comandi si vedono solo mentre si gioca; uscendo si lascia tutto, anche un dito ancora appoggiato. */
  setActive(active: boolean): void {
    this.active = active;
    this.layer.hidden = !active;
    if (!active) this.reset();
  }

  /** Il pulsante Filo si accende quando c'è uno spillo da agganciare (o il filo da staccare). */
  setThreadReady(ready: boolean): void {
    this.threadButton.classList.toggle('pronto', ready);
  }

  private setEnabled(on: boolean): void {
    if (on === this.enabledNow) return;
    this.enabledNow = on;
    document.documentElement.classList.toggle('modo-tocco', on);
    if (!on) this.reset();
    this.onModeChange(on);
  }

  private down(e: PointerEvent): void {
    if (!this.active || e.pointerType === 'mouse') return;
    e.preventDefault();
    if (this.stickId === null && e.clientX < innerWidth * STICK_ZONE) {
      this.stickId = e.pointerId;
      this.stickStart = { x: e.clientX, y: e.clientY };
      this.stick.style.left = `${e.clientX}px`;
      this.stick.style.top = `${e.clientY}px`;
      this.knob.style.transform = '';
      this.stick.hidden = false;
    } else if (this.lookId === null) {
      this.lookId = e.pointerId;
      this.lookLast = { x: e.clientX, y: e.clientY };
    } else {
      return;
    }
    this.zone.setPointerCapture(e.pointerId);
  }

  private move(e: PointerEvent): void {
    if (e.pointerId === this.stickId) {
      const dx = e.clientX - this.stickStart.x;
      const dy = e.clientY - this.stickStart.y;
      const v = stickVector(dx, dy, STICK_RADIUS);
      this.input.setTouchMove(v.x, v.y, v.run);
      const l = Math.hypot(dx, dy);
      const k = l > STICK_RADIUS ? STICK_RADIUS / l : 1;
      this.knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
      this.stick.classList.toggle('corsa', v.run);
    } else if (e.pointerId === this.lookId) {
      this.input.addTouchLook((e.clientX - this.lookLast.x) * LOOK_SPEED, (e.clientY - this.lookLast.y) * LOOK_SPEED);
      this.lookLast = { x: e.clientX, y: e.clientY };
    }
  }

  private up(e: PointerEvent): void {
    if (e.pointerId === this.stickId) {
      this.releaseStick();
    } else if (e.pointerId === this.lookId) {
      this.lookId = null;
    }
  }

  private releaseButton(button: HTMLButtonElement, pointerId: number | null): void {
    const fingers = this.held.get(button)!;
    if (pointerId === null) fingers.clear();
    else fingers.delete(pointerId);
    if (fingers.size > 0) return;
    button.classList.remove('premuto');
    if (button.dataset.tocco === 'jump') this.input.setTouchJump(false);
  }

  private releaseStick(): void {
    this.stickId = null;
    this.stick.hidden = true;
    this.stick.classList.remove('corsa');
    this.input.setTouchMove(0, 0, false);
  }

  /** Rilascia i comandi su cui non è rimasto appoggiato nessuno dei tocchi `remaining`. */
  private sync(remaining: TouchList): void {
    const targets = [...remaining].map((t) => t.target as Node);
    const touched = (el: HTMLElement) => targets.some((t) => el.contains(t));
    for (const button of this.held.keys()) if (!touched(button)) this.releaseButton(button, null);
    if (!touched(this.zone)) {
      if (this.stickId !== null) this.releaseStick();
      this.lookId = null;
    }
  }

  private reset(): void {
    for (const button of this.held.keys()) this.releaseButton(button, null);
    this.releaseStick();
    this.lookId = null;
    this.input.releaseTouch();
  }
}
