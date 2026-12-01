/* Tender-domain state, migration and import merge rules. */
(function attachTenderState(root){
 'use strict';
 const SCHEMA_VERSION=4;
 const USER_FIELDS=Object.freeze(['title','authority','description','valueCzk','deadline','cpv','location','url','source']);
 const VERIFICATION_VALUES=new Set(['Neověřeno','Ověřeno ručně','Vyžaduje kontrolu','Uzavřeno','DEMO']);
 const SOURCE_STATUS_VALUES=new Set([
  'Ověřená aktivní lhůta',
  'Vyžaduje kontrolu',
  'Historický záznam – bez aktuální lhůty'
 ]);
 function sourceValue(t,key){return t?.[key]}
 function copySourceFields(t){
  const out={};
  for(const key of USER_FIELDS)if(Object.prototype.hasOwnProperty.call(t||{},key))out[key]=t[key];
  return out;
 }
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
  if(!lifecycleStatus&&legacy==='Po termínu')lifecycleStatus='Po termínu';
  if(!sourceStatus&&legacy&&(
    SOURCE_STATUS_VALUES.has(legacy)||
    /^Žádosti o účast do /.test(legacy)||
    /^Aktivní dle TED scope ACTIVE/.test(legacy)||
    /^Užší řízení – žádosti o účast do /.test(legacy)||
    /^(dokončen\/zadán|ukončeno plnění smlouvy|zrušen)$/i.test(legacy)
  )||/ISVZ|TED/i.test(String(t.source||'')))sourceStatus=legacy;
  if(!verificationStatus){
   if(VERIFICATION_VALUES.has(legacy))verificationStatus=legacy;
   else if(legacy&&legacy!=='Po termínu')verificationStatus=legacy;
   else verificationStatus='Neověřeno';
  }
  t.sourceStatus=sourceStatus;
  t.verificationStatus=verificationStatus;
  t.lifecycleStatus=lifecycleStatus;
  t.userOverrides=t.userOverrides&&typeof t.userOverrides==='object'?{...t.userOverrides}:{};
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
  const merged={...old,...incoming};
  const overrides={...(old.userOverrides||{})};
  const sourceSnapshot={...(old.sourceSnapshot||{})};
  const legacyWithoutProvenance=!oldInput?.sourceSnapshot&&!oldInput?.userOverrides;
  for(const key of USER_FIELDS){
   const hasOld=Object.prototype.hasOwnProperty.call(oldInput||{},key);
   const hasIncoming=Object.prototype.hasOwnProperty.call(incomingInput||{},key);
   if(legacyWithoutProvenance&&hasOld&&hasIncoming&&!equal(oldInput[key],incomingInput[key]))overrides[key]=oldInput[key];
   if(Object.prototype.hasOwnProperty.call(overrides,key))merged[key]=overrides[key];
   if(hasIncoming)sourceSnapshot[key]=incomingInput[key];
  }
  merged.userOverrides=overrides;
  merged.sourceSnapshot=sourceSnapshot;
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
  edited.seen=Boolean(old?.seen??edited.seen);
  edited.createdAt=old?.createdAt||edited.createdAt||new Date().toISOString();
  edited.status=statusFor(edited);
  return edited;
 }
 root.IPPMTenderState=Object.freeze({
  SCHEMA_VERSION,USER_FIELDS,
  normalizeTender,migrateDatabase,mergeImportedTender,applyUserEdits,statusFor
 });
})(window);
