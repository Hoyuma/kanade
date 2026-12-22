import {analyze,wav,timeline,limitSeconds} from './take.mjs';
import {digest} from './document.mjs';
import {download} from './transfer.mjs';

// Keep the score visible during capture. Freeze the target and its tempo
// before asking for permission, even if the prompt stays open for a while.
export function recordTake(row,bars,save,turn){
 const closeTracks=()=>stream?.getTracks().forEach(t=>t.stop());
 const panel=document.createElement('div');
 panel.className='record-bar';
 panel.innerHTML='<strong role="status">マイクの許可待ち</strong><button disabled>停止して保存</button><button>取消</button>';
 const [stop,cancel]=panel.querySelectorAll('button'),status=panel.firstChild;
 for(const dir of [-1,1]){
   const b=document.createElement('button');
   b.textContent=dir===1?'次へ':'前へ';b.onclick=()=>turn(dir);
   panel.append(b);
 }
 const panes=['top','screen'].map(id=>document.getElementById(id));
 document.body.append(panel);
 for(const p of panes)p.inert=true;
 cancel.focus();
 let ctx,stream,node,finished=false,stopping=false,timer,watch;
 const blocks=[];
 let used=0;
 function release(){
   clearInterval(timer);clearTimeout(watch);
   closeTracks();
   node?.disconnect();
   ctx?.close().catch(()=>{});
   document.removeEventListener('visibilitychange',hidden);
   window.removeEventListener('pagehide',discard);
   window.removeEventListener('keydown',escape);
 }
 function discard(){
   if(!finished)release();
   finished=true;
   for(const p of panes)p.inert=false;
   panel.remove();
 }
 function escape(e){if(e.key==='Escape'&&!stopping)discard()}
 function hidden(){if(document.hidden&&!stopping)stop.disabled?discard():finish()}
 function problem(text){
   if(finished)return;
   release();finished=true;
   // A partial take cannot be analyzed as a completed performance. Preserve
   // every received block, even below the normal minimum recording length.
   if(used)return offerWav(wav(receivedSamples(),ctx.sampleRate),'録音が中断しました。受信済みの音声を保存できます。');
   status.textContent=text;stop.hidden=true;cancel.disabled=false;cancel.textContent='閉じる';
 }
 function receivedSamples(){
   const samples=new Int16Array(used);
   let offset=0;
   for(const b of blocks){samples.set(b,offset);offset+=b.length}
   return samples;
 }
 function offerWav(blob,text){
   status.textContent=text;
   stop.disabled=cancel.disabled=false;cancel.textContent='閉じる';
   stop.textContent='WAV を保存';stop.onclick=()=>download(blob,row.id+'.wav');
   stop.focus();
 }
 async function commit(){
   if(finished)return;
   release();finished=true;
   const rate=ctx.sampleRate;
   status.textContent='録音を保存中…';
   if(used<.1*rate){status.textContent='短すぎるため録音できませんでした。';cancel.disabled=false;cancel.textContent='閉じる';return}
   const samples=receivedSamples();
   const blob=wav(samples,rate);
   try{
     const attacks=analyze(samples,rate);
     row.audio={hash:await digest(blob),duration:Math.round(1000*used/rate),attacks,...timeline(bars,row.bpm,attacks,row.playback?.rate)};
     await save(row,blob);
     discard();
   }catch{
     offerWav(blob,'保存失敗。閉じる前に音声を保存してください。');
   }
 }
 function finish(){
   if(stopping||finished)return;
   stopping=true;cancel.disabled=stop.disabled=true;
   node.port.postMessage('stop');
   closeTracks();
   watch=setTimeout(commit,600);
 }
 cancel.onclick=discard;stop.onclick=finish;
 window.addEventListener('keydown',escape);
 window.addEventListener('pagehide',discard);
 document.addEventListener('visibilitychange',hidden);
 async function start(){
   ctx=new AudioContext();
   if(ctx.sampleRate>96000)throw Error();
   await ctx.resume();
   if(finished)return;
   await ctx.audioWorklet.addModule('./mic-worklet.mjs');
   if(finished)return;
   stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,autoGainControl:false,noiseSuppression:false,echoCancellation:false}});
   if(finished)return closeTracks();
   node=new AudioWorkletNode(ctx,'microphone');
   const max=ctx.sampleRate*limitSeconds;
   node.port.onmessage=({data})=>{
     if(finished)return;
     if(!data)return commit();
     const block=data.subarray(0,max-used);
     blocks.push(block);used+=block.length;
     if(used>=max)finish();
   };
   node.onprocessorerror=()=>problem('録音が中断しました。');
   stream.getAudioTracks()[0].onended=finish;
   ctx.createMediaStreamSource(stream).connect(node).connect(ctx.destination);
   stop.disabled=false;stop.focus();
   status.textContent='● 録音中';
   const start=performance.now();
   timer=setInterval(()=>{
     status.textContent='● 録音中 '+Math.floor(used/ctx.sampleRate)+' / '+limitSeconds+' 秒';
     if(performance.now()-start>=limitSeconds*1000)finish();
   },250);
 }
 start().catch(()=>problem('録音を開始できません。マイクの接続と許可、ブラウザの対応を確認してください。'));
}
