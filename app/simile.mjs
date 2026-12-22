// The sounding events always exist. The repeat is an optional engraving layer.
const content=m=>JSON.stringify(m.events,(k,v)=>['id','manual','u'].includes(k)?undefined:v);
const agrees=(m,s)=>s&&!s.layers&&!m.layers&&!s.restSpan&&!m.restSpan&&s.meter===m.meter&&
 (s.chromatic??0)===(m.chromatic??0)&&(s.fifths??0)===(m.fifths??0)&&content(m)===content(s);
export function checkPattern(bars){
 for(const [i,m] of bars.entries()){
   const count=m.pattern;
   if(count==null)continue;
   if(![1,2,4].includes(count)||i<count||!agrees(m,bars[i-count]))throw Error('第'+(i+1)+'小節の反復元と内容が違います。先に省略を解除してください');
   if(i+1===bars.length||bars[i+1].pattern!==count){
     let first=i;while(first&&bars[first-1].pattern===count)first--;
     if((i-first+1)%count)throw Error('小節反復の範囲を確認してください');
   }
 }
}
export function pattern(bars,at,count){
 if(bars[at].pattern){
   const size=bars[at].pattern;
   let first=at;while(first&&bars[first-1].pattern===size)first--;
   for(let j=first;bars[j]?.pattern===size;j++){delete bars[j].pattern;bars[j].routeEdited=true}
   return;
 }
 if(![1,2,4].includes(count)||at<count||at+count>bars.length)throw Error('反復元と反復先の小節数が不足しています');
 const copies=[];
 for(let i=at;i<at+count;i++){
   const s=bars[i-count],m=bars[i];
   if(m.pattern||s.events.some(n=>n.tie||n.slur||n.slot)||bars[i-count-1]?.events.at(-1)?.tie)
     throw Error('前後と接続しない音型を選択してください');
   if(!agrees(m,s)&&m.events.some(n=>!n.r||n.manual||n.words||n.tempo||n.dyn||n.wedge||n.lyric))
     throw Error('反復先には空の小節か同じ音型を指定してください');
   const events=agrees(m,s)?m.events:structuredClone(s.events);
   if(events!==m.events)for(const n of events)for(const t of [n,...n.chord??[]]){
     delete t.u;t.id='n-'+crypto.randomUUID();
   }
   if(!agrees({...m,events},s))throw Error('拍子・調・声部・長休符を確認してください');
   copies.push({events,pattern:count,routeEdited:true});
 }
 copies.forEach((x,k)=>Object.assign(bars[at+k],x));
}
export function patternXML(prev,current){
 if(prev===current)return '';
 const tag=(type,value)=>'<measure-style><measure-repeat type="'+type+'">'+value+'</measure-repeat></measure-style>';
 return (prev?tag('stop',''):'')+(current?tag('start',current):'');
}
export function readPattern(m,prev){
 let current=prev;
 for(const el of m.querySelectorAll('attributes > measure-style > measure-repeat')){
   const type=el.getAttribute('type');
   if(type==='stop'&&current)current=undefined;
   else if(type==='start'&&!current&&['1','2','4'].includes(el.textContent.trim()))current=+el.textContent;
   else throw Error('小節反復の開始・終了を確認してください');
 }
 return current?{pattern:current}:{};
}
