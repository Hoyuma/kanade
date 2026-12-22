import {instruments} from './orchestra.mjs';

// GM keys 35–81 are zero-based. MusicXML midi-unpitched uses 1–128.
// https://www.w3.org/2021/06/musicxml40/musicxml-reference/elements/midi-unpitched/
// https://www.cs.cmu.edu/~music/cmp/archives/cmsip/readings/GMSpecs_PercMap.htm
// Playback uses the same approximate synthesized voices as the tone picker.
const drums=[
 ['大太鼓','バスドラム','サイドスティック','小太鼓','手拍子','電子スネア','低いフロアタム'],
 ['閉じたハイハット','高いフロアタム','ペダルハイハット','低いタム','開いたハイハット','中低音タム','中高音タム'],
 ['クラッシュ1','高いタム','ライド1','チャイナシンバル','ライドベル','タンバリン','スプラッシュシンバル'],
 ['カウベル','クラッシュ2','ヴィブラスラップ','ライド2','高いボンゴ','低いボンゴ','高いコンガ・ミュート'],
 ['高いコンガ','低いコンガ','高いティンバレス','低いティンバレス','高いアゴゴ','低いアゴゴ','カバサ'],
 ['マラカス','短いホイッスル','長いホイッスル','短いギロ','長いギロ','クラベス','高いウッドブロック'],
 ['低いウッドブロック','クイーカ・ミュート','クイーカ','トライアングル・ミュート','トライアングル']
].flat();
export const drumNames=Object.fromEntries(drums.map((name,i)=>[i+35,name]));
const sounds=['大太鼓','大太鼓','クラベス','小太鼓','カスタネット','小太鼓','フロアタム',
 'ハイハット','フロアタム','ハイハット','トムトム','ハイハット','トムトム','トムトム',
 'クラッシュシンバル','トムトム','ライドシンバル','チャイナシンバル','ライドシンバル','タンバリン','吊りシンバル',
 'カウベル','クラッシュシンバル','ヴィブラスラップ','ライドシンバル','ボンゴ','ボンゴ','コンガ',
 'コンガ','コンガ','ティンバレス','ティンバレス','カウベル','カウベル','カバサ',
 'マラカス','スレイベル','スレイベル','ギロ','ギロ','クラベス','ウッドブロック',
 'ウッドブロック','ギロ','ギロ','トライアングル','トライアングル'];
const voices=sounds.map((name,i)=>{
 const tone=instruments.find(t=>t.name===name),key=i+35;
 const short=[37,42,44,62,71,73,78,80].includes(key);
 return {...tone,name:drums[i],decay:short?.1:key===46?.48:tone.decay,dark:(tone.dark+i/47)/2};
});
export const drumSound=k=>voices[k-35];
export const crossHead=k=>[42,44,46,49,51,52,53,55,57,59].includes(k);
export function drumPosition(k){
 if([35,36].includes(k))return 31;
 if([37,38,40].includes(k))return 35;
 if([42,44,46].includes(k))return 39;
 if(crossHead(k))return 40;
 return 34;
}
export function validDrums(m,row){
 if(m?.staffLines!=null&&(m.staffKind!=='percussion'||m.staffLines!==1))return false;
 return row.every(n=>{
   const members=[n,...n.chord??[]];
   if(!members.some(t=>t.drum!=null))return true;
   if(m?.staffKind!=='percussion'||n.r||n.grace||n.octave||n.glide||n.pair||n.courtesy)return false;
   return members.every(t=>Number.isInteger(t.drum)&&Object.hasOwn(drumNames,t.drum)&&
     !t.tie&&!t.string&&t.fret==null&&!t.a);
 });
}
export function drumList(c){
 if(!c.measures?.some(m=>m.staffKind==='percussion'))return {xml:'',reference:()=>''};
 const keys=new Set(),used=new Set();
 for(const [i,bar] of c.bars.entries()){
   const m=c.measures?.[i];used.add(m?.id);
   for(const row of [bar,...Object.values(m?.layers??{})])for(const n of row)for(const t of [n,...n.chord??[]]){
     if(t.drum!=null)keys.add(t.drum);
     used.add(t.id);
   }
 }
 const ids=new Map();
 let names='',instruments='';
 for(const k of keys){
   let id='P1-I'+(k+1);
   while(used.has(id))id+='_';
   ids.set(k,id);
   names+='<score-instrument id="'+id+'"><instrument-name>'+drumNames[k]+'</instrument-name></score-instrument>';
   instruments+='<midi-instrument id="'+id+'"><midi-channel>10</midi-channel><midi-unpitched>'+(k+1)+'</midi-unpitched></midi-instrument>';
 }
 return {xml:names+instruments,reference:n=>n.drum==null?'':'<instrument id="'+ids.get(n.drum)+'"/>'};
}
export const unpitched=n=>'<unpitched><display-step>'+'CDEFGAB'[n.p%7]+'</display-step><display-octave>'+Math.floor(n.p/7)+'</display-octave></unpitched>';
export function drumIndex(part){
 const map=new Map();
 for(const el of part?.querySelectorAll('midi-instrument')??[]){
   const id=el.getAttribute('id'),value=el.querySelector('midi-unpitched');
   if(!id||!value)continue;
   map.set(id,map.has(id)?null:Number(value.textContent)-1);
 }
 return map;
}
export function readDrum(el,map){
 const source=el.querySelector(':scope > unpitched');
 if(!source)return;
 const instruments=el.querySelectorAll(':scope > instrument');
 const key=instruments[0]?.getAttribute('id');
 const drum=key?map.get(key):map.size===1?[...map.values()][0]:null;
 if(instruments.length>1||!Object.hasOwn(drumNames,drum)||el.querySelector('pitch,rest,grace'))
   throw Error('非音高の打楽器番号が不明です。原文の楽器を確認してください');
 const step=source.querySelector('display-step')?.textContent.trim();
 const oct=source.querySelector('display-octave')?.textContent.trim();
 if(step==null&&oct==null)return {drum,p:34};
 if(!step||!/^[A-G]$/.test(step)||!oct||!/^\d$/.test(oct))throw Error('打楽器の表示位置を確認してください');
 return {drum,p:7*Number(oct)+'CDEFGAB'.indexOf(step)};
}
