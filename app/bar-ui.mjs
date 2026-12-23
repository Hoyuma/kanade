// Choose how measures are joined or split, with the result drawn before it is taken.
import {joinPlan,joinBars,splitBar,splitPoints,cutShare,group} from './bar-repair.mjs';
import {measureView,trial,around} from './measure-view.mjs';
import {esc,name} from './score.mjs';
import {noteSign} from './palettes.mjs';
import {baseDuration,dotted,time} from './model.mjs';

const b=(op,label,cls='',extra='')=>'<button type="button" data-bar="'+op+'" class="'+cls+'"'+extra+'>'+label+'</button>';
const beats=d=>String(+(d/2).toFixed(3));
const noteText=n=>(n.r?'休符':esc([n,...n.chord??[]].map(name).join('＋')))+'<small>'+(noteSign(baseDuration(n.d))||'')+(dotted(n.d)?'・':'')+'</small>';
const picture=(reader,regions,extra='')=>reader&&regions.length?'<div class="bar-source"><canvas aria-label="原譜"></canvas>'+extra+'</div>':'';
const drawSource=(root,reader,spot)=>{const canvas=root.querySelector('.bar-source canvas');if(canvas)reader.crop(canvas,spot.box).catch(()=>canvas.parentElement?.replaceWith('原譜を表示できません。'))};

