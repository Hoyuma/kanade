// Which sound the practice screens use: the recordings and patches of the engine,
// or the waveforms 奏 has always had. No sound is made here, so every screen and
// the phone can read it.
import {soundFor,drumFor} from './sound-names.mjs';
const key='kanade-sound';
export const wantsNew=()=>{try{return localStorage.getItem(key)!=='old'}catch{return true}};
export const chooseSound=v=>localStorage.setItem(key,v==='old'?'old':'new');
/** The instrument for a tone of the old picker. `part` is the printed name, used
 *  when the tone was only guessed from it. */
export function instrumentOf(tone,part){
 const hit=part&&soundFor(part);if(hit)return hit;
 return {...soundFor(tone?.name)??{inst:'piano'},...(part?{unknown:true}:{})};
}
const pressure=[.03,.045,.065,.09,.12,.16,.2,.24,.28,.33],level=[.05,.08,.18,.32,.46,.6,.75,.89,1,1.05];
/** Loudness of the old synthesizer → the engine's scale from ppp to fff. */
export function loudness(x){
 if(x<=pressure[0])return Math.max(.03,level[0]*x/pressure[0]);
 for(let i=1;i<pressure.length;i++)if(x<=pressure[i])return level[i-1]+(level[i]-level[i-1])*(x-pressure[i-1])/(pressure[i]-pressure[i-1]);
 return 1.05;
}
/** One scheduled sound of the practice player → what the engine is asked to play.
 *  Time, length and pitch are taken over as they are. */
export function eventOf(sound,{part}={}){
 const [at,hz,dur,amp,tone,x={}]=sound,want=x.want??{},from=sound.from??{};
 let to=want.drum!=null?drumFor(want.drum):instrumentOf(tone,part);
 if(['エレキギター','ギター'].includes(tone?.name)||['agtr','egc'].includes(to.inst)){if(['distort','overdrive'].includes(x.effect))to={inst:'egd'};else if(x.effect==='jazz tone')to={inst:'egc'}}
 if(to.inst==='ebass'&&['slap','pop'].includes(x.delivery))to={inst:'eslap'};
 const vel=loudness(amp*Math.sqrt(x.audible??1)/(from.scale??1)),midi=69+12*Math.log2(hz/440);
 return {...to,at,dur,midi:to.stroke?60:midi,vel,to:x.levelRatio&&x.levelRatio!==1?loudness(amp*Math.sqrt(x.audible??1)*x.levelRatio/(from.scale??1)):vel,
   lane:from.lane??1,join:want.join,want:{...want,pizz:want.pizz||to.pizz},bend:x.glideTo?12*Math.log2(x.glideTo/hz):0,mute:x.mute,contact:x.contact,delivery:x.delivery};
}
/** Everything a score can call for, so that it is loaded before the first beat. */
export function instrumentsIn(measures,tone,part,toneNamed=()=>null){
 const list=[{name:part||tone?.name,...instrumentOf(tone,part)}];
 for(const m of measures)for(const row of [m.events,...Object.values(m.layers??{})])for(const n of row??[]){
   if(n.soundName)list.push({name:n.soundName,...instrumentOf(toneNamed(n.soundName)??tone)});
   for(const t of [n,...n.chord??[]])if(t.drum!=null)list.push({name:null,drum:t.drum,...drumFor(t.drum)});
   if(['distort','overdrive'].includes(n.effect))list.push({name:null,inst:'egd'});if(n.effect==='jazz tone')list.push({name:null,inst:'egc'});if(['slap','pop'].includes(n.delivery))list.push({name:null,inst:'eslap'});
 }
 const seen=new Set();return list.filter(x=>{const k=[x.name,x.drum,x.inst,x.stroke].join();return !seen.has(k)&&seen.add(k)});
}
