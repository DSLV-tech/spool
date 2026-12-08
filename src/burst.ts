import * as THREE from 'three';
import { glowTexture } from './textures';

const COUNT = 192;
const GRAVITY = 14;

/**
 * Scintille e sbuffi: quando si raccoglie un bottone, si atterra da in alto, si rimbalza o ci si scotta.
 * Un'unica nuvola di punti per tutto (una sola chiamata di disegno); le particelle si riciclano a giro.
 */
export class Bursts {
  readonly points: THREE.Points;
  private readonly vel = new Float32Array(COUNT * 3);
  private readonly life = new Float32Array(COUNT);
  private readonly span = new Float32Array(COUNT);
  private readonly fall = new Float32Array(COUNT);
  /** Colore pieno di ogni particella: quello disegnato sbiadisce verso il nero (con la fusione additiva sparisce). */
  private readonly tint = new Float32Array(COUNT * 3);
  private next = 0;

  constructor() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(COUNT * 3), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(COUNT * 3), 3));
    this.points = new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        map: glowTexture(),
        size: 0.35,
        vertexColors: true,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.points.frustumCulled = false;
  }

  /**
   * `count` particelle da `at`, a velocità fino a `speed`, verso l'alto di `lift`; `gravity` da 0 (sbuffo
   * che resta sospeso) a 1 (scintille che ricadono).
   */
  emit(at: THREE.Vector3, count: number, color: THREE.ColorRepresentation, speed: number, lift = 0, gravity = 1, life = 0.7): void {
    const pos = this.points.geometry.getAttribute('position') as THREE.BufferAttribute;
    const col = this.points.geometry.getAttribute('color') as THREE.BufferAttribute;
    const c = new THREE.Color(color);
    for (let n = 0; n < count; n++) {
      const i = this.next;
      this.next = (this.next + 1) % COUNT;
      const a = Math.random() * Math.PI * 2;
      const up = Math.random() * 2 - 1;
      const s = speed * (0.4 + Math.random() * 0.6);
      const flat = Math.sqrt(1 - up * up);
      this.vel.set([Math.cos(a) * flat * s, up * s * 0.6 + lift, Math.sin(a) * flat * s], i * 3);
      pos.setXYZ(i, at.x, at.y, at.z);
      col.setXYZ(i, c.r, c.g, c.b);
      this.tint.set([c.r, c.g, c.b], i * 3);
      this.span[i] = this.life[i] = life * (0.6 + Math.random() * 0.4);
      this.fall[i] = gravity;
    }
    pos.needsUpdate = col.needsUpdate = true;
  }

  update(dt: number): void {
    const pos = this.points.geometry.getAttribute('position') as THREE.BufferAttribute;
    const col = this.points.geometry.getAttribute('color') as THREE.BufferAttribute;
    const p = pos.array as Float32Array;
    const c = col.array as Float32Array;
    let alive = false;
    for (let i = 0; i < COUNT; i++) {
      if (this.life[i]! <= 0) continue;
      alive = true;
      this.life[i]! -= dt;
      const k = i * 3;
      this.vel[k + 1]! -= GRAVITY * this.fall[i]! * dt;
      // Un po' d'attrito: si aprono di scatto e rallentano.
      const drag = Math.exp(-dt * 2.5);
      for (let j = 0; j < 3; j++) {
        this.vel[k + j]! *= drag;
        p[k + j]! += this.vel[k + j]! * dt;
      }
      // Piena per la prima metà della vita, poi sbiadisce; morta resta nera, cioè invisibile.
      const fade = Math.max(0, Math.min(1, (this.life[i]! / this.span[i]!) * 2));
      for (let j = 0; j < 3; j++) c[k + j] = this.tint[k + j]! * fade;
    }
    if (alive) pos.needsUpdate = col.needsUpdate = true;
  }

  clear(): void {
    this.life.fill(0);
    const col = this.points.geometry.getAttribute('color') as THREE.BufferAttribute;
    (col.array as Float32Array).fill(0);
    col.needsUpdate = true;
  }
}
