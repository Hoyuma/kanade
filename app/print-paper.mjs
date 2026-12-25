// スマホで原譜を見る。届いた画像に小節の場所を重ね、鳴っている所を追う。
// The small picture is there at once, the full one follows for the page that is
// read. Nothing here touches the clock of the music.
import {nextOf,placeOf,placesOn} from './print-map.mjs';
const most=5;
/** data: what printHere() gave. picture(n,'small'|'full') → Blob. seek(bar,bars): a place was pressed. */
export function createPaper({data,picture,seek,touched=()=>{}}){
 const {map,pages}=data,order=new Map(pages.map((p,i)=>[p.n,i])),urls=new Map();let view=null,at=0,bar=1,zoom=1,turnNo=0,sheet=null,closed=false,pinch=null;
 const free=u=>URL.revokeObjectURL(u);
 async function url(i,size){const k=i+size;if(urls.has(k)){const v=urls.get(k);urls.delete(k);urls.set(k,v);return v}const v=picture(pages[i].n,size).then(b=>{if(!b)throw Error('原譜の画像がありません');return URL.createObjectURL(b)});urls.set(k,v);v.catch(()=>urls.delete(k));
   while(urls.size>5){const [old,u]=urls.entries().next().value;urls.delete(old);u.then(free,()=>{})}return v}
 const pageOf=b=>{const p=map&&placeOf(map,b);return p&&order.has(p.page)?order.get(p.page):null};
 function size(){if(!sheet||!view)return;const p=pages[at],w=view.clientWidth,fit=w>=600?Math.min(w,view.clientHeight*p.w/p.h):w;sheet.style.width=Math.round(fit*zoom)+'px';sheet.style.height=Math.round(fit*zoom*p.h/p.w)+'px'}
 async function show(i){
   const mine=++turnNo;at=i;const p=pages[i],f=document.createElement('div');f.className='pfolio';f.dataset.page=i;const put=async k=>{const u=await url(i,k);if(mine!==turnNo||closed||!view)return;const m=new Image();m.alt=k==='small'?'原譜 '+(i+1)+'ページ':'';m.src=u;await m.decode().catch(()=>{});if(mine!==turnNo||closed||!view)return;f.querySelector('img')?.remove();f.prepend(m)};
   if(map)for(const q of placesOn(map,p.n)){const b=document.createElement('button');b.className='pbar1'+(q.doubt?' doubt':'');b.dataset.bars=q.bars.join();b.setAttribute('aria-label','第'+q.bars.join('・')+'小節'+(q.doubt?'　場所は確かではありません':''));Object.assign(b.style,{left:q.a*100+'%',width:(q.b-q.a)*100+'%',top:q.top*100+'%',height:(q.bottom-q.top)*100+'%'});b.onclick=()=>seek(nextOf(q.bars,bar),q.bars);f.append(b)}
   await put('small').catch(()=>{});if(mine!==turnNo||closed||!view)return;sheet=f;view.replaceChildren(f);size();mark();bring(false);touched();
   // The next page first: turning must never wait. Then this one in full, when it is looked at for a while.
   for(const k of [i+1,i-1])if(pages[k])url(k,'small').catch(()=>{});
   if(p.full)setTimeout(()=>{if(mine===turnNo)put('full').catch(()=>{})},250);
 }
 function mark(){if(!sheet)return;for(const b of sheet.querySelectorAll('.pbar1'))b.classList.toggle('on',b.dataset.bars.split(',').includes(String(bar)))}
 /** The system that sounds into view; when the page is enlarged, the bar itself. */
 function bring(smooth){const p=map&&placeOf(map,bar);if(!p||pageOf(bar)!==at||!sheet)return;const h=sheet.offsetHeight,w=sheet.offsetWidth,top=p.top*h,end=p.bottom*h,l=p.a*w,r=p.b*w,go={};
   if(top<view.scrollTop||end>view.scrollTop+view.clientHeight)go.top=Math.max(0,top-14);if(l<view.scrollLeft||r>view.scrollLeft+view.clientWidth)go.left=Math.max(0,l-14);if('top' in go||'left' in go)view.scrollTo({...go,behavior:smooth?'smooth':'auto'})}
 function magnify(z,x,y){const old=zoom;zoom=Math.max(1,Math.min(most,z));const px=(view.scrollLeft+x)/old,py=(view.scrollTop+y)/old;size();view.scrollLeft=px*zoom-x;view.scrollTop=py*zoom-y}
 const far=e=>Math.hypot(e.touches[0].clientX-e.touches[1].clientX,e.touches[0].clientY-e.touches[1].clientY);
 const down=e=>{if(e.touches.length===2)pinch={d:far(e),z:zoom}},move=e=>{if(!pinch||e.touches.length!==2)return;e.preventDefault();const r=view.getBoundingClientRect();magnify(pinch.z*far(e)/pinch.d,(e.touches[0].clientX+e.touches[1].clientX)/2-r.left,(e.touches[0].clientY+e.touches[1].clientY)/2-r.top)},up=e=>{if(e.touches.length<2)pinch=null};
 return {
   mount(v){if(view===v&&sheet?.isConnected)return size();view=v;v.classList.add('paper');v.addEventListener('touchstart',down,{passive:true});v.addEventListener('touchmove',move,{passive:false});v.addEventListener('touchend',up);return show(pageOf(bar)??at)},
   unmount(){if(!view)return;view.classList.remove('paper');view.removeEventListener('touchstart',down);view.removeEventListener('touchmove',move);view.removeEventListener('touchend',up);turnNo++;view=sheet=null;pinch=null},
   /** free: the reader has turned away. Returns whether the bar is on the page shown. */
   follow(b,free){const was=bar;bar=b;if(!view)return false;const i=pageOf(b);if(b===was)return i===at;if(i==null){mark();return false}if(i!==at){if(!free)show(i);else mark();return !free}mark();if(!free&&(map.bars[was-1]?.at!==map.bars[b-1]?.at||zoom>1))bring(true);return true},
   back(){const i=pageOf(bar);if(i==null)return;if(i!==at)show(i);else bring(true)},
   turn(d){const i=Math.max(0,Math.min(pages.length-1,at+d));if(i===at)return pageOf(bar)!==at;show(i);return pageOf(bar)!==i},
   larger(){const next=[1,1.8,2.8,4].find(z=>z>zoom+.05)??1;magnify(next,view.clientWidth/2,view.clientHeight/2);if(next>1)bring(false);return next},
   get zoomed(){return zoom>1.02},get pages(){return [at+1,pages.length]},known:b=>pageOf(b)!=null,
   close(){closed=true;this.unmount();for(const u of urls.values())u.then(free,()=>{});urls.clear()},
 };
}
