import {kinds as types,check,restFill,ticks,meters as lengths} from './model.mjs';
export {types,check};
export const tone=(p,d=2,r=false)=>({p,d,r,a:0,art:'',dyn:'',finger:''});
export function study(bass=false,blank=false,size=8){
 return Array.from({length:size},(_,i)=>Array.from({length:4},(_,j)=>{
 const t=tone((bass?18:30)+(i*3+j*(i%2?2:1)+1)%8,2,blank);
 if(!blank&&!i&&!j){t.dyn='mf';t.a=1}
 return t;
 }));
}
export const midi=n=>12*(1+Math.floor(n.p/7))+[0,2,4,5,7,9,11][n.p%7]+n.a;
export const accidental=a=>['flat-flat','flat','natural','sharp','double-sharp'][a+2];
export const name=n=>n.r?'休符':['ド','レ','ミ','ファ','ソ','ラ','シ'][n.p%7]+['𝄫','♭','','♯','𝄪'][n.a+2]+Math.floor(n.p/7);
export function resize(bar,i,d){
 if(bar[i].tri)throw Error('連符内の音価は固定です');
 if(!Object.hasOwn(types,d))throw Error('音価が不正です');
 let diff=d-bar[i].d,j=i+1;
 while(diff>0&&bar[j]?.r&&!bar[j].tri)diff-=bar[j++].d;
 if(diff>0)throw Error('後ろの休符が足りません。残す音符は自動で消しません。');
 const r=restFill(-diff,bar[i].p);
 bar.splice(i+1,j-i-1,...r);bar[i].d=d;
}
export function rect(a,b){
 const fit=x=>Math.max(0,Math.min(1,x)),x=fit(Math.min(a.x,b.x)),y=fit(Math.min(a.y,b.y));
 return {x,y,w:fit(Math.max(a.x,b.x))-x,h:fit(Math.max(a.y,b.y))-y};
}
export const valid=b=>b&&[b.x,b.y,b.w,b.h].every(Number.isFinite)&&b.x>=0&&b.y>=0&&b.w>=.01&&b.h>=.01&&b.x+b.w<1.00001&&b.y+b.h<1.00001;
export const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const pitch=(p,a=0)=>'<pitch><step>'+'CDEFGAB'[p%7]+'</step><alter>'+a+'</alter><octave>'+Math.floor(p/7)+'</octave></pitch>';
const orn={trill:'trill-mark',turn:'turn',mordent:'mordent'};
const dir=s=>'<direction><direction-type>'+s+'</direction-type></direction>';
export function xml(c){
 if(!check(c.bars,c.meters,c.measures))throw Error('記譜内容を確認してください');
 const factor=c.bars.some(b=>b.some(n=>n.d<.5))?4:1;
 let s='<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0"><movement-title>'+esc(c.title)+'</movement-title><part-list><score-part id="P1"><part-name>'+esc(c.part)+'</part-name></score-part></part-list><part id="P1">',prev,clef,meter;
 c.bars.forEach((bar,i)=>{
 const m=c.meters?.[i]||'4/4',f=c.clefs?.[i]??c.bass;
 const measure=c.measures?.[i];
 const key=measure?.fifths??0,trans=measure?.chromatic??0,last=c.measures?.[i-1];
 const keyChange=!i||key!==(last?.fifths??0),transpose=trans!==(last?.chromatic??0);
 s+='<measure number="'+esc(measure?.number??i+1)+'"'+(measure?' id="'+esc(measure.id)+'"':'')+(measure?.pickup?' implicit="yes"':'')+'>';
 if(keyChange||transpose||m!==meter||clef!==f){
 s+='<attributes>'+(!i?'<divisions>'+12*factor+'</divisions>':'')+(keyChange?'<key><fifths>'+key+'</fifths></key>':'');
 if(!i||m!==meter){
   const [beats,unit]=m.split('/');
   s+='<time><beats>'+beats+'</beats><beat-type>'+unit+'</beat-type></time>';
 }
 if(!i||clef!==f)s+='<clef><sign>'+(f?'F':'G')+'</sign><line>'+(f?4:2)+'</line></clef>';
 if(transpose)s+='<transpose><chromatic>'+trans+'</chromatic></transpose>';
 s+='</attributes>';meter=m;clef=f
 }
 if(measure?.repeatStart)s+='<barline location="left"><repeat direction="forward"/></barline>';
 if(measure?.rehearsal)s+=dir('<rehearsal>'+esc(measure.rehearsal)+'</rehearsal>');
 for(const n of bar){
 if(n.dyn)s+=dir('<dynamics><'+n.dyn+'/></dynamics>');
 if(n.wedge)s+=dir('<wedge type="'+n.wedge+'"/>');
 if(n.grace)s+='<note><grace slash="yes"/>'+pitch(n.p+n.grace)+'<type>eighth</type></note>';
 const ties=tag=>(prev?.tie?'<'+tag+' type="stop"/>':'')+(n.tie?'<'+tag+' type="start"/>':'');
 s+='<note'+(n.id?' id="'+esc(n.id)+'"':'')+'>'+(n.r?'<rest/>':pitch(n.p,n.a))+'<duration>'+ticks(n)*factor+'</duration>'+ties('tie')+'<type>'+types[n.d]+'</type>'+([3,6].includes(n.d)?'<dot/>':'');
 if(n.courtesy&&!n.r)s+='<accidental parentheses="yes">'+accidental(n.a)+'</accidental>';
 if(n.tri)s+='<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>';
 let marks=ties('tied')+(n.slur?'<slur type="'+n.slur+'"/>':'');
 if(n.tri&&n.tri!==2)marks+='<tuplet type="'+(n.tri===1?'start':'stop')+'"/>';
 if(n.art==='fermata')marks+='<fermata/>';
 else if(orn[n.art])marks+='<ornaments><'+orn[n.art]+'/></ornaments>';
 else if(n.art)marks+='<articulations><'+n.art+'/></articulations>';
 if(n.tremolo&&!n.r)marks+='<ornaments><tremolo type="single">'+n.tremolo+'</tremolo></ornaments>';
 if(n.finger||n.bow)marks+='<technical>'+(n.bow?'<'+n.bow+'/>':'')+(n.finger?'<fingering>'+n.finger+'</fingering>':'')+'</technical>';
 s+=(marks?'<notations>'+marks+'</notations>':'')+'</note>';prev=n;
 for(const t of n.chord??[]){
   s+='<note'+(t.id?' id="'+esc(t.id)+'"':'')+'><chord/>'+pitch(t.p,t.a)+'<duration>'+ticks(n)*factor+'</duration><type>'+types[n.d]+'</type>'+([3,6].includes(n.d)?'<dot/>':'');
   if(n.tri)s+='<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>';
   s+='</note>';
 }
 if(n.wedge)s+=dir('<wedge type="stop"/>');
 }
 if(measure?.repeatEnd)s+='<barline location="right"><repeat direction="backward" times="'+measure.repeatEnd+'"/></barline>';
 s+='</measure>';
 });
 return s+'</part></score-partwise>';
}
export function parse(text){
 if(/<!ENTITY|<!\[|\0/i.test(text))throw Error('特殊な XML は扱えません');
 const doc=new DOMParser().parseFromString(text,'application/xml');
 const v=(e,k)=>e.querySelector(k)?.textContent.trim(),bad=doc.querySelector('parsererror,chord,backup,forward,ending,unpitched,multiple-rest,cue,octave-shift,measure-repeat,lyric,pedal,glissando,clef-octave-change');
 if(bad||doc.documentElement.tagName!=='score-partwise'||doc.querySelectorAll('part').length!==1)throw Error('未対応の記号または形式です '+(bad?.tagName||''));
 let div=0,meter='',dyn='',wedge='',grace,clef;
 let fifths=0,chromatic=0;
 const attributes=[];
 const meters=[],clefs=[],numbers=[],measureIds=[],ids=new Set(['P1']);
 const readId=el=>{
 const id=el.getAttribute('id');
 if(!id||!/^[a-zA-Z_][a-zA-Z0-9_-]{0,127}$/.test(id)||ids.has(id))return;
 ids.add(id);return id
 };
 const bars=Array.from(doc.querySelectorAll('part > measure'),m=>{
 numbers.push(m.getAttribute('number')??String(numbers.length+1));measureIds.push(readId(m));
 const b=[];let triplet=0;
 for(const x of m.children){
 if(v(x,'divisions'))div=+v(x,'divisions');
 if(v(x,'beats'))meter=v(x,'beats')+'/'+v(x,'beat-type');
 if(x.tagName==='attributes'){
   if(b.length)throw Error('小節途中の属性変更は原文で確認してください');
   if(x.querySelector('key'))fifths=Number(v(x,'fifths'));
   if(x.querySelector('transpose'))chromatic=Number(v(x,'chromatic'))+12*Number(v(x,'transpose octave-change')||0);
 }
 if(v(x,'clef sign')){
 const sign=v(x,'clef sign');clef=sign==='F';
 if(b.length||!['G','F'].includes(sign)||+v(x,'clef line')!==(clef?4:2))throw Error('小節頭のト音・ヘ音に対応しています');
 }
 if(x.tagName==='direction'){
 if(x.querySelector('dynamics'))dyn=x.querySelector('dynamics').firstElementChild?.tagName||'';
 const w=x.querySelector('wedge')?.getAttribute('type');if(w&&w!=='stop')wedge=w
 }
 if(x.tagName!=='note')continue;
 const r=!!x.querySelector(':scope > rest'),step=v(x,':scope > pitch > step');
 const deg=step?.length===1?'CDEFGAB'.indexOf(step):-1;
 if(clef===undefined||(!r&&deg<0))throw Error('音部記号・音高を確認してください');
 const p=r?(clef?21:33):7*Number(v(x,':scope > pitch > octave'))+deg;
 const alter=Number(v(x,':scope > pitch > alter')||0);
 if(x.querySelector('grace')){if(grace!=null||alter)throw Error('装飾音が対象外です');grace=p;continue}
 let d=2*Number(v(x,'duration'))/div;
 const tri=x.querySelector('time-modification');
 if(tri){if(+v(tri,'actual-notes')!==3||+v(tri,'normal-notes')!==2)throw Error('3連符以外は未対応です');d*=1.5}
 const n=tone(p,d,r);n.id=readId(x);
 if(x.querySelector('accidental[parentheses="yes"]'))n.courtesy=true;
 const tremolo=x.querySelector('tremolo[type="single"],tremolo:not([type])');
 if(tremolo)n.tremolo=Number(tremolo.textContent);
 if(tri){n.tri=++triplet;if(triplet===3)triplet=0}
 n.a=alter;n.dyn=dyn;dyn='';n.wedge=wedge;wedge='';
 if(grace!=null){n.grace=grace-p;if(!n.grace)throw Error('同音の装飾音は対象外です');grace=null}
 n.art=x.querySelector('fermata')?'fermata':x.querySelector('trill-mark')?'trill':x.querySelector('turn,mordent')?.tagName||x.querySelector('articulations')?.firstElementChild?.tagName||'';
 n.bow=x.querySelector('up-bow,down-bow')?.tagName||'';
 n.tie=!!x.querySelector('tie[type="start"],tied[type="start"]');
 n.slur=x.querySelector('slur')?.getAttribute('type')||'';
 n.finger=v(x,'fingering')||'';b.push(n);
 }
 const size=b.reduce((v,e)=>v+ticks(e),0);
 const partial=(!meters.length||m.getAttribute('implicit')==='yes')&&size<lengths[meter]*6;
 const start=!!m.querySelector('barline repeat[direction="forward"]'),end=m.querySelector('barline repeat[direction="backward"]');
 attributes.push({fifths,chromatic,pickup:partial?size:null,rehearsal:v(m,'rehearsal')||'',
   repeatStart:start,repeatEnd:end?Number(end.getAttribute('times')||2):0});
 meters.push(meter);clefs.push(clef);return b;
 });
 if(grace!=null||!check(bars,meters,attributes))throw Error('未対応の音価・記号または小節長です');
 return {bars,bass:clefs[0],clefs,meters,numbers,measureIds,attributes,title:v(doc,'movement-title'),part:v(doc,'part-name')};
}
