import {indexedRoute,playbackEnd} from './route.mjs';
import {difficulty,practiceRates} from './journal.mjs';
export {practiceRates};
import {uid} from './document.mjs';
import {download} from './transfer.mjs';
import {button as b} from './ui.mjs';

const int=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
export function historyRange(measures,route,start,end,range){
 // Preserve the physical span even when an ending is skipped. A jump may
 // place the first sounding measure anywhere inside this span.
 if(range){
   const selected=new Set(range);
   return measures.filter(m=>selected.has(m.id));
 }
 const played=measures.map(m=>{
   const hit=route.next(bar=>bar===m,start);
   return hit>=start&&hit<end;
 });
 return measures.slice(played.indexOf(true),played.lastIndexOf(true)+1);
}
export function visitPass(route,offset){
 const index=route.at(offset).index;
 let lo=1,hi=offset+1;
 while(lo<=hi){
   const mid=lo+Math.floor((hi-lo)/2),at=route.occurrence(index,mid);
   if(at===offset)return mid;
   if(at<0||at>offset)hi=mid-1;
   else lo=mid+1;
 }
 throw Error('開始小節の通過回を確認してください。');
}
export function practiceStart(route,index,pass=1){
 if(!int(pass,1,Number.MAX_SAFE_INTEGER))throw Error('開始する通過回を確認してください。');
 const offset=route.occurrence(index,pass);
 if(!int(offset,0,route.length-1))throw Error('指定した開始回は演奏順にありません。反復の設定を確認してください。');
 return offset;
}
export function validateStart(c,first,last,options){
 if(!int(first,1,c.measures.length)||!int(last,first,c.measures.length))throw Error('小節範囲を確認してください。');
 if(!practiceRates.includes(options.rate))throw Error('練習倍率を確認してください。');
 const route=indexedRoute(c.measures,{skip:!options.expand,afterJump:options.afterJump});
 const offset=practiceStart(route,first-1,options.pass);
 playbackEnd(route,offset,c.measures.slice(first-1,last).map(m=>m.id));
 return offset;
}
export function checkedPlan(c,prefs,first,last,options){
 validateStart(c,first,last,options);
 return selectPlan(c,prefs,first,last,options);
}
export function position(c,p){
 if(!p?.ids?.length)return;
 const first=c.measures.findIndex(m=>m.id===p.ids[0]);
 if(first<0||!p.ids.every((id,i)=>c.measures[first+i]?.id===id))return;
 return {first:first+1,last:first+p.ids.length,label:(first+1)+'〜'+(first+p.ids.length)};
}
export function plans(raw){
 const saved=raw?.plans;
 const plans=Array.isArray(saved)?saved.filter(p=>
   typeof p?.id==='string'&&Array.isArray(p.ids)&&int(p.ids.length,1,512)&&
   int(p.bpm,36,192)&&int(p.target,36,192)&&int(p.step,1,40)&&int(p.completed,0,Number.MAX_SAFE_INTEGER)&&
   (p.pass===undefined||int(p.pass,1,Number.MAX_SAFE_INTEGER))&&
   (p.rate===undefined||practiceRates.includes(p.rate))&&
   (p.expand===undefined||typeof p.expand==='boolean')&&(p.afterJump===undefined||typeof p.afterJump==='boolean')&&
   typeof p.lead==='boolean'&&typeof p.loop==='boolean'&&typeof p.tick==='boolean'):[];
 return {active:plans.find(p=>p.id===raw.active)?.id||null,plans};
}
export function practiceSummary(c,p){
 const pos=position(c,p);
 return (pos?'第 '+pos.label+' 小節':'小節構成の変更あり')+(p.pass>1?'　'+p.pass+'回目から':'')+(p.rate&&p.rate!==100?'　倍率 '+p.rate+'%':'')+'　♩ '+p.bpm+' / '+p.target+'（'+Math.round(p.bpm/p.target*100)+'%）　'+p.completed+' 回';
}
export function tempoSteps(bpm,target,step){
 const values=new Set([bpm,target]);
 for(let i=-2;i<=4;i++){
   const n=bpm+i*step;
   if(n>=36&&n<=Math.max(bpm,target))values.add(n);
 }
 return [...values].sort((a,b)=>a-b);
}
export function practicePanel(c,prefs,u,bpm,logs=[],at=0){
 const stats=difficulty(logs);
 const hot=c.measures.map((m,i)=>({i,total:stats.get(m.id)?.total||0})).filter(x=>x.total)
   .sort((a,b)=>b.total-a.total).slice(0,4);
 const target=u.rehearse?.target??Math.max(bpm,100),step=u.rehearse?.step??4;
 const choose=u.pick==null?'範囲を選ぶ':u.pick<0?'始点を押す':'終点を押す';
 const saved=prefs.plans.map((p,i)=>{
   const pos=position(c,p);
   if(!pos)return '<p class="hint">小節構成の変更あり。範囲を再指定してください。</p>';
   return b('usePlan:'+i,'<span>第 '+pos.label+' 小節'+(p.pass>1?' ・ '+p.pass+'回目から':'')+'</span><small>'+p.completed+' 回</small>',
     p.id===u.rehearse?.id,practiceSummary(c,p),'saved');
 }).join('');
 const steps=tempoSteps(bpm,target,step).map(n=>b('tempo:'+n,n,n===bpm,'♩='+n,n<bpm?'done':'')).join('');
 return '<aside class="practice-panel" aria-label="練習の設定">'+
   '<section><div class="row between"><h3>反復範囲</h3>'+b('pick',choose,u.pick!=null)+'</div>'+
   (saved||'<p class="hint">始点と終点を譜面で選びます。1 小節だけなら同じ小節を 2 回押します。</p>')+
   b('practicePlan','範囲とテンポを設定')+'</section>'+
   '<section><h3>テンポ段階 <small>目標 ♩='+target+'</small></h3>'+
   '<div class="tempo-steps">'+steps+'</div><p class="hint">'+step+' 刻み ・ 目標の '+Math.round(100*bpm/target)+'%</p>'+
   '<p class="hint">最後まで再生するたびに、保存した範囲の回数が増えます。</p></section>'+
   '<section><h3>音楽研究 <small>第 '+(at+1)+' 小節</small></h3><div class="study-actions">'+
   b('study:0','音と奏法')+b('study:2','● 録音比較')+b('retryBar','弾き直し ＋1')+b('study:1','苦手・履歴')+'</div>'+
   '<h3>苦手マップ</h3><p class="hint">途中停止 ＋ 弾き直し</p>'+
   (hot.map(x=>b('hot:'+x.i,'第 '+(x.i+1)+' 小節　'+x.total+' 回',false,'','hot-bar')).join('')||'<small>まだ記録がありません</small>')+'</section></aside>';
}
export function savedRange(c,prefs,first,last){
 return prefs.plans.find(p=>{
   const here=position(c,p);
   return here?.first===first&&here.last===last;
 });
}
export function selectPlan(c,prefs,first,last,options){
 if(!int(first,1,c.measures.length)||!int(last,first,c.measures.length))throw Error('小節範囲を確認してください。');
 let plan=savedRange(c,prefs,first,last);
 if(!plan){
   plan={id:uid('practice'),ids:c.measures.slice(first-1,last).map(m=>m.id),completed:0};
   prefs.plans.unshift(plan);
 }
 Object.assign(plan,options);
 prefs.active=plan.id;
 return plan;
}
const csvCell=v=>{
 const s=String(v);
 return '"'+(/^[\s]*[=+\-@]/.test(s)?"'":'')+s.replaceAll('"','""')+'"';
};
export function csv(c,prefs){
 const rows=prefs.plans.map(p=>{
   const pos=position(c,p);
   return [c.title,c.part,pos?.first??'要確認',pos?.last??'要確認',p.bpm,p.target,p.step,p.completed,p.pass??1,p.rate??100,p.expand===false?'省略':'展開',p.afterJump?'あり':'なし'];
 });
 return '\uFEFF'+[['曲名','パート','開始小節','終了小節','テンポ','目標','刻み','完走回数','開始通過回','練習倍率 (%)','反復','指定のない再反復'],...rows].map(row=>row.map(csvCell).join(',')).join('\r\n')+'\r\n';
}

