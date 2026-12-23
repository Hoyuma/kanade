import {kinds as types,check,members,matchesTone,checkLayer,restFill,ticks,meterLength,dotted,marksOf,keyAlter,fullRest,implicitBar} from './model.mjs';
import {writeClef,sameClef} from './clefs.mjs';
import {slurXML,readSlurs,slurChannels} from './connections.mjs';
import {beatUnits,metricRatios} from './expression.mjs';
import {beatStyles,patternXML,readPattern} from './simile.mjs';
import {countLabel,readRepeat,repeatLabel} from './repeat-xml.mjs';
import {readSigns,signXML} from './route.mjs';
import {beamAt,beamLevels,printed,levels,withLevels,maxDepth,defaultStyle,dots,divisions,duration,total,undisplaced,units,base} from './rhythm.mjs';
export {types,check};
import {inlineXML,readInline,changedStaff,hasInline,staffTimes} from './inline.mjs';
export const changeLength=(bars,at,j,d,meter,allowRemoval)=>undisplaced(bars,at,j,d,(len,p,offset)=>restFill(len,p,meter,offset),allowRemoval);
export const tone=(p,d=2,r=false)=>({p,d,r,a:0,art:'',dyn:'',finger:''});
export function study(bass=false,blank=false,size=8){
 return Array.from({length:size},(_,i)=>Array.from({length:4},(_,j)=>{
 const t=tone((bass?18:30)+(i*3+j*(i%2?2:1)+1)%8,2,blank);
 if(!blank&&!i&&!j){t.dyn='mf';t.a=1}
 return t;
 }));
}
import {tabDetails,fromDetails,fretXML} from './tab.mjs';
import {drumNames,drumList,drumIndex,unpitched,readDrum} from './drums.mjs';
export {midi} from './tab.mjs';
export const accidental=a=>['flat-flat','three-quarters-flat','flat','quarter-flat','natural','quarter-sharp','sharp','three-quarters-sharp','double-sharp'][a*2+4];
export const pitchSign=a=>['𝄫','−150¢','♭','−50¢','♮','+50¢','♯','+150¢','𝄪'][a*2+4];
export const name=n=>n.r?'休符':drumNames[n.drum]??(['ド','レ','ミ','ファ','ソ','ラ','シ'][n.p%7]+(n.a?pitchSign(n.a):'')+Math.floor(n.p/7));
export function resize(bar,i,d,meter){
 if(bar[i].tri)throw Error('連符内の音価は固定です');
 if(!Object.hasOwn(types,d))throw Error('音価が不正です');
 let diff=d-bar[i].d,j=i+1;
 while(diff>0&&bar[j]?.r&&!bar[j].tri&&!bar[j].inline&&!bar[j].curve&&!bar[j].wedge&&!bar[j].words&&!bar[j].tempo&&!bar[j].metric)diff-=bar[j++].d;
 if(diff>0)throw Error('後ろの休符が足りません。残す音符は自動で消しません。');
 const offset=bar.slice(0,i).reduce((v,n)=>v+ticks(n),0)/6+d;
 const r=restFill(-diff,bar[i].p,meter,offset);
 bar.splice(i+1,j-i-1,...r);bar[i].d=d;
}
export function rect(a,b){
 const fit=x=>Math.max(0,Math.min(1,x)),x=fit(Math.min(a.x,b.x)),y=fit(Math.min(a.y,b.y));
 return {x,y,w:fit(Math.max(a.x,b.x))-x,h:fit(Math.max(a.y,b.y))-y};
}
export const valid=b=>b&&[b.x,b.y,b.w,b.h].every(Number.isFinite)&&b.x>=0&&b.y>=0&&b.w>=.01&&b.h>=.01&&b.x+b.w<1.00001&&b.y+b.h<1.00001;
export const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const pitch=(p,a=0)=>'<pitch><step>'+'CDEFGAB'[p%7]+'</step><alter>'+a+'</alter><octave>'+Math.floor(p/7)+'</octave></pitch>';
import {techniqueXML,readTechniques} from './techniques.mjs';
import {readSlideEnds} from './slides.mjs';
import {octaveXML,readOctaves} from './octaves.mjs';
import {roleChanges,staffRoles} from './staff-roles.mjs';
import {putGraces,graceNotes} from './graces.mjs';
import {readTrills,trillXML} from './trills.mjs';
import {validDetails} from './expression.mjs';
const extras=['curve','curvePhase','line','bracket','short','ornament','vibrato','effect','soundName','systemText','systemLine','staffLine','mirror'];
import {harmonyXML,readChord,readBass} from './harmony.mjs';
function annotations(n){
 const details=Object.fromEntries(extras.filter(k=>n[k]!=null&&!(n.trillPhase&&k==='ornament')).map(k=>[k,n[k]]));
 if(!Object.keys(details).length)return '';
 return '<other-notation type="single" print-object="no">kanade/1 '+esc(JSON.stringify(details))+'</other-notation>';
}
export function privateNotation(text){
 if(text==='kanade/beam-break')return true;
 if(text.startsWith('kanade/tuplet-width ')){
   const [key,layer,width]=text.split(' ');
   return Number.isInteger(+layer)&&+layer>=1&&+layer<=maxDepth&&+width>=.5&&+width<=4&&
     text===[key,+layer,+width].join(' ');
 }
 if(!text.startsWith('kanade/1 ')||text.length>2048)return false;
 try{
   const obj=JSON.parse(text.slice(9));
   return !!obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).length>0&&
     Object.keys(obj).every(k=>extras.includes(k)&&obj[k]!=null)&&(!obj.curvePhase||!!obj.curve)&&
     validDetails(obj)&&text==='kanade/1 '+JSON.stringify(obj);
 }catch{return false}
}
function noteAnnotations(x){
 return [...x.querySelectorAll(':scope > notations > other-notation,:scope > play > other-play[type="kanade-notation"]')];
}
function readAnnotations(x,n){
 for(const tag of noteAnnotations(x)){
   if(!tag.textContent.startsWith('kanade/1 '))continue;
   if(tag.textContent.length>2048)throw Error('追加記号のサイズを確認してください');
   const obj=JSON.parse(tag.textContent.slice(9));
   for(const k of extras)if(Object.hasOwn(obj,k))n[k]=obj[k];
   if(!validDetails(n))throw Error('追加記号を確認してください');
 }
}
const orn={'inverted-turn':'inverted-turn','inverted-mordent':'inverted-mordent',trill:'trill-mark',turn:'turn',mordent:'mordent'};
const dir=s=>'<direction><direction-type>'+s+'</direction-type></direction>';
// Earlier generations did not emit accidentals or diatonic transposition.
// Reproduce those exact bytes only when verifying an old immutable edition.
export function matchesXml(c,text,version){
 const match=(printCount,allArpeggios=true,oldCounts=false)=>{
   const exact=(legacy,oldNumbering,oldTies,wedge=true)=>{
     const args=[c,legacy,oldNumbering,oldTies,printCount,wedge,allArpeggios,oldCounts];
     // Previous editions wrote a single cue on the leading note only.
     return xml(...args)===text||text.includes('<cue/>')&&xml(...args,true)===text;
   };
   return exact(false,false,false)||printCount===true&&text.includes('<wedge ')&&exact(false,false,false,false)||
     text.includes('<tie type="stop"')&&exact(false,false,true)||exact(false,true,true)||exact(true,true,true);
 };
 const printedWords=()=>c.measures.some(m=>[m.events,...Object.values(m.layers??{})].some(b=>b.some(n=>n.words&&countLabel(n.words))));
 return match(true)||(version===3||version===2)&&(match('before-slot-count')||
   printedWords()&&(match(true,true,true)||text.includes('<arpeggiate/>')&&match(true,false,true))||
   text.includes('<arpeggiate/>')&&c.measures.some(m=>[m.events,...Object.values(m.layers??{})].some(b=>b.some(n=>n.arpeggio&&n.chord?.length)))&&
     (match(true,false)||match('before-slot-count',false)))||
   version===2&&c.measures.some(m=>m.repeatEnd>2)&&
   c.measures.every(m=>!m.repeatEnd||m.repeatEnd<=4)&&match(false);
}
export const diatonicSteps=chromatic=>Math.sign(chromatic)*Math.round(Math.abs(chromatic)*7/12);
import {readHairpins} from './ramps.mjs';
export function xml(c,legacy=false,oldNumbering=false,oldTies=oldNumbering,printCount=true,voiceWedges=true,allArpeggios=true,oldCounts=false,oldCue=false){
 if(c.measures&&![2,3,4].every(v=>checkLayer(c.measures,v)))throw Error('声部と小節長を確認してください');
 if(!check(c.bars,c.meters,c.measures))throw Error('記譜内容を確認してください');
 const divs=divisions([...c.bars,...(c.measures??[]).flatMap(m=>Object.values(m.layers??{}))]);
 const drums=drumList(c),channels=slurChannels(c);
 const layered=voiceWedges&&printCount===true&&c.measures?.some(m=>Object.keys(m.layers??{}).length);
 let s='<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0"><movement-title>'+esc(c.title)+'</movement-title><part-list><score-part id="P1"><part-name>'+esc(c.part)+'</part-name>'+drums.xml+'</score-part></part-list><part id="P1">',prev,clef,meter;
 c.bars.forEach((bar,i)=>{
 const m=c.meters?.[i]||'4/4',f=c.clefs?.[i]??c.bass;
 const measure=c.measures?.[i];
 const key=measure?.fifths??0,trans=measure?.chromatic??0,last=c.measures?.[i-1];
 const steps=measure?.diatonic??diatonicSteps(trans);
 // Keep the exact generation-3 XML for inline-only editions. The stored
 // digest binds the original key/time/clef restatement to this score.
 const restore=hasInline(last)&&!last?.endClef;
 if(restore){meter=clef=undefined}
 let priorStaff=last;
 if(last?.endClef)priorStaff=staffTimes(last)?.final??priorStaff;
 if(last?.endClef)priorStaff=changedStaff(priorStaff,{clef:last.endClef});
 if(priorStaff&&priorStaff!==last){meter=priorStaff.meter;clef=priorStaff.clef}
 if(measure?.timeSymbol!==priorStaff?.timeSymbol||measure?.free||last?.free)meter=undefined;
 let activeKey=key;
 const keyChange=!i||restore||!!measure?.atonal!==!!priorStaff?.atonal||key!==(priorStaff?.fifths??0),transpose=trans!==(last?.chromatic??0)||steps!==(last?.diatonic??diatonicSteps(last?.chromatic??0));
 const alterations=new Map();
 const sign=(n,continuation=false)=>{
   if(n.r||n.drum!=null||continuation&&!n.courtesy&&!oldTies)return '';
   const needed=(alterations.get(n.p)??keyAlter(activeKey,n.p))!==n.a;
   alterations.set(n.p,n.a);
   return n.courtesy||needed&&!legacy?'<accidental'+(n.courtesy?' parentheses="yes"':'')+'>'+accidental(n.a)+'</accidental>':'';
 };
 const implicit=oldNumbering?measure?.pickup:implicitBar(measure,i,c.measures?.length);
 s+='<measure number="'+esc(measure?.number??i+1)+'"'+(measure?' id="'+esc(measure.id)+'"':'')+(implicit?' implicit="yes"':'')+'>';
 if(measure?.format)s+='<direction><direction-type><other-direction print-object="no">kanade/format '+esc(JSON.stringify(measure.format))+'</other-direction></direction-type></direction>';
 if(measure?.breakBefore)s+='<print '+(measure.breakBefore==='page'?'new-page':'new-system')+'="yes"/>';
 const patternMark=patternXML(last?.pattern,measure?.pattern);
 const clefChange=!i||clef!==f||!sameClef(measure,priorStaff);
 const details=measure?.staffLines===1&&last?.staffLines!==1?'<staff-details><staff-lines>1</staff-lines></staff-details>':
   tabDetails(measure,last)||(last?.staffLines===1&&measure?.staffLines!==1?'<staff-details><staff-lines>'+(measure?.staffKind==='TAB'?6:5)+'</staff-lines></staff-details>':'');
 if(clefChange||patternMark||keyChange||transpose||m!==meter||clef!==f||measure?.restSpan||details){
 s+='<attributes>'+(!i?'<divisions>'+divs+'</divisions>':'')+(keyChange?'<key><fifths>'+key+'</fifths>'+(measure?.atonal?'<mode>none</mode>':'')+'</key>':'');
 if(!i||m!==meter){
   const [beats,unit]=m.split('/');
   s+=measure?.free?'<time id="kanade-free-'+(i+1)+'-'+beats.replaceAll('+','p')+'-'+unit+'"><senza-misura/></time>':'<time'+(measure?.timeSymbol?' symbol="'+measure.timeSymbol+'"':'')+'><beats>'+beats+'</beats><beat-type>'+unit+'</beat-type></time>';
 }
 if(clefChange)s+=writeClef(measure,f);
 s+=details;
 if(transpose)s+='<transpose>'+(legacy?'':'<diatonic>'+steps+'</diatonic>')+'<chromatic>'+trans+'</chromatic></transpose>';
 if(measure?.restSpan)s+='<measure-style><multiple-rest>'+Number(measure.restSpan)+'</multiple-rest></measure-style>';
 s+=patternMark+'</attributes>';meter=m;clef=f
 }
 if(measure?.repeatStart||measure?.endingStart!=null)s+='<barline location="left">'+(measure.endingStart!=null?'<ending number="'+measure.endingStart+'" type="start"/>':'')+(measure.repeatStart?'<repeat direction="forward"/>':'')+'</barline>';
 s+=signXML(measure?.signs,measure?.jumpMode);
 if(measure?.rehearsal)s+=dir('<rehearsal>'+esc(measure.rehearsal)+'</rehearsal>');
 const layers=Object.entries(measure?.layers??{});
 const timeline=layers.length?staffTimes(measure,bar):undefined;
 if(bar[0].slot){
   const d=duration(bar[0],divs);
   if(printCount===true&&(measure?.repeatEnd>2||measure?.repeatAfterJump!=null)&&!layers.length)
     s+='<direction placement="above"><direction-type><words>'+repeatLabel(measure)+'</words></direction-type></direction>';
   s+='<forward><duration>'+d+'</duration><voice>1</voice></forward>';
   if(layers.length)s+='<backup><duration>'+d+'</duration></backup>';
 }
 const lanes=[...(!bar[0].slot?[['1',bar]]:[]),...layers];
 for(const [laneIndex,[voice,events]] of lanes.entries()){
 if(laneIndex)s+='<backup><duration>'+lanes[laneIndex-1][1].reduce((v,n)=>v+duration(n,divs),0)+'</duration></backup>';
 if(voice!=='1'){
   if(!['2','3','4'].includes(voice)||!events.length)throw Error('声部と小節長を確認してください');
   prev=last?.layers?.[voice]?.at(-1);
 }
 const part=layers.length?'<voice>'+voice+'</voice>':'';
 const dir=s=>'<direction><direction-type>'+s+'</direction-type>'+(layered&&!part&&s.startsWith('<wedge ')?'<voice>1</voice>':part)+'</direction>';
 const single=!layers.length;
 const styles=single&&measure?beatStyles(measure):new Map();
 let keyOwner;
 if(timeline){activeKey=key;alterations.clear()}
 for(const [position,n] of events.entries()){
 if(n.inline)s+=inlineXML(n.inline);
 if(timeline){
   const current=timeline.notes.get(n).key;
   if(current!==keyOwner){
     keyOwner=current;activeKey=current.inline.fifths;alterations.clear();
   }
 }else if(n.inline?.fifths!=null){
   activeKey=n.inline.fifths;alterations.clear();
 }
 s+=styles.get(position)??'';
 // A playback attribute alone does not engrave a repeat count in Studio.
 if(printCount&&(voice==='1'||printCount===true&&laneIndex===0)&&(measure?.repeatEnd>2||measure?.repeatAfterJump!=null)&&position===events.length-1)
   s+='<direction placement="above"><direction-type><words>'+repeatLabel(measure)+'</words></direction-type>'+part+'</direction>';
 if(n.motif)s+='<direction><direction-type><words>𝄎 音型反復 '+n.motif+'</words></direction-type>'+part+
   '<sound><play><other-play type="kanade-figure">'+n.motif+'</other-play></play></sound></direction>';
 // A MusicXML beat-repeat applies to a staff. Do not repeat the other
 // voices: retain sounding notes and attach a voice-specific direction.
 if(!single&&n.beatPattern)s+='<direction><direction-type><words>𝄎 '+n.beatPattern+'拍反復</words></direction-type>'+part+
   '<sound><play><other-play type="kanade-beat">'+n.beatPattern+'</other-play></play></sound></direction>';
 else if(n.beatPattern===2)s+=dir('<words>𝄎 2拍反復</words>');
 s+=harmonyXML(n);
 for(const [k,value] of Object.entries({systemText:n.systemText,systemLine:n.systemLine,staffLine:n.staffLine,curve:n.curve&&(!n.curvePhase||n.curvePhase==='start')&&n.curve+'.',soundName:n.soundName,effect:n.effect})){
   if(value)s+='<direction'+(k.startsWith('system')?' system="only-top"':'')+'><direction-type><words>'+esc(value)+'</words></direction-type>'+part+'<sound><play><other-play type="kanade-direction">'+k+'</other-play></play></sound></direction>';
 }
 if(n.curve&&(!n.curvePhase||n.curvePhase==='start')||n.staffLine||n.systemLine||n.line)s+=dir('<bracket type="start" line-end="none" line-type="'+(n.curve?'dashed':'solid')+'"/>');
 if(n.words){
   const literal=(!oldCounts&&printCount===true&&countLabel(n.words))||/^(?:D\.[CS]\.|Fine|To Coda|Coda|Segno|[𝄋𝄌\uE047\uE048]|𝄎 [12]拍反復)/u.test(n.words.trim().replace(/\s+/g,' '));
   const words='<words>'+esc(n.words)+'</words>';
   s+=literal&&printCount!==false&&printCount!=='before-slot-count'?
     '<direction><direction-type>'+words+'</direction-type>'+part+'<sound><play><other-play type="kanade-literal">words</other-play></play></sound></direction>':dir(words);
 }
 if(n.metric){
   const units=[...n.metric].map(k=>'<beat-unit>'+({q:'quarter',h:'half',d:'quarter',e:'eighth'})[k]+'</beat-unit>'+(k==='d'?'<beat-unit-dot/>':''));
   s+=dir('<metronome>'+units.join('')+'</metronome>');
 }
 if(n.tempo)s+='<direction><direction-type><metronome><beat-unit>'+(n.unit??'quarter')+'</beat-unit>'+(n.dottedBeat?'<beat-unit-dot/>':'')+'<per-minute>'+n.tempo/(beatUnits[n.unit??'quarter']*(n.dottedBeat?1.5:1))+'</per-minute></metronome></direction-type>'+part+'<sound tempo="'+n.tempo+'"/></direction>';
 for(const dynamic of [...(n.extraDynamics??[]),n.dyn])if(dynamic)s+=dir('<dynamics><'+dynamic+'/></dynamics>');
 if(n.wedge&&(!n.wedgePhase||n.wedgePhase==='start'))s+=dir('<wedge type="'+n.wedge+'"/>');
 const shift=7*(n.octave??0);
 const octaveDirection=stop=>{
   const tag=octaveXML(n,stop);
   if(!tag)return '';
   // The other voice may enter half way through the span.
   return n.octavePhase&&layered&&!part?
     '<direction><direction-type>'+tag+'</direction-type><voice>1</voice></direction>':dir(tag);
 };
 if(n.octave)s+=octaveDirection(false);
 if(n.pedal)s+=dir('<pedal type="start" line="'+(n.pedal==='line'?'yes':'no')+'"/>');
 const graceNote=after=>graceNotes(n).filter(g=>g.after===after).map(g=>
   '<note><grace '+(after?'steal-time-previous="18" ':'')+'slash="'+(g.long?'no':'yes')+'"/>'+(n.cue&&!oldCue?'<cue/>':'')+pitch(g.p+shift,g.a)+part+'<type>'+g.type+'</type></note>').join('');
 if(n.grace||n.graces)s+=graceNote(false);
 const previousChord=members(prev);
 const rootStop=previousChord.some(p=>p.tie&&matchesTone(p,n));
 const ties=tag=>(rootStop?'<'+tag+' type="stop"/>':'')+(n.tie?'<'+tag+' type="start"/>':'');
 const whole=!legacy&&fullRest(n,events,m);
 const type=whole?'':'<type>'+types[n.d]+'</type>'+'<dot/>'.repeat(dots(n.d));
 s+='<note'+(n.id?' id="'+esc(n.id)+'"':'')+'>'+(n.cue?'<cue/>':'')+(whole?'<rest measure="yes"/>':n.r?'<rest/>':n.drum!=null?unpitched(n):pitch(n.p+shift,n.a))+'<duration>'+duration(n,divs)+'</duration>'+(n.cue&&!oldCue?'':ties('tie'))+drums.reference(n)+part+type+sign(n,rootStop);
 if(n.ratio)s+='<time-modification><actual-notes>'+n.ratio[0]+'</actual-notes><normal-notes>'+n.ratio[1]+'</normal-notes></time-modification>';
 if(n.tri)s+='<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>';
 if(n.stem)s+='<stem>'+n.stem+'</stem>';
 if(n.head||n.parenthesized)s+='<notehead'+(n.parenthesized?' parentheses="yes"':'')+'>'+(n.head==='cross'?'x':n.head||'normal')+'</notehead>';
 if(n.beam&&n.beam!=='none')for(let level=1;level<=beamLevels(n);level++){
   // Studio 4.7 reads the last beam's fan. Mark each opening beam so
   // a secondary or tertiary beam does not cancel the shared direction.
   const fan=n.fan?' fan="'+n.fan+'"':'';
   s+='<beam number="'+level+'"'+fan+'>'+beamAt(events,position,level)+'</beam>';
 }
 let marks=ties('tied')+slurXML(n,channels);
 if(printCount===true&&n.beam==='none')marks+='<other-notation type="single" print-object="no">kanade/beam-break</other-notation>';
 if(n.ratio)marks+=tupletXML(n);
 if(n.tri&&n.tri!==2)marks+='<tuplet type="'+(n.tri===1?'start':'stop')+'"/>';
 const side=n.artSide?' placement="'+n.artSide+'"':'';
 for(const art of marksOf(n)){
 if(art==='fermata'){const type=n.artSide?' type="'+(n.artSide==='below'?'inverted':'upright')+'"'+side:'';marks+=n.fermataShape?'<fermata'+type+'>'+n.fermataShape+'</fermata>':'<fermata'+type+'/>'}
 else if(orn[art])marks+='<ornaments><'+orn[art]+'/></ornaments>';
 else marks+='<articulations><'+art+side+'/></articulations>';
 }
 if(n.tremolo&&!n.r)marks+='<ornaments><tremolo type="'+(n.pair||'single')+'">'+n.tremolo+'</tremolo></ornaments>';
 if(n.roll)marks+='<ornaments><tremolo type="unmeasured">0</tremolo></ornaments>';
 const startNumber=position===events.length-1?4+Number(voice):undefined;
 const stopNumber=position===0?4+Number(voice):undefined;
 if(prev?.glide)marks+='<glissando type="stop" number="'+(stopNumber??1)+'"/>';
 if(n.glide)marks+='<glissando type="start" number="'+(startNumber??1)+'" line-type="solid"/>';
 if(n.arpeggio)marks+='<arpeggiate/>';
 if(n.tech&&!n.overtone)marks+='<technical>'+(n.tech==='left-pizzicato'?'<other-technical>left-pizzicato</other-technical>':'<'+n.tech+'/>')+'</technical>';
 marks+=fretXML(n);
 if(n.finger||n.bow)marks+='<technical>'+(n.bow?'<'+n.bow+'/>':'')+(n.finger?'<fingering>'+n.finger+'</fingering>':'')+'</technical>';
 if(n.short&&!marksOf(n).includes('staccatissimo'))marks+='<articulations><staccatissimo/></articulations>';
 if(n.trillPhase)marks+=trillXML(n);
 else if(n.ornament==='trill'&&!marksOf(n).includes('trill'))marks+='<ornaments><trill-mark/></ornaments>';
 if(n.ornament==='picking'&&!n.tremolo)marks+='<ornaments><tremolo type="single">3</tremolo></ornaments>';
 marks+=annotations(n);
 marks+=techniqueXML(n,prev,startNumber,stopNumber);
 s+=(marks?'<notations>'+marks+'</notations>':'')+(n.lyric?'<lyric><text>'+esc(n.lyric)+'</text></lyric>':'')+'</note>';prev=n;
 for(const t of n.chord??[]){
   const stop=previousChord.some(p=>p.tie&&matchesTone(p,t));
   const link=tag=>(stop?'<'+tag+' type="stop"/>':'')+(t.tie?'<'+tag+' type="start"/>':'');
   s+='<note'+(t.id?' id="'+esc(t.id)+'"':'')+'>'+(t.cue||n.cue&&!oldCue?'<cue/>':'')+'<chord/>'+(t.drum!=null?unpitched(t):pitch(t.p+shift,t.a))+'<duration>'+duration(n,divs)+'</duration>'+(t.cue||n.cue&&!oldCue?'':link('tie'))+drums.reference(t)+part+type+sign(t,stop);
   if(n.ratio)s+='<time-modification><actual-notes>'+n.ratio[0]+'</actual-notes><normal-notes>'+n.ratio[1]+'</normal-notes></time-modification>';
   if(n.tri)s+='<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>';
   const fretting=fretXML(t);
   const spread=allArpeggios&&n.arpeggio?'<arpeggiate/>':'';
   if(stop||t.tie||t.slur||fretting||spread)s+='<notations>'+link('tied')+slurXML(t,channels)+fretting+spread+'</notations>';
   s+='</note>';
 }
 if(n.curve&&(!n.curvePhase||n.curvePhase==='stop')||n.staffLine||n.systemLine||n.line)s+=dir('<bracket type="stop" line-end="'+(n.line==='arrow'?'arrow':n.line?'none':'down')+'"/>');
 if(n.afterGrace||n.graces)s+=graceNote(true);
 if(n.pedal)s+=dir('<pedal type="stop" line="'+(n.pedal==='line'?'yes':'no')+'"/>');
 if(n.octave)s+=octaveDirection(true);
 if(n.wedge&&(!n.wedgePhase||n.wedgePhase==='stop'))s+=dir('<wedge type="stop"/>');
 }
 s+=styles.get(events.length)??'';
 }
 prev=bar.at(-1);
 if(measure?.endClef)s+=inlineXML({clef:measure.endClef});
 for(const dynamic of measure?.endDynamics??[])s+=dir('<dynamics><'+dynamic+'/></dynamics>');
 if(measure?.repeatEnd||measure?.endingStop!=null||measure?.barline){
   const endType=measure.endingType??(measure.repeatEnd?'stop':'discontinue');
   s+='<barline location="right">'+(measure.barline?'<bar-style>'+measure.barline+'</bar-style>':'')+(measure.endingStop!=null?'<ending number="'+measure.endingStop+'" type="'+endType+'"/>':'')+(measure.repeatEnd?'<repeat direction="backward" times="'+measure.repeatEnd+'"'+(measure.repeatAfterJump==null?'':' after-jump="'+(measure.repeatAfterJump?'yes':'no')+'"')+'/>':'')+'</barline>';
 }
 s+='</measure>';
 });
 return s+'</part></score-partwise>';
}
function tupletXML(n){
 const rows=levels(n);
 let out='',widths='';
 for(const [i,[a,b,start]] of rows.entries()){
   if(!start)continue;
   const [bracket,show,side,width]=n.tupletStyles?.[i]??defaultStyle;
   out+='<tuplet type="start" number="'+(i+1)+'"'+(bracket==='auto'?'':' bracket="'+bracket+'"')+
     ' show-number="'+show+'"'+(side==='auto'?'':' placement="'+side+'"')+'>'+
     '<tuplet-actual><tuplet-number>'+a+'</tuplet-number></tuplet-actual>'+
     '<tuplet-normal><tuplet-number>'+b+'</tuplet-number></tuplet-normal></tuplet>';
   // MusicXML has no per-tuplet line width. Carry only that override as
   // private metadata. The musical ratio and styling above are standard.
   if(width!==1)widths+='<other-notation type="single" print-object="no">kanade/tuplet-width '+(i+1)+' '+width+'</other-notation>';
 }
 for(let i=rows.length-1;i>=0;i--)if(rows[i][3])out+='<tuplet type="stop"'+(i?' number="'+(i+1)+'"':'')+'/>';
 return out+widths;
}
function readTuplets(x,n,stack,beginnings,stops,ratio,bar){
 const at=stack.length,styles=[];
 if(!ratio||at+beginnings.length>maxDepth||stops.length>at+beginnings.length)
   throw Error('連符の比率と両端を確認してください');
 for(const t of beginnings){
   const id=t.getAttribute('number')??'1';
   if(stack.some(s=>s.id===id))throw Error('連符の番号が重複しています');
   const a=t.querySelector('tuplet-actual > tuplet-number')?.textContent;
   const b=t.querySelector('tuplet-normal > tuplet-number')?.textContent;
   const parent=stack.at(-1)?.product??[1,1];
   const pair=[a==null?ratio[0]/parent[0]/(n.pair?2:1):+a,b==null?ratio[1]/parent[1]:+b];
   const product=pair.map((r,i)=>r*parent[i]);
   const i=stack.length;
   styles[i]=[t.getAttribute('bracket')??'auto',t.getAttribute('show-number')??'actual',t.getAttribute('placement')??'auto',1];
   stack.push({id,pair,product,offset:bar.length,legacy:!i&&a==null&&b==null&&
     !['placement','bracket','show-number'].some(k=>t.hasAttribute(k))&&pair[0]===3&&pair[1]===2});
 }
 for(const tag of noteAnnotations(x)){
   const prefix='kanade/tuplet-width ';
   if(!tag.textContent.startsWith(prefix))continue;
   const [index,width]=tag.textContent.slice(prefix.length).split(' ').map(Number);
   if(!styles[index-1])throw Error('連符の線幅と位置を確認してください');
   styles[index-1][3]=width;
 }
 const stopAt=stack.length-stops.length;
 const ending=new Set(stops.map(t=>t.getAttribute('number')??'1'));
 if(stack.slice(stopAt).some(s=>!ending.has(s.id)))throw Error('連符の端点が交差しています');
 const rows=stack.map(({pair},i)=>[...pair,i>=at,i>=stopAt]);
 Object.assign(n,withLevels(n,rows,styles));
 if(n.ratio[0]*ratio[1]!==n.ratio[1]*ratio[0])throw Error('連符の実長と記入比が一致しません');
 // Read the three simple notes written by earlier clients in their original
 // form. Unequal groups must be kept as explicit opening/closing markers.
 if(stopAt===0&&stack.length===1&&stack[0].legacy&&bar.length-stack[0].offset===2){
   const trio=[...bar.slice(-2),n];
   if(trio.every(e=>e.d===n.d&&!e.innerRatio&&!e.pair)&&types[n.d*2]){
     trio.forEach((e,i)=>{
       delete e.ratio;delete e.groupStart;delete e.groupStop;delete e.tupletStyles;e.tri=i+1;
     });
   }
 }
 stack.length=stopAt;
}
export function parse(text,{roles}={}){
 if(/<!ENTITY|<!\[|\0/i.test(text))throw Error('特殊な XML は扱えません');
 const doc=new DOMParser().parseFromString(text,'application/xml');
 const v=(e,k)=>e.querySelector(k)?.textContent.trim(),bad=doc.querySelector('parsererror,chord,backup,forward');
 if(bad||doc.documentElement.tagName!=='score-partwise'||doc.querySelectorAll('part').length!==1)throw Error('未対応の記号または形式です '+(bad?.tagName||''));
 const hairpins=readHairpins(),trills=readTrills(),octaves=readOctaves();
 let div=0,meter='',timeSymbol,free=false,grace=[],clef,cLine,clefShift,staffKind,atonal,pedal;
 const drums=drumIndex(doc.querySelector('part-list > score-part'));
 let fifths=0,chromatic=0,diatonic,tuning,staffLines;
 const attributes=[];
 const meters=[],clefs=[],numbers=[],measureIds=[],ids=new Set(['P1']);
 const readId=el=>{
 const id=el.getAttribute('id');
 if(!id||!/^[a-zA-Z_][a-zA-Z0-9_-]{0,127}$/.test(id)||ids.has(id))return;
 ids.add(id);return id
 };
 const measures=doc.querySelectorAll('part > measure');
 if(!roles&&doc.querySelector('staff-type'))roles=staffRoles(roleChanges([doc.querySelector('part')]),1,measures.length);
 let graceCue;
 if(measures.length>512)throw Error('編集できるのは 512 小節までです。原文だけ退避できます。');
 // Only accept a grouping over actual, complete silent measures. Never
 // synthesize time or shift the indices of recognition boxes and manual edits.
 let remaining=0;
 const groups=doc.querySelectorAll('multiple-rest');
 let seen=0;
 let pendingSlide,preceding;
 const bars=Array.from(measures,(m,i)=>{
 const repeat=readRepeat(m);
 const marks=m.querySelectorAll(':scope > attributes > measure-style > multiple-rest');
 if(marks.length){
   const count=marks[0].textContent.trim();
   if(remaining||marks.length!==1||!/^[1-9]\d{0,2}$/.test(count)||+count>measures.length-i)
     throw Error('長休符の小節数を原譜と照合してください。');
   remaining=Number(count);seen++;
 }
 numbers.push(m.getAttribute('number')??String(numbers.length+1));measureIds.push(readId(m));
 const b=[],dynamic=[],tuplets=[];let pendingInline,later,harmony,figures,motif,beatPattern,triplet=0,words,tempo,metric,unit,dottedBeat;
 let fanDepth=0;
 for(const x of m.children){
 if(v(x,'divisions'))div=+v(x,'divisions');
 if(b.length&&x.tagName==='attributes'&&x.querySelector('clef,key,time')){
   pendingInline=readInline(x,pendingInline);
   later=changedStaff(later??{clef,cLine,clefShift,fifths,meter,timeSymbol,atonal},pendingInline);
   continue;
 }
 if(x.tagName==='attributes'&&x.querySelector('time')){
   const signature=x.querySelector('time');
   timeSymbol=signature.getAttribute('symbol')||undefined;
   if(timeSymbol==='normal')timeSymbol=undefined;
   free=!!signature.querySelector('senza-misura');
   if(free){
     if(b.length||signature.children.length!==1||signature.textContent.trim())
       throw Error('無拍子の範囲と注記を原文で確認してください');
     const parts=/^kanade-free-\d+-([\dp]+)-(\d+)$/.exec(signature.id);
     meter=parts?parts[1].replaceAll('p','+')+'/'+parts[2]:meter||'4/4';
   }
 }
 if(v(x,'beats'))meter=v(x,'beats')+'/'+v(x,'beat-type');
 if(x.tagName==='attributes'){
   if(b.length&&[...x.children].some(el=>el.tagName!=='divisions'&&!(el.tagName==='measure-style'&&el.querySelector('beat-repeat'))))
     throw Error('小節途中の属性変更は原文で確認してください');
   if(x.querySelector('beat-repeat[type="start"]'))beatPattern=1;
   const details=x.querySelector('staff-details');
   if(details&&(details.querySelector('staff-tuning')||details.querySelector('staff-lines')))tuning=fromDetails(details);
   if(details?.querySelector('staff-lines'))staffLines=Number(v(details,'staff-lines'));
   if(x.querySelector('key')){fifths=Number(v(x,'fifths'));atonal=v(x,'key mode')==='none'}
   if(x.querySelector('transpose')){
     const octave=Number(v(x,'transpose octave-change')||0);
     chromatic=Number(v(x,'chromatic'))+12*octave;
     diatonic=v(x,'diatonic')==null?undefined:Number(v(x,'diatonic'))+7*octave;
   }
 }
 if(v(x,'clef sign')){
 const sign=v(x,'clef sign');clef=sign==='F';
 const line=+v(x,'clef line');
 cLine=sign==='C'?line:undefined;
 clefShift=Number(v(x,'clef-octave-change')||0);
 staffKind=['percussion','TAB'].includes(sign)?sign:null;
 if(b.length||(!staffKind&&(!['G','F','C'].includes(sign)||!(sign==='C'?[3,4].includes(line):line===(clef?4:2))))||![-2,-1,0,1,2].includes(clefShift))
   throw Error('小節頭のト音・ヘ音・アルト・テノール記号に対応しています');
 }
 if(x.tagName==='harmony'){
   if(harmony)throw Error('同時に複数のコードが指定されています');
   harmony=readChord(x);
 }
 if(x.tagName==='figured-bass'){
   if(figures)throw Error('同時に複数の数字付き低音が指定されています');
   figures=readBass(x);
 }
 if(x.tagName==='direction'){
   if(x.querySelector('other-play[type="kanade-direction"]')){
     if(x.querySelector('octave-shift'))throw Error('オクターブ線と他の指示が重複しています');
     continue;
   }
   for(const line of x.querySelectorAll('octave-shift,pedal')){
     const type=line.getAttribute('type'),stop=type==='stop';
     if(line.tagName==='pedal'){
       if(!['start','stop','change','continue'].includes(type))throw Error('ペダルの種類を確認してください');
       pedal=stop?null:line.getAttribute('line')==='yes'?'line':'sign';
     }else{
       if(grace.length)throw Error('前打音と主音の間のオクターブ移動を確認してください');
       octaves.mark(line,x);
     }
   }
   const text=v(x,'direction-type > words');
   if(x.querySelector('other-play[type="kanade-literal"]'))words=text;
   else if(x.querySelector('other-play[type="kanade-beat"]')){
     const count=v(x,'other-play[type="kanade-beat"]');
     if(!/^[12]$/.test(count)||text!=='𝄎 '+count+'拍反復'||beatPattern)throw Error('拍反復の表記を確認してください');
     beatPattern=Number(count);
   }
   else if(repeat.printed.has(x)){/* printed counterpart of the repeat */}
   else if(x.querySelector('other-play[type="kanade-figure"]')){
     const count=v(x,'other-play[type="kanade-figure"]');
     if(!/^[1-9][0-9]{0,2}$/.test(count)||text!=='𝄎 音型反復 '+count)throw Error('音型反復の音数を確認してください');
     if(motif)throw Error('音型反復の重複を確認してください');
     motif=Number(count);
   }
   else if(text==='𝄎 2拍反復')beatPattern=2;
   else if(text&&!/^(D\.[SC]\.|Fine|To Coda|Coda|Segno|\uE047|\uE048)/.test(text))words=text;
   const units=[...x.querySelectorAll('metronome > beat-unit')];
   if(units.length>1){
     const code=units.map(node=>{
       const dot=node.nextElementSibling?.tagName==='beat-unit-dot';
       if(dot&&node.nextElementSibling.nextElementSibling?.tagName==='beat-unit-dot')return '?';
       const u=node.textContent.trim();
       return dot?(u==='quarter'?'d':'?'):({quarter:'q',half:'h',eighth:'e'})[u]??'?';
     }).join('');
     if(!Object.hasOwn(metricRatios,code)||metric||tempo)throw Error('拍の置き換えを確認してください');
     metric=code;
   }
   const rate=x.querySelector('sound[tempo]')?.getAttribute('tempo');
   const written=v(x,'metronome > beat-unit'),dot=!!x.querySelector('metronome > beat-unit-dot');
   const calculated=Object.hasOwn(beatUnits,written)?beatUnits[written]*(dot?1.5:1)*Number(v(x,'per-minute')):NaN;
   const speed=rate?+rate:calculated;
   if(units.length<=1&&Number.isInteger(speed)&&speed>=20&&speed<=360){
     tempo=speed;unit=speed===calculated&&(dot||written!=='quarter')?written:null;dottedBeat=dot;
   }
 for(const mark of x.querySelectorAll('dynamics > *'))dynamic.push(mark.tagName);
 hairpins.direction(x);
 }
 if(x.tagName!=='note')continue;
 const r=!!x.querySelector(':scope > rest'),step=v(x,':scope > pitch > step');
 const deg=step?.length===1?'CDEFGAB'.indexOf(step):-1;
 const drum=readDrum(x,drums);
 if(clef===undefined||(!r&&deg<0&&!drum))throw Error('音部記号・音高を確認してください');
 const p=drum?.p??(r?(clef?21:33):7*(Number(v(x,':scope > pitch > octave'))-octaves.shift)+deg);
 const alter=Number(v(x,':scope > pitch > alter')||0);
 const hasFan=x.querySelector(':scope > beam[fan]:not([fan="none"])');
 if(hasFan&&x.querySelector('grace'))throw Error('装飾音の加速・減速連桁は原文で確認してください');
 if(x.querySelector('grace')){
   if(x.querySelector('slur'))throw Error('装飾音のスラーは原文で確認してください');
   if(x.querySelector('glissando,slide'))throw Error('装飾音の滑奏線は原文で確認してください');
   if(x.querySelector('wavy-line'))throw Error('装飾音上のトリル延長線を原文で確認してください');
   const g=x.querySelector('grace'),after=g.hasAttribute('steal-time-previous');
   if(r||drum||grace.length>=8)throw Error('装飾音の位置を確認してください');
   const item={p,a:alter,type:v(x,'type')||'eighth',long:g.getAttribute('slash')!=='yes',after};
   const cue=roles?.[i]==='cue'||!!x.querySelector(':scope > cue');
   if(after){
     const n=b.at(-1);
     if(!n||n.r||grace.length||(n.octave??0)!==octaves.shift)throw Error('後打音の対応を確認してください');
     if(!!n.cue!==cue)throw Error('後打音と主音のキューを原文で確認してください');
     putGraces(n,[...graceNotes(n),item]);
   }else{
     if(grace.length&&graceCue!==cue)throw Error('前打音に通常音とキューが混在しています');
     grace.push(item);graceCue=cue;
   }
   continue;
 }
 let d=2*Number(v(x,'duration'))/div;
 const tri=x.querySelector('time-modification');
 const pair=x.querySelector('tremolo[type="start"],tremolo[type="stop"]');
 const ratio=tri?[+v(tri,'actual-notes'),+v(tri,'normal-notes')]:null;
 const beginnings=[...x.querySelectorAll('tuplet[type="start"]')],stops=[...x.querySelectorAll('tuplet[type="stop"]')];
 if(tri){
   const value=base[units.indexOf(v(x,'type'))]*(2-2**(-x.querySelectorAll('dot').length));
   if(Number.isFinite(value)&&value*ratio[1]*div!==2*Number(v(x,'duration'))*ratio[0])throw Error('連符の記譜音価と実長が一致しません');
   d=Number.isFinite(value)?value:d*ratio[0]/ratio[1];
 }
 const n=tone(p,d,r);n.id=readId(x);
 if(drum)n.drum=drum.drum;
 if(harmony){n.harmony=harmony;harmony=null}
 if(figures){n.figures=figures;figures=null}
 readAnnotations(x,n);
 trills.append(x,n);
 octaves.append(n);
 if(!r&&pedal)n.pedal=pedal;
 pendingSlide=readSlideEnds(x,pendingSlide);
 if(x.querySelector('glissando[type="start"]'))n.glide=true;
 if(motif){n.motif=motif;motif=null}
 if(beatPattern){n.beatPattern=beatPattern;beatPattern=null}
 if(words){n.words=words;words=null}
 if(metric){if(tempo)throw Error('速度と拍の置き換えが重複しています');n.metric=metric;metric=null}
 if(tempo){n.tempo=tempo;tempo=null;if(unit){n.unit=unit;n.dottedBeat=dottedBeat}unit=null}
 const shape=v(x,'fermata');if(['angled','square'].includes(shape))n.fermataShape=shape;
 const tech=x.querySelector('technical > :is(open-string,stopped,harmonic,snap-pizzicato)');
 if(tech)n.tech=tech.tagName;
 readTechniques(x,n,b.at(-1)??(preceding?.delivery==='slide'?preceding:undefined));
 if(v(x,'technical > other-technical')==='left-pizzicato')n.tech='left-pizzicato';
 if(x.querySelector(':scope > cue')||!n.r&&roles?.[i]==='cue')n.cue=true;
 if(grace.length&&graceCue!==!!n.cue)throw Error('前打音と主音のキューを原文で確認してください');
 if(v(x,'lyric > text'))n.lyric=v(x,'lyric > text');
 if(v(x,'technical > string'))n.string=+v(x,'technical > string');
 if(v(x,'technical > fret'))n.fret=+v(x,'technical > fret');
 const beam=v(x,'beam:not([number]),beam[number="1"]');
 if(['begin','continue','end'].includes(beam))n.beam=beam;
 if(hasFan||fanDepth){
   const beams=[...x.querySelectorAll(':scope > beam')];
   const fan=hasFan?.getAttribute('fan');
   const number=b=>b.getAttribute('number')??'1';
   const primary=beams.find(b=>number(b)==='1');
   if(fanDepth?(hasFan||!['continue','end'].includes(beam)||beams.length!==fanDepth):
      (!['rit','accel'].includes(fan)||primary?.getAttribute('fan')!==fan||beam!=='begin'))
     throw Error('連桁の加速・減速は第1連桁の先頭に指定してください');
   if(beams.length>beamLevels(n)||
      new Set(beams.map(number)).size!==beams.length||
      beams.some(b=>!/^\d$/.test(number(b))||+number(b)<1||+number(b)>beams.length||
        b.textContent.trim()!==beam||hasFan&&b.hasAttribute('fan')&&b.getAttribute('fan')!==fan))
     throw Error('加速・減速連桁の範囲と向きを各段でそろえてください');
   if(hasFan)n.fan=fan;
   fanDepth=beam==='end'?0:beams.length;
 }
 if(noteAnnotations(x).some(tag=>tag.textContent==='kanade/beam-break')){
   if(beam)throw Error('連桁の結合と分割が競合しています');
   n.beam='none';
 }
 if(x.querySelector('notehead[parentheses="yes"]'))n.parenthesized=true;
 if(x.querySelector('notations > arpeggiate'))n.arpeggio=true;
 if(!r&&['up','down'].includes(v(x,'stem')))n.stem=v(x,'stem');
 if(v(x,'notehead'))n.head=v(x,'notehead')==='x'?'cross':v(x,'notehead');
 if(x.querySelector('accidental[parentheses="yes"]'))n.courtesy=true;
 const tremolo=x.querySelector('tremolo[type="single"],tremolo:not([type])');
 const roll=x.querySelector('tremolo[type="unmeasured"]');
 if(roll){
   if(roll.textContent.trim()!=='0')throw Error('非計量トレモロの記号数を確認してください');
   n.roll=true;
 }
 if(tremolo&&n.ornament!=='picking')n.tremolo=Number(tremolo.textContent);
 if(pair){n.pair=pair.getAttribute('type');n.tremolo=Number(pair.textContent)}
 if(tuplets.length||beginnings.length||stops.length)readTuplets(x,n,tuplets,beginnings,stops,ratio,b);
 else if(!pair&&ratio?.[0]===3&&ratio[1]===2){n.tri=++triplet;if(triplet===3)triplet=0}
 else if(ratio)n.ratio=ratio;
 n.a=alter;n.dyn=dynamic.pop()||'';hairpins.append(n);
 if(dynamic.length)n.extraDynamics=dynamic.splice(0);
 if(grace.length){putGraces(n,grace);grace=[]}
 const marks=[...x.querySelectorAll('fermata,trill-mark,turn,mordent,inverted-turn,inverted-mordent,articulations > *')].map(e=>e.tagName==='trill-mark'?'trill':e.tagName);
 const placed=[...x.querySelectorAll('articulations > *,fermata')].map(e=>e.getAttribute('placement')).find(p=>p==='above'||p==='below');
 if(placed)n.artSide=placed;
 if(n.short&&marks.includes('staccatissimo'))marks.splice(marks.indexOf('staccatissimo'),1);
 if(n.ornament==='trill'&&marks.includes('trill'))marks.splice(marks.indexOf('trill'),1);
 n.art=marks.shift()||'';
 if(marks.length)n.extraArts=marks;
 n.bow=x.querySelector('up-bow,down-bow')?.tagName||'';
 n.tie=!!x.querySelector('tie[type="start"],tied[type="start"]');
 const lastTone=b.at(-1)??preceding;
 if(lastTone?.tie&&!!n.cue!==!!lastTone.cue)throw Error('キューと通常音のタイを原文で確認してください');
 n.slur='';readSlurs(x,n);
 if(pendingInline){n.inline=pendingInline;pendingInline=undefined}
 n.finger=v(x,'fingering')||'';b.push(n);
 }
 if(tuplets.length)throw Error('連符の終点を確認してください');
 if(motif||beatPattern)throw Error('音型・拍反復の開始位置を確認してください');
 const [beats,den]=total(b),size=beats*12/den;
 if(remaining){
   if(!b.length||!b.every(n=>n.r)||size!==meterLength(meter)*6||m.querySelector('grace'))
     throw Error('長休符と実際の休みが一致しません。原譜の小節数を確認してください。');
   remaining--;
 }
 const partial=!free&&(!i||i===measures.length-1||m.getAttribute('implicit')==='yes')&&size<meterLength(meter)*6;
 const endings={};
 for(const ending of m.querySelectorAll('barline > ending')){
   const key=ending.getAttribute('type')==='start'?'endingStart':'endingStop';
   if(endings[key]!=null)throw Error('重なる番括弧は MuseScore で確認してください');
   endings[key]=(ending.getAttribute('number')||'').replace(/\s/g,'');
   if(key==='endingStop')endings.endingType=ending.getAttribute('type');
 }
 const br=m.querySelector(':scope > print');
 const formatTag=[...m.querySelectorAll('other-direction')].find(el=>el.textContent.startsWith('kanade/format '));
 const format=formatTag&&JSON.parse(formatTag.textContent.slice(14));
 attributes.push({...(timeSymbol?{timeSymbol}:{}),...(free?{free:true}:{}),...(format?{format}:{}),...(staffKind?{staffKind}:{}),...(atonal?{atonal:true}:{}),...(cLine?{cLine}:{}),...(clefShift?{clefShift}:{}),...readPattern(m,attributes.at(-1)?.pattern),...(marks.length&&+marks[0].textContent>1?{restSpan:+marks[0].textContent}:{}),
   ...(br?.getAttribute('new-page')==='yes'?{breakBefore:'page'}:br?.getAttribute('new-system')==='yes'?{breakBefore:'system'}:{}),
   ...(staffKind==='percussion'&&staffLines===1?{staffLines}:{}),
   ...(tuning?{tuning:[...tuning]}:{}),fifths,chromatic,pickup:partial?size:null,rehearsal:v(m,'rehearsal')||'',
   ...(partial?{implicit:m.getAttribute('implicit')==='yes'}:{}),
   ...(m.querySelector('barline[location="right"] > bar-style')?{barline:v(m,'barline[location="right"] > bar-style')}:{}),
   ...readSigns(m,repeat.printed),...endings,...(diatonic==null?{}:{diatonic}),...(dynamic.length?{endDynamics:dynamic}:{}),
   ...repeat.attrs});
 if(grace.length)throw Error('小節末の装飾音に主音がありません');
 if(harmony||figures)throw Error('和声記号の対象音がありません');
 if(pendingInline){
   if(i+1===measures.length||!pendingInline.clef||Object.keys(pendingInline).length!==1)
     throw Error('属性変更の対象音がありません');
   attributes.at(-1).endClef=pendingInline.clef;
 }
 meters.push(meter);clefs.push(clef);
 if(later)({clef,cLine,clefShift,fifths,meter,timeSymbol,atonal}=later);
 preceding=b.at(-1);
 return b;
 });
 hairpins.finish();
 trills.finish();
 octaves.finish();
 if(seen!==groups.length)throw Error('長休符の位置を確認してください。');
 if(pendingSlide)throw Error('グリッサンド・スライドの終点を確認してください');
 if(grace.length||!check(bars,meters,attributes))throw Error('未対応の音価・記号または小節長です');
 return {bars,bass:clefs[0],clefs,meters,numbers,measureIds,attributes,title:v(doc,'movement-title'),part:v(doc,'part-name')};
}
