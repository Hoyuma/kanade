// 画面案15 の操作見本。曲・PC の名前・符号・接続先はすべて合成。保存も通信もしない。
const $=s=>document.querySelector(s),app=$('#app'),shade=$('#shade'),toast=$('#toast');
const screens={first:'初回',shelf:'棚',sync:'同期と保存',ask:'ホストへの依頼',devices:'端末'};
const nets={ok:'つながっている',off:'圏外',halt:'ホストが止まっている'};
const V={screen:'first',step:'role',role:'travel',net:'ok',seat:'travel',kind:'compose',sounds:'have',solved:false,pick:{},wipe:true,gone:false,approved:false,recordings:true};
const songs=[
 {id:'a',kind:'compose',title:'夜明けの艦隊',sub:'24パート ・ 2分5秒',mine:2},
 {id:'b',kind:'compose',title:'雨のネオン',sub:'11パート ・ 3分12秒',both:true},
 {id:'c',kind:'compose',title:'午後の国道',sub:'8パート ・ 2分48秒'},
 {id:'d',kind:'compose',title:'冬の駅',sub:'5パート ・ 1分20秒'},
 {id:'e',kind:'score',title:'合成練習曲 第1番',sub:'ヴァイオリン ・ 音あり',mine:1},
 {id:'f',kind:'score',title:'合成小品集',sub:'楽譜だけ ・ 音なし',job:true},
 {id:'g',kind:'score',title:'合成合奏曲',sub:'ヴィオラ ・ 音あり'}];
const host=()=>V.net==='ok'?['','ホストとつながっています','書斎の PC ・ 12:04 に確認']:V.net==='halt'?['wait','ホストが止まっています','クラウドまでは届きます']:['off','圏外','この PC だけで続けられます'];
const status=s=>s.both&&!V.solved?['bad','両方で直しました']:s.mine?V.net==='ok'?['','ホストに保存済み']:V.net==='halt'?['wait','ホストの受け取り待ち']:['wait','この PC に '+s.mine+' 件 ・ 未送信']:['','ホストと同じ'];
const b=(op,text,cls='')=>'<button data-do="'+op+'" class="'+cls+'">'+text+'</button>';
const top_=title=>{const [d,t,s]=host();return '<header class="top"><span class="seal">奏</span>'+(title?b('go:shelf','‹ 棚','quiet')+'<h2 class="grow">'+title+'</h2>':'<div class="seg">'+[['compose','作曲'],['score','譜面']].map(([k,n])=>'<button data-do="kind:'+k+'" aria-pressed="'+(V.kind===k)+'">'+n+'</button>').join('')+'</div><span class="grow"></span>')+
 (V.seat==='host'?'<span class="badge h">この PC はホスト</span>':'<button class="host" data-do="go:sync"><i class="dot '+d+'"></i><span>'+t+'<small>'+s+'</small></span></button>')+'</header>'};

