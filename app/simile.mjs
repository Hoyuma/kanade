import {outgoingTie} from './rhythm.mjs';
// The sounding events always exist. The repeat is an optional engraving layer.
const content=m=>JSON.stringify(m.events,(k,v)=>['id','manual','u','beatPattern'].includes(k)?undefined:v);
const agrees=(m,s)=>s&&!s.layers&&!m.layers&&!s.restSpan&&!m.restSpan&&s.meter===m.meter&&
 (s.chromatic??0)===(m.chromatic??0)&&(s.fifths??0)===(m.fifths??0)&&content(m)===content(s);
// The source is group 1. Count complete groups, even across page breaks.
export function patternNumber(bars,i){
 const size=bars[i]?.pattern;
 if(!size)return;
 let first=i;
 while(first>0&&bars[first-1].pattern===size)first--;
 return (i-first)%size===0?2+(i-first)/size:undefined;
}
// Replacing an apparently empty rest must not discard a new kind of
// direction, annotation or manual placement when notation is extended.
const plainRest=n=>n.r&&Object.entries(n).every(([k,v])=>
 ['p','a','r','d','id'].includes(k)||v==null||v===''||v===false);
export function checkPattern(bars){
 for(const [i,m] of bars.entries()){
   if(m.events.some(n=>n.beatPattern!=null)){
     for(const [j,n] of m.events.entries())if(n.beatPattern!=null){
       const {a,b}=beatRange(m,j,n.beatPattern);
       if(m.pattern||content({events:m.events.slice(a,j)})!==content({events:m.events.slice(j,b)}))
         throw Error('第'+(i+1)+'小節の拍反復が元の音型と違います。先に反復を解除してください');
     }
   }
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
   if(m.pattern||s.events.some(n=>outgoingTie(n)||n.slur||n.slot)||outgoingTie(bars[i-count-1]?.events.at(-1)))
     throw Error('前後と接続しない音型を選択してください');
   if(!agrees(m,s)&&!m.events.every(plainRest))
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

// Count beats in the written meter. A compound beat is a dotted quarter.
function beatRange(m,j,count){
 const events=m.events;
 if(![1,2].includes(count)||m.layers||m.restSpan||m.pickup||!events[j]||m.meter.includes('+'))
   throw Error('単一声部の完全小節で1拍か2拍を指定してください');
 const unit=['6/8','9/8','12/8'].includes(m.meter)?3:8/Number(m.meter.split('/')[1]);
 const span=unit*count;
 let a=j,b=j,left=0,right=0;
 const size=n=>{if(n.tri||n.ratio||n.slot||n.slur||outgoingTie(n)||n.pair)throw Error('連符・接続線を含まない音型を選択してください');return n.d};
 while(a>0&&left<span)left+=size(events[--a]);
 while(b<events.length&&right<span)right+=size(events[b++]);
 if(left!==span||right!==span||outgoingTie(events[a-1])||events.slice(0,a).reduce((s,n)=>s+size(n),0)%unit)
   throw Error('反復元と反復先を拍の境界に揃えてください');
 return {a,b};
}
export function beatPattern(m,j,count){
 if(m.events[j]?.beatPattern){delete m.events[j].beatPattern;m.routeEdited=true;return}
 const {a,b}=beatRange(m,j,count),source=m.events.slice(a,j),dest=m.events.slice(j,b);
 if(m.pattern||dest.some(t=>t.beatPattern))throw Error('先に既存の反復を解除してください');
 if(content({events:source})!==content({events:dest})){
   if(!dest.every(plainRest))
      throw Error('音型が異なります。反復先には未編集の休符を選んでください');
   const notes=structuredClone(source);
   for(const n of notes){
     delete n.beatPattern;
     for(const t of [n,...n.chord??[]]){delete t.u;t.id='n-'+crypto.randomUUID()}
   }
   m.events.splice(j,b-j,...notes);
 }
 m.events[j].beatPattern=count;m.routeEdited=true;
}
export function beatStyles(m){
 const marks=new Map();
 for(const [j,n] of m.events.entries())if(n.beatPattern){
   const {b}=beatRange(m,j,n.beatPattern);
   // MusicXML beat-repeat represents one beat. Use a text direction for
   // a two-beat figure, keeping its complete sounding notes in either case.
   if(n.beatPattern===2)continue;
   for(const [at,type] of [[j,'start'],[b,'stop']])marks.set(at,(marks.get(at)??'')+
    '<attributes><measure-style><beat-repeat type="'+type+'"/></measure-style></attributes>');
 }
 return marks;
}
