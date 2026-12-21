import test from 'node:test';
import assert from 'node:assert/strict';
import {createScore,record,readRecord,validate,hydrate} from '../app/document.mjs';
import {study} from '../app/score.mjs';
import {detect,assignBoxes,padded} from '../app/reader.mjs';
import {pageLine,pageNote,pageMarks,bindPageInk} from '../app/page-ink.mjs';
import {jumpMatches,locations} from '../app/navigator.mjs';
import {layout,prefixGlyphs} from '../app/system.mjs';
import {pdfDocument} from '../app/annotated-pdf.mjs';
import {region,fragments,reflowFragments,inRow,storedU,onPage} from '../app/alignment.mjs';
import {allowPen,captureInk} from '../app/ink.mjs';
import * as paper from '../app/paper.mjs';

function fixture(){
 const c=createScore({title:'Test',part:'vn',genre:'test',concert:'A',bars:study(false,true,1),bass:false});
 c.sourceId='prev';c.sourceHash='a'.repeat(64);
 return c;
}
function scan(tops=[100,300]){
 const width=1000,height=500,data=new Uint8ClampedArray(width*height*4).fill(255);
 for(const top of tops)for(let x=40;x<=960;x++)for(let y=top;y<=top+40;y++){
   if([40,340,650,960].includes(x)||y%10===0)data.fill(0,(y*width+x)*4,(y*width+x)*4+3);
 }
 return detect({width,height,data},1);
}

test('Reader detects two systems, preserves manual geometry and keeps display padding out of coordinates',()=>{
 const boxes=scan(),c=fixture();
 assert.equal(boxes.length,6);
 assert.equal(boxes[2].staffTop,.2);assert.equal(boxes[3].staffTop,.6);
 const manual=region({...boxes[0],x:.05});
 c.measures[0].regions=[manual];
 assignBoxes(c,0,boxes,false);
 assert.equal(c.measures.length,6);
 assert.equal(c.measures[1].regions.length,0);
 assert.equal(c.measures[1].candidates[0].manual,false);
 assignBoxes(c,0,boxes,true);validate(c);
 assert.deepEqual(c.measures[0].regions,[manual]);
 assert.equal(c.measures[1].regions[0].manual,true);
 const larger=padded(manual,4);
 assert.ok(larger.h>manual.h);assert.equal(larger.staffTop,manual.staffTop);
 assert.equal(larger.staffSpace,manual.staffSpace);
});

test('H2: overlapping margins bind bowing and fast lines to the nearest staff, including reassignment',()=>{
 const c=fixture(),style={layer:'source',color:0,bpm:80};
 const point={x:.2,y:.36};
 c.notes=[pageNote(c,1,point,{...style,text:'Π'})];
 assignBoxes(c,0,scan([100,200]),true);
 const upper=c.measures[0].id,lower=c.measures[3].id;
 assert.equal(pageNote(c,1,point,{...style,text:'Π'}).measureId,lower);
 const stroke=pageLine(c,1,[point,{x:.24,y:.37}],style);
 assert.deepEqual(stroke.map(n=>n.measureId),[lower]);
 const crossing=pageLine(c,1,[{x:.19,y:.32},point],style);
 assert.deepEqual(crossing.map(n=>n.measureId),[upper,lower]);
 assert.ok(Math.abs(crossing[0].points.at(-1).v-7)<1e-8);
 assert.ok(Math.abs(crossing[1].points[0].v+3)<1e-8);
 bindPageInk(c,1);
 assert.equal(c.notes[0].measureId,lower);
 validate(c);
});

test('H3: an older completed image decode cannot replace the current paper',async t=>{
 let finish,closed=false;
 const old=globalThis.createImageBitmap;
 globalThis.createImageBitmap=f=>f.bitmap;
 t.after(()=>{paper.drop();if(old)globalThis.createImageBitmap=old;else delete globalThis.createImageBitmap});
 const late=paper.openFile({bitmap:new Promise(resolve=>finish=resolve)});
 const newer={width:40,height:40,close(){}};
 assert.equal(await paper.openFile({bitmap:newer}),true);
 finish({width:20,height:20,close(){closed=true}});
 assert.equal(await late,false);
 assert.equal(closed,true);
 assert.equal(await paper.load(1),newer);
});

test('M16: a palm cannot scroll the next system during a stroke, including cancellation',()=>{
 const pane={classList:{add(){},remove(){}},scrollLeft:0,scrollTop:0,scrollTo(x,y){this.scrollTop=y}};
 const surface=()=>Object.assign(new EventTarget(),{closest:()=>pane,setPointerCapture(){}});
 const pen=surface(),neighbor=surface(),event=(type,pointerId,clientY)=>Object.assign(new Event(type),{pointerId,clientY,clientX:0});
 const touch={pointerId:3,pointerType:'touch',isPrimary:true,button:0,clientX:0,clientY:60};
 captureInk(pen,event('pointerdown',2,50));
 assert.equal(allowPen(neighbor,{stylus:true},touch),false);
 neighbor.dispatchEvent(event('pointermove',3,10));
 assert.equal(pane.scrollTop,0);
 pen.dispatchEvent(event('pointercancel',2,50));
 allowPen(neighbor,{stylus:true},touch);
 neighbor.dispatchEvent(event('pointermove',3,10));
 assert.equal(pane.scrollTop,50);
});

