import * as THREE from 'three';
import { ThreadTrail } from '../src/trail';
import { STEAM_RISE, steamVelocity } from '../src/logic/steam';
import { describe, expect, it } from 'vitest';
import { DEFAULT_MOVE, restState, stepMovement, type MoveInput } from '../src/logic/movement';
import { nearestAnchor, swingStep } from '../src/logic/swing';
import { emptySave, eraseSave, LEGACY_KEY, readSave, recordFinish, recordOf, recordSecret, resumeLevel, SAVE_KEY, secretsFound } from '../src/logic/save';
import { DEFAULT_KEYS, keyLabel, parseKeys, rebind } from '../src/logic/keys';
import { detectLang, format, STRINGS, type Key } from '../src/logic/strings';
import { gameFinished, gameSummary } from '../src/logic/summary';
import { len, sub, v3 } from '../src/logic/vec';
import { defaultSettings, readSettings, THREAD_COLORS, unlockedColors, writeSettings } from '../src/logic/settings';
import { DynamicResolution } from '../src/logic/resolution';
import { liftPeriod, liftWave } from '../src/logic/lift';
import { stickVector, verticalFov } from '../src/logic/touch';

const idle: MoveInput = { dirX: 0, dirZ: 0, run: false, jumpPressed: false, jumpHeld: false };
const dt = 1 / 60;

describe('movimento', () => {
  it('salta da terra', () => {
    const r = stepMovement(restState(), { ...idle, jumpPressed: true, jumpHeld: true }, true, dt);
    expect(r.jumped).toBe(true);
    expect(r.state.vy).toBe(DEFAULT_MOVE.jumpSpeed);
  });

  it('non salta a mezz\'aria senza coyote time', () => {
    const falling = { ...restState(), vy: -5 };
    const r = stepMovement(falling, { ...idle, jumpPressed: true }, false, dt);
    expect(r.jumped).toBe(false);
  });

  it('salta ancora appena sceso da un bordo (coyote time)', () => {
    let s = stepMovement(restState(), idle, true, dt).state;
    s = stepMovement(s, idle, false, dt).state; // primo frame nel vuoto
    const r = stepMovement(s, { ...idle, jumpPressed: true, jumpHeld: true }, false, dt);
    expect(r.jumped).toBe(true);
  });

  it('ricorda il salto premuto poco prima di atterrare', () => {
    let s = { ...restState(), vy: -5 };
    s = stepMovement(s, { ...idle, jumpPressed: true, jumpHeld: true }, false, dt).state;
    const r = stepMovement(s, { ...idle, jumpHeld: true }, true, dt);
    expect(r.jumped).toBe(true);
  });

  it('lasciare il tasto accorcia il salto', () => {
    const s = stepMovement(restState(), { ...idle, jumpPressed: true, jumpHeld: true }, true, dt).state;
    const held = stepMovement(s, { ...idle, jumpHeld: true }, false, dt).state;
    const cut = stepMovement(s, idle, false, dt).state;
    expect(cut.vy).toBeLessThan(held.vy * 0.6);
  });

  it('accelera fino alla velocità di corsa e non oltre', () => {
    let s = restState();
    for (let i = 0; i < 120; i++) s = stepMovement(s, { ...idle, dirX: 1, run: true }, true, dt).state;
    expect(s.vx).toBeCloseTo(DEFAULT_MOVE.runSpeed);
  });
});

