import * as THREE from 'three';

interface Pose {
  p: THREE.Vector3;
  q: THREE.Quaternion;
  r: THREE.Euler;
  s: THREE.Vector3;
}

/**
 * Interpolazione fra i passi di fisica. La simulazione va a 60 Hz, lo schermo spesso più in fretta (120 Hz) o a
 * un ritmo che non divide 60 (75, 144): disegnati dove li ha lasciati l'ultimo passo, gli oggetti si muoverebbero
 * a scatti. Qui si tiene la posa di ogni oggetto prima dell'ultimo passo e, al momento di disegnare, lo si mette a
 * metà strada fra le due pose secondo il tempo rimasto nell'accumulatore. Dopo il disegno torna la posa vera, così
 * la simulazione non vede mai quella interpolata.
 */
export class Motion {
  private readonly prev: Pose[];
  private readonly cur: Pose[];
  /** False finché la posa di prima non vale (subito dopo una partenza i pezzi saltano alla posa iniziale). */
  private valid = false;
  private skip = true;
  private blended = false;

  constructor(private readonly objects: THREE.Object3D[]) {
    const pose = () => objects.map(() => ({ p: new THREE.Vector3(), q: new THREE.Quaternion(), r: new THREE.Euler(), s: new THREE.Vector3() }));
    this.prev = pose();
    this.cur = pose();
  }

  /** Da chiamare all'inizio di ogni passo di fisica: la posa attuale diventa quella di prima. */
  save(): void {
    this.objects.forEach((o, i) => {
      const k = this.prev[i]!;
      k.p.copy(o.position);
      k.q.copy(o.quaternion);
      k.s.copy(o.scale);
    });
    this.valid = !this.skip;
    this.skip = false;
  }

  /** I pezzi saltano (partenza del livello): al prossimo passo niente interpolazione. */
  reset(): void {
    this.skip = true;
    this.valid = false;
  }

  /** Mette gli oggetti fra la posa di prima (0) e quella attuale (1). */
  blend(alpha: number): void {
    if (!this.valid || alpha >= 1) return;
    this.objects.forEach((o, i) => {
      const a = this.prev[i]!;
      const b = this.cur[i]!;
      b.p.copy(o.position);
      b.q.copy(o.quaternion);
      b.r.copy(o.rotation);
      b.s.copy(o.scale);
      o.position.lerpVectors(a.p, b.p, alpha);
      o.quaternion.slerpQuaternions(a.q, b.q, alpha);
      o.scale.lerpVectors(a.s, b.s, alpha);
    });
    this.blended = true;
  }

  /**
   * Rimette la posa vera dopo il disegno. Si rimette l'Euler com'era, non la quaternion: da una quaternion three.js
   * ricava un Euler equivalente ma diverso (`y` dentro ±π/2, `x` e `z` a π), e chi poi scrive solo `rotation.y`
   * (metro girevole, tarme) lo combinerebbe con quegli x e z, disegnando l'oggetto specchiato a frame alterni.
   */
  restore(): void {
    if (!this.blended) return;
    this.objects.forEach((o, i) => {
      const b = this.cur[i]!;
      o.position.copy(b.p);
      o.rotation.copy(b.r);
      o.scale.copy(b.s);
    });
    this.blended = false;
  }
}
