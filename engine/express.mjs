// The interpreter: how a written piece is played. Four layers are kept apart —
// rules, ensemble, directions, one note by hand — and each note remembers what
// every layer did to it. Sources: Friberg 1991 (rules, their numbers), Wing et
// al. 2014 (players correct each other), Cambouropoulos (phrase boundaries).
import {instruments} from './library.mjs';
import {Q,barOf,dynamicsOf} from './notation.mjs';
import {random} from './dsp.mjs';
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
export const hash=s=>{let h=2166136261;for(const c of s)h=Math.imul(h^c.charCodeAt(0),16777619);return h>>>0};
// What can be asked for, in bounds, with what is used when nothing is said.
export const settings={
 phrase:{range:[0,3],value:1,name:'フレーズの山（強弱）'},rubato:{range:[0,3],value:.6,name:'フレーズのテンポの揺れ'},final:{range:[0,3],value:1,name:'フレーズの終わりの伸びと間'},
 tension:{range:[0,3],value:1,name:'和音と音の緊張'},contrast:{range:[-2,3],value:.8,name:'長い音と短い音の対比'},meter:{range:[0,3],value:1,name:'拍の強弱'},
 lead:{range:[-60,60],value:7,name:'主役の先行（ミリ秒）'},spread:{range:[0,80],value:14,name:'奏者どうしのずれ（標準偏差、ミリ秒）'},follow:{range:[.02,.9],value:.25,name:'ずれを直す速さ'},
 legato:{range:[0,3],value:1,name:'つなぎの重なり'},glide:{range:[0,3],value:0,name:'つなぎの音程の滑り'},gap:{range:[0,3],value:1,name:'つながない音の間'},
 swing:{range:[1,3.5],value:1,name:'スウィングの長短の比'},grid:{range:[8,16],value:8,name:'スウィングの単位（8 か 16）'},push:{range:[-80,80],value:0,name:'拍に対する前後（ミリ秒）'},
 tune:{range:[0,2],value:1,name:'旋律と和音の音程'},vibrato:{range:[0,2],value:1,name:'ビブラート'},vary:{range:[0,3],value:1,name:'強さの揺れ'},
 even:{range:[0,3],value:1,name:'前後の音と録音をそろえる強さ（0 は1音ごと）'},bright:{range:[-50,50],value:0,name:'音量を変えずに、弱く（−）強く（+）弾いた録音へ寄せる'},dots:{range:[0,2],value:0,name:'点の音の録音（0 前後から決める、1 伸ばす音を短く、2 短く弾いた録音）'}
};
const flexible=new Set(['弦','木管','金管','自作の音']);
const electronic=d=>d.family==='シンセ'||d.family==='ドラムセット・電子ドラム'&&!d.mics;
/** The value of a setting for a part at a place: the last direction that covers it. */
export function valueAt(piece,key,part,at){
 let v=settings[key].value;const def=instruments[piece.parts.find(p=>p.id===part)?.inst];
 // A bow or a breath changes the note cleanly unless a slide is asked for; on a fretted string the slide is the joining.
 if(key==='glide'&&def?.pluck)v=1;
 // A machine keeps time; a band is tighter than an orchestra.
 if(def){if(electronic(def)&&['spread','lead','rubato'].includes(key))v=key==='rubato'?v:0;else if(def.family==='エレキ・ギター'||def.mics||def.family==='鍵盤・オルガン'){if(key==='spread')v=6;if(key==='lead')v=3}}
 for(const d of piece.play??[])if(d[key]!==undefined&&at>=piece.starts[d.from]&&at<piece.starts[Math.min(d.to,piece.bars)+1]&&(!d.parts||d.parts.includes(part)))v=d[key];
 return v;
}
// ---- Phrases ------------------------------------------------------------------------
/** Where phrases begin: what was marked, or where rests, long notes and leaps say so.
 *  `sure` and `close`, 0 to 1, tell how plainly the music says that one begins and
 *  ends there. A line that never rests has to be cut somewhere to be read, but a
 *  guess must not be heard as a breath. */
