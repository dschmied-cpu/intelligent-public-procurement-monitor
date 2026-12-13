
'use strict';
(function(){
const $=s=>document.querySelector(s), $$=s=>Array.from(document.querySelectorAll(s));
const WORKFLOW_STATUSES=['Zajímá mě','Připravuji','Podáno','Vyhráno','Prohráno','Nezájem'];
const WORK_CHECKLIST=[['documents','Prověřit zadávací dokumentaci'],['conditions','Ověřit podmínky a kvalifikaci'],['pricing','Připravit kalkulaci nabídky'],['submission','Zkontrolovat a podat nabídku']];
const DEFAULTS={cpv:['77310000','77300000','77340000','77211600','77314000','77312000','77211400','77211500'],keywords:['sečení trávy','kosení','údržba zeleně','správa zeleně','vegetační údržba','travní porosty','údržba příkopů','silniční vegetace','údržba parků','zahradnické práce','ošetření stromů','arboristika','prořezávání dřevin','kácení','náletové dřeviny','mulčování','výsadba zeleně','veřejná zeleň','údržba krajiny','péče o krajinu'],negative:[],minValue:50000,maxValue:50000000,regions:['Jihočeský','Středočeský','Plzeňský','Vysočina'],theme:'auto',onboardingCompleted:false,nenUrl:'https://nen.nipez.cz/verejne-zakazky',hlidarUrl:'https://www.hlidacstatu.cz/verejnezakazky'};
const fresh=()=>({version:4,createdAt:new Date().toISOString(),tenders:[],savedFilters:[],settings:JSON.parse(JSON.stringify(DEFAULTS)),events:[],lastBackup:null});
let db=fresh(),page='overview',storage='načítám',filter='',sort='score',regionFilter='all',pending=[];
let hasStoredDatabase=false,hasStoredOnboardingFlag=false;
let searchDebounceTimer=null,searchComposing=false,visibleTenderLimit=20,lastVisitCutoff=Date.now();
function beginVisitWindow(){try{const previous=Date.parse(localStorage.getItem('ippm_last_visit_at')||'');lastVisitCutoff=Number.isFinite(previous)?previous:Date.now();localStorage.setItem('ippm_last_visit_at',new Date().toISOString())}catch{lastVisitCutoff=Date.now()}}
function isSinceLastVisit(value){const timestamp=Date.parse(String(value||''));return Number.isFinite(timestamp)&&timestamp>lastVisitCutoff}
function isNewOrChangedSinceLastVisit(t){return (!t.seen&&isSinceLastVisit(t.firstSeenAt))||isSinceLastVisit(t.lastChangedAt)}
const SUPABASE_URL='https://frwzuqwcugghpiysxfbo.supabase.co';
const SUPABASE_KEY='sb_publishable_RkAQj7BHHvF9qsh1d2pjMg_WpHSp9wC';
const CLOUD_SESSION_KEY='ippm_supabase_session_v1';
let cloudSession=null,cloudRevision=0,cloudEnabled=false,cloudReady=false,cloudDirty=localStorage.getItem('ippm_cloud_dirty')==='true',cloudBusy=false,cloudApplyingRemote=false,cloudSyncTimer=null,cloudPollTimer=null;

const esc=v=>String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const money=v=>v==null||v===''?'Neuvedeno':new Intl.NumberFormat('cs-CZ',{maximumFractionDigits:0}).format(Number(v))+' Kč';
function tenderValueText(t){const estimate=Number(t.estimatedValue);if(t.valueType==='estimated'&&Number.isFinite(estimate)){const currency=String(t.estimatedCurrency||t.currency||'').trim();return 'Odhad: '+new Intl.NumberFormat('cs-CZ',{maximumFractionDigits:2}).format(estimate)+' '+(currency||'měna neuvedena')}if(t.valueType==='missing_or_ambiguous')return 'Hodnota neuvedena / nejednoznačná';if(t.valueCzk===0)return 'Hodnota neuvedena (zdroj uvádí 0 – ověřit)';return money(t.valueCzk)}
function tenderValueLabel(t){return String(t.id||'').startsWith('ted-')||String(t.source||'').includes('TED')?'Předpokládaná hodnota':'Hodnota';}
const NUTS3_NAMES=Object.freeze({
 'CZ010':'Hlavní město Praha','CZ020':'Středočeský kraj','CZ031':'Jihočeský kraj',
 'CZ032':'Plzeňský kraj','CZ041':'Karlovarský kraj','CZ042':'Ústecký kraj',
 'CZ051':'Liberecký kraj','CZ052':'Královéhradecký kraj','CZ053':'Pardubický kraj',
 'CZ063':'Kraj Vysočina','CZ064':'Jihomoravský kraj','CZ071':'Olomoucký kraj',
 'CZ072':'Zlínský kraj','CZ080':'Moravskoslezský kraj'
});
function tenderLocationText(t){
 const direct=String(t.location||'').trim();if(direct)return direct;
 const codes=Array.isArray(t.placeOfPerformance)?t.placeOfPerformance.map(v=>String(v).trim().toUpperCase()).filter(Boolean):[];
 const regions=[...new Set(codes.map(code=>NUTS3_NAMES[code]).filter(Boolean))];
 if(regions.length)return regions.join(', ');
 const unresolved=[...new Set(codes.filter(code=>/^CZ[A-Z0-9]{2,4}$/.test(code)))];
 return unresolved.length?'Územní kód TED: '+unresolved.join(', '):'';
}
const REGION_NAMES=Object.freeze(Object.values(NUTS3_NAMES));
const REGION_OPTIONS=Object.freeze([
 ['Praha','Hlavní město Praha'],['Středočeský','Středočeský kraj'],['Jihočeský','Jihočeský kraj'],['Plzeňský','Plzeňský kraj'],
 ['Karlovarský','Karlovarský kraj'],['Ústecký','Ústecký kraj'],['Liberecký','Liberecký kraj'],['Královéhradecký','Královéhradecký kraj'],
 ['Pardubický','Pardubický kraj'],['Vysočina','Kraj Vysočina'],['Jihomoravský','Jihomoravský kraj'],['Olomoucký','Olomoucký kraj'],
 ['Zlínský','Zlínský kraj'],['Moravskoslezský','Moravskoslezský kraj']
]);
function regionForTender(t){
 const codes=Array.isArray(t.placeOfPerformance)?t.placeOfPerformance.map(v=>String(v).trim().toUpperCase()):[];
 const coded=codes.map(code=>NUTS3_NAMES[code]).find(Boolean);if(coded)return coded;
 const haystack=norm([t.region,t.location,tenderLocationText(t),t.authority].filter(Boolean).join(' '));
 const aliases=[['Hlavní město Praha',['hlavni mesto praha','praha']],['Středočeský kraj',['stredocesky kraj']],['Jihočeský kraj',['jihocesky kraj']],['Plzeňský kraj',['plzensky kraj']],['Karlovarský kraj',['karlovarsky kraj']],['Ústecký kraj',['ustecky kraj']],['Liberecký kraj',['liberecky kraj']],['Královéhradecký kraj',['kralovehradecky kraj']],['Pardubický kraj',['pardubicky kraj']],['Kraj Vysočina',['kraj vysocina','vysocina']],['Jihomoravský kraj',['jihomoravsky kraj']],['Olomoucký kraj',['olomoucky kraj']],['Zlínský kraj',['zlinsky kraj']],['Moravskoslezský kraj',['moravskoslezsky kraj']]];
 for(const [name,terms] of aliases)if(terms.some(term=>haystack.includes(term)))return name;
 return 'Neuvedený kraj';
}
const date=v=>v?new Date(v).toLocaleDateString('cs-CZ'):'Neuvedeno';
const id=()=>crypto.randomUUID?crypto.randomUUID():'ippm-'+Date.now()+'-'+Math.random().toString(36).slice(2);
const log=(type,message)=>{db.events.unshift({at:new Date().toISOString(),type,message});db.events=db.events.slice(0,100)};

function cloudHeaders(extra={}){return {'apikey':SUPABASE_KEY,'Content-Type':'application/json',...(cloudSession?.access_token?{Authorization:'Bearer '+cloudSession.access_token}:{}),...extra}}
async function cloudJson(path,options={}){let response=await fetch(SUPABASE_URL+path,{...options,headers:cloudHeaders(options.headers||{})});if(response.status===401&&cloudSession?.refresh_token&&await refreshCloudSession())response=await fetch(SUPABASE_URL+path,{...options,headers:cloudHeaders(options.headers||{})});const body=await response.text();let data=null;try{data=body?JSON.parse(body):null}catch{}if(!response.ok){const message=data?.message||data?.msg||data?.error_description||('HTTP '+response.status);const error=new Error(message);error.status=response.status;throw error}return data}
function saveCloudSession(){try{if(cloudSession)localStorage.setItem(CLOUD_SESSION_KEY,JSON.stringify(cloudSession));else localStorage.removeItem(CLOUD_SESSION_KEY)}catch{}}
async function refreshCloudSession(){if(!cloudSession?.refresh_token)return false;const response=await fetch(SUPABASE_URL+'/auth/v1/token?grant_type=refresh_token',{method:'POST',headers:{apikey:SUPABASE_KEY,'Content-Type':'application/json'},body:JSON.stringify({refresh_token:cloudSession.refresh_token})});if(!response.ok){cloudSession=null;saveCloudSession();return false}cloudSession=await response.json();saveCloudSession();return true}
async function restoreCloudSession(){cloudReady=false;try{const raw=localStorage.getItem(CLOUD_SESSION_KEY);if(raw)cloudSession=JSON.parse(raw);cloudEnabled=localStorage.getItem('ippm_cloud_sync_enabled')==='true';if(cloudSession?.expires_at&&cloudSession.expires_at*1000<Date.now()+60000)await refreshCloudSession();if(cloudSession?.access_token){try{await cloudJson('/auth/v1/user')}catch{if(await refreshCloudSession())await cloudJson('/auth/v1/user');else cloudSession=null}}}catch{cloudSession=null}if(!cloudSession)cloudEnabled=false}
async function cloudAuth(mode){const email=$('#cloudEmail')?.value.trim(),password=$('#cloudPassword')?.value;if(!email||!password){alert('Vyplňte e-mail a heslo.');return}const path=mode==='signup'?'/auth/v1/signup':'/auth/v1/token?grant_type=password';const response=await fetch(SUPABASE_URL+path,{method:'POST',headers:{apikey:SUPABASE_KEY,'Content-Type':'application/json'},body:JSON.stringify({email,password})});const result=await response.json().catch(()=>({}));if(!response.ok)throw new Error(result.msg||result.message||result.error_description||'Přihlášení se nezdařilo.');if(result.access_token){cloudSession=result;saveCloudSession();cloudRevision=0;cloudDirty=localStorage.getItem('ippm_cloud_dirty')==='true';render();await inspectCloud();cloudReady=true;startCloudPolling();if(cloudEnabled)pollCloud();alert(mode==='signup'?'Účet byl vytvořen a přihlášen.':'Přihlášení proběhlo úspěšně.')}else{alert('Účet byl vytvořen. Potvrďte e-mail a poté se přihlaste.')}}
async function cloudSignOut(){try{if(cloudSession?.access_token)await fetch(SUPABASE_URL+'/auth/v1/logout',{method:'POST',headers:cloudHeaders()})}catch{}cloudSession=null;cloudRevision=0;cloudEnabled=false;cloudReady=false;cloudDirty=localStorage.getItem('ippm_cloud_dirty')==='true';saveCloudSession();localStorage.removeItem('ippm_cloud_sync_enabled');if(cloudPollTimer)clearInterval(cloudPollTimer);render()}
async function cloudRead(){const rows=await cloudJson('/rest/v1/user_workspaces?select=payload,revision,updated_at&limit=1');return Array.isArray(rows)?rows[0]||null:null}

async function pruneBackupRecords(indexedPrefix,localPrefix){
 let database;
 try{
  database=await openDB();
  await new Promise((resolve,reject)=>{
   const tx=database.transaction('kv','readwrite'),store=tx.objectStore('kv'),request=store.getAllKeys();
   request.onsuccess=()=>request.result.filter(key=>String(key).startsWith(indexedPrefix)).sort((a,b)=>Number(String(b).slice(indexedPrefix.length))-Number(String(a).slice(indexedPrefix.length))).slice(3).forEach(key=>store.delete(key));
   request.onerror=()=>reject(request.error||new Error('Backup key listing failed'));
   tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error||new Error('Backup pruning failed'));tx.onabort=()=>reject(tx.error||new Error('Backup pruning aborted'));
  });
 }catch(error){}finally{if(database)database.close()}
 if(localPrefix){
  try{Object.keys(localStorage).filter(key=>key.startsWith(localPrefix)).sort((a,b)=>Number(b.slice(localPrefix.length))-Number(a.slice(localPrefix.length))).slice(3).forEach(key=>localStorage.removeItem(key))}catch(error){}
 }
}

async function backupSnapshotBeforeMigration(snapshot,reason,revision){const backup={...snapshot,exportedAt:new Date().toISOString(),backupReason:reason,cloudRevision:Number(revision)||0};const serialized=JSON.stringify(backup),key='pre-migration-'+Date.now();let database;try{database=await openDB();await new Promise((resolve,reject)=>{const tx=database.transaction('kv','readwrite');tx.objectStore('kv').put(backup,key);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error||new Error('Migration backup transaction failed.'));tx.onabort=()=>reject(tx.error||new Error('Migration backup transaction aborted.'))});await pruneBackupRecords('pre-migration-','ippm_pre_migration_backup_');return 'IndexedDB · '+key}catch(indexedError){try{const localKey='ippm_pre_migration_backup_'+Date.now();localStorage.setItem(localKey,serialized);await pruneBackupRecords('pre-migration-','ippm_pre_migration_backup_');return 'localStorage · pre-migration backup'}catch(storageError){throw new Error('Zálohu před migrací se nepodařilo bezpečně uložit. Migrace byla zastavena. '+indexedError.message+'; '+storageError.message)}}finally{if(database)database.close()}}
async function backupBeforeCloudReplace(reason,revision){
 const snapshot={...db,exportedAt:new Date().toISOString(),backupReason:reason,cloudRevision:Number(revision)||0};
 const serialized=JSON.stringify(snapshot);
 const key='pre-cloud-restore-'+Date.now();
 let database;
 try{
  database=await openDB();
  await new Promise((resolve,reject)=>{
   const tx=database.transaction('kv','readwrite');
   tx.objectStore('kv').put(snapshot,key);
   tx.oncomplete=resolve;
   tx.onerror=()=>reject(tx.error||new Error('IndexedDB backup transaction failed.'));
   tx.onabort=()=>reject(tx.error||new Error('IndexedDB backup transaction aborted.'));
  });
  await pruneBackupRecords('pre-cloud-restore-');
  return 'IndexedDB · '+key;
 }catch(indexedError){
  try{
   localStorage.setItem('ippm_pre_cloud_restore_backup',serialized);
   localStorage.setItem('ippm_pre_cloud_restore_backup_at',snapshot.exportedAt);
   return 'localStorage · ippm_pre_cloud_restore_backup';
  }catch(storageError){
   throw new Error('Místní zálohu před přepsáním se nepodařilo bezpečně uložit. Obnova cloudu byla zrušena. IndexedDB: '+indexedError.message+'; localStorage: '+storageError.message);
  }
 }finally{if(database)database.close()}
}
async function inspectCloud(){if(!cloudSession)return null;const row=await cloudRead();cloudRevision=row?.revision||0;const status=$('#cloudStatus');if(status)status.textContent=row?'Cloud obsahuje revizi '+row.revision+' · aktualizace '+new Date(row.updated_at).toLocaleString('cs-CZ'):'Cloud je zatím prázdný.';return row}
async function cloudPush(showMessage=false){
 if(!cloudSession||cloudBusy||cloudApplyingRemote)return false;
 cloudBusy=true;
 try{
  if(Number(db.version||0)<window.IPPMTenderState.SCHEMA_VERSION)throw new Error('Lokální data ještě nebyla převedena na podporované schéma.');
  for(let attempt=1;attempt<=3;attempt++){
   const latest=await cloudRead();
   if(latest&&Number(latest.payload?.version||0)>Number(db.version||0))throw new Error('Cloud používá novější datové schéma. Tato verze jej nesmí přepsat.');
   if(latest&&!Array.isArray(latest.payload?.tenders))throw new Error('Cloudová evidence nemá platný seznam zakázek.');
   const remotePayload=latest?window.IPPMTenderState.migrateDatabase(latest.payload):null;
   const merged=window.IPPMTenderState.mergeWorkspace(db,remotePayload);
   merged.settings={...DEFAULTS,...(merged.settings||{})};
   if(!window.IPPMTenderState.workspaceContentEqual(db,merged)){
    const backup=await backupBeforeCloudReplace('Před sloučením pracovního prostoru',latest?.revision||0);
    const previous=db;db=merged;
    if(!await persist({sync:false})){db=previous;throw new Error('Sloučená evidence se nepodařila bezpečně uložit. Záloha: '+backup)}
    render();
   }
   const expectedRevision=Number(latest?.revision)||0;
   try{
    const payload={...db,tenders:(db.tenders||[]).filter(tender=>!tender.demo)};
    const result=await cloudJson('/rest/v1/rpc/sync_user_workspace',{method:'POST',body:JSON.stringify({p_payload:payload,p_expected_revision:expectedRevision})});
    const row=Array.isArray(result)?result[0]:result;
    if(!row?.revision)throw new Error('Server nevrátil novou revizi.');
    cloudRevision=Number(row.revision);cloudDirty=false;localStorage.removeItem('ippm_cloud_dirty');cloudEnabled=true;localStorage.setItem('ippm_cloud_sync_enabled','true');
    const status=$('#cloudStatus');if(status)status.textContent='Synchronizováno · revize '+cloudRevision+' · '+new Date(row.updated_at).toLocaleString('cs-CZ');
    if(showMessage)alert('Evidence byla bezpečně sloučena a uložena do cloudu.');
    return true;
   }catch(error){
    const conflict=error.status===409||/revision[_ ]conflict|stale revision|workspace revision|conflict/i.test(error.message||'');
    if(!conflict||attempt===3)throw error;
   }
  }
  throw new Error('Cloud se změnil během synchronizace. Po třech pokusech nebylo možné získat stabilní revizi.');
 }catch(error){
  cloudDirty=true;localStorage.setItem('ippm_cloud_dirty','true');
  const status=$('#cloudStatus');if(status)status.textContent='Synchronizace pozastavena: '+error.message+' · lokální data zůstala zachována.';
  if(showMessage)alert('Cloud synchronizace selhala: '+error.message);
  return false;
 }finally{cloudBusy=false}
}
async function cloudPull(showMessage=true){if(!cloudSession)return;try{const row=await cloudRead();if(!row){alert('V cloudu zatím nejsou žádná data. Nejprve nahrajte evidenci z tohoto zařízení.');return}if(!confirm('Nahradit místní evidenci cloudovou verzí '+row.revision+'? Předchozí místní data budou přepsána. Před migrací vznikne místní záloha.'))return;if(!Array.isArray(row.payload?.tenders))throw new Error('Cloudová záloha nemá platnou strukturu.');if(Number(row.payload.version||0)>window.IPPMTenderState.SCHEMA_VERSION)throw new Error('Cloud používá novější datové schéma. Aktualizujte aplikaci; místní evidence nebyla změněna.');const localBackup=await backupBeforeCloudReplace('Ruční obnova z cloudu',row.revision);const remoteVersion=Number(row.payload.version||0);let remotePayload=row.payload;let migrationBackup='';if(remoteVersion<window.IPPMTenderState.SCHEMA_VERSION){migrationBackup=await backupSnapshotBeforeMigration(remotePayload,'Před migrací cloudové evidence',row.revision);remotePayload=window.IPPMTenderState.migrateDatabase(remotePayload)}else remotePayload=window.IPPMTenderState.migrateDatabase(remotePayload);cloudApplyingRemote=true;db={...fresh(),...remotePayload};db.settings={...DEFAULTS,...(remotePayload.settings||{})};if(!Object.prototype.hasOwnProperty.call(remotePayload.settings||{},'onboardingCompleted')&&db.tenders.length)db.settings.onboardingCompleted=true;autoArchiveExpired();cloudRevision=Number(row.revision);cloudDirty=false;localStorage.removeItem('ippm_cloud_dirty');const saved=await persist({sync:false});if(!saved)throw new Error('Cloudová data se nepodařilo uložit do místního zařízení.');cloudApplyingRemote=false;cloudEnabled=true;cloudReady=true;localStorage.setItem('ippm_cloud_sync_enabled','true');if(remoteVersion<window.IPPMTenderState.SCHEMA_VERSION){cloudDirty=true;localStorage.setItem('ippm_cloud_dirty','true');await cloudPush(false)}render();await inspectCloud();startCloudPolling();if(showMessage)alert('Cloudová evidence byla načtena. Místní záloha: '+localBackup+(migrationBackup?' · záloha před migrací cloudu: '+migrationBackup:''))}catch(error){cloudApplyingRemote=false;alert('Stažení se nezdařilo: '+error.message)}}
async function enableCloudSync(){if(!cloudSession)return;const row=await inspectCloud();if(Number(row?.payload?.version||0)>window.IPPMTenderState.SCHEMA_VERSION){alert('Cloud používá novější schéma. Tato verze jej nesmí přepsat.');return}if(row&&!confirm('Cloud již obsahuje revizi '+row.revision+'. Nahradit ji aktuální evidencí z tohoto zařízení?'))return;if(!row&&db.tenders.length===0&&!confirm('Zapnout synchronizaci prázdné evidence?'))return;cloudRevision=row?.revision||0;cloudDirty=true;localStorage.setItem('ippm_cloud_dirty','true');await cloudPush(true);if(cloudEnabled)startCloudPolling()}
function queueCloudSync(){if(!cloudEnabled||!cloudSession||cloudApplyingRemote)return;cloudDirty=true;localStorage.setItem('ippm_cloud_dirty','true');if(!cloudReady)return;if(cloudSyncTimer)clearTimeout(cloudSyncTimer);cloudSyncTimer=setTimeout(()=>cloudPush(false),1200)}
async function pollCloud(){
 if(!cloudEnabled||!cloudSession||cloudBusy)return;
 try{
  const row=await cloudRead();if(!row)return;
  if(Number(row.payload?.version||0)>window.IPPMTenderState.SCHEMA_VERSION)throw new Error('Cloud používá novější schéma. Tato verze jej nesmí přepsat.');
  if(!Array.isArray(row.payload?.tenders))throw new Error('Neplatná cloudová data.');
  if($('#modal')?.open||document.activeElement?.matches('input,textarea,select')){
   const status=$('#cloudStatus');if(status)status.textContent='Cloud obsahuje revizi '+row.revision+'. Sloučení počká na dokončení editace.';return;
  }
  const remoteVersion=Number(row.payload.version||0),remotePayload=window.IPPMTenderState.migrateDatabase(row.payload);
  const merged=window.IPPMTenderState.mergeWorkspace(db,remotePayload);
  merged.settings={...DEFAULTS,...(merged.settings||{})};
  const localChanged=!window.IPPMTenderState.workspaceContentEqual(db,merged);
  if(localChanged){
   const backup=await backupBeforeCloudReplace('Před sloučením cloudové evidence',row.revision);
   const previous=db;db=merged;
   if(!await persist({sync:false})){db=previous;throw new Error('Sloučená evidence se nepodařila uložit lokálně. Záloha: '+backup)}
   render();
  }
  const localContributes=!window.IPPMTenderState.workspaceContentEqual(merged,remotePayload);
  if(remoteVersion<window.IPPMTenderState.SCHEMA_VERSION||localContributes||cloudDirty){
   cloudDirty=true;localStorage.setItem('ippm_cloud_dirty','true');
   await cloudPush(false);
  }else{
   cloudRevision=Number(row.revision)||0;cloudDirty=false;localStorage.removeItem('ippm_cloud_dirty');
   const status=$('#cloudStatus');if(status)status.textContent='Synchronizováno · revize '+cloudRevision+' · cloud je aktuální.';
  }
 }catch(error){
  const status=$('#cloudStatus');if(status)status.textContent='Kontrola cloudu se nezdařila: '+error.message;
 }
}
function startCloudPolling(){if(cloudPollTimer)clearInterval(cloudPollTimer);if(cloudEnabled&&cloudSession)cloudPollTimer=setInterval(pollCloud,30000)}

