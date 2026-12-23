// A PDF of drawing instructions: lines, shapes and letters stay lines, shapes and
// letters. Every font that is used goes in, cut down to the glyphs on the pages.
import {glyphsOf} from './engrave.mjs';
const ascii=s=>Uint8Array.from(s,c=>c.charCodeAt(0)&255),n=v=>{const t=(Math.round(v*1000)/1000).toFixed(3).replace(/\.?0+$/,'');return t==='-0'?'0':t};
const join=list=>{const out=new Uint8Array(list.reduce((s,b)=>s+b.length,0));let at=0;for(const b of list){out.set(b,at);at+=b.length}return out};
// ---- A small CFF font from outlines -------------------------------------------------
function compactFont(name,font,gids){
 const k=1000/font.em,num=v=>v>=-107&&v<=107?[v+139]:v>=108&&v<=1131?[247+((v-108)>>8),(v-108)&255]:v>=-1131&&v<=-108?[251+((-v-108)>>8),(-v-108)&255]:[28,v>>8&255,v&255],int=v=>[29,v>>>24&255,v>>>16&255,v>>>8&255,v&255];
 const index=items=>{const out=[items.length>>8,items.length&255];if(!items.length)return Uint8Array.from(out);out.push(4);let at=1;for(const b of [[],...items]){at+=b.length;out.push(at>>>24&255,at>>>16&255,at>>>8&255,at&255)}return join([Uint8Array.from(out),...items.map(b=>Uint8Array.from(b))])};
 const box=[0,0,0,0],glyph=g=>{const out=[...num(Math.round(font.advance(g)*k))];let x=0,y=0;const to=(X,Y)=>{X=Math.round(X*k);Y=Math.round(Y*k);out.push(...num(X-x),...num(Y-y));x=X;y=Y;box[0]=Math.min(box[0],x);box[1]=Math.min(box[1],y);box[2]=Math.max(box[2],x);box[3]=Math.max(box[3],y)};
   for(const [c,...v] of font.outline(g)){for(let i=0;i<v.length;i+=2)to(v[i],v[i+1]);out.push(c==='M'?21:c==='L'?5:8)}out.push(14);return out};
 const chars=index([[...num(0),14],...gids.map(glyph)]),strings=index(gids.map((_,i)=>ascii('g'+(i+1)))),names=index([ascii(name)]),charset=Uint8Array.from([0,...gids.flatMap((_,i)=>[(391+i)>>8,(391+i)&255])]),priv=Uint8Array.from([...num(0),20,...num(0),21]),codes=Uint8Array.from([0,gids.length,...gids.map((_,i)=>i+1)]);
 const top=a=>index([[...box.flatMap(v=>int(v)),5,...int(a),15,...int(a+charset.length),16,...int(a+charset.length+codes.length),17,...int(priv.length),...int(a+charset.length+codes.length+chars.length),18]]),head=Uint8Array.from([1,0,4,4]),none=index([]),start=head.length+names.length+top(0).length+strings.length+none.length;
 return {data:join([head,names,top(start),strings,none,charset,codes,chars,priv]),box};
}
const safe=s=>s.replace(/[^A-Za-z0-9]/g,'').slice(0,40)||'Font';
/** docs: [{title, pages:[{w,h,items}]}]. Several documents become one file with an outline. */
export function pdf(docs,fonts,{title='',deflate=null,double=false,spread=false}={}){
 const chunks=[],offsets=[];let size=0;const push=b=>{if(typeof b==='string')b=ascii(b);chunks.push(b);size+=b.length};
 let ids=2;const next=()=>++ids,object=(id,body)=>{offsets[id]=size;push(id+' 0 obj\n');push(body);push('\nendobj\n')},stream=(id,dict,data)=>{const z=deflate?new Uint8Array(deflate(data)):data;offsets[id]=size;push(id+' 0 obj\n<< '+dict+(deflate?' /Filter /FlateDecode':'')+' /Length '+z.length+' >>\nstream\n');push(z);push('\nendstream\nendobj\n')};
 push('%PDF-1.5\n%');push(Uint8Array.from([226,227,207,211,10]));
 // A simple font holds 255 glyphs; a face that needs more becomes several.
 const faces=new Map(),slot=(font,g,u)=>{let f=faces.get(font);if(!f)faces.set(font,f={at:new Map(),sets:[]});let s=f.at.get(g);if(!s){let set=f.sets.at(-1);if(!set||set.gids.length>=255)f.sets.push(set={gids:[],text:[],id:next(),name:'F'+font.key.slice(1)+'_'+f.sets.length});set.gids.push(g);set.text.push(u);f.at.set(g,s={set,code:set.gids.length})}return s};
 const kids=[],marks=[],resources=next();
 const sheets=[];for(const d of docs){if(double&&sheets.length%2)sheets.push({w:d.pages[0].w,h:d.pages[0].h,items:[]});d.pages.forEach((p,i)=>sheets.push(i?p:{...p,title:d.title}))}
 for(const p of sheets){
   const out=['0 g 0 G 0 J'],Y=v=>n(p.h-v),X=n;let width=null;
   for(const q of p.items){
     if(q.k==='l'){if(width!==q.w){width=q.w;out.push(n(q.w)+' w')}out.push(X(q.x1)+' '+Y(q.y1)+' m '+X(q.x2)+' '+Y(q.y2)+' l S')}
     else if(q.k==='r')out.push(X(q.x)+' '+Y(q.y+q.h)+' '+n(q.w)+' '+n(q.h)+' re f');
     else if(q.k==='p')out.push(q.ops.map(([c,...v])=>v.map((a,i)=>i%2?Y(a):X(a)).join(' ')+' '+c.toLowerCase()).join(' ')+' h f');
     else for(const r of glyphsOf(q,fonts)){let x=r.x,run=null;const flush=()=>{if(run)out.push('BT /'+run.set.name+' '+n(r.size)+' Tf '+X(run.x)+' '+Y(r.y)+' Td <'+run.codes.map(c=>c.toString(16).padStart(2,'0')).join('')+'> Tj ET');run=null};for(const [g,u] of r.glyphs){const s=slot(r.font,g,u);if(run?.set!==s.set){flush();run={set:s.set,x,codes:[]}}run.codes.push(s.code);x+=r.font.advance(g)/r.font.em*r.size}flush()}
   }
   const page=next(),content=next();stream(content,'',ascii(out.join('\n')));object(page,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+n(p.w)+' '+n(p.h)+'] /Resources '+resources+' 0 R /Contents '+content+' 0 R >>');kids.push(page+' 0 R');if(p.title)marks.push([p.title,page]);
 }
 const list=[];
 for(const [font,f] of faces)for(const set of f.sets){
   const base='KANADE+'+safe(font.name)+(f.sets.length>1?f.sets.indexOf(set):''),{data,box}=compactFont(base,font,set.gids),file=next(),desc=next(),map=next(),hex=u=>{const s=String.fromCodePoint(u);return [...Array(s.length).keys()].map(i=>s.charCodeAt(i).toString(16).padStart(4,'0')).join('')};
   stream(file,'/Subtype /Type1C',data);
   const rows=set.text.map((u,i)=>'<'+(i+1).toString(16).padStart(2,'0')+'> <'+hex(u)+'>'),blocks=[];for(let i=0;i<rows.length;i+=100)blocks.push(Math.min(100,rows.length-i)+' beginbfchar\n'+rows.slice(i,i+100).join('\n')+'\nendbfchar');
   stream(map,'',ascii('/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<00> <FF>\nendcodespacerange\n'+blocks.join('\n')+'\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend'));
   object(desc,'<< /Type /FontDescriptor /FontName /'+base+' /Flags 4 /FontBBox ['+box.join(' ')+'] /ItalicAngle 0 /Ascent '+box[3]+' /Descent '+box[1]+' /CapHeight 700 /StemV 80 /FontFile3 '+file+' 0 R >>');
   object(set.id,'<< /Type /Font /Subtype /Type1 /BaseFont /'+base+' /FirstChar 1 /LastChar '+set.gids.length+' /Widths ['+set.gids.map(g=>n(font.advance(g)*1000/font.em)).join(' ')+'] /FontDescriptor '+desc+' 0 R /Encoding << /Type /Encoding /Differences [1 '+set.gids.map((_,i)=>'/g'+(i+1)).join(' ')+'] >> /ToUnicode '+map+' 0 R >>');
   list.push('/'+set.name+' '+set.id+' 0 R');
 }
 object(resources,'<< /Font << '+list.join(' ')+' >> >>');
 const words=s=>'<FEFF'+[...Array(s.length).keys()].map(i=>s.charCodeAt(i).toString(16).padStart(4,'0')).join('')+'>';let outline='';
 if(marks.length>1){const root=next(),items=marks.map(()=>next());marks.forEach(([t,p],i)=>object(items[i],'<< /Title '+words(t)+' /Parent '+root+' 0 R /Dest ['+p+' 0 R /Fit]'+(i?' /Prev '+items[i-1]+' 0 R':'')+(items[i+1]?' /Next '+items[i+1]+' 0 R':'')+' >>'));object(root,'<< /Type /Outlines /Count '+items.length+' /First '+items[0]+' 0 R /Last '+items.at(-1)+' 0 R >>');outline=' /Outlines '+root+' 0 R /PageMode /UseOutlines'}
 object(2,'<< /Type /Pages /Count '+kids.length+' /Kids ['+kids.join(' ')+'] >>');object(1,'<< /Type /Catalog /Pages 2 0 R'+outline+(spread?' /PageLayout /'+(spread==='left'?'TwoPageLeft':'TwoPageRight'):'')+' /ViewerPreferences << /PrintScaling /None >> >>');
 const info=next();object(info,'<< /Title '+words(title)+' /Creator (Kanade) >>');
 const start=size;push('xref\n0 '+(ids+1)+'\n0000000000 65535 f \n');for(let i=1;i<=ids;i++)push(String(offsets[i]).padStart(10,'0')+' 00000 n \n');push('trailer\n<< /Size '+(ids+1)+' /Root 1 0 R /Info '+info+' 0 R >>\nstartxref\n'+start+'\n%%EOF\n');
 return join(chunks);
}
