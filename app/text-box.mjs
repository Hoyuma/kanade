// 譜面に文字を書く欄。画面の上に出すので、下から出るキーボードに隠れない。
// It is made once and never drawn again while one types: whatever happens to the
// page behind it, the words and the keyboard stay.
const recent=()=>{try{const v=JSON.parse(localStorage.getItem('kanade-words'));return Array.isArray(v)?v.filter(x=>typeof x==='string'):[]}catch{return []}};
const usual=['息','待つ','見る','歌う','弱く','強く','もっと前へ','遅れない','pizz.','arco','div.','unis.','solo','tacet'];
export const words=()=>[...new Set([...recent(),...usual])].slice(0,18);
export function keepWord(t){t=t.trim();if(!t||t.length>12||t.includes('\n'))return;try{localStorage.setItem('kanade-words',JSON.stringify([t,...recent().filter(x=>x!==t)].slice(0,6)))}catch{}}
export const sizes=[[1,'小'],[2,'中'],[3,'大']];
let open=null;
export const typing=()=>open;
const esc=s=>String(s).replace(/[&<>"]/g,c=>'&#'+c.charCodeAt(0)+';');
/** on: {input(text), size(n), put(text), drop(), remove()}. mark: an attribute for the button that puts the words. */
export function openText(host,{id,label,value='',size=null,max=80,old=false,hint='紙面を押すと、置く場所を変えられます。',mark='',on}){
 open?.close();const el=document.createElement('section');el.className='text-box';el.setAttribute('role','dialog');el.setAttribute('aria-label',label);
 el.innerHTML='<div class="tab-head"><b>'+esc(label)+'</b>'+(old?'<button type="button" data-t="remove" class="bad">消す</button>':'')+'<button type="button" data-t="drop">やめる</button><button type="button" data-t="put" class="prime" '+mark+'>'+(old?'直す':'ここに置く')+'</button></div><div class="tb-row"><textarea id="'+id+'" rows="1" maxlength="'+max+'" placeholder="書く言葉" aria-label="書き込む文字" enterkeyhint="done"></textarea>'+(size?'<div class="tb-size" role="group" aria-label="文字の大きさ">'+sizes.map(([n,t])=>'<button type="button" data-t="size:'+n+'" aria-pressed="'+(n===size)+'">'+t+'</button>').join('')+'</div>':'')+'</div><div class="tb-words" aria-label="よく使う言葉">'+words().map((w,i)=>'<button type="button" data-t="word:'+i+'">'+esc(w)+'</button>').join('')+'</div><small>'+esc(hint)+'</small>';
 const list=words(),area=el.querySelector('textarea');area.value=value;
 const close=()=>{if(open!==me)return;open=null;el.remove();removeEventListener('keydown',keys,true)},put=()=>{const t=area.value.trim();if(!t){area.focus();return}keepWord(t);close();on.put(t)};
 // Nothing behind may take these keys, and the box does not lose the typing to a button.
 const keys=e=>{if(!el.contains(e.target))return;e.stopPropagation();if(e.key==='Escape'){e.preventDefault();close();on.drop()}if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229){e.preventDefault();put()}};
 addEventListener('keydown',keys,true);
 area.addEventListener('input',()=>on.input?.(area.value));el.addEventListener('mousedown',e=>{if(e.target!==area)e.preventDefault()});
 el.addEventListener('click',e=>{
   e.stopPropagation();const [op,v]=(e.target.closest('[data-t]')?.dataset.t??'').split(':');
   if(op==='put')return put();if(op==='drop'){close();return on.drop()}if(op==='remove'){close();return on.remove()}
   if(op==='size'){for(const b of el.querySelectorAll('[data-t^=size]'))b.setAttribute('aria-pressed',b.dataset.t==='size:'+v);return on.size?.(+v)}
   if(op==='word'){const a=area.selectionStart,z=area.selectionEnd;area.setRangeText(list[v],a,z,'end');if(area.value.length>max)area.value=area.value.slice(0,max);on.input?.(area.value)}
 });
 const me={el,close,get value(){return area.value},label(t){el.querySelector('b').textContent=t;el.setAttribute('aria-label',t)},focus:()=>area.focus({preventScroll:true})};
 open=me;host.append(el);area.focus({preventScroll:true});area.setSelectionRange(area.value.length,area.value.length);return me;
}
