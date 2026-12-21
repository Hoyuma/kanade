import {digest,hydrate,migrate,record,readRecord,resolveMark,uid,validate} from './document.mjs';
import {drawMarks} from './ink.mjs';
import {esc} from './score.mjs';
import {layout,system} from './system.mjs';
import * as paper from './paper.mjs';
export const local=()=>location.origin==='http://127.0.0.1:5180';
export function download(blob,file){
 const a=document.createElement('a');a.download=file;a.href=URL.createObjectURL(blob);a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
const limit=16*1024*1024;
const invalid=()=>Error('持ち出しデータの形式・原譜を確認してください');

export async function attachSource(c,file) {
  if (!file?.size || file.size>96*1024*1024) throw invalid();
  const hash=await digest(file);
  if (c.sourceHash && c.sourceHash!==hash)
    throw Error('原譜が一致しません。元の PDF・画像を選んでください。');
  if (!c.sourceHash && c.sourceId && !c.ref)
    throw Error('旧版に照合用の情報がありません。原譜付きの持ち出しを読み込んでください。');
  const next=hydrate(structuredClone(c));
  if (next.ref) {
    next.ref=null;
    for (const m of next.measures) {
      delete m.sampleIndex;
      m.regions=[];m.candidates=[];
    }
  }
  next.sourceId=c.sourceHash?c.sourceId:uid('s');
  next.sourceHash=hash;
  next.file={name:file.name,size:file.size};
  return validate(next);
}

export async function portable(c,file) {
  if (file && (file.size!==c.file?.size || await digest(file)!==c.sourceHash)) throw invalid();
  const score={...record(c),file:file?{name:file.name,size:file.size,type:file.type}:null};
  const checksum=await digest(new Blob([JSON.stringify(score)]));
  const json=new TextEncoder().encode(JSON.stringify({schema:2,score,checksum}));
  if (json.length>limit) throw Error('メモと譜面が16 MiBを超えています');
  return new Blob([String(json.length).padStart(10,'0'),json,...(file?[file]:[])],{type:'application/octet-stream'});
}

export async function unpack(blob) {
  const header=await blob.slice(0,10).text(),size=Number(header);
  if (!/^\d{10}$/.test(header) || size<1 || size>limit || blob.size<10+size || blob.size>112*1024*1024+10)
    throw invalid();
  const {score,schema,checksum}=JSON.parse(await blob.slice(10,10+size).text());
  if (![1,2].includes(schema) || !score || (schema===1 && score.schemaVersion!==undefined)) throw invalid();
  let file;
  if (score.file) {
    const {name,size:length,type}=score.file;
    if (typeof name!=='string' || length!==blob.size-10-size || length>96*1024*1024 || length<=0)
      throw invalid();
    file=new File([blob.slice(10+size)],name,{type:type||''});
  } else if (blob.size!==10+size) throw invalid();
  let x;
  if (schema===2) {
    if (checksum!==await digest(new Blob([JSON.stringify(score)]))) throw invalid();
    x=readRecord(score);
    if (file && await digest(file)!==x.sourceHash) throw invalid();
  } else {
    x=await migrate(score,file);
  }
  // Importing a copy must never overwrite the existing song.
  x.id=crypto.randomUUID();
  return {x,file};
}

// Standalone SVG with editable text and vector paths, without the source file.
export function annotatedSvg(c) {
  let content='',width=0,height=40;
  for (let i=0;i<c.measures.length;i+=4) {
    const ids=c.measures.slice(i,i+4).map((_,k)=>i+k);
    const g=layout(c,ids,4);
    const marks=drawMarks(c,g,'edit','select');
    const score=system(c,g,-1,-1,true).replace('<svg ',`<svg y="${height}" width="${g.w}" height="${g.h}" `)
      .replace('<g class="marks"></g>',()=>marks);
    content+=score;
    width=Math.max(width,g.w);
    height+=g.h;
  }
  // The inline label may be abbreviated at the right margin. Include all text
  // below the score as selectable, wrapped SVG text.
  for (const a of c.notes) {
    if (a.text==null) continue;
    const {at}=resolveMark(c,a);
    const label=(a.page?a.page+' ページ':'第 '+(at+1)+' 小節')+'　'+a.text;
    for (const line of label.split(/\r?\n/)) {
      const chars=Array.from(line),limit=Math.floor((width-20)/16);
      do {
        height+=22;
        content+=`<text x="10" y="${height}" font-size="14" xml:space="preserve">${esc(chars.splice(0,limit).join(''))}</text>`;
      } while (chars.length);
    }
  }
  height+=14;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="white"/><text x="8" y="25">${esc(c.title)} · ${esc(c.part)}</text>${content}</svg>`;
}

async function png(c,i,source){
 const canvas=document.createElement('canvas');
 const m=c.measures[i];
 if(source&&m.regions.length){
 if(!c.file&&!c.ref)throw Error('元の原譜を選んでください');
 canvas.hidden=true;document.body.append(canvas);
 try{await paper.crop(canvas,m.regions[0])}finally{canvas.remove()}
 }else{
 if(source&&!c.ref?.[m.sampleIndex])throw Error('対象小節の原譜範囲を先に指定してください');
 const s=source?{bars:c.ref,clefs:c.ref.map(()=>c.bass),meters:c.ref.map(()=>'4/4')}:c;
 const g=layout(s,[source?m.sampleIndex:i],1),svg=system(s,g,-1,-1,true).replace('<svg ','<svg xmlns="http://www.w3.org/2000/svg" width="'+g.w*3+'" height="'+g.h*3+'" ');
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
