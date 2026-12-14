import { test, expect } from '@playwright/test';

test('automatic theme follows system changes and explicit light remains respected', async ({ page }) => {
  await page.goto('/');
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.locator('nav button[data-page="settings"]').click();
  await page.locator('#theme').selectOption('auto');
  await page.locator('[data-action="saveSettings"]').click();
  await expect(page.locator('body')).toHaveAttribute('data-theme', 'auto');
  await expect.poll(() => page.locator('body').evaluate(el => getComputedStyle(el).getPropertyValue('--bg').trim())).toBe('#111915');

  await page.emulateMedia({ colorScheme: 'light' });
  await expect.poll(() => page.locator('body').evaluate(el => getComputedStyle(el).getPropertyValue('--bg').trim())).not.toBe('#111915');

  await page.emulateMedia({ colorScheme: 'dark' });
  await page.locator('nav button[data-page="settings"]').click();
  await page.locator('#theme').selectOption('light');
  await page.locator('[data-action="saveSettings"]').click();
  await expect(page.locator('body')).toHaveAttribute('data-theme', 'light');
  await expect.poll(() => page.locator('body').evaluate(el => getComputedStyle(el).getPropertyValue('--bg').trim())).not.toBe('#111915');
});

test('tender search is debounced and preserves focus and cursor', async ({ page }) => {
  await page.goto('/');
  await page.locator('nav button[data-page="data"]').click();
  await page.locator('#paste').fill(JSON.stringify([
    { title: 'Arboristické ošetření stromů – Tábor', authority: 'Město Tábor', cpv: ['77340000'], location: 'Jihočeský kraj' },
    { title: 'Sečení travních porostů – Písek', authority: 'Město Písek', cpv: ['77310000'], location: 'Jihočeský kraj' }
  ]));
  await page.locator('[data-action="preview"]').click();
  await expect(page.locator('#preview')).toContainText('Náhled');
  await page.getByRole('button', { name: 'Potvrdit import' }).click();
  await page.locator('nav button[data-page="tenders"]').click();

  const search = page.locator('#search');
  await search.fill('Arbor');
  await expect(page.getByRole('button', { name: 'Arboristické ošetření stromů – Tábor', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sečení travních porostů – Písek', exact: true })).toHaveCount(0);
  await expect(search).toBeFocused();
  await expect(search).toHaveValue('Arbor');
  await expect.poll(() => search.evaluate(el => el.selectionStart)).toBe(5);
});


test('tender list paginates, loads more, and resets after search and filter changes', async ({ page }) => {
  await page.goto('/');
  const records = Array.from({ length: 25 }, (_, index) => ({
    title: `Tender pagination test ${String(index + 1).padStart(2, '0')}`,
    authority: 'Testovací zadavatel',
    description: 'Údržba zeleně a sečení travních porostů',
    cpv: ['77310000'],
    location: 'Jihočeský kraj',
    url: `https://example.test/tender/${index + 1}`
  }));

  await page.locator('nav button[data-page="data"]').click();
  await page.locator('#paste').fill(JSON.stringify(records));
  await page.locator('[data-action="preview"]').click();
  await page.getByRole('button', { name: 'Potvrdit import' }).click();
  await page.locator('nav button[data-page="tenders"]').click();

  await expect(page.locator('#tenderResults article')).toHaveCount(20);
  await expect(page.locator('.result-summary')).toContainText('zobrazeno 20 z 25');
  await page.getByRole('button', { name: 'Načíst dalších 5 zakázek' }).click();
  await expect(page.locator('#tenderResults article')).toHaveCount(25);
  await expect(page.locator('[data-action="loadMore"]')).toHaveCount(0);

  await page.locator('#search').fill('Tender pagination test 25');
  await expect(page.locator('#tenderResults article')).toHaveCount(1);
  await expect(page.locator('.result-summary')).toContainText('zobrazeno 1 z 1');

  await page.locator('#search').fill('Tender pagination test');
  await expect(page.locator('#tenderResults article')).toHaveCount(20);
  await expect(page.locator('.result-summary')).toContainText('zobrazeno 20 z 25');
  await page.locator('#regionFilter').selectOption('Jihočeský kraj');
  await expect(page.locator('#tenderResults article')).toHaveCount(20);
  await expect(page.locator('.result-summary')).toContainText('zobrazeno 20 z 25');
  await page.locator('#sort').selectOption('deadline');
  await expect(page.locator('#sort')).toHaveValue('deadline');
  await expect(page.locator('#regionFilter')).toHaveValue('Jihočeský kraj');
  await expect(page.locator('#tenderResults article')).toHaveCount(20);
});


test('tender work pipeline, notes and checklist persist after reload', async ({ page }) => {
  await page.goto('/');
  await page.locator('nav button[data-page="data"]').click();
  await page.locator('#paste').fill(JSON.stringify([{ id: 'workflow-tender-1', title: 'Pracovní test – údržba zeleně', authority: 'Město Tábor', cpv: ['77310000'], location: 'Jihočeský kraj', url: 'https://example.test/workflow-tender-1' }]));
  await page.locator('[data-action="preview"]').click();
  await page.getByRole('button', { name: 'Potvrdit import' }).click();
  await page.locator('nav button[data-page="tenders"]').click();
  await page.getByRole('button', { name: 'Pracovní test – údržba zeleně' }).click();
  await page.locator('#workStatus').selectOption('Připravuji');
  await page.locator('#workNotes').fill('Vyžádat cenovou nabídku od subdodavatele.');
  await page.locator('[data-work-check="documents"]').check();
  await page.locator('[data-work-check="pricing"]').check();
  await page.getByRole('button', { name: 'Uložit pracovní stav' }).click();
  await expect.poll(() => page.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open('ippm-local', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const database = request.result;
      const read = database.transaction('kv').objectStore('kv').get('database');
      read.onsuccess = () => {
        const tender = read.result?.tenders?.find(item => item.id === 'workflow-tender-1');
        resolve({
          workStatus: tender?.workStatus,
          workNotes: tender?.workNotes,
          workChecklist: tender?.workChecklist
        });
        database.close();
      };
      read.onerror = () => { reject(read.error); database.close(); };
    };
  }))).toEqual({
    workStatus: 'Připravuji',
    workNotes: 'Vyžádat cenovou nabídku od subdodavatele.',
    workChecklist: { documents: true, conditions: false, pricing: true, submission: false }
  });
  await page.reload();
  await page.locator('nav button[data-page="tenders"]').click();
  await page.getByRole('button', { name: 'Pracovní test – údržba zeleně' }).click();
  await expect(page.locator('#workStatus')).toHaveValue('Připravuji');
  await expect(page.locator('#workNotes')).toHaveValue('Vyžádat cenovou nabídku od subdodavatele.');
  await expect(page.locator('[data-work-check="documents"]')).toBeChecked();
  await expect(page.locator('[data-work-check="pricing"]')).toBeChecked();
});


