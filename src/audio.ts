/**
 * Effetti sonori sintetizzati al volo con la Web Audio API: nessun file audio da scaricare.
 * Il contesto nasce al primo gesto dell'utente, come chiedono i browser.
 */
export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;

  unlock(): void {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
    }
    void this.ctx.resume();
  }

  private tone(from: number, to: number, dur: number, type: OscillatorType, vol: number, delay = 0): void {
    const { ctx, master } = this;
    if (!ctx || !master) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(to, t + dur);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain).connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private thump(dur: number, vol: number, cutoff: number): void {
    const { ctx, master } = this;
    if (!ctx || !master) return;
    const t = ctx.currentTime;
    const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 2;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    const gain = ctx.createGain();
    gain.gain.value = vol;
    src.connect(filter).connect(gain).connect(master);
    src.start(t);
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
  checkpoint(): void {
    [523, 659, 784].forEach((f, i) => this.tone(f, f, 0.25, 'triangle', 0.2, i * 0.09));
  }
  fall(): void { this.tone(600, 120, 0.5, 'sawtooth', 0.08); }
  win(): void {
    [523, 659, 784, 1046, 784, 1046].forEach((f, i) => this.tone(f, f, 0.35, 'triangle', 0.22, i * 0.12));
  }
}
