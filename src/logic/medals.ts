/**
 * Medaglie a tempo. Ogni livello ha tre soglie in secondi: oro, argento, bronzo. Si misurano sul tempo del
 * giro, bottoni o no. Il bot di collaudo, che non sbaglia mai, ci mette 39, 58 e 42 secondi: l'oro chiede
 * un giro pulito, il bronzo arriva finendo senza troppe cadute.
 */
export type Medal = 'oro' | 'argento' | 'bronzo';
export type MedalTimes = readonly [gold: number, silver: number, bronze: number];

export const MEDALS: readonly Medal[] = ['oro', 'argento', 'bronzo'];
export const MEDAL_NAMES: Record<Medal, string> = { oro: 'Oro', argento: 'Argento', bronzo: 'Bronzo' };

export function medalFor(time: number | null, times: MedalTimes): Medal | null {
  if (time === null) return null;
  const i = times.findIndex((limit) => time <= limit);
  return i === -1 ? null : MEDALS[i]!;
}

/** La prossima medaglia da prendere e il tempo da battere, o null se si ha già l'oro. */
export function nextMedal(time: number | null, times: MedalTimes): { medal: Medal; limit: number } | null {
  const current = medalFor(time, times);
  const i = current === null ? MEDALS.length - 1 : MEDALS.indexOf(current) - 1;
  return i < 0 ? null : { medal: MEDALS[i]!, limit: times[i]! };
}
