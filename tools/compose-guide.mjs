// What an AI needs to know to write well with these tools. Read by topic.
import {instruments} from '../engine/library.mjs';
import {nameOf} from '../engine/notation.mjs';
const families=()=>Object.entries(Object.groupBy(Object.entries(instruments),([,i])=>i.family)).map(([f,l])=>f+'\n'+l.map(([id,i])=>'  '+id+' '+i.name+(i.strokes?'　'+Object.keys(i.strokes).join(' '):'　'+i.range.map(m=>nameOf(m)).join('〜')+'　'+(i.synth?'合成　':i.shift?'近い楽器の録音から作る　':'')+(i.synth?'':'奏法 '+['leg',...Object.keys(i.arts)].join(' ')))).join('\n')).join('\n');
export const ensembles={
 'ピアノ独奏':['piano'],'弦楽四重奏':['vln1','vln2','vla','vc'],'弦楽合奏':['vln1','vln2','vla','vc','cb'],
 '木管五重奏':['fl','ob','cl','hn','bn'],'金管合奏':['tp','hn','tb','tu'],
 '金管八重奏':['tp','hn','tb','euph','tu'],'サクソフォン四重奏':['ssax','asax','tsax','bsax'],
 '吹奏楽':['pic','fl','ob','ecl','cl','acl','bcl','bn','asax','tsax','bsax','hn','tp','tb','euph','tu','cb','timp','perc','glock'],
 'オーケストラ':['fl','ob','cl','bn','hn','tp','tb','tu','timp','perc','harp','vln1','vln2','vla','vc','cb'],
 '映画音楽':['fl','ob','cl','bn','hn','tp','tb','tu','timp','perc','harp','piano','choir','pad','pulse','boom','braam','riser','vnsolo','vln1','vln2','vla','vc','cb']};
export const topics={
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
長さ　:1 全 :2 2分 :4 4分 :8 :16 :32、付点 :4. 、3連符 :8(3)、5連符 :16(5)。直前と同じなら省ける
印　' 短く、! アクセント、^ 強いアクセント、_ テヌート、~ 次の同じ音へつなぐ、< だんだん強く、> だんだん弱く、<> 膨らませて戻す
{ }　奏法 leg sus spic stac pizz trem mute roll vib nv bow、強弱 ppp〜fff か 0〜100、< は次の強弱まで変化。例 {leg p <} … {f}
省略　( … )*4 繰り返し、% 前の小節と同じ、$動機、$動機+12 半音で移す、$動機/2 調の中で2段上
例
@vln1 5 {leg mp <} d5:2. e5:8 f5 | {f} a5:1<>
@vc 5 {spic mf} (d3:16! d3 a3 d3)*4 | %
誤りは小節ごとに全部返る。その小節だけ直して送り直す。`,
 instruments:()=>'使える楽器（part の名前）。音名はすべて実際に鳴る高さで書く（移調楽器も実音）。leg は音をつなぐ弾き方で、録音がある楽器すべてで使える。\n'+families(),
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
・1音だけの調整は transform play。vel 強さ、push 遅らせる/早めるミリ秒（歌は +10〜+25）、atk 立ち上がり（小さいほど鋭い）、glide つなぎ目の滑り、vib 揺れの深さ。50 が普通、glide は 30 が普通。`,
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
・既存の曲や作曲家の旋律を写さない。「〜風」と頼まれたら、編成・和声・リズムの特徴だけを借りて新しく書く。`
};
