// A synthetic scan with known music, and a faulty reading of it.
import {createScore,validate} from '../app/document.mjs';
import {region} from '../app/alignment.mjs';
import {tone,study} from '../app/score.mjs';

const W=1654,H=2339,space=15,left=130,wide=1390;
export const rows=4,cols=4;
const topOf=r=>330+r*420;
/** 16 measures, four on each system, drawn as plain staves and note heads. */
export function truth(){
 const bars=Array.from({length:rows*cols},(_,i)=>study()[i%8].map((n,k)=>({...tone(30+(i*3+k*2)%8,n.d,n.r)})));
 return createScore({title:'合成校訂曲',part:'Vn',genre:'',concert:'',bass:false,bars});
}
export function drawPage(c){
 const gray=new Uint8Array(W*H).fill(255);
 const box=(x,y,w,h)=>{for(let j=Math.round(y);j<y+h;j++)gray.fill(0,j*W+Math.round(x),j*W+Math.round(x+w))};
 for(let r=0;r<rows;r++){
   const top=topOf(r);
   for(let k=0;k<5;k++)box(left,top+k*space,wide,2);
   for(let k=0;k<=cols;k++)box(left+k*wide/cols-(k===cols?2:0),top,3,4*space+2);
   for(let k=0;k<cols;k++){
     const x=left+k*wide/cols,w=wide/cols;let at=0;
     for(const n of c.bars[r*cols+k]){
       const cx=x+w*(.08+.9*at/8),cy=top+(4-(n.p-30)/2)*space;at+=n.d;
       if(n.r){box(cx,top+1.5*space,8,space);continue}
       for(let j=-6;j<=6;j++)for(let i=-9;i<=9;i++)if((i/9)**2+(j/6)**2<=1&&!(n.d>=4&&(i/6)**2+(j/3)**2<1))box(cx+i,cy+j,1,1);
       if(n.d<8)box(cx+8,cy-38,2,38);
     }
   }
 }
 return {w:W,h:H,gray};
}
export const frameOf=(r,k,n=1)=>({...region({page:1,x:(left+k*wide/cols)/W,y:(topOf(r)-5*space)/H,w:n*wide/cols/W,h:14*space/H,staffTop:topOf(r)/H,staffSpace:space/H},'scan'),manual:true});
/** What a recogniser might have made of it. Position in truth is noted. */
export function faulty(){
 const c=truth();
 c.sourceId='s-synthetic';c.sourceHash='0'.repeat(64);c.file={name:'synthetic.pdf',size:1};
 c.measures.forEach((m,i)=>{m.regions=[frameOf(Math.floor(i/cols),i%cols)]});
 const [r,k]=[1,1];
 // Bar line missed: truth 6 and 7 became one measure.
 c.measures[5].regions=[frameOf(r,k,2)];c.measures.splice(6,1);
 // A bar line invented inside truth 10 (now at 8).
 const m=c.measures[8],extra=structuredClone(m);
 extra.id='m-extra';extra.events=structuredClone(c.measures[0].events).map((n,i)=>({...n,id:'n-extra'+i}));
 const f=frameOf(2,1);m.regions=[{...f,w:f.w*.55}];extra.regions=[{...f,x:f.x+f.w*.55,w:f.w*.45}];
 c.measures.splice(9,0,extra);
 // Truth 16, the last on the page, was not framed at all.
 c.measures.pop();
 // One wrong pitch in truth 2.
 const wrong=c.measures[1].events.find(n=>!n.r);wrong.p+=1;
 c.measures.forEach((m,i)=>m.number=String(i+1));
 return validate(c);
}
