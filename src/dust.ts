import * as THREE from 'three';
import { glowTexture } from './textures';

const COUNT = 260;
/** Lato del cubo di aria attorno a Spool in cui fluttuano i granelli. */
const SIZE = 22;

/**
 * Pulviscolo nella luce del pomeriggio: granelli caldi che salgono e ondeggiano piano.
 * Il cubo segue Spool e i granelli che ne escono rientrano dal lato opposto, così sono sempre attorno.
 */
export class Dust {
  readonly points: THREE.Points;
  private readonly base: Float32Array;
  private readonly phase: Float32Array;
  private time = 0;

  constructor() {
    this.base = new Float32Array(COUNT * 3);
    this.phase = new Float32Array(COUNT);
    for (let i = 0; i < COUNT; i++) {
      this.base[i * 3] = Math.random() * SIZE;
      this.base[i * 3 + 1] = Math.random() * SIZE;
      this.base[i * 3 + 2] = Math.random() * SIZE;
      this.phase[i] = Math.random() * Math.PI * 2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(COUNT * 3), 3));
    this.points = new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        map: glowTexture(),
        color: '#ffc98a',
        size: 0.22,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.points.frustumCulled = false;
  }

  update(center: THREE.Vector3, dt: number): void {
    this.time += dt;
    const t = this.time;
    const pos = this.points.geometry.getAttribute('position') as THREE.BufferAttribute;
    const out = pos.array as Float32Array;
    const half = SIZE / 2;
    for (let i = 0; i < COUNT; i++) {
      const ph = this.phase[i]!;
      // Deriva lenta (sale e va verso la camera) più un ondeggiare diverso per ogni granello.
      const x = this.base[i * 3]! + Math.sin(t * 0.3 + ph) * 0.6;
      const y = this.base[i * 3 + 1]! + t * 0.12 + Math.sin(t * 0.5 + ph * 2) * 0.3;
      const z = this.base[i * 3 + 2]! + t * 0.08 + Math.cos(t * 0.25 + ph) * 0.6;
      out[i * 3] = center.x - half + wrap(x - center.x, SIZE);
      out[i * 3 + 1] = center.y - half + wrap(y - center.y, SIZE);
      out[i * 3 + 2] = center.z - half + wrap(z - center.z, SIZE);
    }
    pos.needsUpdate = true;
  }
}

function wrap(v: number, size: number): number {
  return ((v % size) + size) % size;
}
