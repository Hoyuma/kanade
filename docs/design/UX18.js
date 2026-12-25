// 画面案18の見本。楽譜は乱数で作った合成。保存も通信もしない。
const $=(s,r=document)=>r.querySelector(s),app=$('#app');
const S={size:'',mode:'ok',view:'print',work:'play',at:1,page:0,on:false,follow:true,fixed:false,said:{}};
// 印刷は16小節、5〜8小節は反復。打ち込みは反復を開いて20小節
const PRINTED=16,route=[1,2,3,4,5,6,7,8,5,6,7,8,9,10,11,12,13,14,15,16],BARS=route.length;
const doubtful=()=>S.mode==='doubt'&&!S.fixed,printOf=b=>doubtful()&&route[b-1]>=9&&route[b-1]<=12?null:route[b-1],barsOf=p=>route.flatMap((q,i)=>q===p?[i+1]:[]);
const rnd=seed=>{let x=seed*7919+13;return()=>(x=(x*48271)%2147483647)/2147483647};
const parts=['Fl.','Cl.','Hn.','Cb.'];
function music(p,s,x,w,y,g,ink){ // 1小節ぶんの合成の音符
 const r=rnd(p*31+s*7+5);for(let i=0;i<4;i++)r();
 const n=s===3?2:r()<.2?0:[2,4,4,8][Math.floor(r()*4)];let o='';
 if(!n)return `<rect x="${x+w/2-g*.6}" y="${y+g}" width="${g*1.2}" height="${g*.5}" fill="${ink}"/>`;
 const up=s%2===1,pts=[],G=n>4?.8:1;let h=3+Math.floor(r()*3);
 for(let i=0;i<n;i++){h=Math.max(0,Math.min(8,h+Math.floor(r()*5)-2));pts.push([x+w*(.1+.84*i/n)+g*.6,y+4*g-h*g/2])}
 const half=n===2,end=k=>{const q=pts.slice(k,k+4).map(a=>a[1]);return up?Math.min(...q)-g*2.8:Math.max(...q)+g*2.8},dx=(up?.55:-.55)*g*G;
 pts.forEach(([a,b],i)=>o+=`<ellipse cx="${a}" cy="${b}" rx="${g*.6*G}" ry="${g*.42*G}" transform="rotate(-20 ${a} ${b})" ${half?`fill="none" stroke-width="${g*.2}"`:`fill="${ink}"`} stroke="${ink}"/><path d="M${a+dx} ${b}V${n>4?end(i-i%4):b+(up?-g*3.1:g*3.1)}" stroke="${ink}" stroke-width="${g*.14}"/>`);
 if(n>4)for(const i of[0,4])o+=`<path d="M${pts[i][0]+dx} ${end(i)}H${pts[i+3][0]+dx}" stroke="${ink}" stroke-width="${g*.45}"/>`;
 return o;
}
const sheets={print:{per:8,rows:2},typed:{per:8,rows:2}},W0=760,H0=1040;
/** kind: print は印刷の小節、typed は打ち込みの小節（反復を開いた番号） */
function draw(kind,page){
 const c=sheets[kind],scan=kind==='print',ink=scan?'#33302d':'#111',col=c.per/c.rows,g=scan?9.5:9,L=80,W=W0-L-26,total=scan?PRINTED:BARS;let o='',hit='';
 for(let r=0;r<c.rows;r++){
  if(page*c.per+r*col>=total)break;
  const y0=(page?95:150)+r*445,gap=88,bot=y0+3*gap+4*g,count=Math.min(col,total-page*c.per-r*col);
  o+=`<path d="M${L} ${y0}V${bot}" stroke="${ink}" stroke-width="2.4"/>`;
  parts.forEach((n,s)=>{const y=y0+s*gap;o+=`<text x="${L-9}" y="${y+2.7*g}" text-anchor="end" font-size="16" font-family="serif" fill="${ink}">${n}</text>`;for(let k=0;k<5;k++)o+=`<path d="M${L} ${y+k*g}H${L+W*count/col}" stroke="${ink}" stroke-width="${scan?1.2:.8}"/>`});
  for(let i=0;i<count;i++){
   const b=page*c.per+r*col+i+1,w=W/col,x=L+i*w,e=x+w,p=scan?b:route[b-1];
   o+=`<path d="M${e} ${y0}V${bot}" stroke="${ink}" stroke-width="1.5"/>`;
   const dots=q=>[0,1,2,3].map(s=>[1.5,2.5].map(k=>`<circle cx="${q}" cy="${y0+s*gap+k*g}" r="2.3" fill="${ink}"/>`).join('')).join('');
   if(scan&&p===8)o+=`<path d="M${e-1} ${y0}V${bot}" stroke="${ink}" stroke-width="5"/>`+dots(e-10);
   if(scan&&p===5)o+=`<path d="M${x+2} ${y0}V${bot}" stroke="${ink}" stroke-width="5"/>`+dots(x+11);
   const pad=scan&&p===5?10:3;parts.forEach((_,s)=>o+=music(p,s,x+pad,w-pad-(scan&&p===8?12:3),y0+s*gap,g,ink));
   if(!i)o+=`<text x="${L}" y="${y0-14}" font-size="14" font-style="italic" font-family="serif" fill="${ink}">${b}</text>`;
   const bs=scan?barsOf(p):[b],on=scan?S.mode!=='new'&&printOf(S.at)===p:S.at===b,doubt=scan&&doubtful()&&p>=9&&p<=12;
   hit+=`<rect class="bar${on?' on':''}${doubt?' doubt':''}${bs.some(q=>S.said[q])?' said':''}" data-bar="${b}" data-kind="${kind}" x="${x+1}" y="${y0-9}" width="${w-2}" height="${bot-y0+18}" rx="5" role="button" aria-label="${b}小節"/>`;
   if(scan&&S.mode!=='new')hit+=`<text class="num" x="${e-5}" y="${y0-14}" text-anchor="end">${doubt?'?':bs.join('・')}</text>`;
  }
 }
 const title=page?'':`<text x="${W0/2}" y="62" text-anchor="middle" font-size="27" font-family="serif" fill="${ink}">水辺の行進</text><text x="${W0/2}" y="88" text-anchor="middle" font-size="14" font-family="serif" fill="${ink}">合成の曲</text>`;
 const mark=scan?`<path d="M560 ${page?962:122}q30 -14 66 -2" fill="none" stroke="#3d5fb0" stroke-width="3"/><text x="560" y="${page?948:108}" font-size="18" fill="#3d5fb0" font-family="cursive">あわてない</text>`:'';
 const spots=scan?Array.from({length:40},(_,i)=>{const r=rnd(i+page*50+3);r();return `<circle cx="${r()*W0}" cy="${r()*H0}" r="${r()*1.1}" fill="#6b665e"/>`}).join(''):'';
 // スマホで欄を開いているときは、見ている段だけを大きく出す
 const row=S.mode==='doubt'&&page===1&&doubtful()?0:Math.floor(((scan?route[S.at-1]:S.at)-1)%8/4),near=narrow()&&S.work==='write'&&S.mode!=='new',box=near?`0 ${(page?95:150)+row*445-45} ${W0} 385`:`0 0 ${W0} ${H0}`;
 return `<svg viewBox="${box}" role="img" aria-label="${scan?'原譜':'打ち込み'} ${page+1}ページ"><rect width="${W0}" height="${H0}" fill="${scan?'#f6f3ec':'#fff'}"/>${spots}<g transform="rotate(${scan?-.5:0} 380 520)">${title}${o}${mark}${hit}</g></svg>`;
}
const pageFor=(kind,b)=>Math.floor(((kind==='typed'?b:route[b-1])-1)/8),pages=k=>Math.ceil((k==='print'?PRINTED:BARS)/sheets[k].per),narrow=()=>app.clientWidth<=760;
const shown=()=>S.mode==='new'?'print':S.view==='both'&&narrow()?'print':S.view;
function head(){
 const isNew=S.mode==='new',v=shown(),st=isNew?['warn','原譜だけ・音なし']:doubtful()?['warn','枠の見直し 1段']:['','音あり'],tab=(n,t,x='')=>`<button ${x} data-view="${n}" aria-pressed="${v===n}">${t}</button>`;
 $('#top').innerHTML=`<button data-do="shelf" aria-label="棚へ戻る">‹</button><h2 class="grow">水辺の行進</h2><span class="state ${st[0]}">${st[1]}</span><div class="seg" id="view">${tab('print','原譜')}${isNew?'':tab('typed','打ち込み')+tab('both','並べる','class="wide"')}</div>${isNew?'':`<div class="seg" id="work"><button data-work="play" aria-pressed="${S.work==='play'}">練習</button><button data-work="write" aria-pressed="${S.work==='write'}">作曲</button></div>`}<button data-do="send" class="wide">スマホへ</button>`;
}
function side(){
 if(S.mode==='new')return `<aside id="side"><section class="box"><h3>取り込んだ原譜</h3><div class="steps"><div class="done"><i>済</i><span>向き・傾き・段・小節線を調べた<br><small>2ページ、16小節。反復1か所</small></span></div><div class="done"><i>済</i><span>結が、段の頭の番号を読んだ<br><small>数えた小節と一致</small></span></div><div><i>3</i><span>打ち込みを作る<br><small>段ごとの切り抜きと小節の数を渡し、写し漏れをその場で見つけます</small></span></div></div><div class="row"><button class="prime" data-do="type-ai">Claude Code・Codex に頼む</button><button data-do="type-yui">結に頼む</button></div><small>打ち込みがなくても、見る・書き込む・めくるは使えます。</small></section></aside>`;
 if(S.work!=='write')return '';
 const p=printOf(S.at),l=p?barsOf(p):[];
 return `<aside id="side">${doubtful()?`<section class="box warn"><h3>枠の見直し　2ページの1段目</h3><p>点線の段の最初は、打ち込みの何小節目ですか。</p><small>休みが続き、中身だけでは決めきれませんでした。1つ決めれば、残りは順に決まります。</small><div class="row">${[12,13,14].map(n=>`<button data-first="${n}">${n}</button>`).join('')}</div><div class="row"><button data-do="yui">結にもう一度</button><button data-do="ai">AI に見てもらう</button></div><small>AI に渡すのは、迷った段の切り抜き1枚と短い文だけです。</small></section>`:''}<section class="box"><h3>${S.at}小節${l.length>1?`（原譜の ${p} 小節・${l.indexOf(S.at)+1}回目）`:''}</h3><textarea id="say" rows="2" placeholder="例　クラリネットの3つ目の音が原譜と違う" aria-label="この小節への指示"></textarea><button class="prime" data-do="say">この小節に指示を残す</button><small>AI には、指示と原譜の場所が一緒に伝わります。</small></section>${Object.entries(S.said).map(([b,t])=>`<p class="said-note"><b>${b}小節</b>　${t}<br><small>PC に保存・未対応</small></p>`).join('')}</aside>`;
}
function main(){
 const v=shown(),kinds=v==='both'?['print','typed']:[v];
 $('#main').innerHTML=kinds.map(k=>{const pg=S.follow?pageFor(k,S.at):Math.min(S.page,pages(k)-1);if(k===kinds[0])S.page=pg;return `<section class="pane"><div class="sheet">${draw(k,pg)}</div><small>${k==='print'?'原譜':'打ち込み'}　${pg+1} / ${pages(k)} ページ</small></section>`}).join('')+side();
}
function play(){
 const p=S.mode==='new'?null:printOf(S.at),l=p?barsOf(p):[];
 $('#play').innerHTML=(S.mode==='new'?'<div id="pos"><b>音はまだありません</b><small>打ち込みができると、この原譜の上を再生の位置が進みます</small></div>':`<button data-do="prev" aria-label="1小節戻る">⏮</button><button class="prime" data-do="play" aria-label="${S.on?'止める':'再生'}">${S.on?'⏸':'▶'}</button><button data-do="next" aria-label="1小節進む">⏭</button><div id="pos"><b>${S.at} / ${BARS} 小節</b><small>${p?`原譜 ${Math.floor((p-1)/8)+1}ページ${l.length>1?`・反復 ${l.indexOf(S.at)+1}回目`:''}`:'原譜の場所は見直し中'}</small></div>${S.follow?'':`<button data-do="back" aria-label="再生の位置へ戻る">${narrow()?'◎':'再生の位置へ'}</button>`}`)+'<button data-do="pp" aria-label="前のページ">‹</button><button data-do="pn" aria-label="次のページ">›</button>';
}
function render(){
 const keep=$('#say')?.value??'';head();main();play();if(keep&&$('#say'))$('#say').value=keep;
 for(const b of document.querySelectorAll('#size button'))b.setAttribute('aria-pressed',b.dataset.size===S.size);for(const b of document.querySelectorAll('#mode button'))b.setAttribute('aria-pressed',b.dataset.mode===S.mode);
}
let tt;function toast(t){const e=$('#toast');e.textContent=t;e.hidden=false;clearTimeout(tt);tt=setTimeout(()=>e.hidden=true,2600)}
function win(h){$('#shade').innerHTML=`<div class="win" role="dialog" aria-modal="true">${h}<button data-do="close">閉じる</button></div>`;$('#shade').hidden=false;$('#shade button').focus()}
let timer;function run(on){S.on=on;clearInterval(timer);if(on)timer=setInterval(()=>{if(S.at>=BARS){run(false);S.at=1}else S.at++;render()},900)}
const step=d=>{S.at=Math.max(1,Math.min(BARS,S.at+d));S.follow=true},turn=d=>{S.page=Math.max(0,Math.min(pages(shown()==='typed'?'typed':'print')-1,S.page+d));S.follow=false};
const acts={prev:()=>step(-1),next:()=>step(1),play:()=>{S.follow=true;run(!S.on)},pp:()=>turn(-1),pn:()=>turn(1),back:()=>{S.follow=true},close:()=>{$('#shade').hidden=true},shelf:()=>toast('棚には、原譜と打ち込みが1枚のカードで並びます'),
 say:()=>{const t=$('#say').value.trim();if(!t)return toast('違う所を一言書いてください');S.said[S.at]=t.replace(/[<>&]/g,'');$('#say').value='';toast(S.at+'小節に残しました')},
 yui:()=>toast('結が、段の頭の番号を読み直します（この PC の中だけ）'),ai:()=>toast('Claude Code か Codex で「奏の枠の見直しをお願い」と頼みます'),
 'type-ai':()=>toast('Claude Code か Codex で「この原譜を打ち込んで」と頼みます'),'type-yui':()=>toast('結に依頼しました（見本）'),
 send:()=>win('<h2>スマホと持ち出し用 PC へ</h2><p>原譜は PDF のままではなく、ページごとの画像で送ります。細かさは元と同じで、紙の色と汚れだけ薄くします。</p><div class="steps"><div class="done"><i>済</i><span>小さな絵（めくる・先読み用）</span></div><div class="done"><i>済</i><span>原寸の絵（拡大用）　1ページ 平均 約0.12 MB<br><small>20ページの曲で 約2〜3 MB</small></span></div><div><i>→</i><span>端末が受け取ると、クラウドから消えます<br><small>元の PDF は、この PC から出しません</small></span></div></div><div class="row"><button class="prime" data-do="close">この曲の原譜も送る</button><button data-do="close">音だけ送る</button></div>'),
 ask:()=>win('<h2>決めてほしい点</h2><ol><li><b>原譜の画像を、音と一緒にスマホへ送るか</b><br>おすすめ　音を送る曲では一緒に送る。曲ごとに止められる。<small>（今は曲ごとの許可）</small></li><li><b>迷った段を誰が先に見るか</b><br>おすすめ　結 → 残った段だけ、あなたが選ぶか、Claude Code・Codex に頼む。</li><li><b>棚の「作曲／譜面」をどうするか</b><br>おすすめ　今は残し、原譜と打ち込みがそろった曲から1枚にまとめる。棚を1つにするのは最後。</li><li><b>送る絵の紙の色</b><br>おすすめ　白くして汚れを薄める。元の色は PC でいつでも見られる。</li></ol>')};