export function phrasesOf(piece,part){
 const by=new Map();for(const n of part.notes)if((n.layer??1)===1){const o=by.get(n.at);if(!o||n.midi>o.midi)by.set(n.at,n)}
 const line=[...by.values()].sort((a,b)=>a.at-b.at);if(!line.length)return [];
 const marked=piece.phrases?.[part.id],cuts=new Map([[line[0].at,1]]),bar=at=>barOf(piece,at);
 if(marked)for(const at of marked)cuts.set(at,1);
 else{
   const s=line.map((n,i)=>{const p=line[i-1];if(!p)return 0;
     const ioi=n.at-p.at,before=i>1?p.at-line[i-2].at:ioi,after=i<line.length-1?line[i+1].at-n.at:ioi,rest=Math.max(0,n.at-p.at-p.dur),jump=Math.abs(n.midi-p.midi);
     return rest/Q*1.6+Math.max(0,ioi/Math.max(1,(before+after)/2)-1)*.9+(jump>7?(jump-7)*.06:0)+(piece.starts.includes(n.at)?.35:0)+(piece.sections.some(x=>piece.starts[x.from]===n.at)?1.5:0)-(p.slur?3:0)});
   let last=line[0].at;
   for(const [i,n] of line.entries()){const bars=(n.at-last)/(4*Q);if(!i||bars<.9)continue;
     // Rests end a phrase; otherwise it takes a strong sign, less of one as it grows long.
     const local=s[i]>=Math.max(...s.slice(Math.max(1,i-3),i+4));if(n.at-line[i-1].at-line[i-1].dur>=Q&&local||local&&s[i]>1.75-bars*.24||bars>=8&&bar(n.at)!==bar(line[i-1].at)){cuts.set(n.at,n.at-line[i-1].at-line[i-1].dur>=Q/2?1:clamp((s[i]-.35)/1.4,0,1));last=n.at}}
 }
 const at=[...cuts.keys()].sort((a,b)=>a-b);
 return at.map((from,i)=>{
   const own=line.filter(n=>n.at>=from&&n.at<(at[i+1]??Infinity));if(!own.length)return null;
   const end=own.at(-1).at+own.at(-1).dur,span=Math.max(1,end-from);
   // The turn: near the highest and longest note, pulled toward the later middle.
   const top=Math.max(...own.map(n=>n.midi)),peak=own.reduce((b,n)=>{const x=(n.at-from)/span,w=(n.midi-top)*.12+Math.min(2,n.dur/Q)*.15-Math.abs(x-.62)*1.3;return w>b.w?{w,x}:b},{w:-1e9,x:.6}).x;
   return {from,end,turn:clamp(peak,.25,.8),last:own.at(-1).at,notes:own.length,sure:cuts.get(from),close:cuts.get(at[i+1])??1};
 }).filter(Boolean);
}
// ---- Who leads --------------------------------------------------------------------------
export function leadersOf(piece){
 const blocks=[];for(let b=1;b<=piece.bars;){const s=piece.sections.find(s=>b>=s.from&&b<=s.to),to=Math.min(piece.bars,b+3,s?.to??piece.bars);blocks.push({from:b,to});b=to+1}
 const level=new Map(piece.parts.map(p=>[p.id,dynamicsOf(p)]));let before=null;
 return blocks.map(k=>{
   const told=(piece.leads??[]).findLast(l=>l.from<=k.from&&l.to>=k.from);if(told)return {...k,part:before=told.part,told:true};
   const a=piece.starts[k.from],z=piece.starts[k.to+1];let best=null;
   for(const p of piece.parts){
     const def=instruments[p.inst],own=p.notes.filter(n=>n.at>=a&&n.at<z);if(!own.length)continue;
     const times=new Set(own.map(n=>n.at)).size,pitch=own.reduce((s,n)=>s+n.midi,0)/own.length,kinds=new Set(own.map(n=>n.midi%12)).size,loud=own.reduce((s,n)=>s+level.get(p.id)(n.at),0)/own.length,filled=Math.min(1,own.reduce((s,n)=>s+n.dur,0)/(z-a));
     // A tune is high, moves, is heard, and is one note at a time. Drums and pads are not.
     const w=(def.strokes||['pad','riser','boom','braam','pulse','timp'].includes(def.synth??p.inst)?-6:0)+pitch/26+Math.min(kinds,6)*.35+loud*(3.4+({'金管':1.2,'弦':.8,'エレキ・ギター':.6}[def.family]??0))+filled+Math.min(2,times/(k.to-k.from+1)/3)-Math.max(0,own.length/times-1)*.8-(own.filter(n=>['trem','spic','pizz'].includes(n.art)).length/own.length)*1.6-(new Set(own.map(n=>n.dur)).size<2&&times>12?.8:0)+(def.solo?.7:0)+(p.id===before?.6:0);
     if(!best||w>best.w)best={w,part:p.id};
   }
   before=best?.part??before;return {...k,part:before};
 });
}
// ---- Harmony -----------------------------------------------------------------------------
const shapes=[[[0,4,7],1],[[0,3,7],1],[[0,4,7,10],1.04],[[0,3,7,10],1.02],[[0,4,7,11],1.01],[[0,3,6],.94],[[0,3,6,10],1],[[0,5,7],.9],[[0,4,8],.9]],charge=[0,6.5,2,4.5,4,2.5,6,1,5.5,3,3.5,5];
/** The chord under every beat, as a root and how far it stands from the key. */
export function harmonyOf(piece){
 const beats=[],tonic=b=>{const k=piece.keys.findLast(k=>k.bar<=b)??piece.key;return ((k.fifths+(k.minor?3:0))*7%12+12)%12};
 for(let b=1;b<=piece.bars;b++)for(let at=piece.starts[b];at<piece.starts[b+1];at+=Q)beats.push({at,bar:b,w:new Float64Array(12),low:999});
 const find=at=>{let lo=0,hi=beats.length-1;while(lo<hi){const m=(lo+hi+1)>>1;if(beats[m].at<=at)lo=m;else hi=m-1}return lo};
 for(const p of piece.parts){if(instruments[p.inst].strokes)continue;for(const n of p.notes)for(let i=find(n.at);i<beats.length&&beats[i].at<n.at+n.dur;i++){const lap=(Math.min(n.at+n.dur,beats[i].at+Q)-Math.max(n.at,beats[i].at))/Q;beats[i].w[n.midi%12]+=lap*(n.at<=beats[i].at?1.2:1);if(lap>.3&&n.midi<beats[i].low)beats[i].low=n.midi}}
 let old=null;
 for(const b of beats){
   const sum=b.w.reduce((x,y)=>x+y,0);if(sum<.4){Object.assign(b,old?{root:old.root,charge:old.charge}:{root:tonic(b.bar),charge:0});continue}
   let best={s:-1};for(let r=0;r<12;r++)for(const [tones,k] of shapes){let s=0;for(const t of tones)s+=Math.min(b.w[(r+t)%12],sum*.4);s=s/sum*k/(1+tones.length*.02)+(b.low%12===r?.16:0)+(old?.root===r?.05:0);if(s>best.s)best={s,r,tones}}
   b.root=best.r;b.sure=best.s;const c=t=>charge[((best.r+t-tonic(b.bar))%12+12)%12];b.charge=Math.max(0,2*((c(0)+c(best.tones[1])+c(best.tones[2]))/3-3));old=b;
 }
 return {beats,at:t=>beats[find(t)]};
}
// ---- Time -------------------------------------------------------------------------------------
const smooth=x=>{x=clamp(x,0,1);return x*x*(3-2*x)};
/** The performed clock. `base` is the written one; phrases, held notes and
 *  directions stretch it, and every part hears the same stretch. */
