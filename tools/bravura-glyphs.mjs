// Regenerate app/signs.mjs from the bundled Bravura font (SIL OFL 1.1).
// Outlines keep engraved signs at their SMuFL size in saved SVG and print PDF,
// where a web font is not available.   node tools/bravura-glyphs.mjs
import {readFileSync,writeFileSync} from 'node:fs';
import {brotliDecompressSync} from 'node:zlib';

const names={
 flat:0xe260,natural:0xe261,sharp:0xe262,doubleSharp:0xe263,doubleFlat:0xe264,
 accentAbove:0xe4a0,accentBelow:0xe4a1,staccatoAbove:0xe4a2,staccatoBelow:0xe4a3,tenutoAbove:0xe4a4,tenutoBelow:0xe4a5,
 staccatissimoAbove:0xe4a6,staccatissimoBelow:0xe4a7,marcatoAbove:0xe4ac,marcatoBelow:0xe4ad,portatoAbove:0xe4b2,portatoBelow:0xe4b3,
 stressAbove:0xe4b6,stressBelow:0xe4b7,unstressAbove:0xe4b8,unstressBelow:0xe4b9,
 fermata:0xe4c0,fermataShort:0xe4c4,fermataLong:0xe4c6,breath:0xe4ce,caesura:0xe4d1,
 trill:0xe566,turn:0xe567,turnInverted:0xe568,prall:0xe56c,mordent:0xe56d,
 downBow:0xe610,upBow:0xe612,p:0xe520,m:0xe521,f:0xe522,r:0xe523,s:0xe524,z:0xe525,n:0xe526,
 flag1Up:0xe240,flag1Down:0xe241,flag2Up:0xe242,flag2Down:0xe243,flag3Up:0xe244,flag3Down:0xe245,flag4Up:0xe246,flag4Down:0xe247,
 metNote:0xeca5,pedal:0xe650,pedalUp:0xe655
};
const file=readFileSync('app/bravura.woff2');
const count=file.readUInt16BE(12),packed=file.readUInt32BE(20);
let at=48;
const base128=()=>{let v=0;for(let i=0;i<5;i++){const b=file[at++];v=v*128+(b&127);if(!(b&128))return v}throw Error('base128')};
const known='cmap head hhea hmtx maxp name OS/2 post cvt fpgm glyf loca prep CFF VORG EBDT EBLC gasp hdmx kern LTSH PCLT VDMX vhea vmtx BASE GDEF GPOS GSUB'.split(' ');
const tables={};
let offset=0;
for(let i=0;i<count;i++){
 const flag=file[at++],tag=(flag&63)===63?file.toString('latin1',at,at+=4):known[flag&63];
 const size=base128(),transform=flag>>6;
 const stored=(tag==='glyf'||tag==='loca')?transform!==3:transform!==0;
 const length=stored?base128():size;
 tables[tag.trim()]=[offset,length];offset+=length;
}
const data=brotliDecompressSync(file.subarray(at,at+packed));
const table=tag=>data.subarray(tables[tag][0],tables[tag][0]+tables[tag][1]);
if(!tables.CFF)throw Error('CFF outlines expected');

