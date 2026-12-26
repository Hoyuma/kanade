// What the 作曲 screen asks of this computer. Same store as the MCP server.
import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {copyFile,mkdir,open,readFile,stat,statfs,writeFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {format} from '../engine/notation.mjs';
import {accept,midi} from '../engine/piece.mjs';
import {instruments,needed} from '../engine/library.mjs';
import {takesOf} from '../engine/perform.mjs';
import {setupState,register} from './ai-setup.mjs';
import {isOwn,pieceStore,pieceFrom} from './pieces.mjs';
import {drop,keep,loadMine,myFile,myGroups} from './my-sounds.mjs';
import {reportOf,soundFile,splitFile,splitReady} from './compose-sound.mjs';
import {ensembles} from './compose-guide.mjs';
import {renderPiece,soundsReady,wavFile} from './compose.mjs';
import {clearFetched,plan,planMissing,soundHome,thrifty} from './sounds.mjs';
import {pdfOf,sheets,writePaper,writeXml} from './paper.mjs';
import {phone} from './compose-phone.mjs';
import {pairing} from './piece-pair.mjs';
import {index as sounds} from './sound-files.mjs';
import {taste} from './taste.mjs';
import {aboutView,decideTags,opening,putPicture,settleIdea,settleTags,paperToPhone,sharePdf,useCover,userWrites} from '../app/about.mjs';
import {attachPdf,readPdf} from './piece-pdf.mjs';
import {numbersState,readingNow,startNumbers,stopNumbers,takenNumbers} from './piece-numbers.mjs';
import {keepPrint,keepSheet,pinPrint,pinsStamp,printOf,seenOf} from './piece-print.mjs';
import {startTags,stopTags,taggingNow,tagState} from './piece-tags.mjs';
import {keepTagNames} from './tag-names.mjs';
const here=dirname(fileURLToPath(import.meta.url)),store=pieceStore(),pair=pairing(store),jobs=new Map(),me='あなた';
const server={name:'kanade-compose',command:process.execPath,args:[join(here,'compose-mcp.mjs')]};
const list=x=>{if(!Array.isArray(x)||x.length>64||x.some(p=>!/^\w{1,24}$/.test(p)))throw Error('パートを確認してください');return x};
let running=0;const waiting=[];
function render(id,version,mute,how=''){
 const key=[id,version,how,...mute].join();let j=jobs.get(key);if(j){if(j.state==='error')jobs.delete(key);return j} // a failure is told once; asked again, it is tried again
 // Only the newest wish of a piece is worth the wait.
 for(const [k,o] of jobs)if(o.id===id&&o.how===how&&o.state==='waiting'){o.state='dropped';jobs.delete(k)}
 jobs.set(key,j={id,how,state:'waiting',start(){running++;j.state='working';const c=spawn(process.execPath,[join(here,'compose-sound.mjs'),id,String(version),mute.join(),how],{stdio:['ignore','ignore','pipe'],windowsHide:true});let e='';c.stderr.on('data',d=>e+=d);
   c.on('error',x=>e+=x.message);c.on('close',n=>{running--;j.state=n?'error':'ready';j.error=e.slice(0,400);if(!n)jobs.delete(key);while(waiting.length&&running<1){const w=waiting.shift();if(w.state==='waiting')w.start()}})}});
 if(running<1)j.start();else waiting.push(j);return j;
}
// The recordings are fetched only when the user presses the button. A stopped
// download goes on from the files that are already there.
let setup={state:'none'};
// A later version may play recordings that an earlier one did not fetch.
async function newSounds(){
 if(!soundsReady())return null;
 const have=JSON.parse(await readFile(join(soundHome,'ready','index.json'),'utf8')).groups;if(needed().every(k=>have[k]))return null;
 if(!existsSync(join(soundHome,'raw','vsco.tree.json')))return {mb:null};
 let n=0;for(const t of await (thrifty()?planMissing():plan()))if((await stat(t.file).catch(()=>null))?.size!==t.size)n+=t.size;return {mb:Math.round(n/1e6)};
}
export const working=()=>[...(running?['仕上げの音の生成']:[]),...(setup.state==='working'?['録音の取得と準備']:[]),...taggingNow(),...readingNow()];
async function prepareSounds(){
 if(setup.state==='working')return;
 await mkdir(soundHome,{recursive:true});const disk=await statfs(soundHome);
 if(disk.bavail*disk.bsize<(soundsReady()?1e9:thrifty()?6e9:4e9))throw Error('空きが足りません。録音の取得と準備に'+(soundsReady()?'約1GB':thrifty()?'約6GB':'約4GB')+'の空きが必要です');
 setup={state:'working',line:'取得する録音を確かめています'};const mine=setup;
 const run=file=>new Promise((ok,no)=>{let e='';const c=spawn(process.execPath,[join(here,file)],{stdio:['ignore','pipe','pipe'],windowsHide:true});c.stdout.on('data',d=>{const l=d.toString().trim().split('\n').at(-1);if(l)mine.line=file==='sounds.mjs'?'録音を取得しています　'+l:'演奏できる形に整えています　'+l});c.stderr.on('data',d=>e+=d);c.on('error',no);c.on('close',n=>n?no(Error(e.match(/Error: ([^\n]+)/)?.[1]??'準備できませんでした')):ok())});
 (async()=>{await run('sounds.mjs');await run('sounds-prepare.mjs');index=undefined;if(thrifty()&&soundsReady())await clearFetched();mine.state='ready'})().catch(e=>{mine.state='error';mine.error=e.message});
}
const catalogue=()=>loadMine().map(({group,...d})=>d);
// A new piece uses the new player, with what its listener has chosen so far.
async function fresh(text){const p=pieceFrom('sound 2\n'+text);return p}
let listening=Promise.resolve();
async function answer({action,piece:id,...x}){
 loadMine();
 if(action==='mine')return {mine:catalogue()};
 if(action==='keepSound'){await keep(x.sound);return {mine:catalogue()}}
 if(action==='dropSound'){await drop(x.sound,store);return {mine:catalogue()}}
 if(action==='home')return {pieces:await store.list(),sounds:soundsReady(),more:await newSounds(),place:store.home,ensembles:Object.keys(ensembles),mine:catalogue()};
 if(action==='ready')return {ready:soundsReady()};
 if(action==='sounds'){if(x.start)await prepareSounds();return {ready:soundsReady(),more:await newSounds(),place:soundHome,...setup}}
 if(action==='create'){const made=await store.create(x.next?accept(x.next):await fresh((ensembles[x.ensemble]??[]).map(p=>'part '+p).join('\n')),{by:me,summary:String(x.summary??'曲を作る').slice(0,200)});return {piece:made.id,version:made.version}}
 if(action==='load'){const {meta,piece}=await store.load(id,x.version);return {meta,piece,sounds:soundsReady(),mine:catalogue()}}
 if(action==='head'){const m=await store.meta(id),v=m.versions.find(v=>v.version===m.version)??m.versions.at(-1);return {version:m.version,settled:await pinsStamp(store,id),by:v.by,summary:v.summary,locks:m.locks,requests:m.requests??[],phone:m.phone??null,...(store.away()&&(!isOwn(m.version)||v.by==='奏')?{pair:true}:{})}}
 if(action==='save')return store.save(id,x.base,accept(x.next),{by:me,summary:String(x.summary??'').slice(0,200)});
 if(action==='lock')return {locks:await store.lock(id,{part:x.part})};
 if(action==='unlock')return {locks:await store.unlock(id,x.part)};
 if(action==='name'){await store.name(id,x.version,x.name);return {ok:true}}
 if(action==='restore'){const m=await store.meta(id),old=(await store.load(id,x.version)).piece;return {version:(await store.edit(id,m.version,()=>old,{by:me,user:true,summary:'第'+x.version+'版に戻す',from:x.version})).version}}
 if(action==='ask'){if(typeof x.text!=='string'||!x.text.trim()||x.text.length>2000)throw Error('依頼を2000字以内で書いてください');return {requests:await store.requests(id,l=>[...l,{id:Date.now().toString(36),text:x.text.trim(),...(Number.isInteger(x.from)&&Number.isInteger(x.to)?{from:x.from,to:x.to}:{}),at:new Date().toISOString()}])}}
 if(action==='unask')return {requests:await store.requests(id,l=>l.flatMap(r=>r.id!==x.request?[r]:r.phone?[{...r,done:new Date().toISOString(),reply:'PC で取り下げました。'}]:[]))};
 if(action==='pairHeads')return (await pair.heads()).filter(h=>x.known?.[h.piece]!==h.sum);
 if(action==='pairVersion')return pair.version(id,x.version);
 if(action==='pairTake')return pair.take(x.offer,x.body);
 if(action==='pairArrive')return pair.arrive(x);
 if(action==='pairOlder')return pair.older(id,x.version,x.data);
 if(action==='pairOut')return pair.outgoing();
 if(action==='pairAnswer')return pair.answer(x.offer,x.answer);
 if(action==='pairClash')return pair.clash(id);
 if(action==='pairChoose')return pair.choose(id,x.picks);
 // Beside the music: who wrote it, the cover, tags that were suggested. No new version comes of it.
 if(action==='about'){const a=await store.about(id,a=>x.fields?userWrites(a,x.fields):x.idea?settleIdea(a,x.idea,!!x.take):x.tags?settleTags(a,x.tags):x.decide?decideTags(a,x.decide):x.use?useCover(a,x.use):x.picture?putPicture(a,x.kind,x.picture):typeof x.share==='boolean'?sharePdf(a,x.share):typeof x.paper==='boolean'?paperToPhone(a,x.paper):a);return {about:aboutView(a)}}
 if(action==='cover'){const a=(await store.meta(id)).about;return {svg:a?.cover?.[0]??null,own:a?.own?.[0]??null,page:a?.pdf&&a.page?.[1]>=a.pdf[1]?a.page[0]:null}}
 // Where on the original print each bar is.
 if(action==='print')return printOf(store,id);
 if(action==='printSeen')return seenOf(store,id);
 if(action==='printKeep')return keepPrint(store,id,x);
 if(action==='printPin')return pinPrint(store,id,x,x.yui?'結':'user');
 if(action==='printSheet')return keepSheet(store,id,x);
 if(action==='printAsk')return x.heads?startNumbers(id,x.source,x.heads):x.stop?stopNumbers():x.taken?takenNumbers(id):numbersState(id);
 if(action==='opening'){const {piece:p}=await store.load(id);return {opening:opening(p),mine:catalogue().filter(d=>p.parts.some(q=>q.inst===d.id))}}
 if(action==='tagJob')return x.start?startTags(store,x.start,x.images,x.ask):x.stop?stopTags():tagState();
 if(action==='tagNames'){await keepTagNames(store.home,x.names);return {ok:true}}
 if(action.startsWith('phone')||action==='abouts')return phone(store,action,id,x);
 if(action==='trash'){await store.trash(id);return {ok:true}}
 if(action==='render'){const mute=list(x.mute??[]),f=soundFile(store,id,x.version,mute);await store.load(id,x.version);if(existsSync(f.wav))return {state:'ready'};const j=render(id,x.version,mute);return {state:j.state,error:j.error}}
 if(action==='split'){const parts=list(x.parts??[]);await store.load(id,x.version);if(splitReady(store,id,x.version,parts))return {state:'ready'};const j=render(id,x.version,parts,'split');return {state:j.state,error:j.error}}
 if(action==='paper'){const {piece:p}=await store.load(id,x.version),[d]=await sheets(p,{...x.options,away:true}),{pages,...info}=d;return {...info,mm:[pages[0].w,pages[0].h].map(v=>Math.round(v*254/72)/10),pdf:pdfOf([d],p.title,x.options).toString('base64')}}
 if(action==='paperOut'){const {meta,piece:p}=await store.load(id),dir=join(process.env.KANADE_EXPORT||join(homedir(),'Music'),'奏'),base=p.title+' v'+meta.version;await mkdir(dir,{recursive:true});return x.kind==='xml'?writeXml(p,dir,base,{marks:x.options?.marks,slurs:x.options?.slurs}):writePaper(p,dir,base,{...x.options,away:true})}
 if(action==='tasteState')return {...await taste.state(),line:x.bars?await taste.line(x.bars):null};
 if(action==='tasteNext'){const turn=listening.then(()=>taste.next(store,id,x.version));listening=turn.catch(()=>{});return turn}
 if(action==='tasteAnswer')return taste.answer(x.pair,x.pick);
 if(action==='tasteForget')return taste.forget();
 if(action==='report')return {report:await reportOf(store,id,x.version)};
 if(action==='export'){
   const {meta,piece:p}=await store.load(id),dir=join(process.env.KANADE_EXPORT||join(homedir(),'Music'),'奏'),name=(p.title.replace(/[<>:"/\\|?*\x00-\x1f]/g,'').replace(/[. ]+$/,'').slice(0,60)||'曲')+' v'+meta.version;await mkdir(dir,{recursive:true});
   if(x.format==='midi'){const f=join(dir,name+'.mid');await writeFile(f,midi(p));return {file:f}}
   if(x.format==='text'){const f=join(dir,name+'.txt');await writeFile(f,format(p));return {file:f}}
   if(x.format==='wav'){const s=soundFile(store,id,meta.version).wav,f=join(dir,name+'.wav');if(!existsSync(s)){const j=render(id,meta.version,[]);return {state:j.state,error:j.error}}await copyFile(s,f);return {file:f}}
   if(x.format==='stems'){const d=join(dir,name+' パート別');await mkdir(d,{recursive:true});const w=[];await renderPiece(p,{},(q,s)=>w.push(writeFile(join(d,q.id+'.wav'),wavFile(s.L,s.R))));await Promise.all(w);return {file:d}}
 }
 if(action==='setup')return {server,...await setupState(server)};
 if(action==='register')try{return {done:await register(x.app,server),...await setupState(server)}}catch(e){return {error:e.message}}
 throw Error('できない操作です');
}
/** A kit for one instrument: a JSON line, then mono 16-bit samples. `fine` has
 *  every layer, for a score with a few instruments. */
let index;
async function kit(inst,fine){
 loadMine();
 if(!Object.hasOwn(instruments,inst))throw Error();const def=instruments[inst];if(def.synth||def.patch)return Buffer.from('{}\n');
 index??=sounds();const all={...index.groups,...myGroups()};
 const groups={},data=[];let at=0;
 for(const key of [...new Set([...Object.values(def.arts??{}),...Object.entries(def.strokes??{}).filter(([,v])=>Array.isArray(v)||typeof v==='string').map(([k,v])=>typeof v==='string'?v:inst+'/'+k)])]){
   const g=all[key];if(!g)continue;const file=await open(g.id.startsWith('mine:')?myFile(g.id):join(soundHome,'ready',g.id+'.pcm'));
   try{const takes=[];for(const t of takesOf(g,fine?'fine':true)){
     const n=Math.min(t.frames,t.loop?t.loop[1]+2:Math.round(t.rate*(fine?8:4))),b=Buffer.alloc(n*4);await file.read(b,0,b.length,t.offset);const s=new Int16Array(b.buffer,b.byteOffset,n*2),m=new Int16Array(n);for(let i=0;i<n;i++)m[i]=(s[2*i]+s[2*i+1])>>1;
     data.push(Buffer.from(m.buffer));takes.push({...t,frames:n,offset:at});at+=n;
   }groups[key]={id:key,layers:g.layers,takes}}finally{await file.close()}
 }
 return Buffer.concat([Buffer.from(JSON.stringify({groups})+'\n'),...data]);
}
export async function composeApi(url,bytes,res){
 try{
   // Coming in: the length of a JSON line, the line, the file. Going out: only the line.
   if(url==='/vault/compose-pdf'&&bytes[0]!==123){const n=bytes.readUInt32BE(0);if(n>4096)throw Error('PDF を確かめてください');const h=JSON.parse(bytes.subarray(4,4+n).toString());const about=aboutView(await attachPdf(store,h.piece,h.name,bytes.subarray(4+n),'user'));return res.writeHead(200,{'content-type':'application/json'}).end(JSON.stringify({about}))}
   const x=JSON.parse(bytes.toString());
   if(url==='/vault/compose-pdf'){const b=await readPdf(store,x.piece);return res.writeHead(200,{'content-type':'application/pdf','content-length':b.length}).end(b)}
   if(url==='/vault/compose-sound'&&x.taste){const b=await taste.clip(x.taste,x.which);return res.writeHead(200,{'content-type':'audio/wav','content-length':b.length}).end(b)}
   if(url==='/vault/compose-sound'){const b=await readFile(x.split!=null?splitFile(store,x.piece,x.version,list(x.parts??[]),x.split):soundFile(store,x.piece,x.version,list(x.mute??[])).wav);return res.writeHead(200,{'content-type':'audio/wav','content-length':b.length}).end(b)}
   if(url==='/vault/compose-kit'){const b=await kit(x.inst,!!x.fine);return res.writeHead(200,{'content-type':'application/octet-stream','content-length':b.length}).end(b)}
   res.setHeader('content-type','application/json');res.end(JSON.stringify(await answer(x)));
 }catch(e){
   // An answer that has begun cannot be begun again: that would end the server.
   if(res.headersSent)return void res.destroy();
   res.writeHead(400,{'content-type':'application/json'}).end(JSON.stringify({error:e.message||'処理できませんでした'}))}
}
