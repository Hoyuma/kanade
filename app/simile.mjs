import {outgoingTie,add,length,total,nestedValid} from './rhythm.mjs';
// The sounding events always exist. The repeat is an optional engraving layer.
const content=m=>JSON.stringify(m.events.map(n=>n.r?{...n,p:0,a:0}:n),(k,v)=>['id','manual','u','beatPattern','motif'].includes(k)?undefined:v);
const rows=m=>({1:m.events,...m.layers});
const hasFigure=m=>Object.values(rows(m)).some(row=>row.some(n=>n.motif||n.beatPattern));
const lane=(m,v)=>v===1?m.events:m.layers?.[v];
const equalRow=(a,b)=>a&&b&&content({events:a})===content({events:b});
const agrees=(m,s)=>s&&!m.free&&!s.free&&s.timeSymbol===m.timeSymbol&&!s.restSpan&&!m.restSpan&&s.meter===m.meter&&
 (s.pickup??0)===(m.pickup??0)&&
 (s.chromatic??0)===(m.chromatic??0)&&(s.fifths??0)===(m.fifths??0)&&[1,2,3,4].every(v=>{
   const a=rows(m)[v],b=rows(s)[v];
   return a===b||equalRow(a,b);
 });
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
function connected(bars,i){
 const previous=bars[i-1];
 return Object.values(rows(bars[i])).some(row=>row.some(n=>outgoingTie(n)||n.slur||n.slot||n.glide))||
   previous&&Object.values(rows(previous)).some(row=>outgoingTie(row.at(-1))||row.at(-1)?.glide);
}
// Old drafts may have been saved after connecting a repeat to its
// neighbour. Leave those readable and reject changes to such connections
// until the user has removed the repeat or disconnected the notes.
const linked=n=>outgoingTie(n)||!!n?.glide;
function crossingNotes(bars){
 const edges=new Set();
 function inspect(i,id,voice){
   const prev=bars[i-1];
   if(!prev)return;
   for(const [v,row] of Object.entries(rows(prev))){
     if(voice&&v!==voice)continue;
     const n=row.at(-1);
     if(!linked(n))continue;
     if(n.tie||n.glide)edges.add(JSON.stringify([id,v,n.id,!!n.tie,!!n.glide]));
     for(const t of n.chord??[])if(t.tie)edges.add(JSON.stringify([id,v,t.id]));
   }
 }
 for(const [i,m] of bars.entries()){
   if(m.pattern){
     inspect(i-m.pattern,m.id);
     inspect(i,m.id);
     inspect(i+1,m.id);
   }
   for(const [voice,events] of Object.entries(rows(m))){
     for(const [j,n] of events.entries()){
       if(n.motif){
         const src=i-Number(!j);
         const row=rows(bars[src])[voice],start=(j||row.length)-n.motif;
         if(!start)inspect(src,n.id,voice);
         else if(row[start-1]?.glide)edges.add(JSON.stringify([n.id,'glide',row[start-1].id]));
       }
       if(n.beatPattern){
         const {a,b}=beatRange(m,j,n.beatPattern,events);
         if(!a)inspect(i,n.id,voice);
         for(const t of events.slice(Math.max(0,a-1),b))if(t.glide)
           edges.add(JSON.stringify([n.id,'glide',t.id]));
       }
     }
   }
 }
 return edges;
}
export function checkPatternEdit(bars,before){
 const edges=crossingNotes(bars);
 if(!edges.size)return;
 const old=crossingNotes(before);
 for(const k of edges)if(!old.has(k))throw Error('反復元と前後の接続を確認してください');
}
export function checkPattern(bars){
 for(const [i,m] of bars.entries()){
   for(const [v,events] of Object.entries(rows(m))){
     let covered=0;
     for(const [j,n] of events.entries()){
       if(n.motif!=null){
         const count=n.motif;
         if(!Number.isSafeInteger(count)||count<1||count>512)throw Error('音型反復の音数を確認してください');
         const prior=j===0?bars[i-1]:m,row=prior&&rows(prior)[v],stop=j||row?.length;
         const source=row?.slice(stop-count,stop),target=events.slice(j,j+count);
         if(!source||stop<count||target.length!==count||j<covered||!compatible(prior,m,+v)||
            !plainFigure(source)||!plainFigure(target)||outgoingTie(row[stop-count-1])||
            content({events:source})!==content({events:target}))
           throw Error('第'+(i+1)+'小節の声部'+v+'の音型と反復元を確認してください');
         covered=j+count;
       }
       if(n.beatPattern!=null){
         const {a,b}=beatRange(m,j,n.beatPattern,events);
         if(m.pattern||content({events:events.slice(a,j)})!==content({events:events.slice(j,b)}))
           throw Error('第'+(i+1)+'小節の拍反復が元の音型と違います。先に反復を解除してください');
         covered=b;
       }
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
function duplicateRow(source){
 const copy=structuredClone(source);
 for(const n of copy)for(const t of [n,...n.chord??[]]){
   delete t.u;t.id='n-'+crypto.randomUUID();
 }
 return copy;
}
export function pattern(bars,at,count,notes=[]){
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
   const origin=rows(s),target=rows(m),layers={...m.layers};
   if(m.pattern||connected(bars,i-count)||connected(bars,i)||hasFigure(s))
     throw Error('前後と接続しない音型を選択してください');
   if(Object.keys(target).some(v=>!origin[v])||hasFigure(m))
     throw Error('反復先の声部と反復記号を確認してください');
   // Only add a missing voice when it has never been manually cleared.
   // Keep the identities and placements of all matching target events.
   let events=m.events,added=false;
   for(const [v,row] of Object.entries(origin)){
     const old=target[v];
     if(equalRow(row,old))continue;
     if(old&&(!old.every(plainRest)||notes.some(mark=>mark.noteId&&old.some(n=>n.id===mark.noteId)))||
        v!=='1'&&m.voicesEdited)
       throw Error('反復先には未編集の休符か同じ音型を指定してください');
     if(v==='1')events=duplicateRow(row);
     else{layers[v]=duplicateRow(row);added=true}
   }
   const copy={events,pattern:count,routeEdited:true,...(added?{layers,voicesEdited:true}:{})};
   if(!agrees({...m,...copy},s))throw Error('拍子・調・声部・長休符を確認してください');
   copies.push(copy);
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
function beatRange(m,j,count,events=m.events){
 if(![1,2].includes(count)||m.free||events?.some(n=>n.inline)||m.restSpan||m.pickup||!events?.[j]||m.meter.includes('+'))
   throw Error('完全小節で1拍か2拍を指定してください');
 const unit=['6/8','9/8','12/8'].includes(m.meter)?3:8/Number(m.meter.split('/')[1]);
 const span=unit*count;
 let a=j,b=j,left=[0,1],right=[0,1];
 while(a>0&&2*left[0]<span*left[1])left=add(left,length(events[--a]));
 while(b<events.length&&2*right[0]<span*right[1])right=add(right,length(events[b++]));
 const [num,den]=total(events.slice(0,a)),notes=events.slice(a,b);
 if(2*left[0]!==span*left[1]||2*right[0]!==span*right[1]||(2*num)%(unit*den))
   throw Error('反復元と反復先を拍の境界に揃えてください');
 if(outgoingTie(events[a-1])||notes.some(n=>n.slot||n.slur||outgoingTie(n)||n.pair)||
    !wholeGroups(events.slice(a,j))||!wholeGroups(events.slice(j,b)))
   throw Error('連符の途中や接続線を含まない音型を選択してください');
 return {a,b};
}
export function beatPattern(m,j,count,marks=[],previous,voice=1,allowEdited){
 const events=lane(m,voice);
 if(events?.[j]?.beatPattern){delete events[j].beatPattern;m.routeEdited=true;return}
 if(!events)throw Error('声部に音符を入力してください');
 const {a,b}=beatRange(m,j,count,events),source=events.slice(a,j),dest=events.slice(j,b);
 if(linked(a?events[a-1]:previous)||source.some(n=>n.glide)||dest.some(n=>n.glide))throw Error('前後と接続しない音型を選択してください');
 // Older scores can contain overlapping but identical figures. Allow
 // reopening/removal, but do not create a second mark inside one.
 if(m.pattern||events.some(t=>t.motif)||dest.some(t=>t.beatPattern)||
    events.slice(0,j).some((t,k)=>t.beatPattern&&beatRange(m,k,t.beatPattern,events).b>j))throw Error('先に既存の反復を解除してください');
 if(content({events:source})!==content({events:dest})){
   if(!dest.every(n=>plainRest({...n,manual:false}))||marks.some(mark=>mark.noteId&&dest.some(n=>n.id===mark.noteId))||
      (voice!==1&&m.voicesEdited||dest.some(n=>n.manual))&&!allowEdited?.(dest))
      throw Error('音型が異なります。反復先には未編集の休符を選んでください');
   const notes=duplicateRow(source);
   for(const n of notes)delete n.beatPattern;
   events.splice(j,b-j,...notes);
 }
 events[j].beatPattern=count;m.routeEdited=true;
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

const compatible=(a,b,v)=>[a,b].every(m=>!m.free&&!m.pattern&&!m.restSpan&&!m.pickup&&
 lane(m,v)&&!lane(m,v).some(e=>e.beatPattern))&&a.meter===b.meter&&(a.chromatic??0)===(b.chromatic??0)&&
 (a.fifths??0)===(b.fifths??0);
function wholeGroups(notes){
 let active=false,tri=0;
 for(const n of notes){
   if(n.tri){
     if(active||n.tri!==tri+1)return false;
     tri=n.tri%3;
     continue;
   }
   if(tri||n.groupStart&&active)return false;
   if(n.groupStart)active=true;
   if(!!n.ratio!==active||n.groupStop&&!active)return false;
   if(n.groupStop)active=false;
 }
 return !active&&!tri&&nestedValid(notes);
}
const plainFigure=notes=>notes.some(n=>!n.r)&&wholeGroups(notes)&&notes.every(n=>!n.inline&&!n.slot&&!n.pair&&
 !outgoingTie(n)&&!n.slur&&!n.glide&&!n.beam&&!n.cue&&!n.lyric&&!n.tempo&&!n.metric&&!n.soundName&&
 !n.systemText&&!n.systemLine&&!n.staffLine&&!n.words&&!n.wedge&&!n.curve&&!n.pedal);

// Repeat the selected figure immediately after the selection. A marker
// stores the event count. The actual sounding notes remain independent.
export function repeatFigure(bars,at,j,selected,allowRests,voice=1){
 const bar=bars[at],row=lane(bar,voice),current=row?.[j];
 if(!current)throw Error('声部に音符を入力してください');
 if(current.motif){
   delete current.motif;bar.routeEdited=true;
   return [at,j];
 }
 if(!selected?.length)throw Error('範囲選択で反復元の音型を選んでください');
 const first=row.indexOf(selected[0]),stop=first+selected.length;
 const to=at+Number(stop===row.length),start=to===at?stop:0,dest=bars[to];
 if(first<0||!dest||selected.length>512||selected.some((n,k)=>n!==row[first+k])||
    !compatible(bar,dest,voice)||!plainFigure(selected)||linked(first?row[first-1]:at?lane(bars[at-1],voice)?.at(-1):null))
   throw Error('同じ小節の、接続や演奏指示を含まない音型を選んでください');
 const [num,den]=total(selected),targetRow=lane(dest,voice);
 let end=start,d=[0,1];
 while(end<targetRow.length&&(d[0]!==num||d[1]!==den)){
   d=add(d,length(targetRow[end++]));
   if(d[0]/d[1]>num/den)break;
 }
 const target=targetRow.slice(start,end);
 if(d[0]!==num||d[1]!==den||!wholeGroups(target)||target.some(n=>n.motif))throw Error('反復先の長さを音型に合わせてください');
 const copy=content({events:selected})!==content({events:target});
 if(copy){
   if(!target.every(n=>plainRest({...n,manual:false}))||
      !(allowRests?allowRests(to,target):!(voice!==1&&dest.voicesEdited)&&target.every(plainRest)))
     throw Error('反復先は同じ音型か未編集の休符にしてください');
 }
 const notes=structuredClone(copy?selected:target);
 if(copy)for(const n of notes){
   delete n.motif;
   for(const t of [n,...n.chord??[]]){delete t.u;t.id='n-'+crypto.randomUUID()}
 }
 notes[0].motif=notes.length;
 const events=targetRow.toSpliced(start,target.length,...notes);
 const change=voice===1?{events}:{layers:{...dest.layers,[voice]:events},voicesEdited:true};
 const next={...dest,...change};
 checkPattern(bars.with(to,next));
 Object.assign(dest,change,{routeEdited:true});
 return [to,start];
}
