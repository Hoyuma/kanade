import {compactChanges} from './draft-share.mjs';
import {reviewRows} from './result-review.mjs';
import {parse,tone,resize,check} from './score.mjs';
import {meterLength,ticks,restFill,keyAlter} from './model.mjs';
import {firstReadable,indexMusic} from './exchange.mjs';
import {slides} from './slides.mjs';

const serialize=node=>new XMLSerializer().serializeToString(node);
const silent=(bar,meter)=>bar.length>0&&bar.every(n=>n.r&&n.grace==null)&&
  bar.reduce((sum,n)=>sum+ticks(n),0)===meterLength(meter)*6;
const read=xml=>{
 try{return {music:parse(xml),summary:''}}
 catch{
   const p=firstReadable(indexMusic(xml));
   if(p.parts.length!==1)throw Error('複数パートは原文を確認してください。');
   return p.lost.size?p:{...p,summary:''};
 }
};

// A projected single voice may omit unknown notation or a chord member.
// Offer gap placement only for plain monophonic fragments.
function simpleFragment(m,bar){
 const notes=[...m.querySelectorAll(':scope > note')];
 if(notes.length!==bar.length||!notes.length||[...m.children].some(n=>!['attributes','print','note'].includes(n.tagName)))return false;
 if(m.querySelector('staff-details > *,staff-details[print-object="no"],staff-details[number],measure-style'))return false;
 const allowed=['pitch','rest','duration','voice','type','dot','stem','staff','accidental'];
 return notes.every((note,i)=>{
   const tags=[...note.children].map(n=>n.tagName);
   if(tags.some((k,j)=>!allowed.includes(k)||k!=='dot'&&tags.indexOf(k)!==j))return false;
   const n=bar[i];
   if(n.inline||n.ratio||n.slot||n.cue||n.drum!=null||n.tri||n.chord?.length)return false;
   if(n.r)return tags.includes('rest')&&!tags.includes('pitch')&&!note.querySelector('rest > *');
   const pitch=note.querySelector('pitch');
   return !!pitch&&!tags.includes('rest')&&pitch.children.length===(pitch.querySelector('alter')?3:2)&&
     pitch.querySelector('step')?.textContent==='CDEFGAB'[n.p%7]&&
     Number(pitch.querySelector('octave')?.textContent)===Math.floor(n.p/7)&&
     Number(pitch.querySelector('alter')?.textContent??0)===n.a;
 });
}

// Try the full score first to retain ties, slurs and the selected voice. If
// that fails, isolate only the unreadable measures. Carry attributes forward,
// never infer a missing measure or move an original recognition box.
function isolate(rows){
 const music={bars:[],meters:[],clefs:[],numbers:[],measureIds:[],attributes:[]};
 const missing={},fragments={},carry=new Map();
 for(const [i,row] of rows.entries()){
   const {m,meter,clef,number}=row;
   if(!meterLength(meter)||!['F4','G2'].includes(clef))
     throw Error('第 '+(i+1)+' 小節の拍子または音部記号を確定できません。');
   const part=m.cloneNode(true);
   const prefix='<score-partwise><part-list><score-part id="P1"><part-name>Draft</part-name></score-part></part-list><part id="P1">';
   const attr='<attributes>'+[...carry.values()].join('')+'</attributes>';
   for(const node of m.querySelectorAll(':scope > attributes > *')){
     if(['divisions','time','clef','key','transpose'].includes(node.tagName))carry.set(node.tagName,serialize(node));
   }
   if(part.querySelector('backup,forward')||new Set([...part.querySelectorAll('note')].map(n=>
     (n.querySelector('voice')?.textContent||1)+'/'+(n.querySelector('staff')?.textContent||1))).size>1)
     throw Error('複数声部を小節ごとに分離できません。原文を確認してください。');
   const xml=prefix+serialize(part).replace(/^(<measure\b[^>]*>)/,s=>s+attr)+'</part></score-partwise>';
   try{
     const p=read(xml).music;
     if(!m.querySelector('note'))throw Error('音符や休符を認識できませんでした。');
     if(p.attributes[0].pickup!=null&&i&&i!==rows.length-1&&m.getAttribute('implicit')!=='yes'){
       // Preserve partial notes separately. Their location relative to the
       // missing beats is unknown until the musician places the gap.
       const bar=p.bars[0],size=meterLength(meter),left=size-bar.reduce((a,n)=>a+ticks(n),0)/6;
       if(left>0&&left<size&&Number.isSafeInteger(left*2048)&&p.meters[0]===meter&&
          simpleFragment(m,bar))
         fragments[i]={bar,left,attributes:p.attributes[0]};
       throw Error('拍数が不足しています。');
     }
     for(const key of ['bars','attributes','meters','clefs'])music[key].push(p[key][0]);
   }catch(e){
     missing[i]=e.message;
     music.bars.push([tone(clef==='F4'?21:33,meterLength(meter),true)]);
     music.meters.push(meter);music.clefs.push(clef==='F4');
     const get=(k,s)=>m.querySelector('attributes > '+k+' '+s)?.textContent;
     const prev=music.attributes.at(-1)||{};
     music.attributes.push({fifths:Number(get('key','fifths')??prev.fifths??0),
       chromatic:Number(get('transpose','chromatic')??prev.chromatic??0)});
   }
   music.numbers.push(number);music.measureIds.push(undefined);
 }
 if(!Object.keys(missing).length||!check(music.bars,music.meters,music.attributes))
   throw Error('小節をまたぐ記号を安全に分離できません。');
 music.bass=music.clefs[0];
 return {music,missing,fragments,summary:'小節単位で復元しました。未確定の小節は仮の休符です。原文の記号やつながりを照合してください。'};
}