test('tender detail explains every relevance score contribution', async ({ page }) => {
  await page.goto('/');
  const deadline = new Date();
  deadline.setDate(deadline.getDate() + 9);
  const tender = {
    id: 'score-explanation-1',
    title: 'Sečení trávy a údržba příkopů – Tábor',
    authority: 'Město Tábor',
    description: 'Údržba zeleně a travních porostů.',
    valueCzk: 850000,
    deadline: deadline.toISOString().slice(0, 10),
    cpv: ['77310000'],
    location: 'Jihočeský kraj',
    url: 'https://example.test/score-explanation-1'
  };

  await page.locator('nav button[data-page="data"]').click();
  await page.locator('#paste').fill(JSON.stringify([tender]));
  await page.locator('[data-action="preview"]').click();
  await page.getByRole('button', { name: 'Potvrdit import' }).click();
  await page.locator('nav button[data-page="tenders"]').click();
  await page.getByRole('button', { name: tender.title }).click();

  const breakdown = page.locator('.score-breakdown');
  await expect(breakdown).toBeVisible();
  await expect(breakdown).toContainText('Proč ');
  await expect(breakdown).toContainText('CPV kódy');
  await expect(breakdown).toContainText('Přesná shoda s nastaveným CPV');
  await expect(breakdown).toContainText('Klíčová slova v názvu');
  await expect(breakdown).toContainText('Hodnota zakázky');
  await expect(breakdown).toContainText('Preferovaný kraj');
  await expect(breakdown.locator('.score-factor')).toHaveCount(9);
  const detailScore = await breakdown.locator('h3').textContent();
  expect(detailScore).toMatch(/Proč \d+\/100\?/);
});


test('new and source-changed tenders appear in the inbox since the previous visit', async ({ page }) => {
  const original = {
    id: 'visit-timeline-1',
    title: 'Sečení zeleně – původní rozsah',
    authority: 'Město Tábor',
    description: 'Pravidelná údržba travních porostů.',
    cpv: ['77310000'],
    location: 'Jihočeský kraj',
    deadline: '2027-01-20',
    url: 'https://example.test/visit-timeline-1'
  };

  await page.goto('/');
  await page.locator('nav button[data-page="data"]').click();
  await page.locator('#paste').fill(JSON.stringify([original]));
  await page.locator('[data-action="preview"]').click();
  await page.getByRole('button', { name: 'Potvrdit import' }).click();
  await page.locator('nav button[data-page="tenders"]').click();
  await page.getByRole('button', { name: original.title }).click();
  await page.locator('#modal [data-action="seen"]').click();
  await expect(page.locator('.tender-card').filter({ hasText: original.title })).toContainText('Viděná');

  const initialState = await page.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open('ippm-local', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const database = request.result;
      const read = database.transaction('kv').objectStore('kv').get('database');
      read.onsuccess = () => {
        const tender = read.result?.tenders?.find(item => item.id === 'visit-timeline-1');
        resolve({ seen: tender?.seen, sourceTitle: tender?.sourceSnapshot?.title });
        database.close();
      };
      read.onerror = () => { reject(read.error); database.close(); };
    };
  }));
  expect(initialState.seen).toBe(true);
  expect(initialState.sourceTitle).toBe(original.title);

  await page.evaluate(() => {
    localStorage.setItem('ippm_last_visit_at', new Date(Date.now() - 60_000).toISOString());
  });
  await page.reload();

  const updated = {
    ...original,
    title: 'Sečení zeleně – rozšířený rozsah',
    description: 'Rozšíření údržby o další plochy.'
  };
  await page.locator('nav button[data-page="data"]').click();
  await page.locator('#paste').fill(JSON.stringify([updated]));
  await page.locator('[data-action="preview"]').click();
  await page.getByRole('button', { name: 'Potvrdit import' }).click();
  await page.locator('nav button[data-page="new"]').click();

  const card = page.locator('.tender-card').filter({ hasText: updated.title });
  await expect(card).toBeVisible();
  await expect(card).toContainText('Změněná od poslední návštěvy');
  await card.locator('[data-action="detail"]').click();
  await expect(page.locator('#modal')).toContainText('Rozšíření údržby o další plochy.');

  const timestamps = await page.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open('ippm-local', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const database = request.result;
      const read = database.transaction('kv').objectStore('kv').get('database');
      read.onsuccess = () => {
        const tender = read.result?.tenders?.find(item => item.id === 'visit-timeline-1');
        resolve({ firstSeenAt: tender?.firstSeenAt, lastChangedAt: tender?.lastChangedAt, seen: tender?.seen });
        database.close();
      };
      read.onerror = () => { reject(read.error); database.close(); };
    };
  }));
  expect(timestamps.firstSeenAt).toBeTruthy();
  expect(timestamps.lastChangedAt).toBeTruthy();
  expect(timestamps.seen).toBe(true);
});