export function joinPanel(root,{c,first,last,reader,apply,cancel}){
 const plan=joinPlan(c,first,last),list=c.measures.slice(first,last+1),regions=list.flatMap(m=>m.regions.length?m.regions:m.candidates),spot=regions.length?around(regions):null;
 let mode=plan.guess,keep=new Set(plan.presets[mode]);
 const names={all:'全部つなげる',notes:'音符だけ残す',first:'前の小節だけ残す',last:'後ろの小節だけ残す'};
 function draw(){
   const total=plan.length(keep),over=Object.entries(total).filter(([,s])=>s>plan.size+1e-6),short=plan.size-(total[1]??0);
   const {next,error}=over.length?{}:trial(c,d=>joinBars(d,first,last,keep));
   root.innerHTML='<div class="bar-panel"><div class="bar-body"><h3>第 '+(first+1)+'〜'+(last+1)+' 小節を1つにまとめる</h3>'+picture(reader,regions)+
     '<h4>残す音を選ぶ</h4><div class="bar-presets">'+Object.keys(plan.presets).sort((a,b)=>Object.keys(names).indexOf(a)-Object.keys(names).indexOf(b)).map(k=>b('mode:'+k,last-first>1&&k==='first'?'先頭の小節だけ残す':last-first>1&&k==='last'?'最後の小節だけ残す':names[k],mode===k?'on':'')).join('')+'</div>'+
     '<div class="bar-chips">'+list.map((m,k)=>'<div><small>第 '+(first+k+1)+' 小節</small>'+plan.items.filter(x=>x.i===first+k).map(x=>b('note:'+x.n.id,(x.v>1?'<i>声'+x.v+'</i>':'')+noteText(x.n),keep.has(x.n.id)?'on':'',' aria-pressed="'+keep.has(x.n.id)+'"')).join('')+'</div>').join('')+'</div>'+
     '<p class="bar-sum'+(over.length?' over':'')+'">'+(over.length?'<b>'+beats(Math.max(...over.map(([,s])=>s))-plan.size)+' 拍多い</b>　押して外す音を選んでください':'選んだ音 '+beats(total[1]??0)+' 拍 / 1小節 '+beats(plan.size)+' 拍'+(short>1e-6?'　残りは休符で埋めます':''))+'<small>　4分音符＝1拍</small></p>'+
     '<h4>まとめた後</h4><div class="bar-after">'+(next?measureView(next,first):'<p>'+esc(error||'音を減らすと、ここに結果を表示します。')+'</p>')+'</div></div>'+
     '<div class="bar-foot">'+b('cancel','やめる')+b('apply','この内容でまとめる','prime',next?'':' disabled')+'</div></div>';
   drawSource(root,reader,spot);
 }
 root.onclick=e=>{
   const t=e.target.closest('[data-bar]');if(!t)return;
   const [op,v]=t.dataset.bar.split(':');
   if(op==='cancel')return cancel();
   if(op==='apply')return apply(d=>joinBars(d,first,last,keep),keep);
   if(op==='mode'){mode=v;keep=new Set(plan.presets[v])}
   if(op==='note'){
     const x=plan.items.find(x=>x.n.id===v),row=plan.items.filter(y=>y.i===x.i&&y.v===x.v).map(y=>y.n),k=row.indexOf(x.n),[a,z]=group(row,k),on=!keep.has(v);
     for(const n of row.slice(a,z+1))on?keep.add(n.id):keep.delete(n.id);
     mode=null;
   }
   const body=root.querySelector('.bar-body'),top=body.scrollTop;draw();root.querySelector('.bar-body').scrollTop=top;
 };
 draw();
}
export function splitPanel(root,{c,i,reader,apply,cancel}){
 const m=c.measures[i],points=splitPoints(m),regions=m.regions.length?m.regions:m.candidates,spot=regions.length?around(regions,0):null;
 let k=points.reduce((best,p)=>Math.abs(m.events.slice(0,p).reduce((s,n)=>s+time(n),0)*2-m.events.reduce((s,n)=>s+time(n),0))<Math.abs(m.events.slice(0,best).reduce((s,n)=>s+time(n),0)*2-m.events.reduce((s,n)=>s+time(n),0))&&p?p:best,points.at(-1)),share=null,lead=[false,false],fill=true;
 const width=()=>share??cutShare(m,k),one=regions.length===1;
 function draw(){
   const {next,error}=trial(c,d=>splitBar(d,i,k,{share:width(),lead,fill}));
   const at=points.indexOf(k),tail=k>=m.events.length;
   root.innerHTML='<div class="bar-panel"><div class="bar-body"><h3>第 '+(i+1)+' 小節を2つに分ける</h3>'+picture(reader,regions,one?'<u style="left:'+width()*100+'%"></u>':'')+
     (reader&&one?'<label class="bar-cut">原譜の区切り線の位置<input type="range" min="5" max="95" value="'+Math.round(width()*100)+'" aria-label="原譜の区切り線の位置"></label>':'')+
     '<h4>次の小節へ送る、最初の音を選ぶ</h4><div class="bar-now">'+measureView(c,i,{attr:'data-pick',at:tail?-1:k})+'</div>'+
     '<div class="bar-step">'+b('step:-1','‹ 前の音','',at>0?'':' disabled')+'<strong>'+(tail?'後ろの小節は休符だけ':(k?k+'番目までが前、':'全部を後ろへ。')+(k+1)+'番目から後ろ')+'</strong>'+b('step:1','次の音 ›','',at<points.length-1?'':' disabled')+'</div>'+
     '<h4>分けた後</h4>'+(next?'<div class="bar-halves">'+[0,1].map(h=>'<figure><figcaption>第 '+(i+h+1)+' 小節</figcaption>'+measureView(next,i+h)+
       (fill&&next.measures[i+h].events.some(n=>n.r)&&next.measures[i+h].events.some(n=>!n.r)?b('lead:'+h,lead[h]?'足した休符を後ろへ':'足した休符を前へ'):'')+'</figure>').join('')+'</div>':'<p class="bar-sum over">'+esc(error)+'</p>')+'<label class="bar-short"><input type="checkbox"'+(fill?'':' checked')+'> 休符で埋めず、短い小節のまま残す（反復記号が小節の途中にあるとき）</label></div>'+
     '<div class="bar-foot">'+b('cancel','やめる')+b('apply','この位置で分ける','prime',next?'':' disabled')+'</div></div>';
   drawSource(root,reader,spot);
 }
 const move=()=>{const body=root.querySelector('.bar-body'),top=body.scrollTop;draw();root.querySelector('.bar-body').scrollTop=top};
 root.oninput=e=>{if(e.target.type==='range'){share=e.target.value/100;root.querySelector('.bar-source u').style.left=share*100+'%'}};
 root.onchange=e=>{if(e.target.type==='checkbox'){fill=!e.target.checked;move()}};
 root.onclick=e=>{
   const note=e.target.closest('[data-pick]');
   if(note){
     const j=+note.dataset.pick.split(':')[2];
     if(Number.isInteger(j)){k=points.findLast(p=>p<=j)??points[0];return move()}
   }
   const t=e.target.closest('[data-bar]');if(!t)return;
   const [op,v]=t.dataset.bar.split(':');
   if(op==='cancel')return cancel();
   if(op==='apply'){const at=k,opts={share:width(),lead,fill};return apply(d=>splitBar(d,i,at,opts))}
   if(op==='step')k=points[points.indexOf(k)+Number(v)]??k;
   if(op==='lead')lead[v]=!lead[v];
   move();
 };
 draw();
}
