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
 const old=state.normalizeTender({id:'work-1',title:'Sečení zeleně',workStatus:'Připravuji',workNotes:'Čekám na rozpočet',workChecklist:{documents:true,pricing:true}});
 const refreshed=state.mergeImportedTender(old,{id:'work-1',title:'Sečení zeleně – aktualizace',sourceStatus:'Ověřená aktivní lhůta'});
 assert.equal(refreshed.workStatus,'Připravuji');
 assert.equal(refreshed.workNotes,'Čekám na rozpočet');
 assert.deepEqual(JSON.parse(JSON.stringify(refreshed.workChecklist)),{documents:true,pricing:true});
 assert.equal(refreshed.userStateUpdatedAt,old.userStateUpdatedAt);
 const fresh=state.normalizeTender({id:'work-2'});
 assert.equal(fresh.workStatus,'Zajímá mě');
 assert.equal(fresh.workNotes,'');
});

test('workspace sync merges tenders by source freshness and per-record user-state timestamp',()=>{
 const local=[
  state.normalizeTender({id:'local-only',title:'Místní záznam',createdAt:'2026-12-10T10:00:00.000Z',workStatus:'Připravuji',workNotes:'Místní poznámka',userStateUpdatedAt:'2026-12-12T10:00:00.000Z'}),
  state.normalizeTender({id:'shared',title:'Starší název',createdAt:'2026-12-01T10:00:00.000Z',lastChangedAt:'2026-12-10T10:00:00.000Z',workStatus:'Podáno',workNotes:'Lokální stav',userStateUpdatedAt:'2026-12-12T10:00:00.000Z'})
 ];
 const remote=[
  state.normalizeTender({id:'remote-only',title:'Cloudový záznam',createdAt:'2026-12-11T10:00:00.000Z',workStatus:'Zajímá mě'}),
  state.normalizeTender({id:'shared',title:'Novější zdrojový název',createdAt:'2026-12-01T10:00:00.000Z',lastChangedAt:'2026-12-13T10:00:00.000Z',workStatus:'Vyhráno',workNotes:'Cloudový stav',userStateUpdatedAt:'2026-12-11T10:00:00.000Z'})
 ];
 const merged=state.mergeWorkspaceTenders(local,remote);
 assert.deepEqual(Array.from(merged,item=>item.id).sort(),['local-only','remote-only','shared']);
 const shared=merged.find(item=>item.id==='shared');
 assert.equal(shared.title,'Novější zdrojový název');
 assert.equal(shared.workStatus,'Podáno');
 assert.equal(shared.workNotes,'Lokální stav');
 assert.equal(shared.firstSeenAt,'2026-12-01T10:00:00.000Z');
});
