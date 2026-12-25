import {fitPlan,fitGroup,printed} from './rhythm.mjs';
import {esc} from './score.mjs';

const names={8:'全音符',4:'2分音符',2:'4分音符',1:'8分音符',.5:'16分音符',.25:'32分音符',.125:'64分音符',.0625:'128分音符',.03125:'256分音符',.015625:'512分音符',.0078125:'1024分音符'};
const beats=d=>Number((d/2).toFixed(3))+'拍';

// Turn misread plain notes and their leftover rests into one tuplet. The range
// is the selection inside one measure, or the whole measure without one.
export function fitDialog({bar,range,at,voice,dialog,dlg,apply}){
 const from=range.length>1?bar.indexOf(range[0]):0,to=range.length>1?bar.indexOf(range.at(-1)):bar.length-1;
 if(from<0||to<0)throw Error('1つの小節の中で範囲を選択してください');
 const first=fitPlan(bar,from,to,undefined,true);
 dialog('連符にまとめる','<form id="fitForm"><p>第'+(at+1)+'小節・声部'+voice+'　'+(range.length>1?(from+1)+'〜'+(to+1)+'番目':'小節全体')+'の音符を残し、余った休符を除いて同じ長さに収めます。</p>'+
   '<label class="field">書く音価<select name="d">'+Object.entries(names).map(([d,t])=>[+d,t]).sort((a,b)=>b[0]-a[0]).map(([d,t])=>'<option value="'+d+'"'+(printed(first.d)===d?' selected':'')+'>'+esc(t)+'</option>').join('')+'</select></label>'+
   '<p role="status"></p><p class="hint">音の高さ・記号・スラーはそのまま残ります。「元に戻す」で戻せます。</p><button class="prime">まとめる</button></form>');
 const form=dlg.querySelector('#fitForm'),status=form.querySelector('[role=status]'),button=form.querySelector('button');
 const show=()=>{
   try{
     const p=fitPlan(bar,from,to,+form.elements.d.value);
     status.textContent=p.actual+'音を'+beats(p.span)+'に入れる　'+p.actual+'連符（'+p.actual+' : '+p.normal+'）'+(p.rests.length?'　休符'+p.rests.length+'個を除く':'');
     button.disabled=false;
   }catch(e){status.textContent=e.message;button.disabled=true}
 };
 form.onchange=show;show();
 form.onsubmit=e=>{e.preventDefault();const d=+form.elements.d.value;dlg.close();apply(()=>fitGroup(bar,from,to,d),from)};
}