describe('filo', () => {
  it('non si allunga oltre la sua lunghezza', () => {
    const anchor = v3(0, 10, 0);
    let pos = v3(4, 7, 0);
    let vel = v3(0, 0, 0);
    const L = 5;
    for (let i = 0; i < 300; i++) ({ pos, vel } = swingStep(pos, vel, anchor, L, 32, v3(), dt));
    expect(len(sub(pos, anchor))).toBeLessThanOrEqual(L + 1e-6);
  });

  it('oscilla dall\'altra parte', () => {
    const anchor = v3(0, 10, 0);
    let pos = v3(-5, 10, 0);
    let vel = v3(0, 0, 0);
    let maxX = -Infinity;
    for (let i = 0; i < 120; i++) {
      ({ pos, vel } = swingStep(pos, vel, anchor, 5, 32, v3(), dt));
      maxX = Math.max(maxX, pos.x);
    }
    expect(maxX).toBeGreaterThan(3);
  });

  it('sceglie l\'aggancio più vicino entro il raggio', () => {
    const anchors = [{ pos: v3(0, 0, 9) }, { pos: v3(0, 0, 4) }, { pos: v3(0, 0, 30) }];
    expect(nearestAnchor(v3(), anchors, 10)).toBe(anchors[1]);
    expect(nearestAnchor(v3(0, 0, 100), anchors, 10)).toBeNull();
  });
});

describe('salvataggio', () => {
  const store = (items: Record<string, string>) => ({ getItem: (k: string) => items[k] ?? null });

  it('il menu iniziale riprende dal primo livello aperto e mai finito', () => {
    expect(resumeLevel(emptySave(), 6)).toEqual({ level: 0, kind: 'nuovo' });
    let save = recordFinish(emptySave(), 0, 50, 20, 6, 28);
    save = recordFinish(save, 1, 60, 20, 6, 23);
    expect(resumeLevel(save, 6)).toEqual({ level: 2, kind: 'continua' });
    for (let i = 2; i < 6; i++) save = recordFinish(save, i, 60, 20, 6, 20);
    expect(resumeLevel(save, 6)).toEqual({ level: 0, kind: 'finito' });
  });

  it('regge dati rovinati', () => {
    expect(readSave(store({ [SAVE_KEY]: '{non json' }))).toEqual({ levels: [], unlocked: 1 });
    expect(readSave(store({ [SAVE_KEY]: '{"levels":[{"bestTime":-3,"bestButtons":"x"}],"unlocked":0}' }))).toEqual({
      levels: [{ bestTime: null, bestButtons: 0, buttonsTotal: 0, secret: false }],
      unlocked: 1,
    });
  });

  it('recupera il record del primo rilascio e apre il secondo livello', () => {
    const save = readSave(store({ [LEGACY_KEY]: '{"bestTime":42,"bestButtons":20}' }));
    expect(save).toEqual({ levels: [{ bestTime: 42, bestButtons: 20, buttonsTotal: 0, secret: false }], unlocked: 2 });
  });

  it('tiene il tempo migliore e il record di bottoni per livello', () => {
    const a = recordFinish(emptySave(), 0, 90, 10, 2);
    const b = recordFinish(a, 0, 120, 14, 2);
    expect(recordOf(b, 0)).toEqual({ bestTime: 90, bestButtons: 14, buttonsTotal: 0, secret: false });
    expect(recordOf(b, 1)).toEqual({ bestTime: null, bestButtons: 0, buttonsTotal: 0, secret: false });
  });

  it('finire un livello apre il successivo, ma non oltre l\'ultimo', () => {
    const a = recordFinish(emptySave(), 0, 60, 5, 2);
    expect(a.unlocked).toBe(2);
    expect(recordFinish(a, 1, 80, 5, 2).unlocked).toBe(2);
  });
});

describe('vapore', () => {
  it('spinge in su chi cade dentro la colonna', () => {
    expect(steamVelocity(-15, 2, 20)).toBe(STEAM_RISE);
  });
  it('non frena chi sale già più in fretta', () => {
    expect(steamVelocity(14, 2, 20)).toBe(14);
  });
  it('si ferma in cima e sopra fa scendere piano', () => {
    expect(steamVelocity(-1, 20, 20)).toBe(0);
    expect(steamVelocity(-20, 24, 20)).toBeLessThan(0);
    expect(steamVelocity(-20, 24, 20)).toBeGreaterThan(-3);
  });
  it('la spinta cala avvicinandosi alla cima', () => {
    expect(steamVelocity(-5, 18, 20)).toBeLessThan(steamVelocity(-5, 15, 20));
  });
});

