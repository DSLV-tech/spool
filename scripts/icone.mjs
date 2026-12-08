// Icone dell'app (manifest e schermata Home): Spool da blender/renders/spool.png su un fondo caldo.
//
//   node scripts/icone.mjs
//
// Il render lo fa `npm run models`. `sharp` arriva con @gltf-transform/cli (già nelle devDependencies).
// Le icone escono in public/icone/ e vanno nel repository: il gioco non le rigenera.

import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = join(root, 'blender', 'renders', 'spool.png');
const outDir = join(root, 'public', 'icone');

/** Il fondo: la luce del pomeriggio del gioco, più chiara al centro. */
function background(size) {
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">
    <defs><radialGradient id="g" cx="50%" cy="42%" r="70%">
      <stop offset="0" stop-color="#ffe7b8"/><stop offset="0.55" stop-color="#eaa868"/><stop offset="1" stop-color="#b9683a"/>
    </radialGradient></defs>
    <rect width="${size}" height="${size}" fill="url(#g)"/>
  </svg>`);
}

/**
 * `fill`: quanta parte del lato occupa Spool. Le icone "maskable" vengono ritagliate dal telefono (cerchio,
 * goccia…): il contenuto deve stare nel cerchio centrale dell'80%, quindi Spool è più piccolo.
 */
async function icon(name, size, fill) {
  const spool = await sharp(source)
    .trim()
    .resize({ width: Math.round(size * fill), height: Math.round(size * fill), fit: 'inside' })
    .toBuffer();
  const meta = await sharp(spool).metadata();
  // Un po' sotto il centro: i piedi pesano, la testa respira.
  const top = Math.round((size - meta.height) / 2 + size * 0.02);
  const left = Math.round((size - meta.width) / 2);
  await sharp(background(size))
    .composite([{ input: spool, top, left }])
    .png({ compressionLevel: 9 })
    .toFile(join(outDir, name));
  console.log(`✓ public/icone/${name}`);
}

mkdirSync(outDir, { recursive: true });
await icon('icona-192.png', 192, 0.78);
await icon('icona-512.png', 512, 0.78);
await icon('icona-mascherabile-512.png', 512, 0.6);
// iOS arrotonda da sé gli angoli e non vuole trasparenze.
await icon('apple-touch-icon.png', 180, 0.78);
