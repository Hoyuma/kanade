// 画面を出さずに起動した奏。できた曲をスマホへ送り、確かめてから閉じる。譜面は開かない。
// Nothing is painted in a window that is not shown, and what waits for a picture
// would wait for ever (pages of a PDF are drawn that way).
window.requestAnimationFrame=f=>setTimeout(()=>f(performance.now()),16);window.cancelAnimationFrame=clearTimeout;
const wait=ms=>new Promise(ok=>setTimeout(ok,ms)),sent=[];
const say=async(state,text)=>{const r=await fetch('/vault/quiet',{method:'POST',headers:{'x-kanade':'1'},body:JSON.stringify({state,text,sent})});return (await r.json()).go};
async function go(){
 await say('working','ログインを戻しています');
 const [sync,{startRole},{openLibrary},send]=await Promise.all([import('./sync.mjs'),import('./travel.mjs'),import('./storage.mjs'),import('./sound-send.mjs')]);
 const info=await (await sync.post('/vault/desktop')).json();if(!info.origin)return ['idle','クラウドの接続先が設定されていません。曲はこの PC に保存済みです'];
 await startRole();if(!sync.host())return ['idle','この PC はホストではないため、送りません'];
 const db=await openLibrary();await sync.windowsProfile(db,info.origin);
 if(!sync.signedIn())return ['login','奏にログインしていないため、送れません。奏を開いてログインすると送ります'];
 const versions=async()=>new Map((await send.compose('phones')).pieces.map(p=>[p.piece,[p.title,p.sent?.version??0]])),before=await versions();
 const note=async()=>{for(const [id,[title,v]] of await versions())if(v&&v!==before.get(id)?.[1]&&!sent.some(s=>s.id===id&&s.version===v))sent.push({id,title,version:v})};
 send.onWork(piece=>{const w=send.work.get(piece),title=before.get(piece)?.[0]??'曲';if(w?.text&&w.text!==go.said){go.said=w.text;say('working',title+'　'+w.text).catch(()=>{})}});
 const until=Date.now()+20*60000;let trouble='';
 for(;;){
   await send.relay();await note();
   const now=await send.due(),soon=await send.due({calm:0});
   if(!soon.length)break;
   const errors=soon.map(p=>send.work.get(p.piece)?.error).filter(Boolean);trouble=errors[0]??'';
   // A quota that is used up, or a cloud that has no room, will not change while we wait.
   if(sync.rest.until>Date.now()||[...send.work.values()].some(w=>w.full))return ['error',trouble||'クラウドが今は受け取れません'];
   if(Date.now()>until)return ['error',trouble||'時間内に送り終わりませんでした。奏を開くと続きを送ります'];
   const ms=now.length?Math.min(...now.map(p=>p.wait)):10000;if(ms>130000)return ['error',trouble];
   if(!await say('working',trouble?trouble+'　もう一度試します':'書き終わるのを待っています'))return null;
   await wait(Math.max(1500,ms));
 }
 const failed=[...send.work.values()].find(w=>w.error);if(failed)return ['error',failed.error];
 // What belongs to the pieces goes along: covers and facts, and versions for the PCs taken along.
 await say('working','曲の情報をそろえています');
 await Promise.allSettled([import('./about-share.mjs').then(m=>m.syncAbout(db,true)),import('./piece-sync.mjs').then(m=>m.passPieces())]);
 return sent.length?['done',sent.map(s=>'「'+s.title+'」第'+s.version+'版').join('、')+'をクラウドへ送り終えました。スマホの奏を開くと届きます']:['idle',send.autoSend.on?'送るものはありませんでした':'自動の送信が切られているため、送りませんでした'];
}
let end;try{end=await go()}catch(e){end=['error',e.message]}
if(end)await say(...end).catch(()=>{});
