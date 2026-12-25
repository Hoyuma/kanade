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
/** Where a recorded note first sounds: the tongue or the bow, before the tone is
 *  full. Nothing when that is not known, or when the tone takes long to grow. */
export function footOf(take){
 const a=take.attack;if(!a?.e?.length)return null;const on=Math.round((take.onset-a.from)/.005),top=Math.max(0,...a.e.slice(on,on+20));if(!(top>0))return null;let k=Math.min(on,a.e.length-1);while(k>0&&a.e[k]>top*.06)k--;
 const at=a.from+k*.005;return take.onset-at<=.13?Math.max(0,at):null;
}
export const fretted=(piece,part,sec)=>{const def=instruments[part.inst];return def.frets?fingering(part.notes,def.frets,sec):null};
/** What a player's hand is doing at each note of a line, 0 to 1: it follows the
 *  music, and does not start anew at every note. Neighbours count by how near they
 *  are in time, a rest lets go little by little, and a real change of loudness is
 *  followed at once. No phrase has to be found for this, so a line that never
 *  rests is served as well as one that breathes. */
export function handOf(list){
 const mean=x=>clamp(x.curve.reduce((s,v)=>s+v,0)/x.curve.length,0,1),own=list.map(mean),out=new Map();
 const near=(i,step,far,x)=>{let s=0,w=0,rest=0;for(let j=i+step;j>=0&&j<list.length;j+=step){
   const y=list[j],[a,b]=step>0?[list[j-1],y]:[y,list[j+1]];rest+=Math.max(0,b.written[0]-a.written[1]);const away=Math.abs(y.written[0]-x.written[0]);if(away>far*4||rest>1.5)break;
   const k=Math.exp(-away/far-rest/.35-(((own[j]-own[i])/.2)**2))*Math.min(1,.25+y.written[1]-y.written[0]);s+=k*own[j];w+=k}return [s,w]};
 for(const [i,x] of list.entries()){const far=1.3*x.even;if(!(far>.05)){out.set(x,own[i]);continue}
   const me=Math.min(1,.25+x.written[1]-x.written[0]),[a,u]=near(i,-1,far,x),[b,v]=near(i,1,far,x),even=(me*own[i]+a+b)/(me+u+v);
   // An accent is a thing the hand does.
   out.set(x,x.n.accent?even+(own[i]-even)*.6:even)}
 return out;
}
/** The pitches a line covers around each note. When the recordings of a set end
 *  below or above them, the line as a whole moves to another set, and not one
 *  note of it at a time. */
export function registerOf(list){
 const out=new Map();for(const [i,x] of list.entries()){const far=2.4*x.even,near=[x.n.midi];
   for(const step of [-1,1])for(let j=i+step;j>=0&&j<list.length;j+=step){const y=list[j],[a,b]=step>0?[list[j-1],y]:[y,list[j+1]];if(Math.abs(y.written[0]-x.written[0])>far||b.written[0]-a.written[1]>.5)break;near.push(y.n.midi)}
   out.set(x,[...new Set(near)])}
 return out;
}
/** Which dots are played as recorded short strokes. Several in a row, or one that
 *  stands alone, are a stroke of their own; one or two among held notes are the
 *  same sound let go early. Only the notes beside them are asked. */
export function dotsOf(list){
 const out=new Map(),dot=x=>x.n.short&&!oneShot.has(x.n.art),beside=(a,b)=>a&&b&&b.written[0]-a.written[1]<.35;
 for(let i=0;i<list.length;i++){if(!dot(list[i]))continue;let j=i;while(j+1<list.length&&dot(list[j+1])&&beside(list[j],list[j+1]))j++;
   const held=beside(list[i-1],list[i])&&!oneShot.has(list[i-1].n.art)||beside(list[j],list[j+1])&&!oneShot.has(list[j+1].n.art),stroke=j-i>=2||!held;
   for(;i<=j;i++)out.set(list[i],list[i].dots===2||list[i].dots!==1&&stroke);i--}
 return out;
}
/** The sets of a group that were recorded over the whole instrument. A set of two
 *  stray notes would make just those two stand out. */
