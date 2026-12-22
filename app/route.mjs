import {compoundIndex} from './compound-route.mjs';
// A visit is independent of printed measure numbers, rehearsal loops and layout.
export const labels={segno:'Segno',coda:'Coda',tocoda:'To Coda',dalsegno:'D.S.',dacapo:'D.C.',fine:'Fine'};
export const validCount=n=>Number.isSafeInteger(n)&&n>=2&&n<=10000;
export const validEnding=s=>typeof s==='string'&&/^[1-9]\d{0,4}(?:,[1-9]\d{0,4}){0,255}$/.test(s);
export const validSigns=o=>o==null||typeof o==='object'&&!Array.isArray(o)&&Object.entries(o).every(([key,value])=>
 Object.hasOwn(labels,key)&&typeof value==='string'&&/^[A-Za-z0-9_.-]{1,64}$/.test(value));
// Distinct D.S. al Coda chains can be identified by their order in the
// score only when both links in every chain are unique and local to it.
export function codaChains(bars){
 const sequence=['segno','tocoda','dalsegno','coda'],ids=new Map(),segno=new Set(),coda=new Set();
 let n=0,start,end;
 for(const [i,bar] of bars.entries()){
   if(!bar||!validSigns(bar.signs)||bar.repeatStart||bar.repeatEnd||
      bar.endingStart!=null||bar.endingStop!=null)return;
   const keys=Object.keys(bar.signs??{});
   if(!keys.length)continue;
   const k=sequence[n%4];
   if(keys.length!==1||keys[0]!==k)return;
   const id=bar.signs[k];
   if(k==='segno'){
     if(segno.has(id))return;
     segno.add(id);start=id;
   }else if(k==='tocoda'){
     if(coda.has(id))return;
     coda.add(id);end=id;
   }else if(k==='dalsegno'){
     if(id!==start||bar.jumpMode!=null&&bar.jumpMode!=='coda')return;
   }else if(id!==end)return;
   ids.set(i,1+Math.floor(n++/4));
 }
 if(n>=8&&n%4===0)return ids;
}
export function readSigns(m,printed){
 const signs={};let mode,noDC=false;
 function select(next){
   if(mode&&mode!==next)throw Error('同じ小節のジャンプ指示が競合しています');
   mode=next;
 }
 for(const el of m.querySelectorAll('sound'))for(const k of Object.keys(labels)){
   if(!el.hasAttribute(k))continue;
   const v=el.getAttribute(k);
   if(k==='dacapo'){
     if(v==='no'){noDC=true;continue}
     if(v!=='yes')throw Error('D.C.の指定を確認してください');
   }
   if(signs[k]&&signs[k]!==v)throw Error('同じ小節の標識が重複しています');
   signs[k]=v;
 }
 // Studio may flatten navigation into Leland/SMuFL glyphs and plain text.
 for(const node of m.querySelectorAll('direction-type > words')){
   // A font run inside a count label can contain just "D.C.".
   // Keep independent sound attributes above, but not these text fragments.
   if(printed?.has(node.closest('direction')))continue;
   if(node.closest('direction')?.querySelector('other-play[type="kanade-direction"],other-play[type="kanade-literal"]'))continue;
   const label=node.textContent.trim().replace(/\s+/g,' ');
   if(/^D\.[SC]\. al (Fine|Coda)$/.test(label))select(label.endsWith('Fine')?'fine':'coda');
   if(/^D\.[SC]\. \(最後まで\)$/.test(label)){select('plain');signs[label.startsWith('D.C.')?'dacapo':'dalsegno']??=label.startsWith('D.C.')?'yes':'1'}
   const kind=({'\uE047':'segno','\uE048':'coda','𝄋':'segno','𝄌':'coda','Segno':'segno','Coda':'coda',
     'Fine':'fine','To Coda':'tocoda','D.S.':'dalsegno','D.C.':'dacapo',
     'D.S. al Coda':'dalsegno','D.S. al Fine':'dalsegno','D.C. al Fine':'dacapo','D.C. al Coda':'dacapo'})[label];
   if(typeof kind==='string'&&!signs[kind])signs[kind]=['fine','dacapo'].includes(kind)?'yes':'1';
 }
 for(const k of ['segno','coda'])if(!signs[k]&&m.querySelector('direction-type > '+k))signs[k]='1';
 if(signs.dacapo&&(noDC||signs.dalsegno))throw Error('同じ小節のジャンプ指示が競合しています');
 if(!validSigns(signs))throw Error('ジャンプ先の識別子を確認してください');
 return Object.keys(signs).length?{signs,...(mode?{jumpMode:mode}:{})}:{};
}
export function signXML(signs,mode){
 if(!validSigns(signs))throw Error('ジャンプ先の識別子を確認してください');
 return Object.entries(signs??{}).map(([k,v])=>'<direction><direction-type>'+
 (['segno','coda'].includes(k)?'<'+k+'/>':'<words>'+labels[k]+(['dacapo','dalsegno'].includes(k)?mode==='coda'?' al Coda':mode==='fine'?' al Fine':mode==='plain'?' (最後まで)':'':'')+'</words>')+
 '</direction-type><sound '+k+'="'+v+'"/></direction>').join('');
}
export function itinerary(bars,{skip=false,afterJump=false,limit=32768,compact=false}={}){
 const fail=(i,s)=>{throw Error('第'+(i+1)+'小節　'+s)};
 const endings=()=>{throw Error('番括弧の範囲・番号と反復回数を確認してください')};
 const targets=new Map(),stack=[],blocks=new Map(),pointers=new Map();
 let implicit=0,start=null;
 for(const [i,m] of bars.entries()){
   if(!validSigns(m.signs))fail(i,'標識が不正です');
   for(const k of ['segno','coda'])if(m.signs?.[k]){
     const key=k+m.signs[k];if(targets.has(key))fail(i,'標識が重複しています');targets.set(key,i);
   }
   if(m.repeatAfterJump!=null&&(!m.repeatEnd||typeof m.repeatAfterJump!=='boolean'||m.endingStart!=null||m.endingStop!=null))fail(i,'戻った後の反復指定を確認してください');
   if(m.repeatStart)stack.push(i);
   if(stack.length>16)fail(i,'反復の入れ子が深すぎます');
   if(m.endingStart!=null){
     if(start||!validEnding(m.endingStart))endings();
     start={from:i,number:m.endingStart};
   }
   if(m.endingStop!=null){
     if(!start||m.endingStop!==start.number)endings();
     pointers.set(start.from,{...start,to:i});start=null;
   }
   if(m.repeatEnd){
     if(!validCount(m.repeatEnd))fail(i,'反復回数を確認してください');
     const from=stack.pop()??implicit;
     if(blocks.has(from)||from>i)fail(i,'反復範囲が交差しています');
     blocks.set(from,{from,to:i,count:m.repeatEnd,replay:m.repeatAfterJump??afterJump});
     if(!stack.length)implicit=i+1;
   }
 }
 if(start)endings();
 if(stack.length)fail(stack.at(-1),'反復の終了位置がありません');
 for(const block of blocks.values()){
   const first=[...pointers.values()].find(p=>p.to===block.to);
   if(!first)continue;
   const choices=new Map();
   let p=first;
   while(p&&choices.size<block.count){
     if(p.from<block.from||p.from!==first.from&&bars[p.to].repeatEnd)endings();
     for(const n of p.number.split(',').map(Number)){
       if(n>block.count||choices.has(n))endings();choices.set(n,p);
     }
     pointers.delete(p.from);block.last=p.to;p=pointers.get(p.to+1);
   }
   if(choices.size!==block.count)endings();
   block.choices=choices;block.split=first.from;
 }
 if(pointers.size)endings();
 const dest=(i,k,v)=>targets.get(k+v)??fail(i,'対応する '+labels[k]+' がありません');
 for(const [i,m] of bars.entries()){
   const s=m.signs??{};
   if((s.tocoda&&s.fine)||((s.dalsegno||s.dacapo)&&(s.tocoda||s.fine)))fail(i,'同じ位置の終止・移動指示が競合しています');
   if(s.dalsegno&&s.dacapo)fail(i,'ジャンプ命令が重複しています');
   if(s.dalsegno&&dest(i,'segno',s.dalsegno)>=i)fail(i,'D.S. の戻り先を確認してください');
   if(s.tocoda&&dest(i,'coda',s.tocoda)<=i)fail(i,'コーダの進行が循環します');
 }
 // Plain repeats use a flat arithmetic index. Compound routes retain the
 // repeat tree and address the rows lazily, even when a jump restarts it.
 if(compact&&!skip&&!bars.some(m=>m.signs||m.endingStart)){
   const parts=[...blocks.values()].sort((a,b)=>a.from-b.from);
   if(parts.every((b,i)=>!i||parts[i-1].to<b.from))return simpleIndex(bars,parts);
 }
 if(compact&&!skip){
   const route=compoundIndex(bars,blocks,targets,fail);
   // Coalesce straight runs including passed To Coda signs. For very
   // long routes retain the virtual list rather than scanning all visits.
   if(route.rows.length<=2048){
     const rows=[];
     for(const r of route.rows.slice(0,route.rows.length)){
       const p=rows.at(-1);
       if(p&&p.times===1&&r.times===1&&p.end+1===r.index&&p.pass===r.pass&&p.count===r.count&&p.jumped===r.jumped)
         p.end=r.end;
       else rows.push(r);
     }
     const grouped=[];
     for(const r of rows){
       const p=grouped.at(-1);
       if(p&&p.index===r.index&&p.end===r.end&&p.jumped===r.jumped&&p.count===r.count&&p.pass+p.times===r.pass)
         p.times+=r.times;
       else grouped.push(r);
     }
     route.rows=grouped;
   }
   return route;
 }
 let budget=limit*3;
 function sequence(once,jumped=false){
   const list=[];
   function run(a,b,owner=null,pass=1,outerFinal=true){
     for(let i=a;i<=b;i++){
       if(--budget<0)fail(i,'演奏順の展開上限です');
       const block=blocks.get(i);
       if(block&&block!==owner){
         if((block.last??block.to)>b)fail(i,'反復範囲が交差しています');
         const single=once||jumped&&!block.replay;
         for(let n=single?block.count:1;n<=block.count;n++){
           const final=outerFinal&&n===block.count;
           run(i,(block.split??(block.to+1))-1,block,n,final);
           const e=block.choices?.get(n);if(e)run(e.from,e.to,block,n,final);
         }
         i=block.last??block.to;
       }else list.push({index:i,outerFinal,pass:once||jumped&&!owner?.replay?1:pass,count:once||jumped&&!owner?.replay?1:owner?.count??1,measure:bars[i]});
       if(list.length>limit)fail(i,'演奏順の展開上限です');
     }
   }
   run(0,bars.length-1);return list;
 }
 let list=sequence(skip),jumped=false,mode,onceList;
 if(skip)return list;
 const result=[],used=new Set();
 for(let j=0;j<list.length;j++){
   const v=list[j],i=v.index,s=v.measure.signs??{};
   if(result.length>=limit)fail(i,'演奏順の展開上限です');
   result.push({...v,jumped});
   if(jumped&&s.fine&&(!mode||mode==='fine')){mode=null;break}
   if(jumped&&s.tocoda&&(!mode||mode==='coda')){
     mode='plain';
     const to=dest(i,'coda',s.tocoda);
     j=list.findIndex(x=>x.index===to)-1;
     if(j< -1)fail(i,'コーダが演奏範囲外です');
   }else if((s.dalsegno||s.dacapo)&&!used.has(i)&&v.outerFinal&&v.pass===v.count){
     if(mode==='fine'||mode==='coda')fail(i,'移動先の終止条件より前に別のジャンプがあります');
     used.add(i);jumped=true;mode=v.measure.jumpMode;
     const to=s.dalsegno?dest(i,'segno',s.dalsegno):0;
     if(to>=i)fail(i,'ジャンプが循環します');
     list=onceList??=sequence(false,true);
     j=list.findIndex(x=>x.index===to)-1;
     if(j< -1)fail(i,'戻り先が演奏範囲外です');
   }
 }
 if(mode==='fine'||mode==='coda')fail(result.at(-1).index,mode==='fine'?'Fine に到達できません':'To Coda に到達できません');
 return result;
}
export function sections(visits){
 const rows=[];
 for(const [offset,v] of visits.entries()){
   const prev=rows.at(-1);
   if(prev&&prev.end+1===v.index&&prev.pass===v.pass&&prev.count===v.count&&prev.jumped===v.jumped)prev.end=v.index;
   else rows.push({...v,offset,end:v.index});
 }
 const grouped=[];
 for(const row of rows){
   const prev=grouped.at(-1);
   if(prev&&prev.index===row.index&&prev.end===row.end&&prev.jumped===row.jumped&&prev.pass+prev.times===row.pass)prev.times++;
   else grouped.push({...row,times:1});
 }
 return grouped;
}

