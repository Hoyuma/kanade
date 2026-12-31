// 作曲した曲の紙面。ページ送りと全スクロールを、スマホ・タブレット・PC の「練習」で共通に使う。
// Lines and pages come from sheet-plan.mjs, the staves from compose-view.mjs. This file
// decides what is on the screen, keeps the pictures that are near, and follows the music.
import {barOf} from './engine-notation.mjs';
import {pageHeight,score,scoreLines,slackOf} from './compose-view.mjs';
import {byHand,mostRows,nextSpace,pageName,pagesOf} from './sheet-plan.mjs';
import {gapOf,openHeight,rowsIn,snugBy,snugOf} from './sheet-room.mjs';
import {typing} from './text-box.mjs';
import {bindInk,drawInk} from './piece-ink.mjs';
/** host: state() → {piece,id,version,layout,part,steady,pitch,sel}, plan(), flow(), auto() bars,
 *  on {heard,part,seek,pick}, ink {marks,tool,…,rev,draft}, cutting() → null|'bars'|'rows', cut(bar),
 *  beside() → width that the tools at the edge take. */
export function createSheet(view,host){
 let lay=null,size=null,page=0,at=1,row=null,pages=new Map(),stack=null,soon=0,shown=null;
 const drop=l=>{for(const c of l.box.querySelectorAll('canvas'))c.width=c.height=0;l.box.remove()};
 const measure=()=>{const c=getComputedStyle(view);size={w:view.clientWidth,seen:view.clientHeight,full:!!host.state().full,h:view.clientHeight-parseFloat(c.paddingTop)-parseFloat(c.paddingBottom)}};
 // On the whole screen the height is the page. Elsewhere the bars come and go while it plays, and the rows stay.
 const grown=()=>!size||size.w!==view.clientWidth||size.full!==!!host.state().full||size.full&&size.seen!==view.clientHeight&&!typing();
 function layout(){
   if(grown())measure();
   const S=host.state(),P=S.piece,plan=host.plan(),cutting=host.cutting?.()??null,paged=!cutting&&host.flow()!=='scroll',auto=host.auto(),W=size.w,D=W-(host.beside?.()??0),key=JSON.stringify([S.id,S.version,S.layout,S.layout==='part'?S.part:0,S.steady,S.pitch,plan,paged,cutting,auto,W,D,size.h,devicePixelRatio]);
   const look=JSON.stringify([S.part,host.look?.()]);
   if(lay?.key===key&&lay.piece===P){
     // The same lines, other colours: only the pictures are made anew.
     if(lay.look!==look){lay.look=look;for(const l of pages.values())drop(l);pages=new Map();shown=null}
     return lay;
   }
   const lines=scoreLines(P,S,W,plan,auto),widest=plan.bars.how==='auto'?auto:plan.bars.how==='fixed'?plan.bars.n:Math.max(...lines.map(l=>l.length));
   const one=S.layout==='part',firm={...S,steady:S.layout==='full'},still=one||S.steady!==false,squeeze=one?10:8,END=20;
   const slack=slackOf(P,S,D,lines,widest)??{inside:[],pairs:lines.map(()=>squeeze),ends:lines.map(()=>squeeze),sky:null};
   const part=(a,b,tight,{gap=0,snug=null}={})=>({...S,page:{lines:lines.slice(a,b),widest,tight,gap,snug,sky:slack.sky?.slice(a,b)}}),probe=i=>pageHeight(P,{...firm,page:{lines:[lines[i]],widest}},W);
   const own=plan.rows.how==='auto',tall=[probe(0),probe(Math.min(1,lines.length-1))],kept=new Map();
   // Only a score that leaves silent players out has pages of different rows.
   const high=(a,b)=>{const k=still?!a:a+'-'+b;if(!kept.has(k))kept.set(k,pageHeight(P,part(a,b,false),D));return kept.get(k)},roomOf=h=>size.h-h.top-END;
   /** The pages with this distance between the rows. 自動: the distance says how many rows a page
    *  takes, and what is left goes between them. Otherwise it is the distance itself. */
   const arrange=space=>{
     const s=space/100,closer=h=>Math.max(squeeze,h.row*(1-s));let leafs;
     if(own&&s<1){
       leafs=[];let a=0;while(a<lines.length){const h=high(a,a+1),room=roomOf(h);let b=a+1;while(b<lines.length&&b-a<mostRows&&(b+1-a)*h.row-snugOf(slack,a,b+1,closer(h)).sum<=room)b++;leafs.push([a,b]);a=b}
     }else leafs=pagesOf(lines,plan,tall.map(h=>s===1?rowsIn(roomOf(h),h.row,squeeze):rowsIn(roomOf(h),h.row*s)));
     const spaced=[],over=[];
     leafs.forEach(([a,b],i)=>{
       const h=high(a,b),n=b-a,room=roomOf(h),before=leafs[i-1],prior=spaced[i-1],short=before&&i===leafs.length-1&&n<before[1]-before[0],usual=own&&s===1;
       const to=sum=>{const need=n*h.row-sum;return need>0?{gap:0,snug:snugBy(slack,a,b,need)}:{gap:-need/n,snug:null}},sumOf=x=>n*(h.row+x.gap)-(x.snug?.sum??0);
       let x={gap:gapOf(room,h.row,n,{squeeze:usual?squeeze:0,most:Math.max(one&&s<=1?.6:1,s-.4)}),snug:null};if(!usual&&n*h.row>room){const y=to(room);if(sumOf(y)<=room+1)x=y;else if(own&&s<1)x=y}
       // A last page that is not full keeps the distance of the others.
       if(short)x=prior.snug?{gap:0,snug:snugOf(slack,a,b,prior.snug.q)}:{gap:Math.min(x.gap,prior.gap),snug:null};
       else if(s!==1&&(!own||leafs.length===1&&n*h.row<=room))x=to(sumOf(x)*s);
       spaced.push(x);over.push(sumOf(x)>room+1);
     });
     return {leafs,spaced,over,sums:spaced.map((x,i)=>Math.round((leafs[i][1]-leafs[i][0])*x.gap-(x.snug?.sum??0))),line:i=>s<1?{gap:0,snug:snugOf(slack,i,i+1,Math.min(slack.pairs[i]+slack.inside.reduce((p,q)=>p+q,0),tall[1].row*(1-s)))}:{gap:tall[1].row*(s-1),snug:null}};
   };
   const {leafs,spaced,over,line}=arrange(plan.space);
   const heightOf=(i,at)=>pageHeight(P,part(i,i+1,i>0,at(i)),D).height;
   const looks=space=>{const r=arrange(space);if(own&&paged&&r.leafs.length>1){
     // It has to show on this page. The last one is often short and says nothing.
     const k=r.leafs.findIndex(([a,b])=>lines[b-1].at(-1).to>=at),n=([a,b])=>b-a;return 'n'+(k===r.leafs.length-1||k<0?Math.max(...r.leafs.map(n)):n(r.leafs[k]));
   }
   return paged?JSON.stringify([r.leafs,r.sums]):''+lines.slice(0,12).reduce((y,_,i)=>y+heightOf(i,r.line),0)};
   lay={spaced,over,line,looks,wide:D,key,look,piece:P,lines,widest,paged,cutting,leafs,part,units:paged?leafs:lines.map((_,i)=>[i,i+1])};
   if(!paged){let y=0;const same=still&&plan.space>=100,h=[heightOf(0,line),lines.length>1?heightOf(1,line):0];lay.tops=lines.map((_,i)=>{const t=y;y+=same?h[Math.min(i,1)]:heightOf(i,line);return t});lay.total=y}
   for(const l of pages.values())drop(l);pages=new Map();stack=null;shown=null;row=null;return lay;
 }
 const unitOf=bar=>{const k=lay.units.findIndex(([a,b])=>bar>=lay.lines[a][0].from&&bar<=lay.lines[b-1].at(-1).to);return Math.max(0,k)};
 const span=i=>{const [a,b]=lay.units[i];return [lay.lines[a][0].from,lay.lines[b-1].at(-1).to]};
 function leaf(i){
   let l=pages.get(i);if(l){pages.delete(i);pages.set(i,l);return l}
   const [a,b]=lay.units[i],own=lay,box=document.createElement('div');box.className='lleaf '+(host.name??'');box.dataset.unit=i;
   Object.defineProperties(box,{clientWidth:{value:lay.wide},clientHeight:{get:()=>view.clientHeight},scrollTop:{get:()=>view.scrollTop}});
   const r=score(box,lay.part(a,b,!lay.paged&&i>0,lay.paged?lay.spaced[i]:lay.line(i)),host.on),c=box.querySelector('canvas'),ask=c.onpointerdown;c.onpointerdown=null;
   // While reading a press may be the start of a swipe: act when it is let go.
   c.onclick=e=>{if(!host.ink.tool()&&own===lay)ask(e)};
   if(parseFloat(c.style.height)>size.h+1)box.classList.add('tall');
   bindInk(box,r.map,host.ink);if(lay.cutting)cuts(box,r);
   pages.set(i,l={box,map:r.map,rows:r.rows,row:r.row,x:r.x,rev:null,height:parseFloat(c.style.height)});return l;
 }
 /** Every bar can be pressed. The ones that begin a line or a page say so. */
 function cuts(box,r){
   const lines=new Set(lay.lines.map(l=>l[0].from)),sheets=new Map(lay.leafs.map(([a],k)=>[lay.lines[a][0].from,k+1])),el=document.createElement('div');el.className='scuts '+lay.cutting;
   el.innerHTML=r.bars.map(b=>{const p=sheets.get(b.from),l=lines.has(b.from),on=lay.cutting==='rows'?!!p:l;return '<button type="button" data-cut-bar="'+b.from+'" aria-pressed="'+on+'" class="'+(on?'on':'')+'" style="left:'+b.x+'px;top:'+(b.y-4)+'px;width:'+b.w+'px;height:'+(b.h+4)+'px" aria-label="第'+b.from+'小節から新しい'+(lay.cutting==='rows'?'ページ':'行')+'">'+(p&&(lay.cutting==='rows'||p>1)?'<i class="pg'+(lay.over[p-1]?' over':'')+'">'+pageName(p,lay.leafs[p-1][1]-lay.leafs[p-1][0],lay.over[p-1])+'</i>':on?'<i>行</i>':'')+'</button>'}).join('');
   el.onclick=e=>{const b=e.target.closest('[data-cut-bar]');if(b){e.stopPropagation();host.cut(+b.dataset.cutBar)}};box.append(el);
 }
 const inkOf=(l,force)=>{const rev=host.ink.rev();if(force||l.rev!==rev){l.rev=rev;drawInk(l.box,l.map,host.ink.marks(),host.ink.draft?.()??null,host.ink.picked?.())}};
 function fill(){
   if(!stack)return;const top=view.scrollTop,h=view.clientHeight,near=new Set();
   lay.tops.forEach((t,i)=>{if((lay.tops[i+1]??lay.total)>top-h*.7&&t<top+h*1.7)near.add(i)});
   for(const [i,l] of pages)if(!near.has(i)){drop(l);pages.delete(i)}
   for(const i of near){const l=leaf(i);if(l.box.parentNode!==stack){l.box.style.cssText='position:absolute;left:0;top:'+lay.tops[i]+'px';stack.append(l.box)}inkOf(l)}
 }
 view.addEventListener('scroll',()=>{if(stack&&!fill.wait){fill.wait=true;requestAnimationFrame(()=>{fill.wait=false;if(stack?.isConnected)fill()})}},{passive:true});
 /** bar: where one is reading when that is not where the music is. */
 function paint(tick,bar=null){
   const old=lay,y=view.scrollTop,seen=stack&&old?topBar():null;layout();const now=bar??barOf(lay.piece,tick);
   if(!lay.paged){
     const fresh=!stack||view.firstChild!==stack;
     if(fresh){stack=document.createElement('div');stack.className='lstack';stack.style.cssText='position:relative;height:'+lay.total+'px';view.replaceChildren(stack);const k=unitOf(bar??seen??at??now);view.scrollTop=k?lay.tops[k]:0}
     fill();at=now;
   }else{
     stack=null;page=unitOf(now);const l=leaf(page);l.box.style.minHeight=size.h+'px';if(view.firstChild!==l.box||view.childNodes.length>1){view.replaceChildren(l.box);l.rev=null}
     inkOf(l);shown=l;const [a,b]=lay.units[page];view.scrollTop=host.state().layout==='full'&&b-a===1?y:old===lay&&at===span(page)[0]?y:0;at=span(page)[0];
     while(pages.size>3){const [k,x]=pages.entries().next().value;if(x===l)break;pages.delete(k);drop(x)}
     clearTimeout(soon);const own=lay,next=page+1;if(next<lay.units.length)soon=setTimeout(()=>{if(own===lay&&shown===l&&l.box.isConnected)leaf(next)},350);
   }
   follow(tick,false);
 }
 const topBar=()=>{const k=lay.tops.findLastIndex(t=>t<=view.scrollTop+30);return lay.lines[Math.max(0,k)][0].from};
 /** The line that sounds comes into sight. One that is taller than the screen keeps the height at which it is read. */
 function see(y,h){
   const open=openHeight(view);
   const was=row;row=y;if(was===y||was==null&&y>=view.scrollTop&&y<view.scrollTop+open*.6)return;
   if(h>open*.92){if(was!=null)view.scrollTop+=y-was;else view.scrollTop=y-40}
   else if(y-40<view.scrollTop||y+h>view.scrollTop+open)view.scrollTo({top:Math.max(0,y-40),behavior:'smooth'});
 }
 function follow(tick,moving){
   if(!lay)return;const bar=barOf(lay.piece,tick);
   if(lay.paged){const y=shown?.x(tick);const [a,b]=lay.units[page];if(y!=null&&(b-a>1||host.state().layout==='part')){if(moving)see(y,shown.row);else row=y}return}
   for(const l of pages.values())l.x(tick);const k=unitOf(bar),y=lay.tops[k];if(moving&&!lay.cutting){see(y+30,(lay.tops[k+1]??lay.total)-y-30)}else row=y+30;
 }
 return {
   paint,follow,get beside(){return size&&lay?size.w-lay.wide:0},measure(){size=null},
   turn(d){
     if(!lay)return null;if(!lay.paged){view.scrollTo({top:view.scrollTop+d*openHeight(view)*.86,behavior:'smooth'});return null}
     const to=page+d;return to<0||to>=lay.units.length?null:span(to)[0];
   },
   /** This bar is on another page than the one that is shown. */
   away(bar){if(!lay?.paged)return false;const [a,b]=span(page);return bar<a||bar>b},
   ink(force=true){for(const l of lay?.paged?shown?[shown]:[]:pages.values())inkOf(l,force)},
   /** The next distance between the rows that shows, or null. */
   space(d){layout();return nextSpace(host.plan().space,d,lay.looks)},
   byHand:(what,plan)=>{layout();return byHand(plan,what,lay.lines,lay.leafs)},
   get paged(){return !!lay?.paged},get leaf(){return shown??pages.values().next().value},get widest(){return lay?.widest},
   get info(){return lay&&{page:page+1,pages:lay.units.length,sheets:lay.leafs.length,lines:lay.lines.length,span:lay.paged?span(page):null,rows:lay.paged?lay.units[page][1]-lay.units[page][0]:null,height:shown?.height??null,room:size.h,starts:lay.lines.map(l=>l[0].from),sheetStarts:lay.leafs.map(([a])=>lay.lines[a][0].from)}},
   clear(){clearTimeout(soon);for(const l of pages.values())drop(l);pages=new Map();lay=null;stack=null;shown=null;row=null;size=null}
 };
}
