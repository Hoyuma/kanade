// 曲の情報と表紙の決まり。合成の言葉だけを使う。
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {putPdf,putPicture,sharePdf,aboutView,aiWrites,blankAbout,cleanAbout,coverOf,joinAbout,missingIn,opening,settleIdea,settleTags,useCover,userWrites} from '../app/about.mjs';
import {parse} from '../engine/notation.mjs';
test('AI は空の欄に書き、利用者の欄には案を出すだけ。消した欄も利用者のもの',()=>{
 let a=userWrites(blankAbout(),{composer:'架空 一郎',memo:'終わりは静かに'},10);let r=aiWrites(a,{fields:{composer:'別の人',band:'弦楽四重奏',level:3,memo:'冒頭はチェロ',colour:'赤'}},'Claude',20);
 assert.deepEqual([r.said.written,r.said.ideas,r.said.refused],[['band','level'],['composer','memo'],['colour']]);let v=aboutView(r.about);assert.deepEqual(v.values,{composer:'架空 一郎',memo:'終わりは静かに',band:'弦楽四重奏',level:3});assert.deepEqual(v.by,{band:'Claude',level:'Claude'});assert.deepEqual(v.ideas,{composer:['別の人','Claude'],memo:['冒頭はチェロ','Claude']});
 a=settleIdea(settleIdea(r.about,'memo',true,30),'composer',false,30);v=aboutView(a);assert.equal(v.values.memo,'終わりは静かに\n冒頭はチェロ');assert.equal(v.values.composer,'架空 一郎');assert.deepEqual(v.ideas,{});assert.ok(!v.by.memo);
 a=userWrites(a,{band:''},40);r=aiWrites(a,{fields:{band:'合唱'}},'Claude',50);assert.equal(aboutView(r.about).values.band,undefined,'消した欄へ勝手に入れない');assert.deepEqual(aboutView(r.about).ideas.band,['合唱','Claude']);
 a=userWrites(a,{level:3},60);assert.ok(!aboutView(a).by.level,'同じ値でも、自分で決めたら印が消える');assert.throws(()=>userWrites(a,{level:9}));assert.equal(aboutView(userWrites(a,{level:''},70)).values.level,undefined);
 assert.equal(aiWrites(a,{fields:{memo:'x'}},'user',80).about.ideas.memo[2],'AI','利用者を名乗れない');
});
test('別々に書いたものは、欄ごとに新しい方が残る。順番によらない',()=>{
 const base=userWrites(blankAbout(),{composer:'甲'},10),x=userWrites(base,{composer:'乙',event:'春'},20),y=aiWrites(userWrites(base,{memo:'丙'},25),{fields:{band:'金管'},tags:[{name:'静か',why:'弱い音'}]},'Claude',30).about,j=joinAbout(x,y);
 assert.deepEqual(j,joinAbout(y,x));assert.deepEqual(aboutView(j).values,{composer:'乙',event:'春',memo:'丙',band:'金管'});assert.equal(missingIn(j,x),null);assert.deepEqual(Object.keys(missingIn(x,j).facts).sort(),['band','memo']);assert.deepEqual(joinAbout(x,missingIn(x,j)),j);
 const wild=cleanAbout({facts:{composer:['丁',9e15,'a'],bad:['x',1,'a'],level:['9',5,'a'],memo:[{},5,'a']},ideas:{memo:[null,3,'a']},tags:{ok:['new','',5,'a'],x:['?','',5,'a']},cover:['<script/>',5,'a'],use:['gif',5,'a'],own:['data:text/html;base64,AA',5,'a'],page:['http://x',5,'a'],pdf:[{name:'../a',size:1,hash:'x'},5,'a'],share:[1,5,'a']},1000);assert.deepEqual(wild,{facts:{composer:['丁',1000,'a']},ideas:{memo:[null,3,'a']},tags:{ok:['new','',5,'a']},cover:null,use:null});assert.deepEqual(cleanAbout('x'),blankAbout());
});
test('タグの候補は、決めたら二度と聞かない',()=>{
 let a=aiWrites(blankAbout(),{tags:[{name:'行進曲',why:'刻み'},'静か',{name:''},{name:'長'.repeat(31)}]},'Claude',10).about;assert.deepEqual(aboutView(a).tags.map(t=>t.name),['行進曲','静か']);a=settleTags(a,{行進曲:true,静か:false,無い:true},20);assert.deepEqual(aboutView(a).tags,[]);assert.deepEqual(aiWrites(a,{tags:['静か','行進曲']},'Claude',30).said.tags,[]);
});
test('表紙の SVG は図形だけ。スクリプト・外部・文字・スタイルは通さない',()=>{
 const ok='<?x?>',good='<svg xmlns="http://www.w3.org/2000/svg" width="160" height="100" viewBox="0 0 160 100"><!-- 夜 --><defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="#123"/><stop offset="1" stop-color=\'rgb(200, 100, 50)\'/></linearGradient></defs><rect width="160" height="100" fill="url(#g)"/><g transform="translate(4 -2.5)"><path d="M0 1L2,3Z" stroke="red"/></g></svg>',clean=coverOf(good);assert.equal(coverOf(clean),clean,'保存したものを読み直しても同じ');assert.ok(!/<!--| width="160" height="100" viewBox/.test(clean));
 const wrap=x=>'<svg viewBox="0 0 160 100">'+x+'</svg>';for(const x of ['<script>alert(1)</script>','<image href="x"/>','<use href="#a"/>','<text x="1">a</text>','<rect onload="x"/>','<rect style="fill:red"/>','<rect fill="url(http://a/b)"/>','<rect fill="URL(//a)"/>','<rect fill="url(#a) url(//b)"/>','<foreignObject/>','<a><rect/></a>','<animate/>','<rect fill="&#x75;rl(x)"/>','<rect fill="re\\64"/>','<g>','</g>','あ','<rect x=1/>','<rect x="1" x="2"/>','<svg viewBox="0 0 1 1"/>','<rect xlink:href="x"/>','<path d="M0 0"/><!--'])assert.throws(()=>coverOf(wrap(x)),x);
 for(const x of [ok+good,'','<rect/>','<svg></svg>',good+good,good+'x',wrap('<g/>'.repeat(1501)),wrap('<path d="'+'1 '.repeat(16000)+'"/>')])assert.throws(()=>coverOf(x));
 const r=aiWrites(blankAbout(),{cover:good},'Claude',10).about;assert.deepEqual([aboutView(r).use,aboutView(r).cover],['ai',10]);assert.equal(aboutView(useCover(r,'auto',20)).use,'auto');assert.deepEqual(cleanAbout(r,100),r);
});
test('冒頭の譜面は、音の始まる小節から、旋律と低音の2つを取る',()=>{
 const p=parse('title 合成\nkey G\ntempo 1 90\npart vln1\npart vln2\npart vc\npart tp\n@vln1 3 {mf} g5:8 a5 b5 c6 d6 c6 b5 a5 | g5:1\n@vln2 3 {p} g4:1 | g4:1\n@vc 3 {p} g2:1 | d2:1\n@tp 12 {f} c5:1'),o=opening(p);
 assert.deepEqual([o.bar,o.span,o.part,o.piece.parts.map(x=>x.id)],[3,3,'vln1',['vln1','vc']]);assert.ok(JSON.stringify(o.piece).length<JSON.stringify(p).length);assert.equal(opening(parse('title 空\npart vln1')),null);
});
test('表紙は、選んだ画像・PDF・AI・自動の順。選び直せ、PDF を替えると前の1ページ目は使わない',()=>{
 const url='data:image/jpeg;base64,/9j/4AAQ',pdf=c=>({name:'架空.pdf',size:9,hash:c.repeat(64)}),svg='<svg viewBox="0 0 16 10"><rect width="16" height="10"/></svg>';let a=aiWrites(blankAbout(),{cover:svg},'Claude',10).about;assert.equal(aboutView(a).use,'ai');
 a=putPdf(a,pdf('a'),'Claude',20);assert.equal(aboutView(a).use,'pdf','AI が入れても、PDF が先');a=useCover(a,'ai',30);a=putPdf(a,pdf('b'),'Claude',40);assert.equal(aboutView(a).use,'ai','利用者が選んだものは変えない');a=putPdf(a,pdf('c'),'user',50);assert.equal(aboutView(a).use,'pdf');
 a=putPicture(a,'page',url,'user',60);assert.equal(aboutView(a).page,60);const b=putPdf(a,pdf('d'),'user',70);assert.equal(aboutView(b).page,0);assert.equal(putPdf(b,pdf('d'),'user',80),b,'同じ PDF なら何も変わらない');
 a=putPicture(b,'own',url,'user',90);assert.equal(aboutView(a).use,'own');assert.equal(aboutView(useCover(a,'auto',99)).use,'auto');assert.throws(()=>useCover(blankAbout(),'own'));assert.throws(()=>putPicture(a,'own','data:image/svg+xml;base64,AA'));assert.throws(()=>putPicture(a,'own','data:image/png;base64,'+'A'.repeat(64000)));
 assert.equal(aboutView(a).share,false,'言われるまで PDF は送らない');assert.equal(aboutView(sharePdf(a,true)).share,true);assert.deepEqual(cleanAbout(a,1e13),a);assert.deepEqual(joinAbout(b,a),joinAbout(a,b));
 // 0.28 の奏は、画像と PDF を知らない。通っても、こちらの分は消えない
 const old=({own,page,pdf,share,...x})=>({...x,use:null});assert.deepEqual(aboutView(joinAbout(a,cleanAbout(old(a),1e13))),aboutView(a));
});
