import {load,pages,sampleBox} from './paper.mjs';
import {shown} from './ink.mjs';
import {pageMarks} from './page-ink.mjs';

// One opaque JPEG XObject per displayed page. Blob.size counts UTF-8 bytes,
// so object offsets and stream lengths remain valid for binary image data.
export function pdfDocument(){
 const parts=[],offsets=[],kids=[];
 let size=0;
 function append(data){
   const blob=new Blob([data]);
   size+=blob.size;parts.push(blob);
 }
 function object(id,...body){
   offsets[id]=size;append(id+' 0 obj\n');
   for(const part of body)append(part);
   append('\nendobj\n');
 }
 append('%PDF-1.4\n%åäöü\n');
 object(1,'<< /Type /Catalog /Pages 2 0 R >>');
 return {
   page(width,height,jpeg){
     if(!jpeg?.size)throw Error('ページを画像化できません。メモリの空きを確認してください。');
     const id=3+kids.length*3;
     kids.push(id+' 0 R');
     const scale=842/Math.max(width,height),w=(scale*width).toFixed(3),h=(scale*height).toFixed(3);
     const paint='q '+w+' 0 0 '+h+' 0 0 cm /P Do Q';
     object(id,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+w+' '+h+'] /Resources << /XObject << /P '+(id+1)+' 0 R >> >> /Contents '+(id+2)+' 0 R >>');
     object(id+1,'<< /Type /XObject /Subtype /Image /Width '+width+' /Height '+height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+jpeg.size+' >>\nstream\n',jpeg,'\nendstream');
     object(id+2,'<< /Length '+paint.length+' >>\nstream\n'+paint+'\nendstream');
   },
   finish(){
     object(2,'<< /Type /Pages /Count '+kids.length+' /Kids ['+kids.join(' ')+'] >>');
     const start=size;
     append('xref\n0 '+offsets.length+'\n0000000000 65535 f \n');
     for(const offset of offsets.slice(1))append(String(offset).padStart(10,'0')+' 00000 n \n');
     append('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF\n');
     return new Blob(parts,{type:'application/pdf'});
   }
 };
}

export async function annotatedPdf(c,ui,progress){
 const total=pages(),pdf=pdfDocument(),canvas=document.createElement('canvas');
 const byId=new Map(c.measures.map(m=>[m.id,m.regions.length?m.regions:m.sampleIndex!=null?[sampleBox(m.sampleIndex)]:[]]));
 if(c.notes.some(a=>{
   if(!shown(a,ui))return false;
   const regions=byId.get(a.measureId);
   return a.page?a.page>total:!regions?.length||regions.some(r=>r.page>total);
 }))throw Error('選択した組に、原譜の枠やページを特定できない書き込みがあります。先に枠を調整してください。');
 for(let p=1;p<=total;p++){
   progress(p,total);
   const src=await load(p);
   const k=Math.min(1,3200/Math.max(src.width,src.height));
   const w=canvas.width=Math.max(1,Math.round(src.width*k)),h=canvas.height=Math.max(1,Math.round(src.height*k));
   const ctx=canvas.getContext('2d');
   ctx.fillStyle='white';ctx.fillRect(0,0,w,h);
   ctx.drawImage(src,0,0,w,h);
   const content=pageMarks(c,p,{...ui,mode:'select'},w/h);
   if(content){
     const overlay=new Image();
     overlay.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'" viewBox="0 0 1000 1000" preserveAspectRatio="none">'+content+'</svg>');
     await overlay.decode();ctx.drawImage(overlay,0,0);
   }
   pdf.page(w,h,await new Promise(ok=>canvas.toBlob(ok,'image/jpeg',.96)));
   canvas.width=canvas.height=1;
 }
 progress(total,total);
 return pdf.finish();
}

import {rowsFrom} from './engraving.mjs';
import {printedBars} from './multirest.mjs';
import {layout,system} from './system.mjs';
import {esc} from './score.mjs';

// The source pages, ink and editor UI are deliberately absent. Keep only
// bar indices between pages, then rasterize one sheet at a time.
export function printPlan(c,{cols=4,rows=6,openRests=false,sourceBreaks=false}={}){
 if(!Number.isInteger(cols)||cols<1||cols>16||!Number.isInteger(rows)||rows<1||rows>32)throw Error('ページの段数と小節数を確認してください');
 const printed=printedBars(c,openRests),pages=[];
 const sheet={measures:c.measures,bars:c.bars,meters:c.meters,clefs:c.clefs};
 const offsets=[0];
 for(const b of sheet.bars)offsets.push(offsets.at(-1)+b.length);
 const geometry=ids=>layout(sheet,ids,cols,{printed,baseIndex:offsets[ids[0]]});
 let y=0;
 for(const ids of rowsFrom(printed.ids,c.measures,0,cols,Infinity,sourceBreaks)){
   const g=geometry(ids),formats=ids.map(i=>sheet.measures[i].format??{});
   const above=Math.max(...formats.map(f=>(f.above??0)+(f.vertical??0)));
   const below=formats.find(f=>f.fixed!=null)?.fixed??Math.max(...formats.map(f=>f.below??0));
   const scale=Math.min(900/g.w,1210/(g.h+above+below));
   const height=(above+g.h+below)*scale;
   if(!pages.length||pages.at(-1).length>=rows||y+height>1320||sheet.measures[ids[0]].breakBefore==='page'&&(sourceBreaks||sheet.measures[ids[0]].breakManual)){
     pages.push([]);y=110;
   }
   pages.at(-1).push({ids,top:y+above*scale,scale});
   y+=height;
 }
 const title=esc([c.title,c.part].filter(Boolean).join('　'));
 return {pages,svg(index){
   const lines=pages[index].map(({ids,top,scale})=>{
     const g=geometry(ids);
     const svg=system(sheet,{...g,print:true},-1,-1,true);
     return svg.replace('<svg class="system"','<svg x="45" y="'+top+'" width="'+g.w*scale+'" height="'+g.h*scale+'"');
   });
   return '<svg xmlns="http://www.w3.org/2000/svg" width="1980" height="2800" viewBox="0 0 990 1400" color="#171717">'+
     '<rect width="990" height="1400" fill="white"/><text font-family="sans-serif" x="495" y="72" text-anchor="middle" font-size="25"'+
     (title.length>32?' textLength="870" lengthAdjust="spacingAndGlyphs"':'')+'>'+title+'</text>'+
     lines.join('')+'<text font-family="sans-serif" x="495" y="1360" text-anchor="middle" font-size="17">'+(index+1)+' / '+pages.length+'</text></svg>';
 }};
}
export async function printPdf(c,options,progress){
 const plan=printPlan(c,options),pdf=pdfDocument(),canvas=document.createElement('canvas');
 const w=canvas.width=1980,h=canvas.height=2800,ctx=canvas.getContext('2d');
 for(let i=0;i<plan.pages.length;i++){
   progress(i+1,plan.pages.length);
   const page=new Image();
   page.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(plan.svg(i));
   await page.decode();
   ctx.drawImage(page,0,0,w,h);
   pdf.page(w,h,await new Promise(ok=>canvas.toBlob(ok,'image/jpeg',.96)));
 }
 canvas.width=canvas.height=1;
 progress(plan.pages.length,plan.pages.length);
 return pdf.finish();
}
