import {studioRisks} from './studio-risks.mjs';
import {indexMusic} from './exchange.mjs';
import {privateNotation,xml,midi} from './score.mjs';
import {indexedRoute} from './route.mjs';
import {playingStyles,sustainPlan} from './performance.mjs';
import {slurPoints} from './connections.mjs';
import {tempoMap} from './tempo.mjs';
import {pressures} from './expression.mjs';
import {time,members,marksOf,check,checkLayer} from './model.mjs';
import {graceNotes} from './graces.mjs';
import {validOctaves} from './octaves.mjs';
import {duration,divisions} from './rhythm.mjs';
import {curveSteps,hairpinSteps} from './ramps.mjs';
import {studioTuplets,nestedXML} from './tuplet-studio.mjs';

const title='【奏・演奏専用】';
const rows=m=>[m.events,...Object.values(m.layers??{})];
export const isPlayback=index=>index.doc.querySelector('score-partwise > movement-title')?.textContent.startsWith(title)||
 !!index.doc.querySelector('measure[id^="kanade-playback-"]');
export function studioNavigation(measures,index){
 if(!measures.some(m=>m.repeatStart||m.repeatEnd||m.endingStart!=null||m.endingStop!=null||
      m.signs?.dacapo||m.signs?.dalsegno))return;
 const bars=measures.map(({signs,jumpMode,repeatStart,repeatEnd,repeatAfterJump,endingStart,endingStop})=>
   ({signs,jumpMode,repeatStart,repeatEnd,repeatAfterJump,endingStart,endingStop}));
 // Studio suppresses an incoming tied note even when the actual
 // predecessor is a jump. Check all voices, including original parts
 // outside the selected projection, without expanding a long route.
 const incoming=new Set(),departures=new Set();
 // Studio plays the full chromatic approach even on a pass that skips
 // its target. A stop on the first attack belongs to the prior measure.
 for(const [i,m] of measures.entries())if(m.events&&rows(m).some(row=>
   row.at(-1)?.glide||row.at(-1)?.delivery==='slide'))departures.add(i);
 // An unselected lane can end with a chord and have a forward gap
 // before the next bar's stop. Check its last attack as a group.
 const tails=new Map();
 for(const e of index?.events??[]){
   const key=JSON.stringify([e.i,e.p,e.staff,e.voice]);
   const prior=tails.get(key),[a,b]=e.onset;
   const delta=prior?a*prior.b-prior.a*b:1;
   if(delta<0)continue;
   const line=!!e.el?.querySelector('notations > :is(slide,glissando)[type="start"]');
   tails.set(key,{i:e.i,a,b,line:line||delta===0&&prior.line});
 }
 for(const tail of tails.values())if(tail.line)departures.add(tail.i);
 for(const e of index?.events??[])if(e.onset[0]===0&&e.i&&
   e.el?.querySelector('notations > :is(slide,glissando)[type="stop"]'))departures.add(e.i-1);
 for(const [i,m] of measures.entries())if(m.events&&rows(m).some(row=>{
   const last=row.at(-1);
   return last.tie||last.chord?.some(n=>n.tie);
 }))incoming.add(i+1);
 for(const e of index?.events??[])if(e.onset[0]===0&&(e.ties.includes('stop')||
   e.el.querySelector('notations > tied[type="stop"]')))incoming.add(e.i);
 if(incoming.size||departures.size){
   const route=indexedRoute(bars);
   if(route.length>32768)throw Error('演奏順がStudioの照合上限を超えます。MusicXMLを保存してください');
   let prior=-1;
   for(let k=0;k<route.length;k++){
     const {index:i}=route.at(k);
     if(i!==prior+1&&incoming.has(i))bars[i].tieArrival=true;
     if(i!==prior+1&&departures.has(prior))bars[prior].slideDeparture=true;
     prior=i;
   }
   if(departures.has(prior))bars[prior].slideDeparture=true;
 }
 return bars;
}

