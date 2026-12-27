import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { fabricTexture, thimbleTexture, woodTexture } from './textures';

/** Nomi degli oggetti in public/models/props.glb (vedi blender/build_props.py). */
export type PropName =
  | 'rocchetto_corpo'
  | 'rocchetto_gamba'
  | 'flangia'
  | 'anima'
  | 'bottone'
  | 'spillo'
  | 'ditale'
  | 'puntaspilli'
  | 'lama'
  | 'impugnatura'
  | 'macchina'
  | 'ago'
  | 'piedino'
  | 'ferro'
  | 'molletta'
  | 'gomitolo'
  | 'manichino'
  | 'tarma'
  | 'tarma_ala';

const NAMES: PropName[] = [
  'rocchetto_corpo',
  'rocchetto_gamba',
  'flangia',
  'anima',
  'bottone',
  'spillo',
  'ditale',
  'puntaspilli',
  'lama',
  'impugnatura',
  'macchina',
  'ago',
  'piedino',
  'ferro',
  'molletta',
  'gomitolo',
  'manichino',
  'tarma',
  'tarma_ala',
];

const isStandard = (m: THREE.Material): m is THREE.MeshStandardMaterial => m instanceof THREE.MeshStandardMaterial;

/**
 * Gli oggetti modellati in Blender. Ogni `get` restituisce una copia nuova, con la geometria condivisa.
 * I materiali con un nome noto ricevono qui le texture disegnate dal gioco.
 */
export class Props {
  /** Le geometrie dei modelli, condivise da tutte le copie e da tutti i livelli: non vanno mai liberate. */
  readonly geometries: ReadonlySet<THREE.BufferGeometry>;

  private constructor(private readonly nodes: Map<PropName, THREE.Object3D>) {
    const geometries = new Set<THREE.BufferGeometry>();
    for (const node of nodes.values()) {
      node.traverse((o) => {
        if (o instanceof THREE.Mesh) geometries.add(o.geometry);
      });
    }
    this.geometries = geometries;
  }

  static async load(url: string): Promise<Props> {
    // Il GLB è compresso con meshopt (blender/compress.mjs).
    const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
    const wood = woodTexture();
    gltf.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const mat = o.material as THREE.Material;
      if (!isStandard(mat)) return;
      if (mat.name === 'legno') mat.map = wood;
      if (mat.name === 'ditale') mat.map = thimbleTexture();
      if (mat.name === 'tessuto') {
        mat.map = fabricTexture('#ffffff').clone();
        mat.map.repeat.set(10, 5);
        mat.map.needsUpdate = true;
      }
      mat.needsUpdate = true;
    });
    const nodes = new Map<PropName, THREE.Object3D>();
    for (const name of NAMES) {
      const node = gltf.scene.getObjectByName(name);
      if (!node) throw new Error(`Manca "${name}" in ${url}: rilancia blender/build_props.py`);
      nodes.set(name, node);
    }
    return new Props(nodes);
  }

  /**
   * Una copia dell'oggetto dentro un gruppo neutro: chi la usa sposta, ruota e scala il gruppo.
   * Il nodo dentro tiene la sua trasformazione, che con la quantizzazione di meshopt contiene la scala e
   * l'offset per riportare la geometria alla taglia vera: azzerarla rimpicciolirebbe tutto.
   */
  get(name: PropName): THREE.Object3D {
    const node = this.nodes.get(name)!.clone(true);
    const copy = new THREE.Group();
    copy.name = name;
    copy.add(node);
    copy.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    return copy;
  }
}

/**
 * Sostituisce in `obj` il materiale chiamato `name` con una copia modificata da `edit`.
 * Ritorna la copia, così il chiamante può cambiarla ancora (per esempio il colore di un ditale acceso).
 */
export function restyle(
  obj: THREE.Object3D,
  name: string,
  edit: (m: THREE.MeshStandardMaterial) => void,
): THREE.MeshStandardMaterial {
  let made: THREE.MeshStandardMaterial | null = null;
  obj.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const mat = o.material as THREE.Material;
    if (mat.name !== name || !isStandard(mat)) return;
    if (!made) {
      made = mat.clone();
      edit(made);
    }
    o.material = made;
  });
  if (!made) throw new Error(`Materiale "${name}" assente`);
  return made;
}
