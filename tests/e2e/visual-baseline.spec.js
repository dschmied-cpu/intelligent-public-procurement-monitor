import { test, expect } from '@playwright/test';

test('five principal screens match their approved visual baselines', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'webkit-iphone', 'Desktop visual baselines are maintained in Chromium and WebKit.');
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  await expect(page.locator('nav button[data-page="tenders"]')).toBeVisible();

  const screens = [
    { id: 'overview', page: null },
    { id: 'tenders', page: 'tenders' },
    { id: 'inbox', page: 'new' },
    { id: 'settings', page: 'settings', mask: ['#cloudStatus'] },
    { id: 'data-import', page: 'data', mask: ['#monitoringHealth', '#liveStatus', '#tedStatus'] }
  ];

  for (const screen of screens) {
    if (screen.page) {
      await page.locator(`nav button[data-page="${screen.page}"]`).click();
      await expect(page.locator('main')).toBeVisible();
    }
    await expect(page.locator('main')).toHaveScreenshot(`${screen.id}.png`, {
      fullPage: false,
      animations: 'disabled',
      caret: 'hide',
      scale: 'css',
      maxDiffPixelRatio: 0.015,
      mask: (screen.mask || []).map(selector => page.locator(selector))
    });
  }
});
