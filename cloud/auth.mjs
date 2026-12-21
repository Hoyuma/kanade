import {checksum,hex} from '../app/asset.mjs';
const issuer='https://securetoken.google.com/';
const jwks='https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const encode=s=>new TextEncoder().encode(s);
const bytes=s=>Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
const decode=s=>JSON.parse(new TextDecoder().decode(bytes(s)));
let cache,until=0;
async function keys(){
 if(Date.now()>=until){
   const res=await fetch(jwks,{redirect:'manual'});
   if(!res.ok)throw Error();
   cache=(await res.json()).keys;
   until=Date.now()+1000*Number(/max-age=(\d+)/i.exec(res.headers.get('cache-control'))?.[1]||0);
 }
 return cache;
}
export async function identity(request,env,getKeys=keys){
 const match=/^Bearer ([\w-]+)\.([\w-]+)\.([\w-]+)$/.exec(request.headers.get('authorization'));
 const secret=request.headers.get('x-device');
 const project=env.FIREBASE_PROJECT_ID;
 if(!project||!env.OWNER_UID||!match||match[0].length>8192||!checksum(secret))throw Error();
 const [,head,body,signature]=match,h=decode(head),claims=decode(body),now=Math.floor(Date.now()/1000);
 if(h.alg!=='RS256'||!h.kid||claims.aud!==project||claims.iss!==issuer+project||
    claims.sub!==env.OWNER_UID||claims.sub.length>128||claims.firebase?.sign_in_provider==='anonymous'||
    ![claims.iat,claims.exp,claims.auth_time].every(Number.isSafeInteger)||
    claims.exp<=now||claims.iat>now||claims.auth_time>now||claims.auth_time>claims.iat||
    claims.exp-claims.iat>3600)throw Error();
 const jwk=(await getKeys()).find(k=>k.kid===h.kid&&k.kty==='RSA');
 const algo={name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'};
 const key=await crypto.subtle.importKey('jwk',jwk,algo,false,['verify']);
 if(!await crypto.subtle.verify(algo,key,bytes(signature),encode(head+'.'+body)))throw Error();
 const id=hex(await crypto.subtle.digest('SHA-256',encode(secret)));
 const role=JSON.parse(env.DEVICES)[id];
 if(!['pc','mobile'].includes(role))throw Error();
 return {id,role,owner:project+'/'+claims.sub};
}
