import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { settleForAudit } from './helpers.js';

test('the regular table starts again in one tap, even after a quick default game', async ({ page }) => {
  await page.goto('/');
  const again = page.getByRole('button', { name: /^Same table again/ });
  const home = async () => {
    await page.getByRole('button', { name: 'Game menu', exact: true }).click();
    await page.getByRole('button', { name: 'Back to home', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Quick 4 · 40 life', exact: true })).toBeVisible();
  };
  await expect(again).toHaveCount(0);
  await page.getByRole('button', { name: 'Set up a game', exact: true }).click();
  await page.getByText('Names, colors & commanders', { exact: false }).click();
  await page.getByLabel('Seat 1 name', { exact: true }).fill('Mira');
  await page.getByRole('button', { name: 'Let’s play', exact: true }).click();
  await page.getByRole('button', { name: "Decrease Mira's life", exact: true }).click();
  await expect(page.getByTestId('life-0')).toHaveText('39');
  await home();
  await page.getByRole('button', { name: 'Quick 2 · 20 life', exact: true }).click();
  await expect(page.getByTestId('life-0')).toHaveText('20');
  await expect(page.getByText('Saved here', { exact: true })).toBeVisible();
  await page.reload();
  await home();
  await expect(again).toHaveAccessibleName(/Mira, Player 2, Player 3, Player 4 · 40 life/);
  await settleForAudit(page);
  const audit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(audit.violations.map((violation) => violation.id)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await again.click();
  await expect(page.getByRole('button', { name: 'Mira details', exact: true })).toBeVisible();
  await expect(page.getByTestId('life-0')).toHaveText('40');
  await expect(page.getByTestId('life-3')).toHaveText('40');
});
