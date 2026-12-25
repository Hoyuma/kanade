// A score of the shelf → a piece for 作曲. A copy is made; the score itself is
// only read. Whatever a piece cannot hold is listed, never dropped in silence.
import {rehearsal} from './ensemble-route.mjs';
import {tempoMap,tempoDefaults} from './tempo.mjs';
import {scheduleNote,playingStyles} from './performance.mjs';
import {toneOf} from './ensemble-play.mjs';
import {instruments as tones} from './orchestra.mjs';
import {pressures} from './expression.mjs';
import {exitLevel} from './ramps.mjs';
import {graceNotes} from './graces.mjs';
import {slides} from './slides.mjs';
import {regular} from './staff-roles.mjs';
import {time,marksOf,meterLength} from './model.mjs';
import {midi} from './score.mjs';
import {eventOf,loudness} from './sound-choice.mjs';
const keyNames=['Gb','Db','Ab','Eb','Bb','F','C','G','D','A','E','B','F#'];
const list=set=>{const s=[...set].sort((a,b)=>a-b),out=[];for(const n of s){const l=out.at(-1);if(l&&l[1]===n-1)l[1]=n;else out.push([n,n])}return out.slice(0,12).map(([a,b])=>a===b?''+a:a+'〜'+b).join('、')+(out.length>12?' ほか':'')};
/** sheets: {name,p,measures}. Sizes are the bar lengths in eighths.
 *  engine: {instruments,artsOf,format,Q} from the sound engine.
 *  Returns {piece,notes}: a raw piece for accept(), and what to tell the user. */
