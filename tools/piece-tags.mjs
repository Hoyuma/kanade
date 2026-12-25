// 結にタグの候補を考えてもらう。頼まれたときだけ、この PC の中だけで動く。候補は曲の情報（about）に入り、付けるのは利用者。
import {spawn} from 'node:child_process';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {createInterface} from 'node:readline';
import {fileURLToPath} from 'node:url';
import {instruments} from '../engine/library.mjs';
import {clock,dynamicsOf,meterAt} from '../engine/notation.mjs';
import {aiWrites,aboutFields,aboutView} from '../app/about.mjs';
import {tagNames} from './tag-names.mjs';
const here=dirname(fileURLToPath(import.meta.url));
let job=null;
export const tagState=()=>job?{state:job.state,done:job.done,total:job.total,found:job.found,note:job.note,error:job.error,...(job.ask?{ask:job.ask}:{})}:{state:'none'};
export const taggingNow=()=>job?.state==='working'?['結のタグ付け']:[];
/** What is known for certain. The words of the user go along, whoever wrote them. */
export function factsOf(p,about){
 const parts=p.parts.filter(q=>q.notes.length),names=[...new Set(parts.map(q=>instruments[q.inst]?.name??q.name))],level=parts.length?parts.reduce((s,q)=>s+dynamicsOf(q)(q.notes[0].at),0)/parts.length:null,v=aboutView(about).values;
 return {題名:p.title,楽器:names.slice(0,40).join('、')||'まだない',パートの数:parts.length,調:String(p.key?.name??'').replace(/m$/,'')+(minor(p)?'（短調）':'（長調）'),拍子:meterAt(p,1).meter,テンポ:'♩ = '+p.tempos[0]?.from,長さ:Math.round(clock(p)(p.end))+'秒',初めの強さ:level==null?'':level<.35?'弱い':level<.6?'中くらい':'強い',区間:p.sections.map(s=>s.name).slice(0,12).join('、'),
   ...Object.fromEntries(aboutFields.filter(([k])=>v[k]&&k!=='memo').map(([k,t])=>[t,v[k]]))};
}
const minor=p=>/m$/.test(String(p.key?.name??''));
/** A suggestion that contradicts the music itself is not worth asking about. */
export function fits(name,p){
 if(/^短調/.test(name))return minor(p);if(/^長調/.test(name))return !minor(p);
 const m=/^([2-9])\s*拍子$/.exec(name.normalize('NFKC'));if(m)return p.meters.some(x=>x.meter.split('/')[0]===m[1]);return true;
}
/** ask: the request of another device that this answers. */
export async function startTags(store,ids,images={},ask){
 if(job?.state==='working')throw Error('結はもうタグを考えています');
 if(!Array.isArray(ids)||!ids.length||ids.length>500)throw Error('曲を選んでください');
 if(process.env.KANADE_QWEN==='off'&&!process.env.KANADE_TAGGER)throw Error('この PC では結を使わない設定です');
 const pieces=[],music=new Map();
 for(const id of ids){const {meta,piece}=await store.load(id),image=images?.[id];if(image!=null&&!(typeof image==='string'&&image.length<3e6&&/^data:image\/(jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$/.test(image)))throw Error('楽譜の画像を確かめてください');music.set(id,piece);pieces.push({id,info:factsOf(piece,meta.about),...(image?{image}:{})})}
 const names=(await tagNames(store.home)).slice(0,300),mine=job={state:'working',done:0,total:pieces.length,found:0,note:'結を呼んでいます',error:'',ask};
 const child=mine.child=spawn(process.env.KANADE_PYTHON||'python',['-X','utf8',process.env.KANADE_TAGGER||join(here,'piece_tags.py')],{stdio:['pipe','pipe','ignore'],windowsHide:true,env:{...process.env,QWEN_MODEL_LOCK_DIR:process.env.QWEN_MODEL_LOCK_DIR||join(tmpdir(),'qwen-local-harness')}});
 const end=(state,error='')=>{if(mine.state==='working'){mine.state=state;mine.error=error}};let told=false;
 child.on('error',()=>end('error','結の Python 環境を確認してください'));child.stdin.on('error',()=>{});child.stdin.write(JSON.stringify({pieces,tags:names})+'\n');
 (async()=>{
   for await(const line of createInterface({input:child.stdout,crlfDelay:Infinity})){
     let e;try{e=JSON.parse(line)}catch{continue}
     if(e.error){end('error',String(e.error).slice(0,300));continue}if(e.end){told=true;continue}
     if(e.note){mine.note=String(e.note).slice(0,120);continue}if(e.at){mine.note=music.get(e.at)?.title??'';continue}
     if(!music.has(e.id))continue;mine.done++;
     const good=(Array.isArray(e.tags)?e.tags:[]).filter(t=>typeof t?.name==='string'&&fits(t.name,music.get(e.id)));if(!good.length)continue;
     let n=0;try{await store.about(e.id,a=>{const r=aiWrites(a,{tags:good},'結');n=r.said.tags.length;return r.about})}catch{}if(n)mine.found++;
   }
 })().catch(()=>{});
 child.on('close',()=>setTimeout(()=>end(told?'done':mine.stopped?'stopped':'error',told||mine.stopped?'':'結が途中で終わりました'),30));
 return tagState();
}
/** Asks it to finish. It lets go of the model by itself. */
export function stopTags(){if(job?.state==='working'){job.stopped=true;job.note='結を片付けています';job.child.stdin.end();const c=job.child,t=setTimeout(()=>c.kill(),30000);t.unref();c.on('close',()=>clearTimeout(t))}return tagState()}
