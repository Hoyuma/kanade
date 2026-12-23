import {memberChain,changeMember} from './member-pitch.mjs';
import {selection,applyRange} from './selection.mjs';
import {removeSlur,hasSlur} from './connections.mjs';
import {defaultGroups,applyBeams,setFan} from './beaming.mjs';
import {setPair,setStrokes} from './rhythm.mjs';
import {readTuning,tuningLabel,syncFrets} from './tab.mjs';
import {setClef} from './clefs.mjs';
import {inlineTarget,staffTimes} from './inline.mjs';
import {drumNames,drumPosition} from './drums.mjs';
import {alterations,members,matchesTone,addTriplet,meterLength,restFill,setSlur,spans,time} from './model.mjs';
import {changeLength,resize,tone,esc,name} from './score.mjs';
import {kinds,collapseGroup,splitGroup,groupAt,regroup,styleGroup,defaultStyle,printed,dots,base} from './rhythm.mjs';

const id=()=> 'n-'+crypto.randomUUID();
const row=(m,v)=>v===1?m.events:m.layers?.[v]??[];
// Studio pairs numbered slurs in part order, including notes after
// <backup>. Avoid reusing a number until both voices leave these bars.
function otherSlurs(measures,voice,left,right){
 const numbers=new Set();
 for(const v of [1,2,3,4]){
   if(v===voice)continue;
   const bars=measures.map(m=>row(m,v));
   if(!bars.some(b=>b.some(hasSlur)))continue;
   const map=bars.flatMap((b,i)=>b.map(()=>i));
   for(const [a,b,type,,id=1] of spans(bars))
     if(type==='slur'&&map[a]<=right&&map[b]>=left)numbers.add(id);
 }
 return numbers;
}
const size=m=>m.pickup?m.pickup/6:meterLength(m.meter);
const stamp=b=>b.forEach(n=>{n.id??=id();for(const t of n.chord??[])t.id??=id()});
// The existing cue flag covers a complete event. A separate member flag
// only silences that added pitch, never the rest of the chord.
export function toggleCues(rows,selection,member=0){
 const notes=new Set(selection.filter(n=>n&&!n.r));
 if(!notes.size)throw Error('キューにする音符を選択してください');
 const items=[],all=rows.flat();
 for(const [j,n] of all.entries())if(notes.has(n)){
   const t=members(n)[member];
   if(!t)throw Error('和音構成音を選択してください');
   if(member?n.cue:n.chord?.some(t=>t.cue))throw Error('先に和音全体または構成音のキューを解除してください');
   items.push({n,t,previous:all[j-1]});
 }
 if(items.length!==notes.size)throw Error('同じ声部内を選択してください');
 const enable=items.some(({t})=>!t.cue);
 if(enable)for(const {n,t,previous} of items){
   if(n.pair||n.trillPhase||n.glide||previous?.glide||n.delivery==='slide'||previous?.delivery==='slide')
     throw Error('先にトレモロ・トリル・滑奏線を解除してください');
   for(const target of member?[t]:members(n)){
     if(target.tie||members(previous).some(x=>x.tie&&matchesTone(x,target)))
       throw Error('先に該当するタイを解除してください');
   }
 }
 for(const {t} of items)if(enable)t.cue=true;else delete t.cue;
}
export function wholeRest(c,i,v,k){
 const m=c.measures[i],bar=row(m,v);
 if(!bar.length||bar[0].slot){
   if(size(m)<8)throw Error('小節末を越えるため、変更できません');
   const events=[tone(30,8,true),...restFill(size(m)-8,30,m.meter,8)];
   stamp(events);
   if(v===1)m.events=events;else(m.layers??={})[v]=events;
 }else{
   const bars=v===1?c.bars:c.measures.map(m=>row(m,v)),n=bar[k];
   if(!n)throw Error('音符を選択してください');
   if(n.trillPhase||n.fan)throw Error('トリル延長線・加減速連桁を先に解除してください');
   changeLength(bars,i,k,8,m.meter);
   const all=bars.flat();
   for(const [a,b,type,start=0,number,end=0] of spans(bars))if(type==='slur'&&(all[a]===n||all[b]===n)){
     removeSlur(members(all[a])[start],members(all[b])[end],number);
   }
   const previous=all[all.indexOf(n)-1];
   if(previous?.tie)delete previous.tie;
   for(const tone of previous?.chord??[])delete tone.tie;
   const rest=tone(n.p,8,true);
   for(const name of ['u','inline','dyn','extraDynamics','words','tempo','metric','unit','dottedBeat','wedge','wedgePhase','curve','curvePhase'])if(n[name]!=null)rest[name]=n[name];
   bar[k]=rest;stamp(bar);
 }
 m.voicesEdited=true;
}
export function clearVoice(c,i,v){
 const m=c.measures[i],bar=row(m,v);
 if(!bar.length||bar[0].slot)throw Error('未入力の声部です');
 if(bar.some(n=>n.inline)&&Object.keys(m.layers??{}).length)
   throw Error('全声部にかかる途中の譜表変更を先に解除してください');
 const rows=c.measures.map(m=>row(m,v)),all=rows.flat();
 const start=all.indexOf(bar[0]);
 for(const [a,b,type,member,number,end=0] of spans(rows))if(bar.includes(all[a])||bar.includes(all[b])||
   v>1&&type==='slur'&&a<start&&b>=start+bar.length){
   if(type==='slur')removeSlur(members(all[a])[member??0],members(all[b])[end],number);
   else if(member!=null)delete all[a].chord[member].tie;
   else delete all[a][type];
 }
 if(v===1)m.events=[{...tone(30,size(m),true),slot:true,id:id()}];
 else delete m.layers[v];
 m.voicesEdited=true;
}
export function voicePanel(m,v,j){
 const events=row(m,v),n=events[j],empty=!events.length||!!events[0].slot;
 const b=(op,label,on=false)=>'<button type="button" data-do="'+op+'" class="'+(on?'on':'')+'">'+label+'</button>';
 return '<div class="voice-strip"><div class="row">声部 '+[1,2,3,4].map(x=>b('lane:'+x,x,v===x)).join('')+'</div>'+
  (empty?'<small>未入力</small>':v===1?'':'<div class="lane-notes">'+events.map((t,k)=>b('laneSelect:'+k,esc(name(t))+' '+(8/printed(t.d))+'分',k===j)).join('')+'</div>')+
  (v===1&&!empty?'':'<div class="row">'+b('laneAdd','＋ 音符')+b('laneRest','休符')+
  (empty?'':b('laneShift:-1','↓ 半音')+b('laneShift:1','↑ 半音'))+'</div>')+
  (!n?.chord?.length?'':'<div class="row">'+(m.staffKind==='percussion'?'':b('memberPitch','構成音の音高'))+'<small>タイ</small>'+[n,...n.chord].map((t,i)=>b('memberTie:'+i,esc(name(t)),!!t.tie)).join('')+'</div>')+
  (n?.chord?.length&&!n.cue?'<div class="row"><small>追加音のキュー</small>'+n.chord.map((t,i)=>b('memberCue:'+(i+1),esc(name(t)),!!t.cue)).join('')+'</div>':'')+
  (n&&!n.r?'<div class="row">'+b('memberSlur','構成音のスラー',hasSlur(n))+'</div>':'')+
  (['start','single'].includes(n?.trillPhase)?'<div class="row">'+b('trillPitch','トリルの補助音',n.trillAlter!=null)+'</div>':'')+
  '<div class="row">'+b('rhythm','音価・連符')+(n?.harmony||n?.figures?b('hearHarmony','和声を試聴'):'')+b('freeTime','無拍子',!!m.free)+b('inline','途中の音部・調・拍子',!!inlineTarget(m,v,j)?.inline)+b('playingTech','奏法・倍音',!!(n?.partial||n?.delivery||n?.mute||n?.subFinger||n?.slidePosition))+b('portamento','ポルタメント',n?.delivery==='slide'&&n?.words==='port.')+b('graceRun','前打音・後打音',!!(n?.grace||n?.graces))+b('strokes','トレモロ・連桁',!!(n?.roll||n?.tremolo||n?.beam))+b('tuning','調弦・TAB',!!m.tuning)+b('drum','打楽器',m.staffKind==='percussion')+b('clearLane','この声部を削除')+'</div></div>';
}
const choices=(name,label,options)=>'<label class="field">'+label+'<select name="'+name+'">'+
 Object.entries(options).map(([value,title])=>'<option value="'+value+'">'+title+'</option>').join('')+'</select></label>';
