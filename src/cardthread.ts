// Il filo che lega i cartellini del menu. Passa dietro ai cartoncini da uno spillo all'altro e sporge
// ai lati, alternando destra e sinistra come un'allacciatura. A riposo è lento e pende; quando un
// cartellino vicino viene sfiorato si tende, e lasciato torna lento con un piccolo rimbalzo (molla).

const NS = 'http://www.w3.org/2000/svg';
/** Quanto sporge il filo dal cartellino, e quanto pende, a riposo (px). */
const BULGE = 16;
const SAG = 12;
/** Molla della tensione: rigidezza e smorzamento (per secondo). */
const STIFF = 170;
const DAMP = 9;

interface Strand {
  path: SVGPathElement;
  sheen: SVGPathElement;
  side: 1 | -1;
  t: number;
  v: number;
  target: number;
}

export class CardThreads {
  private readonly svg = document.createElementNS(NS, 'svg');
  private strands: Strand[] = [];
  private cards: HTMLElement[] = [];
  private hovered = -1;
  private frame = 0;
  private last = 0;
  private readonly still = matchMedia('(prefers-reduced-motion: reduce)');

  constructor(private readonly container: HTMLElement) {
    this.svg.classList.add('filo-cartellini');
    this.svg.setAttribute('aria-hidden', 'true');
    // Il menu nasce nascosto e cambia larghezza col pannello: si rimisura quando cambia la misura.
    new ResizeObserver(() => this.draw()).observe(container);
  }

  /** Lega i cartellini appena creati (in ordine dall'alto). */
  attach(cards: HTMLElement[]): void {
    this.cards = cards;
    this.hovered = -1;
    this.svg.replaceChildren();
    this.strands = cards.slice(1).map((_, i) => {
      const path = document.createElementNS(NS, 'path');
      const sheen = document.createElementNS(NS, 'path');
      path.classList.add('filo');
      sheen.classList.add('filo-lucido');
      this.svg.append(path, sheen);
      return { path, sheen, side: i % 2 === 0 ? 1 : -1, t: 0, v: 0, target: 0 };
    });
    this.container.prepend(this.svg);
    this.draw();
  }

  /** Il cartellino `index` è sfiorato (o lasciato): i due fili che lo toccano si tendono. */
  hover(index: number, on: boolean): void {
    if (!on && this.hovered !== index) return;
    this.hovered = on ? index : -1;
    this.strands.forEach((s, i) => (s.target = on && (i === index || i === index - 1) ? 1 : 0));
    this.wake();
  }

  /** Strattone (livello bloccato): i fili vicini sobbalzano e tornano. */
  tug(index: number): void {
    this.strands.forEach((s, i) => {
      if (i === index || i === index - 1) s.v += 9;
    });
    this.wake();
  }

  private wake(): void {
    if (this.still.matches) {
      for (const s of this.strands) (s.t = s.target), (s.v = 0);
      this.draw();
      return;
    }
    if (this.frame) return;
    this.last = performance.now();
    this.frame = requestAnimationFrame(this.tick);
  }

  private readonly tick = (now: number): void => {
    const dt = Math.min((now - this.last) / 1000, 1 / 30);
    this.last = now;
    let moving = false;
    for (const s of this.strands) {
      s.v += (STIFF * (s.target - s.t) - DAMP * s.v) * dt;
      s.t += s.v * dt;
      if (Math.abs(s.target - s.t) > 0.002 || Math.abs(s.v) > 0.01) moving = true;
      else (s.t = s.target), (s.v = 0);
    }
    this.draw();
    this.frame = moving ? requestAnimationFrame(this.tick) : 0;
  };

  private draw(): void {
    // Misure di layout (offset*), non getBoundingClientRect: non risentono della scala con cui entra il pannello.
    this.strands.forEach((s, i) => {
      const a = this.cards[i];
      const b = this.cards[i + 1];
      if (!a || !b || a.offsetWidth === 0) return;
      // Spillo: in alto al centro del cartellino (--perno nel CSS).
      const cx = a.offsetLeft + a.offsetWidth / 2;
      const ya = a.offsetTop + 13;
      const yb = b.offsetTop + 13;
      const sag = SAG * (1 - s.t);
      let d: string;
      if (Math.abs(a.offsetLeft - b.offsetLeft) < 2) {
        // In colonna: il filo esce di lato, sporge e rientra nello spillo sotto.
        const edge = s.side > 0 ? a.offsetLeft + a.offsetWidth - 2 : a.offsetLeft + 2;
        // Tesa sporge meno e non pende; nel rimbalzo (tensione sotto zero) pende un po' di più.
        const bulge = s.side * BULGE * (1 - 0.7 * s.t);
        d =
          `M ${cx} ${ya} L ${edge} ${ya} ` +
          `C ${edge + bulge * 1.35} ${ya + sag}, ${edge + bulge * 1.35} ${yb + sag}, ${edge} ${yb} L ${cx} ${yb}`;
      } else {
        // In due colonne: da uno spillo all'altro, a zig-zag come un'allacciatura, pendendo nel mezzo.
        const bx = b.offsetLeft + b.offsetWidth / 2;
        const drop = sag * 2.2;
        d = `M ${cx} ${ya} C ${cx + (bx - cx) / 3} ${ya + drop}, ${bx - (bx - cx) / 3} ${yb + drop}, ${bx} ${yb}`;
      }
      s.path.setAttribute('d', d);
      s.sheen.setAttribute('d', d);
    });
  }
}
