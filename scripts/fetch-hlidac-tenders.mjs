import { writeFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { PAGE_SIZE, resolvePageCount } from './tender-pagination.mjs';

const ENDPOINT = 'https://mcp.api.hlidacstatu.cz';
const OUTPUT = process.env.IPPM_OUTPUT || 'data/live-tenders.json';
// Hlídač matches CPV prefixes with startsWith; use category prefixes (without check digits)
// so subordinate codes are included. The API combines array entries with OR.
const CPV_CODES = ['7730','7731','7734','7721'];
const publishedFromDate = (() => { const date = new Date(); date.setUTCDate(date.getUTCDate() - 180); return date.toISOString().slice(0,10); })();
const token = process.env.HLIDAC_STATU_API_TOKEN;
const maxPages = Number.parseInt(process.env.IPP_MAX_PAGES || '3', 10);
if (!Number.isInteger(maxPages) || maxPages < 1 || maxPages > 3) throw new Error('IPP_MAX_PAGES musí být celé číslo 1 až 3.');
if (!token) throw new Error('Chybí GitHub Actions secret HLIDAC_STATU_API_TOKEN.');

function parseBody(body) {
  const text = body.trim();
  if (!text) return null;
  const lines = text.split(/\r?\n/);
  const data = lines.filter(line => line.startsWith('data:')).map(line => line.slice(5).trim()).join('\n');
  return JSON.parse(data || text);
}
async function rpc(payload, headers = {}) {
  const response = await fetch(ENDPOINT, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...headers
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(45000)
  });
  const body = await response.text();
  if (!response.ok) {
    const safe = body.replaceAll(token, '[REDACTED]').replace(/[\r\n\t]+/g, ' ').slice(0, 900);
    throw new Error(`Hlídač státu MCP HTTP ${response.status}: ${safe}`);
  }
  return { response, data: parseBody(body) };
}
function key(value) {
  return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
}
function get(obj, aliases) {
  if (!obj || typeof obj !== 'object') return undefined;
  const entries = Object.entries(obj);
  for (const alias of aliases) {
    const found = entries.find(([name, value]) => key(name) === key(alias) && value != null && value !== '');
    if (found) return found[1];
  }
}
function asText(value) {
  if (value == null) return '';
  if (typeof value === 'string' || typeof value === 'number') return String(value).trim();
  if (Array.isArray(value)) return value.map(asText).filter(Boolean).join(', ');
  if (typeof value === 'object') return asText(get(value, ['Name','Nazev','Value','Code','Kod','Text','Jmeno']));
  return '';
}
function asDate(value) {
  if (value == null || value === '') return '';
  const raw = String(value).trim();
  const iso = raw.match(/^(\d{4}-\d{2}-\d{2})/);
  if (iso) return iso[1];
  const cz = raw.match(/^(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})/);
  if (cz) return `${cz[3]}-${cz[2].padStart(2,'0')}-${cz[1].padStart(2,'0')}`;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0,10);
}
function asNumber(value) {
  if (value == null || value === '') return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const raw = String(value).trim().replace(/[\s\u00a0]/g,'').replace(/[^0-9,.-]/g,'');
  if (!raw) return null;
  let normalized = raw;
  const comma = raw.lastIndexOf(','), dot = raw.lastIndexOf('.');
  if (comma >= 0 && dot >= 0) normalized = comma > dot ? raw.replace(/\./g,'').replace(',','.') : raw.replace(/,/g,'');
  else if (comma >= 0) normalized = raw.replace(',','.');
  else if ((raw.match(/\./g)||[]).length > 1 || /\.\d{3}$/.test(raw)) normalized = raw.replace(/\./g,'');
  const n = Number(normalized);
  return Number.isFinite(n) ? n : null;
}
function unwrap(value, seen = new WeakSet()) {
  if (value == null || typeof value !== 'object' || seen.has(value)) return [];
  seen.add(value);
  if (Array.isArray(value)) return value.flatMap(item => unwrap(item, seen));
  const title = get(value, ['Name','Nazev','Title','TenderName','NameOfTender','NazevZakazky','Tender_Name','PublicTenderName']);
  const source = get(value, ['source_Url','sourceUrl','SourceUrl','Source_URL','PublicTenderUrl']);
  if (title && source) return [value];
  return Object.values(value).flatMap(child => unwrap(child, seen));
}
function parseToolPayload(result) {
  if (result?.isError) throw new Error('Hlídač státu MCP označil tools/call jako isError=true: ' + JSON.stringify(result.content || []).slice(0,1200));
  const candidates = [result?.structuredContent, result?.content, result];
  for (const candidate of candidates) {
    if (typeof candidate === 'string') {
      try { return JSON.parse(candidate); } catch { continue; }
    }
    if (Array.isArray(candidate)) {
      for (const item of candidate) {
        if (typeof item?.text === 'string') {
          try { return JSON.parse(item.text); } catch { /* inspect as plain text below */ }
        }
      }
    }
    if (candidate && typeof candidate === 'object') return candidate;
  }
  return null;
}
function normalize(row) {
  const sourceUrl = asText(get(row, ['source_Url','sourceUrl','SourceUrl']));
  if (!/^https?:\/\//i.test(sourceUrl)) return null;
  const cpvRaw = get(row, ['CPV','CPV_Codes','CPVCodes','CpvCodes','Cpv']);
  const cpv = (Array.isArray(cpvRaw) ? cpvRaw : cpvRaw == null ? [] : [cpvRaw])
    .map(item => typeof item === 'object' ? asText(get(item,['Code','Kod','Value','CPV'])) : asText(item))
    .filter(Boolean);
  const authorityRaw = get(row, ['ContractingAuthority','Customer','Zadavatel','CustomerName','ContractingAuthorityName','Contracting_Authority']);
  const authority = typeof authorityRaw === 'object'
    ? asText(get(authorityRaw,['Name','Nazev','Jmeno','Value']))
    : asText(authorityRaw);
  const currency = asText(get(row, ['Currency','CurrencyCode','PriceCurrency','EstimatedPriceCurrency','FinalPriceCurrency']));
  const priceRaw = get(row, ['FinalPriceWithoutVAT','FinalPrice','EstimatedPriceWithoutVAT','EstimatedPrice','ValueWithoutVAT','Price','Cena','Final_Value_Without_VAT','Estimated_Value_Without_VAT','Final_Value','Estimated_Value']);
  const price = /^(CZK|Kc|Kč)?$/i.test(currency) ? asNumber(priceRaw) : null;
  const idValue = asText(get(row, ['ID','Id','TenderID','TenderId','Public_Tender_Id','SystemNumber','EvidencniCislo']));
  const title = asText(get(row, ['Name','Nazev','Title','TenderName','NameOfTender','NazevZakazky','Tender_Name']));
  if (!title) return null;
  const deadline = asDate(get(row, ['Bid_Deadline','BidDeadline','SubmissionDeadline','Deadline','LhutaProPodani','DateOfSubmission']));
  const tenderState = asText(get(row, ['Status','State','Stav','Tender_State']));
  return {
    id: idValue ? `hlidac-${idValue}` : `hlidac-${Buffer.from(sourceUrl).toString('base64url').slice(0,32)}`,
    title,
    authority,
    description: asText(get(row, ['Description','Popis','Subject','Predmet','TenderDescription','Tender_Description'])),
    cpv,
    valueCzk: price,
    currency: currency || 'Neuvedena',
    deadline,
    deadlineVerification: deadline ? 'verified_from_search_result' : 'missing_in_search_result',
    location: asText(get(row, ['PlaceOfPerformance','Location','Region','MistoPlneni','Place','Place_Of_Performance','PlaceOfPerformanceName'])),
    url: sourceUrl,
    source: 'Hlídač státu',
    sourceLicense: 'CC BY 4.0 (ověřit případné výjimky u konkrétního záznamu)',
    status: deadline ? (tenderState || 'Otevřená dle filtru API') : `${tenderState || 'Otevřená dle filtru API'} – termín podání neověřen`,
    publishedAt: asDate(get(row, ['DateAdded','Published','PublicationDate','DatePublished','Published_On'])),
    fetchedAt: new Date().toISOString()
  };
}
const initialized = await rpc({
  jsonrpc:'2.0', id:1, method:'initialize',
  params:{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'ippm-live-monitor',version:'1.0.0'}}
});
if (initialized.data?.error) throw new Error(initialized.data.error.message || 'MCP initialize selhal.');
const protocol = initialized.data?.result?.protocolVersion;
const session = initialized.response.headers.get('mcp-session-id');
if (!protocol || !session) throw new Error('MCP initialize nevrátil platnou verzi protokolu a session ID.');
const headers = {'mcp-session-id':session,'mcp-protocol-version':protocol};
const ready = await rpc({jsonrpc:'2.0',method:'notifications/initialized'},headers);
if (ready.data?.error) throw new Error(ready.data.error.message || 'MCP initialized selhal.');

