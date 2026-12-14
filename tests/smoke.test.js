import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
const documentHtml = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const manifestSource = await readFile(new URL('../manifest.webmanifest', import.meta.url), 'utf8');
const maskableIconSource = await readFile(new URL('../icons/icon-maskable.svg', import.meta.url), 'utf8');
const appSource = await readFile(new URL('../src/app.js', import.meta.url), 'utf8');
const cssSource = await readFile(new URL('../css/app.css', import.meta.url), 'utf8');
const html = documentHtml + '\n' + appSource + '\n' + cssSource;
const readme = await readFile(new URL('../README.md', import.meta.url), 'utf8');
const isvzProxy = await readFile(new URL('../supabase/functions/isvz-archive/index.ts', import.meta.url), 'utf8');
const isvzMapper = await readFile(new URL('../scripts/isvz-tender-mapper.js', import.meta.url), 'utf8');
test('ISVZ import offers one-tap Range streaming through the Supabase proxy',()=>{
 assert.ok(html.includes("const isvzArchiveUrl='https://frwzuqwcugghpiysxfbo.supabase.co/functions/v1/isvz-archive?forceFunctionRegion=eu-central-1'"));
 assert.ok(html.includes("const url='https://frwzuqwcugghpiysxfbo.supabase.co/functions/v1/isvz-archive?forceFunctionRegion=eu-central-1'"));
 assert.ok(html.includes('Načíst a importovat poslední dostupný ISVZ archiv'));
 assert.doesNotMatch(html,/functions\/v1\/isvz-archive\?month=/);
 assert.ok(html.includes('data-action="importLatestIsvz"'));
 assert.ok(html.includes('Stáhnout ZIP do Souborů'));
 assert.ok(html.includes('Oficiální portál ISVZ'));
 assert.ok(html.includes('readIsvzZip(null,{url,confirmed:true'));
 assert.ok(html.includes('requireBatchAck:true'));
 assert.match(html,/navigator\.wakeLock\.request\('screen'\)/);
 assert.match(html,/document\.addEventListener\('visibilitychange',onVisibilityChange\)/);
 assert.match(html,/Nechte aplikaci otevřenou/);
 assert.ok(html.includes('persist({sync:false})'));
 assert.doesNotMatch(html,/new File\(chunks,fileName/);
});

test('ISVZ proxy forwards If-Range and exposes range validator headers',()=>{
 assert.match(isvzProxy,/Access-Control-Allow-Headers.*Range, If-Range/);
 assert.match(isvzProxy,/upstreamHeaders\.set\("If-Range", incomingIfRange\)/);
 assert.match(isvzProxy,/!\/\[\\r\\n\]\/\.test\(incomingIfRange\)/);
 assert.match(isvzProxy,/Access-Control-Expose-Headers.*Content-Range.*ETag.*X-Archive-Name/);
 assert.match(isvzProxy,/function archiveMonthCandidates\(\)/);
 assert.match(isvzProxy,/if \(candidate\.status === 404 && !requestedAnnualYear && !requestedMonth\)/);
 assert.match(isvzProxy,/headers\.set\("X-Archive-Name", selectedArchiveName\)/);
 assert.match(isvzProxy,/}, 20000\)/);
 assert.match(isvzProxy,/Oficiální ISVZ neodpověděl do 20 sekund/);
 assert.match(isvzProxy,/clearTimeout\(upstreamTimeout\)/);
 assert.match(isvzProxy,/upstreamHeaders\.set\("Range", "bytes=0-0"\)/);
 assert.match(isvzProxy,/method: req\.method === "HEAD" \? "GET" : req\.method/);
});

test('one-tap ISVZ import keeps its duplicate-run lock until the worker completes',()=>{
 const start=html.indexOf('async function importLatestIsvzArchive');
 const end=html.indexOf('async function readIsvzZip',start);
 const download=html.slice(start,end);
 assert.ok(download.includes('onFinished:()=>{isvzDownloadRunning=false}'));
 assert.doesNotMatch(download,/finally\\{isvzDownloadRunning=false\\}/);
 assert.ok(html.slice(end).includes('options.onFinished?.()'));
});

