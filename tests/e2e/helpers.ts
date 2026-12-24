import { expect, type Page } from '@playwright/test';

/**
 * Wait until nothing on the page is mid-transition before an accessibility audit.
 * Dialogs and sheets fade in, and axe measures colour contrast on whatever opacity
 * it finds, so a slow runner can report a false `color-contrast` violation.
 */
export async function settleForAudit(page: Page) {
  await page.bringToFront();
  await expect(page.locator('html')).not.toHaveAttribute('data-hidden', 'true');
  for (const dialog of await page.getByRole('dialog').all()) await expect(dialog).toHaveCSS('opacity', '1');
}

/**
 * Skip the dice animation if it is still running, then wait for the result.
 * On a slow runner the roll can settle while the click is in flight, which
 * removes the Skip button; that is the same end state, so it is not an error.
 */
export async function finishDiceRoll(page: Page) {
  const skip = page.getByRole('button', { name: 'Skip animation', exact: true });
  const back = page.getByRole('button', { name: 'Back to game', exact: true });
  await expect(skip.or(back)).toBeVisible();
  if (await skip.isVisible())
    await skip.click({ timeout: 5000 }).catch(async (error: unknown) => {
      if (await skip.isVisible()) throw error;
    });
  await expect(back).toBeVisible();
}