test('Page ink splits at a shared edge and survives export with grouped margin text',()=>{
 const c=fixture(),style={layer:'source',color:0,bpm:80,group:'ensemble'};
 assignBoxes(c,0,scan(),true);
 const marks=pageLine(c,1,[{x:.32,y:.2},{x:.36,y:.2}],style);
 assert.equal(marks.length,2);assert.equal(marks[0].points.at(-1).u,1);assert.equal(marks[1].points[0].u,0);
 c.notes=[...marks,pageNote(c,1,{x:.14,y:.91},{...style,text:'<A>&'})];
 const copy=readRecord(record(c));
 assert.match(pageMarks(copy,1,{}),/&lt;A&gt;&amp;/);
 assert.equal(pageMarks(copy,2,{}),'');
 assert.equal(pageMarks(copy,1,{solo:true,group:'self'}),'');
 assert.equal(copy.notes[2].page,1);
 assert.equal(copy.notes[2].measureId,undefined);
});

test('S09: late marks remain on the old source, stale margin coordinates are rejected',()=>{
 const old=fixture();
 const mark=pageNote(old,1,{x:.5,y:.5},{text:'A',layer:'source',color:1,bpm:66});
 const next=hydrate({...old,sourceId:'next',sourceHash:'b'.repeat(64)});
 old.notes=[mark];
 assert.match(pageMarks(old,1,{}),/>A</);
 assert.equal(pageMarks(next,1,{}),'');
 next.notes=[mark];assert.throws(()=>validate(next));
 assert.equal(pageMarks(next,1,{}),'');
 assert.doesNotThrow(()=>validate(old));
});
test('Explicitly rebind pre-scan marks, clipping a fast stroke while keeping the page margin',()=>{
 const c=fixture(),style={layer:'source',color:2,bpm:90,tool:'marker'};
 c.notes=pageLine(c,1,[{x:.1,y:.2},{x:.88,y:.2}],style);
 const id=c.notes[0].id;
 c.notes.push(pageNote(c,1,{x:.02,y:.9},{...style,text:'memo'}));
 assignBoxes(c,0,scan(),true);
 assert.equal(c.notes[0].page,1);
 bindPageInk(c,1);validate(c);
 assert.equal(c.notes[0].id,id);
 assert.equal(c.notes.length,4);
 assert.deepEqual(c.notes[1].points.map(p=>p.u),[0,1]);
 assert.equal(c.notes[3].page,1);
});
test('Navigator includes duplicate printed labels and rehearsal letters without HTML injection',()=>{
 const c=fixture();assignBoxes(c,0,scan(),true);
 c.measures[2].number='1';c.measures[3].rehearsal='<A>';
 assert.deepEqual(locations(c,'第 １ 小節'),[0,2]);
 assert.deepEqual(locations(c,'練習番号 <a>'),[3]);
 assert.match(jumpMatches(c,'<A>'),/&lt;A&gt;/);
});
test('Reflow: clef, key signature and optional meter use separate space and can be hidden',()=>{
 const c=fixture();
 c.measures[0].fifths=-3;
 const render=(prefix,prefixTime)=>{
   const g=layout(c,[0],1,{prefix,prefixTime});
   return prefixGlyphs(c,g.bars[0],g.line);
 };
 assert.equal(render(true,true).match(/<path/g).length,4);
 assert.match(render(true,true),/<text/);
 assert.doesNotMatch(render(true,false),/<text/);
 assert.equal(render(false,true),'');
});

test('PDF offsets count binary bytes and cover all page objects',async()=>{
 const pdf=pdfDocument();
 for(let i=0;i<2;i++)pdf.page(80,90,new Blob([Uint8Array.of(255,0,5)]));
 const raw=Buffer.from(await pdf.finish().arrayBuffer()).toString('latin1');
 const offset=Number(raw.match(/startxref\n(\d+)/)[1]);
 assert.equal(raw.slice(offset,offset+4),'xref');
 const list=raw.slice(offset).split('\n');
 assert.match(raw,/\/Count 2/);
 for(let i=1;i<=8;i++)assert.ok(raw.slice(+list[i+2].slice(0,10)).startsWith(i+' 0 obj'));
});

test('multi-region reflow maps stored positions and pointer hits through the same boundaries',()=>{
 const regions=[region({page:1,x:.1,y:.2,w:.4,h:.14}),region({page:2,x:.3,y:.4,w:.4,h:.28},'manual',1)];
 for(const widths of [[300,150],[300,450]]){
   const width=widths[0]+widths[1];
   const bar={left:37,width,parts:reflowFragments(regions,widths,width)};
   assert.equal(fragments(regions)[0].end,.5);
   for(const u of [0,.15,.49,.5,.6,.98,1]){
     const [x]=inRow(bar,100,{u,v:1});
     const expected=37+(u<.5?2*u*widths[0]:widths[0]+(2*u-1)*widths[1]);
     assert.ok(Math.abs(x-expected)<1e-8);
     const back=storedU(bar,x);
     assert.ok(Math.abs(back-u)<1e-8);
     assert.equal(onPage(regions,{u:back,v:1}).page,u<.5?1:2);
   }
 }
});
