// クラウドの利用量。どの確認が何行読んだかを、日ごとに見る。
import {cloud,signedIn} from './sync.mjs';
import {esc} from './score.mjs';
export const free={reads:5000000,writes:100000,calls:100000};
const names={news:'変化の確認',authorize:'端末の確認',joblist:'結の依頼の受信',jobsummary:'依頼の一覧',soundlist:'音の置き場',soundnotes:'スマホの指示',piecestate:'作曲の同期',tagask:'タグの頼み',tags:'タグ',ink:'書き込み',about:'曲の情報',shelf:'譜面の一覧',list:'原本の一覧',usage:'この表'};
/** rows → [{day,calls,reads,writes,ops}], the newest first. */
export function byDay(rows){
 const days=new Map();for(const r of rows){let d=days.get(r.day);if(!d)days.set(r.day,d={day:r.day,calls:0,reads:0,writes:0,ops:[]});d.calls+=r.calls;d.reads+=r.reads;d.writes+=r.writes;d.ops.push(r)}
 for(const d of days.values())d.ops.sort((a,b)=>b.reads-a.reads);return [...days.values()].sort((a,b)=>a.day<b.day?1:-1);
}
const n=x=>x.toLocaleString(),share=(x,all)=>(x/all*100).toFixed(x/all<.1?1:0)+'%';
export async function showUsage(box){
 if(!signedIn()){box.textContent='ログインすると見られます。';return}box.textContent='確かめています…';
 try{
   const {rows}=await (await cloud('usage','{}')).json(),l=byDay(rows).slice(0,14);
   box.innerHTML=l.length?'<p class="hint">1日は日本時間の9時に切り替わります。無料枠は、読み取り '+n(free.reads)+' 行、書き込み '+n(free.writes)+' 行です。数回分をまとめて記録するので、実際より少し少なく出ます。</p>'+l.map((d,i)=>'<details'+(i?'':' open')+'><summary>'+esc(d.day)+'　読み取り '+n(d.reads)+' 行（'+share(d.reads,free.reads)+'）　書き込み '+n(d.writes)+' 行</summary><table class="usage"><tr><th>確認</th><th>回数</th><th>読み取り</th><th>1回あたり</th><th>書き込み</th></tr>'+d.ops.map(r=>'<tr><td>'+esc(names[r.op]??r.op)+'</td><td>'+n(r.calls)+'</td><td>'+n(r.reads)+'</td><td>'+n(Math.round(r.reads/r.calls))+'</td><td>'+n(r.writes)+'</td></tr>').join('')+'</table></details>').join(''):'まだ記録がありません。';
 }catch(e){box.textContent=e.status===404?'クラウドの奏が新しくなると、見られます。':e.message}
}
