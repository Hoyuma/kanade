import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createScore,finishEdit,validate,record,readRecord} from '../app/document.mjs';
import {collect,label,splitFrame,mergeFrames,skipFrame,linkFrame,shapeFrame,addFrame,joinable,deleteFrame,confirmPage,barLines} from '../app/frames.mjs';
import {region,onPage} from '../app/alignment.mjs';

const n=(p,d,x={})=>({p,d,r:false,a:0,art:'',dyn:'',finger:'',...x});
// Frames as detected: [page, row, x, width] per measure. null has no frame.
function song(frames,count=frames.length){
 const c=createScore({title:'S',part:'p',genre:'g',concert:'c',bass:false,bars:Array.from({length:count},(_,i)=>[n(30+i%7,4),n(31,4)])});
 c.sourceId='s-x';c.sourceHash='a'.repeat(64);
 frames.forEach((f,i)=>{if(f)c.measures[i].regions=[region({page:f[0],x:f[2],y:f[1]*.2,w:f[3],h:.1},'manual')]});
 return validate(c);
}
const row=(page,r,k,at=.1,w=.2)=>Array.from({length:k},(_,i)=>[page,r,at+i*w,w]);
const shown=(c,page)=>collect(c).filter(f=>!page||f.r.page===page).map(label).join(' ');
const pitches=c=>c.measures.map(m=>m.events.map(e=>e.r?'z':e.p).join(',')).join(' ');
function edited(c,change){const before=structuredClone({measures:c.measures,notes:c.notes,bass:c.bass});const r=change();finishEdit(c,before);return r}