function openDB(){return new Promise((resolve,reject)=>{const r=indexedDB.open('ippm-local',1);r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains('kv'))r.result.createObjectStore('kv')};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
async function persist(options={}){let saved=false;try{const d=await openDB();await new Promise((res,rej)=>{const tx=d.transaction('kv','readwrite');tx.objectStore('kv').put(db,'database');tx.oncomplete=res;tx.onerror=()=>rej(tx.error);tx.onabort=()=>rej(tx.error||new Error('Uložení do IndexedDB bylo přerušeno'))});d.close();storage='IndexedDB';saved=true}catch(e){try{localStorage.setItem('ippm_database',JSON.stringify(db));storage='localStorage';saved=true}catch(x){storage='pouze paměť';$('#notice').textContent='Upozornění: data nelze trvale uložit. Ihned exportujte zálohu JSON.'}}updateStatus();if(saved&&options.sync!==false)queueCloudSync();return saved}
async function boot(){beginVisitWindow();await restoreCloudSession();try{const d=await openDB();const v=await new Promise((res,rej)=>{const q=d.transaction('kv').objectStore('kv').get('database');q.onsuccess=()=>res(q.result);q.onerror=()=>rej(q.error)});d.close();if(v){db={...fresh(),...v};hasStoredDatabase=true;hasStoredOnboardingFlag=Object.prototype.hasOwnProperty.call(v.settings||{},'onboardingCompleted')}storage='IndexedDB'}catch(e){try{const v=localStorage.getItem('ippm_database');if(v){const parsed=JSON.parse(v);db={...fresh(),...parsed};hasStoredDatabase=true;hasStoredOnboardingFlag=Object.prototype.hasOwnProperty.call(parsed.settings||{},'onboardingCompleted')}storage='localStorage'}catch(x){storage='pouze paměť'}}if(!db.settings)db.settings=JSON.parse(JSON.stringify(DEFAULTS));db.settings={...DEFAULTS,...db.settings};if(hasStoredDatabase&&!hasStoredOnboardingFlag)db.settings.onboardingCompleted=true;if(Number(db.version||0)<window.IPPMTenderState.SCHEMA_VERSION){const backup=await backupSnapshotBeforeMigration(db,'Před migrací místní databáze',0);db=window.IPPMTenderState.migrateDatabase(db);if(!await persist({sync:false}))throw new Error('Migrace proběhla v paměti, ale nová verze se nepodařila trvale uložit. Záloha: '+backup);if(cloudEnabled&&cloudSession){cloudDirty=true;localStorage.setItem('ippm_cloud_dirty','true')}$('#notice').textContent='Databáze bezpečně převedena na schéma '+db.version+'. Záloha: '+backup}db.settings={...DEFAULTS,...db.settings};if(hasStoredDatabase&&!hasStoredOnboardingFlag)db.settings.onboardingCompleted=true;db.settings.nenUrl=safeUrl(db.settings.nenUrl);db.settings.hlidarUrl=safeUrl(db.settings.hlidarUrl);document.body.dataset.theme=db.settings.theme||'auto';if(autoArchiveExpired())await persist({sync:false});document.body.dataset.page=page;render();updateStatus();if('serviceWorker' in navigator&&location.protocol.startsWith('http'))navigator.serviceWorker.register('./sw.js').catch(()=>{});if(cloudSession&&cloudEnabled){inspectCloud().then(()=>{cloudReady=true;startCloudPolling();if(cloudEnabled)pollCloud()}).catch(()=>{cloudReady=true;startCloudPolling();if(cloudEnabled)pollCloud()})}}
function updateStatus(){const active=displayTenderRecords(db.tenders.filter(t=>!t.archived)),archived=displayTenderRecords(db.tenders.filter(t=>t.archived)),total=active.length+archived.length,fresh=active.filter(t=>!t.seen||isNewOrChangedSinceLastVisit(t)).length;$('#status').textContent='Evidence: '+total+' · Aktivní: '+active.length+' · Nové: '+fresh+' · Archiv: '+archived.length+' · '+(navigator.onLine?'online':'offline');const network=$('#networkStatus');if(network){network.hidden=navigator.onLine;network.dataset.state=navigator.onLine?'online':'offline';network.textContent=navigator.onLine?'':'Offline režim · zobrazuji uložená data. Živé aktualizace a cloudová synchronizace vyžadují připojení.'}if(location.protocol==='file:')$('#notice').textContent='Soubor je otevřen lokálně. Pro instalaci a offline režim použijte HTTPS hosting.'}
function setPage(p){page=p;visibleTenderLimit=20;document.body.dataset.page=p;document.querySelectorAll('.tabs button').forEach(b=>b.setAttribute('aria-current',b.dataset.page===p?'page':'false'));render();window.scrollTo(0,0);}
function effectiveTenderDeadline(t){const procedure=fieldKey(t.procedureType||'');return t.deadline||(['uzsirizeni','restricted'].includes(procedure)?t.participationDeadline:'')||''}
function urgency(t){const cutoff=effectiveTenderDeadline(t);if(!cutoff)return 0;const d=new Date(cutoff+'T23:59:59');if(Number.isNaN(d.getTime()))return 0;const days=Math.ceil((d-Date.now())/86400000);return days<0?5:days<=3?4:days<=7?3:days<=14?2:1}
function autoArchiveExpired(now=new Date()){let archived=0,repaired=0;for(const t of db.tenders){const cutoff=effectiveTenderDeadline(t);if(t.archived){if(t.archiveReason==='deadline_expired'&&t.status!=='Po termínu'){t.lifecycleStatus='Po termínu';t.status=window.IPPMTenderState.statusFor(t);repaired++}continue}if(!/^\d{4}-\d{2}-\d{2}$/.test(cutoff)||t.manualRestoredDeadline===cutoff)continue;const end=new Date(cutoff+'T23:59:59');if(!Number.isNaN(end.getTime())&&end<now){t.archived=true;t.archiveReason='deadline_expired';t.archivedAt=now.toISOString();t.lifecycleStatus='Po termínu';t.status=window.IPPMTenderState.statusFor(t);archived++}}if(archived||repaired)log('archive','Automaticky archivováno '+archived+' a opraven stav '+repaired+' zakázek po uplynutí lhůty.');return archived+repaired>0}
const scoreCache=new Map();
function scoreBreakdown(t){
 const s=db.settings,cpv=(t.cpv||[]).map(String),titleText=norm(t.title||''),descriptionText=norm(t.description||'');
 const titleHits=(s.keywords||[]).filter(k=>titleText.includes(norm(k)));
 const descriptionHits=(s.keywords||[]).filter(k=>descriptionText.includes(norm(k)));
 const exactCpv=cpv.some(c=>(s.cpv||[]).some(p=>c===p));
 const relatedCpv=!exactCpv&&cpv.some(c=>(s.cpv||[]).some(p=>c.startsWith(p.slice(0,5))));
 const greenCpv=cpv.some(c=>/^(7730|7731|7734|7721)/.test(c));
 const negativeHits=(s.negative||[]).filter(k=>(titleText+' '+descriptionText).includes(norm(k)));
 const valueMatch=t.valueCzk!=null&&t.valueCzk>=Number(s.minValue)&&t.valueCzk<=Number(s.maxValue);
 const location=tenderLocationText(t);
 const regionMatch=Boolean(location&&(s.regions||[]).some(r=>norm(location).includes(norm(r))));
 const deadlineMatch=Boolean(effectiveTenderDeadline(t)&&urgency(t)<5);
 const fields=['title','authority','valueCzk','url'].filter(k=>t[k]!=null&&t[k]!=='').length+(effectiveTenderDeadline(t)?1:0)+(location?1:0)+(cpv.length?1:0);
 const completeness=Math.round(fields/7*10);
 const factors=[
  {label:'CPV kódy',points:exactCpv?35:relatedCpv?20:0,detail:exactCpv?'Přesná shoda s nastaveným CPV':relatedCpv?'Příbuzná shoda v rámci skupiny CPV':'Bez shody s nastaveným CPV'},
  {label:'Klíčová slova v názvu',points:Math.min(35,titleHits.length*14),detail:titleHits.length?titleHits.join(', '):'Žádné nastavené slovo v názvu'},
  {label:'Klíčová slova v popisu',points:Math.min(15,descriptionHits.length*3),detail:descriptionHits.length?descriptionHits.join(', '):'Žádné nastavené slovo v popisu'},
  {label:'Rozsah zeleně – korekce',points:greenCpv&&titleHits.length===0?(descriptionHits.length===0?-24:descriptionHits.length===1?-18:0):0,detail:greenCpv&&titleHits.length===0?(descriptionHits.length===0?'Široký CPV bez přímé shody v textu':'Pouze omezená shoda v popisu'):'Bez korekce'},
  {label:'Vylučující slova',points:negativeHits.length?-45:0,detail:negativeHits.length?negativeHits.join(', '):'Žádné vylučující slovo'},
  {label:'Hodnota zakázky',points:valueMatch?15:0,detail:valueMatch?'V nastaveném finančním rozmezí':t.valueCzk==null?'Hodnota není uvedena':'Mimo nastavené finanční rozmezí'},
  {label:'Preferovaný kraj',points:regionMatch?5:0,detail:regionMatch?location:'Bez shody s preferovanými kraji'},
  {label:'Lhůta',points:deadlineMatch?10:0,detail:deadlineMatch?'Je uvedena platná lhůta pro podání':'Lhůta chybí nebo je po termínu'},
  {label:'Úplnost záznamu',points:completeness,detail:fields+' ze 7 základních údajů'}
 ];
 const raw=factors.reduce((sum,factor)=>sum+factor.points,0);
 return {total:Math.max(0,Math.min(100,raw)),raw,factors};
}
function score(t){
 const s=db.settings;
 const cacheKey=JSON.stringify([t.id,t.title,t.authority,t.description,t.url,t.cpv,t.valueCzk,effectiveTenderDeadline(t),t.procedureType,tenderLocationText(t),urgency(t),s.cpv,s.keywords,s.negative,s.minValue,s.maxValue,s.regions]);
 if(scoreCache.has(cacheKey))return scoreCache.get(cacheKey);
 const result=scoreBreakdown(t).total;
 if(scoreCache.size>=5000)scoreCache.delete(scoreCache.keys().next().value);
 scoreCache.set(cacheKey,result);
 return result;
}
function confidence(t){let n=0;[['title',10],['authority',15],['cpv',15],['valueCzk',15],['deadline',20],['location',10],['url',10],['source',5]].forEach(([k,v])=>{const present=k==='valueCzk'?(t.valueCzk!=null&&t.valueCzk!==''||(t.valueType==='estimated'&&Number.isFinite(Number(t.estimatedValue)))):k==='location'?Boolean(tenderLocationText(t)):k==='deadline'?Boolean(effectiveTenderDeadline(t)):t[k]!=null&&t[k]!=='';if(present&&(!(k==='cpv')||t.cpv.length))n+=v});return n}
function procedureLabel(t){const p=String(t.procedureType||'');return p==='open'?'Otevřené řízení':p==='restricted'?'Užší řízení':p}
function dpsLabel(t){const values=Array.isArray(t.dpsUsage)?t.dpsUsage:[t.dpsUsage];return values.map(String).includes('dps-list')?'Dynamický nákupní systém':''}
function parseCzkNumber(value){if(value==null||value==='')return null;let raw=String(value).trim().replace(/[\s\u00a0]/g,'').replace(/[^0-9,.-]/g,'');if(!raw)return null;const comma=raw.lastIndexOf(','),dot=raw.lastIndexOf('.');if(comma>=0&&dot>=0){raw=comma>dot?raw.replace(/\./g,'').replace(',','.'):raw.replace(/,/g,'')}else if(comma>=0){raw=raw.replace(',','.')}else if((raw.match(/\./g)||[]).length>1||/\.\d{3}$/.test(raw)){raw=raw.replace(/\./g,'')}const number=Number(raw);return Number.isFinite(number)?number:null}
function cleanTender(x){const t={...x};t.id=String(t.id||id());t.title=String(t.title||t.name||t.nazev||'Bez názvu').trim();t.authority=String(t.authority||t.contracting_authority||t.zadavatel||'').trim();t.description=String(t.description||t.subject||t.predmet||'').trim();t.cpv=Array.isArray(t.cpv)?t.cpv.map(String):String(t.cpv||'').split(/[;,|]/).map(x=>x.trim()).filter(Boolean);const rawCurrency=String(t.estimatedCurrency||t.currency||t.mena||'').trim();const rawEstimate=t.estimatedValue??t.estimated_value??t.hodnota;if(rawEstimate!=null&&rawEstimate!==''){t.estimatedValue=parseCzkNumber(rawEstimate);t.estimatedCurrency=rawCurrency||'Neuvedena';if(!t.valueType)t.valueType='estimated'}const rawCzk=t.valueCzk??t.valueczk??t.value_czk;t.valueCzk=parseCzkNumber(rawCzk);if(rawCurrency&&!['CZK','KČ','KC'].includes(rawCurrency.toUpperCase()))t.valueCzk=null;else if(t.valueCzk==null&&t.estimatedValue!=null&&['CZK','KČ','KC'].includes(String(t.estimatedCurrency||'').toUpperCase()))t.valueCzk=t.estimatedValue;if(t.valueCzk===0){t.valueCzk=null;t.valueType='missing_or_ambiguous'}else if(t.valueCzk!=null&&!t.valueType)t.valueType='fixed_czk';if(t.valueType==='estimated'&&t.estimatedValue==null)t.valueType='missing_or_ambiguous';t.deadline=String(t.deadline||t.submission_deadline||t.lhuta||'').slice(0,10);t.participationDeadline=String(t.participationDeadline||'').slice(0,10);t.procedureType=String(t.procedureType||'');t.dpsUsage=Array.isArray(t.dpsUsage)?t.dpsUsage.map(String):t.dpsUsage?[String(t.dpsUsage)]:[];t.location=String(t.location||t.region||t.misto||'').trim();t.url=String(t.url||t.source_url||'').trim();t.source=String(t.source||'Import');Object.assign(t,window.IPPMTenderState.normalizeTender(t));t.seen=Boolean(t.seen);t.archived=Boolean(t.archived);t.createdAt=t.createdAt||new Date().toISOString();t.firstSeenAt=t.firstSeenAt||t.createdAt;if(!t.sourceSnapshot||!Object.keys(t.sourceSnapshot).length)t.sourceSnapshot=Object.fromEntries(window.IPPMTenderState.USER_FIELDS.filter(key=>Object.prototype.hasOwnProperty.call(t,key)).map(key=>[key,t[key]]));return t}
const mergeImportedTender=window.IPPMTenderState.mergeImportedTender;
function dedupeKey(t){if(t.sourceId)return 'source:'+String(t.source||'')+':'+String(t.sourceId);return norm(t.title)+'|'+norm(t.authority)+'|'+String(t.deadline||'')}
function upsertMany(items,save=true,indexes=null){let added=0,updated=0,duplicates=0;items.forEach(raw=>{const t=cleanTender(raw),key=dedupeKey(t);if(!t.title||t.title==='Bez názvu'){duplicates++;return}const old=indexes?(indexes.byId.get(t.id)||indexes.byKey.get(key)):db.tenders.find(x=>x.id===t.id||dedupeKey(x)===key);if(old){if(old.id!==t.id){duplicates++;return}const oldKey=dedupeKey(old);Object.assign(old,mergeImportedTender(old,t));if(indexes){indexes.byId.set(old.id,old);if(oldKey!==key)indexes.byKey.delete(oldKey);indexes.byKey.set(key,old)}updated++}else{db.tenders.unshift(t);if(indexes){indexes.byId.set(t.id,t);indexes.byKey.set(key,t)}added++}});if(save){log('import','Přidáno '+added+', aktualizováno '+updated+', duplicity '+duplicates);persist()}return{added,updated,duplicates}}
function fieldKey(v){return norm(String(v).split(':').pop()).replace(/[^a-z0-9]/g,'')}
const FIELD_ALIASES={
 title:['nazev','title','nazevzakazky','nazevverejnezakazky','predmet','name'],
 description:['popis','description','popiszakazky','predmetplneni','subject'],
 authority:['zadavatel','authority','zadavatelnazev','zadavateljmeno','zadavatelname','contractingauthority','organizace'],
 ico:['ico','icozadavatele','zadavatelico'],
 cpv:['cpv','cpvkod','hlavnicpv','cpvkody'],
 valueCzk:['valueczk','value_czk'],
 estimatedValue:['hodnota','predpokladanahodnota','cena','value','estimatedvalue','konecnahodnotabezdph','predpokladanahodnotabezdph','odhadovanahodnotabezdph','hodnotabezdph'],
 currency:['mena','currency','currencyoriginal','odhadovanahodnotamena','estimatedcurrency'],
 deadline:['deadline','termin','lhuta','lhutapropodaninabidek','lhutaprodoruceni','terminpodani','lhutadoruceni','lhutaprodoruceninabidek','lhutapropodani'],
 location:['misto','mistoplneni','lokalita','location','kraj','obec'],
 url:['url','odkaz','link','detail','detailurl','sourceurl','source_url'],
 system_number:['evidencnicislo','evidencnicislozakazky','cislozakazky','systemnumber','evcislo','cislo','id','zakazkaid']
};
function mapImportObject(obj){
 const flat={};if(!obj||typeof obj!=='object'||Array.isArray(obj))return flat;
 // Preserve stable identifiers supplied by JSON feeds/backups so re-imports update
 // the existing record instead of creating a second tender when its title changes.
 for(const key of ['id','sourceId','source']){
  const value=obj[key]??obj[key==='sourceId'?'source_id':key];
  if(value!=null&&String(value).trim())flat[key]=String(value).trim();
 }
 for(const [k,v] of Object.entries(obj)){
  const key=fieldKey(k);
  if(key==='zadavatel'&&v&&typeof v==='object'){flat.authority=String(v.Jmeno||v.Nazev||v.Name||v.nazev||'');if(v.ICO||v.ico)flat.ico=String(v.ICO||v.ico);continue}
  for(const [target,aliases] of Object.entries(FIELD_ALIASES)){
   if(!aliases.some(a=>fieldKey(a)===key)||v==null)continue;
   if(target==='valueCzk'&&key==='konecnahodnotabezdph'&&flat.valueCzk!=null)continue;
   if(target==='cpv'&&Array.isArray(v)){flat.cpv=v.map(x=>typeof x==='object'?(x.Kod||x.Code||x.value||''):String(x)).filter(Boolean);break}
   if(typeof v!=='object'){flat[target]=String(v);break}
  }
 }
 if(flat.cpv&&!Array.isArray(flat.cpv))flat.cpv=flat.cpv.split(/[;,|\s]+/).filter(Boolean);
 if(flat.valueCzk!=null&&flat.valueCzk!==''){flat.valueCzk=parseCzkNumber(flat.valueCzk);if(flat.valueCzk==null)delete flat.valueCzk}
 if(flat.estimatedValue!=null&&flat.estimatedValue!==''){flat.estimatedValue=parseCzkNumber(flat.estimatedValue);if(flat.estimatedValue==null)delete flat.estimatedValue}
 const currency=String(flat.currency||'').trim().toUpperCase();
 if(flat.estimatedValue!=null){flat.estimatedCurrency=currency||'Neuvedena';flat.valueType='estimated';if(currency!=='CZK'&&currency!=='KČ'&&currency!=='KC')delete flat.valueCzk;else flat.valueCzk=flat.estimatedValue}
 if(flat.valueCzk===0){delete flat.valueCzk;flat.valueType='missing_or_ambiguous'}
 if(flat.valueCzk!=null&&!currency)flat.valueType='fixed_czk';
 if(flat.deadline){const d=flat.deadline.trim();let m=d.match(/^(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})/);if(m)flat.deadline=m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0');else if(/^\d{4}-\d{2}-\d{2}/.test(d))flat.deadline=d.slice(0,10);else delete flat.deadline}
 if(flat.url&&!/^https:\/\//i.test(flat.url))delete flat.url;
 return flat;
}
function collectJsonRecords(value,out,depth=0){
 if(depth>3||value==null)return;
 if(Array.isArray(value)){for(const item of value)collectJsonRecords(item,out,depth+1);return}
 if(typeof value!=='object')return;
 const keys=Object.keys(value).map(fieldKey);
 if(keys.some(k=>FIELD_ALIASES.title.some(a=>fieldKey(a)===k))){const mapped=mapImportObject(value);if(mapped.title)out.push(mapped);return}
 for(const [k,v] of Object.entries(value)){if(['tenders','results','items','data','records','zakazky'].includes(fieldKey(k)))collectJsonRecords(v,out,depth+1);else if(v&&typeof v==='object')collectJsonRecords(v,out,depth+1)}
}
function parseCSV(text){
 const clean=text.replace(/^\uFEFF/,'');const first=(clean.split(/\r?\n/)[0]||'');const candidates=[';','\t',','];
 const delimiter=candidates.sort((a,b)=>first.split(b).length-first.split(a).length)[0];
 const rows=[];let row=[],cell='',quoted=false;
 for(let i=0;i<clean.length;i++){const c=clean[i];if(c==='"'&&quoted&&clean[i+1]==='"'){cell+='"';i++}else if(c==='"')quoted=!quoted;else if(c===delimiter&&!quoted){row.push(cell.trim());cell=''}else if((c==='\n'||c==='\r')&&!quoted){if(c==='\r'&&clean[i+1]==='\n')i++;row.push(cell.trim());if(row.some(Boolean))rows.push(row);row=[];cell=''}else cell+=c}
 if(quoted)throw Error('CSV obsahuje neuzavřenou uvozovku.');
 row.push(cell.trim());if(row.some(Boolean))rows.push(row);if(rows.length<2)return[];
 const headers=rows.shift().map(fieldKey);
 return rows.map(cols=>{const obj={};headers.forEach((h,i)=>{if(h)obj[h]=cols[i]||''});return mapImportObject(obj)}).filter(x=>x.title);
}
function parseXML(text){
 if(/<!DOCTYPE|<!ENTITY/i.test(text))throw Error('XML s DOCTYPE nebo ENTITY není povoleno.');
 const doc=new DOMParser().parseFromString(text,'application/xml');if(doc.querySelector('parsererror'))throw Error('XML není validní.');
 const out=[];for(const node of Array.from(doc.getElementsByTagName('*'))){if(!node.children.length)continue;const obj={};for(const child of Array.from(node.children)){if(child.children.length){if(fieldKey(child.tagName).includes('cpv'))obj[child.tagName]=Array.from(child.children).map(x=>x.textContent.trim()).join(',');else if(fieldKey(child.tagName)==='zadavatel')obj[child.tagName]=Object.fromEntries(Array.from(child.children).map(x=>[x.localName||x.tagName,x.textContent.trim()]))}else obj[child.tagName]=child.textContent.trim()}const mapped=mapImportObject(obj);if(mapped.title)out.push(mapped)}
 const unique=new Map(out.map(x=>[x.title+'|'+(x.authority||'')+'|'+(x.deadline||''),x]));return Array.from(unique.values());
}
function parseHTMLTable(text){
 const doc=new DOMParser().parseFromString(text,'text/html');const table=doc.querySelector('table');if(!table)return[];
 const headers=Array.from(table.querySelectorAll('thead th')).map(x=>fieldKey(x.textContent));
 const rows=Array.from(table.querySelectorAll('tr')).map(tr=>Array.from(tr.querySelectorAll('th,td')).map(td=>td.textContent.trim())).filter(r=>r.length);
 const head=headers.length?headers:rows.shift()?.map(fieldKey)||[];
 return rows.map(row=>{const o={};head.forEach((h,i)=>o[h]=row[i]||'');return mapImportObject(o)}).filter(x=>x.title);
}
function parseText(text){
 const blocks=text.replace(/\r/g,'').split(/\n\s*\n/).map(x=>x.trim()).filter(Boolean);
 return blocks.map(block=>{const obj={};for(const line of block.split('\n')){const m=line.match(/^\s*([^:=]{2,60})\s*[:=]\s*(.*?)\s*$/);if(m)obj[fieldKey(m[1])]=m[2]}
 if(!Object.keys(obj).length){const lines=block.split('\n').map(x=>x.trim()).filter(Boolean);obj.title=(lines.shift()||'').replace(/^\s*(?:\d+[.)]|[-*])\s*/,'');const rest=lines.join(' ');const urls=rest.match(/https:\/\/[^\s<>"']+/g);if(urls)obj.url=urls[0];const cpv=rest.match(/\b\d{8}\b/);if(cpv)obj.cpv=cpv[0];const amount=rest.match(/([\d\s.,]+)\s*(Kč|CZK|mil\.|tis\.)/i);if(amount)obj.valueCzk=amount[1].trim().replace(/\s/g,'')+( /mil\./i.test(amount[2])?'000000':/tis\./i.test(amount[2])?'000':'');const dateMatch=rest.match(/\b\d{1,2}\.\s*\d{1,2}\.\s*\d{4}(?:\s+\d{1,2}:\d{2})?/);if(dateMatch)obj.deadline=dateMatch[0]}
 return mapImportObject(obj)}).filter(x=>x.title);
}
function parseImport(text,name){
 if(typeof text!=='string'||!text.trim())throw Error('Vstup je prázdný.');
 if(new Blob([text]).size>5*1024*1024)throw Error('Textový vstup překračuje limit 5 MB. Pro větší ISVZ archiv použijte samostatný ZIP import.');
 const s=text.trim();if(s.startsWith('{')||s.startsWith('[')){const v=JSON.parse(s);if(v?.app==='IPPM')throw Error('Záloha IPPM se obnovuje v Nastavení, nikoli přes import zakázek.');const out=[];collectJsonRecords(v,out);if(out.length)return out;throw Error('JSON neobsahuje rozpoznatelné zakázky.')}
 if(/<!DOCTYPE|<!ENTITY/i.test(s))throw Error('XML s DOCTYPE nebo ENTITY není povoleno.');
 const ext=(name||'').split('.').pop().toLowerCase();
 if(ext==='html'||/<table[\s>]/i.test(s))return parseHTMLTable(s);
 if(ext==='xml'||/^<\?xml/i.test(s)||(/^<[A-Za-z_][\w:.-]*[\s>]/.test(s)&&!/^<table[\s>]/i.test(s)))return parseXML(s);
 if(ext==='csv'||(s.includes('\n')&&/[;,\t]/.test(s.split(/\r?\n/)[0])))return parseCSV(s);
 const out=parseText(s);if(!out.length)throw Error('Nebyla rozpoznána žádná zakázka.');return out;
}
function crossSourceTitleKey(t){
 const isTed=String(t.id||'').startsWith('ted-')||/TED/i.test(String(t.source||''));
 const raw=String(t.title||'').trim();
 const title=isTed?raw.replace(/^Česko\s*[–—-]\s*[^–—-]+\s*[–—-]\s*/i,''):raw;
 return norm(title).replace(/\s+/g,' ').trim();
}
function crossSourceAuthorityKey(t){return norm(t.authority||'').replace(/\s+/g,' ').trim()}
function crossSourcePairKey(t){
 const source=String(t.id||'').startsWith('ted-')||/TED/i.test(String(t.source||''))?'ted':/Hlídač/i.test(String(t.source||''))?'hlidac':'';
 const title=crossSourceTitleKey(t),authority=crossSourceAuthorityKey(t);
 return source&&title&&authority?authority+'|'+title:'';
}
function displayTenderRecords(records){
 const groups=new Map();
 for(const record of records){
  const key=crossSourcePairKey(record);
  if(!key)continue;
  if(!groups.has(key))groups.set(key,{hlidac:[],ted:[]});
  const group=groups.get(key);
  if(key&&(/^(?:ted-)/.test(String(record.id||''))||/TED/i.test(String(record.source||''))))group.ted.push(record);
  else group.hlidac.push(record);
 }
 const consumed=new Set(),display=[];
 for(const record of records){
  if(consumed.has(record.id))continue;
  const key=crossSourcePairKey(record),group=key?groups.get(key):null;
  if(group&&group.hlidac.length===1&&group.ted.length===1){
   const pair=[group.hlidac[0],group.ted[0]];
   const hlidac=pair[0],ted=pair[1];
   const representative={
    ...ted,...hlidac,
    valueCzk:hlidac.valueCzk??ted.valueCzk,
    estimatedValue:hlidac.estimatedValue??ted.estimatedValue,
    estimatedCurrency:hlidac.estimatedCurrency||ted.estimatedCurrency,
    valueType:hlidac.valueType||(hlidac.valueCzk==null?ted.valueType:''),
    deadline:hlidac.deadline||ted.deadline,
    participationDeadline:hlidac.participationDeadline||ted.participationDeadline,
    description:hlidac.description||ted.description,
    cpv:[...new Set([...(hlidac.cpv||[]),...(ted.cpv||[])])],
    location:hlidac.location||ted.location,
    source:'Hlídač státu + TED',
    crossSourceRecords:pair
   };
   display.push(representative);
   pair.forEach(item=>consumed.add(item.id));
  }else{
   display.push(record);
   consumed.add(record.id);
  }
 }
 return display;
}
function crossSourceRecordsFor(record){
 const pair=displayTenderRecords(db.tenders).find(item=>item.id===record.id&&Array.isArray(item.crossSourceRecords));
 return pair?.crossSourceRecords||[record];
}
function card(raw){const t=raw,sc=score(t),u=urgency(t),cf=confidence(t),sources=t.crossSourceRecords||[t],cross=sources.length>1,priority=u===5?'expired':u>=4?'urgent':u>=2?'soon':'normal',region=regionForTender(t);return '<article class="card tender-card" data-priority="'+priority+'" data-region="'+esc(region)+'"><div class="tender-card-top"><span class="card-region">'+esc(region)+'</span><span class="card-score">Relevance '+sc+'/100</span></div><button class="tender-title" data-action="detail" data-id="'+esc(t.id)+'">'+esc(t.title)+'</button><p class="tender-authority">'+esc(t.authority||'Zadavatel neuveden')+'</p><p class="tender-value">'+esc(tenderValueText(t))+'</p>'+(cross?'<p><span class="badge good">Hlídač + TED</span> <span class="small muted">Jedna logická zakázka · '+sources.length+' zdrojové záznamy</span></p>':'')+(tenderLocationText(t)?'<p class="small muted">Lokalita: '+esc(tenderLocationText(t))+'</p>':'')+'<div class="tender-metrics"><span>Jistota údajů <b>'+cf+'%</b></span><span>Podání nabídky: <b>'+(t.deadline?date(t.deadline):'neuvedeno')+'</b></span>'+(t.participationDeadline?'<span>Žádost o účast: <b>'+date(t.participationDeadline)+'</b></span>':'')+'</div><progress class="score-progress" max="100" value="'+sc+'" aria-label="Relevance skóre"></progress><div class="tender-tags"><span class="badge">'+esc(t.status)+'</span>'+(procedureLabel(t)?' <span class="badge">'+esc(procedureLabel(t))+'</span>':'')+(dpsLabel(t)?' <span class="badge">DNS</span>':'')+(t.seen?' <span class="badge">Viděná</span>':' <span class="badge good">Nová</span>')+(!t.seen&&isSinceLastVisit(t.firstSeenAt)?' <span class="badge good">Nová od poslední návštěvy</span>':'')+(isSinceLastVisit(t.lastChangedAt)?' <span class="badge warn">Změněná od poslední návštěvy</span>':'')+(u>=4?' <span class="badge '+(u===5?'bad':'warn')+'">'+(u===5?'Po termínu':'Urgentní')+'</span>':'')+(t.demo?' <span class="badge">DEMO</span>':'')+'</div>'+(cross?'<p class="small">Zdrojové odkazy: '+sources.map(source=>'<a href="'+esc(safeUrl(source.url))+'" target="_blank" rel="noopener noreferrer">'+esc(source.source||'Otevřít zdroj')+'</a>').join(' · ')+'</p>':'')+'</article>'}
function dashboardSection(key,title,items,empty,pageTarget,label){return '<section class="panel dashboard-section" data-dashboard-section="'+key+'"><div class="dashboard-section-head"><h2>'+esc(title)+'</h2><button type="button" class="dashboard-link" data-action="page" data-page="'+pageTarget+'">'+esc(label)+'</button></div>'+(items.length?items.map(card).join(''):'<p class="empty">'+esc(empty)+'</p>')+'</section>'}
function onboardingPanel(){const selectedCpv=new Set(db.settings.cpv||DEFAULTS.cpv),selectedRegions=new Set(db.settings.regions||DEFAULTS.regions);const cpv=DEFAULTS.cpv.map(code=>'<label class="onboarding-choice"><input type="checkbox" data-onboard-cpv value="'+esc(code)+'"'+(selectedCpv.has(code)?' checked':'')+'><span>'+esc(code)+'</span></label>').join('');const regions=REGION_OPTIONS.map(([value,label])=>'<label class="onboarding-choice"><input type="checkbox" data-onboard-region value="'+esc(value)+'"'+(selectedRegions.has(value)||selectedRegions.has(label)?' checked':'')+'><span>'+esc(label)+'</span></label>').join('');return '<section class="panel onboarding-panel" id="onboardingPanel" aria-labelledby="onboardingTitle"><div class="section-kicker">PRVNÍ NASTAVENÍ</div><h2 id="onboardingTitle">Nastavte monitoring zakázek</h2><p class="muted">Vyberte CPV oblasti a kraje, na které se má při vyhodnocování relevance klást důraz. Výběr můžete kdykoli změnit v Nastavení.</p><div class="onboarding-grid"><fieldset><legend>CPV kódy</legend><p class="small muted">Kódy se vyhodnocují prefixově a jako OR – stačí shoda jednoho vybraného kódu.</p><div class="onboarding-choice-grid">'+cpv+'</div></fieldset><fieldset><legend>Preferované kraje</legend><p class="small muted">Kraje zvyšují relevanci, ale neomezují evidenci. Bez výběru zůstávají všechny kraje stejně dostupné.</p><div class="onboarding-choice-grid">'+regions+'</div></fieldset></div><p id="onboardingError" class="small" role="alert" aria-live="assertive"></p><div class="toolbar"><button type="button" class="primary" data-action="saveOnboarding">Uložit výběr</button><button type="button" data-action="skipOnboarding">Použít doporučené volby</button></div></section>'}
function render(){const pendingSavedFilterName=$('#savedFilterName')?.value??'';if(!Array.isArray(db.savedFilters))db.savedFilters=[];const a=$('#app');if(page==='overview'){
 const all=db.tenders,active=all.filter(t=>!t.archived),displayActive=displayTenderRecords(active);
 const allNewItems=displayActive.filter(t=>!t.seen||isNewOrChangedSinceLastVisit(t));
 const newItems=allNewItems.sort((x,y)=>(Date.parse(y.lastChangedAt||y.firstSeenAt||'')||0)-(Date.parse(x.lastChangedAt||x.firstSeenAt||'')||0)).slice(0,4);
 const urgentItems=displayActive.filter(t=>urgency(t)>=3&&urgency(t)<5).sort((x,y)=>(effectiveTenderDeadline(x)||'9999').localeCompare(effectiveTenderDeadline(y)||'9999')).slice(0,4);
 const nearestItems=displayActive.filter(t=>urgency(t)>0&&urgency(t)<5).sort((x,y)=>(effectiveTenderDeadline(x)||'9999').localeCompare(effectiveTenderDeadline(y)||'9999')).slice(0,5);
 const inProgressItems=displayActive.filter(t=>['Připravuji','Podáno'].includes(t.workStatus)).sort((x,y)=>(effectiveTenderDeadline(x)||'9999').localeCompare(effectiveTenderDeadline(y)||'9999')).slice(0,4);
 a.innerHTML=(!db.settings.onboardingCompleted?onboardingPanel():'')+'<section class="dashboard-intro"><div><div class="section-kicker">PRACOVNÍ PŘEHLED</div><h2>Veřejné zakázky pod kontrolou</h2><p class="muted">Nové příležitosti, termíny a rozpracované nabídky na jednom místě.</p></div><div class="dashboard-intro-actions"><button type="button" class="primary" data-action="page" data-page="new">Otevřít prioritní inbox</button><button type="button" data-action="page" data-page="tenders">Všechny zakázky</button></div></section>'+(active.length?'':'<section class="panel empty-state" data-empty-state="overview" role="status"><h2 id="overview-empty-title">Evidence je zatím prázdná</h2><p>Importujte oficiální otevřená data nebo přidejte zakázku ručně. Záznamy zůstanou uložené v tomto zařízení.</p><div class="toolbar"><button type="button" class="primary" data-action="page" data-page="data">Importovat zakázky</button><button type="button" data-action="manual">Zadat ručně</button></div></section>')+'<section class="dashboard-kpis" aria-label="Souhrn evidence"><article class="panel dashboard-kpi"><span class="muted">Aktivní zakázky</span><strong>'+displayActive.length+'</strong><small>'+active.length+' zdrojových záznamů · '+(active.length-displayActive.length)+' sloučených duplicit</small></article><article class="panel dashboard-kpi"><span class="muted">Nové a změněné</span><strong>'+allNewItems.length+'</strong><small>Od poslední návštěvy nebo dosud neviděné</small></article><article class="panel dashboard-kpi"><span class="muted">Urgentní do 7 dnů</span><strong>'+displayActive.filter(t=>urgency(t)>=3&&urgency(t)<5).length+'</strong><small>Termín podání se blíží</small></article><article class="panel dashboard-kpi"><span class="muted">Rozpracované nabídky</span><strong>'+displayActive.filter(t=>['Připravuji','Podáno'].includes(t.workStatus)).length+'</strong><small>Příprava nebo již podaná nabídka</small></article></section>'+dashboardSection('new','Nové a změněné příležitosti',newItems,'Žádné nové ani změněné zakázky od poslední návštěvy.','new','Otevřít inbox')+dashboardSection('urgent','Naléhavé příležitosti',urgentItems,'Žádná aktivní zakázka nemá termín v příštích 7 dnech.','tenders','Všechny zakázky')+dashboardSection('nearest','Nejbližší lhůty',nearestItems,'Nejsou evidovány žádné budoucí lhůty pro podání.','tenders','Zobrazit termíny')+dashboardSection('in-progress','Rozpracované zakázky',inProgressItems,'Zatím nemáte zakázku ve stavu Připravuji nebo Podáno.','tenders','Otevřít evidenci')+'<section class="panel"><h2>Monitoring zdrojů</h2><p>Živé zakázky z Hlídače státu lze načíst v části Import dat. NEN používejte přes oficiální otevřená data ISVZ nebo XML rozhraní profilu zadavatele.</p><div class="toolbar"><a class="button" href="'+esc(safeUrl(db.settings.nenUrl))+'" target="_blank" rel="noopener noreferrer">Otevřít NEN</a><a class="button" href="'+esc(safeUrl(db.settings.hlidarUrl))+'" target="_blank" rel="noopener noreferrer">Hlídač státu</a></div></section><section class="panel"><h2>Rychlé akce</h2><div class="toolbar"><button data-action="manual">+ Ručně zadat</button><button data-action="page" data-page="data">Import dat</button></div></section>'
}else if(page==='tenders'||page==='new'){const q=norm(filter);let arr=db.tenders.filter(t=>!t.archived&&(page!=='new'||!t.seen||urgency(t)>=3||isNewOrChangedSinceLastVisit(t))&&(regionFilter==='all'||regionForTender(t)===regionFilter)&&norm([t.title,t.authority,t.description,tenderLocationText(t),(t.cpv||[]).join(' ')].join(' ')).includes(q));arr.sort((x,y)=>sort==='deadline'?(effectiveTenderDeadline(x)||'9999').localeCompare(effectiveTenderDeadline(y)||'9999'):sort==='value'?(y.valueCzk||0)-(x.valueCzk||0):score(y)-score(x));arr=displayTenderRecords(arr);const totalMatches=arr.length,visibleTenders=arr.slice(0,visibleTenderLimit);a.innerHTML='<section class="panel"><div class="section-kicker">'+(page==='new'?'PRIORITY INBOX':'PROCUREMENT PIPELINE')+'</div><h2>'+(page==='new'?'Nové a urgentní':'Evidence zakázek')+'</h2><p class="muted">Nové a změněné zakázky od poslední návštěvy, včetně urgentních příležitostí.</p><label for="search">Hledat</label><input id="search" value="'+esc(filter)+'" placeholder="Název, zadavatel, CPV, lokalita"><div class="form-grid filter-grid"><div><label for="regionFilter">Kraj</label><select id="regionFilter"><option value="all"'+(regionFilter==='all'?' selected':'')+'>Všechny kraje</option>'+REGION_NAMES.map(name=>'<option value="'+esc(name)+'"'+(regionFilter===name?' selected':'')+'>'+esc(name)+'</option>').join('')+'<option value="Neuvedený kraj"'+(regionFilter==='Neuvedený kraj'?' selected':'')+'>Neuvedený kraj</option></select></div><div><label for="sort">Řazení</label><select id="sort"><option value="score"'+(sort==='score'?' selected':'')+'>Relevance</option><option value="deadline"'+(sort==='deadline'?' selected':'')+'>Termín</option><option value="value"'+(sort==='value'?' selected':'')+'>Hodnota</option></select></div></div><div class="saved-filter-tools"><div class="saved-filter-save"><label for="savedFilterName">Uložit aktuální filtr</label><div class="row"><input id="savedFilterName" maxlength="60" placeholder="Např. Jihočeský kraj – sečení"><button type="button" data-action="saveFilter">Uložit filtr</button></div></div><div class="saved-filter-load"><label for="savedFilterSelect">Uložené filtry</label><div class="row"><select id="savedFilterSelect"><option value="">Vyberte uložený filtr</option>'+db.savedFilters.map(saved=>'<option value="'+esc(saved.id)+'">'+esc(saved.name)+'</option>').join('')+'</select><button type="button" data-action="applyFilter" '+(db.savedFilters.length?'':'disabled')+'>Použít</button><button type="button" class="danger" data-action="deleteFilter" '+(db.savedFilters.length?'':'disabled')+'>Smazat</button></div></div></div><div class="result-summary"><b>'+totalMatches+'</b> odpovídajících zakázek <span>· zobrazeno '+visibleTenders.length+' z '+totalMatches+'</span></div><div id="tenderResults" aria-live="polite">'+(visibleTenders.length?visibleTenders.map(card).join(''):db.tenders.some(t=>!t.archived)?'<p class="empty">Žádné zakázky neodpovídají zvolenému hledání a filtru.</p>':'<section class="empty-state" data-empty-state="tenders" role="status"><h3>Evidence zakázek je prázdná</h3><p>Začněte importem zakázek nebo ručním zadáním. Potom je můžete filtrovat podle kraje, CPV a termínu.</p><div class="toolbar"><button type="button" class="primary" data-action="page" data-page="data">Importovat zakázky</button><button type="button" data-action="manual">Zadat ručně</button></div></section>')+'</div>'+(visibleTenders.length<totalMatches?'<div class="toolbar pagination-controls"><button class="primary" type="button" data-action="loadMore" aria-controls="tenderResults">Načíst dalších '+Math.min(20,totalMatches-visibleTenders.length)+' zakázek</button><span class="small muted">'+visibleTenders.length+' / '+totalMatches+'</span></div>':'')+'</section>'}else if(page==='archive'){const q=norm(filter);let arr=db.tenders.filter(t=>t.archived&&norm([t.title,t.authority,t.description,tenderLocationText(t),(t.cpv||[]).join(' ')].join(' ')).includes(q));arr.sort((x,y)=>effectiveTenderDeadline(y).localeCompare(effectiveTenderDeadline(x)));arr=displayTenderRecords(arr);a.innerHTML='<section class="panel"><h2>Archiv zakázek</h2><p class="muted">Historické, dokončené, zrušené a neověřené záznamy. Nejsou započítány mezi aktivní příležitosti.</p><label for="search">Hledat v archivu</label><input id="search" value="'+esc(filter)+'" placeholder="Název, zadavatel, CPV, lokalita"><div class="muted">Záznamů: '+arr.length+'</div>'+(arr.length?arr.map(card).join(''):'<section class="empty-state" data-empty-state="archive" role="status"><h3>Archiv je prázdný</h3><p>Archivované a dokončené zakázky se zobrazí zde.</p><button type="button" data-action="page" data-page="tenders">Přejít na aktivní zakázky</button></section>')+'</section>'}else if(page==='data'){const isvzArchiveUrl='https://frwzuqwcugghpiysxfbo.supabase.co/functions/v1/isvz-archive?forceFunctionRegion=eu-central-1';a.innerHTML='<section class="panel"><h2>Import zakázek</h2><p class="muted">Běžné formáty: JSON, CSV, XML, HTML a TXT. Oficiální archiv ISVZ ZIP lze zpracovat streamovaně po dávkách i ve velikosti stovek MB, bez načtení celého archivu do paměti.</p><div class="toolbar"><button class="primary" data-action="importLatestIsvz">Načíst a importovat poslední dostupný ISVZ archiv</button><a class="button" href="'+esc(isvzArchiveUrl)+'" target="_blank" rel="noopener noreferrer">Stáhnout ZIP do Souborů</a><a class="button" href="https://isvz.nipez.cz/opendata/nova" target="_blank" rel="noopener noreferrer">Oficiální portál ISVZ</a></div><p class="small muted">Jedním stisknutím aplikace automaticky vybere nejnovější zveřejněný archiv z posledních měsíců. Data načítá po HTTP Range segmentech a streamovaně rozbaluje JSON. Každá dávka se uloží do místní evidence před pokračováním; při přerušení lze import bezpečně opakovat. Během importu nechte aplikaci otevřenou a pokud možno ponechte displej aktivní. Server archiv neupravuje.</p><label for="paste">Vložit obsah</label><textarea id="paste" placeholder="JSON / CSV / XML nebo text ve formátu Název: …"></textarea><div class="toolbar"><button class="primary" data-action="preview">Zkontrolovat import</button><label class="button">Vybrat soubor<input id="file" type="file" accept=".zip,.json,.csv,.xml,.html,.htm,.txt" hidden></label></div><div id="preview" role="status" aria-live="polite" aria-atomic="true"></div></section><section class="panel"><h2>Stav datového monitoringu</h2><div id="monitoringHealth" class="small muted" aria-live="polite">Načítám stav zdrojů…</div><p class="small muted">Stav vychází z posledních běhů serverového monitoringu. „Zastaralé“ znamená, že poslední úspěšná data překročila očekávaný interval.</p></section><section class="panel"><h2>Doplňkový zdroj · Hlídač státu</h2><p class="muted">Volitelný doplňkový zdroj. Bezplatný přístup k API veřejných zakázek má omezenou kvótu 50 požadavků; po jejím vyčerpání se automatické dotazy pozastavují. Aplikace na tomto zdroji není závislá. Zde lze načíst poslední zachovaný feed; ruční běh konektoru má smysl až po obnovení kvóty.</p><div class="toolbar"><button class="primary" data-action="loadLive">Načíst poslední uložený feed</button></div><p id="liveStatus" class="small muted" aria-live="polite">Datový feed se načte až po stisknutí tlačítka.</p><p class="small muted">Každý záznam musí obsahovat zdrojový odkaz. Údaje a termíny před podáním nabídky ověřte u zadavatele.</p></section><section class="panel"><h2>Živé zakázky · TED (EU)</h2><p class="muted">Evropská oznámení z oficiálního TED Search API. Automatická aktualizace probíhá denně v 06:41 UTC. Zdroj pokrývá publikovaná oznámení TED, nikoli všechny české zakázky.</p><div class="toolbar"><button class="primary" data-action="loadTed">Načíst evropské zakázky TED</button></div><p id="tedStatus" class="small muted" aria-live="polite">Datový feed TED se načte až po stisknutí tlačítka.</p></section><section class="panel"><h2>Export a záloha</h2><div class="toolbar"><button data-action="backup">Záloha JSON</button><button data-action="csv">Export CSV</button><button data-action="ics">Kalendář ICS</button><button data-action="print">Tisk / PDF</button></div><label>Obnovit zálohu JSON</label><input id="restore" type="file" accept=".json,application/json"></section><section class="panel"><h2>Ručně a demo</h2><div class="toolbar"><button data-action="manual">+ Ručně přidat</button><button data-action="demo">Vložit demo data</button><button data-action="deleteDemo" class="danger">Smazat demo data</button></div></section><section class="panel"><h2>Externí zdroje</h2><p><a href="'+esc(safeUrl(db.settings.nenUrl))+'" target="_blank" rel="noopener noreferrer">NEN – Národní elektronický nástroj</a></p><p><a href="https://isvz.nipez.cz/opendata/nova" target="_blank" rel="noopener noreferrer">ISVZ – oficiální nová Open Data</a></p><p><a href="'+esc(safeUrl(db.settings.hlidarUrl))+'" target="_blank" rel="noopener noreferrer">Hlídač státu – veřejné zakázky</a></p><p class="small muted">NEN: strojové zpracování směřujte přes oficiální otevřená data ISVZ nebo XML rozhraní profilu zadavatele a dodržujte podmínky NIPEZ. Automatické scrapování veřejného rozhraní NEN může vést k blokaci. Hlídač státu vyžaduje oprávněný API přístup a dodržení limitů i licence. Automatické živé konektory jsou implementovány pro Hlídač státu a TED. Česká Open Data ISVZ se zatím importují ručně; automatické stažení oficiálního archivu čeká na povolený síťový přístup.</p><p><a href="https://isvz.nipez.cz/opendata" target="_blank" rel="noopener noreferrer">ISVZ – otevřená data</a></p></section>';loadMonitoringHealth()}else if(page==='settings'){a.innerHTML='<section class="panel"><h2>Cloud synchronizace</h2><p class="small">Bezpečná synchronizace vlastní evidence mezi zařízeními. Veřejné zakázky z feedů se tím nemění. Přihlášení vyžaduje e-mail a heslo.</p>'+(cloudSession?'<p>Přihlášen: <b>'+esc(cloudSession.user?.email||'uživatel')+'</b></p><p id="cloudStatus" class="small">Kontroluji cloud…</p><div class="toolbar"><button class="primary" data-action="cloudEnable">Zapnout / nahrát tuto evidenci</button><button data-action="cloudPull">Stáhnout cloud</button><button data-action="cloudInspect">Obnovit stav</button><button data-action="cloudSignOut">Odhlásit</button></div>':'<label for="cloudEmail">E-mail</label><input id="cloudEmail" type="email" autocomplete="email" placeholder="vas@email.cz"><label for="cloudPassword">Heslo</label><input id="cloudPassword" type="password" autocomplete="current-password" minlength="8" placeholder="Minimálně 8 znaků"><div class="toolbar"><button class="primary" data-action="cloudLogin">Přihlásit</button><button data-action="cloudSignup">Vytvořit účet</button></div>')+'</section><section class="panel"><h2>První nastavení</h2><p class="muted">Výběr CPV kódů a preferovaných krajů můžete kdykoli upravit.</p><button type="button" data-action="editOnboarding">Upravit výběr krajů a CPV</button></section><section class="panel"><h2>Nastavení monitoringu</h2><label>CPV kódy (oddělené čárkou)</label><textarea id="cpv">'+esc(db.settings.cpv.join(', '))+'</textarea><label>Klíčová slova (oddělená čárkou)</label><textarea id="keywords">'+esc(db.settings.keywords.join(', '))+'</textarea><label>Vylučující slova</label><input id="negative" value="'+esc(db.settings.negative.join(', '))+'"><div class="form-grid"><div><label>Min. hodnota Kč</label><input id="minValue" type="number" min="0" value="'+esc(db.settings.minValue)+'"></div><div><label>Max. hodnota Kč</label><input id="maxValue" type="number" min="0" value="'+esc(db.settings.maxValue)+'"></div></div><label>Preferované kraje (oddělené čárkou)</label><input id="regions" value="'+esc(db.settings.regions.join(', '))+'"><label>Vzhled</label><select id="theme"><option value="auto">Automaticky</option><option value="light">Světlý</option><option value="dark">Tmavý</option></select><label>URL NEN</label><input id="nenUrl" value="'+esc(safeUrl(db.settings.nenUrl))+'"><label>URL Hlídače státu</label><input id="hlidarUrl" value="'+esc(safeUrl(db.settings.hlidarUrl))+'"><div class="toolbar"><button class="primary" data-action="saveSettings">Uložit nastavení</button><button data-action="selftest">Autotest</button></div><div id="testResult"></div></section><section class="panel"><h2>Ochrana dat</h2><p>Evidence, nastavení a importované zakázky zůstávají v tomto prohlížeči. Nejsou odesílány na server aplikace. Záloha JSON může obsahovat obchodní informace – uchovávejte ji bezpečně.</p><p>Tokeny API do této verze nevkládejte. Veřejný klientský HTML soubor neumí bezpečně utajit API klíč.</p><button class="danger" data-action="clear">Smazat všechna lokální data</button></section><section class="panel"><h2>Diagnostika</h2><p>Úložiště: '+esc(storage)+' · Verze databáze: '+db.version+' · Záznamů: '+db.tenders.length+'</p><p>Poslední události:</p>'+(db.events||[]).slice(0,8).map(e=>'<p class="small">'+esc(new Date(e.at).toLocaleString('cs-CZ'))+' – '+esc(e.message)+'</p>').join('')+'</section><section class="panel"><h2>O aplikaci</h2><p>Verze aplikace: <b>0.9.x</b></p><p class="small muted">Datum sestavení: '+esc(new Date(document.lastModified).toLocaleString('cs-CZ'))+'</p><p class="small muted">IPPM · Intelligent Public Procurement Monitor</p></section>'}a.querySelectorAll('#sort').forEach(x=>x.value=sort);a.querySelectorAll('#regionFilter').forEach(x=>x.value=regionFilter);a.querySelectorAll('#theme').forEach(x=>x.value=db.settings.theme||'auto');const savedFilterNameInput=$('#savedFilterName');if(savedFilterNameInput&&pendingSavedFilterName)savedFilterNameInput.value=pendingSavedFilterName;for(const [action,handler] of [['saveFilter',saveCurrentFilter],['applyFilter',applySavedFilter],['deleteFilter',deleteSavedFilter]])a.querySelectorAll('[data-action="'+action+'"]').forEach(button=>button.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();Promise.resolve(handler()).catch(error=>{const notice=$('#notice');if(notice)notice.textContent='Operaci filtru se nepodařilo dokončit: '+error.message})}))}
async function saveCurrentFilter(){const name=String($('#savedFilterName')?.value||'').trim();if(!name){alert('Zadejte název filtru.');return}if(!Array.isArray(db.savedFilters))db.savedFilters=[];const existing=db.savedFilters.find(item=>norm(item.name)===norm(name));const saved={id:existing?.id||id(),name,filter,page,regionFilter,sort,updatedAt:new Date().toISOString()};if(existing)Object.assign(existing,saved);else{if(db.savedFilters.length>=20){alert('Lze uložit nejvýše 20 filtrů.');return}db.savedFilters.push(saved)}log('filter','Uložen filtr: '+name);render();try{const ok=await persist();render();const notice=$('#notice');if(!ok&&notice)notice.textContent='Filtr je zatím pouze v paměti. Vytvořte zálohu JSON a zkontrolujte úložiště.';else if(notice)notice.textContent='Filtr „'+name+'“ byl uložen.'}catch(error){render();const notice=$('#notice');if(notice)notice.textContent='Filtr se nepodařilo trvale uložit: '+error.message;throw error}}
function applySavedFilter(){const selected=$('#savedFilterSelect')?.value,saved=(db.savedFilters||[]).find(item=>item.id===selected);if(!saved)return;if(searchDebounceTimer){clearTimeout(searchDebounceTimer);searchDebounceTimer=null}searchComposing=false;filter=String(saved.filter||'');regionFilter=saved.regionFilter||'all';sort=['score','deadline','value'].includes(saved.sort)?saved.sort:'score';visibleTenderLimit=20;setPage(saved.page==='new'?'new':'tenders')}
async function deleteSavedFilter(){const selected=$('#savedFilterSelect')?.value,saved=(db.savedFilters||[]).find(item=>item.id===selected);if(!saved)return;if(!confirm('Smazat uložený filtr „'+saved.name+'“?'))return;db.savedFilters=db.savedFilters.filter(item=>item.id!==selected);log('filter','Smazán filtr: '+saved.name);render();try{const ok=await persist();render();const notice=$('#notice');if(!ok&&notice)notice.textContent='Smazání se zatím nepodařilo trvale uložit. Zkontrolujte úložiště.'}catch(error){render();const notice=$('#notice');if(notice)notice.textContent='Smazání filtru se nepodařilo uložit: '+error.message;throw error}}
let modalReturnFocus=null;
function showModal(html,variant='dialog'){const m=$('#modal');if(!m.open)modalReturnFocus=document.activeElement;m.classList.toggle('detail-sheet',variant==='detail-sheet');m.innerHTML='<div class="dialog-actions"><button type="button" class="dialog-close" data-action="close" aria-label="Zavřít okno" title="Zavřít">×</button></div>'+html;const heading=m.querySelector('h2');if(heading){if(!heading.id)heading.id='modal-title';m.setAttribute('aria-labelledby',heading.id);m.removeAttribute('aria-label')}else{m.removeAttribute('aria-labelledby');m.setAttribute('aria-label','Dialogové okno')}if(!m.open)m.showModal();requestAnimationFrame(()=>{m.scrollTop=0;if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true})}})}
$('#modal').addEventListener('close',()=>{const target=modalReturnFocus;modalReturnFocus=null;if(target?.isConnected&&typeof target.focus==='function')target.focus({preventScroll:true});else document.querySelector('.tabs button[aria-current="page"]')?.focus({preventScroll:true})});
let tenderDetailsCache=null;
async function detail(tid){
 const t=db.tenders.find(x=>x.id===tid);if(!t)return;
 if(tenderDetailsCache===null){
  try{const response=await fetch('./data/tender-details.json',{cache:'no-store'});if(response.ok){const data=await response.json();tenderDetailsCache=Array.isArray(data.records)?data.records:[]}else tenderDetailsCache=[]}
  catch(e){tenderDetailsCache=[]}
 }
 const extra=tenderDetailsCache.find(x=>x.id===String(t.id));
 const sourceRecords=crossSourceRecordsFor(t);
 const docs=(extra?.documents||[]).flatMap(doc=>(doc.urls||[]).map(url=>({name:doc.name,type:doc.documentType,url:safeUrl(url)}))).filter(doc=>doc.url!=='#');
 const documentsHtml=docs.length?'<section class="panel"><h3>Zadávací dokumentace</h3><p class="small muted">Ověřené odkazy z detailu Hlídače státu. Zobrazeno '+docs.length+' z '+Number(extra.documentsAvailable||docs.length)+' evidovaných dokumentů; obsah souborů není součástí API.</p>'+docs.map(doc=>'<p><a href="'+esc(doc.url)+'" target="_blank" rel="noopener noreferrer">'+esc(doc.name||'Otevřít dokument')+'</a>'+(doc.type?' <span class="badge">'+esc(doc.type)+'</span>':'')+'</p>').join('')+'</section>':'';
 const detailHtml = '<h2 id="tender-detail-title">'+esc(t.title)+'</h2><p>'+esc(t.authority||'Zadavatel neuveden')+'</p><div class="grid"><div><span class="muted">'+esc(tenderValueLabel(t))+'</span><br><b>'+esc(tenderValueText(t))+'</b></div><div><span class="muted">Lhůta pro podání nabídky</span><br><b>'+(t.deadline?date(t.deadline):'Neuvedena')+'</b></div><div><span class="muted">Lhůta pro žádost o účast</span><br><b>'+(t.participationDeadline?date(t.participationDeadline):'Neuvedena')+'</b></div><div><span class="muted">Typ řízení</span><br><b>'+esc(procedureLabel(t)||'Neuveden')+(dpsLabel(t)?' · DNS':'')+'</b></div><div><span class="muted">Relevance</span><br><b>'+score(t)+'/100</b></div><div><span class="muted">Jistota údajů</span><br><b>'+confidence(t)+'%</b></div></div>'+'<section class="panel score-breakdown"><h3>Proč '+score(t)+'/100?</h3><p class="small muted">Rozpis příspěvků k relevanci podle aktuálního nastavení monitoringu. Záporné hodnoty skóre snižují; výsledek je omezen na 0–100.</p><div class="score-factor-list">'+scoreBreakdown(t).factors.map(factor=>'<div class="score-factor"><span><b>'+esc(factor.label)+'</b><small>'+esc(factor.detail)+'</small></span><strong class="'+(factor.points<0?'negative':factor.points>0?'positive':'neutral')+'">'+(factor.points>0?'+':'')+factor.points+'</strong></div>').join('')+'</div><p class="small muted">Součet před omezením: '+scoreBreakdown(t).raw+' bodů.</p></section>'+'<p><b>CPV:</b> '+esc((t.cpv||[]).join(', ')||'Neuvedeno')+'</p><p><b>Lokalita:</b> '+esc(tenderLocationText(t)||'Neuvedeno')+'</p><p><b>Popis:</b><br>'+esc(t.description||'Neuvedeno')+'</p><p><b>Zdroj:</b> '+esc(t.source)+' · <b>Ověření:</b> '+esc(t.verificationStatus||'Neověřeno')+'</p>'+(t.sourceStatus?'<p><b>Stav podle zdroje:</b> '+esc(t.sourceStatus)+'</p>':'')+(t.lifecycleStatus?'<p><b>Životní cyklus:</b> '+esc(t.lifecycleStatus)+'</p>':'')+(t.firstSeenAt?'<p class="small muted">První výskyt: '+esc(new Date(t.firstSeenAt).toLocaleString('cs-CZ'))+'</p>':'')+(t.lastChangedAt?'<p class="small muted">Poslední změna zdrojových údajů: '+esc(new Date(t.lastChangedAt).toLocaleString('cs-CZ'))+'</p>':'')+'<section class="panel work-panel"><h3>Pracovní stav</h3><label for="workStatus">Pipeline</label><select id="workStatus">'+WORKFLOW_STATUSES.map(status=>'<option value="'+esc(status)+'"'+((t.workStatus||'Zajímá mě')===status?' selected':'')+'>'+esc(status)+'</option>').join('')+'</select><label for="workNotes">Interní poznámky</label><textarea id="workNotes" maxlength="10000" placeholder="Poznámky k rozhodnutí, komunikaci a přípravě nabídky">'+esc(t.workNotes||'')+'</textarea><h3>Kontrolní seznam</h3><div class="work-checklist">'+WORK_CHECKLIST.map(([key,label])=>'<label class="work-check"><input type="checkbox" data-work-check="'+key+'"'+(t.workChecklist?.[key]?' checked':'')+'><span>'+esc(label)+'</span></label>').join('')+'</div><button class="primary" data-action="saveWorkState" data-id="'+esc(t.id)+'">Uložit pracovní stav</button></section>'+(sourceRecords.length>1?'<section class="panel"><h3>Zdrojové záznamy</h3>'+sourceRecords.map(source=>'<p><b>'+esc(source.source||'Zdroj')+':</b> <a href="'+esc(safeUrl(source.url))+'" target="_blank" rel="noopener noreferrer">Otevřít původní zakázku</a></p>').join('')+'</section>':(t.url?'<p><a href="'+esc(safeUrl(t.url))+'" target="_blank" rel="noopener noreferrer">Otevřít původní zakázku</a></p>':''))+(extra?.buyerProfileUrl&&safeUrl(extra.buyerProfileUrl)!=='#'?'<p><a href="'+esc(safeUrl(extra.buyerProfileUrl))+'" target="_blank" rel="noopener noreferrer">Otevřít profil zadavatele</a></p>':'')+(extra?.sourceUrl&&safeUrl(extra.sourceUrl)!=='#'?'<p><a href="'+esc(safeUrl(extra.sourceUrl))+'" target="_blank" rel="noopener noreferrer">Otevřít záznam na profilu</a></p>':'')+documentsHtml+'<div class="toolbar"><button data-action="edit" data-id="'+esc(t.id)+'">Upravit</button><button data-action="seen" data-id="'+esc(t.id)+'">'+(t.seen?'Označit jako novou':'Označit jako viděnou')+'</button>'+(t.archived?'<button data-action="unarchive" data-id="'+esc(t.id)+'">Obnovit z archivu</button>':'<button data-action="archive" data-id="'+esc(t.id)+'">Archivovat</button>')+'<button data-action="close">Zavřít</button></div>';
 showModal(detailHtml,'detail-sheet');
}
function safeUrl(v){try{const u=new URL(v);return u.protocol==='https:'?u.href:'#'}catch(e){return '#'}}
function form(t){t=t||{};showModal('<h2>'+(t.id?'Upravit zakázku':'Nová zakázka')+'</h2><form id="tenderForm"><input type="hidden" name="id" value="'+esc(t.id||'')+'"><label>Název *</label><input name="title" required maxlength="300" value="'+esc(t.title||'')+'"><label>Zadavatel</label><input name="authority" maxlength="250" value="'+esc(t.authority||'')+'"><label>Předmět / popis</label><textarea name="description">'+esc(t.description||'')+'</textarea><div class="form-grid"><div><label>Předpokládaná hodnota Kč</label><input name="valueCzk" type="number" min="0" step="1" value="'+esc(t.valueCzk??'')+'"></div><div><label>Lhůta pro podání</label><input name="deadline" type="date" value="'+esc(t.deadline||'')+'"></div><div><label>CPV kódy</label><input name="cpv" value="'+esc((t.cpv||[]).join(', '))+'"></div><div><label>Lokalita / kraj</label><input name="location" value="'+esc(t.location||'')+'"></div><div class="wide"><label>URL zakázky</label><input name="url" type="url" value="'+esc(t.url||'')+'"></div><div><label>Zdroj</label><input name="source" value="'+esc(t.source||'Ruční zadání')+'"></div><div><label>Stav ověření</label><select name="status"><option>Neověřeno</option><option>Ověřeno ručně</option><option>Vyžaduje kontrolu</option><option>Uzavřeno</option></select></div></div><div class="toolbar"><button class="primary" type="button" data-action="saveTender">Uložit zakázku</button><button type="button" data-action="close">Zrušit</button></div></form>');const s=$('#tenderForm [name=status]');const selectedStatus=t.verificationStatus||t.status||'Neověřeno';if(selectedStatus&&!Array.from(s.options).some(option=>option.value===selectedStatus)){const legacyOption=document.createElement('option');legacyOption.value=selectedStatus;legacyOption.textContent=selectedStatus;s.append(legacyOption)}s.value=selectedStatus}
function safeDownload(name,content,type){const b=new Blob([content],{type:type||'text/plain;charset=utf-8'}),u=URL.createObjectURL(b),a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)}
function backup(){const out={...db,exportedAt:new Date().toISOString()};safeDownload('ippm-zaloha-'+new Date().toISOString().slice(0,10)+'.json',JSON.stringify(out,null,2),'application/json');db.lastBackup=new Date().toISOString();log('backup','Vytvořena JSON záloha');persist()}
function csv(){
 const cols=[['title','Název zakázky'],['authority','Zadavatel'],['description','Popis'],['valueCzk','Hodnota v Kč'],['estimatedValue','Předpokládaná hodnota (zdrojová)'],['estimatedCurrency','Měna'],['deadline','Lhůta pro nabídku'],['participationDeadline','Lhůta pro žádost o účast'],['procedureType','Typ řízení'],['procedureStatus','Stav řízení'],['location','Lokalita'],['cpv','CPV'],['sourceId','ID ISVZ'],['url','Odkaz na zakázku'],['source','Zdroj'],['status','Stav (kompatibilní)'],['verificationStatus','Stav ověření'],['sourceStatus','Stav zdroje'],['lifecycleStatus','Životní cyklus']];
 const cleanText=v=>String(v??'').normalize('NFC').replace(/[\u200B-\u200D\uFEFF]/g,'').replace(/\s+/g,' ').trim();
 const safeCell=v=>{let value=cleanText(v);if(/^[\s]*[=+@\-]/.test(value))value="'"+value;return '"'+value.replace(/"/g,'""')+'"';};
 const rows=['sep=;',cols.map(([,label])=>safeCell(label)).join(';'),...db.tenders.map(t=>cols.map(([key])=>safeCell(key==='cpv'?(t.cpv||[]).join(', '):t[key])).join(';'))];
 safeDownload('ippm-zakazky-'+new Date().toISOString().slice(0,10)+'.csv','\uFEFF'+rows.join('\r\n'),'text/csv;charset=utf-8');
}
function ics(){const events=db.tenders.filter(t=>/^\d{4}-\d{2}-\d{2}$/.test(effectiveTenderDeadline(t)));const fmt=d=>d.replace(/-/g,'');const textValue=v=>String(v??'').replace(/\\/g,'\\\\').replace(/\r\n|\r|\n/g,'\\n').replace(/,/g,'\\,').replace(/;/g,'\\;');const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//IPPM//CZ','CALSCALE:GREGORIAN'];events.forEach(t=>{const cutoff=effectiveTenderDeadline(t);lines.push('BEGIN:VEVENT','UID:'+String(t.id).replace(/[\r\n]/g,'')+'@ippm.local','DTSTAMP:'+new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'')+'Z','DTSTART;VALUE=DATE:'+fmt(cutoff),'SUMMARY:'+textValue(t.deadline?t.title:'Žádost o účast: '+t.title),'DESCRIPTION:'+textValue(t.authority||''),'END:VEVENT')});lines.push('END:VCALENDAR');safeDownload('ippm-terminy.ics',lines.join('\r\n'),'text/calendar;charset=utf-8')}
function print(){
 const root=$('#printRoot');
 const rows=db.tenders.filter(t=>!t.archived).slice().sort((a,b)=>(effectiveTenderDeadline(a)||'9999').localeCompare(effectiveTenderDeadline(b)||'9999'));
 if(!rows.length){alert('V evidenci nejsou žádné aktivní zakázky k tisku.');return}
 root.innerHTML='<h1>IPPM · Přehled veřejných zakázek</h1><p class="print-meta">Vygenerováno '+esc(new Date().toLocaleString('cs-CZ'))+' · '+rows.length+' aktivních záznamů</p>'+rows.map(t=>'<article class="print-item"><h2>'+esc(t.title)+'</h2><p><b>Zadavatel:</b> '+esc(t.authority||'Neuveden')+' · <b>Hodnota:</b> '+esc(tenderValueText(t))+'</p><p><b>Lhůta nabídky:</b> '+esc(t.deadline?date(t.deadline):'Neuvedena')+(t.participationDeadline?' · <b>Žádost o účast:</b> '+esc(date(t.participationDeadline)):'')+'</p><p><b>Lokalita:</b> '+esc(tenderLocationText(t)||'Neuvedena')+' · <b>CPV:</b> '+esc((t.cpv||[]).join(', ')||'Neuvedeno')+'</p>'+(t.description?'<p>'+esc(t.description)+'</p>':'')+'<p><b>Zdroj:</b> '+esc(t.source||'Neuveden')+(t.url?' · <a href="'+esc(safeUrl(t.url))+'">'+esc(t.url)+'</a>':'')+'</p></article>').join('');
 root.setAttribute('aria-hidden','false');document.body.classList.add('printing');
 const cleanup=()=>{document.body.classList.remove('printing');root.setAttribute('aria-hidden','true');window.removeEventListener('afterprint',cleanup)};
 window.addEventListener('afterprint',cleanup);
 requestAnimationFrame(()=>window.print());
 setTimeout(cleanup,60000);
}
function preview(){try{pending=parseImport($('#paste').value,'');if(!pending.length)throw Error('Nebyl rozpoznán žádný záznam.');$('#preview').innerHTML='<h3>Náhled – '+pending.length+' záznamů</h3>'+pending.slice(0,5).map(x=>'<article class="card"><b>'+esc(x.title||x.name||'Bez názvu')+'</b><p>'+esc(x.authority||x.contracting_authority||'')+'</p></article>').join('')+'<button class="primary" data-action="confirmImport">Potvrdit import</button> <button data-action="cancelImport">Zrušit</button>'}catch(e){$('#preview').textContent='Chyba importu: '+e.message}}
function mapIsvzRecord(raw,archiveName='ISVZ ZIP'){
 return window.IPPMIsvzMapper.mapRecord(raw,archiveName,{date,today:new Date().toISOString().slice(0,10),nuts3Names:NUTS3_NAMES});
}

let isvzDownloadRunning=false;
async function importLatestIsvzArchive(){
 if(isvzDownloadRunning)return;
 const url='https://frwzuqwcugghpiysxfbo.supabase.co/functions/v1/isvz-archive?forceFunctionRegion=eu-central-1';
 if(!confirm('Načíst a importovat nejnovější dostupný oficiální archiv ISVZ? Aplikace sama vybere nejnovější zveřejněný měsíc a načte data po HTTP Range segmentech, bez stažení celého ZIP do paměti. Záznamy budou sloučeny podle stávajících pravidel.'))return;
 isvzDownloadRunning=true;
 if(!$('#preview'))setPage('data');
 await readIsvzZip(null,{url,confirmed:true,onFinished:()=>{isvzDownloadRunning=false}});
}

async function readIsvzZip(file,options={}){
 let sourceName=options.fileName||file?.name||'ISVZ ZIP';
 let target=$('#preview');
 if(!target){setPage('data');target=$('#preview')}
 if(!options.confirmed&&!confirm('Spustit streamovaný import ISVZ archivu '+sourceName+(file?' ('+(file.size/1024/1024).toFixed(1)+' MB)':'')+'? Záznamy budou zpracovány po dávkách a přidány do lokální evidence.'))return;
 if(typeof Worker==='undefined'){target.textContent='Tento prohlížeč nepodporuje Web Workers. Aktualizujte Safari.';options.onFinished?.();return}
 let worker;
 try{worker=new Worker('./scripts/isvz-import-worker.js')}catch(error){target.textContent='Importní modul nelze spustit: '+error.message;options.onFinished?.();return}
 const totals={added:0,updated:0,duplicates:0,parsed:0,matched:0};
 const indexes={byId:new Map(db.tenders.map(t=>[t.id,t])),byKey:new Map(db.tenders.map(t=>[dedupeKey(t),t]))};
 target.innerHTML='<h3>Import ISVZ probíhá</h3><p id="isvzStatus" class="small muted">Připravuji archiv…</p><div class="progress indeterminate" id="importProgress" role="progressbar" aria-label="Probíhá zpracování archivu ISVZ"><span></span></div><div class="toolbar"><button type="button" class="danger" id="cancelIsvzImport">Zrušit import</button></div><p class="small muted">Import lze bezpečně opakovat. Již uložené dávky zůstávají zachovány a opakovaný import aktualizuje stejné identifikátory místo vytváření duplicit. Nechte aplikaci otevřenou; po návratu do aplikace se ochrana displeje zkusí znovu aktivovat.</p>';
 const status=$('#isvzStatus'),bar=$('#importProgress span'),cancelButton=$('#cancelIsvzImport');
 let settled=false;
 let wakeLock=null,wakeLockRequest=null;
 const releaseWakeLock=async()=>{if(wakeLock){const current=wakeLock;wakeLock=null;try{await current.release()}catch{}}};
 const acquireWakeLock=async()=>{if(!options.url||settled||wakeLock||wakeLockRequest||document.visibilityState!=='visible'||!navigator.wakeLock?.request)return;wakeLockRequest=(async()=>{try{const requested=await navigator.wakeLock.request('screen');if(settled){try{await requested.release()}catch{};return}wakeLock=requested;requested.addEventListener('release',()=>{if(wakeLock===requested)wakeLock=null},{once:true})}catch{}finally{wakeLockRequest=null}})();return wakeLockRequest};
 const onVisibilityChange=()=>{if(document.visibilityState==='visible')acquireWakeLock()};
 if(options.url){document.addEventListener('visibilitychange',onVisibilityChange);acquireWakeLock()}
 const finish=async(message,isError=false)=>{
  if(settled)return;
  settled=true;
  document.removeEventListener('visibilitychange',onVisibilityChange);
  await releaseWakeLock();
  worker.terminate();
  let finalError=isError;
  if(totals.added+totals.updated>0){
   log('isvz-import','ISVZ: '+totals.added+' nových, '+totals.updated+' aktualizovaných; '+totals.duplicates+' duplicit.');
   const saved=await persist();
   if(!saved){finalError=true;message+=' Pozor: poslední změny se nepodařilo trvale uložit; aplikace je má pouze v paměti. Exportujte zálohu JSON.'}
  }
  const resultHtml='<h3>'+(finalError?'Import nedokončen':'Import dokončen')+'</h3><p>'+esc(message)+'</p><p class="small muted">Zpracováno '+totals.parsed.toLocaleString('cs-CZ')+' zdrojových záznamů · '+(totals.matched||0).toLocaleString('cs-CZ')+' částí odpovídajících CPV · '+totals.added+' nových · '+totals.updated+' aktualizovaných · '+totals.duplicates+' duplicit.</p>';
  render();
  const resultTarget=$('#preview');
  if(resultTarget)resultTarget.innerHTML=resultHtml;
  options.onFinished?.();
 };
 cancelButton?.addEventListener('click',()=>{
  if(settled)return;
  cancelButton.disabled=true;
  if(status)status.textContent='Ruším import… dokončuji právě zpracovávanou dávku.';
  worker.postMessage({type:'cancel'});
 });
 worker.onmessage=async event=>{
  const msg=event.data||{};
  if(msg.type==='batch'){
   try{
    const mapped=[];
    for(const raw of msg.records||[]){
     if(raw?.verejna_zakazka)mapped.push(...mapIsvzRecord(raw,sourceName));
     else collectJsonRecords(raw,mapped);
    }
    const result=upsertMany(mapped,false,indexes);
    totals.added+=result.added;totals.updated+=result.updated;totals.duplicates+=result.duplicates;
    totals.matched=(totals.matched||0)+mapped.length;
    totals.parsed=msg.count||totals.parsed;
    if(options.url){
     const saved=await persist({sync:false});
     if(!saved){worker.postMessage({type:'cancel'});await finish('Dávku se nepodařilo trvale uložit. Import byl zastaven, aby nedošlo ke ztrátě potvrzených dat.',true);return}
     worker.postMessage({type:'ack'});
    }
    if(status)status.textContent='Bezpečně uloženo · '+totals.parsed.toLocaleString('cs-CZ')+' zdrojových záznamů · '+(msg.matchedParts||totals.matched||0).toLocaleString('cs-CZ')+' odpovídajících částí';
   }catch(error){
    worker.postMessage({type:'cancel'});
    await finish('Uložení dávky selhalo: '+error.message,true);
   }
  }else if(msg.type==='archive'){
   if(msg.fileName)sourceName=msg.fileName;
   if(status)status.textContent='Archiv nalezen: '+sourceName+' · připravuji stream';
  }else if(msg.type==='progress'){
   totals.parsed=msg.count||totals.parsed;
   if(status)status.textContent='Čtu a rozbaluji JSON · '+totals.parsed.toLocaleString('cs-CZ')+' zdrojových záznamů';
  }else if(msg.type==='done'){
   totals.parsed=msg.count||totals.parsed;
   if(bar)bar.classList.add('is-complete');
   if(!totals.added&&!totals.updated)await finish('V archivu '+msg.fileName+' bylo přečteno '+msg.count+' položek, ale nebyly rozpoznány žádné zakázky se sledovanými CPV kódy 7730, 7731, 7734 nebo 7721.',true);
   else await finish('Archiv '+(msg.fileName||sourceName)+' byl zpracován. Rozbalená velikost JSON: '+(msg.uncompressedBytes/1024/1024).toFixed(1)+' MB.',false);
  }else if(msg.type==='error')await finish(msg.message,true);
 };
 worker.onerror=event=>finish('Chyba importního modulu: '+(event.message||'neznámá chyba'),true);
 worker.postMessage(options.url?{url:options.url,requireBatchAck:true}:{file});
}
function readFile(file){if(/\.zip$/i.test(file.name)){readIsvzZip(file);return}if(file.size>5*1024*1024){$('#preview').textContent='Běžný textový soubor překračuje limit 5 MB. Pro velký ISVZ archiv vyberte původní ZIP.';return}const r=new FileReader();r.onload=()=>{try{pending=parseImport(String(r.result),file.name);$('#preview').innerHTML='<h3>Náhled – '+pending.length+' záznamů</h3>'+pending.slice(0,5).map(x=>'<p>'+esc(x.title||x.name||'Bez názvu')+'</p>').join('')+'<button class="primary" data-action="confirmImport">Potvrdit import</button> <button data-action="cancelImport">Zrušit</button>'}catch(e){$('#preview').textContent='Chyba: '+e.message}};r.onerror=()=>$('#preview').textContent='Soubor se nepodařilo přečíst.';r.readAsText(file)}
async function confirmImport(){const r=upsertMany(pending,false);pending=[];autoArchiveExpired();log('import','Přidáno '+r.added+', aktualizováno '+r.updated+', duplicity '+r.duplicates);await persist();$('#preview').textContent='Import dokončen: '+r.added+' nových, '+r.updated+' aktualizovaných, '+r.duplicates+' duplicit vynecháno.';render()}
function uniqueFeedRecords(records){
  const ids=new Set(),urls=new Set(),unique=[];
  let duplicates=0;
  for(const raw of records){
   const recordId=String(raw.id||'');
   const recordUrl=String(raw.url||'');
   if((recordId&&ids.has(recordId))||(recordUrl&&urls.has(recordUrl))){duplicates++;continue}
   if(recordId)ids.add(recordId);
   if(recordUrl)urls.add(recordUrl);
   unique.push(raw);
  }
  return{records:unique,duplicates};
}
function feedQualitySummary(records){
 const count=records.length;
 const verifiedDeadlines=records.filter(t=>t.deadlineVerification==='verified_from_search_result').length;
 const missingDeadlines=records.filter(t=>!t.deadline||t.deadlineVerification==='missing_in_search_result').length;
 const participationDeadlines=records.filter(t=>t.participationDeadlineVerification==='verified_from_search_result').length;
 const dps=records.filter(t=>dpsLabel(t)).length;
 const withPrice=records.filter(t=>(Number.isFinite(Number(t.valueCzk))&&t.valueCzk!==null&&t.valueCzk!==''&&Number(t.valueCzk)>0)||(t.valueType==='estimated'&&Number.isFinite(Number(t.estimatedValue)))).length;
 const withLocation=records.filter(t=>Boolean(tenderLocationText(t))).length;
 return 'Kvalita údajů: lhůta pro nabídku ověřena '+verifiedDeadlines+'/'+count+' · lhůta pro nabídku chybí/neověřena '+missingDeadlines+'/'+count+' · lhůta pro účast '+participationDeadlines+'/'+count+' · DNS '+dps+'/'+count+' · odhadovaná hodnota '+withPrice+'/'+count+' · lokalita '+withLocation+'/'+count;
}
async function loadMonitoringHealth(){
 const target=$('#monitoringHealth');if(!target)return;
 try{
  const response=await fetch('./data/monitoring-status.json',{cache:'no-store'});
  if(!response.ok)throw new Error('HTTP '+response.status);
  const health=await response.json();
  if(health.schemaVersion!==1||!health.sources)throw new Error('Neplatná struktura stavu monitoringu.');
  const order=['hlidac','ted','isvz'];
  const labels={fresh:'AKTUÁLNÍ',degraded:'OMEZENÍ',stale:'ZASTARALÉ',unknown:'NEOVĚŘENO',manual:'RUČNÍ IMPORT',paused:'POZASTAVENO'};
  const rows=order.map(key=>{
   const source=health.sources[key];if(!source)return '';
   const age=source.lastSuccessAt?Math.max(0,(Date.now()-Date.parse(source.lastSuccessAt))/3600000):null;
   let state=source.state||'unknown';
   if(!['isvz','hlidac'].includes(key)&&age!=null&&age>Number(source.freshnessHours||0))state='stale';
   else if(!['isvz','hlidac'].includes(key)&&source.outcome!=='success'&&age!=null)state='degraded';
   const cls=state==='fresh'?'good':state==='stale'?'bad':'warn';
   const localIsvzImport=key==='isvz'?(db.events||[]).filter(event=>event.type==='isvz-import').sort((a,b)=>Date.parse(b.at||0)-Date.parse(a.at||0))[0]:null;
   const last=localIsvzImport?'ruční import '+new Date(localIsvzImport.at).toLocaleString('cs-CZ'):source.lastSuccessAt?new Date(source.lastSuccessAt).toLocaleString('cs-CZ'):'bez úspěšného automatického běhu';
   const attempt=source.lastAttemptAt?new Date(source.lastAttemptAt).toLocaleString('cs-CZ'):'automatický pokus dosud neproběhl';
   const importCounts=String(localIsvzImport?.message||'').match(/ISVZ:\s*(\d+) nových,\s*(\d+) aktualizovaných;\s*(\d+) duplicit/);
   const countValue=localIsvzImport&&importCounts?Number(importCounts[1])+Number(importCounts[2]):Number(source.recordCount)||0;
   const count=Number.isFinite(countValue)?countValue.toLocaleString('cs-CZ'):'—';
   const countLabel=localIsvzImport?' lokálně importovaných':' ';
   const message=localIsvzImport?'Poslední import je uložen pouze v této lokální evidenci. Automatická synchronizace ISVZ není aktivní.':source.message||'';
   const run=source.workflowRunUrl?'<a href="'+esc(source.workflowRunUrl)+'" target="_blank" rel="noopener noreferrer">Poslední běh</a>':'';
   return '<div class="panel source-status-panel"><div class="row"><strong>'+esc(source.label||key)+'</strong><span class="badge '+cls+'">'+labels[state]+'</span></div><div class="small muted">Poslední úspěšná data: '+esc(last)+' · '+count+countLabel+' záznamů'+(age!=null?' · stáří '+Math.floor(age)+' h':'')+'</div><div class="small muted">Poslední pokus: '+esc(attempt)+'</div><div class="small muted">'+esc(message)+' '+run+'</div></div>';
  }).join('');
  target.innerHTML=rows||'Stav zdrojů není dostupný.';
 }catch(error){target.textContent='Stav monitoringu se nepodařilo načíst: '+error.message}
}
let liveFeedLoading=false,tedFeedLoading=false;
function setFeedLoading(action,loading,label){const button=$('[data-action="'+action+'"]');if(!button)return;button.disabled=loading;if(loading)button.setAttribute('aria-busy','true');else button.removeAttribute('aria-busy');button.textContent=label}
async function loadLiveTenders(){
 if(liveFeedLoading)return;liveFeedLoading=true;
 const status=$('#liveStatus');if(status)status.textContent='Načítám aktuální datový feed…';
 setFeedLoading('loadLive',true,'Načítám feed…');
 try{
  const response=await fetch('./data/live-tenders.json',{cache:'no-store'});
  const offlineState=response.headers.get('X-IPPM-Offline');
  if(offlineState==='unavailable')throw new Error('Jste offline a v zařízení není uložen žádný předchozí feed. Připojte se k internetu a načtení opakujte.');
  if(!response.ok)throw new Error(response.status===404?'Zatím není publikován žádný datový feed. Spusťte workflow „Hlídač státu – živé zakázky“ v GitHub Actions.':'HTTP '+response.status);
  const feed=await response.json();
  if(feed.schemaVersion!==1||!Array.isArray(feed.records))throw new Error('Datový feed má neplatnou strukturu.');
  const filtered=feed.records.filter(t=>t&&t.title&&/^https?:\/\//i.test(String(t.url||'')));
  const deduplicated=uniqueFeedRecords(filtered);
  const valid=deduplicated.records;
  const duplicates=deduplicated.duplicates;
  if(!valid.length&&feed.count>0)throw new Error('Feed obsahuje záznamy, ale chybí jim povinný název nebo zdrojový odkaz.');
  let added=0,updated=0;
  for(const raw of valid){
   const old=db.tenders.find(x=>x.id===String(raw.id)||x.url===raw.url);
   const incoming=cleanTender({...raw,sourceStatus:raw.sourceStatus||raw.status||'',verificationStatus:raw.verificationStatus||'Neověřeno'});
   if(old){Object.assign(old,mergeImportedTender(old,incoming));updated++}
   else{db.tenders.unshift(cleanTender({...incoming,seen:false,archived:false}));added++}
  }
  autoArchiveExpired();log('live-import','Hlídač státu: '+added+' nových, '+updated+' aktualizovaných; '+duplicates+' duplicit vynecháno.');
  await persist();
  const stamp=feed.fetchedAt?new Date(feed.fetchedAt).toLocaleString('cs-CZ'):'neuvedeno';
  render();
  const finalStatus=$('#liveStatus');
  if(finalStatus){const expired=Number(feed.excludedExpiredCount)||0;const reported=Number.isFinite(Number(feed.reportedTotal))?Number(feed.reportedTotal):valid.length;const summary=valid.length===0?'Žádné aktuálně způsobilé zakázky ve feedu':valid.length+' záznamů ve feedu';finalStatus.textContent=(offlineState==='cached'?'OFFLINE · poslední uložený feed z ':'Aktualizováno ')+stamp+' · '+summary+' · API nalezeno '+reported+' · po lhůtě vyřazeno '+expired+' · '+added+' nových, '+updated+' aktualizovaných, '+duplicates+' duplicit vynecháno. '+feedQualitySummary(valid)+'. Licence: '+(feed.license||'viz zdroj')};
 }catch(error){if(status)status.textContent='Načtení se nezdařilo: '+error.message}
 finally{liveFeedLoading=false;setFeedLoading('loadLive',false,'Načíst poslední uložený feed')}
}
async function loadTedTenders(){
 if(tedFeedLoading)return;tedFeedLoading=true;
 const status=$('#tedStatus');if(status)status.textContent='Načítám evropský feed TED…';
 setFeedLoading('loadTed',true,'Načítám TED…');
 try{
  const response=await fetch('./data/ted-tenders.json',{cache:'no-store'});
  const offlineState=response.headers.get('X-IPPM-Offline');
  if(offlineState==='unavailable')throw new Error('Jste offline a v zařízení není uložen žádný předchozí TED feed. Připojte se k internetu a načtení opakujte.');
  if(!response.ok)throw new Error(response.status===404?'TED feed zatím nebyl publikován. Spusťte workflow „TED – evropské živé zakázky“ v GitHub Actions.':'HTTP '+response.status);
  const feed=await response.json();
  if(feed.schemaVersion!==1||!Array.isArray(feed.records))throw new Error('TED feed má neplatnou strukturu.');
  const valid=feed.records.filter(t=>t&&t.title&&/^https?:/.test(String(t.url||''))&&String(t.id||'').startsWith('ted-'));
  if(!valid.length&&feed.count>0)throw new Error('TED feed obsahuje záznamy, ale chybí jim platné ID, název nebo zdrojový odkaz.');
  let added=0,updated=0;
  for(const raw of valid){
   const old=db.tenders.find(x=>x.id===String(raw.id)||x.url===raw.url);
   const incoming=cleanTender({...raw,sourceStatus:raw.sourceStatus||raw.status||'',verificationStatus:raw.verificationStatus||'Neověřeno'});
   if(old){Object.assign(old,mergeImportedTender(old,incoming));updated++}
   else{db.tenders.unshift(cleanTender({...incoming,seen:false,archived:false}));added++}
  }
  autoArchiveExpired();log('live-import','TED: '+added+' nových, '+updated+' aktualizovaných.');
  await persist();
  const stamp=feed.fetchedAt?new Date(feed.fetchedAt).toLocaleString('cs-CZ'):'neuvedeno';
  render();
  const finalStatus=$('#tedStatus');
  if(finalStatus){const expired=Number(feed.excludedExpiredCount)||0;finalStatus.textContent=(offlineState==='cached'?'OFFLINE · poslední uložený TED feed z ':'TED aktualizováno ')+stamp+' · '+valid.length+' aktivních záznamů · API nalezeno '+Number(feed.reportedTotal||0)+' · po lhůtě vyřazeno '+expired+' · '+added+' nových, '+updated+' aktualizovaných. '+feedQualitySummary(valid)+'. Rozsah: '+(feed.sourceScope||'TED Search API')+'.'}
 }catch(error){if(status)status.textContent='Načtení TED se nezdařilo: '+error.message}
 finally{tedFeedLoading=false;setFeedLoading('loadTed',false,'Načíst evropské zakázky TED')}
}
function demo(){const today=new Date(),day=n=>{const d=new Date(today);d.setDate(d.getDate()+n);return d.toISOString().slice(0,10)};const data=[{title:'Sečení travních porostů a údržba příkopů – demonstrační zakázka',authority:'Demo – Jihočeský kraj',description:'Ukázkový záznam pro ověření filtrování a relevance.',valueCzk:850000,deadline:day(9),cpv:['77310000','77314000'],location:'Jihočeský kraj',source:'DEMO',status:'DEMO',demo:true},{title:'Arboristické ošetření stromů – demonstrační zakázka',authority:'Demo – město',description:'Ukázka arboristiky, řezu a bezpečnostního ošetření stromů.',valueCzk:240000,deadline:day(3),cpv:['77340000'],location:'Vysočina',source:'DEMO',status:'DEMO',demo:true},{title:'Mulčování a údržba silniční vegetace – demonstrační zakázka',authority:'Demo – správce komunikace',description:'Ukázkový záznam pro test termínů a CPV.',valueCzk:4200000,deadline:day(-2),cpv:['77310000','77300000'],location:'Středočeský kraj',source:'DEMO',status:'DEMO',demo:true}];const r=upsertMany(data);alert('Demo data vložena. Nové záznamy: '+r.added);render()}
function deleteDemo(){const n=db.tenders.length;db.tenders=db.tenders.filter(t=>!t.demo);log('demo','Odstraněna demo data');persist();alert('Odstraněno '+(n-db.tenders.length)+' demo záznamů.');render()}
async function saveOnboarding(useDefaults=false){const cpv=useDefaults?DEFAULTS.cpv.slice():Array.from($('#onboardingPanel')?.querySelectorAll('[data-onboard-cpv]:checked')||[]).map(el=>el.value);const regions=useDefaults?DEFAULTS.regions.slice():Array.from($('#onboardingPanel')?.querySelectorAll('[data-onboard-region]:checked')||[]).map(el=>el.value);const error=$('#onboardingError');if(!cpv.length){if(error)error.textContent='Vyberte alespoň jeden CPV kód.';return}db.settings={...db.settings,cpv,regions,onboardingCompleted:true};db.settingsUpdatedAt=new Date().toISOString();scoreCache.clear();log('onboarding','Uloženo první nastavení monitoringu: '+cpv.length+' CPV kódů a '+regions.length+' preferovaných krajů.');if(!await persist()){db.settings.onboardingCompleted=false;if(error)error.textContent='Nastavení se nepodařilo trvale uložit. Zkontrolujte úložiště a zkuste to znovu.';return}const notice=$('#notice');if(notice)notice.textContent='Nastavení monitoringu uloženo. Kdykoli jej upravíte v Nastavení.';render()}
function saveSettings(){const split=id=>$('#'+id).value.split(',').map(x=>x.trim()).filter(Boolean);db.settings={...db.settings,cpv:split('cpv'),keywords:split('keywords'),negative:split('negative'),regions:split('regions'),minValue:Number($('#minValue').value)||0,maxValue:Number($('#maxValue').value)||0,theme:$('#theme').value,nenUrl:safeUrl($('#nenUrl').value),hlidarUrl:safeUrl($('#hlidarUrl').value)};db.settingsUpdatedAt=new Date().toISOString();document.body.dataset.theme=db.settings.theme;scoreCache.clear();log('settings','Uloženo nastavení monitoringu');persist();alert('Nastavení uloženo.');render()}
function selftest(){const tests=[['normalizace diakritiky',norm('sečení zeleně')===norm('seceni zelene')],['skóre CPV',score(cleanTender({title:'Sečení trávy',cpv:['77310000'],valueCzk:100000,deadline:'2099-01-01'}))>0],['jistota dat',confidence(cleanTender({title:'Test',authority:'Zadavatel',cpv:['77310000']}))>0],['urgentní termín',urgency({deadline:'2000-01-01'})===5],['CSV parser',parseCSV('title;authority\nTest;Město').length===1]];$('#testResult').innerHTML=tests.map(t=>'<p>'+(t[1]?'✓ ':'✗ ')+esc(t[0])+'</p>').join('')+'<b>'+tests.filter(t=>t[1]).length+'/'+tests.length+' testů úspěšných</b>';log('test','Autotest '+tests.filter(t=>t[1]).length+'/'+tests.length)}
 async function restore(file){try{const v=JSON.parse(await file.text());if(!v||!Array.isArray(v.tenders))throw Error('Soubor neobsahuje pole tenders.');if(!confirm('Obnovit zálohu? Aktuální lokální databáze bude nahrazena. Před obnovou vznikne místní záloha.'))return;if(Number(v.version||0)>window.IPPMTenderState.SCHEMA_VERSION)throw Error('Záloha používá novější datové schéma. Aktualizujte aplikaci.');const localBackup=await backupBeforeCloudReplace('Před obnovou JSON zálohy',0);const oldVersion=Number(v.version||0);let restored=v,migrationBackup='';if(oldVersion<window.IPPMTenderState.SCHEMA_VERSION){migrationBackup=await backupSnapshotBeforeMigration(v,'Před migrací JSON zálohy',0);restored=window.IPPMTenderState.migrateDatabase(v)}else restored=window.IPPMTenderState.migrateDatabase(v);db={...fresh(),...restored};db.settings={...DEFAULTS,...(restored.settings||{})};if(!Object.prototype.hasOwnProperty.call(restored.settings||{},'onboardingCompleted')&&db.tenders.length)db.settings.onboardingCompleted=true;db.settings.nenUrl=safeUrl(db.settings.nenUrl);db.settings.hlidarUrl=safeUrl(db.settings.hlidarUrl);log('restore','Obnovena JSON záloha');if(!await persist())throw new Error('Záloha byla načtena do paměti, ale nepodařilo se ji trvale uložit.');alert('Záloha obnovena. Místní záloha: '+localBackup+(migrationBackup?' · záloha před migrací: '+migrationBackup:''));render()}catch(e){alert('Obnova selhala: '+e.message)}}
function clearAll(){if(!confirm('Opravdu trvale smazat všechny lokální zakázky a nastavení? Nejprve vytvořte zálohu.'))return;const cloudCopyRemains=Boolean(cloudEnabled&&cloudSession);if(cloudCopyRemains){cloudEnabled=false;cloudDirty=false;cloudReady=false;cloudRevision=0;localStorage.removeItem('ippm_cloud_sync_enabled');localStorage.removeItem('ippm_cloud_dirty');if(cloudPollTimer)clearInterval(cloudPollTimer);if(cloudSyncTimer)clearTimeout(cloudSyncTimer)}db=fresh();persist({sync:false});render();if(cloudCopyRemains)alert('Místní data byla smazána a synchronizace na tomto zařízení vypnuta. Cloudová kopie zůstává ve vašem účtu nedotčena.');}
function scheduleSearchRender(input){
 if(searchDebounceTimer)clearTimeout(searchDebounceTimer);
 const position=input.selectionStart;
 searchDebounceTimer=setTimeout(()=>{
  searchDebounceTimer=null;
  if(searchComposing)return;
  render();
  const next=$('#search');
  if(next){next.focus({preventScroll:true});try{const cursor=Math.min(position,next.value.length);next.setSelectionRange(cursor,cursor)}catch{}}
 },180);
}
$('#app').addEventListener('compositionstart',e=>{if(e.target.id==='search')searchComposing=true});
$('#app').addEventListener('compositionend',e=>{if(e.target.id!=='search')return;searchComposing=false;filter=e.target.value;visibleTenderLimit=20;scheduleSearchRender(e.target)});
$('#app').addEventListener('input',e=>{if(e.target.id!=='search')return;filter=e.target.value;visibleTenderLimit=20;if(e.isComposing||searchComposing)return;scheduleSearchRender(e.target)});
$('#app').addEventListener('change',e=>{if(e.target.id==='savedFilterSelect'&&searchDebounceTimer){clearTimeout(searchDebounceTimer);searchDebounceTimer=null;searchComposing=false}if(e.target.id==='sort'){sort=e.target.value;visibleTenderLimit=20;render()}if(e.target.id==='regionFilter'){regionFilter=e.target.value;visibleTenderLimit=20;render()}if(e.target.id==='file'&&e.target.files[0])readFile(e.target.files[0]);if(e.target.id==='restore'&&e.target.files[0])restore(e.target.files[0])});
document.addEventListener('click',async e=>{const target=e.target instanceof Element?e.target:e.target?.parentElement;const b=target?.closest('[data-action],button[data-page]');if(!b)return;if(b.dataset.page){setPage(b.dataset.page);return}const act=b.dataset.action,tid=b.dataset.id,t=db.tenders.find(x=>x.id===tid);if(act==='loadMore'){const y=window.scrollY;visibleTenderLimit+=20;render();window.scrollTo(0,y)}else if(act==='saveFilter')await saveCurrentFilter();else if(act==='applyFilter')applySavedFilter();else if(act==='deleteFilter')await deleteSavedFilter();else if(act==='close')$('#modal').close();else if(act==='reload')location.reload();else if(act==='saveOnboarding')await saveOnboarding();else if(act==='skipOnboarding')await saveOnboarding(true);else if(act==='editOnboarding'){db.settings.onboardingCompleted=false;await persist({sync:false});setPage('overview')}else if(act==='page')setPage(b.dataset.page);else if(act==='cloudLogin'||act==='cloudSignup'){try{await cloudAuth(act==='cloudSignup'?'signup':'login')}catch(error){alert('Cloud účet: '+error.message)}}else if(act==='cloudSignOut')cloudSignOut();else if(act==='cloudEnable')enableCloudSync();else if(act==='cloudPull')cloudPull();else if(act==='cloudInspect'){inspectCloud().catch(error=>alert('Kontrola cloudu: '+error.message))}else if(act==='detail')detail(tid);else if(act==='manual')form();else if(act==='edit'&&t)form(t);else if(act==='saveTender'){const formEl=$('#tenderForm');if(!formEl||!formEl.reportValidity())return;const f=new FormData(formEl),v=Object.fromEntries(f.entries()),old=v.id?db.tenders.find(x=>x.id===v.id):null;v.cpv=v.cpv.split(/[;,]/).map(x=>x.trim()).filter(Boolean);v.valueCzk=v.valueCzk===''?null:Number(v.valueCzk);v.source=v.source||'Ruční zadání';v.createdAt=old?.createdAt||new Date().toISOString();v.verificationStatus=v.status;delete v.status;const tender=window.IPPMTenderState.applyUserEdits(old,cleanTender({...old,...v}));if(old)Object.assign(old,tender);else db.tenders.unshift(tender);log('manual',(old?'Upraveno: ':'Přidáno: ')+tender.title);await persist();$('#modal').close();render()}else if(act==='saveWorkState'&&t){const status=$('#workStatus')?.value||'Zajímá mě';t.workStatus=WORKFLOW_STATUSES.includes(status)?status:'Zajímá mě';t.workNotes=String($('#workNotes')?.value||'').trim();t.workChecklist=Object.fromEntries(WORK_CHECKLIST.map(([key])=>[key,Boolean($('#modal [data-work-check="'+key+'"]')?.checked)]));t.userStateUpdatedAt=new Date().toISOString();log('work','Pracovní stav aktualizován: '+t.title+' · '+t.workStatus);await persist();$('#modal').close();await detail(tid)}else if(act==='seen'&&t){t.seen=!t.seen;t.userStateUpdatedAt=new Date().toISOString();await persist();$('#modal').close();render()}else if(act==='archive'&&t){t.archived=true;t.archiveReason='manual';t.archivedAt=new Date().toISOString();t.userStateUpdatedAt=new Date().toISOString();log('archive','Archivováno: '+t.title);await persist();$('#modal').close();render()}else if(act==='unarchive'&&t){t.archived=false;t.archiveReason='';t.archivedAt='';if(t.lifecycleStatus==='Po termínu')t.lifecycleStatus='';t.status=window.IPPMTenderState.statusFor(t);t.manualRestoredDeadline=effectiveTenderDeadline(t);t.userStateUpdatedAt=new Date().toISOString();log('archive','Obnoveno z archivu: '+t.title);await persist();$('#modal').close();render()}else if(act==='importLatestIsvz')await importLatestIsvzArchive();else if(act==='loadLive')loadLiveTenders();else if(act==='loadTed')loadTedTenders();else if(act==='preview')preview();else if(act==='confirmImport')confirmImport();else if(act==='cancelImport'){pending=[];$('#preview').textContent='Import zrušen.'}else if(act==='backup')backup();else if(act==='csv')csv();else if(act==='ics')ics();else if(act==='print')print();else if(act==='demo')demo();else if(act==='deleteDemo')deleteDemo();else if(act==='saveSettings')saveSettings();else if(act==='selftest')selftest();else if(act==='clear')clearAll()});
document.addEventListener('submit',async e=>{if(e.target.id!=='tenderForm')return;e.preventDefault();const f=new FormData(e.target),v=Object.fromEntries(f.entries()),old=v.id?db.tenders.find(x=>x.id===v.id):null;v.cpv=v.cpv.split(/[;,]/).map(x=>x.trim()).filter(Boolean);v.valueCzk=v.valueCzk===''?null:Number(v.valueCzk);v.source=v.source||'Ruční zadání';v.createdAt=old?.createdAt||new Date().toISOString();v.verificationStatus=v.status;delete v.status;const t=window.IPPMTenderState.applyUserEdits(old,cleanTender({...old,...v}));if(old)Object.assign(old,t);else db.tenders.unshift(t);log('manual',(old?'Upraveno: ':'Přidáno: ')+t.title);await persist();$('#modal').close();render()});
$$('.tabs button').forEach(b=>b.addEventListener('click',()=>setPage(b.dataset.page)));
window.addEventListener('online',()=>{updateStatus();if(cloudEnabled&&cloudDirty)cloudPush(false)});window.addEventListener('offline',updateStatus);
boot().catch(error=>{const app=$('#app');app.innerHTML='<section class="panel error-state" role="alert"><h2>Aplikaci se nepodařilo spustit</h2><p>'+esc(error.message)+'</p><p>Vaše lokální data nebyla automaticky smazána. Obnovte stránku nebo použijte poslední zálohu JSON.</p><button type="button" data-action="reload">Zkusit znovu</button></section>';const notice=$('#notice');if(notice)notice.textContent='Start aplikace selhal: '+error.message});
})();
