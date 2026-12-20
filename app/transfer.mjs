import {check,valid} from './score.mjs';
import {layout,system} from './system.mjs';
import * as paper from './paper.mjs';
export const local=()=>location.origin==='http://127.0.0.1:5180';
export function download(blob,file){
 const a=document.createElement('a');a.download=file;a.href=URL.createObjectURL(blob);a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
export function portable(c,file){
 const data=JSON.stringify({schema:1,score:{...c,file:file?{name:file.name,size:file.size,type:file.type}:null}});
 const json=new TextEncoder().encode(data);
 if(json.length>16*1024*1024)throw Error('メモと譜面が16 MiBを超えています');
 return new Blob([String(json.length).padStart(10,'0'),json,...(file?[file]:[])],{type:'application/octet-stream'})
}
function safe(x){
 const point=p=>Number.isInteger(p.at)&&!!x.bars[p.at]&&Number.isFinite(p.x)&&p.x>=0&&p.x<=1&&(p.musicX==null||Number.isFinite(p.musicX)&&Math.abs(p.musicX)<=1)&&Number.isFinite(p.y)&&Math.abs(p.y)<500;
 return [x.title,x.part,x.genre,x.concert].every(s=>typeof s==='string'&&s.length<1024)&&
 Array.isArray(x.meters)&&Array.isArray(x.clefs)&&check(x.bars,x.meters)&&x.bars.length===x.meters.length&&
 x.clefs.length===x.bars.length&&x.clefs.every(f=>typeof f==='boolean')&&typeof x.bass==='boolean'&&
 (!x.ref||check(x.ref)&&x.ref.length<=8)&&Object.entries(x.boxes).every(([k,b])=>/^\d+$/.test(k)&&!!x.bars[k]&&valid(b)&&Number.isInteger(b.page)&&b.page>0)&&
 x.notes.every(m=>Number.isInteger(m.at)&&x.bars[m.at]&&Number.isInteger(m.j)&&m.j>=0&&Number.isInteger(m.bpm)&&m.bpm>=36&&m.bpm<=192&&
 [undefined,'source','edit'].includes(m.layer)&&[0,1,2,3].includes(m.color??0)&&
 (m.points?Array.isArray(m.points)&&m.points.length&&m.points.every(point):typeof m.text==='string'&&m.text.length<=500&&(m.x==null&&m.y==null||point(m))))
}
export async function unpack(blob){
 const size=Number(await blob.slice(0,10).text());
 if(!Number.isInteger(size)||size<1||size>16*1024*1024||blob.size>112*1024*1024+10)throw Error('容量が範囲外です');
 const {score:x,schema}=JSON.parse(await blob.slice(10,10+size).text());
 if(schema!==1||!safe(x)||!Array.isArray(x.notes)||!x.boxes||Array.isArray(x.boxes))throw Error('持ち出しデータの形式を確認してください');
 let file;
 if(x.file){
 if(typeof x.file.name!=='string'||x.file.size!==blob.size-10-size||x.file.size>96*1024*1024)throw Error('原譜の容量を確認してください');
 file=new File([blob.slice(10+size)],x.file.name,{type:x.file.type||''})
 }
 x.id=crypto.randomUUID();return {x,file}
}
async function png(c,i,source){
 const canvas=document.createElement('canvas');
 if(source&&c.boxes[i]){
 canvas.hidden=true;document.body.append(canvas);
 try{await paper.crop(canvas,c.boxes[i])}finally{canvas.remove()}
 }else{
 if(source&&!c.ref?.[i])throw Error('対象小節の原譜範囲を先に指定してください');
 const s=source?{bars:c.ref,clefs:c.ref.map(()=>c.bass),meters:c.ref.map(()=>'4/4')}:c;
 const g=layout(s,[i],1),svg=system(s,g,-1,-1,true).replace('<svg ','<svg xmlns="http://www.w3.org/2000/svg" width="'+g.w*3+'" height="'+g.h*3+'" ');
 const a=new Image();a.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);await a.decode();
 canvas.width=a.naturalWidth;canvas.height=a.naturalHeight;
 const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(a,0,0)
 }
 return canvas.toDataURL().split(',')[1]
}
export async function connectYui(op,c,at,text,pages,xml,file){
 if(!local())throw Error('自宅PCの結接続版で開いてください');
 const data={at,xml,text};
 if(op==='inspect'){data.source=await png(c,at,true);data.render=await png(c,at,false)}
 const res=await fetch('/yui/'+op,{method:'POST',headers:{'X-Kanade':'1','X-Pages':pages},body:op==='transcribe'?file:JSON.stringify(data),redirect:'error'});
 const result=await res.json();if(!res.ok)throw Error(result.error||'結に接続できません');
 return result
}