export function warp(piece,base){
 const step=Q/8,n=Math.ceil(piece.end/step)+1,slow=new Float64Array(n).fill(1),leads=leadersOf(piece),parts=new Map(piece.parts.map(p=>[p.id,p])),cache=new Map();
 const phrases=id=>cache.get(id)??cache.set(id,parts.has(id)?phrasesOf(piece,parts.get(id)):[]).get(id);
 const add=(from,to,f)=>{for(let i=Math.max(0,Math.floor(from/step));i<n&&i*step<to;i++)slow[i]+=f(i*step)};
 for(const l of leads){
   if(!l.part)continue;const a=piece.starts[l.from],z=piece.starts[l.to+1],def=instruments[parts.get(l.part)?.inst];
   // Music with a beat to dance to keeps it, unless it is told otherwise.
   const steady=piece.parts.some(p=>instruments[p.inst].family==='ドラムセット・電子ドラム'&&p.notes.some(n=>n.at>=a&&n.at<z)),told=key=>(piece.play??[]).some(d=>d[key]!==undefined&&d.from<=l.to&&d.to>=l.from);
   for(const p of phrases(l.part)){
     if(p.from>=z||p.end<=a||p.notes<3)continue;const r=steady&&!told('rubato')?0:valueAt(piece,'rubato',l.part,Math.max(p.from,a)),f=steady&&!told('final')?0:valueAt(piece,'final',l.part,p.last),span=p.end-p.from;
     // Quicker toward the turn and slower after it: a parabola each way.
     if(r)add(Math.max(p.from,a),Math.min(p.end,z),t=>{const x=(t-p.from)/span,u=x<p.turn?1-x/p.turn:(x-p.turn)/(1-p.turn);return r*(.055*u*u*(x<p.turn?p.sure:p.close)-.018)});
     // The last note is 40 ms longer (Friberg, GMA 1), spread over its length.
     if(f&&p.last>=a&&p.last<z){const sec=Math.max(.15,base(p.end)-base(p.last)),d=.04*f*p.close/sec;add(p.last,p.end,()=>d)}
   }
   if(def)void 0;
 }
 // The end of a piece slows as a runner stops: the square root of what is left.
 const final=valueAt(piece,'final',leads.at(-1)?.part,piece.end-1),lastNote=Math.max(0,...piece.parts.flatMap(p=>p.notes.map(n=>n.at))),ramp=piece.tempos.some(t=>t.ramp&&t.end>=piece.bars-1),drums=piece.parts.some(p=>instruments[p.inst].family==='ドラムセット・電子ドラム'&&p.notes.some(n=>n.at>piece.starts[Math.max(1,piece.bars-3)]));
 if(final&&!ramp&&!drums&&lastNote>8*Q){const from=lastNote-3*Q;add(from,lastNote+1,t=>final*.22*(1/Math.sqrt(1-.75*(t-from)/(3*Q))-1))}
 for(const f of piece.flows??[])if(!f.hold)for(let i=Math.floor(f.at/step);i<n&&i*step<f.end;i++)slow[i]/=f.from+(f.to-f.from)*smooth((i*step-f.at)/Math.max(1,f.end-f.at));
 const at=new Float64Array(n+1),holds=(piece.flows??[]).filter(f=>f.hold).sort((a,b)=>a.at-b.at);for(let i=0;i<n;i++)at[i+1]=at[i]+(base((i+1)*step)-base(i*step))*clamp(slow[i],.25,4);
 // A breath before the first note: a bow has to move before it is heard.
 return tick=>{const x=clamp(tick/step,0,n),i=Math.min(n-1,x|0);let t=.12+at[i]+(base(tick)-base(i*step))*clamp(slow[i],.25,4);for(const h of holds)if(h.at<tick)t+=h.hold;return t};
}
// ---- Players listening to each other --------------------------------------------------------------
/** How far each part is from the common pulse at each of its attacks, in ms.
 *  Everyone repairs a share of what separates them from the others, the leader
 *  a smaller one, so a lead or a lag lasts and then heals. */