describe('filo della scia', () => {
  it('il filo lasciato in aria cade e si posa su ciò che sta sotto, o sul tavolo', () => {
    const trail = new ThreadTrail(80, 0.3);
    // Piattaforma a quota 0 per |x| < 1; fuori c'è solo il tavolo a -8.
    const probe = (p: THREE.Vector3, depth: number) => (Math.abs(p.x) < 1 && p.y >= 0 && p.y - depth <= 0 ? 0 : null);
    const dt = 1 / 60;
    // Un salto da x -0.5 a x 4: arco in aria, poi Spool resta fermo a terra lontano.
    for (let i = 0; i <= 60; i++) {
      const x = -0.5 + (4.5 * i) / 60;
      const y = Math.max(0, 3 * Math.sin((Math.PI * i) / 60));
      trail.update(new THREE.Vector3(x, y, 0), dt, probe, -8);
    }
    const foot = new THREE.Vector3(4, 0, 0);
    for (let i = 0; i < 180; i++) trail.update(foot, dt, probe, -8);
    const pos = trail.mesh.geometry.attributes.position!;
    const drawn = (trail.mesh.geometry.drawRange.count / 6 + 1) * 2;
    for (let v = 0; v < drawn - 2; v++) {
      const x = pos.getX(v);
      const y = pos.getY(v) - 0.02;
      // Nessun punto resta sospeso: o è sulla piattaforma (sopra di essa) o sul tavolo.
      if (Math.abs(x) < 0.9) expect(y).toBeCloseTo(0, 1);
      else if (Math.abs(x) > 1.1) expect(y).toBeCloseTo(-8, 1);
    }
  });
});

describe('impostazioni', () => {
  const store = (value: string | null) => ({ getItem: () => value });

  it('senza dati la sfocatura è accesa', () => {
    expect(readSettings(store(null))).toEqual(defaultSettings());
  });

  it('rilegge quello che ha scritto', () => {
    let saved: string | null = null;
    const mine = {
      ...defaultSettings(),
      depthOfField: false,
      ghost: false,
      effects: false,
      volume: 0.3,
      assist: true,
      autoCamera: false,
      threadColor: 2,
      lang: 'en' as const,
      keys: { ...DEFAULT_KEYS, jump: 'KeyJ', thread: 'Space' },
    };
    writeSettings({ setItem: (_k, v) => (saved = v) }, mine);
    expect(readSettings(store(saved))).toEqual(mine);
  });

  it('un dato rovinato torna ai valori predefiniti', () => {
    expect(readSettings(store('{rotto'))).toEqual(defaultSettings());
    expect(readSettings(store('{"depthOfField":"no"}'))).toEqual(defaultSettings());
    expect(readSettings(store('{"threadColor":9}'))).toEqual(defaultSettings());
    expect(readSettings(store('{"volume":7,"lang":"fr"}'))).toEqual(defaultSettings());
  });

  it('i salvataggi di prima degli effetti e dei tasti li prendono accesi e di partenza', () => {
    const old = readSettings(store('{"depthOfField":false,"ghost":true,"music":false,"autoCamera":true,"threadColor":1}'));
    expect(old).toEqual({ ...defaultSettings(), depthOfField: false, music: false, threadColor: 1 });
  });
});

