import {concertSheet,rangeLabel} from './engraving.mjs';
import {esc,diatonicSteps,midi} from './score.mjs';
import {outgoingTie} from './rhythm.mjs';
import {graceNotes} from './graces.mjs';
import {slides} from './slides.mjs';

const presets=[
 ['実音譜',0,0],['B♭管（クラリネットなど）',-2,-1],['A管',-3,-2],
 ['F管（ホルンなど）',-7,-4],['E♭管（アルトサックスなど）',-9,-5],
 ['B♭管（テナーサックスなど）',-14,-8],['E♭管（バリトンサックスなど）',-21,-12],
 ['高いE♭管',3,2],['1オクターブ高い楽器',12,7],['1オクターブ低い楽器',-12,-7]
];
const rows=m=>[m.events,...Object.values(m.layers??{})];
const interval=m=>[m.chromatic??0,m.diatonic??diatonicSteps(m.chromatic??0)];
const range=m=>rangeLabel(m.flatMap(rows));
const delta=n=>n>0?'+'+n:String(n);
const describe=([semi,steps])=>delta(semi)+' 半音、五線上 '+delta(steps)+' 段';

export function planInstrument(c,first,last,choice){
 const option=presets[choice];
 if(!Number.isInteger(choice)||!option)throw Error('実音譜か移調楽器の種類を指定してください');
 if(!Number.isSafeInteger(first)||!Number.isSafeInteger(last)||first<1||first>last||last>c.measures.length)
   throw Error('開始・終了の通し小節番号を確認してください');
 const bars=c.measures.slice(first-1,last),prior=interval(bars[0]);
 const [,chromatic,diatonic]=option;
 if(bars.some(m=>String(interval(m))!==String(prior)))throw Error('途中で移調指定が変わります。区間を分けて確認してください');
 if(prior[0]===chromatic&&prior[1]===diatonic)throw Error('現在の移調指定と同じです');
 for(const i of [first-1,last])if(i>0&&i<c.measures.length&&rows(c.measures[i-1]).some(row=>
   outgoingTie(row.at(-1))||slides(row.at(-1))))throw Error('タイ・滑奏の両端を含む範囲にしてください');
 for(const m of bars){
   if(m.tuning||m.staffKind==='TAB'||m.staffKind==='percussion'||m.clef==='percussion')throw Error('TABや打楽器はここで変更できません');
   for(const row of rows(m))for(const n of row){
     if(n.r)continue;
     const shift=chromatic+12*(n.octave??0)+(n.effect==='harmonics'?12:0);
     const members=[n,...n.chord??[]];
     for(const t of [...members,...graceNotes(n)]){
       const multiplier=members.includes(t)?n.partial??1:1;
       const sounding=midi(t)+shift+12*Math.log2(multiplier);
       if(t.drum!=null||t.string!=null||!Number.isFinite(sounding)||sounding<0||sounding>127)
         throw Error('楽器と発音域を確認してください');
     }
   }
 }
 const preview=concertSheet({measures:bars.map(m=>({...m,chromatic,diatonic}))});
 const written=range(bars),converted=range(preview.measures);
 const protectedBars=bars.filter(m=>m.routeEdited||m.voicesEdited||rows(m).some(row=>row.some(n=>n.manual))).length;
 const summary='第'+first+'〜'+last+'小節　全声部　'+describe(prior)+' → '+describe([chromatic,diatonic])+
   '。記譜音域 '+written+' → 移調後 '+converted+'（オクターブ線・奏法を除く）。'+
   (protectedBars?'手修正を含む '+protectedBars+' 小節の記譜音を保持します。':'');
 const snapshot=JSON.stringify(c);
 return {summary,apply(current){
   if(current!==c||JSON.stringify(current)!==snapshot||bars.some((m,i)=>current.measures[first-1+i]!==m))
     throw Error('対象の譜面が変わりました。もう一度確認してください');
   for(const m of bars)Object.assign(m,{chromatic,diatonic});
 }};
}

export function instrumentRange({c,at,dialog,dlg,edit,current}){
 const field=(key,label)=>'<label>'+label+'<input required name="'+key+'" type="number" min="1" max="'+c.measures.length+'" value="'+(at+1)+'"></label>';
 dialog('音域（記譜音）','<p>'+esc(range(c.measures))+'</p><form id="instrumentRange"><h3>楽器の移調指定を修正</h3>'+
   '<p>原譜の楽器名とオクターブを確認してください。音符は動かさず、選んだ小節の全声部に適用します。原譜と校正の確認待ちは保持します。</p>'+
   '<div class="fields">'+field('first','開始小節')+field('last','終了小節')+'</div>'+
   '<label class="field">記譜音から実音へ<select name="instrument" required><option value="">選択してください</option>'+
   presets.map(([label,s],i)=>'<option value="'+i+'">'+label+'　'+delta(s)+' 半音</option>').join('')+
   '</select></label><p role="status">現在の小節　'+describe(interval(c.measures[at]))+'</p>'+
   '<label><input type="checkbox" name="confirm" required disabled> 範囲と変更内容を確認しました</label>'+
   '<button class="prime" disabled>移調指定を変更</button></form>');
 const form=dlg.querySelector('#instrumentRange'),f=form.elements,status=form.querySelector('p[role]'),submit=form.querySelector('button');
 const fields=()=>JSON.stringify([f.first.value,f.last.value,f.instrument.value]);
 let plan,selection;
 form.oninput=e=>{
   if(e.target!==f.confirm){
     plan=null;f.confirm.checked=false;
     try{
       plan=planInstrument(c,Number(f.first.value),Number(f.last.value),f.instrument.value===''?-1:Number(f.instrument.value));
       selection=fields();status.textContent=plan.summary;
     }catch(error){status.textContent=error.message}
     f.confirm.disabled=!plan;
   }
   submit.disabled=!plan||!f.confirm.checked;
 };
 form.onsubmit=e=>{
   e.preventDefault();
   if(!plan||!f.confirm.checked)return;
   if(fields()!==selection){status.textContent='変更内容を確認し直してください';f.confirm.checked=false;submit.disabled=true;return}
   if(current()!==c){status.textContent='対象の譜面が変わりました';return}
   dlg.close();edit(()=>plan.apply(current()));
 };
}
