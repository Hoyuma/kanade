// Work on a whole piece: choose notes, change them together, voice chords,
// check the writing, compare two versions, write MIDI. No sound, no files.
import {artsOf,instruments} from './library.mjs';
import {Q,articulations,barOf,clock,diatonic,dynamicsOf,format,headText,keyAt,keyOf,levels,masterRange,mixRange,nameIn,nameOf,onTick,parse,settle,tick,writingOf} from './notation.mjs';
const fail=m=>{throw Error(m)};
const whole=(x,name,lo,hi)=>Number.isInteger(x)&&x>=lo&&x<=hi?x:fail(name+' は '+lo+'〜'+hi+' の整数です');
const number=(x,name,lo,hi)=>Number.isFinite(x)&&x>=lo&&x<=hi?x:fail(name+' は '+lo+'〜'+hi+' です');
export const partOf=(piece,id)=>piece.parts.find(p=>p.id===id)??fail('パート '+id+' がありません。あるパート　'+piece.parts.map(p=>p.id).join(' '));
export function choose(piece,{parts,from=1,to=piece.bars,low=0,high=127,art,voice}={}){
 whole(from,'from',1,piece.bars);whole(to,'to',from,piece.bars);
 if(parts!=null&&(!Array.isArray(parts)||!parts.length))fail('parts はパート名の配列です');
 const a=piece.starts[from],z=piece.starts[to+1];
 return (parts?parts.map(id=>partOf(piece,id)):piece.parts).map(part=>{
   let notes=part.notes.filter(n=>n.at>=a&&n.at<z&&(n.stroke||n.midi>=low&&n.midi<=high)&&(!art||n.art===art));
   if(voice){const by=Map.groupBy(notes,n=>n.at);notes=[...by.values()].map(g=>g.sort((x,y)=>x.midi-y.midi).at(voice==='top'?-1:0))}
   return {part,notes};
 });
}
const inRange=(part,midi)=>midi>=instruments[part.inst].range[0]&&midi<=instruments[part.inst].range[1];
const moved=(piece,n,{semitones=0,steps=0})=>{const m=n.midi+semitones;return n.stroke?m*0+n.midi:steps?diatonic(m,steps,keyAt(piece,barOf(piece,n.at))):m};
const playRange={vel:[1,100],push:[-120,120],atk:[0,100],glide:[0,100],vib:[0,100]};
export const operations={
 transpose:'高さを移す。semitones（半音）か steps（調の中の段）。fold:true で音域外をオクターブ折り返す',
 copy:'別のパートへ重ねる。part、semitones／steps、bar（移す先の最初の小節）、art',
 move:'別のパートへ移す。引数は copy と同じ',
 art:'奏法を変える。art',
 marks:'記号を付け外しする。add／remove に accent marcato short tenuto slur（次の音とスラーで結ぶ） swell crescendo diminuendo',
 dynamics:'強弱の曲線を描き直す。points に [[小節,"p"],[小節,"ff"]]。小節は 5.5 のような途中も可。間は直線でつなぐ',
 louder:'強弱を全体に上げ下げする。by は -50〜50',
 play:'選んだ音の演奏だけを変える。vel（強さ1〜100）push（ミリ秒）atk glide vib（0〜100）。null で元に戻す',
 invert:'上下を反転する。axis（音名の MIDI 番号。省略時は最初の音）。調の中の段で反転',
 reverse:'時間を逆にする',
 stretch:'長さを倍・半分にする。factor は 2 か 0.5。後ろの小節にかかる分も書く',
 thin:'音を間引く。every（n個に1つ残す）',
 arpeggiate:'和音を分散和音にする。value（音価の拍数。0.25 は16分）、pattern（up down updown）',
 clear:'消す'
};
export function transform(source,{op,select={},...x}){
 if(!Object.hasOwn(operations,op))fail('op は '+Object.keys(operations).join(' ')+' のどれかです');
 const piece=structuredClone(source),chosen=choose(piece,select),count=chosen.reduce((n,c)=>n+c.notes.length,0),[from,to]=[select.from??1,select.to??piece.bars];
 if(!count&&!['dynamics','louder'].includes(op))fail('その範囲に音がありません');
 // A curve over "every part" means every part that plays there.
 const drawn=select.parts?chosen:chosen.filter(({part})=>part.notes.some(n=>n.at<piece.starts[to+1]&&n.at+n.dur>piece.starts[from]));
 const outside=[];
 const place=(part,n,midi)=>{
   if(!inRange(part,midi)&&x.fold)while(!inRange(part,midi)&&midi>0&&midi<140)midi+=midi<instruments[part.inst].range[0]?12:-12;
   if(!inRange(part,midi))outside.push(part.id+' 第'+barOf(piece,n.at)+'小節 '+nameOf(midi));return midi;
 };
 const replace=(part,old,fresh)=>{const gone=new Set(old);part.notes=[...part.notes.filter(n=>!gone.has(n)),...fresh]};
 if(op==='transpose'){
   if(!x.semitones&&!x.steps)fail('semitones か steps を指定してください');number(x.semitones??0,'semitones',-60,60);whole(x.steps??0,'steps',-35,35);
   for(const {part,notes} of chosen){if(instruments[part.inst].strokes)fail('打楽器群は移調できません');for(const n of notes)n.midi=place(part,n,moved(piece,n,x))}
 }else if(op==='copy'||op==='move'){
   const target=partOf(piece,x.part),shift=x.bar?piece.starts[whole(x.bar,'bar',1,piece.bars)]-piece.starts[from]:0,def=instruments[target.inst];
   if(x.art&&!articulations[x.art])fail('奏法を確認してください');
   for(const {part,notes} of chosen){
     if(!!def.strokes!==!!instruments[part.inst].strokes)fail('打楽器群と音程のある楽器の間では写せません');
     const made=notes.map(n=>{const m={...n,at:n.at+shift,midi:place(target,n,moved(piece,n,x)),art:x.art??n.art};delete m.play;return m});
     if(op==='move')replace(part,notes,[]);
     if(!target.notes.length&&!target.dynamics.length)target.dynamics=part.dynamics.filter(d=>d.at>=piece.starts[from]&&d.at<piece.starts[to+1]).map(d=>({...d,at:d.at+shift}));
     target.notes.push(...made);
   }
   if(target.dynamics[0]?.ramp)target.dynamics.shift();
 }else if(op==='art'){if(!articulations[x.art])fail('奏法は '+Object.keys(articulations).join(' ')+' です');for(const {notes} of chosen)for(const n of notes)n.art=x.art}
 else if(op==='marks'){
   const map={accent:['accent',1],marcato:['accent',2],short:['short',true],tenuto:['tenuto',true],slur:['slur',true],swell:['swell',2],crescendo:['swell',1],diminuendo:['swell',-1]};
   for(const k of [...x.add??[],...x.remove??[]])if(!map[k])fail('記号は '+Object.keys(map).join(' ')+' です');
   for(const {notes} of chosen)for(const n of notes){for(const k of x.remove??[])delete n[map[k][0]];for(const k of x.add??[])n[map[k][0]]=map[k][1]}
 }else if(op==='dynamics'){
   if(!Array.isArray(x.points)||!x.points.length)fail('points を指定してください');
   const pts=x.points.map(([b,v])=>{number(b,'小節',from,to+1);const i=Math.min(piece.bars,Math.floor(b)),l=typeof v==='number'?number(v,'強弱',0,100)/100:levels[v]??fail('強弱は '+Object.keys(levels).join(' ')+' か 0〜100 です');return {at:Math.round((piece.starts[i]+(b-i)*(piece.starts[i+1]-piece.starts[i]))/(Q/8))*Q/8,level:l}}).sort((a,b)=>a.at-b.at);
   const a=piece.starts[from],z=piece.starts[to+1];
   for(const {part} of drawn){
     const after=dynamicsOf(part)(z),rest=part.dynamics.filter(d=>d.at<a||d.at>=z),run=part.dynamics.findLast(d=>d.at<z);
     if(part.notes.some(n=>n.at>=z)&&!rest.some(d=>d.at===z&&!d.ramp)){rest.push({at:z,level:Math.round(after*100)/100});if(run?.ramp)rest.push({at:z,ramp:true})}
     if(pts[0].at>a&&!rest.some(d=>d.at<a))rest.push({at:a,level:pts[0].level});
     const made=pts.filter(p=>p.at<z).flatMap((p,i,all)=>i<all.length-1?[p,{at:p.at,ramp:true}]:[p]);
     part.dynamics=[...rest,...made].sort((p,q)=>p.at-q.at||(p.ramp?1:0)-(q.ramp?1:0));
   }
 }else if(op==='louder'){
   number(x.by,'by',-50,50);const a=piece.starts[from],z=piece.starts[to+1];
   for(const {part} of drawn){const level=dynamicsOf(part),shift=v=>Math.round(Math.min(1,Math.max(.02,v+x.by/100))*100)/100,start=level(a),end=level(z),later=part.notes.some(n=>n.at>=z);
     const has=t=>part.dynamics.some(d=>d.at===t&&!d.ramp),run=t=>part.dynamics.findLast(d=>d.at<t)?.ramp;
     const add=[];if(!has(a)){add.push({at:a,level:start});if(run(a))add.push({at:a,ramp:true})}if(later&&!has(z)){add.push({at:z,level:end});if(run(z))add.push({at:z,ramp:true})}
     part.dynamics=[...part.dynamics,...add].sort((p,q)=>p.at-q.at||(p.ramp?1:0)-(q.ramp?1:0)).map(d=>d.ramp||d.at<a||d.at>=z?d:{...d,level:shift(d.level)})}
 }else if(op==='play'){
   const keys=Object.keys(playRange).filter(k=>x[k]!==undefined);if(!keys.length)fail('vel push atk glide vib のどれかを指定してください');
   for(const k of keys)if(x[k]!==null)number(x[k],k,...playRange[k]);
   for(const {notes} of chosen)for(const n of notes){n.play={...n.play};for(const k of keys)if(x[k]===null)delete n.play[k];else n.play[k]=x[k];if(!Object.keys(n.play).length)delete n.play}
 }else if(op==='invert'){
   for(const {part,notes} of chosen){if(instruments[part.inst].strokes)fail('打楽器群は反転できません');const axis=x.axis??notes[0]?.midi;for(const n of notes){const k=keyAt(piece,barOf(piece,n.at));let s=0;const dir=Math.sign(n.midi-axis);while(dir&&dir*(n.midi-diatonic(axis,s,k))>0&&Math.abs(s)<60)s+=dir;n.midi=place(part,n,diatonic(axis,-s,k))}}
 }else if(op==='reverse'){const a=piece.starts[from],z=piece.starts[to+1];for(const {notes} of chosen)for(const n of notes)n.at=Math.max(a,a+z-n.at-n.dur)}
 else if(op==='stretch'){if(![2,.5].includes(x.factor))fail('factor は 2 か 0.5 です');const a=piece.starts[from];for(const {part,notes} of chosen){if(x.factor===2){const z=a+(piece.starts[to+1]-a)*2,own=new Set(notes);part.notes=part.notes.filter(n=>own.has(n)||n.at<piece.starts[to+1]||n.at>=z)}for(const n of notes){n.at=a+(n.at-a)*x.factor;n.dur*=x.factor;if(!onTick(n.at)||!onTick(n.dur))fail('これ以上短くできません')}}}
 else if(op==='thin'){whole(x.every,'every',2,16);for(const {part,notes} of chosen){const times=[...new Set(notes.map(n=>n.at))];replace(part,notes,notes.filter(n=>times.indexOf(n.at)%x.every===0))}}
 else if(op==='arpeggiate'){
   const v=tick(number(x.value??.5,'value',1/256,4)*Q);
   for(const {part,notes} of chosen){const made=[];for(const g of Map.groupBy(notes,n=>n.at).values()){const up=g.sort((a,b)=>a.midi-b.midi),order=x.pattern==='down'?up.toReversed():x.pattern==='updown'&&up.length>2?[...up,...up.slice(1,-1).reverse()]:up;for(let k=0;k*v<up[0].dur;k++)made.push({...order[k%order.length],at:up[0].at+k*v,dur:Math.min(v,up[0].dur-k*v)})}replace(part,notes,made)}
 }else if(op==='clear')for(const {part,notes} of chosen)replace(part,notes,[]);
 if(outside.length)fail('音域を外れます（fold:true でオクターブを折り返せます）\n'+outside.slice(0,12).join('\n'));
 return {piece:settle(piece),changed:count};
}

