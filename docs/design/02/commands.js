'use strict';
// K00 案 02 のコマンド一覧。MuseScore 4 の既定パレット（「さらに表示」を含む）と音符入力ツールバー、
// 既定のキー割り当てを、奏での扱いと合わせて並べる。app.js の act() を後から呼ぶ。
//
// 段階: ''   = 奏で直せる（このモックで動くものは実際に楽譜が変わる）
//       K05 = 奏に入れる（後の段階）
//       MS  = MuseScore で開いて行う
//       自動 = 原譜から自動で決まる

const CMD_CATS = [];
const COMMANDS = [];
// 各行: [名前, 記号, キー, 英語名（検索用）, 実行, 段階]
function cmdGroup(cat, rows) {
  CMD_CATS.push(cat);
  rows.forEach(([name, glyph = '', key = '', en = '', run = null, stage = 'K05']) =>
    COMMANDS.push({ name, glyph, key, en, run, stage, cat }));
}
const A = x => () => act(x);
const SHOW = label => () => toast(`${label}：モックでは表示のみ`);
const atBar = label => () => toast(`第 ${focusBar()} 小節に「${label}」：モックでは表示のみ`);

cmdGroup('奏', [
  ['棚を開く', '奏', '', 'shelf library', A('drawer'), ''],
  ['練習モード', '', 'Alt+Shift+1', 'practice mode', A('mode:practice'), ''],
  ['校訂モード', '', 'Alt+Shift+2', 'correct review mode', A('mode:correct'), ''],
  ['書き込みモード', '', 'Alt+Shift+3', 'ink annotate mode', A('mode:ink'), ''],
  ['次の要確認へ', '', ']', 'next review', () => { gotoReview(1); render(); }, ''],
  ['前の要確認へ', '', '[', 'previous review', () => { gotoReview(-1); render(); }, ''],
  ['原譜に合わせる（提案を採用）', '', '', 'accept', A('rev:accepted'), ''],
  ['保留にする', '', '', 'hold', A('rev:held'), ''],
  ['この小節を結に依頼する', '', '', 'yui request measure', () => act('req:add:' + focusBar()), ''],
  ['結にまとめて依頼する', '', '', 'yui batch send', A('batch'), ''],
  ['原譜どおりに配置', '', '', 'page view', A('layout:page'), ''],
  ['小節で組む', '', '', 'reflow continuous view', A('layout:reflow'), ''],
  ['1 行の小節数 1 / 2 / 3 / 4 / 6', '', '', 'measures per line', A('layout:reflow'), ''],
  ['行頭に音部記号と調号を補う', '', '', 'line start clef key', A('toggle:prefix'), ''],
  ['行頭に拍子記号も補う', '', '', 'line start time signature', A('toggle:prefixTime'), ''],
  ['原譜だけ表示', '', '', 'original layer', A('layer:orig'), ''],
  ['原譜と編集譜を重ねる', '', '', 'overlay', A('layer:overlay'), ''],
  ['編集譜だけ表示', '', '', 'edit score layer', A('layer:edit'), ''],
  ['原譜と編集譜を上下に並べる', '', '', 'stack compare', A('layer:stack'), ''],
  ['書き込みの表示', '', '', 'ink visibility', A('toggle:showInk'), ''],
  ['再生 / 停止', '▶', 'Space', 'play', A('play'), ''],
  ['反復範囲を選ぶ', '', '', 'loop range', A('pick'), ''],
  ['メトロノーム', '', '', 'metronome click', A('toggle:metro'), ''],
  ['録音', '●', '', 'record take', null, 'K07'],
  ['小節番号・練習番号へ移動', '', 'Ctrl+F', 'go to measure rehearsal', null, 'K04'],
  ['取り消し', '', 'Ctrl+Z', 'undo', A('undo'), ''],
  ['やり直し', '', 'Ctrl+Shift+Z', 'redo', A('redo'), ''],
  ['MuseScore で開く（浄書・パート譜・印刷）', '', '', 'open in musescore', null, 'K08'],
  ['MusicXML を書き出す', '', '', 'export musicxml', null, 'K05'],
  ['書き込み付き原譜 PDF を書き出す', '', '', 'export pdf annotations', null, 'K04'],
  ['綴で曲のノートを開く', '', '', 'tsuzuri notes', null, 'K10']
]);

