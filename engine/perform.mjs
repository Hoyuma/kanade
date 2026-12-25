// The player. Turns written notes into takes: which recording, when it starts,
// how it joins the previous note, and how loud it is at every moment.
import {instruments} from './library.mjs';
import {mergePatch} from './patch.mjs';
import {clock,dynamicsOf,articulations} from './notation.mjs';
import {random} from './dsp.mjs';
import {voicesOf} from './play.mjs';
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x)),smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)};
const hash=s=>{let h=2166136261;for(const c of s)h=Math.imul(h^c.charCodeAt(0),16777619);return h>>>0};
export const family={'弦':{range:20,top:3,release:.2},'木管':{range:17,top:0,release:.09},'金管':{range:25,top:1.5,release:.13},'撥弦・鍵盤':{range:22,top:1,release:.2},'打楽器':{range:28,top:3,release:.5},'自作の音':{range:22,top:0,release:.3},'シンセ':{range:15,top:0,release:.2},'鍵盤・オルガン':{range:18,top:0,release:.2},'エレキ・ギター':{range:14,top:0,release:.1},'ドラムセット・電子ドラム':{range:20,top:2,release:.1},'送られた音':{range:18,top:0,release:.2}};
export const oneShot=new Set(['spic','stac','pizz']);
const seen=new WeakSet();
/** Each take gets the note it was played on. The measured pitch of two takes of
 *  one note differs by a hair; read as two notes, the soft and the loud take
 *  would trade places from one note to the next, whatever the loudness. */
