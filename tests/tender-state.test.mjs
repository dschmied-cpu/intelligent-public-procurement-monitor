import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source=await readFile(new URL('../scripts/tender-state.js',import.meta.url),'utf8');
const context={window:{}};
vm.runInNewContext(source,context);
const state=context.window.IPPMTenderState;

test('schema v3 migration separates source, verification and lifecycle status',()=>{
 const db=state.migrateDatabase({version:3,tenders:[
  {id:'ted-1',source:'TED – Tenders Electronic Daily',status:'Aktivní dle TED scope ACTIVE'},
  {id:'manual-1',source:'Ruční zadání',status:'Ověřeno ručně'},
  {id:'isvz-1',source:'ISVZ Open Data · 2026-10',status:'Vyžaduje kontrolu'},
  {id:'isvz-2',source:'ISVZ Open Data · 2026-10',procedureStatus:'Dokončen / zadán',status:'Dokončen / zadán'},
  {id:'expired-1',source:'TED',status:'Po termínu'}
 ]});
 assert.equal(db.version,4);
 assert.equal(db.tenders[0].sourceStatus,'Aktivní dle TED scope ACTIVE');
 assert.equal(db.tenders[0].verificationStatus,'Neověřeno');
 assert.equal(db.tenders[1].verificationStatus,'Ověřeno ručně');
 assert.equal(db.tenders[2].sourceStatus,'Vyžaduje kontrolu');
 assert.equal(db.tenders[2].verificationStatus,'Vyžaduje kontrolu');
 assert.equal(db.tenders[3].sourceStatus,'Dokončen / zadán');
 assert.equal(db.tenders[3].verificationStatus,'Neověřeno');
 assert.equal(db.tenders[4].lifecycleStatus,'Po termínu');
 assert.equal(db.tenders[4].verificationStatus,'Neověřeno');
});

test('legacy user edits win when old data has no provenance snapshot',()=>{
 const old=state.normalizeTender({id:'1',source:'TED',title:'Ručně upravený název',authority:'Původní zadavatel',status:'Ověřeno ručně',seen:true});
 const merged=state.mergeImportedTender(old,{id:'1',source:'TED',title:'Nový název ze zdroje',authority:'Původní zadavatel',sourceStatus:'Aktivní dle TED scope ACTIVE',status:'Aktivní dle TED scope ACTIVE'});
 assert.equal(merged.title,'Ručně upravený název');
 assert.equal(merged.userOverrides.title,'Ručně upravený název');
 assert.equal(merged.authority,'Původní zadavatel');
 assert.equal(merged.sourceSnapshot.title,'Nový název ze zdroje');
 assert.equal(merged.verificationStatus,'Ověřeno ručně');
 assert.equal(merged.sourceStatus,'Aktivní dle TED scope ACTIVE');
 assert.equal(merged.seen,true);
});

test('explicit edits are retained while unchanged source fields can refresh',()=>{
 const old=state.normalizeTender({id:'2',source:'ISVZ Open Data',title:'Starý název',authority:'Zadavatel A',sourceSnapshot:{title:'Starý název',authority:'Zadavatel A'}});
 const edited=state.applyUserEdits(old,{...old,title:'Můj název',verificationStatus:'Ověřeno ručně'});
 assert.equal(edited.userOverrides.title,'Můj název');
 assert.equal(edited.verificationStatus,'Ověřeno ručně');
 const merged=state.mergeImportedTender(edited,{id:'2',source:'ISVZ Open Data',title:'Nový název ze zdroje',authority:'Zadavatel B',sourceStatus:'Ověřená aktivní lhůta'});
 assert.equal(merged.title,'Můj název');
 assert.equal(merged.authority,'Zadavatel B');
 assert.equal(merged.sourceStatus,'Ověřená aktivní lhůta');
 assert.equal(merged.verificationStatus,'Ověřeno ručně');
});

test('manual archive and lifecycle status remain independent of source status',()=>{
 const old=state.normalizeTender({id:'3',source:'TED',sourceStatus:'Aktivní dle TED scope ACTIVE',status:'Ověřeno ručně',seen:true,archived:true,archiveReason:'manual',archivedAt:'2026-11-30T12:00:00Z'});
 const merged=state.mergeImportedTender(old,{id:'3',source:'TED',sourceStatus:'Aktivní dle TED scope ACTIVE – termín podání neověřen',status:'Aktivní dle TED scope ACTIVE – termín podání neověřen',archived:false});
 assert.equal(merged.archived,true);
 assert.equal(merged.archiveReason,'manual');
 assert.equal(merged.archivedAt,'2026-11-30T12:00:00Z');
 assert.equal(merged.sourceStatus,'Aktivní dle TED scope ACTIVE – termín podání neověřen');
 assert.equal(merged.verificationStatus,'Ověřeno ručně');
 assert.equal(merged.seen,true);
});

