import { test, expect, type Page } from '@playwright/test';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const quick = async (page: Page) => {
  await page.goto('/');
  await button(page, 'Quick 4 · 40 life').click();
  await expect(page.getByTestId('life-0')).toHaveText('40');
};

test('touch, mouse and keyboard each change life once, including a zero-detail touch click', async ({
  page,
}) => {
  await quick(page);
  const minus = button(page, "Decrease Player 1's life");
  const life = page.getByTestId('life-0');
  await minus.tap();
  await expect(life).toHaveText('39');
  // Reproduce the extra compatibility click even on engines that normally send detail 1.
  await minus.evaluate((el) => {
    el.dispatchEvent(new PointerEvent('click', { bubbles: true, pointerType: 'touch', detail: 0 }));
  });
  await minus.click();
  await expect(life).toHaveText('38');
  await minus.press('Enter');
  await expect(life).toHaveText('37');
  await minus.press('Space');
  await expect(life).toHaveText('36');
  await page.getByText('Saved here', { exact: true }).waitFor();
  await page.reload();
  await expect(life).toHaveText('36');
});

test('the shared life preview agrees with apply, bounds and undo', async ({ page }) => {
  await page.goto('/');
  await button(page, 'Two-Headed Giant · 2 vs 2').click();
  await button(page, 'Utilities').click();
  await button(page, 'Group life change').click();
  await page.getByRole('combobox', { name: 'Caster', exact: true }).selectOption({ label: 'Player 1' });
  const loss = page.getByRole('spinbutton', { name: 'Life lost per selected opponent', exact: true });
  await loss.fill('999999');
  const apply = button(page, 'Apply to 2 opponents');
  await expect(apply).toBeDisabled();
  await loss.fill('3');
  const preview = page.getByRole('region', { name: 'Life change preview' });
  await expect(preview.locator('li')).toHaveCount(2);
  await expect(preview).toContainText('30 → 24');
  await apply.click();
  await expect(page.locator('.life-total')).toHaveText(['30', '30', '24', '24']);
  await button(page, 'Undo').click();
  await expect(page.locator('.life-total')).toHaveText(['30', '30', '30', '30']);
});

test('portrait fits eight seats with 44px targets and advances past the eliminated holder', async ({
  page,
}) => {
  await page.goto('/');
  await button(page, 'Set up a game').click();
  await button(page, '8').click();
  await button(page, 'Let’s play').click();
  await button(page, 'Utilities').click();
  await page.getByRole('checkbox', { name: 'Turn tracking' }).check();
  await page.getByRole('combobox', { name: 'Current player' }).selectOption({ label: 'Player 2' });
  await button(page, 'Close A little luck & magic').click();
  await expect(page.locator('.active-turn')).toContainText('Player 2');
  await page.evaluate(() => document.fonts.ready);
  const measurements = await page.locator('.board').evaluate((board) => ({
    overflow: board.scrollHeight - board.clientHeight,
    small: [...board.querySelectorAll('button')]
      .filter((el) => {
        const b = el.getBoundingClientRect();
        return b.width < 43.9 || b.height < 43.9;
      })
      .map((el) => el.className),
  }));
  expect(measurements.overflow).toBeLessThanOrEqual(1);
  expect(measurements.small).toEqual([]);
  await button(page, 'Player 2 details').click();
  await button(page, 'Eliminate player').click();
  await button(page, 'Confirm').click();
  await button(page, 'Close Player 2').click();
  await button(page, 'Next turn').click();
  await expect(page.locator('.active-turn')).toContainText('Player 3');
});

test('own commander damage is explicit, updates progress and can be undone', async ({ page }) => {
  await quick(page);
  const damage = page.locator('[data-status="commander-damage"]').first();
  await damage.click();
  await page.getByRole('checkbox', { name: 'Damage from my own commander' }).check();
  await button(page, 'Player 1: Commander 1, 0 damage recorded').click();
  await page.getByRole('spinbutton', { name: 'Damage amount', exact: true }).fill('7');
  await button(page, 'Apply damage').click();
  await expect(page.getByTestId('life-0')).toHaveText('33');
  await expect(damage.locator('.damage-progress')).toHaveCount(1);
  await button(page, 'Undo').click();
  await expect(damage.locator('.damage-progress')).toHaveCount(0);
  await expect(page.getByTestId('life-0')).toHaveText('40');
});

test('two pinned utilities survive reload without duplicate shortcuts', async ({ page }) => {
  await quick(page);
  await button(page, 'Utilities').click();
  await page.locator('.utility-pins summary').click();
  await page.getByRole('checkbox', { name: 'Dungeons', exact: true }).check();
  await page.getByRole('checkbox', { name: 'Planechase', exact: true }).check();
  await expect(page.getByRole('checkbox', { name: 'Flip a coin', exact: true })).toBeDisabled();
  await page.reload();
  await button(page, 'Utilities').click();
  const shortcuts = page.locator('.utility-grid button');
  await expect(shortcuts).toHaveCount(6);
  await expect(shortcuts.first()).toContainText('Dungeons');
  await expect(shortcuts.nth(1)).toContainText('Planechase');
});

test('effects off stops the victory rays and team corrections keep both winners', async ({ page }) => {
  await page.goto('/');
  await button(page, 'Display & browser settings').click();
  await page.getByRole('combobox', { name: 'Effects', exact: true }).selectOption('off');
  await button(page, 'Close Your table, your way').click();
  await button(page, 'Two-Headed Giant · 2 vs 2').click();
  await button(page, 'Player 3 details').click();
  await button(page, 'Eliminate player').click();
  await button(page, 'Confirm').click();
  const card = page.locator('.victory-card');
  await expect(card).toBeVisible();
  expect(await card.evaluate((el) => getComputedStyle(el, '::before').animationName)).toBe('none');
  await button(page, 'End game').click();
  await button(page, 'Playgroup stats').click();
  await page.getByText('Recorded games', { exact: false }).click();
  const result = page.locator('.stat-record-actions select');
  await result.selectOption({ label: 'Team B · Player 3 & Player 4' });
  await expect(page.locator('.stat-record > strong')).toContainText('Player 3 & Player 4 won');
  await expect(result.locator('option')).toHaveCount(4);
});
