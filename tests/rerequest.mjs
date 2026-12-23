import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createScore,validate,hydrate} from '../app/document.mjs';
import {jobBase,requestSpec,reviewCoverage} from '../app/jobs.mjs';
import {prepareReview,recordReview,includeEarlierReview} from '../app/rehearsal.mjs';
import {pendingChecks,settleCheck} from '../app/checks.mjs';

const n=(p,d=4)=>({p,d,r:false,a:0,art:'',dyn:'',finger:''}),h='b'.repeat(64);
const boxes=Object.fromEntries([0,1,2,3].map(i=>[i,{page:1,x:.1+i*.2,y:.1,w:.2,h:.1}]));
function start(){
 const c=createScore({title:'S',part:'p',genre:'g',concert:'c',bass:false,bars:[[n(30),n(31)]]});
 Object.assign(c,{sourceId:'s-1',sourceHash:h,file:{name:'a.pdf',size:9}});return validate(c);
}
// One reading: pitches per measure and the measures it is unsure about.
async function read(c,pitches,holds,reason='拍数が合いません'){
 const spec=requestSpec({id:'job-'+crypto.randomUUID(),song:c.id,version:'s-1',hash:h,revision:'r',base:await jobBase(c),op:'transcribe',pages:'',targets:[],context:''});
 const p={bars:pitches.map(b=>b.map(x=>n(x))),numbers:pitches.map((_,i)=>String(i+1)),meters:pitches.map(()=>'4/4'),clefs:pitches.map(()=>false),measureIds:pitches.map(()=>undefined),attributes:pitches.map(()=>({})),bass:false};
 const data={report:holds.map(i=>'第 '+(i+1)+' 小節 '+reason),holds,boxes};
 const next=await prepareReview(c,{spec,state:'done'},p,data),coverage=reviewCoverage(data,pitches.length);
 coverage.global=[];
 includeEarlierReview(coverage,c,next);
 return recordReview(next,spec,{id:spec.id,attempt:1,hash:h,remote:false,resultHash:h,editionHash:h,draft:null},coverage,true);
}
const open=c=>pendingChecks(c).filter(p=>!p.frameOnly).map(p=>[p.i+1,p.reasons]);
const music=c=>c.bars.map(b=>b.map(e=>e.p).join(',')).join(' ');

test('A later request replaces open questions and never piles them up',async()=>{
 let c=await read(start(),[[30,31],[32,33],[34,35],[36,37]],[1,2]);
 assert.deepEqual(open(c),[[2,['拍数が合いません']],[3,['拍数が合いません']]]);
 // The person settles measure 2. Measure 3 is left open.
 c=hydrate(structuredClone(c));settleCheck(c,1);validate(c);
 c=await read(c,[[30,31],[32,30],[34,30],[36,37]],[1,3],'タイを確認してください');
 // 2 stays as approved and is not asked again, 3 is read anew without doubt.
 assert.equal(music(c),'30,31 32,33 34,30 36,37');
 assert.deepEqual(open(c),[[4,['タイを確認してください']]]);
 for(let k=0;k<3;k++)c=await read(c,[[30,31],[32,30],[34,30],[36,37]],[3],'タイを確認してください');
 assert.deepEqual(open(c),[[4,['タイを確認してください']]]);
});
test('An edit by hand keeps its open question, once',async()=>{
 let c=await read(start(),[[30,31],[32,33],[34,35],[36,37]],[1]);
 c=hydrate(structuredClone(c));c.bars[1][0].p=20;c.bars[1][0].manual=true;validate(c);
 for(let k=0;k<2;k++)c=await read(c,[[30,31],[32,33],[34,35],[36,37]],[]);
 assert.equal(c.bars[1][0].p,20);
 assert.deepEqual(open(c),[[2,['前回未確認 ・ 拍数が合いません']]]);
});
