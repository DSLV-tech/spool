import type { Key } from './logic/strings';

/**
 * Come tenere il gioco fra le app del telefono (manifest e icone ci sono già): la chiave del testo da mostrare
 * nel titolo, o `null` se non serve (computer, gioco già installato, pagina dentro un'altra).
 */
export function installHint(): Key | null {
  const installed = 'standalone' in navigator && navigator.standalone === true;
  if (installed || matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches) return null;
  if (!matchMedia('(pointer: coarse)').matches || window !== window.top) return null;
  // Un iPad si presenta come un Mac: il tocco lo distingue.
  return /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent) ? 'installa.apple' : 'installa.android';
}
