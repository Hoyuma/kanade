import {midi} from './tab.mjs';

const qualities={
 '':['major',0,4,7],m:['minor',0,3,7],dim:['diminished',0,3,6],aug:['augmented',0,4,8],
 sus2:['suspended-second',0,2,7],sus4:['suspended-fourth',0,5,7],5:['power',0,7],
 6:['major-sixth',0,4,7,9],m6:['minor-sixth',0,3,7,9],7:['dominant',0,4,7,10],
 maj7:['major-seventh',0,4,7,11],m7:['minor-seventh',0,3,7,10],dim7:['diminished-seventh',0,3,6,9],
 m7b5:['half-diminished',0,3,6,10],9:['dominant-ninth',0,4,7,10,14],
 maj9:['major-ninth',0,4,7,11,14],m9:['minor-ninth',0,3,7,10,14],
};
const signs={'#':'sharp',b:'flat',n:'natural'};
const delta=s=>s==='#'?1:s==='b'?-1:0;
export function chord(text){
 const fields=/^([A-G])([#b]?)([a-z0-9]*)(?:\/([A-G])([#b]?))?$/.exec(text);
 if(!fields||!Object.hasOwn(qualities,fields[3]))return;
 const [,root,sign,suffix,bass,alt]=fields,[kind,...steps]=qualities[suffix];
 return {root,sign,kind,bass,alt,steps};
}
export const validBass=text=>/^[#bn]?[1-9](?: [#bn]?[1-9]){0,3}$/.test(text);
export function harmonyXML(n){
 let result='';
 if(n.harmony){
   const {root,sign,kind,bass,alt}=chord(n.harmony);
   const part=(k,p,s)=>'<'+k+'><'+k+'-step>'+p+'</'+k+'-step>'+(s?'<'+k+'-alter>'+delta(s)+'</'+k+'-alter>':'')+'</'+k+'>';
   result+='<harmony>'+part('root',root,sign)+'<kind>'+kind+'</kind>'+(bass?part('bass',bass,alt):'')+'</harmony>';
 }
 if(n.figures)result+='<figured-bass>'+n.figures.split(' ').map(k=>'<figure>'+
    (k.length===2?'<prefix>'+signs[k[0]]+'</prefix>':'')+'<figure-number>'+k.at(-1)+'</figure-number></figure>').join('')+'</figured-bass>';
 return result;
}
const unsupported=()=>{throw Error('コードまたは数字付き低音の原文と対象音を確認してください')};
export function readChord(x){
 const val=k=>x.querySelector(k)?.textContent.trim();
 const part=k=>{
   const step=val(k+'-step'),a=Number(val(k+'-alter')||0);
   if(x.querySelectorAll(k+'-step').length!==1||x.querySelectorAll(k+'-alter').length>1)unsupported();
   if(!step||!/^[A-G]$/.test(step)||![-1,0,1].includes(a))unsupported();
   return step+(a===1?'#':a===-1?'b':'');
 };
 const suffix=Object.keys(qualities).find(k=>qualities[k][0]===val('kind'));
 if(suffix==null||x.querySelector('degree,inversion,function,numeral,frame,staff')||x.querySelectorAll('offset').length>1||Number(val('offset')||0)!==0||
    x.querySelectorAll('root,kind').length!==2||x.querySelectorAll('bass').length>1)unsupported();
 return part('root')+suffix+(x.querySelector('bass')?'/'+part('bass'):'');
}
export function readBass(x){
 if(x.querySelector('duration,offset,staff'))unsupported();
 const figures=[...x.querySelectorAll('figure')].map(el=>{
   if(el.querySelectorAll('figure-number').length!==1||el.querySelector('suffix,extend')||el.querySelectorAll('prefix').length>1)unsupported();
   const prefix=el.querySelector('prefix')?.textContent.trim(),num=el.querySelector('figure-number')?.textContent.trim();
   const sign=prefix?Object.keys(signs).find(k=>signs[k]===prefix):'';
   if(sign==null||!num||!/^\d$/.test(num))unsupported();
   return sign+num;
 }).join(' ');
 if(!validBass(figures))unsupported();
 return figures;
}
// Isolated audition of the specified intervals. Do not supply missing voices
// or change the written notes, route, score statistics or exported parts.
export function audition(n,shift,alter){
 const result=[];
 if(n.harmony){
   const {root,sign,steps,bass,alt}=chord(n.harmony);
   const pitch=(s,a)=>midi({p:28+'CDEFGAB'.indexOf(s),a:delta(a)})+shift;
   const rootPitch=pitch(root,sign),group=steps.map(i=>rootPitch+i);
   if(bass){
     let low=pitch(bass,alt);
     while(low>=rootPitch)low-=12;
     group.unshift(low);
   }
   result.push(group);
 }
 if(n.figures){
   const offset=shift+12*(n.octave??0);
   const group=[midi(n)+offset];
   for(const token of n.figures.split(' ')){
     const p=n.p+Number(token.at(-1))-1;
     group.push(midi({p,a:token.length===2?delta(token[0]):alter(p)})+offset);
   }
   result.push([...new Set(group)]);
 }
 return result;
}

export function transposeChord(text,shift,steps=Math.round(Math.abs(shift)*7/12)*Math.sign(shift)){
 const map=(s,a)=>{
   const p=28+'CDEFGAB'.indexOf(s),target=midi({p,a:delta(a)})+shift;
   for(const d of [0,1,-1]){
     const next=p+steps+d,diff=target-midi({p:next,a:0});
     if(Math.abs(diff)<=1)return 'CDEFGAB'[next%7]+['b','','#'][diff+1];
   }
   return unsupported();
 };
 const {root,sign,bass,alt}=chord(text);
 return map(root,sign)+text.split('/')[0].slice(1+sign.length)+(bass?'/'+map(bass,alt):'');
}