test('saved tender filters persist and restore search, region and sort', async ({ page }) => {
  await page.goto('/');
  const records = [
    { id: 'saved-filter-1', title: 'Sečení trávy – Tábor', authority: 'Město Tábor', cpv: ['77310000'], location: 'Jihočeský kraj', url: 'https://example.test/saved-filter-1' },
    { id: 'saved-filter-2', title: 'Arboristika – Praha', authority: 'Město Praha', cpv: ['77340000'], location: 'Hlavní město Praha', url: 'https://example.test/saved-filter-2' }
  ];
  await page.locator('nav button[data-page="data"]').click();
  await page.locator('#paste').fill(JSON.stringify(records));
  await page.locator('[data-action="preview"]').click();
  await page.getByRole('button', { name: 'Potvrdit import' }).click();
  await page.locator('nav button[data-page="tenders"]').click();
  await page.locator('#search').fill('Sečení');
  await page.locator('#regionFilter').selectOption('Jihočeský kraj');
  await page.locator('#sort').selectOption('deadline');
  await page.locator('#savedFilterName').fill('Jihočeské sečení');
  await page.getByRole('button', { name: 'Uložit filtr' }).click();
  await expect(page.locator('#savedFilterSelect option').filter({ hasText: 'Jihočeské sečení' })).toHaveCount(1);
  await expect(page.locator('#notice')).toContainText('Filtr „Jihočeské sečení“ byl uložen.');
  await page.reload();
  const persistedFilters = await page.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open('ippm-local', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const database = request.result;
      const read = database.transaction('kv').objectStore('kv').get('database');
      read.onsuccess = () => { resolve(read.result?.savedFilters || []); database.close(); };
      read.onerror = () => { reject(read.error); database.close(); };
    };
  }));
  expect(persistedFilters.find(item => item.name === 'Jihočeské sečení')?.filter).toBe('Sečení');
  await page.locator('nav button[data-page="tenders"]').click();
  await page.locator('#search').fill('Arboristika');
  await page.locator('#regionFilter').selectOption('Hlavní město Praha');
  await page.locator('#sort').selectOption('value');
  await page.locator('#savedFilterSelect').selectOption({ label: 'Jihočeské sečení' });
  await page.locator('[data-action="applyFilter"]').click();
  await expect(page.locator('#search')).toHaveValue('Sečení');
  await expect(page.locator('#regionFilter')).toHaveValue('Jihočeský kraj');
  await expect(page.locator('#sort')).toHaveValue('deadline');
  await expect(page.locator('#tenderResults article')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Sečení trávy – Tábor' })).toBeVisible();
  await page.locator('#savedFilterSelect').selectOption({ label: 'Jihočeské sečení' });
  const deletedFilterId = await page.locator('#savedFilterSelect').inputValue();
  page.once('dialog', dialog => dialog.accept());
  await page.locator('[data-action="deleteFilter"]').click();
  await expect(page.locator('#savedFilterSelect option')).toHaveCount(1);
  const deletionState = await page.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open('ippm-local', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const handle = request.result;
      const read = handle.transaction('kv').objectStore('kv').get('database');
      read.onsuccess = () => { resolve(read.result || {}); handle.close(); };
      read.onerror = () => { reject(read.error); handle.close(); };
    };
  }));
  expect(deletionState.savedFilters.some(item => item.id === deletedFilterId)).toBe(false);
  expect(deletionState.savedFilterDeletedIds[deletedFilterId]).toBeTruthy();
});


test('settings show the pre-release application version until v1.0 release', async ({ page }) => {
  await page.goto('/');
  await page.locator('nav button[data-page="settings"]').click();
  await expect(page.locator('body')).toContainText('Verze aplikace: 0.9.x');
});


