import {outgoingTie,add,length,total,nestedValid} from './rhythm.mjs';
import {hasSlur} from './connections.mjs';
import {slides} from './slides.mjs';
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
 return Object.values(rows(bars[i])).some(row=>row.some(n=>outgoingTie(n)||hasSlur(n)||n.slot||slides(n)))||
   previous&&Object.values(rows(previous)).some(row=>outgoingTie(row.at(-1))||slides(row.at(-1)));
}
// A figure refers to the adjacent physical events in just one voice.
export function figureWindow(bars,i,j,v,count){
 if(!Number.isInteger(count)||count<1||count>512)throw Error('音型反復の音数を確認してください');
 let start=i,offset=j-count;
 while(offset<0){
   const row=bars[--start]&&lane(bars[start],v);
   if(!row?.length)throw Error('音型反復の元の声部を確認してください');
   offset+=row.length;
 }
 let end=i,stop=j+count;
 while(stop>lane(bars[end],v).length){
   stop-=lane(bars[end],v).length;
   if(!bars[++end]||!lane(bars[end],v)?.length)throw Error('音型反復の終わりを確認してください');
 }
 return {start,offset,end,stop};
}
function fragment(bars,v,i,j,end,stop){
 const all=[];
 for(let k=i;k<=end;k++){
   const part=lane(bars[k],v).slice(k===i?j:0,k===end?stop:undefined);
   if(part.length&&!wholeGroups(part))throw Error('連符の途中で反復を分割できません');
   all.push(...part);
 }
 return all;
}
// Old drafts may have been saved after connecting a repeat to its
// neighbour. Leave those readable and reject changes to such connections
// until the user has removed the repeat or disconnected the notes.
const linked=n=>outgoingTie(n)||slides(n);
function crossingNotes(bars){
 const edges=new Set();
 function inspect(i,id,voice){
   const prev=bars[i-1];
   if(!prev)return;
   for(const [v,row] of Object.entries(rows(prev))){
     if(voice&&v!==voice)continue;
     const n=row.at(-1);
     if(!linked(n))continue;
     if(n.tie||slides(n))edges.add(JSON.stringify([id,v,n.id,!!n.tie,!!n.glide,n.delivery==='slide']));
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
         const {start:src,offset:start}=figureWindow(bars,i,j,+voice,n.motif);
         const row=rows(bars[src])[voice];
         if(!start)inspect(src,n.id,voice);
         else if(slides(row[start-1]))edges.add(JSON.stringify([n.id,'glide',row[start-1].id]));
       }
       if(n.beatPattern){
         const {a,b}=beatRange(m,j,n.beatPattern,events);
         if(!a)inspect(i,n.id,voice);
         for(const t of events.slice(Math.max(0,a-1),b))if(slides(t))
           edges.add(JSON.stringify([n.id,'glide',t.id]));
       }
     }
   }
 }
 return edges;
}
// Identical pitches in a neighbouring measure do not make it part of a
// saved figure. Retain both endpoints even across insertions/deletions.
function figureMembers(bars){
 const result=new Map();
 for(const [i,m] of bars.entries())for(const [voice,row] of Object.entries(rows(m))){
   for(const [j,n] of row.entries())if(n.motif&&n.id){
     const v=+voice,{start,offset,end,stop}=figureWindow(bars,i,j,v,n.motif);
     const ids=[voice,n.motif];
     for(let k=start;k<=end;k++){
       const notes=lane(bars[k],v).slice(k===start?offset:0,k===end?stop:undefined);
       ids.push([bars[k].id,...notes.map(note=>note.id)]);
     }
     result.set(n.id,JSON.stringify(ids));
   }
 }
 return result;
}
export function checkPatternEdit(bars,before){
 const members=figureMembers(bars);
 if(members.size)for(const [id,old] of figureMembers(before)){
   if(members.has(id)&&members.get(id)!==old)throw Error('反復元か反復先の音が変わります。先に音型反復を解除してください');
 }
 const edges=crossingNotes(bars);
 if(!edges.size)return;
 const old=crossingNotes(before);
 for(const k of edges)if(!old.has(k))throw Error('反復元と前後の接続を確認してください');
}
export function checkPattern(bars){
 const through=new Map();
 for(const [i,m] of bars.entries()){
   for(const [v,events] of Object.entries(rows(m))){
     let covered=0;
     const priorEnd=through.get(v);
     for(const [j,n] of events.entries()){
       if(n.motif!=null){
         const {start,offset,end,stop}=figureWindow(bars,i,j,+v,n.motif);
         const source=fragment(bars,+v,start,offset,i,j),target=fragment(bars,+v,i,j,end,stop);
         const bad=()=>{throw Error('第'+(i+1)+'小節の声部'+v+'の音型と反復元を確認してください')};
         for(let k=start;k<=end;k++)if(!compatible(bars[k],m,+v))bad();
         if(j<covered||priorEnd&&(i<priorEnd.end||i===priorEnd.end&&j<priorEnd.stop)||
            !plainFigure(source)||!plainFigure(target)||outgoingTie(lane(bars[start],+v)[offset-1])||
            !equalRow(source,target))bad();
         covered=j+n.motif;
         through.set(v,{end,stop});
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
 if(outgoingTie(events[a-1])||notes.some(n=>n.slot||hasSlur(n)||outgoingTie(n)||n.pair)||
    !wholeGroups(events.slice(a,j))||!wholeGroups(events.slice(j,b)))
   throw Error('連符の途中や接続線を含まない音型を選択してください');
 return {a,b};
}
export function beatPattern(m,j,count,marks=[],previous,voice=1,allowEdited){
 const events=lane(m,voice);
 if(events?.[j]?.beatPattern){delete events[j].beatPattern;m.routeEdited=true;return}
 if(!events)throw Error('声部に音符を入力してください');
 const {a,b}=beatRange(m,j,count,events),source=events.slice(a,j),dest=events.slice(j,b);
 if(linked(a?events[a-1]:previous)||source.some(slides)||dest.some(slides))throw Error('前後と接続しない音型を選択してください');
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
 !outgoingTie(n)&&!hasSlur(n)&&!n.glide&&!n.beam&&!n.cue&&!n.lyric&&!n.tempo&&!n.metric&&!n.soundName&&
 !n.systemText&&!n.systemLine&&!n.staffLine&&!n.words&&!n.wedge&&!n.curve&&!n.pedal);

function compareLength([a,b],[c,d]){
 const delta=BigInt(a)*BigInt(d)-BigInt(c)*BigInt(b);
 return delta===0n?0:delta<0n?-1:1;
}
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
 if(selected.some(slides))throw Error('滑奏線を含まない音型を選択してください');
 const first=row.indexOf(selected[0]),stop=first+selected.length;
 if(first<0||stop>row.length||stop<row.length&&compareLength(total(selected),total(row.slice(stop)))>0)
   return spanningFigure(bars,selected,current,voice,allowRests);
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

function spanningFigure(bars,selected,current,v,allowRests){
 if(selected.length>512||!selected.includes(current)||!plainFigure(selected))
   throw Error('接続のない音型を512音まで選択してください');
 const start=bars.findIndex(m=>lane(m,v)?.includes(selected[0]));
 if(start<0)throw Error('反復元を確認してください');
 let i=start,j=lane(bars[i],v).indexOf(selected[0]);
 if(linked(j?lane(bars[i],v)[j-1]:i?lane(bars[i-1],v)?.at(-1):null))
   throw Error('反復元の接続を確認してください');
 for(const n of selected){
   if(!bars[i]||!compatible(bars[start],bars[i],v)||lane(bars[i],v)[j]!==n)throw Error('反復元の声部と拍子を確認してください');
   if(++j===lane(bars[i],v).length){i++;j=0}
 }
 const target=[i,j],updates=[],next=bars.slice();
 let from=0;
 while(from<selected.length){
   const m=bars[i];
   if(!m||!compatible(bars[start],m,v))throw Error('反復先の声部と拍子を確認してください');
   const row=lane(m,v);
   let end=j,to=from,a=[0,1],b=[0,1];
   // Reach a common event boundary or the end of the destination bar.
   for(;;){
     const cmp=compareLength(a,b);
     if(!cmp&&(end===row.length||to===selected.length))break;
     if(end===row.length&&cmp>0||to===selected.length&&cmp<0)
       throw Error('小節線が音の途中に来ます。反復先の長さを調整してください');
     if(cmp<=0)a=add(a,length(selected[to++]));
     else b=add(b,length(row[end++]));
   }
   const part=selected.slice(from,to),old=row.slice(j,end);
   if(!part.length||!wholeGroups(part)||!wholeGroups(old)||old.some(n=>n.motif))
     throw Error('連符または既存の音型の途中です');
   const copy=!equalRow(part,old);
   if(copy&&!old.every(n=>plainRest({...n,manual:false})))throw Error('反復先は同じ音型か未編集の休符にしてください');
   const notes=copy?duplicateRow(part):structuredClone(old);
   for(const n of notes)delete n.motif;
   if(!from)notes[0].motif=selected.length;
   const events=row.toSpliced(j,old.length,...notes);
   const change=v===1?{events}:{layers:{...m.layers,[v]:events},voicesEdited:true};
   next[i]={...m,...change,routeEdited:true};
   updates.push({i,old,copy});
   i++;j=0;from=to;
 }
 checkPattern(next);
 for(const {i,old,copy} of updates)if(copy&&!(allowRests?allowRests(i,old):!(v!==1&&bars[i].voicesEdited)&&old.every(plainRest)))
   throw Error('反復先は同じ音型か未編集の休符にしてください');
 for(const {i} of updates)Object.assign(bars[i],next[i]);
 return target;
}

// Apply one time range to every voice that sounds in it. Work on a copy so a
// voice with different boundaries leaves all voices, IDs and marks unchanged.
export function repeatVoices(bars,at,voice,current,selected,allowRests){
 const next=structuredClone(bars),onset=(row,k)=>total(row.slice(0,k));
 const place=n=>{
   for(const [i,m] of bars.entries()){
     const k=lane(m,voice)?.indexOf(n)??-1;
     if(k>=0)return {i,k,row:lane(m,voice)};
   }
   throw Error('反復元の音型を選択してください');
 };
 const numbers=[1,2,3,4];
 if(current?.motif){
   const {i,k,row}=place(current),start=onset(row,k),span=figureWindow(bars,i,k,voice,current.motif);
   for(const v of numbers){
     const events=lane(next[i],v);
     const n=events?.find((e,j)=>e.motif&&!compareLength(onset(events,j),start));
     if(!n)continue;
     const other=figureWindow(bars,i,events.indexOf(n),v,n.motif);
     if(other.start===span.start&&other.end===span.end)delete n.motif;
   }
   next[i].routeEdited=true;
   Object.assign(bars[i],next[i]);
   return [i,k];
 }
 if(!selected?.length)throw Error('範囲選択で反復元の音型を選んでください');
 const a=place(selected[0]),b=place(selected.at(-1));
 const start=onset(a.row,a.k),stop=onset(b.row,b.k+1);
 let result,count=0;
 for(const v of numbers){
   const range=[];
   let present=false;
   for(let i=a.i;i<=b.i;i++){
     const row=lane(next[i],v);
     if(!row?.length||row.every(n=>n.slot))continue;
     present=true;
     for(const [k,n] of row.entries()){
       const from=onset(row,k),to=onset(row,k+1);
       if(i===a.i&&compareLength(to,start)<=0||i===b.i&&compareLength(from,stop)>=0)continue;
       if(i===a.i&&compareLength(from,start)<0||i===b.i&&compareLength(to,stop)>0)
         throw Error('声部'+v+'の音が選択範囲の端をまたいでいます。全声部で区切れる範囲を選んでください');
       range.push(n);
     }
   }
   if(!present)continue;
   if(range.every(n=>n.r)){
     if(v===voice)throw Error('音のある声部で範囲を選択してください');
     continue;
   }
   if(!lane(next[b.i],v)?.includes(range.at(-1)))throw Error('声部'+v+'が選択範囲の途中で終わっています');
   let to;
   try{
     to=repeatFigure(next,b.i,lane(next[b.i],v).indexOf(range.at(-1)),range,
       (i,rests)=>allowRests?allowRests(i,rests,v):!(v!==1&&bars[i].voicesEdited)&&rests.every(plainRest),v);
   }catch(error){throw Error('声部'+v+'を反復できません。反復先の小節に同じ声部の休符があるか確認してください。'+error.message)}
   if(v===voice)result=to;
   count++;
 }
 if(!result||!count)throw Error('反復元の音型を選択してください');
 checkPattern(next);
 for(const [i,m] of next.entries())if(content(m)!==content(bars[i])||JSON.stringify(m)!==JSON.stringify(bars[i]))Object.assign(bars[i],m);
 return result;
}