// Discover the live search contract before sending filters. This keeps the
// scheduled query aligned with the MCP server's current schema and makes
// filter semantics auditable in Actions logs without exposing credentials.
const listed = await rpc({jsonrpc:'2.0',id:2,method:'tools/list'},headers);
if (listed.data?.error) throw new Error(listed.data.error.message || 'MCP tools/list selhal.');
const searchTool = listed.data?.result?.tools?.find(tool => tool.name === 'search_public_tenders');
if (!searchTool) throw new Error('MCP server nepublikuje nástroj search_public_tenders.');
const searchSchema = searchTool.inputSchema || {};
console.log('MCP search_public_tenders – aktuální vstupní schéma:', JSON.stringify({
  description: searchTool.description || '',
  inputSchema: searchSchema
}));
const schemaProperties = searchSchema.properties || {};
for (const requiredField of ['cpv_codes','published_from_date','open_tenders_only','number_of_results','page','order_result']) {
  if (!(requiredField in schemaProperties)) {
    throw new Error(`MCP schéma search_public_tenders neobsahuje očekávaný parametr ${requiredField}; bezpečné vyhledávání nelze potvrdit.`);
  }
}
async function searchPage(page) {
  const called = await rpc({
    jsonrpc:'2.0',id:page+1,method:'tools/call',
    params:{
      name:'search_public_tenders',
      arguments:{
        cpv_codes:CPV_CODES,
        published_from_date:publishedFromDate,
        open_tenders_only:true,
        number_of_results:PAGE_SIZE,
        page,
        order_result:'DateAddedDesc'
      }
    }
  },headers);
  if (called.data?.error) throw new Error(called.data.error.message || `Vyhledávání zakázek na stránce ${page} selhalo.`);
  const result = called.data?.result;
  if (!result) throw new Error(`MCP tools/call nevrátilo pole result pro stránku ${page}.`);
  const payload = parseToolPayload(result);
  const pageRows = unwrap(payload);
  const total = asNumber(get(payload, ['total_Found_Results','totalFoundResults','total','totalCount','total_count','TotalCount','count','Count','totalResults','TotalResults']));
  console.log('MCP stránka:', JSON.stringify({
    page,
    isError: result?.isError === true,
    resultKeys: Object.keys(result || {}),
    structuredKeys: result?.structuredContent && typeof result.structuredContent === 'object' ? Object.keys(result.structuredContent) : [],
    contentTypes: Array.isArray(result?.content) ? result.content.map(x => x?.type || typeof x) : [],
    records: pageRows.length,
    reportedTotal: total
  }));
  return { rows: pageRows, total };
}