export function ensemble(piece,sec,leaders){
 const players=piece.parts.filter(p=>p.notes.length),out=new Map(players.map(p=>[p.id,new Map()]));if(!players.length)return {offsets:out,sd:0};
 const times=[...new Set(players.flatMap(p=>p.notes.map(n=>n.at)))].sort((a,b)=>a-b),plays=new Map(times.map(t=>[t,[]]));
 for(const [k,p] of players.entries())for(const t of new Set(p.notes.map(n=>n.at)))plays.get(t).push(k);
 const x=new Float64Array(players.length),last=new Float64Array(players.length).fill(-9),noise=players.map(p=>random(hash(piece.title+'/'+p.id+'/time'))),gauss=r=>(r()+r()+r()+r()-2)*1.732,raw=[];let l=0;
 for(const t of times){
   const now=sec(t),bar=barOf(piece,t);while(l<leaders.length-1&&leaders[l].to<bar)l++;const chief=leaders[l]?.part,here=plays.get(t),heard=players.map((_,k)=>now-last[k]<2.5?k:-1).filter(k=>k>=0),mean=heard.length?heard.reduce((s,k)=>s+x[k],0)/heard.length:0,next=[];
   for(const k of here){const p=players[k],a=valueAt(piece,'follow',p.id,t)*(p.id===chief?.4:1),away=now-last[k];
     // After a silence everyone breathes together again.
     const from=away>1.2?x[k]*.25:x[k];next.push([k,from-a*(from-mean)-.04*from+gauss(noise[k])])}
   for(const [k,v] of next){x[k]=v;last[k]=now;raw.push([players[k].id,t,v])}
 }
 // The model is linear, so scaling the noise gives exactly the spread asked for.
 const pairs=new Map(),by=Map.groupBy(raw,r=>r[1]);let s=0,c=0;for(const g of by.values())for(let i=0;i<g.length;i++)for(let j=i+1;j<g.length;j++){s+=(g[i][2]-g[j][2])**2;c++}
 const unit=c>8?Math.sqrt(s/c):2.2;for(const [id,t,v] of raw)out.get(id).set(t,v/unit*valueAt(piece,'spread',id,t));void pairs;
 return {offsets:out,unit};
}
/** Swing at a place: the written off-beat moves later by the ratio asked for. */
function swung(piece,part,n,sec){
 const ratio=valueAt(piece,'swing',part.id,n.at);if(ratio<=1.01)return 0;const grid=valueAt(piece,'grid',part.id,n.at)>12?Q/4:Q/2,pos=(n.at-piece.starts[barOf(piece,n.at)])%(2*grid);
 if(Math.abs(pos-grid)>1)return 0;const a=sec(n.at-grid),z=sec(n.at+grid);return (z-a)*(ratio/(1+ratio)-.5)*1000;
}
// ---- The whole reading ------------------------------------------------------------------------------
const melodic=[0,-7,3,-4,4,2,10,1,-6,4,-4,9],pure=[0,5,4,16,-14,-2,-10,2,14,-16,18,-12];
let memo=null;
/** The performance of a piece, note by note. Kept while the same piece is asked
 *  about within one turn, since every part of it needs the whole. */
