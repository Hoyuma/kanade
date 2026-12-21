# 照合記録の設計判断

認識の完了、原譜との比較、編集譜への採用を分離する。画像枠を失っても、最終 XML の並びと長休符の幅は変わらない。比較の成立は内容の正しさを保証しない。採用後も、確認したことと採用時に残した不確かさは区別する。

|条件|結の試験または契約|奏の検証先|
|---|---|---|
|I01 長休符展開|score assessment v2、test_interval_assessment_uses_final_xml_without_geometry|tools/test_yui.py で 2 小節休みの後の画像取得だけ失敗させる|
|I02 全指摘と I03 比較状態|区間 0 は [0,2,checked]、区間 1 は [2,1,failed]、区間 2 は [3,1,pending]。findings の null は全体|tests/jobs.mjs の I01/I02/I03/I07 と I04。42 件と重複、対象外参照、旧形式で理由のない 57 小節|
|I04、I07 採用と保存|結果原文は同じでも判定の変更は別結果|tools/test_mobile.py の review と tests/jobs.mjs の PC queue、Cloud S10。旧版・新形式、改変、非対応端末、キャンセル、別の試行|
|I05 旧判断と新指摘|手修正の維持は新しい指摘を棄却しない|tests/jobs.mjs の M21、N3|
|I06 投影の損失|認識原文と編集用コピーを分ける|tests/browser/musicxml.mjs の harmonic、仮休符|
|I08 巡回と表示|候補枠や指摘が異なる長休符を展開|tests/scoreflow.mjs と tools/test_mobile.py の review|

旧形式を読み込んでも保存時の照合値を変更しない。新形式を扱えない端末は更新する。採用操作は編集履歴から元に戻す。実譜の精度測定、全 MusicXML 記号の損失検査、別端末での実接続はこの表の保証外。
