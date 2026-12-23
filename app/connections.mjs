// A version-3 slur keeps the original primary endpoint. Additional
// endpoints are [type, number]. A close precedes a new open on one note.
const order=([a,i],[b,j])=>a===b?i-j:a==='stop'?-1:1;
export function slurs(n){
 if(!n.slur){
   if(n.slurNumber!=null||n.moreSlurs!=null)throw Error('スラーの端を確認してください');
   return [];
 }
 if(n.moreSlurs!=null&&(!Array.isArray(n.moreSlurs)||!n.moreSlurs.length||n.moreSlurs.length>31))
   throw Error('スラーの端点数を確認してください');
 const list=[[n.slur,n.slurNumber??1],...n.moreSlurs??[]];
 const seen=new Set();
 for(const item of list){
   if(!Array.isArray(item)||item.length!==2||!['start','stop'].includes(item[0])||
      !Number.isInteger(item[1])||item[1]<1||item[1]>16||seen.has(String(item)))
     throw Error('スラーの端点と番号（1〜16）を確認してください');
   seen.add(String(item));
 }
 return list.sort(order);
}
export function writeSlurs(n,list){
 const [primary,...others]=list.toSorted(order);
 if(primary)n.slur=primary[0];else delete n.slur;
 if(primary&&primary[1]!==1)n.slurNumber=primary[1];else delete n.slurNumber;
 if(others.length)n.moreSlurs=others;else delete n.moreSlurs;
}
export function removeSlur(a,b,number=1){
 const starts=slurs(a),stops=slurs(b);
 const keepStart=starts.filter(([type,id])=>type!=='start'||id!==number);
 const keepStop=stops.filter(([type,id])=>type!=='stop'||id!==number);
 if(keepStart.length===starts.length||keepStop.length===stops.length)throw Error('スラーの端を確認してください');
 writeSlurs(a,keepStart);
 writeSlurs(b,keepStop);
}
export function slurXML(n,renumber){
 return slurs(n).map(([type,id],i)=>{
   const number=renumber?.get(n)?.[i]??id;
   return '<slur type="'+type+'"'+(type==='start'&&n.slurSide?' placement="'+n.slurSide+'"':'')+(number===1&&n.slurNumber!==1?'':' number="'+number+'"')+'/>';
 }).join('');
}

export const hasSlur=n=>!!(n?.slur||n?.chord?.some(t=>t.slur));
// MusicXML pairs endpoints in document order, not musical order. A
// later chord tone can close a line *after* the new line has opened on
// the leading note. A backup can also interleave two equal numbers.
// Keep the stored, voice-local references untouched. Only change a
// conflicting number on export, and use it on the matching stop too.
// Earlier editions without member slurs retain their exact saved XML.
export function slurChannels(c){
 const rows=(bar,i)=>({1:bar,...c.measures?.[i]?.layers});
 if(!c.bars.some((bar,i)=>Object.values(rows(bar,i)).some(row=>row.some(n=>n.chord?.some(t=>t.slur)))))return;
 const occupied=new Set(),live=new Map(),result=new Map();
 for(const [i,bar] of c.bars.entries())for(const [v,row] of Object.entries(rows(bar,i))){
   for(const n of row)if(hasSlur(n))for(const t of [n,...n.chord??[]]){
     for(const [j,[type,local]] of slurs(t).entries()){
       const key=v+'-'+local;
       let queue=live.get(key);
       if(!queue)live.set(key,queue=[]);
       let number=local;
       if(type==='start'){
         if(occupied.has(local)){
           number=1;while(occupied.has(number))number++;
           if(number>16)throw Error('MusicXMLの同時スラーが16本を超えます。声部と端点の位置を確認してください');
         }
         queue.push(number);occupied.add(number);
       }else{
         number=queue.shift();
         if(!number)throw Error('MusicXMLのスラーの開始位置を確認してください');
         occupied.delete(number);
       }
       if(number!==local){
         if(!result.has(t))result.set(t,[]);
         result.get(t)[j]=number;
       }
     }
   }
 }
 if(occupied.size)throw Error('MusicXMLのスラーの終了位置を確認してください');
 return result;
}
// A chord is one instant. A close on a later-written tone precedes any
// re-use of the same number at that instant, even on the leading note.
// Member zero denotes the leading tone; the UI uses this same ordering.
export function slurPoints(n){
 const list=slurs(n).map(([type,id])=>[type,id,0,n]);
 for(const [i,t] of (n.chord??[]).entries())
   for(const [type,id] of slurs(t))list.push([type,id,i+1,t]);
 return list.sort(order);
}
export function readSlurs(el,n){
 const list=[];
 for(const tag of el.querySelectorAll('slur')){
   const type=tag.getAttribute('type'),num=tag.getAttribute('number')??'1';
   if(tag.parentElement.localName!=='notations'||tag.parentElement.parentElement!==el||
      !['start','stop','continue'].includes(type)||!/^\+?\d+$/.test(num)||+num<1||+num>16)
     throw Error('スラーの位置と番号を原文で確認してください');
   const side=tag.getAttribute('placement');
   if(type==='start'&&['above','below'].includes(side))n.slurSide=side;
   if(type!=='continue')list.push([type,+num]);
 }
 if(list.length)writeSlurs(n,list);
}