test('HTML shell is Czech and mobile ready',()=>{assert.match(documentHtml,/<html lang="cs">/);assert.match(documentHtml,/name="viewport"/)});
test('app loads external first-party assets with strict CSP',()=>{assert.match(documentHtml,/Content-Security-Policy/);assert.match(documentHtml,/<script src="\.\/src\/app\.js"><\/script>/);assert.match(documentHtml,/<link rel="stylesheet" href="\.\/css\/app\.css">/);assert.match(documentHtml,/<script src="\.\/scripts\/tender-state\.js"><\/script>/);assert.match(documentHtml,/<script src="\.\/scripts\/isvz-tender-mapper\.js"><\/script>/);assert.doesNotMatch(documentHtml,/<script>/);assert.doesNotMatch(documentHtml,/<style>/);assert.doesNotMatch(documentHtml,/\sstyle=/i);assert.doesNotMatch(documentHtml,/<script[^>]+src=["']https?:/i);assert.doesNotMatch(documentHtml,/<link[^>]+stylesheet[^>]+href="https?:/i)});
test('local database and fallback exist',()=>{assert.match(html,/indexedDB\.open/);assert.match(html,/localStorage\.setItem/)});
test('import parsers cover JSON, CSV, XML, HTML and text',()=>{for(const token of ['collectJsonRecords','parseCSV','parseXML','parseHTMLTable','parseText','function parseImport'])assert.ok(html.includes(token),token)});
test('import safety limits and XML entity protection exist',()=>{assert.match(html,/DOCTYPE|ENTITY/);assert.match(html,/5\*1024\*1024/);assert.doesNotMatch(html,/(^|[^0-9])2\*1024\*1024/)});
test('large ISVZ ZIP import uses a streaming worker and bounded batches',async()=>{
 const worker=await readFile(new URL('../scripts/isvz-import-worker.js',import.meta.url),'utf8');
 assert.match(html,/new Worker\('\.\/scripts\/isvz-import-worker\.js'\)/);
 assert.match(html,/\.zip/);
 assert.match(worker,/MAX_ARCHIVE_BYTES = 512 \* 1024 \* 1024/);
 assert.match(worker,/DecompressionStream\('deflate-raw'\)/);
 assert.match(worker,/BATCH_SIZE = 150/);
 assert.match(worker,/\.stream\(\)/);
 assert.match(worker,/verejna_zakazka/);
 assert.match(worker,/casti_verejne_zakazky/);
 assert.ok(worker.includes('/^(7730|7731|7734|7721)/'));
 assert.match(worker,/Nepodporovaná verze schématu ISVZ/);
 assert.match(worker,/2\.10\.2/);
 assert.match(html,/function mapIsvzRecord\(raw,archiveName=/);
 assert.match(html,/data-page="archive"/);
 assert.match(html,/data-action="unarchive"/);
 assert.match(html,/IPPMIsvzMapper\.mapRecord/);
 assert.match(isvzMapper,/identifikator_NIPEZ/);
 new vm.Script(worker);
});
test('CSV export normalizes Czech text and declares semicolon separator',()=>{
 assert.match(html,/sep=;/);
 assert.match(html,/normalize\('NFC'\)/);
 assert.match(html,/Název zakázky/);
 assert.match(html,/Lhůta pro žádost o účast/);
});
test('print export builds a dedicated tender-only document',()=>{
 assert.match(html,/id="printRoot"/);
 assert.match(html,/function print\(\)/);
 assert.match(html,/Přehled veřejných zakázek/);
 assert.match(html,/body>\*:not\(#printRoot\)/);
});
test('exports and local-only data model exist',()=>{for(const token of ['function backup','function csv','function ics','indexedDB.open'])assert.ok(html.includes(token),token)});
test('NEN automation is constrained to machine-readable sources',()=>{assert.match(readme,/ISVZ/);assert.match(readme,/XML/);assert.match(readme,/iOS Safari/);assert.doesNotMatch(html,/AbortSignal/)});
test('user content is escaped and external app JavaScript parses',()=>{assert.match(appSource,/const esc=/);new vm.Script(appSource)});
test('CSP explicitly restricts every permitted origin and dangerous sink',()=>{
 const policy=documentHtml.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)"/)?.[1];
 assert.ok(policy,'CSP meta policy must exist');
 for(const directive of [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "connect-src 'self' https://api.hlidacstatu.cz https://www.hlidacstatu.cz https://nen.nipez.cz https://isvz.nipez.cz",
  "worker-src 'self'",
  "manifest-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "object-src 'none'"
 ]) assert.ok(policy.includes(directive),directive);
});
test('PWA manifest declares an installable maskable icon',()=>{
 const manifest=JSON.parse(manifestSource);
 const maskable=manifest.icons.find(icon=>icon.src==='./icons/icon-maskable.svg');
 assert.ok(maskable,'maskable icon must be declared in the manifest');
 assert.equal(maskable.purpose,'maskable');
 assert.equal(maskable.sizes,'any');
 assert.match(maskableIconSource,/<svg[^>]+viewBox="0 0 180 180"/);
 assert.match(maskableIconSource,/<rect[^>]+width="180"[^>]+height="180"/);
 assert.match(maskableIconSource,/fill="#123c2b"/);
 assert.match(maskableIconSource,/fill="#72cf91"/);
 assert.match(html,/manifest\.webmanifest/);
 assert.match(html,/serviceWorker\.register/);
});
test('external application assets remain below the 150 kB transfer budget',()=>{assert.ok(Buffer.byteLength(documentHtml,'utf8')+Buffer.byteLength(appSource,'utf8')+Buffer.byteLength(cssSource,'utf8')<=150*1024)});

test('live monitoring UI describes the actual connectors, schedules and health status accurately',()=>{
 assert.match(html,/Doplňkový zdroj · Hlídač státu/);
 assert.match(html,/bezplatný přístup k API veřejných zakázek/i);
 assert.match(html,/automatická aktualizace probíhá denně v 06:41 UTC/i);
 assert.match(html,/Živé zakázky · TED \(EU\)/);
 assert.match(html,/ISVZ – oficiální nová Open Data/);
 assert.match(html,/Stav datového monitoringu/);
 assert.match(html,/monitoring-status\.json/);
 assert.match(readme,/Automatické stažení ISVZ z GitHub-hosted runneru je vypnuté/);
 assert.doesNotMatch(html,/v pondělí, středu a pátek v 05:17 UTC/);
 assert.doesNotMatch(html,/Živé konektory zatím nejsou v této verzi implementovány/);
});

test('service worker cache cleanup and lookups stay inside the IPPM namespace',async()=>{
 const serviceWorker=await readFile(new URL('../sw.js',import.meta.url),'utf8');
 assert.match(serviceWorker,/key\.startsWith\('ippm-'\)\s*&&\s*key !== CACHE/);
 assert.match(serviceWorker,/const cache = await caches\.open\(CACHE\);\s*const cached = await cache\.match\(event\.request\)/);
 assert.match(serviceWorker,/caches\.open\(CACHE\)\.then\(cache => cache\.match\(event\.request\)/);
 assert.doesNotMatch(serviceWorker,/caches\.match\(event\.request\)/);
});


test('live feed status distinguishes eligible records from expired API results',()=>{
 assert.match(html,/Žádné aktuálně způsobilé zakázky ve feedu/);
 assert.match(html,/API nalezeno/);
 assert.match(html,/po lhůtě vyřazeno/);
});

test('Hlídač feed removes duplicate source IDs and URLs before local upsert',()=>{
 const script=appSource;
 assert.ok(script,'external application source must exist');
 const match=script.match(/function uniqueFeedRecords\(records\)\{[\s\S]*?\n\}/);
 assert.ok(match,'feed deduplication helper must exist');
 const uniqueFeedRecords=vm.runInNewContext('('+match[0]+')');
 const result=uniqueFeedRecords([
  {id:'a',url:'https://example.test/1'},
  {id:'a',url:'https://example.test/2'},
  {id:'b',url:'https://example.test/1'},
  {id:'c',url:'https://example.test/3'}
 ]);
 assert.equal(result.records.length,2);
 assert.equal(result.duplicates,2);
 assert.deepEqual(Array.from(result.records,x=>x.id),['a','c']);
});


test('service worker completes feed fetch only after the successful response is cached',async()=>{
 const serviceWorker=await readFile(new URL('../sw.js',import.meta.url),'utf8');
 let fetchHandler;
 let releaseCacheWrite;
 const cacheWriteGate=new Promise(resolve=>{releaseCacheWrite=resolve});
 const stored=new Map();
 const cache={
  async match(){return undefined},
  async put(request,response){
   await cacheWriteGate;
   stored.set(request.url,response);
  },
  async addAll(){}
 };
 const context={
  self:{
   addEventListener(type,handler){if(type==='fetch')fetchHandler=handler;},
   skipWaiting(){},
   clients:{claim(){}}
  },
  caches:{
   async open(){return cache},
   async keys(){return ['ippm-shell-v4']},
   async delete(){return true}
  },
  fetch:async()=>new Response('{"count":1}',{status:200,headers:{'Content-Type':'application/json'}}),
  location:{origin:'https://app.test'},
  URL,Response,Headers,Promise,JSON
 };
 vm.runInNewContext(serviceWorker,context);
 assert.equal(typeof fetchHandler,'function');
 let responsePromise;
 fetchHandler({
  request:{method:'GET',url:'https://app.test/data/live-tenders.json'},
  respondWith(promise){responsePromise=promise}
 });
 let completed=false;
 responsePromise.then(()=>{completed=true});
 await Promise.resolve();
 await Promise.resolve();
 assert.equal(completed,false,'fetch must remain pending until cache.put completes');
 releaseCacheWrite();
 const response=await responsePromise;
 assert.equal(response.status,200);
 assert.equal(await response.text(),'{"count":1}');
 assert.ok(stored.has('https://app.test/data/live-tenders.json'));
});


test('cross-source grouping merges only unique exact title and authority matches',()=>{
 const script=appSource;
 assert.ok(script,'external application source must exist');
 const normSource=script.match(/const norm=v=>[^;]+;/)?.[0];
 assert.ok(normSource,'normalization helper must exist');
 const helperSource=script.match(/function crossSourceTitleKey\(t\)[\s\S]*?function crossSourceRecordsFor\(record\)[\s\S]*?\n\}/)?.[0];
 assert.ok(helperSource,'cross-source grouping helpers must exist');
 const context={norm:v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()};
 const helpers=vm.runInNewContext('(()=>{'+helperSource+';return displayTenderRecords})()',context);
 const exact=helpers([
  {id:'hlidac-1',source:'Hlídač státu',sourceId:'1',title:'Kácení dřevin – lokalita A',authority:'Město Písek',url:'https://hlidac.test/1'},
  {id:'ted-1',source:'TED – Tenders Electronic Daily',title:'Česko – Kácení stromů – Kácení dřevin – lokalita A',authority:'Město Písek',url:'https://ted.test/1'}
 ]);
 assert.equal(exact.length,1);
 assert.equal(exact[0].crossSourceRecords.length,2);
 assert.deepEqual(Array.from(exact[0].crossSourceRecords,x=>x.url),['https://hlidac.test/1','https://ted.test/1']);
 const differentAuthority=helpers([
  {id:'hlidac-2',source:'Hlídač státu',title:'Kácení dřevin – lokalita A',authority:'Město Písek'},
  {id:'ted-2',source:'TED – Tenders Electronic Daily',title:'Česko – Kácení stromů – Kácení dřevin – lokalita A',authority:'Město Tábor'}
 ]);
 assert.equal(differentAuthority.length,2);
 const ambiguous=helpers([
  {id:'hlidac-3',source:'Hlídač státu',title:'Kácení dřevin – lokalita A',authority:'Město Písek'},
  {id:'ted-3',source:'TED – Tenders Electronic Daily',title:'Česko – Kácení stromů – Kácení dřevin – lokalita B',authority:'Město Písek'}
 ]);
 assert.equal(ambiguous.length,2);
 const nonUnique=helpers([
  {id:'hlidac-4a',source:'Hlídač státu',title:'Kácení dřevin – lokalita A',authority:'Město Písek'},
  {id:'hlidac-4b',source:'Hlídač státu',title:'Kácení dřevin – lokalita A',authority:'Město Písek'},
  {id:'ted-4',source:'TED – Tenders Electronic Daily',title:'Česko – Kácení stromů – Kácení dřevin – lokalita A',authority:'Město Písek'}
 ]);
 assert.equal(nonUnique.length,3,'ambiguous many-to-one matches must remain separate');
});


test('expired tenders auto-archive but missing dates and manual restores stay visible',()=>{
 const script=appSource;
 const helper=script.match(/function autoArchiveExpired\(now=new Date\(\)\)\{[^\n]*\}/)?.[0];
 assert.ok(helper,'automatic archive helper must exist');
 const records=[
  {id:'expired',deadline:'2026-11-29'},
  {id:'future',deadline:'2026-12-10'},
  {id:'missing',deadline:''},
  {id:'restored',deadline:'2026-11-29',manualRestoredDeadline:'2026-11-29'},
  {id:'already',deadline:'2026-11-29',archived:true},
  {id:'archived-status',deadline:'2026-11-29',archived:true,archiveReason:'deadline_expired',status:'Zahájen'}
 ];
 const context={
  db:{tenders:records},
  effectiveTenderDeadline:t=>t.deadline||'',
  log:()=>{},
  window:{IPPMTenderState:{statusFor:t=>t.lifecycleStatus||t.verificationStatus||t.sourceStatus||'Neověřeno'}}
 };
 const archive=vm.runInNewContext('('+helper+')',context);
 assert.equal(archive(new Date('2026-11-30T12:00:00Z')),true);
 assert.equal(records[0].archived,true);
 assert.equal(records[0].archiveReason,'deadline_expired');
 assert.equal(records[0].status,'Po termínu');
 assert.equal(records[1].archived,undefined);
 assert.equal(records[2].archived,undefined);
 assert.equal(records[3].archived,undefined);
 assert.equal(records[4].archived,true);
 assert.equal(records[5].status,'Po termínu');
});


test('procurement values preserve currency and never present unknown zero as a real price',()=>{
 const script=appSource;
 assert.ok(script,'external application source must exist');
 const parse=script.match(/function parseCzkNumber\(value\)\{[^\n]*\}/)?.[0];
 const clean=script.match(/function cleanTender\(x\)\{[^\n]*\}/)?.[0];
 const valueText=script.match(/function tenderValueText\(t\)\{[^\n]*\}/)?.[0];
 assert.ok(parse&&clean&&valueText,'value normalization helpers must exist');
 const context={id:()=> 'test-id',parseCzkNumber:null,money:v=>v==null?'Neuvedeno':String(v)+' Kč',Intl,window:{IPPMTenderState:{USER_FIELDS:['title','authority','description','valueCzk','deadline','cpv','location','url','source'],normalizeTender:t=>({...t,sourceStatus:t.sourceStatus||'',verificationStatus:t.verificationStatus||t.status||'Neověřeno',status:t.status||t.sourceStatus||t.verificationStatus||'Neověřeno'})}}};
 const api=vm.runInNewContext('(()=>{'+parse+';'+clean+';'+valueText+';return {cleanTender,tenderValueText}})()',context);
 const zero=api.cleanTender({title:'Neznámá cena',valueCzk:0});
 assert.equal(zero.valueCzk,null);
 assert.match(api.tenderValueText(zero),/nejednoznačná/);
 const foreign=api.cleanTender({title:'EUR zakázka',estimatedValue:1250,estimatedCurrency:'EUR',currency:'EUR'});
 assert.equal(foreign.valueCzk,null);
 assert.equal(foreign.estimatedValue,1250);
 assert.ok(api.tenderValueText(foreign).includes('EUR'));
 const czk=api.cleanTender({title:'CZK zakázka',estimatedValue:2500,estimatedCurrency:'CZK'});
 assert.equal(czk.valueCzk,2500);
 assert.ok(api.tenderValueText(czk).includes('CZK'));
});


test('PWA manifest exposes a scalable icon and an iOS home-screen PNG icon',async()=>{
 const manifest=JSON.parse(await readFile(new URL('../manifest.webmanifest',import.meta.url),'utf8'));
 const appIcon=await readFile(new URL('../icons/apple-touch-icon.png',import.meta.url));
 const svg=await readFile(new URL('../icons/icon.svg',import.meta.url),'utf8');
 assert.ok(manifest.icons.some(icon=>icon.src==='./icons/icon.svg'&&icon.type==='image/svg+xml'));
 assert.ok(manifest.icons.some(icon=>icon.src==='./icons/apple-touch-icon.png'&&icon.sizes==='180x180'));
 assert.deepEqual(Array.from(appIcon.subarray(0,8)),[137,80,78,71,13,10,26,10]);
 assert.match(svg,/<svg[^>]+viewBox="0 0 180 180"/);
 assert.match(html,/rel="apple-touch-icon"[^>]+apple-touch-icon\.png/);
 assert.match(html,/apple-mobile-web-app-capable" content="yes"/);
 assert.match(html,/apple-mobile-web-app-title" content="IPPM"/);
});

test('service worker precaches both PWA icon assets',async()=>{
 const worker=await readFile(new URL('../sw.js',import.meta.url),'utf8');
 assert.match(worker,/\.\/icons\/icon\.svg/);
 assert.match(worker,/\.\/icons\/apple-touch-icon\.png/);
});

test('production smoke checker covers the deployed shell, PWA assets and both public feeds',async()=>{
 const checker=await readFile(new URL('../scripts/production-smoke.mjs',import.meta.url),'utf8');
 const workflow=await readFile(new URL('../.github/workflows/production-smoke.yml',import.meta.url),'utf8');
 new vm.Script('(async()=>{'+checker+'})()');
 for(const token of ['manifest.webmanifest','sw.js','icons/icon.svg','icons/apple-touch-icon.png','data/live-tenders.json','data/ted-tenders.json','schemaVersion','Production smoke test passed',"img-src 'self' data:"]) assert.ok(checker.includes(token),token);
 assert.match(checker,/attempt <= 3/);
 assert.match(checker,/response\.status !== 404/);
 assert.match(workflow,/push:\s*branches: \[main\]/);
 assert.match(workflow,/workflow_dispatch:/);
 assert.match(workflow,/if: github\.event_name == 'push'/);
 assert.match(workflow,/sleep 90/);
 assert.match(workflow,/timeout-minutes: 12/);
 assert.match(workflow,/node scripts\/production-smoke\.mjs/);
});


test('restricted TED procedures use their participation deadline when no offer deadline exists',()=>{
 const script=appSource;
 const helper=script.match(/function effectiveTenderDeadline\(t\)\{[^\n]*\}/)?.[0];
 assert.ok(helper,'effective deadline helper must exist');
 const fieldKey=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
 const deadline=vm.runInNewContext('('+helper+')',{fieldKey});
 assert.equal(deadline({procedureType:'restricted',participationDeadline:'2026-12-03'}),'2026-12-03');
 assert.equal(deadline({procedureType:'užší řízení',participationDeadline:'2026-12-03'}),'2026-12-03');
 assert.equal(deadline({procedureType:'open',participationDeadline:'2026-12-03'}),'');
 assert.equal(deadline({procedureType:'restricted',deadline:'2026-12-10',participationDeadline:'2026-12-03'}),'2026-12-10');
});


test('iPhone header respects safe area and displays signature with live counters',()=>{
 assert.match(html,/class="app-header"/);
 assert.match(html,/by Schmied Dominik/);
 assert.match(html,/Evidence: '\+total/);
 assert.match(html,/Aktivní: '\+active\.length/);
 assert.match(html,/Nové: '\+fresh/);
 assert.match(html,/Archiv: '\+archived/);
 assert.match(html,/padding:calc\(13px \+ env\(safe-area-inset-top\)\)/);
 assert.match(html,/\.app-header\{position:sticky;top:0/);
 assert.match(html,/\.signature\{font-family:Georgia/);
 assert.match(html,/\.tabs button\{min-width:0;min-height:50px/);
  assert.match(html,/function setPage\(p\).*render\(\);window\.scrollTo\(0,0\);\}/);
});
test('print export isolates the tender report and restores the application after printing',()=>{
 assert.match(html,/body\.printing>\*:not\(#printRoot\)\{display:none!important\}/);
 assert.match(html,/body\.printing>#printRoot\{display:block!important/);
 assert.match(html,/root\.setAttribute\('aria-hidden','false'\);document\.body\.classList\.add\('printing'\)/);
 assert.match(html,/requestAnimationFrame\(\(\)=>window\.print\(\)\)/);
 assert.match(html,/document\.body\.classList\.remove\('printing'\)/);
});


test('header counters use the same cross-source deduplicated opportunity model as the lists',()=>{
 assert.match(html,/function updateStatus\(\)\{const active=displayTenderRecords\(db\.tenders\.filter\(t=>!t\.archived\)\),archived=displayTenderRecords\(db\.tenders\.filter\(t=>t\.archived\)\)/);
 assert.doesNotMatch(html,/function updateStatus\(\)\{const total=db\.tenders\.length/);
});
test('region filter covers all Czech NUTS3 regions and is retained after rerender',()=>{
 assert.match(html,/const REGION_NAMES=Object\.freeze\(Object\.values\(NUTS3_NAMES\)\)/);
 assert.match(html,/function regionForTender\(t\)/);
 assert.match(html,/id="regionFilter"/);
 assert.match(html,/regionFilter==='all'\|\|regionForTender\(t\)===regionFilter/);
 assert.match(html,/a\.querySelectorAll\('#regionFilter'\)\.forEach\(x=>x\.value=regionFilter\)/);
 assert.match(html,/e\.target\.id==='regionFilter'/);
});
test('tender cards have distinct urgency treatment and tab changes avoid movement transforms',()=>{
 assert.match(html,/class="card tender-card" data-priority=/);
 for(const priority of ['normal','soon','urgent','expired'])assert.ok(html.includes('data-priority="'+priority+'"')||html.includes('data-priority=\\\"'+priority+'\\\"'));
 assert.match(html,/@keyframes ippm-page-fade/);
 assert.doesNotMatch(html,/@keyframes ippm-page-flip/);
 assert.match(html,/function setPage\(p\).*render\(\);window\.scrollTo\(0,0\);\}/);
 assert.match(html,/prefers-reduced-motion:reduce\)\{#app\.page-enter\{animation:none\}/);
});
test('tender detail dialog resets scroll position, supports the iPhone sheet and exposes a close button',()=>{
 assert.match(html,/function showModal\(html,variant='dialog'\)\{const m=\$\('#modal'\);if\(!m\.open\)modalReturnFocus=document\.activeElement;.*m\.innerHTML=.*dialog-close/);
 assert.match(html,/m\.classList\.toggle\('detail-sheet',variant==='detail-sheet'\)/);
 assert.match(html,/m\.setAttribute\('aria-labelledby',heading\.id\)/);
 assert.match(html,/showModal\(detailHtml,'detail-sheet'\)/);
 assert.match(html,/\.dialog-close\{[^}]*width:44px/);
 assert.match(html,/dialog#modal\{position:fixed;inset-block-start:max\(12px,env\(safe-area-inset-top\)\)/);
 assert.match(html,/dialog#modal\.detail-sheet\{position:fixed;inset:auto 0 0/);
});

test('Supabase cloud sync uses authenticated per-user workspace and optimistic revision control',()=>{
 assert.match(html,/SUPABASE_URL='https:\/\/frwzuqwcugghpiysxfbo\.supabase\.co'/);
 assert.match(html,/sb_publishable_/);
 assert.match(html,/sync_user_workspace/);
 assert.match(html,/p_expected_revision:expectedRevision/);
 assert.match(html,/mergeWorkspace\(db,remotePayload\)/);
 assert.match(html,/for\(let attempt=1;attempt<=3;attempt\+\+\)/);
 assert.match(html,/workspace_revision_conflict|conflict/i);
 assert.match(html,/cloudReady/);
 assert.match(html,/Místní změny čekají na dokončení editace před sloučením s cloudem|Sloučení počká na dokončení editace/);
 assert.match(html,/cloudEnabled/);
 assert.match(html,/setInterval\(pollCloud,30000\)/);
 assert.match(html,/data-action=\"cloudPull\"/);
 assert.match(html,/data-action=\"cloudEnable\"/);
 assert.doesNotMatch(html,/service_role|sb_secret_/i);
});


test('Content Security Policy explicitly permits Supabase within connect-src',()=>{
 const policy=documentHtml.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)?.[1];
 assert.ok(policy,'CSP meta policy must exist');
 const connect=policy.split(';').map(part=>part.trim()).find(part=>part.startsWith('connect-src '));
 assert.ok(connect,'connect-src directive must exist');
 assert.ok(connect.includes('https://frwzuqwcugghpiysxfbo.supabase.co'),'Supabase host must be part of connect-src');
 assert.equal(policy.includes('; https://frwzuqwcugghpiysxfbo.supabase.co'),false,'Supabase host must not be emitted as an invalid standalone directive');
});


test('cloud restore creates a durable local backup before replacing local evidence',()=>{
 assert.match(html,/async function backupBeforeCloudReplace\(reason,revision\)/);
 assert.match(html,/objectStore\('kv'\)\.put\(snapshot,key\)/);
 assert.match(html,/localStorage\.setItem\('ippm_pre_cloud_restore_backup',serialized\)/);
 assert.match(html,/throw new Error\('Místní zálohu před přepsáním se nepodařilo bezpečně uložit/);
 const pull=html.match(/async function cloudPull\(showMessage=true\)\{([\s\S]*?)\nasync function enableCloudSync/ )?.[1];
 assert.ok(pull,'cloudPull function must exist');
 assert.ok(pull.indexOf('backupBeforeCloudReplace')<pull.indexOf('cloudApplyingRemote=true'),'manual restore must back up before replacing local state');
 const poll=html.match(/async function pollCloud\(\)\{([\s\S]*?)\nfunction startCloudPolling/ )?.[1];
 assert.ok(poll,'pollCloud function must exist');
 assert.ok(poll.indexOf('backupBeforeCloudReplace')<poll.indexOf('db=merged'),'automatic refresh must back up before persisting a merged workspace');
 assert.match(poll,/mergeWorkspace\(db,remotePayload\)/);
});

test('re-import preserves user seen and manual archive state through the extracted domain module',async()=>{
  const app=await readFile(new URL('../index.html',import.meta.url),'utf8');
 const moduleSource=await readFile(new URL('../scripts/tender-state.js',import.meta.url),'utf8');
 assert.match(app,/<script src="\.\/scripts\/tender-state\.js"><\/script>/);
  assert.match(app,/script-src 'self'; style-src 'self'/);
 const context={window:{}};
 vm.runInNewContext(moduleSource,context);
 const merge=context.window.IPPMTenderState.mergeImportedTender;
 assert.equal(typeof merge,'function');
 const manuallyArchived=merge(
  {id:'isvz-1',seen:true,archived:true,archiveReason:'manual',archivedAt:'2026-11-20T10:00:00Z',createdAt:'2026-10-01T10:00:00Z',manualRestoredDeadline:'2026-11-30'},
  {id:'isvz-1',seen:false,archived:false,archiveReason:'',title:'Aktualizovaný název',deadline:'2026-12-20',createdAt:'2026-12-01'}
 );
 assert.equal(manuallyArchived.seen,true);
 assert.equal(manuallyArchived.archived,true);
 assert.equal(manuallyArchived.archiveReason,'manual');
 assert.equal(manuallyArchived.archivedAt,'2026-11-20T10:00:00Z');
 assert.equal(manuallyArchived.createdAt,'2026-10-01T10:00:00Z');
 assert.equal(manuallyArchived.manualRestoredDeadline,'2026-11-30');
 assert.equal(manuallyArchived.title,'Aktualizovaný název');
 const autoArchived=merge(
  {id:'isvz-2',seen:true,archived:true,archiveReason:'deadline_expired',archivedAt:'2026-11-01'},
  {id:'isvz-2',seen:false,archived:false,archiveReason:'',deadline:'2027-01-15'}
 );
 assert.equal(autoArchived.seen,true);
 assert.equal(autoArchived.archived,false,'source refresh may reopen a system-expired record when its deadline changes');
});


test('production smoke checker verifies the live ISVZ proxy with HEAD and a 32-byte Range request',async()=>{
 const checker=await readFile(new URL('../scripts/production-smoke.mjs',import.meta.url),'utf8');
 assert.match(checker,/method: 'HEAD'/);
 assert.match(checker,/forceFunctionRegion=eu-central-1/);
 assert.match(checker,/x-sb-edge-region/);
 assert.match(checker,/headers: \{ Range: 'bytes=0-31' \}/);
 assert.match(checker,/proxyRange\.status !== 206/);
 assert.match(checker,/x-archive-name/);
 assert.match(checker,/zipPrefix\[0\] !== 0x50/);
});


test('M3-04 provides accessible dialog naming, initial focus, focus restoration and visible keyboard focus',()=>{
 assert.match(appSource,/let modalReturnFocus=null/);
 assert.match(appSource,/m\.setAttribute\('aria-labelledby',heading\.id\)/);
 assert.match(appSource,/heading\.focus\(\{preventScroll:true\}\)/);
 assert.match(appSource,/addEventListener\('close',\(\)=>\{const target=modalReturnFocus/);
 assert.match(appSource,/target\.focus\(\{preventScroll:true\}\)/);
 assert.match(cssSource,/:where\(button,a,input,select,textarea,\[tabindex\]\):focus-visible\{outline:3px solid/);
 assert.match(cssSource,/button\.tender-title\{display:flex;align-items:center;min-height:44px/);
 assert.match(cssSource,/\.dashboard-link\{min-height:44px\}/);
});


test('M3-05 provides accessible initial loading, offline, empty, fatal-error and feed-loading states',()=>{
 assert.match(documentHtml,/id="networkStatus" role="status" aria-live="polite" hidden/);
 assert.match(documentHtml,/class="loading-state" role="status" aria-live="polite"/);
 assert.match(appSource,/data-empty-state="overview"/);
 assert.match(appSource,/data-empty-state="tenders"/);
 assert.match(appSource,/data-empty-state="archive"/);
 assert.match(appSource,/Offline režim · zobrazuji uložená data/);
 assert.match(appSource,/function setFeedLoading\(action,loading,label\)/);
 assert.match(appSource,/finally\{liveFeedLoading=false;setFeedLoading/);
 assert.match(appSource,/finally\{tedFeedLoading=false;setFeedLoading/);
 assert.match(appSource,/boot\(\)\.catch\(error=>/);
 assert.match(cssSource,/\.error-state\{border-color:var\(--danger\)/);
});


test('M3-06 first-run onboarding reuses local CPV and region preferences and persists completion',()=>{
 assert.match(appSource,/data-onboarding="first-run"/);
 assert.match(appSource,/data-action="onboardingRecommended"/);
 assert.match(appSource,/data-action="onboardingCustom"/);
 assert.match(appSource,/onboardingCompletedAt=now/);
 assert.match(appSource,/Každý CPV kód musí obsahovat přesně 8 číslic/);
 assert.match(cssSource,/\.onboarding-regions/);
});


test('settings and backup restore controls connect their visible labels',()=>{
 for(const id of ['cpv','keywords','negative','minValue','maxValue','regions','theme','nenUrl','hlidarUrl','restore']) assert.match(appSource,new RegExp('for="'+id+'"'));
});


test('M3-01 defines semantic color tokens for light, dark and automatic themes',()=>{
 for(const token of ['--text-muted','--text-label','--surface-subtle','--surface-subtle-text','--control-bg','--control-border','--focus-ring','--primary-bg','--primary-text','--badge-neutral-bg','--badge-good-text','--badge-warn-text','--badge-bad-text','--tab-active-bg','--tab-active-text','--priority-normal-bg','--priority-soon-bg','--priority-urgent-bg','--priority-expired-bg']) assert.ok(cssSource.includes(token),'missing design token '+token);
 assert.match(cssSource,/body\[data-theme="dark"\]\{[\s\S]*?--text-muted:#b7c5bb/);
 assert.match(cssSource,/@media\(prefers-color-scheme:dark\)\{\s*body\[data-theme="auto"\]\{/);
 assert.match(cssSource,/body\[data-page\] \.tabs button\[data-page\]\[aria-current="page"\]\{background:var\(--tab-active-bg\);color:var\(--tab-active-text\)\}/);
 assert.match(cssSource,/:where\(button,a,input,select,textarea,\[tabindex\]\):focus-visible\{outline:3px solid var\(--focus-ring\)/);
 assert.match(cssSource,/\.badge\.good\{background:var\(--badge-good-bg\);color:var\(--badge-good-text\);border-color:var\(--badge-good-border\)\}/);
});


test('M3-07 disables all animation, transitions and smooth scrolling for reduced-motion users',()=>{
 assert.ok(cssSource.includes('@media (prefers-reduced-motion: reduce)'));
 assert.match(cssSource,/animation: none !important;/);
 assert.match(cssSource,/scroll-behavior: auto !important;/);
 assert.match(cssSource,/transition: none !important;/);
});


test('production smoke checker validates the v13 service worker and maskable PWA icon',async()=>{
 const checker=await readFile(new URL('../scripts/production-smoke.mjs',import.meta.url),'utf8');
 assert.match(checker,/ippm-shell-v13/);
 assert.match(checker,/\.\/icons\/icon-maskable\.svg/);
 assert.match(checker,/purpose === 'maskable'/);
 assert.match(checker,/target\.kind === 'maskable-svg'/);
});
