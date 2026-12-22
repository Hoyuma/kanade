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
export function slurXML(n){
 return slurs(n).map(([type,id])=>'<slur type="'+type+'"'+(id===1&&n.slurNumber!==1?'':' number="'+id+'"')+'/>').join('');
}
