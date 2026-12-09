/**
 * Movimento di Spool, senza fisica: dato l'input e se tocca terra, calcola la velocità del passo.
 * La collisione vera la fa il character controller di Rapier con lo spostamento che ne risulta.
 */
export interface MoveParams {
  walkSpeed: number;
  runSpeed: number;
  accelGround: number;
  accelAir: number;
  gravity: number;
  jumpSpeed: number;
  /** Moltiplicatore della velocità in salita quando si lascia il tasto: salto più basso. */
  jumpCut: number;
  /** Secondi in cui si può ancora saltare dopo essere scesi da un bordo. */
  coyoteTime: number;
  /** Secondi in cui un salto premuto poco prima di atterrare resta valido. */
  jumpBuffer: number;
  maxFall: number;
  /** Gravità in discesa, in multipli di `gravity`: si scende più in fretta di quanto si salga. */
  fallGravity: number;
  /**
   * Appena passata la cima, finché si scende più piano di `apexSpeed`, la gravità si moltiplica per questo. Vale anche
   * col tasto lasciato: altrimenti chi lo lascia in cima arriverebbe 60 cm più corto e i salti lunghi dei livelli no.
   */
  apexHang: number;
  apexSpeed: number;
}

export const DEFAULT_MOVE: MoveParams = {
  walkSpeed: 6,
  runSpeed: 9,
  accelGround: 60,
  accelAir: 30,
  gravity: 32,
  jumpSpeed: 12,
  jumpCut: 0.45,
  coyoteTime: 0.15,
  jumpBuffer: 0.15,
  maxFall: 40,
  // Si scende più in fretta, ma appena passata la cima si resta un attimo sospesi: altezza (2,35), tempo in aria
  // (0,78 s) e lunghezza del salto in corsa (7,05) restano quelli del salto simmetrico, su cui sono fatti i livelli.
  fallGravity: 1.8,
  apexHang: 0.4,
  apexSpeed: 4.8,
};

/** Con l'aiuto acceso: più tempo per saltare da un bordo o prima di atterrare, e più controllo in aria. */
export const ASSIST_MOVE: MoveParams = { ...DEFAULT_MOVE, coyoteTime: 0.28, jumpBuffer: 0.25, accelAir: 42 };

export interface MoveState {
  vx: number;
  vy: number;
  vz: number;
  coyote: number;
  buffer: number;
  /** In salita per un salto, finché il tasto è tenuto premuto. */
  rising: boolean;
}

export interface MoveInput {
  /** Direzione in coordinate del mondo, lunghezza da 0 a 1. */
  dirX: number;
  dirZ: number;
  run: boolean;
  jumpPressed: boolean;
  jumpHeld: boolean;
}

export const restState = (): MoveState => ({ vx: 0, vy: 0, vz: 0, coyote: 0, buffer: 0, rising: false });

/** Velocità verso il basso tenuta a terra, perché il controller continui a sentire il suolo. */
const GROUND_STICK = -2;

export function stepMovement(
  s: MoveState,
  input: MoveInput,
  grounded: boolean,
  dt: number,
  p: MoveParams = DEFAULT_MOVE,
): { state: MoveState; jumped: boolean } {
  let { vx, vy, vz, coyote, buffer, rising } = s;
  let jumped = false;

  const landed = grounded && vy <= 0;
  if (landed) {
    coyote = p.coyoteTime;
    rising = false;
  } else {
    coyote = Math.max(0, coyote - dt);
  }
  buffer = input.jumpPressed ? p.jumpBuffer : Math.max(0, buffer - dt);

  if (buffer > 0 && coyote > 0) {
    vy = p.jumpSpeed;
    buffer = 0;
    coyote = 0;
    rising = true;
    jumped = true;
  } else if (landed) {
    vy = GROUND_STICK;
  } else {
    if (rising && !input.jumpHeld && vy > 0) {
      vy *= p.jumpCut;
      rising = false;
    }
    let g = vy > 0 ? p.gravity : p.gravity * p.fallGravity;
    if (vy <= 0 && vy > -p.apexSpeed) g *= p.apexHang;
    vy = Math.max(vy - g * dt, -p.maxFall);
  }

  const speed = input.run ? p.runSpeed : p.walkSpeed;
  const tx = input.dirX * speed;
  const tz = input.dirZ * speed;
  const dx = tx - vx;
  const dz = tz - vz;
  const gap = Math.hypot(dx, dz);
  const step = (grounded ? p.accelGround : p.accelAir) * dt;
  if (gap <= step) {
    vx = tx;
    vz = tz;
  } else {
    vx += (dx / gap) * step;
    vz += (dz / gap) * step;
  }

  return { state: { vx, vy, vz, coyote, buffer, rising }, jumped };
}
