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
  merged.userStateUpdatedAt=old.userStateUpdatedAt||old.createdAt||incoming.userStateUpdatedAt||incoming.createdAt||'';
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
 function mergeWorkspaceTenders(localInput,remoteInput){
  const local=Array.isArray(localInput)?localInput:[];
  const remote=Array.isArray(remoteInput)?remoteInput:[];
  const byId=new Map();
  for(const item of remote){const tender=normalizeTender(item);if(tender.id)byId.set(tender.id,{remote:tender})}
  for(const item of local){
   const tender=normalizeTender(item);if(!tender.id)continue;
   const pair=byId.get(tender.id)||{};pair.local=tender;byId.set(tender.id,pair);
  }
  const userFields=['seen','archived','archiveReason','archivedAt','workStatus','workNotes','workChecklist','userOverrides','verificationStatus','manualRestoredDeadline'];
  const output=[];
  for(const pair of byId.values()){
   const l=pair.local,r=pair.remote;
   if(!l||!r){output.push({...((l||r))});continue}
   const localSourceTime=Date.parse(l.lastChangedAt||l.createdAt||l.firstSeenAt||'')||0;
   const remoteSourceTime=Date.parse(r.lastChangedAt||r.createdAt||r.firstSeenAt||'')||0;
   const sourceWinner=remoteSourceTime>localSourceTime?r:l;
   const localUserTime=Date.parse(l.userStateUpdatedAt||l.createdAt||'')||0;
   const remoteUserTime=Date.parse(r.userStateUpdatedAt||r.createdAt||'')||0;
   const localState=Object.fromEntries(userFields.map(key=>[key,l[key]]));
   const remoteState=Object.fromEntries(userFields.map(key=>[key,r[key]]));
   const localStateText=JSON.stringify(localState);
   const remoteStateText=JSON.stringify(remoteState);
   const userWinner=remoteUserTime>localUserTime?r:remoteUserTime<localUserTime?l:(remoteStateText>localStateText?r:l);
   const merged={...sourceWinner};
   for(const key of userFields)if(Object.prototype.hasOwnProperty.call(userWinner,key))merged[key]=userWinner[key];
   merged.userStateUpdatedAt=userWinner.userStateUpdatedAt||userWinner.createdAt||'';
   merged.createdAt=[l.createdAt,r.createdAt].filter(Boolean).sort()[0]||'';
   merged.firstSeenAt=[l.firstSeenAt,r.firstSeenAt].filter(Boolean).sort()[0]||merged.createdAt;
   merged.status=statusFor(merged);
   output.push(merged);
  }
  return output;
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
  normalizeTender,migrateDatabase,mergeImportedTender,mergeWorkspaceTenders,applyUserEdits,statusFor
 });
})(window);
