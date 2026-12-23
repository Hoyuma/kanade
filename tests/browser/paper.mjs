// Runs in a page: reads exported MusicXML with the app's own reader and says
// what sounds, so that the test can lay it beside the piece it came from.
import {indexMusic,projectVoices} from '/exchange.mjs';
const get=(e,k)=>e?.querySelector(k)?.textContent;
for(const {name,xml} of await (await fetch('/scores')).json()){
 const index=indexMusic(xml),notes=[],wrong=[];
 for(const [p,part] of index.parts.entries()){
   const t=part.querySelector('transpose'),shift=t?+get(t,'chromatic')+12*(+get(t,'octave-change')||0):0,strokes=new Map([...index.doc.querySelectorAll('part-list > score-part')][p].querySelectorAll('score-instrument').values().map(e=>[e.id,get(e,'instrument-name')])),starts=[0];
   let beats,type;for(const m of part.querySelectorAll(':scope > measure')){beats=+get(m,'time > beats')||beats;type=+get(m,'time > beat-type')||type;starts.push(starts.at(-1)+beats*4/type)}
   const held=new Map();
   for(const e of index.events){
     if(e.p!==p||e.el.querySelector(':scope > rest'))continue;
     const sound=e.el.querySelector('unpitched')?strokes.get(e.el.querySelector('instrument').id):12*(+get(e.el,'pitch > octave')+1)+{C:0,D:2,E:4,F:5,G:7,A:9,B:11}[get(e.el,'pitch > step')]+e.alter+shift;
     const at=starts[e.i]+e.onset[0]/e.onset[1],len=e.duration[0]/e.duration[1],key=e.lane+sound;
     if(e.ties.includes('stop')){const h=held.get(key);if(!h)wrong.push('結ばれない音 '+e.i);else{h[2]+=len;if(!e.ties.includes('start'))held.delete(key);continue}}
     const n=[p,at,len,sound];notes.push(n);if(e.ties.includes('start'))held.set(key,n);
   }
 }
 const readable=[];for(const lane of index.lanes.keys())try{projectVoices(index,lane)}catch(e){readable.push(lane+' '+e.message)}
 await fetch('/result',{method:'POST',body:JSON.stringify({name,notes,wrong,readable,bars:index.parts.map(p=>p.querySelectorAll(':scope > measure').length),lanes:index.lanes.size})});
}
await fetch('/result',{method:'POST',body:'"done"'});