// The regular player damps pedal tails at each physical jump. A linear
// copy cannot express that cut by merely repeating the written notes.
// Include an earlier attack held across several events by a tie.
function checkPedals(visits,timing){
 const plan=sustainPlan(visits,timing);
 let at=0,tail=0;
 for(const [k,{measure:m,index}] of visits.entries()){
   for(const [v,row] of Object.entries({1:m.events,...m.layers})){
     const clock=timing.voiceClock[k](row);
     let pos=0;
     for(const [j,n] of row.entries()){
       if(n.pedal&&!n.r&&!n.cue){
         const offset=clock(pos),stop=timing.rests[k].find(([a])=>a>=offset)?.[0]??Infinity;
         tail=Math.max(tail,at+Math.min(stop,offset+1.35*Math.max(...plan[k][v][j])));
       }
       pos+=time(n)/2;
     }
   }
   at+=timing.bars[k](m.events.reduce((q,n)=>q+time(n)/2,0));
   if(k+1<visits.length&&visits[k+1].index!==index+1&&tail>at+1e-8)
     throw Error('第'+(index+1)+'小節の移動でペダルの余韻が続きます。奏で確認してください');
 }
}
// A flattened timeline no longer has repeat edges to reset earlier
// dynamics, speed and techniques. Emit an explicit restart only when
// unambiguous. Compare with two initial speeds so a missing metronome
// marking cannot be mistaken for an instruction to set a fixed BPM.
function restoreEntrances(visits,source,styles,measures){
 const bars=measures.map((measure,index)=>({index,measure}));
 const clocks=(order,score)=>{
   const ramps=hairpinSteps(score,time),curves=curveSteps(score,time);
   return [60,120].map(bpm=>tempoMap(order,0,order.length,bpm,100,ramps,curves));
 };
 const expected=clocks(visits,source),linear=clocks(bars,measures);
 if(measures.some(m=>rows(m).some(row=>row.some(n=>n.pedal))))
   for(const clock of expected)checkPedals(visits,clock);
 const before=playingStyles(bars,0,measures);
 const close=(a,b)=>Math.abs(a-b)<1e-8;
 const lane=(m,v)=>v===1?m.events:m.layers?.[v];
 const level=(clock,k,v)=>clock.dynamics[k][v-1]??clock.dynamics[k][0];
 const word=e=>e.words?.trim().toLowerCase();
 const change=(e,playing)=>playing.styles.get(e)??e;
 const held=k=>{throw Error('第'+(visits[k].index+1)+'小節の移動後の速度・強弱・奏法・補助音を再現できません。奏で確認してください')};
 for(const [k,m] of measures.entries()){
   if(!k||visits[k].index>visits[k-1].index)continue;
   const target=expected.map(t=>60/t.beatAt[k](0));
   const first=m.events[0];
   if(!first.slot&&!first.tempo&&!first.metric&&!first.words&&close(...target)&&
      close(Math.round(target[0]),target[0])&&target[0]>=20&&target[0]<=360&&
      linear.some((t,j)=>!close(60/t.beatAt[k](0),target[j])))first.tempo=Math.round(target[0]);
   for(const v of [1,2,3,4]){
     const row=lane(m,v);
     if(!row||row[0].slot)continue;
     const n=row[0],value=level(expected[0],k,v);
     if(!n.dyn&&!close(value,level(linear[0],k,v))){
       const key=Object.keys(pressures).find(key=>close(pressures[key],value));
       if(!key)held(k);
       n.dyn=key;
     }
     const j=row.findIndex(e=>!e.r&&!e.cue);
     if(j<0||word(row[j]))continue;
     const want=change(lane(visits[k].measure,v)[j],styles[k]);
     if(!!want.pizz!==!!change(row[j],before[k]).pizz)row[j].words=want.pizz?'pizz.':'arco';
   }
 }
 const actual=clocks(bars,measures),after=playingStyles(bars,0,measures);
 for(const [k,m] of measures.entries()){
   for(const v of [1,2,3,4]){
     const row=lane(m,v);
     if(!row||row[0].slot)continue;
     if(!row[0].dyn&&!close(level(expected[0],k,v),level(actual[0],k,v)))held(k);
     let q=0;
     for(const [j,e] of row.entries()){
       const a=change(lane(visits[k].measure,v)[j],styles[k]),b=change(e,after[k]);
       if(!e.r&&!e.cue&&(!!a.pizz!==!!b.pizz||a.contact!==b.contact||a.mute!==b.mute||a.trillStep!==b.trillStep||
          !m.events[0].soundName&&styles[k].soundName!==after[k].soundName))held(k);
       q+=time(e)/2;
       if(expected.some((t,i)=>!close(t.bars[k](q),actual[i].bars[k](q))))held(k);
     }
   }
 }
}
// Studio 4.7.8 interprets simultaneous per-voice octave directions as
// staff-wide. Bake the shift into *only* the detached performance copy.
// Retain the instrument's chromatic transpose, key and spelling: these
// are independent of the octave direction. Never add a clef shift here.
function soundOctaves(measures){
 // In a polyphonic bar Studio can reattach the final grace after a
 // primary note to the start of another voice after <backup>. Do not
 // export an audition that changes both the owner and timing.
 for(const [i,m] of measures.entries())if(Object.keys(m.layers??{}).length&&
   rows(m).some(row=>row.some(n=>graceNotes(n).some(g=>g.after))))
   throw Error('第'+(i+1)+'小節の複数声部の後打音をStudioで再現できません。奏で確認してください');
 if(!measures.some(m=>Object.keys(m.layers??{}).length&&rows(m).some(row=>row.some(n=>n.octave))))return;
 const fail=i=>{throw Error('第'+(i+1)+'小節のオクターブ線の実音を確定できません。奏で確認してください')};
 const shifted=new Set();
 if(!check(measures.map(m=>m.events),measures.map(m=>m.meter),measures))
   throw Error('オクターブ線の両端と声部を確認してください');
 for(const voice of [1,2,3,4]){
   const bars=measures.map(m=>voice===1?m.events:m.layers?.[voice]??[]);
   if(!validOctaves(bars)||voice!==1&&!checkLayer(measures,voice))
     throw Error('オクターブ線の両端と声部を確認してください');
   let prior;
   for(const [i,row] of bars.entries()){
     const transpose=measures[i].chromatic??0;
     for(const n of row){
       const previous=prior;prior=n;
       if(!n.octave)continue;
       shifted.add(n);
       if(!n.r){
         if(n.partial||n.overtone||n.tech==='harmonic'||n.effect==='harmonics'||
            n.ornament||n.trillPhase||n.pair||n.glide||n.delivery==='slide'||
            marksOf(n).some(a=>['trill','turn','inverted-turn','mordent','inverted-mordent'].includes(a))||
            n.drum!=null||n.cue)fail(i);
         if(previous&&members(previous).some(t=>t.tie)&&n===row[0]&&
            (measures[i-1]?.chromatic??0)!==transpose)fail(i);
         const shift=n.octave;
         const written=t=>{
           const p=t.p+7*shift,key=midi(t)+12*shift+transpose;
           if(!Number.isInteger(p)||p<7||p>56||!Number.isInteger(t.a)||t.drum!=null||
              !Number.isInteger(key)||key<0||key>127||midi({...t,p})+transpose!==key)fail(i);
           return p;
         };
         // Extended grace arrays still belong to the source, whereas
         // legacy grace is a relative interval from the principal note.
         if(n.graces)n.graces=n.graces.map(t=>({...t,p:written(t)}));
         else if(n.grace)for(const g of graceNotes(n))written(g);
         for(const tone of members(n))tone.p=written(tone);
       }
       delete n.octave;delete n.octaveNumber;delete n.octavePhase;
     }
     if(!row.length)prior=undefined;
   }
 }
 // Interchange through a single MIDI track cannot represent two
 // independently released voices at the same pitch. Never collapse
 // such a pair, even if the two notes have different spellings.
 for(const [i,m] of measures.entries()){
   const lanes=rows(m);
   if(!lanes.some(row=>row.some(n=>shifted.has(n))))continue;
   const div=divisions(lanes),attacks=[];
   for(const row of lanes){
     let tick=0;
     for(const n of row){
       const end=tick+duration(n,div);
       if(!n.r&&!n.cue){
         // Grace attacks are sequential in their own voice. Their
         // precise share of the note varies across players; reserve
         // the containing interval against other voices, not themselves.
         const tones=members(n),keys=new Set(tones.map(midi)),changed=shifted.has(n);
         if(changed&&keys.size!==tones.length)fail(i);
         for(const grace of graceNotes(n))keys.add(midi(grace));
         for(const key of keys)attacks.push([tick,end,key,changed]);
       }
       tick=end;
     }
   }
   const active=new Map(),baked=new Map();
   for(const [tick,end,key,changed] of attacks.sort((a,b)=>a[0]-b[0])){
     if((changed?active:baked).get(key)>tick)fail(i);
     if(changed)baked.set(key,end);
     active.set(key,Math.max(end,active.get(key)??0));
   }
 }
}

