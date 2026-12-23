// The practice player's timing is the reference. The engine may change how a
// note sounds, never when it starts, how long it is or how high.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createScore} from '../app/document.mjs';
import {tone} from '../app/score.mjs';
import {instruments as tones} from '../app/orchestra.mjs';
import {drumNames} from '../app/drums.mjs';
import {ensemblePlan,toneOf} from '../app/ensemble-play.mjs';
import {soundFor,drumFor} from '../app/sound-names.mjs';
import {eventOf,instrumentsIn,loudness} from '../app/sound-choice.mjs';
import {artFor,live} from '../engine/live.mjs';
import {instruments,needed} from '../engine/library.mjs';
import {perform} from '../engine/perform.mjs';
import {setHairpin} from '../app/ramps.mjs';

// An index with the shape of the real one, without any recording.
const loops=k=>/sus|vib|Vib|Sus|Arco|Trem|trem|mute|straight|harmon/i.test(k)&&!/spic|stac|pizz/i.test(k);
const index={groups:Object.fromEntries(needed().map(k=>[k,{id:k,layers:2,takes:[36,42,48,54,60,66,72,78,84].flatMap(root=>[0,1].map(layer=>({root:k.startsWith('perc/')?null:root,layer,take:0,rate:48000,frames:200000,offset:0,onset:.05,level:.1,...(loops(k)?{loop:[60000,180000]}:{})})))}]))};
const make=bars=>createScore({part:'Clarinet in Bb',title:'合成',genre:'',concert:'',bass:false,bars});
function score(){
 const s=make([
   [tone(28,2),{...tone(30,2),art:'staccato'},{...tone(32,2),slur:'start'},{...tone(33,2),slur:'stop'}],
   [{...tone(29,4),grace:1,tempo:120},{...tone(31,2),ornament:'trill'},{...tone(31,2),tremolo:2}],
   [{...tone(35,4),art:'fermata'},{...tone(34,2),dyn:'ff'},{...tone(33,2),art:'accent'}],
   [tone(28,8)]]);
 s.measures[0].repeatStart=true;s.measures[2].repeatEnd=2;s.measures[1].chromatic=-2;
 setHairpin([s.bars[3][0]],'crescendo');return s;
}
const bend=(v,e)=>v.synth?v.midi-e.midi:12*Math.log2(v.ratio)+(v.take.root??e.midi)-e.midi;
test('repeats, tempo changes, ornaments and rates reach the engine with the same time, pitch and length',()=>{
 const s=score(),other=make([0,1,2,3].map(()=>[{...tone(21,4),chord:[tone(23,4)]},tone(22,4)]));
 for(const i of [0,1,2,3])Object.assign(other.measures[i],{repeatStart:i===0||undefined,repeatEnd:i===2?2:undefined});
 const data={sheets:[{name:'Clarinet in Bb',measures:s.measures},{name:'Horn in F',measures:other.measures}],sizes:[8,8,8,8]};
 for(const [active,rate] of [[data.sheets,100],[data.sheets,50],[[data.sheets[0]],135]]){ // the second part muted
   const plan=ensemblePlan(data,0,3,active,72,{rate});
   assert.equal(plan.order.length,7,'反復を2回');assert.ok(plan.sounds.length>25);
   assert.ok(plan.sounds.every(x=>active.includes(x.from.sheet)));
   for(const light of [true,'fine'])for(const part of active.keys()){
     const old=plan.sounds.filter(x=>x.from.part===part),events=old.map(x=>eventOf(x,{part:x.from.sheet.name})),made=live(events,events[0].inst,index,{light});
     assert.equal(events[0].inst,part?'hn':'cl');
     for(const [i,x] of old.entries()){
       assert.ok(made[i].length,'すべての音が鳴る');
       for(const v of made[i]){
         assert.ok(Math.abs(v.onset)<1e-6,'発音時刻');assert.ok(Math.abs(v.curveDur-x[2])<1e-6||x[2]<.001,'長さ');
         assert.ok(Math.abs(bend(v,{midi:69+12*Math.log2(x[1]/440)}))<.12,'音の高さ');
         assert.ok(v.lead<=0&&v.lead>-.08,'立ち上がりの前の息だけ先に出る');
         // A held sound is let go when the old one ends.
         if(v.take.loop)assert.ok(Math.abs(v.lead+v.hold-x[2])<1e-6);
       }
     }
   }
 }
});
test('a slur and a trill are joined, a dot is short, a hairpin grows, also across two calls',()=>{
 const plan=ensemblePlan({sheets:[{name:'Clarinet',measures:score().measures}],sizes:[8,8,8,8]},0,3,undefined,60),events=plan.sounds.map(x=>eventOf(x,{part:'Clarinet'}));
 const all=live(events,'cl',index,{light:true}),joined=v=>v[0].fadeIn===.075;
 assert.ok(!joined(all[2])&&joined(all[3]),'スラーの2音目がつながる');assert.ok(!all[1][0].take.loop,'スタッカートは短い録音');
 const cut=live(events.slice(3),'cl',index,{light:true,before:[events[2]]});assert.ok(joined(cut[0]));assert.equal(cut.length,events.length-3);
 assert.ok(events.at(-1).to>events.at(-1).vel);const c=all.at(-1)[0].curve;assert.ok(c.at(-1)>c[0]);
 assert.ok(all.slice(5,12).some(joined),'トリルは滑らかに');
 assert.deepEqual([.045,.09,.16,.2,.28].map(loudness),[.08,.32,.6,.75,1]);
});
test('every tone, drum key and usual part name has an instrument, and a stand-in is named',()=>{
 for(const t of tones){const h=soundFor(t.name);assert.ok(h&&instruments[h.inst]&&(!h.stroke||instruments[h.inst].strokes[h.stroke])&&(!instruments[h.inst].strokes||h.stroke),t.name)}
 for(const k of Object.keys(drumNames)){const h=drumFor(k);assert.ok(instruments[h.inst]&&(!h.stroke||instruments[h.inst].strokes[h.stroke]),k)}
 const want={'Clarinet in Bb 1':'cl','B♭クラリネット2':'cl','Clarinet in Eb':'ecl','Bass Clarinet in Bb':'bcl','Alto Saxophone 1':'asax','アルトサクソフォン':'asax','A. Sax.':'asax','Bari. Sax':'bsax','Horn in F 1':'hn','English Horn':'ob','Trumpet in Bb':'tp','Violin II':'vln2','Vln. 1':'vln1','第2ヴァイオリン':'vln2','Violin':'vnsolo','Contrabass Clarinet':'cbcl','Contrabass':'cb','String Bass':'cb','エレキベース':'ebass','Bass Drum':'perc','Drumset':'kitr','Baritone Sax':'bsax','Baritone':'euph','Tuba':'tu','コントラバス・クラリネット':'cbcl','Piano':'piano','右手':'piano','Trio':undefined,'Part 1':undefined};
 for(const [n,i] of Object.entries(want))assert.equal(soundFor(n)?.inst,i,n);
 assert.equal(soundFor('マリンバ').instead,'ヴィブラフォン');assert.equal(soundFor('English Horn').instead,'オーボエ');assert.equal(soundFor('フルート').instead,undefined);
 const m=score().measures;m[0].events[0].soundName='マリンバ';assert.deepEqual(instrumentsIn(m,toneOf({name:'Clarinet'}),'Clarinet',n=>tones.find(t=>t.name===n)).map(x=>x.inst),['cl','vib']);
});
test('a technique without a recording falls back, and compose pieces are performed as before',()=>{
 assert.equal(artFor(instruments.vln1,{pizz:true}),'pizz');assert.equal(artFor(instruments.cl,{pizz:true}),'sus');assert.equal(artFor(instruments.vc,{short:true}),'spic');
 assert.equal(artFor(instruments.tp,{mute:'harmon'}),'harmon');assert.equal(artFor(instruments.vc,{mute:'on'}),'sus');assert.equal(artFor(instruments.piano,{short:true}),'sus');
 const piece={title:'x',tempos:[{bar:1,end:1,from:60,to:60}],starts:[0,0,40320],bars:1,end:40320,mix:{}},part={id:'p',inst:'cl',dynamics:[],notes:[{id:'a',at:0,dur:10080,midi:60,art:'sus'}]};
 assert.equal(perform(piece,part,index).filter(v=>v.fade).length,4,'2人が2つの強さを混ぜる');assert.equal(perform(piece,part,index,{light:true}).length,1);
});
