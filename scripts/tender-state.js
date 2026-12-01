/* Tender-domain state merge. Kept independent from the UI and storage layer. */
(function attachTenderState(root){
 'use strict';
 function mergeImportedTender(old,incoming){
  const merged={...old,...incoming};
  merged.seen=Boolean(old.seen);
  const manualArchive=Boolean(old.archived)&&old.archiveReason!=='deadline_expired';
  if(manualArchive){
   merged.archived=true;
   merged.archiveReason='manual';
   merged.archivedAt=old.archivedAt||'';
  }else{
   merged.archived=Boolean(incoming.archived);
   merged.archiveReason=incoming.archiveReason||'';
   merged.archivedAt=incoming.archivedAt||'';
  }
  merged.createdAt=old.createdAt||incoming.createdAt||new Date().toISOString();
  if(old.manualRestoredDeadline)merged.manualRestoredDeadline=old.manualRestoredDeadline;
  return merged;
 }
 root.IPPMTenderState=Object.freeze({mergeImportedTender});
})(window);
