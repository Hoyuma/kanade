import {midi} from './tab.mjs';
const attacks={hammer:'ハンマリング',pull:'プリング',slide:'スライド',slap:'スラップ',pop:'ポップ',ghost:'ゴースト',flutter:'フラッター'};
const mutes={straight:'ストレート',cup:'カップ',harmon:'ハーマン',bucket:'バケット',stop:'ゲシュトップ',on:'弱音器あり',off:'弱音器なし'};
const harmonics={natural:'自然',artificial:'人工'};
export const techniqueKeys=['delivery','mute','overtone','partial','subFinger','slidePosition'];
export const linkedAttack=n=>['hammer','pull','slide'].includes(n?.delivery);
const known=(options,value)=>typeof value==='string'&&Object.hasOwn(options,value);
const number=(x,max)=>Number.isInteger(x)&&x>=1&&x<=max;
export function validTechniques(events,following){
 return events.every((n,i)=>{
   if(!techniqueKeys.some(k=>n[k]!=null))return true;
   if(n.r||n.drum!=null||n.cue||n.slot)return false;
   if(n.mute!=null&&!known(mutes,n.mute)||n.delivery!=null&&!known(attacks,n.delivery))return false;
   if(n.slidePosition!=null&&!number(n.slidePosition,7))return false;
   if(n.subFinger!=null&&(!n.finger||!number(n.subFinger,7)||+n.finger===n.subFinger))return false;
   if(n.overtone!=null||n.partial!=null){
     if(!known(harmonics,n.overtone)||!number(n.partial,6)||n.partial<2||n.tech!=='harmonic'||n.effect||
        n.chord?.length||n.delivery||n.tie||n.glide||n.grace||n.graces||n.pair||n.overtone==='natural'&&n.fret>0||
        n.overtone==='artificial'&&n.fret===0)return false;
   }
   if(linkedAttack(n)){
     const next=events[i+1]??(n.delivery==='slide'?following:null);
     if(!next||next.r||next.cue||n.tie||n.glide||[n,next].some(e=>e.chord?.length||e.drum!=null||e.pair||e.overtone||e.tremolo||e.roll)||
        (n.string||next.string)&&n.string!==next.string)return false;
     const delta=midi(next)-midi(n)+12*((next.octave??0)-(n.octave??0));
     if(!delta||n.delivery==='hammer'&&delta<0||n.delivery==='pull'&&delta>0)return false;
   }
   return true;
 });
}
export function techniqueLabel(n){
 return [attacks[n.delivery],mutes[n.mute],n.overtone&&harmonics[n.overtone]+' '+n.partial+'倍音',
   n.subFinger&&n.finger+'→'+n.subFinger,n.slidePosition&&'Pos. '+n.slidePosition].filter(Boolean).join(' ');
}
export function techniqueXML(n,prev,startNumber,stopNumber){
 const tags={hammer:'hammer-on',pull:'pull-off'};
 let inner='',line='';
 for(const [e,edge] of [[prev,'stop'],[n,'start']])if(linkedAttack(e)){
   if(e.delivery==='slide'){
     const number=edge==='start'?startNumber:stopNumber;
     line+='<slide type="'+edge+'"'+(number?' number="'+number+'"':'')+' line-type="solid"/>';
   }
   else inner+='<'+tags[e.delivery]+' type="'+edge+'">'+(edge==='start'?(e.delivery==='hammer'?'H':'P'):'')+'</'+tags[e.delivery]+'>';
 }
 if(n.overtone)inner+='<harmonic><'+n.overtone+'/><base-pitch/></harmonic><other-technical>partial '+n.partial+'</other-technical>';
 if(n.subFinger)inner+='<fingering substitution="yes">'+n.subFinger+'</fingering>';
 if(n.slidePosition)inner+='<other-technical>Pos. '+n.slidePosition+'</other-technical>';
 if(n.delivery&&!linkedAttack(n))inner+='<other-technical>'+n.delivery+'</other-technical>';
 if(n.mute)inner+='<other-technical>mute '+n.mute+'</other-technical>';
 return line+(inner?'<technical>'+inner+'</technical>':'');
}
export function readTechniques(el,n,prev){
 for(const [key,tag] of [['hammer','technical > hammer-on'],['pull','technical > pull-off'],['slide',':scope > notations > slide']]){
   const stop=!!el.querySelector(tag+'[type="stop"]');
   if(stop!==(prev?.delivery===key))throw Error('弦の奏法の両端を確認してください');
   if(el.querySelector(tag+'[type="start"]')){if(n.delivery)throw Error('弦の奏法が重複しています');n.delivery=key}
 }
 for(const item of el.querySelectorAll('technical > other-technical')){
   const text=item.textContent.trim();
   if(/^(slap|pop|ghost|flutter)$/.test(text)){
     if(n.delivery)throw Error('弦の奏法が重複しています');
     n.delivery=text;
   }
   if(/^mute [a-z]+$/.test(text))n.mute=text.slice(5);
   if(/^Pos\. [1-7]$/.test(text))n.slidePosition=+text.slice(5);
   if(/^partial [2-6]$/.test(text)){
     const base=el.querySelector('technical > harmonic > base-pitch');
     if(!base)throw Error('倍音の基音を確認してください');
     n.overtone=base.parentNode.querySelector('artificial')?'artificial':'natural';
     n.partial=+text.slice(8);
   }
 }
 const sub=el.querySelector('fingering[substitution="yes"]');
 if(sub)n.subFinger=Number(sub.textContent);
}
const options=(choices,value)=>'<option value="">指定なし</option>'+Object.entries(choices).map(([k,label])=>
 '<option value="'+k+'"'+(String(value)===k?' selected':'')+'>'+label+'</option>').join('');
