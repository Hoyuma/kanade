// プレイヤー。棚の曲を続けて流す。練習の位置とは別に、自分の位置を持つ。
// 音は「仕上げの音」のファイルを、1つの audio 要素で鳴らす（スマホの画面を消しても続く）。
// 自分のパートを大きく・消すときだけ「軽い音」に替える。画面は player-view.mjs。
import {barOf,clock,settle} from './engine-notation.mjs';
import {register} from './engine-library.mjs';
import {desktop} from './sync.mjs';
import {lightLimit,lightPlayer} from './light-player.mjs';
import {ahead,cleanRanges,drop,empty,hop,now,put,shuffled,spanAt,start} from './play-queue.mjs';
import {entries,marksOf,ownPart,runsOf,strength} from './marks.mjs';
const kept={get(k,d){try{return JSON.parse(localStorage.getItem('kanade-player'+k))??d}catch{return d}},set(k,v){try{localStorage.setItem('kanade-player'+k,JSON.stringify(v))}catch{}}};
const old=kept.get('',{}),own=kept.get('-part',{}),wait=ms=>new Promise(ok=>setTimeout(ok,ms));
/** What is shown. want: the listener's last word. note: why nothing sounds yet. */
export const S={q:{...empty(),...old.q},song:null,want:false,note:'',pos:+old.pos||0,only:['range','mine'].includes(old.only)?old.only:'all',times:[1,2,4].includes(old.times)?old.times:2,gap:[0,2,5].includes(old.gap)?old.gap:0,art:old.art==='cover'?'cover':'score',
 loop:null,turns:0,speed:1,ramp:false,level:'normal',levelNote:'',place:{k:0,turn:0},sleep:null,used:false,rows:new Map(),bad:new Map(),spots:kept.get('-spots',[])};
