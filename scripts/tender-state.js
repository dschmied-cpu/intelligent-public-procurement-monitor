/* Tender-domain state, migration and import merge rules. */
(function attachTenderState(root){
 'use strict';
 const SCHEMA_VERSION=4;
 const USER_FIELDS=Object.freeze(['title','authority','description','valueCzk','deadline','cpv','location','url','source']);
 const VERIFICATION_VALUES=new Set(['Neověřeno','Ověřeno ručně','Vyžaduje kontrolu','Uzavřeno','DEMO']);
 const WORKFLOW_VALUES=new Set(['Zajímá mě','Připravuji','Podáno','Vyhráno','Prohráno','Nezájem']);
 const SOURCE_STATUS_VALUES=new Set([
  'Ověřená aktivní lhůta',
  'Vyžaduje kontrolu',
  'Historický záznam – bez aktuální lhůty'
 ]);
 function statusFor(t){
  if(t.lifecycleStatus)return String(t.lifecycleStatus);
  if(t.verificationStatus&&t.verificationStatus!=='Neověřeno')return String(t.verificationStatus);
  return String(t.sourceStatus||t.verificationStatus||'Neověřeno');
 }
 function normalizeTender(input){
  const t={...(input||{})};
  const legacy=String(t.status||'').trim();
  let sourceStatus=String(t.sourceStatus||'').trim();
  let verificationStatus=String(t.verificationStatus||'').trim();
  let lifecycleStatus=String(t.lifecycleStatus||'').trim();
  const sourceOnlyStatus=Boolean(legacy&&(
    legacy==='Ověřená aktivní lhůta'||
    legacy==='Historický záznam – bez aktuální lhůty'||
    /^Žádosti o účast do /.test(legacy)||
    /^Aktivní dle TED scope ACTIVE/.test(legacy)||
    /^Užší řízení – žádosti o účast do /.test(legacy)||
    (t.procedureStatus&&String(t.procedureStatus).trim()===legacy)
  ));
  if(!lifecycleStatus&&legacy==='Po termínu')lifecycleStatus='Po termínu';
  if(!sourceStatus&&sourceOnlyStatus)sourceStatus=legacy;
  if(!sourceStatus&&legacy==='Vyžaduje kontrolu')sourceStatus=legacy;
  if(!verificationStatus){
   if(VERIFICATION_VALUES.has(legacy))verificationStatus=legacy;
   else if(legacy&&legacy!=='Po termínu'&&!sourceOnlyStatus)verificationStatus=legacy;
   else verificationStatus='Neověřeno';
  }
  t.sourceStatus=sourceStatus;
  t.verificationStatus=verificationStatus;
  t.lifecycleStatus=lifecycleStatus;
  const identity=t.procedureIdentity&&typeof t.procedureIdentity==='object'&&!Array.isArray(t.procedureIdentity)?t.procedureIdentity:{};
  t.procedureIdentity={
   isvzProcedureId:String(identity.isvzProcedureId||'').trim(),
   isvzPartId:String(identity.isvzPartId||'').trim(),
   nenProcedureNumber:String(identity.nenProcedureNumber||'').trim(),
   tedProcedureIdentifier:String(identity.tedProcedureIdentifier||'').trim(),
   tedInternalIdentifier:String(identity.tedInternalIdentifier||'').trim()
  };
  t.userOverrides=t.userOverrides&&typeof t.userOverrides==='object'?{...t.userOverrides}:{};
  t.workStatus=WORKFLOW_VALUES.has(String(t.workStatus||''))?String(t.workStatus):'Zajímá mě';
  t.workNotes=String(t.workNotes||'');
  t.workChecklist=t.workChecklist&&typeof t.workChecklist==='object'&&!Array.isArray(t.workChecklist)?{...t.workChecklist}:{};
  t.firstSeenAt=String(t.firstSeenAt||t.createdAt||'');
  t.lastChangedAt=String(t.lastChangedAt||'');
  t.userStateUpdatedAt=String(t.userStateUpdatedAt||t.createdAt||t.firstSeenAt||'');
  t.status=statusFor(t);
  return t;
 }
 function migrateDatabase(database){
  const db={...(database||{})};
  db.tenders=Array.isArray(db.tenders)?db.tenders.map(normalizeTender):[];
  db.version=SCHEMA_VERSION;
  return db;
 }
 function equal(a,b){return JSON.stringify(a)===JSON.stringify(b)}
 function mergeImportedTender(oldInput,incomingInput){
  const old=normalizeTender(oldInput),incoming=normalizeTender(incomingInput);
  const previousSnapshot=old.sourceSnapshot&&typeof old.sourceSnapshot==='object'?old.sourceSnapshot:{};
  let sourceChanged=false;
  for(const key of USER_FIELDS){
   if(Object.prototype.hasOwnProperty.call(incomingInput||{},key)&&Object.prototype.hasOwnProperty.call(previousSnapshot,key)&&!equal(previousSnapshot[key],incomingInput[key]))sourceChanged=true;
  }
  const merged={...old,...incoming};
  const oldIdentity=old.procedureIdentity||{},incomingIdentity=incoming.procedureIdentity||{};
  merged.procedureIdentity={};
  for(const key of ['isvzProcedureId','isvzPartId','nenProcedureNumber','tedProcedureIdentifier','tedInternalIdentifier']){
   merged.procedureIdentity[key]=incomingIdentity[key]||oldIdentity[key]||'';
  }
  merged.verificationStatus=old.verificationStatus||incoming.verificationStatus||'Neověřeno';
  merged.workStatus=old.workStatus||incoming.workStatus||'Zajímá mě';
  merged.workNotes=old.workNotes??incoming.workNotes??'';
  merged.workChecklist={...(incoming.workChecklist||{}),...(old.workChecklist||{})};
  merged.sourceStatus=incoming.sourceStatus||old.sourceStatus||'';
  merged.lifecycleStatus=incoming.lifecycleStatus||'';
  const overrides={...(old.userOverrides||{})};
  const sourceSnapshot={...(old.sourceSnapshot||{})};
  const legacyWithoutProvenance=!oldInput?.sourceSnapshot||Object.keys(oldInput.sourceSnapshot||{}).length===0;
  for(const key of USER_FIELDS){
   const hasOld=Object.prototype.hasOwnProperty.call(oldInput||{},key);
   const hasIncoming=Object.prototype.hasOwnProperty.call(incomingInput||{},key);
   if(legacyWithoutProvenance&&hasOld&&hasIncoming&&!equal(oldInput[key],incomingInput[key]))overrides[key]=oldInput[key];
   if(Object.prototype.hasOwnProperty.call(overrides,key))merged[key]=overrides[key];
   if(hasIncoming)sourceSnapshot[key]=incomingInput[key];
  }
  merged.userOverrides=overrides;
  merged.sourceSnapshot=sourceSnapshot;
  merged.firstSeenAt=old.firstSeenAt||old.createdAt||incoming.firstSeenAt||incoming.createdAt||new Date().toISOString();
  merged.lastChangedAt=sourceChanged?new Date().toISOString():(old.lastChangedAt||incoming.lastChangedAt||'');
  merged.userStateUpdatedAt=old.userStateUpdatedAt||old.createdAt||old.firstSeenAt||incoming.userStateUpdatedAt||incoming.createdAt||incoming.firstSeenAt||'';
  merged.seen=Boolean(old.seen);
  const manualArchive=Boolean(old.archived)&&old.archiveReason!=='deadline_expired';
  if(manualArchive){
   merged.archived=true;merged.archiveReason='manual';merged.archivedAt=old.archivedAt||'';
  }else{
   merged.archived=Boolean(incoming.archived);merged.archiveReason=incoming.archiveReason||'';merged.archivedAt=incoming.archivedAt||'';
  }
  merged.createdAt=old.createdAt||incoming.createdAt||new Date().toISOString();
  if(old.manualRestoredDeadline)merged.manualRestoredDeadline=old.manualRestoredDeadline;
  merged.status=statusFor(merged);
  return merged;
 }

 function timestamp(value){const parsed=Date.parse(String(value||''));return Number.isFinite(parsed)?parsed:0}
 function stableValue(value){
  if(Array.isArray(value))return value.map(stableValue);
  if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(key=>[key,stableValue(value[key])]));
  return value;
 }
 function stableText(value){return JSON.stringify(stableValue(value))}
 function newerRecord(local,remote,field){
  const localTime=timestamp(local?.[field]),remoteTime=timestamp(remote?.[field]);
  if(remoteTime>localTime)return remote;
  if(localTime>remoteTime)return local;
  return stableText(remote)>stableText(local)?remote:local;
 }
 const WORKSPACE_USER_FIELDS=Object.freeze(['seen','archived','archiveReason','archivedAt','workStatus','workNotes','workChecklist','userOverrides','verificationStatus','manualRestoredDeadline']);
 function mergeWorkspace(localInput,remoteInput){
  const local=localInput&&typeof localInput==='object'?localInput:{};
  const remote=remoteInput&&typeof remoteInput==='object'?remoteInput:{};
  const localTenders=Array.isArray(local.tenders)?local.tenders:[];
  const remoteTenders=Array.isArray(remote.tenders)?remote.tenders:[];
  const localById=new Map(),remoteById=new Map();
  for(const tender of localTenders){if(tender?.demo)continue;const key=String(tender?.id||'');if(key&&!localById.has(key))localById.set(key,normalizeTender(tender))}
  for(const tender of remoteTenders){if(tender?.demo)continue;const key=String(tender?.id||'');if(key&&!remoteById.has(key))remoteById.set(key,normalizeTender(tender))}
  const mergedTenders=[],seenIds=new Set();
  for(const raw of localTenders){
   if(raw?.demo){mergedTenders.push({...raw});continue}
   const key=String(raw?.id||'');
   if(!key){mergedTenders.push(normalizeTender(raw));continue}
   if(seenIds.has(key))continue;
   seenIds.add(key);
   const left=localById.get(key),right=remoteById.get(key);
   if(!right){mergedTenders.push({...left});continue}
   const sourceWinner=newerRecord(left,right,'lastChangedAt');
   const userWinner=newerRecord(left,right,'userStateUpdatedAt');
   const merged={...sourceWinner};
   for(const field of WORKSPACE_USER_FIELDS){
    if(Object.prototype.hasOwnProperty.call(userWinner,field))merged[field]=userWinner[field];
    else delete merged[field];
   }
   const winningOverrides=userWinner.userOverrides&&typeof userWinner.userOverrides==='object'?{...userWinner.userOverrides}:{};
   merged.userOverrides=winningOverrides;
   for(const field of USER_FIELDS){
    if(Object.prototype.hasOwnProperty.call(winningOverrides,field))merged[field]=winningOverrides[field];
   }
   merged.userStateUpdatedAt=userWinner.userStateUpdatedAt||userWinner.createdAt||userWinner.firstSeenAt||'';
   const createdAt=[left.createdAt,right.createdAt].filter(Boolean).sort()[0];if(createdAt)merged.createdAt=createdAt;
   merged.firstSeenAt=[left.firstSeenAt,right.firstSeenAt].filter(Boolean).sort()[0]||merged.createdAt||'';
   merged.status=statusFor(merged);
   mergedTenders.push(merged);
  }
  for(const raw of remoteTenders){
   if(raw?.demo)continue;
   const key=String(raw?.id||'');
   if(!key){mergedTenders.push(normalizeTender(raw));continue}
   if(!seenIds.has(key)){seenIds.add(key);mergedTenders.push({...remoteById.get(key)})}
  }
  const localFilters=Array.isArray(local.savedFilters)?local.savedFilters:[];
  const remoteFilters=Array.isArray(remote.savedFilters)?remote.savedFilters:[];
  const filterMap=new Map(),filterOrder=[];
  for(const [source,items] of [['local',localFilters],['remote',remoteFilters]]){
   items.forEach((item,index)=>{
    const key=String(item?.id||''),mapKey=key||source+'-legacy-'+index;
    if(!filterMap.has(mapKey)){filterMap.set(mapKey,{...item});filterOrder.push(mapKey)}
    else filterMap.set(mapKey,{...newerRecord(filterMap.get(mapKey),item,'updatedAt')});
   });
  }
  const localDeleted=local.savedFilterDeletedIds&&typeof local.savedFilterDeletedIds==='object'?local.savedFilterDeletedIds:{};
  const remoteDeleted=remote.savedFilterDeletedIds&&typeof remote.savedFilterDeletedIds==='object'?remote.savedFilterDeletedIds:{};
  const savedFilterDeletedIds={...localDeleted};
  for(const [id,deletedAt] of Object.entries(remoteDeleted)){
   if(!savedFilterDeletedIds[id]||timestamp(deletedAt)>timestamp(savedFilterDeletedIds[id]))savedFilterDeletedIds[id]=String(deletedAt||'');
  }
  const filters=filterOrder.map(key=>filterMap.get(key)).filter(item=>{
   const deletedAt=savedFilterDeletedIds[String(item?.id||'')];
   return !deletedAt||timestamp(item?.updatedAt)>timestamp(deletedAt);
  });
  const localSettings=local.settings&&typeof local.settings==='object'?local.settings:{};
  const remoteSettings=remote.settings&&typeof remote.settings==='object'?remote.settings:{};
  let settings=localSettings,settingsUpdatedAt=local.settingsUpdatedAt||'';
  if(remote.settingsUpdatedAt&&(!local.settingsUpdatedAt||timestamp(remote.settingsUpdatedAt)>timestamp(local.settingsUpdatedAt))){
   settings=remoteSettings;settingsUpdatedAt=remote.settingsUpdatedAt;
  }
  const events=[],eventKeys=new Set();
  for(const event of [...(Array.isArray(local.events)?local.events:[]),...(Array.isArray(remote.events)?remote.events:[])]){
   const key=[event?.at||'',event?.type||'',event?.message||''].join('\u001f');
   if(eventKeys.has(key))continue;
   eventKeys.add(key);events.push({...event});
  }
  events.sort((a,b)=>timestamp(b.at)-timestamp(a.at)||[a.type,a.message].join('|').localeCompare([b.type,b.message].join('|')));
  return {...local,version:Math.max(Number(local.version)||0,Number(remote.version)||0,SCHEMA_VERSION),tenders:mergedTenders,savedFilters:filters,savedFilterDeletedIds,settings:{...settings},settingsUpdatedAt,events:events.slice(0,100)};
 }
 function workspaceContentEqual(leftInput,rightInput){
  const canonical=db=>{
   const tenders=(Array.isArray(db.tenders)?db.tenders:[]).filter(item=>!item?.demo).map(item=>normalizeTender(item)).sort((a,b)=>String(a.id||'').localeCompare(String(b.id||'')));
   const filters=(Array.isArray(db.savedFilters)?db.savedFilters:[]).slice().sort((a,b)=>String(a.id||'').localeCompare(String(b.id||'')));
   const events=(Array.isArray(db.events)?db.events:[]).slice().sort((a,b)=>[a.at,a.type,a.message].join('|').localeCompare([b.at,b.type,b.message].join('|')));
   return stableText({version:db.version,tenders,savedFilters:filters,savedFilterDeletedIds:db.savedFilterDeletedIds||{},settings:db.settings||{},settingsUpdatedAt:db.settingsUpdatedAt||'',events});
  };
  return canonical(leftInput||{})===canonical(rightInput||{});
 }

 function applyUserEdits(oldInput,editedInput){
  const old=oldInput?normalizeTender(oldInput):null;
  const edited=normalizeTender(editedInput);
  const overrides={...(old?.userOverrides||{})};
  const snapshot={...(old?.sourceSnapshot||{})};
  for(const key of USER_FIELDS){
   if(!old||!equal(old[key],edited[key])){
    if(Object.prototype.hasOwnProperty.call(snapshot,key)&&equal(snapshot[key],edited[key]))delete overrides[key];
    else overrides[key]=edited[key];
   }
  }
  edited.userOverrides=overrides;
  edited.sourceSnapshot=snapshot;
  edited.userStateUpdatedAt=new Date().toISOString();
  edited.seen=Boolean(old?.seen??edited.seen);
  edited.createdAt=old?.createdAt||edited.createdAt||new Date().toISOString();
  edited.status=statusFor(edited);
  return edited;
 }
 root.IPPMTenderState=Object.freeze({
  SCHEMA_VERSION,USER_FIELDS,
  normalizeTender,migrateDatabase,mergeImportedTender,mergeWorkspace,workspaceContentEqual,applyUserEdits,statusFor
 });
})(window);
