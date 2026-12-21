import {localApi} from './vault.mjs';
import http from 'node:http';
import {readFile} from 'node:fs/promises';
const types={html:'text/html',mjs:'text/javascript',css:'text/css',txt:'text/plain',ttf:'font/ttf',pfb:'application/octet-stream',bcmap:'application/octet-stream'};
// The page sets its CSP by meta. Framing and referrers can only be limited by header.
const guard={'content-security-policy':"frame-ancestors 'none'",'x-frame-options':'DENY','x-content-type-options':'nosniff','referrer-policy':'no-referrer'};
http.createServer(async(req,res)=>{
 if(req.headers.host==='127.0.0.1:5178'&&/^\/(vault|api)\//.test(req.url))return localApi(req,res,'http://127.0.0.1:5178');
 const f=req.url==='/'?'index.html':req.url.slice(1);
 if(req.headers.host!=='127.0.0.1:5178'||!/^(?:(?:cmaps|standard_fonts)\/)?[-a-zA-Z0-9.]+\.(html|css|mjs|txt|ttf|pfb|bcmap)$/.test(f))return res.writeHead(403).end();
 try{
 const b=await readFile('dist/'+f);
 res.writeHead(200,{'content-type':types[f.split('.').at(-1)]+'; charset=utf-8','cache-control':'no-store',...guard}).end(b);
 }catch{res.writeHead(404).end()}
}).listen(5178,'127.0.0.1',()=>console.log('http://127.0.0.1:5178'));
