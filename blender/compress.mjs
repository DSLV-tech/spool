/**
 * Comprime public/models/props.glb con meshopt (EXT_meshopt_compression + KHR_mesh_quantization).
 * Gira in coda a `npm run models`, dopo l'esportazione da Blender. Uso: node blender/compress.mjs
 *
 * La quantizzazione mette scala e offset di dequantizzazione sulla trasformazione dei nodi: per questo
 * `Props.get()` incarta il nodo in un gruppo invece di azzerarne la trasformazione.
 * Le UV: gltf-transform quantizza solo quelle dentro [0,1] (a 12 bit, senza bisogno di correzioni nelle
 * texture) e lascia in float le altre. Conta, perché le texture le assegna il gioco: una correzione salvata
 * nelle texture del GLB andrebbe persa e il legno uscirebbe stirato.
 *
 * Alla fine confronta originale e compresso: stesso ingombro e stesso intervallo di UV per ogni oggetto,
 * entro la precisione della quantizzazione. Se no, esce con errore e non scrive niente.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'models', 'props.glb');

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

const source = await io.read(FILE);
if (source.getRoot().listExtensionsUsed().some((e) => e.extensionName === 'EXT_meshopt_compression')) {
  console.log('props.glb è già compresso: niente da fare.');
  process.exit(0);
}
const before = summary(source);
const sizeBefore = fs.statSync(FILE).size;

const doc = await io.read(FILE);
await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
const bytes = await io.writeBinary(doc);
const after = summary(await io.readBinary(bytes));

// Precisione di riferimento: la posizione è quantizzata a 14 bit sull'ingombro dell'oggetto.
let worst = 0;
for (const [name, a] of before) {
  const b = after.get(name);
  if (!b) fail(`manca "${name}" nel file compresso`);
  const size = Math.max(...a.max.map((v, i) => v - a.min[i]));
  for (let i = 0; i < 3; i++) {
    const err = Math.max(Math.abs(a.min[i] - b.min[i]), Math.abs(a.max[i] - b.max[i])) / size;
    worst = Math.max(worst, err);
    if (err > 1e-3) fail(`"${name}": ingombro cambiato (${a.min}…${a.max} → ${b.min}…${b.max})`);
  }
  if (a.uv.some((v, i) => Math.abs(v - b.uv[i]) > 1e-3)) fail(`"${name}": UV cambiate (${a.uv} → ${b.uv})`);
}

fs.writeFileSync(FILE, bytes);
const kb = (n) => `${(n / 1024).toFixed(0)} kB`;
console.log(`props.glb: ${kb(fs.statSync(FILE).size)} (prima ${kb(sizeBefore)}); scarto massimo d'ingombro ${(worst * 100).toFixed(3)}%`);

/** Per ogni nodo con mesh: ingombro in coordinate del nodo (trasformazione inclusa) e intervallo delle UV. */
function summary(document) {
  const out = new Map();
  for (const node of document.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const m = node.getMatrix();
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    const uvMin = [Infinity, Infinity];
    const uvMax = [-Infinity, -Infinity];
    const p = [0, 0, 0];
    const t = [0, 0];
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute('POSITION');
      for (let i = 0; i < pos.getCount(); i++) {
        pos.getElement(i, p);
        for (let k = 0; k < 3; k++) {
          const v = m[k] * p[0] + m[4 + k] * p[1] + m[8 + k] * p[2] + m[12 + k];
          min[k] = Math.min(min[k], v);
          max[k] = Math.max(max[k], v);
        }
      }
      const uv = prim.getAttribute('TEXCOORD_0');
      for (let i = 0; uv && i < uv.getCount(); i++) {
        uv.getElement(i, t);
        for (let k = 0; k < 2; k++) {
          uvMin[k] = Math.min(uvMin[k], t[k]);
          uvMax[k] = Math.max(uvMax[k], t[k]);
        }
      }
    }
    out.set(node.getName(), { min, max, uv: [...uvMin, ...uvMax] });
  }
  return out;
}

function fail(message) {
  console.error(`Compressione annullata: ${message}`);
  process.exit(1);
}
