import { applyArt, art } from './art';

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

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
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
  private readonly summary = $('riepilogo');
  private readonly pauseLevel = $('pausa-livello');
  private noticeTimer = 0;
  private hintText = '';

  constructor() {
    applyArt(document.documentElement);
  }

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
  renderLevels(
    levels: { name: string; blurb: string; locked: boolean; record: string }[],
    choose: (index: number) => void,
  ): void {
    this.levels.replaceChildren(
      ...levels.map((level, i) => {
        const button = el('button', `scheda-livello livello-${i + 1}`);
        button.disabled = level.locked;
        const picture = el('span', 'scheda-arte');
        picture.setAttribute('aria-hidden', 'true');
        const url = art(`livello-${i + 1}`);
        if (url) picture.style.backgroundImage = `url("${url}")`;
        picture.append(el('span', 'scheda-numero', String(i + 1)));
        const text = el('span', 'scheda-testo');
        text.append(
          el('span', 'scheda-nome', level.name),
          el('span', 'scheda-descrizione', level.blurb),
          el('small', 'scheda-record', level.locked ? '🔒 Finisci il livello prima' : level.record || 'Mai finito'),
        );
        button.append(picture, text);
        button.addEventListener('click', () => choose(i));
        return button;
      }),
    );
  }

  setLevel(index: number, name: string): void {
    this.pauseLevel.textContent = `Livello ${index + 1} · ${name}`;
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

  /** Riepilogo a fine livello: quattro cartellini (tempo, medaglia, bottoni, cadute). */
  setSummary(seconds: number, taken: number, total: number, falls: number, medal: string, gold: boolean): void {
    const stats: [string, string, boolean][] = [
      ['Tempo', formatTime(seconds), false],
      ['Medaglia', medal, gold],
      ['Bottoni', `${taken} / ${total}`, taken === total],
      ['Cadute', String(falls), falls === 0],
    ];
    this.summary.replaceChildren(
      ...stats.map(([label, value, perfect]) => {
        const cell = el('div', perfect ? 'statistica perfetta' : 'statistica');
        cell.append(el('dt', '', label), el('dd', '', value));
        return cell;
      }),
    );
  }

  /** Il suggerimento arriva come "Tasto · azione   ·   Tasto · azione": il tasto diventa un tasto disegnato. */
  setHint(text: string | null): void {
    this.hint.hidden = text === null;
    if (text === null || text === this.hintText) return;
    this.hintText = text;
    this.hint.replaceChildren(
      ...text.split(/\s{2,}·\s{2,}/).map((part) => {
        const [key, ...action] = part.split(' · ');
        const chunk = el('span', 'suggerimento-voce');
        chunk.append(el('kbd', '', key ?? ''), document.createTextNode(action.join(' · ')));
        return chunk;
      }),
    );
  }

  flash(text: string): void {
    this.notice.textContent = text;
    // Rifà partire l'animazione anche se l'avviso è già visibile.
    this.notice.classList.remove('visibile');
    void this.notice.offsetWidth;
    this.notice.classList.add('visibile');
    clearTimeout(this.noticeTimer);
    this.noticeTimer = window.setTimeout(() => this.notice.classList.remove('visibile'), 1400);
  }

  setText(id: string, text: string): void {
    $(id).textContent = text;
  }
}