let db,ranges=kept.get('-ranges',{}),told=()=>{},ticked=()=>{},say=()=>{},order=0,pending=null,frame,silent=null,opened=false,gapTimer;
export function setup(o){db=o.db;told=o.told;ticked=o.ticked;say=o.say}
const keep=()=>kept.set('',{q:S.q,pos:Math.round(S.pos*10)/10,only:S.only,times:S.times,gap:S.gap,art:S.art});
addEventListener('pagehide',keep);
// ---- What can sound
export const rangesOf=id=>cleanRanges(ranges[id]);
/** Why a song is passed over, or ''. */
export function whyNot(id,only=S.only){
 const r=S.rows.get(id);if(S.rows.size&&!r)return '棚にありません';if(r&&!r.open)return 'この端末にありません';if(S.bad.has(id))return S.bad.get(id);
 if(only==='range'&&!rangesOf(id).length)return '覚えた範囲がありません';if(only==='mine'&&S.song?.id===id&&!S.song.own)return '自分のパートがありません';return '';
}
export const can=id=>!whyNot(id);
export const titleOf=id=>S.rows.get(id)?.title??(S.song?.id===id?S.song.title:'（棚にない曲）');
export function setRows(rows){S.rows=new Map(rows.map(r=>[r.piece,r]));S.bad.clear()}
// ---- One song: the music and its sound, from this PC or from this phone
const post=async(url,body,raw)=>{const r=await fetch(url,{method:'POST',headers:{'x-kanade':'1'},body:JSON.stringify(body)});if(!r.ok)throw Error((await r.json().catch(()=>({}))).error||'この PC の保存先につながりません');return raw?r.blob():r.json()},api=(action,data)=>post('/vault/compose',{action,...data});
const wav=b=>new Blob([b],{type:'audio/wav'});
async function made(action,data,needed,text){
 for(let n=0;n<1200;n++){const r=await api(action,data);if(r.state==='ready')return;if(r.state==='error')throw Error(r.error||'音を作れませんでした');if(!needed())throw Error('');if(!n)text();await wait(n<4?250:700)}
 throw Error('音の用意に時間がかかりすぎています');
}
async function fetchSong(id){
 let P,version,audio,apart=null;
 if(desktop()){
   const {meta,piece,mine}=await api('load',{piece:id});register(mine);P=settle(piece);version=meta.version;if(!P.parts.some(p=>p.notes.length))throw Error('まだ音がありません');
   await made('render',{piece:id,version},()=>loads.has(id),()=>{if(now(S.q)===id){S.note='仕上げの音を作っています';told()}});audio=wav(await post('/vault/compose-sound',{piece:id,version,mute:[]},true));
 }else{const got=await (await import('./listen-store.mjs')).openSound(db,id);register(got.music.mine??[]);P=settle(got.music);version=got.version;audio=got.audio;apart=got.apart??null}
 const sec=clock(P),song={id,version,title:P.title,P,sec,end:sec(P.end),audio,apart,url:URL.createObjectURL(audio),marks:marksOf(P),strong:strength(P)};choosePart(song);return song;
}
function choosePart(song){const p=ownPart(song.P,{part:own.of?.[song.id],inst:own.inst});song.own=p?.id??null;song.ownName=p?.name??'';song.runs=p?runsOf(song.P,p.id):[]}
// The one that sounds and the one that comes next. Nothing else is held: a sound is large.
const loads=new Map();
// Written anew since it was brought here: then the one on the shelf counts.
const stale=song=>{const v=S.rows.get(song.id)?.version;return v!=null&&v!==song.version};
function load(id){
 let l=loads.get(id);if(l&&!(l.song&&stale(l.song)&&!(S.want&&l.song===S.song)))return l;if(l?.song){const {url}=l.song;setTimeout(()=>URL.revokeObjectURL(url),1500)}loads.set(id,l={song:null});
 l.promise=fetchSong(id).then(song=>{if(loads.get(id)!==l){URL.revokeObjectURL(song.url);throw Error('')}return l.song=song},e=>{if(loads.get(id)===l)loads.delete(id);throw e});l.promise.catch(()=>{});return l;
}
function only2(...ids){for(const [id,l] of loads)if(!ids.includes(id)){loads.delete(id);if(l.song)setTimeout(()=>URL.revokeObjectURL(l.song.url),1500)}}
function prepare(){const k=ahead(S.q,1,{can}),id=k<0||k===S.q.at?null:S.q.list[k];only2(now(S.q),id);if(id)load(id).promise.catch(e=>{if(e.message&&!S.bad.has(id)){S.bad.set(id,e.message);told();prepare()}})}
// ---- Two outputs with one face
const audio=new Audio();audio.preload='auto';
const finished={kind:'final',play:()=>audio.play(),pause:()=>audio.pause(),get paused(){return audio.paused},get time(){return pending??audio.currentTime},set time(t){pending=t;try{audio.currentTime=t;if(audio.readyState)pending=null}catch{}}};
const light=lightPlayer({rate:24000,onchange:what=>{if(out!==light||moving)return;if(what==='ended')return ended();if(what==='pause'&&S.want){S.want=false;told()}}});
let out=finished,moving=false;
audio.onloadedmetadata=()=>{if(pending!=null){audio.currentTime=pending;pending=null}pace()};
audio.onended=()=>{if(out===finished&&S.song&&!moving)ended()};
audio.onpause=()=>{if(out===finished&&S.want&&!audio.ended&&!moving&&S.song){S.want=false;told();state()}};
audio.onplay=()=>{if(out===finished&&!S.want&&!moving&&S.song){S.want=true;told()}};
audio.onerror=()=>{if(S.song&&out===finished&&audio.src===S.song.url){S.bad.set(S.song.id,'この音を再生できません');next(false)}};
audio.ontimeupdate=()=>{if(document.hidden)watch()};
const pace=()=>{audio.defaultPlaybackRate=audio.playbackRate=S.speed;light.speed(S.speed)};
/** A phone lets sound begin only from a press. The press comes before the file is there, so a
 *  moment of silence is played at once; from then on this element may go on by itself. */