export function named(takes){
 if(seen.has(takes))return takes;seen.add(takes);let group=[];
 const close=()=>{const mid=group[group.length>>1]?.root;for(const t of group)t.note=mid;group=[]};
 for(const t of takes.filter(t=>t.root!=null).sort((a,b)=>a.root-b.root)){if(group.length&&t.root-group[0].root>.55)close();group.push(t)}
 close();for(const t of takes)t.note??=t.root;return takes;
}
export function takesOf(group,light){
 named(group.takes);
 if(!light)return group.takes;
 // The practice kit: every layer, roots at least a minor third apart. Small
 // enough to load at once, with the loudness of the note still in its tone.
 if(light==='fine'){
   const list=[];let last=-99,kept=-99;
   for(const t of [...group.takes].sort((a,b)=>(a.note??0)-(b.note??0)||a.layer-b.layer||a.take-b.take)){
     const root=t.note??0;if(root!==last){if(root-kept>=2.5)kept=root;last=root}
     if(root!==kept||list.filter(x=>x.note===t.note&&x.layer===t.layer).length>=(t.loop?1:2))continue;
     list.push(t);
   }
   return list;
 }
 // The phone kit: one layer, one take, roots about a fourth apart.
 const layer=Math.floor((group.layers-1)*.6),list=[];let last=-99;
 for(const t of [...group.takes].sort((a,b)=>(a.note??0)-(b.note??0)||Math.abs(a.layer-layer)-Math.abs(b.layer-layer)||a.take-b.take)){
   if(t.root==null){if(!list.length)list.push(t);continue}
   if(t.root-last<4.5)continue;
   list.push(t);last=t.root;
 }
 return list;
}
export function perform(piece,part,index,{light=false}={}){
 if(piece.sound===2)return voicesOf(piece,part,index,{light});
 const def=instruments[part.inst],fam=family[def.family],sec=clock(piece),level=dynamicsOf(part),rnd=random(hash(part.id+piece.title)),gauss=()=>(rnd()+rnd()+rnd()-1.5)*.82;
 const mix=piece.mix[part.id]??{},voices=[],counts=new Map();
 const notes=[...part.notes].sort((a,b)=>a.at-b.at||(a.layer??1)-(b.layer??1)||a.midi-b.midi),mean=notes.reduce((n,x)=>n+x.midi,0)/Math.max(1,notes.length);
 const ends=new Map();let group0=null; // n.play holds what was set by hand for one note
 for(const [i,n] of notes.entries()){
   const chordTop=notes[i-1]?.at===n.at&&(notes[i-1].layer??1)===(n.layer??1),t=sec(n.at),off=sec(n.at+n.dur),dur=off-t;
   const downbeat=piece.starts.includes(n.at);
   const bias=clamp((n.midi-mean)/12,-1.5,1.5)*.03+(downbeat?.02:0)+gauss()*.025+(n.accent===2?.18:n.accent?.11:0);
   // Dynamics follow the curve through the whole note, not just its attack.
   const K=clamp(Math.ceil(dur/.08),2,160),curve=new Float32Array(K+1);
   for(let k=0;k<=K;k++){
     const r=k/K,s=n.swell===2?Math.sin(Math.PI*r)*.2:n.swell===1?r*.24:n.swell===-1?-r*.24:0;
     curve[k]=clamp((n.play?.vel!=null?(n.play.vel+((n.play.to??n.play.vel)-n.play.vel)*r)/100:level(n.at+n.dur*r)+bias)+s,.03,1.05);
   }
   const loud=curve[0];
   if(!chordTop)group0={shift:0,late:gauss()};
   let art=n.art;
   if(n.short&&!oneShot.has(art))art=def.arts?.stac?'stac':def.arts?.spic?'spic':art;
   const human=(def.hit||oneShot.has(art)?.005:.009)*(mix.human??1);
   const when=Math.max(0,t+group0.late*human+gauss()*human*.5+(n.play?.push??0)/1000);
   const own=def.strokes?.[n.stroke],patch=def.patch?mergePatch(def.patch,def.styles?.[art]??def.styles?.sus):own?.patch;
   if(patch){
     // Electronic timing is tight; a strummed chord opens from its lowest string.
     const lane=n.layer??1,before=ends.get(lane),tied=art==='leg'&&!chordTop&&before&&Math.abs(before.off-t)<.03,chord=notes.filter(m=>m.at===n.at&&(m.layer??1)===lane),strum=(piece.exact?0:def.strum??0)*(chord.length>1?chord.findIndex(m=>m===n):0);
     const short=n.short&&!def.styles?.stac?dur*.45:dur;
     voices.push({synth:'patch',patch,key:part.inst+'.'+(n.stroke??art),when:t+group0.late*.0025*(mix.human??1)+strum+(n.play?.push??0)/1000,dur:Math.max(.03,short),midi:n.midi,curve,from:tied?before.midi:null,beat:sec(n.at+10080)-t,release:.1,gain:fam.top+(def.gain??0),range:fam.range,seed:hash(n.id),id:n.id});
     if(!chordTop)ends.set(lane,{off,midi:n.midi});continue;
   }
   if(def.synth){voices.push({synth:def.synth,when,dur,midi:n.midi,curve,release:def.synth==='choir'||def.synth==='pad'?.7:.3,gain:fam.top+def.gain,range:fam.range,seed:hash(n.id),id:n.id});continue}
   let g=index.groups[def.strokes?typeof own==='string'?own:part.inst+'/'+n.stroke:def.arts[art==='leg'?'sus':art]??def.arts.sus];
   if(!def.strokes&&!def.arts[art==='leg'?'sus':art]&&art!=='leg'&&n.id&&!oneShot.has(art))art='sus';
   if(!g)throw Error(def.name+' の音がありません。音源の準備を確かめてください');
   const looped=g.takes.some(x=>x.loop),short=!looped,takes=takesOf(g,light),ring=def.hit||def.ring||short;
   const lane=n.layer??1,before=ends.get(lane),joined=!chordTop&&art==='leg'&&looped&&before&&Math.abs(before.off-t)<.03&&before.midi!==n.midi;
   const want=n.midi-(def.shift??0),players=light?1:Math.max(1,Math.round(mix.players??def.players));
   for(let p=0;p<players;p++){
     const roots=[...new Set(takes.map(x=>x.note))].sort((a,b)=>Math.abs(a-want)-Math.abs(b-want)||a-b);
     let rank=p+(def.borrow??0);
     const near=roots.filter(r=>Math.abs(r-want)<=Math.max(4,Math.abs(roots[0]-want)+.5));
     const key=art+n.midi+(n.stroke??''),used=counts.get(key)??0;if(p===0)counts.set(key,used+1);
     // Repeated notes borrow the neighbouring recording so no two are the same.
     if(short&&!def.strokes&&takes.filter(x=>x.note===near[rank%near.length]).length/g.layers<2)rank+=used%Math.min(2,near.filter(r=>Math.abs(r-want)<=3).length||1);
     const root=near[rank%near.length],pool=takes.filter(x=>x.note===root),layers=[...new Set(pool.map(x=>x.layer))].sort((a,b)=>a-b);
     const pos=loud**.9*(layers.length-1),at=clamp(Math.round(pos),0,layers.length-1);
     const chosen=short||layers.length===1||light===true?[[layers[at],null]]:layers.length===2?[[layers[0],[1,.42,.78]],[layers[1],[0,.42,.78]]]:
       (()=>{const lo=clamp(Math.floor(pos),0,layers.length-2),edge=(lo+.5)/(layers.length-1);return [[layers[lo],[1,edge-.13,edge+.13]],[layers[lo+1],[0,edge-.13,edge+.13]]]})();
     const late=p?.004+rnd()*.014:0,cents=(p?gauss()*7:gauss()*2.5)+(mix.tune??0),spread=players>1?(p/(players-1)-.5)*.3:0;
     for(const [layer,fade] of chosen){
       const same=pool.filter(x=>x.layer===layer),take=same[used%same.length];
       const attack=joined?.05:clamp((n.accent?.02:.2-.17*loud)*(mix.attack??1)*2**(((n.play?.atk??50)-50)/25),.008,Math.max(.012,dur*.3));
       const skip=looped?joined?take.onset+.04:Math.max(0,take.onset-attack):Math.max(0,take.onset-.03);
       const start=when+late-(joined?.045:looped?Math.min(attack*.5,.07):Math.min(take.onset-skip,.03));
       const natural=(take.frames/take.rate-skip)/2**((n.midi-(take.root??n.midi))/12);
       // A roll lasts as long as it is written; only a single stroke rings out.
       const rolled=def.hit&&art==='roll';
       let hold=rolled?off-start:ring?def.hit?natural:short?Math.max(dur,.12)+(def.ring?1.6:art==='pizz'?.7:.25):dur:off-start;
       if(def.keys){const bar=piece.starts.findIndex(s=>s>n.at);hold=mix.pedal?Math.max(dur,sec(piece.starts[bar])-t+.05):dur}
       if(looped)hold=off-start+(joined?.0:0);
       voices.push({take,file:g.id,start:Math.max(0,start),skip,ratio:2**((n.midi-(take.root??n.midi)+cents/100)/12),hold:Math.min(hold,looped?1e9:natural),
         fadeIn:joined?.075:skip>.004?Math.min(attack,.09):.001,release:looped?fam.release*(art==='leg'?1:.8):def.keys?.22:def.ring?.5:rolled?fam.release:def.hit?.05:.09,
         glide:joined&&!def.keys?clamp((before.midi-n.midi)*.3,-.9,.9)*(n.play?.glide??30)/30:0,vib:((n.play?.vib??50)-50)/50,curve,curveFrom:when,curveDur:dur,fade,
         gain:fam.top+def.gain-db20(take.level)-20-10*Math.log10(players)-(chordTop||notes[i+1]?.at===n.at?1.5:0),range:fam.range,spread,seed:hash(n.id)+p*77,id:n.id,move:looped});
     }
   }
   if(!chordTop)ends.set(lane,{off,midi:n.midi});
 }
 return voices;
}
const db20=x=>20*Math.log10(Math.max(1e-5,x));
export function used(piece,index,options){return piece.parts.map(p=>({part:p.id,voices:perform(piece,p,index,options)}))}
