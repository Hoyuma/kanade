import {esc,name,pitchSign} from './score.mjs';
import {alterations} from './model.mjs';
import {restorePart,draftPart,stepPart,changePart,changeStaff,editable,ensembleXML} from './ensemble.mjs';
import {staffChoices,validCrossing} from './ensemble-beams.mjs';
import {regular,alternative,roleNames,replacementTargets} from './staff-roles.mjs';
import {ensembleGraphic} from './ensemble-view.mjs';
import {countRule,countLabel,ensembleCounts,originalCounts} from './ensemble-counts.mjs';
import {ensemblePlan,toneOf} from './ensemble-play.mjs';
import {instruments,sound} from './orchestra.mjs';
import {desktop} from './sync.mjs';
import {wantsNew,chooseSound,instrumentsIn} from './sound-choice.mjs';
import {soundPicker,bindSoundPicker} from './sound-ui.mjs';
import {isMxl,editedMxl} from './mxl.mjs';
import {sourceFile} from './exchange.mjs';
import {download} from './transfer.mjs';

// Keep the session separate from the single-staff edition, with compare and
// write in one transaction. Another tab must not lose its edits on a retry.
export async function saveEnsemble(io,key,revision,session){
 let accepted=false;
 const next=crypto.randomUUID(),draft=draftPart(session);
 await io((_songs,_files,state)=>{
   const read=state.get(key);
   read.onsuccess=()=>{
     if((read.result?.revision??null)!==revision)return;
     state.put({revision:next,draft},key);accepted=true;
   };
 });
 if(!accepted)throw Error('別の画面で合奏譜が更新されました。開き直してください');
 return next;
}
const option=(v,label,selected)=>'<option value="'+esc(v)+'"'+(v===selected?' selected':'')+'>'+esc(label)+'</option>';
const button=(op,text,disabled=false)=>'<button type="button" data-ensemble="'+op+'"'+(disabled?' disabled':'')+'>'+text+'</button>';
const staffLabel=s=>{
 const kinds=[...new Set(s.roles)].map(value=>roleNames[value]);
 return 'P'+(s.p+1)+' '+s.name+' 五線'+s.staff+(kinds.length>1||s.alternative?'（'+kinds.join('／')+'）':'');
};

