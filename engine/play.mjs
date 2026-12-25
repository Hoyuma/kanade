// From an interpretation to voices: which recording, from which moment of it,
// how it joins the one before. The same list feeds the finished sound, the
// light sound in the browser and the audit.
import {fingering} from './fret.mjs';
import {hash,interpret} from './express.mjs';
import {instruments} from './library.mjs';
import {clock} from './notation.mjs';
import {mergePatch} from './patch.mjs';
import {random} from './dsp.mjs';
import {family,oneShot,takesOf} from './perform.mjs';
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x)),db20=x=>20*Math.log10(Math.max(1e-5,x));
const chokes={hat:['open','half'],foot:['open','half'],half:['open']};
/** Seconds from the start of a voice until its note is heard to begin: where
 *  the recorded attack, under its fade, first reaches half of its strength. */
export function lag(take,skip,ratio,rise){
 const a=take.attack;if(!a?.e?.length)return null;const at=t=>{const x=(skip+t*ratio-a.from)/.005,i=Math.floor(x);if(x<0)return 0;if(i>=a.e.length-1)return a.e.at(-1);return a.e[i]+(a.e[i+1]-a.e[i])*(x-i)},env=[];
 for(let t=.0025;t<.4;t+=.005)env.push(at(t)*Math.sin(Math.PI/2*Math.min(1,t/rise)));
 const top=Math.max(...env.slice(0,60)),k=env.findIndex(e=>e>=top*.5);if(!(top>0)||k<0)return null;const b=k?env[k-1]:0;return .005*(k-.5+1-(env[k]-top*.5)/Math.max(1e-6,env[k]-b));
}
export const fretted=(piece,part,sec)=>{const def=instruments[part.inst];return def.frets?fingering(part.notes,def.frets,sec):null};
export function voicesOf(piece,part,index,{light=false}={}){
 const read=interpret(piece,clock),list=read.notes.get(part.id)??[],def=instruments[part.inst],fam=family[def.family],mix=piece.mix[part.id]??{},human=mix.human??1,out=[],counts=new Map(),rnd=random(hash(part.id+piece.title)),gauss=()=>(rnd()+rnd()+rnd()-1.5)*.82,frets=fretted(piece,part,read.sec),ringing=new Map();
 const chords=Map.groupBy(list,x=>x.n.at+'/'+(x.n.layer??1));
 // One phrase is one player in one room: its notes come from the same set of
 // recordings, and change to a softer or louder set only when the phrase does.
 const lines=Map.groupBy(list,x=>x.phrase+'/'+(x.n.layer??1)),sung=def.arts&&!def.pluck&&!def.keys&&!def.hit&&!def.strokes,line=x=>{
   const l=lines.get(x.phrase+'/'+(x.n.layer??1));if(l.told)return l.told;const s=l.flatMap(y=>[y.curve[0],y.curve[y.curve.length>>1],y.curve.at(-1)].map(v=>clamp(v,0,1))).sort((a,b)=>a-b);
   return l.told={low:s[Math.floor(s.length*.1)],high:s[Math.floor((s.length-1)*.9)],mid:s[s.length>>1],mixed:l.some(y=>!y.n.short&&!oneShot.has(y.n.art)&&['sus','leg','vib'].includes(y.n.art))};
 };
 for(const [i,x] of list.entries()){
   const {n}=x,chord=chords.get(n.at+'/'+(n.layer??1)),place=chord.indexOf(x),lane=n.layer??1,prev=place?null:list.findLast((m,j)=>j<i&&(m.n.layer??1)===lane&&m.n.at<n.at),next=list.find((m,j)=>j>i&&(m.n.layer??1)===lane&&m.n.at>n.at),sec=read.sec;
   let art=n.art,when=Math.max(0,x.written[0]+(x.at-x.written[0])*(human?1:0)),off=Math.max(when+.02,x.off),dur=off-when;const loud=x.curve[0];
   let dotted=false;
   // A dot among held notes shortens the same sound; a whole line of dots, or {stac}, is the recorded short stroke.
   if(n.short&&!oneShot.has(art)){if(sung&&line(x).mixed){dotted=true;if(!x.tied){dur=Math.max(Math.min(dur,.07),dur*.55);off=when+dur}}else art=def.arts?.stac?'stac':def.arts?.spic?'spic':art}
   const own=def.strokes?.[n.stroke],patch=def.patch?mergePatch(def.patch,def.styles?.[art]??def.styles?.sus):own?.patch,base={id:n.id,part:part.id,seed:hash(n.id),range:fam.range,curve:x.curve,curveFrom:when,curveDur:Math.max(.02,x.written[1]-x.written[0])};
   if(patch){
     const tied=(art==='leg'||n.slur)&&prev?.tied,strum=(def.strum??0)*(chord.length>1?place:0),short=n.short&&!def.styles?.stac?dur*.45:dur;
     out.push({...base,synth:'patch',patch,key:part.inst+'.'+(n.stroke??art),when:when+strum,dur:Math.max(.03,short),midi:n.midi,from:tied?prev.n.midi:null,beat:sec(n.at+10080)-x.written[0],release:.1,gain:fam.top+(def.gain??0)});continue;
   }
   if(def.synth){out.push({...base,synth:def.synth,when,dur,midi:n.midi,release:def.synth==='choir'||def.synth==='pad'?.7:.3,gain:fam.top+def.gain});continue}
   const muted=art==='mute'&&def.pluck;let g=index.groups[def.strokes?typeof own==='string'?own:part.inst+'/'+n.stroke:def.arts[art==='leg'?'sus':art]??def.arts.sus];
   if(!g)throw Error(def.name+' の音がありません。音源の準備を確かめてください');
   const looped=g.takes.some(t=>t.loop),short=!looped,takes=takesOf(g,light),spot=frets?.at(n),rolled=def.hit&&art==='roll',ring=!rolled&&(def.hit||def.ring||short),want=n.midi-(def.shift??0);
   const joined=!!prev?.tied&&!chord.some(c=>c!==x)&&(looped||def.pluck)&&prev.n.midi!==n.midi,players=light?1:Math.max(1,Math.round(mix.players??def.players));
   const reach=(a,b)=>clamp(Math.min(a.written[1]-a.written[0],b.written[1]-b.written[0])*(def.family==='弦'?.28:.2),.025,def.family==='弦'?.1:.065)*Math.max(.3,b.legato);
   const over=joined?reach(prev,x):0,overNext=x.tied&&next&&looped&&next.n.midi!==n.midi?reach(x,next):0;
   // Strings are struck one after another: down on the beat, up between.
   let stroke=0;if(def.pluck&&chord.length>1){const down=Math.floor(n.at/5040)%2===0||x.written[1]-x.written[0]>.4,order=down?place:chord.length-1-place;stroke=order*(def.frets==='bass'?.004:.011-.005*loud)}
   if(def.pluck&&spot){const old=ringing.get(spot.string);if(old&&old.start<when+stroke){old.hold=Math.min(old.hold,Math.max(.02,when+stroke-old.start-.004));old.release=.03}}
   if(def.hit&&chokes[n.stroke])for(const s of chokes[n.stroke]){const old=ringing.get(s);if(old){old.hold=Math.min(old.hold,Math.max(.02,when-old.start));old.release=.06}}
   // Steady phrases stay with one set; one that really grows or fades moves across.
   // Not every note was recorded in every set: a near one of the same set serves.
   const said=sung?line(x):null,step=v=>g.layers===2?(v>=.55?1:0):Math.round(v**.9*(g.layers-1)),steady=said&&said.high-said.low<.34&&light!==true;
   let from=takes;if(steady&&g.layers>1)for(const l of [...Array(g.layers).keys()].sort((a,b)=>Math.abs(a-step(said.mid))-Math.abs(b-step(said.mid)))){const own=takes.filter(t=>t.layer===l&&Math.abs(t.note-want)<=7.1);if(own.length){from=takes.filter(t=>t.layer===l);break}}
   for(let p=0;p<players;p++){
     let near=[...new Set(from.map(t=>t.note))].sort((a,b)=>Math.abs(a-want)-Math.abs(b-want)||a-b),pool0=from;
     if(spot&&takes.some(t=>t.string!=null)){const own=takes.filter(t=>t.string===spot.string&&Math.abs(t.note-want)<=5);if(own.length){pool0=own;near=[...new Set(own.map(t=>t.note))].sort((a,b)=>Math.abs(a-want)-Math.abs(b-want))}}
     near=near.filter(r=>Math.abs(r-want)<=Math.max(def.pluck?1.6:4,Math.abs(near[0]-want)+.5));
     let rank=p+(def.borrow??0);const key=art+n.midi+(n.stroke??''),used=counts.get(key)??0;if(p===0)counts.set(key,used+1);
     if(short&&!def.strokes&&!def.pluck&&pool0.filter(t=>t.note===near[rank%near.length]).length/(from===takes?g.layers:1)<2)rank+=used%Math.min(2,near.filter(r=>Math.abs(r-want)<=3).length||1);
     const root=near[rank%near.length],pool=pool0.filter(t=>t.note===root),layers=[...new Set(pool.map(t=>t.layer))].sort((a,b)=>a-b),pos=clamp(loud,0,1)**.9*(layers.length-1),at=clamp(Math.round(pos+(def.hit&&layers.length>4?(rnd()-.5)*.8:0)),0,layers.length-1);
     const chosen=short||layers.length===1||light===true?[[layers[at],null]]:layers.length===2?[[layers[0],[1,.42,.78]],[layers[1],[0,.42,.78]]]:(()=>{const lo=clamp(Math.floor(pos),0,layers.length-2),edge=(lo+.5)/(layers.length-1);return [[layers[lo],[1,edge-.13,edge+.13]],[layers[lo+1],[0,edge-.13,edge+.13]]]})();
     // Desks of a section, or a double-tracked guitar, never land together.
     const late=p?gauss()*.009*human+(def.pluck?.006:.003):0,cents=(p?gauss()*7:gauss()*2)+(mix.tune??0),spread=players>1?def.pluck?(p%2?1:-1)*(def.wide??.5):(p/(players-1)-.5)*.3:0;
     for(const [layer,fade] of chosen){
       const same=pool.filter(t=>t.layer===layer),take=same[(used+p)%same.length],semis=n.midi-(take.root??n.midi),ratio=2**(semis/12);
       const attack=joined?over:clamp((n.accent?.02:dotted?Math.min(.045,.2-.17*loud):.2-.17*loud)*(x.edge&&loud<.6?1.25:1)*(mix.attack??1)*2**(((n.play?.atk??50)-50)/25),.008,Math.max(.012,dur*.3));
       const skip=looped?joined?Math.min(take.onset+.14,take.loop?take.loop[0]/take.rate:take.onset+.14):Math.max(0,take.onset-attack):joined?take.onset+.02:Math.max(0,take.onset-.03);
       // What is heard as the start lies inside the attack; the take begins that much sooner.
       const rise=joined?looped?over:.012:skip>.004?Math.min(attack,.12):.001,heard=joined?null:lag(take,skip,ratio,rise),begin=when+stroke+late-(joined&&looped?over*.5:heard!=null?Math.min(heard,.16):looped?attack*.5:joined?0:Math.min(take.onset-skip,.03)),start=Math.max(0,begin),natural=(take.frames/take.rate-skip)/ratio;
       // A roll lasts as long as it is written; only a single stroke rings out.
       let hold=ring?def.hit?natural:def.pluck?dur-stroke:short?Math.max(dur,.12)+(def.ring?1.6:art==='pizz'?.7:.25):dur:overNext?next.at-overNext*.5-start:off-start;
       if(def.keys){const bar=piece.starts.findIndex(s=>s>n.at);hold=mix.pedal?Math.max(dur,sec(piece.starts[bar])-when+.05):dur}
       const vib=(((n.play?.vib??50)-50)*.32+(x.alone&&def.family==='弦'&&dur>.6?3*x.vibrato:0)+(def.pluck&&(art==='vib'||def.amp==='lead'&&dur>.45)?(art==='vib'?24:15)*x.vibrato:0)),v={...base,take,file:g.id,start,skip:begin<0?skip-begin*ratio:skip,ratio,cents:cents+x.cents,settle:cents+x.settled,hold:Math.max(.015,Math.min(hold,looped?1e9:natural)),
         fadeIn:rise,joined:joined&&looped,seam:overNext>0,release:overNext||(looped?fam.release*(x.edge||next&&!x.tied?1:1.4):def.keys?.22:def.pluck?.07:def.ring?.5:rolled?fam.release:def.hit?.05:.09),
         glide:joined&&!def.keys?clamp(prev.n.midi-n.midi,-9,9)*(x.glide?Math.min(1,x.glide)*(n.play?.glide??30):n.play?.glide??0)/30:art==='bend'&&def.pluck?-2:0,glideTime:art==='bend'&&!joined?Math.min(.3,dur*.6):(def.family==='弦'||def.pluck?.03+.004*Math.min(12,Math.abs((prev?.n.midi??0)-n.midi)):.022)*Math.max(.5,x.glide||1),before:prev?440*2**((prev.n.midi-69)/12):0,
         vib,vibHz:5.3+rnd()*.7,vibIn:.45,fade,tone:muted?-1.3:joined&&!looped?-.5:0,damp:muted?.17:0,gain:fam.top+def.gain-db20(take.level)-20-10*Math.log10(players)-(chord.length>1?1.5:0)+(muted?7:joined&&!looped?-3:0),spread,move:looped};
       if(!fade||v.curve.some(l=>fade[0]?l<fade[2]:l>fade[1]))out.push(v);if(spot)Object.assign(v,{string:spot.string,fret:spot.fret});
       if(def.pluck&&spot&&!p)ringing.set(spot.string,v);if(def.hit)ringing.set(n.stroke,v);
     }
   }
   // Fingers leaving the string are part of the sound.
   const rel=def.release&&!light&&!x.tied&&index.groups[def.release];
   if(rel&&(!next||next.n.at-n.at-n.dur>1200)){const roots=[...new Set(rel.takes.map(t=>t.root))].sort((a,b)=>Math.abs(a-want)-Math.abs(b-want)),same=rel.takes.filter(t=>t.root===roots[0]),take=same[i%same.length];
     out.push({...base,take,file:rel.id,start:off+stroke,skip:0,ratio:1,cents:0,settle:0,hold:take.frames/take.rate,fadeIn:.001,release:.02,glide:0,vib:0,fade:null,gain:fam.top+def.gain-db20(take.level)-36,range:8,curve:Float32Array.of(loud,loud),curveFrom:off,curveDur:1,spread:0,move:false})}
 }
 return out;
}
