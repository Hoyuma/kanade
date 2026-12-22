import {graceNotes} from './graces.mjs';
import {codaChains} from './route.mjs';
import {musicText} from './mxl.mjs';
import {roleChanges,orderedLanes,staffRoles} from './staff-roles.mjs';
import {validTab,midi} from './tab.mjs';
import {validSlides} from './slides.mjs';
import {readSlurs} from './connections.mjs';
import {projectOctaves} from './octaves.mjs';
import {validTechniques} from './techniques.mjs';
import {validDrums,drumIndex,readDrum} from './drums.mjs';
// MusicXML stays intact in the received file. This index is a transient view,
// never a replacement for other parts, voices, lyrics, layout or unknown data.
import {parse,name,accidental,diatonicSteps} from './score.mjs';
import {members,matchesTone,checkLayer,spans,alterations,meterLength,ticks,keyAlter,implicitBar} from './model.mjs';
import {newMeasure,digest} from './document.mjs';

import {fraction,add} from './rhythm.mjs';
import {staffAttributes,projectStaff,selectedStaff,normalizeStaffNumbers} from './inline-projection.mjs';
import {staffTimes,validInline} from './inline.mjs';
export {fraction,add};
const value=(e,k)=>e.querySelector(':scope > '+k)?.textContent.trim();
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
import {readRepeat} from './repeat-xml.mjs';
import {readSigns} from './route.mjs';
const sourceFile=raw=>new Blob([raw],{type:'application/vnd.recordare.musicxml+xml'});

