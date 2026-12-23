// The fourteen families of the agreed correction screen (UX08). Every entry
// names an existing operation. Labels stay readable; the sign is only a hint.
import {esc} from './score.mjs';
import {techniques,tempoNames} from './expression.mjs';

const char=n=>String.fromCodePoint(n);
const cache=new Map();
let ready=false,pen;
export async function loadSigns(){
 if(typeof document==='undefined'||!document.fonts)return false;
 await document.fonts.load('40px Bravura',char(0xe0a4));
 ready=document.fonts.check('40px Bravura',char(0xe0a4));
 cache.clear();
 return ready;
}
// Centre the inked outline, not the font's baseline box.
export function glyph(code){
 const s=typeof code==='number'?char(code):code;
 if(cache.has(s))return cache.get(s);
 let x=0,y=-10,w=10,h=10;
 if(ready){
   pen??=document.createElement('canvas').getContext('2d');
   pen.font='100px Bravura';
   const m=pen.measureText(s);
   x=-m.actualBoundingBoxLeft;y=-m.actualBoundingBoxAscent;w=m.actualBoundingBoxRight-x;h=m.actualBoundingBoxDescent-y;
 }
 const k=Math.min(.34,28/Math.max(h,1),33/Math.max(w,1));
 const out='<svg class="engraved" viewBox="0 0 36 32" fill="currentColor" aria-hidden="true"><text x="'+(18-(x+w/2)*k)+'" y="'+(16-(y+h/2)*k)+'" font-size="'+100*k+'">'+s+'</text></svg>';
 cache.set(s,out);
 return out;
}
export const noteSign=d=>glyph(d===32?0xe95d:d===16?0xe1d0:d===8?0xe1d2:0xe1d3+2*(3-Math.log2(d)-1));
export const durations=[[8,'全音符'],[4,'2分音符'],[2,'4分音符'],[1,'8分音符'],[.5,'16分音符'],[.25,'32分音符'],[.125,'64分音符']];
const dyn=s=>glyph([...s].map(c=>char(0xe520+'pmfrsz'.indexOf(c))).join(''));
const curve=slur=>'<svg class="engraved" viewBox="0 0 36 32" fill="currentColor" aria-hidden="true"><text x="3" y="20" font-size="29">'+char(0xe0a4)+'</text><text x="24" y="'+(slur?12:20)+'" font-size="29">'+char(0xe0a4)+'</text><path d="'+(slur?'M6 14Q14 -1 28 6':'M7 24Q18 32 29 24')+'" fill="none" stroke="currentColor" stroke-width="1.7"/></svg>';
const over=(a,b)=>'<span class="metre">'+a+'<br>'+b+'</span>';
const g=code=>()=>glyph(code);

export const families=['音符・休符','連符','タイ・スラー','反復・ジャンプ','演奏指示','強弱','奏法・アクセント','装飾音','弓順・運指','拍子・調号','音部記号','和音・声部','小節・配置','結の校正'];
export const tips=['長くすると重なる音を上書きし、短くすると余りが休符になります。','音を1つ選ぶと等分、範囲を選ぶとまとめて連符にします。','タイは隣り合う同音、スラーは選んだ最初と最後の音を結びます。同じ操作で解除できます。','反復の回数や番括弧は選択中の小節に付きます。','指示は選択した先頭の音に付きます。','強弱は先頭の音、松葉は選択範囲に付きます。','選んだ音にまとめて付けます。','選んだ音に付けます。','選んだ各音に付けます。','選択中の小節から変更します。','選択中の小節の音部記号を変えます。','','選択中の小節に適用します。','結の結果と原譜を見比べて直します。'];