const cmap=table('cmap'),gids=new Map();
for(let i=0;i<cmap.readUInt16BE(2);i++){
 const p=cmap.readUInt32BE(8+8*i);
 if(cmap.readUInt16BE(p)===12)for(let k=0;k<cmap.readUInt32BE(p+12);k++){
   const q=p+16+12*k,[a,b,g]=[0,4,8].map(d=>cmap.readUInt32BE(q+d));
   for(let u=a;u<=b;u++)gids.set(u,g+u-a);
 }else if(cmap.readUInt16BE(p)===4){
   const n=cmap.readUInt16BE(p+6)/2;
   for(let k=0;k<n;k++){
     const end=cmap.readUInt16BE(p+14+2*k),start=cmap.readUInt16BE(p+16+2*n+2*k),delta=cmap.readUInt16BE(p+16+4*n+2*k),r=p+16+6*n+2*k,ro=cmap.readUInt16BE(r);
     for(let u=start;u<=end&&u<65535;u++){
       const g=ro?cmap.readUInt16BE(r+ro+2*(u-start)):u;
       if(g&&!gids.has(u))gids.set(u,ro?(g+delta)&65535:(g+delta)&65535);
     }
   }
 }
}
const cff=table('CFF');
function index(p){
 const n=cff.readUInt16BE(p);
 if(!n)return {items:[],end:p+2};
 const size=cff[p+2],off=k=>cff.readUIntBE(p+3+k*size,size),base=p+2+(n+1)*size;
 return {items:Array.from({length:n},(_,k)=>cff.subarray(base+off(k),base+off(k+1))),end:base+off(n)};
}
function dict(b){
 const out={},stack=[];
 for(let i=0;i<b.length;){
   const v=b[i++];
   if(v<=21){out[v===12?1200+b[i++]:v]=stack.splice(0)}
   else if(v===28){stack.push(b.readInt16BE(i));i+=2}
   else if(v===29){stack.push(b.readInt32BE(i));i+=4}
   else if(v===30){let s='';for(let done=false;!done;){const x=b[i++];for(const h of [x>>4,x&15]){if(h===15){done=true;break}s+=['0','1','2','3','4','5','6','7','8','9','.','E','E-','','-'][h]}}stack.push(+s)}
   else if(v<=246)stack.push(v-139);
   else if(v<=250)stack.push((v-247)*256+b[i++]+108);
   else stack.push(-(v-251)*256-b[i++]-108);
 }
 return out;
}
const tops=index(index(cff[2]).end),strings=index(tops.end),globals=index(strings.end).items;
const top=dict(tops.items[0]),chars=index(top[17][0]).items;
const [size,start]=top[18],local=dict(cff.subarray(start,start+size));
const locals=local[19]?index(start+local[19][0]).items:[];
const bias=list=>list.length<1240?107:list.length<33900?1131:32768;
function outline(code){
 const stack=[];let x=0,y=0,hints=0,open=false,d='',first=true;
 const box=[1e9,1e9,-1e9,-1e9];
 const see=(a,b)=>{box[0]=Math.min(box[0],a);box[1]=Math.min(box[1],b);box[2]=Math.max(box[2],a);box[3]=Math.max(box[3],b)};
 const move=(dx,dy)=>{if(open)d+='Z';open=true;x+=dx;y+=dy;d+='M'+x+' '+y;see(x,y)};
 const line=(dx,dy)=>{x+=dx;y+=dy;d+='L'+x+' '+y;see(x,y)};
 const curve=(a,b,c,e,f,g)=>{const p=[x+a,y+b];const q=[p[0]+c,p[1]+e];x=q[0]+f;y=q[1]+g;d+='C'+p+' '+q+' '+x+' '+y;see(...p);see(...q);see(x,y)};
 const width=odd=>{if(first&&odd)stack.shift();first=false};
 function run(b){
   for(let i=0;i<b.length;){
     const v=b[i++];
     if(v>=32||v===28){
       if(v===28){stack.push(b.readInt16BE(i));i+=2}
       else if(v<=246)stack.push(v-139);
       else if(v<=250)stack.push((v-247)*256+b[i++]+108);
       else if(v<=254)stack.push(-(v-251)*256-b[i++]-108);
       else{stack.push(b.readInt32BE(i)/65536);i+=4}
       continue;
     }
     switch(v){
     case 1:case 3:case 18:case 23:width(stack.length%2);hints+=stack.length/2;stack.length=0;break;
     case 19:case 20:width(stack.length%2);hints+=stack.length/2;stack.length=0;i+=Math.ceil(hints/8);break;
     case 21:width(stack.length>2);move(stack[0],stack[1]);stack.length=0;break;
     case 22:width(stack.length>1);move(stack[0],0);stack.length=0;break;
     case 4:width(stack.length>1);move(0,stack[0]);stack.length=0;break;
     case 5:while(stack.length)line(...stack.splice(0,2));break;
     case 6:case 7:{let h=v===6;for(const s of stack.splice(0)){h?line(s,0):line(0,s);h=!h}break}
     case 8:while(stack.length)curve(...stack.splice(0,6));break;
     case 24:while(stack.length>2)curve(...stack.splice(0,6));line(...stack.splice(0,2));break;
     case 25:while(stack.length>6)line(...stack.splice(0,2));curve(...stack.splice(0,6));break;
     case 26:{let dx=stack.length%4?stack.shift():0;while(stack.length){const [a,b,c,e]=stack.splice(0,4);curve(dx,a,b,c,0,e);dx=0}break}
     case 27:{let dy=stack.length%4?stack.shift():0;while(stack.length){const [a,b,c,e]=stack.splice(0,4);curve(a,dy,b,c,e,0);dy=0}break}
     case 30:case 31:{let h=v===31;while(stack.length>=4){const [a,b,c,e]=stack.splice(0,4),last=stack.length===1?stack.pop():0;h?curve(a,0,b,c,last,e):curve(0,a,b,c,e,last);h=!h}break}
     case 10:run(locals[stack.pop()+bias(locals)]);break;
     case 29:run(globals[stack.pop()+bias(globals)]);break;
     case 11:return;
     case 14:if(open)d+='Z';open=false;stack.length=0;return;
     case 12:{const op=b[i++],s=stack.splice(0);
       if(op===35){curve(...s.slice(0,6));curve(...s.slice(6,12))}
       else if(op===34){curve(s[0],0,s[1],s[2],s[3],0);curve(s[4],0,s[5],-s[2],s[6],0)}
       else if(op===36){curve(s[0],s[1],s[2],s[3],s[4],0);curve(s[5],0,s[6],s[7],s[8],-(s[1]+s[3]+s[7]))}
       else if(op===37){const dx=s[0]+s[2]+s[4]+s[6]+s[8],dy=s[1]+s[3]+s[5]+s[7]+s[9];curve(...s.slice(0,6));Math.abs(dx)>Math.abs(dy)?curve(...s.slice(6,10),s[10],-dy):curve(...s.slice(6,10),-dx,s[10])}
       else throw Error('escape '+op);break}
     default:throw Error('operator '+v);
     }
   }
 }
 run(chars[code]);
 return [d,box.map(Math.round)];
}
const em=table('head').readUInt16BE(18);
if(em!==1000)throw Error('1000 units per em expected');
const out=Object.entries(names).map(([name,code])=>{
 if(!gids.has(code))throw Error('missing '+name);
 const [d,box]=outline(gids.get(code));
 return ' '+name+':'+JSON.stringify([...box,d]);
});
writeFileSync('app/signs.mjs','// Generated by tools/bravura-glyphs.mjs from Bravura under SIL OFL 1.1. See BRAVURA-LICENSE.txt.\n'+
 '// [left, bottom, right, top, outline] in 1/250 staff spaces, y upwards.\nexport default {\n'+out.join(',\n')+'\n};\n');
console.log(out.length+' signs, '+readFileSync('app/signs.mjs').length+' bytes');
