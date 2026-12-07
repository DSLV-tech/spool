# Spool — stack tecnologico

Platform 3D che si gioca nel browser, su desktop e console via gamepad.

## Gioco

| Parte | Scelta | Perché |
|---|---|---|
| Linguaggio | **TypeScript strict** | Come negli altri progetti; i bug dei giochi stanno nei casi limite e i tipi ne prendono molti. |
| Build e dev server | **Vite** | Avvio istantaneo, hot reload, build statica pronta per GitHub Pages. |
| Rendering 3D | **three.js** (diretto, senza React) | Il ciclo di gioco gira a 60 fps fuori da React: niente riconciliazione per frame, controllo totale sull'ordine di aggiornamento (input → fisica → camera → render). |
| Fisica | **Rapier** (`@dimforge/rapier3d`, WASM in un file a parte) | Character controller cinematico già pronto (pendenze, gradini, aggancio a piattaforme mobili), giunti *rope* per il filo di Spool, deterministica e veloce. |
| Collisioni camera | Raycast di Rapier | La camera in terza persona non entra nei muri; niente libreria in più. |
| Input | Tastiera + **Gamepad API** native | Nessuna dipendenza; mappa unica di azioni (salta, filo, corsa). |
| HUD e menu | **DOM + CSS** sopra il canvas | Testo nitido, accessibile, facile da animare; nessun UI in WebGL. |
| Stato di gioco | Modulo TypeScript proprio (livello, vite, bottoni raccolti) | È piccolo: Zustand o Redux non servono senza React. |
| Salvataggio | `localStorage` | Progressi e impostazioni; nessun server. |
| Audio | **Web Audio API**, effetti sintetizzati nel codice | Nessun file audio e nessun servizio esterno. |

## Asset

| Parte | Scelta |
|---|---|
| Modelli 3D | **Blender da script Python** (`blender/build_props.py`) → un solo **GLB** con gli oggetti della sartoria, come in Dominio e Radura. La disposizione del livello e i collider stanno nel codice TypeScript: il gioco posa e scala gli oggetti di Blender. |
| Compressione | **gltf-transform** (Meshopt + texture KTX2/WebP) | Download leggeri, caricamento rapido. |
| Illustrazioni 2D | **Gemini** (titolo, icone HUD, texture di stoffa) | Regola già in uso: gli asset li disegna Gemini, il codice li segue. |

## Qualità

| Parte | Scelta |
|---|---|
| Test di logica | **Vitest** (movimento, salto con coyote time, raccolta, salvataggio) |
| Test end-to-end | **Playwright** in Chrome: carica il livello, simula input, controlla che si arrivi al traguardo |
| Lint | ESLint + `typescript-eslint` |
| Prestazioni | Obiettivo 60 fps su un portatile integrato; `renderer.info` e un pannello fps in modalità sviluppo |

## Pubblicazione

**GitHub Pages** con GitHub Actions a ogni push su `main`, come Codalume. Tutto statico: nessun backend.

## Cosa resta fuori (per ora)

- Mobile con controlli touch: si aggiunge dopo, l'architettura degli input lo permette.
- Multiplayer, classifiche online, editor di livelli.
- Motori come Godot o Unity: con Godot il web export pesa di più e si perde l'integrazione con il resto dei tuoi progetti web.
