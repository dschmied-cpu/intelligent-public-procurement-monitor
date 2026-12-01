import { mkdir, writeFile } from 'node:fs/promises';
import { isTenderCurrent, selectTenderDeadline } from './tender-deadlines.mjs';
import { dirname } from 'node:path';

const ENDPOINT = 'https://api.ted.europa.eu/v3/notices/search';
const OUTPUT = process.env.IPPM_TED_OUTPUT || 'data/ted-tenders.json';
const CPV_PREFIXES = ['7730','7731','7734','7721'];
const PAGE_SIZE = 250;
const MAX_PAGES = 100; // safety cap; ITERATION mode itself has no total-result cap.
const DAYS = 180;

const dateFrom = (() => { const d = new Date(); d.setUTCDate(d.getUTCDate() - DAYS); return d.toISOString().slice(0,10).replaceAll('-',''); })();
const today = new Date().toISOString().slice(0,10);
const cpvQuery = CPV_PREFIXES.map(prefix => `classification-cpv = ${prefix}*`).join(' OR ');
const COMPETITION_NOTICE_TYPES = ['cn-desg','cn-social','cn-standard','pin-cfc-social','pin-cfc-standard','qu-sy','subco'];
const noticeTypeQuery = `notice-type IN (${COMPETITION_NOTICE_TYPES.join(' ')})`;
const query = `(${cpvQuery}) AND buyer-country = CZE AND ${noticeTypeQuery} AND publication-date >= ${dateFrom} SORT BY publication-date DESC`;
const fields = [
  'publication-number','notice-title','description-proc','description-lot','description-part','description-glo','notice-type','notice-subtype','procedure-type','dps-usage-lot','dps-usage-part','buyer-name','buyer-country','publication-date',
  'deadline-receipt-tender-date-lot','deadline-date-lot','deadline-date-part','deadline','deadline-receipt-request','deadline-receipt-request-date-lot','classification-cpv',
  'estimated-value-proc','estimated-value-cur-proc',
  'estimated-value-part','estimated-value-cur-part',
  'estimated-value-lot','estimated-value-cur-lot',
  'place-of-performance','place-of-performance-city-proc','place-of-performance-city-lot','place-of-performance-city-part',
  'place-of-performance-subdiv-proc','place-of-performance-subdiv-lot','place-of-performance-subdiv-part',
  'place-of-performance-country-proc','place-of-performance-country-lot','place-of-performance-country-part',
  'buyer-city'
];

