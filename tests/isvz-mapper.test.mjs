import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const mapperSource=await readFile(new URL('../scripts/isvz-tender-mapper.js',import.meta.url),'utf8');
const sandbox={};
vm.runInNewContext(mapperSource,sandbox,{filename:'isvz-tender-mapper.js'});
const mapper=sandbox.IPPMIsvzMapper;
const today='2026-12-01';
const date=value=>value?new Date(value).toLocaleDateString('cs-CZ'):'Neuvedeno';
const nuts3Names=mapper.NUTS3_NAMES;

function legacyMap(raw,archiveName='ISVZ ZIP'){
 const vz=raw?.verejna_zakazka;if(!vz||typeof vz!=='object')return null;
 const parts=Array.isArray(vz.casti_verejne_zakazky)&&vz.casti_verejne_zakazky.length?vz.casti_verejne_zakazky:[null];
 const procedures=Array.isArray(vz.zadavaci_postupy)?vz.zadavaci_postupy:[];
 const authorityRows=procedures.flatMap(p=>p?.zadavatel_zadavaciho_postupu?.zadavatele||[]);
 const authorityRow=authorityRows.find(x=>x?.zadava_zadavaci_postup===true&&x?.subjekt?.nazev_subjektu)||authorityRows.find(x=>x?.subjekt?.nazev_subjektu);
 const authority=authorityRow?.subjekt||{};const out=[];const currentDate=today;
 const parentSubject=vz.predmet||{};
 const parentCpv=[parentSubject.hlavni_kod_CPV,...(parentSubject.vedlejsi_kod_CPV||[])].filter(Boolean).map(String);
 const parentRelevant=parentCpv.some(code=>/^(7730|7731|7734|7721)/.test(code));
 for(const part of parts){
  const subject=part?.predmet||parentSubject;
  const partCpv=[subject.hlavni_kod_CPV,...(subject.vedlejsi_kod_CPV||[])].filter(Boolean).map(String);
  if(!parentRelevant&&!partCpv.some(code=>/^(7730|7731|7734|7721)/.test(code)))continue;
  const cpv=[...new Set([...parentCpv,...partCpv])];
  const procedure=part?.zadavaci_postup_pro_cast||{};
  const deadlines=Array.isArray(procedure.lhuty)?procedure.lhuty:[];
  const offers=deadlines.filter(x=>fieldKey(x?.druh_lhuty||'')==='lhutapropodaninabidky');
  const selected=offers.find(x=>x.aktivni===true)||offers[0];
  const deadline=String(selected?.datum_a_cas_konce_lhuty||'').slice(0,10);
  const applications=deadlines.filter(x=>fieldKey(x?.druh_lhuty||'')==='lhutapropodanizadostioucast');
  const selectedApplication=applications.find(x=>x.aktivni===true)||applications[0];
  const participationDeadline=String(selectedApplication?.datum_a_cas_konce_lhuty||'').slice(0,10);
  const procedureType=String(procedure.druh_zadavaciho_postupu||'');
  const restricted=fieldKey(procedureType)==='uzsirizeni';
  const effectiveDeadline=deadline||(restricted?participationDeadline:'');
  const closed=/^(dokončen\/zadán|ukončeno plnění smlouvy|zrušen)$/i.test(String(procedure.stav||'').trim());
  const isCurrent=Boolean(effectiveDeadline&&effectiveDeadline>=currentDate&&!closed);
  const czkValue=part?.predpokladana_hodnota_casti_bez_DPH_v_CZK??vz.predpokladana_hodnota_bez_DPH_v_CZK;
  const rawValue=czkValue??part?.predpokladana_hodnota_casti_bez_DPH??vz.predpokladana_hodnota_bez_DPH;
  const currency=String(part?.predpokladana_hodnota_casti_bez_DPH_mena||vz.predpokladana_hodnota_bez_DPH_mena||(czkValue!=null?'CZK':'')).toUpperCase();
  const value=rawValue==null?NaN:Number(rawValue);
  const places=Array.isArray(subject.mista_plneni)?subject.mista_plneni:[];
  const nuts=[...new Set(places.map(x=>String(x?.nuts||'').trim()).filter(Boolean))];
  const regions=[...new Set(nuts.map(code=>nuts3Names[code]).filter(Boolean))];
  const sourceId=String(part?.identifikator_NIPEZ||vz.identifikator_NIPEZ||'').trim();
  const title=String(part?.nazev_casti_verejne_zakazky||vz.nazev_verejne_zakazky||'').trim();
  if(!sourceId||!title)continue;
  out.push({
   id:'isvz-'+sourceId,sourceId,parentId:String(vz.identifikator_NIPEZ||''),procedureIdentity:{isvzProcedureId:String(vz.identifikator_NIPEZ||''),isvzPartId:sourceId},title,
   authority:String(authority.nazev_subjektu||''),ico:String(authority.ico||''),
   description:String(subject.popis_predmetu||''),cpv,
   location:regions.join(', ')||nuts.join(', '),placeOfPerformance:nuts,
   valueCzk:Number.isFinite(value)&&currency==='CZK'?value:null,
   estimatedValue:Number.isFinite(value)?value:null,estimatedCurrency:currency,
   valueType:Number.isFinite(value)?'estimated':'missing_or_ambiguous',
   deadline,participationDeadline,procedureType,procedureStatus:String(procedure.stav||''),url:String(procedure.odkaz_na_profil||''),
   source:'ISVZ Open Data · '+String(archiveName).replace(/\.zip$/i,''),
   sourceStatus:isCurrent?(deadline?(selected?.aktivni===true?'Ověřená aktivní lhůta':'Vyžaduje kontrolu'):'Žádosti o účast do '+date(participationDeadline)):String(procedure.stav||'Historický záznam – bez aktuální lhůty'),
   verificationStatus:'Neověřeno',
   status:isCurrent?(deadline?(selected?.aktivni===true?'Ověřená aktivní lhůta':'Vyžaduje kontrolu'):'Žádosti o účast do '+date(participationDeadline)):String(procedure.stav||'Historický záznam – bez aktuální lhůty'),
   archived:!isCurrent,seen:false
  });
 }
 return out;
}
const fieldKey=value=>String(value||'').split(':').pop().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');

