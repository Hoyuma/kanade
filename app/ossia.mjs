// Create an alternative staff as a new source document. The practiced edition
// and its received original never change. The copy starts out identical to the
// chosen bars, so every later difference is an explicit edit by the player.
import {indexMusic} from './exchange.mjs';
import {ensemble} from './ensemble.mjs';
const kept=['dynamics','wedge'];
const spanning='tied,slur,tuplet,glissando,slide,wavy-line,tremolo,hammer-on,pull-off';
const fail=(i,reason)=>{throw Error('第'+(i+1)+'小節　'+reason+'。代替譜にする範囲を変えてください')};
const text=(el,tag)=>el.querySelector(':scope > '+tag)?.textContent.trim();
const after=(note,tags,node)=>{
 const next=[...note.children].find(e=>tags.includes(e.localName));
 note.insertBefore(node,next??null);
};
const afterStaff=['beam','notations','lyric','play','listen'];
const afterVoice=['type','dot','accidental','time-modification','stem','notehead','notehead-text','staff',...afterStaff];

// Lines and groups must begin and end inside the copied range.
function closed(copies,first){
 const open=new Map();
 for(const [k,nodes] of copies.entries())for(const node of nodes){
   const items=node.localName==='note'?[...node.querySelectorAll(spanning)]:[...node.querySelectorAll('wedge')];
   // A note may close one line and open the next in either printed order. A
   // trill line on a single note is the exception: it starts, then stops.
   const closes=el=>el.localName!=='wavy-line'&&el.getAttribute('type')==='stop';
   items.sort((a,b)=>closes(b)-closes(a));
   for(const el of items){
     const type=el.getAttribute('type');
     if(!['start','stop','crescendo','diminuendo'].includes(type))continue;
     const voice=node.localName==='note'?text(node,'voice')??'1':'';
     const pitch=el.localName==='tied'?node.querySelector(':scope > pitch')?.textContent.replace(/\s/g,''):'';
     const id=[el.localName,voice,pitch,el.getAttribute('number')??'1'].join('|');
     const count=(open.get(id)??0)+(type==='stop'?-1:1);
     if(count<0&&node.localName==='note')fail(first,'範囲の前から続く線・タイ・連符があります（'+el.localName+'）');
     open.set(id,count);
   }
 }
 for(const [id,count] of open.entries())if(count)
   fail(first,'範囲の外へ続く線・タイ・連符があります（'+id.split('|')[0]+'）');
}
// Tempo and navigation belong to the whole score. Other markings without a
// staff number belong to the only staff and must not spread to the new one.
const shared=d=>!!d.querySelector('metronome,segno,coda')||
 [...d.querySelectorAll('sound')].some(s=>[...s.attributes].some(a=>a.localName!=='dynamics'))||!!d.querySelector('sound > *');
const scoped=['key','time','transpose'];
function renumber(el,i){
 const number=Number(el.getAttribute('number')??1)+8;
 if(!Number.isInteger(number)||number>16)fail(i,'同時に重なる線が多すぎます');
 el.setAttribute('number',number);
}

