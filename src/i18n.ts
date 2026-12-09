import { format, type Key, type Lang, type Text } from './logic/strings';

/**
 * Lingua corrente dei testi. Nella pagina, `data-t="chiave"` dà il testo a un elemento e `data-t-aria`
 * l'aria-label; `applyLang` li riscrive tutti. I testi fatti da script passano da `t`.
 */
let lang: Lang = 'it';

export const currentLang = (): Lang => lang;

export function t(key: Key, vars?: Record<string, string | number>): string {
  return format(lang, key, vars);
}

/** Un testo che sta accanto ai dati (nome e descrizione di un livello), nella lingua corrente. */
export const local = (text: Text): string => text[lang];

export function applyLang(next: Lang, root: ParentNode = document): void {
  lang = next;
  document.documentElement.lang = next;
  for (const el of root.querySelectorAll<HTMLElement>('[data-t]')) el.textContent = t(el.dataset.t as Key);
  for (const el of root.querySelectorAll<HTMLElement>('[data-t-aria]')) el.setAttribute('aria-label', t(el.dataset.tAria as Key));
}
