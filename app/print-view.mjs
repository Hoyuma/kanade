// 原譜の表示。元の PDF をその場でページにし、小節の場所を重ねる。
// The original is never changed and never leaves this PC. Places come from
// print.json; the first time they are worked out here, in the background, while
// the pages can already be read.
import {checkMap,formOf,marksOf,movedPins,nextOf,pinOn,placeOf,placesOn,runsOn,samePlace} from './print-map.mjs';
import {doubtful,headsToRead,proven} from './print-numbers.mjs';
import {openDocument} from './paper.mjs';
const LOOK=3300,esc=s=>String(s).replace(/[&<>"]/g,c=>'&#'+c.charCodeAt(0)+';');
/** One helper beside the page. Orders are answered in turn. */
export function helper(){
 const w=new Worker(new URL('./print-worker.mjs',import.meta.url),{type:'module'}),wait=new Map();let n=0;
 const fail=e=>{for(const [,no] of wait.values())no(Error(e));wait.clear()};
 w.onmessage=({data})=>{const [ok,no]=wait.get(data.id)??[];wait.delete(data.id);if(data.error)no?.(Error(data.error));else ok?.(data.value)};w.onerror=e=>fail(e.message||'計算を始められませんでした');
 return {ask:(x,give=[])=>new Promise((ok,no)=>{wait.set(++n,[ok,no]);w.postMessage({id:n,...x},give)}),end(){w.terminate();fail('中断')}};
}
/** A page as it is read: turned upright and level. */
export async function level(d,how,n,long){const {turn=0,lean=0}=how??{},c=await d.render(n+1,long,turn);if(!lean)return c;const o=document.createElement('canvas');o.width=c.width;o.height=c.height;const g=o.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,o.width,o.height);g.translate(o.width/2,o.height/2);g.rotate(lean);g.drawImage(c,-o.width/2,-o.height/2);c.width=c.height=1;return o}
/** api: the calls of 作曲モード. piece(): the music now. seek(bar), told(): news for the screen. */
export async function openPrint({api,file,id,piece,seek,told,say=()=>{}}){
 const first=await api('print',{piece:id});if(!first.pdf)return null;
 let map=null,form=null,job=null,trouble='',doc=null,opening=null,closed=false,el=null,page=0,bar=1,fitWidth=localStorage.getItem('kanade-print-fit')==='width',order=0;
 try{if(first.print){map=checkMap(first.print.map);form=first.print.form}}catch{}
 // What has been settled, and the system that is being looked at now.
 let user=first.user,review=null,past=[],stale=false;if(first.lost)trouble=first.lost;
 const pins=()=>movedPins(user,marksOf(piece()));
 const open=()=>opening??=(async()=>{const d=await openDocument(new File([await file()],'原譜.pdf',{type:'application/pdf'}));if(closed){d.close();throw Error('中断')}return doc=d})().catch(e=>{opening=null;throw e});
 const free=c=>{c.width=c.height=1};
 // On a small screen the system in question is shown alone, as wide as it can be.
 const near=()=>!!review&&innerWidth<=860,wideNow=()=>fitWidth||near();
 const me={}; // whose page the box holds: never that of the piece before
 // ---- Finding the bars ----------------------------------------------------------------
 async function look(){
   const d=await open(),pages=[],two=[helper(),helper()];job.stop=()=>two.forEach(h=>h.end());let next=0;
   try{
     const see=async(h,i,up)=>{const c=await d.render(i+1,LOOK);let data;try{data=c.getContext('2d',{willReadFrequently:true}).getImageData(0,0,c.width,c.height)}finally{free(c)}if(closed)throw Error('中断');return h.ask({page:{width:data.width,height:data.height,data:data.data},up},[data.data.buffer])};
     job.all=d.pages;await Promise.all(two.map(async h=>{while(next<d.pages){const i=next++;pages[i]=await see(h,i);job.done++;state()}}));
     // A page that stands the other way than its neighbours is looked at once more.
     const {wrongWay}=await import('./print-detect.mjs'),{want,again}=wrongWay(pages);for(const i of again)pages[i]=await see(two[0],i,want);
     return pages;
   }finally{two.forEach(h=>h.end())}
 }
 /** again: true to look at the pages anew. Otherwise what was seen before is used. */
 function find(again=false){
   // Settled meanwhile: once more when this is done.
   if(job)stale=true;if(job||closed)return job?.work;stale=false;job={done:0,all:0};trouble='';state();
   return job.work=(async()=>{
     let pages=again?null:(await api('printSeen',{piece:id})).pages,fresh=false;if(!pages){pages=await look();fresh=true}
     job.fitting=true;state();const h=helper();job.stop=()=>h.end();
     try{const now=piece(),f=formOf(now),got=await h.ask({fit:{piece:now,pages,pins:pins()}}),m=checkMap(got.map);clues=got.clues;if(closed)return;await api('printKeep',{piece:id,form:f,map:m,...(fresh?{pages}:{}),source:first.source});map=m;form=f}finally{h.end()}
   })().catch(e=>{if(!closed)trouble=e.message}).finally(()=>{job=null;if(closed)return;if(stale&&!trouble)return void find();settle();told();if(el)show(bar,{stay:!!review})});
 }
 // ---- 点線の段を決める ---------------------------------------------------------------
 const own=s=>pinOn(user?.pins??[],s),runs=i=>{const l=[];map.bars.forEach((b,k)=>{if(b?.at!==i)return;const last=l.at(-1);if(last&&last[1]===k&&map.bars[k-1]?.at===i)last[1]=k+1;else l.push([k+1,k+1])});return l};
 const doubts=()=>map?map.systems.flatMap((s,i)=>map.bars.some(b=>b?.at===i&&b.doubt)?[i]:[]):[],span=l=>l.map(([a,z])=>a===z?a:a+'〜'+z).join('、');
 /** After the places were worked out again the same system may have another number. */
 function settle(){if(!review||!map)return;const k=map.systems.findIndex(s=>samePlace(s,review));if(k<0)review=null;else if(review.wait&&!map.bars.some(b=>b?.at===k&&b.doubt)){next(1)}else review={...map.systems[k],i:k}}
 function goTo(i){const s=map.systems[i];if(!s){review=null;return}review={...s,i};const r=runs(i)[0];if(r)seek(r[0],[],true);paint(s.page);told()}
 function next(from=0){const l=doubts(),i=l.find(k=>k>(from?review?.i??-1:-1))??l[0];if(i==null){review=null;paint(page);told();if(from)say('点線の段は、もうありません');return false}goTo(i);return true}
 async function decide(change,back){
   const was=own(review)??null,at={page:review.page,top:review.top};user=(await api('printPin',{piece:id,source:first.source,marks:marksOf(piece()),...change})).user;if(!back)past.push({at,was});find();
 }
 const fix={
   open(i){past=[];if(i!=null)goTo(i);else if(!next())goTo(map.systems.findIndex(s=>s.page===page))},
   at:i=>goTo(i),later:()=>next(1),close(){review=null;paint(page);told()},
   async yes(){const i=review.i,l=runsOn(map,i);await decide({set:{page:review.page,top:review.top,bar:l[0][0],runs:l}});for(const x of map.bars)if(x?.at===i)delete x.doubt;next(1)},
   async even(){const c=map.systems[review.i].even,a=runs(review.i)[0]?.[0]??review.near[0];review.wait=true;await decide({set:{page:review.page,top:review.top,bar:a,runs:[[a,c]]}});told()},
   async first(n){if(!(Number.isInteger(n)&&n>=1&&n<=piece().bars))throw Error('1〜'+piece().bars+' の小節番号を入れてください');review.wait=true;await decide({set:{page:review.page,top:review.top,bar:n}});told()},
   async drop(){await decide({drop:{page:review.page,top:review.top}});told()},
   async undo(){const p=past.pop();if(!p)return;review=map.systems.map((s,i)=>({...s,i})).find(s=>samePlace(s,p.at))??review;await decide(p.was?.by==='user'?{set:p.was}:{drop:p.at},true);goTo(review.i)},
 };
 // ---- 結に番号を読んでもらう -----------------------------------------------------------
 let asking=null,clues=null;
 /** The head of a system, where its number is printed, large and in full contrast. */
 async function heads(){
   const d=await open(),l=headsToRead(map),out=[];
   for(const n of new Set(l.map(i=>map.systems[i].page))){const c=await levelled(d,n,LOOK);try{for(const i of l){const s=map.systems[i];if(s.page!==n)continue;
     const p=s.p*c.height,x=s.left*c.width,y=(s.top+4*s.p)*c.height,k=30/p,o=document.createElement('canvas');o.width=390;o.height=240;const g=o.getContext('2d',{willReadFrequently:true});g.fillStyle='#fff';g.fillRect(0,0,390,240);g.drawImage(c,x-4*p,y-9*p,13*p,8*p,0,0,13*p*k,8*p*k);
     const a=g.getImageData(0,0,390,240),v=[];for(let q=0;q<a.data.length;q+=4)v.push(a.data[q]*.3+a.data[q+1]*.59+a.data[q+2]*.11);const w=[...v].sort((a,b)=>a-b),lo=w[w.length*.01|0],hi=w[w.length*.8|0];v.forEach((t,q)=>{const z=Math.max(0,Math.min(1,(t-lo)/Math.max(20,hi-lo)))*255;a.data[q*4]=a.data[q*4+1]=a.data[q*4+2]=z});g.putImageData(a,0,0);out.push({s:i,image:o.toDataURL('image/png')});free(o)}}finally{free(c)}}
   return out;
 }
 async function ask(){
   if(asking)return;asking={text:'切り抜きを用意しています'};told();
   try{if(map.systems.some(s=>!s.p))await find();await api('printAsk',{piece:id,source:first.source,heads:await heads()});await hear()}catch(e){asking=null;told();throw e}
 }
 /** Follows the work and takes over what the numbers prove. Also after coming back to the piece. */
 async function hear(){
   asking??={text:''};for(;;){const s=await api('printAsk',{piece:id});if(closed)return;if(s.state==='none'||s.source!==first.source){asking=null;return told()}
     if(s.state==='working'){asking={text:s.done?'結が番号を読んでいます　'+s.done+' / '+s.total:s.note};told();await new Promise(ok=>setTimeout(ok,700));continue}
     if(s.state==='error'){await api('printAsk',{piece:id,taken:true});asking=null;told();return say('結　'+s.error)}
     const numbers=new Map(s.numbers.filter(v=>v[1])),had=doubtful(map).length;let n=0;
     // What is settled makes its neighbours certain, and more can follow from it.
     for(let k=0;k<4;k++){if(job)await job.work;const l=proven(map,numbers).filter(i=>!own(map.systems[i]));if(!l.length||closed)break;for(const i of l){const r=runsOn(map,i),v=map.systems[i];user=(await api('printPin',{piece:id,source:first.source,marks:marksOf(piece()),set:{page:v.page,top:v.top,bar:r[0][0],runs:r},yui:true})).user;n++}await find()}
     if(job)await job.work;await api('printAsk',{piece:id,taken:true});asking=null;settle();told();if(el)paint(page);return say(n?'結が '+n+' 段を確かめました。点線は '+had+' 段から '+doubtful(map).length+' 段になりました':numbers.size?'結が番号を読みましたが、決め手になりませんでした':'印刷の番号が見つかりませんでした');
   }
 }
 // ---- Claude Code・Codex に頼む --------------------------------------------------------
 /** What an AI needs to answer the same question as the card: a few staves of each
  *  doubtful system, the bars as they stand now, and what should be there. */
 async function sheets(){
   if(!clues||job)await find();while(job)await job.work;const d=await open(),l=doubtful(map).filter(i=>clues[i]?.rows.length).slice(0,12),out=[];
   for(const n of new Set(l.map(i=>map.systems[i].page))){const c=await levelled(d,n,LOOK);try{for(const i of l){const s=map.systems[i],clue=clues[i];if(s.page!==n)continue;
     // As large as an AI sees it without its being made smaller; a long system in two halves.
     const p=s.p*c.height,x=s.left*c.width-2*p,all=(s.right-s.left)*c.width+4*p,parts=all>130*p?2:1,wide=all/parts+(parts>1?4*p:0),k=Math.min(1540/wide,14/p),high=10.4*p*k,o=document.createElement('canvas'),band=clue.rows.length*high+26;o.width=Math.ceil(wide*k);o.height=Math.ceil(band*parts);const g=o.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,o.width,o.height);
     for(let h=0;h<parts;h++){const x0=x+h*(all-wide),top=h*band;clue.rows.forEach((r,j)=>g.drawImage(c,x0,r.y*c.height-5.2*p,wide,10.4*p,0,top+26+j*high,wide*k,high));g.font='600 18px sans-serif';g.textBaseline='top';
       const seen=new Set();map.bars.forEach((b,q)=>{if(b?.at!==i||seen.has(b.a))return;seen.add(b.a);const u=(b.a*c.width-x0)*k,v=(b.b*c.width-x0)*k;g.strokeStyle='#c27a10';g.beginPath();for(const w of [u,v]){g.moveTo(w,top+22);g.lineTo(w,top+band)}g.stroke();g.fillStyle='#4a3cc0';if(u>=-9&&u<o.width-20)g.fillText(String(q+1),u+4,top+3)})}
     const r=runsOn(map,i);out.push({page:s.page,top:s.top,row:map.systems.slice(0,i+1).filter(y=>y.page===n).length,now:span(runs(i)),runs:r,near:(s.near??[]).filter(b=>b!==r[0]?.[0]).slice(0,3),even:s.even,from:clue.from,rows:clue.rows.map(({part,words})=>({part,words})),image:o.toDataURL('image/png')});free(o)}}finally{free(c)}}
   if(!out.length)throw Error('AI に見てもらう点線の段はありません');await api('printSheet',{piece:id,source:first.source,marks:marksOf(piece()),items:out});return out.length;
 }
 /** Somebody else has settled a system, through the store. */
 async function reload(){const p=await api('print',{piece:id});if(closed||JSON.stringify(p.user)===JSON.stringify(user))return;user=p.user;await find();if(!closed)say('点線の段が、ほかで決められました。点線は '+doubtful(map).length+' 段です')}
 /** The card beside the page: one question at a time. */
 function card(){
   if(!review||!map)return '';const i=review.i,r=runs(i),mine=own(review),yui=mine?.by==='結',left=doubts().length,k=map.systems.slice(0,i+1).filter(s=>s.page===review.page).length,at=r[0]?.[0]??review.near?.[0],lines=(map.systems[i].even??[]).length-1,evenly=at&&lines>0&&at+lines-1<=piece().bars&&!(r.length===1&&r[0][1]-at+1===lines)?span([[at,at+lines-1]]):'',more=(review.near??[]).filter(n=>n!==r[0]?.[0]).slice(0,3),b=(op,t,cls='')=>'<button type="button" data-c="'+op+'" class="'+cls+'"'+(job&&(!job.fitting||review.wait)&&op!=='fixClose'?' disabled':'')+'>'+t+'</button>';
   return '<section class="pfix" aria-label="枠の見直し"><h3>枠の見直し　<small>'+(review.page+1)+'ページの'+k+'段目'+(left?'　あと '+left+' 段':'')+'</small></h3>'+(asking?'<p role="status">'+esc(asking.text)+'</p><div class="row">'+b('fixQuiet','結を止める')+'</div>':left?'<div class="row">'+b('fixAsk','結に番号を読んでもらう')+b('fixAi','AI に頼む')+'</div>':'')+
     (job&&(!job.fitting||review.wait)?'<p role="status">'+(job.fitting?'合わせ直しています…':'準備しています…')+'</p>':r.length?'<p>この段は、打ち込みの <b>'+span(r)+' 小節</b>ですか。</p>'+(r.length>1?'<small>くり返して弾く段です。</small>':''):'<p>この段に当てはまる小節が見つかっていません。</p>')+
     '<div class="row">'+(r.length?b('fixYes',(mine?.runs?'✓ ':'')+span(r)+' で合っている','prime'):'')+(evenly?b('fixEven',evenly+' と、線ごとに順に並べる'):'')+'</div><small>違うときは、この段の最初の小節を選びます。</small><div class="row">'+more.map(n=>b('fixFirst:'+n,n)).join('')+'<input id="fixNumber" type="number" min="1" max="'+piece().bars+'" inputmode="numeric" aria-label="この段の最初の小節" placeholder="番号">'+b('fixFirst','決める')+'</div>'+
     '<div class="row">'+(mine?b('fixDrop','決めたのを取り消す'):'')+(past.length?b('fixUndo','↶ 1つ前に戻す'):'')+'<span class="grow"></span>'+(left?b('fixLater','あとで'):'')+b('fixClose','閉じる')+'</div><small>'+(yui?'結が、印刷の番号で確かめた段です。違っていれば直せます。':mine&&mine.by!=='user'?esc(mine.by)+' が確かめた段です。違っていれば直せます。':mine?'手で決めた段です。計算し直しても変わりません。':'決めた段は、計算し直しても変わりません。')+'</small></section>';
 }
 // ---- The page --------------------------------------------------------------------------
 const kept=new Map();
 const sizeOf=n=>{const s=el.querySelector('.psheets'),dpr=Math.min(devicePixelRatio||1,2);return Math.min(LOOK,Math.max(900,Math.ceil((wideNow()?s.clientWidth*1.5:Math.max(s.clientHeight,s.clientWidth))*dpr/300)*300))};
 const levelled=(d,n,long)=>level(d,map?.pages[n],n,long);
 function sheet(n){
   const long=sizeOf(n),{turn=0,lean=0}=map?.pages[n]??{},key=[n,long,turn,lean].join();if(kept.has(key)){const v=kept.get(key);kept.delete(key);kept.set(key,v);return v}
   const work=(async()=>levelled(await open(),n,long))();
   kept.set(key,work);work.catch(()=>kept.delete(key));
   while(kept.size>3){const [k,old]=kept.entries().next().value;kept.delete(k);old.then(c=>{if(!c.isConnected)free(c)},()=>{})}
   return work;
 }
 function state(){
   if(!el)return;const s=el.querySelector('.pstate'),doubt=map?new Set(map.bars.filter(b=>b?.doubt).map(b=>b.at)).size:0,none=map&&!map.systems.length,spot=map&&placeOf(map,bar);
   el.querySelector('.pno').textContent=(page+1)+' / '+(doc?.pages??map?.pages.length??'…')+' ページ';el.querySelector('[data-c="printFit"]').textContent=fitWidth?'全体を表示':'幅に合わせる';
   s.innerHTML=job?'<span role="status">'+(job.fitting?'小節を合わせています…':job.all?'小節の場所を探しています　'+job.done+' / '+job.all+' ページ':'準備しています…')+'</span>'
     :trouble?'<span class="bad">'+esc(trouble)+'</span><button data-c="printFind">もう一度</button>'
     :none?'<span>小節の場所を見つけられませんでした。原譜は見られます</span><button data-c="printFind:new">探し直す</button>'
     :spot&&!spot.exact?'<span>この小節は、原譜に見つかっていません</span>'+(doubt&&!review?'<button data-c="fixOpen">見直す</button>':'')
     :review?''
     :doubt>3&&doubt>=map.systems.length*.9?'<span class="bad">ほとんどの段が合いません。この原譜は、この曲のものではないかもしれません</span><button data-c="fixOpen">見直す</button>'
     :doubt?'<span title="点線の段は、休みが続くなどで場所を決めきれませんでした">点線の '+doubt+' 段は、場所が確かではありません</span><button data-c="fixOpen">見直す</button>'
     :map?'<button data-c="fixOpen" title="原譜の段と小節の対応を、自分で決める">枠を直す</button>':'';
 }
 function mark(){
   if(!el)return;for(const b of el.querySelectorAll('.pbar1')){const on=b.dataset.bars.split(',').includes(String(bar));b.classList.toggle('on',on);if(on)b.setAttribute('aria-current','true');else b.removeAttribute('aria-current')}
 }
 async function paint(n){
   if(!el)return;const mine=++order,box=el.querySelector('.psheets');page=n;state();let c;
   try{c=await sheet(n)}catch(e){if(mine===order&&el){trouble=e.message;state()}return}
   if(mine!==order||!el||closed)return;
   const f=document.createElement('div');f.className='pfolio';f.dataset.page=n;c.setAttribute('role','img');c.setAttribute('aria-label','原譜 '+(n+1)+'ページ');f.append(c);
   const w=box.clientWidth-16,h=box.clientHeight-16,k=wideNow()?w/c.width:Math.min(w/c.width,h/c.height);f.style.width=Math.floor(c.width*k)+'px';f.style.height=Math.floor(c.height*k)+'px';
   if(map)for(const p of placesOn(map,n)){
     const b=document.createElement('button');b.className='pbar1'+(p.doubt?' doubt':'');b.dataset.bars=p.bars.join();b.setAttribute('aria-label','第'+p.bars.join('・')+'小節'+(p.doubt?'　場所は確かではありません':''));b.innerHTML='<i>'+p.bars.join('・')+(p.doubt?'?':'')+'</i>';
     Object.assign(b.style,{left:p.a*100+'%',width:(p.b-p.a)*100+'%',top:p.top*100+'%',height:(p.bottom-p.top)*100+'%'});b.onclick=()=>seek(nextOf(p.bars,bar),p.bars);f.append(b)}
   if(map&&review)map.systems.forEach((s,i)=>{if(s.page!==n)return;const b=document.createElement('button'),r=runs(i),mine=own(s);b.className='psys'+(i===review.i?' on':'')+(mine?' mine':'');b.dataset.c='fixAt:'+i;b.textContent=(mine?'✓':'')+(r[0]?.[0]??'−');b.setAttribute('aria-label',(r.length?'第'+span(r)+'小節の段':'小節のない段')+(mine?mine.by==='user'?'　手で決めた':'　'+esc(mine.by)+'が確かめた':'')+'を見直す');Object.assign(b.style,{top:s.top*100+'%',height:(s.bottom-s.top)*100+'%'});f.append(b)});
   box.replaceChildren(f);if(wideNow()||f.offsetHeight>box.clientHeight)bring();mark();state();
   // The next page is made ready, so that turning while it plays does not wait.
   if(doc&&n+1<doc.pages)setTimeout(()=>{if(mine===order&&el&&!closed)sheet(n+1).catch(()=>{})},400);
 }
 /** With a page wider than the screen, the system that sounds comes into view. */
 function bring(smooth){const p=review??(map&&placeOf(map,bar)),box=el.querySelector('.psheets'),f=box.firstElementChild;if(!p||p.page!==page||!f)return;const top=p.top*f.offsetHeight+f.offsetTop,z=p.bottom*f.offsetHeight+f.offsetTop;if(top<box.scrollTop||z>box.scrollTop+box.clientHeight)box.scrollTo({top:Math.max(0,top-12),behavior:smooth?'smooth':'auto'})}
 /** near: the bar whose page is wanted when it is not the one that sounds. stay: leave the page. */
 function show(b,{near=b,stay=false}={}){
   if(!el)return;bar=b;const p=map&&placeOf(map,near),n=p&&!stay?p.page:page;
   if(!job&&!trouble&&(!map||form!==formOf(piece())))find();
   return paint(n);
 }
 // 結 may have finished while this piece was closed.
 if(map)api('printAsk',{piece:id}).then(s=>{if(!closed&&!asking&&s.state!=='none'&&s.source===first.source&&(s.state==='working'||doubtful(map).length&&s.state==='done'))return hear()}).catch(()=>{});
 return {
   mount(to){el=to;if(to.owner!==me)el.innerHTML='<div class="psheets" tabindex="0" aria-label="原譜"></div><div class="pline"><button data-c="printTurn:-1" aria-label="原譜の前のページ">‹</button><span class="pno"></span><button data-c="printTurn:1" aria-label="原譜の次のページ">›</button><span class="pstate grow"></span><button data-c="printFit">幅に合わせる</button></div>';to.owner=me},
   show,find,fix,card,reviewing:()=>!!review,ask,sheets,reload,quiet:()=>api('printAsk',{piece:id,stop:true}),
   /** The music has moved on to this bar. free: the reader has turned to another page. True when the bar is on the page shown. */
   follow(b,free){if(!el||b===bar)return false;const was=bar;bar=b;const p=map&&placeOf(map,b);if(!p){state();return false}if(!free&&p.page!==page){paint(p.page);return true}mark();if(!free&&map.bars[was-1]?.at!==map.bars[b-1]?.at)bring(true);state();return p.page===page},
   turn(d){const all=doc?.pages??map?.pages.length??1,n=Math.max(0,Math.min(all-1,page+d));if(n===page)return false;paint(n);const p=map&&placeOf(map,bar);return !p||p.page!==n},
   fit(){fitWidth=!fitWidth;localStorage.setItem('kanade-print-fit',fitWidth?'width':'page');paint(page)},
   rest(){order++;el=null},busy:()=>!!job,
   close(){closed=true;order++;job?.stop?.();for(const v of kept.values())v.then(free,()=>{});kept.clear();doc?.close();el=null},
   inspect:()=>({map,form,job,page,bar,trouble,user,review}),
 };
}
