import {button as b,steppers} from './ui.mjs';
import {desktop} from './sync.mjs';

export const help=(name,text)=>'<details class="why"><summary aria-label="'+name+'の補足">?</summary><p>'+text+'</p></details>';
const row=(title,summary,actions,tip)=>'<section class="pref-row"><div><h3>'+title+'</h3><p>'+summary+'</p></div>'+
  (tip?help(title,tip):'')+'<div class="row">'+actions+'</div></section>';
export const tabs=sync=>'<nav class="pref-tabs" aria-label="設定の分類">'+
  b('preferences','この端末',!sync)+b('syncList','保存と同期',sync)+'</nav>';

export function preferences(u){
 return tabs(false)+'<div class="pref-columns"><nav aria-label="この端末の項目">'+
   ['表示・操作','端末のデータ','アプリの更新'].map((s,i)=>b('pref:'+i,s,!i)).join('')+'</nav><div>'+
   '<div data-pref="0"><p class="hint">この端末で開くすべての楽譜に適用します。</p>'+
   row('画面レイアウト',u.tablet?'タブレット向けの配置に固定中です。':'画面の幅に合わせて配置します。',
     b('tablet',u.tablet?'自動に戻す':'タブレットに固定',u.tablet),'タブレットでは校訂欄と楽譜の配置を調整します。原譜の大きさは変わりません。')+
   row('指とペン',u.stylus?'指でスクロールし、ペンで書きます。':'ペンと指の両方で書けます。',b('stylus',u.stylus?'指でも書く':'指でスクロールに変更',u.stylus),
     '「指でスクロール」では、ペンで線を引きながら指で譜面を移動できます。')+
   row('編集譜の段組み','「小節で組む」の横の小節数と縦の行数です。'+(u.auto?' 現在は小節数を自動調整中です。':''),steppers(u),
     '小節数を手動で変えると自動調整が解除されます。スマホ幅と広い画面で別々に記憶します。')+'</div>'+
   '<div data-pref="1" hidden>'+row('この端末の楽譜','曲ごとの容量を確認し、原譜や端末内の曲を整理します。',b('storage','端末の保存を管理'),
     '端末内の曲を削除すると、その端末の録音、下書き、未送信の変更も失われます。PC 保管庫の原本は残ります。')+'</div>'+
   '<div data-pref="2" hidden><h3>奏のバージョン</h3><p class="hint">'+(desktop()?'新しい Windows 版を確認します。インストーラーの取得前に確認します。':'更新があれば、再読み込みして適用できます。編集中の作業は先に保存してください。')+'</p></div></div></div>';
}
export function songTools(){
 return '<p class="hint">開いている楽譜だけを対象にします。</p>'+
   row('曲と原譜','曲名・パートを直す、原譜を追加する、別版を作る。',b('meta','楽曲情報')+b('file','この曲に原譜を追加（PDF・画像）')+b('replaceSource','別版の原譜を追加'),
   '別版は原本を残して作ります。枠がずれた場合は原譜と小節の対応を確認してください。')+
   row('打ち込みと校訂','結の結果や確認待ちの小節を開きます。',b('yui','結に依頼',false, '', 'prime')+b('jobs','結への依頼の一覧')+b('fixView','校訂に集中する')+b('checks','確認リスト')+b('frames','原譜の枠を直す')+b('scan','枠を検出')+b('align','音符を原譜の位置に合わせる')+b('upright','原譜の向きを直す')+b('ai','AI と校訂'),
   '枠は原譜上で小節が占める範囲です。検出結果は候補として表示します。')+
   row('小節と書き込み','小節の構成や、この曲の書き込みを確認します。',b('bars','小節を編集')+b('append','小節追加')+b('marks:current','書き込み一覧'))+
   (desktop()?row('作曲で編曲する','この楽譜を写した新しい曲を、作曲モードで開きます。元の楽譜と校訂は変わりません。',b('arrange','作曲で開く')):'')+
   row('練習','繰り返す区間を決めたり、譜めくりに集中したりできます。',b('practicePlan','反復範囲とテンポ段階')+b('stand','譜面台'))+
   row('書き出し・受け渡し','別の端末や楽譜ソフトで使うファイルを作ります。',b('travel','持ち出し')+b('export','MusicXML')+b('muse','MuseScore と往復'),
   '奏で使う書き込みも運ぶなら持ち出し、他の楽譜ソフトで編集するなら MusicXML を選びます。');
}
