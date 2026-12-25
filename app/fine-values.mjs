// The small window for values the row of buttons does not have: 32nds to 1024ths,
// dots and tuplets (画面案19, agreed 2026-12-26). It stays open while notes are placed.
import {Q} from './engine-notation.mjs';
const normal={3:2,5:4,7:4,9:8},signs={32:'\uE1DB',64:'\uE1DD',128:'\uE1DF',256:'\uE1E1',512:'\uE1E3',1024:'\uE1E5'};
/** Ticks of a value. Divided once, so that nothing is lost. */
export const stepOf=({value,dots=0,tuplet=0})=>4*Q*(2**(dots+1)-1)*(normal[tuplet]??1)/(value*2**dots*(tuplet||1));
/** What a button of the row stands for. */
export const unitOf=step=>step===Q/3?{value:8,dots:0,tuplet:3}:{value:4*Q/step,dots:0,tuplet:0};
/** Dots and tuplets exclude each other, and a second press on a tuplet takes it off. */
export function pick(unit,kind,n){
 if(kind==='value')return {...unit,value:n};
 if(kind==='dots')return {...unit,dots:n,tuplet:n?0:unit.tuplet};
 const tuplet=unit.tuplet===n?0:n;return {...unit,tuplet,dots:tuplet?0:unit.dots};
}
export const unitName=u=>(u.value===1?'全':u.value+'分')+(u.dots?'・付点'+(u.dots>1?u.dots:''):'')+(u.tuplet?'・'+u.tuplet+'連':'');
const button=(kind,n,text,on)=>'<button data-c="unit:'+kind+':'+n+'" class="'+(on?'on':'')+'" aria-pressed="'+on+'">'+text+'</button>';
export const fineWindow=u=>'<header><h2>細かい音価</h2><button data-c="fine">閉じる</button></header>'+
 '<div class="frow notes" role="group" aria-label="音価"><span>音価</span><div>'+Object.entries(signs).map(([v,s])=>button('value',v,'<i aria-hidden="true">'+s+'</i>'+v+'分',u.value===+v)).join('')+'</div></div>'+
 '<div class="frow" role="group" aria-label="付点"><span>付点</span><div>'+[0,1,2,3,4].map(n=>button('dots',n,n||'なし',u.dots===n)).join('')+'</div></div>'+
 '<div class="frow" role="group" aria-label="連符"><span>連符</span><div>'+[0,3,5,7,9].map(n=>button('tuplet',n,n||'なし',u.tuplet===n)).join('')+'</div></div><small>いまの音価　'+unitName(u)+'</small>';
/** Lines of the roll in a bar: the step, made coarser until they are 6 px apart. Beats always count as lines when they are. */
export function gridLines(size,step,px){
 let s=step;while(s*px<6&&s<size)s*=2;
 const at=new Set([0]);for(let t=s;t<size;t+=s)at.add(t);
 if(Q*px>=6)for(let t=Q;t<size;t+=Q)at.add(t);
 return [...at].sort((a,b)=>a-b);
}
