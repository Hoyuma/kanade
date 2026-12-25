// 結に、点線の段とその隣の、印刷の小節番号を読んでもらう。頼まれたときだけ、この PC の中だけで動く。
import {spawn} from 'node:child_process';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {createInterface} from 'node:readline';
import {fileURLToPath} from 'node:url';
const here=dirname(fileURLToPath(import.meta.url)),picture=/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/;
let job=null;
/** numbers: [system, number]; 0 where nothing is printed. */
export const numbersState=id=>job&&(!id||job.piece===id)?{piece:job.piece,source:job.source,state:job.state,done:job.done,total:job.total,note:job.note,error:job.error,numbers:job.numbers}:{state:'none'};
export const readingNow=()=>job?.state==='working'?['結の小節番号の読み取り']:[];
export function startNumbers(piece,source,heads){
 if(job?.state==='working')throw Error('結はもう番号を読んでいます');
 if(!Array.isArray(heads)||!heads.length||heads.length>600||heads.some(h=>!Number.isInteger(h.s)||h.s<0||typeof h.image!=='string'||h.image.length>6e5||!picture.test(h.image)))throw Error('番号の切り抜きを確かめてください');
 if(process.env.KANADE_QWEN==='off'&&!process.env.KANADE_NUMBERS)throw Error('この PC では結を使わない設定です');
 const mine=job={piece,source,state:'working',done:0,total:heads.length,note:'結を呼んでいます',error:'',numbers:[]},known=new Set(heads.map(h=>h.s));
 const child=mine.child=spawn(process.env.KANADE_PYTHON||'python',['-X','utf8',process.env.KANADE_NUMBERS||join(here,'piece_numbers.py')],{stdio:['pipe','pipe','ignore'],windowsHide:true,env:{...process.env,QWEN_MODEL_LOCK_DIR:process.env.QWEN_MODEL_LOCK_DIR||join(tmpdir(),'qwen-local-harness')}});
 const end=(state,error='')=>{if(mine.state==='working'){mine.state=state;mine.error=error}};let told=false;
 child.on('error',()=>end('error','結の Python 環境を確認してください'));child.stdin.on('error',()=>{});child.stdin.write(JSON.stringify({heads:heads.map(({s,image})=>({s,image}))})+'\n');
 (async()=>{for await(const line of createInterface({input:child.stdout,crlfDelay:Infinity})){
   let e;try{e=JSON.parse(line)}catch{continue}
   if(e.error)end('error',String(e.error).slice(0,300));else if(e.end)told=true;else if(e.note)mine.note=String(e.note).slice(0,120);
   else if(known.has(e.s)){mine.done++;if(Number.isInteger(e.number)&&e.number>=0&&e.number<3000)mine.numbers.push([e.s,e.number])}}
 })().catch(()=>{});
 child.on('close',()=>setTimeout(()=>end(told?'done':mine.stopped?'stopped':'error',told||mine.stopped?'':'結が途中で終わりました'),30));
 return numbersState(piece);
}
/** The answers have been used: they are not brought up again. */
export function takenNumbers(id){if(job?.piece===id&&job.state!=='working')job=null;return numbersState(id)}
/** Asks it to finish. It lets go of the model by itself. */
export function stopNumbers(){if(job?.state==='working'){job.stopped=true;job.note='結を片付けています';job.child.stdin.end();const c=job.child,t=setTimeout(()=>c.kill(),30000);t.unref();c.on('close',()=>clearTimeout(t))}return numbersState()}
