import { melody, midiToHz, notesAt, TUNES, type Note } from './logic/music';

/** Volume della musica rispetto agli effetti: deve stare sotto, di sottofondo. */
const MUSIC_VOLUME = 0.32;
/** Volume generale a cursore pieno. */
const MASTER_VOLUME = 0.5;
/** In pausa la musica si abbassa, non si ferma. */
const MUSIC_DUCKED = 0.1;
const VOICES: Record<Note['voice'], { type: OscillatorType; vol: number }> = {
  arpeggio: { type: 'triangle', vol: 0.09 },
  basso: { type: 'sine', vol: 0.22 },
  melodia: { type: 'sine', vol: 0.11 },
};

/**
 * Effetti sonori sintetizzati al volo con la Web Audio API: nessun file audio da scaricare.
 * Il contesto nasce al primo gesto dell'utente, come chiedono i browser.
 */
export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private music: GainNode | null = null;
  /** Gli effetti (gioco e schermate) passano da qui, la musica no: si spengono a parte. */
  private effects: GainNode | null = null;
  private tune = -1;
  private tuneMelody: (number | null)[] = [];
  private step = 0;
  private nextNote = 0;
  private timer = 0;
  private musicOn = true;
  private ducked = false;
  private effectsOn = true;
  private volume = 1;

  unlock(): void {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = MASTER_VOLUME * this.volume;
      this.master.connect(this.ctx.destination);
      this.effects = this.ctx.createGain();
      this.effects.gain.value = this.effectsOn ? 1 : 0;
      this.effects.connect(this.master);
      // La musica passa da un filtro che toglie gli acuti: suona morbida, come da un'altra stanza.
      const soft = this.ctx.createBiquadFilter();
      soft.type = 'lowpass';
      soft.frequency.value = 2200;
      this.music = this.ctx.createGain();
      this.music.gain.value = 0;
      this.music.connect(soft).connect(this.master);
      this.applyMusicVolume();
    }
    void this.ctx.resume();
  }

  /** Pagina nascosta (altra app, altra scheda): tutto l'audio si ferma, e riprende da lì quando si torna. */
  setHidden(hidden: boolean): void {
    // Se il browser rifiuta di ripartire senza un gesto, ci pensa `unlock` al primo tocco.
    void (hidden ? this.ctx?.suspend() : this.ctx?.resume())?.catch(() => {});
  }

  /** Musica del livello `index`, o null per il silenzio (menu, vittoria). */
  playMusic(index: number | null): void {
    const ctx = this.ctx;
    if (index === this.tune || !ctx) return;
    clearInterval(this.timer);
    this.tune = index ?? -1;
    const tune = index === null ? undefined : TUNES[index % TUNES.length];
    if (!tune) return;
    this.tuneMelody = melody(tune);
    this.step = 0;
    this.nextNote = ctx.currentTime + 0.1;
    const eighth = 30 / tune.bpm;
    // Si programmano le note un po' in anticipo sul tempo dell'audio: un timer in ritardo non le fa inciampare.
    const schedule = () => {
      if (ctx.currentTime > this.nextNote + 1) this.nextNote = ctx.currentTime + 0.05; // pagina rimasta ferma
      while (this.nextNote < ctx.currentTime + 0.25) {
        for (const note of notesAt(tune, this.tuneMelody, this.step)) this.note(note, this.nextNote, eighth);
        this.nextNote += eighth;
        this.step++;
      }
    };
    schedule();
    this.timer = window.setInterval(schedule, 60);
  }

  setMusic(on: boolean): void {
    this.musicOn = on;
    this.applyMusicVolume();
  }

  setEffects(on: boolean): void {
    this.effectsOn = on;
    const { ctx, effects } = this;
    if (ctx && effects) effects.gain.setTargetAtTime(on ? 1 : 0, ctx.currentTime, 0.02);
  }

  /** Volume generale, da 0 a 1: musica ed effetti insieme. */
  setVolume(volume: number): void {
    this.volume = volume;
    const { ctx, master } = this;
    if (ctx && master) master.gain.setTargetAtTime(MASTER_VOLUME * volume, ctx.currentTime, 0.05);
  }

  /** In pausa la musica si abbassa. */
  duckMusic(ducked: boolean): void {
    this.ducked = ducked;
    this.applyMusicVolume();
  }

  private applyMusicVolume(): void {
    const { ctx, music } = this;
    if (!ctx || !music) return;
    const target = this.musicOn ? (this.ducked ? MUSIC_DUCKED : MUSIC_VOLUME) : 0;
    music.gain.setTargetAtTime(target, ctx.currentTime, 0.15);
  }

  private note(note: Note, t: number, eighth: number): void {
    const { ctx, music } = this;
    if (!ctx || !music) return;
    const voice = VOICES[note.voice];
    const dur = note.length * eighth;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = voice.type;
    osc.frequency.value = midiToHz(note.midi);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(voice.vol, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.95);
    osc.connect(gain).connect(music);
    osc.start(t);
    osc.stop(t + dur);
  }

  private tone(from: number, to: number, dur: number, type: OscillatorType, vol: number, delay = 0): void {
    const { ctx, effects } = this;
    if (!ctx || !effects || !this.effectsOn) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(to, t + dur);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain).connect(effects);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private thump(dur: number, vol: number, cutoff: number, type: BiquadFilterType = 'lowpass', delay = 0): void {
    const { ctx, effects } = this;
    if (!ctx || !effects || !this.effectsOn) return;
    const t = ctx.currentTime + delay;
    const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 2;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = cutoff;
    const gain = ctx.createGain();
    gain.gain.value = vol;
    src.connect(filter).connect(gain).connect(effects);
    src.start(t);
  }

  // Interfaccia. Clic e tasti arrivano da un gesto, che sblocca l'audio (`unlock` prima di suonarli). Il
  // passaggio del mouse no: suona solo ad audio già attivo, altrimenti resterebbe in coda fino allo sblocco.
  /** Pulsante premuto: il "toc" di un bottone di legno. */
  uiDown(): void {
    this.thump(0.03, 0.45, 1800);
    this.tone(260, 150, 0.07, 'sine', 0.22);
  }
  /** Pulsante rilasciato: un "tic" leggero. */
  uiUp(delay = 0): void {
    this.tone(950, 1350, 0.045, 'triangle', 0.07, delay);
  }
  /** Interruttore: due note che salgono se si accende, scendono se si spegne. */
  uiToggle(on: boolean): void {
    const [a, b] = on ? [660, 990] : [990, 660];
    this.tone(a, a, 0.07, 'triangle', 0.1, 0.03);
    this.tone(b, b, 0.1, 'triangle', 0.1, 0.09);
  }
  /** Cartellino sfiorato: fruscio di cartoncino e il tintinnio dello spillo. */
  uiHover(): void {
    if (this.ctx?.state !== 'running') return;
    this.thump(0.12, 0.1, 3200, 'bandpass');
    this.tone(2640, 2640, 0.09, 'sine', 0.025, 0.02);
  }
  /** Livello bloccato: un colpo sordo, il bottone cucito non si stacca. */
  uiLocked(): void {
    this.thump(0.07, 0.4, 350);
    this.tone(150, 95, 0.14, 'square', 0.05);
  }

  jump(): void { this.tone(330, 620, 0.16, 'triangle', 0.25); }
  land(): void { this.thump(0.09, 0.5, 500); }
  collect(): void {
    this.tone(1046, 1046, 0.12, 'sine', 0.22);
    this.tone(1568, 1568, 0.22, 'sine', 0.18, 0.07);
  }
  thread(): void { this.tone(880, 440, 0.25, 'square', 0.08); }
  release(): void { this.tone(500, 900, 0.12, 'triangle', 0.15); }
  /** Rimbalzo sulla spugna: un boing che sale. */
  bounce(): void {
    this.tone(180, 520, 0.28, 'sine', 0.3);
    this.thump(0.06, 0.3, 300);
  }
  /** Scottatura col ferro: uno sfrigolio. */
  burn(): void { this.thump(0.35, 0.25, 2500); }
  /** Bottone d'oro: una scala che sale e brilla. */
  secret(): void {
    [784, 988, 1175, 1568, 1976].forEach((f, i) => this.tone(f, f, 0.3, 'sine', 0.18, i * 0.06));
  }
  checkpoint(): void {
    [523, 659, 784].forEach((f, i) => this.tone(f, f, 0.25, 'triangle', 0.2, i * 0.09));
  }
  fall(): void { this.tone(600, 120, 0.5, 'sawtooth', 0.08); }
  /** Fine del gioco: la vittoria e poi una scala lunga che brilla, mentre Spool festeggia. */
  fanfare(): void {
    this.win();
    [784, 988, 1175, 1318, 1568, 1976, 2349].forEach((f, i) => this.tone(f, f, 0.5, 'sine', 0.14, 0.9 + i * 0.1));
    [523, 659, 784, 1046].forEach((f) => this.tone(f, f, 1.6, 'triangle', 0.09, 1.7));
  }
  win(): void {
    [523, 659, 784, 1046, 784, 1046].forEach((f, i) => this.tone(f, f, 0.35, 'triangle', 0.22, i * 0.12));
  }
}