test('cloud startup merges per-record state and retries a concurrent revision conflict', async ({ page }) => {
  const localDatabase = {
    version: 4,
    settings: { theme: 'light' },
    settingsUpdatedAt: '2026-12-10T10:00:00.000Z',
    savedFilters: [{ id: 'local-filter', name: 'Local filtr', updatedAt: '2026-12-11T10:00:00.000Z' }],
    events: [{ at: '2026-12-12T10:00:00.000Z', type: 'local', message: 'Local event' }],
    tenders: [
      {
        id: 'sync-shared',
        title: 'Starší zdrojový název',
        lastChangedAt: '2026-12-10T10:00:00.000Z',
        userStateUpdatedAt: '2026-12-13T15:00:00.000Z',
        workStatus: 'Připravuji',
        workNotes: 'Poznámka z tohoto zařízení'
      },
      {
        id: 'sync-local-only',
        title: 'Místní zakázka',
        lastChangedAt: '2026-12-12T10:00:00.000Z',
        userStateUpdatedAt: '2026-12-12T10:00:00.000Z'
      },
      { id: 'local-demo', title: 'Lokální demo', demo: true }
    ]
  };
  const remoteDatabase = {
    version: 4,
    settings: { theme: 'dark' },
    settingsUpdatedAt: '2026-12-13T14:00:00.000Z',
    savedFilters: [
      { id: 'remote-filter', name: 'Cloud filtr', updatedAt: '2026-12-12T10:00:00.000Z' }
    ],
    events: [{ at: '2026-12-12T10:00:00.000Z', type: 'remote', message: 'Remote event' }],
    tenders: [
      {
        id: 'sync-shared',
        title: 'Novější zdrojový název',
        lastChangedAt: '2026-12-13T14:00:00.000Z',
        userStateUpdatedAt: '2026-12-13T14:00:00.000Z',
        workStatus: 'Vyhráno',
        workNotes: 'Starší cloudová poznámka'
      },
      {
        id: 'sync-remote-only',
        title: 'Cloudová zakázka',
        lastChangedAt: '2026-12-11T10:00:00.000Z',
        userStateUpdatedAt: '2026-12-11T10:00:00.000Z'
      },
      { id: 'remote-demo', title: 'Cloud demo', demo: true }
    ]
  };
  let workspaceReads = 0;
  const rpcPayloads = [];

  await page.route('**/auth/v1/user', route =>
    route.fulfill({ status: 200, json: { id: 'sync-test-user', email: 'sync@example.test' } })
  );
  await page.route('**/rest/v1/user_workspaces?*', async route => {
    workspaceReads += 1;
    await route.fulfill({
      status: 200,
      json: [{
        payload: remoteDatabase,
        revision: workspaceReads >= 4 ? 8 : 7,
        updated_at: '2026-12-13T14:00:00.000Z'
      }]
    });
  });
  await page.route('**/rest/v1/rpc/sync_user_workspace', async route => {
    const body = route.request().postDataJSON();
    rpcPayloads.push(body);
    if (rpcPayloads.length === 1) {
      await route.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify({ code: '40001', message: 'workspace_revision_conflict' })
      });
      return;
    }
    await route.fulfill({
      status: 200,
      json: { revision: 9, updated_at: '2026-12-13T15:02:00.000Z' }
    });
  });

  await page.goto('/');
  await page.evaluate(async database => {
    localStorage.setItem('ippm_supabase_session_v1', JSON.stringify({
      access_token: 'test-access-token',
      refresh_token: 'test-refresh-token',
      expires_at: 1893456000,
      user: { email: 'sync@example.test' }
    }));
    localStorage.setItem('ippm_cloud_sync_enabled', 'true');
    localStorage.setItem('ippm_cloud_dirty', 'true');
    await new Promise((resolve, reject) => {
      const request = indexedDB.open('ippm-local', 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains('kv')) request.result.createObjectStore('kv');
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const databaseHandle = request.result;
        const transaction = databaseHandle.transaction('kv', 'readwrite');
        transaction.objectStore('kv').put(database, 'database');
        transaction.oncomplete = () => { databaseHandle.close(); resolve(); };
        transaction.onerror = () => { databaseHandle.close(); reject(transaction.error); };
      };
    });
  }, localDatabase);

  await page.reload();
  await expect.poll(() => rpcPayloads.length).toBe(2);
  expect(rpcPayloads[0].p_expected_revision).toBe(7);
  expect(rpcPayloads[1].p_expected_revision).toBe(8);
  const payload = rpcPayloads[1].p_payload;
  expect(payload.tenders.map(tender => tender.id)).toEqual([
    'sync-shared',
    'sync-local-only',
    'sync-remote-only'
  ]);
  const shared = payload.tenders[0];
  expect(shared.title).toBe('Novější zdrojový název');
  expect(shared.workStatus).toBe('Připravuji');
  expect(shared.workNotes).toBe('Poznámka z tohoto zařízení');
  expect(payload.settings.theme).toBe('dark');
  expect(payload.savedFilters.map(item => item.id)).toEqual(['local-filter', 'remote-filter']);
  expect(payload.events.map(item => item.message)).toContain('Local event');
  expect(payload.events.map(item => item.message)).toContain('Remote event');
  expect(payload.tenders.some(tender => tender.demo)).toBe(false);
});