export function recognitionDraft(xml){
 const rows=reviewRows(xml);
 if(!rows.length||rows.length>512||rows.at(-1).p)throw Error('下書きは単一パートの 1〜512 小節に対応しています。');
 const doc=rows[0].m.ownerDocument;
 const groups=[];
 for(const [i,{m,rest}] of rows.entries()){
   const marks=m.querySelectorAll(':scope > attributes > measure-style > multiple-rest');
   if(marks.length){
     if(marks.length>1)throw Error('同じ小節に複数の長休符があります。');
     groups.push({i,count:Number(rest)||0,label:rest});
     marks[0].remove();
   }
 }
 if(doc.querySelector('multiple-rest'))throw Error('長休符の位置を確認してください。');
 let parsed;
 try{parsed=read(serialize(doc))}catch{parsed=isolate(rows)}
 const {music,missing={},fragments={},summary}=parsed;
 if(music.bars.length!==rows.length)throw Error('小節位置を照合できません。');
 const state={changes:{},counts:{}};
 const draft={music,missing,fragments,summary,groups,state};
 // A contradictory marking must be reviewed even if another edit later
 // makes the claimed range silent.
 for(const [j,g] of groups.entries()){
   g.limit=(groups[j+1]?.i??rows.length)-g.i;
   g.conflict=!g.count||g.count>g.limit||music.bars.slice(g.i,g.i+g.count)
     .some((bar,k)=>missing[g.i+k]||!silent(bar,music.meters[g.i+k])||rows[g.i+k].m.querySelector('grace'));
 }
 return draft;
}
export function inspect(draft){
 const {groups,music,missing,state:{changes,counts}}=draft;
 const bars=music.bars.map((bar,i)=>changes[i]??bar);
 const attributes=music.attributes.map((a,i)=>{
   if(draft.state.placed?.[i]){
     const {implicit,pickup,...full}=draft.fragments[i].attributes;
     return full;
   }
   if(!changes[i]||!silent(changes[i],music.meters[i]))return a;
   const {implicit,pickup,...full}=a;
   return full;
 });
 const issues=new Map(),flag=(i,t)=>issues.set(i,[...(issues.get(i)||[]),t]);
 const provisional=i=>missing[i]&&!draft.state.confirmed?.[i]&&(draft.state.placed?.[i]||bars[i].every(n=>n.r));
 for(const [i,reason] of Object.entries(missing))if(provisional(+i))flag(+i,'未確定 ・ '+reason);
 for(const g of groups){
   const n=counts[g.i]??g.count;
   if(g.conflict&&counts[g.i]==null)flag(g.i,'長休符の範囲を確認してください。');
   if(!Number.isInteger(n)||n<0||n>g.limit){flag(g.i,'次の長休符または曲末を越えています。');continue}
   if(n>1)attributes[g.i]={...attributes[g.i],restSpan:n};
   for(let i=g.i;i<g.i+n;i++){
     if(!silent(bars[i],music.meters[i])||provisional(i)){
       flag(i,'第 '+(g.i+1)+' 小節からの長休符と一致しません。');
       if(i!==g.i)flag(g.i,'第 '+(i+1)+' 小節を含められません。');
     }
   }
 }
 return {score:{...music,bars,attributes},issues};
}
export function readyScore(draft){
 const {score,issues}=inspect(draft);
 if(issues.size)throw Error('第 '+(issues.keys().next().value+1)+' 小節から確認してください。');
 if(!check(score.bars,score.meters,score.attributes))throw Error('音価・タイ・スラー・小節長を確認してください。');
 return structuredClone(score);
}
export function adjust(draft,i,j,op,value){
 const {state,music}=draft;
 if(op==='count'){
   const g=draft.groups.find(g=>g.i===i);
   if(!g||!Number.isInteger(value)||value<0||value>g.limit)throw Error('0〜'+g?.limit+' の整数を指定してください。');
   state.counts[i]=value;return;
 }
 if(op==='place'){
   const f=draft.fragments[i];
   if(!f||state.changes[i]||!Number.isInteger(value)||value<0||value>f.bar.length)
     throw Error('不足分を入れる位置を確認してください。');
   const notes=structuredClone(f.bar),offset=notes.slice(0,value).reduce((a,n)=>a+ticks(n),0)/6;
   const rests=restFill(f.left,music.clefs[i]?21:33,music.meters[i],offset);
   notes.splice(value,0,...rests);
   const {implicit,pickup,...full}=f.attributes;
   if(!rests.length||!check([notes],[music.meters[i]],[full]))throw Error('不足分を休符に分けられません。原文を確認してください。');
   state.changes[i]=notes.map(n=>({...n,manual:true}));
   (state.placed??={})[i]=true;
   if(state.confirmed)delete state.confirmed[i];
   return;
 }
 if(op==='approveGap'){
   if(!state.placed?.[i])throw Error('不足分の位置を選んでください。');
   (state.confirmed??={})[i]=true;
   return;
 }
 if(op==='restore'){if(state.placed)delete state.placed[i];if(state.confirmed)delete state.confirmed[i];delete state.changes[i];delete state.counts[i];return}
 const bar=structuredClone(state.changes[i]??music.bars[i]);
 const n=bar[j],meter=music.meters[i];
 if(!n)throw Error('選択中の音を確認してください。');
 const entering=slides((state.changes[i-1]??music.bars[i-1])?.at(-1));
 const octave=bar.some(n=>n.octavePhase);
 const linked=entering||slides(bar.at(-1))||octave;
 if(op==='silence'&&octave||op==='rest'&&n.octavePhase)
   throw Error('オクターブ線を維持するため採用後に校訂してください。');
 if(op==='silence'&&(entering||bar.some(slides))||
    (op==='rest'||op==='stack')&&(slides(n)||(j?slides(bar[j-1]):entering)))
   throw Error('滑奏線の両端を残すため採用後に校訂してください。');
 if(op==='silence'){
   if(state.placed)delete state.placed[i];
   (state.confirmed??={})[i]=true;
   state.changes[i]=[{...tone(music.clefs[i]?21:33,meterLength(meter),true),manual:true}];
   return;
 }
 if(op==='length'){
   // Only unmarked rests may be consumed. A pause or lyric on a rest
   // cannot be silently relocated to another beat.
   const protectedRests=bar.filter((item,k)=>k>j&&item.r&&Object.entries(item).some(([key,v])=>
     !['p','d','r','a','id','manual'].includes(key)&&v!=null&&v!==false&&v!==''));
   resize(bar,j,value,meter);
   if(protectedRests.some(item=>!bar.includes(item)))throw Error('記号のある休符を消費できません。');
 }
 else if(op==='rest'){
   if(n.chord?.length||n.tie||n.slur||n.grace||n.graces||n.trillPhase)throw Error('和音・つながりのある音は採用後に校訂してください。');
   n.r=!n.r;n.a=0;
 }else if(op==='stack'){
   const p=n.p+value;
   if(n.r||n.trillPhase||n.chord?.some(t=>t.p===p)||!Number.isInteger(value)||value<1||value>7||
      p>56||n.tie||n.grace||n.graces||n.string||n.drum!=null||n.inline||n.tremolo||n.glide)
     throw Error('この音に和音を追加できません。');
   let fifths=inspect(draft).score.attributes[i].fifths??0;
   for(const previous of bar.slice(0,j))fifths=previous.inline?.fifths??fifths;
   (n.chord??=[]).push({p,a:keyAlter(fifths,p)});
 }else if(['harmony','figures','lyric'].includes(op)){
   if(typeof value!=='string')throw Error('記号の文字を確認してください。');
   if(value.trim())n[op]=value.trim();else delete n[op];
 }else if(op==='hammer'||op==='pull'){
   if(n.delivery&&n.delivery!==op)throw Error('別の奏法があります。採用後に確認してください。');
   if(n.delivery===op)delete n.delivery;else n.delivery=op;
 }else if(op==='cross'){
   if(n.r||n.head&&n.head!=='cross')throw Error('変更できない符頭です。');
   if(n.head)delete n.head;else n.head='cross';
 }else if(op==='arpeggio'){
   if(n.r||!n.chord?.length)throw Error('和音を選択してください。');
   if(n.arpeggio)delete n.arpeggio;else n.arpeggio=true;
 }else if(op==='step'){n.p+=value;n.r=false}
 else if(op==='alter'){n.a=value;n.r=false}
 else throw Error('下書きの操作を確認してください。');
 if(n.chord?.some(t=>t.p===n.p&&t.a===n.a))throw Error('和音の構成音と重なります。');
 // Isolating a measure would either drop a linked attack or falsely
 // reject an edit elsewhere in it. Validate the actual neighbours.
 const {score}=inspect(draft);
 if(linked?!check(score.bars.with(i,bar),score.meters,score.attributes):
    !check([bar.map(({slurNumber,moreSlurs,wedgePhase,curvePhase,trillPhase,trillAlter,trillNumber,...n})=>({...n,tie:false,slur:'',chord:n.chord?.map(({slur,slurNumber,moreSlurs,...t})=>({...t,tie:false}))}))],[meter],[score.attributes[i]]))
   throw Error('拍数・音域を確認してください。全休符は先に音価を短くできます。');
 if(state.confirmed)delete state.confirmed[i];
 n.manual=true;
 state.changes[i]=bar;
}

