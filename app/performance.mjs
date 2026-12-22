import {marksOf} from './model.mjs';
import {midi} from './score.mjs';
const hz=p=>440*2**((p-69)/12);
export function playCost(e){
 const strikes=e.tremolo||e.effect==='tremolo'||e.ornament||marksOf(e).includes('trill')?64:1;
 return (e.pair?12:1+(e.chord?.length??0))*strikes+(e.grace?1:0);
}
export function scheduleNote(sound,events,index,t,total,beat,volume,instrument,chromatic,e=events[index]){
 if(e.r||e.cue)return;
 const marks=marksOf(e),ornament=e.ornament;
 const pattern=({up:[-2,0,2,0],down:[2,0,2,0],prall:[0,2,0]})[ornament];
 const trill=marks.includes('trill')||ornament==='trill';
 const tremolo=e.tremolo||(e.effect==='tremolo'||ornament==='picking'?3:0);
 const strikes=pattern?.length??(trill?Math.max(2,Math.min(64,Math.round(total*12))):
   tremolo?Math.max(1,Math.min(64,Math.round(total/beat*2**tremolo))):1);
 const delay=e.grace?Math.min(total*(e.longGrace?.45:.18),beat*({eighth:.5,'16th':.25,'32nd':.125}[e.graceType]??.125)):0;
 const shift=chromatic+12*(e.octave??0)+(e.effect==='harmonics'?12:0);
 if(delay)sound(t+(e.afterGrace?total-delay:0),hz(midi({p:e.p+e.grace,a:0})+shift),delay*.95,volume*.75,instrument);
 const duration=(total-delay)/strikes;
 for(let r=0;r<strikes;r++){
   const other=events[index+(e.pair==='start'?1:-1)];
   const note=e.pair&&other&&(r%2===1)!==(e.pair==='stop')?other:e;
   const group=[note,...note.chord??[]];
   for(const [member,tone] of group.entries()){
     const lag=e.arpeggio?member*Math.min(.045,duration*.5/group.length):0;
     const pitch=midi(tone)+shift+(pattern?.[r]??(trill&&r%2?2:0));
     const target=e.glide&&events[index+1];
     const glideTo=target?hz(midi(target)+chromatic+12*(target.octave??0)):undefined;
     const length=e.pedal?1.35:e.short||marks.includes('staccatissimo')?.22:marks.includes('staccato')?.4:.98;
     sound(t+(e.afterGrace?0:delay)+r*duration+lag,hz(pitch),(duration-lag)*length,
       (marks.includes('accent')?volume*1.35:volume)/Math.sqrt(group.length),instrument,
       {glideTo,vibrato:e.vibrato,effect:e.effect});
   }
 }
}