function groupForm(groups,range){
 const inner=groups.at(-1),[a,b]=inner?.ratio??(range.length>1?[range.length+1,range.length]:[14,16]);
 return '<h3>'+(range.length>1?'選択範囲の連符':inner?'連符の編集':'選択音を等分')+'</h3>'+
  '<div class="fields"><label class="field">連符の数<input name="a" type="number" min="2" max="512" value="'+a+'" required></label>'+
  '<label class="field">通常の数<input name="b" type="number" min="1" max="512" value="'+b+'" required></label></div>'+
  (groups.length>1?choices('depth','表示を変える組',groups.map(({ratio},i)=>(i+1)+'段目　'+ratio.join(' : '))):'')+
  '<div class="fields">'+choices('bracket','括弧',{auto:'自動',yes:'表示',no:'非表示'})+
  choices('show','数字',{actual:'分割数',both:'比率',none:'なし'})+
  choices('side','位置',{auto:'自動',above:'上',below:'下'})+
  '<label class="field">線幅<input name="width" type="number" min="0.5" max="4" step="any" required></label></div>'+
  '<p class="hint" role="status"></p><div class="row">'+
  (inner?'<button value="style">表示だけ変更</button><button value="regroup">内側の組を再分割</button>':'')+
  '<button value="group">'+(inner?'選択音をさらに分割':range.length>1?'範囲を連符にする':'連符に分割')+'</button>'+
  (inner?'<button value="collapse">内側の連符を解除</button>':'')+'</div>';
}
export function laneAction({c,u,at,j,op,v,edit,dialog,dlg,reset,render,transpose,reopen}){
 const voice=u.lane||1,m=c.measures[at],bar=row(m,voice),k=voice===1?j:Math.min(u.laneIndex||0,Math.max(0,bar.length-1));
 const cur=bar[k],rows=c.measures.map(m=>row(m,voice)),all=rows.flat();
 const commit=fn=>edit(()=>{
   fn();stamp(row(m,voice));m.voicesEdited=true;
 });
 if(op==='pair')commit(()=>{if(!cur)throw Error('音符を選択してください');setPair(bar,k)});
 else if(op==='tremolo')commit(()=>setStrokes(bar,k,+v));
 else if(op==='memberCue')commit(()=>toggleCues(rows,[cur],+v));
 else if(op==='memberSlur'){
   const selected=cur&&u.rangeId?selection(rows,u.rangeId,cur):[];
   if(selected.length<2)throw Error('同じ声部で、スラーの始点と終点を範囲選択してください');
   const a=selected[0],b=selected.at(-1);
   if(a.r||b.r)throw Error('スラーの端には音符を選択してください');
   const left=rows.findIndex(r=>r.includes(a)),right=rows.findIndex(r=>r.includes(b));
   if(rows.slice(left,right+1).some(r=>!r.length||r[0].slot))
     throw Error('声部の空白をまたぐスラーは入力できません');
   const options=n=>members(n).map((t,i)=>(i+1)+'　'+esc(t.drum?drumNames[t.drum]:name(t))+(t.string?'　第'+t.string+'弦':''));
   const pairs=spans(rows).filter(([i,j,type])=>type==='slur'&&all[i]===a&&all[j]===b);
   dialog('声部'+voice+'　構成音のスラー','<form id="memberSlur">'+
     choices('from','始点　第'+(left+1)+'小節',options(a))+
     choices('to','終点　第'+(right+1)+'小節',options(b))+
     '<p role="status"></p><button class="prime" type="submit"></button></form>');
   const form=dlg.querySelector('#memberSlur'),f=form.elements;
   const link=()=>pairs.find(([,,,start=0,,end=0])=>start===+f.from.value&&end===+f.to.value);
   form.onchange=()=>{
     const pair=link();
     form.querySelector('button').textContent=pair?'このスラーを解除':'この2音をスラーで結ぶ';
     form.querySelector('p').textContent=pairs.length?'この範囲の接続　'+pairs.map(([,,,s=0,,t=0])=>(s+1)+' → '+(t+1)).join('、'):'';
   };
   form.onchange();
   form.onsubmit=e=>{
     e.preventDefault();
     const start=+f.from.value,end=+f.to.value,pair=link();dlg.close();
     edit(()=>{
       if(pair)removeSlur(members(a)[start],members(b)[end],pair[4]);
       else setSlur(rows,a,b,start,end,otherSlurs(c.measures,voice,left,right));
       u.laneSlur=u.from=null;
     });
   };
 }
 else if(op==='memberPitch'){
   if(!cur?.chord?.length||m.staffKind==='percussion')throw Error('和音を選択してください');
   const tones=members(cur);
   dialog('声部'+voice+'　和音の構成音','<form id="memberPitch">'+
     choices('member','対象音',tones.map((t,i)=>(i+1)+'　'+esc(name(t))))+
     choices('pitch','記譜音',Array.from({length:50},(_,i)=>esc(name({p:i+7,a:0}))))+
     choices('alter','臨時記号',['𝄫','−150¢','♭','−50¢','♮','+50¢','♯','+150¢','𝄪'])+
     '<label hidden><input type="checkbox" name="chain"><span></span></label>'+
     '<button class="prime" type="submit">音高を変更</button></form>');
   const form=dlg.querySelector('#memberPitch'),f=form.elements;
   f.member.onchange=()=>{
     const i=+f.member.value,t=tones[i],count=memberChain(rows,cur,i).length;
     f.pitch.value=String(t.p-7);f.alter.value=String(alterations.indexOf(t.a));
     f.chain.checked=false;f.chain.required=count>1;f.chain.parentElement.hidden=count<2;
     f.chain.nextElementSibling.textContent='タイでつないだ'+count+'音をまとめて変更';
   };
   f.member.onchange();
   form.onsubmit=e=>{
     e.preventDefault();
     const i=+f.member.value,p=+f.pitch.value+7,a=alterations[+f.alter.value];
     dlg.close();
     if(tones[i].p!==p||tones[i].a!==a)edit(()=>changeMember(rows,cur,i,p,a,f.chain.checked));
   };
 }else if(op==='strokes'){
   if(!cur||cur.slot)throw Error('音符を入力してください');
   const range=u.rangeId?selection(rows,u.rangeId,cur):[];
   dialog('第'+(at+1)+'小節　声部'+voice,'<form id="strokes">'+
     (!cur.r?choices('marks','トレモロ',{0:'解除',1:'8分',2:'16分',3:'32分',4:'64分',roll:'非計量ロール'})+
     '<div class="row"><button value="marks">選択音に適用</button><button value="pair">'+
     (cur.pair?'2音間を解除':'次の音との2音間に適用')+'</button></div>':'')+
     '<h3>連桁</h3><label class="field">拍群（'+esc(m.meter)+'）<input name="groups" value="'+defaultGroups(m.meter)+'"></label>'+
     '<div class="row"><button value="groups">小節を拍群で区切る</button><button value="reset">小節を自動に戻す</button></div>'+
     (range.length>1?'<div class="row"><button value="join">範囲を結合</button><button value="break">範囲を分割</button></div>':'')+
     '<h3>連桁の加速・減速</h3>'+
     (cur.beam==='begin'?'<p>音群の長さを保ち、音の間隔を加速は2対1、減速は1対2に徐々に変えます。</p>'+
       '<div class="row"><button value="accel" aria-pressed="'+(cur.fan==='accel')+'">加速</button>'+
       '<button value="rit" aria-pressed="'+(cur.fan==='rit')+'">減速</button>'+
       (cur.fan?'<button value="plain">等間隔に戻す</button>':'')+'</div>':
       '<p>同じ音価の音符を拍群または範囲で結合し、先頭の音符を選択します。</p>')+'</form>');
   const form=dlg.querySelector('form'),fields=form.elements;
   if(fields.marks)fields.marks.value=cur.roll?'roll':cur.tremolo??3;
   form.onsubmit=e=>{
     e.preventDefault();dlg.close();
     const op=e.submitter?.value,value=fields.marks?.value;
     commit(()=>{
       if(op==='marks')setStrokes(bar,k,value==='roll'?value:+value);
       else if(op==='pair')setPair(bar,k,cur.pair?3:+value);
       else if(op==='groups')applyBeams(bar,m.meter,fields.groups.value.normalize('NFKC').replaceAll(/\s/g,''),staffTimes(m));
       else if(['accel','rit','plain'].includes(op))setFan(bar,k,op);
       else if(op==='reset'){
         if(bar.some(n=>n.fan))throw Error('先に連桁の加速・減速を解除してください');
         for(const n of bar)delete n.beam;
       }
       else if(op==='join'||op==='break')applyRange({bars:rows},range,'beam',op);
     });
   };
 }else if(op==='drum'){
   const notes=cur&&!cur.r?[cur,...cur.chord??[]]:[];
   dialog('第'+(at+1)+'小節　打楽器','<form id="drum">'+
     choices('lines','小節の譜表',{1:'一線',5:'五線'})+
     '<button value="staff">譜表だけ変更</button>'+
     (notes.length?'<h3>選択音を非音高に変更</h3><p>弦や音高から楽器は推定しません。各楽器を選ぶとこの音の音高を置き換えます。発音は合成音です。</p>'+
       notes.map((t,i)=>choices('key'+i,(i+1)+'　'+esc(name(t)),drumNames)).join('')+
       choices('position','符頭の位置',{auto:'楽器に合わせる',keep:'今の位置を保つ'})+
       '<button class="prime" value="drum">選択音に適用</button>'+
       (cur.drum!=null?'<button value="pitched">選択音を表示位置の音高に戻す</button>':''):'<p>音符を選ぶと楽器を指定できます。</p>')+
     '</form>');
   const form=dlg.querySelector('form'),fields=form.elements;
   fields.lines.value=m.staffLines??5;
   notes.forEach((t,i)=>fields['key'+i].value=t.drum??[38,42,36,49][i]??38);
   form.onsubmit=e=>{
     e.preventDefault();dlg.close();
     const mode=e.submitter?.value;
     commit(()=>{
       if(mode==='pitched'){for(const t of notes)delete t.drum;return}
       if(m.tuning)throw Error('調弦・TABの連動を先に解除してください');
       setClef(m,'percussion');
       if(+fields.lines.value===1)m.staffLines=1;else delete m.staffLines;
       if(mode==='staff')return;
       notes.forEach((t,i)=>{
         t.drum=+fields['key'+i].value;t.a=0;
         if(fields.position.value==='auto')t.p=m.staffLines===1?34:drumPosition(t.drum);
       });
     });
   };
 }else if(op==='tuning'){
   const presets=['E4 B3 G3 D3 A2 E2','G2 D2 A1 E1','G2 D2 A1 E1 B0','E4 B3 G3 D3 A2 D2'];
   const notes=m.tuning&&cur&&!cur.r?[cur,...cur.chord??[]]:[];
   dialog('第'+(at+1)+'小節　調弦・TAB','<form id="tuning"><p>全声部の記譜音を保ち、開放弦の実音から運指を計算します。調弦の変更はこの小節だけに適用します。</p>'+
     choices('preset','調弦の例',['選択してください','ギター 6弦','ベース 4弦','ベース 5弦','ドロップD'])+
     '<label class="field">第1弦から順に（1〜12弦）<input name="strings" required value="'+esc(m.tuning?tuningLabel(m.tuning):presets[0])+'"></label>'+
     choices('view','表示',{both:'五線とTAB',tab:'TABのみ'})+
     '<button class="prime" value="apply">調弦を適用</button>'+
     (m.tuning?'<button value="unlink" formnovalidate>連動を解除</button>':'')+
     (notes.length?'<h3>弦とフレットから音を変更</h3><p>選択中の調弦で音高を変更します。調弦の変更は先に適用してください。</p>'+
       choices('member','対象音',notes.map((t,i)=>(i+1)+'　'+esc(name(t))))+
       '<div class="fields"><label class="field">弦<input type="number" name="string" min="1" max="'+m.tuning.length+'" required></label>'+
       '<label class="field">フレット<input type="number" name="fret" min="0" max="36" required></label></div>'+
       '<button value="pitch">選択音に適用</button>':'')+'</form>');
   const form=dlg.querySelector('form'),fields=form.elements;
   fields.view.value=m.staffKind==='TAB'?'tab':'both';
   fields.preset.onchange=()=>{if(+fields.preset.value)fields.strings.value=presets[+fields.preset.value-1]};
   if(notes.length){
     fields.member.onchange=()=>{
       const note=notes[+fields.member.value];
       fields.string.value=note.string;fields.fret.value=note.fret;
     };
     fields.member.onchange();
   }
   form.onsubmit=e=>{
     e.preventDefault();
     const mode=e.submitter?.value;dlg.close();
     edit(()=>{
       if(mode==='unlink'){
         delete m.tuning;
         if(m.staffKind==='TAB')setClef(m,'G');
         return;
       }
       const tuning=readTuning(fields.strings.value);
       if(mode==='pitch'){
         if(String(tuning)!==String(m.tuning))throw Error('調弦の変更を先に適用してください');
         const t=notes[+fields.member.value];
         t.string=+fields.string.value;t.fret=+fields.fret.value;
       }else{
         const before=structuredClone(m);
         m.tuning=tuning;
         if(fields.view.value==='tab')setClef(m,'TAB');
         else if(m.staffKind==='TAB')setClef(m,'G');
         syncFrets({measures:[m]},{measures:[before]},changes=>confirm(
           '第'+(at+1)+'小節で手修正した運指 '+changes.length+'件が新しい調弦に合いません。記譜音を保って運指を変えますか？'));
       }
     });
   };
 }else if(op==='step'){
   const step=Number(v),next=rows[at+step];
   if(u.rangeId&&cur&&Math.abs(step)===1&&!bar[k+step]&&next?.length&&!next[0].slot){
     u.laneIndex=step>0?0:next.length-1;
     const onset=next.slice(0,u.laneIndex).reduce((s,n)=>s+time(n),0);
     let end=0;
     const target=c.bars[at+step].findIndex(n=>(end+=time(n))>onset+1e-9);
     reset(at+step,Math.max(0,target));
   }else u.laneIndex=Math.max(0,Math.min(bar.length-1,k+step));
   render();
 }else if(op==='scale'||op==='dot'){
   const d=cur?.d??u.duration??2;
   const value=op==='scale'?d*Number(v):printed(d)*(dots(d)?1:1.5);
   if(!kinds[value])throw Error('音価の範囲を確認してください');
   if(!cur){u.duration=value;render()}else commit(()=>changeLength(rows,at,k,value,m.meter));
 }else if(op==='triplet'){
   commit(()=>{if(!cur||cur.slot)throw Error('音符か休符を選択してください');addTriplet(bar,k)});
 }else if(op==='tie'||op==='memberTie'){
   commit(()=>{
     const target=op==='tie'||+v===0?cur:cur?.chord?.[+v-1];
     if(!target||cur.r)throw Error('音符を選択してください');
     if(target.tie)delete target.tie;else target.tie=true;
     spans(rows);
   });
 }else if(op==='slur'){
   if(!cur||cur.r)throw Error('声部内の音符を選択してください');
   const selected=u.rangeId?selection(rows,u.rangeId,cur):[];
   const pair=cur.slur&&!u.laneSlur&&spans(rows).find(([a,b,type,start,,end])=>
     type==='slur'&&start==null&&end==null&&(all[a]===cur||all[b]===cur));
   if(selected.length>1){
     commit(()=>{applyRange({bars:rows},selected,'slur');u.laneSlur=null});
   }else if(pair){
     commit(()=>removeSlur(all[pair[0]],all[pair[1]],pair[4]));
   }else if(u.laneSlur&&u.laneSlur.voice===voice){
     const a=all.findIndex(e=>e.id===u.laneSlur.id),z=all.indexOf(cur);
     if(a<0||a===z)throw Error('スラーの両端を選択してください');
     commit(()=>{applyRange({bars:rows},all.slice(Math.min(a,z),Math.max(a,z)+1),'slur');u.laneSlur=null});
   }else{u.laneSlur={voice,measure:m.id,id:cur.id};render()}
 }else if(op==='clearLane'){
   if(confirm('第'+(at+1)+'小節の声部'+voice+'を未入力に戻しますか？'))commit(()=>{
     clearVoice(c,at,voice);if(voice===1)reset(at,0);u.laneIndex=0;
   });
 }else if(op==='laneSelect'){u.laneIndex=+v;render()}
 else if(op==='lane'){
   const pos=bar.slice(0,k).reduce((s,n)=>s+time(n),0);
   const target=row(m,+v);let end=0;
   const index=Math.max(0,target.findIndex(n=>(end+=time(n))>pos));
   u.mode='select';u.laneSlur=null;u.lane=+v;u.laneIndex=index;u.from=null;
   if(+v===1)reset(at,index);
   render();
 }else if(op==='laneShift'||op==='semi')commit(()=>{if(!cur)throw Error('音符を選択してください');transpose(cur,+v)});
 else if(op==='laneAdd'||op==='laneRest'||op==='rest'){
   commit(()=>{
     const rest=op!=='laneAdd';
     if(!cur||cur.slot){
       const d=u.duration||2;
       if(d>size(m))throw Error('小節末を越えるため、変更できません');
       const notes=[tone(m.clef?21:33,d,rest),...restFill(size(m)-d,30,m.meter,d)];
       if(voice===1)m.events=notes;else(m.layers??={})[voice]=notes;
       u.laneIndex=0;
     }else{
       if(!rest&&!cur.r)throw Error('入力先の休符を選択してください');
       if(cur.trillPhase||cur.fan)throw Error('トリル延長線・加減速連桁を先に解除してください');
       if(cur.r&&op!=='laneRest'&&!kinds[cur.d])resize(bar,k,2,m.meter);
     cur.r=op==='rest'?!cur.r:rest;
       if(cur.r){const event={...tone(cur.p,cur.d,true),id:cur.id};
         for(const name of ['inline','ratio','groupStart','groupStop','innerRatio','innerStart','innerStop','tupletLayers','tupletStyles','tri','dyn','extraDynamics','words','tempo','metric','unit','dottedBeat','curve','curvePhase','wedge','wedgePhase'])if(cur[name]!=null)event[name]=cur[name];
         bar[k]=event;
       }
     }
   });
 }else if(op==='dur'&&!cur||op==='dur'&&cur.slot){u.duration=+v;render()}
 else if(op==='dur')commit(()=>changeLength(rows,at,k,+v,m.meter));
 else if(op==='rhythm'){
   const selected=cur&&!cur.slot?cur.d:u.duration;
   const range=u.rangeId?selection(rows,u.rangeId,cur):[];
   const inner=range.length>1?null:groupAt(bar,k);
   const groups=inner?Array.from({length:inner.depth+1},(_,i)=>groupAt(bar,k,i)):[];
   const values=base.map((d,i)=>'<option value="'+d+'" '+(printed(selected)===d?'selected':'')+'>'+(['ロンガ','倍全','全音符'][i]??(8/d)+'分')+'</option>').join('');
   dialog('声部'+voice+'　'+(cur&&!cur.slot?'選択中の音':'次の音'),'<form id="rhythm"><div class="fields"><label class="field">音価<select name="d">'+values+'</select></label><label class="field">付点数<input name="dots" type="number" min="0" max="4" value="'+(dots(selected)??0)+'" required></label></div><button class="prime" value="length">音価を適用</button>'+
    (!cur||cur.slot?'':groupForm(groups,range))+'</form>');
   const form=dlg.querySelector('form');
   if(v==='dots')form.elements.dots.value='2';
   if(form.elements.a&&/^[2-9]$/.test(v)){
     form.elements.a.value=v;
     form.elements.b.value=({2:3,3:2,4:3,5:4,6:4,7:4,8:6,9:8})[v];
   }
   const fields=form.elements;
   const depth=()=>Number(fields.depth?.value||0);
   const style=()=>[fields.bracket.value,fields.show.value,fields.side.value,+fields.width.value];
   const divide=(row,mode)=>{
     const actual=+fields.a.value,normal=+fields.b.value;
     if(mode==='style')styleGroup(row,k,depth(),style());
     else if(mode==='regroup'||range.length>1)regroup(row,k,actual,normal,style(),range.length>1?[bar.indexOf(range[0]),bar.indexOf(range.at(-1))]:null);
     else splitGroup(row,k,actual,normal,style());
   };
   if(fields.a){
     const refresh=()=>{
       const [bracket,show,side,width]=groups[depth()]?.style??defaultStyle;
       fields.bracket.value=bracket;fields.show.value=show;fields.side.value=side;fields.width.value=width;
     };
     const preview=()=>{
       const messages=[];
       for(const mode of inner?['regroup','group']:['group']){
         const before=bar.slice(),label=mode==='regroup'?'再分割':'分割';
         const button=form.querySelector('button[value="'+mode+'"]');
         try{
           divide(before,mode);
           const extra=before.length-bar.length;
           messages.push(label+'　'+fields.a.value+' : '+fields.b.value+'　合計時間を維持'+(extra?'（'+(range.length>1||mode==='regroup'?'休符':'音符・休符')+'を'+extra+'個追加）':''));
           button.disabled=false;
         }catch(error){messages.push(label+'　'+error.message);button.disabled=true}
       }
       form.querySelector('[role="status"]').textContent=messages.join(' ／ ');
     };
     if(fields.depth){fields.depth.value=inner.depth;fields.depth.onchange=()=>{refresh();preview()}}
     refresh();preview();form.oninput=preview;
   }
   form.onsubmit=e=>{
     e.preventDefault();const data=new FormData(form),mode=e.submitter?.value;
     // The look of a tuplet is tried out, so the window waits for the next choice.
     if(mode==='style'){
       const level=fields.depth?.value;
       commit(()=>{divide(bar,mode);u.rangeId=null});
       reopen().then(()=>{const now=dlg.querySelector('#rhythm')?.elements.depth;if(now&&level!=null){now.value=level;now.onchange()}});return;
     }
     dlg.close();
     const d=Number(data.get('d'))*(2-2**(-Number(data.get('dots'))));
     if(['group','regroup'].includes(mode)){
       commit(()=>{divide(bar,mode);u.rangeId=null});return;
     }
     if(range.length>1){
       edit(()=>{
         if(voice===1){
           applyRange(c,range,'dur',d);reset(at,c.bars[at].findIndex(t=>t.id===cur.id));
         }else{
           const target={meters:c.meters,bars:rows,measures:rows.map(events=>({events}))};
           applyRange(target,range,'dur',d);
           target.measures.forEach(({events},i)=>{
             if(!events.length)return;
             stamp(events);c.measures[i].layers[voice]=events;
           });
           u.laneIndex=row(m,voice).findIndex(t=>t.id===cur.id);
         }
       });return;
     }
     if(e.submitter?.value==='collapse'){
       let group;
       try{group=collapseGroup(bar,k)}catch(error){alert(error.message);return}
       const {a,z,value}=group;
       if(!confirm('第'+(at+1)+'小節の'+(a+1)+'音目を残し、'+(a+2)+'〜'+(z+1)+'音目の'+(z-a)+'個を削除します。解除しますか？'))return;
       commit(()=>{bar.splice(a,z-a+1,value);if(voice===1)reset(at,a);else u.laneIndex=a});
     }else if(!cur||cur.slot){u.duration=d;render()}
     else commit(()=>changeLength(rows,at,k,d,m.meter,removed=>
       confirm('第'+(at+1)+'小節・声部'+voice+'の連符内で、'+(k+2)+'音目から'+removed.length+'個の音・休符と付属する記号を上書きします（手修正 '+removed.filter(n=>n.manual).length+'件）。続けますか？')));
   };
 }
}
