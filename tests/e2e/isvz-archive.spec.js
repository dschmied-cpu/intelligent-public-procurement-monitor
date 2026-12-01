import { test, expect } from '@playwright/test';

test('ISVZ proxy streams a real partial ZIP response to the browser', async ({ page }) => {
  await page.goto('/');
  const result = await page.evaluate(async () => {
    const now = new Date();
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 2, 1));
    const month = String(date.getUTCMonth() + 1).padStart(2, '0');
    const archiveMonth = date.getUTCFullYear() + '-' + month;
    const url = 'https://frwzuqwcugghpiysxfbo.supabase.co/functions/v1/isvz-archive?month=' + archiveMonth;
    const response = await fetch(url, { headers: { Range: 'bytes=0-31' }, cache: 'no-store', signal: AbortSignal.timeout(15000) });
    const bytes = new Uint8Array(await response.arrayBuffer());
    return {
      status: response.status,
      contentType: response.headers.get('content-type'),
      contentRange: response.headers.get('content-range'),
      contentDisposition: response.headers.get('content-disposition'),
      prefix: Array.from(bytes.slice(0, 4))
    };
  });

  expect(result.status).toBe(206);
  expect(result.contentType).toContain('application/zip');
  expect(result.contentRange).toMatch(/^bytes 0-31\//);
  expect(result.contentDisposition).toMatch(/^attachment; filename="VZ-\d{2}-\d{4}\.zip"$/);
  expect(result.prefix).toEqual([0x50, 0x4b, 0x03, 0x04]);
});
