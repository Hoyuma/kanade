// All songs with the state of their latest request, to go from one to the next.
import {jobInfo,jobText,lastAsked} from './job-ui.mjs';
import {esc} from './score.mjs';
import {keepStrips} from './strips.mjs';

const groups=[['all','すべて'],['none','未依頼'],['busy','進行中'],['done','結果を確認'],['adopted','採用済み']];
let group='all',top=0;
export const groupOf=info=>!info||['cancelled','removed'].includes(info.state)?'none':info.adopted?'adopted':['done','elsewhere'].includes(info.state)?'done':'busy';
const when=at=>at?new Date(at).toLocaleString('ja-JP',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}):'';

export function jobList({items,dialog,dlg,refresh,hasSource}){
 dialog('結への依頼','<p class="hint">曲ごとに、いちばん新しい依頼の状態を出します。依頼したあとは、ここに戻って次の曲を選べます。</p><div class="jobs"></div>');
 const root=dlg.querySelector('.jobs');
 function draw(){
   if(!root.isConnected)return;
   const rows=items.map(x=>({x,info:jobInfo(x),source:hasSource(x)})).map(r=>({...r,group:groupOf(r.info)}));
   // Songs that cannot be sent come last.
   rows.sort((a,b)=>Number(b.source||!!b.info)-Number(a.source||!!a.info));
   const shown=rows.filter(r=>group==='all'||r.group===group);
   const put=keepStrips(root);
   root.innerHTML='<div class="jobs-tabs">'+groups.map(([k,t])=>'<button type="button" data-group="'+k+'" class="'+(k===group?'on':'')+'" aria-pressed="'+(k===group)+'">'+t+' '+(k==='all'?rows.length:rows.filter(r=>r.group===k).length)+'</button>').join('')+'</div><div class="jobs-list">'+
     (shown.map(({x,info,source,group})=>'<div class="jobs-row'+(x.id===lastAsked()?' latest':'')+'"><div><strong>'+esc(x.title)+'</strong><small>'+esc(x.part)+(info?.at?'　'+when(info.at)+' に依頼':'')+(x.id===lastAsked()?'　いま依頼した曲':'')+'</small></div>'+
       '<span class="jobs-state s-'+(info?.state==='failed'?'failed':group)+'">'+(info?esc(jobText(info)):source?'未依頼':'原譜なし')+'</span>'+
       '<button type="button" data-do="request:'+esc(x.id)+'" class="'+(group==='done'?'prime':'')+'">'+(group==='done'?'結果を見る':group==='none'&&source?'依頼する':'開く')+'</button></div>').join('')||'<p>この状態の曲はありません。</p>')+'</div>';
   put();
 }
 root.onclick=e=>{const b=e.target.closest('[data-group]');if(b){group=b.dataset.group;draw()}};
 dlg.addEventListener('scroll',()=>{if(root.isConnected)top=dlg.scrollTop});
 draw();dlg.scrollTop=top;
 const update=()=>{const y=dlg.scrollTop;draw();if(root.isConnected)dlg.scrollTop=y};
 addEventListener('kanade-jobs',function tell(){if(root.isConnected)update();else removeEventListener('kanade-jobs',tell)});
 refresh();
}