test('overview dashboard separates new, urgent, nearest-deadline and in-progress tenders', async ({ page }) => {
  const dateInDays = days => {
    const date = new Date();
    date.setDate(date.getDate() + days);
    return date.toISOString().slice(0, 10);
  };
  const records = [
    { id: 'dashboard-nearest', title: 'Dashboard – nejbližší termín', authority: 'Město Tábor', cpv: ['77310000'], location: 'Jihočeský kraj', deadline: dateInDays(1), url: 'https://example.test/dashboard-nearest' },
    { id: 'dashboard-urgent', title: 'Dashboard – urgentní zakázka', authority: 'Město Písek', cpv: ['77310000'], location: 'Jihočeský kraj', deadline: dateInDays(5), url: 'https://example.test/dashboard-urgent' },
    { id: 'dashboard-work', title: 'Dashboard – rozpracovaná zakázka', authority: 'Město Tábor', cpv: ['77340000'], location: 'Jihočeský kraj', deadline: dateInDays(20), url: 'https://example.test/dashboard-work' }
  ];

  await page.goto('/');
  await page.locator('nav button[data-page="data"]').click();
  await page.locator('#paste').fill(JSON.stringify(records));
  await page.locator('[data-action="preview"]').click();
  await page.getByRole('button', { name: 'Potvrdit import' }).click();

  await page.locator('nav button[data-page="tenders"]').click();
  await page.getByRole('button', { name: records[2].title }).click();
  await page.locator('#workStatus').selectOption('Připravuji');
  await page.getByRole('button', { name: 'Uložit pracovní stav' }).click();
  await page.getByRole('button', { name: 'Zavřít okno' }).click();

  await page.locator('nav button[data-page="overview"]').click();
  await expect(page.locator('.dashboard-kpi')).toHaveCount(4);
  await expect(page.locator('[data-dashboard-section="new"]')).toContainText(records[0].title);
  await expect(page.locator('[data-dashboard-section="urgent"]')).toContainText(records[0].title);
  await expect(page.locator('[data-dashboard-section="urgent"]')).toContainText(records[1].title);
  await expect(page.locator('[data-dashboard-section="nearest"] .tender-title').first()).toHaveText(records[0].title);
  await expect(page.locator('[data-dashboard-section="in-progress"]')).toContainText(records[2].title);
  await expect(page.locator('[data-dashboard-section="in-progress"]')).not.toContainText(records[0].title);
});


test('tender detail opens as a full-width iPhone bottom sheet with an accessible close control', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const tender = {
    id: 'detail-sheet-iphone-1',
    title: 'Detail sheet – údržba zeleně v Táboře',
    authority: 'Město Tábor',
    description: 'Pravidelná údržba travních porostů.',
    cpv: ['77310000'],
    location: 'Jihočeský kraj',
    url: 'https://example.test/detail-sheet-iphone-1'
  };

  await page.goto('/');
  await page.locator('nav button[data-page="data"]').click();
  await page.locator('#paste').fill(JSON.stringify([tender]));
  await page.locator('[data-action="preview"]').click();
  await page.getByRole('button', { name: 'Potvrdit import' }).click();
  await page.locator('nav button[data-page="tenders"]').click();
  await page.getByRole('button', { name: tender.title }).click();

  const dialog = page.locator('dialog#modal.detail-sheet');
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute('aria-labelledby', 'tender-detail-title');
  await expect(dialog.locator('#tender-detail-title')).toHaveText(tender.title);
  await expect(dialog.getByRole('button', { name: 'Zavřít okno' })).toBeVisible();

  const geometry = await dialog.evaluate(element => {
    const rect = element.getBoundingClientRect();
    return { left: rect.left, right: rect.right, bottom: rect.bottom, height: rect.height, viewportWidth: innerWidth, viewportHeight: innerHeight };
  });
  expect(geometry.left).toBe(0);
  expect(geometry.right).toBe(geometry.viewportWidth);
  expect(Math.abs(geometry.bottom - geometry.viewportHeight)).toBeLessThanOrEqual(1);
  expect(geometry.height).toBeLessThanOrEqual(geometry.viewportHeight * 0.91);

  await dialog.getByRole('button', { name: 'Zavřít okno' }).click();
  await expect(dialog).not.toBeVisible();
});


