import { test, expect } from '@playwright/test';

test('5,000 synthetic tenders: measure initial list rendering and full-text search', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(async () => {
    const database = await new Promise((resolve, reject) => {
      const request = indexedDB.open('ippm-local', 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const snapshot = {
        version: 4,
        createdAt: '2026-12-14T08:00:00.000Z',
        tenders: Array.from({ length: 5000 }, (_, index) => ({
          id: 'synthetic-5k-' + index,
          title: index === 4999 ? 'UNIKÁTNÍ VYHLEDÁVACÍ CÍL 5000' : 'Syntetická zakázka na údržbu zeleně ' + index,
          authority: 'Syntetický zadavatel ' + (index % 100),
          description: 'Syntetický záznam pro měření seznamu a hledání.',
          cpv: ['77310000'],
          valueCzk: 125000 + index,
          deadline: '2027-06-30',
          url: 'https://example.test/tender/' + index,
          source: 'SYNTHETIC TEST',
          seen: true,
          archived: false,
          firstSeenAt: '2026-12-01T08:00:00.000Z',
          lastChangedAt: '2026-12-01T08:00:00.000Z'
        })),
        savedFilters: [],
        settings: {
          cpv: ['77310000','77300000','77340000','77211600','77314000','77312000','77211400','77211500'],
          keywords: ['sečení trávy','kosení','údržba zeleně'],
          negative: [], minValue: 50000, maxValue: 50000000,
          regions: [], theme: 'auto'
        },
        events: []
      };
      await new Promise((resolve, reject) => {
        const tx = database.transaction('kv', 'readwrite');
        tx.objectStore('kv').put(snapshot, 'database');
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
    } finally { database.close(); }
  });

  await page.reload();
  await page.evaluate(() => { window.__listStartedAt = performance.now(); });
  await page.locator('nav button[data-page="tenders"]').click();
  await expect(page.locator('.result-summary')).toContainText('5000 odpovídajících zakázek');
  const listMs = await page.evaluate(() => performance.now() - window.__listStartedAt);

  await page.evaluate(() => { window.__searchStartedAt = performance.now(); });
  await page.locator('#search').fill('UNIKÁTNÍ VYHLEDÁVACÍ CÍL 5000');
  await expect(page.locator('.result-summary')).toContainText('1 odpovídajících zakázek');
  const searchMs = await page.evaluate(() => performance.now() - window.__searchStartedAt);

  console.log('5,000-record list render: ' + listMs.toFixed(1) + ' ms; search: ' + searchMs.toFixed(1) + ' ms');
  expect(listMs).toBeLessThan(10000);
  expect(searchMs).toBeLessThan(5000);
});
