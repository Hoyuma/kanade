import {sampleBox} from './paper.mjs';
import {region,fragments} from './alignment.mjs';
import {esc,name} from './score.mjs';
import {sum,groups,dynamics} from './model.mjs';
import {system,layout} from './system.mjs';
import {colors} from './ink.mjs';
export const button=(op,s,on=false,title='',cls='')=>'<button type="button" data-do="'+op+'" class="'+cls+(on?' on':'')+'" '+(title?'aria-label="'+esc(title)+'" title="'+esc(title)+'"':'')+'>'+s+'</button>';
const b=button;
function icon(d){
 const dot=[3,6].includes(d)?'<circle cx="22" cy="18" r="1.6"/>':'';
 const lines=d<=1?'<path d="M15 2q12 6 5 13q1 -5 -5 -6Z"/>'+(d===.5?'<path d="M15 8q12 6 5 13q1 -5 -5 -6Z"/>':''):'';
 return '<svg viewBox="0 0 26 28" width="24" height="27" fill="currentColor" aria-hidden="true"><ellipse cx="10" cy="'+(d===8?15:21)+'" rx="5.3" ry="3.5" fill="'+(d>=4?'none':'currentColor')+'" stroke="currentColor" stroke-width="1.7" transform="rotate(-20 10 '+(d===8?15:21)+')"/>'+(d===8?'':'<path d="M15 20V2" stroke="currentColor" stroke-width="1.7"/>')+lines+dot+'</svg>'
}
export const lengths=[[8,'全音符'],[6,'付点二分音符'],[4,'二分音符'],[3,'付点四分音符'],[2,'四分音符'],[1,'八分音符'],[.5,'十六分音符']];
const tabs=(key,list,now)=>list.map(([v,s])=>b(key+':'+v,s,v===now)).join('');
export function inkTools(u){
 return '<div class="command inktools">'+tabs('mode',[['select','選択'],['pen','ペン'],['text','文字'],['erase','消しゴム']],u.mode)+
 colors.map((color,i)=>b('color:'+i,'<span class="swatch" style="background:'+color+'"></span>',i===u.color,['赤','青','緑','黒'][i])).join('')+b('thick','太線',u.thick)+'</div>'
}
export function palette(c,u,at,j){
 const n=c.bars[at][j];
 const grid=(key,list,now,cls='')=>'<div class="cells '+cls+'">'+list.map(([v,s,t])=>b(key+':'+v,s,v===now,t||'')).join('')+'</div>';
 const group=(label,body,open=true)=>'<details '+(open?'open':'')+'><summary>'+label+'</summary>'+body+'</details>';
 const beat=+(1+sum(c.bars[at].slice(0,j))/2).toFixed(2);
 return '<aside class="palette"><div class="focus"><small>第'+(at+1)+'小節　'+beat+'拍目'+(c.sourceHash&&n.u==null?'　横位置は推定':'')+'</small><div class="row between"><strong>'+name(n)+'</strong>'+b('step:-1','‹',false,'前の音')+b('step:1','›',false,'次の音')+b('palette','×',false,'校訂欄を閉じる')+'</div></div>'+
 group('音高 ・ 臨時記号','<div class="cells sym">'+b('semi:-1','↓',false,'半音下げる')+b('semi:1','↑',false,'半音上げる')+b('respell','異名')+'</div>'+grid('alt',[[-1,'♭','フラット'],[0,'♮','ナチュラル'],[1,'♯','シャープ']],n.r?null:n.a,'sym'))+
 group('音価','<div class="cells">'+lengths.slice().reverse().map(([d,t])=>b('dur:'+d,icon(d),d===(u.mode==='input'?u.duration:n.d),t)).join('')+b('rest','休',n.r,'休符と音符を切り替え')+'</div>')+
 group('つながり ・ 入力','<div class="cells wide">'+b('tie','タイ',n.tie)+b('slur','スラー',!!n.slur||!!u.from)+b('triplet','3連符',!!n.tri)+b('mode:input','音符入力',u.mode==='input')+'</div>')+
 group('強弱記号',grid('dyn',dynamics.slice(1).map(t=>[t,t]),n.dyn,'dynamics')+grid('wedge',[['crescendo','＜','クレッシェンド'],['diminuendo','＞','ディミヌエンド']],n.wedge,'wide'))+
 group('アーティキュレーション',grid('art',[['staccato','•','スタッカート'],['tenuto','–','テヌート'],['accent','>','アクセント'],['strong-accent','∧','マルカート'],['staccatissimo','▾','スタッカティッシモ'],['fermata','𝄐','フェルマータ']],n.art,'sym'))+
 group('装飾音・装飾記号',grid('grace',[[1,'上の前打音'],[-1,'下の前打音']],n.grace,'wide')+grid('art',[['trill','tr','トリル'],['turn','∽','ターン'],['mordent','⌁','モルデント']],n.art,'sym'))+
 group('弓順・'+(c.bass?'ポジション':'運指'),grid('bow',[['down-bow','Π 下げ弓'],['up-bow','∨ 上げ弓']],n.bow,'wide')+grid('finger',(c.bass?'1234567':'01234').split('').map(s=>[s,s]),n.finger))+
 group('拍子・音部記号',grid('meter',['2/4','3/4','4/4','6/8'].map(t=>[t,t]),c.meters[at])+grid('clef',[[0,'ト音'],[1,'ヘ音']],+c.clefs[at],'wide')+'<small>選択小節のみ変更</small>')+'</aside>'
}
export function board(c,u,at,j,start,view,ready){
 const list=[],cuts=[],staves=groups(start,c.bars.length,u.cols,u.rows);
 function row(ids,source){
 const layer=source?'source':'edit',raw=source&&(!!c.file||ids.some(i=>c.measures[i].regions.length||!c.ref?.[c.measures[i].sampleIndex]));
 const sheet=source&&!raw?{measures:c.measures,bars:c.measures.map(m=>c.ref[m.sampleIndex]??m.events),meters:c.measures.map(()=>'4/4'),clefs:c.measures.map(()=>c.bass)}:c;
 const g=layout(sheet,ids,u.cols,u);
 let svg=system(sheet,g,at,j,source);
 if(raw){
 const pieces=g.bars.map(({i,left,width})=>{
 const m=c.measures[i];
 if(!ready||(!m.regions.length&&m.sampleIndex==null))
   return '<div style="left:'+left/g.w*100+'%;width:'+width/g.w*100+'%">'+b('map:'+i,(i+1)+' ・範囲を指定')+'</div>';
 const parts=m.regions.length?fragments(m.regions):[{start:0,end:1}];
 return parts.map(({region:r,start,end})=>{
 const cut=cuts.push({region:r,index:m.sampleIndex})-1;
 const top=g.line-40-(r?(r.staffTop-r.y)*10/r.staffSpace:50);
 const height=r?r.h*10/r.staffSpace:140;
 return '<div style="left:'+(left+start*width)/g.w*100+'%;width:'+width*(end-start)/g.w*100+'%;top:'+top/g.h*100+'%;height:'+height/g.h*100+'%"><canvas data-cut="'+cut+'"></canvas></div>';
 }).join('')
 }).join('');
 svg='<div class="slices">'+pieces+'</div><svg class="system overlay" viewBox="0 0 '+g.w+' '+g.h+'"><g class="marks"></g></svg>';
 }
 list.push({g,layer});
 return '<div class="line '+layer+(raw?' raw':'')+'" style="max-width:'+Math.round(g.w*1.65)+'px;min-width:'+Math.round(g.w*.64)+'px">'+(view==='both'?'<span class="rowtag">'+(source?'原譜':'編集譜')+'</span>':'')+svg+'</div>'
 }
 if(u.layout==='page'&&ready){
   const printed=()=>'<canvas class="original" data-page-number="'+u.page+'"></canvas>';
   function pageLayer(layer){
     let bars='';
     c.measures.forEach((m,i)=>{
       const regions=m.regions.length?m.regions:m.sampleIndex!=null?[region(sampleBox(m.sampleIndex),'sample')]:[];
       for(const {region:r,start,end} of fragments(regions)){
         if(r.page!==u.page)continue;
         const g=layout(c,[i],1),bar=g.bars[0];
         const box=[bar.left+start*bar.width,g.line-40+(r.y-r.staffTop)*10/r.staffSpace,bar.width*(end-start),r.h*10/r.staffSpace].join(' ');
         const svg=layer==='edit'?system(c,g,at,j):'<svg class="system"><g class="marks"></g></svg>';
         bars+=svg.replace(/<svg /,'<svg preserveAspectRatio="none" style="left:'+r.x*100+'%;top:'+r.y*100+'%;width:'+r.w*100+'%;height:'+r.h*100+'%" ').replace(/ viewBox="[^"]*"/,'').replace('<svg ','<svg viewBox="'+box+'" ');
         list.push({g,layer});
       }
     });
     return '<div class="original-page '+layer+'">'+printed()+bars+'</div>';
   }
   const html=view==='both'?pageLayer('source')+pageLayer('edit'):pageLayer(view==='source'?'source':'edit');
   return {html,list,cuts};
 }
 const html=staves.map(ids=>'<div class="pair '+(view==='overlay'?'stacked':'')+'">'+(view!=='edit'?row(ids,true):'')+(view!=='source'?row(ids,false):'')+'</div>').join('');
 return {html,list,cuts}
}
export function steppers(u){
 const counter=(key,label,val)=>'<span class="counter">'+b('size:'+key+':-1','−',false,label+'を減らす')+'<strong>'+val+label+'</strong>'+b('size:'+key+':1','＋',false,label+'を増やす')+'</span>';
 return '<div class="row dimensions">'+counter('cols','小節',u.cols)+' × '+counter('rows','行',u.rows)+'</div>'
}
export function transport(c,u,start,count,bpm,loop,tick){
 const end=Math.min(start+count,c.bars.length);
 return '<div class="transport row">'+b('play','▶ 再生',false,'再生と停止','play')+b('loop','反復',loop)+b('tick','拍音',tick)+'<label><span id="tempo">♩ = '+bpm+'</span><input id="speed" type="range" min="36" max="192" aria-label="テンポ" value="'+bpm+'"></label><span class="push"></span><div class="row unit">送り'+tabs('unit',[['bar','小節'],['row','行'],['page','ページ']],u.unit)+'</div><div class="row jump">'+b('prev','前へ')+'<input id="jump" aria-label="開始小節" type="number" value="'+(start+1)+'" min="1" max="'+c.bars.length+'"> 〜 '+end+' / '+c.bars.length+b('next','次へ')+'</div></div>'
}