async function request(body) {
  let lastError;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const response = await fetch(ENDPOINT, {
        method:'POST',
        headers:{'content-type':'application/json',accept:'application/json'},
        body:JSON.stringify(body),
        signal:AbortSignal.timeout(60000)
      });
      const raw=await response.text();
      if(!response.ok) {
        const error=new Error(`TED API v3 HTTP ${response.status}: ${raw.slice(0,1200)}`);
        error.status=response.status;
        throw error;
      }
      let data;
      try { data=JSON.parse(raw); } catch { throw new Error(`TED API v3 vrátilo neplatný JSON (HTTP ${response.status}).`); }
      if(data?.error) throw new Error('TED API v3: '+JSON.stringify(data.error).slice(0,1200));
      if(data?.timedOut===true) throw new Error('TED API v3 označilo odpověď timedOut=true; částečná data nebudou publikována.');
      return data;
    } catch (error) {
      lastError=error;
      const retryable=[429,502,503,504].includes(error.status)||error.name==='TimeoutError'||error.name==='AbortError';
      if(!retryable||attempt===3)throw error;
      const delay=1000*(2**attempt);
      console.warn(`TED API dočasná chyba; opakování ${attempt+1}/3 za ${delay} ms: ${error.message}`);
      await new Promise(resolve=>setTimeout(resolve,delay));
    }
  }
  throw lastError;
}
function asArray(value){ if(value==null)return[];return Array.isArray(value)?value:[value]; }
function pick(value){
  if(value==null)return '';
  if(typeof value==='string'||typeof value==='number')return String(value).trim();
  if(Array.isArray(value))return value.map(pick).filter(Boolean).join(', ');
  if(typeof value==='object'){
    for(const lang of ['ces','cze','eng','slk','deu']) if(value[lang]!=null){const v=pick(value[lang]);if(v)return v;}
    for(const v of Object.values(value)){const s=pick(v);if(s)return s;}
  }
  return '';
}
function numberValue(value){
  if(value==null||value==='')return null;
  if(typeof value==='number')return Number.isFinite(value)?value:null;
  const n=Number(String(value).replace(/[\s\u00a0]/g,'').replace(',','.'));
  return Number.isFinite(n)?n:null;
}
function dateValue(value){
  const raw=pick(value);
  const match=raw.match(/^(\d{4}-\d{2}-\d{2})/);
  if(match)return match[1];
  const compact=raw.match(/^(\d{4})(\d{2})(\d{2})$/);
  return compact?`${compact[1]}-${compact[2]}-${compact[3]}`:'';
}
function normalize(notice){
  const publicationNumber=pick(notice['publication-number']||notice['notice-identifier']);
  const title=pick(notice['notice-title']);
  const descriptions=[...asArray(notice['description-proc']),...asArray(notice['description-glo']),...asArray(notice['description-lot']),...asArray(notice['description-part'])].map(pick).filter(Boolean);
  const description=[...new Set(descriptions)].join('\n\n');
  const noticeType=pick(notice['notice-type']);
  const noticeSubtype=pick(notice['notice-subtype']);
  const procedureType=pick(notice['procedure-type']);
  const dpsUsage=[...new Set([...asArray(notice['dps-usage-lot']),...asArray(notice['dps-usage-part'])].map(pick).filter(Boolean))];
  if(!publicationNumber||!title)return null;
  const cpv=asArray(notice['classification-cpv']).map(pick).flatMap(v=>v.split(/[;,\s]+/)).filter(v=>/^\d{8}$/.test(v));
  // TED exposes tender deadlines through BT-131(d)-Lot and, for other/legacy notice structures, BT-13(d)-Lot/Part.
  // Request all documented search fields; do not infer a deadline from publication or buyer dates.
  const deadlineValues=[
    ...asArray(notice['deadline-receipt-tender-date-lot']),
    ...asArray(notice['deadline-date-lot']),
    ...asArray(notice['deadline-date-part']),
    ...asArray(notice['deadline'])
  ].map(dateValue).filter(Boolean);
  // One TED notice may contain multiple lots with different deadlines. Keep the nearest still-open lot deadline;
  // only mark the notice expired when every reported lot deadline has passed.
  const deadline=selectTenderDeadline(deadlineValues,today);
  // Participation-request deadlines (BT-630 / BT-1311) are distinct from tender-submission deadlines.
  const participationDeadlineValues=[...asArray(notice['deadline-receipt-request']),...asArray(notice['deadline-receipt-request-date-lot'])].map(dateValue).filter(Boolean);
  const participationDeadline=selectTenderDeadline(participationDeadlineValues,today);
  const estimateGroups=[
    {value:notice['estimated-value-proc'],currency:notice['estimated-value-cur-proc']},
    {value:notice['estimated-value-part'],currency:notice['estimated-value-cur-part']},
    {value:notice['estimated-value-lot'],currency:notice['estimated-value-cur-lot']}
  ];
  let estimate=null;
  for(const group of estimateGroups){
    const values=[...new Set(asArray(group.value).map(numberValue).filter(v=>v!=null))];
    const currencies=[...new Set(asArray(group.currency).map(pick).filter(Boolean).map(v=>v.toUpperCase()))];
    if(values.length===1&&currencies.length===1){
      estimate={value:values[0],currency:currencies[0]};
      break;
    }
  }
  const estimatedValue=estimate?.value??null;
  const estimatedCurrency=estimate?.currency||'';
  const valueCzk=estimatedCurrency==='CZK'?estimatedValue:null;
  const cities=[
    ...asArray(notice['place-of-performance-city-proc']),
    ...asArray(notice['place-of-performance-city-lot']),
    ...asArray(notice['place-of-performance-city-part'])
  ].map(pick).filter(Boolean);
  const location=[...new Set(cities)].join(', ');
  const placeOfPerformance=[...new Set([
    ...asArray(notice['place-of-performance']),
    ...asArray(notice['place-of-performance-subdiv-proc']),
    ...asArray(notice['place-of-performance-subdiv-lot']),
    ...asArray(notice['place-of-performance-subdiv-part']),
    ...asArray(notice['place-of-performance-country-proc']),
    ...asArray(notice['place-of-performance-country-lot']),
    ...asArray(notice['place-of-performance-country-part'])
  ].map(pick).filter(Boolean))];
  const buyerCity=pick(notice['buyer-city']);
  const publishedAt=dateValue(notice['publication-date']);
  const url='https://ted.europa.eu/en/notice/-/detail/'+encodeURIComponent(publicationNumber);
  const sourceStatus=deadline?'Aktivní dle TED scope ACTIVE':procedureType==='restricted'&&participationDeadline?'Užší řízení – žádosti o účast do '+participationDeadline:'Aktivní dle TED scope ACTIVE – termín podání neověřen';
  return {
    id:'ted-'+publicationNumber,
    title,
    noticeType,
    noticeSubtype,
    procedureType,
    dpsUsage,
    participationDeadline,
    participationDeadlineVerification:participationDeadline?'verified_from_search_result':participationDeadlineValues.length?'expired_or_unusable':'missing_in_search_result',
    authority:pick(notice['buyer-name']),
    description,
    cpv:[...new Set(cpv)],
    valueCzk,
    estimatedValue,
    estimatedCurrency:estimatedCurrency||'Neuvedena',
    valueType:estimate?'estimated':'missing_or_ambiguous',
    deadline,
    deadlineVerification:deadline?'verified_from_search_result':'missing_in_search_result',
    location,
    placeOfPerformance,
    buyerCity,
    url,
    source:'TED – Tenders Electronic Daily',
    sourceLicense:'EU Publications Office – reuse with source attribution; check notice-specific rights',
    sourceStatus,
    verificationStatus:'Neověřeno',
    status:sourceStatus,
    publishedAt,
    fetchedAt:new Date().toISOString()
  };
}