function unlock(){
 if(opened)return;opened=true;if(S.song)return;const b=new DataView(new ArrayBuffer(844)),t=(o,s)=>[...s].forEach((c,i)=>b.setUint8(o+i,c.charCodeAt(0)));t(0,'RIFF');b.setUint32(4,836,true);t(8,'WAVEfmt ');b.setUint32(16,16,true);b.setUint16(20,1,true);b.setUint16(22,1,true);b.setUint32(24,8000,true);b.setUint32(28,16000,true);b.setUint16(32,2,true);b.setUint16(34,16,true);t(36,'data');b.setUint32(40,800,true);
 silent??=URL.createObjectURL(wav(b.buffer));audio.src=silent;audio.play().catch(()=>{});
}
function run(on){
 clearTimeout(gapTimer);S.want=on;const p=out;if(!S.song){told();return}
 if(on){S.used=true;p.play().then(()=>{if(!S.want||out!==p)p.pause()},e=>{if(S.want&&out===p&&e.name!=='AbortError'){
   // The other player could not begin by itself. The song goes on as it is.
   if(p===light){S.levelNote='この端末では、続けて「軽い音」にできませんでした。もう一度選ぶと使えます';const t=light.time;out=finished;out.time=t;light.of=null;return run(true)}S.want=false;say(e.name==='NotAllowedError'?'もう一度「再生」を押してください':e.message);told()}})}else{p.pause();keep()}
 told();state();tick();
}
// ---- From song to song
const spans=()=>{const s=S.song;if(!s||S.only==='all')return [];const l=S.only==='range'?rangesOf(s.id).filter(r=>r[0]<=s.P.bars):entries(s.runs);return l.map(([a,b])=>[s.sec(s.P.starts[a]),b>=s.P.bars?1e9:s.sec(s.P.starts[b+1])])};
export const spansNow=()=>spans().length;
function use(song,at){
 moving=true;light.pause();light.set([]);out=finished;S.song=song;S.note='';S.loop=null;S.turns=0;S.speed=1;S.ramp=false;S.levelNote='';
 const s=spans(),from=at??s[0]?.[0]??0;S.place=spanAt(s,from);S.pos=from;pending=from||null;audio.src=song.url;if(from)try{audio.currentTime=from}catch{}pace();moving=false;meta(song);if(S.level!=='normal')fitLevel();
}
/** Go to a place of the list. on: it is to sound. The last order wins. */
async function go(k,{on=S.want,at}={}){
 if(k<0||!S.q.list[k])return;const mine=++order,id=S.q.list[k];clearTimeout(gapTimer);if(S.want&&S.song)S.pos=0;S.q={...S.q,at:k};S.want=on;const l=load(id);
 const enter=song=>{use(song,at);if(S.only==='mine'&&!song.own){const n=ahead(S.q,1,{can});if(n>=0&&n!==k&&hops++<S.q.list.length)return go(n,{on});S.only='all'}hops=0;run(on);prepare();keep()};
 // The next song is ready as a rule. Then nothing is waited for: a phone that sleeps would not wake for it.
 if(l.song)return enter(l.song);
 moving=true;audio.pause();light.pause();moving=false;S.song=null;S.note='用意しています';only2(id);told();
 try{const song=await l.promise;if(mine===order)enter(song)}
 catch(e){if(mine!==order)return;S.bad.set(id,e.message||'この曲を開けません');const n=ahead(S.q,1,{can});if(n>=0&&n!==k){say('「'+titleOf(id)+'」を飛ばしました　'+S.bad.get(id));return go(n,{on})}S.want=false;S.note=S.bad.get(id);told()}
}
let hops=0;
function ended(){
 if(S.loop){S.turns++;faster();out.time=S.song.sec(S.song.P.starts[S.loop[0]]);return run(true)}
 if(S.sleep==='song'){S.sleep=null;S.want=false;seek(spans()[0]?.[0]??0);told();state();return say('この曲で止めました')}
 // A range that reaches the last bar ends with the sound itself.
 const l=spans(),h=l.length?hop(l,S.place,1e12,S.only==='range'?S.times:1):null;if(h&&!h.end){S.place={k:h.k,turn:h.turn};out.time=S.pos=h.to;return run(true)}
 next(true);
}
function next(natural){
 const k=ahead(S.q,1,{can,own:!natural});
 if(k<0){const first=S.q.list.findIndex(can);S.want=false;if(first>=0)go(first,{on:false});else told();return say('最後まで流しました')}
 if(k===S.q.at&&S.song){S.place={k:0,turn:0};out.time=spans()[0]?.[0]??0;return run(natural||S.want)}
 // While the screen is off there is no pause between songs: the phone would fall asleep in it.
 if(natural&&S.gap&&!document.hidden){S.note='次の曲へ';told();const mine=++order;gapTimer=setTimeout(()=>{if(mine===order&&S.want)go(k,{on:true})},S.gap*1000);return}
 go(k,{on:natural||S.want});
}
// ---- Time
const faster=()=>{if(S.ramp&&S.speed<1){S.speed=Math.min(1,Math.round(S.speed*100+5)/100);pace();told()}};
/** Looks where the sound is, and turns back or hops at the end of a range. */
function watch(){
 const s=S.song;if(!s||S.note==='次の曲へ')return;S.pos=Math.min(s.end,out.time);
 if(typeof S.sleep==='number'&&Date.now()>=S.sleep){S.sleep=null;run(false);return say('時間になったので止めました')}
 if(S.want&&!out.paused){
   if(S.loop){const z=S.loop[1]>=s.P.bars?1e9:s.sec(s.P.starts[S.loop[1]+1]);if(S.pos>=z){S.turns++;faster();out.time=S.pos=s.sec(s.P.starts[S.loop[0]])}}
   else{const l=spans(),h=l.length&&hop(l,S.place,S.pos,S.only==='range'?S.times:1);if(h?.end)return ended();if(h){S.place={k:h.k,turn:h.turn};if(Math.abs(h.to-S.pos)>.05)out.time=S.pos=h.to}}
 }
 ticked();
}
let saved=0;function tick(){cancelAnimationFrame(frame);watch();if(performance.now()-saved>5000){saved=performance.now();keep();position()}if(S.want&&S.song)frame=requestAnimationFrame(tick)}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&S.want)tick()});
function seek(t){if(!S.song)return;S.pos=Math.max(0,Math.min(S.song.end-.05,t));S.place=spanAt(spans(),S.pos);out.time=S.pos;ticked();position();keep()}
export const barNow=()=>S.song?barOf(S.song.P,tickAt(S.pos+.02)):1;
export function tickAt(t){const {sec,P}=S.song;let lo=0,hi=P.end;for(let i=0;i<26;i++){const m=(lo+hi)/2;if(sec(m)<t)lo=m;else hi=m}return Math.min(P.end-1,lo)}
// ---- 自分のパート
const canLight=()=>S.song.end<=lightLimit&&typeof AudioWorkletNode==='function';
async function fitLevel(){
 const s=S.song;S.levelNote='';if(!s)return;
 const back=()=>{if(out!==light)return;const t=out.time;moving=true;light.pause();moving=false;out=finished;out.time=t;if(S.want)run(true)};
 if(S.level==='normal'||!s.own){back();return told()}
 if(!canLight()){back();S.levelNote=S.song.end>lightLimit?'15分を超える曲では使えません':'この端末では使えません';return told()}
 if(!s.apart?.parts.includes(s.own)){
   if(!desktop()){back();S.levelNote='この曲は、このパートを分けて受け取っていません';return told()}
   back();S.levelNote='パートを分けています';told();
   try{const at={piece:s.id,version:s.version,parts:[s.own]};await made('split',at,()=>S.song===s&&S.level!=='normal',()=>{});const tracks=[];for(const split of [0,1])tracks.push(wav(await post('/vault/compose-sound',{...at,split},true)));s.apart={parts:at.parts,tracks}}
   catch(e){if(S.song===s&&e.message){S.levelNote=e.message;told()}return}
   if(S.song!==s||S.level==='normal'||s.own!==s.apart.parts[0])return S.song===s?fitLevel():undefined;
 }
 S.levelNote='';const t=out.time,first=out!==light||light.of!==s;moving=true;if(first){out.pause();light.set(s.apart.tracks);light.of=s}moving=false;out=light;
 let trims={},all=0;try{trims=JSON.parse(localStorage.getItem('kanade-listen-trim:'+s.id))??{};all=+localStorage.getItem('kanade-listen-trim')||0}catch{}
 light.levels(['',...s.apart.parts.map(p=>p===s.own?S.level==='mute'?'mute':'up':'')],[0,...s.apart.parts.map(p=>+(trims[p]??all)||0)]);
 if(first){light.speed(S.speed);out.time=t;if(S.want)run(true)}told();
}
// ---- The lock screen and the keys of a headset
function meta(song){
 if(!('mediaSession' in navigator))return;const m=navigator.mediaSession,on=(k,f)=>{try{m.setActionHandler(k,f)}catch{}},who=S.rows.get(song.id)?.about?.values?.composer;
 m.metadata=new MediaMetadata({title:song.title,artist:who||'奏',album:S.q.label||'奏',artwork:[{src:'kanade-512.png',sizes:'512x512',type:'image/png'}]});
 on('play',()=>run(true));on('pause',()=>run(false));on('stop',()=>run(false));on('nexttrack',()=>next(false));on('previoustrack',()=>acts.back());on('seekbackward',null);on('seekforward',null);on('seekto',e=>seek(e.seekTime));
}
function state(){if('mediaSession' in navigator&&S.song){navigator.mediaSession.playbackState=S.want?'playing':'paused';position()}}
function position(){if('mediaSession' in navigator&&S.song)try{navigator.mediaSession.setPositionState({duration:S.song.end,position:Math.min(S.pos,S.song.end),playbackRate:S.speed})}catch{}}
// ---- What a press can ask for
export const acts={
 /** ids in the order of the shelf. Must be called from the press itself. */
 flow(ids,{first,shuffle=false,label='',only='all'}={}){
   unlock();S.only=first&&whyNot(first,only)?'all':only;const q=start(ids,{first,shuffle,label,can,repeat:S.q.repeat});if(q.at<0)return say(S.only==='all'?'流せる曲がありません':'覚えた範囲のある曲がありません');
   S.q=q;S.used=true;S.want=true;go(q.at,{on:true});const n=q.list.filter(id=>!can(id)).length;if(n)say('流す所がない '+n+' 曲は飛ばします');
 },
 play(on=!S.want){if(!now(S.q))return;if(on)unlock();if(S.song&&!(on&&stale(S.song)))return run(on);S.used=true;if(on||!S.want)go(S.q.at,{on,at:S.pos});else{S.want=false;told()}},
 /** Shows the song of last time without a sound. */
 wake(){if(now(S.q)&&!S.song&&!loads.has(now(S.q)))go(S.q.at,{on:false,at:S.pos})},
 pause(){if(S.want)run(false)},
 next(){unlock();next(false)},back(){unlock();const first=spans()[0]?.[0]??0;if(S.pos>first+3||S.q.list.length<2)return seek(first);const k=ahead(S.q,-1,{can,own:true});if(k>=0)go(k,{on:S.want})},
 jump(k){unlock();go(+k,{on:true})},seek,bar(b){if(S.song){seek(S.song.sec(S.song.P.starts[Math.max(1,Math.min(S.song.P.bars,+b))]))}},
 shuffle(){S.q=shuffled(S.q,!S.q.shuffle);prepare();keep();told()},repeat(){S.q={...S.q,repeat:{off:'all',all:'one',one:'off'}[S.q.repeat]};prepare();keep();told()},
 soon(id){S.used=true;if(!now(S.q))S.q={...start([id],{can}),repeat:S.q.repeat,label:'選んだ曲'};else S.q=put(S.q,id);prepare();keep();told()},last(id){if(!now(S.q))return acts.soon(id);S.used=true;S.q=put(S.q,id,false);prepare();keep();told()},drop(k){S.q=drop(S.q,+k);prepare();keep();told()},
 quit(){order++;clearTimeout(gapTimer);S.want=false;moving=true;audio.pause();light.pause();light.set([]);moving=false;out=finished;S.song=null;S.note='';S.used=false;S.q={...empty(),repeat:S.q.repeat};S.pos=0;S.sleep=null;only2();keep();told()},
 only(k){const was=S.only;S.only=k;if(S.song&&!can(S.song.id)){const n=ahead(S.q,1,{can,own:true});if(n<0){const why=whyNot(S.song.id);S.only=was;return say(why)}go(n,{on:S.want})}else if(S.song){const l=spans();S.loop=null;S.place=spanAt(l,S.pos);const to=l[S.place.k]??l[0];if(to&&(S.pos<to[0]||!l[S.place.k]))seek(to[0])}prepare();keep();told()},
 times(n){S.times=+n;keep();told()},gap(n){S.gap=+n;keep();told()},art(k){S.art=k;keep();told()},
 sleep(k){S.sleep=k==='off'?null:k==='song'?'song':Date.now()+k*60000;S.sleepFor=k;told()},
 loop(l){const s=S.song;if(!s)return;S.turns=0;if(!l){S.loop=null;S.speed=1;S.ramp=false;pace();S.place=spanAt(spans(),S.pos)}else{const a=Math.max(1,Math.min(s.P.bars,l[0])),z=Math.max(1,Math.min(s.P.bars,l[1]));S.loop=[Math.min(a,z),Math.max(a,z)];const b=barNow();if(b<S.loop[0]||b>S.loop[1])seek(s.sec(s.P.starts[S.loop[0]]))}told()},
 speed(v){S.speed=+v;if(S.speed===1)S.ramp=false;pace();position();told()},ramp(){S.ramp=!S.ramp;if(S.ramp&&S.speed===1)S.speed=.7;pace();told()},
 keepRange(){const id=S.song.id;ranges={...ranges,[id]:cleanRanges([...rangesOf(id).filter(r=>r.join()!==S.loop.join()),S.loop])};kept.set('-ranges',ranges);told()},
 dropRange(l=S.loop){const id=S.song.id,left=rangesOf(id).filter(r=>r.join()!==l.join());ranges={...ranges,[id]:left};if(!left.length)delete ranges[id];kept.set('-ranges',ranges);if(S.only==='range'&&!left.length)S.only='all';told()},
 part(id){const p=S.song.P.parts.find(p=>p.id===id);own.of={...own.of,[S.song.id]:id};if(p)own.inst=p.inst;kept.set('-part',own);for(const l of loads.values())if(l.song)choosePart(l.song);S.place=spanAt(spans(),S.pos);light.of=null;fitLevel()},
 level(k){S.level=k;fitLevel()},
 spot(){const bar=barNow(),id=S.song.id;if(!S.spots.some(x=>x.piece===id&&x.bar===bar))S.spots=[...S.spots,{piece:id,bar,title:S.song.title}].slice(-100);kept.set('-spots',S.spots);told();say(bar+' 小節に印を付けました')},unspot(k){S.spots=S.spots.filter((_,i)=>i!==+k);kept.set('-spots',S.spots);told()}
};
export const inspect=()=>({S,audio,out,light,loads});
