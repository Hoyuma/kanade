# 画面案08のコマンド一覧

npm run build の後で node tools/notation-commands.mjs を実行して更新する。

全329件。操作先あり329件、無効0件。操作先は共通ダイアログや外部アプリへの入口を含む。端末別の操作合格は別に判定する。

操作先を開いた後の意味、保存・取消、外部ソフト、実機の評価は [T13 と検証記録](NOTATION-STATUS.md) を参照。検索専用の別名は件数に含めない。

| 番号 | 分類 | コマンド | 操作先 |
|---|---|---|---|
| 1 | 奏 | 棚を開く | library |
| 2 | 奏 | 練習モード | workspace:practice |
| 3 | 奏 | 校訂モード | workspace:correct |
| 4 | 奏 | 書き込みモード | workspace:ink |
| 5 | 奏 | 次の要確認へ | check:1 |
| 6 | 奏 | 前の要確認へ | check:-1 |
| 7 | 奏 | 原譜に合わせる（提案を採用） | decision:accepted |
| 8 | 奏 | 保留にする | decision:held |
| 9 | 奏 | この小節を結に依頼する | yui |
| 10 | 奏 | 結にまとめて依頼する | draftBatch |
| 11 | 奏 | 原譜どおりに配置 | layout:page |
| 12 | 奏 | 小節で組む | layout:reflow |
| 13 | 奏 | 1 行の小節数 1 / 2 / 3 / 4 / 6 | chooseCols |
| 14 | 奏 | 行頭に音部記号と調号を補う | prefix |
| 15 | 奏 | 行頭に拍子記号も補う | prefixTime |
| 16 | 奏 | 原譜だけ表示 | view:source |
| 17 | 奏 | 原譜と編集譜を重ねる | view:overlay |
| 18 | 奏 | 編集譜だけ表示 | view:edit |
| 19 | 奏 | 原譜と編集譜を上下に並べる | view:both |
| 20 | 奏 | 書き込みの表示 | visible |
| 21 | 奏 | 再生 / 停止 | play |
| 22 | 奏 | 反復範囲を選ぶ | practicePlan |
| 23 | 奏 | メトロノーム | tick |
| 24 | 奏 | 録音 | study:2 |
| 25 | 奏 | 小節番号・練習番号へ移動 | navigator |
| 26 | 奏 | 取り消し | undo |
| 27 | 奏 | やり直し | redo |
| 28 | 奏 | MuseScore で開く（浄書・パート譜・印刷） | muse |
| 29 | 奏 | MusicXML を書き出す | export |
| 30 | 奏 | 書き込み付き原譜 PDF を書き出す | travel |
| 31 | 奏 | 綴で曲のノートを開く | songNotebook |
| 32 | 音符入力 | 音符入力モード | mode:input |
| 33 | 音符入力 | 64 分音符 | dur:0.125 |
| 34 | 音符入力 | 32 分音符 | dur:0.25 |
| 35 | 音符入力 | 16 分音符 | dur:0.5 |
| 36 | 音符入力 | 8 分音符 | dur:1 |
| 37 | 音符入力 | 4 分音符 | dur:2 |
| 38 | 音符入力 | 2 分音符 | dur:4 |
| 39 | 音符入力 | 全音符 | dur:8 |
| 40 | 音符入力 | 倍全音符 | dur:16 |
| 41 | 音符入力 | ロンガ | dur:32 |
| 42 | 音符入力 | 付点 | dot |
| 43 | 音符入力 | 複付点 | rhythm:dots |
| 44 | 音符入力 | 休符 | rest |
| 45 | 音符入力 | 音価を半分に | scale:0.5 |
| 46 | 音符入力 | 音価を倍に | scale:2 |
| 47 | 音符入力 | 2 連符 | rhythm:2 |
| 48 | 音符入力 | 3 連符 | triplet |
| 49 | 音符入力 | 4 連符 | rhythm:4 |
| 50 | 音符入力 | 5 連符 | rhythm:5 |
| 51 | 音符入力 | 6 連符 | rhythm:6 |
| 52 | 音符入力 | 7 連符 | rhythm:7 |
| 53 | 音符入力 | 8 連符 | rhythm:8 |
| 54 | 音符入力 | 9 連符 | rhythm:9 |
| 55 | 音符入力 | 連符（その他の比） | rhythm |
| 56 | 音符入力 | 向きの反転 | flipStem |
| 57 | 音符入力 | 符頭の左右反転 | detail:mirror |
| 58 | 音符入力 | タイ | tie |
| 59 | 音符入力 | スラー | slur |
| 60 | 音符入力 | 声部 1 | lane:1 |
| 61 | 音符入力 | 声部 2 | lane:2 |
| 62 | 音符入力 | 声部 3 | lane:3 |
| 63 | 音符入力 | 声部 4 | lane:4 |
| 64 | 音符入力 | 和音に音を足す | addInterval |
| 65 | 音符入力 | 上に音程を足す | addInterval |
| 66 | 音符入力 | 挿入モード | insertMode |
| 67 | 音符入力 | リピッチ | repitch |
| 68 | 音符入力 | 選択を繰り返す | duplicate |
| 69 | 音符入力 | 小節を挿入 | insert |
| 70 | 音符入力 | 小節を末尾に追加 | append |
| 71 | 音符入力 | 小節を分割 / 結合 | bars |
| 72 | 音符入力 | 長休符（指定小節休み） | restGroup |
| 73 | 音符入力 | 全休符を入れる | wholeRest |
| 74 | 音符入力 | コピー / 貼り付け | bars |
| 75 | 音高 | 半音上げる | semi:1 |
| 76 | 音高 | 半音下げる | semi:-1 |
| 77 | 音高 | 全音階で上げる | pitch:1 |
| 78 | 音高 | 全音階で下げる | pitch:-1 |
| 79 | 音高 | オクターブ上げる | pitch:7 |
| 80 | 音高 | オクターブ下げる | pitch:-7 |
| 81 | 音高 | 異名同音に書き換える | respell |
| 82 | 音高 | 8va（オクターブ上） | detail:octave:1 |
| 83 | 音高 | 8vb（オクターブ下） | detail:octave:-1 |
| 84 | 音高 | 15ma（2 オクターブ上） | detail:octave:2 |
| 85 | 音高 | 15mb（2 オクターブ下） | detail:octave:-2 |
| 86 | 音高 | 音域（アンビトゥス） | ambitus |
| 87 | 音高 | 移調 | transposition |
| 88 | 音高 | 実音 / 記譜音の切り替え | concertPitch |
| 89 | 音高 | A〜G で音名入力 | noteNames |
| 90 | 臨時記号 | フラット | alt:-1 |
| 91 | 臨時記号 | ナチュラル | alt:0 |
| 92 | 臨時記号 | シャープ | alt:1 |
| 93 | 臨時記号 | ダブルシャープ | alt:2 |
| 94 | 臨時記号 | ダブルフラット | alt:-2 |
| 95 | 臨時記号 | 臨時記号なし | alt:0 |
| 96 | 臨時記号 | 括弧付き臨時記号（注意喚起） | courtesy |
| 97 | 臨時記号 | 微分音の臨時記号 | quarterTone |
| 98 | 音部記号 | ト音記号 | clef:0 |
| 99 | 音部記号 | ト音記号 8va 上 | staffClef:G1 |
| 100 | 音部記号 | ト音記号 15ma 上 | staffClef:G2 |
| 101 | 音部記号 | ト音記号 8vb 下（テノール声部） | staffClef:G-1 |
| 102 | 音部記号 | アルト記号 | staffClef:C3 |
| 103 | 音部記号 | テノール記号 | staffClef:C4 |
| 104 | 音部記号 | ヘ音記号 | clef:1 |
| 105 | 音部記号 | ヘ音記号 8vb 下 | staffClef:F-1 |
| 106 | 音部記号 | ヘ音記号 8va 上 | staffClef:F1 |
| 107 | 音部記号 | 打楽器記号 | staffClef:percussion |
| 108 | 音部記号 | TAB 譜 | staffClef:TAB |
| 109 | 調号 | 調号なし（ハ長調 / イ短調） | key:0 |
| 110 | 調号 | ト長調 / ホ短調（♯1） | key:1 |
| 111 | 調号 | ニ長調 / ロ短調（♯2） | key:2 |
| 112 | 調号 | イ長調 / 嬰ヘ短調（♯3） | key:3 |
| 113 | 調号 | ホ長調 / 嬰ハ短調（♯4） | key:4 |
| 114 | 調号 | ロ長調 / 嬰ト短調（♯5） | key:5 |
| 115 | 調号 | 嬰ヘ長調 / 嬰ニ短調（♯6） | key:6 |
| 116 | 調号 | 嬰ハ長調 / 嬰イ短調（♯7） | key:7 |
| 117 | 調号 | ヘ長調 / ニ短調（♭1） | key:-1 |
| 118 | 調号 | 変ロ長調 / ト短調（♭2） | key:-2 |
| 119 | 調号 | 変ホ長調 / ハ短調（♭3） | key:-3 |
| 120 | 調号 | 変イ長調 / ヘ短調（♭4） | key:-4 |
| 121 | 調号 | 変ニ長調 / 変ロ短調（♭5） | key:-5 |
| 122 | 調号 | 変ト長調 / 変ホ短調（♭6） | key:-6 |
| 123 | 調号 | 変ハ長調 / 変イ短調（♭7） | key:-7 |
| 124 | 調号 | 無調（調号を使わない） | atonal |
| 125 | 調号 | 調号を作る | chooseKey |
| 126 | 拍子記号 | 2/4 拍子 | meter:2/4 |
| 127 | 拍子記号 | 3/4 拍子 | meter:3/4 |
| 128 | 拍子記号 | 4/4 拍子 | meter:4/4 |
| 129 | 拍子記号 | 5/4 拍子 | meter:5/4 |
| 130 | 拍子記号 | 6/4 拍子 | meter:6/4 |
| 131 | 拍子記号 | 3/8 拍子 | meter:3/8 |
| 132 | 拍子記号 | 4/8 拍子 | meter:4/8 |
| 133 | 拍子記号 | 5/8 拍子 | meter:5/8 |
| 134 | 拍子記号 | 6/8 拍子 | meter:6/8 |
| 135 | 拍子記号 | 7/8 拍子 | meter:7/8 |
| 136 | 拍子記号 | 9/8 拍子 | meter:9/8 |
| 137 | 拍子記号 | 12/8 拍子 | meter:12/8 |
| 138 | 拍子記号 | 2/2 拍子 | meter:2/2 |
| 139 | 拍子記号 | 3/2 拍子 | meter:3/2 |
| 140 | 拍子記号 | C（4/4） | meter:common |
| 141 | 拍子記号 | ¢（アラ・ブレーヴェ） | meter:cut |
| 142 | 拍子記号 | 拍子を作る（変拍子・追加拍子） | customMeter |
| 143 | テンポ | メトロノーム記号 4 分音符 = 80 | pulse:quarter:0 |
| 144 | テンポ | メトロノーム記号 2 分音符 = 80 | pulse:half:0 |
| 145 | テンポ | メトロノーム記号 8 分音符 = 80 | pulse:eighth:0 |
| 146 | テンポ | メトロノーム記号 付点 2 分音符 = 80 | pulse:half:1 |
| 147 | テンポ | メトロノーム記号 付点 4 分音符 = 80 | pulse:quarter:1 |
| 148 | テンポ | メトロノーム記号 付点 8 分音符 = 80 | pulse:eighth:1 |
| 149 | テンポ | Grave | words:Grave |
| 150 | テンポ | Largo | words:Largo |
| 151 | テンポ | Lento | words:Lento |
| 152 | テンポ | Larghetto | words:Larghetto |
| 153 | テンポ | Adagio | words:Adagio |
| 154 | テンポ | Andante | words:Andante |
| 155 | テンポ | Andantino | words:Andantino |
| 156 | テンポ | Moderato | words:Moderato |
| 157 | テンポ | Allegretto | words:Allegretto |
| 158 | テンポ | Allegro | words:Allegro |
| 159 | テンポ | Vivace | words:Vivace |
| 160 | テンポ | Presto | words:Presto |
| 161 | テンポ | Prestissimo | words:Prestissimo |
| 162 | テンポ | 拍の置き換え 4 分 = 付点 4 分 | metric:qd |
| 163 | テンポ | 拍の置き換え 付点 4 分 = 4 分 | metric:dq |
| 164 | テンポ | 拍の置き換え 2 分 = 4 分 | metric:hq |
| 165 | テンポ | 拍の置き換え 4 分 = 2 分 | metric:qh |
| 166 | テンポ | 拍の置き換え 8 分 = 8 分 | metric:ee |
| 167 | テンポ | 拍の置き換え 4 分 = 8 分 | metric:qe |
| 168 | テンポ | rit.（線） | detail:curve:rit |
| 169 | テンポ | accel.（線） | detail:curve:accel |
| 170 | テンポ | a tempo | words:a tempo |
| 171 | テンポ | Tempo primo | words:Tempo primo |
| 172 | 強弱記号 | ppp | dyn:ppp |
| 173 | 強弱記号 | pp | dyn:pp |
| 174 | 強弱記号 | p | dyn:p |
| 175 | 強弱記号 | mp | dyn:mp |
| 176 | 強弱記号 | mf | dyn:mf |
| 177 | 強弱記号 | f | dyn:f |
| 178 | 強弱記号 | ff | dyn:ff |
| 179 | 強弱記号 | fff | dyn:fff |
| 180 | 強弱記号 | fp | dyn:fp |
| 181 | 強弱記号 | pf | dyn:pf |
| 182 | 強弱記号 | sf | dyn:sf |
| 183 | 強弱記号 | sfz | dyn:sfz |
| 184 | 強弱記号 | sff | dyn:sff |
| 185 | 強弱記号 | sffz | dyn:sffz |
| 186 | 強弱記号 | sfp | dyn:sfp |
| 187 | 強弱記号 | rfz | dyn:rfz |
| 188 | 強弱記号 | rf | dyn:rf |
| 189 | 強弱記号 | fz | dyn:fz |
| 190 | 強弱記号 | cresc.（線） | wedge:crescendo |
| 191 | 強弱記号 | dim.（線） | wedge:diminuendo |
| 192 | 強弱記号 | クレッシェンド（松葉） | wedge:crescendo |
| 193 | 強弱記号 | デクレッシェンド（松葉） | wedge:diminuendo |
| 194 | 強弱記号 | 強弱記号を入力 | pressure |
| 195 | アーティキュレーション | スラー | slur |
| 196 | アーティキュレーション | アクセント | art:accent |
| 197 | アーティキュレーション | スタッカート | art:staccato |
| 198 | アーティキュレーション | スタッカーティッシモ | art:staccatissimo |
| 199 | アーティキュレーション | テヌート | art:tenuto |
| 200 | アーティキュレーション | ポルタート（ルーレ） | art:detached-legato |
| 201 | アーティキュレーション | マルカート | art:strong-accent |
| 202 | アーティキュレーション | アクセント＋スタッカート | art:accent,staccato |
| 203 | アーティキュレーション | マルカート＋スタッカート | art:strong-accent,staccato |
| 204 | アーティキュレーション | マルカート＋テヌート | art:strong-accent,tenuto |
| 205 | アーティキュレーション | スタッカーティッシモ（線） | detail:short:stroke |
| 206 | アーティキュレーション | スタッカーティッシモ（楔） | detail:short:wedge |
| 207 | アーティキュレーション | ストレス | art:stress |
| 208 | アーティキュレーション | テヌート＋アクセント | art:tenuto,accent |
| 209 | アーティキュレーション | アンストレス | art:unstress |
| 210 | アーティキュレーション | 開放 | tech:open-string |
| 211 | アーティキュレーション | ミュート（ストップ） | tech:stopped |
| 212 | アーティキュレーション | ハーモニクス | tech:harmonic |
| 213 | アーティキュレーション | アップボウ | bow:up-bow |
| 214 | アーティキュレーション | ダウンボウ | bow:down-bow |
| 215 | アーティキュレーション | スナップ・ピチカート | tech:snap-pizzicato |
| 216 | アーティキュレーション | 左手ピチカート | tech:left-pizzicato |
| 217 | 装飾 | トリル | art:trill |
| 218 | 装飾 | トリル（線） | detail:ornament:trill |
| 219 | 装飾 | ターン | art:turn |
| 220 | 装飾 | 逆ターン | art:inverted-turn |
| 221 | 装飾 | モルデント | art:mordent |
| 222 | 装飾 | プラルトリラー（短いトリル） | detail:ornament:prall |
| 223 | 装飾 | トレモロ・ピッキング（線） | detail:ornament:picking |
| 224 | 装飾 | アップ・プラル / ダウン・プラル | prall |
| 225 | ブレスと休止 | フェルマータ | art:fermata |
| 226 | ブレスと休止 | 短いフェルマータ | fermata:angled |
| 227 | ブレスと休止 | 長いフェルマータ | fermata:square |
| 228 | ブレスと休止 | ブレス | art:breath-mark |
| 229 | ブレスと休止 | カエスーラ | art:caesura |
| 230 | 装飾音 | 短前打音（アッチャカトゥーラ） | appoggiatura:eighth |
| 231 | 装飾音 | 長前打音（アッポジャトゥーラ） | appoggiatura:eighth:long |
| 232 | 装飾音 | 16 分の前打音 | appoggiatura:16th |
| 233 | 装飾音 | 32 分の前打音 | appoggiatura:32nd |
| 234 | 装飾音 | 後打音 | afterGrace |
| 235 | 線・アルペジオ・トレモロ | グリッサンド | detail:glide |
| 236 | 線・アルペジオ・トレモロ | アルペジオ | arpeggio |
| 237 | 線・アルペジオ・トレモロ | トレモロ 8 分（単音） | tremolo:1 |
| 238 | 線・アルペジオ・トレモロ | トレモロ 16 分（単音） | tremolo:2 |
| 239 | 線・アルペジオ・トレモロ | トレモロ 32 分（単音） | tremolo:3 |
| 240 | 線・アルペジオ・トレモロ | 2 音間のトレモロ | pair |
| 241 | 線・アルペジオ・トレモロ | ヴィブラート（線） | detail:vibrato |
| 242 | 線・アルペジオ・トレモロ | 線（直線・矢印） | chooseLine |
| 243 | 線・アルペジオ・トレモロ | 括弧（縦） | detail:bracket |
| 244 | 符頭 | 通常の符頭 | head:normal |
| 245 | 符頭 | ハーモニクスの符頭（菱形） | head:diamond |
| 246 | 符頭 | 十字の符頭 | head:cross |
| 247 | 符頭 | 括弧付きの符頭 | parenthesized |
| 248 | 符頭 | スラッシュ | head:slash |
| 249 | 運指・弦 | 指番号 0 | finger:0 |
| 250 | 運指・弦 | 指番号 1 | finger:1 |
| 251 | 運指・弦 | 指番号 2 | finger:2 |
| 252 | 運指・弦 | 指番号 3 | finger:3 |
| 253 | 運指・弦 | 指番号 4 | finger:4 |
| 254 | 運指・弦 | 弦番号 I | string:1 |
| 255 | 運指・弦 | 弦番号 II | string:2 |
| 256 | 運指・弦 | 弦番号 III | string:3 |
| 257 | 運指・弦 | 弦番号 IV | string:4 |
| 258 | 運指・弦 | ポジション（Pos.） | positionText |
| 259 | 運指・弦 | 自分の運指は書き込みで | fingeringInk |
| 260 | テキスト | 譜表テキスト | words |
| 261 | テキスト | 段テキスト | annotation:systemText |
| 262 | テキスト | 発想標語 | words |
| 263 | テキスト | リハーサルマーク | rehearsal |
| 264 | テキスト | 楽器を変更 | changeVoice |
| 265 | テキスト | 譜表テキストの線（Staff ┐） | annotation:staffLine |
| 266 | テキスト | 段テキストの線（System ┐） | annotation:systemLine |
| 267 | テキスト | legato | words:legato |
| 268 | テキスト | pizz. | words:pizz. |
| 269 | テキスト | arco | words:arco |
| 270 | テキスト | tremolo | effect:tremolo |
| 271 | テキスト | mute（con sord.） | words:con sord. |
| 272 | テキスト | open（senza sord.） | words:senza sord. |
| 273 | テキスト | harmonics | effect:harmonics |
| 274 | テキスト | normal（ord.） | words:ord. |
| 275 | テキスト | distort | effect:distort |
| 276 | テキスト | overdrive | effect:overdrive |
| 277 | テキスト | jazz tone | effect:jazz tone |
| 278 | テキスト | 歌詞 | lyric |
| 279 | テキスト | コード記号 | annotation:harmony |
| 280 | テキスト | 数字付き低音 | annotation:figures |
| 281 | 鍵盤 | ペダル（線） | detail:pedal:line |
| 282 | 鍵盤 | ペダル記号 / 離す | detail:pedal:sign |
| 283 | 鍵盤 | 右手 / 左手（m.d. / m.s.） | hand |
| 284 | 繰り返しとジャンプ | 1 小節の反復 | pattern:1 |
| 285 | 繰り返しとジャンプ | 2 小節の反復 | pattern:2 |
| 286 | 繰り返しとジャンプ | セーニョ | routeEdit:segno |
| 287 | 繰り返しとジャンプ | コーダ | routeEdit:coda |
| 288 | 繰り返しとジャンプ | Fine | routeEdit:fine |
| 289 | 繰り返しとジャンプ | To Coda | routeEdit:tocoda |
| 290 | 繰り返しとジャンプ | D.C. | routeEdit:dacapo:plain |
| 291 | 繰り返しとジャンプ | D.C. al Fine | routeEdit:dacapo:fine |
| 292 | 繰り返しとジャンプ | D.C. al Coda | routeEdit:dacapo:coda |
| 293 | 繰り返しとジャンプ | D.S. | routeEdit:dalsegno:plain |
| 294 | 繰り返しとジャンプ | D.S. al Fine | routeEdit:dalsegno:fine |
| 295 | 繰り返しとジャンプ | D.S. al Coda | routeEdit:dalsegno:coda |
| 296 | 繰り返しとジャンプ | 反復の始まり | repeat:start |
| 297 | 繰り返しとジャンプ | 反復の終わり | repeat:end |
| 298 | 繰り返しとジャンプ | 反復の終わりと始まり | routeEdit:both |
| 299 | 繰り返しとジャンプ | 1 番括弧 | routeEdit:ending:1 |
| 300 | 繰り返しとジャンプ | 2 番括弧 | routeEdit:ending:2 |
| 301 | 繰り返しとジャンプ | 2 番括弧（開き） | routeEdit:ending:2open |
| 302 | 繰り返しとジャンプ | 3 番括弧 | routeEdit:ending:3 |
| 303 | 繰り返しとジャンプ | 反復を展開して再生 | expand |
| 304 | 縦線 | 通常の縦線 | barline:regular |
| 305 | 縦線 | 複縦線 | barline:light-light |
| 306 | 縦線 | 終止線 | barline:light-heavy |
| 307 | 縦線 | 破線の縦線 | barline:dashed |
| 308 | 縦線 | 点線の縦線 | barline:dotted |
| 309 | 縦線 | 反復の始まり（縦線） | routeEdit:begin |
| 310 | 縦線 | 反復の終わり（縦線） | routeEdit:end |
| 311 | 縦線 | 両反復（縦線） | routeEdit:both |
| 312 | 縦線 | 短い縦線 | barline:short |
| 313 | 縦線 | 太い縦線 | barline:heavy |
| 314 | 縦線 | 太い複縦線 | barline:heavy-heavy |
| 315 | レイアウト | 改段 | break:system |
| 316 | レイアウト | 改ページ | break:page |
| 317 | レイアウト | セクションの区切り | format:section |
| 318 | レイアウト | 段をまとめる（改段しない） | format:join |
| 319 | レイアウト | 譜表の間隔（下に広げる） | format:below |
| 320 | レイアウト | 譜表の間隔（上に広げる） | format:above |
| 321 | レイアウト | 譜表の間隔（固定） | format:fixed |
| 322 | レイアウト | 水平フレーム | format:horizontal |
| 323 | レイアウト | 縦フレーム | format:vertical |
| 324 | レイアウト | テキストフレーム | format:caption |
| 325 | レイアウト | 小節の幅を狭める / 広げる | format:scale |
| 326 | レイアウト | 位置を戻す | format:reset |
| 327 | レイアウト | ページ設定・スタイル | pagination |
| 328 | レイアウト | パート譜 | parts |
| 329 | レイアウト | ミキサー・音源 | playSettings |

台帳の329件とは別に、0.5.0 で `figureRepeat:all`（全声部の音型を直後に反復）、`portamento`（ポルタメント）、`ossia`（代替譜を追加）を検索できる。
