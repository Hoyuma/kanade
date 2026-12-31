// 作曲した曲への書き込みの記録1件の形。端末とクラウドの両方で確かめる。
// [曲, 書き込みの番号, 書き込み（消したら null）, 時刻, 端末の印]
const num=(v,lo,hi)=>typeof v==='number'&&v>=lo&&v<=hi,int=(v,lo,hi)=>Number.isInteger(v)&&v>=lo&&v<=hi;
const fields={pen:'points',marker:'points',text:'text'};
/** The mark with nothing but what is known, or null. */
export function markOf(m){
 if(!m||typeof m!=='object'||!Object.hasOwn(fields,m.kind)||!/^k-[\w-]{1,60}$/.test(m.id)||typeof m.part!=='string'||!/^[\w-]{1,64}$/.test(m.part)||!int(m.staff,0,9)||!int(m.bar,1,99999)||!int(m.color,0,9)||typeof m.at!=='string'||m.at.length>40)return null;
 const own={id:m.id,kind:m.kind,part:m.part,staff:m.staff,bar:m.bar,color:m.color,at:m.at};
 if(m.kind==='text')return typeof m.text==='string'&&m.text.length>0&&m.text.length<=80&&num(m.u,-1e4,1e4)&&num(m.v,-1e4,1e4)?{...own,u:m.u,v:m.v,text:m.text,...int(m.size,1,3)&&m.size!==2?{size:m.size}:{}}:null;
 return Array.isArray(m.points)&&m.points.length>1&&m.points.length<=3000&&m.points.every(p=>Array.isArray(p)&&p.length===2&&p.every(v=>num(v,-1e4,1e4)))?{...own,...int(m.span,1,9999)?{span:m.span}:{},points:m.points.map(([u,v])=>[u,v])}:null;
}
export const inkOk=f=>Array.isArray(f)&&f.length===5&&typeof f[0]==='string'&&/^[\w-]{1,128}$/.test(f[0])&&typeof f[1]==='string'&&/^k-[\w-]{1,60}$/.test(f[1])&&(f[2]===null||markOf(f[2])?.id===f[1])&&Number.isSafeInteger(f[3])&&f[3]>0&&typeof f[4]==='string'&&/^[\w-]{1,64}$/.test(f[4]);
/** a, b: [at, who] */
export const later=(a,b)=>!b||a[0]>b[0]||a[0]===b[0]&&a[1]>b[1];
