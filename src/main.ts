import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Sfx } from './audio';
import { FollowCamera } from './camera';
import { formatTime, Hud } from './hud';
import type { BotApi } from './dev/bot';
import { Input } from './input';
import { Props } from './props';
import { TABLE_Y, groundCarry, isMovingGround, pushOutOfMovers, steamAt, touchesIron, touchesNeedle, updateLevel, type Anchor, type Level } from './level';
import { buildLevel, LEVELS } from './levels';
import { DEFAULT_MOVE, restState, stepMovement } from './logic/movement';
import { readSave, recordFinish, recordOf, writeSave } from './logic/save';
import { nearestAnchor, swingStep } from './logic/swing';
import { steamVelocity } from './logic/steam';
import type { V3 } from './logic/vec';
import { animateSpool, buildGhost, buildSpool, PLAYER_FOOT, PLAYER_HALF_HEIGHT, PLAYER_RADIUS } from './player';
import { ThreadTrail, type GroundProbe } from './trail';
import { Dust } from './dust';
import { PostFx } from './postfx';
import { readSettings, writeSettings } from './logic/settings';
import { ghostAt, GhostRecorder, readGhosts, writeGhosts } from './logic/ghost';
import { MEDAL_NAMES, medalFor, nextMedal } from './logic/medals';
import { DynamicResolution } from './logic/resolution';
import { verticalFov } from './logic/touch';
import { TouchControls } from './touch';

const FIXED_DT = 1 / 60;
const THREAD_RANGE = 10;
const SWING_PUSH = 9;
const RELEASE_BOOST = 6;
/** Distanza dal centro di Spool entro cui un bottone si raccoglie: generosa, come nei platform. */
const PICKUP_RADIUS = 1.4;
/** Distanza orizzontale da un ago entro cui si viene punti (ago + corpo di Spool). */
const NEEDLE_RADIUS = 0.9;

type Mode = 'title' | 'playing' | 'paused' | 'won';

/** Tutto ciò che appartiene a un livello caricato: scena, fisica e il corpo di Spool in quel mondo. */
interface Stage {
  index: number;
  scene: THREE.Scene;
  world: RAPIER.World;
  level: Level;
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
  controller: RAPIER.KinematicCharacterController;
}

interface Swing {
  anchor: Anchor;
  length: number;
  vel: V3;
}