const first={
 role:()=>'<div class="steps"><b>1 役割</b> › 2 接続 › 3 承認 › 4 手元に置くもの</div><h1>この PC の役割を選んでください</h1><div class="pick">'+
  [['travel','持ち出し用にする','家のホスト PC とは別に使う PC。',['曲と楽譜の写しを持ち、圏外でも使える','つながると、直した所をホストへ届ける','結の読み取りはホストに頼む']],['host','ホストにする','曲と楽譜の正本を置く、家の PC。1台だけ。',['結をこの PC で動かす','スマホと持ち出し用の受け取り先になる','使わない間も、奏を開いておくと受け取れる']]].map(([k,n,t,l])=>'<button data-do="role:'+k+'" aria-pressed="'+(V.role===k)+'"><b>'+n+'</b><span>'+t+'</span><ul>'+l.map(x=>'<li>'+x+'</li>').join('')+'</ul></button>').join('')+
  '</div><div class="row"><small class="grow">あとから「設定」→「この PC の役割」で変えられます。この PC だけで使う場合はホストを選びます。</small>'+b('step:connect','次へ','prime')+'</div>',
 connect:()=>'<div class="steps">1 役割 › <b>2 接続</b> › 3 承認 › 4 手元に置くもの</div><h1>ホストと同じアカウントでつなぎます</h1><div class="box"><label>接続先<input type="text" value="https://kanade.example.invalid" aria-label="接続先"></label><small>ホスト PC の「端末」→「PC を足す」に出ます。</small><label>この PC の名前<input type="text" value="持ち運びノート" aria-label="この PC の名前"></label><p class="dim">次の画面で、奏のアカウントのログインを求めます（見本では省略）。</p></div><div class="row">'+b('step:role','戻る')+'<span class="grow"></span>'+b(V.role==='host'?'step:taken':'step:wait','ログインして次へ','prime')+'</div>',
 taken:()=>'<h1>ホストはもうあります</h1><div class="box bad"><b>書斎の PC がホストです（今日 12:04 に確認）</b><p>ホストが2台になると、どちらが正本か分からなくなるため、この PC はホストにできません。</p></div><div class="pick"><button data-do="useTravel"><b>持ち出し用として使う</b><span>ふつうはこちら。今のホストは変わりません。</span></button><button data-do="move"><b>ホストをこの PC へ引っ越す</b><span>買い替えや故障のとき。今のホストの曲を移し終えてから切り替えます。</span></button></div>',
 wait:()=>'<div class="steps">1 役割 › 2 接続 › <b>3 承認</b> › 4 手元に置くもの</div><h1>ホスト PC かスマホで承認してください</h1><div class="box"><small>同じ符号が相手の「端末」の画面に出ます</small><span class="code">K7P2-94</span><p>符号が同じなら、相手の画面で「承認」を押します。承認するまで、曲はこの PC に届きません。</p></div><div class="row"><span class="grow dim">承認を待っています…</span>'+b('step:keep','（見本）承認された','prime')+'</div>',
 keep:()=>'<div class="steps">1 役割 › 2 接続 › 3 承認 › <b>4 手元に置くもの</b></div><h1>この PC に置くもの</h1><div class="box"><label class="check"><input type="checkbox" checked disabled><span>作曲した曲と、その版<small>すべて。圏外でも開いて直せます。</small></span></label><label class="check"><input type="checkbox" checked disabled><span>クラウドとの同期を許可した譜面と書き込み<small>許可していない曲は届きません。ホスト側で選べます。</small></span></label><label class="check"><input type="checkbox" data-check="recordings" '+(V.recordings?'checked':'')+'><span>楽器の録音（入れると、圏外でも仕上げの音まで作れます）<small>配布元から約3.0 GB を取得し、整えた後に約2.0 GB が残ります。途中で閉じても続きから。Cloudflare は通りません。</small></span></label></div>'+(V.recordings?'':'<div class="box note">仕上げの音はホストに頼みます。圏外では、すでに届いている音だけを聴けます。</div>')+'<div class="row"><span class="grow"></span>'+b('finish','はじめる','prime')+'</div>'};

function shelf(){
 const list=songs.filter(s=>s.kind===V.kind),both=!V.solved&&V.kind==='compose';
 return top_()+'<main class="main"><div class="wide" style="max-width:1240px">'+
 (V.net==='off'?'<div class="box note">圏外です。開く・直す・書き込む・練習はそのまま使えます。つながると自動で送ります。</div>':V.net==='halt'?'<div class="box note">ホストの奏が 昨日 23:10 から止まっています。直した所はクラウドで預かり、ホストの奏が開くと保存されます。</div>':'')+
 '<div class="row"><h2 class="grow">'+(V.kind==='compose'?'作曲した曲':'譜面')+'</h2>'+b('go:ask','ホストへの依頼')+b('go:sync','同期と保存')+(V.kind==='compose'?b('say:新しい曲も、まずこの PC に保存します。','＋ 新しい曲','prime'):b('say:取り込んだ楽譜は、この PC に保存してからホストへ送ります。','＋ 楽譜を取り込む','prime'))+'</div><div class="cards">'+
 list.map((s,n)=>{const [c,t]=status(s);return '<article class="card '+s.kind+'"><div class="art">'+Array.from({length:22},(_,i)=>'<i style="height:'+(22+Math.abs(Math.sin(i*.5+n*1.7))*70)+'%"></i>').join('')+'</div><div class="txt"><b>'+s.title+'</b><small>'+s.sub+'</small></div><div class="state '+c+'"><i class="dot '+(c||'')+'"></i>'+t+(s.both&&both?b('both','選ぶ'):s.job?b('go:ask','読み取り'):'')+'</div></article>'}).join('')+'</div></div></main>'}