cmdGroup('音符入力', [
  ['音符入力モード', '', 'N', 'note input', SHOW('音符入力モード')],
  ['64 分音符', '𝅘𝅥𝅱', '1', '64th', A('dur:0.0625'), ''],
  ['32 分音符', '𝅘𝅥𝅰', '2', '32nd', A('dur:0.125'), ''],
  ['16 分音符', '𝅘𝅥𝅯', '3', '16th', A('dur:0.25'), ''],
  ['8 分音符', '♪', '4', 'eighth', A('dur:0.5'), ''],
  ['4 分音符', '♩', '5', 'quarter', A('dur:1'), ''],
  ['2 分音符', '𝅗𝅥', '6', 'half', A('dur:2'), ''],
  ['全音符', '𝅝', '7', 'whole', A('dur:4'), ''],
  ['倍全音符', '𝅜', '8', 'breve double whole'],
  ['ロンガ', '', '9', 'longa'],
  ['付点', '.', '.', 'dot augmentation', A('dot'), ''],
  ['複付点', '..', '', 'double dot'],
  ['休符', '𝄽', '0', 'rest', A('rest'), ''],
  ['音価を半分に', '', 'Q', 'halve duration'],
  ['音価を倍に', '', 'W', 'double duration'],
  ['2 連符', '2', 'Ctrl+2', 'duplet tuplet'],
  ['3 連符', '3', 'Ctrl+3', 'triplet tuplet'],
  ['4 連符', '4', 'Ctrl+4', 'quadruplet tuplet'],
  ['5 連符', '5', 'Ctrl+5', 'quintuplet tuplet'],
  ['6 連符', '6', 'Ctrl+6', 'sextuplet tuplet'],
  ['7 連符', '7', 'Ctrl+7', 'septuplet tuplet'],
  ['8 連符', '8', 'Ctrl+8', 'octuplet tuplet'],
  ['9 連符', '9', 'Ctrl+9', 'nonuplet tuplet'],
  ['連符（その他の比）', '', '', 'other tuplet'],
  ['向きの反転', '⇅', 'X', 'flip direction stem'],
  ['符頭の左右反転', '', 'Shift+X', 'mirror notehead', null, 'MS'],
  ['タイ', '‿', 'T', 'tie'],
  ['スラー', '⌒', 'S', 'slur'],
  ['声部 1', '', 'Ctrl+Alt+1', 'voice 1'],
  ['声部 2', '', 'Ctrl+Alt+2', 'voice 2'],
  ['声部 3', '', 'Ctrl+Alt+3', 'voice 3'],
  ['声部 4', '', 'Ctrl+Alt+4', 'voice 4'],
  ['和音に音を足す', '', 'Shift+A〜G', 'add note chord'],
  ['上に音程を足す', '', 'Alt+1〜9', 'add interval above'],
  ['挿入モード', '', 'Ctrl+I', 'insert mode'],
  ['リピッチ', '', 'Ctrl+Shift+I', 're-pitch'],
  ['選択を繰り返す', '', 'R', 'repeat selection'],
  ['小節を挿入', '', 'Ins', 'insert measure'],
  ['小節を末尾に追加', '', 'Ctrl+B', 'append measure'],
  ['小節を分割 / 結合', '', '', 'split join measure'],
  ['長休符（指定小節休み）', '', '', 'multi measure rest 長休符 2小節休み 小節休み'],
  ['全休符を入れる', '', 'Ctrl+Shift+Del', 'full measure rest'],
  ['コピー / 貼り付け', '', 'Ctrl+C / V', 'copy paste']
]);

cmdGroup('音高', [
  ['半音上げる', '↑', '↑', 'pitch up semitone', A('semi:1'), ''],
  ['半音下げる', '↓', '↓', 'pitch down semitone', A('semi:-1'), ''],
  ['全音階で上げる', '', 'Alt+Shift+↑', 'diatonic up', A('diat:1'), ''],
  ['全音階で下げる', '', 'Alt+Shift+↓', 'diatonic down', A('diat:-1'), ''],
  ['オクターブ上げる', '', 'Ctrl+↑', 'octave up', A('oct:1'), ''],
  ['オクターブ下げる', '', 'Ctrl+↓', 'octave down', A('oct:-1'), ''],
  ['異名同音に書き換える', '', 'J', 'enharmonic respell', A('respell'), ''],
  ['8va（オクターブ上）', '8va', '', 'ottava alta 8va', atBar('8va')],
  ['8vb（オクターブ下）', '8vb', '', 'ottava bassa 8vb', atBar('8vb')],
  ['15ma（2 オクターブ上）', '15ma', '', 'quindicesima alta 15ma', atBar('15ma')],
  ['15mb（2 オクターブ下）', '15mb', '', 'quindicesima bassa 15mb', atBar('15mb')],
  ['音域（アンビトゥス）', '', '', 'ambitus', null, 'MS'],
  ['移調', '', '', 'transpose'],
  ['実音 / 記譜音の切り替え', '', '', 'concert pitch'],
  ['A〜G で音名入力', '', 'A〜G', 'note name entry']
]);

