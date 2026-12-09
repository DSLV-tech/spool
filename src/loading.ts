/**
 * La schermata di caricamento (`#caricamento` in index.html): il filo si avvolge sul rocchetto a ogni passo
 * finito. I passi sono veri (fisica, modelli, primo livello), non una barra a tempo.
 */
export class Loading {
  private readonly el = document.getElementById('caricamento');
  private done = 0;

  constructor(private readonly steps: number) {}

  /** Un passo finito. */
  step(): void {
    this.done = Math.min(this.steps, this.done + 1);
    const share = this.done / this.steps;
    this.el?.style.setProperty('--avvolto', share.toFixed(3));
    this.el?.setAttribute('aria-valuenow', String(Math.round(share * 100)));
  }

  /** Il gioco ha disegnato il primo fotogramma: il rocchetto è pieno e la schermata sfuma. */
  finish(): void {
    const el = this.el;
    if (!el || el.classList.contains('fatto')) return;
    this.done = this.steps - 1;
    this.step();
    // Un attimo per vedere il rocchetto pieno, poi via; tolto dal documento a dissolvenza finita.
    window.setTimeout(() => {
      el.classList.add('fatto');
      el.addEventListener('transitionend', () => el.remove(), { once: true });
      window.setTimeout(() => el.remove(), 1000);
    }, 250);
  }

  /** Non è partito: il messaggio resta sulla schermata, al posto di "Caricamento…". */
  fail(message: string): void {
    const el = this.el;
    if (!el) return;
    el.classList.add('errore');
    el.removeAttribute('aria-valuenow');
    const text = el.querySelector('.caricamento-testo');
    if (text) {
      text.textContent = message;
      text.setAttribute('role', 'alert');
    }
  }
}
