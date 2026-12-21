import {io} from './storage.mjs';
import {topics} from './jobs.mjs';
import {esc} from './score.mjs';
import {staff} from './staff.mjs';
import {crop,sampleBox} from './paper.mjs';

// Inline editors and the send dialog share one versioned draft per song and
// source. Abort conflicting writes instead of replacing another tab's work.
export async function draftsFor(db,x){
 const key=['jobs',x.id,x.sourceId||'xml'];
 const state=await io(db,(s,f,t)=>t.get(key))||{targets:[],context:''};
 let serial=state.serial||0,failed=false;
 const conflict=()=>Error('依頼を保存できません。別の画面での変更や空き容量を確認し、開き直してください。');
 const save=async()=>{
   if(failed)throw conflict();
   const before=serial;
   const next=structuredClone({...state,serial:++serial});
   await io(db,(s,f,t)=>{
     const request=t.get(key);
     request.onsuccess=()=>{
       if(failed||(request.result?.serial||0)!==before){failed=true;t.transaction.abort();return}
       t.put(next,key);
     };
   }).catch(()=>{failed=true;throw conflict()});
 };
 return {state,save};
}

export function tabs(checks){
 return '<div class="draft-tabs"><button type="button" data-side="reviews">確認リスト</button>'+
   '<button type="button" data-side="requests">結への依頼 <b>0</b></button></div>'+
   '<div class="review-list">'+checks+'</div><section class="draft-list" hidden></section>';
}
const firstFrame=m=>m.regions[0]||m.candidates[0]||(m.sampleIndex!=null?sampleBox(m.sampleIndex):null);
const at=(c,t)=>c.measures.findIndex(m=>m.id===t.measure);
const button=(parent,text,cls,fn)=>{
 const el=document.createElement('button');el.type='button';el.textContent=text;
 el.className=cls;el.onclick=fn;parent.append(el);return el;
};
function preview(root,c,index){
 const m=c.measures[index],frame=firstFrame(m);
 const box=document.createElement('div');box.className='draft-crop';
 root.prepend(box);
 if(frame){
   const canvas=document.createElement('canvas');box.append(canvas);
   canvas.setAttribute('aria-label','原譜 '+frame.page+' ページ');
   crop(canvas,frame).catch(()=>canvas.replaceWith('原譜を表示できません'));
 }else{
   box.innerHTML=staff(m.events,m.clef,index,-1,true);
 }
}
function editor(root,c,item,change,remove,large=false){
 const i=at(c,item);
 const frame=i>=0&&firstFrame(c.measures[i]);
 const title=i<0?'小節がありません':'第 '+(i+1)+' 小節';
 root.innerHTML='<div class="row between"><strong>'+title+'</strong></div>';
 button(root.firstChild,'外す','draft-remove',remove);
 if(i<0){root.append(item.text);return}
 if(large)preview(root,c,i);
 const label=document.createElement('small');root.append(label);
 label.textContent=frame?'原譜 '+frame.page+' ページ'+(c.measures[i].regions.length?'':' ・ 未確定'):'編集譜 ・ 原譜の枠なし';
 const chips=document.createElement('div');chips.className='draft-kinds';root.append(chips);
 for(const kind of topics){
   const b=button(chips,kind,'',()=>{
     item.kinds=item.kinds.includes(kind)?item.kinds.filter(k=>k!==kind):[...item.kinds,kind];
     b.setAttribute('aria-pressed',item.kinds.includes(kind));change();
   });
   b.setAttribute('aria-pressed',item.kinds.includes(kind));
 }
 const area=document.createElement('textarea');
 area.rows=3;area.maxLength=240;area.value=item.text;
 area.placeholder='例　1音目はファ♯';area.setAttribute('aria-label',title+'への依頼文');
 area.oninput=()=>{item.text=area.value;change()};root.append(area);
}
export function batchEditors(root,x,state,save){
 root.replaceChildren();
 if(!state.targets.length)root.append('依頼はありません。校訂で小節を選び、依頼に加えてください。');
 for(const item of [...state.targets].sort((a,b)=>at(x,a)-at(x,b))){
   const panel=document.createElement('section');panel.className='draft-card';root.append(panel);
   editor(panel,x,item,save,()=>{state.targets=state.targets.filter(t=>t!==item);save();batchEditors(root,x,state,save)},true);
 }
}
export async function bindDrafts({root,c,u,index,db,notice}){
 const list=root.querySelector('.draft-list'),inline=root.querySelector('.draft-editor');
 if(!list||!db)return;
 const {state,save}=await draftsFor(db,c);
 if(!list.isConnected)return;
 const current=()=>state.targets.find(t=>t.measure===c.measures[index].id);
 const saveNow=()=>save().catch(e=>notice(e.message));
 const send=(panel,compact=false)=>{
   const el=button(panel,compact?'依頼一覧 '+state.targets.length:state.targets.length+' 小節をまとめて結に送る…','draft-send');
   el.dataset.do=compact?'checks:requests':state.pending?'yui':'draftBatch';
   if(state.pending){el.textContent='送信待ちを確認';el.dataset.do='yui'}
 };
 function add(){
   if(state.targets.length>=32)return notice('一括依頼は 32 小節までです。');
   const m=c.measures[index];
   if(!current()){
     const text=m.regions.length?'第 '+(index+1)+' 小節を原譜と照合してください。':'';
     state.targets.push({index,measure:m.id,kinds:['音高'],text});saveNow();
   }
   u.reviewTab='requests';draw();
   inline?.querySelector('textarea')?.focus();
 }
 function draw(){
   const show=u.reviewTab==='requests';
   root.querySelector('.review-list').hidden=show;
   list.hidden=!show;
   for(const b of root.querySelectorAll('[data-side]')){
     b.setAttribute('aria-pressed',String(b.dataset.side===u.reviewTab||!show&&b.dataset.side==='reviews'));
     b.onclick=()=>{u.reviewTab=b.dataset.side;draw()};
   }
   root.querySelector('[data-side=requests] b').textContent=state.targets.length;
   list.innerHTML='<h3>結への依頼</h3>';
   if(inline)inline.replaceChildren();
   if(state.pending){send(list);if(inline)send(inline);return}
   const item=current();
   if(!item)button(list,'＋ 第 '+(index+1)+' 小節を加える','draft-add',add);
   const update=()=>{saveNow();draw()};
   const labels=new Map();
   for(const t of [...state.targets].sort((a,b)=>at(c,a)-at(c,b))){
     const i=at(c,t);
     const b=button(list,'','draft-item'+(i===index?' chosen':''),i<0?()=>{
       state.targets=state.targets.filter(x=>x!==t);update();
     }:undefined);
     if(i<0){b.textContent='小節がありません ・ 外す';continue}
     b.dataset.do='review:'+i+':0';
     if(show&&list.getClientRects().length)preview(b,c,i);
     const label=document.createElement('span');b.append(label);labels.set(t,label);
     label.innerHTML='<strong>第 '+(i+1)+' 小節</strong><small>'+esc(t.kinds.join('・'))+'</small><em>'+esc(t.text||'依頼文を入力')+'</em>';
   }
   if(state.targets.length)send(list);
   else list.append('小節ごとの依頼をここにためます。');
   const hint=document.createElement('p');hint.className='hint';hint.textContent='下書きはこの端末に保存します。送信前に一覧で文面を確認できます。';list.append(hint);
   if(!inline)return;
   if(item){
     const pane=document.createElement('section');inline.append(pane);
     editor(pane,c,item,()=>{
       const label=labels.get(item);
       label.querySelector('small').textContent=item.kinds.join('・');
       label.querySelector('em').textContent=item.text||'依頼文を入力';
       saveNow();
     },()=>{state.targets=state.targets.filter(t=>t!==item);update()});
   }else button(inline,'＋ 第 '+(index+1)+' 小節を結に依頼する','draft-add',add);
   send(inline,true);
 }
 draw();
}
