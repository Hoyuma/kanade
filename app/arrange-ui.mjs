// 「作曲で開く」. Reads the score, shows what will and will not come along, and
// makes a new piece only when the user goes on.
import {esc} from './score.mjs';
import {digest} from './document.mjs';
import {musicText} from './mxl.mjs';
import {restorePart} from './ensemble.mjs';
import {original} from './exchange-ui.mjs';
import {arrange} from './arrange.mjs';
import {total} from './rhythm.mjs';
const post=async data=>{const r=await fetch('/vault/compose',{method:'POST',headers:{'x-kanade':'1'},body:JSON.stringify(data)}),x=await r.json().catch(()=>({}));if(!r.ok)throw Error(x.error||'この PC の保存先につながりません');return x};
export async function arrangeDialog({c,io,originals,dialog,dlg,bpm,open}){
 dialog('作曲で開く','<form id="arrange"><p>「'+esc(c.title)+'」を写して、新しい曲を作ります。元の楽譜・校訂・書き込みは変わりません。</p>'+
   '<div class="row" role="radiogroup" aria-label="写す範囲"><label><input type="radio" name="from" value="staff" checked>この画面の譜面（'+esc(c.part||'1パート')+'）</label><label id="wholeBand" hidden><input type="radio" name="from" value="all"><span></span></label></div>'+
   '<label class="row"><input type="checkbox" name="expand" checked>反復・D.C. を展開して、演奏する順に並べる</label>'+
   '<div id="arrangeNotes" role="status">確かめています…</div><div class="row"><button class="prime" disabled>作曲で開く</button></div></form>');
 const form=dlg.querySelector('#arrange'),out=form.querySelector('#arrangeNotes'),go=form.querySelector('.prime'),alive=()=>form.isConnected;
 const staff={sheets:[{name:c.part,p:0,staff:'1',measures:c.measures}],sizes:c.measures.map(m=>{const [a,d]=total(m.events);return 2*a/d})};let all=null,made=null;
 const engine=await Promise.all([import('./engine-library.mjs'),import('./engine-notation.mjs')]).then(([l,n])=>({instruments:l.instruments,artsOf:l.artsOf,format:n.format,Q:n.Q}));
 function look(){
   made=null;go.disabled=true;
   try{
     made=arrange({title:c.title,...(form.elements.from.value==='all'?all:staff)},engine,{expand:form.elements.expand.checked,bpm});
     const p=made.piece;out.innerHTML='<p><b>'+p.parts.length+' パート・'+p.bars+' 小節・'+p.parts.reduce((n,x)=>n+x.notes.length,0)+' 音</b>　'+p.parts.map(x=>esc(x.name)+(x.name===engine.instruments[x.inst].name?'':'（'+esc(engine.instruments[x.inst].name)+'）')).join('、')+'</p>'+
       (made.notes.length?'<h3>変わるもの・写らないもの</h3><ul>'+made.notes.map(n=>'<li>'+esc(n)+'</li>').join('')+'</ul>':'<p>この譜面の内容は、すべて写せます。</p>');go.disabled=false;
   }catch(e){out.textContent='この範囲は写せません。'+e.message}
 }
 form.onchange=look;look();
 form.onsubmit=async e=>{
   e.preventDefault();if(!made)return;go.disabled=true;
   try{const {piece}=await post({action:'create',next:made.piece,summary:'棚の「'+c.title+'」から写す'});dlg.close();await open(piece)}
   catch(error){out.textContent='作れませんでした。'+error.message;go.disabled=false}
 };
 // The other parts are only in the file that was received.
 const link=c.measures[0].xmlLink;if(!link)return;
 try{
   const file=await original(c,io,originals);if(!file||await digest(file)!==link.hash)return;
   const raw=await musicText(file),local=c.ensemble?.hash===link.hash?c.ensemble.draft:(await io((_s,_f,t)=>t.get(['ensemble',c.id,link.hash])))?.draft,session=restorePart(raw,local);
   if(!alive()||session.sheets.length<2)return;all={sheets:session.sheets,sizes:session.sizes};
   const label=form.querySelector('#wholeBand');label.hidden=false;label.querySelector('span').textContent='全パート（'+session.parts.length+'パート。受け取ったファイルと合奏譜での変更。この画面で直した音は入りません）';
 }catch(e){if(alive())out.insertAdjacentHTML('beforeend','<p>ほかのパートは読めませんでした。'+esc(e.message)+'</p>')}
}