// ---- Chords ---------------------------------------------------------------------
const quality={'':[0,4,7],m:[0,3,7],'7':[0,4,7,10],maj7:[0,4,7,11],m7:[0,3,7,10],dim:[0,3,6],dim7:[0,3,6,9],m7b5:[0,3,6,10],aug:[0,4,8],sus4:[0,5,7],sus2:[0,2,7],'7sus4':[0,5,7,10],'6':[0,4,7,9],m6:[0,3,7,9],add9:[0,4,7,14],madd9:[0,3,7,14],'9':[0,4,10,14],m9:[0,3,10,14],maj9:[0,4,11,14],mmaj7:[0,3,7,11],'5':[0,7],'7b9':[0,4,10,13]};
const root=t=>({C:0,D:2,E:4,F:5,G:7,A:9,B:11}[t[0]]+(t[1]==='#'?1:t[1]==='b'?-1:0)+12)%12;
export function chord(text){
 const m=/^([A-G][#b]?)([a-zA-Z0-9]*)(?:\/([A-G][#b]?))?$/.exec(text),q=m&&(quality[m[2]]??quality[m[2].replace(/^min|^mi$/,'m').replace(/^M7$/,'maj7')]);
 if(!q)fail('和音 '+text+' を読めません。使える種類　'+Object.keys(quality).filter(Boolean).join(' '));
 return {text,tones:q.map(x=>(root(m[1])+x)%12),bass:root(m[3]??m[1]),root:root(m[1])};
}
// Smooth voices: small steps, every important tone, no crossing, no parallel
// fifths or octaves with the bass, wide below and close above.
export function voice(piece,{chords,parts,from=1}){
 if(typeof chords!=='string'||!Array.isArray(parts)||parts.length<2||parts.length>6)fail('chords と、低い方から2〜6個の parts を指定してください');
 const bars=chords.split('|').map(b=>b.trim().split(/\s+/).filter(Boolean).map(chord));if(!bars.length||bars.some(b=>!b.length)||bars.length>64)fail('1〜64小節の和音を | で区切ってください');
 const lanes=parts.map((id,i)=>{const p=partOf(piece,id),[lo,hi]=instruments[p.inst].range;if(instruments[p.inst].strokes)fail(id+' は音程がありません');const target=[43,52,57,62,67,72][i+(parts.length<4&&i?1:0)],c=Math.min(hi-5,Math.max(lo+5,i?target:40));return {id,lo:Math.max(lo,c-(i?9:12)),hi:Math.min(hi,c+(i?10:9)),centre:c}});
 let prev=null;const rows=[];
 for(const ch of bars.flat()){
   const cand=lanes.map((l,i)=>{const out=[];for(let m=l.lo;m<=l.hi;m++)if(i?ch.tones.includes(m%12):m%12===ch.bass)out.push(m);return out});
   let beams=[{v:[],cost:0}];
   for(const [i,list] of cand.entries()){
     const next=[];
     for(const b of beams)for(const m of list){
       const below=b.v.at(-1);if(below!=null&&m<=below)continue;const gap=below==null?0:m-below;
       let cost=b.cost+Math.abs(m-lanes[i].centre)*.12+(prev?Math.abs(m-prev[i])*(i?1:.35):0)+(i>1&&gap>12?(gap-12)*2:0)+(below!=null&&below<50&&gap<5?6:0);
       if(prev)for(const [j,o] of b.v.entries()){const now=(m-o)%12,was=(prev[i]-prev[j]+120)%12;if((now===7||now===0)&&was===now&&m!==prev[i])cost+=7}
       next.push({v:[...b.v,m],cost});
     }
     beams=next.sort((a,b)=>a.cost-b.cost).slice(0,300);if(!beams.length)fail(ch.text+' を '+lanes[i].id+' の音域に置けません');
   }
   const need=ch.tones.filter((t,k)=>!(k===2&&ch.tones.length>3));
   const best=beams.map(b=>({v:b.v,cost:b.cost+need.filter(t=>!b.v.some(m=>m%12===t)).length*9+(b.v.filter(m=>m%12===ch.tones[1]).length>1?3:0)})).sort((a,b)=>a.cost-b.cost)[0];
   rows.push(prev=best.v);
 }
 const fifths=keyAt(piece,from).fifths;let k=0;const text=lanes.map(()=>[]);
 for(const [i,b] of bars.entries()){const size=(piece.meters.findLast(m=>m.bar<=from+i)??piece.meters[0]).ticks,dur=size/b.length,value={[4*Q]:'1',[3*Q]:'2.',[2*Q]:'2',[Q]:'4',[1.5*Q]:'4.',[1.5*Q*2]:'2.'}[dur]??fail('第'+(from+i)+'小節の和音の数を、割り切れる数にしてください');const cells=lanes.map(()=>[]);for(const c of b){void c;rows[k++].forEach((m,j)=>cells[j].push(nameIn(fifths,m)+':'+value))}cells.forEach((c,j)=>text[j].push(c.join(' ')))}
 return lanes.map((l,j)=>'@'+l.id+' '+from+' '+text[j].join(' | ')).join('\n');
}

// ---- Reading the score for likely mistakes -----------------------------------------
const spans=a=>{const s=[...new Set(a)].sort((x,y)=>x-y),out=[];for(const b of s){const l=out.at(-1);if(l&&l[1]===b-1)l[1]=b;else out.push([b,b])}return out.map(([x,y])=>x===y?''+x:x+'-'+y).join(',')};
export function check(piece,{from=1,to=piece.bars}={}){
 const sec=clock(piece),remarks=[],within=b=>b>=from&&b<=to;
 const long=piece.parts.filter(p=>!instruments[p.inst].strokes&&!['timp','boom','riser','braam'].includes(p.inst)).flatMap(p=>p.notes.filter(n=>n.dur>=Q).map(n=>({p,n}))).sort((a,b)=>a.n.at-b.n.at),clash=new Map();
 let active=[];
 for(const x of long){
   active=active.filter(y=>y.n.at+y.n.dur>x.n.at);
   for(const y of active){const lap=Math.min(x.n.at+x.n.dur,y.n.at+y.n.dur)-x.n.at,d=Math.abs(x.n.midi-y.n.midi);if(lap>=Q&&(d===1||d===13)){const b=barOf(piece,x.n.at);if(within(b)){const k=b+':'+nameOf(Math.min(x.n.midi,y.n.midi)%12+60).slice(0,-1);(clash.get(k)??clash.set(k,{bar:b,who:new Set()}).get(k)).who.add(x.p.id+' '+nameOf(x.n.midi)).add(y.p.id+' '+nameOf(y.n.midi))}}}
   active.push(x);
 }
 for(const c of clash.values())remarks.push({kind:'半音のぶつかり',bars:''+c.bar,notes:[...c.who].slice(0,5).join('、'),hint:'意図した響きでなければ直す'});
 for(const p of piece.parts){
   const def=instruments[p.inst];
   if(['木管','金管'].includes(def.family)){const limit=def.family==='金管'?14:18,at=[];let start=null,end=null;for(const n of [...p.notes].sort((a,b)=>a.at-b.at)){const a=sec(n.at),b=sec(n.at+n.dur);if(start==null||a-end>.12)start=a;end=Math.max(end??0,b);if(b-start>limit){at.push(barOf(piece,n.at));start=b}}const list=at.filter(within);if(list.length)remarks.push({kind:'息継ぎ',part:p.id,bars:spans(list),hint:limit+'秒を超えて吹き続けています'})}
   const fast=p.notes.filter((n,i)=>def.family!=='打楽器'&&!def.synth&&!def.patch&&!def.strokes&&sec(n.at+n.dur)-sec(n.at)<.055&&within(barOf(piece,n.at))).map(n=>barOf(piece,n.at));if(fast.length)remarks.push({kind:'速すぎる',part:p.id,bars:spans(fast),hint:'1音が0.055秒より短く、粒が聞こえません'});
   const missing=[...new Set(p.notes.filter(n=>within(barOf(piece,n.at))&&!def.synth&&!def.strokes&&!artsOf(def).includes(n.art)&&n.art!=='leg').map(n=>n.art))];if(missing.length)remarks.push({kind:'奏法',part:p.id,hint:def.name+'に '+missing.join('・')+' の録音はなく、ふつうの音で鳴ります。使えるもの　'+artsOf(def).join(' ')});
 }
 const silent=[];for(let b=from;b<=to;b++)if(!piece.parts.some(p=>p.notes.some(n=>n.at<piece.starts[b+1]&&n.at+n.dur>piece.starts[b])))silent.push(b);
 if(silent.length)remarks.push({kind:'無音',bars:spans(silent),hint:'どのパートも鳴りません'});
 return remarks;
}
// ---- Two writers at once --------------------------------------------------------------
const fields=['title','by','key','keys','meters','tempos','sections','motifs','master','bars','sound','play','leads','phrases','flows','buses'],text=x=>JSON.stringify(x??null);
/** Join two edits of the same piece. Parts are the grain: if both sides changed one part, it is named. */
export function merge(base,mine,theirs,picks={}){
 // picks names a side for what both have changed: {vln1:'mine',key:'theirs'}.
 const out=structuredClone(theirs),conflicts=[],changed=(a,b)=>text(a)!==text(b),list=p=>new Map(p.parts.map(x=>[x.id,x])),[b,m,t]=[base,mine,theirs].map(list);
 for(const f of fields)if(changed(base[f],mine[f])){if(changed(base[f],theirs[f])&&changed(mine[f],theirs[f])){if(f==='bars')out.bars=Math.max(mine.bars,theirs.bars);else if(!picks[f])conflicts.push(f);else if(picks[f]==='mine'){if(mine[f]===undefined)delete out[f];else out[f]=structuredClone(mine[f])}}else if(mine[f]===undefined)delete out[f];else out[f]=structuredClone(mine[f])}
 for(const id of new Set([...b.keys(),...m.keys(),...t.keys()])){
   const [x,y,z]=[b,m,t].map(k=>k.get(id));if(!changed(x,y)||!changed(y,z))continue;
   if(changed(x,z)){if(!picks[id]){conflicts.push(id);continue}if(picks[id]==='theirs')continue}
   out.parts=out.parts.filter(p=>p.id!==id);if(y)out.parts.push(structuredClone(y));
 }
 for(const id of new Set([base,mine,theirs].flatMap(p=>Object.keys(p.mix)))){const [x,y,z]=[base,mine,theirs].map(p=>p.mix[id]);if(!changed(x,y)||!changed(y,z))continue;if(changed(x,z)&&!picks[id]){if(!conflicts.includes(id))conflicts.push(id)}else if(changed(x,z)&&picks[id]==='theirs')continue;else if(y)out.mix[id]=structuredClone(y);else delete out.mix[id]}
 const moved=a=>changed(base.meters,a.meters),touched=a=>changed(base.parts,a.parts);
 if((moved(mine)&&touched(theirs)||moved(theirs)&&touched(mine))&&!conflicts.includes('meters')){if(picks.meters)return {piece:settle(structuredClone(picks.meters==='mine'?mine:theirs)),conflicts:[]};conflicts.push('meters')}
 const order=[...m.keys(),...t.keys()];out.parts.sort((p,q)=>order.indexOf(p.id)-order.indexOf(q.id));
 return {piece:conflicts.length?null:settle(out),conflicts};
}
/** A piece that arrives from outside, checked field by field and rebuilt. */
export function accept(raw){
 const bad=m=>{throw Error('曲の内容を確認してください　'+m)},int=(x,lo,hi,m)=>Number.isInteger(x)&&x>=lo&&x<=hi?x:bad(m),place=(x,lo,hi,m)=>onTick(x)&&x>=lo&&x<=hi?x:bad(m),num=(x,lo,hi,m)=>Number.isFinite(x)&&x>=lo&&x<=hi?x:bad(m),str=(x,n,m)=>typeof x==='string'&&x.length<=n&&!/[\r\n]/.test(x)?x:bad(m),arr=(x,n,m)=>Array.isArray(x)&&x.length<=n?x:bad(m);
 if(!raw||typeof raw!=='object')bad('形式');
 const meter=x=>{const m=/^([1-9]\d?)\/(1|2|4|8|16)$/.exec(x?.meter)??bad('拍子');return {bar:int(x.bar,1,2000,'拍子の小節'),meter:m[0],ticks:4*Q*m[1]/m[2]}};
 const strip=(o,range,m)=>{const r={};for(const [k,v] of Object.entries(o??{})){if(!Object.hasOwn(range,k))bad(m+' '+k);r[k]=num(v,...range[k],m+' '+k)}return r};
 const piece={title:str(raw.title,120,'曲名')||'無題',...(raw.by?{by:str(raw.by,120,'作曲者')}:{}),key:keyOf(raw.key?.name),bars:int(raw.bars,1,2000,'小節数'),
   keys:arr(raw.keys,500,'調').map(k=>({bar:int(k.bar,1,2000,'調'),...keyOf(k.name)})),meters:arr(raw.meters,500,'拍子').map(meter),
   tempos:arr(raw.tempos,500,'テンポ').map(t=>({bar:int(t.bar,1,2000,'テンポ'),end:int(t.end,t.bar,2000,'テンポ'),from:num(t.from,10,400,'テンポ'),to:num(t.to,10,400,'テンポ'),ramp:!!t.ramp,...(t.text?{text:str(t.text,60,'テンポの言葉').trim()}:{})})),
   sections:arr(raw.sections,200,'区間').map(s=>({from:int(s.from,1,2000,'区間'),to:int(s.to,s.from,2000,'区間'),name:str(s.name,40,'区間名').replace(/\s+/g,'')||'区間',note:str(s.note??'',200,'区間')})),
   motifs:Object.fromEntries(Object.entries(raw.motifs??{}).slice(0,200).map(([k,v])=>[/^[\p{L}\w]{1,40}$/u.test(k)?k:bad('動機'),str(v,20000,'動機')])),parts:[],mix:{},master:strip(raw.master,masterRange,'master')};
 if(piece.meters.sort((a,b)=>a.bar-b.bar)[0]?.bar!==1)bad('最初の拍子');
 const seen=new Set();let total=0;
 for(const p of arr(raw.parts,64,'パート')){
   if(!/^\w{1,24}$/.test(p.id)||seen.has(p.id)||!Object.hasOwn(instruments,p.inst))bad('パート '+p.id);seen.add(p.id);
   const def=instruments[p.inst],last=2000*16*Q;total+=arr(p.notes,60000,'音の数').length;if(total>200000)bad('音の数');
   piece.parts.push({id:p.id,inst:p.inst,name:str(p.name,40,'パート名').replace(/\s+/g,'')||def.name,...writingOf(p),
     notes:p.notes.map(n=>{const o={at:place(n.at,0,last,'音の位置'),dur:place(n.dur,1,last,'音の長さ'),midi:int(n.midi,0,127,'音の高さ'),art:Object.hasOwn(articulations,n.art)?n.art:bad('奏法')};
       if(def.strokes){if(!Object.hasOwn(def.strokes,n.stroke))bad('打楽器');o.stroke=n.stroke}else if(n.midi<def.range[0]||n.midi>def.range[1])bad(p.id+' の音域');
       if(n.layer>1)o.layer=int(n.layer,2,4,'声部');for(const k of ['short','tenuto','slur'])if(n[k])o[k]=true;if(n.accent)o.accent=int(n.accent,1,2,'アクセント');if(n.swell)o.swell=[2,1,-1].includes(n.swell)?n.swell:bad('膨らみ');
       if(n.play){const r=strip(n.play,playRange,'演奏');if(Object.keys(r).length)o.play=r}return o}),
     dynamics:arr(p.dynamics,20000,'強弱').map(d=>d.ramp?{at:place(d.at,0,last,'強弱'),ramp:true}:{at:place(d.at,0,last,'強弱'),level:num(d.level,0,1,'強弱')}).sort((a,b)=>a.at-b.at||(a.ramp?1:0)-(b.ramp?1:0))});
   while(piece.parts.at(-1).dynamics[0]?.ramp)piece.parts.at(-1).dynamics.shift();
 }
 for(const [id,m] of Object.entries(raw.mix??{}))if(seen.has(id)){const r=strip(m,mixRange,'mix');if(Object.keys(r).length)piece.mix[id]=r}
 // Directions are checked by writing them out and reading them again.
 if(raw.sound===2)piece.sound=2;settle(piece);
 const has=['play','leads','phrases','flows','buses'].filter(k=>raw[k]&&Object.keys(raw[k]).length);
 if(has.length){const copy={...piece};for(const k of has){if(JSON.stringify(raw[k]).length>60000)bad(k);copy[k]=structuredClone(raw[k])}
   let lines;try{lines=headText(copy).split('\n').filter(l=>/^(play|lead|phrase|flow|bus) /.test(l)).join('\n')}catch{bad('演奏の指示')}const read=parse(lines,piece);for(const k of has)piece[k]=read[k]}
 settle(piece);format(piece,{head:false}); // Whatever is stored must also be readable as text.
 return piece;
}
export function outline(piece){
 return piece.parts.map(p=>({id:p.id,inst:p.inst,name:p.name,notes:p.notes.length,bars:spans(p.notes.map(n=>barOf(piece,n.at)))}));
}
export function compare(a,b){
 const out=[],pick=n=>JSON.stringify([n.at,n.dur,n.midi,n.stroke,n.art,n.accent,n.short,n.tenuto,n.slur,n.swell,n.play]);
 for(const id of new Set([...a.parts,...b.parts].map(p=>p.id))){
   const p=a.parts.find(p=>p.id===id),q=b.parts.find(p=>p.id===id);if(!p||!q){out.push({part:id,change:p?'なくなった':'加わった'});continue}
   const x=new Set(p.notes.map(pick)),y=new Set(q.notes.map(pick)),gone=p.notes.filter(n=>!y.has(pick(n))),fresh=q.notes.filter(n=>!x.has(pick(n))),row={part:id};
   if(gone.length||fresh.length)Object.assign(row,{bars:spans([...gone.map(n=>barOf(a,n.at)),...fresh.map(n=>barOf(b,n.at))]),removed:gone.length,added:fresh.length});
   const la=dynamicsOf(p),lb=dynamicsOf(q),dyn=[];for(let k=1;k<=Math.min(a.bars,b.bars);k++)if([0,.25,.5,.75].some(f=>Math.abs(la(a.starts[k]+f*4*Q)-lb(b.starts[k]+f*4*Q))>.02))dyn.push(k);if(dyn.length)row.dynamics=spans(dyn);
   if(JSON.stringify(a.mix[id]??{})!==JSON.stringify(b.mix[id]??{}))row.mix=[a.mix[id]??{},b.mix[id]??{}];
   if(JSON.stringify(writingOf(p))!==JSON.stringify(writingOf(q)))row.writing=writingOf(q);
   if(Object.keys(row).length>1)out.push(row);
 }
 const head={};for(const k of ['title','by','key','keys','meters','tempos','sections','master','bars','sound','play','leads','phrases','flows','buses'])if(JSON.stringify(a[k])!==JSON.stringify(b[k]))head[k]=true;
 return {parts:out,head:Object.keys(head)};
}

// ---- Standard MIDI file ------------------------------------------------------------
const program={vnsolo:40,vln1:48,vln2:48,vla:41,vc:42,cb:43,harp:46,piano:0,pic:72,fl:73,ob:68,cl:71,bn:70,ecl:71,acl:71,bcl:71,cbcl:71,ssax:64,asax:65,tsax:66,bsax:67,euph:58,hn:60,tp:56,tb:57,tu:58,timp:47,glock:9,bells:14,vib:11,choir:52,pad:89,pulse:38,boom:38,braam:62,riser:97,sbass:38,sub:39,b808:39,reese:39,wobble:87,growl:87,acid:38,saws:81,slead:80,pluck:81,chip:80,talk:85,stab:81,synbr:62,spad:89,bell:98,epiano:4,organ:16,clav:7,agtr:25,egc:27,egd:30,egl:29,ebass:33,eslap:36};
export const strokeKey={bd:36,bdroll:36,crash:49,swell:55,sus:51,gong:52,sd:38,tom:47,tomstick:48,anvil:56,tri:81,tree:84,kick:36,snare:38,clap:39,rim:37,cross:37,hat:42,open:46,ride:51,bellr:53,splash:55,low:43,mid:47,high:50,shaker:70,cow:56,tamb:54};
export function midi(piece){
 // Finer notes than a 64th are counted finer: a 1024th is 60 then, and 3.75 at 960.
 const ppq=piece.parts.some(p=>p.notes.some(n=>n.dur<Q/28))?15360:960,tick=t=>Math.round(t*ppq/Q),sec=clock(piece),tracks=[];
 const vlq=n=>{const o=[n&127];while(n>>=7)o.unshift(n&127|128);return o},text=(k,s)=>{const b=[...Buffer.from(s,'utf8')];return [255,k,...vlq(b.length),...b]};
 const track=ev=>{ev.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);let at=0;const o=[];for(const [t,,d] of ev){o.push(...vlq(t-at),...d);at=t}o.push(...vlq(Math.max(0,tick(piece.end)-at)),255,47,0);tracks.push(Buffer.concat([Buffer.from('MTrk'),(b=>{b.writeUInt32BE(o.length);return b})(Buffer.alloc(4)),Buffer.from(o)]))};
 const head=[[0,0,text(3,piece.title)]];
 for(const m of piece.meters){const [n,d]=m.meter.split('/').map(Number);head.push([tick(piece.starts[Math.min(m.bar,piece.bars+1)]),1,[255,88,4,n,Math.log2(d),24,8]])}
 let last=0;for(let t=0;t<piece.end;t+=Q/2){const us=Math.round((sec(t+Q/2)-sec(t))*2e6);if(us!==last)head.push([tick(t),2,[255,81,3,us>>16&255,us>>8&255,us&255]]);last=us}
 for(const s of piece.sections)head.push([tick(piece.starts[Math.min(s.from,piece.bars+1)]),0,text(6,s.name)]);
 track(head);let next=0;
 for(const p of piece.parts){
   const perc=!!instruments[p.inst].strokes,ch=perc?9:(next===9?++next:next,next++%16),ev=[[0,0,text(3,p.name)]],level=dynamicsOf(p);if(!perc)ev.push([0,1,[192|ch,program[p.inst]??0]]);
   let was=-1;for(let t=0;t<piece.end;t+=Q/4){const v=Math.round(level(t)*127);if(v!==was){ev.push([tick(t),1,[176|ch,1,v]],[tick(t),1,[176|ch,11,Math.min(127,40+Math.round(v*.69))]])}was=v}
   for(const n of p.notes){const key=n.stroke?strokeKey[n.stroke]??60:n.midi,vel=Math.max(1,Math.min(127,Math.round(((n.play?.vel??level(n.at)*100)/100+(n.accent??0)*.1)*127))),len=n.short||['spic','stac','pizz'].includes(n.art)?.5:n.art==='leg'?1.02:.95;ev.push([tick(n.at),3,[144|ch,key,vel]],[Math.max(tick(n.at)+1,tick(n.at+n.dur*len)),2,[128|ch,key,0]])}
   track(ev);
 }
 const h=Buffer.alloc(14);h.write('MThd');h.writeUInt32BE(6,4);h.writeUInt16BE(1,8);h.writeUInt16BE(tracks.length,10);h.writeUInt16BE(ppq,12);return Buffer.concat([h,...tracks]);
}