describe('tasti', () => {
  it('un tasto già usato scambia i tasti delle due azioni', () => {
    const keys = rebind(DEFAULT_KEYS, 'jump', 'KeyE');
    expect(keys.jump).toBe('KeyE');
    expect(keys.thread).toBe('Space');
    expect(new Set(Object.values(keys)).size).toBe(Object.values(keys).length);
  });

  it('frecce ed Esc non si assegnano', () => {
    expect(rebind(DEFAULT_KEYS, 'jump', 'Escape')).toBe(DEFAULT_KEYS);
    expect(rebind(DEFAULT_KEYS, 'forward', 'ArrowUp')).toBe(DEFAULT_KEYS);
  });

  it('tasti salvati doppi o riservati tornano quelli di partenza', () => {
    expect(parseKeys({ ...DEFAULT_KEYS, jump: 'KeyE' })).toEqual(DEFAULT_KEYS);
    expect(parseKeys({ ...DEFAULT_KEYS, jump: 'Escape' })).toEqual(DEFAULT_KEYS);
    expect(parseKeys({ jump: 'KeyJ' })).toEqual({ ...DEFAULT_KEYS, jump: 'KeyJ' });
  });

  it('nomi brevi dei tasti', () => {
    expect(keyLabel('KeyW')).toBe('W');
    expect(keyLabel('Digit4')).toBe('4');
    expect(keyLabel('Space', { Space: 'Spazio' })).toBe('Spazio');
    expect(keyLabel('Semicolon')).toBe('Semicolon');
  });
});

