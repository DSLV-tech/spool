import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d';
import { AUTO_CAMERA, autoYaw, wrapAngle } from './logic/camera';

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
  /** Scossone in corso, da 0 a 1: cala da solo. Chi chiede meno movimento non lo sente. */
  private trauma = 0;
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)');
  /** Secondi dall'ultimo movimento della camera a mano. */
  private lookIdle = 0;
  /** Angolo verso cui si sta ricentrando a comando, finché non ci arriva o la si muove a mano. */
  private recenterTo: number | null = null;

  constructor(
    readonly camera: THREE.PerspectiveCamera,
    private readonly R: Rapier,
  ) {}

  /** Uno scossone (atterraggio pesante, caduta, scottatura): `amount` da 0 a 1, si somma a quello in corso. */
  shake(amount: number): void {
    if (!this.calm.matches) this.trauma = Math.min(1, this.trauma + amount);
  }

  /** Riporta la camera alle spalle di Spool, che guarda verso `facing` (angolo del modello, 0 = +z). */
  recenter(facing: number): void {
    this.recenterTo = facing + Math.PI;
  }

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
    /** Velocità di Spool a terra, se la camera deve rientrare da sola alle sue spalle (`null`: no). */
    travel: { vx: number; vz: number; fullSpeed: number } | null = null,
  ): void {
    if (look.x !== 0 || look.y !== 0) {
      this.lookIdle = 0;
      this.recenterTo = null;
    } else {
      this.lookIdle += dt;
    }
    this.yaw -= look.x;
    if (this.recenterTo !== null) {
      const diff = wrapAngle(this.recenterTo - this.yaw);
      this.yaw += diff * (1 - Math.exp(-dt * AUTO_CAMERA.snapRate));
      if (Math.abs(diff) < 0.01) this.recenterTo = null;
    } else if (travel) {
      this.yaw = autoYaw(this.yaw, travel.vx, travel.vz, travel.fullSpeed, this.lookIdle, dt);
    }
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
    if (this.trauma > 0) {
      // Il quadrato rende morbidi i colpi piccoli; si sposta la camera, non dove guarda.
      const k = this.trauma * this.trauma * 0.35;
      this.camera.position.add(new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(k));
      this.trauma = Math.max(0, this.trauma - dt * 2.2);
    }
  }

  /** Direzione "avanti" e "destra" sul piano, secondo dove guarda la camera. */
  basis(): { forward: THREE.Vector3; right: THREE.Vector3 } {
    return {
      forward: new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)),
      right: new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw)),
    };
  }
}
