// Explicit correction revisions only. No redo stack, user, device or timing data.
export const draftBytes=262144;
const allowed=(op,v)=>{
 switch(op){
   case 'step':return Math.abs(v)===1&&typeof v==='number';
   case 'length':return [8,4,2,1,.5].includes(v);
   case 'alter':return [-1,-.5,0,.5,1].includes(v);
   case 'stack':return Number.isInteger(v)&&v>=1&&v<=7;
   case 'count':case 'place':return Number.isInteger(v)&&v>=0&&v<=4096;
   case 'harmony':case 'figures':case 'lyric':return typeof v==='string'&&v.length<=256&&!/[\x00-\x1f]/.test(v);
   default:return ['approveGap','restore','silence','rest','hammer','pull','cross','arpeggio'].includes(op)&&v===0;
 }
};
// A reset discards the earlier edits on that measure. Never transmit
// superseded text. Keep the clearing edit when the original carried text.
export function compactChanges(history){
 const reset=new Set(),rests=new Set(),texts=new Set(),result=[];
 for(let n=history.length-1;n>=0;n--){
   const item=history[n],[i,j,op]=item;
   if(reset.has(i))continue;
   if(op==='restore'){reset.add(i);continue}
   if(rests.has(i)&&op!=='count')continue;
   if(op==='silence')rests.add(i);
   if(['lyric','figures','harmony'].includes(op)){
     const key=[i,j,op].join('/');
     if(texts.has(key))continue;
     texts.add(key);
   }
   result.push(op==='silence'?[i,0,op,0]:item);
 }
 return result.reverse();
}
export function sharedDraft(value){
 const {format,position,history}=value;
 if(format!==1||!Number.isInteger(position)||position<0||position>=512||!Array.isArray(history)||!history.length||history.length>4096||
   history.some(item=>{
     if(!Array.isArray(item)||item.length!==4)return true;
     const [i,j,op,v]=item;
     return !Number.isInteger(i)||i<0||i>=512||!Number.isInteger(j)||j<0||j>=4096||!allowed(op,v);
   }))throw Error('下書きの形式または編集数を確認してください。共有は4096件までです。');
 const touched=new Set();
 for(const [i,j,op] of history){
   if(['lyric','figures','harmony'].includes(op))touched.add(i);
   else if((touched.has(i)&&op!=='approveGap')||(op==='silence'&&j!==0))throw Error('校訂の文字と音の対応を確認してください。');
 }
 if(compactChanges(history).length!==history.length)throw Error('共有する修正内容を確認してください。');
 const clean={format,position,history};
 if(new TextEncoder().encode(JSON.stringify(clean)).length>draftBytes)throw Error('共有の上限は256 KiBです。端末の下書きを利用してください。');
 return clean;
}
