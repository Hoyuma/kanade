// What an AI needs to know to write well with these tools. Read by topic.
import {artsOf,instruments} from '../engine/library.mjs';
import {schema} from '../engine/patch.mjs';
import {nameOf} from '../engine/notation.mjs';
import {pitchChoices} from '../engine/notate.mjs';
const families=()=>Object.entries(Object.groupBy(Object.entries(instruments),([,i])=>i.family)).map(([f,l])=>f+'\n'+l.map(([id,i])=>'  '+id+' '+i.name+(i.strokes?'　'+Object.keys(i.strokes).join(' '):'　'+i.range.map(m=>nameOf(m)).join('〜')+'　'+(i.synth||i.patch?'合成　':i.shift?'近い楽器の録音から作る　':'')+(i.synth?'':'奏法 '+artsOf(i).join(' ')))).join('\n')).join('\n');
export const ensembles={
 'EDM':['kitn','sbass','sub','saws','pluck','stab','spad','fx'],'ダブステップ':['kitd','wobble','growl','sub','saws','spad','stab','fx'],'ロック':['kitr','ebass','egd','egl','egc','organ'],'フュージョン':['kitr','eslap','epiano','egc','egl','synbr','organ'],
 'シンセウェーブ':['kitn','sbass','spad','slead','synbr','bell'],'ローファイ':['kitl','ebass','epiano','egc','spad','fx'],'ドラムンベース':['kitn','reese','sub','spad','stab','pluck','fx'],'ハイブリッド映画音楽':['kitd','fx','sub','reese','spad','pluck','boom','braam','riser','choir','hn','tp','tb','tu','timp','perc','vln1','vln2','vla','vc','cb'],
 'ロック（録音）':['rkit','rbass','rgd','rgl','rgc'],'バンドとオーケストラ':['rkit','rbass','rgd','rgl','hn','tp','tb','timp','perc','vln1','vln2','vla','vc','cb'],'ピアノ独奏':['piano'],'弦楽四重奏':['vln1','vln2','vla','vc'],'弦楽合奏':['vln1','vln2','vla','vc','cb'],
 '木管五重奏':['fl','ob','cl','hn','bn'],'金管合奏':['tp','hn','tb','tu'],
 '金管八重奏':['tp','hn','tb','euph','tu'],'サクソフォン四重奏':['ssax','asax','tsax','bsax'],
 '吹奏楽':['pic','fl','ob','ecl','cl','acl','bcl','bn','asax','tsax','bsax','hn','tp','tb','euph','tu','cb','timp','perc','glock'],
 'オーケストラ':['fl','ob','cl','bn','hn','tp','tb','tu','timp','perc','harp','vln1','vln2','vla','vc','cb'],
 '映画音楽':['fl','ob','cl','bn','hn','tp','tb','tu','timp','perc','harp','piano','choir','pad','pulse','boom','braam','riser','vnsolo','vln1','vln2','vla','vc','cb']};