cmdGroup('臨時記号', [
  ['フラット', '♭', '-', 'flat', A('acc:flat'), ''],
  ['ナチュラル', '♮', '=', 'natural', A('acc:natural'), ''],
  ['シャープ', '♯', '+', 'sharp', A('acc:sharp'), ''],
  ['ダブルシャープ', '𝄪', '', 'double sharp'],
  ['ダブルフラット', '𝄫', '', 'double flat'],
  ['臨時記号なし', '', '', 'no accidental', A('acc:none'), ''],
  ['括弧付き臨時記号（注意喚起）', '(♮)', '', 'courtesy cautionary parentheses accidental'],
  ['微分音の臨時記号', '', '', 'microtonal quarter tone', null, 'MS']
]);

cmdGroup('音部記号', [
  ['ト音記号', '𝄞', '', 'treble clef G', atBar('ト音記号')],
  ['ト音記号 8va 上', '𝄞⁸', '', 'treble 8va alta', atBar('ト音記号 8va 上')],
  ['ト音記号 15ma 上', '𝄞¹⁵', '', 'treble 15ma alta', atBar('ト音記号 15ma 上')],
  ['ト音記号 8vb 下（テノール声部）', '𝄞₈', '', 'treble 8vb bassa', atBar('ト音記号 8vb 下')],
  ['アルト記号', '𝄡', '', 'alto clef C3 viola', atBar('アルト記号')],
  ['テノール記号', '𝄡', '', 'tenor clef C4', atBar('テノール記号')],
  ['ヘ音記号', '𝄢', '', 'bass clef F', atBar('ヘ音記号')],
  ['ヘ音記号 8vb 下', '𝄢₈', '', 'bass 8vb', atBar('ヘ音記号 8vb 下')],
  ['ヘ音記号 8va 上', '𝄢⁸', '', 'bass 8va', atBar('ヘ音記号 8va 上')],
  ['打楽器記号', '𝄥', '', 'percussion clef', null, 'MS'],
  ['TAB 譜', 'TAB', '', 'tablature', null, 'MS']
]);

const KEYS = [
  ['♯1', 'ト長調 / ホ短調', 'G major E minor'], ['♯2', 'ニ長調 / ロ短調', 'D major B minor'], ['♯3', 'イ長調 / 嬰ヘ短調', 'A major F# minor'],
  ['♯4', 'ホ長調 / 嬰ハ短調', 'E major C# minor'], ['♯5', 'ロ長調 / 嬰ト短調', 'B major G# minor'], ['♯6', '嬰ヘ長調 / 嬰ニ短調', 'F# major D# minor'],
  ['♯7', '嬰ハ長調 / 嬰イ短調', 'C# major A# minor'], ['♭1', 'ヘ長調 / ニ短調', 'F major D minor'], ['♭2', '変ロ長調 / ト短調', 'Bb major G minor'],
  ['♭3', '変ホ長調 / ハ短調', 'Eb major C minor'], ['♭4', '変イ長調 / ヘ短調', 'Ab major F minor'], ['♭5', '変ニ長調 / 変ロ短調', 'Db major Bb minor'],
  ['♭6', '変ト長調 / 変ホ短調', 'Gb major Eb minor'], ['♭7', '変ハ長調 / 変イ短調', 'Cb major Ab minor']
];
cmdGroup('調号', [
  ['調号なし（ハ長調 / イ短調）', '♮', '', 'C major A minor key signature', atBar('調号なし')],
  ...KEYS.map(([g, ja, en]) => [`${ja}（${g}）`, g, '', en + ' key signature', atBar(ja)]),
  ['無調（調号を使わない）', '×', '', 'open atonal key'],
  ['調号を作る', '', '', 'custom key signature', null, 'MS']
]);