export async function ensembleUI({box,file,raw,c,io,at=0,stop,originals,sourceHash}){
 const link=c.measures[0].xmlLink,hash=sourceHash??link.hash;
 const key=['ensemble',c.id,hash];
 const current=await io((_s,_f,state)=>state.get(key));
 if(!box.isConnected)return;
 const portable=!!originals&&sourceHash===hash;
 let expected=c.ensemble;
 let linked=portable&&c.ensemble?.hash===hash;
 let revision=current?.revision??null,local=current?.draft,session,warning='';
 // A damaged imported patch must not lock out a separate local score.
 try{session=restorePart(raw,linked?c.ensemble.draft:local)}
 catch(error){
   if(!linked)throw error;
   linked=false;warning='編集版の合奏履歴を復元できません。端末版を表示します。'+error.message;
   session=restorePart(raw,local);
 }
 async function saveLinked(){
   if(!portable||c.measures[0].xmlLink!==link||c.ensemble!==expected||
      (linked?c.ensemble?.hash!==hash:c.ensemble!=null))throw Error('原文か編集版が変わりました。開き直してください');
   const draft=draftPart(session);
   if(draft.undo.length+draft.redo.length>4096)throw Error('合奏の履歴が4096件を超えます。全パートを保存し、新しい曲として開いてください');
   await originals.current(c);
   if(!box.isConnected||c.ensemble!==expected||c.measures[0].xmlLink!==link)throw Error('合奏譜を開き直してください');
   const before=c.ensemble;
   const next={hash,draft};
   c.ensemble=next;
   try{await originals.write(c,linked?undefined:{key,revision})}
   catch(error){
     if(c.ensemble===next){if(before)c.ensemble=before;else delete c.ensemble}
     throw error;
   }
   expected=next;linked=true;
 }
 const compressed=await isMxl(file);
 const count=session.sizes.length;
 let i=Math.max(0,Math.min(at,count-1)),last=count-1,selected,ac,timer,generation=0,busy=false;
 const rehearsal={occurrence:1,rate:100,written:false,afterJump:false};
 const active=new Set(session.sheets.map((s,k)=>regular(s)?k:-1).filter(k=>k>=0));
 const replacements=new Map();
 const hasRoles=session.index.roles.length>0;
 const rawLabel=(portable?'受領原本':'戻り譜')+'・全パート　'+countLabel(originalCounts(session.index).total,true);
 const requested=()=>session.sheets.filter((_s,k)=>active.has(k));
 const swaps=()=>[...replacements].map(([s,t])=>[session.sheets[s],session.sheets[t]]);
 let playingLabel,live=null;
 const heardOn=()=>requested().flatMap(s=>instrumentsIn(s.measures,toneOf(s),s.name,name=>instruments.find(t=>t.name===name)));
 function selectionLabel(){
   if(playingLabel)return playingLabel;
   if(!active.size)return '再生する通常譜を選択してください';
   try{
     return '選択譜表 '+(i+1)+'〜'+(last+1)+'小節　'+countLabel(ensembleCounts(session,i,last,requested(),swaps()));
   }catch(e){return e.message}
 }
 function choicesForPlayback(){
   const sheets=session.sheets;
   const controls=sheets.map((s,k)=>regular(s)?
     '<label><input type="checkbox" data-part="'+k+'"'+(active.has(k)?' checked':'')+'>'+esc(staffLabel(s))+'</label>':'').join('');
   const swaps=sheets.map((s,k)=>{
     if(!alternative(s))return '';
     const targets=replacementTargets(sheets,s).map(t=>sheets.indexOf(t)).filter(key=>active.has(key));
     return '<label class="field">'+esc(staffLabel(s))+' で差し替える五線<select data-ossia="'+k+'">'+
       option('','差し替えない',replacements.get(k)??'')+
       targets.map(t=>option(t,staffLabel(sheets[t]),replacements.get(k))).join('')+'</select></label>';
   }).join('');
   return '<div class="row">'+controls+'</div>'+(!hasRoles?'':'<p>通常譜を再生します。別表記・合図譜は参照用です。'+
     (swaps?'代替譜と校訂案は音符がある小節だけ選んだ五線と差し替えます。':'')+
     'Studioでは譜表の種類が失われ、同時に鳴ることがあります。</p>'+swaps);
 }
 const end=()=>{
   generation++;clearTimeout(timer);playingLabel=undefined;live?.end();live=null;
   if(ac){ac.close().catch(()=>{});ac=null}
 };
 box.closest('dialog')?.addEventListener('close',end,{once:true});
 const select=k=>{selected=k??session.byBar[i].find(editable)?.serial??session.byBar[i][0]?.serial};
 select();
 const find=id=>box.querySelector('[name="'+id+'"]');
 function render(message=''){
   const rec=session.records.get(selected);
   const canEdit=editable(rec);
   const choices=staffChoices(session,rec);
   const moveStaff=choices.length>1&&validCrossing(session,session.byBar[i].filter(n=>n.group===rec.group));
   const options=session.byBar[i].map(r=>option(r.serial,staffLabel(r.sheet)+' 声部'+r.voice+' '+(r.j+1)+'音目 '+
      (r.member?'和音'+(r.member+1)+' ':'')+name(r.t)+(r.display===r.sheet.staff?'':' → 五線'+r.display),selected));
   box.innerHTML='<h3>合奏・大譜表</h3><p>受け取った原文から作った別の編集譜です。通常の五線での変更は含みません。</p>'+
     (linked?'<p>編集版の合奏譜です。変更と履歴は「保存と同期」で通常の編集譜と一緒に扱います。端末版には反映しません。</p>'+button('local','端末版を開く'):
       '<p>端末版です。変更と履歴をこの端末だけに保存します。</p>'+
       (portable&&!c.ensemble?button('attach','履歴を編集版にコピーして開く'):
        portable&&c.ensemble?.hash===hash?button('linked','編集版の合奏譜を開く'):'<p>履歴の引継ぎには同じ受領原本のMusicXML・MXLが必要です。</p>'))+
     '<div class="row">'+button('prev','前の小節',!i)+
     '<label>小節 <input name="at" type="number" min="1" max="'+count+'" value="'+(i+1)+'"> / '+count+'</label>'+
     button('next','次の小節',i===count-1)+'</div>'+
     '<div style="overflow:auto;max-height:52vh" name="music">'+ensembleGraphic(session,i,selected)+'</div>'+
     '<label class="field">対象音<select name="note">'+options.join('')+'</select></label>'+
     (canEdit?'<div class="row"><label>記譜音<select name="pitch">'+Array.from({length:50},(_,k)=>option(k+7,name({p:k+7,a:0}),rec.t.p)).join('')+
     '</select></label><label>臨時記号<select name="alter">'+alterations.map(a=>option(a,pitchSign(a),rec.t.a)).join('')+'</select></label>'+
     button('change','この音を変更')+'</div>':'<p>休符やタイ、特殊記号を含む音は原文で確認してください。</p>')+
     (moveStaff?'<div class="row"><label>連桁の表示五線<select name="display">'+choices.map(t=>option(t.staff,staffLabel(t),rec.display)).join('')+
       '</select></label>'+button('staff','表示五線を変更')+'</div>':'')+
     '<div class="row">'+button('undo','取り消す',!session.undo.length)+button('redo','やり直す',!session.redo.length)+
     button('xml','全パートを MusicXML で保存')+(compressed?button('mxl','全パートを MXL で保存'):'')+'</div>'+
     '<h3>合奏練習</h3><p>表示中の小節から、共通の演奏順と速度で再生します。</p>'+
     soundPicker()+choicesForPlayback()+
     '<details><summary name="countSelected"></summary><p>'+rawLabel+'</p><p>'+countRule+'</p></details>'+
     '<div class="row"><label>終了小節 <input name="last" type="number" min="'+(i+1)+'" max="'+count+'" value="'+(last+1)+'"></label>'+
     '<label>開始小節の通過回 <input name="occurrence" type="number" min="1" value="'+rehearsal.occurrence+'"></label>'+
     '<label>速度 % <input name="rate" type="number" min="25" max="200" value="'+rehearsal.rate+'"></label></div>'+
     '<div class="row"><label><input name="written" type="checkbox"'+(rehearsal.written?' checked':'')+'>反復・ジャンプを展開せず記譜順に演奏</label>'+
     '<label><input name="afterJump" type="checkbox"'+(rehearsal.afterJump?' checked':'')+'>ジャンプ後も反復</label></div>'+
     '<div class="row">'+button('play','選択した譜表を再生')+button('stop','停止')+'</div>'+
     '<p role="status" name="status"></p>';
   bindSoundPicker(box,heardOn);
   find('countSelected').textContent=selectionLabel();
   find('status').textContent=message||('原文からの変更 '+session.changes.size+'音');
 }
 const status=message=>{find('status').textContent=message};
 const move=k=>{
   if(!Number.isInteger(k)||k<0||k>=count)throw Error('小節番号を確認してください');
   if(last===i||last<k)last=k;
   rehearsal.occurrence=1;
   i=k;select();render();
 };
 box.onchange=e=>{
   if(busy)return;
   end();
   const el=e.target;
   if(el.name==='soundKind'){chooseSound(el.value);bindSoundPicker(box,heardOn);return}
   try{
     if(el.name==='note'){select(+el.value);render()}
     if(el.name==='at')move(+el.value-1);
     if(el.name==='last')last=+el.value-1;
     if(['occurrence','rate'].includes(el.name))rehearsal[el.name]=+el.value;
     if(['written','afterJump'].includes(el.name))rehearsal[el.name]=el.checked;
     if(el.name==='written'&&el.checked){rehearsal.occurrence=1;find('occurrence').value='1'}
     if(el.dataset.part!=null){
       const k=+el.dataset.part;
       if(el.checked)active.add(k);else active.delete(k);
       if(hasRoles){
         for(const [source,to] of replacements)if(!active.has(to))replacements.delete(source);
         render();
       }
     }
     if(el.dataset.ossia!=null){
       const source=+el.dataset.ossia;
       if(el.value==='')replacements.delete(source);
       else replacements.set(source,+el.value);
     }
     find('countSelected').textContent=selectionLabel();if(el.dataset.part!=null)bindSoundPicker(box,heardOn);
   }catch(e){render(e.message)}
 };
 async function play(){
   const plan=ensemblePlan(session,i,last,requested(),80,{...rehearsal,replacements:swaps()});
   if(!plan.sounds.length&&!plan.more)throw Error('再生する音がありません');
   stop?.();
   const id=generation;
   const context=new AudioContext();ac=context;
   await context.resume();
   let fallback='';
   if(desktop()&&wantsNew())try{
     const {shelfSound}=await import('./shelf-sound.mjs'),ready=await shelfSound(context,heardOn().map(x=>x.inst),{parts:requested().length});
     if(id!==generation)ready.end();else live=ready;
   }catch(e){fallback='今までの音で再生します。'+e.message+'　'}
   if(id!==generation||!box.isConnected)return;
   const origin=context.currentTime+(live?.14:.07),voices=new Set();
   const queue=[];
   playingLabel=selectionLabel();
   let finish=0,more,scheduled=0,missed=0;
   const append=block=>{
     queue.push({block,start:finish,cursor:0});
     finish+=block.seconds;
     more=block.more;
   };
   append(plan);
   const follow=()=>{
     if(id!==generation)return;
     if(!box.isConnected){end();return}
     try{
     const elapsed=context.currentTime-origin;
     if(more&&finish<elapsed+1.5)append(more());
     while(queue.length>1&&queue[1].start<=elapsed){
       const old=queue.shift();missed+=old.block.sounds.length-old.cursor;
     }
     if(!more&&elapsed>=finish+.15){
       const label=playingLabel;
       missed+=queue[0].block.sounds.length-queue[0].cursor;
       end();find('countSelected').textContent=selectionLabel();
       status('再生を終了しました。発音指示 '+scheduled+'件'+(missed?'・遅延で未送信 '+missed+'件':'')+'。'+label);return
     }
     for(const entry of queue){
       const sounds=entry.block.sounds;
       while(entry.cursor<sounds.length&&entry.start+sounds[entry.cursor][0]<elapsed+1.5){
         if(live&&sounds[entry.cursor].voices===undefined)try{
           const first=sounds[entry.cursor][0];let stop=entry.cursor;while(stop<sounds.length&&sounds[stop][0]<first+3)stop++;
           live.prepare(sounds.slice(entry.cursor,stop),entry.start);
         }catch(e){live.end();live=null;fallback='今までの音に戻しました。'+e.message+'　'}
         const item=sounds[entry.cursor++],[when,...args]=item;
         if(entry.start+when+args[1]>elapsed){
           if(live&&item.voices)live.play(item,origin+entry.start+when,voices);
           else sound(context,voices,origin+entry.start+when,...args);
           scheduled++;
         }else missed++;
       }
     }
     const {block,start}=queue[0];
     const at=Math.max(0,block.starts.findLastIndex(t=>t<=elapsed-start));
     const {index,pass,count,jumped}=block.order[at];
     if(index!==i){i=index;select();render()}
     status(fallback+'第'+(index+1)+'小節 '+(count>1?pass+'/'+count+'回 ':'')+(jumped?'ジャンプ後 ':'')+
       '再生中　'+(block.offset+at-plan.offset+1)+' / '+plan.total);
     timer=setTimeout(follow,28);
     }catch(error){end();status(error.message)}
   };
   follow();
 }
 box.onclick=async e=>{
   const action=e.target.closest('[data-ensemble]')?.dataset.ensemble;
   const pick=e.target.closest('[data-pick]')?.dataset.pick;
   if(busy||!action&&pick==null)return;
   e.preventDefault();end();
   if(pick!=null){select(+pick);render();return}
   try{
     if(action==='next'||action==='prev')return move(i+(action==='next'?1:-1));
     if(action==='play'){await play();return}
     if(action==='stop'){find('countSelected').textContent=selectionLabel();status('停止しました');return}
     busy=true;box.inert=true;
     if(action==='attach'){
       await saveLinked();
       render('端末版を残して編集版にコピーしました。同期状況は「保存と同期」で確認できます');return;
     }
     if(action==='local'||action==='linked'){
       const useLinked=action==='linked';
       session=restorePart(raw,useLinked?c.ensemble.draft:local);
       linked=useLinked;
       select();render();return;
     }
     if(action==='xml'||action==='mxl'){
       const text=ensembleXML(session);
       const blob=action==='xml'?sourceFile(text):session.changes.size?await editedMxl(file,text):file;
       if(box.isConnected)download(blob,c.title+'-ensemble.'+(action==='xml'?'musicxml':'mxl'));
       status('原文の未編集部分と照合し、全パートの保存を開始しました');
       return;
     }
     const before=draftPart(session);
     try{
       if(action==='change')changePart(session,selected,+find('pitch').value,+find('alter').value);
       else if(action==='staff')changeStaff(session,selected,find('display').value);
       else{selected=stepPart(session,action==='redo');i=session.records.get(selected).i;last=Math.max(last,i)}
       if(linked)await saveLinked();
       else{revision=await saveEnsemble(io,key,revision,session);local=draftPart(session)}
     }catch(error){session=restorePart(raw,before);throw error}
     render((linked?'編集版を端末に保存済み':'端末に保存済み')+'　原文からの変更 '+session.changes.size+'音');
   }catch(e){end();render(e.message)}
   finally{busy=false;box.inert=false}
 };
 render(warning);
}