// [group, [[label, operation, sign]], layout]
const sections=()=>[
 [['音価',[...durations.map(([d,t])=>[t,'dur:'+d,()=>noteSign(d)]),['その他の音価・複付点','rhythm','…']]],
  ['選択中の音',[['音符と休符を切り替え','rest',g(0xe4e5)],['半音上げる','semi:1','↑ ½'],['半音下げる','semi:-1','↓ ½'],['1オクターブ上','pitch:7','↑ 8'],['1オクターブ下','pitch:-7','↓ 8'],['異名同音に書き換える','respell','異名'],['前の音','step:-1','‹'],['次の音','step:1','›']]],
  ['つながり',[['タイ','tie',()=>curve()],['スラー','slur',()=>curve(true)]]],
  ['臨時記号・付点',[['フラット','alt:-1',g(0xe260)],['ナチュラル','alt:0',g(0xe261)],['シャープ','alt:1',g(0xe262)],['ダブルフラット','alt:-2',g(0xe264)],['ダブルシャープ','alt:2',g(0xe263)],['付点','dot','•'],['複付点','rhythm:dots','••'],['括弧付き臨時記号','courtesy','(♯)'],['微分音','quarterTone','¼音']]],
  ['続けて入力',[['音符入力モード','mode:input'],['音名で入力','noteNames'],['挿入モード','insertMode'],['リピッチ','repitch'],['選択を繰り返す','duplicate']]]],
 [['連符',[2,3,4,5,6,7,8,9].map(n=>[n+'連符',n===3?'triplet':'rhythm:'+n,glyph(char(0xe880+n))])],
  ['まとめる・比率',[['休符を除いて連符にまとめる','fitTuplet'],['連符の比率・括弧・数字','rhythm']]]],
 [['つながり',[['タイ','tie',()=>curve()],['スラー','slur',()=>curve(true)],['構成音のスラー','memberSlur']]],
  ['スラーの位置',[['スラーの位置を自動に','side:slur:auto','自動'],['スラーを上に','side:slur:above','上'],['スラーを下に','side:slur:below','下']]],
  ['線・連桁',[['連桁をつなぐ','beam:join'],['連桁を切る','beam:break'],['連桁を自動に','beam:auto'],['符幹の向きを反転','flipStem'],['トレモロ・連桁','strokes']]]],
 [['反復記号',[['反復開始','repeat:start',g(0xe040)],['反復終了','repeat:end',g(0xe041)],['両反復','routeEdit:both',g(0xe042)],['反復の回数を指定','routeEdit','× n'],['1番括弧','routeEdit:ending:1','⌜1.'],['2番括弧','routeEdit:ending:2','⌜2.'],['3番括弧','routeEdit:ending:3','⌜3.']]],
  ['小節・拍・音型の反復',[['1小節反復','pattern:1',g(0xe500)],['2小節反復','pattern:2',g(0xe501)],['4小節反復','pattern:4',g(0xe502)],['1拍反復','beatPattern:1',g(0xe504)],['2拍反復','beatPattern:2'],['選択音型を直後に反復','figureRepeat'],['全声部の音型を直後に反復','figureRepeat:all']]],
  ['ジャンプ',[['セーニョ','routeEdit:segno',g(0xe047)],['コーダ','routeEdit:coda',g(0xe048)],['To Coda','routeEdit:tocoda'],['Fine','routeEdit:fine'],['D.C.','routeEdit:dacapo:plain'],['D.C. al Fine','routeEdit:dacapo:fine'],['D.C. al Coda','routeEdit:dacapo:coda'],['D.S.','routeEdit:dalsegno:plain'],['D.S. al Fine','routeEdit:dalsegno:fine'],['D.S. al Coda','routeEdit:dalsegno:coda']]],
  ['確認',[['演奏順を見る','route','1 → 2'],['反復を展開して再生','expand'],['前後を聴く','hear']]]],
 [['演奏指示',techniques.filter(t=>!t.startsWith('sul')&&!['slap','pop'].includes(t)).map(t=>[t,'words:'+t])],
  ['速度',[...tempoNames.map(t=>[t,'words:'+t]),['rit.（線）','detail:curve:rit','rit. ┄'],['accel.（線）','detail:curve:accel','accel. ┄'],['速度を数値で指定','tempoMark',g(0xeca5)]]],
  ['テキスト',[['譜表テキスト','words'],['段テキスト','annotation:systemText'],['歌詞','lyric'],['練習番号','rehearsal','Ⓐ'],['楽器変更','changeVoice'],['コード記号','annotation:harmony'],['数字付き低音','annotation:figures']]]],
 [['強弱',['ppp','pp','p','mp','mf','f','ff','fff','sfz','fp','fz','sfp','sf','rf','rfz'].map(t=>[t,'dyn:'+t,()=>dyn(t)])],
  ['強弱線',[['クレッシェンド','wedge:crescendo',g(0xe53e)],['デクレッシェンド','wedge:diminuendo',g(0xe53f)],['その他の強弱記号','pressure','…']]]],
 [['アーティキュレーション',[['スタッカート','art:staccato',g(0xe4a2)],['アクセント','art:accent',g(0xe4a0)],['テヌート','art:tenuto',g(0xe4a4)],['マルカート','art:strong-accent',g(0xe4ac)],['スタッカティッシモ','art:staccatissimo',g(0xe4a6)],['フェルマータ','art:fermata',g(0xe4c0)],['ポルタート','art:detached-legato',g(0xe4b2)]]],
  ['記号の位置',[['記号の位置を自動に','side:art:auto','自動'],['記号を上に','side:art:above','上'],['記号を下に','side:art:below','下']]],
  ['休止',[['ブレス','art:breath-mark',g(0xe4ce)],['カエスーラ','art:caesura',g(0xe4d1)]]],
  ['奏法',[['2音間トレモロ','pair'],['8分トレモロ','tremolo:1',g(0xe220)],['16分トレモロ','tremolo:2',g(0xe221)],['32分トレモロ','tremolo:3',g(0xe222)],['64分トレモロ','tremolo:4',g(0xe223)],['グリッサンド','detail:glide',g(0xe585)],['ポルタメント','portamento'],['アルペジオ','arpeggio',g(0xe63c)],['ヴィブラート','detail:vibrato'],['ハーモニクス','tech:harmonic',g(0xe614)],['開放','tech:open-string','○'],['ミュート（ストップ）','tech:stopped','＋'],['スナップ・ピチカート','tech:snap-pizzicato',g(0xe631)],['左手ピチカート','tech:left-pizzicato'],['slap','words:slap'],['pop','words:pop'],['奏法・倍音の詳細','playingTech']]]],
 [['装飾記号',[['トリル','art:trill',g(0xe566)],['トリル延長線','detail:ornament:trill','tr 〰'],['ターン','art:turn',g(0xe567)],['逆ターン','art:inverted-turn',g(0xe568)],['モルデント','art:mordent',g(0xe56d)],['プラルトリラー','detail:ornament:prall',g(0xe56c)]]],
  ['装飾音',[['短前打音','appoggiatura:eighth',g(0xe560)],['長前打音','appoggiatura:eighth:long',g(0xe562)],['後打音','afterGrace'],['前打音・後打音の列','graceRun']]]],
 [['運弓',[['下げ弓','bow:down-bow',g(0xe610)],['上げ弓','bow:up-bow',g(0xe612)]]],
  ['指番号',[0,1,2,3,4,5,6,7].map(n=>[n+'指','finger:'+n,String(n)])],
  ['弦・ポジション',[['I 弦','string:1'],['II 弦','string:2'],['III 弦','string:3'],['IV 弦','string:4'],['V 弦','string:5'],['VI 弦','string:6'],['ポジション','positionText'],['sul G','words:sul G'],['sul D','words:sul D'],['sul pont.','words:sul pont.'],['sul tasto','words:sul tasto'],['フレット','fret'],['調弦・TAB','tuning']]]],
 [['拍子',[...['2/4','3/4','4/4','5/4','6/4','3/8','6/8','7/8','9/8','12/8','2/2','3/2'].map(t=>[t+' 拍子','meter:'+t,over(...t.split('/'))]),['C（4/4）','meter:common',g(0xe08a)],['アラ・ブレーヴェ','meter:cut',g(0xe08b)],['拍子を作る','customMeter'],['無拍子','freeTime']]],
  ['調号',[['調号なし','key:0','♮'],...[1,2,3,4,5,6,7].map(n=>['♯'+n,'key:'+n]),...[1,2,3,4,5,6,7].map(n=>['♭'+n,'key:'+-n]),['調号を作る','chooseKey']]],
  ['移調',[['実音・記譜音','concertPitch'],['移調','transposition'],['音域','ambitus']]]],
 [['音部記号',[['ト音記号','clef:0',g(0xe050)],['ヘ音記号','clef:1',g(0xe062)],['アルト記号','staffClef:C3',g(0xe05c)],['テノール記号','staffClef:C4'],['打楽器記号','staffClef:percussion',g(0xe069)],['TAB譜','staffClef:TAB',g(0xe06d)],['ト音記号 8va','staffClef:G1',g(0xe053)],['ト音記号 8vb','staffClef:G-1',g(0xe052)],['小節途中の音部・調・拍子','inline']]],
  ['オクターブ線',[['8va','detail:octave:1',g(0xe511)],['8vb','detail:octave:-1',g(0xe51c)],['15ma','detail:octave:2',g(0xe515)],['15mb','detail:octave:-2',g(0xe51d)]]]],
 [['和音に追加',[2,3,4,5,6,7,8].map(n=>[n+'度','chord:'+n]).concat([['追加音を外す','clearChord','−']])],
  ['特殊な音符',[['キュー音符','cue'],['菱形の符頭','head:diamond','◇'],['十字の符頭','head:cross','×'],['スラッシュの符頭','head:slash','／'],['通常の符頭','head:normal','●'],['括弧付きの符頭','parenthesized','(●)'],['ペダル','detail:pedal:sign',g(0xe650)],['ペダル（線）','detail:pedal:line'],['打楽器','drum']]]],
 [['選択と小節操作',[['小節全体を選択','rangeMeasure'],['全小節休符','wholeRest',g(0xe4e3)],['長休符','restGroup',g(0xe4ee)],['前に空の小節','insert','＋ 前'],['後ろに空の小節','insertAfter','後 ＋'],['数を決めて挿入','insertMany','＋ n'],['末尾に追加','append','＋ 末尾'],['小節の分割・結合・削除・コピー','bars'],['練習番号','rehearsal','Ⓐ']]],
  ['縦線',[['通常の縦線','barline:regular',g(0xe030)],['複縦線','barline:light-light',g(0xe031)],['終止線','barline:light-heavy',g(0xe032)],['破線の縦線','barline:dashed',g(0xe036)]]],
  ['配置',[['改段','break:system','↵'],['改ページ','break:page'],['小節幅','format:scale','↔'],['位置を戻す','format:reset'],['ページの行・小節数','pagination']]]],
 [['結の結果と原譜',[['次の要確認へ','check:1'],['前の要確認へ','check:-1'],['原譜と重ねる','view:overlay'],['原譜ルーペ','magnify'],['結の結果・依頼状況','yui'],['まとめて依頼','draftBatch']]]]
];
let built;
export const familySections=k=>(built??=sections())[k];

const kana=/[ぁ-龥ァ-ヶ]/;
export function signButton([label,op,sign],on){
 const face=typeof sign==='function'?sign():sign??esc(label);
 const long=!sign&&(label.length>4||kana.test(label)&&label.length>3);
 return '<button type="button" data-do="'+op+'" class="sign'+(long?' long':'')+(sign==null?' word':'')+(on?' on':'')+'" aria-label="'+esc(label)+'" aria-pressed="'+!!on+'" data-tip="'+esc(label)+'">'+face+'</button>';
}
export const familyTabs=now=>families.map((t,k)=>'<button type="button" data-do="family:'+k+'" class="'+(k===now?'on':'')+'" aria-pressed="'+(k===now)+'">'+t+'</button>').join('');
export const familyList=now=>'<div class="family-list">'+families.map((t,k)=>'<button type="button" data-do="family:'+k+'" class="'+(k===now?'on':'')+'" aria-pressed="'+(k===now)+'"><small>'+String(k+1).padStart(2,'0')+'</small><span>'+t+'</span><b>'+(k===now?'✓':'')+'</b></button>').join('')+'</div>';