cmdGroup('拍子記号', [
  ...['2/4', '3/4', '4/4', '5/4', '6/4', '3/8', '4/8', '5/8', '6/8', '7/8', '9/8', '12/8', '2/2', '3/2']
    .map(x => [`${x} 拍子`, x, '', x + ' time signature', atBar(`${x} 拍子`)]),
  ['C（4/4）', '𝄴', '', 'common time', atBar('C')],
  ['¢（アラ・ブレーヴェ）', '𝄵', '', 'cut time alla breve', atBar('¢')],
  ['拍子を作る（変拍子・追加拍子）', '', '', 'custom additive time signature']
]);

cmdGroup('テンポ', [
  ...[['♩', '4 分'], ['𝅗𝅥', '2 分'], ['♪', '8 分'], ['𝅗𝅥.', '付点 2 分'], ['♩.', '付点 4 分'], ['♪.', '付点 8 分']]
    .map(([g, ja]) => [`メトロノーム記号 ${ja}音符 = 80`, `${g}=80`, 'Alt+Shift+T', 'metronome tempo marking', atBar(`${g}=80`)]),
  ...['Grave', 'Largo', 'Lento', 'Larghetto', 'Adagio', 'Andante', 'Andantino', 'Moderato', 'Allegretto', 'Allegro', 'Vivace', 'Presto', 'Prestissimo']
    .map(x => [x, x, '', x.toLowerCase() + ' tempo', atBar(x)]),
  ...[['♩ = ♩.', '4 分 = 付点 4 分'], ['♩. = ♩', '付点 4 分 = 4 分'], ['𝅗𝅥 = ♩', '2 分 = 4 分'], ['♩ = 𝅗𝅥', '4 分 = 2 分'], ['♪ = ♪', '8 分 = 8 分'], ['♩ = ♪', '4 分 = 8 分']]
    .map(([g, ja]) => [`拍の置き換え ${ja}`, g, '', 'metric modulation', atBar(g)]),
  ['rit.（線）', 'rit.', '', 'ritardando line'],
  ['accel.（線）', 'accel.', '', 'accelerando line'],
  ['a tempo', 'a tempo', '', 'a tempo'],
  ['Tempo primo', 'Tempo I', '', 'tempo primo']
]);

cmdGroup('強弱記号', [
  ...['ppp', 'pp', 'p', 'mp', 'mf', 'f', 'ff', 'fff', 'fp', 'pf', 'sf', 'sfz', 'sff', 'sffz', 'sfp', 'rfz', 'rf', 'fz']
    .map(d => [d, d, '', 'dynamic ' + d, A('dyn:' + d), '']),
  ['cresc.（線）', 'cresc.', '', 'crescendo line'],
  ['dim.（線）', 'dim.', '', 'diminuendo line'],
  ['クレッシェンド（松葉）', '<', '<', 'crescendo hairpin'],
  ['デクレッシェンド（松葉）', '>', '>', 'decrescendo diminuendo hairpin'],
  ['強弱記号を入力', '', 'Ctrl+D', 'dynamic text']
]);

cmdGroup('アーティキュレーション', [
  ['スラー', '⌒', 'S', 'slur'],
  ['アクセント', '>', 'Shift+V', 'accent', A('art:accent'), ''],
  ['スタッカート', '·', 'Shift+S', 'staccato', A('art:staccato'), ''],
  ['スタッカーティッシモ', '▾', '', 'staccatissimo'],
  ['テヌート', '–', 'Shift+N', 'tenuto', A('art:tenuto'), ''],
  ['ポルタート（ルーレ）', '-·', '', 'portato louré'],
  ['マルカート', '^', 'Shift+O', 'marcato'],
  ['アクセント＋スタッカート', '>·', '', 'accent staccato'],
  ['マルカート＋スタッカート', '^·', '', 'marcato staccato'],
  ['マルカート＋テヌート', '^–', '', 'marcato tenuto'],
  ['スタッカーティッシモ（線）', 'ˈ', '', 'staccatissimo stroke'],
  ['スタッカーティッシモ（楔）', '▼', '', 'staccatissimo wedge'],
  ['ストレス', 'ˌ', '', 'stress'],
  ['テヌート＋アクセント', '–>', '', 'tenuto accent'],
  ['アンストレス', '◡', '', 'unstress'],
  ['開放', '○', '', 'open'],
  ['ミュート（ストップ）', '+', '', 'muted stopped'],
  ['ハーモニクス', '°', '', 'harmonic'],
  ['アップボウ', 'V', '', 'up bow', A('art:upbow'), ''],
  ['ダウンボウ', '⊓', '', 'down bow', A('art:downbow'), ''],
  ['スナップ・ピチカート', 'ᑰ', '', 'snap bartok pizzicato'],
  ['左手ピチカート', '+', '', 'left hand pizzicato']
]);

