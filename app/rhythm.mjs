// Exact quarter-note time. Printed ratios deliberately do not pass through reduce().
import {removeSlur,slurPoints,hasSlur} from './connections.mjs';
import {slides} from './slides.mjs';
export const outgoingTie=n=>!!(n?.tie||n?.chord?.some(t=>t.tie));
export function fraction(a,b=1){
 if(!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||b<=0)throw Error('音価の精度を確認してください');
 let m=Math.abs(a),n=b;
 while(n)[m,n]=[n,m%n];
 return [a/m,b/m];
}
export const add=([a,b],[c,d])=>fraction(a*d+b*c,b*d);
export const units=['long','breve','whole','half','quarter','eighth','16th','32nd','64th','128th','256th','512th','1024th'];
export const base=units.map((_,i)=>32/2**i);
export function beamLevels(note){
 const d=printed(note?.d);
 return !note?.r&&d&&d<=1?1+Math.log2(1/d):0;
}
export function beamAt(events,i,level){
 const current=events[i];
 if(!current?.beam||current.beam==='none'||level>beamLevels(current))return '';
 const left=current.beam!=='begin'&&level<=beamLevels(events[i-1]);
 const right=current.beam!=='end'&&level<=beamLevels(events[i+1]);
 if(left&&right)return 'continue';
 if(right)return 'begin';
 if(left)return 'end';
 return current.beam==='end'||current.beam!=='begin'&&beamLevels(events[i-1])>beamLevels(events[i+1])?'backward hook':'forward hook';
}
export const printed=d=>base.find(x=>x<=d&&d<2*x);
export const dots=d=>[0,1,2,3,4].find(n=>printed(d)*(2-2**(-n))===d);
export const kinds=Object.fromEntries(units.flatMap((name,i)=>Array.from({length:5},(_,n)=>[base[i]*(2-2**(-n)),name])));
export function length(n){
 const [actual,normal]=n.ratio??(n.tri?[3,2]:[1,1]);
 if(![actual,normal].every(x=>Number.isInteger(x)&&x>=1&&x<=4096))throw Error('連符の比率を確認してください');
 return fraction(n.d*4096*normal,8192*actual);
}
export const total=bar=>bar.reduce((v,n)=>add(v,length(n)),[0,1]);
export function divisions(bars){
 let div=bars.some(b=>b.some(n=>n.d<.5||n.d===.75))?48:12;
 for(const bar of bars)for(const n of bar){
   const [,den]=length(n);div*=fraction(div,den)[1];
   if(div>16777216)throw Error('分解能の上限を超えました。比率を確認してください');
 }
 return div;
}
export function duration(n,div){
 const [a,b]=length(n);
 const [value,den]=fraction(a*div,b);
 if(den!==1)throw Error('分解能が足りません');
 return value;
}
// Keep the two original levels in the version-3 record. Only additional
// levels need tupletLayers. ratio is cumulative, never applied twice.
// Each row is [actual, normal, opens, closes]. Styles live on opening notes.
export const maxDepth=8;
export const defaultStyle=['yes','both','auto',1];
const validStyle=s=>Array.isArray(s)&&s.length===4&&['auto','yes','no'].includes(s[0])&&
 ['both','actual','none'].includes(s[1])&&['above','below','auto'].includes(s[2])&&Number.isFinite(s[3])&&s[3]>=.5&&s[3]<=4;
