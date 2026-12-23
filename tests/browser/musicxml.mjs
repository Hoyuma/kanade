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
   const {addOssia}=await import('./ossia.mjs');
   const {ensemble:open,changePart:move,ensembleXML:save}=await import('./ensemble.mjs');
   const {ensemblePlan}=await import('./ensemble-play.mjs');
   const {replacementTargets}=await import('./staff-roles.mjs');
   const raw=doc(measure(1,attrs()+note(192))+measure(2,note(96,'<notations><slur type="start"/></notations>')+note(96,'<notations><slur type="stop"/></notations>'))+measure(3,note(192)));
   const {text,staff}=addOssia(raw,0,'1',1,1),s=open(text),[main,extra]=s.sheets;
   check(staff===2&&s.sheets.length===2&&extra.roles.every(r=>r==='ossia')&&extra.measures[0].events[0].r&&extra.measures[2].events[0].r&&
     extra.measures[1].events.length===2&&extra.measures[1].events.every(n=>!n.r)&&!raw.includes('ossia'),'X02 create an ossia for the chosen bar only');
   const rec=s.byBar[1].find(r=>r.sheet===extra);
   move(s,rec.serial,rec.t.p+2,0);
   const plain=ensemblePlan(s,0,2,[main],60),swapped=ensemblePlan(s,0,2,[main],60,{replacements:[[extra,replacementTargets(s.sheets,extra)[0]]]});
   check(plain.sounds.length===4&&swapped.sounds.length===4&&plain.sounds[1][1]!==swapped.sounds[1][1]&&plain.sounds[2][1]===swapped.sounds[2][1],
     'X02 the new ossia replaces only its own bar');
   const dir=(body,extra='')=>'<direction><direction-type>'+body+'</direction-type>'+extra+'</direction>';
   const marked=doc(measure(1,attrs()+dir('<dynamics><p/></dynamics>')+dir('<wedge type="crescendo"/>')+note(96)+dir('<wedge type="stop"/>')+note(96))+
     measure(2,dir('<dynamics><f/></dynamics>')+dir('<wedge type="diminuendo"/>')+note(96)+note(96)+dir('<wedge type="stop"/>'))+
     measure(3,dir('<words>dolce</words>')+dir('<metronome><beat-unit>quarter</beat-unit><per-minute>90</per-minute></metronome>','<sound tempo="90"/>')+note(192)));
   for(const [a,b] of [[1,1],[0,0],[2,2],[0,2]]){
     const made=open(addOssia(marked,0,'1',a,b).text),[top,alt]=made.sheets;
     for(const i of [0,1,2]){
       const x=alt.measures[i].events,y=top.measures[i].events;
       check(i<a||i>b?x.every(n=>n.r&&!n.dyn&&!n.words&&!n.extraDynamics?.length):(x[0].dyn||'')===(i===a?['p','f','f'][i]:y[0].dyn||'')&&!x[0].extraDynamics?.length,
         'X02 markings stay on their own staff '+[a,b,i]);
     }
   }
   for(const early of [true,false])for(const loud of ['','<sound dynamics="40"/>']){
     const pp=dir('<dynamics><pp/></dynamics>',loud);
     const quiet=doc(measure(1,attrs()+(early?pp:'')+note(192))+measure(2,(early?'':pp)+note(192))+measure(3,note(192)));
     const both=open(addOssia(quiet,0,'1',1,1).text),gains=replacements=>JSON.stringify(ensemblePlan(both,0,2,[both.sheets[0]],60,{replacements}).sounds);
     check(gains([])===gains([[both.sheets[1],both.sheets[0]]]),'X02 the new staff starts equally loud '+[early,loud]);
   }
   const trill=doc(measure(1,attrs()+note(192))+measure(2,note(192,'<notations><ornaments><trill-mark/><wavy-line type="start"/><wavy-line type="stop"/></ornaments></notations>'))+measure(3,note(192)));
   check(open(addOssia(trill,0,'1',1,1).text).sheets.length===2,'X02 copy a trill line on one note');
   const extras=addOssia(marked,0,'1',2,2).text;
   check([...indexMusic(extras).doc.querySelectorAll('direction')].filter(d=>d.querySelector('metronome')).map(d=>!d.querySelector('staff')).join()==='true','X02 tempo stays with the whole score');
   check(open(addOssia(raw.replace('<clef>','<staves>1</staves><clef>'),0,'1',1,1).text).sheets.length===2,'X02 explicit single staff');
   const keyed=raw.replace('<divisions>48</divisions>','<divisions>48</divisions><key number="1"><fifths>3</fifths></key>')
     .replace('</clef></attributes>','</clef><transpose number="1"><diatonic>-1</diatonic><chromatic>-2</chromatic></transpose></attributes>');
   const kept=open(addOssia(keyed,0,'1',1,1).text),sound=replacements=>ensemblePlan(kept,0,2,[kept.sheets[0]],60,{replacements}).sounds.map(x=>x[1]).join();
   check(kept.sheets[1].measures[1].fifths===3&&sound([])===sound([[kept.sheets[1],kept.sheets[0]]]),'X02 numbered key and transposition reach the new staff');
   const crossing=doc(measure(1,attrs()+note(192,'<notations><slur type="start"/></notations>'))+
     measure(2,note(96,'<notations><slur type="stop"/></notations>')+note(96,'<notations><slur type="start"/></notations>'))+measure(3,note(192,'<notations><slur type="stop"/></notations>')));
   let why='';try{addOssia(crossing,0,'1',1,1)}catch(e){why=e.message}
   check(why.includes('前から続く'),'X02 name a line entering the range');
   const lower=doc(measure(1,attrs().replace('<clef>','<staves>2</staves><clef number="1">').replace('</attributes>','<clef number="2"><sign>F</sign><line>4</line></clef></attributes>')+
     note(192,'<voice>1</voice><staff>1</staff>')+'<backup><duration>192</duration></backup>'+note(192,'<voice>5</voice><staff>2</staff>')));
   const deep=addOssia(lower,0,'2',0,0);
   check(deep.staff===3&&open(deep.text).sheets[2].measures[0].events.some(n=>!n.r),'X02 the lower staff keeps its first voice');
   const again=addOssia(save(s),0,'1',2,2);
   check(again.staff===3&&open(again.text).sheets.length===3,'X02 add another ossia without moving the first');
   for(const [bad,a,b] of [[raw,1,5],[raw,2,1],[raw.replace('<slur type="stop"/>',''),1,1],
     [raw.replaceAll('<pitch><step>','<rest/><x><step>').replaceAll('</pitch>','</x>'),1,1]]){
     let refused=false;try{addOssia(bad,0,'1',a,b)}catch{refused=true}
     check(refused,'X02 refuse an unsafe ossia range');
   }
 }
 {
   const raw=doc(measure(1,attrs()+note(192))+measure(2,'<print new-system="yes"/>'+note(192))+measure(3,note(192)))
     .replace('</part-list>','<score-part id="P2"><part-name>Test</part-name></score-part></part-list>')
     .replace('</score-partwise>','<part id="P2">'+measure(1,attrs()+note(192))+'</part></score-partwise>');
   const make=async text=>{
     const file=new Blob([text]),part=score(text),c=create(part);
     await linkSource(c,file,part);
     Object.assign(c.measures[1],{chromatic:-2,diatonic:-1,routeEdited:true});
     return [readRecord(record(c)),file];
   };
   const [c,file]=await make(raw),out=await preserve(c,file),again=score(out);
   check(again.music.attributes.map(m=>m.chromatic).join()==='0,-2,0'&&
     again.parts[0].querySelector('print')?.getAttribute('new-system')==='yes'&&
     again.parts.length===2&&!again.parts[1].querySelector('transpose')&&await file.text()===raw,
     'I05 correct missing instrument over a range without changing the next bar, original, layout or other parts');
   const styled=raw.replace('<print new-system="yes"/>','<attributes><directive>D</directive><measure-style><slash type="start"/></measure-style></attributes>');
   const [ordered,orderedFile]=await make(styled);
   const kinds=[...indexMusic(await preserve(ordered,orderedFile)).parts[0].children[1].querySelector('attributes').children].map(e=>e.localName);
   check(kinds.join()==='transpose,directive,measure-style','I05 schema order of a restored transposition');
   for(const key of ['explicit','hidden','unconfirmed','returned','concert','switch','omitted','staves','TAB','percussion','declared','midi']){
     const [x,f]=await make(key==='explicit'?raw.replace('</attributes>','<transpose><chromatic>0</chromatic></transpose></attributes>'):
       key==='staves'?raw.replace('<clef>','<staves>2</staves><clef>'):
       key==='TAB'||key==='percussion'?raw.replace('<sign>G</sign>','<sign>'+key+'</sign>'):
       key==='declared'?raw.replace('</part-name>','</part-name><score-instrument id="I1"><instrument-name>A</instrument-name></score-instrument><score-instrument id="I2"><instrument-name>B</instrument-name></score-instrument>'):
       key==='midi'?raw.replace('</measure>','<sound><midi-instrument id="I2"><midi-program>2</midi-program></midi-instrument></sound></measure>'):
       key==='omitted'?raw.replace('</measure>','<note><chord/><pitch><step>C</step><octave>0</octave></pitch><duration>192</duration></note></measure>'):
       key==='concert'?raw.replace('<part-list>','<defaults><concert-score/></defaults><part-list>'):
       key==='switch'?raw.replaceAll('</pitch>','</pitch><instrument id="I1"/>').replace('id="I1"','id="I2"'):
       key==='hidden'?raw.replace('</measure>','<backup><duration>192</duration></backup>'+note(192,'<voice>2</voice>')+'</measure>'):raw);
     if(key==='unconfirmed')delete x.measures[1].routeEdited;
     if(key==='returned')x.measures[0].xmlLink.returned=true;
     let refused=false;try{await preserve(x,f)}catch{refused=true}
     check(refused,'I05 refusal '+key);
   }
 }
 {
   const {cueStaffCopy}=await import('./studio-copy.mjs');
   const {studioRisks}=await import('./studio-risks.mjs');
   const role=k=>'<attributes><staff-details><staff-type>'+k+'</staff-type></staff-details></attributes>';
   const chord=note(192).replace('<note>','<note><chord/>').replace('<step>G','<step>B');
   const grace='<note><grace/><pitch><step>A</step><octave>4</octave></pitch></note>';
   const graceChord=grace.replace('<grace/>','<grace/><chord/>').replace('<step>A','<step>C');
   const raw=doc(measure(1,attrs()+role('cue')+grace+graceChord+note(192)+chord)+measure(2,role('regular')+note(192))+measure(3,role('cue')+note(192)));
   const lead=n=>[...n.children].map(e=>e.localName).filter(k=>['grace','cue','chord'].includes(k)).join();
   const marks=text=>[...indexMusic(text).doc.querySelectorAll('note')].map(lead).join('|');
   const copy=cueStaffCopy(raw);
   check(marks(copy)==='grace,cue|grace,cue,chord|cue|cue,chord||cue'&&cueStaffCopy(copy)===copy,'X02 cue copy order, return to regular and repeatability');
   const spaced=raw.replace('<score-partwise','<score-partwise xmlns="urn:test"');
   check([...indexMusic(cueStaffCopy(spaced)).doc.querySelectorAll('cue')].every(e=>e.namespaceURI==='urn:test'),'X02 cue copy namespace');
   const late='<note><grace steal-time-previous="20"/><cue/><pitch><step>A</step><octave>4</octave></pitch></note>';
   const two=body=>raw.replace('</part-list>','<score-part id="P2"><part-name>Test</part-name></score-part></part-list>')
     .replace('</score-partwise>','<part id="P2">'+body+'</part></score-partwise>');
   const plain=measure(1,attrs()+note(192))+measure(2,note(192))+measure(3,note(192));
   check(studioRisks(cueStaffCopy(two(plain)),{playback:true,cueMarked:true}).length===0,'X02 cue copy beside a regular part');
   for(const bad of [two(plain.replace('</measure>',late+'</measure>')),
     raw.replace(note(192),note(192,'<tie type="start"/>')),raw.replace('>cue<','>ossia<')]){
     let refused=false;try{cueStaffCopy(bad)}catch{refused=true}
     check(refused,'X02 cue copy refuses unresolved playback');
   }
 }
 {
   const printed=s=>'<direction><direction-type><words>'+s+'</words></direction-type></direction>';
   const end=(times='',after='')=>'<barline location="right"><repeat direction="backward"'+times+after+'/></barline>';
   const sample=(label,ending)=>doc(measure(1,attrs()+note(192))+measure(2,label+note(192)+ending));
   for(const [words,n] of [['×8',8],['８ times',8],['4 volte',4],['合計 8 回',8],['2回',2]]){
     const x=create(score(sample(printed(words),end('',' after-jump="yes"'))));
     check(x.measures[1].repeatEnd===n&&x.measures[1].repeatAfterJump&&!x.bars[1][0].words,'T07 printed repeat '+words);
     const back=create(score(record(x).musicxml));
     check(back.measures[1].repeatAfterJump&&back.measures[1].repeatEnd===n,'T07 replay XML');
   }
   const runs=printed('×2 (</words><words>D.C.</words><words>/</words><words>D.S.</words><words>後は反復)');
   const split=create(score(sample(runs,end()))).measures[1];
   check(split.repeatAfterJump&&!split.signs,'T07 split repeat text is not a jump');
   const explicit=create(score(sample(runs.replace('</direction>','<sound dacapo="yes"/></direction>'),end()))).measures[1];
   check(explicit.repeatAfterJump&&explicit.signs.dacapo==='yes','T07 explicit sound is retained');
   for(const [text,value] of [['反復',true],['省略',false]]){
     const marked=sample(printed('×2 (D.C./D.S.後は'+text+')'),end());
     check(create(score(marked)).measures[1].repeatAfterJump===value,'T07 printed jump after Studio');
   }
   for(const raw of [sample(printed('×2 (D.C./D.S.後は反復)'),end('',' after-jump="no"')),sample(printed('×8'),end(' times="2"')),sample(printed('追加3回'),end()),...['8 more times','8 additional times','8 extra times'].map(s=>sample(printed(s),end())),sample(printed('×8')+printed('4 volte'),end()),
     sample('',end()+end()),sample('',end(' times=""')),sample('',end().replace('right','middle')),
     sample('',end().replace('right','left')),sample('',end().replace('backward','forward')),sample('',end(' times="0"')),sample('',end(' times="2.5"')),
     sample('',end('',' after-jump="maybe"')),sample(printed('D.C. al Fine')+printed('D.C. al Coda'),''),
     sample(printed('D.C.'),'<sound dacapo="no"/>')]){
     let fail=false;try{score(raw)}catch{fail=true}
     check(fail,'T07 contradictory or unsafe printed repeat');
   }
   const secondary=create(score(sample(printed('8 times').replace('</direction>','<voice>2</voice></direction>')+
     printed('D.C. (最後まで)').replace('</direction>','<voice>2</voice></direction>'),end())));
   check(secondary.measures[1].repeatEnd===8&&secondary.measures[1].signs?.dacapo==='yes'&&
      secondary.measures[1].jumpMode==='plain','T07 a direction for another voice still governs the part');
   const c=create(score(sample('','<sound dacapo="no"/>')));
   check(!c.measures[1].signs,'T07 negative da capo does not jump');
   c.bars[1][0].words='×8';c.measures[1].repeatEnd=2;c.measures[1].repeatAfterJump=false;
   const back=create(score(record(c).musicxml));
   check(back.bars[1][0].words==='×8'&&back.measures[1].repeatEnd===2&&back.measures[1].repeatAfterJump===false,'T07 literal words are not commands');
 }
 {
   const {copyRange,pasteRange}=await import('/bar-ops.mjs');
   const {joinBars,joinPlan,splitBar}=await import('/bar-repair.mjs');
   const {finishEdit,insertMeasure}=await import('/document.mjs');
   const c=create(score(doc(measure(1,attrs().replace('<time>','<time symbol="common">')+note(48).repeat(4))+measure(2,note(48).repeat(4)))));
   splitBar(c,0,2,{fill:false});
   check(c.measures[1].timeSymbol==='common','T04 preserve symbol at split');
   delete c.measures[1].timeSymbol;
   joinBars(c,0,1,joinPlan(c,0,1).presets.all);
   check(c.measures.length===2&&c.measures[0].timeSymbol==='common','T04 the first time symbol stays on join');
   insertMeasure(c,1,[tone(30,8)]);
   check(c.measures[1].timeSymbol==='common','T04 inherit time symbol');
   const [a,b]=c.bars[0];
   a.chord=[{p:35,a:0,id:'toneA',tie:true}];b.chord=[{p:35,a:0,id:'toneB'}];
   const before=structuredClone(c.measures);
   pasteRange(c,1,copyRange(c,0,1));finishEdit(c,{measures:before});
   check(c.bars[1][0].chord[0].tie&&c.bars[1][0].chord[0].id!=='toneA','T04 member ties survive copy with new identity');
 }
 {
   const {audition}=await import('/harmony.mjs');
   const {keyAlter}=await import('/model.mjs');
   const song=create(score(doc(measure(1,attrs()+note(48).repeat(4)))));
   const a=song.bars[0];
   for(const [i,harmony] of ['C/E','Dm7b5','Abmaj9/Gb','F#sus2'].entries())a[i].harmony=harmony;
   Object.assign(a[0],{p:28,a:0,figures:'6 #4 n3'});
   const back=create(score(xml(readRecord(record(song)))));
   check(back.bars[0].every((n,i)=>n.harmony===a[i].harmony)&&back.bars[0][0].figures==='6 #4 n3','T12 chords and bass alterations');
   const notes=audition(back.bars[0][0],-2,p=>keyAlter(-1,p));
   check(notes[0].join()==='50,58,62,65'&&notes[1].join()==='58,67,64,62','T12 slash bass and altered figures in concert pitch');
   let denied=false;
   try{parse(xml(song).replace('<kind>major</kind>','<kind>major</kind><inversion>2</inversion>'))}catch{denied=true}
   check(denied,'T12 do not silently discard inversion');
 }
 {
   const back=create(score(doc(measure(1,attrs().replace('<time>','<time symbol="common">')+note(192))+measure(2,attrs(2,2).replace('<time>','<time symbol="cut">')+note(192))+measure(3,attrs(2,2)+note(192)))));
   const replay=create(score(xml(back))),svg=system(replay,layout(replay,[0,1,2],3),0,0);
   check(replay.measures.map(m=>m.timeSymbol).join()==='common,cut,'&&(svg.match(/>C<\/text>/g)??[]).length===2,'T11 distinguish cut, common and numeric meter');
 }
 {
   const {freeTime,inlineClicks}=await import('/inline.mjs');
   const c=create(score(doc(measure(1,attrs(3)+note(48).repeat(3))+measure(2,note(144)))));
   const m=c.measures[0];
   freeTime(m);m.events[0].d=4;
   const back=create(score(xml(readRecord(record(c)))));
   check(back.measures[0].free&&back.meters[0]==='3/4'&&!back.measures[1].free&&back.meters[1]==='3/4','T12 senza misura and return');
   check(back.bars[0].map(e=>e.d).join()==='4,2,2'&&inlineClicks(back.measures[0]).length===0,'T12 no implicit padding or click');
   check(system(back,layout(back,[0,1],2),0,0).includes('無拍子'),'T12 cadenza displayed');
   let refused=false;
   try{freeTime(m)}catch{refused=true}
   check(refused&&m.free,'T12 never trim the cadenza');
   m.events[0].d=2;freeTime(m);check(!m.free,'T12 restore meter');
   const alt=doc(measure(1,attrs()+note(48)+'<attributes><key><fifths>1</fifths></key></attributes>'+note(48).replace('<step>G</step>','<step>F</step><alter>1</alter>')+note(48).repeat(2)));
   const part=score(alt),song=create(part),blob=new Blob([alt]);
   await linkSource(song,blob,part);
   song.bars[0][1].a=0;
   check(score(await preserve(song,blob)).notes[1].el.querySelector('accidental')?.textContent==='natural','T02 preserved inline cancellation');
   const {concertSheet}=await import('/engraving.mjs');
   song.measures[0].chromatic=2;song.bars[0][3].inline={fifths:0};
   const concert=concertSheet(song);
   check(concert.measures[0].fifths===2&&concert.bars[0][1].inline.fifths===3&&concert.bars[0][3].inline.fifths===2&&song.bars[0][1].inline.fifths===1,'T11 transpose all keys on a copy');
 }
 {
   const {locate}=await import('/system.mjs');
   const c=create(score(doc(measure(1,attrs()+note(48).repeat(4))+measure(2,note(192)))));
   c.bars[0][1].inline={clef:'F',meter:'3/8',fifths:-2};
   c.bars[0][3].inline={clef:'C3',fifths:0};
   const raw=xml(c),back=create(score(raw)),g=layout(back,[0,1],2),svg=system(back,g,0,0);
   check(g.notes.map(n=>n.noteBase).join()==='30,18,18,24,30'&&g.notes.every(n=>locate(g,n.x,n.y).p===n.n.p),'T02 mid-bar clef vertical position and inverse');
   check((svg.match(/data-inline=/g)??[]).length===2&&!svg.includes('NaN'),'T02 mid-bar glyphs');
   check(back.meters.join()==='4/4,4/4'&&back.bars[0][1].inline.meter==='3/8'&&back.bars[0][1].inline.fifths===-2,'T02 restore meter and key');
   const wrap=layout(back,[1],1).bars[0];
   check(wrap.clef&&wrap.meter,'T02 restore after system break');
   const {putGraces,parseGraceText}=await import('/graces.mjs');
   putGraces(back.bars[0][0],parseGraceText('D4/16 C#4/8長',false));
   const mixed=layout(back,[0],1),focus=mixed.notes[1];
   check(locate(mixed,focus.x,focus.y).p===focus.n.p,'T02 grace alignment');
   focus.n.u=.3;
   const fixed=layout(back,[0],1),anchor=fixed.notes[1];
   check(Math.abs(locate(fixed,anchor.x,anchor.y).musicX-.3)<1e-8,'T02 respect manual placement');
   const trip=c.bars[1];splitGroup(trip,0,3,2);
   trip[1].r=true;trip[1].inline={fifths:1};
   const {changeLength}=await import('/score.mjs');
   for(const fn of [()=>collapseGroup(trip,0),()=>changeLength(c.bars,1,0,8,'4/4',()=>true)]){
     let protectedChange=false;try{fn()}catch{protectedChange=true}
     check(protectedChange&&trip[1]?.inline?.fifths===1,'T02 protect mid-tuplet change');
   }
   const mid='<attributes><clef><sign>F</sign><line>4</line></clef></attributes>';
   const carried=parse(doc(measure(1,attrs()+note(48)+mid+note(144))+measure(2,note(192))));
   check(!carried.clefs[0]&&carried.clefs[1],'T02 inherit inline change on external return');
   for(const inline of [{clef:'F'},{meter:'3/4'},{fifths:1}]){
     const original=create(score(doc(measure(1,attrs()+note(48).repeat(4))+measure(2,note(192)))));
     original.bars[0][1].inline=inline;
     const required='<attributes><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>';
     check(xml(original).split('</measure>')[1].includes(required),'T10 preserve exact v3 attributes after an inline change');
   }
   const courtesy=doc(measure(1,attrs()+note(192)+mid)+measure(2,note(192)));
   const carry=create(score(courtesy)),backAgain=create(score(xml(carry)));
   const {reviewRows}=await import('/result-review.mjs');
   const output=xml(backAgain);
   check((output.match(/<clef>/g)??[]).length===2&&(output.match(/<key>/g)??[]).length===1&&(output.match(/<time>/g)??[]).length===1,'T02 end clef does not duplicate initial attributes');
   const effective=layout(backAgain,[0,1],2),first=effective.bars[0];
   check(!effective.bars[1].clef&&locate(effective,first.x+first.w-22,effective.line)==null,'T02 courtesy is not an editable note and is not repeated');
   backAgain.measures[1].clef=false;
   check(layout(backAgain,[0,1],2).bars[1].clef,'T02 explicit return after a courtesy clef');
   backAgain.measures[1].clef=true;
   check(reviewRows(courtesy).map(r=>r.clef).join()==='G2,F4','T14 clef effective at the first note');
   check(backAgain.measures[0].endClef==='F'&&!backAgain.clefs[0]&&backAgain.clefs[1]&&system(backAgain,layout(backAgain,[0],1),-1,-1,true).includes('data-end-clef="F"'),'T14 clef on last barline');
   let failed=false;
   try{parse(doc(measure(1,attrs()+note(192)+mid)))}catch{failed=true}
   check(failed,'T02 no dangling attribute');
 }
 {
   const {playingDialog}=await import('/techniques.mjs');
   const c=create(score(doc(measure(1,attrs()+note(48).repeat(4)))));
   const b=c.bars[0],dlg=document.createElement('dialog');
   document.body.append(dlg);
   playingDialog({e:b[0],events:b,dlg,dialog:(title,body)=>{dlg.innerHTML=body;dlg.showModal()},edit:fn=>fn()});
   const fields=dlg.querySelector('form').elements;
   fields.overtone.value='artificial';fields.partial.value='4';fields.mute.value='cup';
   dlg.querySelector('button').click();
   check(b[0].partial===4&&b[0].tech==='harmonic'&&!dlg.open,'T11 artificial harmonic dialog');
   dlg.remove();
   Object.assign(b[1],{finger:'2',subFinger:3,slidePosition:4,delivery:'hammer'});
   Object.assign(b[2],{p:b[1].p+1,delivery:'pull'});
   Object.assign(b[3],{mute:'off',delivery:'flutter'});
   const raw=xml(c),back=create(score(raw));
   check(raw.includes('<artificial/>')&&raw.includes('substitution="yes"')&&raw.includes('hammer-on type="stop"'),'T11 XML technique endpoints');
   check(!compareReturn(c,score(raw).music).differences.length&&back.bars[0][1].subFinger===3,'T11 playing techniques round trip');
   const printed=system(back,layout(back,[0],1),-1,-1,true);
   check(printed.includes('人工 4倍音')&&printed.includes('Pos. 4')&&printed.includes('2→3'),'T11 labels');
   check(readRecord(record(c)).bars[0][2].delivery==='pull','T11 restored gesture');
   let failed=false;
   try{score(raw.replace('<hammer-on type="stop"></hammer-on>',''))}catch{failed=true}
   check(failed,'T11 missing hammer end');
 }
 {
   const {parseGraceText,putGraces,graceText}=await import('/graces.mjs');
   const c=create(score(doc(measure(1,attrs()+note(192)))));
   const graces=[...parseGraceText('G4/16 Ab4/32 G4/8長',false),...parseGraceText('F#4/16 G4',true)];
   putGraces(c.bars[0][0],graces);
   const raw=xml(c),back=create(score(raw)),e=back.bars[0][0];
   check(raw.match(/<grace /g).length===5&&e.d===8&&graceText(e,false)==='G4/16 Ab4/32 G4/8長'&&graceText(e,true)==='F#4/16 G4/8','T11 grace run');
   check(readRecord(record(c)).bars[0][0].graces.length===5,'T11 grace run storage');
   const draw=system(back,layout(back,[0],1),-1,-1,true);
   check(draw.match(/data-grace=/g)?.length===5&&!draw.includes('NaN'),'T11 grace run visible');
 }
 {
   const {setHairpin,setCurve}=await import('/ramps.mjs');
   const c=create(score(doc(measure(1,attrs()+note(96)+note(96))+measure(2,note(192)))));
   setHairpin(c.bars.flat(),'crescendo');setCurve(c.bars.flat(),'rit');
   const raw=xml(c),back=create(score(raw));
   check(raw.match(/<bracket /g).length===2&&back.bars.flat().map(n=>n.curvePhase).join()==='start,continue,stop','T11 one tempo curve');
   check(raw.match(/<wedge /g).length===2,'T11 one start and stop');
   check(back.bars.flat().map(n=>n.wedgePhase).join()==='start,continue,stop','T11 through bar line');
   check(readRecord(record(c)).bars[1][0].wedgePhase==='stop','T11 saved end');
   for(const i of [0,1])check(system(back,layout(back,[i],1),-1,-1,true).includes('data-hairpin="1"'),'T11 open system edge');
   let refused=false;
   try{score(raw.replace('<wedge type="stop"/>',''))}catch{refused=true}
   check(refused,'T11 missing endpoint');
   for(const i of [0,1]){
     const mixed=readRecord(record(c));
     mixed.measures[i].layers={2:[{...tone(30,8),id:'n-'+crypto.randomUUID()}]};
     const m=xml(mixed);
     const result=projectVoices(indexMusic(m)).music;
     check(result.attributes[i].layers?.[2]?.[0]?.p===30&&!result.attributes[i].layers[2][0].wedge,'T11 partial second voice must survive an unrelated hairpin');
   }
 }
 for(const words of ['Fine molto','D.C.','To　Coda','D.S. al Coda','𝄎 2拍反復','𝄋','Coda']){
   const c=create(score(doc(measure(1,attrs()+note(192)))));
   c.bars[0][0].words=words;
   const back=create(score(xml(c)));
   check(!back.measures[0].signs&&!back.bars[0][0].beatPattern&&back.bars[0][0].words===words,'Literal '+words);
 }
 for(const v of [1,2,3,4]){
   const c=createScore({title:'T08',genre:'',part:'Vn',concert:'',bass:false,bars:Array.from({length:3},()=>[tone(31,8)])});
   const rows=[[tone(29,4),tone(30),tone(31)],[tone(32),tone(34),tone(33,4,true)],[tone(33,4,true),tone(35,4)]];
   for(const [i,m] of c.measures.entries()){
     const events=newMeasure(rows[i],i+1,'4/4',false).events;
     if(v===1)m.events=events;else m.layers={[v]:events};
   }
   const lane=m=>v===1?m.events:m.layers[v],all=c.measures.map(lane);
   repeatFigure(c.measures,1,1,[...all[0].slice(1),...all[1].slice(0,2)],undefined,v);
   const back=create(projectVoices(indexMusic(record(c).musicxml))).measures.map(lane);
   check(back[1][2].motif===4&&[...back[1].slice(2),...back[2].slice(0,2)].map(n=>n.p).join()==='30,31,32,34',
     'T08 spanning figure in voice '+v);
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
     check((rest?glyph.querySelectorAll('.rest-flag').length:+(glyph.querySelector('.flag')?.dataset.flags??0))===Math.max(0,Math.floor(i/10)-4),'T03 flag count '+i);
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
 {
   const {changeMember}=await import('/member-pitch.mjs');
   const member=note(48,'<notehead>diamond</notehead><notations><other-notation type="single">keep</other-notation></notations>')
     .replace('<note>','<note><chord/>').replace('<step>G','<step>B');
   const original=new Blob([doc(measure(1,attrs()+note(48)+member+note(48).replace('<step>G','<step>B')+note(96)))]);
   const projected=score(await original.text()),x=create(projected);
   await linkSource(x,original,projected);
   changeMember(x.bars,x.bars[0][0],1,34,-1,false);
   check(record(x).schemaVersion===3,'T04 prevent old clients discarding the source mapping');
   const copy=readRecord(record(x));
   const out=await preserve(copy,original),after=score(out),extra=after.events[1].el;
   check(extra.querySelector('notehead').textContent==='diamond'&&extra.querySelector('other-notation').textContent==='keep'&&
      after.events[1].alter===-1&&after.events[2].el.querySelector('accidental')?.textContent==='natural'&&
      score(await original.text()).events[1].alter===0,'T04 member-only correction preserves source marks and cancels the new accidental');
   for(const stale of [false,true]){
     const changed=structuredClone(record(x));
     if(stale)changed.measures[0].events[0].chord[0].id='n-stale';
     else delete changed.measures[0].xmlLink.chordIds;
     let rejected=false;
     try{await preserve(readRecord(changed),original)}catch{rejected=true}
     check(rejected,'T04 missing chord identity never patches a guessed note');
   }
   const refuse=async(pending,label)=>{
     let failed=false;
     try{await pending}catch{failed=true}
     check(failed,label);
   };
   const snapshot={measures:structuredClone(create(projected).measures)};
   await linkSource(snapshot,original,projected,true);
   check(score(await preserve(snapshot,original)).events.length===4,'T04 returned layout snapshot needs no bar getter');
   const legacy=create(projected);
   await linkSource(legacy,original,projected);
   delete legacy.measures[0].xmlLink.chordIds;
   for(const target of [snapshot,legacy]){
     const rows=target.measures.map(m=>m.events),chord=rows[0][0];
     for(const [pos,p,a] of [[0,30,.5],[1,32,0],[0,34,0]])changeMember(rows,chord,pos,p,a,false);
     await refuse(preserve(target,original),'T04 same pitch set cannot mask an exchange of chord identities');
   }
   const pending=preserve(copy,original);
   copy.measures[0].xmlLink={...copy.measures[0].xmlLink,lane:'other'};
   await refuse(pending,'T04 relinking during verification cancels the patch');
   for(const detail of ['<accidental smufl="accidentalSharp">other</accidental>','<cue/>','<instrument id="P1-I1"/>','<listen/>',
     '<unknown/>','<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>']){
     const raw=(await original.text()).replace('<notehead>',detail+'<notehead>'),file=new Blob([raw]),part=score(raw),s=create(part);
     await linkSource(s,file,part);
     changeMember(s.bars,s.bars[0][0],1,34,-1,false);
     await refuse(preserve(s,file),'T04 unsupported member semantics '+detail);
   }
   const g=note(48).replace('<note>','<note><chord/>');
   const multi=doc(measure(1,attrs()+note(48)+member+note(48).replace('<step>G','<step>A')+g+member+note(96)));
   const group=score(multi),two=create(group),file=new Blob([multi]);
   await linkSource(two,file,group);
   changeMember(two.bars,two.bars[0][0],0,32,1,false);
   changeMember(two.bars,two.bars[0][0],1,34,-1,false);
   const fixed=score(await preserve(two,file));
   check([3,4].every(i=>fixed.events[i].el.querySelector('accidental')?.textContent==='natural'),
     'T04 changed lead and member both cancel in the following chord');
 }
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
 {
   // Only a measure that really loses something may ask for attention.
   const {confirmedOnly}=await import('/partial-review.mjs');
   const tone=(step,octave,other='',voice=1)=>'<note><chord/><pitch><step>'+step+'</step><octave>'+octave+'</octave></pitch><duration>192</duration><voice>'+voice+'</voice>'+other+'</note>';
   const other='<backup><duration>192</duration></backup>'+note(192,'<voice>2</voice>');
   const flags=raw=>{
     const c=recognitionCoverage({holds:[],boxes:{},report:[]},reviewRows(raw));
     return Object.fromEntries([...c.local].map(([i,t])=>[i,[...t].join()]));
   };
   const plain=doc(measure(1,attrs()+note(192)+tone('B',4)+tone('D',5))+measure(2,note(192)+tone('B',4))+measure(3,note(192)));
   const held=score(plain);
   check(!held.lost.size&&held.music.bars[0][0].chord.length===2&&held.music.bars[1][0].chord.length===1,'every chord tone reaches the edition');
   check(!Object.keys(flags(plain)).length,'a fully kept chord needs no warning');
   check(recognitionDraft(plain).summary==='','no conversion loss to report for chords');
   const twoVoices=flags(doc(measure(1,attrs()+note(192)+tone('B',4))+measure(2,note(192)+other)+measure(3,note(192))));
   check(Object.keys(twoVoices).join()==='1'&&twoVoices[1].includes('声部 2'),'only the measure with a dropped voice is flagged');
   check(recognitionDraft(doc(measure(1,attrs()+note(192)+other))).summary!=='','a dropped voice remains reported');
   const high=flags(doc(measure(1,attrs()+note(192)+tone('B',9))+measure(2,note(192)+tone('B',4))));
   check(Object.keys(high).join()==='0'&&high[0].includes('和音の構成音'),'a dropped chord tone is flagged');
   const mark='<notations><articulations><accent/></articulations></notations>';
   const own=flags(doc(measure(1,attrs()+note(192)+tone('B',4,mark))+measure(2,note(192,mark)+tone('B',4,mark))));
   check(Object.keys(own).join()==='0'&&own[0].includes('accent'),'a mark held only by an added tone is flagged');
   const words='<direction><direction-type><words>dolce</words></direction-type><voice>2</voice></direction>';
   check(Object.keys(flags(doc(measure(1,attrs()+note(192)+tone('B',4))+measure(2,words+note(192))))).join()==='1','an instruction of another voice is flagged');
   const unreadable=flags(doc(measure(1,attrs()+note(192)+tone('B',4,'<notations><slide type="start"/></notations>'))+measure(2,note(192)+tone('B',4))));
   check(unreadable[0].includes('声部・和音')&&unreadable[1].includes('声部・和音'),'unreadable chords stay flagged');
   const same=(type,n=1)=>'<attributes><measure-style><measure-repeat type="'+type+'">'+n+'</measure-repeat></measure-style></attributes>';
   const cycle=(first,mark)=>doc(measure(1,attrs()+first)+measure(2,mark+first)+measure(3,same('stop','')+note(192)));
   for(const first of [note(192),note(192)+tone('B',4)]){
     const raw=cycle(first,same('start'));
     check(score(raw).music.attributes[1].pattern===1&&!Object.keys(flags(raw)).length,'a kept measure repeat needs no warning');
     check(flags(cycle(first,same('start',3)))[1].includes('measure-repeat'),'an unreadable measure repeat stays flagged');
   }
   const gr=(step,chord='')=>'<note><grace/>'+chord+'<pitch><step>'+step+'</step><octave>4</octave></pitch><type>eighth</type></note>';
   const finger=n=>'<notations><technical><fingering>'+n+'</fingering></technical></notations>';
   const say=(text,more='')=>'<direction><direction-type><words>'+text+'</words></direction-type>'+more+'</direction>';
   const move=(tag,d)=>'<'+tag+'><duration>'+d+'</duration></'+tag+'>';
   for(const [body,reason] of [
     [gr('A')+gr('B','<chord/>')+note(192),'装飾音の和音'],
     [note(192,finger(1))+tone('B',4,finger(3)),'fingering'],
     [note(192)+tone('B',4,'<notehead parentheses="yes">normal</notehead>'),'notehead'],
     [note(192,'<notehead>x</notehead>')+tone('B',4),'notehead'],
     [note(192)+tone('B',4,'<accidental parentheses="yes">natural</accidental>'),'accidental'],
     [note(192)+move('backup',96)+say('dolce')+move('forward',96),'拍の位置の移動'],
     [note(192)+move('backup',192)+say('x','<sound tempo="90"/>')+move('forward',192),'拍の位置の移動'],
     [note(96)+move('forward',96),'拍の位置の移動'],
     [note(192)+tone('B',4)+say('dolce'),'文字指示'],
     [say('dolce')+say('arco')+note(192)+tone('B',4),'文字指示'],
     [note(192)+tone('B',4)+'<direction><direction-type><words/></direction-type><sound tempo="90"/></direction>','速度'],
   ]){
     const raw=doc(measure(1,attrs()+body)+measure(2,note(192))),seen=flags(raw);
     check(Object.keys(seen).join()==='0'&&seen[0].includes(reason)&&recognitionDraft(raw).summary!=='','a loss stays reported: '+reason);
   }
   const kept=flags(doc(measure(1,attrs()+say('dolce','<sound tempo="90"/>')+note(96)+say('arco')+note(96)+'<note><chord/><pitch><step>B</step><octave>4</octave></pitch><duration>96</duration></note>')+measure(2,note(192))));
   check(!Object.keys(kept).length,'kept instructions need no warning');
   const back='<barline location="right"><repeat direction="backward" times="3"/></barline>';
   for(const body of [
     ...['×3','x3','3x','3回'].map(t=>note(192)+tone('B',4)+say(t)+back),
     note(192)+tone('B',4)+say('\u{1D10C}'),
     note(192,'<notations><arpeggiate default-x="-12"/></notations>')+tone('B',4,'<notations><arpeggiate default-x="-10"/></notations>'),
     note(192,'<notations><articulations><staccato/></articulations></notations>')+tone('B',4,'<notations><articulations><staccato placement="above"/></articulations></notations>'),
     note(192)+tone('B',4,'<stem>up</stem>'),
   ])check(!Object.keys(flags(doc(measure(1,attrs()+body)+measure(2,note(192))))).length,'no false alarm: '+body.slice(-150));
   // Drive partial adoption with the recognized chord and its own coverage.
   const before=create(score(doc(measure(1,attrs()+note(192))+measure(2,note(192))+measure(3,note(192))))),after=structuredClone(before);
   const mixed=doc(measure(1,attrs()+note(192)+tone('B',4))+measure(2,note(192)+other)+measure(3,note(192)));
   const heard=create(score(mixed));
   after.measures[0].events[0].chord=heard.measures[0].events[0].chord;
   const some=confirmedOnly(before,after,{global:[],local:recognitionCoverage({holds:[],boxes:{},report:[]},reviewRows(mixed)).local});
   check(some.adopted.join()==='1,3'&&some.next.measures[0].events[0].chord.length===1,'confirmed chord measures can be adopted alone');
 }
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
   const {studioCopy}=await import('/studio-copy.mjs');
   const temp=studioCopy(written);
   check(temp.moved>0&&!temp.text.includes('other-notation')&&written===xml(c),'T02 Studio detached copy and untouched original');
   const carry=projectVoices(indexMusic(temp.text)).music.bars[0][0];
   check(carry.tupletStyles[3][3]===2.5,'T02 relocated width');
   const altered=written.replace('kanade/tuplet-width','unknown/width');
   check(studioCopy(altered).unknown===1&&studioCopy(altered).text===altered,'T02 unknown notation stays intact');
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
   const {studioCopy}=await import('/studio-copy.mjs');
   b[4].mirror=true;
   const prepared=studioCopy(xml(c)),verify=project(indexMusic(prepared.text)).music;
   check(prepared.moved===2&&verify.bars[0][3].beam==='none'&&verify.bars[0][4].mirror,'T03 Studio private beam and mirror copy');
   check(out[0].pair==='start'&&out[1].pair==='stop'&&out[1].chord[0].p===38&&out[2].roll,'T01 chord tremolo in triplet');
   check(String(out[0].ratio)==='6,2'&&String(total(out))==='4,1'&&out[3].beam==='none','T03 nested pair length and break');
   check(JSON.stringify(spans(copy.bars))===JSON.stringify(spans(c.bars)),'T04 shared endpoints');
 }
 {
   const {laneAction}=await import('/voices.mjs');
   const {finishEdit}=await import('/document.mjs');
   const c=create(score(doc(measure(1,attrs()+note(12).repeat(16)))));
   const dlg=document.createElement('dialog');
   document.body.append(dlg);
   const press=(j,mode)=>{
     laneAction({c,u:{lane:1},at:0,j,op:'strokes',dlg,
       dialog:(_title,body)=>{dlg.innerHTML=body;dlg.showModal()},
       edit:fn=>{const before=structuredClone(c);fn();finishEdit(c,before)}});
     dlg.querySelector('button[value="'+mode+'"]').click();
   };
   press(0,'groups');press(0,'accel');press(4,'rit');
   const raw=xml(c),copy=projectVoices(indexMusic(raw)).music;
   check(copy.bars[0][0].fan==='accel'&&copy.bars[0][4].fan==='rit'&&
     raw.match(/fan="accel"/g)?.length===2&&raw.match(/fan="rit"/g)?.length===2,'X01 fan on each beam level');
   check(compareReturn(c,copy).differences.length===0,'X01 returned fan unchanged');
   const single=raw.replace('number="2" fan="accel"','number="2"');
   check(score(single).music.bars[0][0].fan==='accel','X01 accept first beam alone');
   const lost=raw.replaceAll(' fan="accel"','');
   const diff=compareReturn(c,score(lost).music);
   check(diff.differences.length===1&&diff.blocked.some(s=>s.includes('手修正')),'X01 dropped fan cannot overwrite a manual edit');
   for(const invalid of [single.replace('fan="accel"','fan="fast"'),
     raw.replace('number="2" fan="accel"','number="2" fan="rit"'),
     raw.replace('number="2" fan="accel"','number="1" fan="accel"'),
     raw.replace('number="1" fan="accel"','number="1"'),
     raw.replace('number="2">continue','number="2">end'),
     raw.replace('number="2">end','number="2">continue'),
     raw.replace('<beam number="2">continue</beam>',''),
     raw.replace('number="2">continue','number="2" fan="accel">continue')]){
     let rejected=false;
     try{score(invalid)}catch{rejected=true}
     check(rejected,'X01 reject a conflicting fan');
   }
   press(0,'plain');dlg.remove();
   check(!c.bars[0][0].fan&&c.bars[0][0].beam==='begin'&&c.bars[0][4].fan==='rit','X01 selective removal');
 }
 {
   const {setTrill,setTrillAlter}=await import('/trills.mjs');
   const {finishEdit}=await import('/document.mjs');
   const c=create(score(doc(measure(1,attrs()+note(48).repeat(4))+measure(2,note(48).repeat(4)))));
   const all=c.bars.flat(),before=structuredClone(c);
   setTrill([all[0]]);setTrill(all.slice(2,7));setTrillAlter(all,all[2],1);
   finishEdit(c,before);
   const raw=xml(c),back=projectVoices(indexMusic(raw)).music;
   check(!compareReturn(c,back).differences.length&&back.bars[1][2].trillPhase==='stop'&&
     back.bars[1][0].trillAlter===1,'E04 inclusive cross-measure wavy-line and explicit upper accidental');
   const line='<wavy-line type="stop" number="1"/>';
   const missing=raw.replace('<accidental-mark placement="above">sharp</accidental-mark>','');
   const diff=compareReturn(c,score(missing).music);
   check(diff.differences.length===5&&diff.blocked.filter(s=>s.includes('手修正')).length===5,'E04 Studio dropped auxiliary pitch protected');
   for(const bad of [raw.replace(line,''),raw.replace(line,'<wavy-line type="stop" number="2"/>'),
     raw.replace(line,line+line),raw.replace('placement="above"','placement="below"'),
     raw.replace('<trill-mark/>','<trill-mark start-note="upper"/>'),
     raw.replace(line,'<wavy-line type="stop" beats="6"/>'),
     raw.replace(/(<accidental-mark[\s\S]+?<\/note>)([\s\S]+?)<\/note>/,'$1$2<notations><ornaments><wavy-line/></ornaments></notations></note>'),
     raw.replace('<trill-mark/>',''),raw.replace('type="start" number="1"','type="continue" number="1"')]){
     let rejected=false;
     try{score(bad)}catch{rejected=true}
     check(rejected,'E04 refuse ambiguous trill lines');
   }
   const low=c.measures.flatMap(m=>(m.layers={2:newMeasure([tone(26,4),tone(26,4)],1,'4/4',false).events})[2]);
   setTrill(low,2);
   const poly=projectVoices(indexMusic(xml(c))).music;
   check(poly.bars[1][2].trillPhase==='stop'&&poly.attributes[0].layers[2][1].trillNumber===2&&
     poly.attributes[1].layers[2][1].trillPhase==='stop','E04 different voices and independent line numbers');
 }
 {
   const {ensemble,ensembleXML,changePart,stepPart,draftPart,restorePart}=await import('/ensemble.mjs');
   const raw=await (async()=>{
   const {tone,xml}=await import('/score.mjs');
   const {createScore}=await import('/document.mjs');
   const pitch=(step,oct=4)=>'<pitch><step>'+step+'</step><octave>'+oct+'</octave></pitch>';
   const n=(step,d,voice,staff,other='',chord=false,oct=4)=>'<note>'+(chord?'<chord/>':'')+pitch(step,oct)+'<duration>'+d+'</duration><voice>'+voice+'</voice><type>'+({1:'quarter',2:'half',4:'whole'})[d]+'</type><staff>'+staff+'</staff>'+other+'</note>';
   const clef='<clef number="1"><sign>G</sign><line>2</line></clef>';
   const attributes=(piano=false)=>'<attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time>'+(piano?'<staves>2</staves>'+clef+'<clef number="2"><sign>F</sign><line>4</line></clef>':clef+'<transpose><diatonic>-1</diatonic><chromatic>-2</chromatic></transpose>')+'</attributes>';
   const backup='<backup><duration>4</duration></backup>';
   const measure=(j,s)=>'<measure number="'+j+'">'+s+'</measure>';
   const other='<notations><other-notation type="single">unknown &amp; unchanged</other-notation></notations>';
   const keyboard=measure(1,attributes(true)+n('C',1,1,1)+n('E',1,1,1,other,true)+n('D',1,1,1)+n('F',2,1,1)+backup+n('G',2,5,2,'',false,2)+n('B',2,5,2,'',false,2))+measure(2,n('A',4,1,1)+backup+n('D',4,5,2,'',false,3));
   const winds=measure(1,attributes()+n('E',2,1,1)+n('B',2,1,1))+measure(2,n('D',4,1,1));
   return '<score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Piano</part-name></score-part><score-part id="P2"><part-name>Clarinet</part-name></score-part></part-list><part id="P1">'+keyboard+'</part><part id="P2">'+winds+'</part></score-partwise>';
  })();
   const session=ensemble(raw);
   check(session.sheets.length===3&&session.sheets[1].clefs[0]&&!session.sheets[2].clefs[0]&&session.records.size===11,'T12 grand staff and independent part');
   check(ensembleXML(session)===raw,'T12 source unchanged');
   const dd=doc(measure(1,attrs()+note(96).repeat(2)).replaceAll('<step>G','<step>D'));
   const natural=ensemble(dd);
   changePart(natural,0,29,1);
   const dxml=ensembleXML(natural);
   const after=ensemble(dxml);
   check(after.records.get(1).t.a===0&&after.records.get(1).el.querySelector('accidental')?.textContent==='natural'&&
     !natural.records.get(1).el.querySelector('accidental'),'T12 ensemble accidental cancellation and immutable original');
   stepPart(natural);
   check(ensembleXML(natural)===dd,'T12 ensemble undo accidental cancellation');
   const {studioCopy}=await import('/studio-copy.mjs');
   check(studioCopy(raw).unknown===1&&studioCopy(raw).text===raw,'T12 raw unknown notation protected');
   const {ensembleGraphic}=await import('/ensemble-view.mjs');
   const {ensemblePlan}=await import('/ensemble-play.mjs');
   {
   const {changeStaff,editable}=await import('/ensemble.mjs');
   const grandAttrs=attrs().replace('<clef>','<staves>2</staves><clef number="1">')
     .replace('</attributes>','<clef number="2"><sign>F</sign><line>4</line></clef></attributes>');
   const backup='<backup><duration>192</duration></backup>';
   const run=Array.from({length:8},(_,k)=>note(24,'<voice>1</voice><type>eighth</type><staff>'+(k%2?2:1)+
     '</staff><beam number="1">'+(k===0?'begin':k===7?'end':'continue')+'</beam>').replace('<step>G','<step>'+(k%2?'C':'E'))).join('');
   const hand=doc(measure(1,grandAttrs+run+backup+note(192,'<voice>5</voice><type>whole</type><staff>2</staff>').replace('<octave>4','<octave>2')));
   const bimanual=ensemble(hand),before=ensemblePlan(bimanual,0,0);
   const drawing=ensembleGraphic(bimanual,0,1);
   const toSvg=text=>new DOMParser().parseFromString(text,'image/svg+xml');
   const cy=svg=>+toSvg(svg).querySelector('[data-pick="1"]').getAttribute('cy');
   check(!/NaN|undefined|未入力/.test(drawing)&&toSvg(drawing).querySelector('[data-cross]')&&before.sounds.length===9,'T12 beam over two staves');
   changeStaff(bimanual,1,'1');
   check(cy(ensembleGraphic(bimanual,0,1))<cy(drawing),'T12 cross-staff hit follows note');
   const shifted=ensembleXML(bimanual);
   const samePart=ensemble(shifted);
   check(samePart.records.get(1).display==='1'&&JSON.stringify(ensemblePlan(samePart,0,0))===JSON.stringify(before),'T12 staff moves do not transfer voice ownership');
   stepPart(bimanual);
   check(ensembleXML(bimanual)===hand,'T12 undo staff change');
   const changed=restorePart(hand,draftPart(bimanual));
   stepPart(changed,true);
   check(ensembleXML(changed)===shifted,'T12 restore staff change');
   const {default:signs}=await import('/signs.mjs'),paths=Object.fromEntries(Object.entries(signs).map(([k,v])=>[k,v[4]]));
   const accidentalTrial=ensemble(hand);
   changePart(accidentalTrial,1,29,1);
   changePart(accidentalTrial,2,29,0);
   changeStaff(accidentalTrial,2,'2');
   const view=ensembleGraphic(accidentalTrial,0,2);
   check(view.includes(paths.sharp)&&view.includes(paths.natural),'T12 accidental state follows the displayed staff');
   const unrelated=(note(24).replace('</step>','</step><alter>1</alter>')+
     '<attributes><clef><sign>F</sign><line>4</line></clef></attributes>'+note(24)+note(144)).replaceAll('<step>G','<step>D');
   const orchestra=hand.replace('</part-list>','<score-part id="P2"><part-name>Extra</part-name></score-part></part-list>')
     .replace('</score-partwise>','<part id="P2">'+measure(1,attrs()+unrelated)+'</part></score-partwise>');
   const otherView=ensembleGraphic(ensemble(orchestra),0,1);
   check(otherView.includes(paths.natural),'T12 unrelated inline clef preserves cancellation during cross-staff beaming');
   const end=doc(measure(1,attrs()+note(192)+'<attributes><clef><sign>F</sign><line>4</line></clef></attributes>')+measure(2,note(192)));
   const viewport=toSvg(ensembleGraphic(ensemble(end),0,0)).documentElement;
   const staff=viewport.querySelector('[data-end-clef="F"]')?.closest('svg');
   check(staff&&+staff.getAttribute('x')+ +staff.getAttribute('width')<=+viewport.getAttribute('width'),
     'T12 ensemble viewport includes the end clef and final barline');
   const pair=end.replace('</part-list>','<score-part id="P2"><part-name>Other</part-name></score-part></part-list>')
     .replace('</score-partwise>','<part id="P2">'+measure(1,attrs()+note(192))+measure(2,note(192))+'</part></score-partwise>');
   const pairView=toSvg(ensembleGraphic(ensemble(pair),0,0)).documentElement;
   const ends=[...pairView.querySelectorAll('svg')].map(staff=>+staff.getAttribute('x')+ +staff.getAttribute('width'));
   check(ends.length===2&&ends[0]===ends[1]&&ends[0]<=+pairView.getAttribute('width'),
     'T12 shared right barline when only the first part has an end clef');
   const second=note(192,'<voice>2</voice>');
   const sparse=ensemble(doc(measure(1,attrs()+second)+measure(2,note(192,'<voice>1</voice>')+backup+second)));
   check(sparse.sheets[0].measures[0].events[0].slot&&ensemblePlan(sparse,0,1).sounds.length===3,'T12 voice 1 enters after voice 2');
   for(const mark of ['hammer-on','pull-off','harmonic']){
     const el=new DOMParser().parseFromString('<note><pitch/><notations><technical><'+mark+'/></technical></notations></note>','application/xml').documentElement;
     check(!editable({...session.records.get(0),el}),'T12 linked '+mark+' protected');
   }
   }
   const svg=new DOMParser().parseFromString(ensembleGraphic(session,0,4),'image/svg+xml');
   check(!svg.querySelector('parsererror')&&svg.querySelectorAll('[data-brace]').length===1,'T12 paired staves');
   const cx=i=>svg.querySelector('[data-pick="'+i+'"]').getAttribute('cx');
   check(cx(0)===cx(4)&&cx(4)===cx(8)&&cx(2)!==cx(4),'T12 exact attack columns');
   const audio=ensemblePlan(session,0,1,session.sheets,60);
   check(audio.seconds===8&&audio.starts[1]===4&&audio.sounds.length===11&&audio.sounds.filter(v=>v[0]===0).length===4,'T12 ensemble clock');
   check(audio.sounds.some(v=>v[0]===0&&Math.abs(v[1]-293.66477)<.0001),'T12 transposed clarinet');
   const left=ensemblePlan(session,0,0,[session.sheets[1]],60);
   check(left.sounds.length===2&&Math.abs(left.sounds[0][1]-97.99886)<.0001,'T12 solo bass clef');
   changePart(session,1,31,1);changePart(session,4,19,-1);
   const copy=ensemble(ensembleXML(session));
   check(copy.records.get(1).t.p===31&&copy.records.get(1).t.a===1&&copy.records.get(4).t.p===19&&copy.records.get(4).t.a===-1,'T12 selected chord member and staff 2');
   check(copy.index.parts[1].isEqualNode(session.index.parts[1])&&copy.index.doc.querySelector('other-notation').textContent==='unknown & unchanged','T12 unchanged other part and unknown mark');
   // Generate an independent archive, including an unknown binary member
   // after the score to exercise central-directory offset changes.
   const {musicText,editedMxl}=await import('/mxl.mjs');
   const zip=async method=>{
     const encoder=new TextEncoder(),locals=[],central=[];
     let offset=0;
     const items=[['META-INF/container.xml','<container><rootfiles><rootfile full-path="score.xml"/></rootfiles></container>'],
       ['score.xml',raw],['extra.bin',new Uint8Array([15,231,2,0,1])]];
     for(const [file,body] of items){
       const path=encoder.encode(file),data=typeof body==='string'?encoder.encode(body):body;
       const packed=method?new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()):data;
       let crc=-1;
       for(const v of data){
         crc^=v;
         for(let i=0;i<8;i++)crc=(crc>>>1)^(crc&1?0xedb88320:0);
       }
       const header=new DataView(new ArrayBuffer(30)),entry=new DataView(new ArrayBuffer(46));
       header.setUint32(0,0x04034b50,true);header.setUint16(4,20,true);header.setUint16(8,method,true);
       header.setUint32(14,~crc,true);header.setUint32(18,packed.length,true);header.setUint32(22,data.length,true);
       header.setUint16(26,path.length,true);
       entry.setUint32(0,0x02014b50,true);entry.setUint16(4,20,true);
       new Uint8Array(entry.buffer).set(new Uint8Array(header.buffer,4),6);entry.setUint32(42,offset,true);
       locals.push(header,path,packed);central.push(entry,path);offset+=30+path.length+packed.length;
     }
     const end=new DataView(new ArrayBuffer(22));
     end.setUint32(0,0x06054b50,true);end.setUint16(8,3,true);end.setUint16(10,3,true);
     end.setUint32(12,new Blob(central).size,true);end.setUint32(16,offset,true);
     return new Blob([...locals,...central,end]);
   };
   for(const method of [0,8]){
     const file=await zip(method),changed=await editedMxl(file,ensembleXML(session));
     check(await musicText(file)===raw&&await musicText(changed)===ensembleXML(session),'T12 retained archive and edited copy');
     const extra=async file=>{
       const d=new DataView(await file.arrayBuffer());
       const start=d.getUint32(d.byteLength-6,true);
       const entry=d.byteLength-22-46-9;
       const offset=d.getUint32(entry+42,true);
       check(d.getUint32(offset,true)===0x04034b50,'T12 extra entry location');
       return String(new Uint8Array(d.buffer,offset,start-offset));
     };
     check(await extra(file)===await extra(changed),'T12 MXL extra member unchanged');
   }
   stepPart(session);
   const reopened=restorePart(raw,draftPart(session));
   check(reopened.changes.size===1&&reopened.records.get(4).t.a===0,'T12 restore undo');
   stepPart(reopened,true);
   check(ensembleXML(reopened)===ensembleXML(copy),'T12 restore redo');
   const {ensembleUI,saveEnsemble}=await import('/ensemble-ui.mjs');
   const storage=await import('/storage.mjs');
   const db=await storage.openLibrary(),io=fn=>storage.io(db,fn);
   const c={id:'Piano',title:'Piano',measures:[{xmlLink:{hash:'abc'}}]};
   const dlg=document.createElement('dialog'),box=document.createElement('div');
   document.body.append(dlg);dlg.append(box);dlg.showModal();
   const setup=()=>ensembleUI({box,file:new Blob([raw]),raw,c,io});
   const press=async op=>{
     box.querySelector('[data-ensemble="'+op+'"]').click();
     while(box.inert)await new Promise(done=>setTimeout(done,5));
   };
   await setup();
   const menu=box.querySelector('[name=note]');
   menu.value=4;menu.dispatchEvent(new Event('change',{bubbles:true}));
   box.querySelector('[name=alter]').value=-1;
   await press('change');
   check(box.querySelector('[name=status]').textContent.includes('変更 1音'),'T12 alter lower staff in dialog');
   await press('undo');await setup();await press('redo');
   check(box.querySelector('[name=note]').value==='4'&&box.querySelector('[name=alter]').value==='-1','T12 redo after IndexedDB reopen');
   let conflict=false;
   try{await saveEnsemble(io,['ensemble',c.id,'abc'],null,session)}catch{conflict=true}
   check(conflict,'T12 stale tab cannot overwrite ensemble edits');
   dlg.close();dlg.remove();db.close();
 }
 {
   const {ensemble,ensembleXML,changePart,draftPart,restorePart}=await import('/ensemble.mjs');
   const {ensemblePlan}=await import('/ensemble-play.mjs');
   const {ensembleGraphic}=await import('/ensemble-view.mjs');
   const {studioWarnings}=await import('/exchange-ui.mjs');
   const header=attrs().replace('<clef>','<staves>2</staves><clef number="1">')
      .replace('</attributes>','<clef number="2"><sign>G</sign><line>2</line></clef></attributes>');
   const kind=role=>'<staff-details number="1"><staff-type>'+role+'</staff-type><staff-size>75</staff-size></staff-details>';
   const top=note(192,'<voice>1</voice><staff>1</staff>');
   const low=note(192,'<voice>5</voice><staff>2</staff>').replace('<step>G','<step>C');
   const backup='<backup><duration>192</duration></backup>';
   const raw=doc(measure(1,header.replace('</attributes>',kind('ossia')+'</attributes>')+low)+
     measure(2,top+backup+low)+measure(3,'<attributes>'+kind('regular')+'</attributes>'+top+backup+low));
   const src=indexMusic(raw),main=project(src),c=create(main);
   check(main.lane==='[0,"2","5"]','X02 select complete regular staff below an ossia');
   await linkSource(c,new Blob([raw]),main);
   const original=ensemble(raw),[alt,regular]=original.sheets;
   const keys=options=>ensemblePlan(original,0,2,undefined,60,options).sounds.map(([,hz])=>Math.round(69+12*Math.log2(hz/440)));
   check(ensembleGraphic(original,1,0).includes('代替譜')&&!ensembleGraphic(original,2,0).includes('代替譜'),
     'X02 role changes with the barline');
   check(String(keys())==='60,60,67,60'&&String(keys({replacements:[[alt,regular]]}))==='60,67,67,60',
     'X02 silent bar keeps its original, ossia swaps without doubling, third bar restores both regular staves');
   changePart(original,1,33,0);
   const recovered=restorePart(raw,draftPart(original));
   const copy=ensembleXML(recovered);
   check(copy.includes(kind('ossia'))&&copy.includes(kind('regular'))&&
     ensemble(copy).records.get(1).t.p===33&&ensemble(raw).records.get(1).t.p===32,
     'X02 source size, type, pitch, and role history');
   const lost=project(indexMusic(raw.replace(kind('ossia'),'').replace(kind('regular'),'')),main.lane).music;
   check(studioWarnings(c,src).includes('代替譜')&&compareReturn(c,lost).blocked.some(v=>v.includes('代替譜'))&&
     compareReturn(c,main.music).blocked.length===0,'X02 protect staff changes in an unselected lane after Studio');
   for(const invalid of [raw.replace('ossia','invented'),raw.replace(kind('ossia'),kind('ossia')+kind('regular')),
     raw.replace(kind('ossia'),kind('ossia').replace('number="1"','number="3"')),
     raw.replace('<staves>2</staves>','<staves>1</staves>'),
     raw.replace(kind('ossia'),'<staff-type>ossia</staff-type>'),
     raw.replace(backup,backup+'<attributes>'+kind('cue')+'</attributes>')]){
     let refused=false;
     try{ensemble(invalid)}catch{refused=true}
     check(refused,'X02 reject ambiguous staff purposes');
   }
 }
}
try{await exercise();document.body.textContent='MusicXML OK'}
catch(e){document.body.textContent=e.message+'\n'+e.stack}
