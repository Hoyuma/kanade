import {indexedRoute,playbackEnd,playbackSlice} from './route.mjs';
import {playCost} from './performance.mjs';
import {tempoDefaults} from './tempo.mjs';
import {curveSteps,hairpinSteps} from './ramps.mjs';
import {time} from './model.mjs';

const fail=(i,reason)=>{throw Error('第'+(i+1)+'小節　'+reason+'。各パートの指示を確認してください')};
function navigation(sheets,bars){
 // Directions often occur only on the top staff. Absent copies are OK;
 // competing repeat endpoints or contradicting destinations are not.
 for(const field of ['repeatStart','repeatEnd','endingStart','endingStop','jumpMode']){
   let prior;
   for(const {measures} of sheets){
     const has=m=>field==='repeatStart'?!!m[field]:m[field]!=null&&(field!=='repeatEnd'||m[field]!==0);
     const present=measures.flatMap((m,i)=>has(m)?[[i,m[field]]]:[]);
     if(!present.length)continue;
     if(field==='repeatEnd')for(const [i,value] of present)if(!Number.isSafeInteger(value))fail(i,'反復回数が不正です');
     if(prior&&JSON.stringify(prior)!==JSON.stringify(present))
       fail(present.find(([i,val])=>bars[i][field]!==val)?.[0]??prior.find(([i])=>!has(measures[i]))[0],'反復・番括弧の位置や回数が異なります');
     for(const [i,val] of present)bars[i][field]=val;
     prior=present;
   }
 }
 for(const {measures} of sheets)for(const [i,m] of measures.entries()){
   if(!m.signs)continue;
   const signs=bars[i].signs??={};
   for(const [field,id] of Object.entries(m.signs)){
     if(signs[field]&&signs[field]!==id)fail(i,'同じ標識の移動先が異なります');
     signs[field]=id;
   }
 }
}

function changes(events,curves){
 const plan=[];
 let q=0;
 for(const n of events){
   const word=n.words?.trim().toLowerCase();
   const value=n.tempo||n.metric||(Object.hasOwn(tempoDefaults,word)?tempoDefaults[word]:null)||
     (/^(a tempo|tempo (primo|i))$/.test(word)?word:null);
   const span=time(n)/2;
   if(value||n.curve)plan.push(JSON.stringify([Math.round(q*1e9),value,n.curve,n.curvePhase,
     n.curve&&Math.round(span*1e9),curves.get(n)]));
   q+=span;
 }
 return plan;
}
// Select a real conductor lane which contains *all* tempo instructions.
// A second staff may lack a mark, but cannot override it silently.
function conductor(sheets,curves,index){
 const rows=[];
 for(const s of sheets){
   const m=s.measures[index];
   for(const events of [m.events,...Object.values(m.layers??{})])if(events?.length)
     rows.push({events,changes:changes(events,curves)});
 }
 const lead=rows.reduce((a,b)=>b.changes.length>a.changes.length?b:a);
 const marks=new Set(lead.changes);
 if(rows.some(row=>row.changes.some(mark=>!marks.has(mark))))fail(index,'同時に適用できない速度指示があります');
 const layers={};
 let voice=2;
 for(const row of rows)if(row!==lead)layers[voice++]=row.events;
 return {id:'ensemble-'+index,events:lead.events,layers};
}
export function rehearsal(session,first,last,active,bpm,{written=false,afterJump=false,occurrence=1,rate=100}={}){
 if(!active.length||!Number.isInteger(first)||!Number.isInteger(last)||first<0||last<first||last>=session.sizes.length||
    !Number.isSafeInteger(occurrence)||occurrence<1||!Number.isFinite(bpm)||bpm<10||bpm>720)
   throw Error('合奏する小節と譜表、速度、通過回を確認してください');
 const sheets=session.sheets.filter(s=>!s.alternative||active.includes(s));
 if(new Set(active).size!==active.length||!active.every(s=>sheets.includes(s)))throw Error('譜表の組み合わせを確認してください');
 const curves=new Map(),ramps=new Map();
 for(const sheet of sheets){
   for(const [e,v] of hairpinSteps(sheet.measures,time))ramps.set(e,v);
   for(const voice of [1,2,3,4]){
     const rows=voice===1?sheet.measures:sheet.measures.map(m=>({events:m.layers?.[voice]??[]}));
     for(const [e,v] of curveSteps(rows,time))curves.set(e,v);
   }
 }
 const bars=session.sizes.map((_,i)=>conductor(sheets,curves,i));
 if(!written)navigation(sheets,bars);
 const route=indexedRoute(bars,{afterJump});
 const start=route.occurrence(first,occurrence);
 const range=bars.slice(first,last+1).map(m=>m.id);
 const end=playbackEnd(route,start,range);
 const costs=new Map();
 function cost(m){
   if(!costs.has(m))costs.set(m,[m.events,...Object.values(m.layers)].reduce(
     (sum,row)=>sum+row.reduce((n,e)=>n+playCost(e),0),0));
   return costs.get(m);
 }
 return {session,route,active,bpm,rate,curves,ramps,start,end,
   chunk:offset=>playbackSlice(route,offset,range,cost,end)};
}
