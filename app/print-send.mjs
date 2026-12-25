// 音と一緒にスマホへ送る、原譜のページの画像と小節の表を用意する。元の PDF は入れない。
import {openDocument} from './paper.mjs';
import {settle} from './engine-notation.mjs';
import {checkMap,formOf} from './print-map.mjs';
import {fullSide} from './print-pages.mjs';
import {helper,level,openPrint} from './print-view.mjs';
/** What the pictures of a piece may weigh, beside a PDF that goes along. The phone takes 16 MB in all. */
export const picturesMost=13*1048576;
const text=async b=>{const a=new Uint8Array(await b.arrayBuffer());let s='';for(let i=0;i<a.length;i+=32768)s+=String.fromCharCode(...a.subarray(i,i+32768));return btoa(s)};
let last=null; // the pictures made last: a version sent again has the same pages
/** api: compose(). music: the version that is sent; newest: whether it is the one of today. */
export async function picturesFor({api,file,piece,music,newest,room=picturesMost,say=()=>{}}){
 const got=await api('print',{piece});if(!got.pdf)return null;const now=settle(structuredClone(music)),form=formOf(now);
 let map=null;try{if(got.print?.form===form)map=checkMap(got.print.map)}catch{}
 // The places are worked out as on the screen, and kept there too. An older version goes without.
 if(!map&&newest){say('原譜の小節の場所を探しています');const p=await openPrint({api,id:piece,file,piece:()=>now,seek(){},told(){}});try{await p?.find();const x=p?.inspect();if(x?.form===form)map=x.map}finally{p?.close()}}
 const used=map?.systems.map(s=>s.page)??[],key=JSON.stringify([piece,got.source,map?.pages,used]);
 if(last?.key!==key){
   const d=await openDocument(new File([await file()],'原譜.pdf',{type:'application/pdf'})),h=helper(),pages=[];
   try{const from=used.length?Math.min(...used):0,to=used.length?Math.max(...used):Math.min(d.pages,60)-1;
     // Titles before the first system belong to the score; what follows the last one are the players' own sheets.
     for(let n=Math.max(0,from-2);n<=to;n++){say('原譜の画像を作っています　'+(pages.length+1)+' / '+(to-Math.max(0,from-2)+1));const c=await level(d,map?.pages[n],n,fullSide),b=await createImageBitmap(c);c.width=c.height=1;pages.push({n,...await h.ask({paper:b},[b])})}
   }finally{h.end();d.close()}
   last={key,pages};
 }
 const weigh=k=>last.pages.reduce((a,p)=>a+p.small.size+(k?p.full.size:0),0),close=weigh(true)<=room;if(!close&&weigh(false)>room)return null;
 const out=[];for(const p of last.pages)out.push({n:p.n,w:p.w,h:p.h,small:await text(p.small),...(close?{full:await text(p.full)}:{})});
 return {v:1,form,map,pages:out};
}
