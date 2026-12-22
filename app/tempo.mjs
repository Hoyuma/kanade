import {time} from './model.mjs';
import {metricRatios} from './expression.mjs';

// Integrate the conductor voice once. All other layers and clicks query this
// same piecewise linear map, including notes spanning a change in speed.
export function tempoMap(visits,first,count,bpm,percent=100){
 if(!Number.isFinite(percent)||percent<25||percent>200)throw Error('練習倍率を25〜200%にしてください');
 let speed=bpm,original,prior,previous=-1;
 const entries=new Map(),bars=[],lengths=[],beats=[];
 for(let v=0;v<first+count;v++){
   const {measure,index}=visits[v];
   if(index<=previous&&entries.has(index))({speed,original,prior}=entries.get(index));
   if(!entries.has(index))entries.set(index,{speed,original,prior});
   previous=index;
   let start=0,t=0;const segments=[];
   for(const e of measure.events){
     if(e.tempo){prior=speed;speed=e.tempo}
     else if(e.metric){prior=speed;speed*=metricRatios[e.metric]}
     else if(/^a tempo$/i.test(e.words))speed=prior??speed;
     else if(/^tempo (primo|I)$/i.test(e.words))speed=original??bpm;
     original??=speed;
     if(!Number.isFinite(speed)||speed<10||speed>720)throw Error('拍の置き換え後のテンポが再生範囲外です');
     // Linear BPM ramp over the marked duration. Its integral also drives
     // clicks and other voices beginning partway through the same note.
     const span=time(e)/2,beat=6000/(speed*percent);
     const next=e.curve?Math.min(720,Math.max(10,speed*(e.curve==='rit'?.8:1.25))):speed;
     const slope=(next-speed)/(speed*span);
     if(e.curve){prior=speed;speed=next}
     if(v<first)continue;
     const elapsed=q=>beat*(slope?Math.log1p(slope*q)/slope:q);
     const duration=elapsed(span);
     if(slope||segments.at(-1)?.slope||segments.at(-1)?.beat!==beat)segments.push({start,t,beat,slope,elapsed});
     lengths.push(duration);beats.push(beat);
     t+=duration;start+=span;
   }
   if(v>=first)bars.push(q=>{
     let a=0,b=segments.length;
     while(b-a>1){const i=(a+b)>>1;if(segments[i].start<=q)a=i;else b=i}
     const s=segments[a];return s.t+s.elapsed(q-s.start);
   });
 }
 return {bars,lengths,beats};
}
