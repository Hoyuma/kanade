import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createScore,readRecord,validate} from '../app/document.mjs';
import {study} from '../app/score.mjs';
import {region} from '../app/alignment.mjs';
import {jobBase} from '../app/jobs.mjs';
import {describeMeasures} from '../app/ai-edits.mjs';
import {pendingChecks,settleCheck,setRequest,requestTargets,surroundings} from '../app/checks.mjs';

const hash='a'.repeat(64);
function score(){
 const c=createScore({title:'t',part:'p',genre:'g',concert:'c',bass:false,bars:study(false,false,6)});
 c.sourceId='s-1';c.sourceHash=hash;
 c.measures.forEach((m,i)=>{if(i<4)m.candidates=[region({page:1,x:.1+i*.2,y:.1,w:.2,h:.1},'yui')]});
 c.measures[0].recognition={id:'job',attempt:1,hash,remote:false,resultHash:hash,editionHash:hash,
   audit:{source:'s-1',revision:'r',base:hash,summary:'s',global:[],groups:[{reason:'拍数が合いません',ids:[c.measures[1].id]}],unverified:true,seen:[]}};
 const n=c.measures[2].events.find(n=>!n.r);
 c.measures[2].review={decision:'new',job:'job',version:'s-1',revision:'r',changes:[{id:n.id,from:[n.p,n.a],to:[n.p+1,0]}]};
 return validate(c);
}
test('one decision closes the frame, the finding and the proposal of a measure',()=>{
 const c=score();
 assert.deepEqual(pendingChecks(c).map(p=>[p.i,p.frameOnly]),[[0,true],[1,false],[2,false],[3,true]]);
 settleCheck(c,1);
 assert.equal(c.measures[1].regions.length,1);
 assert.ok(c.measures[0].recognition.audit.seen.includes(c.measures[1].id));
 const p=c.measures[2].review.changes[0];
 assert.throws(()=>settleCheck(c,0,{accept:true}));
 settleCheck(c,2,{accept:true});
 assert.equal(c.measures[2].events.find(n=>n.id===p.id).p,p.to[0]);
 assert.deepEqual(pendingChecks(c).map(p=>p.i),[0,3]);
 validate(c);
});
test('a written instruction holds the measure, travels with the score and leaves the music alone',async()=>{
 const c=score(),base=await jobBase(c);
 setRequest(c,4,' 2拍目はミ♭ ');
 assert.equal(await jobBase(c),base);
 assert.equal(pendingChecks(c).at(-1).request,'2拍目はミ♭');
 const {musicxml,...stored}={...c,musicxml:''};
 assert.equal(readRecord({...JSON.parse(JSON.stringify(stored)),musicxml:''}).measures[4].request,'2拍目はミ♭');
 assert.equal(describeMeasures(c,5,5)[0].userRequest,'2拍目はミ♭');
 const [t]=requestTargets(c);
 assert.equal(t.index,4);assert.ok(t.kinds.includes('音高')&&t.kinds.includes('臨時記号'));
 assert.deepEqual(requestTargets(c,[t]),[]);
 settleCheck(c,4);
 assert.equal(c.measures[4].request,undefined);
 c.measures[4].request='x'.repeat(501);
 assert.throws(()=>validate(c));
});
test('the surroundings stay on the page and contain the frame',()=>{
 for(const r of [{page:1,x:0,y:0,w:.1,h:.1},{page:2,x:.9,y:.92,w:.1,h:.08},{page:1,x:0,y:.2,w:1,h:.1}]){
   const {box,frame}=surroundings(r);
   assert.ok(box.x>=0&&box.y>=0&&box.x+box.w<=1+1e-9&&box.y+box.h<=1+1e-9);
   assert.ok(Math.abs(box.x+frame.x*box.w-r.x)<1e-9&&Math.abs(frame.w*box.w-r.w)<1e-9);
 }
});
