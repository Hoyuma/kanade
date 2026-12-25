import {checksum} from '../app/asset.mjs';

const reply=(data,status=200)=>Response.json(data,{status,headers:{'cache-control':'no-store'}});
const deny=(status=403)=>reply({},status);
const uidOk=s=>typeof s==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(s);
// 'pc' keeps the originals and runs Yui. 'travel' is another computer that holds
// copies: for scores it may do what a phone may, and nothing that only the
// keeper of the originals can vouch for.
const validRole=r=>r==='pc'||r==='mobile'||r==='travel';
const nameOk=s=>typeof s==='string'&&s.trim().length>0&&s.length<=40&&!/[\x00-\x1f]/.test(s);

// Only the owner's existing Durable Object serves this private RPC. It is
// serialized after parsing. Guests keep their own data namespace and never
// inherit an owner's device grant from the environment.
export function registry(sql,env,{uid,id,mark,action,data={}},now=Date.now()){
 const owner=env.OWNER_UID;
 const bootstrap=JSON.parse(env.DEVICES);
 const q=(s,...a)=>sql.exec(s,...a);
 const one=(s,...a)=>q(s,...a).toArray()[0];
 q('CREATE TABLE IF NOT EXISTS members(uid TEXT PRIMARY KEY,enabled INTEGER NOT NULL)');
 q('CREATE TABLE IF NOT EXISTS devices(id TEXT PRIMARY KEY,uid TEXT NOT NULL,kind TEXT NOT NULL,approved INTEGER NOT NULL)');
 // One computer, not one device, is the host: its browser and its window are two
 // devices. A computer is told apart by a mark that it keeps to itself.
 q('CREATE TABLE IF NOT EXISTS hosts(uid TEXT PRIMARY KEY,mark TEXT NOT NULL,name TEXT NOT NULL,since INTEGER NOT NULL)');
 q('CREATE TABLE IF NOT EXISTS device_info(id TEXT PRIMARY KEY,mark TEXT,name TEXT,seen INTEGER)');
 const member=user=>user===owner||one('SELECT enabled FROM members WHERE uid=?',user)?.enabled===1;
 const revoked=key=>one('SELECT 1 FROM revoked WHERE device=?',key);
 const legacy=key=>validRole(bootstrap[key])?bootstrap[key]:null;
 const get=key=>one('SELECT * FROM devices WHERE id=?',key);
 const roleFor=(user,key)=>{
   if(legacy(key))return user===owner?legacy(key):null;
   const r=get(key);
   return r?.uid===user&&r.approved?r.kind:null;
 };
 if(!checksum(id)||typeof uid!=='string'||!uid)return deny();
 if(revoked(id))return reply({code:'DEVICE_REVOKED'},403);
 const info=key=>one('SELECT * FROM device_info WHERE id=?',key)??{};
 const note=x=>{const o={...info(id),...x};q('INSERT OR REPLACE INTO device_info VALUES(?,?,?,?)',id,o.mark??null,o.name??null,o.seen??null)};
 if(!checksum(mark))mark=null;
 const host=(user=uid)=>one('SELECT * FROM hosts WHERE uid=?',user);
 // Every registered device of this user that claims to keep the originals.
 const keepers=(user=uid)=>[...user===owner?Object.keys(bootstrap).filter(k=>checksum(k)&&legacy(k)==='pc'):[],
   ...q("SELECT id FROM devices WHERE uid=? AND kind='pc' AND approved=1",user).toArray().map(r=>r.id).filter(k=>!legacy(k))].filter(k=>!revoked(k));
 const granted=member(uid)?roleFor(uid,id):null;
 if(granted&&(mark&&info(id).mark!==mark||now-(info(id).seen??0)>600000))note({...(mark?{mark}:{}),seen:now});
 // The host of before goes on without being asked, as long as there is no doubt
 // which computer it is. With an older app there is no mark and nothing changes.
 if(granted==='pc'&&mark&&!host()&&keepers().every(k=>info(k).mark===mark))q('INSERT INTO hosts VALUES(?,?,?,?)',uid,mark,info(id).name??'',now);
 const own=info(id).mark,elsewhere=granted==='pc'&&!!host()&&!!own&&own!==host().mark;
 // A computer lost on the road must not be able to shut out the others.
 const allowed=member(uid),role=elsewhere?'travel':granted,admin=!!role&&role!=='travel'&&uid===owner;
 const place=()=>{const h=host();return h?{name:h.name,since:h.since,here:!!mark&&h.mark===mark}:null};
 // Another computer may not become a second host, known or not yet known.
 const second=(m,user=uid)=>host(user)?m!==host(user).mark:!!m&&keepers(user).some(k=>info(k).mark&&info(k).mark!==m);
 if(action==='authorize'){
   if(!role)return deny(allowed?403:401);
   if(!data.phones)return reply({role});
   // The phones of this user that may receive now: a sound waits for all of them.
   const phones=[...uid===owner?Object.keys(bootstrap).filter(key=>checksum(key)&&legacy(key)==='mobile'):[],
     ...q("SELECT id FROM devices WHERE uid=? AND kind='mobile' AND approved=1",uid).toArray().map(r=>r.id).filter(key=>!legacy(key))].filter(key=>!revoked(key));
   // And the computers taken along, which wait for composed pieces. A PC that is
   // registered as 'pc' but is not the host counts as one of them.
   const h=host(),travels=[...q("SELECT id FROM devices WHERE uid=? AND kind='travel' AND approved=1",uid).toArray().map(r=>r.id),
     ...h?keepers().filter(k=>info(k).mark&&info(k).mark!==h.mark):[]].filter(k=>!revoked(k));
   return reply({role,phones,travels});
 }
 if(action==='who')return reply({uid,id,allowed,role,admin,pending:allowed&&get(id)?.uid===uid&&!role,...(allowed?{name:info(id).name??'',kind:get(id)?.kind??role,host:place()}:{})});
 if(!allowed||!data||typeof data!=='object')return deny();
 if(action==='apply'){
   if(legacy(id)||role||!validRole(data.kind)||!uidOk(uid))return deny(409);
   if(data.name!=null&&!nameOk(data.name))return deny(400);
   if(data.kind==='pc'&&second(mark))return reply({code:'HOST_EXISTS',host:place()},409);
   const before=get(id);
   if(before&&before.uid!==uid)return deny(409);
   if(!before&&one('SELECT count(*) AS n FROM devices WHERE uid=? AND approved=0',uid).n>=10)return deny(429);
   // Someone who chose the wrong role may ask again before the answer.
   q('INSERT INTO devices VALUES(?,?,?,0) ON CONFLICT(id) DO UPDATE SET kind=excluded.kind',id,uid,data.kind);
   note({...(mark?{mark}:{}),...(data.name?{name:data.name.trim()}:{})});
   return reply({pending:true});
 }
 if(!role)return deny();
 if(action==='rename'){
   if(!nameOk(data.name))return deny(400);
   note({name:data.name.trim()});
   if(mark&&host()?.mark===mark)q('UPDATE hosts SET name=? WHERE uid=?',data.name.trim(),uid);
   return reply({name:data.name.trim()});
 }
 if(action==='host'){
   // Chosen by hand when several computers were registered before there was a choice.
   if(granted!=='pc'||!mark||data.name!=null&&!nameOk(data.name))return deny(409);
   if(host()&&host().mark!==mark)return reply({code:'HOST_EXISTS',host:place()},409);
   if(data.name)note({name:data.name.trim()});
   q('INSERT OR REPLACE INTO hosts VALUES(?,?,?,?)',uid,mark,info(id).name??'',host()?.since??now);
   return reply({host:place()});
 }
 if(action==='devices'){
   const rows=admin?q('SELECT * FROM devices').toArray():q('SELECT * FROM devices WHERE uid=?',uid).toArray();
   if(uid===owner)for(const [key,kind] of Object.entries(bootstrap)){
     if(checksum(key)&&validRole(kind))rows.push({id:key,uid:owner,kind,approved:1});
   }
   return reply({users:admin?q('SELECT uid,enabled FROM members ORDER BY uid').toArray():[],
     rows:rows.filter(r=>!revoked(r.id)&&(!legacy(r.id)||r.uid===owner)).map(r=>{const {mark:m,name,seen}=info(r.id),h=one('SELECT mark FROM hosts WHERE uid=?',r.uid);
       return {...r,bootstrap:!!legacy(r.id),name:name??'',seen:seen??null,host:r.kind==='pc'&&!!h&&m===h.mark}})});
 }
 if(!admin||!uidOk(data.uid))return deny();
 if(action==='adduser'){
   if(data.uid===owner||one('SELECT uid FROM members WHERE uid=?',data.uid))return deny(409);
   q('INSERT INTO members VALUES(?,1)',data.uid);
   return reply({added:true});
 }
 if(action==='setuser'){
   if(data.uid===owner||typeof data.enabled!=='boolean'||!one('SELECT 1 FROM members WHERE uid=?',data.uid))return deny(400);
   q('UPDATE members SET enabled=? WHERE uid=?',+data.enabled,data.uid);
   return reply({enabled:data.enabled});
 }
 if(!checksum(data.id)||data.id===id||revoked(data.id))return deny(409);
 const row=get(data.id);
 if(action==='approve'){
   if(!row||legacy(data.id)||row.approved||row.uid!==data.uid||row.kind!==data.kind||!member(row.uid))return deny(409);
   if(row.kind==='pc'&&second(info(row.id).mark,row.uid))return reply({code:'HOST_EXISTS',host:place()},409);
   q('UPDATE devices SET approved=1 WHERE id=?',data.id);
   return reply({approved:true});
 }
 if(action==='remove'){
   if(legacy(data.id)?data.uid!==owner:row?.uid!==data.uid)return deny(409);
   q('INSERT OR IGNORE INTO revoked VALUES(?)',data.id);
   q('DELETE FROM devices WHERE id=?',data.id);
   return reply({revoked:true});
 }
 return deny(404);
}