cmdGroup('装飾', [
  ['トリル', 'tr', '', 'trill'],
  ['トリル（線）', 'tr~~', '', 'trill line'],
  ['ターン', '∽', '', 'turn'],
  ['逆ターン', '∽̸', '', 'inverted turn'],
  ['モルデント', '𝆖', '', 'mordent'],
  ['プラルトリラー（短いトリル）', '𝆗', '', 'short trill pralltriller'],
  ['トレモロ・ピッキング（線）', '', '', 'tremolo bar'],
  ['アップ・プラル / ダウン・プラル', '', '', 'upprall downprall prallprall', null, 'MS']
]);

cmdGroup('ブレスと休止', [
  ['フェルマータ', '𝄐', '', 'fermata'],
  ['短いフェルマータ', '', '', 'short fermata'],
  ['長いフェルマータ', '', '', 'long fermata'],
  ['ブレス', '’', '', 'breath mark'],
  ['カエスーラ', '//', '', 'caesura']
]);

cmdGroup('装飾音', [
  ['短前打音（アッチャカトゥーラ）', '𝆔', '/', 'acciaccatura grace'],
  ['長前打音（アッポジャトゥーラ）', '𝆕', '', 'appoggiatura grace'],
  ['16 分の前打音', '', '', 'grace 16th'],
  ['32 分の前打音', '', '', 'grace 32nd'],
  ['後打音', '', '', 'grace note after']
]);

cmdGroup('線・アルペジオ・トレモロ', [
  ['グリッサンド', '╱', '', 'glissando'],
  ['アルペジオ', '⌇', '', 'arpeggio'],
  ['トレモロ 8 分（単音）', '/', '', 'tremolo eighth'],
  ['トレモロ 16 分（単音）', '//', '', 'tremolo 16th'],
  ['トレモロ 32 分（単音）', '///', '', 'tremolo 32nd'],
  ['2 音間のトレモロ', '', '', 'two note tremolo'],
  ['ヴィブラート（線）', '∿', '', 'vibrato line'],
  ['線（直線・矢印）', '—', '', 'line arrow', null, 'MS'],
  ['括弧（縦）', '[', '', 'bracket', null, 'MS']
]);

cmdGroup('符頭', [
  ['通常の符頭', '●', '', 'normal notehead'],
  ['ハーモニクスの符頭（菱形）', '◇', '', 'diamond harmonic notehead'],
  ['十字の符頭', '×', '', 'cross x notehead'],
  ['括弧付きの符頭', '(●)', '', 'parenthesized notehead'],
  ['スラッシュ', '/', '', 'slash notation', null, 'MS']
]);

cmdGroup('運指・弦', [
  ...['0', '1', '2', '3', '4'].map(x => [`指番号 ${x}`, x, '', 'fingering ' + x]),
  ...['I', 'II', 'III', 'IV'].map(x => [`弦番号 ${x}`, x, '', 'string number ' + x]),
  ['ポジション（Pos.）', 'Pos.', '', 'position'],
  ['自分の運指は書き込みで', '✎', '', 'ink fingering stamp', A('mode:ink'), '']
]);

cmdGroup('テキスト', [
  ['譜表テキスト', 'Abc', 'Ctrl+T', 'staff text'],
  ['段テキスト', 'Abc', 'Ctrl+Shift+T', 'system text'],
  ['発想標語', 'dolce', 'Ctrl+E', 'expression text'],
  ['リハーサルマーク', '[B1]', 'Ctrl+M', 'rehearsal mark'],
  ['楽器を変更', '', '', 'change instrument', null, 'MS'],
  ['譜表テキストの線（Staff ┐）', '', '', 'staff text line'],
  ['段テキストの線（System ┐）', '', '', 'system text line'],
  ['legato', 'legato', '', 'legato'],
  ['pizz.', 'pizz.', '', 'pizzicato'],
  ['arco', 'arco', '', 'arco'],
  ['tremolo', 'trem.', '', 'tremolo text'],
  ['mute（con sord.）', 'con sord.', '', 'mute con sordino'],
  ['open（senza sord.）', 'senza sord.', '', 'open senza sordino'],
  ['harmonics', 'harm.', '', 'harmonics'],
  ['normal（ord.）', 'ord.', '', 'normal ordinario'],
  ['distort', 'distort', '', 'distort', null, 'MS'],
  ['overdrive', 'overdrive', '', 'overdrive', null, 'MS'],
  ['jazz tone', 'jazz tone', '', 'jazz tone', null, 'MS'],
  ['歌詞', '', 'Ctrl+L', 'lyrics', null, 'MS'],
  ['コード記号', 'C7', 'Ctrl+K', 'chord symbol', null, 'MS'],
  ['数字付き低音', '', 'Ctrl+G', 'figured bass', null, 'MS']
]);