// An audition is a detached, one-way score. Keep the actual sounding
// events, including all selected voices, but never unfold the original
// file, local annotations, physical measure IDs or edit history.
export function playbackCopy(c){
 const route=indexedRoute(c.measures);
 if(route.length>512)throw Error('演奏専用コピーは反復展開後512小節までです。奏で範囲を指定して練習してください');
 const visits=Array.from({length:route.length},(_,i)=>route.at(i));
 const boundaries=new Set();
 let notes=0,bytes=0;
 const weights=new Map();
 for(const {measure:m} of visits){
   if(!weights.has(m)){
     let count=0,size=0;
     for(const row of rows(m)){
       size+=new TextEncoder().encode(JSON.stringify(row)).length;
       for(const n of row)count+=1+(n.chord?.length??0)+(n.graces?.length??(n.grace?1:0));
     }
     weights.set(m,{count,size});
   }
   const {count,size}=weights.get(m);
   notes+=count;bytes+=size;
   if(notes>8192||bytes>4*1024**2)throw Error('演奏専用コピーの上限（8,192音・4 MiB）を超えます');
 }
 // A jump must not silently reconnect a slur, trill or ramp with a
 // different endpoint, even when its MusicXML number happens to match.
 let open=0;
 for(const [i,m] of c.measures.entries()){
   for(const row of rows(m)){
     for(const n of row)for(const [type] of slurPoints(n))open+=type==='start'?1:-1;
     const last=row.at(-1);
     if([last.wedgePhase,last.curvePhase,last.trillPhase,last.octavePhase].some(v=>v==='start'||v==='continue'))boundaries.add(i);
   }
   if(open)boundaries.add(i);
 }
 const styles=playingStyles(visits,0,c.measures);
 const playback=visits.map(v=>v.index+1);
 const measures=visits.map(({index,measure:m},k)=>{
   const next=visits[k+1]?.index,jump=next!==index+1;
   if(jump&&(boundaries.has(index)||boundaries.has(next-1)))
     throw Error('第'+(index+1)+'小節の移動で接続線が切れます。奏で確認してください');
   const copy={...m,id:'kanade-playback-'+(k+1),number:String(k+1)};
   for(const key of ['signs','jumpMode','repeatStart','repeatEnd','repeatAfterJump','endingStart','endingStop','endingType',
                     'restSpan','pattern','breakBefore','format'])delete copy[key];
   const duplicate=row=>row.map((n,j)=>{
     const e={...n};
     if(n.chord)e.chord=n.chord.map(t=>({...t}));
     for(const member of [e,...e.chord??[]]){
       delete member.id;
       if(jump&&j===row.length-1)delete member.tie;
     }
     delete e.beatPattern;delete e.motif;
     if(jump&&j===row.length-1){
       delete e.glide;
       if(e.delivery==='slide')delete e.delivery;
     }
     if(/^sim(ile|\.)$/i.test(n.words?.trim()))delete e.words;
     const style=styles[k].styles.get(n);
     if(style)for(const key of ['art','extraArts','short','vibrato'])e[key]=style[key];
     return e;
   });
   copy.events=duplicate(m.events);
   if(m.layers)copy.layers=Object.fromEntries(Object.entries(m.layers).map(([v,row])=>[v,duplicate(row)]));
   return copy;
 });
 soundOctaves(measures);
 restoreEntrances(visits,c.measures,styles,measures);
 let count=0;
 const flatten=row=>{
   const result=studioTuplets(row);
   for(const n of result)count+=1+(n.chord?.length??0)+(n.graces?.length??(n.grace?1:0));
   if(count>8192)throw Error('演奏専用コピーの上限（8,192音）を超えます');
   return result;
 };
 for(const m of measures){
   m.events=flatten(m.events);
   for(const voice of Object.keys(m.layers??{}))m.layers[voice]=flatten(m.layers[voice]);
 }
 const raw=xml({title:title+c.title,part:c.part,bass:c.bass,measures,bars:measures.map(m=>m.events),
   meters:measures.map(m=>m.meter),clefs:measures.map(m=>m.clef)});
 const result=studioCopy(raw);
 if(result.unknown||nestedXML(result.text)||new TextEncoder().encode(result.text).length>4*1024**2)
   throw Error('演奏専用コピーの注記または書き出し容量を確認してください');
 return {xml:result.text,playback};
}

