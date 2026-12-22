import {uid} from './document.mjs';

export const labels={stop:'途中停止',retry:'弾き直し',complete:'完走',take:'録音',played:'弾いた'};
const id=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(x);
const short=x=>typeof x==='string'&&x.length<=1024;
const bpm=x=>Number.isInteger(x)&&x>=36&&x<=192;
const int=Number.isSafeInteger;
export const practiceRates=[25,50,60,70,75,80,90,100,110,125,150,175,200];
export function settingsForHistory(u,loop,tick,pass=1,lead=false){
 return {pass,lead,loop,tick,rate:u.rate??100,expand:!!u.expand,afterJump:!!u.afterJump};
}
export function replaySettings(e,intact=true){
 const opts=e.playback??{rate:100,expand:true,afterJump:false,pass:1,loop:false,tick:false,lead:false};
 return {...opts,pass:intact?opts.pass:1,loop:intact&&opts.loop,lead:intact&&opts.lead};
}
export function validEntry(e){
 if(e?.playback!==undefined){
   const p=e.playback;
   if(!p||p.startId!==undefined&&(!id(p.startId)||!Array.isArray(e.ids)||!e.ids.includes(p.startId))||
      !practiceRates.includes(p.rate)||!int(p.pass)||p.pass<1||
      !['loop','tick','expand','afterJump','lead'].every(k=>typeof p[k]==='boolean'))return false;
 }
 if(e?.schema!==1||!id(e.song)||!id(e.id)||!e.id.startsWith('event-')||typeof e.kind!=='string'||!Object.hasOwn(labels,e.kind)||
   !int(e.date)||e.date<0||e.date>8640000000000000||!bpm(e.bpm)||!bpm(e.target)||
   ![e.title,e.part,e.number,e.last,e.rehearsal].every(short)||
   !Array.isArray(e.ids)||!e.ids.length||e.ids.length>512||!e.ids.every(id)||
   new Set(e.ids).size!==e.ids.length||!e.ids.includes(e.focus)||!id(e.note))return false;
 const a=e.audio;
 if(e.kind!=='take')return a==null;
 return typeof a?.hash==='string'&&/^[a-f0-9]{64}$/.test(a.hash)&&int(a.duration)&&a.duration>0&&a.duration<=120000&&
   (a.expected===null||int(a.expected))&&Array.isArray(a.points)&&a.points.length===e.ids.length&&
   a.points.every((p,i)=>p?.id===e.ids[i]&&int(p.ms))&&Array.isArray(a.attacks)&&a.attacks.length<=256&&
   a.attacks.every(p=>int(p?.ms)&&p.ms>=0&&p.ms<=a.duration&&
     (p.pitch===null&&p.cents===null||int(p.pitch)&&int(p.cents)&&Math.abs(p.cents)<=50));
}

export function entry(c,kind,bars,bpm,target,focus=bars[0],note=focus.events[0]){
 return {schema:1,id:uid('event'),song:c.id,title:c.title,part:c.part,date:Date.now(),kind,
   ids:bars.map(m=>m.id),focus:focus.id,note:note.id,number:bars[0].number,last:bars.at(-1).number,
   rehearsal:focus.rehearsal||'',bpm,target:target??Math.max(100,bpm)};
}

export function locateEntry(c,e){
 const i=c.measures.findIndex(m=>m.id===e.focus);
 if(i<0)return null;
 const j=c.measures[i].events.findIndex(n=>n.id===e.note);
 return {i,j};
}

export function difficulty(rows){
 const totals=new Map();
 for(const e of rows){
   if(e.kind!=='stop'&&e.kind!=='retry')continue;
   const value=totals.get(e.focus)??{stop:0,retry:0,total:0};
   value[e.kind]++;value.total++;
   totals.set(e.focus,value);
 }
 return totals;
}

const cell=v=>{
 const s=String(v);
 return '"'+(/^\s*[=+@-]/.test(s)?"'":'')+s.replaceAll('"','""')+'"';
};
// PC archives use the original 16-column contract for both old and new
// records. Additional settings are covered by the existing JSON digest.
export function journalCsv(rows,extended=rows.some(e=>e.playback)){
 const data=rows.map(e=>[new Date(e.date).toISOString(),e.title,e.part,e.number,e.last,e.rehearsal,labels[e.kind],
   e.bpm,e.target,e.audio?e.id+'.wav':'',e.audio?.duration??'',e.focus,e.note,e.ids.join(' '),
   e.audio?.points.map(p=>p.ms).join(' ')??'',e.audio?.attacks.map(p=>p.ms).join(' ')??'',e.playback?.pass??'',e.playback?.rate??'',
   e.playback?(e.playback.expand?'展開':'省略'):'',e.playback?(e.playback.afterJump?'あり':'なし'):'',e.playback?.startId??'']);
 return '\uFEFF'+[['日時 UTC','曲名','パート','開始印刷番号','終了印刷番号','練習記号','記録','テンポ','目標',
   '録音','長さ ms','対象小節 ID','音 ID','範囲 ID','小節開始推定 ms','発音推定 ms','開始通過回','練習倍率 (%)','反復','指定のない再反復','再生開始小節 ID'],...data]
   .map(r=>(extended?r:r.slice(0,16)).map(cell).join(',')).join('\r\n')+'\r\n';
}