export function interpret(piece,clockOf){
 if(memo?.piece===piece)return memo.result;
 const sec=clockOf(piece),leaders=leadersOf(piece),harmony=harmonyOf(piece),group=ensemble(piece,sec,leaders),notes=new Map(),chief=b=>leaders.find(l=>b>=l.from&&b<=l.to)?.part;
 for(const part of piece.parts){
   const def=instruments[part.inst],level=dynamicsOf(part),phrases=phrasesOf(piece,part),rnd=random(hash(piece.title+'/'+part.id+'/touch')),gauss=()=>(rnd()+rnd()+rnd()-1.5)*.82,offsets=group.offsets.get(part.id)??new Map(),beat=electronic(def);
   const list=[...part.notes].sort((a,b)=>a.at-b.at||(a.layer??1)-(b.layer??1)||a.midi-b.midi),mean=list.reduce((s,n)=>s+n.midi,0)/Math.max(1,list.length),dbToLevel=1/(def.family==='金管'?25:def.family==='打楽器'?28:20),V=k=>n=>valueAt(piece,k,part.id,n.at),out=[];
   const get=Object.fromEntries(Object.keys(settings).map(k=>[k,V(k)]));let k=0;
   for(const [i,n] of list.entries()){
     while(k<phrases.length-1&&phrases[k+1].from<=n.at)k++;const p=phrases[k],lane=n.layer??1,prev=list.findLast((m,j)=>j<i&&(m.layer??1)===lane&&m.at<n.at),next=list.find((m,j)=>j>i&&(m.layer??1)===lane&&m.at>n.at);
     const t0=sec(n.at),t1=sec(n.at+n.dur),dur=t1-t0,why={},lead=chief(barOf(piece,n.at))===part.id,h=harmony.at(n.at),above=((n.midi-h.root)%12+12)%12,free=flexible.has(def.family)&&!def.strokes&&!def.keys;
     // -- loudness, in dB, each rule with its own name
     const shape=t=>{if(!p||p.notes<3||def.strokes)return 0;const x=(t-p.from)/Math.max(1,p.end-p.from);if(x<0||x>1.001)return 0;const u=x<p.turn?1-x/p.turn:(x-p.turn)/(1-p.turn);return get.phrase(n)*(1.6-4.4*u*u*(x<p.turn?p.sure:p.close))*(lead?1:.7)};
     const pos=(n.at-piece.starts[barOf(piece,n.at)])/Q,size=(piece.starts[barOf(piece,n.at)+1]-piece.starts[barOf(piece,n.at)])/Q;
     why.meter=get.meter(n)*(pos===0?1.1:Number.isInteger(pos)?size===4&&pos===2?.5:0:-.7);
     why.high=def.strokes?0:clamp((n.midi-mean)/12,-1.5,1.5)*1.2;
     why.tension=def.strokes?0:get.tension(n)*(Math.min(1.3,.2*charge[above])+Math.min(2.4,h.charge*.3)-.8);
     why.contrast=dur>.03&&dur<.6&&!def.strokes?-get.contrast(n)*(dur<.2?.825*(dur-.03)/.17:dur<.4?.825-.3*(dur-.2)/.2:.525*(.6-dur)/.2):0;
     why.touch=beat?0:gauss()*1.1*get.vary(n);why.mark=n.accent===2?4.2:n.accent?2.6:n.tenuto?.6:0;
     const slurred=n.slur||n.art==='leg'||prev?.slur;const fixed=why.meter*(slurred?.5:1)+why.high+why.tension+why.contrast+why.touch+why.mark,K=clamp(Math.ceil(dur/.05),2,240),curve=new Float32Array(K+1);
     for(let q=0;q<=K;q++){const r=q/K,s=n.swell===2?Math.sin(Math.PI*r)*4:n.swell===1?r*5:n.swell===-1?-r*5:0;
       // A held tone is alive: it settles after the attack and leans before the end.
       const breath=free&&dur>.7&&!n.swell&&!slurred?Math.sin(Math.PI*Math.min(1,r*1.15))*.9-.4:0;
       curve[q]=clamp(n.play?.vel!=null?n.play.vel/100+(s*dbToLevel):level(n.at+n.dur*r)+(fixed+shape(n.at+n.dur*r)+s+breath)*dbToLevel,.03,1.08)}
     why.phrase=shape(n.at);
     // -- time, in ms
     const lone=!beat;let gap=0;
     why.swing=swung(piece,part,n,sec);why.push=get.push(n);why.lead=lead&&!def.strokes?-get.lead(n):0;why.ensemble=offsets.get(n.at)??0;
     why.rule=lone&&prev&&next&&prev.midi<n.midi&&next.midi>n.midi&&dur<.5?-2*get.contrast(n):0;
     if(prev&&next&&lone&&!def.strokes){const jump=n.midi-prev.midi;if(Math.abs(jump)>4&&n.at-prev.at-prev.dur<10)why.rule+=clamp(Math.abs(jump),0,12)*.9*get.final(n)}
     why.hand=n.play?.push??0;
     // -- how the note ends
     const joined=next&&next.at-(n.at+n.dur)<10,tied=joined&&(n.slur||n.art==='leg'&&next.art==='leg');
     if(!tied){const close=p&&n.at===p.last&&joined;gap=Math.max(close?80*get.final(n)*p.close:0,(joined&&!n.tenuto&&n.art!=='leg'?clamp(dur*1000*.05,6,40):0)*get.gap(n))+(joined&&next.midi===n.midi?35:0)*get.gap(n);gap=Math.min(gap,dur*1000*.35)}
     // -- pitch, in cents: the melody's own steps, then the chord's
     const semitone=prev&&next&&n.midi-prev.midi!==1&&next.midi-n.midi===1,m=[1,3,8].includes(above)&&semitone?-melodic[above]:melodic[above],tune=free?get.tune(n):0;
     const cents=clamp(m*tune*.6,-12,12)+(def.family==='自作の音'?0:clamp((n.midi-60)/12*1,-2,4)*tune*.5),settled=dur>.4?clamp(pure[above],-16,16)*tune*.7:cents;
     out.push({n,part:part.id,at:t0+(why.swing+why.push+why.lead+why.ensemble+why.rule+why.hand)/1000,off:t1+(why.push+(tied?offsets.get(next.at)??why.ensemble:why.ensemble)*.8)/1000-gap/1000,written:[t0,t1],curve,gap,tied:!!tied,lead,cents,settled,why,
       legato:get.legato(n),glide:get.glide(n),vibrato:get.vibrato(n),alone:free,even:get.even(n),bright:get.bright(n)/100,dots:Math.round(get.dots(n)),varied:get.vary(n),phrase:k,edge:p?.from===n.at&&p.sure>.5});
   }
   notes.set(part.id,out);
 }
 const result={notes,sec,leaders,harmony};memo={piece,result};queueMicrotask(()=>{if(memo?.piece===piece)memo=null});return result;
}
