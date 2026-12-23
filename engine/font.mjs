// Reads glyph outlines out of font files: TrueType, OpenType with CFF, and the
// woff2 this app ships its music font in. Nothing is drawn here. The caller
// hands over the bytes, so this runs in Node and in a page alike.
const tag=(b,p)=>String.fromCharCode(b[p],b[p+1],b[p+2],b[p+3]);
const known='cmap head hhea hmtx maxp name OS/2 post cvt fpgm glyf loca prep CFF VORG EBDT EBLC gasp hdmx kern LTSH PCLT VDMX vhea vmtx BASE GDEF GPOS GSUB'.split(' ');
function tablesOf(bytes,unpack,face){
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),out={};
 if(tag(bytes,0)==='wOF2'){
   const n=v.getUint16(12),packed=v.getUint32(20),list=[];let at=48,offset=0;
   const base128=()=>{let r=0;for(let i=0;i<5;i++){const b=bytes[at++];r=r*128+(b&127);if(!(b&128))return r}throw Error('フォントを読めません')};
   for(let i=0;i<n;i++){const f=bytes[at++];let name=known[f&63];if((f&63)===63){name=tag(bytes,at);at+=4}const size=base128(),t=f>>6,stored=name==='glyf'||name==='loca'?t!==3:t!==0,length=stored?base128():size;if(stored)throw Error('このフォントの形には対応していません');list.push([name.trim(),offset,length]);offset+=length}
   const data=unpack(bytes.subarray(at,at+packed));for(const [k,o,l] of list)out[k]=data.subarray(o,o+l);return out;
 }
 let p=0;if(tag(bytes,0)==='ttcf')p=v.getUint32(12+4*face);
 const n=v.getUint16(p+4);for(let i=0;i<n;i++){const q=p+12+16*i;out[tag(bytes,q).trim()]=bytes.subarray(v.getUint32(q+8),v.getUint32(q+8)+v.getUint32(q+12))}
 return out;
}
const view=b=>new DataView(b.buffer,b.byteOffset,b.byteLength);
function readCmap(b){
 const v=view(b);let best=null;
 for(let i=0;i<v.getUint16(2);i++){const p=v.getUint32(8+8*i),f=v.getUint16(p),platform=v.getUint16(4+8*i);if((f===12||f===4)&&platform!==1&&(!best||f===12))best={p,f}}
 if(!best)throw Error('文字の対応表がありません');const {p,f}=best;
 if(f===12){const n=v.getUint32(p+12);return u=>{let lo=0,hi=n-1;while(lo<=hi){const m=(lo+hi)>>1,q=p+16+12*m;if(u<v.getUint32(q))hi=m-1;else if(u>v.getUint32(q+4))lo=m+1;else return v.getUint32(q+8)+u-v.getUint32(q)}return 0}}
 const n=v.getUint16(p+6)/2;return u=>{if(u>65535)return 0;for(let k=0;k<n;k++){if(u>v.getUint16(p+14+2*k))continue;const start=v.getUint16(p+16+2*n+2*k);if(u<start)return 0;const delta=v.getUint16(p+16+4*n+2*k),r=p+16+6*n+2*k,ro=v.getUint16(r);if(!ro)return (u+delta)&65535;const g=v.getUint16(r+ro+2*(u-start));return g?(g+delta)&65535:0}return 0};
}
// An outline is a flat list of moves: ['M',x,y] ['L',x,y] ['C',x1,y1,x2,y2,x,y].
function trueType(t,count){
 const glyf=t.glyf,g=view(glyf),loca=view(t.loca),long=view(t.head).getInt16(50),at=i=>long?loca.getUint32(4*i):2*loca.getUint16(2*i);
 const points=(i,depth=0)=>{
   if(i>=count||depth>6)return [];const p=at(i);if(at(i+1)===p)return [];const n=g.getInt16(p);let q=p+10;
   if(n>=0){
     const ends=[];for(let k=0;k<n;k++,q+=2)ends.push(g.getUint16(q));q+=2+g.getUint16(q);const total=n?ends.at(-1)+1:0,flags=[];
     while(flags.length<total){const f=glyf[q++];flags.push(f);if(f&8)for(let r=glyf[q++];r>0;r--)flags.push(f)}
     const read=(short,same)=>{let v=0;return flags.map(f=>{if(f&short)v+=f&same?glyf[q++]:-glyf[q++];else if(!(f&same)){v+=g.getInt16(q);q+=2}return v})};
     const xs=read(2,16),ys=read(4,32);let from=0;return ends.map(e=>{const c=[];for(;from<=e;from++)c.push([xs[from],ys[from],flags[from]&1]);return c});
   }
   const out=[];let more=true;
   while(more){
     const f=g.getUint16(q),child=g.getUint16(q+2);q+=4;let dx=0,dy=0;if(f&1){if(f&2){dx=g.getInt16(q);dy=g.getInt16(q+2)}q+=4}else{if(f&2){dx=g.getInt8(q);dy=g.getInt8(q+1)}q+=2}
     let a=1,b=0,c=0,d=1;const s=()=>{const x=g.getInt16(q)/16384;q+=2;return x};if(f&8)a=d=s();else if(f&64){a=s();d=s()}else if(f&128){a=s();b=s();c=s();d=s()}
     for(const k of points(child,depth+1))out.push(k.map(([x,y,on])=>[a*x+c*y+dx,b*x+d*y+dy,on]));more=!!(f&32);
   }
   return out;
 };
 return i=>{
   const out=[];
   for(const c of points(i)){
     if(c.length<2)continue;const mid=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2,1],k=c.findIndex(p=>p[2]),list=k>=0?[...c.slice(k),...c.slice(0,k)]:[mid(c.at(-1),c[0]),...c];
     let now=list[0],hold=null;out.push(['M',now[0],now[1]]);const quad=(a,b)=>{out.push(['C',now[0]+(a[0]-now[0])*2/3,now[1]+(a[1]-now[1])*2/3,b[0]+(a[0]-b[0])*2/3,b[1]+(a[1]-b[1])*2/3,b[0],b[1]]);now=b};
     for(const p of [...list.slice(1),list[0]]){if(p[2]){if(hold)quad(hold,p);else{out.push(['L',p[0],p[1]]);now=p}hold=null}else{if(hold)quad(hold,mid(hold,p));hold=p}}
   }
   return out;
 };
}
function compact(cff){
 const v=view(cff),size=(p,n)=>{let r=0;for(let i=0;i<n;i++)r=r*256+cff[p+i];return r};
 const index=p=>{const n=v.getUint16(p);if(!n)return {items:[],end:p+2};const s=cff[p+2],off=k=>size(p+3+k*s,s),base=p+2+(n+1)*s;return {items:Array.from({length:n},(_,k)=>cff.subarray(base+off(k),base+off(k+1))),end:base+off(n)}};
 const dict=b=>{const d=view(b),out={},stack=[];for(let i=0;i<b.length;){const x=b[i++];if(x<=21)out[x===12?1200+b[i++]:x]=stack.splice(0);else if(x===28){stack.push(d.getInt16(i));i+=2}else if(x===29){stack.push(d.getInt32(i));i+=4}else if(x===30){let s='';for(let done=false;!done;){const y=b[i++];for(const h of [y>>4,y&15]){if(h===15){done=true;break}s+=['0','1','2','3','4','5','6','7','8','9','.','E','E-','','-'][h]}}stack.push(+s)}else if(x<=246)stack.push(x-139);else if(x<=250)stack.push((x-247)*256+b[i++]+108);else stack.push(-(x-251)*256-b[i++]-108)}return out};
 const tops=index(index(cff[2]).end),strings=index(tops.end),globals=index(strings.end).items,top=dict(tops.items[0]),chars=index(top[17][0]).items;if(top[1230])throw Error('このフォントの形には対応していません');
 const [n,start]=top[18]??[0,0],local=n?dict(cff.subarray(start,start+n)):{},locals=local[19]?index(start+local[19][0]).items:[],bias=l=>l.length<1240?107:l.length<33900?1131:32768;
 return code=>{
   const out=[],stack=[];let x=0,y=0,hints=0,first=true,done=false;
   const move=(a,b)=>{x+=a;y+=b;out.push(['M',x,y])},line=(a,b)=>{x+=a;y+=b;out.push(['L',x,y])},curve=(a,b,c,d,e,f)=>{const p=x+a,q=y+b,r=p+c,s=q+d;x=r+e;y=s+f;out.push(['C',p,q,r,s,x,y])},width=odd=>{if(first&&odd)stack.shift();first=false};
   const run=b=>{const d=view(b);for(let i=0;i<b.length&&!done;){
     const o=b[i++];if(o>=32||o===28){if(o===28){stack.push(d.getInt16(i));i+=2}else if(o<=246)stack.push(o-139);else if(o<=250)stack.push((o-247)*256+b[i++]+108);else if(o<=254)stack.push(-(o-251)*256-b[i++]-108);else{stack.push(d.getInt32(i)/65536);i+=4}continue}
     if([1,3,18,23].includes(o)){width(stack.length%2);hints+=stack.length/2;stack.length=0}
     else if(o===19||o===20){width(stack.length%2);hints+=stack.length/2;stack.length=0;i+=Math.ceil(hints/8)}
     else if(o===21){width(stack.length>2);move(stack[0],stack[1]);stack.length=0}else if(o===22){width(stack.length>1);move(stack[0],0);stack.length=0}else if(o===4){width(stack.length>1);move(0,stack[0]);stack.length=0}
     else if(o===5)while(stack.length)line(...stack.splice(0,2));
     else if(o===6||o===7){let h=o===6;for(const s of stack.splice(0)){h?line(s,0):line(0,s);h=!h}}
     else if(o===8)while(stack.length)curve(...stack.splice(0,6));
     else if(o===24){while(stack.length>2)curve(...stack.splice(0,6));line(...stack.splice(0,2))}
     else if(o===25){while(stack.length>6)line(...stack.splice(0,2));curve(...stack.splice(0,6))}
     else if(o===26){let q=stack.length%4?stack.shift():0;while(stack.length){const [a,b,c,e]=stack.splice(0,4);curve(q,a,b,c,0,e);q=0}}
     else if(o===27){let q=stack.length%4?stack.shift():0;while(stack.length){const [a,b,c,e]=stack.splice(0,4);curve(a,q,b,c,e,0);q=0}}
     else if(o===30||o===31){let h=o===31;while(stack.length>=4){const [a,b,c,e]=stack.splice(0,4),last=stack.length===1?stack.pop():0;h?curve(a,0,b,c,last,e):curve(0,a,b,c,e,last);h=!h}}
     else if(o===10)run(locals[stack.pop()+bias(locals)]);else if(o===29)run(globals[stack.pop()+bias(globals)]);else if(o===11)return;else if(o===14){done=true;return}
     else if(o===12){const k=b[i++],s=stack.splice(0);if(k===35){curve(...s.slice(0,6));curve(...s.slice(6,12))}else if(k===34){curve(s[0],0,s[1],s[2],s[3],0);curve(s[4],0,s[5],-s[2],s[6],0)}else if(k===36){curve(s[0],s[1],s[2],s[3],s[4],0);curve(s[5],0,s[6],s[7],s[8],-(s[1]+s[3]+s[7]))}else if(k===37){const dx=s[0]+s[2]+s[4]+s[6]+s[8],dy=s[1]+s[3]+s[5]+s[7]+s[9];curve(...s.slice(0,6));Math.abs(dx)>Math.abs(dy)?curve(...s.slice(6,10),s[10],-dy):curve(...s.slice(6,10),-dx,s[10])}else throw Error('字形を読めません')}
     else throw Error('字形を読めません');
   }};
   if(chars[code])run(chars[code]);return out;
 };
}
let count=0;
/** One face: gid(code point), advance(gid), outline(gid), box(gid). Units are the face's own, em per letter. */
export function readFont(bytes,{unpack,face=0,name='F'}={}){
 const t=tablesOf(bytes,unpack,face),em=view(t.head).getUint16(18),glyphs=view(t.maxp).getUint16(4),wide=view(t.hhea).getUint16(34),h=view(t.hmtx),gid=readCmap(t.cmap),draw=t.glyf?trueType(t,glyphs):compact(t.CFF),outlines=new Map(),boxes=new Map(),gids=new Map();
 const outline=g=>{if(!outlines.has(g))outlines.set(g,draw(g));return outlines.get(g)};
 return {name,key:'f'+(++count),em,outline,gid:u=>{if(!gids.has(u))gids.set(u,gid(u));return gids.get(u)},advance:g=>h.getUint16(4*Math.min(g,wide-1)),
   // Curves stay inside their control points; music glyphs put those on the edge.
   box(g){if(!boxes.has(g)){const b=[Infinity,Infinity,-Infinity,-Infinity];for(const [,...v] of outline(g))for(let i=0;i<v.length;i+=2){b[0]=Math.min(b[0],v[i]);b[1]=Math.min(b[1],v[i+1]);b[2]=Math.max(b[2],v[i]);b[3]=Math.max(b[3],v[i+1])}boxes.set(g,b[0]===Infinity?[0,0,0,0]:b)}return boxes.get(g)}};
}
/** Text in the first face that has each letter. */
export function textRuns(faces,text){
 const out=[];for(const ch of String(text)){const u=ch.codePointAt(0),sign=faces.signs&&{'♭':0xed60,'♯':0xed62,'♮':0xed61}[ch],font=sign?faces.signs:faces.find(f=>f.gid(u))??faces[0],g=font.gid(sign||u),last=out.at(-1);if(last?.font===font)last.glyphs.push([g,u]);else out.push({font,glyphs:[[g,u]]})}
 return out.map(r=>({...r,width:r.glyphs.reduce((s,[g])=>s+r.font.advance(g),0)/r.font.em}));
}
export const textWidth=(faces,text,size)=>textRuns(faces,text).reduce((s,r)=>s+r.width,0)*size;