// One card for each stage of the work: what to use now, and when to go on.
export const stages={
 idea:()=>`構想。決めるのは、長さ・調・テンポ・区間と盛り上がり（0〜10）・4小節ほどの動機・編成。
piece action=start text に key・tempo・section（ねらい付き）・motif・part を書く。書き方は topic=text。編成の型は ensemble、楽器の音域と奏法は topic=instruments。型は film electronic orchestration。
雰囲気が曖昧でも決めて始め、方針を1〜2文で伝える。
終わり　区間ごとの役割が一言で言え、動機が歌える。→ draft`,
 draft:()=>`骨格。全区間に、主旋律・低音・和音だけを write する。
和音の配置は shape op=voice args={"chords":"Dm | Bb/D","parts":["vc","vla","vln2"],"from":1}（案が返る。直して write）。
見る　inspect look=["harmony"]、listen。
終わり　旋律が通り、低音が動き、区間に差がある。versions name を付ける。→ layers`,
 layers:()=>`重ね。区間ごとに主役1つ、対旋律は1つまで。詳しくは topic=orchestration。
shape op=copy select={"parts":["vln1"],"from":9,"to":16} args={"part":"fl","semitones":12,"art":"leg"}／transpose／thin／arpeggiate／voicing args={"how":"open"}／repeat args={"value":0.25}（刻み）／gliss。
主役を決めて書く　shape op=direct args={"text":"lead 9-16 hn"}。書かないと、高さ・動き・強さから推定する。
見る　inspect look=["harmony","balance"]。終わり　頂点の前が薄く、主役が隠れない。→ express`,
 express:()=>`表情。音符は変えず、弾き方だけを決める。規則（フレーズの山・緊張・長短）と、互いに聴き合う合奏は、何もしなくても入っている。足すのは、曲のねらいがある所だけ。
強弱の大きな流れ　shape op=dynamics args={"points":[[9,"p"],[15,"f"],[17,"mp"]]}、重ねるなら op=curve args={"how":"add","points":[[9,0],[13,12],[17,0]]}。
奏法　歌う線は op=art args={"art":"leg"} か & のスラー。刻みは spic・stac。
指示　op=direct args={"text":"…"}。行は
 play 9-16 [パート,…] phrase=1.6（強弱の山）rubato=1.2（テンポの揺れ）final=1（終わりの伸びと間）tension contrast meter lead=10（主役の先行ms）spread=14（奏者のずれms）legato glide=0.3（音程の滑り。普通は 0。ポルタメントが欲しい所だけ）gap swing=1.8 grid=8 push=10 tune vibrato vary／録音の選び方 even bright dots（topic=living）
 lead 9-16 hn／phrase vln1 9 13.5 17（フレーズの始まり）／flow 15.5-17 1>0.8（速さの倍率）／flow 16.75 hold=0.4（止まる秒数）／drop play 9
テンポの揺れは控えめから。大きな揺れは、ない方がましなことがある。ドラムのある所は自動では揺れない。
1音だけ　op=play args={"push":-10,"vel":80}。理由は inspect why={"part":"vln1","bar":9}。
見る　inspect look=["timing","dynamics","articulation","phrase"]。終わり　意図しない指摘がなく、頂点が1つ。→ finish`,
 finish:()=>`仕上げ。席・遠近・響きは初期値で入っている。直すのは1〜3 dB。項目は topic=mix。
mix vln1 gain=1.5 wet=1.1／master target=-16 hall=2.3 は write で。群は shape op=direct args={"text":"bus drums rkit para=0.5 sat=0.2 comp=-22"}（para 並列の圧縮、sat 温かい歪み）。ギターの歪みは mix … grit=-1〜1。
頂点の前の空白　op=cut at=25 gap=0.5。衝撃音の下を空けるには mix … duck=0.5（kick と impact に合わせて沈む）。
見る　listen、inspect look=["balance","space","integrity"]。終わり　主役が埋もれず、割れない。→ review`,
 review:()=>`検査と聴き比べ。
1 inspect（全部）。意図どおりのものは残す。指摘ゼロは目標ではない。
2 compare a=前の版 b=今の版 clip:true from to で、表情なし・前・今の3つの WAV。同じ音量なので、大きい方が良く聞こえる誤りがない。
3 同じ所の直しは3回まで。数値がほとんど変わらなくなったら止める。
4 利用者に WAV の場所と、ねらいと、聴いてほしい所を2つまで伝える。測ったことと、耳でしか決められないことを分けて言う。
5 よいと言われたら piece action=done。奏が閉じていれば、画面を出さずに起動して仕上げの音をスマホへ送り、終わると自動で閉じる。sending が starting・working なら action=send で done になるまで見届け、error・login ならその理由を伝える。利用者が開いている奏は閉じない。
戻す　versions restore version=N parts=["hn"] from=9 to=16（一部だけも可）。`
};
export const topics={
 about:()=>`曲の情報・表紙・タグの候補。piece action=about piece=… about={…}。about を省くと、今の内容と、今あるタグの名前（existingTags）を読む。版は増えない。
項目　composer 作曲、arranger 編曲、band 編成（弦楽四重奏 など）、event 演奏会、level 難度 1〜5 の整数、tempoNote 目標テンポ・時間、publisher 出版・出典、memo メモ（500字）。ほかは120字まで。
分かっていることだけを書く。作曲者や出典を推測で埋めない。利用者が書いた欄は変わらず、案として横に出る。利用者が選ぶ。
tags　[{"name":"静かな曲","why":"弱い音が多く、ゆっくり"}]。候補として出て、利用者が選んだものだけ付く。先に existingTags を読み、同じ意味のものがあればその名前を使う。新しい名前は本当に要るときだけ。1曲3つほど。
cover　表紙の SVG の文字列。横16：縦10、viewBox="0 0 160 100"（違う比は、切らずに収めて余白が付く）。大事な形は端から8以上内側に置く。曲の情景を、大きな形と少ない色で。小さく表示されるので細かくしない。題名は奏が下に出すので、文字は入れない。
使える要素　svg g defs path rect circle ellipse line polyline polygon linearGradient radialGradient stop clipPath。塗りは色か url(#id)。style・class・画像・リンク・動き・文字は使えない。30000字まで。
pdf　PDF の楽譜から作った曲なら、その PDF のこの PC での場所（例　C:\\\\楽譜\\\\曲.pdf）。中身を変えずに曲と一緒にしまい、1ページ目が表紙になる。利用者が渡した PDF だけにする。
渡さなくても、奏が冒頭の譜面を表紙にする。頼まれたときと、曲を仕上げたときに作る。`,
 paper:()=>`移調楽器と、総譜・パート譜の書き出し。
・write・read・画面の打ち込みは、いつも実音。移調は印刷と MusicXML だけに効く。B♭クラリネットの旋律も、鳴る高さで書く。
・ふつうの読み方は決まっている。クラリネット B♭、E♭・アルト E♭、バス B♭（1オクターブ高いト音）、サックス S=B♭ A=E♭ T=B♭ Bar=E♭、ホルン F、トランペット B♭、ピッコロ・グロッケン・コントラバス・ギター・ベースはオクターブ。ユーフォニアムは実音のヘ音記号。
・奏者に合わせて変えるときは part の行で　part tp pitch=C ／ part euph pitch=Bb8 clef=g（ト音の B♭ 譜）／ part cl abbr=Cl.1。pitch= だけ書くと元に戻る。使える値　${pitchChoices.map(c=>c.id+' '+c.name).join('、')}。clef は g f c（アルト）t（テノール）gf（大譜表）。
・ほかに譜面だけに出るもの　by 作曲者名／tempo 1 120 Allegro のように速さの後ろに言葉／音の印 &（スラー）。スラーを1つも付けないと {leg} の続きから自動で付く。練習記号は section の区切りから A、B、C。
layout の項目　what score|part|parts|all、part、parts、size A4|A3|B4|B5、wide（横）、pitch written|concert、staff 五線の高さ mm 2〜9、marks letters|names|bars|none、numbers system|all、slurs auto|marked|none、cues（長い休みの後の合図）、start right|left|none（1ページ目の位置）、one（全パートを1つに）、double（両面用）。
確かめ方　see kind=page layout={"what":"part","part":"cl"} page=1 で紙面の画像と、めくりの前後の休みの秒数。細かい所は area=[0,0.3,0.6,0.6] で拡大する。総譜は layout={"what":"score","size":"A3"}。
見る所　めくりに休みがあるか（turns の seconds が 2 以上）、最後のページが数小節だけでないか、詰まりすぎ・空きすぎ、記号の重なり、総譜の五線が 3.7 mm 以上か（notes に出る）。
直し方　めくりが悪い → start を left、size や staff を変える。詰まる → staff を小さく。長い休みで迷う → cues:true。レガートのスラーが多い → 付けたい所だけ & を付け slurs:"marked"。
書き出し　export format=pdf layout={"what":"all","one":true}（総譜と全パートを1つに）。one:false でパート別のファイル。musicxml は MuseScore などで直す用。
出ないもの　装飾音、トリル、フェルマータ、反復記号、歌詞、コードネーム、グリッサンド。曲データにないため。必要なら MusicXML を書き出して楽譜ソフトで足してもらう。`,
 process:()=>`1曲の進め方。各段の終わりに versions の name で名前を付け、聴き比べて戻せるようにする。
1 構想　長さ、調、テンポ、区間ごとの役割と盛り上がり（0〜10）、4小節ほどの動機。start_piece の text に section と motif まで書く。頼まれた雰囲気が曖昧でも、決めて書き始め、方針を短く伝える。
2 骨格　主旋律、低音、和音だけを全区間に書く。voice で和音の配置案を作れる。check の指摘と listen で、旋律が通り、低音が動き、区間に差があるかを見る。
3 オーケストレーション　重ねる・分ける・対旋律・刻み・打楽器。区間ごとに主役は1つ、対旋律は1つまで。transform copy を使うと少ない文字数で重ねられる。
4 表情　奏法、強弱の曲線、アクセント、息継ぎ、ルバート（tempo a-b x>y）。同じ動機でも繰り返すごとに変える。
5 聴き取りと直し　区間ごとに listen → 指摘と数値を見て直す → もう一度 listen。3回ほどで十分。指摘ゼロが目的ではなく、主役が聞こえることが目的。
6 ミックス　席は初期値を活かし、gain と wet を少し。最後に通して listen し、WAV の場所を利用者に伝えて聴いてもらう。
あなたは音を聴けない。数値で分かるのは釣り合いまでで、良い曲かは分からない。「聴いて確かめた」とは言わず、利用者の感想を次の直しにつなげる。`,
 text:()=>`譜面テキスト。write と start_piece で使う。
頭の行　title 曲名／key Dm（途中から key 17 F）／meter 1 4/4／tempo 1 72、だんだん変える tempo 23-24 84>76（その後は最後の速さ）／bars 38／section 1-8 夜明け前 ねらい／motif 名前 = 音…（| も入れられる）／part hn、別名は part hn2 inst=hn name=第2ホルン／mix hn gain=2 wet=1.1／master hall=2.5／消すときは drop part pad、drop tempo 5
音の行　@パート 開始小節 音… | 次の小節 | …　2つ目の声部は @piano/2 5 …。書いた小節は、そのパートの全声部が置き換わる。両手は同じ write に @piano と @piano/2 を書く。ほかの小節は変わらない。空の小節は r:1
音　c4 d#5 bb3（c4 が中央のド）、r 休符、[c4 e4 g4] 和音。打楽器群 perc は bd sd crash など
長さ　:1 全 :2 2分 :4 4分 :8 :16 :32 :64 :128 :256 :512 :1024（最短）、付点 :4. は4つまで、3連符 :8(3)、5・7・9連符 :16(5)。直前と同じなら省ける。前打音やハープのグリッサンドは :64 や :128 を並べて実際の長さで書き、その分だけ隣の音を短くする
印　' 短く、! アクセント、^ 強いアクセント、_ テヌート、~ 次の同じ音へつなぐ、& 次の音とスラーで結ぶ（c4:8& d& e で3音が1つのスラー）、< だんだん強く、> だんだん弱く、<> 膨らませて戻す
{ }　奏法 leg sus spic stac pizz trem mute roll vib nv bow、強弱 ppp〜fff か 0〜100、< は次の強弱まで変化。例 {leg p <} … {f}。音の途中に置くときは小節の頭からの拍数を付ける {p@0 <@1.5 f@2.75}
省略　( … )*4 繰り返し、% 前の小節と同じ、$動機、$動機+12 半音で移す、$動機/2 調の中で2段上
例
@vln1 5 {leg mp <} d5:2. e5:8 f5 | {f} a5:1<>
@vc 5 {spic mf} (d3:16! d3 a3 d3)*4 | %
誤りは小節ごとに全部返る。その小節だけ直して送り直す。`,
 instruments:()=>'使える楽器（part の名前）。音名はすべて実際に鳴る高さで書く（移調楽器も実音。譜面での移調は書き出しが行う。guide の paper）。leg は音をつなぐ弾き方で、録音がある楽器すべてで使える。\n'+families(),
 orchestration:()=>`管弦楽の要点。
・旋律を太くする　vln1 をオクターブ上、vln2 か fl を元の高さ、hn をオクターブ下。頂点では tp も。弱い所は独奏（vnsolo、ob、cl、hn）1本で。
・低音　cb は vc のオクターブ下。頂点は tu・tb も。低い所（c3 より下）で3度を重ねない。和音は下を広く（5度・8度）、上を詰める。
・刻み　vc と vla の spic 16分、vln2 の裏拍。和音の根音・5度・3度を回し、最初の音に ! を付ける。
・和音　tb は低・中の3音、hn は中の3〜4音、choir は中〜高。伸ばす和音に <> を付けて息をさせる。
・木管　旋律のオクターブ上の色付け、速い走句、合いの手。全員の強奏では埋もれて普通。
・管には息継ぎ（金管14秒、木管18秒以内）。長い線は hn と tb で受け渡す。
・打楽器　timp は根音と5度。crash は区間の頭だけ。swell と riser を頂点の前に置き、直前に半拍〜1拍の休みを入れると大きく感じる。
・差が壮大さを作る　頂点の前を薄く静かに。全パートを鳴らし続けない。`,
 expression:()=>`表情と奏法。
・歌う線は leg。速い刻みは spic、重い刻みは stac か短い '。緊張は trem。軽さは pizz。
・強弱は点ではなく曲線で。4〜8小節の弧を描き、頂点を1つ決める。transform dynamics なら複数パートへまとめて描ける。
・長い音には <> か <。伸ばしたままの音は機械的に聞こえる。
・フレーズの終わりで少し弱く、次の前に短い休符。
・終わりと頂点の前で遅くする（tempo a-b 84>70）。戻すときは tempo を書く。
・1音だけの調整は transform play。vel 強さ、push 遅らせる/早めるミリ秒（歌は +10〜+25）、atk 立ち上がり（小さいほど鋭い）、glide つなぎ目の滑り、vib 揺れの深さ。50 が普通。glide は書かなければ滑らない（ギター・ベースを除く）。軽く滑らせるなら 10〜30。`,
 living:()=>`生演奏らしさ。奏の自動の判断は下書き。譜面を読んで決めるのはあなたで、書いた指示がいつも優先される。
自動ですること　録音は、前後の音の強さの流れから続けて選ぶ（フレーズの区切りでは切り替えない）。出だしは録音された舌や弓の音をそのまま使う。点の音は、3つ以上続くか1つだけ離れていれば短く弾いた録音、伸ばす音にはさまれた1〜2音は伸ばす音を短く切る。
見る　inspect look=["takes"]。どの録音が使われたか。why={"part":"tp","bar":9} で1音ごと（tone 0 弱く吹いた録音〜100 強く吹いた録音）。指摘は誤りではなく、譜面を読み直す場所。
決める　shape op=direct args={"text":"play 9-16 tp,tb bright=15 dots=2"}
 dots　0 自動、1 伸ばす音を短く（聖歌・静かな弦・歌う線）、2 短く弾いた録音（ファンファーレ・行進曲・刻み）
 bright -50〜50　音量は変えず、弱く／強く弾いた録音へ寄せる。金管の山場をもっと輝かせるとき 10〜25。mix の high や drive より先に試す
 even 0〜3　前後の音と録音をそろえる強さ。1人の旋律で音色がばらつくなら 2、場面が細かく変わるなら 0.5
弾き続ける線　休みのない伴奏や無窮動では、区切りの推定は当てにならない（推定が弱い所では、間も強弱の谷も付けない）。旋律なら、息や弓を替える所を読んで phrase tp 9 13 17 と書く。伴奏なら書かなくてよい。
金管　同じ長さと強さを並べない。伸ばす音に <> か >、頭に !、句の終わりに r:16 の息。3〜4人の和音は1人だけ主役に。ファンファーレの付点は、短い音をより短く。
直しすぎない　全部の音に指示を付けると、かえって機械的になる。気になる区間だけ直し、compare clip:true で前の版と並べ、利用者に聴いてもらう。`,
 mix:()=>`ミックス。初期値で舞台の席、遠近、響きは入っている。直すのは必要な所だけ。
mix の項目　gain dB／pan -1〜1／depth 0手前〜1奥／wet 残響 1が普通／width／players 人数／human 人らしさ 1が普通／attack／pedal=1（ピアノ・ハープを小節の終わりまで響かせる）／cut 低い所を切るHz／low mid high dB（lowHz midHz highHz）／comp しきい値dB と ratio／drive ひずみ／echo echoTime echoBack
master　target 音量 LUFS（映画・クラシック -18〜-14）／hall 残響秒（室内 1.2、ホール 2.3、大聖堂 5）／wet／low mid high／ceiling
・埋もれは、上げる前に、重なる相手を引く・音域をずらす・同時に鳴る数を減らす。
・目安　low+sub が 60% を超えるなら低音過多、lowMid 50% 超はこもり。頂点と静かな区間の差は 10〜16 LUFS。
・1回に変えるのは 1〜3 dB。`,
 film:()=>`映画音楽の型。必ず従うものではない。
・構成　静かな提示（pad、独奏、piano）→ 刻みが入る → 層を足す → 和音が上がり続ける → 一瞬の空白 → 全員で主題 → 余韻。
・和声　短調なら i–VI–III–VII、i–VI–iv–V。転調や借用和音（bII、IV の長三和音）で色を変える。最後を長三和音にすると光が差す。
・動機は短く覚えやすく。5度・4度・6度の跳躍で始めると広い。後半で倍の長さ、オクターブ上、和音付きにする。
・効果音　boom は頂点の1拍目、braam は場面の切れ目に1〜2回、riser は頂点の前の1〜2小節。多用しない。
・既存の曲や作曲家の旋律を写さない。「〜風」と頼まれたら、編成・和声・リズムの特徴だけを借りて新しく書く。`,
 electronic:()=>`電子音・バンドの曲。強弱（p〜ff）は音量だけでなくフィルターの開きも動かす。{p <} … {ff} で開いていくスイープになる。
共通　・キックは kick と書く。ベース・パッド・コードに mix … duck=0.6 duckTime=0.25 を付けると、キックのたびに沈む（サイドチェイン）。・低音は1つずつ。sub とベースは同じ音をなぞり、キックと同時に鳴らす量を減らす。・電子音は wet を小さく。master は hall=1.2 wet=0.6 drive=1〜3 target=-10〜-8。
・ドロップの前の1拍か1小節は、キックと低音を抜く。riser（inst=riser）と fx の down・impact・crash を区切りに置く。・4小節ごとに何かを足すか引く。8小節同じにしない。・リズム楽器は (…)*4 と % で短く書ける。最後の小節だけフィルにする。
EDM 124〜130　kitn の kick を4分、clap を2・4拍、hat か open を裏拍。saws の和音は付点8分＋付点8分＋8分。pluck で動機、drop で saws に渡す。
ダブステップ 140（半分のノリ）　kitd の kick は1拍目、snare は3拍目。wobble は {w4} {w8} {w8t} {w16} を1〜2拍ごとに替え、growl の {yoi} {wah} と掛け合う。休符を多く。sub は同じ音で下を支える。
ドラムンベース 170〜176　kick 1拍目と3拍目の裏、snare 2・4拍、hat は16分で強弱を付ける。reese は長い音で動きを少なく。
録音のバンド　rgc クリーン・rgk クランチ・rgd ひずみ・rgl リード・rbass・rkit は本物の録音。押さえられる形に自動で割り振り、弾けない所は inspect が言う。rkit は 強さで音色が変わるので、ghost（弱いスネア）と {p}{f} を使い分ける。{mute} は手のひらで消す刻み、{leg} はハンマリング、{bend} は1音下から。録音がないときは egc egd egl ebass kitr（合成）。
ロック 90〜170　rgd・egd は [e2 b2 e3] のような5度と8度だけ（3度は濁る）。{mute} の8分刻みに {sus} の和音を差し込む。ebass は根音、kick とそろえる。egl は {leg} {bend} {vib は自動}。kitr の crash は区切りの頭。
フュージョン 95〜125　epiano に 9th・13th の和音を裏拍で。eslap は sus（親指）と {pop}（オクターブ上）を交ぜる。kitr は弱い snare（{p}）を間に。egl と synbr が主題を分け合う。
シンセウェーブ 84〜110　sbass を8分か16分で同じ音、kitn の snare は wet を多め、spad と bell。ローファイ 70〜88　kitl、epiano の maj9、fx の crackle を長い音で敷く、mix … lp=5000 crush=0.1、少し後ろに（transform play push=15）。
ハイブリッド　オーケストラの刻みに pluck や reese を重ね、perc と kitd・fx の impact を頂点に。低音は cb と sub の両方を同時に強くしない。`,
 sounds:()=>`音色を作る（make_sound）。patch は次の項目だけで書く。単位　時間は秒、semi は半音、filter の env・level・lfo の depth はオクターブ、beats は四分音符。
osc（6個まで）wave saw|sine|triangle|square|pulse|noise、semi、cents、gain、unison（1〜9 重ねる数）、spread（重ねる音のずれ cents）、width（pulse の幅）、hz（固定の高さ。打楽器向き）
fm（4個まで）to（何番目の osc を揺らすか。0 から）、ratio、index、decay、keep（減った後に残る割合）　金属・ベル・エレピ・うなる低音
string damp（余韻 0〜1）bright pick（弾く位置）mute　弦・ギター・琴
formant from・to（a e i o u）mix time　声のような音
filter type low|high|band、hz、key（高い音ほど開く 0〜1）、q（くせ 0〜1）、env・a・d・s（開き方）、level（弱いと閉じる量）
lfo to filter|amp|pitch、beats（拍に合わせる）か hz、depth、shape　／　amp a d s r　／　pitch from（始まりのずれ）time　／　vibrato hz cents delay　／　noise gain decay hz q
drive 0〜12、crush 0〜1、glide（leg のとき滑る秒）、width（左右）、hit:1（1打の音。長さは amp.d で決まる）、level dB
styles は奏法。例 {"stac":{"amp":{"a":0.002,"d":0.12,"s":0,"r":0.03}},"leg":{"glide":0.05}}。譜面で {stac} と書くと重なる。名前は既にある奏法名を使う。
例　柔らかい鉄琴 {"osc":[{"wave":"sine"},{"wave":"sine","semi":12,"gain":0.2}],"fm":[{"to":0,"ratio":4,"index":1.5,"decay":0.3}],"amp":{"a":0.001,"d":1.6,"s":0,"r":0.8}}
例　太い低音 {"osc":[{"wave":"saw","unison":3,"spread":18},{"wave":"sine","semi":-12}],"filter":{"hz":400,"q":0.4,"env":2,"d":0.25,"level":2},"drive":2}
直し方　立ち上がりが遅い → amp.a と filter.a を下げる。こもる → filter.hz か env を上げる。細い → unison・semi:-12 の osc・drive。耳に痛い → filter.hz を下げ q を減らす。音程がずれる → spread と fm の keep を下げる。
録音が要る音（生の声、本物のギターなど）は、使ってよい WAV があれば add_samples。自分で計算して WAV を書き出してもよい（44.1か48kHz、16か24bit、1音ずつ、ファイル名に c4 など）。全項目の範囲　${Object.entries(schema).map(([k,t])=>k+(t.lo!=null?' '+t.lo+'〜'+t.hi:'')).join('、')}`
};
