import * as THREE from 'three';

/**
 * Quota del terreno sotto `p`, cercata fino a `depth` metri più in basso; null se non c'è niente.
 * Il gioco la risponde con un raggio nel mondo fisico.
 */
export type GroundProbe = (p: THREE.Vector3, depth: number) => number | null;

interface TrailPoint {
  p: THREE.Vector3;
  /** Velocità di caduta: il filo srotolato in aria non resta sospeso, cade finché tocca qualcosa. */
  fall: number;
}

const GRAVITY = 30;
const MAX_FALL = 25;

/** La scia di filo che Spool si lascia dietro: un nastro sottile che si posa dove passa. */
export class ThreadTrail {
  readonly mesh: THREE.Mesh;
  private points: TrailPoint[] = [];
  private readonly positions: Float32Array;
  private readonly geometry = new THREE.BufferGeometry();

  constructor(private readonly max = 80, private readonly spacing = 0.3, private readonly width = 0.07) {
    this.positions = new Float32Array(max * 2 * 3);
    const index: number[] = [];
    for (let i = 0; i < max - 1; i++) {
      const a = i * 2;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    this.geometry.setIndex(index);
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setDrawRange(0, 0);
    const mat = new THREE.MeshStandardMaterial({ color: '#c8372d', roughness: 0.9, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(this.geometry, mat);
    this.mesh.frustumCulled = false;
  }

  setColor(color: THREE.ColorRepresentation): void {
    (this.mesh.material as THREE.MeshStandardMaterial).color.set(color);
  }

  reset(): void {
    this.points = [];
    this.geometry.setDrawRange(0, 0);
  }

  /**
   * `foot` è dove il filo esce da Spool; `floor` la quota del tavolo, sotto cui il filo non scende.
   * I punti già lasciati cadono finché `probe` trova qualcosa sotto; se ciò su cui erano posati se ne va
   * (il ferro, un bottone che si muove), ricominciano a cadere.
   */
  update(foot: THREE.Vector3, dt: number, probe: GroundProbe, floor: number): void {
    const last = this.points[this.points.length - 1]?.p;
    if (!last || last.distanceTo(foot) >= this.spacing) {
      // Un salto lungo (rispawn) spezza la scia invece di tendere un filo attraverso il livello.
      if (last && last.distanceTo(foot) > 4) this.points = [];
      this.points.push({ p: foot.clone(), fall: 0 });
      if (this.points.length > this.max) this.points.shift();
    }
    // L'ultimo punto segue Spool; gli altri si posano.
    for (let i = 0; i < this.points.length - 1; i++) {
      const pt = this.points[i]!;
      const drop = pt.fall * dt;
      const ground = probe(pt.p, drop + 0.08);
      if (ground !== null) {
        pt.p.y = ground;
        pt.fall = 0;
      } else if (pt.p.y - drop <= floor) {
        pt.p.y = floor;
        pt.fall = 0;
      } else {
        pt.p.y -= drop;
        pt.fall = Math.min(MAX_FALL, pt.fall + GRAVITY * dt);
      }
    }
    const pts = this.points.map((pt) => pt.p);
    this.points[this.points.length - 1]!.p.copy(foot);
    if (pts.length < 2) return;
    const side = new THREE.Vector3();
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i]!;
      const q = pts[Math.min(i + 1, pts.length - 1)]!;
      const r = pts[Math.max(i - 1, 0)]!;
      side.set(-(q.z - r.z), 0, q.x - r.x);
      if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
      side.normalize().multiplyScalar(this.width * Math.min(1, (i + 1) / 8));
      this.positions.set([p.x + side.x, p.y + 0.02, p.z + side.z, p.x - side.x, p.y + 0.02, p.z - side.z], i * 6);
    }
    this.geometry.attributes.position!.needsUpdate = true;
    this.geometry.setDrawRange(0, (pts.length - 1) * 6);
    this.geometry.computeVertexNormals();
  }
}
