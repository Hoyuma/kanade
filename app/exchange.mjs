import {musicText} from './mxl.mjs';
// MusicXML stays intact in the received file. This index is a transient view,
// never a replacement for other parts, voices, lyrics, layout or unknown data.
import {parse,name,accidental,diatonicSteps} from './score.mjs';
import {ticks,keyAlter} from './model.mjs';
import {digest} from './document.mjs';

export function fraction(a,b=1){
 if(!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||b<=0)throw Error('音価の精度を確認してください');
 let m=Math.abs(a),n=b;
 while(n)[m,n]=[n,m%n];
 return [a/m,b/m];
}
export const add=([a,b],[c,d])=>fraction(a*d+b*c,b*d);
const value=(e,k)=>e.querySelector(':scope > '+k)?.textContent.trim();
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const sourceFile=raw=>new Blob([raw],{type:'application/vnd.recordare.musicxml+xml'});

export function indexMusic(text){
 if(/<!ENTITY|<!\[|\0/i.test(text))throw Error('特殊な XML は扱えません');
 const doc=new DOMParser().parseFromString(text,'application/xml');
 if(doc.querySelector('parsererror')||doc.documentElement.tagName!=='score-partwise')throw Error('非圧縮の score-partwise を選んでください');
 const parts=[...doc.documentElement.children].filter(e=>e.tagName==='part');
 if(!parts.length||doc.querySelectorAll('part > measure').length>12000)throw Error('1〜12,000 小節の原文索引に対応しています');
 const events=[],lanes=new Map();
 for(const [p,part] of parts.entries()){
   let div=0,transpose=0,fifths=0,meter='';
   const measures=[...part.children].filter(m=>m.tagName==='measure');
   for(const [i,m] of measures.entries()){
     let pos=[0,1],last=null;
     for(const el of m.children){
       if(el.tagName==='attributes'){
         if(value(el,'divisions')!=null)div=Number(value(el,'divisions'));
         if(el.querySelector('transpose'))transpose=Number(value(el,'transpose > chromatic'))+12*Number(value(el,'transpose > octave-change')||0);
         if(el.querySelector('key'))fifths=Number(value(el,'key > fifths'));
         if(el.querySelector('time'))meter=value(el,'time > beats')+'/'+value(el,'time > beat-type');
       }
       if(!['note','forward','backup'].includes(el.tagName))continue;
       const grace=!!el.querySelector(':scope > grace'),chord=!!el.querySelector(':scope > chord');
       const duration=grace?[0,1]:fraction(Number(value(el,'duration')),div);
       if(!grace&&duration[0]<=0)throw Error('音価は正の値が必要です');
       if(el.tagName!=='note'){
         pos=add(pos,[duration[0]*(el.tagName==='backup'?-1:1),duration[1]]);
         if(pos[0]<0)throw Error('小節の開始を越えた声部です');
         last=null;continue;
       }
       const staff=value(el,'staff')||'1',voice=value(el,'voice')||'1';
       const lane=JSON.stringify([p,staff,voice]);
       if(chord&&last?.lane!==lane)throw Error('和音の先頭が不明です');
       if(!lanes.has(lane))lanes.set(lane,{p,staff,voice});
       const onset=chord?last.onset:pos;
       const event={p,i,staff,voice,lane,el,chord,grace,onset,duration,transpose,fifths,meter,
         pitch:value(el,'pitch > step')?value(el,'pitch > step')+value(el,'pitch > octave'):'休符',
         alter:Number(value(el,'pitch > alter')||0),beams:[...el.querySelectorAll('beam')].map(n=>n.textContent),
         tuplet:value(el,'time-modification > actual-notes'),ties:[...el.querySelectorAll('tie')].map(n=>n.getAttribute('type'))};
       events.push(event);
       if(!chord){last=event;pos=add(pos,duration)}
     }
   }
 }
 if(!events.length)throw Error('音符または休符を確認できません');
 return {doc,parts,events,lanes};
}

// Select a continuous staff and voice. Reject gaps instead of moving notes in time.
export function project(index,lane=[...index.lanes.keys()][0]){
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
 events.forEach((e,j)=>{if(e.lane!==lane||e.chord)nodes[j].remove()});
 copy.querySelectorAll('part').forEach((part,j)=>{if(j!==p)part.remove()});
 copy.querySelectorAll('score-part').forEach(part=>{if(part.id!==parts[p].id)part.remove()});
 copy.querySelectorAll('attributes > [number]').forEach(a=>{if(a.getAttribute('number')!==staff)a.remove()});
 copy.querySelectorAll('direction').forEach(d=>{
   if((value(d,'voice')||voice)!==voice||(value(d,'staff')||staff)!==staff)d.remove();
 });
 copy.querySelectorAll('backup,forward,lyric,pedal,glissando,octave-shift').forEach(e=>e.remove());
 const music=parse(new XMLSerializer().serializeToString(copy));
 const notes=selected.filter(e=>!e.grace);
 if(notes.length!==music.bars.flat().length)throw Error('原文の音符を一意に対応付けられません');
 const roots=music.bars.flat();
 let posInPart=-1;
 for(const e of events){
   if(e.lane!==lane||e.grace)continue;
   if(!e.chord){posInPart++;continue}
   const base=roots[posInPart],step='CDEFGAB'.indexOf(value(e.el,'pitch > step'));
   if(!base||base.r||step<0||!eq(e.duration,notes[posInPart].duration))continue;
   const p=7*Number(value(e.el,'pitch > octave'))+step;
   if(!Number.isInteger(p)||p<7||p>56||![-2,-1,0,1,2].includes(e.alter)||base.chord?.length>=11)continue;
   (base.chord??=[]).push({p,a:e.alter});
 }
 const label='パート '+(p+1)+' ・ 五線 '+staff+' ・ 声部 '+voice;
 const skipped=events.filter(e=>e.lane===lane&&e.chord).length-roots.reduce((a,n)=>a+(n.chord?.length??0),0);
 const summary=label+'　'+parts.length+' パート、'+lanes.size+' 声部、和音の追加音 '+events.filter(e=>e.chord).length+' 音'+
   (skipped?'。選択声部で表示できない追加音 '+skipped+' 音は原文で確認してください。':'');
 return {music,notes,lane,label,summary,...index};
}

// A synced original need not begin with the edited part. The synchronized
// edition (if any) subsequently restores the exact selected lane.
export function firstReadable(index){
 let first;
 for(const lane of [...index.lanes.keys()].slice(0,16)){
   try{return project(index,lane)}catch(e){first??=e}
 }
 throw first??Error('読み込める声部がありません');
}

const chord=n=>(n.chord??[]).map(t=>[t.p,t.a]);
const symbols=n=>[n.r,n.d,n.tri||0,n.art,n.extraArts??[],n.dyn,n.extraDynamics??[],n.finger,n.bow||'',!!n.tie,n.slur||'',n.wedge||'',n.grace||0,!!n.courtesy,n.tremolo||0,chord(n)];
const identity=m=>[m.id,...m.events.map(n=>n.id)];
const structure=m=>[m.meter,m.clef,m.fifths??0,m.chromatic??0,m.diatonic??diatonicSteps(m.chromatic??0),m.pickup??null,m.rehearsal||'',!!m.repeatStart,m.repeatEnd||0,m.endingStart,m.endingStop,m.endDynamics??[]];
// MuseScore labels implicit measures X1, X2, ... while normalizing printed numbers.
function numbered(m,number,x){
 return m.number===number||!!m.pickup&&number==='X'+x;
}
const flatten=(p,i)=>({number:p.numbers[i],meter:p.meters[i],clef:p.clefs[i],...p.attributes?.[i]});
export async function linkSource(c,file,edition,returned=false){
 c.measures[0].xmlLink={hash:await digest(file),lane:edition.lane,summary:edition.summary,
   ids:c.measures.map(identity),returned};
}

export async function preserve(c,file){
 const source=c.measures[0].xmlLink;
 if(!file||!source||await digest(file)!==source.hash)throw Error('対応する XML 原文をこの端末で取得してください');
 const edition=project(indexMusic(await musicText(file)),source.lane);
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
 let index=0,implicit=0;
 for(const [i,m] of c.measures.entries()){
   if(m.pickup)implicit++;
   if(!numbered(m,music.numbers[i],implicit)||!eq(structure(m),structure(flatten(music,i)))||m.events.length!==music.bars[i].length)
     throw Error('拍子や小節構造が変わりました');
   const signs=new Map();
   for(const [j,n] of m.events.entries()){
     const old=music.bars[i][j],el=notes[index++].el;
     if(!eq(symbols(old),symbols(n)))throw Error('音価・記号の変更は原文と別の編集用コピーで保存してください');
     if(n.r)continue;
     const changed=n.p!==old.p||n.a!==old.a;
     const needed=(signs.get(n.p)??keyAlter(m.fifths??0,n.p))!==n.a;
     for(const tone of [n,...n.chord??[]])signs.set(tone.p,tone.a);
     if(!changed&&(!needed||el.querySelector(':scope > accidental')))continue;
     if(changed){
     const pitch=el.querySelector(':scope > pitch'),oct=pitch.querySelector('octave');
     pitch.querySelector('step').textContent='CDEFGAB'[n.p%7];
     oct.textContent=Math.floor(n.p/7);
     let alter=pitch.querySelector('alter');
     if(!alter){alter=doc.createElementNS(pitch.namespaceURI,'alter');pitch.insertBefore(alter,oct)}
     alter.textContent=n.a;
     }
     let sign=el.querySelector(':scope > accidental');
     if(!sign){
       sign=doc.createElementNS(el.namespaceURI,'accidental');
       const next=el.querySelector(':scope > time-modification,:scope > stem,:scope > notehead,:scope > notehead-text,:scope > staff,:scope > beam,:scope > notations,:scope > lyric,:scope > play,:scope > listen');
       el.insertBefore(sign,next);
     }
     sign.textContent=accidental(n.a);
   }
 }
 const result=new XMLSerializer().serializeToString(doc);
 const reread=project(indexMusic(result),source.lane).music;
 for(const [i,m] of c.measures.entries())for(const [j,n] of m.events.entries()){
   const r=reread.bars[i][j];
   if(!eq(symbols(r),symbols(n))||!n.r&&(r.p!==n.p||r.a!==n.a))throw Error('書き出した音が一致しません');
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
const melody=bar=>bar.map(n=>[ticks(n),n.r?null:[n.p,n.a,...chord(n)]]);

// Never align a changed rhythm, repeated printed number or a displaced ID
// by array index. An explicit preview is required even for pitch-only changes.
export function compareReturn(c,p){
 const differences=[],blocked=[],next=[];
 const unique=values=>new Set(values).size===values.length;
 if(c.measures.length!==p.bars.length)blocked.push('小節数が異なります');
 if(!unique(c.measures.map(m=>m.number))||!unique(p.numbers))blocked.push('印刷番号が重複しています');
 let implicit=0;
 const marks=new Set(c.notes.map(a=>a.noteId||a.measureId));
 for(const [i,bar] of p.bars.entries()){
   const old=c.measures[i],label='第 '+(i+1)+' 小節';
   if(old?.pickup)implicit++;
   if(!old||!numbered(old,p.numbers[i],implicit)||p.measureIds[i]&&p.measureIds[i]!==old.id){
     blocked.push(label+' の番号または ID が不一致です');continue;
   }
   if(!eq(structure(old),structure(flatten(p,i))))blocked.push(label+' の拍子・音部記号・調号・移調・反復・練習番号が異なります');
   if(!eq(bar.map(ticks),old.events.map(ticks))||bar.some((n,j)=>n.r!==old.events[j].r)){
     blocked.push(label+' の音数・休符・音価が異なります');continue;
   }
   const before=differences.length;
   const events=bar.map((n,j)=>{
     const prev=old.events[j],title=label+' '+(j+1)+' 音目';
     if(n.id&&prev.id!==n.id)blocked.push(title+' の ID が不一致です');
     if(!eq(chord(prev),chord(n)))blocked.push(title+' の和音が異なります');
     const changes=[];
     if(!n.r&&(n.p!==prev.p||n.a!==prev.a))changes.push(name(prev)+' → '+name(n));
     if(!eq(symbols(prev),symbols(n)))changes.push('記号の変更');
     if(!changes.length)return prev;
     differences.push(title+'　'+changes.join('、'));
     if(prev.manual)blocked.push(title+' は手修正済みです');
     if(marks.has(prev.id))blocked.push(title+' に書き込みがあります');
     return {...n,id:prev.id,u:prev.u,...(prev.chord?{chord:prev.chord}:{})};
   });
   const changed=differences.length-before;
   if(changed){
     if(old.regions.length||old.candidates.length||old.review||marks.has(old.id))
       blocked.push(label+' に枠・校正履歴・書き込みがあります');
     if(changed*2>bar.length)blocked.push(label+' の過半数の音が変わっています');
     if(!eq(melody(bar),melody(old.events))&&[i-1,i+1].some(k=>c.measures[k]&&eq(melody(bar),melody(c.measures[k].events))))
       blocked.push(label+' の内容が隣の小節と一致します');
   }
   next.push({...old,events});
 }
 return {differences,blocked,next};
}
export {sourceFile};
