import {soundFor} from './sound-names.mjs';
// Synthesized locally. Each row shares a spectral envelope, ordered bright to dark.
const families=[
 ['フルート属','ピッコロ フルート アルトフルート バスフルート コントラバスフルート リコーダー',[1,.23,.09,.03],.035],
 ['ダブルリード','オーボエ オーボエ・ダモーレ イングリッシュホルン バリトンオーボエ ヘッケルフォーン ファゴット コントラファゴット',[.7,1,.68,.49,.36,.22,.16,.1],.024],
 ['クラリネット属','Dクラリネット Cクラリネット E♭クラリネット B♭クラリネット Aクラリネット バセットホルン アルトクラリネット バスクラリネット コントラアルトクラリネット コントラバスクラリネット',[1,.065,.7,.05,.45,.04,.2],.025],
 ['サクソフォン','ソプリロ ソプラニーノサックス ソプラノサックス アルトサックス テナーサックス バリトンサックス バスサックス コントラバスサックス サブコントラバスサックス',[1,.65,.42,.39,.17,.18,.08],.03],
 ['金管','ピッコロトランペット トランペット バストランペット コルネット フリューゲルホルン ホルン メロフォン アルトホルン テナーホルン バリトン ユーフォニアム ビューグル ワーグナーチューバ チューバ スーザフォン',[.85,1,.81,.59,.43,.3,.19,.13,.09,.06],.017],
 ['トロンボーン','ソプラノトロンボーン アルトトロンボーン テナートロンボーン テナーバストロンボーン バストロンボーン コントラバストロンボーン',[1,.93,.75,.65,.45,.34,.16,.09],.027],
 ['弦','ヴァイオリン ヴィオラ チェロ コントラバス',[1,.62,.49,.38,.33,.25,.23,.17,.14,.12,.1,.09],.059],
 ['撥弦・鍵盤','チェンバロ バンジョー マンドリン ハープ ギター エレキギター ピアノ ピチカート エレキベース',[1,.65,.45,.32,.2,.13,.08],.004,1.8],
 ['持続音','アコーディオン ハルモニウム パイプオルガン シンセサイザー',[1,.57,.23,.39,.04,.03,.02,.12],.03],
 ['鍵盤打楽器','グロッケンシュピール チューブラーベル チェレスタ ヴィブラフォン クロテイル シロフォン マリンバ',[1,.08,.04,.49,.01,.02,.07,.22],.003,1.15],
 ['太鼓','ボンゴ コンガ ティンバレス 和太鼓 締太鼓 フロアタム トムトム ティンパニ 大太鼓',[1,.44,.16,.08],.003,.62],
 ['打楽器','トライアングル フィンガーシンバル スレイベル シェイカー マラカス タンバリン カバサ ギロ ハイハット 合わせシンバル 吊りシンバル ライドシンバル クラッシュシンバル 小太鼓 テナードラム ドラムセット 銅鑼 タムタム チャイナシンバル カウベル アンビル ラチェット ウインドマシン レインスティック サンダーシート ウィンドチャイム サスペンデッドシンバル',[1,.08,.3,.14,.22],.002,.33,true],
 ['木製打楽器','カスタネット クラベス ウッドブロック テンプルブロック スラップスティック ヴィブラスラップ',[1,.12,.34,.59],.002,.11,true],
 ['その他','ホイッスル スライドホイッスル オカリナ サイレン ハーモニカ バグパイプ ソプラノ アルト テノール バス',[1,.35,.16,.32,.19],.045]
];
export const instruments=families.flatMap(([group,names,spectrum,attack,decay,noise])=>{
 const list=names.split(' ');
 return list.map((name,index)=>{
   const dark=index/list.length;
   return {group,name,attack:attack*(1+dark),decay:decay&&(decay*(1+dark)),noise,
     partials:spectrum.map((v,i)=>v*Math.pow(1-.29*dark,i)),dark};
 });
});
// English and abbreviated part names, through the same table as the new sound.
const twin={pic:'ピッコロ',fl:'フルート',ob:'オーボエ',cl:'B♭クラリネット',ecl:'E♭クラリネット',acl:'アルトクラリネット',bcl:'バスクラリネット',cbcl:'コントラバスクラリネット',bn:'ファゴット',ssax:'ソプラノサックス',asax:'アルトサックス',tsax:'テナーサックス',bsax:'バリトンサックス',hn:'ホルン',tp:'トランペット',tb:'テナートロンボーン',euph:'ユーフォニアム',tu:'チューバ',vln1:'ヴァイオリン',vln2:'ヴァイオリン',vnsolo:'ヴァイオリン',vla:'ヴィオラ',vc:'チェロ',cb:'コントラバス',harp:'ハープ',piano:'ピアノ',organ:'パイプオルガン',agtr:'ギター',egc:'エレキギター',ebass:'エレキベース',timp:'ティンパニ',glock:'グロッケンシュピール',vib:'ヴィブラフォン',bells:'チューブラーベル'};
/** The tone picked by hand for this score, if any. */
export const chosenTone=song=>localStorage.getItem('kanade-tone:'+song.id);
export function instrument(song){
 const chosen=chosenTone(song);
 const part=song.part.replace('バイオリン','ヴァイオリン').replace('ビオラ','ヴィオラ').replace('サクソフォン','サックス');
 return instruments.find(t=>t.name===chosen)??instruments.filter(t=>part.includes(t.name)).sort((a,b)=>b.name.length-a.name.length)[0]??
   instruments.find(t=>t.name===twin[soundFor(part)?.inst])??instruments.find(t=>t.name==='B♭クラリネット');
}
export function toneOptions(selected){
 return families.map(([group])=>'<optgroup label="'+group+'">'+instruments.filter(t=>t.group===group)
   .map(t=>'<option'+(t===selected?' selected':'')+'>'+t.name+'</option>').join('')+'</optgroup>').join('');
}
const waves=new WeakMap();
export function sound(ac,voices,when,hz,len,amp,tone,expression={}){
 const end=when+Math.min(len,tone?.decay??len);
 const g=ac.createGain(),o=ac.createOscillator();
 const track=node=>{
   voices.add(node);
   node.onended=()=>voices.delete(node);
   node.start(when);node.stop(end+.005);
 };
 if(tone){
   let wave=waves.get(tone);
   if(!wave||wave.ac!==ac){
     const imag=Float32Array.of(0,...tone.partials);
     waves.set(tone,wave={ac,value:ac.createPeriodicWave(new Float32Array(imag.length),imag)});
   }
   o.setPeriodicWave(wave.value);
   if(tone.noise){
     const noise=ac.createBufferSource(),filter=ac.createBiquadFilter();
     noise.buffer=ac.createBuffer(1,Math.ceil(ac.sampleRate*(end-when)),ac.sampleRate);
     const data=noise.buffer.getChannelData(0);
     for(let i=0;i<data.length;i++)data[i]=2*Math.random()-1;
     filter.type='bandpass';filter.frequency.value=8500-7350*tone.dark;filter.Q.value=.55;
     noise.connect(filter).connect(g);track(noise);
     const mix=ac.createGain();mix.gain.value=tone.name==='トライアングル'?.8:.18;
     o.connect(mix).connect(g);
     hz=tone.group==='木製打楽器'?1350-900*tone.dark:4200*(1-tone.dark)**2+90;
   }else o.connect(g);
 }else{o.type='triangle';o.connect(g)}
 if(tone?.group==='太鼓'){
   if(tone.name!=='ティンパニ')hz=230-220*tone.dark;
   o.frequency.setValueAtTime(hz*1.45,when);
   o.frequency.exponentialRampToValueAtTime(hz,when+.04);
 }else{
   o.frequency.setValueAtTime(hz,when);
   if(expression.glideTo)o.frequency.exponentialRampToValueAtTime(expression.glideTo,end);
   if(expression.vibrato){
     const lfo=ac.createOscillator(),depth=ac.createGain();
     lfo.frequency.value=5.6;depth.gain.value=22;lfo.connect(depth).connect(o.detune);track(lfo);
   }
   if(expression.effect==='distort')o.type='square';
   if(expression.effect==='overdrive')o.type='sawtooth';
   if(expression.effect==='jazz tone'||expression.effect==='harmonics')o.type='sine';
 }
 const peak=when+Math.min(tone?.attack??.01,(end-when)*.28);
 g.gain.setValueAtTime(.0001,when);
 g.gain.linearRampToValueAtTime(amp,peak);
 if(expression.levelRatio&&expression.levelRatio!==1)
   g.gain.linearRampToValueAtTime(amp*expression.levelRatio,end-Math.min(.04,(end-peak)*.25));
 else if(tone&&!tone.decay)g.gain.linearRampToValueAtTime(amp*.74,end-Math.min(.07,(end-peak)*.4));
 g.gain.exponentialRampToValueAtTime(.0001,end);
 let out=g;
 const cutoff=({on:2200,cup:1700,straight:3400,bucket:1100,harmon:2600,stop:1300})[expression.mute];
 if(cutoff||expression.contact||expression.delivery==='ghost'){
   const filter=ac.createBiquadFilter();
   filter.type=expression.contact==='sul pont.'&&!cutoff?'highshelf':'lowpass';
   filter.frequency.value=cutoff??(expression.delivery==='ghost'?700:1500);
   filter.gain.value=5;filter.Q.value=expression.mute==='harmon'?4:.7;
   out=out.connect(filter);
 }
 if(expression.delivery==='flutter'){
   const mod=ac.createOscillator(),depth=ac.createGain(),gate=ac.createGain();
   gate.gain.value=.58;mod.frequency.value=25;depth.gain.value=.4;
   mod.connect(depth).connect(gate.gain);track(mod);
   out=out.connect(gate);
 }
 out.connect(ac.destination);track(o);
}