test('procedureIdentity is normalized without changing the existing tender id',()=>{
 const empty=state.normalizeTender({id:'isvz-part-1',sourceId:'part-1'});
 assert.equal(empty.id,'isvz-part-1');
 assert.deepEqual(JSON.parse(JSON.stringify(empty.procedureIdentity)),{
  isvzProcedureId:'',isvzPartId:'',nenProcedureNumber:'',tedProcedureIdentifier:'',tedInternalIdentifier:''
 });
 const populated=state.normalizeTender({id:'isvz-part-2',procedureIdentity:{isvzProcedureId:'procedure-2',isvzPartId:'part-2',tedInternalIdentifier:'candidate-22'}});
 assert.equal(populated.id,'isvz-part-2');
 assert.equal(populated.procedureIdentity.isvzProcedureId,'procedure-2');
 assert.equal(populated.procedureIdentity.isvzPartId,'part-2');
 assert.equal(populated.procedureIdentity.tedInternalIdentifier,'candidate-22');
});

test('re-import preserves known procedure identity values and never merges separate tender ids',()=>{
 const old=state.normalizeTender({id:'isvz-part-3',procedureIdentity:{isvzProcedureId:'proc-3',isvzPartId:'part-3',tedProcedureIdentifier:'ted-uuid'}});
 const refreshed=state.mergeImportedTender(old,{id:'isvz-part-3',procedureIdentity:{isvzProcedureId:'',isvzPartId:'part-3-new',nenProcedureNumber:'nen-123'}});
 assert.equal(refreshed.id,'isvz-part-3');
 assert.equal(refreshed.procedureIdentity.isvzProcedureId,'proc-3');
 assert.equal(refreshed.procedureIdentity.isvzPartId,'part-3-new');
 assert.equal(refreshed.procedureIdentity.nenProcedureNumber,'nen-123');
 assert.equal(refreshed.procedureIdentity.tedProcedureIdentifier,'ted-uuid');
 const tedRecord=state.normalizeTender({id:'ted-independent',procedureIdentity:{tedProcedureIdentifier:'ted-uuid'}});
 const nenRecord=state.normalizeTender({id:'nen-independent',procedureIdentity:{nenProcedureNumber:'nen-123'}});
 assert.equal(tedRecord.id,'ted-independent');
 assert.equal(nenRecord.id,'nen-independent');
 assert.equal(tedRecord.procedureIdentity.tedProcedureIdentifier,'ted-uuid');
 assert.equal(tedRecord.procedureIdentity.nenProcedureNumber,'');
 assert.equal(nenRecord.procedureIdentity.nenProcedureNumber,'nen-123');
 assert.equal(nenRecord.procedureIdentity.tedProcedureIdentifier,'');
});

const migrationSql=await readFile(new URL('../supabase/migrations/20261201140000_require_workspace_schema_v4.sql',import.meta.url),'utf8');
test('database blocks schema v3 through both RPC and direct table writes',()=>{
 assert.match(migrationSql,/workspace_schema_version_unsupported/);
 assert.match(migrationSql,/workspace_schema_downgrade_forbidden/);
 assert.match(migrationSql,/v_schema_version < 4/);
 assert.match(migrationSql,/CREATE TRIGGER enforce_user_workspace_schema_version/);
 assert.match(migrationSql,/BEFORE INSERT OR UPDATE ON public\.user_workspaces/);
 assert.doesNotMatch(migrationSql,/SECURITY DEFINER/i);
 assert.ok(migrationSql.includes("WHEN coalesce(OLD.payload->>'version', '') ~ '^[0-9]{1,9}$' THEN (OLD.payload->>'version')::integer"));
 assert.equal((migrationSql.match(/CREATE TRIGGER enforce_user_workspace_schema_version/g)||[]).length,1);
 assert.equal((migrationSql.match(/DROP TRIGGER IF EXISTS enforce_user_workspace_schema_version/g)||[]).length,1);
 assert.equal((migrationSql.match(/\$trigger\$/g)||[]).length,2);
 assert.doesNotMatch(migrationSql,/\^\[0-9\]\{1,9\}\nEND;/);
});