async function main(): Promise<void> {
  // Rapier si carica qui e non con un import statico: il suo WASM si avvia all'import, e se fallisce
  // l'errore deve arrivare al catch in fondo (messaggio "serve WebAssembly"), non bloccare tutta la pagina.
  // Il WASM è un file a parte: il browser lo compila mentre lo scarica, insieme ai modelli.
  const [{ default: R }, props] = await Promise.all([
    import('@dimforge/rapier3d'),
    Props.load(`${import.meta.env.BASE_URL}models/props.glb`),
  ]);

  const canvas = document.getElementById('scena') as HTMLCanvasElement;
  // Niente antialias sul canvas: la scena si disegna in un target con MSAA del post-processing.
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
  // Risoluzione dinamica: si parte da 1 e si sale fino alla densità dello schermo (max 2) finché si
  // reggono i 60 fps; se il frame rallenta si scende. Su una GPU integrata a 2× pieni si andava a 16 fps.
  const resolution = new DynamicResolution({ max: Math.min(devicePixelRatio, 2) });
  renderer.setPixelRatio(resolution.pixelRatio);
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;

  const environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  // Sole basso di fine pomeriggio che entra dalla finestra in controluce (`level.sunDir`); l'ombra segue
  // Spool. Sta lontano perché le ombre lunghe degli oggetti verso la finestra entrino nella mappa.
  const sun = new THREE.DirectionalLight('#ffb878', 5);
  const SUN_DISTANCE = 80;
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -28, right: 28, top: 28, bottom: -28, near: 1, far: 170 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  const camera = new THREE.PerspectiveCamera(verticalFov(innerWidth / innerHeight), innerWidth / innerHeight, 0.1, 700);
  const fx = new PostFx(renderer);
  let settings = readSettings(localStorage);
  fx.depthOfField = settings.depthOfField;

  const model = buildSpool(props);
  const ghost = buildGhost(props);
  const trail = new ThreadTrail();
  const dust = new Dust();
  const ropeGeo = new THREE.CylinderGeometry(0.035, 0.035, 1, 6);
  ropeGeo.translate(0, 0.5, 0);
  const rope = new THREE.Mesh(ropeGeo, new THREE.MeshStandardMaterial({ color: '#c8372d', roughness: 0.8 }));
  rope.visible = false;

  /** Costruisce il livello `index` in una scena e un mondo fisico nuovi, con Spool dentro. */
  function buildStage(index: number): Stage {
    const scene = new THREE.Scene();
    // Pochissima luce diffusa e calda: le ombre restano marroni e contrastate, non grigie né slavate.
    scene.background = new THREE.Color('#c98a55');
    scene.fog = new THREE.Fog('#d9955c', 45, 240);
    scene.environment = environment;
    scene.environmentIntensity = 0.12;
    scene.add(new THREE.HemisphereLight('#ffc38a', '#5a3320', 0.9));

    const world = new R.World({ x: 0, y: -9.81, z: 0 });
    const level = buildLevel(index, R, world, scene, props);
    const body = world.createRigidBody(
      R.RigidBodyDesc.kinematicPositionBased().setTranslation(level.spawn.x, level.spawn.y, level.spawn.z),
    );
    const collider = world.createCollider(R.ColliderDesc.capsule(PLAYER_HALF_HEIGHT, PLAYER_RADIUS), body);
    const controller = world.createCharacterController(0.02);
    controller.setUp({ x: 0, y: 1, z: 0 });
    controller.setMaxSlopeClimbAngle(THREE.MathUtils.degToRad(50));
    controller.setMinSlopeSlideAngle(THREE.MathUtils.degToRad(55));
    controller.enableAutostep(0.3, 0.2, false);
    controller.enableSnapToGround(0.3);
    controller.setSlideEnabled(true);
    world.step();
    // Gli oggetti di Spool passano alla scena nuova (add li toglie da quella vecchia).
    scene.add(sun, sun.target, model.root, ghost.root, trail.mesh, rope, dust.points);
    return { index, scene, world, level, body, collider, controller };
  }

  let stage = buildStage(0);

  function switchStage(index: number): void {
    if (index === stage.index) return;
    const old = stage;
    stage = buildStage(index);
    old.world.free();
  }

  const hud = new Hud();
  const input = new Input(canvas);
  // Passando dal tocco al mouse mentre si gioca, il prossimo clic sulla scena chiede di nuovo il puntatore.
  const touch = new TouchControls(input, (on) => {
    if (on && document.pointerLockElement) document.exitPointerLock();
  });
  const sfx = new Sfx();
  const follow = new FollowCamera(camera, R);

  let mode: Mode = 'title';
  let save = readSave(localStorage);
  /** Il giro migliore di ogni livello, da rivedere come fantasma; si registra quello in corso. */
  const ghosts = readGhosts(localStorage);
  const recorder = new GhostRecorder();
  const pos = stage.level.spawn.clone();
  const respawnPoint = stage.level.spawn.clone();
  let move = restState();
  let grounded = false;
  let swing: Swing | null = null;
  let simTime = 0;
  let elapsed = 0;
  let taken = 0;
  let falls = 0;
  /** Comandi di un bot di collaudo (solo in sviluppo): direzione nel mondo, corsa e salto tenuto. */
  let bot: { x: number; z: number; run: boolean; jump: boolean } | null = null;
  let facing = Math.PI;
  let squash = 0;
  let total = stage.level.collectibles.length;

  const recordText = (index: number): string => {
    const r = recordOf(save, index);
    if (r.bestTime === null) return '';
    const medal = medalFor(r.bestTime, LEVELS[index]!.medals);
    const prefix = medal ? `${MEDAL_NAMES[medal]} · ` : '';
    return `${prefix}Record ${formatTime(r.bestTime)} · bottoni ${r.bestButtons}`;
  };

  function showMenu(): void {
    hud.renderLevels(
      LEVELS.map((l, i) => ({ name: l.name, blurb: l.blurb, locked: i >= save.unlocked, record: recordText(i) })),
      (i) => {
        sfx.unlock();
        startLevel(i);
      },
    );
  }

  function startLevel(index: number): void {
    switchStage(index);
    resetRun();
    setMode('playing');
    hud.flash(`${index + 1} · ${LEVELS[index]!.name}`);
    hud.setLevel(index, LEVELS[index]!.name);
  }

  function placePlayer(p: THREE.Vector3): void {
    pos.copy(p);
    stage.body.setTranslation(p, true);
    stage.body.setNextKinematicTranslation(p);
    move = restState();
    swing = null;
    trail.reset();
  }

  function resetRun(): void {
    const level = stage.level;
    total = level.collectibles.length;
    for (const c of level.collectibles) {
      c.taken = false;
      c.mesh.visible = true;
    }
    for (const c of level.checkpoints) {
      c.active = false;
      c.metal.color.set('#ffffff');
    }
    respawnPoint.copy(level.spawn);
    placePlayer(level.spawn);
    follow.yaw = level.startYaw;
    follow.snap(pos);
    simTime = elapsed = 0;
    taken = falls = 0;
    recorder.reset();
    recorder.add(0, pos);
    hud.setButtons(0, total);
    hud.setTime(0);
  }

  function respawn(fell: boolean, burned = false): void {
    placePlayer(respawnPoint);
    if (fell) {
      falls++;
      if (burned) sfx.burn();
      else sfx.fall();
      hud.flash(burned ? 'Scotta!' : 'Punto!');
    }
  }

  function setMode(next: Mode): void {
    mode = next;
    input.clearPressed();
    hud.show(next === 'playing' ? 'none' : next === 'paused' ? 'pause' : next === 'won' ? 'win' : 'title');
    touch.setActive(next === 'playing');
    // Col tocco niente blocco del puntatore: non c'è un puntatore da bloccare, e la pausa ha il suo pulsante.
    if (next === 'playing' && !touch.enabled) {
      void Promise.resolve(canvas.requestPointerLock()).catch(() => {});
    } else if (document.pointerLockElement) {
      document.exitPointerLock();
    }
  }

  function finish(): void {
    sfx.win();
    const medals = LEVELS[stage.index]!.medals;
    // Il fantasma è il giro più veloce registrato (chi aveva un record da prima dei fantasmi lo prende al giro dopo).
    const previous = ghosts[stage.index];
    if (!previous || elapsed < previous.time) {
      while (ghosts.length <= stage.index) ghosts.push(null);
      ghosts[stage.index] = recorder.finish(elapsed);
      writeGhosts(localStorage, ghosts);
    }
    save = recordFinish(save, stage.index, elapsed, taken, LEVELS.length);
    writeSave(localStorage, save);
    const medal = medalFor(elapsed, medals);
    hud.setSummary(elapsed, taken, total, falls, medal ? MEDAL_NAMES[medal] : '—', medal === 'oro');
    const next = nextMedal(recordOf(save, stage.index).bestTime, medals);
    const goal = next ? ` · per ${next.medal === 'bronzo' ? 'il bronzo' : `l'${next.medal}`} sotto ${formatTime(next.limit)}` : '';
    hud.setText('record-fine', recordText(stage.index) + goal);
    hud.nextButton.hidden = stage.index + 1 >= LEVELS.length;
    showMenu();
    setMode('won');
  }

  /** Quota del terreno sotto `p` entro `depth` metri (per il filo della scia), ignorando Spool. */
  const probeGround: GroundProbe = (p, depth) => {
    const hit = stage.world.castRay(
      new R.Ray({ x: p.x, y: p.y + 0.05, z: p.z }, { x: 0, y: -1, z: 0 }),
      depth + 0.05,
      true,
      undefined,
      undefined,
      stage.collider,
    );
    return hit ? p.y + 0.05 - hit.timeOfImpact + 0.02 : null;
  };

  /** Il collider su cui Spool poggia i piedi, se tocca terra. */
  function groundCollider(): RAPIER.Collider | null {
    if (!grounded) return null;
    const hit = stage.world.castRay(
      new R.Ray(pos, { x: 0, y: -1, z: 0 }),
      PLAYER_FOOT + 0.35,
      true,
      undefined,
      undefined,
      stage.collider,
    );
    return hit?.collider ?? null;
  }

  function fixedStep(dt: number): void {
    const { level, world, collider, controller, body } = stage;
    simTime += dt;
    elapsed += dt;
    // Prima si guarda cosa c'è sotto i piedi, poi si muove il livello: se il raggio partisse dopo, un
    // bottone che scende più in fretta della sua portata in un passo (l'ascensore a ~18 u/s) non verrebbe
    // più trovato e Spool si staccherebbe cadendo. `groundCarry` usa poi lo spostamento appena fatto.
    const ground = groundCollider();
    updateLevel(level, simTime, dt);
    // Terreno che si muove sotto i piedi (bottone, metro girevole, stoffa, ferro): il suo spostamento si somma al nostro.
    const carry = ground ? groundCarry(level, ground, pos, dt) : new THREE.Vector3();
    const platform = ground && isMovingGround(level, ground) ? ground : null;
    const bouncer = ground ? level.bouncers.find((b) => b.collider.handle === ground.handle) : undefined;
    if (bouncer && move.vy <= 0) {
      // La spugna rilancia: si parte in volo, senza salto da tagliare né tempo di coyote.
      move = { ...move, vy: bouncer.speed, rising: false, coyote: 0 };
      grounded = false;
      bouncer.squash = 1;
      sfx.bounce();
    }

    if (input.consume('respawn')) respawn(false);

    const stick = input.move();
    const { forward, right } = follow.basis();
    const dir = bot
      ? new THREE.Vector3(bot.x, 0, bot.z)
      : forward.multiplyScalar(stick.y).add(right.multiplyScalar(stick.x));
    const jumpPressed = input.consume('jump');
    const threadPressed = input.consume('thread');
    const wasGrounded = grounded;
    const fallSpeed = move.vy;

    let desired: THREE.Vector3;
    if (swing && (jumpPressed || threadPressed)) {
      move = { ...restState(), vx: swing.vel.x, vy: swing.vel.y, vz: swing.vel.z };
      if (jumpPressed) {
        move.vy = Math.max(move.vy, 0) + RELEASE_BOOST;
        move.rising = true;
      }
      swing = null;
      sfx.release();
    } else if (!swing && threadPressed) {
      const anchor = nearestAnchor(pos, level.anchors, THREAD_RANGE);
      if (anchor && anchor.pos.y > pos.y) {
        swing = { anchor, length: Math.max(2.5, anchor.pos.distanceTo(pos)), vel: { x: move.vx, y: move.vy, z: move.vz } };
        sfx.thread();
      }
    }

    if (swing) {
      const push = { x: dir.x * SWING_PUSH, y: 0, z: dir.z * SWING_PUSH };
      const next = swingStep(pos, swing.vel, swing.anchor.pos, swing.length, DEFAULT_MOVE.gravity, push, dt);
      desired = new THREE.Vector3(next.pos.x - pos.x, next.pos.y - pos.y, next.pos.z - pos.z);
      controller.computeColliderMovement(collider, desired);
      const moved = controller.computedMovement();
      // Se qualcosa ci ha fermato, la velocità del pendolo si adegua all'urto.
      const blocked = Math.hypot(moved.x - desired.x, moved.y - desired.y, moved.z - desired.z) > 0.01;
      swing.vel = blocked ? { x: moved.x / dt, y: moved.y / dt, z: moved.z / dt } : next.vel;
      pos.add(moved);
      grounded = controller.computedGrounded();
    } else {
      const r = stepMovement(
        move,
        { dirX: dir.x, dirZ: dir.z, run: bot ? bot.run : input.runHeld(), jumpPressed, jumpHeld: bot ? bot.jump : input.jumpHeld() },
        grounded,
        dt,
      );
      move = r.state;
      if (r.jumped) sfx.jump();
      const steam = steamAt(level, pos);
      if (steam) {
        move.vy = steamVelocity(move.vy, pos.y - steam.bottom, steam.top - steam.bottom);
        move.rising = false;
      }
      // In piedi su una piattaforma che si muove (bottone, metro girevole, ferro): ci si sposta con lei di
      // `carry` esatto, senza la spinta in giù che tiene incollati a terra, e il controller non guarda il suo
      // collider. Il controller di Rapier, a contatto con un corpo cinematico in moto, a un passo blocca e al
      // successivo raddoppia lo spostamento: Spool scivolerebbe via o ci passerebbe attraverso.
      // Il raggio verso il basso di groundCollider ricontrolla a ogni passo che la piattaforma sia ancora lì.
      const riding = platform !== null && move.vy <= 0;
      desired = new THREE.Vector3(move.vx * dt, riding ? 0 : move.vy * dt, move.vz * dt).add(carry);
      controller.computeColliderMovement(
        collider,
        desired,
        undefined,
        undefined,
        riding ? (c: RAPIER.Collider) => c.handle !== platform.handle : undefined,
      );
      const moved = controller.computedMovement();
      grounded = controller.computedGrounded() || riding;
      // Testata contro qualcosa sopra: si smette di salire.
      if (move.vy > 0 && !grounded && moved.y < move.vy * dt * 0.5) {
        move.vy = 0;
        move.rising = false;
      }
      pos.add(moved);
      if (grounded && !wasGrounded && fallSpeed < -6) {
        sfx.land();
        squash = Math.min(0.3, -fallSpeed * 0.012);
      }
    }

    // Un pezzo mobile (il manico del ferro) che arriva addosso a Spool lo spinge via invece di inghiottirlo.
    pos.add(pushOutOfMovers(level, pos, PLAYER_FOOT, PLAYER_RADIUS, platform));
    body.setNextKinematicTranslation(pos);
    world.step();
    recorder.add(simTime, pos);

    for (const c of level.collectibles) {
      if (!c.taken && c.pos.distanceTo(pos) < PICKUP_RADIUS) {
        c.taken = true;
        c.mesh.visible = false;
        taken++;
        hud.setButtons(taken, total);
        sfx.collect();
      }
    }
    for (const c of level.checkpoints) {
      const near = Math.hypot(c.pos.x - pos.x, c.pos.z - pos.z) < 1.4 && Math.abs(c.pos.y - pos.y) < 2;
      if (!c.active && near) {
        for (const other of level.checkpoints) other.active = false;
        c.active = true;
        c.metal.color.set('#ffd166');
        respawnPoint.copy(c.pos);
        sfx.checkpoint();
        hud.flash('Si riparte da qui');
      }
    }
    if (pos.distanceTo(level.goal.pos) < 1.6) {
      finish();
      return;
    }
    if (pos.y < level.killY || touchesNeedle(level, pos, PLAYER_FOOT, NEEDLE_RADIUS)) respawn(true);
    else if (touchesIron(level, pos, PLAYER_FOOT, PLAYER_RADIUS)) respawn(true, true);
  }

  /** Il fantasma corre accanto a Spool con il tempo del giro in corso; sparisce quando il suo giro finisce. */
  function updateGhost(t: number): void {
    const run = ghosts[stage.index];
    const at = run && (mode === 'playing' || mode === 'paused') ? ghostAt(run, elapsed) : null;
    ghost.root.visible = at !== null;
    if (!run || !at) return;
    const ahead = ghostAt(run, elapsed + 0.1) ?? at;
    const vx = (ahead.x - at.x) * 10;
    const vy = (ahead.y - at.y) * 10;
    const vz = (ahead.z - at.z) * 10;
    const speed = Math.hypot(vx, vz);
    ghost.root.position.set(at.x, at.y, at.z);
    if (speed > 0.6) ghost.root.rotation.y = Math.atan2(vx, vz);
    animateSpool(ghost, t, speed, vy, Math.abs(vy) < 0.5, 0);
  }

  function updateVisuals(dt: number, t: number): void {
    const level = stage.level;
    model.root.position.copy(pos);
    const vx = swing ? swing.vel.x : move.vx;
    const vz = swing ? swing.vel.z : move.vz;
    const speed = Math.hypot(vx, vz);
    if (speed > 0.6) {
      const target = Math.atan2(vx, vz);
      let diff = target - facing;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      facing += diff * (1 - Math.exp(-dt * 14));
    }
    model.root.rotation.y = facing;
    updateGhost(t);
    squash = Math.max(0, squash - dt * 1.6);
    animateSpool(model, t, speed, swing ? swing.vel.y : move.vy, grounded && !swing, squash);
    trail.update(new THREE.Vector3(pos.x, pos.y - PLAYER_FOOT + 0.04, pos.z), dt, probeGround, TABLE_Y + 0.03);

    rope.visible = swing !== null;
    if (swing) {
      const from = pos.clone().setY(pos.y + 0.6);
      const span = swing.anchor.pos.clone().sub(from);
      rope.position.copy(from);
      rope.scale.set(1, span.length(), 1);
      rope.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), span.normalize());
    }

    const near = swing ? null : nearestAnchor(pos, level.anchors, THREAD_RANGE);
    for (const a of level.anchors) {
      const show = a === near && a.pos.y > pos.y;
      const mat = a.ring.material as THREE.MeshBasicMaterial;
      mat.opacity = THREE.MathUtils.lerp(mat.opacity, show ? 0.9 : 0, 1 - Math.exp(-dt * 10));
      a.ring.lookAt(camera.position);
      a.ring.scale.setScalar(1 + Math.sin(t * 6) * 0.08);
      a.head.emissive.set(show ? '#5a1410' : '#000000');
    }
    const canThread = !!near && near.pos.y > pos.y;
    touch.setThreadReady(mode === 'playing' && (!!swing || canThread));
    hud.setHint(
      mode !== 'playing'
        ? null
        : swing
          ? touch.enabled
            ? 'Salta · via   ·   Filo · stacca'
            : 'Spazio · salta via   ·   E · stacca il filo'
          : canThread
            ? touch.enabled
              ? 'Filo · lancia il filo'
              : 'E · lancia il filo'
            : null,
    );

    for (const c of level.collectibles) {
      if (c.taken) continue;
      c.mesh.rotation.y = t * 2.2;
      c.mesh.position.y = c.pos.y + Math.sin(t * 2.5 + c.pos.z) * 0.12;
    }
    level.goal.mesh.rotation.y = t * 1.2;
    level.goal.mesh.position.y = level.goal.pos.y + Math.sin(t * 2) * 0.15;

    sun.position.copy(pos).addScaledVector(level.sunDir, SUN_DISTANCE);
    sun.target.position.copy(pos);
    dust.update(pos, dt);
    hud.setTime(elapsed);
  }

  showMenu();
  hud.againButton.addEventListener('click', () => startLevel(stage.index));
  hud.nextButton.addEventListener('click', () => startLevel(stage.index + 1));
  for (const button of hud.menuButtons) button.addEventListener('click', () => setMode('title'));
  hud.resumeButton.addEventListener('click', () => setMode('playing'));
  function setBlur(on: boolean): void {
    settings = { ...settings, depthOfField: on };
    fx.depthOfField = on;
    hud.setBlur(on);
    writeSettings(localStorage, settings);
  }
  hud.setBlur(settings.depthOfField);
  for (const button of hud.blurButtons) button.addEventListener('click', () => setBlur(!settings.depthOfField));
  canvas.addEventListener('click', () => {
    if (mode === 'playing' && !touch.enabled && !document.pointerLockElement) {
      void Promise.resolve(canvas.requestPointerLock()).catch(() => {});
    }
  });
  // Pagina nascosta (altra app, schermo spento): in pausa. Col mouse lo fa già l'uscita dal blocco del
  // puntatore; col tocco no.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && mode === 'playing') setMode('paused');
  });
  document.addEventListener('pointerlockchange', () => {
    if (!document.pointerLockElement && mode === 'playing') setMode('paused');
    // Il blocco del puntatore arriva in ritardo rispetto alla richiesta: se intanto non si gioca più
    // (livello finito, menu), lo si rilascia, o il puntatore resterebbe catturato e i pulsanti non si cliccano.
    else if (document.pointerLockElement && mode !== 'playing') document.exitPointerLock();
  });
  addEventListener('keydown', (e) => {
    if (e.code === 'Escape' && mode === 'playing' && !document.pointerLockElement) setMode('paused');
  });
  addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight;
    camera.fov = verticalFov(camera.aspect);
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
    fx.setSize(innerWidth, innerHeight);
  });

  // Inquadratura del titolo: la camera gira piano attorno al rocchetto di partenza.
  follow.snap(pos);
  let last = performance.now();
  let acc = 0;
  renderer.setAnimationLoop((now) => {
    const frame = (now - last) / 1000;
    const dt = Math.min(0.1, frame);
    last = now;
    const ratio = resolution.update(frame);
    if (ratio !== null) {
      renderer.setPixelRatio(ratio);
      fx.setSize(innerWidth, innerHeight);
    }
    const t = now / 1000;
    input.poll();
    if (input.consume('pause')) {
      if (mode === 'playing') setMode('paused');
      else if (mode === 'paused') setMode('playing');
    }

    if (mode === 'playing') {
      acc += dt;
      while (acc >= FIXED_DT && mode === 'playing') {
        fixedStep(FIXED_DT);
        acc -= FIXED_DT;
      }
    } else {
      acc = 0;
    }

    const raw = input.takeLook(dt);
    const look = mode === 'playing' ? raw : { x: mode === 'title' ? -dt * 0.15 : 0, y: 0 };
    updateVisuals(dt, t);
    const near = swing?.anchor ?? nearestAnchor(pos, stage.level.anchors, THREAD_RANGE);
    follow.update(pos, look, dt, stage.world, stage.collider, near && near.pos.y > pos.y ? near.pos : null);
    fx.render(stage.scene, camera, camera.position.distanceTo(pos));
  });

  // Ganci per i collaudi automatici: stato, teletrasporto, passi di simulazione e il bot.
  if (import.meta.env.DEV) {
    const api: BotApi = {
      state: () => ({
        mode,
        pos: pos.toArray(),
        vel: swing ? [swing.vel.x, swing.vel.y, swing.vel.z] : [move.vx, move.vy, move.vz],
        grounded,
        taken,
        total,
        falls,
        swinging: swing !== null,
        elapsed,
        level: stage.index,
        pixelRatio: renderer.getPixelRatio(),
        movers: stage.level.movers.map((m) => m.pos.toArray()),
        rotators: stage.level.rotators.map((r) => r.angle),
        needles: stage.level.needles.map((n) => n.tip),
        missing: stage.level.collectibles.filter((c) => !c.taken).map((c) => c.pos.toArray()),
      }),
      start: (index) => startLevel(index),
      drive: (cmd) => {
        bot = cmd;
      },
      press: (action) => input.press(action),
      teleport: (x, y, z) => placePlayer(new THREE.Vector3(x, y, z)),
      /** Fa avanzare la simulazione di n passi fissi, indipendente dalla velocità del browser. */
      depthOfField: (on) => setBlur(on),
      step: (n) => {
        for (let i = 0; i < n && mode === 'playing'; i++) fixedStep(FIXED_DT);
      },
    };
    const { runBot } = await import('./dev/bot');
    Object.assign(window, { __spool: { ...api, bot: (index = 0) => runBot(api, index) } });
  }
}

main().catch((err: unknown) => {
  console.error(err);
  document.body.insertAdjacentHTML(
    'beforeend',
    '<p style="position:fixed;inset:auto 0 40%;text-align:center;font:600 18px system-ui">Il gioco non è partito: serve un browser con WebGL e WebAssembly.</p>',
  );
});
