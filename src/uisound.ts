import type { Sfx } from './audio';

/** I comandi delle schermate (menu, pausa, vittoria): pulsanti e la tendina dei comandi. */
const CONTROL = '.schermata button, .schermata summary';

const control = (target: EventTarget | null): HTMLElement | null =>
  target instanceof Element ? target.closest<HTMLElement>(CONTROL) : null;

const isDisabled = (el: HTMLElement): boolean => el instanceof HTMLButtonElement && el.disabled;

/**
 * Dà un suono a ogni comando delle schermate, con un solo ascoltatore sul documento: "toc" quando si preme,
 * "tic" quando si rilascia, due note per gli interruttori, un colpo sordo sui livelli bloccati (i pulsanti
 * disabilitati ricevono i pointer event, non i click) e un fruscio passando sui cartellini.
 */
export function wireUiSounds(sfx: Sfx): void {
  document.addEventListener('pointerdown', (e) => {
    const el = control(e.target);
    if (!el) return;
    sfx.unlock();
    if (isDisabled(el)) sfx.uiLocked();
    else sfx.uiDown();
  });
  document.addEventListener('pointerup', (e) => {
    const el = control(e.target);
    if (el && !isDisabled(el)) sfx.uiUp();
  });
  document.addEventListener('click', (e) => {
    const el = control(e.target);
    if (!el) return;
    // Da tastiera (Invio, Spazio) non c'è stato un pointerdown: pressione e rilascio insieme.
    if (e.detail === 0) {
      sfx.unlock();
      sfx.uiDown();
      sfx.uiUp(0.06);
    }
    // Gli interruttori hanno già aggiornato aria-pressed: il loro gestore è sul pulsante, questo sul documento.
    const pressed = el.getAttribute('aria-pressed');
    if (pressed !== null) sfx.uiToggle(pressed === 'true');
  });
  document.addEventListener('pointerover', (e) => {
    if (!(e.target instanceof Element)) return;
    const card = e.target.closest('.scheda-livello:not(:disabled)');
    // Solo all'ingresso nel cartellino, non passando da un suo figlio all'altro.
    if (card && !(e.relatedTarget instanceof Node && card.contains(e.relatedTarget))) sfx.uiHover();
  });
}
