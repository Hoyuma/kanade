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
