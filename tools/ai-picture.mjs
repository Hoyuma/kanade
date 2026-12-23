// Pictures for the AI: the source, the frames on it and a reading of the notes.
// Drawn in memory and returned through the tool only. No picture file is made,
// and stored pages use a private container that image viewers do not open.
import {deflateSync,inflateSync} from 'node:zlib';
import {rowsOf,printedFrames,permille} from '../app/ai-bars.mjs';
import {notePoint} from '../app/alignment.mjs';
import {baseLine} from '../app/clefs.mjs';
import {detect} from '../app/reader.mjs';
import {outgoingTie,printed,dots,levels} from '../app/rhythm.mjs';
import {pitchName,openFindings} from '../app/ai-edits.mjs';

// ---- Page container: "KNPG", width, height, deflated 8-bit gray ------------
const magic=0x4b4e5047;
export function checkPage(bytes){
 if(bytes.length<20||bytes.readUInt32BE(0)!==magic)throw Error('ページの形式が違います');
 const w=bytes.readUInt32BE(4),h=bytes.readUInt32BE(8);
 if(!w||!h||w>6000||h>6000||w*h>25e6)throw Error('ページの大きさを確認してください');
 return {w,h};
}
export function readPage(bytes){
 const {w,h}=checkPage(bytes),gray=inflateSync(bytes.subarray(12),{maxOutputLength:w*h});
 if(gray.length!==w*h)throw Error('ページの内容を確認してください');
 return {w,h,gray};
}
export function packPage({w,h,gray}){
 const head=Buffer.alloc(12);head.writeUInt32BE(magic,0);head.writeUInt32BE(w,4);head.writeUInt32BE(h,8);
 return Buffer.concat([head,deflateSync(gray)]);
}

// ---- Indexed canvas and PNG ------------------------------------------------
const levelsOfGray=32,palette=[...Array.from({length:levelsOfGray},(_,i)=>Array(3).fill(Math.round(i*255/(levelsOfGray-1)))),
 [18,120,70],[196,84,0],[96,60,200],[200,20,40],[20,90,170],[225,221,245]];
