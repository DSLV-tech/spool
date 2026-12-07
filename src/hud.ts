const $ = <T extends HTMLElement>(id: string) => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Manca #${id} nella pagina`);
  return el as T;
};

export const formatTime = (s: number): string => {
  const m = Math.floor(s / 60);
  const rest = Math.floor(s % 60);
  return `${m}:${String(rest).padStart(2, '0')}`;
};

/** Tutto ciò che sta sopra la scena: contatori, suggerimenti e le tre schermate. */
export class Hud {
  readonly root = $('hud');
  readonly title = $('titolo');
  readonly pause = $('pausa');
  readonly win = $('vittoria');
  readonly resumeButton = $<HTMLButtonElement>('riprendi');
  readonly againButton = $<HTMLButtonElement>('ancora');
  readonly nextButton = $<HTMLButtonElement>('successivo');
  /** Pulsanti "Livelli" che riportano al menu (in pausa e a fine livello). */
  readonly menuButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-menu]')];
  /** Interruttori della sfocatura dello sfondo (nel titolo e in pausa). */
  readonly blurButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-sfocatura]')];
  private readonly levels = $('livelli');
  private readonly buttons = $('conta-bottoni');
  private readonly time = $('tempo');
  private readonly hint = $('suggerimento');
  private readonly notice = $('avviso');
  private noticeTimer = 0;

  show(screen: 'title' | 'pause' | 'win' | 'none'): void {
    this.title.hidden = screen !== 'title';
    this.pause.hidden = screen !== 'pause';
    this.win.hidden = screen !== 'win';
    this.root.hidden = screen === 'title';
    const firstLevel = this.levels.querySelector<HTMLButtonElement>('button:not(:disabled)');
    const win = this.nextButton.hidden ? this.againButton : this.nextButton;
    const focus = { title: firstLevel, pause: this.resumeButton, win, none: null }[screen];
    focus?.focus();
  }

  /** Riempie il menu dei livelli: quelli bloccati restano visibili ma non si possono scegliere. */
  renderLevels(levels: { name: string; locked: boolean; record: string }[], choose: (index: number) => void): void {
    this.levels.replaceChildren(
      ...levels.map((level, i) => {
        const button = document.createElement('button');
        button.className = 'bottone livello';
        button.disabled = level.locked;
        const name = document.createElement('span');
        name.textContent = `${i + 1} · ${level.name}`;
        const detail = document.createElement('small');
        detail.textContent = level.locked ? 'Finisci il livello prima per sbloccarlo' : level.record;
        button.append(name, detail);
        button.addEventListener('click', () => choose(i));
        return button;
      }),
    );
  }

  setBlur(on: boolean): void {
    for (const button of this.blurButtons) {
      button.setAttribute('aria-pressed', String(on));
      button.textContent = `Sfondo sfocato: ${on ? 'sì' : 'no'}`;
    }
  }

  setButtons(taken: number, total: number): void {
    this.buttons.textContent = `${taken} / ${total}`;
  }

  setTime(seconds: number): void {
    this.time.textContent = formatTime(seconds);
  }

  setHint(text: string | null): void {
    this.hint.hidden = text === null;
    if (text !== null && this.hint.textContent !== text) this.hint.textContent = text;
  }

  flash(text: string): void {
    this.notice.textContent = text;
    this.notice.classList.add('visibile');
    clearTimeout(this.noticeTimer);
    this.noticeTimer = window.setTimeout(() => this.notice.classList.remove('visibile'), 1400);
  }

  setText(id: string, text: string): void {
    $(id).textContent = text;
  }
}
