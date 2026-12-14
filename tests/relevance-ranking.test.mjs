import { readFile } from 'node:fs/promises';
import test from 'node:test';
import assert from 'node:assert/strict';

function extractFunction(source, name) {
  const marker = `function ${name}(`;
  const start = source.indexOf(marker);
  assert.notEqual(start, -1, `missing ${name} function`);
  const open = source.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    if (source[i] === '{') depth++;
    if (source[i] === '}') {
      depth--;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error(`unterminated ${name} function`);
}

test('broad CPV-only TED matches rank below tenders with direct green-maintenance relevance', async () => {
  const html = await readFile(new URL('../src/app.js', import.meta.url), 'utf8');
  const breakdown = extractFunction(html, 'scoreBreakdown');
  const source = extractFunction(html, 'score');
  const settings = {
    cpv: ['77310000','77300000','77340000','77211600','77314000','77312000','77211400','77211500'],
    keywords: ['sečení trávy','kosení','údržba zeleně','správa zeleně','vegetační údržba','travní porosty','údržba příkopů','silniční vegetace','údržba parků','zahradnické práce','ošetření stromů','arboristika','prořezávání dřevin','kácení','náletové dřeviny','mulčování','výsadba zeleně','veřejná zeleň','údržba krajiny','péče o krajinu'],
    negative: [], minValue: 50000, maxValue: 50000000, regions: []
  };
  // Keep the fixture's normalization identical to the production scorer.
  const norm = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const score = new Function('db','norm','tenderLocationText','effectiveTenderDeadline','urgency','scoreCache', `${breakdown}; ${source}; return score;`)(
    { settings }, norm, () => '', () => '', () => 99, new Map()
  );
  const construction = score({ title:'Stavební práce – rekonstrukce školy', description:'', cpv:['45000000','77300000'], authority:'Město', url:'https://example.test', valueCzk:null, deadline:'' });
  const mowing = score({ title:'Kosení travních porostů podél komunikací', description:'Údržba travních porostů a příkopů', cpv:['77314000'], authority:'Správa silnic', url:'https://example.test', valueCzk:null, deadline:'' });
  assert.ok(mowing > construction, `expected green-maintenance tender (${mowing}) to outrank broad CPV-only match (${construction})`);
});

test('incidental mention of tree felling in a construction description is downranked', async () => {
  const html = await readFile(new URL('../src/app.js', import.meta.url), 'utf8');
  const breakdown = extractFunction(html, 'scoreBreakdown');
  const source = extractFunction(html, 'score');
  const settings = {
    cpv: ['77310000','77300000','77340000','77211600','77314000','77312000','77211400','77211500'],
    keywords: ['sečení trávy','kosení','údržba zeleně','správa zeleně','vegetační údržba','travní porosty','údržba příkopů','silniční vegetace','údržba parků','zahradnické práce','ošetření stromů','arboristika','prořezávání dřevin','kácení','náletové dřeviny','mulčování','výsadba zeleně','veřejná zeleň','údržba krajiny','péče o krajinu'],
    negative: [], minValue: 50000, maxValue: 50000000, regions: []
  };
  const norm = value => String(value || '').toLowerCase();
  const score = new Function('db','norm','tenderLocationText','effectiveTenderDeadline','urgency','scoreCache', `${breakdown}; ${source}; return score;`)(
    { settings }, norm, () => '', () => '', () => 99, new Map()
  );
  const incidental = score({
    title:'Rekonstrukce školní budovy',
    description:'Součástí stavby bude také kácení několika stromů.',
    cpv:['45000000','77300000'],
    authority:'Město',url:'https://example.test',valueCzk:null,deadline:''
  });
  const directFelling = score({
    title:'Arboristika – kácení mimolesní zeleně podél silnice',
    description:'Odstranění dřevin včetně souvisejících prací.',
    cpv:['77211400'],
    authority:'Správa silnic',url:'https://example.test',valueCzk:null,deadline:''
  });
  assert.ok(directFelling > incidental, `expected direct tree-felling tender (${directFelling}) to outrank incidental construction mention (${incidental})`);
});

test('negative keywords still apply after splitting title and description signals', async () => {
  const html = await readFile(new URL('../src/app.js', import.meta.url), 'utf8');
  const breakdown = extractFunction(html, 'scoreBreakdown');
  const source = extractFunction(html, 'score');
  const base = {
    cpv: ['77300000'], keywords: ['údržba zeleně'], negative: [],
    minValue: 50000, maxValue: 50000000, regions: []
  };
  const norm = value => String(value || '').toLowerCase();
  const makeScore = settings => new Function('db','norm','tenderLocationText','effectiveTenderDeadline','urgency','scoreCache', `${breakdown}; ${source}; return score;`)(
    { settings }, norm, () => '', () => '', () => 99, new Map()
  );
  const tender = {
    title:'Údržba zeleně – stavební práce',
    description:'Údržba veřejné zeleně.',
    cpv:['77300000'], authority:'Město',url:'https://example.test',valueCzk:null,deadline:''
  };
  const baseline = makeScore(base)(tender);
  const penalized = makeScore({...base,negative:['stavební práce']})(tender);
  assert.equal(baseline - penalized, 45);
});


test('relevance score returns hand-calculated fixed values for four representative tenders', async () => {
  const html = await readFile(new URL('../src/app.js', import.meta.url), 'utf8');
  const breakdown = extractFunction(html, 'scoreBreakdown');
  const settings = {
    cpv: ['77310000','77300000','77340000','77211600','77314000','77312000','77211400','77211500'],
    keywords: ['sečení trávy','kosení','údržba zeleně','správa zeleně','vegetační údržba','travní porosty','údržba příkopů','silniční vegetace','údržba parků','zahradnické práce','ošetření stromů','arboristika','prořezávání dřevin','kácení','náletové dřeviny','mulčování','výsadba zeleně','veřejná zeleň','údržba krajiny','péče o krajinu'],
    negative: [], minValue: 50000, maxValue: 50000000, regions: []
  };
  const norm = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const breakdownFor = new Function('db','norm','tenderLocationText','effectiveTenderDeadline','urgency', `${breakdown}; return scoreBreakdown;`)(
    { settings }, norm, () => '', () => '', () => 99
  );
  const samples = [
    {
      name: 'přesné CPV, název, popis a hodnota',
      tender: { title:'Sečení trávy', description:'Údržba zeleně', cpv:['77310000'], authority:'Město Tábor', valueCzk:250000, url:'https://example.test' },
      expectedRaw: 74,
      expectedTotal: 74
    },
    {
      name: 'příbuzné CPV a jediná shoda v popisu',
      tender: { title:'Zakázka', description:'Sečení trávy', cpv:['77310999'], authority:'Město Tábor', url:'https://example.test' },
      expectedRaw: 11,
      expectedTotal: 11
    },
    {
      name: 'bez CPV, jedna shoda v názvu a dvě v popisu',
      tender: { title:'Kosení', description:'Údržba zeleně a péče o krajinu', authority:'Město Tábor', url:'https://example.test' },
      expectedRaw: 24,
      expectedTotal: 24
    },
    {
      name: 'široký zelený CPV bez textové shody',
      tender: { title:'Zakázka', description:'Běžné stavební práce', cpv:['77319999'], authority:'Město Tábor', url:'https://example.test' },
      expectedRaw: -18,
      expectedTotal: 0
    }
  ];
  for (const sample of samples) {
    const result = breakdownFor(sample.tender);
    assert.equal(result.raw, sample.expectedRaw, sample.name + ' raw score');
    assert.equal(result.total, sample.expectedTotal, sample.name + ' clamped score');
  }
});
