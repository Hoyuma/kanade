// 印刷の小節番号で、点線の段を検算する。番号を読むのは結。ここは数を照らすだけ。
// A number read at the head of a system says how many bars were printed before it.
// Two numbers that differ by just as many bars as the map has between them prove
// that no bar line was missed or invented there. That does not name a bar of the
// music by itself: a doubtful system is only settled when it runs on, bar after
// bar, over such proven ground, to a system that was certain already.
import {runsOn} from './print-map.mjs';
/** The systems whose heads are worth reading: the doubtful ones and those beside them. */
export function headsToRead(map){const n=map.systems.length,open=doubtful(map),want=new Set();for(const s of open)for(const k of [s-1,s,s+1])if(k>=0&&k<n)want.add(k);return [...want].sort((a,b)=>a-b)}
export const doubtful=map=>map.systems.flatMap((_,i)=>map.bars.some(b=>b?.at===i&&b.doubt)?[i]:[]);
/** numbers: Map of system → the number read there. Returns the systems that are proven. */
export function proven(map,numbers){
 const n=map.systems.length,places=map.systems.map((_,i)=>new Set(map.bars.flatMap(b=>b?.at===i?[b.a+'/'+b.b]:[])).size),before=[0];for(const c of places)before.push(before.at(-1)+c);
 const reads=[...numbers].filter(([s,v])=>s>=0&&s<n&&Number.isInteger(v)&&v>0&&v<3000).sort((a,b)=>a[0]-b[0]).map(([s,v])=>({s,off:v-before[s]})),many=Map.groupBy(reads,r=>r.off);
 // The first system of a piece begins with 1, though that is seldom printed.
 if(!numbers.has(0)&&many.has(1))reads.unshift({s:0,off:1});
 const ok=new Array(n).fill(false),good=reads.filter(r=>reads.filter(q=>q.off===r.off).length>1);for(let i=1;i<good.length;i++)if(good[i].off===good[i-1].off)for(let s=good[i-1].s;s<good[i].s;s++)ok[s]=true;
 // The sum may be right though one line was missed and something else was taken for a
 // line. So no bar may reach across a line that stands out.
 const plain=map.systems.map((y,i)=>map.bars.every(b=>b?.at!==i||!(y.even??[]).some(x=>x>b.a+.004&&x<b.b-.004)));
 const open=new Set(doubtful(map)),runs=map.systems.map((_,i)=>runsOn(map,i).map(([b,c])=>[b,b+c.length-2])),out=[];
 const joined=(a,b)=>runs[a].some(([,z])=>runs[b].some(([f])=>f===z+1));
 for(const s of open){if(!ok[s]||!plain[s])continue;
   let l=s;while(l>0&&open.has(l)&&ok[l]&&joined(l-1,l))l--;let r=s;while(r<n-1&&open.has(r)&&ok[r]&&joined(r,r+1))r++;if(!open.has(l)||!open.has(r))out.push(s)}
 return out;
}