const way=(a,c,h)=>'<div class="way">'+[a,c,h].map(([k,t,s])=>'<div class="'+k+'"><b>'+t+'</b>'+s+'</div>').join('')+'</div>';
function sync(){
 const sent=V.net!=='off',saved=V.net==='ok',[d,t]=host();
 const line=(s,what)=>'<div class="box song"><div><h3>'+s.title+'</h3><small>'+what+'</small></div>'+way(['ok','この PC','保存済み'],[sent?'ok':'now','クラウド',sent?'受付済み':'つながると送る'],[saved?'ok':sent?'now':'','ホスト',saved?'保存済み 12:04':'受け取り待ち'])+'</div>';
 return top_('同期と保存')+'<main class="main"><div class="wide"><div class="box '+(saved?'good':'note')+'"><div class="row"><i class="dot '+d+'"></i><h3 class="grow">'+t+'</h3>'+b('say:いまの状態を確かめました。','今すぐ確認')+'</div><p>'+(saved?(V.solved?'この PC で直した所は、すべてホストに保存されています。':'下の1曲のほかは、この PC で直した所をすべてホストに保存しました。'):sent?'2曲の直した所をクラウドが預かっています。この PC を閉じても失われません。':'2曲の直した所が、この PC だけにあります。つながるまで、この PC の曲を消さないでください。')+'</p></div>'+
 (V.solved?'':'<div class="box bad"><div class="row"><h3 class="grow">雨のネオン　両方で同じパートを直しました</h3>'+b('both','どちらを使うか選ぶ','prime')+'</div><p>別々のパートは合わせました。残りは「ベース」だけです。選ぶまで、両方とも残ります。</p></div>')+
 '<h2>この PC で直した曲</h2>'+line(songs[0],'第12版に、手元の変更 2 件')+line(songs[4],'書き込み 1 件')+
 '<h2>この PC に置いているもの</h2><div class="box"><div class="row"><span class="grow">作曲した曲と版</span><b>4.4 MB</b></div><div class="row"><span class="grow">譜面の原本</span><b>46 MB</b></div><div class="row"><span class="grow">楽器の録音</span><b>'+(V.recordings?'2.0 GB':'入れていません')+'</b>'+b('rec',V.recordings?'消す':'入れる')+'</div><small>大きさは、いまのホストにあるデータを測った値です。仕上げの音の作り置きは別に増えます（上限を選べます）。</small></div></div></main>'}

function ask(){
 const st=V.net==='ok'?['now','ホストで読み取り中','8ページ中 3ページ']:V.net==='halt'?['','ホストの奏が開くと始まります','昨日 23:10 から止まっています']:['','つながると送ります',''];
 const sent=V.net!=='off';
 return top_('ホストへの依頼')+'<main class="main"><div class="wide">'+(V.net==='halt'?'<div class="box note"><b>ホストが止まっています</b><p>依頼はクラウドが預かっています。送り直す必要はありません。家の PC で奏を開くと始まります。</p></div>':V.net==='off'?'<div class="box note">圏外です。依頼はこの PC に残り、つながると自動で送ります。</div>':'')+
 '<div class="box"><div class="row"><h3 class="grow">合成小品集　結で楽譜を読み取る</h3>'+b('say:取り消しました（見本）。','取り消す')+'</div>'+way(['ok','この PC','依頼を保存'],[sent?'ok':'now','クラウド',sent?'受付済み':'つながると送る'],[st[0],'ホスト',st[1]+(st[2]?'<br>'+st[2]:'')])+(V.net==='ok'?'<div class="meter"><i style="width:38%"></i></div>':'')+'<small>待つ間も、楽譜を見る・書き込むは続けられます。</small></div>'+
 (V.recordings?'<div class="box"><h3>仕上げの音</h3><p>この PC に録音があるので、ホストに頼まずに作れます。</p></div>':'<div class="box"><div class="row"><h3 class="grow">夜明けの艦隊　仕上げの音を作る</h3>'+b('say:取り消しました（見本）。','取り消す')+'</div>'+way(['ok','この PC','依頼を保存'],[sent?'ok':'now','クラウド',sent?'受付済み':'つながると送る'],[V.net==='ok'?'now':'','ホスト',V.net==='ok'?'音を作っています':'受け取り待ち'])+'<small>できた音はこの PC に届き、届くとクラウドから消えます（約2.5 MB／2分）。</small></div>')+
 '<div class="box good"><div class="row"><h3 class="grow">合成合奏曲　結で楽譜を読み取る</h3>'+b('say:結果を譜面と見比べる画面へ移ります。','結果を見る','prime')+'</div><small>昨日 21:40 に終わりました。確認する小節は 6 です。</small></div></div></main>'}

