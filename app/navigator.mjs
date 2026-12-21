import {esc} from './score.mjs';
import {crop,pages,sampleBox} from './paper.mjs';
import {staff} from './staff.mjs';

const normal=value=>value.normalize('NFKC').trim().toUpperCase();
const label=(m,i)=>'第 '+(i+1)+' 小節'+(m.number===String(i+1)?'':'（印刷 '+esc(m.number)+'）')+(m.rehearsal?' ・ '+esc(m.rehearsal):'');
export function locations(c,query){
 const q=normal(query).replace(/^(?:第|練習番号|練習記号|小節)\s*/,'').replace(/\s*小節$/,'');
 return c.measures.flatMap((m,i)=>!q||[String(i+1),m.number,m.rehearsal??''].some(s=>normal(s)===q)?[i]:[]);
}
export function jumpMatches(c,query){
 if(!query.trim())return '';
 if(/^(?:ナビ|移動|練習番号|練習記号|小節|navigator)$/i.test(query))return '<button data-do="navigator">ナビゲーター ・ 小節と練習番号</button>';
 return locations(c,query).map(i=>'<button data-do="jumpTo:'+i+'">移動　'+label(c.measures[i],i)+'</button>').join('');
}

export function navigatorDialog(c,at,page,ready,dialog,edit,jumpPage){
 const sel=c.measures[at];
 dialog('ナビゲーター','<div class="row"><input id="locate" type="search" placeholder="小節番号・練習番号" aria-label="小節番号・練習番号">'+
   (ready?'<label>原譜 <input id="navPage" type="number" value="'+page+'" min="1" max="'+pages()+'"> / '+pages()+'</label><button id="movePage">ページへ</button>':'')+
   '</div><form id="letter" class="row"><label>第 '+(at+1)+' 小節の練習番号 <input maxlength="80" name="label" placeholder="A" value="'+esc(sel.rehearsal??'')+'"></label><button>設定</button></form>'+
   '<div id="overview"></div><div class="row between"><button id="earlier">前の 12 小節</button><small id="total"></small><button id="later">次の 12 小節</button></div>');
 const $=id=>document.getElementById(id),list=$('overview');
 const modal=list.closest('dialog');
 let first=12*Math.floor(at/12);
 const draw=()=>{
   const matches=locations(c,$('locate').value);
   list.innerHTML=matches.slice(first,first+12).map(i=>{
     const m=c.measures[i],box=m.regions[0]??(m.sampleIndex!=null?sampleBox(m.sampleIndex):null);
     const preview=box&&ready?'<canvas data-index="'+i+'"></canvas>':staff(m.events,m.clef,i,-1,true);
     return '<button data-do="jumpTo:'+i+'" class="'+(i===at?'on':'')+'">'+preview+
       '<span>'+label(m,i)+'</span>'+(box?'<small>'+box.page+' ページ</small>':'')+'</button>';
   }).join('')||'<p>該当なし</p>';
   $('earlier').disabled=first===0;
   $('later').disabled=first+12>=matches.length;
   $('total').textContent=matches.length?(first+1)+'〜'+Math.min(first+12,matches.length)+' / '+matches.length:'';
   for(const canvas of list.querySelectorAll('canvas')){
     const m=c.measures[+canvas.dataset.index];
     crop(canvas,m.regions[0]??sampleBox(m.sampleIndex)).catch(()=>canvas.replaceWith('原譜を確認'));
   }
 };
 $('earlier').onclick=()=>{first=Math.max(0,first-12);draw()};
 $('later').onclick=()=>{first+=12;draw()};
 $('locate').oninput=()=>{first=0;draw()};
 if(ready)$('movePage').onclick=()=>{
   const field=$('navPage');
   if(!field.reportValidity()||!field.value)return;
   modal.close();jumpPage(Number(field.value));
 };
 $('letter').onsubmit=e=>{
   e.preventDefault();const next=e.target.elements.label.value.trim();
   modal.close();edit(()=>{if(next)sel.rehearsal=next;else delete sel.rehearsal});
 };
 draw();
}
