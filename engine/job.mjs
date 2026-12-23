// Voices written as plain numbers for the sound core. The order here and in
// core/src/lib.rs is the contract between them.
import {instruments} from './library.mjs';
const amps=['clean','crunch','drive','lead','bass'],plain=['cb','tu','timp','perc','boom','braam','pulse','piano','harp'];
export const RATE=48000;
/** Times are seconds of the piece. An excerpt starts at `from`; voices that
 *  already sound there are entered part way through. */
export function stemJob(piece,part,voices,{from=0,seconds,bars=[],kicks=[]}){
 const def=instruments[part.inst],m=piece.mix[part.id]??{},frames=Math.ceil(seconds*RATE),sources=[],seen=new Map(),num=[frames,bars.length,...bars];
 const cut=m.cut??(!def.patch&&!def.strokes&&!def.frets&&!plain.includes(part.inst)?Math.max(30,440*2**((def.range[0]-69-5)/12)):0);
 num.push(m.gain??0,Math.max(-1,Math.min(1,m.pan??def.seat[0])),m.depth??def.seat[1],m.wet??def.wet??1,m.width??(def.frets?1:def.patch||def.strokes?.95:def.own?.75:.45),cut,m.low??0,m.lowHz??220,m.mid??0,m.midHz??1200,m.midQ??.9,m.high??0,m.highHz??5000,m.comp??0,m.ratio??2.5,m.lp??0,m.crush??0,m.drive??0,m.echo??0,m.echoTime??.375,m.echoBack??.35,m.chorus??0,m.duck??0,m.duckTime??.28,def.amp?amps.indexOf(def.amp):-1,m.grit??0,m.para??0,m.sat??0);
 num.push(kicks.length,...kicks.map(t=>t-from));
 const at=num.length;num.push(0);let count=0;
 const source=(key,make)=>{if(!seen.has(key)){seen.set(key,sources.length);sources.push(make())}return seen.get(key)};
 for(const [i,v] of [...voices].sort((a,b)=>(a.start??a.when)-(b.start??b.when)).entries()){
   const t=v.take??{rate:RATE,frames:v.pcm?.length/2,loop:null},synth=!v.take;let start=(synth?v.when:v.start)-from,skip=synth?0:v.skip,hold=synth?t.frames/RATE:v.hold,rise=synth?1e-4:v.fadeIn,glide=v.glide??0,joined=v.joined;
   if(start>=seconds||start+hold+(v.release??0)<=0)continue;
   if(start<0){skip+=-start*(synth?1:v.ratio);hold=Math.max(0,hold+start);start=0;rise=.004;glide=0;joined=false}
   const s=synth?source('s'+i,()=>({pcm:v.pcm})):source(v.file+'@'+t.offset,()=>({file:v.file,offset:t.offset,frames:t.frames}));
   num.push(s,t.rate,t.loop?t.loop[0]:-1,t.loop?t.loop[1]:-1,start,skip,synth?1:v.ratio,hold,synth?.001:v.release,rise,joined?1:0,glide,v.glideTime??.03,v.before??0,synth?0:v.vib??0,v.vibHz??5.5,v.vibIn??.4,synth?0:v.cents??0,synth?0:v.settle??v.cents??0,v.spread??0,v.seed??1,v.gain,v.range,!synth&&v.move?1:0,v.fade?v.fade[0]:-1,v.fade?.[1]??0,v.fade?.[2]??1,(synth?v.when:v.curveFrom)-from,synth?v.dur:v.curveDur,synth?12:v.tone??0,v.damp??0,v.seam?1:0,v.curve.length,...v.curve);count++;
 }
 num[at]=count;return {numbers:Float64Array.from(num),sources,count};
}
export function mixJob(piece,sends,{seconds,bars=[],mute=[],gain=null}){
 const m=piece.master,buses=Object.entries(piece.buses??{}),of=id=>{const k=buses.findIndex(([,b])=>b.parts.includes(id));return k<0?0:k+1};
 return Float64Array.from([Math.ceil(seconds*RATE),bars.length,...bars,m.hall??2.3,m.wet??1,m.low??0,m.mid??0,m.midHz??350,m.high??0,m.target??-16,m.ceiling??-1.2,m.drive??0,gain?.[0]??-999,gain?.[1]??-999,
   buses.length,...buses.flatMap(([,b])=>[b.gain??0,b.comp??0,b.ratio??3,b.para??0,b.sat??0,b.wet??1,b.low??0,b.high??0]),piece.parts.length,...piece.parts.flatMap((p,i)=>[of(p.id),sends[i],mute.includes(p.id)?1:0])]);
}