function summarizeDetailShape(value, depth = 0, seen = new WeakSet()) {
  if (value == null) return null;
  if (typeof value === 'string') return { type: 'string', length: value.length };
  if (typeof value !== 'object') return { type: typeof value };
  if (seen.has(value)) return { type: 'circular' };
  seen.add(value);
  if (Array.isArray(value)) {
    return { type: 'array', length: value.length, sample: depth < 3 ? value.slice(0, 2).map(item => summarizeDetailShape(item, depth + 1, seen)) : undefined };
  }
  const entries = Object.entries(value);
  const fields = {};
  for (const [name, child] of entries.slice(0, 30)) {
    fields[name] = depth < 3 ? summarizeDetailShape(child, depth + 1, seen) : (child == null ? null : typeof child);
  }
  return { type: 'object', keys: entries.map(([name]) => name).slice(0, 60), fields };
}

function findTextByAliases(value, aliases, seen = new WeakSet()) {
  if (value == null || typeof value !== 'object' || seen.has(value)) return '';
  seen.add(value);
  const direct = asText(get(value, aliases));
  if (direct) return direct;
  for (const child of Object.values(value)) {
    const found = findTextByAliases(child, aliases, seen);
    if (found) return found;
  }
  return '';
}

async function enrichMissingDescriptions(records) {
  const detailTool = listed.data?.result?.tools?.find(tool => tool.name === 'get_public_tender_detail');
  if (!detailTool) {
    console.warn('MCP neposkytuje get_public_tender_detail; popisy zůstávají pouze podle výsledků vyhledávání.');
    return records;
  }
  const detailProperties = detailTool.inputSchema?.properties || {};
  if (!('public_tender_id' in detailProperties)) {
    console.warn('Detailní nástroj nemá očekávaný parametr public_tender_id; doplnění popisů přeskočeno.');
    return records;
  }
  const missing = records.filter(record => !record.description && /^hlidac-[0-9a-f-]{36}$/i.test(record.id)).slice(0, 15);
  let enriched = 0, failed = 0;
  let diagnosticLogged = false;
  for (const record of missing) {
    const publicTenderId = record.id.slice('hlidac-'.length);
    try {
      const called = await rpc({
        jsonrpc:'2.0', id:1000 + enriched + failed, method:'tools/call',
        params:{
          name:'get_public_tender_detail',
          arguments:{public_tender_id:publicTenderId,include_documents_content:false}
        }
      },headers);
      if (called.data?.error) throw new Error(called.data.error.message || 'Detail API vrátilo chybu.');
      const rawDetail = called.data?.result;
      const detail = parseToolPayload(rawDetail);
      const description = findTextByAliases(detail, [
        'tender_Description','Tender_Description','tenderDescription',
        'Description','Popis','Subject','Predmet'
      ]);
      if (!diagnosticLogged || !description) {
        diagnosticLogged = true;
        console.log('Hlídač detail field diagnostic:', JSON.stringify({
          tenderId:publicTenderId,
          resultKeys:Object.keys(rawDetail || {}),
          structuredKeys:rawDetail?.structuredContent && typeof rawDetail.structuredContent === 'object' ? Object.keys(rawDetail.structuredContent) : [],
          contentTypes:Array.isArray(rawDetail?.content) ? rawDetail.content.map(item => item?.type || typeof item) : [],
          detailKeys:detail && typeof detail === 'object' ? Object.keys(detail) : [],
          nestedDetailShape: detail && typeof detail === 'object' ? Object.fromEntries(['forms','originals','documents','source_Urls','source_Url'].filter(key => key in detail).map(key => [key, summarizeDetailShape(detail[key])])) : {},
          hasDescription:Boolean(description),
          descriptionLength:description.length
        }));
      }
      if (description) {
        record.description = description;
        record.descriptionVerification = 'verified_from_detail';
        enriched++;
      }
    } catch (error) {
      failed++;
      console.warn('Detail zakázky se nepodařilo načíst:', publicTenderId, String(error.message || error).slice(0,240));
    }
  }
  console.log('Doplnění popisů z detailů:', JSON.stringify({
    candidates:missing.length, enriched, failed,
    stillMissing:records.filter(record => !record.description).length
  }));
  return records;
}