cmdGroup('鍵盤', [
  ['ペダル（線）', '𝆮', '', 'pedal line', null, 'MS'],
  ['ペダル記号 / 離す', '𝆮 *', '', 'pedal mark release', null, 'MS'],
  ['右手 / 左手（m.d. / m.s.）', '', '', 'right hand left hand', null, 'MS']
]);

cmdGroup('繰り返しとジャンプ', [
  ['1 小節の反復', '𝄎', '', 'measure repeat'],
  ['2 小節の反復', '𝄏', '', 'two measure repeat'],
  ['セーニョ', '𝄋', '', 'segno'],
  ['コーダ', '𝄌', '', 'coda'],
  ['Fine', 'Fine', '', 'fine'],
  ['To Coda', 'To Coda', '', 'to coda'],
  ['D.C.', 'D.C.', '', 'da capo'],
  ['D.C. al Fine', 'D.C. al Fine', '', 'da capo al fine'],
  ['D.C. al Coda', 'D.C. al Coda', '', 'da capo al coda'],
  ['D.S.', 'D.S.', '', 'dal segno'],
  ['D.S. al Fine', 'D.S. al Fine', '', 'dal segno al fine'],
  ['D.S. al Coda', 'D.S. al Coda', '', 'dal segno al coda'],
  ['反復の始まり', '𝄆', '', 'start repeat'],
  ['反復の終わり', '𝄇', '', 'end repeat'],
  ['反復の終わりと始まり', '𝄇𝄆', '', 'end start repeat'],
  ['1 番括弧', '1.', '', 'volta first ending'],
  ['2 番括弧', '2.', '', 'volta second ending'],
  ['2 番括弧（開き）', '2.', '', 'volta second ending open'],
  ['3 番括弧', '3.', '', 'volta third ending'],
  ['反復を展開して再生', '', '', 'play repeats', null, 'K05']
]);

cmdGroup('縦線', [
  ['通常の縦線', '|', '', 'single barline'],
  ['複縦線', '‖', '', 'double barline'],
  ['終止線', '𝄂', '', 'final barline'],
  ['破線の縦線', '┆', '', 'dashed barline'],
  ['点線の縦線', '⋮', '', 'dotted barline'],
  ['反復の始まり（縦線）', '𝄆', '', 'start repeat barline'],
  ['反復の終わり（縦線）', '𝄇', '', 'end repeat barline'],
  ['両反復（縦線）', '𝄇𝄆', '', 'end start repeat barline'],
  ['短い縦線', 'ˈ', '', 'tick barline'],
  ['太い縦線', '┃', '', 'heavy barline'],
  ['太い複縦線', '┃┃', '', 'heavy double barline']
]);

cmdGroup('レイアウト', [
  ['改段', '⏎', 'Enter', 'system break', null, '自動'],
  ['改ページ', '', 'Ctrl+Enter', 'page break', null, '自動'],
  ['セクションの区切り', '', '', 'section break', null, 'MS'],
  ['段をまとめる（改段しない）', '', '', 'keep measures on same system', null, 'MS'],
  ['譜表の間隔（下に広げる）', '↕', '', 'staff spacer down', null, 'MS'],
  ['譜表の間隔（上に広げる）', '↕', '', 'staff spacer up', null, 'MS'],
  ['譜表の間隔（固定）', '', '', 'staff spacer fixed', null, 'MS'],
  ['水平フレーム', '↔', '', 'horizontal frame', null, 'MS'],
  ['縦フレーム', '', '', 'vertical frame', null, 'MS'],
  ['テキストフレーム', 'A', '', 'text frame', null, 'MS'],
  ['小節の幅を狭める / 広げる', '', '{ / }', 'layout stretch', null, 'MS'],
  ['位置を戻す', '', 'Ctrl+R', 'reset positions', null, 'MS'],
  ['ページ設定・スタイル', '', '', 'page settings style', null, 'MS'],
  ['パート譜', '', '', 'parts', null, 'MS'],
  ['ミキサー・音源', '', 'F10', 'mixer sound', null, 'MS']
]);