test('A missed bar line: only the frames move on, a gap at the page end takes it up',()=>{
 // Six measures, but the scan saw five frames on page 1. Page 2 starts at 7.
 const c=song([...row(1,1,3),...row(1,2,2),null,...row(2,1,2)]),music=pitches(c);
 edited(c,()=>splitFrame(c,1,.4));
 assert.equal(shown(c),'1 2 3 4 5 6 7 8');assert.equal(pitches(c),music);
});
test('Without a gap the frames move on to the end, and a measure is added',()=>{
 const c=song([...row(1,1,3),...row(2,1,2)]);
 assert.equal(edited(c,()=>splitFrame(c,0,.2)).lost,1);
 assert.equal(shown(c),'1 2 3 4 5 6');assert.equal(c.measures.length,6);
});
test('Split the frame together with the edited measure',()=>{
 const c=song(row(1,1,3));
 edited(c,()=>splitFrame(c,1,.4,{music:true}));
 assert.equal(shown(c),'1 2 3 4');assert.equal(pitches(c),'30,31 31,z 31,z 32,31');
 assert.ok(Math.abs(c.measures[2].regions[0].x-.4)<1e-9);
});
test('A false bar line: frames join alone on the page, or with the measures',()=>{
 const make=()=>song([...row(1,1,3),...row(1,2,2),...row(2,1,2)]);
 const c=make(),music=pitches(c);
 edited(c,()=>mergeFrames(c,[0,1]));
 assert.equal(shown(c,1),'1 2 3 4');assert.equal(shown(c,2),'6 7');assert.equal(pitches(c),music);
 const all=make();edited(all,()=>mergeFrames(all,[0,1],{scope:'all'}));assert.equal(shown(all,2),'5 6');
 const d=make();edited(d,()=>mergeFrames(d,[0,1],{music:true}));
 assert.equal(shown(d),'1 2 3 4 5 6');assert.equal(d.measures.length,6);assert.equal(d.measures[0].regions[0].w.toFixed(3),'0.400');
 assert.equal(joinable(collect(c),[1,2]),false);assert.throws(()=>mergeFrames(make(),[2,3]),/同じ段/);
});
test('Leave out a blank part of the page, alone, with a shift, or with its measure',()=>{
 const make=()=>song(row(1,1,4));
 const a=make();edited(a,()=>skipFrame(a,1));assert.equal(shown(a),'1 余白 3 4');
 const back=readRecord(JSON.parse(JSON.stringify(record(a))));assert.equal(shown(back),'1 余白 3 4');
 const b=make();edited(b,()=>skipFrame(b,1,'shift'));assert.equal(shown(b),'1 余白 2 3');assert.equal(b.measures.length,4);
 const d=make();edited(d,()=>skipFrame(d,1,'music'));assert.equal(shown(d),'1 余白 2 3');assert.equal(d.measures.length,3);
 edited(d,()=>linkFrame(d,1,1,true));assert.equal(shown(d),'1 2 3 ？'.replace(' ？',''));
 assert.equal(d.skips,undefined);
});
test('Link by number, with the frames behind it, and show a clash',()=>{
 const c=song([...row(1,1,3),null,null]);
 edited(c,()=>linkFrame(c,1,2,true));assert.equal(shown(c),'1 3 4');
 edited(c,()=>linkFrame(c,1,3));
 assert.equal(shown(c),'1 4 4');assert.deepEqual(collect(c).map(f=>f.clash),[false,true,true]);
});
test('A long rest is one frame and stays one through a shift',()=>{
 const c=song([...row(1,1,2),null,null,...row(1,2,2)],6);
 const z=[{p:30,d:8,r:true,a:0,art:'',dyn:'',finger:''}];
 for(const i of [1,2,3]){c.measures[i].events=z.map(e=>({...e,id:'n-z'+i}));c.measures[i].regions=structuredClone(c.measures[1].regions)}
 c.measures[1].restSpan=3;validate(c);
 assert.equal(shown(c),'1 2–4 5 6');
 edited(c,()=>splitFrame(c,0,.2,{music:true}));
 assert.equal(shown(c),'1 2 3–5 6 7');
 assert.throws(()=>splitFrame(c,2,.4,{music:true}),/長休符/);
});
test('Moving a side moves the neighbour, and an added frame gets an empty measure',()=>{
 const c=song(row(1,1,3)),f=collect(c)[1].r;
 edited(c,()=>shapeFrame(c,1,{...f,w:f.w+.05}));
 assert.ok(Math.abs(c.measures[2].regions[0].x-.55)<1e-9);assert.ok(Math.abs(c.measures[2].regions[0].w-.15)<1e-9);
 const d=song([row(1,1,1)[0],[1,1,.5,.2]]);
 edited(d,()=>addFrame(d,{page:1,x:.3,y:.2,w:.2,h:.1},'blank'));
 assert.equal(shown(d),'1 2 3');assert.equal(pitches(d),'30,31 z 31,31');
 edited(d,()=>deleteFrame(d,1));assert.equal(shown(d),'1 3');
});
test('Marks on the print stay on the page, marks on the music stay with the note',()=>{
 const c=song(row(1,1,3));
 c.notes=['source','edit'].map((layer,k)=>({id:'a-'+k,measureId:c.measures[2].id,u:.5,v:0,text:'x',color:0,bpm:76,layer}));
 const spot=a=>a.page?a.u:onPage(c.measures.find(m=>m.id===a.measureId).regions,a).x,was=spot(c.notes[0]);
 edited(c,()=>mergeFrames(c,[0,1]));
 assert.equal(c.notes[0].measureId,c.measures[1].id);assert.ok(Math.abs(spot(c.notes[0])-was)<1e-9);
 assert.equal(c.notes[1].measureId,c.measures[2].id);
 edited(c,()=>deleteFrame(c,1));
 assert.equal(c.notes[0].page,1);assert.ok(Math.abs(spot(c.notes[0])-was)<1e-9);
});
test('Unconfirmed frames stay unconfirmed until they are used',()=>{
 const c=song(row(1,1,3));
 for(const m of c.measures){m.candidates=m.regions.map(r=>({...r,origin:'yui',manual:false}));m.regions=[]}
 edited(c,()=>splitFrame(c,0,.2,{music:true}));
 assert.deepEqual(c.measures.map(m=>[m.regions.length,m.candidates.length]),[[1,0],[1,0],[0,1],[0,1]]);
 edited(c,()=>confirmPage(c,1));assert.ok(c.measures.every(m=>m.regions.length===1&&!m.candidates.length));
});
test('Find the bar line inside a frame, not the stem beside it',()=>{
 const w=400,h=200,data=new Uint8ClampedArray(w*h*4).fill(255),dot=(x,y)=>data.fill(0,(y*w+x)*4,(y*w+x)*4+3);
 for(let k=0;k<5;k++)for(let x=20;x<380;x++)dot(x,80+k*10);
 for(let y=80;y<=120;y++)dot(200,y);
 for(let y=70;y<=122;y++)dot(100,y);
 for(let y=116;y<=124;y++)for(let x=90;x<100;x++)dot(x,y);
 const lines=barLines({width:w,height:h,data},region({page:1,x:.05,y:.1,w:.9,h:.8,staffTop:.4,staffSpace:.05}));
 assert.equal(lines.length,1);assert.ok(Math.abs(lines[0]-.5)<.01);
});
