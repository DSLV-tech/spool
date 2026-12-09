// Le illustrazioni per il menu: WebP alla misura in cui si vedono (lato in CSS × 3 per gli schermi più densi).
// La usa scripts/immagini.mjs dopo ogni generazione; `sharp` arriva con @gltf-transform/cli.

import { statSync } from 'node:fs';
import sharp from 'sharp';

/** Larghezza in pixel e qualità per ogni illustrazione: vedi le misure in src/style.css. */
export const WEB = {
  // Sfondo a tutto schermo della schermata del titolo.
  titolo: { width: 1920, quality: 80 },
  // Miniature delle schede (104 × 78 CSS al massimo) e della pausa.
  'livello-1': { width: 320, quality: 80 },
  'livello-2': { width: 320, quality: 80 },
  'livello-3': { width: 320, quality: 80 },
  'livello-4': { width: 320, quality: 80 },
  'livello-5': { width: 320, quality: 80 },
  'livello-6': { width: 320, quality: 80 },
  // Il tondo della vittoria (170 CSS): l'originale ritagliato è 480.
  vittoria: { width: 480, quality: 80 },
  // Lo stesso tondo, a fine gioco.
  fine: { width: 480, quality: 80 },
};

/** Scrive `out` (WebP) da `input`, ridotta alla larghezza di `WEB[name]`. Restituisce i byte scritti. */
export async function toWeb(input, out, name) {
  const spec = WEB[name];
  if (!spec) throw new Error(`Misura sconosciuta per ${name}`);
  await sharp(input)
    .resize({ width: spec.width, withoutEnlargement: true })
    .webp({ quality: spec.quality, effort: 6 })
    .toFile(out);
  return statSync(out).size;
}
