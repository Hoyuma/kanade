// 画面案14の校訂の道具を、今の実装から抜き出す。手で書き写さないので漏れない。
//   node tools/ux14_signs.mjs          docs/design/UX14-signs.js を書く
//   node tools/ux14_signs.mjs --check  実装と見本の一覧が同じか調べる
import {readFileSync,writeFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {brotliDecompressSync} from 'node:zlib';
globalThis.location={origin:'http://127.0.0.1:5178'};globalThis.innerWidth=1440;globalThis.innerHeight=900; // PC で開いた画面として描く
// コマンド一覧は npm run build が作る。ここでは版管理済みの表を使うので空でよい。
registerHooks({resolve:(s,c,next)=>s==='./catalog.mjs'?{url:'data:text/javascript,export default []',shortCircuit:true}:next(s,c)});
const {families,tips,familySections,signButton,durations,noteSign}=await import('../app/palettes.mjs');
const {workspace,sidePanel}=await import('../app/workspace.mjs');
const {palette,transport}=await import('../app/ui.mjs');
const {fixView}=await import('../app/fix-view.mjs');
const {issueCard,barTools,kinds}=await import('../app/issues.mjs');
const {voicePanel}=await import('../app/voices.mjs');
const {createScore}=await import('../app/document.mjs');
const {readFont}=await import('../engine/font.mjs');

const font=readFont(readFileSync(new URL('../app/bravura.woff2',import.meta.url)),{unpack:brotliDecompressSync});
const r=v=>Math.round(v*100)/100;
/** 記号の字形を線の絵に変える。見本に音楽フォントを付けないため。 */
function drawn(svg){
 let box=[Infinity,Infinity,-Infinity,-Infinity];const parts=[];
 const out=svg.replace(/<text x="([-\d.]+)" y="([-\d.]+)" font-size="([-\d.]+)">([^<]*)<\/text>/g,(_,x,y,size,text)=>{
   let at=+x;const k=size/font.em;let d='';
   for(const ch of text){const g=font.gid(ch.codePointAt(0));if(!g)throw Error('字形がありません '+ch.codePointAt(0).toString(16));
     for(const [c,...v] of font.outline(g)){const q=v.map((n,i)=>i%2?+y-n*k:at+n*k);for(let i=0;i<q.length;i+=2)box=[Math.min(box[0],q[i]),Math.min(box[1],q[i+1]),Math.max(box[2],q[i]),Math.max(box[3],q[i+1])];d+=c+q.map(r).join(' ')}
     at+=font.advance(g)*k}
   parts.push(d);return '<path d="'+d+'Z"/>';
 });
 if(!parts.length)return svg;
 if(svg.includes('fill="none"'))return out; // タイ・スラーは元の置き方のまま
 const p=1.5,w=box[2]-box[0],h=box[3]-box[1];
 return out.replace(/viewBox="[^"]*"/,'viewBox="'+[box[0]-p,box[1]-p,w+2*p,h+2*p].map(r).join(' ')+'" style="aspect-ratio:'+r((w+2*p)/(h+2*p))+'"');
}
const face=h=>h.replace(/<svg.*?<\/svg>/g,drawn);
const plain=h=>h.replace(/<small>.*?<\/small>/g,'').replace(/<[^>]*>/g,'').replaceAll('&gt;','>').replaceAll('&lt;','<').replaceAll('&amp;','&').trim();
/** 描いた画面から [操作, 名前, 見た目] を順に取り出す。見出しごとに分ける。 */
function buttons(html){
 const out=[['',[]]];
 for(const m of html.matchAll(/<h[34]>(.*?)<\/h[34]>|<button([^>]*)>([\s\S]*?)<\/button>/g)){
   if(m[1]!=null){out.push([plain(m[1]),[]]);continue}
   const op=/data-do="([^"]*)"/.exec(m[2])?.[1];if(!op)continue;
   const list=out.at(-1)[1];if(list.some(x=>x[0]===op))continue;
   list.push([op,/aria-label="([^"]*)"/.exec(m[2])?.[1]||plain(m[3]),face(m[3]).replace(/<small>.*?<\/small>/g,''),...(/class="[^"]*\blong\b/.test(m[2])?['long']:[])]);
 }
 return out.filter(g=>g[1].length);
}
const only=(html,a,b)=>{const i=html.indexOf(a);if(i<0)throw Error('画面の作りが変わりました '+a);const j=b?html.indexOf(b,i):html.length;if(j<0)throw Error('画面の作りが変わりました '+b);return html.slice(i,j)};