export const color={black:0,gray:18,light:27,white:31,ok:32,check:33,edited:34,alert:35,blue:36,tint:37};
const crcTable=Uint32Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=n&1?0xedb88320^n>>>1:n>>>1;return n>>>0});
function crc(bytes){let c=0xffffffff;for(const b of bytes)c=crcTable[(c^b)&255]^c>>>8;return (c^0xffffffff)>>>0}
function chunk(type,data){
 const out=Buffer.alloc(12+data.length);
 out.writeUInt32BE(data.length,0);out.write(type,4,'latin1');data.copy(out,8);
 out.writeUInt32BE(crc(out.subarray(4,8+data.length)),8+data.length);
 return out;
}
// 5x7 letters, one number per column, lowest bit on top.
const font=Object.fromEntries(Object.entries({
 '0':'3e5149453e','1':'00427f4000','2':'4261514946','3':'2141454b31','4':'1814127f10','5':'2745454539','6':'3c4a494930','7':'0171090503','8':'3649494936','9':'064949291e',
 A:'7e1111117e',B:'7f49494936',C:'3e41414122',D:'7f4141221c',E:'7f49494941',F:'7f09090901',G:'3e4149497a',H:'7f0808087f',I:'00417f4100',J:'2040413f01',K:'7f08142241',L:'7f40404040',M:'7f020c027f',N:'7f0408107f',O:'3e4141413e',P:'7f09090906',Q:'3e4151215e',R:'7f09192946',S:'4649494931',T:'01017f0101',U:'3f4040403f',V:'1f2040201f',W:'3f4038403f',X:'6314081463',Y:'0708700807',Z:'6151494543',
 b:'7f48444438',h:'7f08040478',q:'081414187c',r:'7c08040408',w:'3c4030403c',e:'3854545418',x:'4428102844',s:'4854545420',t:'043f444020',i:'00447d4000',o:'3844444438',p:'7c14141408',n:'7c08040478',g:'0c5252523e',c:'3844444420',k:'7f10284400',a:'2054545478',l:'00417f4000',f:'087e090102',d:'384444487f',m:'7c04180478',u:'3c4040207c',v:'1c2040201c',y:'0c5050503c',
 '#':'147f147f14','.':'0060600000','-':'0808080808','+':'08083e0808',':':'0036360000','?':'0201510906','/':'2010080402','(':'001c224100',')':'0041221c00','=':'1414141414','~':'0804081008',' ':'0000000000','!':'00005f0000','<':'0814224100','>':'0041221408',',':'0050300000','*':'14083e0814','_':'4040404040'
}).map(([k,v])=>[k,v.match(/../g).map(x=>parseInt(x,16))]));
export class Sheet{
 constructor(w,h,fill=color.white){this.w=Math.max(1,Math.round(w));this.h=Math.max(1,Math.round(h));this.data=new Uint8Array(this.w*this.h).fill(fill)}
 rect(x,y,w,h,c){
   const x0=Math.max(0,Math.round(x)),y0=Math.max(0,Math.round(y)),x1=Math.min(this.w,Math.round(x+w)),y1=Math.min(this.h,Math.round(y+h));
   for(let j=y0;j<y1;j++)if(x1>x0)this.data.fill(c,j*this.w+x0,j*this.w+x1);
 }
 box(x,y,w,h,c,t=2){this.rect(x,y,w,t,c);this.rect(x,y+h-t,w,t,c);this.rect(x,y,t,h,c);this.rect(x+w-t,y,t,h,c)}
 dash(x,y,h,c,t=2){for(let k=0;k<h;k+=12)this.rect(x,y+k,t,Math.min(7,h-k),c)}
 text(x,y,s,c,k=2,back=null){
   s=String(s);
   if(back!=null)this.rect(x-k,y-k,Sheet.width(s,k)+k,9*k,back);
   for(const [i,ch] of [...s].entries())(font[ch]??font['?']).forEach((bits,j)=>{for(let r=0;r<7;r++)if(bits>>r&1)this.rect(x+(i*6+j)*k,y+r*k,k,k,c)});
 }
 static width(s,k=2){return String(s).length*6*k}
 oval(x,y,rx,ry,c,hollow){
   for(let j=Math.floor(y-ry);j<=y+ry;j++)for(let i=Math.floor(x-rx);i<=x+rx;i++){
     const d=((i-x)/rx)**2+((j-y)/ry)**2;
     if(d<=1&&(!hollow||d>.42)&&i>=0&&j>=0&&i<this.w&&j<this.h)this.data[j*this.w+i]=c;
   }
 }
 /** Area average when shrinking, linear when enlarging. */
 image({w,h,gray},sx,sy,sw,sh,x,y,k){
   const dw=Math.round(sw*k),dh=Math.round(sh*k),top=levelsOfGray-1;
   for(let j=0;j<dh;j++)for(let i=0;i<dw;i++){
     const X=x+i,Y=y+j;if(X<0||Y<0||X>=this.w||Y>=this.h)continue;
     const a=sx+i/k,b=sy+j/k;let v=0,n=0;
     if(k<1){
       for(let q=Math.floor(b);q<Math.max(Math.floor(b)+1,Math.floor(b+1/k));q++)for(let p=Math.floor(a);p<Math.max(Math.floor(a)+1,Math.floor(a+1/k));p++)if(p>=0&&q>=0&&p<w&&q<h){v+=gray[q*w+p];n++}
       v=n?v/n:255;
     }else{
       const p=Math.max(0,Math.min(w-2,Math.floor(a))),q=Math.max(0,Math.min(h-2,Math.floor(b))),f=Math.min(1,Math.max(0,a-p)),g=Math.min(1,Math.max(0,b-q));
       v=(gray[q*w+p]*(1-f)+gray[q*w+p+1]*f)*(1-g)+(gray[(q+1)*w+p]*(1-f)+gray[(q+1)*w+p+1]*f)*g;
     }
     this.data[Y*this.w+X]=Math.round(v*top/255);
   }
 }
 png(){
   const head=Buffer.alloc(13);head.writeUInt32BE(this.w,0);head.writeUInt32BE(this.h,4);head[8]=8;head[9]=3;
   const rows=Buffer.alloc((this.w+1)*this.h);
   for(let j=0;j<this.h;j++)rows.set(this.data.subarray(j*this.w,(j+1)*this.w),j*(this.w+1)+1);
   return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',head),chunk('PLTE',Buffer.from(palette.flat())),chunk('IDAT',deflateSync(rows,{level:7})),chunk('IEND',Buffer.alloc(0))]);
 }
}

