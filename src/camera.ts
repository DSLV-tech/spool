import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d';

type Rapier = typeof RAPIER;

/**
 * Camera in terza persona che orbita attorno a Spool. Un raggio dalla testa verso la camera
 * la avvicina quando c'è qualcosa in mezzo, così non entra mai nei rocchetti.
 */
export class FollowCamera {
  yaw = 0;
  pitch = 0.38;
  private distance = 8.5;
  private current = 8.5;
  private readonly focus = new THREE.Vector3();
  /** Dove guarda la camera: la testa di Spool, spostata verso un punto d'interesse se c'è. */
  private readonly aim = new THREE.Vector3();

  constructor(
    readonly camera: THREE.PerspectiveCamera,
    private readonly R: Rapier,
  ) {}

  snap(target: THREE.Vector3): void {
    this.focus.copy(target);
    this.aim.copy(target);
  }

  update(
    target: THREE.Vector3,
    look: { x: number; y: number },
    dt: number,
    world: RAPIER.World,
    exclude: RAPIER.Collider,
    interest: THREE.Vector3 | null = null,
  ): void {
    this.yaw -= look.x;
    this.pitch = THREE.MathUtils.clamp(this.pitch + look.y, -0.15, 1.2);
    this.focus.lerp(target, 1 - Math.exp(-dt * 10));

    const head = this.focus.clone().add(new THREE.Vector3(0, 0.9, 0));
    const dir = new THREE.Vector3(
      Math.sin(this.yaw) * Math.cos(this.pitch),
      Math.sin(this.pitch),
      Math.cos(this.yaw) * Math.cos(this.pitch),
    );
    let want = this.distance;
    const hit = world.castRay(new this.R.Ray(head, dir), this.distance, true, undefined, undefined, exclude);
    if (hit) want = Math.max(1.2, hit.timeOfImpact - 0.4);
    // Avvicina subito se c'è un ostacolo, allontana con calma quando si libera.
    this.current = want < this.current ? want : THREE.MathUtils.lerp(this.current, want, 1 - Math.exp(-dt * 3));
    this.camera.position.copy(head).addScaledVector(dir, this.current);
    const aimAt = interest ? head.clone().lerp(interest, 0.3) : head;
    this.aim.lerp(aimAt, 1 - Math.exp(-dt * 4));
    this.camera.lookAt(this.aim);
  }

  /** Direzione "avanti" e "destra" sul piano, secondo dove guarda la camera. */
  basis(): { forward: THREE.Vector3; right: THREE.Vector3 } {
    return {
      forward: new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)),
      right: new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw)),
    };
  }
}
