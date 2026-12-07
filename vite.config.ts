import { defineConfig } from 'vite';
import wasm from 'vite-plugin-wasm';

// base relativa: la build funziona anche da una sottocartella di GitHub Pages.
// wasm: Rapier importa il suo .wasm come modulo ES; il plugin lo serve come file a parte.
export default defineConfig({ base: './', plugins: [wasm()] });
