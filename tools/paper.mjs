// Scores and parts as files: finds the letters on this computer, lays out the
// pages in engine/, and writes PDF, MusicXML, or a picture of a page for an AI.
// node tools/paper.mjs piece.txt out-folder [score|parts|all] [A4|A3|B4]
import {existsSync,readFileSync} from 'node:fs';
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {availableParallelism} from 'node:os';
import {brotliDecompressSync,deflateSync} from 'node:zlib';
import {instruments,register} from '../engine/library.mjs';
import {readFont} from '../engine/font.mjs';
import {glyphsOf,paper} from '../engine/engrave.mjs';
import {pdf} from '../engine/pdf.mjs';
import {musicxml} from '../engine/musicxml.mjs';
const here=p=>fileURLToPath(new URL(p,import.meta.url));
let fonts;
/** Music from the app; Latin and Japanese letters from this computer's own fonts, or plain Latin from pdf.js. */
export function paperFonts(){
 if(fonts)return fonts;
 const folder=process.env.KANADE_FONTS||join(process.env.WINDIR||'C:/Windows','Fonts'),plain=['../node_modules/pdfjs-dist/standard_fonts/','../app/standard_fonts/','../dist/standard_fonts/'].map(here).find(existsSync),open=(dir,...names)=>{for(const n of names)try{return readFont(readFileSync(join(dir,n)),{name:n.replace(/\.\w+$/,'')})}catch{}return null};
 const japanese=[open(folder,'yumin.ttf','BIZ-UDMinchoM.ttc','msmincho.ttc','YuGothM.ttc'),open(folder,'msmincho.ttc','YuGothM.ttc')],strong=open(folder,'yumindb.ttf','BIZ-UDGothicB.ttc','YuGothB.ttc'),spare=k=>plain&&open(plain,'LiberationSans-'+k+'.ttf'),set=(...f)=>f.filter(Boolean);
 fonts={music:readFont(readFileSync(here('../app/bravura.woff2')),{unpack:brotliDecompressSync,name:'Bravura'}),regular:set(open(folder,'times.ttf'),...japanese,spare('Regular')),bold:set(open(folder,'timesbd.ttf'),strong,...japanese,spare('Bold')),italic:set(open(folder,'timesi.ttf'),...japanese,spare('Italic'))};
 for(const k of ['regular','bold','italic'])fonts[k].signs=fonts.music;
 if(!fonts.regular.length)throw Error('文字のフォントが見つかりません');return fonts;
}
const clean=s=>s.replace(/[<>:"/\\|?*\x00-\x1f]/g,'').replace(/[. ]+$/,'').slice(0,60);
/** Lay out what was asked for: { what: score | part | parts | all, part, ... }. */
export async function sheets(piece,options={}){
 const {what='score',parts,away,...o}=options,jobs=[],ids=(parts?.length?piece.parts.filter(p=>parts.includes(p.id)):piece.parts).filter(p=>p.notes.length).map(p=>p.id);
 // A setting for the score does not have to suit the parts, and the other way round.
 const own=k=>({...o,...(k==='score'?{size:o.scoreSize??o.size,wide:o.scoreWide??o.wide,pitch:o.scorePitch??o.pitch,staff:o.scoreStaff??(what==='all'?null:o.staff)}:{size:o.partSize??(what==='all'?'A4':o.size),wide:what==='all'?false:o.wide,pitch:o.partPitch??(what==='all'?'written':o.pitch),staff:o.partStaff??(what==='all'?null:o.staff)})});
 if(what==='score'||what==='all')jobs.push({id:'score',name:'総譜',options:{...own('score'),what:'score',...(parts?.length?{parts}:{})}});
 if(what==='part')jobs.push({id:o.part,name:piece.parts.find(p=>p.id===o.part)?.name,options:{...own('part'),what:'part'}});
 if(what==='parts'||what==='all')for(const id of ids)jobs.push({id,name:piece.parts.find(p=>p.id===id).name,options:{...own('part'),what:'part',part:id}});
 if(!jobs.length)throw Error('書き出すパートがありません');
 const lay=j=>({id:j.id,name:j.name,...paper(piece,j.options,paperFonts())});if(jobs.length<4&&!away)return jobs.map(lay);
 // Many parts: a few threads share them. The next free one takes the next part.
 const out=Array(jobs.length),bare={...piece};let next=0;delete bare.written;
 await Promise.all(Array.from({length:Math.min(4,Math.max(1,availableParallelism()-1),jobs.length)},()=>new Promise((ok,no)=>{const w=new Worker(new URL(import.meta.url),{workerData:{kanadePaper:bare,sounds:Object.values(instruments).filter(d=>d.id?.startsWith('u_'))}}),give=()=>{if(next>=jobs.length){w.terminate().then(ok,ok);return}const k=next++;w.once('message',r=>{if(r.error){w.terminate();no(Error(r.error));return}out[k]={id:jobs[k].id,name:jobs[k].name,...r.done};give()});w.postMessage(jobs[k].options)};w.once('error',no);give()})));
 return out;
}
if(!isMainThread&&workerData?.kanadePaper){register(workerData.sounds);parentPort.on('message',o=>{try{parentPort.postMessage({done:paper(workerData.kanadePaper,o,paperFonts())})}catch(e){parentPort.postMessage({error:e.message})}})}
export const pdfOf=(list,title,options={})=>Buffer.from(pdf(list.map(d=>({title:d.name,pages:d.pages})),paperFonts(),{title,deflate:b=>deflateSync(b),double:list.length>1&&!!options.double,spread:list.length===1&&list[0].id!=='score'?options.start==='left'?'left':'right':false}));
/** Write to a folder. one: all in one PDF, otherwise a file for each. */
export async function writePaper(piece,dir,base,options={}){
 const list=await sheets(piece,options),notes=[...new Set(list.flatMap(d=>d.notes.map(n=>(list.length>1?d.name+'　':'')+n)))],info=list.map(d=>({id:d.id,name:d.name,pages:d.pages.length,staff:d.staff,size:d.size}));
 if(list.length===1){const f=join(dir,clean(base+' '+list[0].name)+'.pdf');await writeFile(f,pdfOf(list,list[0].title,options));return {file:f,files:1,notes,sheets:info}}
 if(options.one){const f=join(dir,clean(base)+(options.what==='all'?' 総譜とパート譜':' パート譜')+'.pdf');await writeFile(f,pdfOf(list,piece.title,options));return {file:f,files:1,notes,sheets:info}}
 const folder=join(dir,clean(base)+' 楽譜');await mkdir(folder,{recursive:true});let k=0;for(const d of list)await writeFile(join(folder,(d.id==='score'?'00':String(++k).padStart(2,'0'))+' '+clean(d.name)+'.pdf'),pdfOf([d],d.title,options));
 return {file:folder,files:list.length,notes,sheets:info};
}
export async function writeXml(piece,dir,base,options={}){const f=join(dir,clean(base)+'.musicxml');await writeFile(f,musicxml(piece,options));return {file:f}}
// ---- A page as a picture ------------------------------------------------------------
const crcTable=Uint32Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=n&1?0xedb88320^n>>>1:n>>>1;return n>>>0}),chunk=(type,data)=>{const b=Buffer.alloc(12+data.length);b.writeUInt32BE(data.length,0);b.write(type,4,'latin1');data.copy(b,8);let c=0xffffffff;for(const x of b.subarray(4,8+data.length))c=crcTable[(c^x)&255]^c>>>8;b.writeUInt32BE((c^0xffffffff)>>>0,8+data.length);return b};
/** Fill outlines by the area they cover. crop is [left, top, right, bottom] in 0…1. */
export function pagePng(page,width=1100,crop=[0,0,1,1]){
 const f=paperFonts(),k=width/(page.w*(crop[2]-crop[0])),W=Math.round(width),H=Math.round(page.h*(crop[3]-crop[1])*k),ox=page.w*crop[0],oy=page.h*crop[1],ink=new Float32Array(W*H),sum=new Float32Array((W+2)*H);
 // Signed area of each edge, gathered per pixel row; a running sum gives the cover.
 let top=H,bottom=0;const edge=(x0,y0,x1,y1)=>{if(y0===y1)return;let s=1;if(y0>y1){[x0,y0,x1,y1]=[x1,y1,x0,y0];s=-1}if(y1<=0||y0>=H)return;const slope=(x1-x0)/(y1-y0);if(y0<0){x0-=y0*slope;y0=0}if(y1>H)y1=H;top=Math.min(top,Math.floor(y0));bottom=Math.max(bottom,Math.ceil(y1));
   for(let r=Math.floor(y0);r<y1;r++){const a=Math.max(y0,r),b=Math.min(y1,r+1);if(b<=a)continue;let xa=x0+(a-y0)*slope,xb=x0+(b-y0)*slope;const h=(b-a)*s;if(xa>xb)[xa,xb]=[xb,xa];xa=Math.max(0,Math.min(W,xa));xb=Math.max(0,Math.min(W,xb));const base=r*(W+2),i=Math.floor(xa),j=Math.floor(xb);
     if(i===j){const m=(xa+xb)/2-i;sum[base+i]+=h*(1-m);sum[base+i+1]+=h*m}else{const w=xb-xa;let done=0;for(let q=i;q<=j;q++){const l=Math.max(xa,q),t=Math.min(xb,q+1);if(t<=l)continue;const part=h*(t-l)/w,m=(l+t)/2-q;sum[base+q]+=part*(1-m);sum[base+q+1]+=part*m;done+=part}void done}}};
 const fill=()=>{for(let r=top;r<bottom;r++){let v=0;const base=r*(W+2);for(let x=0;x<W;x++){v+=sum[base+x];const c=Math.min(1,Math.abs(v));if(c>.003){const p=r*W+x;ink[p]=ink[p]+c-ink[p]*c}}sum.fill(0,base,base+W+2)}top=H;bottom=0},P=(x,y)=>[(x-ox)*k,(y-oy)*k];
 const shape=(ops,X,Y,s)=>{let x=0,y=0,sx=0,sy=0;const at=(a,b)=>P(X+a*s,Y-b*Math.abs(s));for(const [c,...v] of ops){if(c==='M'){if(x!==sx||y!==sy)edge(x,y,sx,sy);[x,y]=at(v[0],v[1]);sx=x;sy=y}else if(c==='L'){const [a,b]=at(v[0],v[1]);edge(x,y,a,b);x=a;y=b}else{const [a,b]=at(v[0],v[1]),[p,q]=at(v[2],v[3]),[m,o]=at(v[4],v[5]),n=Math.max(3,Math.min(16,Math.ceil(Math.hypot(m-x,o-y)/2.5)));let u=x,w=y;for(let i=1;i<=n;i++){const t=i/n,z=1-t,A=z*z*z,B=3*z*z*t,C=3*z*t*t,D=t*t*t,e=A*x+B*a+C*p+D*m,g=A*y+B*b+C*q+D*o;edge(u,w,e,g);u=e;w=g}x=m;y=o}}if(x!==sx||y!==sy)edge(x,y,sx,sy)};
 const poly=pts=>{pts.forEach((p,i)=>edge(...p,...pts[(i+1)%pts.length]));fill()};
 for(const q of page.items){
   if(q.k==='r')poly([P(q.x,q.y),P(q.x+q.w,q.y),P(q.x+q.w,q.y+q.h),P(q.x,q.y+q.h)]);
   else if(q.k==='l'){const [a,b]=P(q.x1,q.y1),[c,d]=P(q.x2,q.y2),l=Math.hypot(c-a,d-b)||1,w=Math.max(.9,q.w*k)/2,u=-(d-b)/l*w,v=(c-a)/l*w;poly([[a+u,b+v],[c+u,d+v],[c-u,d-v],[a-u,b-v]])}
   else if(q.k==='p'){shape(q.ops.map(([c,...v])=>[c,...v.map((n,i)=>i%2?-n:n)]),0,0,1);fill()}
   else for(const r of glyphsOf(q,f)){let x=r.x;const s=r.size/r.font.em;for(const [g] of r.glyphs){shape(r.font.outline(g),x,r.y,s);fill();x+=r.font.advance(g)*s}}
 }
 const rows=Buffer.alloc((W+1)*H);for(let y=0;y<H;y++)for(let x=0;x<W;x++)rows[y*(W+1)+1+x]=Math.round(255*(1-Math.min(1,ink[y*W+x])));
 const head=Buffer.alloc(13);head.writeUInt32BE(W,0);head.writeUInt32BE(H,4);head[8]=8;head[9]=0;return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',head),chunk('IDAT',deflateSync(rows,{level:6})),chunk('IEND',Buffer.alloc(0))]);
}
if(isMainThread&&process.argv[1]===fileURLToPath(import.meta.url)){
 const [file,out='.',what='all',size]=process.argv.slice(2),{pieceFrom}=await import('./pieces.mjs'),p=pieceFrom(readFileSync(file,'utf8'));await mkdir(out,{recursive:true});
 const r=await writePaper(p,out,p.title,{what,one:true,...(size?{size,scoreSize:size}:{})});console.log(r.file);for(const s of r.sheets)console.log('  '+s.name+'　'+s.pages+'ページ　五線 '+s.staff+' mm');for(const n of r.notes)console.log('・'+n);
}