export function addOssia(raw,p,staff,first,last){
 const index=indexMusic(raw),doc=index.doc.cloneNode(true);
 const part=[...doc.documentElement.children].filter(e=>e.localName==='part')[p];
 const bars=[...part?.children??[]].filter(e=>e.localName==='measure');
 if(!bars.length||!Number.isInteger(first)||!Number.isInteger(last)||first<0||last<first||last>=bars.length)
   throw Error('代替譜にする小節の範囲を確認してください');
 const create=(tag,value)=>{
   const el=doc.createElementNS(part.namespaceURI,tag);
   if(value!=null)el.textContent=value;
   return el;
 };
 const attributes=bars[0].querySelector(':scope > attributes');
 const count=Number(attributes&&text(attributes,'staves')||1);
 if(!attributes||!Number.isInteger(count)||count<1||count>8||part.querySelector('part-symbol,for-part'))
   throw Error('この譜表構成には代替譜を追加できません');
 if(part.querySelectorAll('staves').length>1)throw Error('途中で譜表数が変わる曲には代替譜を追加できません');
 const target=count+1;
 const inner=[...bars.slice(first,last+1)].map(bar=>[...bar.children]);
 const voices=new Set([...part.querySelectorAll('note > voice')].map(el=>Number(el.textContent)));
 const base=Math.max(0,...[...voices].filter(Number.isInteger));
 const mine=n=>(text(n,'staff')??'1')===String(staff);
 const own=[...new Set([...part.querySelectorAll(':scope > measure > note')].filter(mine).map(n=>Number(text(n,'voice')??1)))].sort((a,b)=>a-b);

 // Decide everything before touching the document.
 const copies=inner.map((nodes,k)=>{
   const i=first+k,out=[];
   let started=false;
   for(const node of nodes){
     if(['note','backup','forward'].includes(node.localName))started=true;
     if(node.localName==='attributes'&&started)fail(i,'小節の途中で調・拍子・音部が変わります');
     if(node.localName==='note'){
       if(mine(node))out.push(node.cloneNode(true));
       else if(!node.querySelector(':scope > chord,:scope > grace')){
         const gap=create('forward');
         gap.append(create('duration',text(node,'duration')));out.push(gap);
       }
     }else if(node.localName==='backup'||node.localName==='forward'){
       const gap=create(node.localName);
       gap.append(create('duration',text(node,'duration')));out.push(gap);
     }else if(node.localName==='direction'&&mine(node)&&(count===1||text(node,'staff'))&&
       [...node.querySelectorAll('direction-type > *')].every(e=>kept.includes(e.localName))&&!shared(node))
       out.push(node.cloneNode(true));
   }
   if(!out.some(n=>n.localName==='note'&&!n.querySelector(':scope > rest')))fail(i,'代替譜に写す音がありません');
   return out;
 });
 closed(copies,first);
 // The level reached before the range also applies to the new staff.
 const level=d=>[...d.querySelectorAll('dynamics > *')].some(e=>/^(p+|f+|m[pf])$/.test(e.localName));
 const lead=copies[0].slice(0,copies[0].findIndex(n=>n.localName==='note'));
 if(!lead.some(n=>n.localName==='direction'&&level(n))){
   const earlier=bars.slice(0,first).flatMap(bar=>[...bar.children]).filter(n=>n.localName==='direction'&&mine(n)&&level(n)).at(-1);
   if(earlier&&(count===1||text(earlier,'staff'))){
     const mark=create('direction'),type=create('direction-type');
     type.append(earlier.querySelector('dynamics').cloneNode(true));
     mark.append(type);
     const sound=earlier.querySelector('sound[dynamics]');
     if(sound&&!shared(earlier))mark.append(sound.cloneNode(true));
     copies[0].unshift(mark);
   }
 }

 // The first attributes establish the additional staff once.
 const before=(tags,node)=>after(attributes,tags,node);
 if(count===1){
   const known=attributes.querySelector(':scope > staves');
   if(known)known.textContent=target;
   else before(['part-symbol','instruments','clef','staff-details','transpose','directive','measure-style'],create('staves',target));
   for(const el of attributes.querySelectorAll(':scope > clef,:scope > staff-details'))if(!el.hasAttribute('number'))el.setAttribute('number','1');
 }else attributes.querySelector(':scope > staves').textContent=target;
 let clef;
 for(const bar of bars.slice(0,first+1))for(const el of bar.querySelectorAll(':scope > attributes > clef'))
   if((el.getAttribute('number')??'1')===String(staff))clef=el;
 if(!clef)throw Error('音部記号を確認できません');
 const opening=clef.cloneNode(true);
 opening.setAttribute('number',target);
 before(['staff-details','transpose','directive','measure-style'],opening);
 const details=create('staff-details');
 details.setAttribute('number',target);
 details.append(create('staff-type','ossia'));
 before(['transpose','directive','measure-style'],details);

 // Numbered keys, meters and transpositions reach only their own staff.
 for(const el of part.querySelectorAll(':scope > measure > attributes > *'))
   if(scoped.includes(el.localName)&&el.getAttribute('number')===String(staff)){
     const next=el.cloneNode(true);next.setAttribute('number',target);el.after(next);
   }

 for(const [i,bar] of bars.entries()){
   let cursor=0,end=0;
   for(const node of bar.children){
     if(node.localName==='attributes'&&i&&count===1)
       for(const el of node.querySelectorAll(':scope > clef,:scope > staff-details'))if(!el.hasAttribute('number'))el.setAttribute('number','1');
     if(node.localName==='attributes'&&end&&node.querySelector(':scope > divisions'))fail(i,'小節の途中で音価の単位が変わります');
     if(node.localName==='direction'&&count===1&&!node.querySelector(':scope > staff')&&!shared(node))
       after(node,['sound','listening'],create('staff','1'));
     const length=Number(text(node,'duration')??0);
     if(node.localName==='note'){
       if(count===1&&!node.querySelector(':scope > staff'))after(node,afterStaff,create('staff','1'));
       if(node.querySelector(':scope > chord,:scope > grace'))continue;
       cursor+=length;
     }else if(node.localName==='forward')cursor+=length;
     else if(node.localName==='backup')cursor-=length;
     end=Math.max(end,cursor);
   }
   if(!(end>0))fail(i,'小節の長さを確認できません');
   if(i>first&&i<=last)for(const el of bar.querySelectorAll(':scope > attributes > clef'))
     if((el.getAttribute('number')??'1')===String(staff)){
       const next=el.cloneNode(true);next.setAttribute('number',target);el.after(next);
     }
   const added=[];
   if(cursor>0){const back=create('backup');back.append(create('duration',cursor));added.push(back)}
   if(i<first||i>last){
     const note=create('note'),rest=create('rest');
     rest.setAttribute('measure','yes');
     note.append(rest,create('duration',end),create('voice',base+1),create('staff',target));
     added.push(note);
   }else for(const node of copies[i-first]){
     for(const el of [node,...node.querySelectorAll('[id]')])el.removeAttribute('id');
     if(node.localName==='note'){
       for(const el of node.querySelectorAll('tied,slur,glissando,slide,wavy-line'))renumber(el,i);
       const voice=base+1+own.indexOf(Number(text(node,'voice')??1));
       node.querySelector(':scope > voice')?.remove();
       after(node,afterVoice,create('voice',voice));
       node.querySelector(':scope > staff')?.remove();
       after(node,afterStaff,create('staff',target));
     }else if(node.localName==='direction'){
       for(const el of node.querySelectorAll('wedge'))renumber(el,i);
       node.querySelector(':scope > voice')?.remove();
       node.querySelector(':scope > staff')?.remove();
       after(node,['sound','listening'],create('staff',target));
     }
     added.push(node);
   }
   const barline=[...bar.children].findLast(e=>e.localName==='barline'&&(e.getAttribute('location')??'right')==='right');
   for(const node of added)bar.insertBefore(node,barline??null);
 }
 const result=new XMLSerializer().serializeToString(doc).replace(/^<\?xml\s+[^?]*\?>/i,'');
 verify(index,raw,result,p,staff,target,first,last);
 return {text:result,staff:target};
}
// Reread the output. All received events keep their pitch and time; the new
// staff equals the chosen bars; the ensemble player accepts the whole file.
function verify(before,raw,result,p,staff,target,first,last){
 const again=indexMusic(result);
 const key=(e,own)=>[e.p,e.i,own?'':e.staff,e.pitch,e.alter,e.onset.join('/'),e.duration.join('/'),!!e.chord,!!e.grace,e.fifths,e.meter,e.transpose].join('|');
 const old=again.events.filter(e=>e.p!==p||e.staff!==String(target)).map(e=>key(e)).join('\n');
 if(old!==before.events.map(e=>key(e)).join('\n'))throw Error('元の音符を保持できません。代替譜を作成しませんでした');
 const source=before.events.filter(e=>e.p===p&&e.staff===String(staff)&&e.i>=first&&e.i<=last).map(e=>key(e,true)).join('\n');
 const added=again.events.filter(e=>e.p===p&&e.staff===String(target)&&e.i>=first&&e.i<=last).map(e=>key(e,true)).join('\n');
 if(source!==added)throw Error('代替譜の音符を照合できません');
 ensemble(result);
}
