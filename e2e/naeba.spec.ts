import { test, expect } from '@playwright/test';

test.use({ channel: 'chrome', viewport: { width: 1440, height: 900 } });

test('Naeba runs, manual takeover and switching out of replay', async ({ page }) => {
  test.setTimeout(90000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', msg => {
    if (msg.type() === 'error' || msg.text().includes('INVALID_OPERATION')) errors.push(msg.text());
  });
  await page.goto('http://127.0.0.1:5174/?resort=naeba');
  await expect(page.locator('.trail-map')).toBeVisible({ timeout: 20000 });
  for (const code of ['F1', 'B2', 'E1', 'A1']) {
    await page.getByRole('button', { name: new RegExp(code) }).click();
    await expect(page.locator('.hud-trail-badge')).toContainText(code);
    await expect(page.locator('.hud-speed-val')).toHaveText(/^[1-9]/);
  }
  const demo = page.getByLabel('Ski Lab 動作示範');
  await demo.selectOption('carve');
  await expect(page.locator('.drill-progress')).toBeVisible();
  await expect(page.locator('.hud-technique-name')).toContainText('刻滑', { timeout: 9000 });
  await page.keyboard.down('KeyA');
  await expect(demo).toHaveValue('free');
  await page.keyboard.up('KeyA');
  await page.keyboard.press('Tab');
  await expect(page.locator('.hud-replay-bar')).toBeVisible();
  await page.getByText('經典雪場').click();
  await expect(page.locator('.hud-replay-bar')).toBeHidden();
  await expect(page.locator('.trail-map')).toBeHidden();
  await page.getByText('苗場王子').click();
  await expect(page.locator('.hud-trail-badge')).toContainText('F1');
  await expect(page.locator('.hud-speed-val')).toHaveText(/^[1-9]/);
  expect(errors).toEqual([]);
});