const firstPage = await searchPage(1);
const reportedTotal = firstPage.total;
const pageCount = resolvePageCount(reportedTotal, PAGE_SIZE, maxPages);
const pages = [firstPage];
for (let page = 2; page <= pageCount; page++) {
  if (pages.at(-1).rows.length < PAGE_SIZE) break;
  pages.push(await searchPage(page));
}
const rows = pages.flatMap(page => page.rows);
if (reportedTotal == null && pages.at(-1).rows.length === PAGE_SIZE && pages.length === maxPages) {
  throw new Error(`MCP neposkytl celkový počet a limit ${maxPages} stránek byl vyčerpán. Úplnost výsledků nelze potvrdit; feed nebyl přepsán.`);
}
if (reportedTotal != null && rows.length < reportedTotal) {
  throw new Error(`MCP oznámil ${reportedTotal} výsledků, ale v ${pages.length} stránkách vrátil jen ${rows.length}. Výsledky jsou neúplné; feed nebyl přepsán.`);
}
const normalized = rows.map(normalize).filter(Boolean);
if (rows.length > 0 && normalized.length === 0) {
  throw new Error('MCP vrátil záznamy, ale žádný neprošel validací názvu a source_Url. Feed nebyl přepsán.');
}
await enrichMissingDescriptions(normalized);
const today = new Date().toISOString().slice(0,10);
const expired = normalized.filter(t => t.deadline && t.deadline < today);
const tenders = normalized.filter(t => !t.deadline || t.deadline >= today);
const unique = [...new Map(tenders.map(t => [t.url,t])).values()];
if (rows.length === 0 && reportedTotal !== 0) {
  throw new Error('MCP vrátil prázdnou nebo nerozpoznanou odpověď bez explicitního potvrzení nulového počtu. Feed nebyl přepsán.');
}
const output = {
  schemaVersion:1,
  source:'Hlídač státu MCP',
  license:'CC BY 4.0 unless a record states otherwise',
  fetchedAt:new Date().toISOString(),
  query:{cpvCodes:CPV_CODES,publishedFromDate,openTendersOnly:true,pageSize:PAGE_SIZE,pagesFetched:pages.length,maxPages},
  count:unique.length,
  reportedTotal:reportedTotal ?? rows.length,
  excludedExpiredCount:expired.length,
  records:unique
};
await mkdir(dirname(OUTPUT),{recursive:true});
await writeFile(OUTPUT,JSON.stringify(output,null,2)+'\n','utf8');
console.log(`Hlídač státu: MCP vrátil ${rows.length} záznamů z ${pages.length} stránek; validních ${normalized.length}; s neuplynulou lhůtou ${unique.length}; po lhůtě vyřazeno ${expired.length}; API total: ${reportedTotal ?? 'neuvedeno'}.`);
console.log(`Datový soubor: ${OUTPUT}; MCP protokol ${protocol}; rozsah stránek 1–${pages.length}, ${PAGE_SIZE} záznamů/stránku.`);