export function playingDialog({e,events,following,dlg,dialog,edit}){
 if(!e||e.r||e.slot||e.cue||e.drum!=null)throw Error('音高のある主音を選択してください');
 const fields=[['delivery','奏法',attacks],['mute','弱音器（解除するまで継続）',mutes],['overtone','基音の種類',harmonics],
  ['partial','倍音と触点',Object.fromEntries([2,3,4,5,6].map(k=>[k,k+'倍音 ・ 弦長の1/'+k+'に触れる']))],
  ['slidePosition','トロンボーンの位置',Object.fromEntries(Array.from({length:7},(_,i)=>[i+1,'第'+(i+1)+'位置']))],
  ['subFinger','指替え（先に運指を入力）',Object.fromEntries(Array.from({length:7},(_,i)=>[i+1,i+1]))]];
 dialog('楽器の奏法','<form id="playingTech"><div class="fields">'+fields.map(([k,label,choices])=>
   '<label class="field">'+label+'<select name="'+k+'">'+options(choices,e[k])+'</select></label>').join('')+
   '</div><label><input type="checkbox" name="glide"'+(e.glide?' checked':'')+'>グリッサンド</label>'+
   '<p>グリッサンドとスライドは同じ声部の次の音へつなぎます。小節をまたぐ場合は直後の小節へ進む回だけ滑奏します。スライドで弦を指定する場合は同じ弦に揃えます。</p>'+
   '<p>自然倍音は開放弦、人工倍音は押さえた音を基音として入力します。触点は発音する弦の端からの距離です。弱音器と奏法音は近似再生です。</p>'+
   '<p>ハンマリングは次の高い音、プリングは次の低い音へつなぎます。同じ小節・弦で指定してください。</p><p role="alert"></p><button class="prime">適用</button></form>');
 const form=dlg.querySelector('#playingTech');
 form.onsubmit=event=>{
   event.preventDefault();
   const candidate={...e};
   for(const [k] of fields){
     const value=form.elements[k].value;
     if(value)candidate[k]=['partial','slidePosition','subFinger'].includes(k)?Number(value):value;
     else delete candidate[k];
   }
   if(candidate.overtone)candidate.tech='harmonic';
   else if(e.overtone)delete candidate.tech;
   if(form.elements.glide.checked)candidate.glide=true;
   else delete candidate.glide;
   const target=events[events.indexOf(e)+1]??following;
   if(!validTechniques(events.map(n=>n===e?candidate:n),following)||
      candidate.glide&&(!target||target.r||target.chord?.length||candidate.chord?.length||candidate.tie)){
     form.querySelector('[role=alert]').textContent='基音と倍音、運指、次の音との位置関係を確認してください。';
     return;
   }
   dlg.close();
   edit(()=>{for(const k of [...techniqueKeys,'tech','glide'])delete e[k];Object.assign(e,candidate)});
 };
}

// A portamento is played as a continuous slide and printed with its usual
// abbreviation. Keep the text separate so removing it never deletes other words.
export function portamento(rows,at,n){
 if(!n||n.r||n.slot)throw Error('音符を選択してください');
 if(n.delivery==='slide'&&n.words==='port.'){delete n.delivery;delete n.words;return}
 const row=rows[at],target=row[row.indexOf(n)+1]??rows[at+1]?.[0];
 if(n.delivery&&n.delivery!=='slide'||n.glide)throw Error('ほかの奏法・グリッサンドを先に解除してください');
 if(n.words&&n.words!=='port.')throw Error('この音の演奏指示を移してからポルタメントを付けてください');
 if(!target||target.r||n.chord?.length||target.chord?.length||n.tie)throw Error('ポルタメントは次の単音へつなぎます');
 if(target.p===n.p&&(target.a??0)===(n.a??0))throw Error('ポルタメントは高さの違う次の音へつなぎます');
 n.delivery='slide';n.words='port.';
}
