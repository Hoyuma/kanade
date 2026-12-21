import {checksum,hex} from '../app/asset.mjs';
const issuer='https://securetoken.google.com/';
const jwks='https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const encode=s=>new TextEncoder().encode(s);
const bytes=s=>Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
const decode=s=>JSON.parse(new TextDecoder().decode(bytes(s)));
const unavailable=()=>Object.assign(Error(),{status:503});
const forbidden=()=>Object.assign(Error(),{status:403});
let cache,until=0;
async function keys(){
 if(Date.now()>=until){
   const res=await fetch(jwks,{redirect:'manual'});
   if(!res.ok)throw Error();
   const keys=(await res.json()).keys;
   if(!Array.isArray(keys)||!keys.length)throw unavailable();
   cache=keys;
   until=Date.now()+1000*Number(/max-age=(\d+)/i.exec(res.headers.get('cache-control'))?.[1]||0);
 }
 return cache;
}
export async function identity(request,env,getKeys=keys){
 const match=/^Bearer ([\w-]+)\.([\w-]+)\.([\w-]+)$/.exec(request.headers.get('authorization'));
 const secret=request.headers.get('x-device');
 const project=env.FIREBASE_PROJECT_ID;
 if(!project||!env.OWNER_UID)throw unavailable();
 if(!match||match[0].length>8192)throw Error();
 if(!checksum(secret))throw forbidden();
 const [,head,body,signature]=match,h=decode(head),claims=decode(body),now=Math.floor(Date.now()/1000);
 if(h.alg!=='RS256'||!h.kid||claims.aud!==project||claims.iss!==issuer+project||
    claims.sub!==env.OWNER_UID||claims.sub.length>128||claims.firebase?.sign_in_provider==='anonymous'||
    ![claims.iat,claims.exp,claims.auth_time].every(Number.isSafeInteger)||
    claims.exp<=now||claims.auth_time>claims.iat||
    claims.exp-claims.iat>3600)throw Error();
 let jwk,key;
 const algo={name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'};
 try{
   jwk=(await getKeys()).find(k=>k.kid===h.kid&&k.kty==='RSA');
   if(jwk)key=await crypto.subtle.importKey('jwk',jwk,algo,false,['verify']);
 }catch{throw unavailable()}
 if(!key)throw Error();
 if(!await crypto.subtle.verify(algo,key,bytes(signature),encode(head+'.'+body)))throw Error();
 if(claims.iat>now)throw unavailable();
 const id=hex(await crypto.subtle.digest('SHA-256',encode(secret)));
 let role;
 try{role=JSON.parse(env.DEVICES)[id]}catch{throw unavailable()}
 if(!['pc','mobile'].includes(role))throw forbidden();
 return {id,role,owner:project+'/'+claims.sub};
}
