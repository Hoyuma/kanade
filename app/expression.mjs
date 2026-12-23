// Keep written instructions separate from the synthesizer's approximations.
export const techniques=['pizz.','arco','div.','unis.','sul G','sul D','sul pont.','sul tasto','con sord.','senza sord.','dolce','cantabile','espressivo','legato','m.d.','m.s.','simile','flutter','slap','pop'];
export const tempoNames=['Grave','Largo','Lento','Larghetto','Adagio','Andante','Andantino','Moderato','Allegretto','Allegro','Vivace','Presto','Prestissimo','a tempo','Tempo primo'];
export const symbols={diamond:'菱形',cross:'十字',slash:'スラッシュ',normal:'通常'};
export const barlines=['regular','light-light','light-heavy','dashed','dotted','short','heavy','heavy-heavy','heavy-light'];
export const pressures={pppp:.03,ppp:.045,pp:.065,p:.09,mp:.12,mf:.16,f:.2,ff:.24,fff:.28,ffff:.32,sfz:.25,fp:.2,pf:.12,sf:.24,sff:.28,sffz:.32,sfp:.2,rf:.23,rfz:.26,fz:.26};
export const beatUnits={half:2,quarter:1,eighth:.5};
const metricSymbols={q:'♩',d:'♩·',h:'𝅗𝅥',e:'♪'};
export const metricRatios={qd:1.5,dq:2/3,hq:.5,qh:2,ee:1,qe:.5};
export const beatLabel=n=>n.metric?[...n.metric].map(c=>metricSymbols[c]).join('='):({half:'𝅗𝅥',quarter:'♩',eighth:'♪'})[n.unit??'quarter']+(n.dottedBeat?'·':'')+'='+n.tempo/(beatUnits[n.unit??'quarter']*(n.dottedBeat?1.5:1));
export const playingMarks={'open-string':'○',stopped:'＋',harmonic:'◇','snap-pizzicato':'⦶','left-pizzicato':'＋'};
export const validText=s=>typeof s==='string'&&s.length<=128&&!/[\x00-\x1f]/.test(s);
const choices={curvePhase:['start','continue','stop'],curve:['rit','accel'],short:['stroke','wedge'],ornament:['trill','prall','picking','up','down'],
 pedal:['line','sign'],octave:[-2,-1,1,2],line:['arrow','plain'],effect:['tremolo','harmonics','distort','overdrive','jazz tone']};