// Studio 4.7.8 may stall while importing <other-notation>. Only recognized,
// hidden Kanade marks are relocated in a detached interchange copy. Unknown
// notations (including contents of unselected parts) stay in the original.
const movable=tag=>tag.matches('part > measure > note > notations > other-notation')&&
 tag.getAttribute('type')==='single'&&tag.getAttribute('print-object')==='no'&&tag.attributes.length===2&&
 tag.childNodes.length===1&&tag.firstChild.nodeType===3&&privateNotation(tag.textContent);
export function studioCopy(raw){
 if(!raw.includes('other-notation'))return {text:raw,moved:0};
 const {doc}=indexMusic(raw);
 const tags=[...doc.querySelectorAll('other-notation')];
 if(!tags.length)return {text:raw,moved:0};
 const unknown=tags.filter(tag=>!movable(tag)).length;
 if(unknown)return {text:raw,moved:0,unknown};
 const seen=new Set();
 for(const tag of tags){
   const parent=tag.parentElement,note=parent.parentElement;
   const element=k=>doc.createElementNS(note.namespaceURI,k);
   if(!seen.has(note)){
     if(note.querySelector(':scope > play > other-play[type="kanade-notation"]'))return {text:raw,moved:0,unknown:1};
     seen.add(note);
   }
   let play=note.querySelector(':scope > play');
   if(!play){play=element('play');note.insertBefore(play,note.querySelector(':scope > listen'))}
   const other=element('other-play');
   other.setAttribute('type','kanade-notation');other.textContent=tag.textContent;
   play.append(other);
   tag.remove();
   if(!parent.childNodes.length&&!parent.attributes.length)parent.remove();
 }
 const text=new XMLSerializer().serializeToString(doc).replace(/^<\?xml\s+[^?]*\?>/i,'');
 if(!indexMusic(text).doc.documentElement.isEqualNode(doc.documentElement))
   throw Error('Studio用コピーの注記を照合できません');
 return {text,moved:tags.length};
}

