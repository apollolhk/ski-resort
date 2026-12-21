import { expect, test } from '@playwright/test';

test.use({ channel: 'chrome', viewport: { width: 1440, height: 900 } });

test('Winter guided run, hotel and Ski Lab round trip', async ({ page }) => {
  test.setTimeout(90000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(process.env.RESORT_URL || 'http://127.0.0.1:5174/');
  const ready = () => expect(page.locator('body')).toHaveAttribute('data-ready', '1', { timeout: 25000 });
  await ready();
  await expect(page.locator('#badge')).toHaveText('H1');
  await page.locator('#primaryGo').click();
  await expect(page.locator('#speed')).toHaveText(/^[1-9]/, { timeout: 12000 });
  await page.locator('#lift').click();
  await expect(page.locator('#launch')).toContainText('搭乘纜車');
  await page.locator('#launch').click();
  await expect(page.locator('#auto')).toContainText('直接到站');
  await page.locator('#auto').click();
  await page.keyboard.press('KeyO');
  await expect(page.locator('#primaryGo')).toContainText('進入飯店');
  await page.locator('#help').click();
  await page.getByRole('link', { name: /Ski Lab/ }).click();
  await expect(page.locator('.trail-map')).toBeVisible({ timeout: 20000 });
  await page.getByRole('button', { name: '苗場 360' }).click();
  await ready();
  expect(errors).toEqual([]);
});
