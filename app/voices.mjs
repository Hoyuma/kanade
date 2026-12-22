import {selection,applyRange} from './selection.mjs';
import {addTriplet,meterLength,restFill,spans,time} from './model.mjs';
import {changeLength,tone,esc,name} from './score.mjs';
import {kinds,collapseGroup,splitGroup,printed,dots,base} from './rhythm.mjs';

const id=()=> 'n-'+crypto.randomUUID();
const row=(m,v)=>v===1?m.events:m.layers?.[v]??[];
const size=m=>m.pickup?m.pickup/6:meterLength(m.meter);
const stamp=b=>b.forEach(n=>{n.id??=id();for(const t of n.chord??[])t.id??=id()});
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
   changeLength(bars,i,k,8,m.meter);
   const all=bars.flat();
   for(const [a,b,type] of spans(bars))if(type==='slur'&&(all[a]===n||all[b]===n)){
     for(const e of [all[a],all[b]]){delete e.slur;delete e.slurNumber}
   }
   const previous=all[all.indexOf(n)-1];
   if(previous?.tie)delete previous.tie;
   for(const tone of previous?.chord??[])delete tone.tie;
   const rest=tone(n.p,8,true);
   for(const name of ['u','dyn','extraDynamics','words','tempo','metric','unit','dottedBeat','wedge'])if(n[name]!=null)rest[name]=n[name];
   bar[k]=rest;stamp(bar);
 }
 m.voicesEdited=true;
}
export function clearVoice(c,i,v){
 const m=c.measures[i],bar=row(m,v);
 if(!bar.length||bar[0].slot)throw Error('未入力の声部です');
 const rows=c.measures.map(m=>row(m,v)),all=rows.flat();
 const start=all.indexOf(bar[0]);
 for(const [a,b,type,member] of spans(rows))if(bar.includes(all[a])||bar.includes(all[b])||
   v>1&&type==='slur'&&a<start&&b>=start+bar.length){
   if(member!=null)delete all[a].chord[member].tie;
   else delete all[a][type];
   if(type==='slur'){delete all[b].slur;delete all[a].slurNumber;delete all[b].slurNumber}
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
  (!n?.chord?.length?'':'<div class="row"><small>タイ</small>'+[n,...n.chord].map((t,i)=>b('memberTie:'+i,esc(name(t)),!!t.tie)).join('')+'</div>')+
  '<div class="row">'+b('rhythm','音価・連符')+b('clearLane','この声部を削除')+'</div></div>';
}
export function laneAction({c,u,at,j,op,v,edit,dialog,dlg,reset,render,transpose}){
 const voice=u.lane||1,m=c.measures[at],bar=row(m,voice),k=voice===1?j:Math.min(u.laneIndex||0,Math.max(0,bar.length-1));
 const cur=bar[k],rows=c.measures.map(m=>row(m,voice)),all=rows.flat();
 const commit=fn=>edit(()=>{
   fn();stamp(row(m,voice));m.voicesEdited=true;
 });
 if(op==='step'){
   u.laneIndex=Math.max(0,Math.min(bar.length-1,k+Number(v)));render();
 }else if(op==='scale'||op==='dot'){
   const d=cur?.d??u.duration??2;
   const value=op==='scale'?d*Number(v):printed(d)*(dots(d)?1:1.5);
   if(!kinds[value])throw Error('音価の範囲を確認してください');
   if(!cur){u.duration=value;render()}else commit(()=>changeLength(rows,at,k,value,m.meter));
 }else if(op==='triplet'){
   commit(()=>{if(!cur||cur.ratio)throw Error('通常音符か休符を選択してください');addTriplet(bar,k)});
 }else if(op==='tie'||op==='memberTie'){
   commit(()=>{
     const target=op==='tie'||+v===0?cur:cur?.chord?.[+v-1];
     if(!target||cur.r)throw Error('音符を選択してください');
     if(target.tie)delete target.tie;else target.tie=true;
     spans(rows);
   });
 }else if(op==='slur'){
   if(!cur||cur.r)throw Error('声部内の音符を選択してください');
   if(cur.slur){
     const pair=spans(rows).find(([a,b,type])=>type==='slur'&&(all[a]===cur||all[b]===cur));
     commit(()=>{for(const key of pair.slice(0,2)){delete all[key].slur;delete all[key].slurNumber}});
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
       cur.r=op==='rest'?!cur.r:rest;
       if(cur.r){const event={...tone(cur.p,cur.d,true),id:cur.id};
         for(const name of ['ratio','groupStart','groupStop','innerRatio','innerStart','innerStop','tri','dyn','words','tempo','metric','unit','dottedBeat'])if(cur[name]!=null)event[name]=cur[name];
         bar[k]=event;
       }
     }
   });
 }else if(op==='dur'&&!cur||op==='dur'&&cur.slot){u.duration=+v;render()}
 else if(op==='dur')commit(()=>changeLength(rows,at,k,+v,m.meter));
 else if(op==='rhythm'){
   const selected=cur&&!cur.slot?cur.d:u.duration;
   const values=base.map((d,i)=>'<option value="'+d+'" '+(printed(selected)===d?'selected':'')+'>'+(['ロンガ','倍全','全音符'][i]??(8/d)+'分')+'</option>').join('');
   dialog('声部'+voice+'　'+(cur&&!cur.slot?'選択中の音':'次の音'),'<form id="rhythm"><div class="fields"><label class="field">音価<select name="d">'+values+'</select></label><label class="field">付点数<input name="dots" type="number" min="0" max="4" value="'+(dots(selected)??0)+'" required></label></div><button class="prime" value="length">音価を適用</button>'+
    (!cur||cur.slot?'':'<h3>選択音を等分</h3><div class="fields"><label class="field">連符の数<input name="a" type="number" min="2" max="512" value="14" required></label><label class="field">通常の数<input name="b" type="number" min="1" max="512" value="16" required></label></div><button value="group">連符に分割</button>'+(cur.ratio&&!cur.pair?'<button value="collapse">連符を解除</button>':''))+'</form>');
   const form=dlg.querySelector('form');
   if(v==='dots')form.elements.dots.value='2';
   if(form.elements.a&&/^[2-9]$/.test(v)){
     form.elements.a.value=v;
     form.elements.b.value=({2:3,3:2,4:3,5:4,6:4,7:4,8:6,9:8})[v];
   }
   form.onsubmit=e=>{
     e.preventDefault();const data=new FormData(form);dlg.close();
     const d=Number(data.get('d'))*(2-2**(-Number(data.get('dots'))));
     const range=voice===1&&u.rangeId?selection(c.bars,u.rangeId,cur):[];
     if(range.length>1){
       if(e.submitter?.value==='group'&&Number(data.get('a'))===3&&Number(data.get('b'))===2){
         commit(()=>applyRange(c,range,'triplet'));return;
       }
       if(e.submitter?.value==='group'||e.submitter?.value==='collapse'){
         alert('範囲からは同じ長さの2音を3対2に変更できます。他の比率と解除では単音を選択してください');return;
       }
       edit(()=>{applyRange(c,range,'dur',d);reset(at,c.bars[at].findIndex(t=>t.id===cur.id))});return;
     }
     if(e.submitter?.value==='collapse'){
       let group;
       try{group=collapseGroup(bar,k)}catch(error){alert(error.message);return}
       const {a,z,value}=group;
       if(!confirm('第'+(at+1)+'小節の'+(a+1)+'音目を残し、'+(a+2)+'〜'+(z+1)+'音目の'+(z-a)+'個を削除します。解除しますか？'))return;
       commit(()=>{bar.splice(a,z-a+1,value);if(voice===1)reset(at,a);else u.laneIndex=a});
     }else if(e.submitter?.value==='group')commit(()=>splitGroup(bar,k,+data.get('a'),+data.get('b')));
     else if(!cur||cur.slot){u.duration=d;render()}
     else commit(()=>changeLength(rows,at,k,d,m.meter));
   };
 }
}
