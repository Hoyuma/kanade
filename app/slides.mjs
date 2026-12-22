// The line belongs to the source note, never to an arbitrary next visit.
// A physical bar boundary has a distinct XML number per voice. Preserve the
// unnumbered slides and number 1 glissandi of older intra-bar editions.
export const slides=n=>!!n?.glide||n?.delivery==='slide';
export function validSlides(rows,i,attributes,pitch){
 const row=rows[i],start=row.at(-1);
 if(row.some((n,j)=>n.glide&&(n.tie||n.chord?.length||j+1<row.length&&(row[j+1].r||row[j+1].chord?.length))))return false;
 if(!slides(start))return true;
 const target=rows[i+1]?.[0],prior=row.at(-2)??rows[i-1]?.at(-1);
 if(!target||prior?.tie||prior?.chord?.some(t=>t.tie)||start.tie||[start,target].some(n=>
   n.r||n.cue||n.slot||n.chord?.length||n.drum!=null||n.pair||n.overtone||n.tremolo||n.roll||n.trillPhase||
   n.grace||n.graces||n.ornament||n.effect==='harmonics'||n.effect==='tremolo'||n.art==='trill'||n.extraArts?.includes('trill')))return false;
 if(start.delivery==='slide'&&start.string&&
    (attributes[i]?.tuning?.[start.string-1]??null)!==(attributes[i+1]?.tuning?.[start.string-1]??null))return false;
 const sounding=(n,k)=>pitch(n)+12*(n.octave??0)+(attributes[k]?.chromatic??0);
 return sounding(start,i)!==sounding(target,i+1);
}
const row=(m,v)=>v==='1'?m?.events:m?.layers?.[v];
// A paste, deletion, split or voice change must not reattach a line to
// an unrelated attack. Remove the line explicitly before replacing either end.
export function checkSlideEdits(measures,before){
 const expected=new Map();
 for(const [i,m] of before.entries())for(const [v,events] of Object.entries({1:m.events,...m.layers})){
   for(const [j,n] of events.entries())if(slides(n)){
     const target=events[j+1]??row(before[i+1],v)?.[0];
     expected.set(n.id,{i,v,to:target?.id});
   }
 }
 if(!expected.size)return;
 for(const [i,m] of measures.entries())for(const [v,events] of Object.entries({1:m.events,...m.layers})){
   for(const [j,n] of events.entries()){
     const edge=expected.get(n.id);
     if(edge&&edge.v===v&&edge.to===(events[j+1]??row(measures[i+1],v)?.[0])?.id)expected.delete(n.id);
   }
 }
 for(const {i} of expected.values()){
   throw Error('第'+(i+1)+'小節のグリッサンド・スライドの両端を維持できません。先に始点で解除してください');
 }
}
// Only immediate, numbered start → stop pairs can be played faithfully.
// End and restart may coexist on a single attack.
export function readSlideEnds(el,pending){
 let opening,closing;
 for(const item of el.querySelectorAll('glissando,slide')){
   if(item.parentNode.localName!=='notations'||item.parentNode.parentNode!==el||
       item.textContent.trim()||item.children.length||
       item.hasAttribute('line-type')&&item.getAttribute('line-type')!=='solid'||
       ['accelerate','beats','first-beat','last-beat','dash-length','space-length','glissando-text'].some(name=>item.hasAttribute(name)))
     throw Error('滑奏線の位置・文字・線種・速度指定を原文で確認してください');
   const type=item.getAttribute('type'),number=(item.getAttribute('number')??'1').trim();
   if(!/^\+?\d+$/.test(number)||+number<1||+number>16||
      (type==='start'?opening:type==='stop'?closing:true))throw Error('滑奏線の種類・番号・重複を確認してください');
   const key=item.localName+':'+Number(number);
   if(type==='start')opening=key;
   else closing=key;
 }
 if(closing!==pending)throw Error('グリッサンド・スライドの両端と番号を確認してください');
 return opening;
}
