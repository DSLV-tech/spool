import { applyArt, art } from './art';
import { CardThreads } from './cardthread';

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

/** Inclinazione a riposo dei cartellini, in gradi: appesi a mano, mai dritti. */
const TILTS = [-1.6, 1.3, -0.8];

/** Tutto ciò che sta sopra la scena: contatori, suggerimenti e le tre schermate. */
export class Hud {
  readonly root = $('hud');
  readonly title = $('titolo');
  readonly pause = $('pausa');
  readonly win = $('vittoria');
  readonly resumeButton = $<HTMLButtonElement>('riprendi');
  readonly restartButton = $<HTMLButtonElement>('ricomincia');
  readonly againButton = $<HTMLButtonElement>('ancora');
  readonly nextButton = $<HTMLButtonElement>('successivo');
  /** Pulsanti "Livelli" che riportano al menu (in pausa e a fine livello). */
  readonly menuButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-menu]')];
  private readonly levels = $('livelli');
  private readonly threads = new CardThreads(this.levels);
  private readonly buttons = $('conta-bottoni');
  private readonly time = $('tempo');
  private readonly hint = $('suggerimento');
  private readonly notice = $('avviso');
  private readonly summary = $('riepilogo');
  private readonly pauseLevel = $('pausa-livello');
  private readonly pauseArt = $('pausa-arte');
  private readonly pauseNumber = $('pausa-numero');
  private readonly pauseStats = $('pausa-stato');
  private readonly tin = $('latta');
  private readonly tape = $('nastro');
  private lastTaken = 0;
  private noticeTimer = 0;
  private hintText = '';

  constructor() {
    applyArt(document.documentElement);
    // Le linguette del titolo (Comandi, Impostazioni): ognuna apre il suo pannello e chiude l'altro.
    const tabs = [...document.querySelectorAll<HTMLButtonElement>('.linguetta')];
    for (const tab of tabs) {
      tab.addEventListener('click', () => {
        const open = tab.getAttribute('aria-expanded') !== 'true';
        for (const other of tabs) {
          const show = other === tab && open;
          other.setAttribute('aria-expanded', String(show));
          $(other.getAttribute('aria-controls') ?? '').hidden = !show;
        }
      });
    }
  }

  show(screen: 'title' | 'pause' | 'win' | 'none'): void {
    this.title.hidden = screen !== 'title';
    this.pause.hidden = screen !== 'pause';
    this.win.hidden = screen !== 'win';
    this.root.hidden = screen === 'title';
    // Il focus va al pannello della schermata, non a un pulsante: così Tab parte da lì, ma non compare l'anello
    // del focus su un pulsante che nessuno ha scelto (con Esc la pausa si apre da tastiera, e l'anello si vedeva).
    const panel = { title: '.titolo-pannello', pause: '.cartellino-pausa', win: '.cartellino-vittoria', none: null }[screen];
    if (panel) document.querySelector<HTMLElement>(panel)?.focus({ preventScroll: true });
  }

  /** Riempie il menu dei livelli: quelli bloccati restano visibili ma non si possono scegliere. */
  renderLevels(
    levels: { name: string; blurb: string; locked: boolean; record: string }[],
    choose: (index: number) => void,
  ): void {
    const cards = levels.map((level, i) => {
        // Il cartellino pende da uno spillo: lo spillo resta fermo, il cartoncino (il pulsante) oscilla.
        const card = el('div', `cartellino-livello livello-${i + 1}`);
        card.style.setProperty('--inclina', `${TILTS[i % TILTS.length]}deg`);
        const button = el('button', 'scheda-livello');
        button.disabled = level.locked;
        const picture = el('span', 'scheda-arte');
        picture.setAttribute('aria-hidden', 'true');
        const url = art(`livello-${i + 1}`);
        if (url) picture.style.backgroundImage = `url("${url}")`;
        picture.append(el('span', 'scheda-numero', String(i + 1)));
        // Il livello bloccato ha un bottone cucito sopra la miniatura.
        if (level.locked) picture.append(el('span', 'scheda-cucito'));
        const text = el('span', 'scheda-testo');
        text.append(
          el('span', 'scheda-nome', level.name),
          el('span', 'scheda-descrizione', level.blurb),
          el('small', 'scheda-record', level.locked ? 'Finisci il livello prima' : level.record || 'Mai finito'),
        );
        button.append(picture, text);
        button.addEventListener('click', () => choose(i));
        button.addEventListener('pointerenter', () => {
          if (button.disabled) return;
          // Riparte da capo anche se stava già oscillando.
          button.classList.remove('oscilla');
          void button.offsetWidth;
          button.classList.add('oscilla');
        });
        card.addEventListener('pointerenter', () => !button.disabled && this.threads.hover(i, true));
        card.addEventListener('pointerleave', () => this.threads.hover(i, false));
        button.addEventListener('animationend', () => button.classList.remove('oscilla'));
        // Il bloccato non parte: tirato, il cartellino scuote la testa e il bottone cucito tiene.
        card.addEventListener('pointerdown', () => {
          if (!button.disabled) return;
          card.classList.remove('nega');
          void card.offsetWidth;
          card.classList.add('nega');
          this.threads.tug(i);
        });
        card.addEventListener('animationend', (e) => {
          if (e.animationName === 'nega') card.classList.remove('nega');
        });
        card.append(el('span', 'scheda-spillo'), button);
        return card;
      });
    this.levels.replaceChildren(...cards);
    this.threads.attach(cards);
  }

  setLevel(index: number, name: string): void {
    this.pauseLevel.textContent = name;
    this.pauseNumber.textContent = String(index + 1);
    // La stessa miniatura della scheda del livello; senza illustrazione resta il colore del livello.
    this.pauseArt.className = `pausa-arte livello-${index + 1}`;
    const url = art(`livello-${index + 1}`);
    this.pauseArt.style.backgroundImage = url ? `url("${url}")` : '';
  }

  /** Come sta andando la partita in corso, per la schermata di pausa. */
  setPauseStats(seconds: number, taken: number, total: number, falls: number): void {
    const stats: [string, string][] = [
      ['Tempo', formatTime(seconds)],
      ['Bottoni', `${taken} / ${total}`],
      ['Cadute', String(falls)],
    ];
    this.pauseStats.replaceChildren(
      ...stats.map(([label, value]) => {
        const cell = el('div', 'pausa-voce');
        cell.append(el('dt', '', label), el('dd', '', value));
        return cell;
      }),
    );
  }

  setButtons(taken: number, total: number): void {
    this.buttons.textContent = `${taken} / ${total}`;
    this.tin.style.setProperty('--pieno', String(total > 0 ? taken / total : 0));
    // Un bottone in più: cade nella latta (l'animazione riparte anche se la precedente non è finita).
    if (taken > this.lastTaken) {
      this.tin.classList.remove('preso');
      void this.tin.offsetWidth;
      this.tin.classList.add('preso');
    }
    this.lastTaken = taken;
  }

  setTime(seconds: number): void {
    const text = formatTime(seconds);
    if (text !== this.time.textContent) this.time.textContent = text;
    // Il nastro scorre di un'unità (24 px) al secondo, come se lo tirassero fuori dalla cassa.
    this.tape.style.setProperty('--nastro', `${(-seconds * 24).toFixed(1)}px`);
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

  /** Il testo di fine gioco sotto il titolo della vittoria, o niente (null) a fine livello. */
  setEnding(text: string | null): void {
    const p = $('fine-gioco');
    p.hidden = text === null;
    p.textContent = text ?? '';
  }

  setText(id: string, text: string): void {
    $(id).textContent = text;
  }
}