// ---- Independent count of staves and bar lines -----------------------------
export function scan(image,page){
 const {w,h,gray}=image,data=new Uint8Array(w*h*4);
 for(let i=0;i<gray.length;i++){data[i*4]=data[i*4+1]=data[i*4+2]=gray[i];data[i*4+3]=255}
 const rows=[];
 for(const r of detect({width:w,height:h,data},page)){
   if(rows.at(-1)?.[0].staffTop!==r.staffTop)rows.push([]);
   rows.at(-1).push(r);
 }
 return rows;
}
const median=list=>[...list].sort((a,b)=>a-b)[list.length>>1]??0;
/** Points worth a second look. Hints only: the source decides. */
export function rowHints(c,row,found){
 const frames=printedFrames(c,row),hints=[],label=f=>f.first===f.last?'第'+(f.first+1)+'小節':'第'+(f.first+1)+'〜'+(f.last+1)+'小節（長休符）',size=median(frames.map(f=>f.r.w));
 for(const [k,f] of frames.entries()){
   const next=frames[k+1];
   if(frames.length>2&&f.r.w>size*1.75)hints.push(label(f)+'の枠が段の中で特に広い。小節線を見落としていないか');
   if(frames.length>2&&f.r.w<size*.45)hints.push(label(f)+'の枠が段の中で特に狭い。余分な小節線でないか');
   if(!next)continue;
   if(next.r.x<f.r.x)hints.push(label(f)+'と'+label(next)+'の左右の順が番号と逆');
   else if(next.r.x-(f.r.x+f.r.w)>.012)hints.push(label(f)+'と'+label(next)+'の間に枠のない所がある');
   else if(f.r.x+f.r.w-next.r.x>.012)hints.push(label(f)+'と'+label(next)+'の枠が重なっている');
   if(next.first!==f.last+1)hints.push(label(f)+'の次が'+label(next)+'。間の小節に枠がない');
 }
 if(found){
   const left=found[0].x,end=found.at(-1).x+found.at(-1).w;
   if(row.x-left>.06)hints.push('段の左端に枠のない所がある（音部記号などなら問題ない）');
   if(end-row.end>.02)hints.push('段の右端に枠のない所がある');
   if(found.length!==frames.length)hints.push('枠は'+frames.length+'個、画像から数えた小節線では'+found.length+'区切り');
 }
 return hints;
}
export const foundFor=(row,scanned)=>scanned.find(r=>Math.abs(r[0].staffTop+2*r[0].staffSpace-row.y)<3*row.space);

