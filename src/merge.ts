import * as THREE from 'three';

/**
 * Unisce gli oggetti fermi della scena che si disegnano nello stesso modo: una chiamata di disegno per
 * gruppo invece di una per oggetto. Con 300–400 chiamate per frame il tempo andava quasi tutto in three.js
 * che prepara gli oggetti uno a uno (su un processore da telefono: 19 fps anche a risoluzione minima).
 *
 * - Restano fuori gli oggetti in `keep` (e tutto ciò che contengono), i materiali in `keepMaterials` e le
 *   texture in `keepTextures`: è ciò che il gioco muove, ricolora o fa scorrere dopo la costruzione.
 * - Si uniscono solo `Mesh` semplici con un solo materiale standard o base, opaco, senza altre texture oltre
 *   a `map`. Due materiali sono "uguali" se lo sono tutti i parametri che contano; la ripetizione e lo
 *   scostamento della texture finiscono nelle UV, così cloni che differiscono solo in quello si uniscono.
 * - La trasformazione di ogni oggetto finisce nei vertici: il gruppo unito sta all'origine.
 */
export function mergeStatic(
  scene: THREE.Scene,
  keep: Set<THREE.Object3D>,
  keepMaterials: Set<THREE.Material>,
  keepTextures: Set<THREE.Texture>,
): { before: number; after: number } {
  scene.updateMatrixWorld(true);
  const groups = new Map<string, THREE.Mesh[]>();
  let before = 0;

  const visit = (o: THREE.Object3D): void => {
    if (keep.has(o)) return;
    if ((o as THREE.Mesh).isMesh && o.type === 'Mesh' && o.visible) {
      before++;
      const key = mergeKey(o as THREE.Mesh, keepMaterials, keepTextures);
      if (key !== null) {
        const list = groups.get(key);
        if (list) list.push(o as THREE.Mesh);
        else groups.set(key, [o as THREE.Mesh]);
      }
    }
    for (const c of o.children) visit(c);
  };
  visit(scene);

  let merged = 0;
  for (const meshes of groups.values()) {
    if (meshes.length < 2) continue;
    const first = meshes[0]!;
    const material = (first.material as THREE.MeshStandardMaterial).clone();
    if (material.map) {
      // La trasformazione della texture è già nelle UV.
      material.map = material.map.clone();
      material.map.offset.set(0, 0);
      material.map.repeat.set(1, 1);
      material.map.rotation = 0;
      material.map.center.set(0, 0);
    }
    const mesh = new THREE.Mesh(bake(meshes, !!material.map), material);
    mesh.name = `uniti: ${first.name || first.parent?.name || material.name}`;
    mesh.castShadow = first.castShadow;
    mesh.receiveShadow = first.receiveShadow;
    mesh.matrixAutoUpdate = false;
    for (const m of meshes) {
      m.removeFromParent();
      merged++;
    }
    scene.add(mesh);
  }
  pruneEmpty(scene, keep);
  return { before, after: before - merged + countMerged(scene) };
}

function countMerged(scene: THREE.Scene): number {
  return scene.children.filter((c) => c.name.startsWith('uniti: ')).length;
}

/** Toglie i gruppi rimasti vuoti, che costerebbero comunque un giro di trasformazioni a ogni frame. */
function pruneEmpty(o: THREE.Object3D, keep: Set<THREE.Object3D>): void {
  for (const c of [...o.children]) {
    pruneEmpty(c, keep);
    if (c.children.length === 0 && (c.type === 'Group' || c.type === 'Object3D') && !keep.has(c)) c.removeFromParent();
  }
}

const OTHER_MAPS = [
  'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'alphaMap',
  'lightMap', 'bumpMap', 'envMap', 'displacementMap', 'specularMap',
] as const;