function simpleIndex(bars,blocks){
 const rows=[];
 let length=0,from=0;
 const add=(index,end,count)=>{
   if(index>end)return;
   rows.push({offset:length,index,end,count,times:count,pass:1,jumped:false,outerFinal:count===1,measure:bars[index]});
   length+=(end-index+1)*count;
 };
 for(const b of blocks){
   add(from,b.from-1,1);add(b.from,b.to,b.count);from=b.to+1;
 }
 add(from,bars.length-1,1);
 function at(offset){
   if(!Number.isSafeInteger(offset)||offset<0||offset>=length)return;
   let lo=0,hi=rows.length;
   while(lo+1<hi){
     const mid=(lo+hi)>>1;
     if(rows[mid].offset<=offset)lo=mid;else hi=mid;
   }
   const r=rows[lo],delta=offset-r.offset,width=r.end-r.index+1;
   const pass=1+Math.floor(delta/width),index=r.index+delta%width;
   return {index,pass,count:r.count,outerFinal:pass===r.count,jumped:false,measure:bars[index]};
 }
 return {rows,length,at,occurrence(index,n){
   const r=rows.find(r=>r.index<=index&&index<=r.end);
   return !r||n>r.count?-1:r.offset+(n-1)*(r.end-r.index+1)+index-r.index;
 },next(match,start){
   for(const r of rows){
     const width=r.end-r.index+1,first=Math.max(start,r.offset);
     const stop=Math.min(first+width,r.offset+width*r.count);
     for(let i=first;i<stop;i++)if(match(bars[r.index+(i-r.offset)%width]))return i;
   }
   return -1;
 },first(id){
   const i=bars.findIndex(m=>m.id===id);
   const r=rows.find(r=>r.index<=i&&i<=r.end);
   return r?r.offset+i-r.index:-1;
 },prefix(offset){
   // tempoMap restores the entrance state on every backward edge. A
   // completed plain repeat therefore contributes exactly one pass.
   return bars.slice(0,at(offset).index).map((measure,index)=>({index,measure}));
 }};
}
export function indexedRoute(bars,options,preview){
 const v=preview??itinerary(bars,{...options,compact:true});
 if(!Array.isArray(v))return v;
 return {rows:sections(v),length:v.length,at:i=>v[i],
   occurrence:(index,n)=>v.findIndex(x=>x.index===index&&!--n),next:(match,start)=>v.findIndex((x,i)=>i>=start&&match(x.measure)),first:id=>v.findIndex(x=>x.measure.id===id),prefix:i=>v.slice(0,i)};
}
export function playbackEnd(route,first,range){
 if(!Number.isSafeInteger(first)||first<0||first>=route.length)throw Error('開始小節が演奏順にありません');
 if(!range)return route.length;
 const selected=new Set(range);
 const end=route.next(m=>!selected.has(m.id),first);
 if(end===first)throw Error('開始小節が演奏範囲にありません。練習範囲を確認してください');
 if(end<0)return route.length;
 // A later selected bar must not silently disappear at a jump. Earlier
 // passes and omitted endings are not part of this request.
 for(const id of selected)if(route.next(m=>m.id===id,first)>=end)
   throw Error('指定範囲外への移動があります。演奏順を確認してください');
 return end;
}
// Refill before the audio deadline. Do not break a sustained chord at
// a buffer boundary, or extend the sound through a physical jump.
export function playbackSlice(route,first,range,cost=()=>1,end=playbackEnd(route,first,range)){
 const visits=[];
 let amount=0;
 for(let i=first;i<end;i++){
   const v=route.at(i),last=visits.at(-1);
   if(last&&(visits.length>=128||amount>=8192)){
     const m=last.measure;
     if(last.index+1!==v.index||![m.events,...Object.values(m.layers??{})].some(lane=>{
       const e=lane?.at(-1);
       return e?.tie||e?.chord?.some(t=>t.tie);
     }))break;
   }
   amount+=cost(v.measure);
   if(amount>200000)throw Error('連続する音符が多すぎます。範囲を指定してください');
   visits.push(v);
 }
 const prefix=route.prefix(first);
 return {visits,clock:[...prefix,...visits],start:prefix.length,next:first+visits.length,end};
}