test('first appearance is stable and source changes are timestamped only when values change',()=>{
 const first=state.normalizeTender({
  id:'timeline-1',createdAt:'2026-12-01T10:00:00.000Z',firstSeenAt:'2026-12-01T10:00:00.000Z',
  title:'Sečení zeleně',deadline:'2026-12-20',
  sourceSnapshot:{title:'Sečení zeleně',deadline:'2026-12-20'}
 });
 const changed=state.mergeImportedTender(first,{
  id:'timeline-1',title:'Sečení zeleně – rozšířený rozsah',deadline:'2026-12-22'
 });
 assert.equal(changed.firstSeenAt,'2026-12-01T10:00:00.000Z');
 assert.ok(Date.parse(changed.lastChangedAt)>0);
 const changedAt=changed.lastChangedAt;
 const unchanged=state.mergeImportedTender(changed,{
  id:'timeline-1',title:'Sečení zeleně – rozšířený rozsah',deadline:'2026-12-22'
 });
 assert.equal(unchanged.firstSeenAt,'2026-12-01T10:00:00.000Z');
 assert.equal(unchanged.lastChangedAt,changedAt);
});
 
test('workflow status, notes and checklist survive source re-imports',()=>{
 const old=state.normalizeTender({id:'work-1',title:'Sečení zeleně',createdAt:'2026-12-01T10:00:00.000Z',userStateUpdatedAt:'2026-12-12T10:00:00.000Z',workStatus:'Připravuji',workNotes:'Čekám na rozpočet',workChecklist:{documents:true,pricing:true}});
 const refreshed=state.mergeImportedTender(old,{id:'work-1',title:'Sečení zeleně – aktualizace',sourceStatus:'Ověřená aktivní lhůta'});
 assert.equal(refreshed.workStatus,'Připravuji');
 assert.equal(refreshed.workNotes,'Čekám na rozpočet');
 assert.deepEqual(JSON.parse(JSON.stringify(refreshed.workChecklist)),{documents:true,pricing:true});
 assert.equal(refreshed.userStateUpdatedAt,old.userStateUpdatedAt);
 const fresh=state.normalizeTender({id:'work-2'});
 assert.equal(fresh.workStatus,'Zajímá mě');
 assert.equal(fresh.workNotes,'');
});

test('workspace merge keeps both devices records and separates source from user-state freshness',()=>{
 const local={version:4,tenders:[
  {id:'shared',title:'Local old source',lastChangedAt:'2026-12-10T10:00:00Z',userStateUpdatedAt:'2026-12-13T15:00:00Z',workStatus:'Připravuji',workNotes:'Local note'},
  {id:'local-only',title:'Local only',lastChangedAt:'2026-12-12T10:00:00Z'}
 ]};
 const remote={version:4,tenders:[
  {id:'shared',title:'Remote newer source',lastChangedAt:'2026-12-13T14:00:00Z',userStateUpdatedAt:'2026-12-13T14:00:00Z',workStatus:'Vyhráno',workNotes:'Remote note'},
  {id:'remote-only',title:'Remote only',lastChangedAt:'2026-12-11T10:00:00Z'}
 ]};
 const merged=state.mergeWorkspace(local,remote);
 assert.deepEqual(Array.from(merged.tenders,t=>t.id),['shared','local-only','remote-only']);
 assert.equal(merged.tenders[0].title,'Remote newer source');
 assert.equal(merged.tenders[0].workStatus,'Připravuji');
 assert.equal(merged.tenders[0].workNotes,'Local note');
});
test('workspace merge keeps newer user state independently of source freshness',()=>{
 const local={tenders:[{id:'one',title:'Local source',lastChangedAt:'2026-12-13T14:00:00Z',userStateUpdatedAt:'2026-12-12T10:00:00Z',workStatus:'Připravuji'}]};
 const remote={tenders:[{id:'one',title:'Older remote source',lastChangedAt:'2026-12-10T10:00:00Z',userStateUpdatedAt:'2026-12-13T15:00:00Z',workStatus:'Vyhráno'}]};
 const merged=state.mergeWorkspace(local,remote);
 assert.equal(merged.tenders[0].title,'Local source');
 assert.equal(merged.tenders[0].workStatus,'Vyhráno');
});
test('workspace merges saved filters by id and settings by settingsUpdatedAt',()=>{
 const local={savedFilters:[{id:'same',name:'Old',updatedAt:'2026-12-10T10:00:00Z'},{id:'local',name:'Local',updatedAt:'2026-12-11T10:00:00Z'}],settings:{theme:'light'},settingsUpdatedAt:'2026-12-10T10:00:00Z'};
 const remote={savedFilters:[{id:'same',name:'New',updatedAt:'2026-12-12T10:00:00Z'},{id:'remote',name:'Remote',updatedAt:'2026-12-11T10:00:00Z'}],settings:{theme:'dark'},settingsUpdatedAt:'2026-12-13T10:00:00Z'};
 const merged=state.mergeWorkspace(local,remote);
 assert.deepEqual(Array.from(merged.savedFilters,item=>item.id),['same','local','remote']);
 assert.equal(merged.savedFilters[0].name,'New');
 assert.equal(merged.settings.theme,'dark');
 assert.equal(merged.settingsUpdatedAt,remote.settingsUpdatedAt);
});
test('workspace preserves local settings when remote timestamp is missing and unions events',()=>{
 const local={settings:{theme:'light'},settingsUpdatedAt:'2026-12-10T10:00:00Z',events:[{at:'2026-12-10T10:00:00Z',type:'a',message:'same'},{at:'2026-12-11T10:00:00Z',type:'b',message:'local'}]};
 const remote={settings:{theme:'dark'},events:[{at:'2026-12-10T10:00:00Z',type:'a',message:'same'},{at:'2026-12-12T10:00:00Z',type:'c',message:'remote'}]};
 const merged=state.mergeWorkspace(local,remote);
 assert.equal(merged.settings.theme,'light');
 assert.deepEqual(Array.from(merged.events,item=>item.message),['remote','local','same']);
});
test('workspace equality ignores tender order and demo records',()=>{
 const local={version:4,tenders:[{id:'a',title:'A'},{id:'b',title:'B'},{id:'demo',demo:true}],savedFilters:[],settings:{},events:[]};
 const remote={version:4,tenders:[{id:'b',title:'B'},{id:'a',title:'A'},{id:'remote-demo',demo:true}],savedFilters:[],settings:{},events:[]};
 const merged=state.mergeWorkspace(local,remote);
 assert.deepEqual(Array.from(merged.tenders,item=>item.id),['a','b','demo']);
 assert.equal(state.workspaceContentEqual(local,merged),true);
 assert.equal(merged.tenders.some(item=>item.id==='remote-demo'),false);
});
test('workspace event union is deduplicated and bounded to 100 newest entries',()=>{
 const local={events:Array.from({length:80},(_,i)=>({at:new Date(Date.UTC(2026,0,1,0,i)).toISOString(),type:'local',message:String(i)}))};
 const remote={events:Array.from({length:80},(_,i)=>({at:new Date(Date.UTC(2026,0,1,0,i+40)).toISOString(),type:'remote',message:String(i)}))};
 const merged=state.mergeWorkspace(local,remote);
 assert.equal(merged.events.length,100);
 assert.equal(new Set(merged.events.map(e=>[e.at,e.type,e.message].join('|'))).size,100);
});


