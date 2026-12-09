// Immagini del README (assets/readme/), composte dalle illustrazioni vere del gioco: niente di generato apposta.
//
//   node scripts/readme.mjs
//
// - hero.webp: l'illustrazione del titolo, il logo e una riga che dice cos'è, su un cartellino come quelli del menu.
// - livelli.png: i sei cartellini dei livelli appesi al filo, con le illustrazioni originali (art/gemini/).
// I testi stanno in SVG (impaginazione e cuciture) sovrapposti alle immagini con sharp.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'assets', 'readme');
const source = join(out, 'source');
mkdirSync(source, { recursive: true });

const FONT = `ui-rounded, 'SF Pro Rounded', 'Nunito', -apple-system, 'Segoe UI', sans-serif`;
const C = { carta: '#fff4e3', cartaScura: '#f3e0c4', inchiostro: '#3b2418', tenue: '#7a5a46', rosso: '#c8372d', oro: '#e0a82e' };

/** Il metro a nastro: tacche fini ogni 8, tacche grosse ogni 40, fondo giallo. */
function tape(x, y, w, h) {
  let ticks = '';
  for (let i = 0; i <= w; i += 8) {
    const big = i % 40 === 0;
    ticks += `<rect x="${x + i}" y="${y}" width="${big ? 2 : 1}" height="${h * (big ? 0.7 : 0.4)}" fill="${C.inchiostro}" opacity="${big ? 0.7 : 0.5}"/>`;
  }
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="#ebbd3f"/>${ticks}`;
}

/** Cartellino crema con l'impuntura tratteggiata, come nel menu del gioco. */
const card = (x, y, w, h, r = 22) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${C.carta}"/>` +
  `<rect x="${x + 9}" y="${y + 9}" width="${w - 18}" height="${h - 18}" rx="${r - 7}" fill="none" stroke="${C.rosso}" stroke-opacity="0.45" stroke-width="2" stroke-dasharray="7 6"/>`;

async function hero() {
  const W = 1200;
  const H = 560;
  // L'illustrazione del titolo ha Spool nel terzo sinistro e la destra calma: lì va il cartellino.
  const art = await sharp(join(root, 'src/img/titolo.webp')).resize(W, H, { fit: 'cover', position: 'left' }).toBuffer();
  const logo = await sharp(join(root, 'src/img/logo.webp')).resize({ width: 400 }).toBuffer();
  const panel = { x: 700, y: 70, w: 440, h: 420 };
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="velo" x1="0" x2="1"><stop offset="0.45" stop-color="#3b2418" stop-opacity="0"/><stop offset="1" stop-color="#3b2418" stop-opacity="0.35"/></linearGradient>
    <clipPath id="tondo"><rect width="${W}" height="${H}" rx="28"/></clipPath>
  </defs>
  <g clip-path="url(#tondo)">
    <rect width="${W}" height="${H}" fill="url(#velo)"/>
  </g>
  <g>
    <rect x="${panel.x + 4}" y="${panel.y + 10}" width="${panel.w}" height="${panel.h}" rx="22" fill="#3b2418" opacity="0.25"/>
    ${card(panel.x, panel.y, panel.w, panel.h)}
    ${tape(panel.x + 32, panel.y, panel.w - 64, 12)}
    <text x="${panel.x + panel.w / 2}" y="${panel.y + 290}" text-anchor="middle" font-family="${FONT}" font-size="25" font-weight="800" fill="${C.inchiostro}">Platform 3D nel browser</text>
    <text x="${panel.x + panel.w / 2}" y="${panel.y + 326}" text-anchor="middle" font-family="${FONT}" font-size="20" font-weight="600" fill="${C.tenue}">Un rocchetto di filo vivente cerca</text>
    <text x="${panel.x + panel.w / 2}" y="${panel.y + 352}" text-anchor="middle" font-family="${FONT}" font-size="20" font-weight="600" fill="${C.tenue}">il ditale d'oro in una sartoria gigante.</text>
    <text x="${panel.x + panel.w / 2}" y="${panel.y + 392}" text-anchor="middle" font-family="${FONT}" font-size="16" font-weight="800" fill="${C.rosso}" letter-spacing="1">6 LIVELLI · TASTIERA, GAMEPAD, TOUCH</text>
  </g>
</svg>`;
  writeFileSync(join(source, 'hero-layout.svg'), svg);
  // Angoli tondi su tutta l'immagine: su GitHub chiaro e scuro non resta un rettangolo netto.
  const mask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="${W}" height="${H}" rx="28"/></svg>`);
  const composed = await sharp(art)
    .composite([
      { input: Buffer.from(svg) },
      { input: logo, left: panel.x + (panel.w - 400) / 2, top: panel.y + 34 },
      { input: mask, blend: 'dest-in' },
    ])
    .png({ compressionLevel: 9, palette: false })
    .toBuffer();
  await sharp(composed).webp({ quality: 86 }).toFile(join(out, 'hero.webp'));
}

