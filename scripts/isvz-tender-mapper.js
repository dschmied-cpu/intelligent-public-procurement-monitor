/* Shared ISVZ Open Data -> IPPM tender mapper.
 * Classic-script UMD: browser, Web Worker and Node (ESM side-effect import).
 */
(function attachIsvzTenderMapper(root){
 'use strict';
 const NUTS3_NAMES=Object.freeze({
  'CZ010':'Hlavní město Praha','CZ020':'Středočeský kraj','CZ031':'Jihočeský kraj',
  'CZ032':'Plzeňský kraj','CZ041':'Karlovarský kraj','CZ042':'Ústecký kraj',
  'CZ051':'Liberecký kraj','CZ052':'Královéhradecký kraj','CZ053':'Pardubický kraj',
  'CZ063':'Kraj Vysočina','CZ064':'Jihomoravský kraj','CZ071':'Olomoucký kraj',
  'CZ072':'Zlínský kraj','CZ080':'Moravskoslezský kraj'
 });
 const fieldKey=value=>String(value||'').split(':').pop().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
 const defaultDate=value=>value?new Date(value).toLocaleDateString('cs-CZ'):'Neuvedeno';
 function mapRecord(raw,archiveName='ISVZ ZIP',options={}){
  const vz=raw?.verejna_zakazka;
  if(!vz||typeof vz!=='object')return null;
  const parts=Array.isArray(vz.casti_verejne_zakazky)&&vz.casti_verejne_zakazky.length?vz.casti_verejne_zakazky:[null];
  const procedures=Array.isArray(vz.zadavaci_postupy)?vz.zadavaci_postupy:[];
  const authorityRows=procedures.flatMap(p=>p?.zadavatel_zadavaciho_postupu?.zadavatele||[]);
  const authorityRow=authorityRows.find(x=>x?.zadava_zadavaci_postup===true&&x?.subjekt?.nazev_subjektu)||authorityRows.find(x=>x?.subjekt?.nazev_subjektu);
  const authority=authorityRow?.subjekt||{};
  const out=[];
  const today=String(options.today||new Date().toISOString().slice(0,10));
  const formatDate=typeof options.date==='function'?options.date:defaultDate;
  const nutsNames=options.nuts3Names||NUTS3_NAMES;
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
   const current=Boolean(effectiveDeadline&&effectiveDeadline>=today&&!closed);
   const czkValue=part?.predpokladana_hodnota_casti_bez_DPH_v_CZK??vz.predpokladana_hodnota_bez_DPH_v_CZK;
   const rawValue=czkValue??part?.predpokladana_hodnota_casti_bez_DPH??vz.predpokladana_hodnota_bez_DPH;
   const currency=String(part?.predpokladana_hodnota_casti_bez_DPH_mena||vz.predpokladana_hodnota_bez_DPH_mena||(czkValue!=null?'CZK':'')).toUpperCase();
   const value=rawValue==null?NaN:Number(rawValue);
   const places=Array.isArray(subject.mista_plneni)?subject.mista_plneni:[];
   const nuts=[...new Set(places.map(x=>String(x?.nuts||'').trim()).filter(Boolean))];
   const regions=[...new Set(nuts.map(code=>nutsNames[code]).filter(Boolean))];
   const sourceId=String(part?.identifikator_NIPEZ||vz.identifikator_NIPEZ||'').trim();
   const title=String(part?.nazev_casti_verejne_zakazky||vz.nazev_verejne_zakazky||'').trim();
   if(!sourceId||!title)continue;
   out.push({
    id:'isvz-'+sourceId,sourceId,parentId:String(vz.identifikator_NIPEZ||''),
    procedureIdentity:{isvzProcedureId:String(vz.identifikator_NIPEZ||''),isvzPartId:sourceId},title,
    authority:String(authority.nazev_subjektu||''),ico:String(authority.ico||''),
    description:String(subject.popis_predmetu||''),cpv,
    location:regions.join(', ')||nuts.join(', '),placeOfPerformance:nuts,
    valueCzk:Number.isFinite(value)&&currency==='CZK'?value:null,
    estimatedValue:Number.isFinite(value)?value:null,estimatedCurrency:currency,
    valueType:Number.isFinite(value)?'estimated':'missing_or_ambiguous',
    deadline,participationDeadline,procedureType,procedureStatus:String(procedure.stav||''),url:String(procedure.odkaz_na_profil||''),
    source:'ISVZ Open Data · '+String(archiveName).replace(/\.zip$/i,''),
    sourceStatus:current?(deadline?(selected?.aktivni===true?'Ověřená aktivní lhůta':'Vyžaduje kontrolu'):'Žádosti o účast do '+formatDate(participationDeadline)):String(procedure.stav||'Historický záznam – bez aktuální lhůty'),
    verificationStatus:'Neověřeno',
    status:current?(deadline?(selected?.aktivni===true?'Ověřená aktivní lhůta':'Vyžaduje kontrolu'):'Žádosti o účast do '+formatDate(participationDeadline)):String(procedure.stav||'Historický záznam – bez aktuální lhůty'),
    archived:!current,seen:false
   });
  }
  return out;
 }
 root.IPPMIsvzMapper=Object.freeze({mapRecord,NUTS3_NAMES});
})(typeof globalThis!=='undefined'?globalThis:this);