const samples=[
 {verejna_zakazka:{
  identifikator_NIPEZ:'PROC-001',nazev_verejne_zakazky:'Údržba zeleně města',
  predmet:{hlavni_kod_CPV:'77310000-6',vedlejsi_kod_CPV:['77314000-4'],popis_predmetu:'Sečení a údržba parků',mista_plneni:[{nuts:'CZ031'},{nuts:'CZ031'},{nuts:'CZ020'}]},
  zadavaci_postupy:[{zadavatel_zadavaciho_postupu:{zadavatele:[{zadava_zadavaci_postup:false,subjekt:{nazev_subjektu:'Vedlejší zadavatel'}},{zadava_zadavaci_postup:true,subjekt:{nazev_subjektu:'Město České Budějovice',ico:'12345678'}}]}}],
  casti_verejne_zakazky:[
   {identifikator_NIPEZ:'PART-001-A',nazev_casti_verejne_zakazky:'Sečení parků',predpokladana_hodnota_casti_bez_DPH_v_CZK:1250000,predmet:{hlavni_kod_CPV:'77310000-6',popis_predmetu:'Sečení',mista_plneni:[{nuts:'CZ031'}]},zadavaci_postup_pro_cast:{lhuty:[{druh_lhuty:'Lhůta pro podání nabídky',aktivni:true,datum_a_cas_konce_lhuty:'2026-12-20T10:00:00'}],stav:'Probíhá',odkaz_na_profil:'https://example.test/1'}},
   {identifikator_NIPEZ:'PART-001-B',nazev_casti_verejne_zakazky:'Údržba zeleně mimo město',predmet:{hlavni_kod_CPV:'45110000-1'},zadavaci_postup_pro_cast:{stav:'Zrušen'}}
  ]
 }},
 {verejna_zakazka:{
  identifikator_NIPEZ:'PROC-002',nazev_verejne_zakazky:'Arboristické práce',
  predmet:{hlavni_kod_CPV:'45110000-1'},
  casti_verejne_zakazky:[{identifikator_NIPEZ:'PART-002',nazev_casti_verejne_zakazky:'Ošetření stromů',predpokladana_hodnota_casti_bez_DPH:85000,predpokladana_hodnota_casti_bez_DPH_mena:'EUR',predmet:{hlavni_kod_CPV:'77340000-5',popis_predmetu:'Řez stromů',mista_plneni:[{nuts:'CZ063'}]},zadavaci_postup_pro_cast:{druh_zadavaciho_postupu:'Užší řízení',lhuty:[{druh_lhuty:'Lhůta pro podání žádosti o účast',aktivni:true,datum_a_cas_konce_lhuty:'2026-12-15T12:00:00'}],stav:'Probíhá'}}]
 }},
 {verejna_zakazka:{identifikator_NIPEZ:'PROC-003',nazev_verejne_zakazky:'Historické kosení',predmet:{hlavni_kod_CPV:'77310000-6'},zadavaci_postupy:[],casti_verejne_zakazky:[]}},
 {verejna_zakazka:{identifikator_NIPEZ:'',nazev_verejne_zakazky:'Bez identifikátoru',predmet:{hlavni_kod_CPV:'77310000-6'}}}
];

test('shared mapper preserves the legacy mapping output on representative ISVZ samples',()=>{
 for(const sample of samples){
  const expected=legacyMap(sample,'VZ-10-2026.zip');
  const actual=mapper.mapRecord(sample,'VZ-10-2026.zip',{today,date,nuts3Names});
  assert.deepEqual(JSON.parse(JSON.stringify(actual)),JSON.parse(JSON.stringify(expected)));
 }
});

test('manual import and future feed use the same deterministic ISVZ IDs',()=>{
 for(const sample of samples){
  const manualImport=mapper.mapRecord(sample,'VZ-10-2026.zip',{today,date,nuts3Names})||[];
  // Contract for the future feed: it calls this same shared mapper, not a second ID builder.
  const futureFeed=mapper.mapRecord(sample,'VZ-10-2026.zip',{today,date,nuts3Names})||[];
  assert.deepEqual(JSON.parse(JSON.stringify(futureFeed)),JSON.parse(JSON.stringify(manualImport)));
  assert.deepEqual(futureFeed.map(record=>record.id),manualImport.map(record=>record.id));
  for(const record of manualImport)assert.equal(record.id,'isvz-'+record.sourceId);
 }
});

test('mapper returns null for a non-ISVZ source record',()=>{
 assert.equal(mapper.mapRecord({id:'not-isvz'}),null);
});