export function setsOf(takes){
 const by=Map.groupBy(takes,t=>t.layer),count=l=>new Set(by.get(l).map(t=>t.note)).size,most=Math.max(...[...by.keys()].map(count));return [...by.keys()].filter(l=>count(l)>=most*.6).sort((a,b)=>a-b);
}
export function voicesOf(piece,part,index,{light=false}={}){
 const read=interpret(piece,clock),list=read.notes.get(part.id)??[],def=instruments[part.inst],fam=family[def.family],mix=piece.mix[part.id]??{},human=mix.human??1,out=[],counts=new Map(),rnd=random(hash(part.id+piece.title)),gauss=()=>(rnd()+rnd()+rnd()-1.5)*.82,frets=fretted(piece,part,read.sec),ringing=new Map();
 const chords=Map.groupBy(list,x=>x.n.at+'/'+(x.n.layer??1));
 // One player, one hand: neighbours share their recordings because they are
 // played by it, not because a rule found where a phrase begins.
 const sung=def.arts&&!def.pluck&&!def.keys&&!def.hit&&!def.strokes,hand=new Map(),stroke=new Map(),kept=new Map(),lies=new Map();
 if(sung)for(const l of Map.groupBy(list,x=>x.n.layer??1).values()){for(const [k,v] of handOf(l))hand.set(k,v);for(const [k,v] of dotsOf(l))stroke.set(k,v);for(const [k,v] of registerOf(l))lies.set(k,v)}
 for(const [i,x] of list.entries()){
   const {n}=x,chord=chords.get(n.at+'/'+(n.layer??1)),place=chord.indexOf(x),lane=n.layer??1,prev=place?null:list.findLast((m,j)=>j<i&&(m.n.layer??1)===lane&&m.n.at<n.at),next=list.find((m,j)=>j>i&&(m.n.layer??1)===lane&&m.n.at>n.at),sec=read.sec;
   let art=n.art,when=Math.max(0,x.written[0]+(x.at-x.written[0])*(human?1:0)),off=Math.max(when+.02,x.off),dur=off-when;const loud=x.curve[0];
   let dotted=false;
   if(n.short&&!oneShot.has(art)){if(sung&&!stroke.get(x)){dotted=true;if(!x.tied){dur=Math.max(Math.min(dur,.07),dur*.55);off=when+dur}}else art=def.arts?.stac?'stac':def.arts?.spic?'spic':art}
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
   let strum=0;if(def.pluck&&chord.length>1){const down=Math.floor(n.at/5040)%2===0||x.written[1]-x.written[0]>.4,order=down?place:chord.length-1-place;strum=order*(def.frets==='bass'?.004:.011-.005*loud)}
   if(def.pluck&&spot){const old=ringing.get(spot.string);if(old&&old.start<when+strum){old.hold=Math.min(old.hold,Math.max(.02,when+strum-old.start-.004));old.release=.03}}
   if(def.hit&&chokes[n.stroke])for(const s of chokes[n.stroke]){const old=ringing.get(s);if(old){old.hold=Math.min(old.hold,Math.max(.02,when-old.start));old.release=.06}}
   const sets=sung&&light!==true?setsOf(takes):null;
   for(let p=0;p<players;p++){
     const key=art+n.midi+(n.stroke??''),used=counts.get(key)??0;if(p===0)counts.set(key,used+1);let chosen;
     if(sets){
       const v=clamp(hand.get(x)+x.bright,0,1),pos=v**.9*(sets.length-1),mean=x.curve.reduce((s,l)=>s+l,0)/x.curve.length;
       // The nearest recording of a set; from the next set when this one has none near where the line lies.
       const line=lies.get(x),gap=(k,m)=>Math.min(...takes.filter(t=>t.layer===sets[k]).map(t=>Math.abs(t.note-m))),reach=k=>Math.max(...line.map(m=>gap(k,m-(def.shift??0))));
       const from=(l,moved)=>{const own=takes.filter(t=>t.layer===sets[l]),dist=gap(l,want);
         if(!moved&&reach(l)>7.5){const other=sets.map((_,k)=>k).filter(k=>k!==l).sort((a,b)=>Math.abs(a-l)-Math.abs(b-l)).find(k=>reach(k)<reach(l)-1.5);if(other!=null)return from(other,true)}
         const near=[...new Set(own.map(t=>t.note))].sort((a,b)=>Math.abs(a-want)-Math.abs(b-want)||a-b).filter(r=>Math.abs(r-want)<=Math.max(4,dist+.5));let rank=p+(def.borrow??0);
         if(short&&own.filter(t=>t.note===near[rank%near.length]).length<2)rank+=used%Math.min(2,near.filter(r=>Math.abs(r-want)<=3).length||1);const same=own.filter(t=>t.note===near[rank%near.length]);return same[(used+p)%same.length]};
       if(short||sets.length===1){
         // Short strokes cannot blend, so the hand stays where it is until it has plainly moved.
         const was=kept.get(lane+art),at=was&&x.written[0]-was.end<1.2&&Math.abs(pos-was.at)<.5+.18*Math.min(1,x.even)?was.at:clamp(Math.round(pos),0,sets.length-1);if(!p)kept.set(lane+art,{at,end:x.written[1]});chosen=[[from(at),null]];
       }else{
         // Held notes blend two sets by the hand, and a swell inside the note still moves the blend.
         const lo=sets.length===2?0:clamp(Math.floor(pos),0,sets.length-2),edge=(lo+.5)/(sets.length-1),[a,b]=sets.length===2?[.42,.78]:[edge-.13,edge+.13],move=mean-v,one=from(lo),two=from(lo+1);
         chosen=one===two?[[one,null]]:[[one,[1,a+move,b+move]],[two,[0,a+move,b+move]]];
       }
     }else{
       let near=[...new Set(takes.map(t=>t.note))].sort((a,b)=>Math.abs(a-want)-Math.abs(b-want)||a-b),pool0=takes;
       if(spot&&takes.some(t=>t.string!=null)){const own=takes.filter(t=>t.string===spot.string&&Math.abs(t.note-want)<=5);if(own.length){pool0=own;near=[...new Set(own.map(t=>t.note))].sort((a,b)=>Math.abs(a-want)-Math.abs(b-want))}}
       near=near.filter(r=>Math.abs(r-want)<=Math.max(def.pluck?1.6:4,Math.abs(near[0]-want)+.5));let rank=p+(def.borrow??0);
       if(short&&!def.strokes&&!def.pluck&&pool0.filter(t=>t.note===near[rank%near.length]).length/g.layers<2)rank+=used%Math.min(2,near.filter(r=>Math.abs(r-want)<=3).length||1);
       const root=near[rank%near.length],pool=pool0.filter(t=>t.note===root),layers=[...new Set(pool.map(t=>t.layer))].sort((a,b)=>a-b),pos=clamp(loud,0,1)**.9*(layers.length-1),at=clamp(Math.round(pos+(def.hit&&layers.length>4?(rnd()-.5)*.8:0)),0,layers.length-1);
       chosen=(short||layers.length===1||light===true?[[layers[at],null]]:layers.length===2?[[layers[0],[1,.42,.78]],[layers[1],[0,.42,.78]]]:(()=>{const lo=clamp(Math.floor(pos),0,layers.length-2),edge=(lo+.5)/(layers.length-1);return [[layers[lo],[1,edge-.13,edge+.13]],[layers[lo+1],[0,edge-.13,edge+.13]]]})()).map(([layer,fade])=>{const same=pool.filter(t=>t.layer===layer);return [same[(used+p)%same.length],fade]});
     }
     // Desks of a section, or a double-tracked guitar, never land together.
     const late=p?gauss()*.009*human+(def.pluck?.006:.003):0,cents=(p?gauss()*7:gauss()*2)+(mix.tune??0),spread=players>1?def.pluck?(p%2?1:-1)*(def.wide??.5):(p/(players-1)-.5)*.3:0;
     for(const [take,fade] of chosen){
       const semis=n.midi-(take.root??n.midi),ratio=2**(semis/12);
       const attack=joined?over:clamp((n.accent?.02:dotted?Math.min(.045,.2-.17*loud):.2-.17*loud)*(x.edge&&loud<.6?1.25:1)*(sung&&!light?1+gauss()*.12*human*Math.min(1,x.varied):1)*(mix.attack??1)*2**(((n.play?.atk??50)-50)/25),.008,Math.max(.012,dur*.3));
       // A tongued or bowed start is played as it was recorded, not faded in over
       // its own beginning; in quick notes the tongue is quicker too. attack and atk still sharpen or soften it.
       const foot=sung&&!joined?footOf(take):null,soften=(mix.attack??1)*2**(((n.play?.atk??50)-50)/25)*(n.accent?.85:1),lead=foot==null?0:Math.min((take.onset-foot)*Math.min(1,soften),Math.max(.02,dur*.2));
       const skip=foot!=null?Math.max(0,take.onset-lead):looped?joined?Math.min(take.onset+.14,take.loop?take.loop[0]/take.rate:take.onset+.14):Math.max(0,take.onset-attack):joined?take.onset+.02:Math.max(0,take.onset-.03);
       // What is heard as the start lies inside the attack; the take begins that much sooner.
       const rise=foot!=null?.006+(soften>1?attack*(1-1/soften):0):joined?looped?over:.012:skip>.004?Math.min(attack,.12):.001,heard=joined?null:lag(take,skip,ratio,rise),begin=when+strum+late-(joined&&looped?over*.5:heard!=null?Math.min(heard,.16):looped?attack*.5:joined?0:Math.min(take.onset-skip,.03)),start=Math.max(0,begin),natural=(take.frames/take.rate-skip)/ratio;
       // A roll lasts as long as it is written; only a single stroke rings out.
       let hold=ring?def.hit?natural:def.pluck?dur-strum:short?Math.max(dur,.12)+(def.ring?1.6:art==='pizz'?.7:.25):dur:overNext?next.at-overNext*.5-start:off-start;
       // The tongue that begins a note has ended the one before; only strings ring on under it.
       if(sung&&short&&def.family!=='弦'&&next)hold=Math.min(hold,Math.max(.05,next.at-.012-start));
       if(def.keys){const bar=piece.starts.findIndex(s=>s>n.at);hold=mix.pedal?Math.max(dur,sec(piece.starts[bar])-when+.05):dur}
       const vib=(((n.play?.vib??50)-50)*.32+(x.alone&&def.family==='弦'&&dur>.6?3*x.vibrato:0)+(def.pluck&&(art==='vib'||def.amp==='lead'&&dur>.45)?(art==='vib'?24:15)*x.vibrato:0)),v={...base,take,file:g.id,start,skip:begin<0?skip-begin*ratio:skip,ratio,cents:cents+x.cents,settle:cents+x.settled,hold:Math.max(.015,Math.min(hold,looped?1e9:natural)),
         fadeIn:rise,joined:joined&&looped,seam:overNext>0,release:overNext||(looped?fam.release*(x.edge||next&&!x.tied?1:1.4):def.keys?.22:def.pluck?.07:def.ring?.5:rolled?fam.release:def.hit?.05:.09),
         glide:joined&&!def.keys?clamp(prev.n.midi-n.midi,-9,9)*(x.glide?Math.min(1,x.glide)*(n.play?.glide??30):n.play?.glide??0)/30:art==='bend'&&def.pluck?-2:0,glideTime:art==='bend'&&!joined?Math.min(.3,dur*.6):(def.family==='弦'||def.pluck?.03+.004*Math.min(12,Math.abs((prev?.n.midi??0)-n.midi)):.022)*Math.max(.5,x.glide||1),before:prev?440*2**((prev.n.midi-69)/12):0,
         vib,vibHz:5.3+rnd()*.7,vibIn:.45,fade,tone:muted?-1.3:joined&&!looped?-.5:0,damp:muted?.17:0,gain:fam.top+def.gain-db20(take.level)-20-10*Math.log10(players)-(chord.length>1?1.5:0)+(muted?7:joined&&!looped?-3:0),spread,move:looped};
       if(!fade||v.curve.some(l=>fade[0]?l<fade[2]:l>fade[1]))out.push(sung?Object.assign(v,{dotted,set:sets?sets.indexOf(take.layer)/Math.max(1,sets.length-1):0,sets:sets?.length??1}):v);if(spot)Object.assign(v,{string:spot.string,fret:spot.fret});
       if(def.pluck&&spot&&!p)ringing.set(spot.string,v);if(def.hit)ringing.set(n.stroke,v);
     }
   }
   // Fingers leaving the string are part of the sound.
   const rel=def.release&&!light&&!x.tied&&index.groups[def.release];
   if(rel&&(!next||next.n.at-n.at-n.dur>1200)){const roots=[...new Set(rel.takes.map(t=>t.root))].sort((a,b)=>Math.abs(a-want)-Math.abs(b-want)),same=rel.takes.filter(t=>t.root===roots[0]),take=same[i%same.length];
     out.push({...base,take,file:rel.id,start:off+strum,skip:0,ratio:1,cents:0,settle:0,hold:take.frames/take.rate,fadeIn:.001,release:.02,glide:0,vib:0,fade:null,gain:fam.top+def.gain-db20(take.level)-36,range:8,curve:Float32Array.of(loud,loud),curveFrom:off,curveDur:1,spread:0,move:false})}
 }
 return out;
}
/** What was chosen, note by note, for someone who has to judge it by reading:
 *  tone 0 to 1 is how far toward the recordings played strongest, dot is what a
 *  dotted note became, far is how many semitones the recording was moved. */
export function chosenFor(piece,part,index){
 const by=new Map();for(const v of voicesOf(piece,part,index))if(v.sets){const l=by.get(v.id);if(l)l.push(v);else by.set(v.id,[v])}
 const out=[];for(const n of [...part.notes].sort((a,b)=>a.at-b.at)){const l=by.get(n.id);if(!l)continue;const loud=clamp(l[0].curve.reduce((s,v)=>s+v,0)/l[0].curve.length,0,1);let s=0,w=0;
   for(const v of l){let k=1;if(v.fade){const u=clamp((loud-v.fade[1])/(v.fade[2]-v.fade[1]),0,1),q=u*u*(3-2*u);k=(v.fade[0]?Math.cos(q*Math.PI/2):Math.sin(q*Math.PI/2))**2}s+=k*v.set;w+=k}
   out.push({n,loud,tone:w?s/w:l[0].set,sets:l[0].sets,file:l[0].file,dot:n.short?l[0].move?'held':'stroke':null,far:Math.abs(12*Math.log2(l[0].ratio))})}
 return out;
}