export function outerRatio(n){
 if(!n.innerRatio&&!n.pair)return n.ratio;
 const result=[...n.ratio];
 if(n.pair)result[0]/=2;
 if(n.innerRatio)for(const ratio of [n.innerRatio,...n.tupletLayers??[]])for(let i=0;i<2;i++)result[i]/=ratio[i];
 return result;
}
export function levels(n){
 if(n?.tri)return [[3,2,n.tri===1,n.tri===3]];
 if(!n?.ratio||n.pair&&!n.groupStart&&!n.groupStop&&!n.innerRatio&&String(n.ratio)==='2,1')return [];
 const rows=[[...outerRatio(n),!!n.groupStart,!!n.groupStop]];
 if(n.innerRatio)rows.push([...n.innerRatio,!!n.innerStart,!!n.innerStop],...n.tupletLayers??[]);
 return rows;
}
const validPair=([a,b])=>[a,b].every(x=>Number.isInteger(x)&&x>=1&&x<=4096);
export function withLevels(note,rows,styles=note.tupletStyles??[]){
 const n={...note};
 for(const key of ['ratio','tri','groupStart','groupStop','innerRatio','innerStart','innerStop','tupletLayers','tupletStyles'])delete n[key];
 if(!rows.length){if(n.pair)n.ratio=[2,1];return n}
 if(rows.length>maxDepth)throw Error('連符の入れ子は8段までです');
 n.ratio=[n.pair?2:1,1];
 for(const [i,[a,b,start,stop]] of rows.entries()){
   if(!validPair([a,b]))throw Error('連符の比率を確認してください');
   n.ratio[0]*=a;n.ratio[1]*=b;
   if(!validPair(n.ratio))throw Error('連符の累積比の上限は4096です');
   if(i===1)n.innerRatio=[a,b];
   if(i>=2)(n.tupletLayers??=[]).push([a,b,start,stop]);
   else{
     if(start)n[i?'innerStart':'groupStart']=true;
     if(stop)n[i?'innerStop':'groupStop']=true;
   }
   const style=styles[i];
   if(start&&style!=null){
     if(!validStyle(style))throw Error('連符の表示設定を確認してください');
     if(String(style)!==String(defaultStyle)){
       const slots=n.tupletStyles??=[];
       while(slots.length<i)slots.push(null);
       slots.push([...style]);
     }
   }
 }
 return n;
}
export function nestedValid(bar){
 const active=[];
 for(const n of bar){
   if(n.innerRatio!=null&&(!Array.isArray(n.innerRatio)||n.innerRatio.length!==2||!n.ratio)||
      n.tupletLayers!=null&&(!n.innerRatio||!Array.isArray(n.tupletLayers)||!n.tupletLayers.length||n.tupletLayers.length>maxDepth-2)||
      (n.groupStart||n.groupStop)&&!n.ratio||(n.innerStart||n.innerStop)&&!n.innerRatio)return false;
   // Old time-modification records may not have a printed group.
   if(!active.length&&!n.groupStart&&!n.groupStop&&!n.innerRatio&&!n.tupletStyles)continue;
   const rows=levels(n);
   if(!rows.length||n.tri||n.tupletStyles!=null&&(!Array.isArray(n.tupletStyles)||n.tupletStyles.length>rows.length))return false;
   let closes=rows.length;
   for(let i=0;i<rows.length;i++){
     const row=rows[i];
     if(!Array.isArray(row)||row.length!==4||!validPair(row)||typeof row[2]!=='boolean'||typeof row[3]!=='boolean')return false;
     if(row[2]){
       if(i!==active.length)return false;
       active.push(row);
     }else if(!active[i]||active[i][0]!==row[0]||active[i][1]!==row[1])return false;
     if(row[3])closes=Math.min(i,closes);
     else if(i>=closes)return false;
     if(n.tupletStyles?.[i]!=null&&(!row[2]||!validStyle(n.tupletStyles[i])))return false;
   }
   if(active.length!==rows.length)return false;
   active.length=closes;
 }
 return !active.length;
}
// Earlier v3 files could omit an outer endpoint. Accept exactly that older
// shape on storage read, keeping the original bytes and never inferring an
// endpoint. A new or changed group still needs complete, nested boundaries.
export function legacyGrouping(bar){
 let active=null,inner=null;
 for(const n of bar){
   if(n.tupletLayers!=null||n.tupletStyles!=null)return false;
   if(n.groupStart){if(active||!n.ratio)return false;active=outerRatio(n)}
   if(n.innerStart){if(inner||!active||!n.innerRatio)return false;inner=n.innerRatio}
   if(n.innerRatio!=null){
     if(!inner||!Array.isArray(n.innerRatio)||n.innerRatio.length!==2||
        !n.innerRatio.every((x,i)=>Number.isSafeInteger(x)&&x>0&&x===inner[i]&&n.ratio[i]===x*active[i]&&Number.isSafeInteger(active[i])))return false;
   }else if(inner)return false;
   if(n.innerStop){if(!inner)return false;inner=null}
   if(n.groupStop){if(inner)return false;active=null}
 }
 return !inner;
}
export function checkGroupEdits(measures,previous){
 const old=new Map(previous.map(m=>[m.id,m]));
 const signature=bar=>JSON.stringify(bar?.map(n=>[n.id,n.d,n.ratio,n.innerRatio,n.innerStart,n.innerStop,n.groupStart,n.groupStop]));
 for(const m of measures)for(const [voice,row] of Object.entries({1:m.events,...m.layers})){
   if(nestedValid(row))continue;
   const was=old.get(m.id);
   if(signature(row)!==signature(voice==='1'?was?.events:was?.layers?.[voice]))
     throw Error('連符の端点と範囲を確認してください');
 }
}
export function groupAt(bar,index,depth=levels(bar[index]).length-1){
 if(depth<0)return;
 let a=index,z=index;
 while(a>=0&&levels(bar[a])[depth]?.[2]===false)a--;
 while(z<bar.length&&levels(bar[z])[depth]?.[3]===false)z++;
 const row=levels(bar[a])[depth];
 if(!row?.[2]||!levels(bar[z])[depth]?.[3])return;
 return {a,z,depth,ratio:row.slice(0,2),style:bar[a].tupletStyles?.[depth]??defaultStyle};
}
const ratioCheck=(a,b)=>{
 if(a<2||![a,b].every(x=>Number.isInteger(x)&&x>=1&&x<=512))throw Error('連符の比率を確認してください');
};
function insertWithin(n,children,ratio,style){
 const parents=levels(n);
 return children.map((child,i)=>{
   const first=!i,last=i===children.length-1;
   const rows=parents.map(([a,b,start,stop])=>[a,b,first&&start,last&&stop]);
   if(ratio)rows.push([...ratio,first,last]);
   const styles=[...n.tupletStyles??[]];
   if(ratio)styles[parents.length]=style;
   return withLevels(child,rows,styles);
 });
}
// A legacy triplet stores its ordinal instead of endpoints. Upgrade just the
// edited trio on a working copy so a failed edit cannot change the record.
function expanded(bar,index){
 if(!bar[index].tri)return bar;
 const start=index-bar[index].tri+1;
 return bar.map((n,i)=>i>=start&&i<start+3?withLevels(n,levels(n)):n);
}
function commitGroup(bar,next){
 if(next.length>4096||!nestedValid(next)||String(total(bar))!==String(total(next)))throw Error('連符の範囲・長さを確認してください');
 divisions([next]);
 bar.splice(0,bar.length,...next);
}
// MusicXML 4.0 <tremolo> multiplies the time modification by 2:1
// inside a tuplet. Never consume a tuplet level for the tremolo itself.
export function setPair(bar,index,marks=3){
 const start=bar[index]?.pair==='stop'?index-1:index;
 const work=expanded(bar,start),a=work[start],b=work[start+1];
 if(!Number.isInteger(marks)||marks<1||marks>4||!a||!b)throw Error('2音間のトレモロは隣接する2音を選択してください');
 const clear=a.pair==='start'&&b.pair==='stop';
 if(!clear&&(a.d!==b.d||!kinds[a.d*2]||outgoingTie(work[start-1])||slides(work[start-1])||
    [a,b].some(n=>n.r||n.pair||n.grace||n.graces||slides(n)||n.cue||n.drum!=null||n.roll||n.ornament||n.tremolo||
      n.beam&&n.beam!=='none'||outgoingTie(n)||n.ratio&&!groupAt(work,work.indexOf(n)))||
    levels(a).some(r=>r[3])||levels(b).some(r=>r[2])||String(a.ratio)!==String(b.ratio)))
   throw Error('同じ組の同じ音価で、タイ・連桁・トレモロのない2音を選択してください');
 const pair=[a,b].map((n,i)=>{
   const result={...n,d:n.d*(clear?.5:2)};
   if(clear){delete result.tremolo;delete result.pair}
   else{result.pair=i?'stop':'start';result.tremolo=marks}
   return withLevels(result,levels(n));
 });
 if(!kinds[pair[0].d])throw Error('解除後の音価を確認してください');
 commitGroup(bar,work.toSpliced(start,2,...pair));
}
export function setStrokes(bar,index,marks){
 const n=bar[index];
 if(!n||n.r||n.ornament||n.effect==='tremolo'||marks!=='roll'&&(!Number.isInteger(marks)||marks<0||marks>4))
   throw Error('他の装飾がない音符を選択してください');
 if(n.pair){
   if(!marks)return setPair(bar,index);
   if(marks==='roll')throw Error('2音間のトレモロを先に解除してください');
   const other=bar[index+(n.pair==='start'?1:-1)];
   n.tremolo=other.tremolo=marks;
 }else{
   delete n.tremolo;delete n.roll;
   if(marks==='roll')n.roll=true;
   else if(marks)n.tremolo=marks;
 }
}
export function splitGroup(bar,index,actual,normal,style=defaultStyle){
 ratioCheck(actual,normal);
 const work=expanded(bar,index),n=work[index];
 if([n.art,...n.extraArts??[]].some(mark=>['caesura','breath-mark','fermata'].includes(mark)))
   throw Error('休止記号を解除してから分割してください');
 if(n.inline||n.delivery||n.overtone||n.subFinger)throw Error('奏法を解除してから分割してください');
 if(n.graces||n.grace)throw Error('装飾音を解除してから分割してください');
 if(n.curve)throw Error('速度変化の区間を保つため、先に速度変化を解除してください');
 if(n.slot||outgoingTie(n)||hasSlur(n)||slides(n)||n.pair||outgoingTie(work[index-1])||slides(work[index-1])||!kinds[n.d/normal]||
    n.ratio&&!groupAt(work,index))throw Error('比率と分割する音価、接続線を確認してください');
 const children=Array.from({length:actual},(_,i)=>{
   const copy={...n,d:n.d/normal};
   if(i){
     for(const key of ['id','u','tempo','metric','unit','dottedBeat','lyric','words','extraDynamics','wedge','systemText','staffLine','systemLine','harmony','figures','motif','beatPattern'])delete copy[key];
     copy.dyn='';
     if(copy.chord)copy.chord=copy.chord.map(({id,tie,...t})=>t);
   }
   if(n.wedge){
     copy.wedge=n.wedge;
     copy.wedgePhase=!i&&(!n.wedgePhase||n.wedgePhase==='start')?'start':
       i===actual-1&&(!n.wedgePhase||n.wedgePhase==='stop')?'stop':'continue';
   }
   if(n.trillPhase){
     copy.trillPhase=!i&&['start','single'].includes(n.trillPhase)?'start':
       i===actual-1&&['stop','single'].includes(n.trillPhase)?'stop':'continue';
   }
   if(n.beam&&n.beam!=='none'&&(i&&n.beam==='begin'||i<actual-1&&n.beam==='end'))copy.beam='continue';
   return copy;
 });
 commitGroup(bar,work.toSpliced(index,1,...insertWithin(n,children,[actual,normal],style)));
}
const noLink=(bar,a,z)=>!outgoingTie(bar[a-1])&&!slides(bar[a-1])&&
 !bar.slice(a,z+1).some(n=>outgoingTie(n)||hasSlur(n)||slides(n)||n.pair);
