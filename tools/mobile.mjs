// Build a separate self-hosted, static client under mobile/. No loopback API.
import {mkdirSync,cpSync,writeFileSync,readFileSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import './build.mjs';
const dir='mobile/';
mkdirSync(dir,{recursive:true});
const app=readdirSync('app').filter(s=>/\.(css|mjs|html|txt)$/.test(s));
app.push('catalog.mjs');
const assets=[...app,'pdf.min.mjs','pdf.worker.min.mjs','PDFJS-LICENSE.txt','standard_fonts','cmaps'];
for(const file of assets)cpSync('dist/'+file,dir+file,{recursive:true});
writeFileSync(dir+'icon.svg','<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect fill="#164e46" width="100" height="100" rx="22"/><text text-anchor="middle" x="50" y="75" font-size="72" fill="#fff9de">奏</text></svg>');
writeFileSync(dir+'app.webmanifest',JSON.stringify({name:'奏 - kanade -',short_name:'奏',lang:'ja',display:'standalone',scope:'./',start_url:'./',theme_color:'#164e46',background_color:'#f1f4f1',icons:[{src:'icon.svg',sizes:'any',type:'image/svg+xml'}]}));
writeFileSync(dir+'index.html',readFileSync('app/index.html','utf8').replace('</head>','<link rel="manifest" href="./app.webmanifest"><script type="module" src="./offline.mjs"></script></head>'));
// Header-only protections the meta CSP cannot express. Workers Static Assets reads _headers and never serves it.
const csp=/http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(readFileSync('app/index.html','utf8'))[1];
writeFileSync(dir+'_headers',['/*',
 '  Content-Security-Policy: '+csp+"; frame-ancestors 'none'",
 '  X-Frame-Options: DENY',
 '  X-Content-Type-Options: nosniff',
 '  Referrer-Policy: no-referrer',
 '  Cross-Origin-Opener-Policy: same-origin',''].join('\n'));
writeFileSync(dir+'offline.mjs',`
const badge=document.createElement('small');
badge.id='offlineStatus';badge.hidden=true;
document.body.append(badge);
badge.textContent='オフライン準備中';
try {
 if(!isSecureContext)throw Error();
 const reg=await navigator.serviceWorker.register('./sw.js');
 await Promise.race([navigator.serviceWorker.ready,new Promise((_,fail)=>setTimeout(fail,60000))]);
 badge.textContent=reg.waiting?'更新待ち。一度すべての奏を閉じてください':'オフライン用アプリを保存済み';
}catch{badge.textContent='オフライン未準備。HTTPS 接続と容量を確認してください'}
`);
const paths=[...app,'offline.mjs','pdf.min.mjs','pdf.worker.min.mjs','icon.svg','app.webmanifest',
 ...['standard_fonts','cmaps'].flatMap(dir=>readdirSync('dist/'+dir).filter(f=>/\.(bcmap|ttf|pfb)$/.test(f)).map(f=>dir+'/'+f))];
const hash=createHash('sha256');for(const p of paths)hash.update(p).update(readFileSync(dir+p));
writeFileSync(dir+'sw.js',`
const prefix='kanade-shell-'+self.registration.scope+'-';
const cacheName=prefix+'${hash.digest('hex').slice(0,16)}';
const urls=new Set(${JSON.stringify(paths)}.map(p=>new URL(p,self.registration.scope).href));
self.addEventListener('install',e=>e.waitUntil(caches.open(cacheName).then(c=>c.addAll([...urls]))));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 for(const name of await caches.keys())if(name.startsWith(prefix)&&name!==cacheName)await caches.delete(name);
 await self.clients.claim();
})()));
self.addEventListener('fetch',e=>{
 if(e.request.method!=='GET')return;
 const url=e.request.url===self.registration.scope?new URL('index.html',self.registration.scope).href:e.request.url;
 if(urls.has(url))e.respondWith(caches.open(cacheName).then(async c=>(await c.match(url))||fetch(url)))
});
`);
