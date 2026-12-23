// The name printed on a part → an instrument of the sound engine. Japanese,
// English, Italian/German abbreviations, transposing instruments and the names
// in the tone picker. Where there is no recording, say what stands in for it.
const flat='(?:b|♭|フラット|-?flat)';
// [pattern, instrument, stroke or '', what stands in (absent: the instrument itself)]
const rows=[
 // ---- Percussion first: a few names contain those of other instruments.
 ['ドラムセット|drum ?set|drum ?kit|^drums?$|^ドラムス?$','kitr','snare'],
 ['(?:低い)?フロアタム|floor ?tom','kitr','low'],['低いタム|low tom','kitr','low'],['中低音タム|中高音タム|mid tom','kitr','mid'],['高いタム|high tom','kitr','high'],
 ['ティンパニ|timpani|^timp|pauken?','timp',''],
 ['バスドラム|大太鼓|bass ?drum|gran ?cassa|^b\\.? ?d\\.?$|grosse trommel','perc','bd'],
 ['締太鼓','perc','sd','小太鼓'],['和太鼓|taiko','perc','bd','大太鼓'],
 ['電子スネア','kitn','snare'],['テナードラム|tenor drum','perc','tom','マレットのトム'],['小太鼓|スネア|snare|side ?drum|^s\\.? ?d\\.?$|caisse claire|kleine trommel|tamburo','perc','sd'],
 ['サイドスティック|クロススティック|side ?stick|\\brim\\b','kitr','cross'],
 ['トムトム|^toms?\\b|tom-?tom','kitr','mid'],['ティンバレス|timbales','kitr','high','ハイタム'],['ボンゴ|bongo','kitr','high','ハイタム'],['コンガ|conga','kitr','mid','ミッドタム'],
 ['開いたハイハット|open hi-?hat','kitr','open'],['ハイハット|hi-?hat','kitr','hat'],
 ['ホイッスル|whistle','fl','','フルート'],['ライドベル|ride bell','kitr','bellr'],['ライド|ride','kitr','ride'],['スプラッシュ|splash','kitr','splash'],
 ['チャイナ|china','kitr','crash','クラッシュシンバル'],['クラッシュ|crash cym','kitr','crash'],
 ['吊り?シンバル|サスペンデッド|sus(?:p|pended)?\\.? ?cym','perc','sus'],['フィンガーシンバル|finger cym','perc','tri','トライアングル'],
 ['シンバル|cymbal|^cym|piatti|becken','perc','crash'],
 ['銅鑼|どら|ゴング|gong|タムタム|tam-?tam','perc','gong'],
 ['トライアングル|triangle|^tri\\b','perc','tri'],['ウィンドチャイム|ツリーチャイム|マークツリー|wind ?chime|mark ?tree|bar ?chime','perc','tree'],
 ['アンビル|anvil|ブレーキドラム|brake ?drum','perc','anvil'],
 ['タンバリン|tambourine|^tamb','kitr','tamb'],['カウベル|cow ?bell','kite','cow'],['アゴゴ|agogo','kite','cow','カウベル'],
 ['手拍子|clap','kitn','clap'],['シェイカー|shaker','kitn','shaker'],['マラカス|maracas?|カバサ|cabasa|レインスティック|スレイベル|sleigh','kitn','shaker','シェイカー'],
 ['ギロ|guiro|ラチェット|ratchet|ヴィブラスラップ|vibraslap','kitn','shaker','シェイカー'],
 ['カスタネット|castanet|クラベス|claves|ウッド ?ブロック|wood ?block|テンプル ?ブロック|temple ?block|スラップスティック|slapstick|むち|whip|木魚|クイーカ|cuica','kitn','rim','リムの音'],
 ['サンダーシート|thunder|ウインドマシン|wind machine','fx','impact','衝撃音'],
 ['打楽器|パーカッション|percussion|^perc|schlagzeug','perc','sd'],
 // ---- Mallets and bells
 ['グロッケン|クロテイル|crotale|glocken|鉄琴|^glk|オルゴール|music box|チェレスタ|celesta','glock','',{'クロテイル|crotale|チェレスタ|celesta|オルゴール|music box':'グロッケンシュピール'}],
 ['チューブラー|tubular|チャイム|^chimes?$|鐘|bells?$','bells',''],
 ['ヴィブラフォン|ビブラフォン|vibraphone|^vib','vib',''],['マリンバ|marimba','vib','','ヴィブラフォン'],['シロフォン|木琴|xylo','vib','','ヴィブラフォン'],
 // ---- Saxophones
 ['ソプリロ|ソプラニーノ ?サ|sopranino sax','ssax','','ソプラノサックス'],['(?:ソプラノ|soprano|^s\\.? ?)[ .]?(?:サックス|サクソ|サキソ|sax)|サクセロ|^s\\.? ?sx','ssax',''],
 ['(?:アルト|alto|^a\\.? ?)[ .]?(?:サックス|サクソ|サキソ|sax)|^a\\.? ?sx','asax',''],['(?:テナー|テノール|tenor|^t\\.? ?)[ .]?(?:サックス|サクソ|サキソ|sax)|^t\\.? ?sx','tsax',''],
 ['(?:コントラバス|サブコントラバス|contrabass|バス|bass)[ .]?(?:サックス|サクソ|サキソ|sax)','bsax','','バリトンサックス'],['(?:バリトン|baritone|bari\\.?|^b\\.? ?)[ .]?(?:サックス|サクソ|サキソ|sax)|^b\\.? ?sx','bsax',''],
 ['サックス|サクソフォ|サキソフォ|saxophone|^sax','asax','','アルトサックス'],
 // ---- Clarinets
 ['コントラアルト|contra-? ?alto','cbcl','','コントラバスクラリネット'],['コントラバス ?クラ|contrabass clar|^cb\\.? ?cl','cbcl',''],['バス ?クラ|bass clar|^b\\.? ?cl(?:\\b|$)|bassklar|clarinetto basso','bcl',''],
 ['バセットホルン|basset','acl','','アルトクラリネット'],['アルト ?クラ|alto clar|^a\\.? ?cl(?:\\b|$)','acl',''],
 ['(?:e'+flat+'|エス|小) ?クラ|e'+flat+'[ -]*clar|clarinet (?:in )?e'+flat+'|^e'+flat+' ?cl|piccolo clar','ecl',''],['(?:d) ?クラ|clarinet in d\\b','ecl','','E♭クラリネット'],
 ['クラリネット|クラ(?=\\d|$)|clarinet|klarinette|^(?:b'+flat+'|a|c)? ?cl(?:\\b|[. \\d]|$)|clarinetto','cl',''],
 // ---- Other woodwinds
 ['ピッコロ ?トランペット|piccolo trumpet','tp','','トランペット'],['ピッコロ|piccolo|^picc?\\b|ottavino|kleine flöte','pic',''],
 ['(?:アルト|バス|コントラバス)フルート|(?:alto|bass|contrabass) flute','fl','','フルート'],['フルート|flute|flöte|flauto|^fl\\b|^fl[. \\d]','fl',''],
 ['リコーダー|recorder|オカリナ|ocarina|尺八|篠笛|ティン','fl','','フルート'],
 ['イングリッシュ ?ホルン|コール ?アングレ|english horn|cor anglais|^e\\.? ?h|corno inglese|オーボエ ?ダモーレ|バリトンオーボエ|ヘッケルフォーン|heckel|d.amore','ob','','オーボエ'],['オーボエ|oboe|^ob\\b|^ob[. \\d]|hautbois','ob',''],
 ['コントラ ?ファゴット|contra ?bassoon|^c\\.? ?bn|kontrafagott|controfagotto|double bassoon','bn','','ファゴット'],['ファゴット|バスーン|bassoon|fagott|^b\\.?sn|^bn\\b|^fg','bn',''],
 ['ハーモニカ|harmonica|アコーディオン|accordion|ハルモニウム|harmonium|バンドネオン|鍵盤ハーモニカ|melodica','organ','','ドローバーオルガン'],['バグパイプ|bagpipe','ob','','オーボエ'],
 // ---- Brass
 ['コルネット|cornet|ビューグル|bugle','tp','','トランペット'],['フリューゲル|flugel|flügel|flghn|フリューゲル','tp','','トランペット'],['バストランペット|bass trumpet','tb','','トロンボーン'],
 ['トランペット|trumpet|trompete|tromba|^tpt?\\b|^tpt?[. \\d]|^tr?p\\b','tp',''],
 ['メロフォン|mellophone|アルトホルン|alto horn|テナーホルン|tenor horn|ワーグナー ?チューバ|wagner','hn','','ホルン'],['ホルン|horn|corno|^hr?n\\b|^hr?n[. \\d]|^hr\\b|^cor\\b','hn',''],
 ['トロンボーン|trombone|posaune|^tb\\b|^tb[. \\d]|^trb|^tbn','tb','',{'ソプラノ|アルト|コントラバス|soprano|alto|contra':'テナートロンボーン'}],
 ['ユーフォ|euphon|^euph?|バリトン(?!オ)|baritone(?: horn)?(?! sax| voice)|^bar\\b','euph','',{'バリトン|baritone|^bar':'ユーフォニアム'}],['スーザ|sousa','tu','','チューバ'],['チューバ|テューバ|tuba|^tu\\b|^tb?a\\b|バス ?ホルン','tu',''],
 // ---- Plucked, before the bowed ones: "エレキベース" is not a contrabass
 ['(?:スラップ|slap)','eslap',''],['エレキ ?ベース|エレクトリック ?ベース|electric bass|bass guitar|ベース ?ギター|^e\\.? ?b(?:ass)?\\.?$|^e\\.? ?bass','ebass',''],
 ['エレキ ?ギター|electric guitar|^e\\.? ?gu?i?t','egc',''],['ギター|guitar|gitarre|chitarra|^gu?t|ウクレレ|ukulele|バンジョー|banjo|マンドリン|mandolin|琴|箏|koto|三味線|リュート|lute','agtr','',{'バンジョー|banjo|マンドリン|mandolin|ウクレレ|ukulele|琴|箏|koto|三味線|リュート|lute':'アコースティックギター'}],
 ['チェンバロ|ハープシコード|harpsichord|cembalo|クラヴィコード|clavinet|クラビネット','clav','',{'チェンバロ|ハープシコード|harpsichord|cembalo|クラヴィコード':'クラビネット'}],
 ['エレクトリック ?ピアノ|エレピ|electric piano|e\\.? ?piano|rhodes','epiano',''],['オルガン|organ|orgel','organ','',{'パイプ|pipe':'ドローバーオルガン'}],
 ['ハープ|harp|arpa|harfe|^hp','harp',''],
 ['ピアノ|piano|klavier|^pn?f?\\b|^pno|キーボード|keyboard|右手|左手','piano',''],['シンセ|synth','slead',''],
 // ---- Strings
 ['ピチカート|pizz','vln1','','ヴァイオリン（ピチカート）'],
 ['(?:独奏|ソロ|solo) ?(?:ヴァイオリン|バイオリン|violin|vn|vln)|(?:ヴァイオリン|バイオリン|violin|vl?n)\\.? ?(?:独奏|ソロ|solo)|フィドル|fiddle','vnsolo',''],
 ['(?:第?[2二] ?|2nd |second )(?:ヴァイオリン|バイオリン|violin|vl?n)|(?:ヴァイオリン|バイオリン|violins?|violino|violine|vl?n|vl)\\.? ?(?:2|ii|ⅱ|二)(?!i)','vln2',''],
 ['(?:第?[1一] ?|1st |first )(?:ヴァイオリン|バイオリン|violin|vl?n)|(?:ヴァイオリン|バイオリン|violins?|violino|violine|vl?n|vl)\\.? ?(?:1|i|ⅰ|一)(?!i)|violins|violini|strings|弦楽|ストリングス','vln1',''],
 ['ヴァイオリン|バイオリン|violin|^vl?n\\b|^vl?n[. ]|geige|violon(?!c)','vnsolo',''],
 ['ヴィオラ|ビオラ|viola|^vl?a\\b|^vl?a[. \\d]|bratsche','vla',''],['チェロ|cello|^vl?c\\b|^vl?c[. \\d]|violoncel','vc',''],
 ['コントラバス|contrabass|double ?bass|string bass|弦バス|kontrabass|contrabbasso|^d\\.? ?b\\b|^cb\\b|^cb[. \\d]|^st\\.? ?b','cb',''],
 // ---- Voices
 ['合唱|コーラス|chorus|choir|chor\\b|voice|vocal|ボーカル|^vo\\b|歌|うた|ソプラノ|soprano|アルト|\\balto\\b|テノール|テナー|tenor|バリトン|baritone|^バス$|^(?:s|a|t|b)$','choir',''],
 ['サイレン|siren','fx','siren'],['^bass$','cb',''],['ベース','ebass','']
].map(([p,...rest])=>[new RegExp(p),...rest]);
const plain=s=>String(s??'').normalize('NFKC').toLowerCase().replace(/[♭]/g,'b').replace(/[_・]/g,' ').replace(/\s+/g,' ').trim();
const cache=new Map();
/** {inst, stroke, pizz, instead} or null. `instead` names what stands in for it. */
export function soundFor(name){
 const key=plain(name);if(cache.has(key))return cache.get(key);
 let hit=null;
 for(const [re,inst,stroke,instead] of rows){
   if(!re.test(key))continue;
   const other=typeof instead==='object'?Object.entries(instead).find(([p])=>new RegExp(p).test(key))?.[1]:instead;
   hit={inst,...(stroke?{stroke}:{}),...(other?{instead:other}:{}),...(/ピチカート|pizz/.test(key)?{pizz:true}:{})};break;
 }
 cache.set(key,hit);return hit;
}
/** A percussion key of General MIDI, as the drum staves of 奏 store it. */
const keys={35:'perc/bd',36:'kitr/kick',37:'kitr/cross',38:'kitr/snare',39:'kitn/clap',40:'kitn/snare',41:'kitr/low',42:'kitr/hat',43:'kitr/low',44:'kitr/hat',45:'kitr/low',46:'kitr/open',47:'kitr/mid',48:'kitr/mid',49:'kitr/crash',50:'kitr/high',51:'kitr/ride',52:'kitr/crash',53:'kitr/bellr',54:'kitr/tamb',55:'kitr/splash',56:'kite/cow',57:'kitr/crash',58:'kitn/shaker',59:'kitr/ride',60:'kitr/high',61:'kitr/mid',62:'kitr/high',63:'kitr/high',64:'kitr/low',65:'kitr/high',66:'kitr/mid',67:'kite/cow',68:'kite/cow',69:'kitn/shaker',70:'kitn/shaker',71:'fl',72:'fl',73:'kitn/shaker',74:'kitn/shaker',75:'kitn/rim',76:'kitn/rim',77:'kitn/rim',78:'kitn/rim',79:'kitn/rim',80:'perc/tri',81:'perc/tri'};
const stand={52:'クラッシュシンバル',58:'シェイカー',60:'ハイタム',61:'ミッドタム',62:'ハイタム',63:'ハイタム',64:'フロアタム',65:'ハイタム',66:'ミッドタム',67:'カウベル',68:'カウベル',69:'シェイカー',70:'シェイカー',71:'フルート',72:'フルート',73:'シェイカー',74:'シェイカー',75:'リムの音',76:'リムの音',77:'リムの音',78:'リムの音',79:'リムの音'};
export function drumFor(k){const [inst,stroke]=(keys[k]??'perc/sd').split('/');return {inst,...(stroke?{stroke}:{}),...(stand[k]?{instead:stand[k]}:{})}}