export function indexMusic(text){
 if(/<!ENTITY|<!\[|\0/i.test(text))throw Error('特殊な XML は扱えません');
 const doc=new DOMParser().parseFromString(text,'application/xml');
 if(doc.querySelector('parsererror')||doc.documentElement.tagName!=='score-partwise')throw Error('非圧縮の score-partwise を選んでください');
 const parts=[...doc.documentElement.children].filter(e=>e.tagName==='part');
 if(!parts.length||doc.querySelectorAll('part > measure').length>12000)throw Error('1〜12,000 小節の原文索引に対応しています');
 normalizeStaffNumbers(doc);
 const events=[],lanes=new Map(),staffChanges=[],octaves=[];
 let attrIndex=0;
 for(const [p,part] of parts.entries()){
   let div=0;
   const state={key:new Map(),time:new Map(),transpose:new Map()};
   const measures=[...part.children].filter(m=>m.tagName==='measure');
   for(const [i,m] of measures.entries()){
     let pos=[0,1],last=null,end=[0,1];
     const start=events.length,marks=[];
     for(const el of m.children){
       if(el.tagName==='direction'&&el.querySelector('octave-shift'))octaves.push({p,i,at:pos,next:events.length,
         graceLane:last?.grace&&!last.el.querySelector('grace[steal-time-previous]')?last.lane:null});
       if(el.tagName==='attributes'){
         marks.push({p,i,at:pos,index:attrIndex,el,next:events.length});
         attrIndex++;
         if(value(el,'divisions')!=null)div=Number(value(el,'divisions'));
       }
       if(!['note','forward','backup'].includes(el.tagName))continue;
       const grace=!!el.querySelector(':scope > grace'),chord=!!el.querySelector(':scope > chord');
       const duration=grace?[0,1]:fraction(Number(value(el,'duration')),div);
       if(!grace&&duration[0]<=0)throw Error('音価は正の値が必要です');
       if(el.tagName!=='note'){
         pos=add(pos,[duration[0]*(el.tagName==='backup'?-1:1),duration[1]]);
         if(pos[0]*end[1]>end[0]*pos[1])end=pos;
         if(pos[0]<0)throw Error('小節の開始を越えた声部です');
         last=null;continue;
       }
       const staff=value(el,'staff')||'1',voice=value(el,'voice')||'1';
       const lane=JSON.stringify([p,staff,voice]);
       if(chord&&last?.lane!==lane)throw Error('和音の先頭が不明です');
       if(!lanes.has(lane))lanes.set(lane,{p,staff,voice});
       const onset=chord?last.onset:pos;
       const event={p,i,staff,voice,lane,el,chord,grace,onset,duration,
         pitch:value(el,'pitch > step')?value(el,'pitch > step')+value(el,'pitch > octave'):
           el.querySelector(':scope > unpitched')?'打楽器 '+(value(el,'unpitched > display-step')??'')+(value(el,'unpitched > display-octave')??''):'休符',
         alter:Number(value(el,'pitch > alter')||0),beams:[...el.querySelectorAll('beam')].map(n=>n.textContent),
         tuplet:value(el,'time-modification > actual-notes'),ties:[...el.querySelectorAll('tie')].map(n=>n.getAttribute('type'))};
       events.push(event);
       if(!chord){last=event;pos=add(pos,duration)}
       if(pos[0]*end[1]>end[0]*pos[1])end=pos;
     }
     staffAttributes(state,marks,events.slice(start));
     for(const mark of marks)if((mark.at[0]||mark.next>start)&&mark.el.querySelector('clef,key,time')){
       mark.owner=events[mark.next]?.lane;
       mark.end=eq(mark.at,end);
       staffChanges.push(mark);
     }
   }
 }
 if(!events.length&&!doc.querySelector('forward > voice'))throw Error('音符または休符を確認できません');
 const roles=doc.querySelector('staff-type')?roleChanges(parts):[];
 const leading=parts[0].querySelector('measure > forward,measure > note');
 if(parts.length===1&&doc.querySelector('forward > voice')&&(!lanes.has('[0,"1","1"]')||
   leading?.tagName==='forward'&&value(leading,'voice')==='1'&&(value(leading,'staff')??'1')==='1')){
   const first='[0,"1","1"]';
   return {doc,parts,events,roles,staffChanges,octaves,lanes:new Map([[first,{p:0,staff:'1',voice:'1'}],...lanes])};
 }
 return {doc,parts,events,roles,lanes,staffChanges,octaves};
}

// A part copy is taken from the source tree, never reconstructed from a
// single projected voice. Retain all staves, instruments and unknown marks.
export function partList(index){
 const ids=new Set(),items=[...index.doc.querySelectorAll('part-list > score-part')];
 if(items.length!==index.parts.length)throw Error('原文のパート数と一覧が一致しません');
 return index.parts.map((part,p)=>{
   const id=part.getAttribute('id'),matches=items.filter(el=>el.getAttribute('id')===id);
   if(!id||ids.has(id)||matches.length!==1)throw Error('原文のパートIDが重複または欠落しています');
   ids.add(id);
   return {id,p,name:value(matches[0],'part-name')||'パート '+(p+1),count:part.querySelectorAll(':scope > measure').length};
 });
}
export function extractPart(index,p){
 const selected=partList(index)[p];
 if(!selected||!Number.isInteger(p))throw Error('パートを選択してください');
 const doc=index.doc.cloneNode(true);
 for(const el of doc.querySelectorAll('part-list > part-group'))el.remove();
 for(const el of doc.querySelectorAll('part-list > score-part,score-partwise > part')){
   if(el.getAttribute('id')!==selected.id)el.remove();
 }
 const copy=new XMLSerializer().serializeToString(doc).replace(/^<\?xml\s+[^?]*\?>/i,'');
 const result=indexMusic(copy);
 if(result.parts.length!==1||!result.parts[0].isEqualNode(index.parts[p]))throw Error('パート譜を原文と照合できません');
 return copy;
}

// Engraving positions never change what a mark means.
const markKey=e=>e.tagName+' '+[...e.attributes].filter(a=>!/^((default|relative)-[xy]|placement|font-.*|color|id)$/.test(a.name))
 .map(a=>a.name+'='+a.value).sort().join()+' '+[...e.children].map(markKey).join()+' '+(e.children.length?'':e.textContent.trim());

// Marks on an added chord tone that the edition cannot hold. Only an identical
// mark on the leading note covers the whole chord; a fingering is per tone.
function memberMarks(el,root){
 const expand=e=>[...e.querySelectorAll(':scope > notations > *')].flatMap(e=>
   ['technical','articulations','ornaments'].includes(e.tagName)?[...e.children]:[e]);
 const held=new Set(expand(root).map(markKey));
 const marks=expand(el).filter(e=>!['tied','slur','tuplet','string','fret'].includes(e.tagName)&&
   (e.tagName==='fingering'||!held.has(markKey(e)))).map(e=>e.tagName);
 const head=e=>(value(e,'notehead')||'normal')+(e.querySelector(':scope > notehead[parentheses="yes"]')?'()':'');
 if(head(el)!==head(root))marks.push('notehead');
 if(el.querySelector(':scope > accidental[parentheses="yes"]'))marks.push('accidental');
 const stem=value(el,'stem');
 if(stem&&value(root,'stem')&&stem!==value(root,'stem'))marks.push('stem');
 for(const k of ['lyric','play'])if(el.querySelector(':scope > '+k))marks.push(k);
 return marks;
}

// A note holds one instruction and one tempo. An extra one, or one with no
// following note in this voice, does not reach the edition.
function looseDirections(m,selected,staff,voice){
 const lost=[],{printed}=readRepeat(m);
 let words=0,tempo=0;
 const flush=()=>{if(words)lost.push('文字指示');if(tempo)lost.push('速度');words=tempo=0};
 for(const el of m.children){
   if(selected.has(el)){words=tempo=0;continue}
   if(el.tagName!=='direction'||printed.has(el)||el.querySelector('other-play')||
      (value(el,'voice')||voice)!==voice||(value(el,'staff')||staff)!==staff)continue;
   const texts=[...el.querySelectorAll('direction-type > words')].map(e=>e.textContent.trim())
     .filter(t=>t&&!/^(D\.[SC]\.|Fine|To Coda|Coda|Segno|\uE047|\uE048|\u{1D10B}|\u{1D10C})/u.test(t));
   if(texts.length&&(texts.length>1||words))lost.push('文字指示');
   if(texts.length)words=1;
   if(el.querySelector('metronome,sound[tempo]')){if(tempo)lost.push('速度');tempo=1}
 }
 flush();
 return lost;
}

// Exactly what this projection leaves behind, by measure. A chord whose tones
// all reached the edition is not a loss.
function projectionLoss(index,p,staff,voice,lane,omitted){
 const lost=new Map(),mixed=new Set(),selected=new Set();
 const add=(i,text)=>{if(!lost.has(i))lost.set(i,new Set());lost.get(i).add(text)};
 let root;
 for(const e of index.events){
   if(e.p!==p)continue;
   if(e.lane!==lane){mixed.add(e.i);add(e.i,(e.staff===staff?'':'五線 '+e.staff+' ・ ')+'声部 '+e.voice);continue}
   if(!e.chord){root=e.el;if(!e.grace)selected.add(e.el);continue}
   if(e.grace)add(e.i,'装飾音の和音');
   else if(omitted.has(e))add(e.i,'和音の構成音');
   else for(const mark of memberMarks(e.el,root))add(e.i,'和音の追加音の '+mark);
 }
 for(const [i,m] of [...index.parts[p].querySelectorAll(':scope > measure')].entries()){
   // Time moved without another voice carries an offset or a gap that a
   // continuous line of notes cannot express.
   if(!mixed.has(i)&&m.querySelector(':scope > backup,:scope > forward'))add(i,'拍の位置の移動');
   for(const text of looseDirections(m,selected,staff,voice))add(i,text);
   for(const d of m.querySelectorAll(':scope > direction')){
     const v=value(d,'voice')||voice,s=value(d,'staff')||staff;
     if(v!==voice||s!==staff)add(i,(s===staff?'':'五線 '+s+' ・ ')+'声部 '+v);
   }
 }
 return lost;
}

// Select a continuous staff and voice. Reject gaps instead of moving notes in time.
export function project(index,lane=orderedLanes(index)[0]?.lane,fill=null,shared=false){
 const {doc,parts,events,lanes}=index;
 if(!lanes.has(lane))throw Error('選択した声部が見つかりません');
 const {p,staff,voice}=lanes.get(lane);
 const selected=events.filter(e=>e.lane===lane&&!e.chord);
 let i=-1,pos;
 for(const e of selected){
   if(i!==e.i){i=e.i;pos=[0,1]}
   if(!eq(e.onset,pos))throw Error('選択した声部の空白・重なりは原文で確認してください');
   pos=add(pos,e.duration);
 }
 const copy=doc.cloneNode(true);
 const nodes=copy.querySelectorAll('part > measure > note');
 const tails=projectStaff(index,copy,nodes,p,staff,lane,shared);
 projectOctaves(index,copy,nodes,lane);
 // A harmony or bass figure is attached to the upcoming voice's event.
 const ownership=new Map(Array.from(nodes,(node,j)=>[node,events[j].lane]));
 for(const item of copy.querySelectorAll('measure > harmony,measure > figured-bass')){
   let next=item.nextElementSibling;
   while(next&&next.tagName!=='note')next=next.nextElementSibling;
   if(next&&ownership.get(next)!==lane)item.remove();
 }
 events.forEach((e,j)=>{
   if(e.lane===lane&&e.chord&&e.el.querySelector('glissando,slide'))
     throw Error('和音構成音の滑奏線は原文で確認してください');
   if(e.lane===lane&&e.chord&&e.el.querySelector('wavy-line'))
     throw Error('和音の追加音に指定されたトリル延長線は原文で確認してください');
   if(e.lane===lane&&e.chord&&e.el.querySelector(':scope > beam[fan]:not([fan="none"])'))
     throw Error('和音の追加音に指定された加速・減速連桁は原文で確認してください');
   if(e.lane!==lane||e.chord)nodes[j].remove();
 });
 copy.querySelectorAll('part').forEach((part,j)=>{if(j!==p)part.remove()});
 copy.querySelectorAll('score-part').forEach(part=>{if(part.id!==parts[p].id)part.remove()});
 copy.querySelectorAll('attributes > [number],attributes > clef').forEach(a=>{if(!selectedStaff(a,staff))a.remove()});
 const navigation=[];
 for(const m of copy.querySelectorAll('part > measure')){
   const {end,attrs,printed}=readRepeat(m);
   navigation.push(readSigns(m,printed));
   if(attrs.repeatAfterJump!=null)end.setAttribute('after-jump',attrs.repeatAfterJump?'yes':'no');
   if(printed.size&&!end.hasAttribute('times'))end.setAttribute('times',attrs.repeatEnd);
 }
 copy.querySelectorAll('direction').forEach(d=>{
   if((value(d,'voice')||voice)!==voice||(value(d,'staff')||staff)!==staff)d.remove();
 });
 const slots=new Set();
 let div=0;
 for(const [i,m] of [...copy.querySelectorAll('part > measure')].entries()){
   div=Number(m.querySelector('attributes > divisions')?.textContent??div);
   if(m.querySelector('note'))continue;
   const step=m.querySelector('forward > duration');
   const beats=fill?.[i];
   const d=beats!=null?beats*div/2:step?Number(step.textContent):0;
   if(!Number.isSafeInteger(d)||d<=0)throw Error('声部の未入力区間を原文で確認してください');
   const n=copy.createElement('note'),duration=copy.createElement('duration');
   duration.textContent=String(d);n.append(copy.createElement('rest'),duration);
   m.insertBefore(n,tails?.get(i)??null);slots.add(i);
 }
 copy.querySelectorAll('backup,forward').forEach(e=>e.remove());
 // Validate ties and slurs only after restoring every chord member. The target
 // of a leading note can be a secondary note of the following chord.
 const hasTie=(e,type)=>e.ties.includes(type)||!!e.el.querySelector('tied[type="'+type+'"]');
 copy.querySelectorAll('tie,tied,slur').forEach(node=>node.remove());
 const roles=staffRoles(index.roles.filter(([part])=>p===part),staff,copy.querySelectorAll('part > measure').length);
 const music=parse(new XMLSerializer().serializeToString(copy),{roles});
 for(const [i,signs] of navigation.entries())Object.assign(music.attributes[i],signs);
 if(index.roles?.length)music.staffRoles=index.roles;
 for(const i of slots){
   if(music.bars[i][0].octave)throw Error('オクターブ線が声部の空白をまたいでいます。原文を確認してください');
   music.bars[i][0].slot=true;
 }
 const notes=selected.filter(e=>!e.grace);
 if(notes.length+slots.size!==music.bars.flat().length)throw Error('原文の音符を一意に対応付けられません');
 const roots=music.bars.flat().filter(n=>!n.slot);
 // Only reuse a truly unique XML ID. In particular never borrow the
 // identity of a different chord member or a projected-out voice.
 const occurrences=new Map();
 if(events.some(e=>e.lane===lane&&e.chord&&e.el.hasAttribute('id'))){
   for(const el of doc.querySelectorAll('[id]')){
     const id=el.getAttribute('id');
     occurrences.set(id,(occurrences.get(id)??0)+1);
   }
 }
 const drums=drumIndex(copy.querySelector('part-list > score-part'));
 let posInPart=-1;
 const omitted=new Set();
 for(const e of events){
   if(e.lane!==lane)continue;
   if(e.grace){
     if(e.el.querySelector('slur'))throw Error('装飾音のスラーは原文で確認してください');
     continue;
   }
   if(!e.chord){
     const n=roots[++posInPart];
     const previous=roots[posInPart-1];
     if(!!n.cue!==!!previous?.cue&&members(previous).some(t=>t.tie))
       throw Error('キューと通常音のタイを原文で確認してください');
     readSlurs(e.el,n);
     n.tie=hasTie(e,'start');
     if(hasTie(e,'stop')!==members(roots[posInPart-1]).some(p=>p.tie&&matchesTone(n,p)))
       throw Error('タイの両端を確認してください');
     continue;
   }
   const base=roots[posInPart],step='CDEFGAB'.indexOf(value(e.el,'pitch > step'));
   const drum=readDrum(e.el,drums);
   const omit=()=>{omitted.add(e);if(e.el.querySelector('slur'))throw Error('スラーの構成音を原文で確認してください')};
   if(!base||base.r||step<0&&!drum||!eq(e.duration,notes[posInPart].duration)){omit();continue}
   const p=drum?.p??(7*(Number(value(e.el,'pitch > octave'))-(base.octave??0))+step);
   if(!Number.isInteger(p)||p<7||p>56||!alterations.includes(e.alter)||base.chord?.length>=11){omit();continue}
   const tie=hasTie(e,'start'),stop=hasTie(e,'stop');
   if(stop!==members(roots[posInPart-1]).some(t=>t.tie&&t.p===p&&t.a===e.alter))
     throw Error('和音のタイの両端を確認してください');
   const string=e.el.querySelector('technical > string'),fret=e.el.querySelector('technical > fret');
   const tone={p,a:e.alter,...drum,...(tie?{tie:true}:{}),...(string?{string:+string.textContent}:{}),...(fret?{fret:+fret.textContent}:{})};
   const cue=roles[e.i]==='cue'||!!e.el.querySelector(':scope > cue');
   if(base.cue&&!cue)throw Error('和音の先頭がキューです。通常音との対応を原文で確認してください');
   if(!base.cue&&cue){
     if(tie||stop)throw Error('キューの構成音にタイがあります。原文で確認してください');
     tone.cue=true;
   }
   const id=e.el.getAttribute('id');
   if(id&&id!=='P1'&&/^[a-zA-Z_][a-zA-Z0-9_-]{0,127}$/.test(id)&&occurrences.get(id)===1)tone.id=id;
   readSlurs(e.el,tone);
   (base.chord??=[]).push(tone);
 }
 for(const [i,row] of music.bars.entries()){
   const attrs=music.attributes[i];
   if(!validSlides(music.bars,i,music.attributes,midi)||!validTechniques(row,music.bars[i+1]?.[0]))
     throw Error('和音の構成音と奏法・滑奏線の関係を確認してください');
   if(!validTab(attrs,row)||!validDrums(attrs,row))throw Error('和音の弦・フレット、打楽器と音高の対応を確認してください');
 }
 spans(music.bars);
 const label='パート '+(p+1)+' ・ 五線 '+staff+' ・ 声部 '+voice;
 const skipped=events.filter(e=>e.lane===lane&&e.chord).length-roots.reduce((a,n)=>a+(n.chord?.length??0),0);
 const summary=label+'　'+parts.length+' パート、'+lanes.size+' 声部、和音の追加音 '+events.filter(e=>e.chord).length+' 音'+
   (skipped?'。選択声部で表示できない追加音 '+skipped+' 音は原文で確認してください。':'');
 return {music,notes,lane,label,summary,lost:projectionLoss(index,p,staff,voice,lane,omitted),...index};
}

// A synced original need not begin with the edited part. The synchronized
// edition (if any) subsequently restores the exact selected lane.
export function projectVoices(index,lane=orderedLanes(index)[0]?.lane){
 const primary=project(index,lane,null,index.lanes.get(lane)?.voice==='1'),{p,staff,voice}=index.lanes.get(primary.lane);
 if(voice!=='1')return primary;
 const music=primary.music;
 const sizes=music.meters.map((meter,i)=>music.attributes[i].pickup?music.attributes[i].pickup/6:meterLength(meter));
 for(const [key,other] of index.lanes){
   if(other.p!==p||other.staff!==staff||other.voice==='1')continue;
   if(!['2','3','4'].includes(other.voice)){
     if(index.staffChanges?.some(mark=>mark.owner===key&&!mark.end))
       throw Error('投影外の声部に小節途中の譜表変更があります。合奏譜で確認してください');
     continue;
   }
   try{
     const layer=project(index,key,sizes,true).music;
     const bars=layer.bars.map((bar,i)=>{
       if(bar[0].slot)return null;
       if((layer.attributes[i].pickup??null)!==(music.attributes[i].pickup??null))
         throw Error('声部の拍数・接続線を確認してください');
       return newMeasure(bar,i+1,layer.meters[i],layer.clefs[i]).events;
     });
     if(!checkLayer(bars.map((bar,i)=>({meter:layer.meters[i],...layer.attributes[i],
       layers:{[other.voice]:bar}})),other.voice))throw Error('声部の接続を確認してください');
     bars.forEach((bar,i)=>{if(bar)(music.attributes[i].layers??={})[other.voice]=bar});
     primary.summary+=' ・ 声部'+other.voice+'を表示';
   }catch(error){
     if(index.staffChanges?.some(mark=>mark.owner===key&&!mark.end))throw error;
     primary.summary+=' ・ 声部'+other.voice+'は原文で確認';
   }
 }
 if(!music.bars.every((b,i)=>validInline(b,music.attributes[i])))
   throw Error('声部間の途中変更を確認してください');
 return primary;
}
export function firstReadable(index){
 let first;
 for(const {lane} of orderedLanes(index).slice(0,16)){
   try{return project(index,lane)}catch(e){first??=e}
 }
 throw first??Error('読み込める声部がありません');
}

// Studio can move the leading note of a chord to a different slot. Compare
// the complete set of pitches, retaining multiplicity and the original IDs.
const pitches=notes=>notes.map(t=>[t.p,t.a]).sort(([p,a],[q,b])=>p-q||a-b);
const tones=n=>pitches([n,...n.chord??[]]);
const samePitch=(a,b)=>a.r&&b.r||eq(tones(a),tones(b));
import {symbols,structure} from './notation-identity.mjs';
const identity=m=>[m.id,...m.events.map(n=>n.id)];
// MuseScore labels implicit measures X1, X2, ... while normalizing printed numbers.
function printedNumbers(measures){
 let x=0;
 return measures.map((m,i)=>{
   const labels=[m.number];
   if(implicitBar(m,i,measures.length)){
     if(m.number!=='0')labels.push('X'+(++x));
     // Studio may export a leading pickup as X1, then 0 on the next pass.
     if(i===0)labels.push('0');
   }
   return labels;
 });
}
const flatten=(p,i)=>({number:p.numbers[i],meter:p.meters[i],clef:p.clefs[i],...p.attributes?.[i]});
// Studio renames linked markers to segno/codab and drops the qualifier
// on plain jumps. For independent complete chains, compare locations and
// pairing of every sign. Never normalize an unmatched or duplicate marker.
function returnedStructure(c,p){
 const incoming=c.measures.map((_,i)=>flatten(p,i));
 const canonical=rows=>{
   // A first ending can hide To Coda on a later traversal. The implicit
   // rule may finish a route where an explicit al Coda must report a fault.
   const repeated=rows.some(m=>m.repeatStart||m.repeatEnd||m.endingStart!=null||m.endingStop!=null);
   const chains=codaChains(rows);
   if(chains)return rows.map((m,i)=>{
     if(!chains.has(i))return structure(m);
     const [k]=Object.keys(m.signs);
     return structure({...m,signs:{[k]:String(chains.get(i))},
       jumpMode:k==='dalsegno'?'coda':m.jumpMode});
   });
   const found=new Map();
   for(const m of rows)for(const [key,val] of Object.entries(m.signs??{})){
     if(found.has(key))return;
     found.set(key,val);
   }
   if(found.has('dacapo')===found.has('dalsegno')||
      found.get('segno')!==found.get('dalsegno')||found.get('coda')!==found.get('tocoda'))return;
   // A jump activates only the markers reached on the return path. Do
   // not infer an ending when markers compete or lie before the return.
   const from=found.has('dacapo')?0:rows.findIndex(m=>m.signs?.segno);
   const ambiguous=found.has('fine')&&found.has('tocoda')||
     rows.slice(0,from).some(m=>m.signs?.fine||m.signs?.tocoda);
   return rows.map(m=>{
     const signs=m.signs&&Object.fromEntries(Object.keys(m.signs).sort().map(k=>
       [k,['segno','dalsegno','coda','tocoda'].includes(k)?'linked':m.signs[k]]));
     const jump=signs?.dacapo||signs?.dalsegno;
     const implied=found.has('fine')?'fine':found.has('tocoda')?'coda':'plain';
     return structure({...m,signs,jumpMode:jump&&!repeated&&!ambiguous&&!m.jumpMode?implied:m.jumpMode});
   });
 };
 const old=canonical(c.measures),next=canonical(incoming);
 return i=>old&&next?eq(old[i],next[i]):eq(structure(c.measures[i]),structure(incoming[i]));
}
const chordIdentity=m=>m.events.filter(n=>n.chord?.length).map(n=>members(n).map(t=>t.id));
const ordered=n=>members(n).map(t=>[t.p,t.a]);
const chordHash=c=>digest(new Blob([JSON.stringify(c.measures.map(m=>m.events.filter(n=>n.chord?.length)
  .map(n=>members(n).map(t=>[t.id,t.p,t.a]))))]));
export async function linkSource(c,file,edition,returned=false){
 const chords=c.measures.map(chordIdentity);
 c.measures[0].xmlLink={layoutKnown:true,hash:await digest(file),lane:edition.lane,summary:edition.summary,
   ids:c.measures.map(identity),...(chords.some(row=>row.length)?returned?{returnChordHash:await chordHash(c)}:{chordIds:chords}:{}),...(edition.roles?.length?{staffRoles:edition.roles}:{}),returned};
}

// Studio engraves stems even when no stem direction was specified. Keep
// that automatic layout in the returned file without making it a manual
// property of every note. Explicit directions in Kanade remain protected.
function returnedEvent(before,after){
 if(!after.stem||before.stem)return after;
 const event={...after};
 delete event.stem;
 return event;
}
// Patch only identified chord tones, never a pitch-sorted projection.
// Reuse ensemble verification to keep other staves and following accidentals.
async function patchMembers(c,source,raw,edition){
 const old=edition.music.bars.flat(),notes=c.measures.flatMap(m=>m.events);
 if(!eq(source.ids,c.measures.map(identity))||notes.length!==old.length)throw Error('音や小節の追加・削除後は原文に安全に反映できません');
 const ids=c.measures.map(chordIdentity);
 if(source.chordIds&&!eq(source.chordIds,ids))throw Error('和音の構成音が変更されました');
 if(!ids.some(row=>row.length)&&!old.some(n=>n.chord?.length))return edition;
 const reordered=source.returned&&source.returnChordHash&&source.returnChordHash===await chordHash(c);
 const changes=[];
 for(let k=0;k<notes.length;k++){
   const n=notes[k],prior=old[k];
   if((n.chord?.length??0)!==(prior.chord?.length??0))throw Error('和音の音数が変わりました');
   if(n.chord?.length&&reordered&&samePitch(n,prior))continue;
   if(n.chord?.length&&!source.chordIds&&!eq(ordered(n),ordered(prior)))throw Error('和音の構成音の対応が不明です');
   if(!n.r&&!prior.r&&!matchesTone(n,prior))changes.push({k,j:0,initial:prior,t:n});
   for(const [j,t] of (n.chord??[]).entries()){
     const initial=prior.chord[j];
     if(!matchesTone(initial,t))changes.push({k,j:j+1,initial,t});
   }
 }
 if(!changes.length)return edition;
 const {ensemble,changePart,ensembleXML}=await import('./ensemble.mjs');
 const session=ensemble(raw),groups=[];
 for(const [serial,e] of session.index.events.entries()){
   if(e.lane!==source.lane||e.grace)continue;
   if(!e.chord)groups.push([]);
   groups.at(-1).push(serial);
 }
 if(groups.length!==notes.length)throw Error('和音の所属を特定できません');
 for(const {k,j,initial,t} of changes){
   const serial=groups[k][j],r=session.records.get(serial);
   if(groups[k].length!==1+(notes[k].chord?.length??0)||!r||r.member!==j||!matchesTone(r.t,initial)||
      r.el.querySelector('technical, unpitched, accidental-text, play, listen, cue, instrument, rest, accidental[smufl]')||
      !/^step( alter)? octave$/.test([...r.el.querySelector(':scope > pitch')?.children??[]].map(e=>e.localName).join(' '))||
      j&&[...r.el.children].some(e=>!['chord','pitch','duration','voice','type','dot','accidental','stem','notehead','staff','beam','notations','lyric'].includes(e.localName))||r.n.octave)
     throw Error('和音の構成音を原文に安全に反映できません');
   changePart(session,serial,t.p,t.a);
 }
 return project(indexMusic(ensembleXML(session)),source.lane,null,c.measures.some(m=>Object.keys(m.layers??{}).length));
}

const intervals=m=>[m.chromatic??0,m.diatonic??diatonicSteps(m.chromatic??0)];
// Restore missing transpositions on a verified single staff in a copy. Never
// replace explicit instrument data, even when it looks like a zero shift.
function addInstrumentRanges(c,source,edition,shared){
 const {music,doc,parts,lanes}=edition;
 if(music.attributes.length!==c.measures.length)return edition;
 const changed=c.measures.filter((m,i)=>!eq(intervals(m),intervals(music.attributes[i])));
 if(!changed.length)return edition;
 const {p,staff}=lanes.get(source.lane),part=parts[p];
 const unsafe=()=>{throw Error('楽器の移調指定を原文と照合できません。編集譜を別に書き出してください')};
 const sourceEvents=edition.events.filter(e=>e.lane===source.lane);
 const projected=music.bars.flat();
 if(sourceEvents.filter(e=>e.chord).length!==projected.reduce((n,e)=>n+(e.chord?.length??0),0)||
    sourceEvents.filter(e=>e.grace).length!==projected.reduce((n,e)=>n+graceNotes(e).length,0))unsafe();
 const labels=[...part.querySelectorAll('note > instrument')];
 const instruments=new Set(labels.map(node=>node.getAttribute('id')));
 const id=part.getAttribute('id');
 const declared=[...doc.querySelectorAll('score-part')].find(e=>e.getAttribute('id')===id);
 if(!declared||!labels.length&&declared.querySelectorAll('score-instrument').length>1||part.querySelector('sound > midi-instrument'))unsafe();
 if(source.returned||changed.some(m=>!m.routeEdited||m.staffKind==='percussion'||m.staffKind==='TAB')||staff!=='1'||
    doc.querySelector('defaults > concert-score')||instruments.size>1||labels.some(node=>!node.getAttribute('id'))||
    (labels.length&&[...part.querySelectorAll('note')].some(n=>!n.querySelector(':scope > instrument,:scope > rest')))||
    [...part.querySelectorAll('clef > sign')].some(sign=>['percussion','TAB'].includes(sign.textContent.trim()))||
    part.querySelector('transpose,for-part,part-transpose,instrument-change,staff-tuning,unpitched')||
    [...part.querySelectorAll('staves,staff')].some(e=>e.textContent.trim()!=='1')||
    [...lanes].some(([key,row])=>row.p===p&&key!==source.lane))unsafe();
 const bars=[...part.children].filter(e=>e.localName==='measure');
 if(bars.length!==c.measures.length)unsafe();
 let last=[0,0];
 for(const [i,m] of c.measures.entries()){
   const step=intervals(m);
   if(eq(step,last))continue;
   const bar=bars[i],create=name=>doc.createElementNS(bar.namespaceURI,name);
   let attr;
   for(const e of bar.children){
     if(e.localName==='attributes'){attr=e;continue}
     if(['print','bookmark','link'].includes(e.localName)||e.localName==='barline'&&e.getAttribute('location')==='left')continue;
     if(!attr)attr=bar.insertBefore(create('attributes'),e);
     break;
   }
   if(!attr)unsafe();
   const tr=create('transpose'),d=create('diatonic'),s=create('chromatic');
   d.textContent=String(step[1]);s.textContent=String(step[0]);tr.append(d,s);
   attr.insertBefore(tr,attr.querySelector(':scope > directive,:scope > measure-style'));
   last=step;
 }
 const revised=project(indexMusic(new XMLSerializer().serializeToString(doc)),source.lane,null,shared);
 if(c.measures.some((m,i)=>!eq(intervals(m),intervals(revised.music.attributes[i]))))unsafe();
 return revised;
}

export async function preserve(c,file){
 const link=c.measures[0].xmlLink,source=structuredClone(link);
 if(!file||!source||await digest(file)!==source.hash)throw Error('対応する XML 原文をこの端末で取得してください');
 if(c.measures.some(m=>m.voicesEdited||m.events.some(n=>n.slot)))throw Error('声部の変更を原文に反映できません。編集譜を別に書き出してください');
 const raw=await musicText(file);
 const shared=c.measures.some(m=>Object.keys(m.layers??{}).length);
 const patched=await patchMembers(c,source,raw,project(indexMusic(raw),source.lane,null,shared));
 const edition=addInstrumentRanges(c,source,patched,shared);
 if(link!==c.measures[0].xmlLink||!eq(link,source))throw Error('原文との対応が変更されました');
 const {music,doc,notes}=edition;
 const {p,staff}=edition.lanes.get(source.lane);
 for(const trans of edition.parts[p].querySelectorAll('attributes > transpose')){
   if(trans.hasAttribute('number')&&trans.getAttribute('number')!==staff)continue;
   const chromatic=trans.querySelector(':scope > chromatic');
   if(!chromatic||trans.querySelector(':scope > diatonic')||!Number.isInteger(+chromatic.textContent))continue;
   const steps=doc.createElementNS(trans.namespaceURI,'diatonic');
   steps.textContent=diatonicSteps(+chromatic.textContent);
   trans.insertBefore(steps,chromatic);
 }
 if(!eq(source.ids,c.measures.map(identity))||music.bars.length!==c.measures.length)
   throw Error('音や小節の追加・削除後は原文に安全に反映できません');
 let index=0;
 const printed=printedNumbers(c.measures),matches=source.returned?returnedStructure(c,music):
   i=>eq(structure(c.measures[i]),structure(flatten(music,i)));
 for(const [i,m] of c.measures.entries()){
   if((m.restSpan??0)!==(music.attributes[i].restSpan??0)||!printed[i].includes(music.numbers[i])||!matches(i)||m.events.length!==music.bars[i].length)
     throw Error('拍子や小節構造が変わりました');
   const ending=music.attributes[i].endDynamics??[];
   if(!eq(m.endDynamics??[],ending)){
     if(!source.returned||ending.length)throw Error('小節末の強弱が変わりました');
     // Studio omits directions after the final note. Reattach those saved
     // by Kanade when reusing a returned layout, before the next backup.
     const tail=notes[index+m.events.length-1].el,parent=tail.parentElement;
     let next=tail.nextElementSibling;
     while(next?.querySelector(':scope > chord'))next=next.nextElementSibling;
     const element=tag=>doc.createElementNS(parent.namespaceURI,tag);
     for(const mark of m.endDynamics){
       const direction=element('direction'),type=element('direction-type'),dyn=element('dynamics');
       dyn.append(element(mark));type.append(dyn);direction.append(type);
       for(const key of ['voice','staff']){
         const child=tail.querySelector(':scope > '+key);
         if(child)direction.append(child.cloneNode(true));
       }
       parent.insertBefore(direction,next);
     }
   }
   let activeKey=m.fifths??0,key;
   const timeline=staffTimes(m);
   const signs=new Map(),originalSigns=new Map();
   for(const [j,n] of m.events.entries()){
     const incoming=music.bars[i][j],old=source.returned?returnedEvent(n,incoming):incoming,el=notes[index++].el;
     const owner=timeline?.notes.get(n)?.key;
     if(owner!==key){key=owner;activeKey=key.inline.fifths;signs.clear();originalSigns.clear()}
     if(!eq(symbols(old),symbols(n)))throw Error('音価・記号の変更は原文と別の編集用コピーで保存してください');
     if(n.r)continue;
     const changed=!samePitch(n,old);
     if(n.drum!=null){
       if(changed)throw Error('打楽器の表示位置を変更しました。編集譜を別に書き出してください');
       continue;
     }
     if(changed&&!eq(pitches(old.chord??[]),pitches(n.chord??[])))throw Error('和音の追加音を原文に安全に反映できません');
     // A tie across a barline does not set an accidental for the new bar.
     if(!j&&!changed&&!n.courtesy&&c.measures[i-1]?.events.at(-1)?.tie)continue;
     const wasNeeded=(originalSigns.get(old.p)??keyAlter(activeKey,old.p))!==old.a;
     for(const tone of [old,...old.chord??[]])originalSigns.set(tone.p,tone.a);
     if(!changed&&n.chord?.length&&(n.p!==old.p||n.a!==old.a)){
       for(const tone of [old,...old.chord])signs.set(tone.p,tone.a);
       continue;
     }
     const needed=(signs.get(n.p)??keyAlter(activeKey,n.p))!==n.a;
     for(const tone of [n,...n.chord??[]])signs.set(tone.p,tone.a);
     if(!changed&&(wasNeeded||!needed||el.querySelector(':scope > accidental')))continue;
     if(changed){
       const pitch=el.querySelector(':scope > pitch'),oct=pitch.querySelector('octave');
       pitch.querySelector('step').textContent='CDEFGAB'[n.p%7];
       oct.textContent=Math.floor(n.p/7)+(n.octave??0);
       let alter=pitch.querySelector('alter');
       if(!alter){alter=doc.createElementNS(pitch.namespaceURI,'alter');pitch.insertBefore(alter,oct)}
       alter.textContent=n.a;
     }
     let sign=el.querySelector(':scope > accidental');
     if(!needed&&!n.courtesy&&sign?.getAttribute('cautionary')!=='yes'&&sign?.getAttribute('editorial')!=='yes'){
       sign?.remove();
       continue;
     }
     if(!sign){
       sign=doc.createElementNS(el.namespaceURI,'accidental');
       const next=el.querySelector(':scope > time-modification,:scope > stem,:scope > notehead,:scope > notehead-text,:scope > staff,:scope > beam,:scope > notations,:scope > lyric,:scope > play,:scope > listen');
       el.insertBefore(sign,next);
     }
     sign.textContent=accidental(n.a);
   }
 }
 const result=new XMLSerializer().serializeToString(doc).replace(/^<\?xml\s+[^?]*\?>/i,
   declaration=>declaration.replace(/\bencoding\s*=\s*(['"])utf-16(?:le|be)?\1/i,'encoding="UTF-8"'));
 const reread=project(indexMusic(result),source.lane,null,shared).music;
 for(const [i,m] of c.measures.entries()){
   if(!eq(intervals(m),intervals(reread.attributes[i])))throw Error('書き出した移調量が一致しません');
   if(!eq(m.endDynamics??[],reread.attributes[i].endDynamics??[]))throw Error('書き出した小節末の強弱が一致しません');
   for(const [j,n] of m.events.entries()){
     const r=source.returned?returnedEvent(n,reread.bars[i][j]):reread.bars[i][j];
     if(!eq(symbols(r),symbols(n))||!samePitch(r,n))throw Error('書き出した音が一致しません');
   }
 }
 return result;
}

// The Studio exporter numbers four voices per staff, starting at 5 on staff 2.
// Never fall back to an arbitrary first voice when the original one is absent.
export function matchingLane(index,lane,sourceIndex){
 if(!lane)return index.lanes.size===1?[...index.lanes.keys()][0]:null;
 if(index.lanes.has(lane))return lane;
 const [part,staff,voice]=JSON.parse(lane);
 if(!/^\d+$/.test(voice)||!/^\d+$/.test(staff)||+staff<=1)return null;
 if(sourceIndex){
   const sameStaff=idx=>[...idx.lanes.keys()].filter(key=>{
     const [p,s]=JSON.parse(key);
     return p===part&&s===staff;
   });
   // Studio may pack a lone voice numbered 2 into slot 5, not 6.
   // Multiple renumbered voices cannot safely be identified by their order.
   const options=sameStaff(index);
   if(sameStaff(sourceIndex).length!==1||options.length!==1)return null;
   const slot=+JSON.parse(options[0])[2]-4*(+staff-1);
   return [1,2,3,4].includes(slot)?options[0]:null;
 }
 return null;
}
const melody=bar=>bar.map(n=>[ticks(n),n.r?null:tones(n)]);

// Never align a changed rhythm, repeated printed number or a displaced ID
// by array index. An explicit preview is required even for pitch-only changes.
export function compareReturn(c,p,sourceIndex){
 const differences=[],blocked=[],warnings=[],next=[];
 const priorRoles=sourceIndex?.roles??c.measures[0]?.xmlLink?.staffRoles??[];
 if(!eq(priorRoles,p.staffRoles??[]))blocked.push('代替譜・校訂案・合図譜・別表記の指定が変わりました。二重発音を防ぐため原文と照合してください');
 const unique=values=>new Set(values).size===values.length;
 if(c.measures.length!==p.bars.length)blocked.push('小節数が異なります');
 if(!unique(c.measures.map(m=>m.number))||!unique(p.numbers))blocked.push('印刷番号が重複しています');
 const printed=printedNumbers(c.measures),matches=returnedStructure(c,p);
 const marks=new Set(c.notes.map(a=>a.noteId||a.measureId));
 for(const [i,bar] of p.bars.entries()){
   const old=c.measures[i],label='第 '+(i+1)+' 小節';
   if(!old||!printed[i].includes(p.numbers[i])||p.measureIds[i]&&p.measureIds[i]!==old.id){
     blocked.push(label+' の番号または ID が不一致です');continue;
   }
   if(!validTab(old,bar)||!validDrums(old,bar))blocked.push(label+' の弦・フレット、打楽器と音高の対応を確認してください');
   if(old.layers&&!eq(old.layers,p.attributes?.[i]?.layers))blocked.push(label+' の他声部を確認してください');
   if(!matches(i))blocked.push(label+' の拍子・音部記号・調号・移調・反復・練習番号が異なります');
   if(!eq(bar.map(ticks),old.events.map(ticks))||bar.some((n,j)=>n.r!==old.events[j].r)){
     blocked.push(label+' の音数・休符・音価が異なります');continue;
   }
   const before=differences.length;
   let pitchOnly=true;
   const events=bar.map((n,j)=>{
     const prev=old.events[j],title=label+' '+(j+1)+' 音目';
     if(n.id&&prev.id!==n.id)blocked.push(title+' の ID が不一致です');
     n=returnedEvent(prev,n);
     const same=samePitch(prev,n);
     const chordChanged=!same&&!eq(pitches(prev.chord??[]),pitches(n.chord??[]));
     if(chordChanged)blocked.push(title+' の和音が異なります');
     if(prev.chord&&!chordChanged){
       // Keep local anchors. Studio may change the leading chord member.
       // The fingering, unpitched instrument and tie all belong to a tone.
       const original=members(n);
       const transfer=(tone,out)=>{
         const options=original.filter(x=>x.p===tone.p&&x.a===tone.a);
         const match=options.length===1?options:options.filter(x=>matchesTone(x,tone));
         if(match.length!==1){
           blocked.push(title+' の和音の構成音を一意に対応付けられません');
           return out;
         }
         if(!n.cue){
           if(match[0].cue&&tone===prev)blocked.push(title+' のキューが和音の先頭に移りました');
           else if(match[0].cue)out.cue=true;else delete out.cue;
         }else if(tone!==prev)delete out.cue;
         for(const key of ['tie','string','fret','drum','slur','slurNumber','moreSlurs']){
           if(match[0][key]!=null)out[key]=match[0][key];else delete out[key];
         }
         return out;
       };
       n={...n,chord:prev.chord.map(t=>transfer(t,{...t}))};
       if(same)n=transfer(prev,{...n,p:prev.p,a:prev.a});
     }
     const changes=[];
     if(!n.r&&!same)changes.push(chordChanged?'和音の音高変更':name(prev)+' → '+name(n));
     if(!eq(symbols(prev),symbols(n))){changes.push('記号の変更');pitchOnly=false}
     if(!changes.length)return prev;
     differences.push(title+'　'+changes.join('、'));
     if(prev.manual)blocked.push(title+' は手修正済みです');
     if(marks.has(prev.id))blocked.push(title+' に書き込みがあります');
     const updated={...n,id:prev.id,u:prev.u};
     return updated;
   });
   const changed=differences.length-before;
   if(changed){
     if(old.review||marks.has(old.id))blocked.push(label+' に校正履歴・書き込みがあります');
     const single=pitchOnly&&changed===1;
     if(old.regions.length||old.candidates.length)
       (single?warnings:blocked).push(label+' は原譜の枠が残ります');
     if(changed*2>bar.length)
       (single?warnings:blocked).push(label+(single?' は 1 音だけの小節です':' の過半数の音が変わっています'));
     if(!eq(melody(bar),melody(old.events))&&[i-1,i+1].some(k=>c.measures[k]&&eq(melody(bar),melody(c.measures[k].events))))
       blocked.push(label+' の内容が隣の小節と一致します');
     else if(!eq(melody(bar),melody(old.events))&&[i-2,i+2].some(k=>c.measures[k]&&eq(melody(bar),melody(c.measures[k].events))))
       blocked.push(label+' の内容が 2 小節離れた小節と一致します');
   }
   next.push({...old,events});
 }
 return {differences,blocked,warnings,next};
}
export {sourceFile};
