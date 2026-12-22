import {layout,system} from '/system.mjs';
import {extractPart,partList,indexMusic,project,linkSource,preserve,compareReturn} from '/exchange.mjs';
import {createScore,record,readRecord} from '/document.mjs';
import {routePanel,wireRoute} from '/route-ui.mjs';
import {expandRepeats} from '/model.mjs';
import {recognitionDraft,inspect,adjust,readyScore} from '/recognition-draft.mjs';
import {splitGroup,collapseGroup,total} from '/rhythm.mjs';
import {baseLine,setClef} from '/clefs.mjs';
import {base} from '/rhythm.mjs';
import {restFill} from '/model.mjs';
import {tone} from '/score.mjs';
import {newMeasure} from '/document.mjs';
import {projectVoices} from '/exchange.mjs';
import {beatPattern,pattern,repeatFigure} from '/simile.mjs';
import {xml,parse} from '/score.mjs';

const check=(ok,message)=>{if(!ok)throw Error(message)};
const note=(d,other='')=>'<note><pitch><step>G</step><octave>4</octave></pitch><duration>'+d+'</duration>'+other+'</note>';
const measure=(number,content)=>'<measure number="'+number+'">'+content+'</measure>';
const doc=bars=>'<score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Vn</part-name></score-part></part-list><part id="P1">'+bars+'</part></score-partwise>';
const attrs=(count=4,beat=4)=>'<attributes><divisions>48</divisions><time><beats>'+count+'</beats><beat-type>'+beat+'</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>';
const score=raw=>project(indexMusic(raw));
const create=part=>createScore({...part.music,title:'Synthetic',genre:'Test',concert:'Test'});
const triplet=note(12,'<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>');
async function exercise(){
 {
   const {setHairpin}=await import('/ramps.mjs');
   const c=create(score(doc(measure(1,attrs()+note(96)+note(96))+measure(2,note(192)))));
   setHairpin(c.bars.flat(),'crescendo');
   const raw=xml(c),back=create(score(raw));
   check(raw.match(/<wedge /g).length===2,'T11 one start and stop');
   check(back.bars.flat().map(n=>n.wedgePhase).join()==='start,continue,stop','T11 through bar line');
   check(readRecord(record(c)).bars[1][0].wedgePhase==='stop','T11 saved end');
   for(const i of [0,1])check(system(back,layout(back,[i],1),-1,-1,true).includes('data-hairpin="1"'),'T11 open system edge');
   let refused=false;
   try{score(raw.replace('<wedge type="stop"/>',''))}catch{refused=true}
   check(refused,'T11 missing endpoint');
 }
 for(const words of ['Fine molto','D.C.','To　Coda','D.S. al Coda','𝄎 2拍反復','𝄋','Coda']){
   const c=create(score(doc(measure(1,attrs()+note(192)))));
   c.bars[0][0].words=words;
   const back=create(score(xml(c)));
   check(!back.measures[0].signs&&!back.bars[0][0].beatPattern&&back.bars[0][0].words===words,'Literal '+words);
 }
 for(const v of [1,2,3,4])for(const beat of [false,true]){
   const c=createScore({title:'T08',genre:'',part:'Vn',concert:'',bass:false,bars:[[tone(31,8)]]});
   const m=c.measures[0];
   m.layers=Object.fromEntries([2,3,4].map(k=>[k,newMeasure([tone(31-k,8)],1,'4/4',false).events]));
   const notes=[tone(31,2),tone(31,2,true),tone(30,4)];
   splitGroup(notes,0,3,2);
   const events=newMeasure(notes,1,'4/4',false).events;
   if(v===1)m.events=events;else m.layers[v]=events;
   if(beat)beatPattern(m,3,1,[],null,v);
   else repeatFigure(c.measures,0,2,events.slice(0,3),undefined,v);
   const restored=readRecord(structuredClone(record(c)));
   const raw=xml(restored);
   check(!raw.includes('<beat-repeat'),'voice repeat is not staff-wide');
   const back=create(projectVoices(indexMusic(raw)));
   for(const [k,row] of Object.entries({1:back.bars[0],...back.measures[0].layers})){
     check(+k===v?row.length===7&&row[3][beat?'beatPattern':'motif']===(beat?1:3):
       row.length===1&&!row[0].motif&&!row[0].beatPattern,'T08 independent voice '+k);
   }
   check(Object.keys(back.measures[0].layers).length===3,'T08 restored all voices');
   check(system(back,layout(back,[0],1),0,0).includes(beat?'𝄎 1拍':'音型 3'),'T08 engraving '+v);
 }
 const {openLibrary,io}=await import('/storage.mjs');
 const {journal}=await import('/editions.mjs');
 const db=await openLibrary(),edits=journal(()=>db,()=>{});
 try{
   const local=create(score(doc(measure(1,attrs()+note(192)))));
   local.measures[0].repeatEnd=8;
   const stored=record(local);
   check(stored.schemaVersion===3,'T10 extended repeat storage');
   await io(db,s=>s.add(stored,local.id));
   const opened=readRecord(structuredClone(stored));
   edits.remember(opened);
   await edits.current(opened);
   const stale=async()=>{
     try{await edits.current(opened);return false}catch(error){return error.message.includes('別タブ')}
   };
   for(const other of [{...stored,schemaVersion:4},{...stored,title:'Changed'}]){
     await io(db,s=>s.put(other,local.id));
     check(await stale(),'T10 real concurrent changes remain blocked');
   }
   for(const times of [3,4]){
     local.measures[0].repeatEnd=times;
     const legacy={...record(local),schemaVersion:2};
     const marker='<direction placement="above"><direction-type><words>×'+times+'</words></direction-type></direction>';
     check(legacy.musicxml.includes(marker),'T10 printed count in current writer');
     legacy.musicxml=legacy.musicxml.replace(marker,'');
     const {verifyEdition}=await import('/edition.mjs');
     const ref={song:local.id,version:'v',hash:'0'.repeat(64),kind:'musicxml'};
     const rev={...ref,id:'e-'+crypto.randomUUID(),parents:[],deleted:false,score:legacy};
     check(verifyEdition(ref,rev).score===legacy,'T10 accept immutable 0.4.10 export');
     for(const changed of [{...legacy,schemaVersion:3},{...legacy,musicxml:legacy.musicxml.replace('times="'+times+'"','times="2"')}]){
       let refused=false;
       try{verifyEdition(ref,{...rev,score:changed})}catch{refused=true}
       check(refused,'T10 reject wrong count and omitted v3 print');
     }
     await io(db,s=>s.put(legacy,local.id));
     const old=readRecord(structuredClone(legacy));
     edits.remember(old);await edits.current(old);
     old.title='Changed after reload';
     const m={song:old.id,version:'legacy'};
     await edits.write(m,old);await edits.current(old);
     const saved=await io(db,s=>s.get(old.id));
     check(saved.schemaVersion===3&&saved.measures[0].repeatEnd===times,'T10 v2 repeat migrates on save');
     await io(db,s=>s.put({...saved,title:'Other tab'},old.id));
     let blocked=false;
     try{await edits.write(m,old)}catch(e){blocked=e.message.includes('別タブ')}
     check(blocked&&(await io(db,s=>s.get(old.id))).title==='Other tab','T10 preserve other tab');
     blocked=false;
     try{await edits.write(undefined,old)}catch(e){blocked=e.message.includes('別タブ')}
     check(blocked&&(await io(db,s=>s.get(old.id))).title==='Other tab','T10 local only conflict');
   }
   const root=tone(35,4),lower=tone(30,4);
   root.tie=true;lower.chord=[{p:35,a:0}];
   const tied=createScore({title:'Synthetic',part:'vn',concert:'',genre:'',bass:false,bars:[[root,lower]]});
   check(record(tied).schemaVersion===3,'T10 legacy readers cannot match a root to a chord member');
 }finally{db.close()}
 const figure=createScore({title:'Synthetic',part:'vn',concert:'',genre:'',bass:false,
   bars:[[tone(31,1),tone(34,2),tone(30,1),tone(30,4,true)]]});
 repeatFigure(figure.measures,0,2,figure.bars[0].slice(0,3));
 const restoredFigure=readRecord(structuredClone(record(figure)));
 const motifBack=createScore({...parse(xml(restoredFigure)),title:'Synthetic',part:'vn',concert:'',genre:'',bass:false});
 check(motifBack.bars[0][3].motif===3&&motifBack.bars[0][4].p===34,'T08 figure round trip');
 for(const [actual,normal,nest] of [[3,2,false],[5,4,true],[14,16,false]]){
   const notes=[tone(31,4),tone(30,4,true)];
   splitGroup(notes,0,actual,normal);
   if(nest)splitGroup(notes,2,3,2);
   const rep=createScore({title:'Figure',part:'Vn',genre:'',concert:'',bass:false,bars:[notes]});
   const count=notes.length-1;
   const before=xml(rep);
   let refused=false;
   try{repeatFigure(rep.measures,0,count-1,rep.bars[0].slice(1,count))}catch{refused=true}
   check(refused&&before===xml(rep),'T08 partial group');
   repeatFigure(rep.measures,0,count-1,rep.bars[0].slice(0,count));
   const back=create(score(xml(readRecord(record(rep)))));
   check(back.bars[0][count].motif===count&&String(total(back.bars[0]))==='4,1'&&
     (!nest||back.bars[0][count+2].innerStart),'T08 exact repeated group '+actual);
 }
 const mixed=createScore({title:'Mixed',part:'vn',concert:'',genre:'',bass:false,
   bars:[[tone(31,4),tone(33,2,true),tone(30,2)],[tone(21,4,true),tone(23,4)]]});
 mixed.measures[1].clef=true;
 mixed.bars[0][0].words='𝄎 音型反復 1';
 repeatFigure(mixed.measures,0,2,mixed.bars[0].slice(1));
 const fromXML=createScore({...parse(xml(mixed)),title:'Mixed',part:'vn',concert:'',genre:'',bass:false});
 check(fromXML.bars[0][0].words==='𝄎 音型反復 1'&&!fromXML.bars[0][0].motif,'T08 literal label');
 check(fromXML.bars[1][0].motif===2&&system(fromXML,layout(fromXML,[1],1),1,0).includes('音型 2'),'T08 rest and clef');
 const page=document.createElement('div'),ui={expand:true};
 const long={measures:Array.from({length:320},(_,i)=>({id:'m'+i,repeatStart:true,repeatEnd:8}))};
 let position;
 page.innerHTML=routePanel(long,ui);wireRoute(page,long,ui,p=>position=p);
 const route=page.querySelector('.route-panel');
 check(route.querySelectorAll('.visit').length===32,'T13 bounded route list');
 route.track(319*8+5,'第320小節 6/8回');
 const last=route.querySelector('.visit[aria-current]');
 check(last?.dataset.offset==='2552'&&ui.routeGroup===9,'T13 current group');
 last.querySelector('[aria-label="開始回"]').value=6;
 last.dispatchEvent(new Event('submit',{cancelable:true}));
 check(position===2557,'T07 sixth pass in last section');
 route.dispatchEvent(new Event('wheel'));
 route.track(2,'第1小節 3/8回');
 check(ui.routePaused&&ui.routeGroup===9,'T13 manual scroll retained');
 route.querySelector('[data-follow]').click();
 check(!ui.routePaused&&ui.routeGroup===0&&route.querySelector('.visit[aria-current]').dataset.offset==='0','T13 resume current pass');
 {
 const detail=create(score(doc(measure(1,attrs()+note(48).repeat(4))+measure(2,note(192)))));
 const firstBar=detail.measures[0];
 Object.assign(firstBar,{atonal:true,format:{above:21,caption:'New & <line>',section:true,scale:130}});
 setClef(firstBar,'percussion');setClef(detail.measures[1],'TAB');
 const decorations={curve:'rit',ornament:'up',vibrato:true,octave:1,mirror:true,line:'arrow',short:'stroke',pedal:'line',
   glide:true,bracket:true,afterGrace:true,grace:1,graceType:'eighth',longGrace:false,harmony:'F#m7',figures:'6 4',
   systemText:'A & B',staffLine:'G',systemLine:'V',soundName:'ヴァイオリン',effect:'harmonics'};
 Object.assign(firstBar.events[0],decorations);
 Object.assign(firstBar.events[1],{octave:-2,pedal:'sign',ornament:'picking'});
 Object.assign(detail.measures[1].events[0],{string:3,fret:5});
 const written=xml(detail),recovered=create(score(written));
 for(const tag of ['<mode>none','<sign>TAB','<sign>percussion','<octave-shift type="down" size="8"','<octave-shift type="up" size="15"','<harmony>','<figured-bass>','<glissando type="stop"','steal-time-previous','<pedal type="stop"'])check(written.includes(tag),'Missing '+tag);
 for(const [k,v] of Object.entries(decorations))check(recovered.bars[0][0][k]===v,'T11 lost '+k);
 check(recovered.bars[0][0].p===firstBar.events[0].p&&recovered.bars[0][1].p===firstBar.events[1].p&&recovered.bars[0][1].octave===-2,'octave sounding pitch');
 check(recovered.measures[0].format.caption==='New & <line>'&&recovered.measures[0].atonal&&recovered.measures[1].staffKind==='TAB','T12 layout/clef');
 const draw=system(recovered,layout(recovered,[0,1],2),0,0);
 check(draw.includes('A &amp; B')&&draw.includes('F#m7')&&draw.includes('rit.')&&draw.includes('>5</text>')&&!draw.includes('NaN'),'T11 printable detail');
 check(readRecord(structuredClone(record(recovered))).bars[0][0].effect==='harmonics','schema3 details');
 }
 const nested=create(score(doc(measure(1,attrs()+note(192)))));
 const group=nested.measures[0].events;
 splitGroup(group,0,5,4);
 splitGroup(group,0,3,2);
 group[1].r=true;
 const read=parse(xml(nested)).bars[0];
 check(read[0].innerStart&&read[2].innerStop&&read[0].groupStart&&read[6].groupStop,'T02 nested endpoints');
 check(String(read[1].innerRatio)==='3,2'&&read[1].r&&String(total(read))==='4,1','T02 nested time');
 const undo=collapseGroup(read,1);
 check(read.length===7&&undo.z===2&&undo.a===0,'T02 no deletion before confirmation');
 {
   const source=create(score(doc(measure(1,attrs()+note(192)))));
   const chord=source.bars[0];
   chord[0].chord=[{p:35,a:-1},{p:37,a:0}];
   splitGroup(chord,0,5,4);
   splitGroup(chord,1,3,2);
   chord[0].chord[1].tie=true;
   chord[1].chord[1].tie=true;
   chord[2].tie=true;
   chord[3].chord[0].tie=true;
   const safe=JSON.stringify(chord);
   for(const action of [()=>collapseGroup(chord,2),()=>splitGroup(chord,4,3,2)]){
     let blocked=false;try{action()}catch{blocked=true}
     check(blocked&&safe===JSON.stringify(chord),'T02 tied group rejection is atomic');
   }
   const value=createScore({...source,bars:[chord],measures:undefined});
   const written=xml(value),data=readRecord(structuredClone(record(value)));
   for(const group of [projectVoices(indexMusic(written)).music.bars[0],data.bars[0],create(score(written)).bars[0]]){
     check(group.length===7&&String(total(group))==='4,1','T02 chord total');
     check(group[1].innerStart&&group[3].innerStop&&group[6].groupStop,'T02 inner endpoints');
     check(group[0].chord[1].tie&&group[1].chord[1].tie&&group[2].tie&&!group[2].chord[1].tie&&
       group[3].chord[0].tie&&group[4].chord[0].a===-1,'T02 independent ties across nested group');
   }
 }
 read.splice(undo.a,undo.z+1,undo.value);
 check(String(total(read))==='4,1'&&String(read[0].ratio)==='5,4','T02 outer survives');
 const clefs=create(score(doc(measure(1,attrs()+note(192))+[2,3,4,5,6,7].map(i=>measure(i,note(192))).join(''))));
 const clefCodes=['C3','C4','F-1','G2','G1','G-1','G'];
 clefs.measures.forEach((m,i)=>setClef(m,clefCodes[i]));
 const restoredClefs=create(score(xml(clefs)));
 check(restoredClefs.measures.map(m=>baseLine(m)).join()==='24,22,11,44,37,23,30','A06 clef positions');
 check(restoredClefs.bars.every(b=>b[0].p===32),'A06 no double transposition');
 const poly=create(score(doc(measure(1,attrs()+note(192)))));
 poly.measures[0].layers={};
 for(const v of [2,3,4]){
   const notes=Array.from({length:4},()=>tone(20+v,2));
   Object.assign(notes[0],{tie:true,slur:'start',words:'voice '+v,dyn:'f'});
   notes[2].slur='stop';
   poly.measures[0].layers[v]=newMeasure(notes,1,'4/4',false).events;
 }
 const voiceCopy=projectVoices(indexMusic(xml(poly))).music;
 check(!voiceCopy.bars[0][0].words&&!voiceCopy.bars[0][0].dyn,'T04 independent directions');
 for(const v of [2,3,4]){
   const events=voiceCopy.attributes[0].layers?.[v];
   check(events?.[0].tie&&events[0].slur==='start'&&events[2].slur==='stop'&&events[0].words==='voice '+v,'T04 voice ties and slurs '+v);
 }
 for(const size of [1,2,4]){
   const bars=Array.from({length:size*2+1},(_,i)=>[tone(32,8,i>=size)]);
   const rep=createScore({title:'repeat',part:'Vn',genre:'',concert:'',bass:false,bars});
   for(let i=0;i<size;i++)rep.measures[i].layers=Object.fromEntries([2,3,4].map(v=>[v,
     newMeasure([{...tone(20+i+v,8),chord:[{p:25+i+v,a:1}]}],i+1,'4/4',false).events]));
   pattern(rep.measures,size,size);
   const saved=readRecord(record(rep)),back=create(projectVoices(indexMusic(xml(saved))));
   for(let i=0;i<size;i++)for(const v of [2,3,4]){
     const m=back.measures[i+size],t=m.layers?.[v]?.[0];
     check(m.pattern===size&&t?.p===20+i+v&&t.chord?.[0]?.p===25+i+v&&t.chord[0].a===1,'T08 polyphonic repeat '+size+' voice '+v);
   }
   check(!back.measures.at(-1).pattern,'T08 polyphonic stop');
 }
 const linked=create(score(doc(measure(1,attrs()+note(192))+measure(2,note(192)))));
 for(const [i,m] of linked.measures.entries()){
   m.layers={};
   m.events[0].chord=[{p:36,a:1,...(!i?{tie:true}:{})}];
   for(const v of [2,3,4]){
     const t=tone(20+v,8);
     Object.assign(t,{slur:i?'stop':'start',tie:!i,chord:[{p:25+v,a:-1,...(!i?{tie:true}:{})}]});
     m.layers[v]=newMeasure([t],i+1,'4/4',false).events;
   }
 }
 const exported=xml(linked);
 check(exported.match(/<tie type="stop"/g).length===7,'T04 stop count');
 const imported=create(projectVoices(indexMusic(exported)));
 const back=readRecord(record(imported));
 for(const v of [2,3,4]){
   const [a,b]=back.measures.map(m=>m.layers?.[v]?.[0]);
   check(a?.slur==='start'&&b?.slur==='stop'&&a.tie&&a.chord[0].tie,'T04 linked layer '+v);
   for(const i of [0,1]){
     const svg=system(back,layout(back,[i],1),i,0);
     check(svg.includes('data-link="'+v+'-tie"')&&svg.includes('data-link="'+v+'-slur"'),'T04 page edge '+v);
   }
 }
 check(back.bars[0][0].chord[0].tie&&!back.bars[0][0].tie,'T04 independent member');
 const move=create(score(doc(measure(1,attrs()+note(96)+note(96)))));
 move.bars[0][0].chord=[{p:35,a:0,id:"member"}];
 move.bars[0][1].p=35;
 const incoming=readRecord(record(move));
 incoming.measures[0].events[0].chord[0].tie=true;
 const linkedCopy=score(xml(incoming)).music;
 check(linkedCopy.bars[0][0].chord[0].tie&&!linkedCopy.bars[0][0].tie,'T04 chord to single');
 const delta=compareReturn(move,linkedCopy);
 check(!delta.blocked.length&&delta.next[0].events[0].chord[0].tie&&
   delta.next[0].events[0].chord[0].id==='member','T04 incoming tie keeps pitch id');
 const reversed=create(score(doc(measure(1,attrs()+note(96)+note(96)))));
 Object.assign(reversed.bars[0][0],{p:35,tie:true});
 reversed.bars[0][1].chord=[{p:35,a:0}];
 check(score(xml(reversed)).music.bars[0][0].tie,'T04 single to chord');
 const micro=create(score(doc(measure(1,attrs()+note(192)))));
 for(const a of [-1.5,-.5,.5,1.5]){
    const root=micro.bars[0][0];
    Object.assign(root,{a,parenthesized:true,head:'diamond',arpeggio:true,chord:[{p:34,a:-a}]});
    const copy=score(xml(micro)).music.bars[0][0];
    check(copy.a===a&&copy.chord[0].a===-a&&copy.arpeggio&&copy.parenthesized,'T12 microtone, head and chord '+a);
 }
 const matrix=base.flatMap(d=>Array.from({length:5},(_,k)=>d*(2-2**-k)).flatMap(len=>[false,true].map(rest=>({len,rest}))));
 const generate=(v,{len,rest})=>[tone(28+v,len,rest),...restFill(64-len,30,'32/4',len)];
 const all=createScore({title:'T03',genre:'',concert:'',part:'Study',bass:false,
   bars:matrix.map(data=>generate(1,data)),meters:matrix.map(()=>'32/4')});
 all.measures.forEach((m,i)=>m.layers=Object.fromEntries([2,3,4].map(v=>[v,newMeasure(generate(v,matrix[i]),i+1,'32/4',false).events])));
 const drawing=document.createElement('div');
 for(const [i,{rest}] of matrix.entries()){
   drawing.innerHTML=system(all,layout(all,[i],1),i,0);
   const glyphs=[drawing.querySelector('.event'),...[2,3,4].map(v=>drawing.querySelector('[data-voice="'+v+'"] .event'))];
   const first=[...drawing.querySelectorAll('.event')].find(node=>!node.closest('[data-voice]'));
   glyphs[0]=first;
   for(const glyph of glyphs){
     check(glyph.querySelectorAll('.augmentation').length===Math.floor(i/2)%5,'T03 dot count '+i);
     check(glyph.querySelectorAll(rest?'.rest-flag':'.flag').length===Math.max(0,Math.floor(i/10)-4),'T03 flag count '+i);
   }
 }
 const rebuilt=projectVoices(indexMusic(xml(all))).music;
 for(const [i,{len,rest}] of matrix.entries())for(const voice of [1,2,3,4]){
    const bar=voice===1?rebuilt.bars[i]:rebuilt.attributes[i].layers?.[voice];
    check(bar?.[0].d===len&&bar[0].r===rest&&String(total(bar))==='32,1','T03 matrix '+i+' voice '+voice);
 }
 const resolution=parse(doc(measure(1,attrs()+note(48)+'<attributes><divisions>7</divisions></attributes>'+note(7).repeat(3))));
 check(resolution.bars[0].every(n=>n.d===2),'T01 mid-measure divisions');
 for(const k of [1,2]){
   const beat=create(score(doc(measure(1,attrs()+note(48).repeat(4)))));
   beatPattern(beat.measures[0],k,k);
   const reread=parse(xml(beat)).bars[0];
   check(reread.length===4&&reread[k].beatPattern===k,'T08 beat pattern '+k);
 }
 const counted=create(score(doc(measure(1,attrs()+note(48).repeat(4)))));
 counted.measures[0].repeatEnd=8;
 const printCount=xml(counted),countedAgain=parse(printCount);
 check((printCount.match(/<words>×8<\/words>/g)||[]).length===1&&countedAgain.attributes[0].repeatEnd===8&&
   !countedAgain.bars[0].some(n=>n.words==='×8'),'T05 visible total does not leak into note text');
 const variants=new Set();
 for(const style of ['regular','light-light','light-heavy','heavy-light','heavy-heavy','dashed','dotted','heavy','short']){
   counted.measures[0].barline=style;
   const written=xml(counted);
   check(parse(written).attributes[0].barline===style,'T12 barline '+style);
   const canvas=document.createElement('div');
   canvas.innerHTML=system(counted,layout(counted,[0],1),0,0);
   variants.add(canvas.querySelector('g.barline').innerHTML);
 }
 check(variants.size===9,'barline glyphs are distinct');
 const dc=create(score(doc(measure(1,attrs()+note(192))+[2,3,4].map(i=>measure(i,note(192))).join(''))));
 dc.measures[0].signs={fine:'yes'};dc.measures[2].signs={dacapo:'yes'};dc.measures[2].jumpMode='plain';
 const dcCopy=createScore({...parse(xml(dc)),title:'DC',genre:'',concert:''});
 check(expandRepeats(dcCopy.measures).map(m=>m.number).join()==='1,2,3,1,2,3,4','explicit DC must play past Fine');
 const additive=create(score(doc(measure(1,attrs('3+3+2',16)+note(96)))));
 check(create(score(xml(additive))).meters[0]==='3+3+2/16','T11 additive meter');
 const metricCodes=['qd','dq','hq','qh','ee','qe'];
 const mods=create(score(doc(metricCodes.map((v,i)=>measure(i+1,(i?'':attrs())+note(192))).join(''))));
 mods.measures.forEach((m,i)=>m.events[0].metric=metricCodes[i]);
 check(create(score(xml(mods))).measures.map(m=>m.events[0].metric).join()===metricCodes.join(),'T11 metric modulations');
 const shaped=create(score(doc(measure(1,attrs()+note(192))+measure(2,'<note><rest/><duration>192</duration></note>')+measure(3,note(192)))));
 const target=shaped.measures[0].events[0];
 Object.assign(target,{stem:'down',tempo:60,unit:'eighth',dottedBeat:true,grace:1,graceType:'16th',longGrace:false,tech:'harmonic',art:'fermata',fermataShape:'square',extraArts:['accent','staccato'],words:'sul G',lyric:'歌',string:3,fret:5,head:'diamond'});
 pattern(shaped.measures,1,1);
 const written=xml(shaped),again=parse(written);
 check(written.includes('<per-minute>80</per-minute>')&&again.attributes[1].pattern===1&&!again.attributes[2].pattern,'T08 written and sounding repeat');
 for(const field of ['stem','tempo','unit','dottedBeat','grace','graceType','longGrace','tech','art','fermataShape','extraArts','words','lyric','string','fret','head']){
   check(JSON.stringify(again.bars[1][0][field])===JSON.stringify(target[field]),'T11/T12 '+field);
 }
 const first=attrs()+'<barline location="left"><repeat direction="forward"/></barline>'+
   note(36,'<notations><articulations><accent/><staccato/></articulations></notations><lyric><text>keep</text></lyric>')+
   '<note><chord/><pitch><step>G</step><alter>-1</alter><octave>4</octave></pitch><duration>36</duration></note>'+
   note(12)+note(18)+note(6)+triplet.repeat(3)+note(48)+note(36)+
   '<direction><direction-type><dynamics><ff/></dynamics></direction-type></direction>'+
   '<backup><duration>192</duration></backup><note><rest measure="yes"/><duration>192</duration><voice>2</voice><unknown/></note>';
 const volta=(n,end)=>'<barline location="left"><ending number="'+n+'" type="start"/></barline>'+note(192)+
   '<barline location="right"><ending number="'+n+'" type="stop"/>'+end+'</barline>';
 const text=doc(measure(1,first)+measure(2,volta(1,'<repeat direction="backward"/>'))+measure(3,volta(2,''))+measure(4,note(48)));
 const part=score(text),c=create(part);
 await linkSource(c,new Blob([text]),part);
 const m=c.measures[0],n=m.events[0];
 check(n.d===1.5&&m.events[2].d===.75&&m.events[4].tri===1,'dotted rhythm');
 check(n.art==='accent'&&n.extraArts[0]==='staccato'&&m.endDynamics[0]==='ff','multiple marks');
 check(n.chord[0].p===n.p&&n.chord[0].a===-1,'same staff position chord');
 check(c.measures[3].pickup===12,'short final measure');
 check(!indexMusic(xml(c)).parts[0].lastElementChild.hasAttribute('implicit'),'final measure is numbered');
 const blank=doc(measure(1,attrs()+volta('',''))+measure(2,volta('2','').replace('type="stop"','type="discontinue"')));
 const endings=xml(create(score(blank)));
 check(endings.includes('<ending number="" type="stop"')&&endings.includes('<ending number="2" type="discontinue"'),'volta stop / discontinue and empty number');
 check(expandRepeats(c.measures).map(m=>m.number).join()==='1,2,1,3,4','repeat endings');
 const copy=score(xml(c));
 check(compareReturn(c,copy.music).differences.length===0&&!compareReturn(c,copy.music).blocked.length,'copy round trip');
 n.a=1;
 const restored=readRecord(structuredClone(record(c)));
 const out=await preserve(restored,new Blob([text]));
 check(out.includes('<accidental>sharp</accidental>')&&out.includes('keep')&&out.includes('<unknown'),'lossless export');
 check(score(out).music.bars[0][0].a===1,'pitch');
 const returning=score(text.replace('<accent/><staccato/>','<staccato/><accent/>').replace(/<direction>.*?<\/direction>/,''));
 const changed=compareReturn(c,returning.music);
 check(changed.differences.length===1,'only the actual pitch correction differs');
 const raw=doc(measure(1,attrs()+note(48).repeat(4)));
 const orchestral=raw.replace('</part-list>','<score-part id="P2"><part-name>Drums</part-name></score-part></part-list>')
   .replace('</score-partwise>','<part id="P2">'+measure(1,attrs()+'<note><unpitched><display-step>D</display-step><display-octave>4</display-octave></unpitched><duration>192</duration><staff>2</staff><notations><unknown>keep</unknown></notations></note>')+'</part></score-partwise>');
 const ensemble=indexMusic(orchestral);
 check(partList(ensemble)[1].name==='Drums','T12 part list');
 const drum=indexMusic(extractPart(ensemble,1));
 check(drum.parts.length===1&&drum.parts[0].id==='P2'&&drum.events[0].pitch==='打楽器 D4'&&drum.events[0].staff==='2'&&drum.doc.querySelector('unknown')?.textContent==='keep','T12 original percussion part');
 check(ensemble.parts.length===2&&ensemble.doc.querySelectorAll('score-part').length===2,'T12 untouched original');
 let rejected=false;
 try{extractPart(indexMusic(orchestral.replaceAll('P2','P1')),0)}catch{rejected=true}
 check(rejected,'T12 duplicate part ID');
 const rewritten=score(raw),song=create(rewritten);
 await linkSource(song,new Blob([raw]),rewritten);
 const melody=song.measures[0].events;
 melody[0].p++;
 melody[1].a=1;
 const corrected=await preserve(song,new Blob([raw]));
 const signs=score(corrected).notes.map(n=>n.el.querySelector('accidental')?.textContent??'-');
 check(signs.join()==='-,sharp,natural,-','avoid extra natural and restore cancellation');
 const tied=doc(measure(1,attrs()+note(192,'<tie type="start"/><accidental>sharp</accidental>'))+
   measure(2,note(192,'<tie type="stop"/>'))).replaceAll('<octave>', '<alter>1</alter><octave>');
 const original=new Blob([tied]),parsed=score(tied),ties=create(parsed);
 await linkSource(ties,original,parsed);
 const tiedCopy=await preserve(ties,original);
 check(!score(tiedCopy).notes[1].el.querySelector('accidental'),'preserve tie continuation without adding a sharp');
 for(const [num,den] of [[12,8],[9,8],[5,4],[3,2],[7,8]]){
   const raw=doc(measure(1,attrs(num,den)+'<note><rest measure="yes"/><duration>'+192*num/den+'</duration></note>'));
   const full=create(score(raw)),out=xml(full);
   check(out.includes('<rest measure="yes"/>')&&score(out).music.bars[0][0].d===8*num/den,'full rest '+num+'/'+den);
 }
 const marker='<measure-style><multiple-rest>2</multiple-rest></measure-style>';
 const whole='<note><rest measure="yes"/><duration>192</duration></note>';
 const grouped=measure(1,attrs().replace('</attributes>',marker+'</attributes>')+whole);
 const silent=doc(grouped+measure(2,whole)+measure(3,note(192)));
 check(parse(silent).bars.length===3&&score(silent).music.bars[2][0].p===32,'preserve rest span and following pitch');
 for(const invalid of [doc(grouped),doc(grouped+measure(2,note(192))),doc(grouped+grouped),
                       silent.replace('>2</multiple-rest>', '>0</multiple-rest>'),doc(grouped+measure(2,whole.replace('192','96')))]){
   let stopped=false;
   try{parse(invalid)}catch{stopped=true}
   check(stopped,'invalid rest span must never erase a note or create time');
 }
 const {recognitionCoverage,reviewRows}=await import('/result-review.mjs');
 const harmonic=silent.replace('</pitch>','</pitch><notations><technical><harmonic/></technical></notations>');
 const audit=recognitionCoverage({holds:[],boxes:{},report:[]},reviewRows(harmonic));
 check([...audit.local.get(2)].some(t=>t.includes('harmonic')),'harmonic loss shown at correct position');
 const mismatch=doc(grouped+measure(2,note(192))+measure(3,note(192)));
 const draft=recognitionDraft(mismatch);
 const blocked=d=>{try{readyScore(d);return false}catch{return true}};
 check(inspect(draft).issues.size===2&&blocked(draft),'mismatched group and sounding measure flagged');
 adjust(draft,0,0,'count',2);
 check(blocked(draft),'confirmation cannot hide an occupied measure');
 adjust(draft,0,0,'count',1);
 const edited=readyScore(draft);
 check(edited.bars.length===3&&edited.bars[1][0].p===32,'correct rest count, preserve note and position');
 adjust(draft,0,0,'restore');
 check(blocked(draft),'restore also restores conflict');
 adjust(draft,0,0,'count',0);
 check(readyScore(draft).bars.length===3,'ungroup keeps all measures');
 const gap=recognitionDraft(doc(measure(1,attrs()+note(192))+measure(2,note(96))+measure(3,note(192))));
 check(blocked(gap)&&inspect(gap).issues.has(1),'incomplete middle measure remains provisional');
 adjust(gap,1,0,'length',2);
 check(blocked(gap),'duration alone cannot confirm a provisional rest');
 adjust(gap,1,0,'restore');
 adjust(gap,1,0,'silence');
 adjust(gap,1,0,'length',2);
 adjust(gap,1,0,'rest');
 check(readyScore(gap).bars[1][0].manual&&readyScore(gap).bars[2][0].p===32,'manual replacement leaves later notes intact');
 check(readyScore(recognitionDraft(silent)).bars.length===3,'consistent original group');
 const large=recognitionDraft(doc(grouped+Array.from({length:84},(_,i)=>measure(i+2,note(192))).join('')));
 check(blocked(large)&&large.music.bars.length===85,'preserve all 85 recognized bars while blocked');
 adjust(large,0,0,'count',1);
 check(readyScore(large).bars[84][0].p===32,'preserve last pitch after correction');
 const extra=doc(measure(1,attrs()+note(192))+measure(2,note(192)).repeat(512));
 let message;
 try{score(extra)}catch(e){message=e.message}
 check(message?.includes('512'),'clear measure limit');
 {
   const {regroup,levels,styleGroup}=await import('/rhythm.mjs');
   const {laneAction}=await import('/voices.mjs');
   const c=create(score(doc(measure(1,attrs()+note(192)))));
   const bar=c.bars[0];
   const dlg=document.createElement('dialog');
   document.body.append(dlg);
   const open=()=>laneAction({c,u:{lane:1},at:0,j:0,op:'rhythm',v:'',edit:fn=>fn(),
     dialog:(_title,body)=>{dlg.innerHTML=body;dlg.showModal()},dlg});
   for(let depth=0;depth<4;depth++){
     open();
     const form=dlg.querySelector('form'),fields=form.elements;
     fields.a.value=depth?3:5;fields.b.value=depth?2:4;
     fields.side.value=depth%2?'below':'above';
     fields.width.value=depth+1;
     fields.a.dispatchEvent(new Event('input',{bubbles:true}));
     check(form.querySelector('[role=status]').textContent.includes('合計時間を維持'),'T02 dry run');
     check(levels(bar[0]).length===depth,'T02 dry run cannot alter data');
     form.querySelector('[value=group]').click();
     check(!dlg.open&&levels(bar[0]).length===depth+1,'T02 apply nested division');
   }
   open();
   const form=dlg.querySelector('form');
   form.elements.depth.value='1';form.elements.depth.dispatchEvent(new Event('change'));
   form.elements.show.value='none';form.elements.bracket.value='no';
   form.querySelector('[value=style]').click();
   dlg.remove();
   regroup(bar,0,5,2);
   styleGroup(bar,0,3,['yes','actual','below',2.5]);
   bar[0].chord=[{p:35,a:-1,tie:true}];bar[1].chord=[{p:35,a:-1}];
   const written=xml(c),copy=projectVoices(indexMusic(written)).music.bars[0];
   const {studioWarnings}=await import('/exchange-ui.mjs');
   const warnings=studioWarnings(c,indexMusic(written));
   check(warnings.includes('編集譜 1小節目')&&warnings.includes('原文のパート1 1小節目'),'T02 identify risky bars in both editions');
   check(copy[0].chord[0].tie&&String(total(copy))==='4,1','T02 deep chord and tie');
   check(JSON.stringify(copy.map(levels))===JSON.stringify(bar.map(levels)),'T02 printed hierarchy');
   check(JSON.stringify(copy[0].tupletStyles)===JSON.stringify(bar[0].tupletStyles),'T02 style roundtrip');
   check(copy[0].tupletStyles[1][1]==='none'&&copy[0].tupletStyles[3][3]===2.5,'T02 independent formatting');
   const corrupt=written.replace('<tuplet type="stop" number="4"/>','<tuplet type="stop" number="1"/>');
   let rejected=false;
   try{project(indexMusic(corrupt))}catch{rejected=true}
   check(rejected,'T02 reject crossing tuplet numbers');
 }
 {
   const {laneAction}=await import('/voices.mjs');
   const {finishEdit}=await import('/document.mjs');
   const {midi}=await import('/score.mjs');
   const c=create(score(doc(measure(1,attrs()+note(192))+measure(2,note(192)))));
   c.measures[0].events[0].chord=[{p:34,a:0,id:'upper'}];
   const dlg=document.createElement('dialog');
   document.body.append(dlg);
   const open=()=>laneAction({c,u:{lane:1},at:0,j:0,op:'tuning',dlg,
     dialog:(_title,body)=>{dlg.innerHTML=body;dlg.showModal()},
     edit:fn=>{const before=structuredClone(c);fn();finishEdit(c,before)}});
   open();
   dlg.querySelector('button[value=apply]').click();
   const n=c.bars[0][0],before=midi(n.chord[0]);
   check(c.measures[0].tuning.join()==='64,59,55,50,45,40'&&!c.measures[1].tuning,'T12 guitar tuning for one bar');
   open();
   const fields=dlg.querySelector('form').elements;
   fields.member.value='1';fields.member.dispatchEvent(new Event('change'));
   fields.fret.stepUp();
   dlg.querySelector('button[value=pitch]').click();
   check(midi(n.chord[0])===before+1&&midi(n)===67,'T12 isolated member edit');
   open();
   dlg.querySelector('select[name=view]').value='tab';
   dlg.querySelector('button[value=apply]').click();
   const written=xml(c);
   const copy=projectVoices(indexMusic(written)).music;
   check(copy.attributes[0].tuning.join()===c.measures[0].tuning.join()&&!copy.attributes[1].tuning,'T12 staff tuning reset');
   const other=copy.bars[0][0];
   for(const [a,b] of [[n,other],[n.chord[0],other.chord[0]]]){
     check(a.string===b.string&&a.fret===b.fret&&midi(a)===midi(b),'T12 consistent string, fret and pitch');
   }
   open();dlg.querySelector('button[value=unlink]').click();dlg.remove();
   check(!c.measures[0].tuning&&!c.measures[0].staffKind&&!xml(c).includes('<sign>TAB'),'T12 unlink restores staff');
 }
 {
   const {laneAction}=await import('/voices.mjs');
   const {finishEdit}=await import('/document.mjs');
   const c=create(score(doc(measure(1,attrs()+note(192))+measure(2,note(192)))));
   c.measures[0].events[0].chord=[{p:34,a:0,id:'cymbal'}];
   const dlg=document.createElement('dialog');
   document.body.append(dlg);
   const open=()=>laneAction({c,u:{lane:1},at:0,j:0,op:'drum',dlg,
     dialog:(_title,body)=>{dlg.innerHTML=body;dlg.showModal()},
     edit:fn=>{const before=structuredClone(c);fn();finishEdit(c,before)}});
   open();
   const fields=dlg.querySelector('form').elements;
   fields.lines.value=1;fields.key0.value=38;fields.key1.value=42;
   dlg.querySelector('button[value=drum]').click();
   const written=xml(c),copy=projectVoices(indexMusic(written)).music;
   const n=copy.bars[0][0],t=n.chord?.[0];
   check(n.drum===38&&t?.drum===42&&n.p===34&&t.p===34,'T12 unpitched chord instrument mapping');
   check(copy.attributes[0].staffLines===1&&!copy.attributes[1].staffLines&&
     written.includes('<staff-lines>5</staff-lines>'),'T12 reset to five lines after percussion');
   const bad=written.replace('<midi-unpitched>43</midi-unpitched>','<midi-unpitched>129</midi-unpitched>');
   let rejected=false;
   try{projectVoices(indexMusic(bad))}catch{rejected=true}
   check(rejected,'T12 unresolved percussion member');
   open();dlg.querySelector('button[value=pitched]').click();dlg.remove();
   check(!xml(c).includes('<unpitched>'),'T12 restore pitched chord');
 }
 {
   // Render through the actual Web Audio graph without touching a speaker.
   const {scheduleNote}=await import('/performance.mjs');
   const {sound}=await import('/orchestra.mjs');
   const {tone}=await import('/score.mjs');
   const rate=24000,span=rate/8,ctx=new OfflineAudioContext(1,span*47,rate),voices=new Set();
   const play=(...args)=>sound(ctx,voices,...args);
   const hits=Array.from({length:47},(_,i)=>({...tone(34,1),drum:i+35}));
   hits.forEach((_,i)=>scheduleNote(play,hits,i,i/8,.08,.25,.5,null,0));
   const data=(await ctx.startRendering()).getChannelData(0);
   for(let i=0;i<hits.length;i++){
     const window=data.subarray(i*span,(i+1)*span);
     check(window.every(Number.isFinite)&&window.some(v=>Math.abs(v)>.001)&&
       window.subarray(span-200).every(v=>v===0),'T12 rendered GM percussion '+(i+35));
   }
 }
 {
   const {setSlur,spans}=await import('/model.mjs');
   const {splitGroup,setPair,setStrokes}=await import('/rhythm.mjs');
   const {laneAction}=await import('/voices.mjs');
   const {finishEdit}=await import('/document.mjs');
   const c=create(score(doc(measure(1,attrs()+note(24).repeat(8)))));
   const dlg=document.createElement('dialog');
   document.body.append(dlg);
   const open=()=>laneAction({c,u:{lane:1},at:0,j:0,op:'strokes',dlg,
     dialog:(_title,body)=>{dlg.innerHTML=body;dlg.showModal()},
     edit:fn=>{const before=structuredClone(c);fn();finishEdit(c,before)}});
   open();
   dlg.querySelector('form').elements.groups.value='2+2';
   dlg.querySelector('[value=groups]').click();
   const grouped=projectVoices(indexMusic(xml(c))).music.bars[0];
   check(grouped.filter(n=>n.beam==='begin').length===2&&grouped[3].beam==='end','T03 explicit beam groups');
   open();dlg.querySelector('[value=reset]').click();dlg.remove();
   const b=c.bars[0];
   splitGroup(b,0,3,2);setPair(b,0,4);setStrokes(b,2,'roll');
   b[0].chord=[{p:37,a:0}];b[1].chord=[{p:38,a:0}];
   b[3].beam='none';
   for(const [a,z] of [[0,6],[0,3],[1,3],[3,5],[2,7]])setSlur(c.bars,b[a],b[z]);
   const written=xml(c),copy=projectVoices(indexMusic(written)).music;
   const out=copy.bars[0];
   check(out[0].pair==='start'&&out[1].pair==='stop'&&out[1].chord[0].p===38&&out[2].roll,'T01 chord tremolo in triplet');
   check(String(out[0].ratio)==='6,2'&&String(total(out))==='4,1'&&out[3].beam==='none','T03 nested pair length and break');
   check(JSON.stringify(spans(copy.bars))===JSON.stringify(spans(c.bars)),'T04 shared endpoints');
 }
}
try{await exercise();document.body.textContent='MusicXML OK'}
catch(e){document.body.textContent=e.message+'\n'+e.stack}
