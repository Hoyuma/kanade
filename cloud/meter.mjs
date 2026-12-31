// What the cloud reads and writes, by the kind of request, and a number for each
// kind of thing that grows when it changes. A device asks for the numbers alone and
// leaves the rest in peace while they stand still.
const headers={'cache-control':'no-store','x-content-type-options':'nosniff'};
/** Which table belongs to which kind. Signs of life (receiver, tag_host, device_info) are no news. */
const kinds={jobs:'jobs',job_shared:'jobs',sound_notes:'sound',sounds:'sound',sound_got:'sound',piece_heads:'piece',piece_waits:'piece',piece_files:'piece',piece_wants:'piece',piece_offers:'piece',
 tag_facts:'tags',ink_facts:'ink',about_rows:'about',about_seen:'about',tag_asks:'asks',tag_decides:'asks',uploads:'scores',edits:'scores',erased:'scores'};
export const topics=[...new Set(Object.values(kinds))];
const target=/^\s*(?:INSERT(?:\s+OR\s+\w+)?\s+INTO|UPDATE|DELETE\s+FROM)\s+(\w+)/i;
/** The same sql, counting. take() closes one request: {reads,writes,changed}. */
export function metered(sql){
 let open=[];
 return {
   exec(query,...args){const cursor=sql.exec(query,...args),table=target.exec(query)?.[1];open.push([cursor,kinds[table]]);return cursor},
   get databaseSize(){return sql.databaseSize},
   take(){let reads=0,writes=0;const changed=new Set();for(const [c,kind] of open){reads+=c.rowsRead??0;writes+=c.rowsWritten??0;if(kind&&(c.rowsWritten??0)>0)changed.add(kind)}open=[];return {reads,writes,changed}}
 };
}
export const day=ms=>new Date(ms).toISOString().slice(0,10);
export function setupMeter(sql){
 sql.exec('CREATE TABLE IF NOT EXISTS news (topic TEXT PRIMARY KEY, seq INTEGER NOT NULL)');
 sql.exec('CREATE TABLE IF NOT EXISTS receiver (slot INTEGER PRIMARY KEY, seen INTEGER NOT NULL)');
 sql.exec('CREATE TABLE IF NOT EXISTS usage (day TEXT, op TEXT, calls INTEGER NOT NULL, reads INTEGER NOT NULL, writes INTEGER NOT NULL, PRIMARY KEY(day,op))');
}
/** Sums are kept in memory and written now and then: writing each one down would cost
 *  more than it tells. What is lost when the object sleeps in between makes it a little less. */
export function counter(sql,{now=Date.now,every=20,within=120000}={}){
 let sums=new Map(),calls=0,since=0;
 function flush(){
   for(const [key,s] of sums){const [d,op]=key.split('|');sql.exec('INSERT INTO usage VALUES (?,?,?,?,?) ON CONFLICT(day,op) DO UPDATE SET calls=calls+excluded.calls,reads=reads+excluded.reads,writes=writes+excluded.writes',d,op,s[0],s[1],s[2])}
   sql.exec('DELETE FROM usage WHERE day<?',day(now()-35*86400000));sums=new Map();calls=0;
 }
 return {
   note(op,{reads,writes}){if(!calls)since=now();const key=day(now())+'|'+op,s=sums.get(key)??[0,0,0];s[0]++;s[1]+=reads;s[2]+=writes;sums.set(key,s);if(++calls>=every||now()-since>within)flush()},
   flush,
   rows(){flush();return sql.exec('SELECT * FROM usage ORDER BY day DESC,reads DESC LIMIT 600').toArray()}
 };
}
export function bump(sql,changed){for(const t of changed)sql.exec('INSERT INTO news VALUES (?,1) ON CONFLICT(topic) DO UPDATE SET seq=seq+1',t)}
/** {topic: number}. The host says with it that it is there, at most once a minute. */
export function news(lib,{pc,receiving,now=Date.now()}){
 if(pc&&receiving&&now-(lib.lifeAt??0)>55000){
   lib.lifeAt=now;
   lib.sql.exec('INSERT OR REPLACE INTO receiver VALUES (1,?)',now);lib.sql.exec('INSERT OR REPLACE INTO tag_host VALUES (1,?)',now);
 }
 return Response.json({news:Object.fromEntries(lib.sql.exec('SELECT topic,seq FROM news').toArray().map(r=>[r.topic,r.seq])),life:lib.sql.exec('SELECT seen FROM receiver WHERE slot=1').toArray()[0]?.seen??null,now},{headers});
}
/** The free allowance of the day is used up. It begins anew at 0:00 UTC. */
export const spent=e=>/exceeded.{0,80}(allowed|free|limit|quota)|too many (rows|requests)/i.test(String(e?.message??e));
export const nextDay=(now=Date.now())=>(Math.floor(now/86400000)+1)*86400000;
