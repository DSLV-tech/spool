// Illustrazioni del menu disegnate da Gemini (`npm run immagini`, script in scripts/immagini.mjs).
// Vite include solo i file che esistono in src/img/: se ne manca uno il menu ripiega sui colori,
// senza richieste a vuoto (un 404 finirebbe nella console e farebbe fallire l'e2e).

const files = import.meta.glob<string>('./img/*.webp', { eager: true, query: '?url', import: 'default' });

/** URL dell'illustrazione `nome` (senza estensione), o null se non è stata generata. */
export function art(name: string): string | null {
  return files[`./img/${name}.webp`] ?? null;
}

/** Mette le illustrazioni che ci sono nelle variabili CSS (`--arte-titolo`, `--arte-vittoria`, `--arte-fine`). */
export function applyArt(root: HTMLElement): void {
  for (const name of ['titolo', 'vittoria', 'fine']) {
    const url = art(name);
    if (url) root.style.setProperty(`--arte-${name}`, `url("${url}")`);
  }
}
