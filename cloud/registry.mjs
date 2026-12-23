import {checksum} from '../app/asset.mjs';

const reply=(data,status=200)=>Response.json(data,{status,headers:{'cache-control':'no-store'}});
const deny=(status=403)=>reply({},status);
const uidOk=s=>typeof s==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(s);
const validRole=r=>r==='pc'||r==='mobile';

// Only the owner's existing Durable Object serves this private RPC. It is
// serialized after parsing. Guests keep their own data namespace and never
// inherit an owner's device grant from the environment.
export function registry(sql,env,{uid,id,action,data={}}){
 const owner=env.OWNER_UID;
 const bootstrap=JSON.parse(env.DEVICES);
 const q=(s,...a)=>sql.exec(s,...a);
 const one=(s,...a)=>q(s,...a).toArray()[0];
 q('CREATE TABLE IF NOT EXISTS members(uid TEXT PRIMARY KEY,enabled INTEGER NOT NULL)');
 q('CREATE TABLE IF NOT EXISTS devices(id TEXT PRIMARY KEY,uid TEXT NOT NULL,kind TEXT NOT NULL,approved INTEGER NOT NULL)');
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
 const allowed=member(uid),role=allowed?roleFor(uid,id):null,admin=!!role&&uid===owner;
 if(action==='authorize'){
   if(!role)return deny(allowed?403:401);
   if(!data.phones)return reply({role});
   // The phones of this user that may receive now: a sound waits for all of them.
   const phones=[...uid===owner?Object.keys(bootstrap).filter(key=>checksum(key)&&legacy(key)==='mobile'):[],
     ...q("SELECT id FROM devices WHERE uid=? AND kind='mobile' AND approved=1",uid).toArray().map(r=>r.id).filter(key=>!legacy(key))].filter(key=>!revoked(key));
   return reply({role,phones});
 }
 if(action==='who')return reply({uid,id,allowed,role,admin,pending:allowed&&get(id)?.uid===uid&&!role});
 if(!allowed||!data||typeof data!=='object')return deny();
 if(action==='apply'){
   if(legacy(id)||role||!validRole(data.kind)||!uidOk(uid))return deny(409);
   const before=get(id);
   if(before&&before.uid!==uid)return deny(409);
   if(!before&&one('SELECT count(*) AS n FROM devices WHERE uid=? AND approved=0',uid).n>=10)return deny(429);
   q('INSERT OR IGNORE INTO devices VALUES(?,?,?,0)',id,uid,data.kind);
   return reply({pending:true});
 }
 if(!role)return deny();
 if(action==='devices'){
   const rows=admin?q('SELECT * FROM devices').toArray():q('SELECT * FROM devices WHERE uid=?',uid).toArray();
   if(admin)for(const [key,kind] of Object.entries(bootstrap)){
     if(checksum(key)&&validRole(kind))rows.push({id:key,uid:owner,kind,approved:1});
   }
   return reply({users:admin?q('SELECT uid,enabled FROM members ORDER BY uid').toArray():[],
     rows:rows.filter(r=>!revoked(r.id)&&(!legacy(r.id)||r.uid===owner)).map(r=>({...r,bootstrap:!!legacy(r.id)}))});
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