function devices(){
 const boss=V.seat==='host',dev=(cls,role,name,seen,act='')=>'<div class="box dev"><span class="badge '+cls+'">'+role+'</span><div><h3>'+name+'</h3><small>'+seen+'</small></div><div class="row">'+act+'</div></div>';
 return top_('端末')+'<main class="main"><div class="wide">'+(boss?'<div class="row"><p class="grow">承認と切り離しは、ホストとスマホからできます。</p>'+b('add','PC を足す','prime')+'</div>'+(V.approved?'':'<div class="box note"><div class="row"><div class="grow"><h3>承認待ち　「仕事部屋のノート」</h3><small>持ち出し用 ・ 1分前に申請</small></div><span class="code" style="font-size:22px">R4M8-21</span></div><div class="row"><small class="grow">相手の画面と同じ符号か確かめてください。</small>'+b('refuse','断る')+b('approve','承認','prime')+'</div></div>'):'<div class="box note">この PC は持ち出し用なので、一覧を見るだけです。承認と切り離しは、ホストかスマホで行います。盗まれた PC から、ほかの端末を切り離されないためです。</div>')+
 dev('h','ホスト','書斎の PC',(boss?'この PC ・ ':'')+(V.net==='halt'&&!boss?'昨日 23:10 から止まっています':'12:04 に確認'),boss?b('move','引っ越す'):'')+
 (V.gone?dev('','切り離し済み','持ち運びノート',V.wipe?'次につながったとき、手元の曲を消します ・ まだつながっていません':'つながりません ・ 手元の曲は残ります'):dev('t','持ち出し用','持ち運びノート',(boss?'':'この PC ・ ')+'11:58 に同期 ・ ホストへ未着なし',boss?b('cut','切り離す'):''))+
 (V.approved?dev('t','持ち出し用','仕事部屋のノート','いま承認しました',b('say:見本では1台目だけ切り離せます。','切り離す')):'')+dev('','スマホ','スマホ','今日 9:30 に同期',boss?b('say:見本では持ち出し用の PC だけ切り離せます。','切り離す'):'')+'</div></main>'}

