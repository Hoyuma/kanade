// Build a separate self-hosted, static client under mobile/. No loopback API.
import {mkdirSync,cpSync,writeFileSync,readFileSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {output,html} from './build.mjs';
const dir='mobile/';
mkdirSync(dir,{recursive:true});
writeFileSync(dir+'version.json',JSON.stringify({version:JSON.parse(readFileSync('package.json')).version}));
// Opt-in synthetic display study at /p14/. Keep it outside the offline app.
mkdirSync(dir+'p14',{recursive:true});
cpSync('docs/design/UX04.html',dir+'p14/index.html');
cpSync('docs/design/UX04.js',dir+'p14/UX04.js');
const app=readdirSync('app').filter(s=>/\.(css|mjs|html|txt|woff2)$/.test(s)&&!s.startsWith('quiet.'));
// Of the sound engine a phone gets only what the staves of a piece are drawn with.
for(const list=['compose-view.mjs'],seen=new Set();list.length;){
 const file=list.pop();if(seen.has(file))continue;seen.add(file);if(file.startsWith('engine-'))app.push(file);
 for(const [,next] of readFileSync(output+'/'+file,'utf8').matchAll(/from '\.\/(engine-[a-z-]+\.mjs)'/g))list.push(next);
}
app.push('catalog.mjs','jbig2_nowasm_fallback.js','openjpeg_nowasm_fallback.js',...['JBIG2','OPENJPEG'].flatMap(c=>['LICENSE_'+c+'.txt','LICENSE_PDFJS_'+c+'.txt']));
const icon=size=>`kanade-${size}.png`;
app.push(...[32,180,192,512].map(icon));
const assets=[...app,'pdf.min.mjs','pdf.worker.min.mjs','PDFJS-LICENSE.txt','standard_fonts','cmaps'];
for(const file of assets)cpSync(output+'/'+file,dir+file,{recursive:true});
const icons=[192,512].map(size=>({src:icon(size),sizes:`${size}x${size}`,type:'image/png'}));
writeFileSync(dir+'app.webmanifest',JSON.stringify({name:'奏 - kanade -',short_name:'奏',lang:'ja',display:'standalone',scope:'./',start_url:'./',theme_color:'#fbfaf7',background_color:'#fbfaf7',icons}));
writeFileSync(dir+'index.html',html.replace('</head>',`
<link rel="icon" type="image/png" sizes="32x32" href="./${icon(32)}">
<link rel="apple-touch-icon" sizes="180x180" href="./${icon(180)}">
<link rel="manifest" href="./app.webmanifest"><script type="module" src="./offline.mjs"></script></head>`));
// Header-only protections the meta CSP cannot express. Workers Static Assets reads _headers and never serves it.
const csp=/http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(readFileSync('app/index.html','utf8'))[1];
writeFileSync(dir+'_headers',['/*',
 '  Content-Security-Policy: '+csp+"; frame-ancestors 'none'",
 '  X-Frame-Options: DENY',
 '  X-Content-Type-Options: nosniff',
 '  Referrer-Policy: no-referrer',
 '  Cross-Origin-Opener-Policy: same-origin','  Cache-Control: no-cache',''].join('\n'));
writeFileSync(dir+'offline.mjs',`
import {startOffline} from './updates.mjs';
await startOffline();
`);
const paths=[...app,'offline.mjs','pdf.min.mjs','pdf.worker.min.mjs','app.webmanifest',
 ...['standard_fonts','cmaps'].flatMap(dir=>readdirSync(output+'/'+dir).filter(f=>/\.(bcmap|ttf|pfb)$/.test(f)).map(f=>dir+'/'+f))];
// Cloudflare redirects index.html to the directory. A cached redirected
// response cannot be used for a navigation with redirect mode "manual".
const entries=paths.map(p=>p==='index.html'?'./':p);
const hash=createHash('sha256').update(JSON.stringify(entries));
for(const p of paths)hash.update(p).update(readFileSync(dir+p));
writeFileSync(dir+'sw.js',`
const prefix='kanade-shell-'+self.registration.scope+'-';
const cacheName=prefix+'${hash.digest('hex').slice(0,16)}';
const indexURL=new URL('index.html',self.registration.scope).href;
const urls=new Set(${JSON.stringify(entries)}.map(p=>new URL(p,self.registration.scope).href));
self.addEventListener('install',e=>e.waitUntil((async()=>{
 // Never populate a new offline shell with modules from an older HTTP cache.
 await (await caches.open(cacheName)).addAll([...urls].map(url=>new Request(url,{cache:'reload'})));
 // Replace the broken redirect cache even if Safari has suspended an old tab.
 // All other upgrades still wait for open clients to close.
 for(const name of await caches.keys()){
   if(name.startsWith(prefix)&&name!==cacheName&&
      (await caches.match(indexURL,{cacheName:name}))?.redirected){
     await self.skipWaiting();
     break;
   }
 }
})()));
self.addEventListener('message',e=>{
 if(e.data?.type!=='apply-update'||!e.ports[0]||!e.source?.id)return;
 e.waitUntil((async()=>{
   const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
   if(windows.some(w=>w.id!==e.source.id&&w.url.startsWith(self.registration.scope))){
     e.ports[0].postMessage('other-window');return;
   }
   await self.skipWaiting();
 })());
});
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 for(const name of await caches.keys())if(name.startsWith(prefix)&&name!==cacheName)await caches.delete(name);
 await self.clients.claim();
})()));
self.addEventListener('fetch',e=>{
 if(e.request.method!=='GET')return;
 const url=e.request.url===indexURL?self.registration.scope:e.request.url;
 if(urls.has(url))e.respondWith(caches.open(cacheName).then(async c=>(await c.match(url))||fetch(url)))
});
`);
