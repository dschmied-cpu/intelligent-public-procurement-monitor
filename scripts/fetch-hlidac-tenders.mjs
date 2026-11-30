import { writeFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';

const ENDPOINT = 'https://mcp.api.hlidacstatu.cz';
const OUTPUT = process.env.IPPM_OUTPUT || 'data/live-tenders.json';
const CPV_CODES = ['77310000-6','77300000-3','77340000-5','77211600-8','77314000-4','77312000-0','77211400-6','77211500-5'];
const token = process.env.HLIDAC_STATU_API_TOKEN;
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
      authorization: \`Bearer \${token}\`,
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
    throw new Error(\`Hlídač státu MCP HTTP \${response.status}: \${safe}\`);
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
  if (cz) return \`\${cz[3]}-\${cz[2].padStart(2,'0')}-\${cz[1].padStart(2,'0')}\`;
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
function unwrap(value, depth = 0) {
  if (depth > 6 || value == null) return [];
  if (Array.isArray(value)) return value.flatMap(item => unwrap(item, depth + 1));
  if (typeof value !== 'object') return [];
  const title = get(value, ['Name','Nazev','Title','TenderName','NameOfTender','NazevZakazky']);
  const url = get(value, ['source_Url','sourceUrl','SourceUrl','Url','URL']);
  if (title && url) return [value];
  for (const name of ['items','Items','results','Results','tenders','Tenders','data','Data','records','Records','value','Value']) {
    const nested = get(value, [name]);
    if (nested != null) {
      const rows = unwrap(nested, depth + 1);
      if (rows.length) return rows;
    }
  }
  return [];
}
function normalize(row) {
  const sourceUrl = asText(get(row, ['source_Url','sourceUrl','SourceUrl']));
  if (!/^https?:\/\//i.test(sourceUrl)) return null;
  const cpvRaw = get(row, ['CPV','CPV_Codes','CPVCodes','CpvCodes','Cpv']);
  const cpv = (Array.isArray(cpvRaw) ? cpvRaw : cpvRaw == null ? [] : [cpvRaw])
    .map(item => typeof item === 'object' ? asText(get(item,['Code','Kod','Value','CPV'])) : asText(item))
    .filter(Boolean);
  const authorityRaw = get(row, ['ContractingAuthority','Customer','Zadavatel','CustomerName','ContractingAuthorityName']);
  const authority = typeof authorityRaw === 'object'
    ? asText(get(authorityRaw,['Name','Nazev','Jmeno','Value']))
    : asText(authorityRaw);
  const currency = asText(get(row, ['Currency','CurrencyCode','PriceCurrency','EstimatedPriceCurrency','FinalPriceCurrency']));
  const priceRaw = get(row, ['FinalPriceWithoutVAT','FinalPrice','EstimatedPriceWithoutVAT','EstimatedPrice','ValueWithoutVAT','Price','Cena']);
  const price = /^(CZK|Kc|Kč)?$/i.test(currency) ? asNumber(priceRaw) : null;
  const idValue = asText(get(row, ['ID','Id','TenderID','TenderId','SystemNumber','EvidencniCislo']));
  const title = asText(get(row, ['Name','Nazev','Title','TenderName','NameOfTender','NazevZakazky']));
  if (!title) return null;
  return {
    id: idValue ? \`hlidac-\${idValue}\` : \`hlidac-\${Buffer.from(sourceUrl).toString('base64url').slice(0,32)}\`,
    title,
    authority,
    description: asText(get(row, ['Description','Popis','Subject','Predmet','TenderDescription'])),
    cpv,
    valueCzk: price,
    currency: currency || 'Neuvedena',
    deadline: asDate(get(row, ['Bid_Deadline','BidDeadline','SubmissionDeadline','Deadline','LhutaProPodani','DateOfSubmission'])),
    location: asText(get(row, ['PlaceOfPerformance','Location','Region','MistoPlneni','Place'])),
    url: sourceUrl,
    source: 'Hlídač státu',
    sourceLicense: 'CC BY 4.0 (ověřit případné výjimky u konkrétního záznamu)',
    status: asText(get(row, ['Status','State','Stav'])) || 'Otevřená dle filtru API',
    publishedAt: asDate(get(row, ['DateAdded','Published','PublicationDate','DatePublished'])),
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
const called = await rpc({
  jsonrpc:'2.0',id:2,method:'tools/call',
  params:{
    name:'search_public_tenders',
    arguments:{
      cpv_codes:CPV_CODES,
      open_tenders_only:true,
      number_of_results:50,
      page:1,
      order_result:'DateAddedDesc'
    }
  }
},headers);
if (called.data?.error) throw new Error(called.data.error.message || 'Vyhledávání zakázek selhalo.');
const result = called.data?.result;
let payload = result?.structuredContent ?? result;
if (Array.isArray(result?.content)) {
  const textBlock = result.content.find(item => item.type === 'text' && item.text);
  if (textBlock) {
    try { payload = JSON.parse(textBlock.text); } catch { /* structuredContent or raw MCP result remains */ }
  }
}
const rows = unwrap(payload);
const tenders = rows.map(normalize).filter(Boolean);
const unique = [...new Map(tenders.map(t => [t.url,t])).values()];
const output = {
  schemaVersion:1,
  source:'Hlídač státu MCP',
  license:'CC BY 4.0 unless a record states otherwise',
  fetchedAt:new Date().toISOString(),
  query:{cpvCodes:CPV_CODES,openTendersOnly:true,page:1,pageSize:50},
  count:unique.length,
  records:unique
};
await mkdir(dirname(OUTPUT),{recursive:true});
await writeFile(OUTPUT,JSON.stringify(output,null,2)+'\n','utf8');
console.log(\`Hlídač státu: načteno \${rows.length} kandidátů, publikovatelných \${unique.length} záznamů se zdrojovým URL.\`);
console.log(\`Datový soubor: \${OUTPUT}; MCP protokol \${protocol}; stránka 1/50.\`);
if (rows.length && !unique.length) console.log('UPOZORNĚNÍ: odpověď MCP měla záznamy, ale nepodařilo se bezpečně rozpoznat název a source_Url; prázdný dataset nebude použit jako důkaz nulových zakázek.');
