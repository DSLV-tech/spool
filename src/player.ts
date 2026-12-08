import * as THREE from 'three';
import { restyle, type Props } from './props';
import { threadTexture } from './textures';

export const PLAYER_HALF_HEIGHT = 0.35;
export const PLAYER_RADIUS = 0.4;
/** Metà dell'altezza totale della capsula: dal centro ai piedi. */
export const PLAYER_FOOT = PLAYER_HALF_HEIGHT + PLAYER_RADIUS;

export interface PlayerModel {
  root: THREE.Group;
  body: THREE.Group;
  legs: [THREE.Group, THREE.Group];
}

/** Spool, modellato in Blender: corpo con occhi e due gambe a bottone. Guarda verso +z. */
export function buildSpool(props: Props): PlayerModel {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const shape = props.get('rocchetto_corpo');
  restyle(shape, 'filo', (m) => {
    m.map = threadTexture('#c8372d');
    m.color.set('#ffffff');
  });
  body.add(shape);

  const legs: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(side * 0.18, -0.45, 0);
    leg.add(props.get('rocchetto_gamba'));
    root.add(leg);
    legs.push(leg);
  }
  return { root, body, legs: [legs[0]!, legs[1]!] };
}

/** Passo, rimbalzo e schiacciamento: tutto dalla velocità, niente animazioni registrate. */
export function animateSpool(m: PlayerModel, t: number, speed: number, vy: number, grounded: boolean, squash: number): void {
  const walk = grounded ? Math.min(speed / 6, 1.4) : 0;
  const phase = t * 14;
  m.legs[0].position.z = Math.sin(phase) * 0.15 * walk;
  m.legs[1].position.z = -Math.sin(phase) * 0.15 * walk;
  m.legs[0].position.y = -0.45 + Math.max(0, Math.cos(phase)) * 0.08 * walk;
  m.legs[1].position.y = -0.45 + Math.max(0, -Math.cos(phase)) * 0.08 * walk;
  const stretch = grounded ? 1 - squash : THREE.MathUtils.clamp(1 + vy * 0.012, 0.85, 1.15);
  m.body.scale.set(1 / Math.sqrt(stretch), stretch, 1 / Math.sqrt(stretch));
  m.body.position.y = grounded ? Math.abs(Math.sin(phase)) * 0.05 * walk : 0;
}

/** Il fantasma del giro migliore: uno Spool trasparente e un po' azzurro, senza ombra. */
export function buildGhost(props: Props): PlayerModel {
  const ghost = buildSpool(props);
  ghost.root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.castShadow = o.receiveShadow = false;
    const material = (o.material as THREE.MeshStandardMaterial).clone();
    material.transparent = true;
    material.opacity = 0.35;
    material.depthWrite = false;
    material.emissive = new THREE.Color('#6fa8ff');
    material.emissiveIntensity = 0.5;
    o.material = material;
  });
  ghost.root.visible = false;
  return ghost;
}

/** Ridipinge il filo avvolto su Spool (la texture è in cache per colore). */
export function setSpoolColor(m: PlayerModel, color: string): void {
  m.body.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const mat = o.material as THREE.MeshStandardMaterial;
    if (mat.name !== 'filo') return;
    mat.map = threadTexture(color);
    mat.needsUpdate = true;
  });
}
