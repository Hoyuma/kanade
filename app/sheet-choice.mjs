// 紙面の選び方をひとまとめにする。曲ごとの区切り、端末ごとの送り方、区切りを決める操作。
// The screens of a composed piece on the phone, the tablet and the PC share it.
import {cutAt,flowKept,keepFlow,keepPlan,planKept,planOf} from './sheet-plan.mjs';
import {closeSheetSettings,cutBand,openSheetSettings} from './sheet-settings.mjs';
/** host: id() of the plan, kind() full|part, sheet(), old() bars kept before there were plans,
 *  changed(plan) after every change, begin() when cutting starts. */
export function planChoice(host){
 let cutting=null,known=null,panel=null;
 const plan=()=>{const id=host.id();if(known?.id!==id){const old=host.old?.();known={id,plan:planKept(id)??planOf(old?{bars:{how:'fixed',n:old}}:null)}}return known.plan};
 const store=p=>{const id=host.id();known={id,plan:planOf(p)};keepPlan(id,known.plan)};
 const set=p=>{store(p);host.changed(known.plan)},flow=()=>flowKept(host.kind());
 function band(){cutBand(cutting?{space,what:()=>cutting,set:start,done(){cutting=null;cutBand(null);host.changed(plan())},again(){const p=structuredClone(plan());p[cutting]={...p[cutting],how:'auto',at:[]};store(p);host.changed(p);const now=cutting;cutting=null;host.changed(p);start(now)}}:null)}
 function start(what){
   // It begins with the lines or the pages that are there now.
   if(!cutting)host.begin?.();const now=cutting;cutting=null;const p=host.sheet().byHand(what,plan());cutting=now;store(p);cutting=what;band();host.changed(p);
 }
 const space={now:()=>plan().space,next:d=>host.sheet()?.space(d)??null,set(v){set({...structuredClone(plan()),space:v})}};
 return {
   plan,flow,set,get cutting(){return cutting},
   cut(bar){set(cutAt(plan(),cutting,bar))},
   open(){panel??={plan,flow,space,full:host.full,setPlan:set,setFlow(v){keepFlow(host.kind(),v);host.changed(plan())},cut:start,note(){const i=host.sheet()?.info;return i?i.span?'いま '+i.page+' / '+i.pages+' ページ、このページは '+i.rows+' 行。入り切らないときは、ページの中で送れます。':'全部で '+i.lines+' 行。':''}};openSheetSettings(panel)},
   close(){closeSheetSettings();if(cutting){cutting=null;cutBand(null)}}
 };
}
