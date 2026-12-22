// Run after npm run build, using the catalog actually served by the product.
import {commands} from '../dist/workspace.mjs';
import catalog from '../dist/catalog.mjs';
import {writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const cell=s=>s.replaceAll('|','&#124;').replaceAll('\n',' ');
const rows=[...commands('','').matchAll(/<button (?:data-do="([^"]+)"|(disabled))><span>([^<]+)<\/span>/g)];
assert.equal(rows.length,catalog.length);
const active=rows.filter(r=>r[1]).length;
const lines=['# 画面案08のコマンド一覧','',
 'npm run build の後で node tools/notation-commands.mjs を実行して更新する。','',
 '全'+rows.length+'件。操作先あり'+active+'件、無効'+(rows.length-active)+'件。操作先は共通ダイアログや外部アプリへの入口を含む。端末別の操作合格は別に判定する。','',
 '操作先を開いた後の意味、保存・取消、外部ソフト、実機の評価は [T13 と検証記録](NOTATION-STATUS.md) を参照。検索専用の別名は件数に含めない。','',
 '| 番号 | 分類 | コマンド | 操作先 |','|---|---|---|---|'];
for(const [i,[,op,,label]] of rows.entries()){
 const item=catalog[i];
 lines.push('| '+[String(i+1),item.cat,label,op||'無効'].map(cell).join(' | ')+' |');
}
writeFileSync('docs/NOTATION-COMMANDS.md',lines.join('\n')+'\n');
console.log(lines[4]);
