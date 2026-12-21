import {midi,name} from './score.mjs';
import {metronomeStep,sum} from './model.mjs';

export const pitchLabel=p=>['ド','ド♯','レ','レ♯','ミ','ファ','ファ♯','ソ','ソ♯','ラ','ラ♯','シ'][(p%12+12)%12]+(Math.floor(p/12)-1);
const signed=n=>n>0?'+'+n:String(n);

// B-flat tenor without the F attachment. Positions are nominal semitones,
// with a separate deviation for the natural partial relative to 12-TET.
export function slideOptions(p){
 const out=[];
 for(let harmonic=1;harmonic<=12;harmonic++){
   const open=34+12*Math.log2(harmonic),position=1+Math.round(open)-p;
   if(position>=1&&position<=7)out.push({position,harmonic,cents:Math.round(100*(open-Math.round(open)))});
 }
 return out;
}

// Include low/high variants in first position, then ordinary third position.
export function fingerOptions(p){
 return [55,62,69,76].flatMap((open,i)=>{
   const semis=p-open,string='GDAE'[i],out=[];
   if(!semis)out.push({string,finger:'開放',position:0});
   const shapes=[[1,['低1','1','低2','2','3','高3','4']],[3,['1','低2','2','3','高3','4']]];
   for(const [position,shape] of shapes){
     const finger=shape[semis-(position===1?1:5)];
     if(finger)out.push({string,finger,position});
   }
   return out;
 });
}

export function doubleStops(a,b){
 const result=[];
 for(const x of fingerOptions(a))for(const y of fingerOptions(b)){
   if(Math.abs('GDAE'.indexOf(x.string)-'GDAE'.indexOf(y.string))!==1)continue;
   if(x.position&&y.position&&x.position!==y.position)continue;
   if(x.position&&y.position&&x.finger.at(-1)===y.finger.at(-1)&&Math.abs(a-b)!==7)continue;
   result.push([x,y]);
 }
 return result;
}

export function inspectNote(c,i,j,root){
 const m=c.measures[i],n=m.events[j],shift=m.chromatic??0;
 const offset=sum(m.events.slice(0,j))/2;
 const info={written:name(n),beat:+(1+offset/metronomeStep(m.meter)).toFixed(3),meter:m.meter};
 if(n.r)return info;
 const p=midi(n)+shift;
 let previous;
 for(let k=i;k>=0&&previous==null;k--){
   const bar=c.measures[k],prior=bar.events.slice(0,k===i?j:bar.events.length).findLast(t=>!t.r);
   if(prior)previous=midi(prior)+(bar.chromatic??0);
 }
 const role=['根音','短2度','長2度','短3度','長3度','完全4度','増4度 / 減5度','完全5度','短6度','長6度','短7度','長7度'];
 return {...info,p,sounding:pitchLabel(p),hz:+(440*2**((p-69)/12)).toFixed(2),
   previous,interval:previous==null?'直前の音なし':pitchLabel(previous)+' から '+signed(p-previous)+' 半音',
   role:root==null?'':role[((p-root)%12+12)%12],
   chord:(n.chord||[]).map(t=>midi(t)+shift)};
}