const sheet=h=>{shade.innerHTML='<div class="sheet" role="dialog" aria-modal="true">'+h+'</div>';shade.hidden=false;shade.querySelector('button')?.focus()};
const shut=()=>{shade.hidden=true;shade.innerHTML=''};
const say=t=>{toast.textContent=t;toast.hidden=false;clearTimeout(say.t);say.t=setTimeout(()=>toast.hidden=true,3200)};
const two=()=>sheet('<h2>雨のネオン　ベースをどちらにしますか</h2><p>第9〜16小節の「ベース」を、ホストとこの PC の両方で直しました。ほかのパートの変更は、もう合わせてあります。</p><div class="both">'+[['host','ホストの版','昨日 22:15 ・ Claude','音を1オクターブ下げた'],['mine','この PC の版','今日 8:40 ・ あなた','リズムを細かくした']].map(([k,n,a,t])=>'<div><button data-do="pick:'+k+'" aria-pressed="'+(V.pick.bass===k)+'" style="width:100%"><b>'+n+'</b><small>'+a+'</small><br>'+t+'</button><p style="margin-top:6px">'+b('say:この場所を鳴らします（見本では無音）。','▶ 聴く')+'</p></div>').join('')+'</div><small>選ばなかった方も版として残り、いつでも戻せます。</small><div class="row"><span class="grow"></span>'+b('shut','あとで')+'<button data-do="solve" class="prime" '+(V.pick.bass?'':'disabled')+'>これにする</button></div>');
const cut=()=>sheet('<h2>「持ち運びノート」を切り離す</h2><p>押すとすぐ、この PC からの送受信と依頼を止めます。ホストの曲は変わりません。</p><label class="check"><input type="checkbox" data-check="wipe" '+(V.wipe?'checked':'')+'><span>その PC にある曲と楽譜も消す<small>なくしたときはこちら。次に奏がつながったときに消えます。まだ送っていない変更も消えます。</small></span></label><div class="box note"><p>つながらないままの PC の中身は、離れた所からは消せません。Windows のサインインとドライブの暗号化が守りになります。</p></div><div class="row"><span class="grow"></span>'+b('shut','やめる')+b('cutNow','切り離す','danger')+'</div>');
const acts={
 go:x=>{V.screen=x;V.seat==='host'&&x!=='devices'&&(V.seat='travel')},net:x=>V.net=x,seat:x=>{V.seat=x;V.screen='devices'},kind:x=>V.kind=x,role:x=>V.role=x,step:x=>V.step=x,
 useTravel:()=>{V.role='travel';V.step='wait'},finish:()=>{V.screen='shelf';say('曲と楽譜を受け取りました（見本）。')},shut,both:two,pick:x=>{V.pick.bass=x;two();return true},solve:()=>{V.solved=true;shut();say('合わせました。選ばなかった方も版に残しました。')},
 rec:()=>{V.recordings=!V.recordings},cut,cutNow:()=>{V.gone=true;shut();say('切り離しました。')},approve:()=>{V.approved=true;say('承認しました。曲を送り始めます。')},refuse:()=>{V.approved=true;V.approved=false;say('断りました（見本では残ります）。')},
 add:()=>sheet('<h2>PC を足す</h2><ol class="plain"><li>足す PC に、同じ奏のセットアップを入れる</li><li>「持ち出し用にする」を選ぶ</li><li>次の接続先を入れて、同じアカウントでログインする</li></ol><div class="box"><small>接続先</small><b>https://kanade.example.invalid</b></div><p>この画面に承認待ちが出たら、符号を見比べて承認します。</p><div class="row"><span class="grow"></span>'+b('shut','閉じる','prime')+'</div>'),
 move:()=>sheet('<h2>ホストを引っ越す</h2><ol class="plain"><li>今のホストで、受け取り待ちが 0 か確かめる</li><li>曲・楽譜・版を新しい PC へ写し、件数と中身を照合する</li><li>照合が済んだら切り替える。前のホストは持ち出し用になる</li></ol><div class="box note"><p>今のホストが壊れたときは、バックアップから戻して切り替えます。前のホストがあとで動いても、ホストには戻りません。</p></div><p class="dim">結は別に入れる必要があります。</p><div class="row"><span class="grow"></span>'+b('shut','閉じる','prime')+'</div>'),
 say:x=>{say(x);return true}};
function draw(){
 $('#kit').innerHTML='<b>見本</b><div>'+Object.entries(screens).map(([k,n])=>'<button data-do="go:'+k+'" aria-pressed="'+(V.screen===k)+'">'+n+'</button>').join('')+'</div>'+(V.screen==='first'?'':V.screen==='devices'?'<div>見ている PC '+[['travel','持ち出し用'],['host','ホスト']].map(([k,n])=>'<button data-do="seat:'+k+'" aria-pressed="'+(V.seat===k)+'">'+n+'</button>').join('')+'</div>':'<div>状態 '+Object.entries(nets).map(([k,n])=>'<button data-do="net:'+k+'" aria-pressed="'+(V.net===k)+'">'+n+'</button>').join('')+'</div>');
 app.innerHTML=V.screen==='first'?'<main class="main"><div class="first"><div>'+first[V.step]()+'</div></div></main>':{shelf,sync,ask,devices}[V.screen]();
}
document.addEventListener('click',e=>{const el=e.target.closest('[data-do]');if(!el)return;const [op,...x]=el.dataset.do.split(':');if(op==='go'&&x[0]==='first')V.step='role';if(acts[op](x.join(':'))!==true&&op!=='both'&&op!=='cut'&&op!=='add'&&op!=='move')draw()});
document.addEventListener('change',e=>{const k=e.target.dataset?.check;if(k){V[k]=e.target.checked;if(k==='recordings')draw()}});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!shade.hidden)shut()});
draw();
