// Tombstones contain no filenames, scores or device credentials. Never reuse a
// deleted song ID. Restoration explicitly creates a new song and new versions.
export function setupRemoval(sql){
 sql.exec('CREATE TABLE IF NOT EXISTS erased (song TEXT PRIMARY KEY, stamp TEXT NOT NULL)');
 sql.exec('CREATE TABLE IF NOT EXISTS purge (object TEXT PRIMARY KEY, song TEXT NOT NULL)');
}
export async function drain(lib,song){
 const {sql,bucket}=lib;
 while(true){
   const keys=[...sql.exec('SELECT object FROM purge WHERE song=? LIMIT 200',song)].map(r=>r.object);
   if(!keys.length)return;
   await bucket.delete(keys);
   lib.storage.transactionSync(()=>{
     for(const key of keys)sql.exec('DELETE FROM purge WHERE object=? AND song=?',key,song);
   });
 }
}
export function inventory(lib,song){
 const {sql}=lib;
 const versions=[...sql.exec('SELECT version FROM uploads WHERE song=? ORDER BY version',song)].map(r=>r.version);
 const heads=[...sql.exec('SELECT id FROM edits WHERE song=? AND head=1 ORDER BY id',song)].map(r=>r.id);
 return {versions,heads};
}
export async function erase(lib,song,expected){
 const {sql,prefix}=lib;
 const prior=lib.one('SELECT stamp FROM erased WHERE song=?',song);
 if(!prior){
   const current=inventory(lib,song);
   if(!current.versions.length||JSON.stringify(current)!==JSON.stringify(expected))return null;
   const has=name=>lib.one("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?",name);
   const hasJobs=has('jobs');
   lib.storage.transactionSync(()=>{
     const queue=path=>sql.exec('INSERT OR IGNORE INTO purge VALUES (?,?)',prefix+path,song);
     for(const {version,metadata} of sql.exec('SELECT version,metadata FROM uploads WHERE song=?',song).toArray()){
       const m=JSON.parse(metadata);
       m.chunks.forEach((hash,i)=>queue(version+'/'+i+'-'+hash));
       if(hasJobs){
         for(const {digest} of sql.exec('SELECT digest FROM jobs WHERE version=? AND digest IS NOT NULL',version).toArray())
           queue('jobs/'+digest);
         if(has('job_drafts'))
           sql.exec('DELETE FROM job_drafts WHERE job IN (SELECT id FROM jobs WHERE version=?)',version);
         if(has('job_times'))sql.exec('DELETE FROM job_times WHERE id IN (SELECT id FROM jobs WHERE version=?)',version);
         sql.exec('DELETE FROM jobs WHERE version=?',version);
         if(has('job_shared')){
           for(const {digest} of sql.exec('SELECT digest FROM job_shared WHERE version=? AND digest IS NOT NULL',version).toArray())
             queue('jobs/'+digest);
           sql.exec('DELETE FROM job_shared WHERE version=?',version);
         }
       }
       sql.exec('DELETE FROM parts WHERE version=?',version);
     }
     for(const {id,checksum} of sql.exec('SELECT id,checksum FROM edits WHERE song=?',song).toArray())
       queue('edits/'+id+'/'+checksum);
     sql.exec('DELETE FROM edits WHERE song=?',song);
     sql.exec('DELETE FROM uploads WHERE song=?',song);
     if(has('tag_facts'))sql.exec('DELETE FROM tag_facts WHERE substr(key,1,?)=?',song.length+3,'s/'+song+'/');
     sql.exec('INSERT INTO erased VALUES (?,?)',song,crypto.randomUUID());
   });
 }
 await drain(lib,song);
 return lib.one('SELECT song,stamp FROM erased WHERE song=?',song);
}
