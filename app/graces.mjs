// Extended ornaments retain the written pitch of each attack, including
// repeats of the principal note. Old single neighbours stay byte-compatible.
const types=['eighth','16th','32nd'];
const step='CDEFGAB';
const signs=['bb','b','','#','##'];
const fail=()=>{throw Error('装飾音は前後合わせて8音まで、C1〜C8の音名と8・16・32分を指定してください')};
export function graceNotes(n){
 if(n.graces)return n.graces;
 return n.grace?[{p:n.p+n.grace,a:0,type:n.graceType??'eighth',long:!!n.longGrace,after:!!n.afterGrace}]:[];
}
export function validGraces(n){
 if(n.graces==null)return true;
 if(n.r||n.drum!=null||n.pair||n.grace||n.afterGrace||n.graceType||n.longGrace||!Array.isArray(n.graces)||!n.graces.length||n.graces.length>8)return false;
 return n.graces.every((g,i)=>g&&Number.isInteger(g.p)&&g.p>=7&&g.p<=56&&
   g.p+7*(n.octave??0)>=0&&g.p+7*(n.octave??0)<=69&&Number.isInteger(g.a)&&Math.abs(g.a)<=2&&
   types.includes(g.type)&&typeof g.long==='boolean'&&typeof g.after==='boolean'&&
   !(n.graces[i-1]?.after&&!g.after));
}
export function putGraces(n,items){
 if(items.length&&!validGraces({...n,grace:0,graceType:null,afterGrace:null,longGrace:null,graces:items}))fail();
 for(const k of ['graces','grace','graceType','afterGrace','longGrace'])delete n[k];
 if(!items.length)return;
 const g=items[0];
 if(items.length===1&&Math.abs(g.p-n.p)===1&&!g.a){
   n.grace=g.p-n.p;
   if(g.after)n.afterGrace=true;
   if(g.after||g.type!=='eighth'||g.long){n.graceType=g.type;n.longGrace=g.long}
 }else n.graces=items;
}
export function parseGraceText(text,after){
 const tokens=text.normalize('NFKC').trim().replaceAll('♭','b').replaceAll('♯','#').split(/[、,\s]+/).filter(Boolean);
 return tokens.map(token=>{
   const m=/^([A-Ga-g])(bb|##|b|#)?([1-8])(?:\/(8|16|32))?(長)?$/.exec(token);
   if(!m)fail();
   return {p:step.indexOf(m[1].toUpperCase())+7*Number(m[3]),a:signs.indexOf(m[2]??'')-2,
     type:types[['8','16','32'].indexOf(m[4]??'8')],long:!!m[5],after};
 });
}
export const graceText=(n,after)=>graceNotes(n).filter(g=>g.after===after).map(g=>
 step[g.p%7]+signs[g.a+2]+Math.floor(g.p/7)+'/'+[8,16,32][types.indexOf(g.type)]+(g.long?'長':'')).join(' ');
export function graceTiming(e,total,beat){
 const items=graceNotes(e);
 let lead=0,tail=0;
 const lengths=items.map(g=>Math.min(total*(g.long?.45:.18),beat*({eighth:.5,'16th':.25,'32nd':.125}[g.type])));
 const scale=Math.min(1,total*.65/(lengths.reduce((a,b)=>a+b,0)||1));
 const attacks=items.map((g,i)=>{
   const d=lengths[i]*scale;
   if(g.after)tail+=d;else lead+=d;
   return {g,d};
 });
 return {lead,tail,attacks};
}