export function practiceDialog({c,prefs,pinned,start,count,bpm,loop,tick,rate=100,expand=true,afterJump=false,dialog,choose}){
 const pos=position(c,pinned);
 const field=(key,label,value,min,max)=>'<label class="field">'+label+'<input required type="number" min="'+min+'" max="'+max+'" name="'+key+'" value="'+value+'"></label>';
 const check=(key,label,on)=>'<label><input type="checkbox" name="'+key+'" '+(on?'checked':'')+'> '+label+'</label>';
 dialog('反復範囲とテンポ段階','<form id="practicePlan"><div class="fields">'+field('first','開始小節',pos?.first??start+1,1,c.measures.length)+
   field('last','終了小節',pos?.last??Math.min(c.measures.length,start+count),1,c.measures.length)+field('bpm','今のテンポ',bpm,36,192)+
   field('target','目標テンポ',pinned?.target??Math.max(bpm,100),36,192)+field('step','テンポの刻み',pinned?.step??4,1,40)+
   field('pass','開始小節の何回目から',pinned?.pass??1,1,Number.MAX_SAFE_INTEGER)+
   '<label class="field">練習倍率<select name="rate">'+practiceRates.map(n=>'<option value="'+n+'"'+(n===rate?' selected':'')+'>'+n+'%</option>').join('')+'</select></label>'+
   '</div><p class="hint">通過回は曲頭から数え、D.C.・D.S. 後も含みます。範囲の外へ進む直前で終了します。</p>'+
   '<div class="row">'+check('expand','譜面の反復を展開',expand)+check('afterJump','戻った後も反復（未指定の箇所）',afterJump)+'</div>'+
   '<div class="row">'+check('loop','反復',loop)+check('tick','拍音',tick)+check('lead','最初に 1 小節カウント',pinned?.lead)+'</div>'+
   '<p id="planState" role="status"></p><div class="row"><button type="button" id="slower">一段戻す</button><button type="button" id="faster">次の速さ</button>'+
   '<button class="prime">この範囲を保存</button></div></form><h3>この端末の練習範囲</h3><p class="hint">最後まで再生すると 1 回に数えます。回数は範囲ごとの累計です。端末内だけに保存します。</p>'+
   '<div id="plans"></div><div class="row"><button id="practiceCsv">CSV を保存</button></div>');
 const $=id=>document.getElementById(id);
 const form=$('practicePlan'),el=form.elements;
 const show=()=>$('planState').textContent=el.target.valueAsNumber&&el.bpm.valueAsNumber?'目標の '+Math.round(el.bpm.valueAsNumber/el.target.valueAsNumber*100)+'%':'';
 show();form.oninput=show;
 $('slower').onclick=()=>{el.bpm.value=Math.max(36,+el.bpm.value-el.step.value);show()};
 $('faster').onclick=()=>{el.bpm.value=Math.min(+el.target.value,+el.bpm.value+Number(el.step.value));show()};
 form.onsubmit=e=>{
   e.preventDefault();
   try{
     choose(checkedPlan(c,prefs,+el.first.value,+el.last.value,{pass:+el.pass.value,rate:+el.rate.value,
       expand:el.expand.checked,afterJump:el.afterJump.checked,bpm:+el.bpm.value,target:+el.target.value,step:+el.step.value,lead:el.lead.checked,loop:el.loop.checked,tick:el.tick.checked}));
   }catch(error){$('planState').textContent=error.message}
 };
 for(const p of prefs.plans){
   const row=document.createElement('div');row.className='row';
   const button=document.createElement('button');button.textContent=practiceSummary(c,p);
   button.disabled=!position(c,p);button.onclick=()=>choose(p);
   const drop=document.createElement('button');drop.textContent='削除';
   drop.onclick=()=>{
     if(!confirm('この練習範囲と完走回数を削除しますか？'))return;
     prefs.plans=prefs.plans.filter(x=>x.id!==p.id);
     row.remove();choose(prefs.plans.find(x=>x.id===prefs.active),true);
   };
   row.append(button,drop);$('plans').append(row);
 }
 $('practiceCsv').onclick=()=>download(new Blob([csv(c,prefs)],{type:'text/csv;charset=utf-8'}),c.title+'-練習.csv');
}