// 画面を描くための合成の譜面
const tone=(p,x={})=>({p,d:2,r:false,a:0,art:'',dyn:'',finger:'',...x});
const make=()=>createScore({title:'見本',part:'Violin',genre:'',concert:'',bass:false,bars:Array.from({length:12},()=>[tone(30),tone(31),tone(32),tone(33)])}),c=make();
const u={workspace:'correct',mode:'select',event:0,lane:1,palette:true,layout:'reflow',flow:'page',cols:3,rows:4,zoom:1,opacity:60,page:1,viewbar:true,family:0,duration:2,visible:true};
const full=make();full.file={};full.notes=[{page:1}];full.measures[3].breakBefore='system';Object.assign(full.measures[5],{restSpan:4,candidates:[{}],regions:[],review:{decision:'new',changes:[{id:full.measures[5].events[0].id,from:[30,0],to:[31,0]}],items:[]}});
const page=(x={},view='edit',ready=true,c=full)=>workspace(c,{...u,...x},5,view,ready,3,'','',transport(c,u,0,12,96,false,false));
const wide=page(),all=page({layout:'page'},'overlay'),pre=page({prefix:true});
const chord={...tone(30),chord:[tone(32)],trillPhase:'start',harmony:'C'},m={...c.measures[5],events:[chord,...c.measures[5].events.slice(1)]};
const fix=k=>fixView(c,{...u,fix:k,fixing:true,canFrame:true},5,0,'edit','',{ready:true,why:'',start:4,count:3});
const merge=(...lists)=>{const seen=new Set(),out=[];for(const g of lists.flat()){const l=g[1].filter(x=>!seen.has(x[0])&&seen.add(x[0]));if(l.length)out.push([g[0],l])}return out};
const flat=(...lists)=>merge(...lists).flatMap(g=>g[1]);
// 小節番号など、その場で決まる値は落とす
const loose=l=>l.map(([op,...x])=>[op.replace(/^(splitBar|joinBars|blankAt|restCount|dropBars|memoBar|frames|map|memberTie|memberCue)(:.*)$/,(_,a,b)=>a==='joinBars'?a+(b===':4:5'?':prev':b===':5:6'?':next':':range'):a==='blankAt'?a+(b===':5'?':before':':after'):a+(a.startsWith('member')?b:'')),...x]);
const longBar=make();longBar.measures[5].restSpan=4;
const head=k=>{const h=palette(c,{...u,family:k},5,0);return h.slice(0,h.indexOf('<h3>'))};
const out={
 families:families.map((t,k)=>[t,tips[k],familySections(k).map(([title,l])=>[title,buttons(l.map(x=>signButton(x)).join('')).flatMap(g=>g[1])])]),
 key:flat(buttons(only(wide,'<div class="command keybar">','<div class="familybar">'))),
 view:loose(flat(buttons(only(wide,'<div class="command viewbar">','<div class="stage">')),buttons(only(all,'<div class="command viewbar">','<div class="stage">')),buttons(only(pre,'<div class="command viewbar">','<div class="stage">')))),
 line:flat(buttons(only(page({rangeId:'x',zoom:2}),'<div class="select-line">','</section>')),buttons(only(wide,'<div class="select-line">','</section>'))),
 list:loose(flat(buttons(only(sidePanel(full,{...u,panel:'check'},5,''),'<div class="inspector inside">','</aside>')))).filter(x=>!x[0].startsWith('review:')),
 review:flat(buttons(only(palette(full,{...u,family:0},5,0),'check-entry','<div class="details">')),[['',[['reviewedSource','原譜で確認した','原譜で確認した']]]]),
 head:flat(buttons(head(0))),
 notes:merge(buttons(only(fix('notes'),'<div class="fix-body">','</aside>'))),
 step:flat(buttons(only(fixView(c,{...u,fix:'signs',from:'x'},5,0,'edit','',{ready:true,start:4,count:3}),'fix-step','</p>'))),
 focus:flat(buttons(only(fix('signs'),'<div class="fix-top">','<div class="stage">'))),
 card:loose(flat(buttons(issueCard(c,5,{left:3,anchored:true})))).concat([['settle:keep','合っている','✓ 合っている'],['settle:accept','提案どおりに直す','提案どおりに直す']]).filter((x,i,l)=>l.findIndex(y=>y[0]===x[0])===i),
 bars:loose(flat(buttons(barTools(longBar,5,null,'')),buttons(barTools(longBar,5,[5,7],'')))),
 voice:loose(flat(buttons(voicePanel({...m,layers:{2:[chord,tone(31)]}},2,0)),buttons(voicePanel(m,1,0)))),
 play:flat(buttons(only(wide,'<div class="playerbar">')),buttons(transport(c,{...u,workspace:'practice',rehearse:{label:'範囲'}},0,12,96,false,false))),
 all:flat(buttons(only(wide,'<div class="familybar">','<div class="stage">'))).filter(x=>x[0]==='families'),
 next:durations.map(([d,t])=>['unitLength:'+d,t,face(noteSign(d))]),
 kinds:Object.entries(kinds).map(([k,[a,b,t]])=>[k,a,b,t]),
 commands:readFileSync(new URL('../docs/NOTATION-COMMANDS.md',import.meta.url),'utf8').split('\n').filter(l=>/^\| \d/.test(l)).map(l=>l.split('|').slice(2,5).map(x=>x.trim()))
};
// 検索だけにある別名の入口も足す
const src=f=>readFileSync(new URL('../app/'+f,import.meta.url),'utf8');
{const t=src('workspace.mjs'),part=t.slice(t.indexOf('export function commands('));for(const [,name,,op] of part.matchAll(/\['([^']+)','([^']+)','([^']+)'\]/g))if(!out.commands.some(x=>x[2]===op&&x[1]===name))out.commands.push(['別名',name,op])}
// 条件しだいで出るボタンの見落としを、ソースに書かれた操作名と突き合わせて防ぐ
{
 const keys=['key','view','line','list','review','head','step','focus','card','bars','voice','play','all'],have=new Set([...out.families.flatMap(f=>f[2].flatMap(g=>g[1])),...keys.flatMap(k=>out[k]),...out.notes.flatMap(g=>g[1]),...out.next,...out.commands.map(x=>[x[2]])].map(x=>x[0].split(':')[0]));
 // 校訂の道具ではないもの（棚・書き込み・譜面台・見出し）
 const other=new Set('back recent syncAll library marks preferences checks compose listen standInk mode tool color thick stylus stamps inkGroup unlock open request import pickBar laneAt review panel'.split(' '));
 const cut=(f,a,b)=>{const t=src(f),i=a?t.indexOf(a):0,j=b?t.indexOf(b,i):t.length;if(i<0||j<0)throw Error('作りが変わりました '+f+' '+a);return t.slice(i,j)};
 const code=src('palettes.mjs')+src('fix-view.mjs')+src('issues.mjs')+cut('voices.mjs','export function voicePanel','const choices')+cut('ui.mjs','export function palette')+cut('workspace.mjs','','export function recent')+cut('workspace.mjs','export function checkList','export function transpose');
 const lost=[...new Set([...code.matchAll(/\b(?:b|btn|key|tool|step|layer)\('([A-Za-z]+)[:']/g)].map(x=>x[1]))].filter(k=>!have.has(k)&&!other.has(k)&&!['source','overlay','edit','both'].includes(k));
 if(lost.length){console.error('抜き出せていない操作',lost.join(' '));process.exit(1)}
}
const n=out.families.reduce((s,f)=>s+f[2].reduce((a,g)=>a+g[1].length,0),0),count=Object.values(out.families).length;
const js='// 自動で作る。直さない（node tools/ux14_signs.mjs）。今の実装の校訂の道具の一覧。\nconst SIGNS='+JSON.stringify(out)+';\n',file=new URL('../docs/design/UX14-signs.js',import.meta.url);
console.log('分類',count,'記号',n,...['key','view','line','list','review','head','step','focus','card','bars','voice','play'].map(k=>k+' '+out[k].length),'notes',out.notes.reduce((s,g)=>s+g[1].length,0),'コマンド',out.commands.length,(js.length/1024|0)+' KB');
if(process.argv.includes('--check')){if(readFileSync(file,'utf8').replaceAll('\r\n','\n')!==js){console.error('見本の一覧が今の実装と違います。node tools/ux14_signs.mjs で作り直してください');process.exit(1)}console.log('実装と一致')}
else writeFileSync(file,js);
