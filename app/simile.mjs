import {outgoingTie} from './rhythm.mjs';
// The sounding events always exist. The repeat is an optional engraving layer.
const content=m=>JSON.stringify(m.events.map(n=>n.r?{...n,p:0,a:0}:n),(k,v)=>['id','manual','u','beatPattern','motif'].includes(k)?undefined:v);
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
   let covered=0;
   for(const [j,n] of m.events.entries())if(n.motif!=null){
     const count=n.motif;
     if(!Number.isSafeInteger(count)||count<1||count>512)throw Error('音型反復の音数を確認してください');
     const prior=j===0?bars[i-1]:m,stop=j||prior?.events.length;
     const source=prior?.events.slice(stop-count,stop),target=m.events.slice(j,j+count);
     if(!source||stop<count||target.length!==count||
        j<covered||!compatible(prior,m)||!plainFigure(source)||!plainFigure(target)||
        outgoingTie(prior.events[stop-count-1])||content({events:source})!==content({events:target}))
       throw Error('第'+(i+1)+'小節の音型と反復元を確認してください');
     covered=j+count;
   }
   if(Object.values(m.layers??{}).some(bar=>bar.some(n=>n.motif!=null)))throw Error('声部1の音型を選択してください');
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
   if(m.pattern||s.events.some(n=>n.motif)||s.events.some(n=>outgoingTie(n)||n.slur||n.slot)||outgoingTie(bars[i-count-1]?.events.at(-1)))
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
 if(m.pattern||m.events.some(t=>t.motif)||dest.some(t=>t.beatPattern))throw Error('先に既存の反復を解除してください');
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

const compatible=(a,b)=>[a,b].every(m=>!m.pattern&&!m.restSpan&&!m.layers&&!m.pickup&&
 !m.events.some(e=>e.beatPattern))&&a.meter===b.meter&&(a.chromatic??0)===(b.chromatic??0)&&
 (a.fifths??0)===(b.fifths??0);
const plainFigure=notes=>notes.some(n=>!n.r)&&notes.every(n=>!n.slot&&!n.tri&&!n.ratio&&!n.pair&&
 !outgoingTie(n)&&!n.slur&&!n.glide&&!n.beam&&!n.cue&&!n.lyric&&!n.tempo&&!n.metric&&!n.soundName&&
 !n.systemText&&!n.systemLine&&!n.staffLine&&!n.words&&!n.wedge&&!n.curve&&!n.pedal);

// Repeat the selected figure immediately after the selection. A marker
// stores the event count. The actual sounding notes remain independent.
export function repeatFigure(bars,at,j,selected,allowRests=(_,rests)=>rests.every(plainRest)){
 const bar=bars[at],current=bar.events[j];
 if(current.motif){
   delete current.motif;bar.routeEdited=true;
   return [at,j];
 }
 if(!selected?.length)throw Error('範囲選択で反復元の音型を選んでください');
 const first=bar.events.indexOf(selected[0]),stop=first+selected.length;
 const to=at+Number(stop===bar.events.length),start=to===at?stop:0,dest=bars[to];
 if(first<0||!dest||selected.length>512||selected.some((n,k)=>n!==bar.events[first+k])||
    !compatible(bar,dest)||!plainFigure(selected)||outgoingTie(bar.events[first-1])||bar.events[first-1]?.glide)
   throw Error('同じ小節の、接続や演奏指示を含まない音型を選んでください');
 const span=selected.reduce((s,n)=>s+n.d,0);
 let end=start,d=0;
 while(end<dest.events.length&&d<span)d+=dest.events[end++].d;
 const target=dest.events.slice(start,end);
 if(d!==span||target.some(n=>n.motif))throw Error('反復先の長さを音型に合わせてください');
 const copy=content({events:selected})!==content({events:target});
 if(copy){
   if(!target.every(n=>plainRest({...n,manual:false}))||!allowRests(to,target))
     throw Error('反復先は同じ音型か未編集の休符にしてください');
 }
 const notes=structuredClone(copy?selected:target);
 if(copy)for(const n of notes){
   delete n.motif;
   for(const t of [n,...n.chord??[]]){delete t.u;t.id='n-'+crypto.randomUUID()}
 }
 notes[0].motif=notes.length;
 const events=dest.events.toSpliced(start,target.length,...notes);
 const next={...dest,events};
 checkPattern(bars.with(to,next));
 dest.events=events;dest.routeEdited=true;
 return [to,start];
}
