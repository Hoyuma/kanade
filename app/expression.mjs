// Keep written instructions separate from the synthesizer's approximations.
export const techniques=['pizz.','arco','div.','unis.','sul G','sul D','sul pont.','sul tasto','con sord.','senza sord.','dolce','cantabile','espressivo','legato','m.d.','m.s.','simile','flutter','slap','pop'];
export const tempoNames=['Grave','Largo','Lento','Larghetto','Adagio','Andante','Andantino','Moderato','Allegretto','Allegro','Vivace','Presto','Prestissimo','a tempo','Tempo primo'];
export const symbols={diamond:'菱形',cross:'十字',slash:'スラッシュ',normal:'通常'};
export const barlines=['regular','light-light','light-heavy','dashed','dotted','short','heavy','heavy-heavy'];
export const pressures={pppp:.03,ppp:.045,pp:.065,p:.09,mp:.12,mf:.16,f:.2,ff:.24,fff:.28,ffff:.32,sfz:.25,fp:.2,pf:.12,sf:.24,sff:.28,sffz:.32,sfp:.2,rf:.23,rfz:.26,fz:.26};
export const validText=s=>typeof s==='string'&&s.length<=128&&!/[\x00-\x1f]/.test(s);
export function validExpression(n){
 return ['words','lyric'].every(k=>n[k]==null||validText(n[k]))&&
 (n.head==null||Object.hasOwn(symbols,n.head))&&(n.cue==null||typeof n.cue==='boolean')&&
 (n.string==null||Number.isInteger(n.string)&&n.string>=1&&n.string<=12)&&
 (n.fret==null||Number.isInteger(n.fret)&&n.fret>=0&&n.fret<=36)&&
 (n.tempo==null||Number.isInteger(n.tempo)&&n.tempo>=20&&n.tempo<=360)&&
 (n.beam==null||['begin','continue','end','none'].includes(n.beam));
}
export function catalogOp(x){
 const name=x.name;
 if(x.cat==='繰り返しとジャンプ'&&!/小節の反復/.test(name))return 'routeEdit';
 if(x.cat==='テンポ'&&tempoNames.includes(name)||techniques.includes(name))return 'words:'+name;
 if(/^声部 [1-4]$/.test(name))return 'lane:'+name.at(-1);
 if(/^指番号 [0-7]$/.test(name))return 'finger:'+name.at(-1);
 if(/^弦番号 I/.test(name))return 'string:'+['','I','II','III','IV'].indexOf(name.split(' ')[1]);
 if(/^([2-9] 連符|連符（)/.test(name))return 'rhythm';
 if(x.cat==='縦線'){
   const at=['通常の縦線','複縦線','終止線','破線の縦線','点線の縦線','短い縦線','太い縦線','太い複縦線'].indexOf(name);
   if(at>=0)return 'barline:'+barlines[at];
   if(name.includes('反復'))return 'routeEdit';
 }
 return ({'倍全音符':'dur:16','ロンガ':'dur:32','複付点':'rhythm','音価を倍に':'scale:2','音価を半分に':'scale:0.5',
  'この小節を結に依頼する':'yui','結にまとめて依頼する':'yui','小節番号・練習番号へ移動':'navigator','リハーサルマーク':'rehearsal',
  '立ち上がり':'art:accent','ページ設定':'pagination','音源':'playSettings','改段':'break:system','改ページ':'break:page',
  'C（4/4）':'meter:4/4','¢（アラ・ブレーヴェ）':'meter:2/2','譜表テキスト':'words','発想標語':'words','歌詞':'lyric',
  '通常の符頭':'head:normal','ハーモニクスの符頭（菱形）':'head:diamond','十字の符頭':'head:cross','スラッシュ':'head:slash',
  '2 音間のトレモロ':'pair','mute（con sord.）':'words:con sord.','open（senza sord.）':'words:senza sord.',
  'ブレス':'art:breath-mark','カエスーラ':'art:caesura','ポルタート（ルーレ）':'art:detached-legato','逆ターン':'art:inverted-turn',
  'ストレス':'art:stress','アンストレス':'art:unstress','和音に音を足す':'addInterval','上に音程を足す':'addInterval'})[name];
}
