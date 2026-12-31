// クラウドへの確認の歩調。変わったものだけを同期する。
// One small question, "what has changed?", instead of a question for each kind of
// thing. It comes often while someone works and seldom while nothing happens, and
// after an error it waits longer each time. The answer is a number for each kind.
import {cloud,desktop,host,onLogin,onLogout,rest,signedIn} from './sync.mjs';
export const steps=[8000,15000,30000,60000];
/** After an error: half a minute, then twice as long each time, half an hour at most. */
export const backOff=fails=>Math.min(1800000,30000*2**Math.max(0,fails-1));
/** A phone may be away for long. The host is asked for by others, so it does not wait beyond this. */
const longest=()=>host()?75000:120000;
export const paceState={last:0,life:null,every:steps[0],fails:0,old:false,trouble:''};
const passes=[],heard=new Set();
/** f() after every answer, also one without news. */
export const onPace=f=>(heard.add(f),()=>heard.delete(f));
/** fn runs when one of these changed, and at least every `least` ms. It may return
 *  the ms after which it wants to run again because something is under way. */
export function onNews(topics,fn,{least=1800000}={}){const p={topics,fn,least,ran:0,due:Infinity,busy:false};passes.push(p);return ()=>{const i=passes.indexOf(p);if(i>=0)passes.splice(i,1)}}
let level=0,seen=null,on=false,turn=0,wakeUp=null,touched=0;
/** Someone is here, or has just changed something. */
export function active(){touched=Date.now();if(level>1||paceState.fails){level=0;wakeUp?.()}else level=0}
/** Ask now, and run these whatever the answer is. */
export function poke(...topics){for(const p of passes)if(p.topics.some(t=>topics.includes(t)))p.due=0;level=0;wakeUp?.()}
async function run(p,now){
 if(p.busy)return;p.busy=true;p.ran=now;p.due=Infinity;
 try{const again=await p.fn();if(typeof again==='number')p.due=Date.now()+again}catch{p.due=Date.now()+60000}finally{p.busy=false}
}
/** Which passes an answer calls for. Seen for the first time, everything may be new. */
export function called(list,before,after,now,changed=(t=>!before||(after?.[t]??0)!==(before[t]??0))){return list.filter(p=>p.due<=now||now-p.ran>=p.least||p.topics.some(changed))}
export function waitFor({level,fails,rest=0,due=Infinity,now,longest,old}){
 if(rest>now)return rest-now;if(fails)return backOff(fails);
 const plain=Math.min(longest,steps[Math.min(level,steps.length-1)]*(level>=steps.length?1.5**(level-steps.length+1):1),old&&level<2?30000:Infinity);
 return Math.max(1000,Math.min(old?Math.max(30000,plain):plain,due-now));
}
async function ask(ms,signal){
 // The clock of the PC's own server goes on while a window that is minimised is slowed down.
 if(desktop()&&!paceState.old)return cloud('newslisten',String(Math.round(ms)),signal);
 await new Promise(ok=>{const t=setTimeout(ok,ms);signal.addEventListener('abort',()=>{clearTimeout(t);ok()},{once:true})});
 return signal.aborted?null:paceState.old?null:cloud('news','{}');
}
async function loop(mine){
 let first=true;
 while(on&&mine===turn&&signedIn()){
   if(!desktop()&&document.hidden){await new Promise(ok=>{wakeUp=ok});if(mine!==turn)return}
   const stop=new AbortController();wakeUp=()=>stop.abort();
   const now=Date.now(),ms=first?0:waitFor({level,fails:paceState.fails,rest:rest.until,due:Math.min(...passes.map(p=>p.due),Infinity),now,longest:longest(),old:paceState.old});paceState.every=ms;
   try{
     const reply=await ask(ms,stop.signal),x=reply&&await reply.json();if(mine!==turn)return;first=false;
     if(stop.signal.aborted){first=true;continue}
     const at=Date.now(),before=seen;if(x){seen=x.news;paceState.life=x.life??null}paceState.last=at;paceState.fails=0;paceState.trouble='';
     // A cloud without this answer is asked the old way, only less often.
     const l=x?called(passes,before,seen,at):[...passes];
     const fresh=x&&before&&Object.keys({...before,...seen}).some(t=>before[t]!==seen[t]);level=fresh||at-touched<20000?0:level+1;
     for(const p of l)run(p,at);for(const f of heard)f();
   }catch(e){
     if(mine!==turn)return;if(stop.signal.aborted){first=Date.now()>=rest.until;continue}first=false;
     if(e.status===404||e.status===403&&!e.revoked&&!paceState.last&&!paceState.old){paceState.old=true;continue}
     if([401,403].includes(e.status)){paceState.trouble=e.message;break}
     paceState.fails++;paceState.trouble=e.message;for(const f of heard)f();
   }
 }
 if(mine===turn)on=false;
}
export function startPace(){
 const start=()=>{on=true;seen=null;level=0;paceState.fails=0;paceState.old=false;loop(++turn)};
 onLogin(()=>setTimeout(start,1200));onLogout(()=>{on=false;turn++;wakeUp?.()});if(signedIn())start();
 addEventListener('online',()=>{paceState.fails=0;level=0;if(signedIn()&&!on)start();else wakeUp?.()});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden){if(signedIn()&&!on)start();else active();if(!desktop())wakeUp?.()}});
 for(const type of ['pointerdown','keydown'])addEventListener(type,()=>{if(Date.now()-touched>5000)active()},{capture:true,passive:true});
}
/** For the screen. */
export function paceWords(now=Date.now()){
 if(!signedIn())return '';if(rest.until>now)return 'クラウドの今日の無料枠を使い切りました。'+new Date(rest.until).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})+' ごろに再開します。この端末の保存は続きます。';
 if(paceState.fails)return 'つながらないため、間隔をあけて試しています。'+paceState.trouble;
 return paceState.last?'最後の確認 '+new Date(paceState.last).toLocaleTimeString()+'　いまの間隔 約'+Math.round(paceState.every/1000)+'秒':'';
}
