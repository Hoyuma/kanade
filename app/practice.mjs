import {uid} from './document.mjs';
import {download} from './transfer.mjs';

const int=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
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
   typeof p.lead==='boolean'&&typeof p.loop==='boolean'&&typeof p.tick==='boolean'):[];
 return {active:plans.find(p=>p.id===raw.active)?.id||null,plans};
}
export function practiceSummary(c,p){
 const pos=position(c,p);
 return (pos?'第 '+pos.label+' 小節':'小節構成の変更あり')+'　♩ '+p.bpm+' / '+p.target+'（'+Math.round(p.bpm/p.target*100)+'%）　'+p.completed+' 回';
}
export function selectPlan(c,prefs,first,last,options){
 if(!int(first,1,c.measures.length)||!int(last,first,c.measures.length))throw Error('小節範囲を確認してください。');
 let plan=prefs.plans.find(p=>{
   const here=position(c,p);
   return here?.first===first&&here.last===last;
 });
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
   return [c.title,c.part,pos?.first??'要確認',pos?.last??'要確認',p.bpm,p.target,p.step,p.completed];
 });
 return '\uFEFF'+[['曲名','パート','開始小節','終了小節','テンポ','目標','刻み','完走回数'],...rows].map(row=>row.map(csvCell).join(',')).join('\r\n')+'\r\n';
}

export function practiceDialog({c,prefs,pinned,start,count,bpm,loop,tick,dialog,choose}){
 const pos=position(c,pinned);
 const field=(key,label,value,min,max)=>'<label class="field">'+label+'<input required type="number" min="'+min+'" max="'+max+'" name="'+key+'" value="'+value+'"></label>';
 const check=(key,label,on)=>'<label><input type="checkbox" name="'+key+'" '+(on?'checked':'')+'> '+label+'</label>';
 dialog('反復範囲とテンポ段階','<form id="practicePlan"><div class="fields">'+field('first','開始小節',pos?.first??start+1,1,c.measures.length)+
   field('last','終了小節',pos?.last??Math.min(c.measures.length,start+count),1,c.measures.length)+field('bpm','今のテンポ',bpm,36,192)+
   field('target','目標テンポ',pinned?.target??Math.max(bpm,100),36,192)+field('step','テンポの刻み',pinned?.step??4,1,40)+
   '</div><div class="row">'+check('loop','反復',loop)+check('tick','拍音',tick)+check('lead','最初に 1 小節カウント',pinned?.lead)+'</div>'+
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
     choose(selectPlan(c,prefs,+el.first.value,+el.last.value,{bpm:+el.bpm.value,target:+el.target.value,step:+el.step.value,lead:el.lead.checked,loop:el.loop.checked,tick:el.tick.checked}));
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
     choose(prefs.plans.find(x=>x.id===prefs.active));
   };
   row.append(button,drop);$('plans').append(row);
 }
 $('practiceCsv').onclick=()=>download(new Blob([csv(c,prefs)],{type:'text/csv;charset=utf-8'}),c.title+'-練習.csv');
}