export function arrange({title,sheets,sizes},{instruments,artsOf,format,Q},{expand=true,bpm=100}={}){
 const told=new Map(),tell=(what,bar)=>{if(!told.has(what))told.set(what,new Set());if(bar!=null)told.get(what).add(bar)};
 const plain=sheets.filter(s=>!s.roles||regular(s));if(!plain.length)throw Error('写せる五線がありません');
 if(plain.length<sheets.length)tell('代替譜・合図譜などの参照用の五線は写していません');
 const session={sheets,sizes},open=written=>rehearsal(session,0,sizes.length-1,plain,bpm,{written});
 let run,written=!expand;
 try{run=open(written);if(run.end-run.start>1500){written=true;tell('反復を展開すると1500小節を超えるため、記譜どおりの1回分にしました');run=open(true)}}
 catch(e){if(written)throw e;written=true;run=open(true);tell('演奏順を展開できないため、記譜どおりの1回分にしました（'+e.message+'）')}
 if(written&&plain[0].measures.some(m=>m.repeatEnd||m.signs||m.endingStart!=null))tell('反復・D.C.などの記号は写していません（1回分だけ）');
 const piece={title:String(title||'無題').replace(/[\r\n]/g,' ').slice(0,120),key:null,keys:[],meters:[],tempos:[],sections:[],motifs:{},master:{},mix:{},parts:[],bars:0};
 const grids=[Q/16,Q/64,Q/256],starts=[0],rough=new Set(),origin=[]; // bar b begins at starts[b-1]; rough: bars with a place no value reaches; origin: the printed bar number
 const lines=new Map(); // one line of music: a staff, a voice and an instrument
 const curves=new Map(plain.map(s=>[s,{points:[],now:null}])),open_=new Map();
 // ---- Where a line goes. The staves of one player share a part when they fit.
 const line=(sheet,voice,to)=>{const k=sheet.p+'/'+sheet.staff+'/'+voice+'/'+to.inst;if(!lines.has(k))lines.set(k,{sheet,voice,inst:to.inst,notes:[]});return lines.get(k)};
 const put=(l,n)=>{const last=l.notes.findLast(x=>x.at===n.at&&x.midi===n.midi&&x.stroke===n.stroke);if(last){last.dur=Math.max(last.dur,n.dur);return last}l.notes.push(n);return n};
 let offset=run.start,tempo=null,prior=null,ends=new Map();
 while(offset<run.end){
   const {visits,clock,start,next}=run.chunk(offset),timing=tempoMap(clock,start,visits.length,bpm,100,run.ramps,run.curves);
   const context=new Map(plain.map(s=>{const staff=clock.map(({index,restore})=>({index,restore,measure:s.measures[index]}));return [s,{styles:playingStyles(staff,start,s.measures,next<run.end?run.route.at(next).index:undefined),levels:tempoMap(staff,start,visits.length,bpm,100,run.ramps,run.curves).dynamics}]}));
   for(const [v,{index}] of visits.entries()){
     const bar=++piece.bars,base=starts[bar-1],first=plain[0].measures[index],size=sizes[index],shown=index+1;origin.push(shown);
     // ---- Meter, key, tempo
     let meter=first.meter?.replace(/^[\d+]+(?=\/)/,s=>String(s.split('+').reduce((n,x)=>n+ +x,0)));
     if(first.meter?.includes('+'))tell('拍子の組（3+2 など）は合計の拍子にしました',shown);
     if(first.free||meterLength(meter??'')!==size||!/\/(1|2|4|8|16)$/.test(meter)){
       const den=[+(meter??'/4').split('/')[1],4,8,16].find(d=>[1,2,4,8,16].includes(d)&&Number.isInteger(size*d/8)&&size*d/8<=99);
       if(den)meter=size*den/8+'/'+den;else{meter=Math.min(99,Math.ceil(size*2))+'/16';tell('長さが拍子に合わない小節は、休みを足しました',shown)}
       if(meter!==first.meter&&!first.free)tell('弱起や短い小節は、その長さの拍子にしました',shown);if(first.free)tell('無拍子の小節は、音の長さを合わせた拍子にしました',shown);
     }
     const [a,b]=meter.split('/').map(Number),ticks=4*Q*a/b;if(piece.meters.at(-1)?.meter!==meter)piece.meters.push({bar,meter});starts.push(base+ticks);
     let fifths=(first.fifths??0)+((((first.chromatic??0)*7)%12+18)%12-6);if(fifths>6)fifths-=12;if(fifths<-6)fifths+=12;const key=keyNames[fifths+6];
     if(!piece.key)piece.key={name:key};else if((piece.keys.at(-1)??piece.key).name!==key)piece.keys.push({bar,name:key});
     const speed=q=>Math.min(400,Math.max(10,Math.round(600/timing.beatAt[v](q))/10)),from=speed(0),to=speed(size/2-1e-6),bend=Math.abs(from-to)>.05&&first.events.some(n=>n.curve);
     if(Math.abs(from-to)>.05&&!bend)tell('小節の途中のテンポ変更は、次の小節の頭に移しました',shown);
     if(bend||from!==tempo)piece.tempos.push({bar,end:bar,from,to:bend?to:from,ramp:bend});tempo=bend?to:from;
     if(prior!==index-1){open_.clear();ends=new Map()}prior=index;
     // ---- Notes
     for(const sheet of plain){
       const m=sheet.measures[index],{styles,levels}=context.get(sheet),level=curves.get(sheet),home=toneOf(sheet);
       let current=styles[v].soundName??null;const changes=[];let q=0;
       for(const n of m.events){if(n.soundName){current=n.soundName;tell('曲中の楽器の持ち替えは、別のパートに分けました',shown)}changes.push([q,current]);q+=time(n)/2}
       for(const [voice,row] of Object.entries({1:m.events,...m.layers})){
         let q=0,loud=levels[v][voice-1]??levels[v][0];
         for(const [j,raw] of row.entries()){
           const n=styles[v].styles.get(raw)??raw,span=time(raw)/2,pos=q,at=base+tick(q*Q),end=base+tick((q+span)*Q);if([q,q+span].some(x=>Math.abs(tick(x*Q)-x*Q)>1e-6))rough.add(starts.length-1);q+=span;
           if(raw.slot)continue;
           if(raw.dyn)loud=pressures[raw.dyn]??loud;
           const exit=exitLevel(loud,run.ramps.get(raw));
           if(voice==='1'){const x=Math.round(Math.min(1,loudness(loud))*100)/100,y=Math.round(Math.min(1,loudness(exit))*100)/100;
             if(level.now!==x)level.points.push({at,level:x});if(y!==x){level.points.push({at,ramp:true},{at:end,level:y});}level.now=y}
           else if(raw.dyn)tell('2つ目以降の声部だけの強弱は写していません（1つ目の声部に合わせます）',shown);
           loud=exit;
           for(const [k,what] of [['lyric','歌詞'],['harmony','コードネーム'],['figures','数字付き低音'],['finger','運指']])if(raw[k])tell(what+'は写していません',shown);
           if(raw.words&&!Object.hasOwn(tempoDefaults,raw.words.trim().toLowerCase())&&!/^(a tempo|tempo (primo|i)$|pizz|arco|legato|simile|sim|con sord|senza sord)/i.test(raw.words))tell('文字の指示は写していません',shown);
           if(raw.pedal)tell('ペダルの記号は写していません。「音色・効果」のペダルで指定できます',shown);
           const marks=marksOf(raw);if(marks.includes('fermata'))tell('フェルマータの伸ばしは写していません',shown);if(marks.includes('caesura')||marks.includes('breath-mark'))tell('総休止・ブレスの間は写していません',shown);
           if(raw.r)continue;
           if(raw.cue||raw.chord?.some(t=>t.cue)){tell('合図の小さな音符は写していません',shown);if(raw.cue)continue}
           if(slides(raw))tell('グリッサンド・ポルタメントは、最初と最後の音だけにしました',shown);
           if(raw.arpeggio)tell('アルペジオ（和音をずらす記号）は、同時に鳴る和音にしました',shown);
           if(raw.contact||n.contact||raw.delivery||raw.effect&&!['tremolo','harmonics'].includes(raw.effect))tell('弓の位置・スラップ・ひずみなどの奏法は写していません',shown);
           // The practice player decides what an ornament means, at this tempo.
           const beat=timing.beatAt[v](pos),named=changes.findLast(([t])=>t<=pos+1e-9)?.[1],tone=named?tones.find(t=>t.name===named)??home:home,heard=[];
           scheduleNote((...x)=>heard.push(x),row,j,0,span*beat,beat,1,tone,m.chromatic??0,{...n,arpeggio:false,...(slides(raw)?{glide:false,delivery:null}:{})},undefined,1);
           const events=heard.map(x=>({...eventOf(x,{part:named?undefined:sheet.name}),raw:x}));if(!events.length)continue;
           const sound=events[0],def=instruments[sound.inst],arts=artsOf(def),shake=n.tremolo||n.effect==='tremolo',whole=shake&&n.tremolo!==1&&!n.pair&&arts.includes('trem')?'trem':n.roll&&arts.includes('roll')?'roll':null;
           const written=whole||!(n.pair||n.ornament||n.roll||n.trillPhase||shake||graceNotes(n).length||marks.some(k=>/turn|mordent|^trill$/.test(k)));
           if(raw.octave)tell('オクターブ線は、実際の高さに直しました',shown);
           if(sound.instead)tell((named||sheet.name||'名前のないパート')+' → '+(def.name)+' で代用しました');
           const artOf=(e,joined)=>whole??(e.want.pizz&&arts.includes('pizz')?'pizz':e.mute==='harmon'&&arts.includes('harmon')?'harmon':e.mute&&arts.includes('mute')?'mute':joined&&arts.includes('leg')?'leg':e.want.vibrato&&arts.includes('vib')?'vib':arts[0]);
           if(n.mute&&!arts.includes('mute'))tell('弱音器の音がない楽器は、ふつうの音にしました',shown);if(n.pizz&&!arts.includes('pizz'))tell('ピチカートのない楽器は、ふつうの音にしました',shown);
           const make=(e,at,dur,joined)=>{
             let pitch=e.stroke?60:Math.round(e.midi);if(!e.stroke&&Math.abs(e.midi-pitch)>.1)tell('微分音・自然倍音は、近い半音にしました',shown);
             const lo=instruments[e.inst].range[0],hi=instruments[e.inst].range[1];if(!e.stroke&&(pitch<lo||pitch>hi)){while(pitch<lo)pitch+=12;while(pitch>hi)pitch-=12;tell(instruments[e.inst].name+'の音域を外れる音は、オクターブ移しました',shown)}
             return {at,dur,midi:pitch,...(e.stroke?{stroke:e.stroke}:{}),art:artOf(e,joined),...(e.want?.short?{short:true}:{}),...(e.want?.accent?{accent:e.want.accent}:{}),...(marks.includes('tenuto')?{tenuto:true}:{})};
           };
           const voiceKey=sheet.p+'/'+sheet.staff+'/'+voice,joined=ends.get(voiceKey)?.at===at&&ends.get(voiceKey).join,rowOf=e=>line(sheet,+voice,e);
           if(written){
             const members=[raw,...raw.chord??[]].filter(t=>!t.cue),once=new Map(events.map(e=>[e.stroke??Math.round(e.midi),e]));
             for(const e of once.values()){
               const held=open_.get(voiceKey+'/'+(e.stroke??Math.round(e.midi)));
               const tied=members.some(t=>t.tie&&(t.drum!=null||Math.round(e.midi)===Math.round(midi(t)+(m.chromatic??0)+12*(raw.octave??0)+(raw.effect==='harmonics'?12:0)+12*Math.log2(raw.partial??1))));
               let note;if(held&&held.at+held.dur===at){held.dur+=end-at;note=held}else note=put(rowOf(e),make(e,at,end-at,joined));
               const k=voiceKey+'/'+(e.stroke??Math.round(e.midi));if(tied)open_.set(k,note);else open_.delete(k);
             }
           }else{
             tell('トリル・装飾音・トレモロなどは、実際に鳴る細かい音符に書き換えました',shown);
             // On the grid of 64ths, each stroke lasting until the next. Strokes too close
             // for it, a short grace note say, take a finer grid, down to 1024ths.
             const near=g=>new Set(events.map(e=>Math.min(end-g,at+Math.round(e.at/beat*Q/g)*g))).size,grid=grids.find(g=>near(g)===near(grids.at(-1))),times=[...new Set(events.map(e=>Math.min(end-grid,at+Math.round(e.at/beat*Q/grid)*grid)))].filter(t=>t>=at).sort((x,y)=>x-y);
             if(times[0]>at)times[0]=at;
             const slot=e=>{const t=at+e.at/beat*Q;return times.reduce((p,x)=>Math.abs(x-t)<Math.abs(p-t)?x:p,times[0])};
             for(const [k,e] of events.entries()){const t=slot(e),i=times.indexOf(t);if(events.slice(0,k).some(o=>slot(o)===t&&o.raw[0]!==e.raw[0]))continue;put(rowOf(e),make(e,t,(times[i+1]??end)-t,i>0?!!events.find(o=>slot(o)===times[i-1])?.join:joined))}
             for(const k of [...open_.keys()])if(k.startsWith(voiceKey+'/'))open_.delete(k);
           }
           ends.set(voiceKey,{at:end,join:events.some(e=>e.join)});
         }
       }
     }
   }
   offset=next;
 }
 // ---- Lines → parts
 const groups=new Map();
 for(const l of lines.values()){const k=l.sheet.p+'/'+l.inst;if(!groups.has(k))groups.set(k,[]);groups.get(k).push(l)}
 const ids=new Set(),idOf=inst=>{let n=1,id=inst;while(ids.has(id))id=inst+ ++n;ids.add(id);return id};
 for(const group of groups.values()){
   group.sort((a,b)=>plain.indexOf(a.sheet)-plain.indexOf(b.sheet)||a.voice-b.voice);
   if(group.length>4)tell((group[0].sheet.name||'パート')+'は声部が多いため、2つ以上のパートに分けました');
   for(let k=0;k<group.length;k+=4){
     const some=group.slice(k,k+4),inst=some[0].inst,dynamics=curves.get(some[0].sheet).points.map(d=>({...d}));
     const several=plain.filter(s=>s.p===some[0].sheet.p).length>1&&new Set(some.map(l=>l.sheet)).size>1;
     if(several&&some.some(l=>JSON.stringify(curves.get(l.sheet).points)!==JSON.stringify(curves.get(some[0].sheet).points)))tell('大譜表の強弱は、上の段に合わせました');
     piece.parts.push({id:idOf(inst),inst,name:String(some[0].sheet.name||instruments[inst].name).replace(/\s+/g,'').slice(0,40)+(groups.size>1&&[...groups.values()].filter(g=>g[0].sheet.p===some[0].sheet.p).length>1?'・'+instruments[inst].name:'').slice(0,20)||instruments[inst].name,
       notes:some.flatMap((l,i)=>l.notes.map(n=>({...n,...(i?{layer:i+1}:{})}))),dynamics});
   }
 }
 for(const p of piece.parts)p.name=p.name.slice(0,40);
 if(!piece.parts.some(p=>p.notes.length))throw Error('写せる音がありません');
 if(piece.parts.length>64)throw Error('パートが64を超えるため、作曲へ写せません');
 fit(piece,starts,rough,{format,Q},(what,bar)=>tell(what,origin[bar-1]));
 piece.keys=piece.keys.filter((k,i)=>k.name!==(piece.keys[i-1]??piece.key).name);
 const notes=[...told].map(([what,bars])=>what+(bars.size?'　第'+list(bars)+'小節':''));
 return {piece,notes,expanded:!written&&run.end-run.start!==sizes.length};
}
// The composing screen writes every length as a printed value. What cannot be
// spelled that way is moved to the nearest 64th, or 256th or 1024th where notes are closer.
const tick=x=>Math.round(x*128)/128; // as in the sound engine
function fit(piece,starts,rough,{format,Q},tell){
 const barOf=t=>{let lo=0,hi=starts.length-1;while(lo<hi){const m=(lo+hi+1)>>1;if(starts[m]<=t)lo=m;else hi=m-1}return lo+1};
 const view=part=>({...piece,starts:[0,...starts],end:starts.at(-1),key:{name:piece.key.name,fifths:0},keys:[],parts:[part]});
 for(const p of piece.parts){
   p.dynamics=tidy(p.dynamics.filter(d=>d.at<starts.at(-1)),Q/8);
   const spelled=(from,to)=>{try{format(view(p),{from,to,head:false});return true}catch{return false}};
   if(!rough.size&&spelled(1,piece.bars))continue;
   for(let bar=1;bar<=piece.bars;bar++){
     const a=starts[bar-1],z=starts[bar],only={...p,notes:p.notes.filter(n=>n.at<z&&n.at+n.dur>a)};
     if(!rough.has(bar))try{format(view(only),{from:bar,to:bar,head:false});continue}catch{}
     if(!only.notes.length)continue;
     const near=g=>new Set(only.notes.map(n=>Math.round((Math.max(a,n.at)-a)/g))).size,grids=[Q/16,Q/64,Q/256],grid=grids.find(g=>near(g)===near(Q/256)&&only.notes.every(n=>n.dur>=g/2))??Q/256;
     for(const n of only.notes){const e=n.at+n.dur,s=n.at>=a?Math.min(z-grid,a+Math.round((n.at-a)/grid)*grid):n.at,t=e<=z?Math.max(s+grid,a+Math.round((e-a)/grid)*grid):e;n.at=s;n.dur=t-s}
     tell('音価で書けない細かい連符などは、近い'+4*Q/grid+'分音符の位置に寄せました',bar);
   }
   const seen=new Set();p.notes=p.notes.filter(n=>{const k=[n.layer??1,n.at,n.stroke??n.midi].join();return !seen.has(k)&&seen.add(k)});
   if(spelled(1,piece.bars))continue;
   // More than four things at once: a held note gives way to the next one.
   for(const row of Map.groupBy(p.notes,n=>n.layer??1).values()){const times=[...new Set(row.map(n=>n.at))].sort((a,b)=>a-b);
     for(const n of row){const next=times.find(t=>t>n.at);if(next!=null&&n.at+n.dur>next){n.dur=next-n.at;tell('同時に5つ以上の動きになる所は、長い音を次の音までにしました',barOf(n.at))}}
     for(const group of Map.groupBy(row,n=>n.at).values())for(const n of group){n.dur=Math.min(...group.map(x=>x.dur));n.art=group[0].art;for(const k of ['short','accent','tenuto'])if(group[0][k])n[k]=group[0][k];else delete n[k]}}
 }
}
function tidy(points,grid){
 const list=points.map(d=>({...d,at:Math.round(d.at/grid)*grid}));
 return list.filter((d,i)=>!list.slice(i+1).some(x=>x.at===d.at&&!!x.ramp===!!d.ramp)).sort((a,b)=>a.at-b.at||(a.ramp?1:0)-(b.ramp?1:0));
}