/** Chiave di unione: uguale per due oggetti che si possono disegnare insieme, null se non si unisce. */
function mergeKey(mesh: THREE.Mesh, keepMaterials: Set<THREE.Material>, keepTextures: Set<THREE.Texture>): string | null {
  const m = mesh.material;
  if (Array.isArray(m) || keepMaterials.has(m)) return null;
  if (!(m instanceof THREE.MeshStandardMaterial) && !(m instanceof THREE.MeshBasicMaterial)) return null;
  if (m.type !== 'MeshStandardMaterial' && m.type !== 'MeshBasicMaterial') return null;
  if (m.transparent || m.vertexColors || m.alphaTest > 0 || m.clippingPlanes) return null;
  if (mesh.geometry.morphAttributes.position || !mesh.geometry.attributes.position) return null;
  if (mesh.geometry.drawRange.start !== 0 || mesh.geometry.drawRange.count !== Infinity) return null;
  const record = m as unknown as Record<string, unknown>;
  if (OTHER_MAPS.some((k) => record[k])) return null;
  const map = m.map;
  if (map && (keepTextures.has(map) || !mesh.geometry.attributes.uv)) return null;
  if (map && (map.wrapS !== THREE.RepeatWrapping || map.wrapT !== THREE.RepeatWrapping)) {
    // Senza ripetizione la trasformazione della texture non si può spostare nelle UV.
    if (!map.offset.equals(new THREE.Vector2()) || !map.repeat.equals(new THREE.Vector2(1, 1)) || map.rotation !== 0) return null;
  }
  const parts: unknown[] = [
    m.type, m.color.getHex(), m.side, m.fog, m.toneMapped, m.depthWrite, m.depthTest, m.colorWrite,
    m.blending, m.polygonOffset, m.polygonOffsetFactor, m.polygonOffsetUnits, m.wireframe,
    mesh.castShadow, mesh.receiveShadow, mesh.renderOrder,
    map ? [map.source.uuid, map.wrapS, map.wrapT, map.colorSpace, map.anisotropy, map.magFilter, map.minFilter, map.flipY, map.generateMipmaps] : null,
  ];
  if (m instanceof THREE.MeshStandardMaterial) {
    parts.push(m.roughness, m.metalness, m.emissive.getHex(), m.emissiveIntensity, m.envMapIntensity, m.flatShading);
  }
  return JSON.stringify(parts);
}

/** Una geometria sola con i vertici di tutti gli oggetti, già nelle coordinate del mondo. */
function bake(meshes: THREE.Mesh[], withUv: boolean): THREE.BufferGeometry {
  let vertices = 0;
  let indices = 0;
  for (const m of meshes) {
    const g = m.geometry;
    vertices += g.attributes.position!.count;
    indices += g.index ? g.index.count : g.attributes.position!.count;
  }
  const position = new Float32Array(vertices * 3);
  const normal = new Float32Array(vertices * 3);
  const uv = withUv ? new Float32Array(vertices * 2) : null;
  const index = vertices > 65535 ? new Uint32Array(indices) : new Uint16Array(indices);

  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  const t = new THREE.Vector2();
  const normalMatrix = new THREE.Matrix3();
  let v0 = 0;
  let i0 = 0;
  for (const m of meshes) {
    let g = m.geometry;
    if (!g.attributes.normal) {
      g = g.clone();
      g.computeVertexNormals();
    }
    const pos = g.attributes.position!;
    const nor = g.attributes.normal!;
    const tex = g.attributes.uv;
    normalMatrix.getNormalMatrix(m.matrixWorld);
    const map = withUv ? (m.material as THREE.MeshStandardMaterial).map! : null;
    if (map) map.updateMatrix();
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
      p.toArray(position, (v0 + i) * 3);
      n.fromBufferAttribute(nor, i).applyMatrix3(normalMatrix).normalize();
      n.toArray(normal, (v0 + i) * 3);
      if (uv && tex && map) {
        t.set(tex.getX(i), tex.getY(i)).applyMatrix3(map.matrix);
        t.toArray(uv, (v0 + i) * 2);
      }
    }
    // Una scala negativa rovescia le facce: si inverte l'ordine dei vertici per non vederle da dietro.
    const flip = m.matrixWorld.determinant() < 0;
    const count = g.index ? g.index.count : pos.count;
    for (let k = 0; k < count; k += 3) {
      const a = g.index ? g.index.getX(k) : k;
      const b = g.index ? g.index.getX(k + 1) : k + 1;
      const c = g.index ? g.index.getX(k + 2) : k + 2;
      index[i0 + k] = v0 + a;
      index[i0 + k + 1] = v0 + (flip ? c : b);
      index[i0 + k + 2] = v0 + (flip ? b : c);
    }
    v0 += pos.count;
    i0 += count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(position, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  if (uv) out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.setIndex(new THREE.BufferAttribute(index, 1));
  out.computeBoundingSphere();
  out.computeBoundingBox();
  return out;
}