console.log('TED query:',query);
const baseBody={query,fields,limit:PAGE_SIZE,scope:'ACTIVE',paginationMode:'ITERATION',onlyLatestVersions:true};
const notices=[];
const seenTokens=new Set();
let iterationNextToken=null;
let total=null;
let pagesFetched=0;
while(pagesFetched<MAX_PAGES){
  const body={...baseBody};
  if(iterationNextToken)body.iterationNextToken=iterationNextToken;
  const data=await request(body);
  if(!Array.isArray(data.notices))throw new Error('TED API v3 nevrátilo pole notices; stávající feed zůstává zachován.');
  const reported=Number(data.totalNoticeCount);
  if(!Number.isFinite(reported)||reported<0)throw new Error('TED API nevrátilo validní totalNoticeCount; stávající feed zůstává zachován.');
  if(total===null)total=reported;
  else if(reported!==total)throw new Error(`TED API změnilo totalNoticeCount z ${total} na ${reported} během iterace; feed nebyl přepsán.`);
  notices.push(...data.notices);
  pagesFetched++;
  console.log(`TED iterace ${pagesFetched}: ${data.notices.length} oznámení; staženo ${notices.length}/${total}.`);
  const next=data.iterationNextToken||null;
  // TED can return a cursor even after the complete result set fits on the current page.
  // totalNoticeCount is authoritative: stop once every matching notice has been received.
  if(!next||notices.length>=total){iterationNextToken=null;break;}
  if(seenTokens.has(next))throw new Error('TED API vrátilo opakovaný iterationNextToken; feed nebyl přepsán.');
  seenTokens.add(next);
  iterationNextToken=next;
}
if(iterationNextToken)throw new Error(`TED API překročilo bezpečnostní limit ${MAX_PAGES} stránek. Feed nebyl přepsán.`);
if(notices.length<total)throw new Error(`TED API oznámilo ${total} oznámení, ale iterace vrátila ${notices.length}. Feed nebyl přepsán.`);
if(notices.length>total)throw new Error(`TED API oznámilo ${total} oznámení, ale iterace vrátila ${notices.length}. Feed nebyl přepsán.`);
const normalized=notices.map(normalize).filter(Boolean);
if(notices.length>0&&normalized.length===0)throw new Error('TED API vrátilo oznámení, ale žádné nemá ověřitelné číslo publikace a název. Feed nebyl přepsán.');
const expired=normalized.filter(t=>!isTenderCurrent(t,today));
const records=[...new Map(normalized.filter(t=>isTenderCurrent(t,today)).map(t=>[t.id,t])).values()];
const output={
  schemaVersion:1,
  source:'TED Search API v3',
  sourceScope:'ACTIVE – published TED notices; not a complete Czech procurement register',
  license:'EU Publications Office – attribute TED as source and check notice-specific rights',
  fetchedAt:new Date().toISOString(),
  query:{cpvPrefixes:CPV_PREFIXES,buyerCountry:'CZE',noticeTypes:COMPETITION_NOTICE_TYPES,publicationDateFrom:dateFrom,scope:'ACTIVE',onlyLatestVersions:true,pageSize:PAGE_SIZE,paginationMode:'ITERATION',pagesFetched,maxPages:MAX_PAGES},
  count:records.length,
  reportedTotal:total,
  excludedExpiredCount:expired.length,
  records
};
await mkdir(dirname(OUTPUT),{recursive:true});
await writeFile(OUTPUT,JSON.stringify(output,null,2)+'\n','utf8');
console.log(`TED: nalezeno ${total}, staženo ${notices.length}, validních ${normalized.length}, aktuálních ${records.length}, po termínu vyřazeno ${expired.length}; iterace ${pagesFetched}/${MAX_PAGES}.`);
console.log('Datový soubor:',OUTPUT);
