// The written page as MusicXML 4.0, for other notation programs. The sound is
// untouched: a transposed part says how far it is from what sounds.
import {instruments} from './library.mjs';
import {Q,keyAt,layersOf,meterAt} from './notation.mjs';
import {strokeKey} from './piece.mjs';
import {beamGroups,clefsOf,crossed,dynamicMarks,inKey,isPercussion,keyFor,pageNote,playingWords,readingOf,rehearsal,shiftOf,slursOf,stavesOf,strokeLine,tempoMarks,values} from './notate.mjs';
const esc=s=>String(s).replace(/[&<>"]/g,c=>'&#'+c.charCodeAt(0)+';').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,''),order='CDEFGAB';
const types={.5:'breve',1:'whole',2:'half',4:'quarter',8:'eighth',16:'16th',32:'32nd',64:'64th',128:'128th',256:'256th',512:'512th',1024:'1024th'},clefXml={g:['G',2],f:['F',4],c:['C',3],t:['C',4],perc:['percussion']},signs={'-2':'flat-flat','-1':'flat',0:'natural',1:'sharp',2:'double-sharp'},depth={8:1,16:2,32:3,64:4,128:5,256:6,512:7,1024:8};
const gcd=(a,b)=>b?gcd(b,a%b):a;
export function musicxml(piece,{parts,pitch='written',marks='letters',slurs='auto'}={}){
 const list=piece.parts.filter(p=>!parts?.length||parts.includes(p.id));if(!list.length)throw Error('書き出すパートがありません');
 const mode=pitch==='concert'?'concert':'written',letters=new Map(rehearsal(piece,marks).map(m=>[m.bar,m.text])),tempos=tempoMarks(piece),body=[];
 // One count per quarter that writes every length as a whole number.
 const laid=list.map(part=>({part,staves:stavesOf(part,mode).map(s=>{const lanes=layersOf({id:part.id,notes:s.notes});if(!lanes.length)lanes.push([]);return {...s,lanes,clefs:clefsOf(piece,s),bars:Array.from({length:piece.bars+1},(_,b)=>b?lanes.map((l,k)=>!k||l.some(n=>n.at<piece.starts[b+1]&&n.at+n.dur>piece.starts[b])?values(piece,l,b):null):null)}})}));
 let g=Q;for(const {staves} of laid)for(const s of staves)for(const b of s.bars)for(const v of b??[])for(const e of v??[])g=gcd(g,e.ticks);for(const m of piece.meters)g=gcd(g,m.ticks);const D=t=>t/g;
 laid.forEach(({part,staves},index)=>{
   const perc=isPercussion(part),shift=shiftOf(part,mode),out=[],dyn=dynamicMarks(piece,part),words=playingWords(part),two=staves.length>1,strokes=perc?[...new Set(part.notes.map(n=>n.stroke))]:[],inst=s=>'P'+(index+1)+'-I'+(strokes.indexOf(s)+1);
   const joins=staves.map(s=>s.lanes.map(l=>slursOf(piece,l,slurs)));
   for(let b=1;b<=piece.bars;b++){
     const a=piece.starts[b],z=piece.starts[b+1],key=perc?0:keyFor(piece,b,shift.semi),meter=meterAt(piece,b),attrs=[];
     if(b===1)attrs.push('<divisions>'+D(Q)+'</divisions>');
     if(b===1||!perc&&key!==keyFor(piece,b-1,shift.semi))attrs.push('<key><fifths>'+key+'</fifths>'+(perc?'':'<mode>'+(keyAt(piece,b).minor?'minor':'major')+'</mode>')+'</key>');
     if(b===1||meter.bar===b){const [n,d]=meter.meter.split('/');attrs.push('<time><beats>'+n+'</beats><beat-type>'+d+'</beat-type></time>')}
     if(b===1&&two)attrs.push('<staves>2</staves>');
     staves.forEach((s,i)=>{if(b===1||s.clefs[b]!==s.clefs[b-1]){const [sign,line]=clefXml[s.clefs[b]];attrs.push('<clef'+(two?' number="'+(i+1)+'"':'')+'><sign>'+sign+'</sign>'+(line?'<line>'+line+'</line>':'')+'</clef>')}});
     if(b===1&&(shift.semi||shift.steps)){const semi=-shift.semi,oct=Math.trunc(semi/12);attrs.push('<transpose><diatonic>'+(-shift.steps-oct*7)+'</diatonic><chromatic>'+(semi-oct*12)+'</chromatic>'+(oct?'<octave-change>'+oct+'</octave-change>':'')+'</transpose>')}
     out.push('<measure number="'+b+'">');if(attrs.length)out.push('<attributes>'+attrs.join('')+'</attributes>');
     // Signs of this bar with their moment. They go in front of the note they belong to.
     // A hairpin stops behind the last note it covers.
     const waiting=[],direct=(at,kind,extra='',place='above')=>waiting.push({at,stop:kind.includes('"stop"'),xml:o=>'<direction placement="'+place+'"><direction-type>'+kind+'</direction-type>'+(o?'<offset>'+D(o)+'</offset>':'')+(two?'<staff>1</staff>':'')+extra+'</direction>'});
     if(!index){
       if(letters.has(b))direct(a,'<rehearsal>'+esc(letters.get(b))+'</rehearsal>');
       for(const t of tempos.filter(t=>t.bar===b)){
         if(t.way){direct(a,'<words font-style="italic">'+t.way+'</words>');continue}
         if(t.text)direct(a,'<words font-weight="bold">'+esc(t.text)+'</words>');
         if(t.bpm!=null){const [n,d]=meter.meter.split('/').map(Number),dot=d===8&&n%3===0,half=d===2;direct(a,'<metronome><beat-unit>'+(half?'half':'quarter')+'</beat-unit>'+(dot?'<beat-unit-dot/>':'')+'<per-minute>'+Math.round((dot?t.bpm*2/3:half?t.bpm/2:t.bpm)*100)/100+'</per-minute></metronome>','<sound tempo="'+t.bpm+'"/>')}
       }
     }
     for(const w of words)if(w.at>=a&&w.at<z)direct(w.at,'<words font-style="italic">'+esc(w.text)+'</words>');
     for(const m of dyn){if(m.sign){if(m.at>=a&&m.at<z)direct(m.at,'<dynamics><'+m.sign+'/></dynamics>','','below');continue}
       if(m.to>a&&m.to<=z)direct(m.to,'<wedge type="stop"/>','','below');if(m.at>=a&&m.at<z)direct(m.at,'<wedge type="'+(m.way>0?'crescendo':'diminuendo')+'"/>','','below')}
     waiting.sort((x,y)=>x.at-y.at);const release=(t,now,stop)=>{for(const w of waiting.filter(w=>w.stop===stop&&(stop?w.at<=t:w.at<t))){waiting.splice(waiting.indexOf(w),1);out.push(w.xml(w.at-now))}};
     staves.forEach((s,i)=>{
       const lanes=s.bars[b],state=new Map(),shown=new Map();
       if(!perc)for(const e of lanes.flatMap(v=>v??[]).filter(e=>!e.rest).sort((x,y)=>x.at-y.at))for(const n of e.notes){const p=pageNote(piece,n,shift,key),was=state.get(p.step)??inKey(key,p.letter);if(e.first){if(p.acc!==was)shown.set(n.id+'@'+e.at,p.acc)}if(e.first||e.at>a)state.set(p.step,p.acc)}
       lanes.forEach((v,k)=>{
         if(!v)return;if(i||k)out.push('<backup><duration>'+D(z-a)+'</duration></backup>');
         const beams=new Map();for(const l of beamGroups(piece,v,b))l.forEach((q,o)=>{const d=depth[v[q].value],prev=o?depth[v[l[o-1]].value]:0,next=o<l.length-1?depth[v[l[o+1]].value]:0;beams.set(q,Array.from({length:d},(_,n)=>'<beam number="'+(n+1)+'">'+(prev>n&&next>n?'continue':prev>n?'end':next>n?'begin':o?'backward hook':'forward hook')+'</beam>').join(''))});
         const ups=lanes.filter(Boolean).length>1?k%2?'down':'up':null;
         v.forEach((e,q)=>{
           if(!i&&!k)release(e.at+e.ticks,e.at,false);
           const time=e.tuplet?'<time-modification><actual-notes>'+e.tuplet.n+'</actual-notes><normal-notes>'+e.tuplet.normal+'</normal-notes></time-modification>':'',value='<type>'+types[e.value]+'</type>'+'<dot/>'.repeat(e.dots),voice='<voice>'+(i*4+k+1)+'</voice>',staff=two?'<staff>'+(i+1)+'</staff>':'';
           const bracket=e.tuplet?(v[q-1]?.tuplet!==e.tuplet?'<tuplet type="start"/>':'')+(v[q+1]?.tuplet!==e.tuplet?'<tuplet type="stop"/>':''):'';
           if(e.rest){const hide=!k&&lanes.length>1&&e.whole&&lanes.some((l,m)=>m&&l);out.push('<note'+(hide?' print-object="no"':'')+'><rest'+(e.whole?' measure="yes"':'')+'/><duration>'+D(e.ticks)+'</duration>'+voice+(e.whole?'':value)+time+staff+(bracket?'<notations>'+bracket+'</notations>':'')+'</note>');if(!i&&!k)release(e.at+e.ticks,e.at+e.ticks,true);return}
           const notes=perc?e.notes.filter((n,j)=>e.notes.findIndex(m=>m.stroke===n.stroke)===j):[...e.notes].sort((x,y)=>x.midi-y.midi);
           notes.forEach((n,j)=>{
             const p=pageNote(piece,n,shift,key),from=e.at>n.at,to=e.tied,pitchXml=perc?'<unpitched><display-step>'+order[(strokeLine[n.stroke]??35)%7]+'</display-step><display-octave>'+Math.floor((strokeLine[n.stroke]??35)/7)+'</display-octave></unpitched>':'<pitch><step>'+p.letter+'</step>'+(p.acc?'<alter>'+p.acc+'</alter>':'')+'<octave>'+Math.floor(p.step/7)+'</octave></pitch>';
             const acc=shown.get(n.id+'@'+e.at),marksXml=[];
             if(!j){
               for(const [s0,s1] of joins[i][k]){if(s1===n.at&&e.first)marksXml.push('<slur type="stop" number="'+(k%2+1)+'"/>');if(s0===n.at&&e.first)marksXml.push('<slur type="start" number="'+(k%2+1)+'"/>')}
               if(bracket)marksXml.push(bracket);
               const roll=['trem','roll'].includes(n.art)||['bdroll','swell'].includes(n.stroke);if(roll)marksXml.push('<ornaments><tremolo type="single">3</tremolo></ornaments>');
               if(e.first){const arts=[n.accent===1?'<accent/>':'',n.accent===2?'<strong-accent/>':'',n.short||['spic','stac'].includes(n.art)&&n.dur<=Q?'<staccato/>':'',n.tenuto?'<tenuto/>':''].join('');if(arts)marksXml.push('<articulations>'+arts+'</articulations>')}
             }
             const tied=(from?'<tied type="stop"/>':'')+(to?'<tied type="start"/>':'');
             out.push('<note>'+(j?'<chord/>':'')+pitchXml+'<duration>'+D(e.ticks)+'</duration>'+(from?'<tie type="stop"/>':'')+(to?'<tie type="start"/>':'')+(perc?'<instrument id="'+inst(n.stroke)+'"/>':'')+voice+value+(acc===undefined?'':'<accidental>'+signs[acc]+'</accidental>')+time+(ups?'<stem>'+ups+'</stem>':'')+(crossed(part,n)?'<notehead>x</notehead>':'')+staff+(j?'':beams.get(q)??'')+(tied||marksXml.length?'<notations>'+tied+marksXml.join('')+'</notations>':'')+'</note>');
           });
           if(!i&&!k)release(e.at+e.ticks,e.at+e.ticks,true);
         });
       });
     });
     const next=letters.has(b+1)||b<piece.bars&&!perc&&keyFor(piece,b+1,shift.semi)!==key;
     if(b===piece.bars)out.push('<barline location="right"><bar-style>light-heavy</bar-style></barline>');else if(next)out.push('<barline location="right"><bar-style>light-light</bar-style></barline>');
     out.push('</measure>');
   }
   body.push('<part id="P'+(index+1)+'">\n'+out.join('\n').replace(/\n<(?!measure|\/measure)/g,'<')+'\n</part>');
 });
 const heads=[];let family=null,open=false;
 list.forEach((p,i)=>{
   const f=instruments[p.inst].family,perc=isPercussion(p);if(f!==family){if(open)heads.push('<part-group type="stop" number="1"/>');open=list[i+1]&&instruments[list[i+1].inst].family===f;if(open)heads.push('<part-group type="start" number="1"><group-symbol>bracket</group-symbol><group-barline>yes</group-barline></part-group>');family=f}
   const used=perc?[...new Set(p.notes.map(n=>n.stroke))]:[];
   heads.push('<score-part id="P'+(i+1)+'"><part-name>'+esc(p.name)+'</part-name><part-abbreviation>'+esc(readingOf(p).abbr)+'</part-abbreviation>'+used.map((s,k)=>'<score-instrument id="P'+(i+1)+'-I'+(k+1)+'"><instrument-name>'+esc(s)+'</instrument-name></score-instrument>').join('')+used.map((s,k)=>'<midi-instrument id="P'+(i+1)+'-I'+(k+1)+'"><midi-channel>10</midi-channel><midi-unpitched>'+((strokeKey[s]??38)+1)+'</midi-unpitched></midi-instrument>').join('')+'</score-part>');
 });
 if(open)heads.push('<part-group type="stop" number="1"/>');
 return '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">\n<score-partwise version="4.0">\n<work><work-title>'+esc(piece.title)+'</work-title></work>\n'+(piece.by?'<identification><creator type="composer">'+esc(piece.by)+'</creator><encoding><software>Kanade</software></encoding></identification>\n':'<identification><encoding><software>Kanade</software></encoding></identification>\n')+(mode==='concert'?'<defaults><concert-score/></defaults>\n':'')+'<part-list>'+heads.join('')+'</part-list>\n'+body.join('\n')+'\n</score-partwise>\n';
}
