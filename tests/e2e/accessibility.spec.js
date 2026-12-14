import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

async function expectNoSeriousAxeViolations(page, context) {
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  const serious = results.violations.filter(item => ['critical', 'serious'].includes(item.impact));
  expect(
    serious.map(item => ({
      id: item.id,
      impact: item.impact,
      description: item.description,
      nodes: item.nodes.map(node => ({ target: node.target, summary: node.failureSummary }))
    })),
    `axe-core WCAG findings in ${context}`
  ).toEqual([]);
}

test('initial overview has no critical or serious WCAG 2.1 A/AA violations', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('header.app-header')).toBeVisible();
  await expectNoSeriousAxeViolations(page, 'Přehled');
});

test('settings screen has no critical or serious WCAG 2.1 A/AA violations', async ({ page }) => {
  await page.goto('/');
  await page.locator('nav button[data-page="settings"]').click();
  await expect(page.locator('#app')).toContainText('O aplikaci');
  await expectNoSeriousAxeViolations(page, 'Nastavení');
});

test('import screen has no critical or serious WCAG 2.1 A/AA violations', async ({ page }) => {
  await page.goto('/');
  await page.locator('nav button[data-page="data"]').click();
  await expect(page.locator('#paste')).toBeVisible();
  await expectNoSeriousAxeViolations(page, 'Import');
});
