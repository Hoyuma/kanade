import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createScore,record,readRecord,validate} from '../app/document.mjs';
import {layout,system} from '../app/system.mjs';

const n=(p,d,x={})=>({p,d,r:false,a:0,art:'',dyn:'',finger:'',...x});
const song=x=>createScore({title:'S',part:'p',genre:'g',concert:'c',bass:false,bars:[[n(27,2,{art:'staccato',slur:'start',...x}),n(28,2,{slur:'stop'}),n(29,4,{art:'fermata',...x.artSide?{artSide:x.artSide}:{}})]]});
const at=(svg,name)=>+new RegExp('data-art="'+name+'"[^>]*translate\\([^ ]+ ([-\\d.]+)\\)').exec(svg)[1];
const draw=c=>system(c,layout(c,[0],1),-1,-1);

test('Marks and slurs go to the chosen side, and stay where they were without a choice',()=>{
 const plain=draw(song({})),up=draw(song({artSide:'above',slurSide:'above'})),down=draw(song({artSide:'below',slurSide:'below'}));
 assert.ok(at(down,'staccato')>at(up,'staccato')+15);
 assert.equal(at(plain,'staccato'),at(down,'staccato'),'the head side is the default');
 assert.match(up,/data-side="above"/);assert.match(down,/data-side="below"/);
 assert.match(down,/data-art="fermata" transform="translate\(0 [\d.]+\) scale\(1 -1\)"/);
});
test('The side is kept, exported and refused when it is no side',()=>{
 const c=song({artSide:'above',slurSide:'below'}),r=JSON.parse(JSON.stringify(record(c)));
 assert.equal(r.schemaVersion,3);
 assert.match(r.musicxml,/<staccato placement="above"\/>/);assert.match(r.musicxml,/<slur type="start"[^>]*placement="below"/);assert.match(r.musicxml,/<fermata type="upright" placement="above"\/>/);
 const back=readRecord(r);assert.equal(back.bars[0][0].artSide,'above');assert.equal(back.bars[0][0].slurSide,'below');
 assert.equal(record(song({})).schemaVersion,2);
 c.bars[0][0].artSide='left';assert.throws(()=>validate(c));
});