test('keyboard users receive visible focus and dialog focus returns to the tender trigger', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const tender = { id: 'a11y-focus-1', title: 'Přístupnost – údržba zeleně v Táboře', authority: 'Město Tábor', cpv: ['77310000'], location: 'Jihočeský kraj', url: 'https://example.test/a11y-focus-1' };
  await page.goto('/');
  await page.keyboard.press('Tab');
  const firstFocus = await page.evaluate(() => ({ tag: document.activeElement?.tagName, outlineStyle: getComputedStyle(document.activeElement).outlineStyle, outlineWidth: getComputedStyle(document.activeElement).outlineWidth }));
  expect(firstFocus.tag).toBe('BUTTON');
  expect(firstFocus.outlineStyle).toBe('solid');
  expect(firstFocus.outlineWidth).toBe('3px');
  await page.locator('nav button[data-page="data"]').click();
  await page.locator('#paste').fill(JSON.stringify([tender]));
  await page.locator('[data-action="preview"]').click();
  await page.getByRole('button', { name: 'Potvrdit import' }).click();
  await page.locator('nav button[data-page="tenders"]').click();
  const trigger = page.getByRole('button', { name: tender.title });
  await trigger.focus();
  await trigger.click();
  const dialog = page.locator('dialog#modal');
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute('aria-labelledby', 'tender-detail-title');
  await expect(page.locator('#tender-detail-title')).toBeFocused();
  const closeSize = await dialog.getByRole('button', { name: 'Zavřít okno' }).evaluate(element => { const rect = element.getBoundingClientRect(); return { width: rect.width, height: rect.height }; });
  expect(closeSize.width).toBeGreaterThanOrEqual(44);
  expect(closeSize.height).toBeGreaterThanOrEqual(44);
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(trigger).toBeFocused();
  const tenderTarget = await page.locator('.tender-title').evaluate(element => getComputedStyle(element).minHeight);
  expect(parseFloat(tenderTarget)).toBeGreaterThanOrEqual(44);
});


test('empty states and offline status are explicit and actionable', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('[data-empty-state="overview"]')).toBeVisible();
  await expect(page.locator('[data-empty-state="overview"]')).toContainText('Evidence je zatím prázdná');
  await expect(page.locator('[data-empty-state="overview"]').getByRole('button', { name: 'Importovat zakázky' })).toBeVisible();
  await page.locator('nav button[data-page="tenders"]').click();
  await expect(page.locator('[data-empty-state="tenders"]')).toBeVisible();
  await page.locator('nav button[data-page="archive"]').click();
  await expect(page.locator('[data-empty-state="archive"]')).toBeVisible();
  await page.context().setOffline(true);
  await expect(page.locator('#networkStatus')).toBeVisible();
  await expect(page.locator('#networkStatus')).toContainText('Offline režim');
  await page.context().setOffline(false);
  await expect(page.locator('#networkStatus')).toBeHidden();
});

test('feed loading disables duplicate requests and exposes a readable error state', async ({ page }) => {
  await page.goto('/');
  await page.route('**/data/live-tenders.json', async route => {
    await new Promise(resolve => setTimeout(resolve, 250));
    await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'temporary outage' }) });
  });
  await page.locator('nav button[data-page="data"]').click();
  const button = page.locator('[data-action="loadLive"]');
  await button.click();
  await expect(button).toBeDisabled();
  await expect(button).toHaveAttribute('aria-busy', 'true');
  await expect(page.locator('#liveStatus')).toContainText('Načítám aktuální datový feed');
  await expect(page.locator('#liveStatus')).toContainText('Načtení se nezdařilo: HTTP 503');
  await expect(button).toBeEnabled();
  await expect(button).not.toHaveAttribute('aria-busy', 'true');
});


test('first-run onboarding saves the recommended setup and stays dismissed after reload', async ({ page }) => {
  await page.goto('/');
  const onboarding = page.locator('[data-onboarding="first-run"]');
  await expect(onboarding).toBeVisible();
  await expect(onboarding.getByRole('heading', { name: 'Nastavte si monitoring zakázek' })).toBeVisible();
  await onboarding.getByRole('button', { name: 'Začít s doporučeným nastavením' }).click();
  await expect(onboarding).toHaveCount(0);
  await page.reload();
  await expect(page.locator('[data-onboarding="first-run"]')).toHaveCount(0);
});

test('first-run onboarding persists a custom region and CPV selection', async ({ page }) => {
  await page.goto('/');
  await page.locator('[data-onboarding="first-run"] summary').click();
  await page.locator('[data-onboarding-region][value="Jihočeský kraj"]').uncheck();
  await page.locator('[data-onboarding-region][value="Jihomoravský kraj"]').check();
  await page.locator('#onboardingCpv').fill('77340000, 77310000');
  await page.locator('[data-action="onboardingCustom"]').click();
  await expect(page.locator('[data-onboarding="first-run"]')).toHaveCount(0);
  await page.locator('nav button[data-page="settings"]').click();
  await expect(page.locator('#cpv')).toHaveValue('77340000, 77310000');
  await expect(page.locator('#regions')).toHaveValue(/Jihomoravský kraj/);
  await page.reload();
  await page.locator('nav button[data-page="settings"]').click();
  await expect(page.locator('#cpv')).toHaveValue('77340000, 77310000');
});


test('settings and import form controls have programmatic labels', async ({ page }) => {
  await page.goto('/');
  for (const section of ['settings', 'data']) {
    await page.locator(`nav button[data-page="${section}"]`).click();
    const unlabeled = await page.locator('#app input:not([type="hidden"]):not([hidden]), #app select, #app textarea').evaluateAll(elements => elements.filter(element => !element.labels?.length && !element.getAttribute('aria-label') && !element.getAttribute('aria-labelledby')).map(element => element.id || element.tagName));
    expect(unlabeled, `Unlabeled controls in ${section}`).toEqual([]);
  }
});


