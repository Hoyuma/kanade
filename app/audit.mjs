// What a reading left open. The record is kept on one measure and moves with it.
export function reviewAudit(c){
 return c.measures.find(m=>m.recognition)?.recognition?.audit??c.measures.find(m=>m.detachedAudit)?.detachedAudit;
}
export function outstanding(c,m){
 const audit=reviewAudit(c);
 if(!audit||audit.seen.includes(m.id))return [];
 return audit.groups.filter(g=>g.ids.includes(m.id)).map(g=>g.reason);
}
