import { defineConfig } from '@playwright/test';

// Collaudo end-to-end: il bot gioca il livello nel Chrome installato sul computer (nessun browser da scaricare).
export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.e2e.ts',
  timeout: 120_000,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:5180',
    channel: 'chrome',
    headless: true,
    viewport: { width: 1280, height: 720 },
    // I testi del collaudo sono in italiano: senza, il gioco sceglierebbe l'inglese del browser.
    locale: 'it-IT',
  },
  webServer: {
    // --bypass-lock: può girare accanto a un `npm run dev` già aperto, su un'altra porta.
    command: 'npx vite --port 5180 --strictPort --bypass-lock',
    url: 'http://localhost:5180',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
