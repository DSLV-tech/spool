import { expect, test, type Page } from '@playwright/test';
import type { BotReport } from '../src/dev/bot';

type DevWindow = Window & { __spool?: { bot(level: number): BotReport } };

/** Il bot gioca il livello e deve arrivare al ditale d'oro con tutti i bottoni, senza cadute. */
async function playLevel(page: Page, level: number, heading = "Ditale d'oro!", wait = 5_000): Promise<void> {
  const report = await page.evaluate((i) => (window as DevWindow).__spool!.bot(i), level);
  const diary = report.log.join('\n');
  expect(report.failedAt, diary).toBeNull();
  expect(report.finished, diary).toBe(true);
  expect(report.falls, diary).toBe(0);
  expect(report.missing, diary).toEqual([]);
  await expect(page.getByRole('heading', { name: heading })).toBeVisible({ timeout: wait });
}

test('il bot finisce i sei livelli, e ognuno sblocca il successivo', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });

  await page.goto('/');
  // Si parte dal menu iniziale: partita nuova, "Gioca" dal primo livello; "Livelli" apre i cartellini.
  await expect(page.locator('#inizio-gioca')).toContainText('Gioca1 · La sartoria', { timeout: 30_000 });
  await page.getByRole('button', { name: 'Livelli', exact: true }).click();
  // Il menu dei livelli compare solo quando fisica e modelli Blender sono caricati.
  const first = page.getByRole('button', { name: /La sartoria/ });
  const second = page.getByRole('button', { name: /La macchina da cucire/ });
  const third = page.getByRole('button', { name: /L'asse da stiro/ });
  const fourth = page.getByRole('button', { name: /La scatola da cucito/ });
  const fifth = page.getByRole('button', { name: /Il manichino/ });
  const sixth = page.getByRole('button', { name: /Il ditale d'oro/ });
  await expect(first).toBeEnabled({ timeout: 30_000 });
  // Partita nuova: dal secondo livello in poi sono bloccati.
  for (const level of [second, third, fourth, fifth, sixth]) await expect(level).toBeDisabled();
  await page.waitForFunction(() => (window as DevWindow).__spool !== undefined);

  await playLevel(page, 0);
  await expect(page.getByRole('button', { name: 'Livello successivo' })).toBeVisible();

  await playLevel(page, 1);
  await expect(page.getByRole('button', { name: 'Livello successivo' })).toBeVisible();

  await playLevel(page, 2);
  await expect(page.getByRole('button', { name: 'Livello successivo' })).toBeVisible();

  await playLevel(page, 3);
  await expect(page.getByRole('button', { name: 'Livello successivo' })).toBeVisible();

  await playLevel(page, 4);
  await expect(page.getByRole('button', { name: 'Livello successivo' })).toBeVisible();
  await expect(page.locator('#fine-gioco')).toBeHidden();

  // L'ultimo livello: prima la festa attorno al ditale (4,5 s), poi la vittoria.
  await playLevel(page, 5, "Il ditale d'oro è tuo!", 15_000);
  await expect(page.locator('#fine-gioco')).toContainText('Spool ha attraversato tutta la sartoria');
  // Era l'ultimo livello: niente "Livello successivo", ma i titoli di coda con il riepilogo della partita.
  await expect(page.getByRole('button', { name: 'Livello successivo' })).toBeHidden();
  await page.locator('#vittoria').getByRole('button', { name: 'Titoli di coda' }).click();
  await expect(page.getByRole('heading', { name: 'Il viaggio di Spool' })).toBeVisible();
  await expect(page.locator('#fine-tabella tbody tr')).toHaveCount(6);
  await expect(page.locator('#fine-totali')).toContainText('Tempo totale');
  await page.getByRole('button', { name: 'Torna ai livelli' }).click();
  // Dal menu, tutti i livelli hanno un record.
  for (const level of [first, second, third, fourth, fifth, sixth]) {
    await expect(level).toBeEnabled();
    await expect(level).toContainText('Record');
  }

  expect(errors).toEqual([]);
});