export function collapseGroup(bar,index){
 const group=groupAt(bar,index);
 if(!group)throw Error('連符を選択してください');
 const {a,z,ratio,depth}=group;
 const events=bar.slice(a,z+1);
 if(events.slice(1).some(n=>n.inline))throw Error('途中の譜表変更を先に移動してください');
 if(events.some(n=>n.trillPhase))throw Error('連符を解除する前にトリル延長線を解除してください');
 const d=events.reduce((s,n)=>s+n.d,0)*ratio[1]/ratio[0];
 if(!kinds[d]||events.some(e=>levels(e).length!==depth+1)||!noLink(bar,a,z))
   throw Error('接続線のない連符を内側から解除してください');
 const last=levels(bar[z]);
 const parents=levels(bar[a]).slice(0,depth).map(([p,q,start],i)=>[p,q,start,last[i][3]]);
 const value=withLevels({...bar[a],d},parents);
 return {a,z,value};
}
// Wrap a range or redivide the innermost group. Keep the written duration
// pattern and every event. Additional beats are explicit, independent rests.
export function regroup(bar,index,actual,normal,style,range){
 ratioCheck(actual,normal);
 const group=range?null:groupAt(bar,index);
 if(!range&&!group)throw Error('連符または範囲を選択してください');
 const {a,z,depth,ratio:[from,to]}=group??{a:range[0],z:range[1],depth:0,ratio:[normal,normal]};
 const old=bar.slice(a,z+1),parents=levels(bar[a]).slice(0,depth);
 if(old.some(e=>e.curve))throw Error('速度変化の区間を保つため、先に速度変化を解除してください');
 if(a<0||z>=bar.length||a>z||old.some(n=>n.slot||n.pair||levels(n).length!==(range?0:depth+1)))
   throw Error('同じ小節の通常音または一番内側の連符を選択してください');
 const unit=old.reduce((s,n)=>s+n.d,0)*to/(from*normal);
 const extra=actual-from;
 if(extra>0&&(outgoingTie(bar[z])||slides(bar[z])||['begin','continue'].includes(bar[z].beam)))
   throw Error('接続の途中に休符を追加できません');
 const children=old.map(n=>({...n,d:n.d*to/normal}));
 if(extra<0){
   // An equivalent, uncancelled ratio such as 14:16 → 7:8 is still an
   // explicit notation edit. Never delete existing attacks to fit a count.
   for(const e of children)e.d*=actual/from;
 }else for(let i=0;i<extra;i++)children.push({r:true,p:bar[z].p,a:0,d:unit,art:'',dyn:'',finger:''});
 if(children.some(n=>!kinds[n.d]))throw Error('元の音を残せる比率と音価を選択してください');
 const last=levels(bar[z]);
 const parent=withLevels(bar[a],parents.map(([p,q,start],i)=>[p,q,start,last[i][3]]));
 const notes=insertWithin(parent,children,[actual,normal],style??group?.style??defaultStyle);
 commitGroup(bar,bar.toSpliced(a,old.length,...notes));
}
// Recognition often reads a long tuplet as plain notes followed by a rest.
// Keep every attack, drop the plain rests and spread the notes over the same time.
export function fitPlan(bar,a,z,written,loose=false){
 const old=bar.slice(a,z+1),notes=old.filter(n=>!n.r),rests=old.filter(n=>n.r);
 if(a<0||z>=bar.length||notes.length<2)throw Error('2音以上を含む範囲を選択してください');
 if(old.some(n=>n.slot||n.pair))throw Error('トレモロを解除してから範囲を選択してください');
 if(old[0].tri>1||[1,2].includes(old.at(-1).tri)||!nestedValid(old))throw Error('途中で切れる連符があります。連符の端まで選択してください');
 if(old.some(n=>n.curve||n.inline||n.fan))throw Error('速度変化・途中の譜表変更・加減速連桁を先に解除してください');
 const kept=new Set(['tri','ratio','groupStart','groupStop','innerRatio','innerStart','innerStop','tupletLayers','tupletStyles','beam','id','p','d','r','a','u','manual','edited','art','dyn','finger','bow','slur','wedge','wedgePhase']);
 if(rests.some(n=>n.dyn||n.art||Object.keys(n).some(k=>!kept.has(k)&&n[k]!=null&&n[k]!==false&&n[k]!=='')))throw Error('休符に付いた指示を先に移してください');
 if(rests.some(n=>n.wedgePhase&&n.wedgePhase!=='continue'))throw Error('休符にある松葉の端を先に移してください');
 const [num,den]=total(old),span=2*num/den,counts=new Map();
 for(const n of notes){const v=printed(n.d);counts.set(v,(counts.get(v)??0)+1)}
 const d=written??[...counts].sort((x,y)=>y[1]-x[1])[0][0];
 const normal=span/d;
 if(loose)return {d};
 if(!kinds[d]||!Number.isInteger(normal)||normal<1||normal>512)throw Error('この音価では範囲の長さに合いません。別の音価を選んでください');
 if(normal===notes.length)throw Error('連符にしなくても範囲に収まります。音価を選び直してください');
 return {a,z,notes,rests,d,actual:notes.length,normal,span};
}
export function fitGroup(bar,a,z,written,style=['auto','actual','auto',1]){
 const {notes,rests,d,actual,normal}=fitPlan(bar,a,z,written);
 const beamed=beamLevels({d})>0&&notes.length>1;
 const children=notes.map((n,i)=>{
   const copy=withLevels({...n,d},[]);delete copy.beam;
   if(beamed)copy.beam=!i?'begin':i===notes.length-1?'end':'continue';
   return copy;
 });
 commitGroup(bar,bar.toSpliced(a,z-a+1,...insertWithin(withLevels(notes[0],[]),children,[actual,normal],style)));
 return {actual,normal,removed:rests.length};
}
export function styleGroup(bar,index,depth,style){
 const group=groupAt(bar,index,depth);
 if(!group)throw Error('連符を選択してください');
 const {a}=group,styles=[...bar[a].tupletStyles??[]];
 styles[depth]=style;
 const work=expanded(bar,index);
 commitGroup(bar,work.with(a,withLevels(work[a],levels(work[a]),styles)));
}
export function undisplaced(bars,at,j,d,rest,allowRemoval){
 const bar=bars[at],n=bar[j];
 if(!kinds[d])throw Error('音価が不正です');
 const end=add(total(bar.slice(0,j)),length({...n,d}));
 const whole=total(bar);
 if(end[0]*whole[1]>whole[0]*end[1])throw Error('小節末を越えるため、変更できません');
 if(n.tri||n.ratio||n.pair){
   const group=groupAt(bar,j);
   if(!group||n.pair)throw Error('連符・トレモロの組を先に解除してください');
   const work=expanded(bar,j);
   let diff=d-n.d,k=j+1;
   while(diff>0&&k<=group.z){
     if(levels(work[k]).length!==group.depth+1)throw Error('入れ子の連符を越えることはできません');
     diff-=work[k++].d;
   }
   if(diff>0)throw Error('連符の終端を越えるため、変更できません');
   if(diff===0&&k===j+1)return;
   if(!noLink(work,j,k-1)||work.slice(j,k).some(e=>e.curve))throw Error('連符の接続線と速度変化を確認してください');
   const last=levels(work[k-1]);
   const value=withLevels({...work[j],d},levels(work[j]).map(([p,q,start],i)=>[p,q,start,last[i][3]]));
   const replacement=insertWithin(value,[value,...rest(-diff,n.p,0)]);
   const removed=bar.slice(j+1,k);
   if(removed.some(e=>e.trillPhase||e.fan))throw Error('後続のトリル延長線・加減速連桁を先に解除してください');
   if(removed.some(e=>e.inline))throw Error("途中の譜表変更を先に移動してください");
   if(removed.some(e=>!e.r||e.manual||e.u!=null||e.art||e.dyn||e.extraDynamics?.length||e.words||e.tempo||
      e.metric||e.pedal||e.wedge||e.beam||e.motif||e.beatPattern||e.lyric||e.systemText||e.staffLine||e.harmony||e.figures)){
     if(!allowRemoval)throw Error('連符内の後続音を変更するには「音価・連符」で確認してください');
     if(!allowRemoval(removed))throw Error('音価の変更を取り消しました');
   }
   commitGroup(bar,work.toSpliced(j,k-j,...replacement));
   return;
 }
 let diff=d-n.d,k=j+1;
 while(diff>0&&k<bar.length){
   if(bar[k].tri||bar[k].ratio||bar[k].pair)throw Error('連符・トレモロの途中は変更できません');
   diff-=bar[k++].d;
 }
 const extra=rest(-diff,n.p,2*end[0]/end[1]);
 const removed=new Set(bar.slice(j+1,k)),all=bars.flat();
 if([...removed].some(slides)||slides(n)&&(removed.size||extra.length))
   throw Error('先にグリッサンド・スライドを解除してください');
 if([...removed].some(e=>e.trillPhase||e.fan))throw Error('後続のトリル延長線・加減速連桁を先に解除してください');
 if([...removed].some(e=>e.inline||e.curve||e.wedge||e.metric||e.tempo||e.words||e.pedal||e.graces||e.delivery||e.mute||e.partial||e.subFinger||e.slidePosition))
   throw Error('後続の演奏指示を保つため、先に指示の位置を調整してください');
 const starts=new Map();
 for(const [i,item] of all.entries()){
   if(removed.has(all[i+1])||item===n&&extra.length){
     delete item.tie;
     for(const tone of item.chord??[])delete tone.tie;
   }
   for(const [type,id,,point] of slurPoints(item)){
     if(type==='start')starts.set(id,{item,point});
     else{
       const start=starts.get(id);starts.delete(id);
       if(start&&(removed.has(start.item)||removed.has(item)))removeSlur(start.point,point,id);
     }
   }
 }
 bar.splice(j+1,k-j-1,...extra);n.d=d;
}
