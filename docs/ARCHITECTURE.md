# 構成と試験

コードの分け方と、守っている決まり、試験の動かし方をまとめる。機能の契約は [仕様書](SPEC.md)、画面の決まりは [画面設計](DESIGN.md)、同期は [同期仕様](SYNC.md)、保存形式は [データ](DATA.md) にある。

## 層

フレームワークを使わない ES modules。上の層は下の層を使い、逆向きには使わない。

|層|主なファイル|役割|
|---|---|---|
|操作の入口|`main.mjs`|`act(操作名)` がボタン、キー、コマンド検索をすべて受ける。描き直しは `render`|
|画面の部品|`workspace.mjs` `ui.mjs` `fix-view.mjs` `issues.mjs` `*-ui.mjs`|状態から HTML を作る。譜面を直接書き換えない|
|画面の共通処理|`menus.mjs`（窓の開閉）`strips.mjs`（横に並ぶ列）`card.mjs`（確認カードの位置）|描き直しても位置、選択、フォーカスを保つ|
|譜面の編集|`bar-ops.mjs`（空の小節、コピー）`bar-repair.mjs`（分割、統合、削除）`rhythm.mjs` `voices.mjs` `connections.mjs` `frames.mjs` など|1つの操作で譜面を変える関数。失敗は例外で返す|
|譜面の形|`model.mjs` `score.mjs` `document.mjs` `alignment.mjs`|音価、検査、保存形式、移行|
|読み取りの記録|`audit.mjs` `rehearsal.mjs` `checks.mjs` `proposal.mjs`|結の指摘と、人が確かめた範囲|
|保存と通信|`storage.mjs` `editions.mjs` `receipt.mjs` `sync.mjs` `job-client.mjs`|端末、PC 保管庫、クラウド、結|
|PC 側|`tools/serve.mjs` `tools/vault.mjs` `tools/jobs.mjs` `desktop/`|ローカルのサーバーと Windows 版|

## 決まり

- 譜面の変更は `edit(関数)` を通す。検査に通らなければ元に戻し、理由を通知する。成功すると1回の「取消」で戻せる。編集の関数は、途中で失敗しても呼び出し側が戻すことを前提にしてよい。
- 理由は、利用者が次に何をすればよいか分かる文にする。「楽譜の形式または参照先を確認してください」は内部の検査の最後の砦で、通常の操作で出たら不具合とみなす。
- 小節の分割、統合、削除は `bar-repair.mjs` だけで行う。AI の提案は `ai-bars.mjs` から同じ下請けを使う。
- 結の指摘の記録は1つの小節に付き、その小節が消えるときは隣へ移す。`unverified` は、指摘が残っているかどうかと常に一致させる。
- ボタンを押すと閉じる窓と閉じない窓は、`menus.mjs` の表で決める。
- 端末の設定は `localStorage` の `kanade-` で始まる名前に置く。読めないときは既定値で動く。
- 循環する import は `model.mjs` と `inline.mjs` の1組だけ。どちらも関数の中でだけ相手を使うため、読み込み順に影響されない。増やさない。

## 試験

```powershell
npm test
npm run build
npm run build:mobile
python tools/screens.py
```

`tools/screens.py` は画面試験を4本ずつ並行で動かす。名前を付けると、その試験だけを動かす。Playwright と、Edge または Chrome が要る。試験の間は `dist` を作り直さない。

|試験|確かめること|
|---|---|
|`test_ops`|コマンドをほぼすべて、音符・休符・声部2・和音・範囲・長休符・最後の小節・原譜表示・集中表示・スマホ幅で動かし、内部エラーと保存できない譜面が出ないこと|
|`test_commands` `test_notation_matrix` `test_new_notation`|コマンド一覧の1件ごとの結果と保存|
|`test_ui08` `test_view` `test_strips` `test_menus` `test_preferences`|画面の配置、送り方、横に並ぶ列、窓の開閉、設定|
|`test_check` `test_fix` `test_draft_gaps`|確認、集中表示、小節と枠の直し、下書き|
|`test_k01` `test_k04` `test_k07` `test_k09` `test_scoreflow` `test_practice_pass` `test_route_position`|保存、譜読み、練習、録音、取り込みから再生まで|
|`test_library` `test_mobile` `test_p14`|棚、スマホ版とオフライン、縦置きの見本|
|`test_ensemble` `test_cue_counts` `test_inline_voices` `test_member_slurs` `test_octaves` `test_slides` `test_instrument_range` `test_notation_touch`|合奏、声部、記号ごとの入力と再生|
|`test_print_phone`|原譜の画像を音と一緒にスマホへ。見る、止める、消す|
|`test_print`|作曲の曲と元の原譜の切り替え。小節の場所、再生の追従、めくり、控えの作り直し|
|`test_exchange`|MusicXML と MXL、MuseScore との往復。MuseScore Studio が要る|
|`test_travel`|ホストと持ち出し用の PC を2台分動かし、合成のクラウドで承認・同期・圏外・切り離しを確かめる|
|`test_ai` `test_yui`|AI に校訂を頼む流れ、試験用の結接続|

別に動かすもの　`test_k02` `test_k03` `test_k04_sync` `test_k06` は試験用のクラウド、`test_desktop` は Windows 版の実行ファイル、`test_jobs` `test_vision_session` は結の Python 環境が要る。必要な環境変数は各ファイルの先頭にある。`verify_*.py` は記譜を広げたときの詳しい検査で、対象の記号を変えたときに使う。

## 音楽エンジン（試作）

`core/` は音の核（Rust）。声の一覧を受けて音を返すだけで、曲・楽器・ファイルの意味を知らない。変えたら `node tools/core-build.mjs` を実行し、`engine/core.wasm` と `core.json` も一緒にコミットする（古いままだと試験が失敗する）。配布では `tools/package-windows.mjs` が実行ファイルを作る。`tools/studio.mjs` が `engine/play.mjs` の計画を核へ渡す。

`engine/` は曲データから音を作る層。画面・保存・MCP を参照しない。`tools/compose.mjs` がパートごとに別スレッドで生成し、変わっていないパートを使い回す。ビルドは `engine/` を `engine-*.mjs` として配り、作曲モードだけが読み込む。分け方と段階は [作曲モードと音楽エンジン](COMPOSE.md)。