const LEVELS = [
  ['La sartoria', 'rocchetti, metro, spilli'],
  ['La macchina da cucire', "l'ago e il bottone-ascensore"],
  ["L'asse da stiro", 'il ferro caldo e il vapore'],
  ['La scatola da cucito', 'si cammina sulle pareti'],
  ['Il manichino', 'bobine che riavvolgono'],
  ["Il ditale d'oro", 'il finale, con le tarme'],
];
const PINS = [C.rosso, C.oro, '#3f6f8c', '#8a4fc9', '#e0679a', '#2aa39a'];

async function levels() {
  const W = 1200;
  const H = 560;
  const cw = 350;
  const ch = 230;
  const tilts = [-1.6, 1.3, -0.8, 1.1, -1.3, 0.9];
  const cells = LEVELS.map((_, i) => ({ x: 45 + (i % 3) * 380, y: 40 + Math.floor(i / 3) * 265 }));
  const thumbs = await Promise.all(
    LEVELS.map((_, i) =>
      sharp(readFileSync(join(root, `art/gemini/livello-${i + 1}.jpeg`)))
        .resize(cw - 28, 150, { fit: 'cover' })
        .composite([{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${cw - 28}" height="150"><rect width="${cw - 28}" height="150" rx="12"/></svg>`), blend: 'dest-in' }])
        .png()
        .toBuffer(),
    ),
  );
  // Il filo rosso che lega i cartellini, da uno spillo all'altro, a zig-zag come nel menu.
  const pin = (c) => [c.x + cw / 2, c.y - 4];
  let thread = '';
  for (let i = 0; i < 5; i++) {
    const [ax, ay] = pin(cells[i]);
    const [bx, by] = pin(cells[i + 1]);
    thread +=
      i === 2
        ? `<path d="M ${ax} ${ay} C ${ax + 120} ${ay + 150}, ${bx - 260} ${by - 140}, ${bx} ${by}" fill="none" stroke="${C.rosso}" stroke-width="3" opacity="0.8"/>`
        : `<path d="M ${ax} ${ay} Q ${(ax + bx) / 2} ${ay + 36} ${bx} ${by}" fill="none" stroke="${C.rosso}" stroke-width="3" opacity="0.8"/>`;
  }
  const cardsSvg = cells
    .map((c, i) => {
      const [name, blurb] = LEVELS[i];
      return `<g transform="rotate(${tilts[i]} ${c.x + cw / 2} ${c.y})">
      <rect x="${c.x + 3}" y="${c.y + 8}" width="${cw}" height="${ch}" rx="18" fill="#3b2418" opacity="0.18"/>
      ${card(c.x, c.y, cw, ch, 18)}
      <text x="${c.x + 24}" y="${c.y + 192}" font-family="${FONT}" font-size="22" font-weight="800" fill="${C.rosso}">${i + 1} · ${name.replace("'", '&#8217;')}</text>
      <text x="${c.x + 24}" y="${c.y + 216}" font-family="${FONT}" font-size="18" font-weight="600" fill="${C.tenue}">${blurb.replace("'", '&#8217;')}</text>
    </g>`;
    })
    .join('');
  const pins = cells
    .map((c, i) => {
      const [x, y] = pin(c);
      return `<circle cx="${x}" cy="${y}" r="8" fill="${PINS[i]}"/><circle cx="${x - 2.5}" cy="${y - 2.5}" r="2.5" fill="#fff" opacity="0.7"/>`;
    })
    .join('');
  const base = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" rx="28" fill="#e9c79a"/>
  ${thread}
  ${cardsSvg}
</svg>`;
    // Il filo passa dietro i cartellini (sta nella base); sopra restano solo le capocchie degli spilli.
  const top = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${pins}</svg>`;
  writeFileSync(join(source, 'livelli-layout.svg'), base);
  // Le miniature ruotano con il loro cartellino: si ruotano a parte e si posano al centro giusto.
  const placed = await Promise.all(
    cells.map(async (c, i) => {
      const img = await sharp(thumbs[i]).rotate(tilts[i], { background: { r: 0, g: 0, b: 0, alpha: 0 } }).toBuffer();
      const meta = await sharp(img).metadata();
      // Centro della miniatura nel cartellino, ruotato attorno allo spillo come il cartellino.
      const a = (tilts[i] * Math.PI) / 180;
      const lx = 0;
      const ly = 14 + 75;
      const cx = c.x + cw / 2 + lx * Math.cos(a) - ly * Math.sin(a);
      const cy = c.y + lx * Math.sin(a) + ly * Math.cos(a);
      return { input: img, left: Math.round(cx - meta.width / 2), top: Math.round(cy - meta.height / 2) };
    }),
  );
  await sharp(Buffer.from(base))
    .composite([...placed, { input: Buffer.from(top) }])
    .webp({ quality: 86 })
    .toFile(join(out, 'livelli.webp'));
}

await hero();
await levels();
console.log('✓ assets/readme/hero.webp, livelli.webp');
