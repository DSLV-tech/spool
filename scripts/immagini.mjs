// Illustrazioni 2D del menu disegnate da Gemini (vedi docs/STACK.md: "gli asset li disegna Gemini").
//
//   npm run immagini                 # genera quelle che mancano
//   npm run immagini -- titolo       # rigenera solo quelle nominate
//
// Chiave: GEMINI_API_KEY nell'ambiente, oppure in .env.local (progetto) o ~/.claude/.env.
// Modello: GEMINI_IMAGE_MODEL, di base gemini-3-pro-image-preview.
// Ogni richiesta manda come riferimento il concept e il render di Spool, così stile e personaggio restano quelli.
// L'originale va in art/gemini/ (fuori da git); in src/img/ finisce un WebP alla misura del menu (scripts/web.mjs).
// Il gioco usa solo le immagini che trova in src/img/: se ne manca una, il menu ripiega sui colori.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { toWeb } from './web.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const rawDir = join(root, 'art', 'gemini');
const outDir = join(root, 'src', 'img');

function readKey() {
  if (process.env.GEMINI_API_KEY) return process.env.GEMINI_API_KEY;
  for (const file of [join(root, '.env.local'), join(homedir(), '.claude', '.env')]) {
    if (!existsSync(file)) continue;
    const line = readFileSync(file, 'utf8').split('\n').find((l) => /^\s*GEMINI_API_KEY\s*=/.test(l));
    if (line) return line.split('=').slice(1).join('=').trim().replace(/^['"]|['"]$/g, '');
  }
  return null;
}

const STILE = `Stylized 3D animated-film render, warm late-afternoon backlight from a window behind the scene,
golden rim light, long warm brown shadows, soft depth of field, floating dust motes, rich saturated but gentle colors
(tomato red, mustard, teal, wood brown, cream). Same look as the first reference image.
Strictly no text, no letters, no numbers, no logos, no brand names anywhere in the image.`;

const SPOOL = `The hero is Spool, a small living spool of red thread exactly like the character on the left of the
second reference image: wooden flanges top and bottom, red thread body, big round cartoon eyes, pink cheeks,
tiny black legs ending in two teal buttons as feet. Keep the character design identical.`;

/** nome → richiesta. Le proporzioni seguono il posto che l'immagine occupa nel menu. */
const IMMAGINI = {
  titolo: {
    ratio: '16:9',
    prompt: `${SPOOL} Key art for the title screen of a 3D platform game set on a giant tailor's work table.
Spool stands proudly on top of a tall wooden thread spool in the LEFT third of the frame, looking toward a golden
thimble glowing far away in the distance. Around: stacked spools as stepping stones, a tape measure bridge, colorful
buttons, a pincushion with pins, fabric folds. The RIGHT half of the frame is calmer and softly out of focus
(warm blurred background) because menu text will be laid over it. ${STILE}`,
  },
  'livello-1': {
    ratio: '4:3',
    prompt: `Level preview illustration "the tailor's table": seen from a low angle, a path of thread spools of
different heights used as stepping stones, a yellow tape measure stretched like a bridge, big sewing buttons
floating as moving platforms, a round orange pincushion with pins, open steel scissors on green fabric.
Tiny Spool jumping between two spools in the middle ground. ${SPOOL} ${STILE}`,
  },
  'livello-2': {
    ratio: '4:3',
    prompt: `Level preview illustration "the sewing machine": a giant generic black cast-iron sewing machine with
NO brand and NO decals, seen from a low angle as a huge landscape; its needle plunging down, fabric sliding under
the presser foot, a button used as an elevator on a vertical thread, thimbles stacked as steps up the machine arm.
Tiny Spool running along the machine bed. ${SPOOL} ${STILE}`,
  },
  'livello-3': {
    ratio: '4:3',
    prompt: `Level preview illustration "the ironing board": a long ironing board with a floral cover seen as a
giant runway, a hot steam iron gliding along it with a glowing orange-red sole, a column of white steam rising,
a wicker basket of yarn balls, a sponge, a laundry line with wooden clothespins overhead.
Tiny Spool riding on top of the iron. ${SPOOL} ${STILE}`,
  },
  'livello-4': {
    ratio: '4:3',
    prompt: `Level preview illustration "the sewing box": a giant open wooden sewing box seen from a low angle,
divided into compartments by thin wooden walls with light-coloured top edges; one compartment holds a huge purple
yarn ball, another a yellow tape measure spinning like a clock hand on a spool, a pin hanging from a satin ribbon
above, a green sponge at the bottom of the last one; beyond the box, sewing buttons floating in the air and a
staircase of silver thimbles up to a shining golden thimble. The open lid with a quilted pink lining lies beside it.
Tiny Spool walking along the top of a wall. ${SPOOL} ${STILE}`,
  },
  'livello-5': {
    ratio: '4:3',
    prompt: `Level preview illustration "the dress form": a tall tailor's dress form (mannequin) with a cream linen
torso, a red seam line, a narrow neck topped by a round wooden knob, standing on a wooden pole with a tripod base,
seen from a low angle as a giant tower to climb. A yellow tape measure wraps around the torso in a spiral like a
ramp, straight pins stick out of the shoulders, small wooden bobbins of thread are pinned to the form and pull up a
thread like a winch. A golden thimble shines on top of the knob. Tiny Spool hanging from a thread halfway up,
being reeled up toward a bobbin. ${SPOOL} ${STILE}`,
  },
  'livello-6': {
    ratio: '4:3',
    prompt: `Level preview illustration "the golden thimble", the final level: a long path across the tailor's table
made of a little of everything — thread spools as steps, a yellow tape measure turning like a clock hand, a green
sponge, pins, a strip of fabric sliding sideways, floating sewing buttons, a bobbin — leading to a tall tower with a
big shining golden thimble resting on a small red velvet cushion at the top. Two or three cute pale grey-brown
clothes moths with soft fuzzy wings flutter around the tower. Tiny Spool in the foreground looking up at the
thimble. ${SPOOL} ${STILE}`,
  },
  vittoria: {
    ratio: '1:1',
    prompt: `${SPOOL} Victory illustration: Spool cheering with both arms up next to a shining golden thimble that
is bigger than Spool, sparkles and confetti made of tiny colorful buttons and thread snippets, centered composition
on a soft warm cream background that fades to plain cream at the edges (it will be shown inside a round frame).
${STILE}`,
  },
  fine: {
    ratio: '1:1',
    prompt: `${SPOOL} Ending illustration for the very end of the game: Spool standing on a small red velvet
cushion on top of a tall tower of thread spools, holding a shining golden thimble high above its head with both arms
like a trophy, eyes closed with joy. Warm golden light pours from the thimble, tiny buttons and thread snippets fall
like confetti, and far below the whole giant tailor's table is softly blurred in warm sunset light. Centered
composition, the edges fade softly to warm cream (it will be shown inside a round frame). ${STILE}`,
  },
};

function reference(path, mime) {
  return { inlineData: { mimeType: mime, data: readFileSync(join(root, path)).toString('base64') } };
}

async function generate(key, model, name, spec) {
  const body = {
    contents: [
      {
        parts: [
          { text: spec.prompt.replace(/\s+/g, ' ') },
          reference('docs/concept-v1.png', 'image/png'),
          reference('blender/renders/props.png', 'image/png'),
        ],
      },
    ],
    generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: spec.ratio } },
  };
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status} ${(await res.text()).slice(0, 400)}`);
  const json = await res.json();
  const part = json.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
  if (!part) throw new Error(`${name}: nessuna immagine nella risposta ${JSON.stringify(json).slice(0, 400)}`);
  const raw = join(rawDir, `${name}.png`);
  writeFileSync(raw, Buffer.from(part.inlineData.data, 'base64'));
  const bytes = await toWeb(raw, join(outDir, `${name}.webp`), name);
  console.log(`✓ ${name} → src/img/${name}.webp (${Math.round(bytes / 1024)} kB)`);
}

const key = readKey();
if (!key) {
  console.error('Manca GEMINI_API_KEY (ambiente, .env.local o ~/.claude/.env).');
  process.exit(1);
}
const model = process.env.GEMINI_IMAGE_MODEL ?? 'gemini-3-pro-image-preview';
const asked = process.argv.slice(2);
for (const name of asked) if (!(name in IMMAGINI)) throw new Error(`Immagine sconosciuta: ${name}`);
mkdirSync(rawDir, { recursive: true });
mkdirSync(outDir, { recursive: true });

const todo = Object.entries(IMMAGINI).filter(([name]) =>
  asked.length ? asked.includes(name) : !existsSync(join(outDir, `${name}.webp`)),
);
if (!todo.length) console.log('Tutte le immagini ci sono già. Per rigenerarne una: npm run immagini -- <nome>');
const results = await Promise.allSettled(todo.map(([name, spec]) => generate(key, model, name, spec)));
let failed = 0;
for (const r of results) if (r.status === 'rejected') (failed++, console.error(`✗ ${r.reason.message}`));
process.exit(failed ? 1 : 0);