const flags=['mirror','glide','vibrato','bracket','afterGrace'];
const labels=['systemText','staffLine','systemLine','harmony','figures','soundName'];
export const detailKeys=[...Object.keys(choices),...flags,...labels];
import {chord,validBass} from './harmony.mjs';
export function validDetails(n){
 const arts=[n.art,...n.extraArts??[]];
 if(n.short&&arts.includes('staccatissimo')||n.ornament==='trill'&&arts.includes('trill')||n.ornament==='picking'&&n.tremolo)return false;
 return Object.entries(choices).every(([k,list])=>n[k]==null||list.includes(n[k]))&&
 flags.every(k=>n[k]==null||n[k]===true)&&(!n.afterGrace||!!n.grace)&&
 labels.every(k=>n[k]==null||validText(n[k])&&n[k].length>0&&n[k].length<=48)&&
 (!n.r||!detailKeys.some(k=>k!=='curve'&&k!=='curvePhase'&&!(k==='octave'&&n.octavePhase==='continue')&&n[k]!=null))&&
 (!n.harmony||!!chord(n.harmony))&&(!n.figures||validBass(n.figures));
}
import {validGraces} from './graces.mjs';
export function validExpression(n){
 if(!validGraces(n))return false;
 return validDetails(n)&&['words','lyric'].every(k=>n[k]==null||validText(n[k]))&&
 (n.parenthesized==null||typeof n.parenthesized==='boolean')&&(n.arpeggio==null||typeof n.arpeggio==='boolean')&&
 (n.head==null||Object.hasOwn(symbols,n.head))&&(n.cue==null||typeof n.cue==='boolean')&&
 (n.string==null||Number.isInteger(n.string)&&n.string>=1&&n.string<=12)&&
 (n.fret==null||Number.isInteger(n.fret)&&n.fret>=0&&n.fret<=36)&&
 (n.stem==null||!n.r&&['up','down'].includes(n.stem))&&
 (n.metric==null||typeof n.metric==='string'&&Object.hasOwn(metricRatios,n.metric)&&n.tempo==null)&&
 (n.unit==null||n.tempo!=null&&Object.hasOwn(beatUnits,n.unit))&&
 (n.dottedBeat==null||n.unit!=null&&typeof n.dottedBeat==='boolean')&&
 (n.graceType==null||!!n.grace&&['eighth','16th','32nd'].includes(n.graceType))&&
 (n.longGrace==null||!!n.grace&&typeof n.longGrace==='boolean')&&
 (n.fermataShape==null||['angled','square'].includes(n.fermataShape))&&
 (n.tech==null||!n.r&&Object.hasOwn(playingMarks,n.tech))&&
 (n.tempo==null||Number.isInteger(n.tempo)&&n.tempo>=20&&n.tempo<=360)&&
 ['artSide','slurSide'].every(k=>n[k]==null||['above','below'].includes(n[k]))&&
 (n.beam==null||['begin','continue','end','none'].includes(n.beam));
}
export function catalogOp(x){
 const name=x.name;
 const extended={
 '綴で曲のノートを開く':'songNotebook','挿入モード':'insertMode','符頭の左右反転':'detail:mirror','選択を繰り返す':'duplicate','音域（アンビトゥス）':'ambitus','移調':'transposition',
 '実音 / 記譜音の切り替え':'concertPitch','打楽器記号':'staffClef:percussion','TAB 譜':'staffClef:TAB',
 '無調（調号を使わない）':'atonal','調号を作る':'chooseKey',
 'rit.（線）':'detail:curve:rit','accel.（線）':'detail:curve:accel',
 'スタッカーティッシモ（線）':'detail:short:stroke','スタッカーティッシモ（楔）':'detail:short:wedge',
 'トリル（線）':'detail:ornament:trill','プラルトリラー（短いトリル）':'detail:ornament:prall',
 'トレモロ・ピッキング（線）':'detail:ornament:picking','アップ・プラル / ダウン・プラル':'prall',
 '後打音':'afterGrace','グリッサンド':'detail:glide','ヴィブラート（線）':'detail:vibrato',
 '線（直線・矢印）':'chooseLine','括弧（縦）':'detail:bracket',
 '自分の運指は書き込みで':'fingeringInk','段テキスト':'annotation:systemText','楽器を変更':'changeVoice',
 '譜表テキストの線（Staff ┐）':'annotation:staffLine','段テキストの線（System ┐）':'annotation:systemLine',
 'コード記号':'annotation:harmony','数字付き低音':'annotation:figures',
 'ペダル（線）':'detail:pedal:line','ペダル記号 / 離す':'detail:pedal:sign',
 'セクションの区切り':'format:section','段をまとめる（改段しない）':'format:join',
 '譜表の間隔（下に広げる）':'format:below','譜表の間隔（上に広げる）':'format:above','譜表の間隔（固定）':'format:fixed',
 '水平フレーム':'format:horizontal','縦フレーム':'format:vertical','テキストフレーム':'format:caption',
 '小節の幅を狭める / 広げる':'format:scale','位置を戻す':'format:reset'
 }[name];
 if(extended)return extended;
 if(['tremolo','harmonics','distort','overdrive','jazz tone'].includes(name))return 'effect:'+name;
 if(/^(8va|8vb|15ma|15mb)（/.test(name))return 'detail:octave:'+((name.startsWith('8')?1:2)*(name.includes('上')?1:-1));
 const tempo=name.match(/^メトロノーム記号 (付点 )?([248]) 分音符 = 80$/);
 if(tempo)return 'pulse:'+({2:'half',4:'quarter',8:'eighth'})[tempo[2]]+':'+Number(!!tempo[1]);
 const mod=name.match(/^拍の置き換え (付点 4|[248]) 分 = (付点 4|[248]) 分$/);
 if(mod){
   const code=mod.slice(1).map(k=>({'付点 4':'d',2:'h',4:'q',8:'e'})[k]).join('');
   if(Object.hasOwn(metricRatios,code))return 'metric:'+code;
 }
 const art={'アクセント＋スタッカート':'accent,staccato','マルカート＋スタッカート':'strong-accent,staccato','マルカート＋テヌート':'strong-accent,tenuto','テヌート＋アクセント':'tenuto,accent','スタッカーティッシモ':'staccatissimo'}[name];
 if(art)return 'art:'+art;
 const tech={'開放':'open-string','ミュート（ストップ）':'stopped','ハーモニクス':'harmonic','スナップ・ピチカート':'snap-pizzicato','左手ピチカート':'left-pizzicato'}[name];
 if(tech)return 'tech:'+tech;
 const clef={'アルト記号':'C3','テノール記号':'C4','ト音記号 8va 上':'G1','ト音記号 15ma 上':'G2','ト音記号 8vb 下（テノール声部）':'G-1','ヘ音記号 8vb 下':'F-1','ヘ音記号 8va 上':'F1'}[name];
 if(clef)return 'staffClef:'+clef;
 const extra={'微分音の臨時記号':'quarterTone','括弧付きの符頭':'parenthesized','アルペジオ':'arpeggio','書き込み付き原譜 PDF を書き出す':'travel','1 行の小節数 1 / 2 / 3 / 4 / 6':'chooseCols','短いフェルマータ':'fermata:angled','長いフェルマータ':'fermata:square','短前打音（アッチャカトゥーラ）':'appoggiatura:eighth','長前打音（アッポジャトゥーラ）':'appoggiatura:eighth:long','16 分の前打音':'appoggiatura:16th','32 分の前打音':'appoggiatura:32nd','臨時記号なし':'alt:0','強弱記号を入力':'pressure','右手 / 左手（m.d. / m.s.）':'hand','ポジション（Pos.）':'positionText','ミキサー・音源':'playSettings','ページ設定・スタイル':'pagination','通常の符頭':'head:normal','normal（ord.）':'words:ord.','cresc.（線）':'wedge:crescendo','dim.（線）':'wedge:diminuendo'}[name];
 if(extra)return extra;
 if(/^[124] 小節の反復$/.test(name))return 'pattern:'+name[0];
 if(x.cat==='繰り返しとジャンプ'||name.includes('反復')){
   const mode=name.includes('al Fine')?'fine':name.includes('al Coda')?'coda':'plain';
   if(name.startsWith('D.S.'))return 'routeEdit:dalsegno:'+mode;
   if(name.startsWith('D.C.'))return 'routeEdit:dacapo:'+mode;
   if(/^[1-3] 番括弧/.test(name))return 'routeEdit:ending:'+name[0]+(name.includes('開き')?'open':'');
   const preset={'セーニョ':'segno','コーダ':'coda','To Coda':'tocoda','Fine':'fine','反復の終わりと始まり':'both','両反復（縦線）':'both','反復の始まり（縦線）':'begin','反復の終わり（縦線）':'end'}[name];
   if(preset)return 'routeEdit:'+preset;
 }
 if(x.cat==='テンポ'&&tempoNames.includes(name)||techniques.includes(name))return 'words:'+name;
 if(/^声部 [1-4]$/.test(name))return 'lane:'+name.at(-1);
 if(/^指番号 [0-7]$/.test(name))return 'finger:'+name.at(-1);
 if(/^弦番号 I/.test(name))return 'string:'+['','I','II','III','IV'].indexOf(name.split(' ')[1]);
 if(/^[2-9] 連符/.test(name))return 'rhythm:'+name[0];
 if(name.startsWith('連符（'))return 'rhythm';
 if(x.cat==='縦線'){
   const at=['通常の縦線','複縦線','終止線','破線の縦線','点線の縦線','短い縦線','太い縦線','太い複縦線'].indexOf(name);
   if(at>=0)return 'barline:'+barlines[at];
   if(name.includes('反復'))return 'routeEdit';
 }
 return ({'倍全音符':'dur:16','ロンガ':'dur:32','複付点':'rhythm:dots','音価を倍に':'scale:2','音価を半分に':'scale:0.5',
  '原譜に合わせる（提案を採用）':'decision:accepted','保留にする':'decision:held',
  'この小節を結に依頼する':'yui','結にまとめて依頼する':'draftBatch','小節番号・練習番号へ移動':'navigator','リハーサルマーク':'rehearsal',
  '立ち上がり':'art:accent','全休符を入れる':'wholeRest','A〜G で音名入力':'noteNames','リピッチ':'repitch','向きの反転':'flipStem','パート譜':'parts','ページ設定':'pagination','音源':'playSettings','改段':'break:system','改ページ':'break:page',
  '拍子を作る（変拍子・追加拍子）':'customMeter','C（4/4）':'meter:common','¢（アラ・ブレーヴェ）':'meter:cut','譜表テキスト':'words','発想標語':'words','歌詞':'lyric',
  '通常の符頭':'head:normal','ハーモニクスの符頭（菱形）':'head:diamond','十字の符頭':'head:cross','スラッシュ':'head:slash',
  '2 音間のトレモロ':'pair','mute（con sord.）':'words:con sord.','open（senza sord.）':'words:senza sord.',
  'ブレス':'art:breath-mark','カエスーラ':'art:caesura','ポルタート（ルーレ）':'art:detached-legato','逆ターン':'art:inverted-turn',
  'ストレス':'art:stress','アンストレス':'art:unstress','和音に音を足す':'addInterval','上に音程を足す':'addInterval'})[name];
}