// Editing an earlier duration can move a later syllable to a different
// index. Derive the text from the final notes, never from old input values.
export function shareChanges(draft,history){
 const fields=['lyric','figures','harmony'];
 const edits=compactChanges(history.filter(h=>!fields.includes(h[2])));
 const probe={...draft,state:{counts:{},changes:{}}};
 for(const edit of edits)adjust(probe,...edit);
 const append=(...change)=>{adjust(probe,...change);edits.push(change)};
 for(const [key,bar] of Object.entries(draft.state.changes)){
   const i=Number(key),prior=probe.state.changes[i]??probe.music.bars[i];
   if(prior.length!==bar.length)throw Error('共有する音符の位置を確認してください。');
   for(const [j,n] of bar.entries()){
     for(const field of fields){
       if((n[field]??'')!==(prior[j][field]??''))append(i,j,field,n[field]??'');
     }
     // A cleared syllable may leave only the manual-edit protection.
     const current=probe.state.changes[i]??probe.music.bars[i];
     if(n.manual&&!current[j].manual)append(i,j,'lyric',n.lyric??'');
   }
   if(draft.state.placed?.[i]&&draft.state.confirmed?.[i]&&!probe.state.confirmed?.[i])append(i,0,'approveGap',0);
 }
 if(!edits.length)throw Error('共有する修正がありません。');
 const canonical=({score,issues})=>JSON.stringify([score,[...issues]],(key,v)=>
   v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
 if(canonical(inspect(probe))!==canonical(inspect(draft)))throw Error('修正を同じ状態で再現できません。端末の下書きを利用してください。');
 return edits;
}