// ---- Pictures --------------------------------------------------------------
const tone=(c,findings,edited,i)=>edited.has(c.measures[i].id)?color.edited:findings.has(i+1)?color.check:color.ok;
function ruler(s,x0,x1,left,k,y){
 for(let t=Math.ceil(x0*100);t<=x1*100;t++){
   const x=left+(t/100-x0)*k,big=t%5===0;
   s.rect(x,y,1,big?10:5,color.blue);
   if(big)s.text(x-Sheet.width(t*10,1)/2,y+12,t*10,color.blue,1);
 }
}
export function pagePicture(c,page,image,edited=new Set()){
 const k=Math.min(1,1100/image.w,1500/image.h),left=84,top=24,w=image.w*k,h=image.h*k,s=new Sheet(w+left+4,h+top+4),found=scan(image,page);
 s.image(image,0,0,image.w,image.h,left,top,k);
 ruler(s,0,1,left,w,0);
 for(let t=0;t<=1000;t+=50){s.rect(left-8,top+t/1000*h,8,1,color.blue);s.text(2,top+t/1000*h-3,t,color.blue,1)}
 const findings=openFindings(c).measures,rows=rowsOf(c).filter(r=>r.page===page);
 for(const row of rows){
   for(const f of printedFrames(c,row)){
     const hue=tone(c,findings,edited,f.first),x=left+f.r.x*w,y=top+(row.top-row.space*2)*h,b=(row.space*8)*h;
     s.box(x,y,f.r.w*w,b,hue,2);
     s.text(x+4,y-15,f.last>f.first?(f.first+1)+'-'+(f.last+1):f.first+1,hue,2,color.white);
   }
   s.text(34,top+row.y*h-6,'r'+row.row,color.black,2,color.white);
 }
 const loose=found.filter(r=>!rows.some(row=>foundFor(row,[r])));
 for(const r of loose){
   const x=left+r[0].x*w,y=top+(r[0].staffTop-r[0].staffSpace)*h;
   s.box(x,y,(r.at(-1).x+r.at(-1).w-r[0].x)*w,r[0].staffSpace*6*h,color.alert,3);
   s.text(x+4,y-16,'NO FRAME',color.alert,2,color.white);
 }
 return {png:s.png(),rows,found,loose};
}
const letters=d=>({32:'L',16:'B',8:'1',4:'2',2:'4',1:'8',.5:'16',.25:'32',.125:'64'})[printed(d)]??'?';
export const shortValue=n=>letters(n.d)+'.'.repeat(dots(n.d)??0);
function reading(s,c,i,x,w,line,g){
 // Notes at their scanned position, on a plain staff of the right clef.
 const m=c.measures[i],base=baseLine(m,m.clef),slots=[-99,-99,-99],k=2;
 for(const [j,n] of m.events.entries()){
   const p=notePoint(m.events,j,m.clef,base),X=x+Math.max(.02,Math.min(.98,p.u))*w;
   const all=n.r?[]:[n,...n.chord??[]],hue=n.grace||n.graces?color.blue:color.black;
   if(n.r)s.rect(X-5,line+1.5*g,10,g,color.gray);
   for(const t of all){
     const y=line+(4-(t.p-base)/2)*g;
     for(let q=line-g;q>=y-1;q-=g)s.rect(X-g*.9,q,g*1.8,1,color.gray);
     for(let q=line+5*g;q<=y+1;q+=g)s.rect(X-g*.9,q,g*1.8,1,color.gray);
     s.oval(X,y,g*.62,g*.45,hue,printed(n.d)>=4);
   }
   if(all.length&&n.d<8)s.rect(X+g*.55,line+(4-(Math.max(...all.map(t=>t.p))-base)/2)*g-2.6*g,2,2.6*g,hue);
   const start=levels(n).filter(t=>t[2]).map(t=>t[0]).join('/');
   const text=(start?'('+start+')':'')+(n.r?'r':all.map(t=>pitchName(t)).join('+'))+':'+shortValue(n)+(outgoingTie(n)?'~':'');
   const width=Sheet.width(text,k),at=Math.max(x+2,X-width/2);
   let slot=slots.findIndex(end=>end<at);if(slot<0)slot=slots.indexOf(Math.min(...slots));
   slots[slot]=at+width+4;
   s.text(at,line+9*g+slot*18,text,hue,k);
 }
}
function staffRow(s,x,w,line,g){for(let q=0;q<5;q++)s.rect(x,line+q*g,w,1,color.gray)}
const keyText=n=>n?Math.abs(n)+(n>0?'#':'b'):'0';
/** One system, or a part of it: source above, the current reading below. */
export function rowPicture(c,row,image,edited=new Set(),part='all'){
 let frames=printedFrames(c,row);
 const half=Math.ceil(frames.length/2),margin=row.space*2*image.h/image.w;
 let x0=Math.max(0,row.x-margin*3),x1=Math.min(1,row.end+margin*3);
 if(part!=='all'&&frames.length>1){
   // One measure of overlap, so that a mark at the seam is seen whole.
   if(part==='left'){frames=frames.slice(0,half+1);x1=Math.min(1,frames.at(-1).r.x+frames.at(-1).r.w+margin)}
   else{frames=frames.slice(Math.max(0,half-1));x0=Math.max(0,frames[0].r.x-margin)}
 }
 const W=1500,k=W/((x1-x0)*image.w),y0=Math.max(0,Math.min(row.from,row.top-7*row.space)),y1=Math.min(1,Math.max(row.to,row.top+11*row.space));
 const height=Math.min(620,(y1-y0)*image.h*k),scale=W/(x1-x0),g=11,top=50,line=top+height+74,s=new Sheet(W,line+9*g+62);
 s.image(image,x0*image.w,y0*image.h,(x1-x0)*image.w,height/k,0,top,k);
 ruler(s,x0,x1,0,scale,0);
 const findings=openFindings(c).measures;
 let last;
 for(const f of frames){
   const hue=tone(c,findings,edited,f.first),x=(f.r.x-x0)*scale,w=f.r.w*scale,m=c.measures[f.first];
   s.dash(x,top,height,hue);s.dash(x+w-2,top,height,hue);
   s.text(x+4,30,f.last>f.first?(f.first+1)+'-'+(f.last+1):f.first+1,hue,2);
   s.rect(x,line-1.5*g,2,7*g,hue);
   staffRow(s,x,w,line,g);
   const state=[m.staffKind??(m.cLine?'C'+m.cLine:m.clef?'F':'G'),keyText(m.fifths??0),m.meter].join(' ');
   if(state!==last)s.text(x+4,line-44,state,color.blue,2);last=state;
   if(f.last>f.first)s.text(x+w/2-50,line+1.2*g,'REST x'+(f.last-f.first+1),color.black,3,color.white);
   else reading(s,c,f.first,x,w,line,g);
 }
 return s.png();
}
/** The reading alone, for scores without a source and for trying an edit. */
export function notePicture(c,from,to,edited=new Set()){
 const g=11,cols=4,list=Array.from({length:to-from+1},(_,k)=>from-1+k),s=new Sheet(1500,Math.ceil(list.length/cols)*270);
 const findings=openFindings(c).measures;
 for(const [k,i] of list.entries()){
   const w=370,x=10+k%cols*w,line=Math.floor(k/cols)*270+95,m=c.measures[i];
   s.text(x+4,line-72,i+1,tone(c,findings,edited,i),2);
   s.text(x+90,line-72,[m.staffKind??(m.cLine?'C'+m.cLine:m.clef?'F':'G'),keyText(m.fifths??0),m.meter].join(' '),color.blue,2);
   staffRow(s,x,w,line,g);s.rect(x,line,2,4*g+1,color.black);s.rect(x+w-2,line,2,4*g+1,color.black);
   reading(s,c,i,x,w-10,line,g);
 }
 return s.png();
}
/** Close look at a few neighbouring measures, with room around them. */
export function closePicture(c,i,image){
 const r=c.measures[i].regions[0],pad=r.staffSpace*2*image.h/image.w,x0=Math.max(0,r.x-pad*2),x1=Math.min(1,r.x+r.w+pad*2);
 const y0=Math.max(0,r.y-r.staffSpace),y1=Math.min(1,r.y+r.h+r.staffSpace),k=Math.min(3,1200/((x1-x0)*image.w),760/((y1-y0)*image.h));
 const s=new Sheet((x1-x0)*image.w*k,(y1-y0)*image.h*k+28);
 s.image(image,x0*image.w,y0*image.h,(x1-x0)*image.w,(y1-y0)*image.h,0,28,k);
 ruler(s,x0,x1,0,image.w*k,0);
 for(const x of [r.x,r.x+r.w])s.dash((x-x0)*image.w*k,28,s.h-28,color.ok);
 return s.png();
}
export {permille};
