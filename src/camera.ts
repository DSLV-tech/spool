import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d';
import { AUTO_CAMERA, autoYaw, wrapAngle } from './logic/camera';
import { CAMERA_GROUPS } from './level';

type Rapier = typeof RAPIER;

const IDENTITY = { x: 0, y: 0, z: 0, w: 1 };
/** Sotto questa distanza libera alle spalle di Spool la camera prova ad alzarsi. */
const MIN_ROOM = 2.5;
/** Altezza della testa di Spool sopra il punto seguito: lì guarda la camera e da lì parte la sonda. */
const HEAD = 0.9;

/**
 * Camera in terza persona che orbita attorno a Spool. Una piccola sfera lanciata dalla testa verso la camera
 * la avvicina quando c'è qualcosa in mezzo, così non entra mai nei rocchetti né nel manichino.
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
  /** Quanto la camera è alzata sopra l'inclinazione scelta perché alle spalle di Spool non c'era spazio. */
  private lift = 0;

  /** L'ingombro della camera per il controllo degli ostacoli: poco più del piano vicino visto di lato. */
  private readonly probe: RAPIER.Ball;

  constructor(
    readonly camera: THREE.PerspectiveCamera,
    private readonly R: Rapier,
  ) {
    this.probe = new R.Ball(0.3);
  }

  /** Uno scossone (atterraggio pesante, caduta, scottatura): `amount` da 0 a 1, si somma a quello in corso. */
  shake(amount: number): void {
    if (!this.calm.matches) this.trauma = Math.min(1, this.trauma + amount);
  }

  /** Riporta la camera alle spalle di Spool, che guarda verso `facing` (angolo del modello, 0 = +z). */
  recenter(facing: number): void {
    this.recenterTo = facing + Math.PI;
  }

  /** Porta la camera su Spool senza passare per il livello (partenza, rispawn): guarda la testa, come `update`. */
  snap(target: THREE.Vector3): void {
    this.focus.copy(target);
    this.aim.copy(target).setY(target.y + HEAD);
    this.recenterTo = null;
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
    preferYaw: number | null = null,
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
    } else if (preferYaw !== null && this.lookIdle > AUTO_CAMERA.idle) {
      // Un punto di vista che il livello chiede (attorno a una torre, di lato al filo della teleferica), anche in aria.
      const diff = wrapAngle(preferYaw - this.yaw);
      this.yaw += diff * (1 - Math.exp(-dt * 2.5));
    } else if (travel) {
      this.yaw = autoYaw(this.yaw, travel.vx, travel.vz, travel.fullSpeed, this.lookIdle, dt);
    }
    this.pitch = THREE.MathUtils.clamp(this.pitch + look.y, -0.15, 1.2);
    this.focus.lerp(target, 1 - Math.exp(-dt * 10));
    // Il punto seguito resta un po' indietro rispetto a Spool. Se fra i due c'è un oggetto (un salto rasente al
    // manichino), la sonda partirebbe da dentro l'oggetto e non lo vedrebbe: allora si riparte da Spool.
    const lag = this.focus.clone().sub(target);
    const lagLength = lag.length();
    if (lagLength > 0.05) {
      const from = { x: target.x, y: target.y + HEAD, z: target.z };
      const blocked = world.castShape(from, IDENTITY, lag.divideScalar(lagLength), this.probe, 0, lagLength, true, undefined, CAMERA_GROUPS, exclude);
      if (blocked) this.focus.copy(target);
    }

    const head = this.focus.clone().setY(this.focus.y + HEAD);
    // Una sfera, non un raggio: la camera ha un ingombro (il piano vicino), e un raggio sottile passa rasente a una
    // parete curva lasciando la camera dentro. Se alle spalle di Spool c'è una parete a ridosso (si sale stretti al
    // manichino), la camera non ci sta: allora si alza sopra di lui, fino a trovare spazio.
    const free = (pitch: number): { dir: THREE.Vector3; room: number } => {
      const dir = new THREE.Vector3(Math.sin(this.yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(this.yaw) * Math.cos(pitch));
      const hit = world.castShape(head, IDENTITY, dir, this.probe, 0, this.distance, true, undefined, CAMERA_GROUPS, exclude);
      if (!hit) return { dir, room: this.distance };
      if (hit.time_of_impact > 0) return { dir, room: hit.time_of_impact };
      // La sfera parte già a contatto (la testa è a meno di 30 cm da una parete): conta il raggio, meno un margine.
      const ray = world.castRay(new this.R.Ray(head, dir), this.distance, true, undefined, CAMERA_GROUPS, exclude);
      return { dir, room: ray ? Math.max(0, ray.timeOfImpact - 0.3) : this.distance };
    };
    let best = free(this.pitch);
    let lift = 0;
    for (const extra of [0.4, 0.8, 1.3]) {
      if (best.room >= MIN_ROOM) break;
      const higher = free(Math.min(1.45, this.pitch + extra));
      if (higher.room > best.room) {
        best = higher;
        lift = extra;
      }
    }
    // Il sollevamento si raggiunge subito e si lascia con calma, come la distanza: niente scatti avanti e indietro.
    this.lift = lift > this.lift ? lift : THREE.MathUtils.lerp(this.lift, lift, 1 - Math.exp(-dt * 2));
    const { dir, room } = Math.abs(this.lift - lift) < 0.01 ? best : free(Math.min(1.45, this.pitch + this.lift));
    // Mai oltre l'ostacolo: meglio la camera addosso a Spool che dentro un oggetto.
    const want = Math.min(Math.max(0.5, room - 0.15), room);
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