test('M3-01 semantic tokens maintain WCAG AA text contrast in light, dark and automatic themes', async ({ page }) => {
  await page.goto('/');
  const contrast = async (theme, colorScheme) => {
    await page.emulateMedia({ colorScheme });
    await page.locator('body').evaluate((body, value) => { body.dataset.theme = value; }, theme);
    return page.locator('body').evaluate(body => {
      const css = getComputedStyle(body);
      const color = name => css.getPropertyValue(name).trim();
      const luminance = value => {
        const match = value.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
        if (!match) throw new Error('Unsupported token color: ' + value);
        const hex = match[1].length === 3 ? match[1].split('').map(channel => channel + channel).join('') : match[1];
        const channels = [0, 2, 4].map(index => parseInt(hex.slice(index, index + 2), 16) / 255)
          .map(channel => channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4);
        return .2126 * channels[0] + .7152 * channels[1] + .0722 * channels[2];
      };
      const ratio = (foreground, background) => {
        const values = [luminance(color(foreground)), luminance(color(background))].sort((a, b) => b - a);
        return Number(((values[0] + .05) / (values[1] + .05)).toFixed(2));
      };
      return {
        body: ratio('--ink', '--bg'),
        muted: ratio('--text-muted', '--bg'),
        label: ratio('--text-label', '--bg'),
        subtle: ratio('--surface-subtle-text', '--surface-subtle'),
        primary: ratio('--primary-text', '--primary-bg'),
        neutralBadge: ratio('--badge-neutral-text', '--badge-neutral-bg'),
        goodBadge: ratio('--badge-good-text', '--badge-good-bg'),
        warningBadge: ratio('--badge-warn-text', '--badge-warn-bg'),
        dangerBadge: ratio('--badge-bad-text', '--badge-bad-bg'),
        activeTab: ratio('--tab-active-text', '--tab-active-bg')
      };
    });
  };

  for (const [theme, scheme] of [['light', 'light'], ['dark', 'dark'], ['auto', 'light'], ['auto', 'dark']]) {
    const ratios = await contrast(theme, scheme);
    for (const [surface, value] of Object.entries(ratios)) {
      expect(value, theme + '/' + scheme + ' ' + surface + ' contrast').toBeGreaterThanOrEqual(4.5);
    }
  }
});