// Keep the original staff roles for other readers. Studio 4.7.8 loses them,
// so this separate listening copy also marks each silent note explicitly.
export function cueStaffCopy(raw){
 const {doc,parts,roles}=indexMusic(raw);
 if(!roles.some(r=>r[3]==='cue')||roles.some(r=>!['regular','cue'].includes(r[3])))
   throw Error('合図譜と通常譜だけの構成で確認してください');
 const edits=[];
 for(const part of parts){
   const active=new Set();
   for(const bar of part.children){
     if(bar.localName!=='measure')continue;
     for(const el of bar.querySelectorAll(':scope > attributes > staff-details > staff-type')){
       const staff=Number(el.parentElement.getAttribute('number')??1);
       if(el.textContent.trim()==='cue')active.add(staff);else active.delete(staff);
     }
     for(const note of bar.querySelectorAll(':scope > note')){
       if(!active.has(Number(note.querySelector(':scope > staff')?.textContent??1))||note.querySelector(':scope > rest'))continue;
       if(note.querySelector('tie,tied,listen,play,grace[steal-time-previous]'))
         throw Error('合図譜のタイ・演奏指定・後打音を原文で確認してください');
       if(note.querySelector(':scope > cue'))continue;
       const cue=doc.createElementNS(note.namespaceURI,'cue');
       const first=note.firstElementChild;
       note.insertBefore(cue,first?.localName==='grace'?first.nextElementSibling:first);
       edits.push(cue);
     }
   }
 }
 const text=new XMLSerializer().serializeToString(doc).replace(/^<\?xml\s+[^?]*\?>/i,'');
 const result=indexMusic(text);
 if(!result.doc.documentElement.isEqualNode(doc.documentElement))throw Error('合図譜のコピーを確認できません');
 // Marking the cues cannot repair other playback losses in the same score.
 const risks=studioRisks(text,{playback:true,cueMarked:true});
 if(risks.length)throw Error(risks.join(' ')+' 合図譜の発音確認用コピーは作成できません');
 for(const el of edits)el.remove();
 if(!doc.documentElement.isEqualNode(indexMusic(raw).doc.documentElement))throw Error('原文との対応を確認できません');
 return text;
}