document.addEventListener('click',e=>{
 const b=e.target.closest('button,.bar');if(!b)return;const d=b.dataset;
 if(d.bar){
  if(S.mode==='new')return toast(`${d.bar}小節　音はまだありません`);let n=+d.bar;
  if(d.kind==='print'){const l=barsOf(n);if(doubtful()&&n>=9&&n<=12)return toast('この段は見直し中です。「作曲」で決められます');n=l[0]===S.at&&l[1]?l[1]:l[0];if(l[1])toast(`反復の ${l.indexOf(n)+1}回目（${n}小節）。もう一度押すと ${2-l.indexOf(n)}回目`)}
  S.at=n;S.follow=true;
 }
 else if(d.size!==undefined){S.size=d.size;$('#hold').className=S.size}
 else if(d.mode){run(false);Object.assign(S,{mode:d.mode,fixed:false,at:1,follow:true,said:{}});if(d.mode==='doubt')Object.assign(S,{at:12,work:'write',view:'print',follow:false,page:1})}
 else if(d.view){S.view=d.view;S.follow=true}else if(d.work)S.work=d.work;
 else if(d.first){if(d.first==='13'){Object.assign(S,{fixed:true,at:13,follow:true});toast('13小節から順に決まりました')}else toast('見本では 13 が正しい答えです')}
 else if(d.do)acts[d.do]?.();
 render();
});
let sx=null;document.addEventListener('pointerdown',e=>{sx=e.target.closest('.sheet')?[e.clientX,e.clientY]:null});
document.addEventListener('pointerup',e=>{if(sx&&Math.abs(e.clientX-sx[0])>60&&Math.abs(e.clientY-sx[1])<50){turn(e.clientX<sx[0]?1:-1);render()}sx=null});
document.addEventListener('keydown',e=>{if(e.target.matches('textarea'))return;if(e.key==='ArrowRight'||e.key==='ArrowLeft'){turn(e.key==='ArrowRight'?1:-1);render()}else if(e.key==='Escape')$('#shade').hidden=true});
addEventListener('resize',render);render();