test('workspace merge receives a remote saved-filter tombstone and preserves it on a later push',()=>{
 const deletedAt='2026-12-14T10:00:00.000Z';
 const staleFilter={id:'filter-deleted-on-a',name:'Smazaný filtr',updatedAt:'2026-12-13T10:00:00.000Z'};
 const deviceA={version:4,savedFilters:[],savedFilterDeletedIds:{'filter-deleted-on-a':deletedAt}};
 const deviceB={version:4,savedFilters:[staleFilter],savedFilterDeletedIds:{}};
 const afterSyncOnB=state.mergeWorkspace(deviceB,deviceA);
 assert.deepEqual(Array.from(afterSyncOnB.savedFilters,item=>item.id),[]);
 assert.equal(afterSyncOnB.savedFilterDeletedIds['filter-deleted-on-a'],deletedAt);
 const afterLaterPush=state.mergeWorkspace(afterSyncOnB,{version:4,savedFilters:[staleFilter],savedFilterDeletedIds:{}});
 assert.deepEqual(Array.from(afterLaterPush.savedFilters,item=>item.id),[]);
 assert.equal(afterLaterPush.savedFilterDeletedIds['filter-deleted-on-a'],deletedAt);
});

test('workspace merge applies the winning userOverrides to the visible tender fields',()=>{
 const changedByA={
  id:'manual-override-sync',title:'Ručně upravený název',deadline:'2027-01-31',cpv:['77310000','77340000'],
  lastChangedAt:'2026-12-13T10:00:00.000Z',
  userStateUpdatedAt:'2026-12-14T09:00:00.000Z',
  userOverrides:{title:'Ručně upravený název',deadline:'2027-01-31',cpv:['77310000','77340000']}
 };
 const staleOnB={
  id:'manual-override-sync',title:'Původní zdrojový název',deadline:'2027-01-15',cpv:['77310000'],
  lastChangedAt:'2026-12-13T10:00:00.000Z',
  userStateUpdatedAt:'2026-12-13T08:00:00.000Z',
  userOverrides:{}
 };
 const merged=state.mergeWorkspace({tenders:[staleOnB]},{tenders:[changedByA]});
 const tender=merged.tenders[0];
 assert.equal(tender.title,'Ručně upravený název');
 assert.equal(tender.deadline,'2027-01-31');
 assert.deepEqual(Array.from(tender.cpv),['77310000','77340000']);
 assert.equal(tender.userOverrides.title,'Ručně upravený název');
});