describe('lingue', () => {
  it("l'inglese ha tutti i testi dell'italiano, e gli stessi segnaposto", () => {
    const holes = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    for (const key of Object.keys(STRINGS.it) as Key[]) {
      expect(STRINGS.en[key], key).toBeTruthy();
      expect(holes(STRINGS.en[key]), key).toEqual(holes(STRINGS.it[key]));
    }
  });

  it('riempie i segnaposto', () => {
    expect(format('it', 'imp.filo', { colore: 'blu' })).toBe('Filo: blu');
    expect(format('en', 'scheda.record', { tempo: '0:42', bottoni: 7 })).toBe('Best 0:42 · buttons 7');
  });

  it('sceglie la lingua dal browser: italiano a chi lo chiede, altrimenti inglese', () => {
    expect(detectLang(['it-IT', 'en'])).toBe('it');
    expect(detectLang(['de-DE', 'en-GB'])).toBe('en');
    expect(detectLang(['fr'])).toBe('en');
    expect(detectLang([])).toBe('en');
  });

  it('ogni livello ha nome e descrizione in tutte le lingue', async () => {
    // levels.ts importa three e il resto del gioco: basta leggere i testi dal sorgente.
    const { readFileSync } = await import('node:fs');
    const src = readFileSync('src/levels.ts', 'utf8');
    expect(src.match(/name: \{ it: '[^']+'|name: \{ it: "[^"]+"/g)?.length).toBe(6);
    expect(src.match(/, en: ['"][^'"]+['"] \}/g)?.length).toBe(12);
  });
});

describe('riepilogo del gioco', () => {
  it('somma tempi, medaglie, bottoni e bottoni d\'oro', () => {
    const times = [
      [50, 65, 100],
      [75, 95, 150],
    ] as const;
    let save = recordFinish(emptySave(), 0, 48, 20, 2, 23);
    expect(gameSummary(save, times).totalTime).toBeNull();
    expect(gameFinished(save, 2)).toBe(false);
    save = recordFinish(save, 1, 120, 21, 2, 21);
    save = recordSecret(save, 1);
    const summary = gameSummary(save, times);
    expect(summary.totalTime).toBe(168);
    expect(summary.medals).toEqual({ oro: 1, argento: 0, bronzo: 1 });
    expect(summary.secrets).toBe(1);
    expect([summary.buttons, summary.buttonsTotal]).toEqual([41, 44]);
    expect(gameFinished(save, 2)).toBe(true);
  });

  it('cancellare i progressi toglie record e fantasmi', () => {
    const items: Record<string, string> = { [SAVE_KEY]: '{}', [LEGACY_KEY]: '{}', fantasmi: '[]', altro: 'x' };
    eraseSave({ removeItem: (k) => delete items[k] }, ['fantasmi']);
    expect(items).toEqual({ altro: 'x' });
  });
});

describe('bottoni d\'oro', () => {
  it('si segnano per livello, restano dopo un traguardo e sbloccano un colore ciascuno', () => {
    let save = recordSecret(emptySave(), 2);
    save = recordFinish(save, 2, 50, 20, 3);
    expect(recordOf(save, 2).secret).toBe(true);
    expect(recordOf(save, 0).secret).toBe(false);
    expect(secretsFound(save)).toBe(1);
    expect(unlockedColors(secretsFound(save))).toBe(2);
    expect(unlockedColors(9)).toBe(THREAD_COLORS.length);
  });
});

describe('risoluzione dinamica', () => {
  /** Fa girare `seconds` secondi a `fps` fotogrammi al secondo; restituisce i cambi di pixel ratio. */
  const run = (res: DynamicResolution, fps: number, seconds: number): number[] => {
    const changes: number[] = [];
    for (let i = 0; i < fps * seconds; i++) {
      const r = res.update(1 / fps);
      if (r !== null) changes.push(r);
    }
    return changes;
  };

  it('parte da 1 e sale fino al massimo se il gioco regge i 60 fps', () => {
    const res = new DynamicResolution({ max: 2 });
    expect(res.pixelRatio).toBe(1);
    run(res, 60, 30);
    expect(res.pixelRatio).toBe(2);
  });

  it('su uno schermo a 1× non va mai oltre 1', () => {
    const res = new DynamicResolution({ max: 1 });
    expect(run(res, 60, 20)).toEqual([]);
    expect(res.pixelRatio).toBe(1);
  });

  it('scende quando gli fps crollano, ma non sotto il minimo', () => {
    const res = new DynamicResolution({ max: 2 });
    run(res, 20, 30);
    expect(res.pixelRatio).toBe(0.75);
  });

  it('uno scalino che non regge resta bloccato: niente altalena ogni secondo', () => {
    const res = new DynamicResolution({ max: 2 });
    // GPU che regge 1,25 ma non 1,5: a 1,5 si va a 40 fps.
    let changes = 0;
    for (let t = 0; t < 60 * 60; t++) {
      const fps = res.pixelRatio > 1.25 ? 40 : 60;
      if (res.update(1 / fps) !== null) changes++;
    }
    expect(res.pixelRatio).toBeLessThanOrEqual(1.5);
    // In un minuto: qualche tentativo con attese che raddoppiano (5, 10, 20, 40 s), non decine.
    expect(changes).toBeLessThanOrEqual(10);
  });

  it('ignora gli intoppi (tab nascosta, caricamento)', () => {
    const res = new DynamicResolution({ max: 2 });
    for (let i = 0; i < 5; i++) expect(res.update(2)).toBeNull();
    expect(res.pixelRatio).toBe(1);
  });
});

describe('ascensore', () => {
  const k = { low: 3, up: 4.5, high: 2.5, down: 2 };

  it("l'ascensore del livello 2 non accelera più della gravità di Spool", () => {
    // Accelerazione numerica massima sulla corsa vera (43 unità): se supera la gravità, chi sta sopra si stacca.
    const lift = { low: 3, up: 4, high: 2.5, down: 3.5 };
    const h = 1 / 240;
    let worst = 0;
    for (let t = h; t < liftPeriod(lift); t += h) {
      const a = (21.5 * (liftWave(t + h, lift) - 2 * liftWave(t, lift) + liftWave(t - h, lift))) / (h * h);
      worst = Math.max(worst, Math.abs(a));
    }
    expect(worst).toBeLessThan(DEFAULT_MOVE.gravity);
  });

  it('sosta in basso e in alto per le durate date', () => {
    for (const t of [0, 1, 2.99]) expect(liftWave(t, k)).toBe(-1);
    for (const t of [7.5, 8.5, 9.99]) expect(liftWave(t, k)).toBe(1);
  });

  it('si muove senza salti e ricomincia uguale', () => {
    let prev = liftWave(0, k);
    for (let t = 0.01; t < 2 * liftPeriod(k); t += 0.01) {
      const y = liftWave(t, k);
      expect(Math.abs(y - prev)).toBeLessThan(0.02);
      prev = y;
    }
    expect(liftWave(1.3 + liftPeriod(k), k)).toBeCloseTo(liftWave(1.3, k));
    expect(liftWave(-1, k)).toBeCloseTo(liftWave(liftPeriod(k) - 1, k));
  });

  it('a metà salita è a metà strada', () => {
    expect(liftWave(3 + 2.25, k)).toBeCloseTo(0);
  });
});

describe('comandi touch', () => {
  it('la levetta: zona morta, spinta proporzionale, corsa solo al bordo, y in avanti verso l\'alto', () => {
    expect(stickVector(5, 0, 56)).toEqual({ x: 0, y: 0, run: false });
    const half = stickVector(0, -28, 56);
    expect(half.x).toBeCloseTo(0);
    expect(half.y).toBeGreaterThan(0.3);
    expect(half.y).toBeLessThan(0.5);
    expect(half.run).toBe(false);
    const full = stickVector(200, 0, 56);
    expect(full.x).toBeCloseTo(1);
    expect(full.run).toBe(true);
  });

  it('il campo visivo si allarga solo in verticale, fino a un massimo', () => {
    expect(verticalFov(16 / 9)).toBe(55);
    expect(verticalFov(1)).toBeGreaterThan(55);
    expect(verticalFov(390 / 844)).toBe(90);
    // In verticale si vede più di prima ai lati.
    const horizontal = (v: number, aspect: number) => (2 * Math.atan(Math.tan((v * Math.PI) / 360) * aspect) * 180) / Math.PI;
    expect(horizontal(verticalFov(390 / 844), 390 / 844)).toBeGreaterThan(1.7 * horizontal(55, 390 / 844));
  });
});

describe('arco del salto', () => {
  /** Salto in corsa tenuto premuto sul piano: altezza massima, tempo in aria, lunghezza e velocità all'arrivo. */
  function arc(p = DEFAULT_MOVE) {
    const dt = 1 / 60;
    const held: MoveInput = { dirX: 1, dirZ: 0, run: true, jumpPressed: false, jumpHeld: true };
    let s = stepMovement({ ...restState(), vx: p.runSpeed }, { ...held, jumpPressed: true }, true, dt, p).state;
    let y = 0, x = 0, t = 0, top = 0;
    for (;;) {
      y += s.vy * dt;
      x += s.vx * dt;
      t += dt;
      top = Math.max(top, y);
      if (y < 0) return { top, t, x, landing: s.vy };
      s = stepMovement(s, held, false, dt, p).state;
    }
  }

  it('si scende più in fretta, ma altezza e lunghezza restano quelle su cui sono fatti i livelli', () => {
    const now = arc();
    const symmetric = arc({ ...DEFAULT_MOVE, fallGravity: 1, apexHang: 1 });
    expect(now.top).toBeCloseTo(symmetric.top, 5);
    expect(Math.abs(now.x - symmetric.x)).toBeLessThan(0.2);
    expect(now.landing).toBeLessThan(symmetric.landing * 1.15);
  });
});

describe('zona morta delle levette', () => {
  it('si misura sul raggio: una diagonale leggera non viene tagliata né incollata a un asse', async () => {
    const { radialDeadzone } = await import('../src/logic/stick');
    // 0,15 per asse sta sotto una zona morta di 0,18 asse per asse, ma la spinta in diagonale è 0,21.
    const diagonal = radialDeadzone(0.15, 0.15, 0.18);
    expect(diagonal.x).toBeGreaterThan(0);
    expect(diagonal.x).toBeCloseTo(diagonal.y, 10);
    // Una levetta quasi tutta di lato non perde la piccola componente in avanti.
    expect(radialDeadzone(0.9, 0.12, 0.18).y).toBeGreaterThan(0);
    expect(radialDeadzone(0.1, 0.1, 0.18)).toEqual({ x: 0, y: 0 });
    // Dal bordo della zona morta la spinta riparte da 0 e sul bordo vale 1, anche negli angoli dove i gamepad superano 1.
    expect(Math.hypot(...Object.values(radialDeadzone(0.19, 0, 0.18)))).toBeLessThan(0.02);
    expect(Math.hypot(...Object.values(radialDeadzone(1, 1, 0.18)))).toBeCloseTo(1, 10);
  });
});