test('an open device adopts a new cloud revision on its regular poll without duplicating tenders', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-14T10:00:00.000Z') });
  const settings = {
    cpv: ['77310000', '77300000', '77340000', '77211600', '77314000', '77312000', '77211400', '77211500'],
    keywords: ['sečení trávy', 'kosení', 'údržba zeleně', 'správa zeleně', 'vegetační údržba', 'travní porosty', 'údržba příkopů', 'silniční vegetace', 'údržba parků', 'zahradnické práce', 'ošetření stromů', 'arboristika', 'prořezávání dřevin', 'kácení', 'náletové dřeviny', 'mulčování', 'výsadba zeleně', 'veřejná zeleň', 'údržba krajiny', 'péče o krajinu'],
    negative: [],
    minValue: 50000,
    maxValue: 50000000,
    regions: ['Jihočeský', 'Středočeský', 'Plzeňský', 'Vysočina'],
    theme: 'light',
    nenUrl: 'https://nen.nipez.cz/verejne-zakazky',
    hlidarUrl: 'https://www.hlidacstatu.cz/verejnezakazky'
  };
  const tenderOnDeviceB = {
    id: 'poll-shared-tender',
    title: 'Původní název na zařízení B',
    deadline: '2027-01-15',
    cpv: ['77310000'],
    lastChangedAt: '2026-12-13T10:00:00.000Z',
    userStateUpdatedAt: '2026-12-13T09:00:00.000Z',
    userOverrides: {},
    workStatus: 'Zajímá mě',
    workNotes: '',
    workChecklist: {}
  };
  let remotePayload = {
    version: 4,
    settings,
    settingsUpdatedAt: '2026-12-13T10:00:00.000Z',
    savedFilters: [{ id: 'poll-deleted-filter', name: 'Filtr smazaný na A', updatedAt: '2026-12-13T10:00:00.000Z' }],
    savedFilterDeletedIds: {},
    events: [],
    tenders: [tenderOnDeviceB]
  };
  let revision = 10;
  let workspaceReads = 0;
  let rpcWrites = 0;

  await page.route('**/auth/v1/user', route =>
    route.fulfill({ status: 200, json: { id: 'sync-poll-user', email: 'poll@example.test' } })
  );
  await page.route('**/rest/v1/user_workspaces?*', async route => {
    workspaceReads += 1;
    await route.fulfill({
      status: 200,
      json: [{ payload: remotePayload, revision, updated_at: '2026-12-14T10:00:00.000Z' }]
    });
  });
  await page.route('**/rest/v1/rpc/sync_user_workspace', async route => {
    rpcWrites += 1;
    const body = JSON.parse(route.request().postData() || '{}');
    remotePayload = body.p_payload;
    revision += 1;
    await route.fulfill({ status: 200, json: { revision, updated_at: '2026-12-14T10:01:00.000Z' } });
  });

  await page.goto('/');
  await page.evaluate(async ({ tender, settings }) => {
    localStorage.setItem('ippm_supabase_session_v1', JSON.stringify({
      access_token: 'poll-access-token',
      refresh_token: 'poll-refresh-token',
      expires_at: 1893456000,
      user: { email: 'poll@example.test' }
    }));
    localStorage.setItem('ippm_cloud_sync_enabled', 'true');
    localStorage.removeItem('ippm_cloud_dirty');
    const request = indexedDB.open('ippm-local', 1);
    await new Promise((resolve, reject) => {
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains('kv')) request.result.createObjectStore('kv');
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const handle = request.result;
        const transaction = handle.transaction('kv', 'readwrite');
        transaction.objectStore('kv').put({
          version: 4,
          settings,
          settingsUpdatedAt: '2026-12-13T10:00:00.000Z',
          savedFilters: [{ id: 'poll-deleted-filter', name: 'Filtr smazaný na A', updatedAt: '2026-12-13T10:00:00.000Z' }],
          savedFilterDeletedIds: {},
          events: [],
          tenders: [tender]
        }, 'database');
        transaction.oncomplete = () => { handle.close(); resolve(); };
        transaction.onerror = () => { handle.close(); reject(transaction.error); };
      };
    });
  }, { tender: tenderOnDeviceB, settings });

  await page.reload();
  await expect.poll(() => workspaceReads).toBeGreaterThanOrEqual(2);
  expect(rpcWrites).toBe(0);

  const tenderFromDeviceA = {
    ...tenderOnDeviceB,
    title: 'Ručně upravený název na zařízení A',
    deadline: '2027-01-31',
    cpv: ['77310000', '77340000'],
    userStateUpdatedAt: '2026-12-14T10:01:00.000Z',
    userOverrides: {
      title: 'Ručně upravený název na zařízení A',
      deadline: '2027-01-31',
      cpv: ['77310000', '77340000']
    },
    workStatus: 'Připravuji',
    workNotes: 'Poznámka uložená na zařízení A',
    workChecklist: { documents: true }
  };
  await page.evaluate(async ({ tender, settings }) => {
    const response = await fetch('https://frwzuqwcugghpiysxfbo.supabase.co/rest/v1/rpc/sync_user_workspace', {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({
        p_payload: {
          version: 4,
          settings,
          settingsUpdatedAt: '2026-12-13T10:00:00.000Z',
          savedFilters: [],
          savedFilterDeletedIds: { 'poll-deleted-filter': '2026-12-14T10:01:00.000Z' },
          events: [],
          tenders: [tender]
        },
        p_expected_revision: 10
      })
    });
  }, { tender: tenderFromDeviceA, settings });
  const writesAfterDeviceA = rpcWrites;

  await page.clock.runFor(30_000);
  await expect.poll(() => workspaceReads).toBeGreaterThan(2);
  const readLocalDatabase = () => page.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open('ippm-local', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const handle = request.result;
      const read = handle.transaction('kv').objectStore('kv').get('database');
      read.onsuccess = () => { resolve(read.result || {}); handle.close(); };
      read.onerror = () => { reject(read.error); handle.close(); };
    };
  }));
  await expect.poll(async () => (await readLocalDatabase()).tenders.find(item => item.id === 'poll-shared-tender')?.title).toBe('Ručně upravený název na zařízení A');
  let localAfterPoll = await readLocalDatabase();
  let adopted = localAfterPoll.tenders.find(item => item.id === 'poll-shared-tender');
  expect(adopted.title).toBe('Ručně upravený název na zařízení A');
  expect(adopted.deadline).toBe('2027-01-31');
  expect(adopted.cpv).toEqual(['77310000', '77340000']);
  expect(adopted.userOverrides.title).toBe('Ručně upravený název na zařízení A');
  expect(adopted.workNotes).toBe('Poznámka uložená na zařízení A');
  expect(adopted.workStatus).toBe('Připravuji');
  expect(adopted.workChecklist.documents).toBe(true);
  expect(localAfterPoll.savedFilters.some(item => item.id === 'poll-deleted-filter')).toBe(false);
  expect(localAfterPoll.savedFilterDeletedIds['poll-deleted-filter']).toBe('2026-12-14T10:01:00.000Z');

  await page.locator('nav button[data-page="settings"]').click();
  await page.locator('#theme').selectOption('dark');
  await page.locator('[data-action="saveSettings"]').click();
  await expect.poll(() => rpcWrites).toBeGreaterThan(writesAfterDeviceA);
  expect(remotePayload.savedFilters.some(item => item.id === 'poll-deleted-filter')).toBe(false);
  expect(remotePayload.savedFilterDeletedIds['poll-deleted-filter']).toBe('2026-12-14T10:01:00.000Z');

  const writesAfterDeviceB = rpcWrites;
  expect(remotePayload.savedFilterDeletedIds['poll-deleted-filter']).toBe('2026-12-14T10:01:00.000Z');
  const readsAfterDeviceB = workspaceReads;
  await page.clock.runFor(30_000);
  await expect.poll(() => workspaceReads).toBeGreaterThan(readsAfterDeviceB);
  await expect.poll(async () => (await readLocalDatabase()).tenders.filter(item => item.id === 'poll-shared-tender').length).toBe(1);
  expect(rpcWrites).toBe(writesAfterDeviceB);
  expect(remotePayload.savedFilterDeletedIds['poll-deleted-filter']).toBe('2026-12-14T10:01:00.000Z');
});
