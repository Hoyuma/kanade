import {configure} from './desktop-settings.mjs';
import {localApi} from './vault.mjs';
import {useOrigin} from './role.mjs';
import {tidy} from './updates.mjs';
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

// Use the separately managed sibling installation for explicit Yui requests.
const python=fileURLToPath(new URL('../../qwen-local-harness/.venv/'+
  (process.platform==='win32'?'Scripts/python.exe':'bin/python'),import.meta.url));
if(!process.env.KANADE_PACKAGED&&!process.env.KANADE_PYTHON&&existsSync(python))process.env.KANADE_PYTHON=python;
configure();
useOrigin();
const types={js:'text/javascript',html:'text/html',mjs:'text/javascript',css:'text/css',txt:'text/plain',woff2:'font/woff2',ttf:'font/ttf',pfb:'application/octet-stream',bcmap:'application/octet-stream'};
// The page sets its CSP by meta. Framing and referrers can only be limited by header.
const guard={'content-security-policy':"frame-ancestors 'none'",'x-frame-options':'DENY','x-content-type-options':'nosniff','referrer-policy':'no-referrer'};
const port=Number(process.env.KANADE_TEST_PORT||(process.env.KANADE_DESKTOP==='1'?5179:5178));
if(process.env.KANADE_TEST_PORT&&(!process.env.KANADE_VAULT||!process.env.KANADE_DIST))throw Error('Use isolated test storage');
const host='127.0.0.1:'+port;
// The desktop launcher holds the write end. A regular browser server runs
// independently, even with stdin closed.
if(process.env.KANADE_DESKTOP==='1'){
 const exit=()=>process.exit(0);
 process.stdin.once('end',exit).once('error',exit).resume();
}
http.createServer(async(req,res)=>{
 if(req.headers.host===host&&/^\/(vault|api)\//.test(req.url))return localApi(req,res,'http://'+host);
 const f=req.url==='/'?'index.html':req.url.slice(1);
 if(req.headers.host!==host||!/^(?:(?:cmaps|standard_fonts)\/)?[-_a-zA-Z0-9.]+\.(html|css|js|mjs|txt|woff2|ttf|pfb|bcmap)$/.test(f))return res.writeHead(403).end();
 try{
 let b=await readFile((process.env.KANADE_DIST||(port===5179?'desktop/target/client':'dist'))+'/'+f);
 if(f==='sync.mjs'&&port!==5178)b=b.toString().replace('127.0.0.1:5178',host);
 res.writeHead(200,{'content-type':types[f.split('.').at(-1)]+'; charset=utf-8','cache-control':'no-store',...guard}).end(b);
 }catch{res.writeHead(404).end()}
}).listen(port,'127.0.0.1',()=>{console.log('http://'+host);tidy().catch(()=>{})});
