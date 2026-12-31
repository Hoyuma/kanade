// MCP server (stdio, no dependency) for writing music. Separate from the
// correction server on purpose: here the AI owns a draft and writes to it
// directly, there it may only propose changes to the user's own scores.
import {createInterface} from 'node:readline';
import {readFileSync} from 'node:fs';
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {clock,format,headText,nameOf,parse,placeAt,placeOf} from '../engine/notation.mjs';
import {interpret} from '../engine/express.mjs';
import {check,compare,midi,outline,voice} from '../engine/piece.mjs';
import {inspect,looks} from '../engine/inspect.mjs';
import {chosenFor} from '../engine/play.mjs';
import {index,soundsReady} from './sound-files.mjs';
import {shape,shapes,spec} from '../engine/shape.mjs';
import {pieceFrom,pieceStore,restorePart} from './pieces.mjs';
import {lookAtPrint,settlePrint} from './piece-print.mjs';
import {addPatch,addSamples,describe,drop,loadMine,mineOf} from './my-sounds.mjs';
import {renderPiece,wavFile} from './compose.mjs';
import {reportOf,sound} from './compose-sound.mjs';
import {ensembles,stages,topics} from './compose-guide.mjs';
import {jobs} from './jobs-sound.mjs';
import {hearings,taste} from './taste.mjs';
import {aboutFields,aboutView,aiWrites,coverShape} from '../app/about.mjs';
import {tagNames} from './tag-names.mjs';
import {sendOff} from './quiet.mjs';
import {attachPath} from './piece-pdf.mjs';
import {overview,roll,spectrum} from './compose-picture.mjs';
import {pagePng,sheets,writePaper,writeXml} from './paper.mjs';

const store=pieceStore(),work=jobs(store),version=JSON.parse(readFileSync(new URL('../package.json',import.meta.url))).version;
let client='AI';
const str=description=>({type:'string',description}),int=description=>({type:'integer',minimum:1,description});
const piece=str('start_piece か list_pieces が返す piece'),base=int('読んだときの version。進んでいたら断られる'),summary=str('何をねらって変えたか。版の一覧に出る'),parts={type:'array',items:{type:'string'},description:'パート名。省略で全部'},from=int('最初の小節'),to=int('最後の小節');
const tool=(name,description,properties,required=[])=>({name,description,inputSchema:{type:'object',properties,required,additionalProperties:false}});
const layout={type:'object',description:'紙面の決めごと。項目は guide の topic=paper'};
const select={type:'object',description:'parts、from、to、low・high（MIDI番号）、art、voice（top 和音の一番上／bottom）',properties:{parts:{type:'array',items:{type:'string'}},from:{type:'integer'},to:{type:'integer'},low:{type:'integer'},high:{type:'integer'},art:{type:'string'},voice:{type:'string',enum:['top','bottom']}},additionalProperties:false};
// Few doors, always the same. What lies behind each is read when it is needed:
// not every client notices when a list of tools changes while it works.
const tools=[
 tool('guide','手引き。stage を渡すと、その段階で使う操作・書き方・終わりの条件が短く返る（始めは idea）。topic は詳しい資料。',{stage:{type:'string',enum:Object.keys(stages)},topic:{type:'string',enum:Object.keys(topics)}}),
 tool('piece','list 一覧・未返信の依頼・固定した所／start 新しい曲（title と ensemble か text）／reply 依頼に返事／done 仕上がった版に印。その版だけスマホへ届く／send 送信を見届ける／about 情報・表紙・タグ（topic=about）。',{action:{type:'string',enum:['list','start','reply','done','send','about']},about:{type:'object'},title:str('曲名'),ensemble:{type:'string',enum:Object.keys(ensembles)},text:str('譜面テキスト'),piece:str('piece の id'),request:str('依頼の id'),reply:str('したこと。1〜3文')},['action']),
 tool('read','曲を読む。parts・from・to で絞る。outline:true は頭の行と、どのパートがどの小節で鳴るかだけ（最初はこれ）。',{piece,parts,from,to,outline:{type:'boolean'},version:int('過去の版')},['piece']),
 tool('write','譜面テキストで書く。書いた小節は置き換わり、ほかは変わらない。複数のパート・区間・頭の行を1回にまとめてよい。書き方は guide の topic=text。checks は機械的な指摘で、意図どおりなら無視してよい。',{piece,base,text:str('譜面テキスト'),summary},['piece','base','text','summary']),
 tool('shape','書いた音を直す・表情を付ける。op='+[...Object.keys(shapes),'transpose','copy','move','art','marks','dynamics','louder','play','invert','reverse','stretch','thin','arpeggiate','clear','voice'].join(' ')+'。inspect の指摘は op=fix id=…。引数は guide の stage か、間違えたときの返事で分かる。voice だけは案を返し、曲を変えない。',{piece,base,summary,select,op:{type:'string'},id:str('fix の指摘の id'),args:{type:'object',description:'op ごとの引数'}},['piece','op']),
 tool('inspect','演奏の監査。重い順に5件、場所・値・直し方の id を返す。look で絞る（takes は使われた録音）。why に音の場所（小節）とパートを渡すと、その音の時刻と強さが何で決まったかを返す。',{piece,look:{type:'array',items:{type:'string',enum:Object.keys(looks)}},parts,from,to,more:{type:'boolean',description:'5件より多く'},why:{type:'object',properties:{part:{type:'string'},bar:{type:'number'}},required:['part','bar'],additionalProperties:false}},['piece']),
 tool('render','仕上げの音を裏で作る。start 開始（from・to で一部だけ）／status 進み具合（wait 秒まで待つ）／stop 中断。できた WAV の場所を返す。',{action:{type:'string',enum:['start','status','stop']},piece,version:int('過去の版'),from,to,job:str('start が返す job'),wait:{type:'integer',minimum:0,maximum:45}},['action']),
 tool('listen','音にして、区間とパートの音量・帯域・指摘を短く返す。変えた所だけ作り直す。長い曲は job を返すので render の status で待つ。',{piece,from,to,version:int('過去の版')},['piece']),
 tool('see','曲の画像。overview 全体、roll 音の重なり（8小節まで）、spectrum 帯域の流れ、page 印刷する楽譜（layout と page。area で拡大）。',{piece,kind:{type:'string',enum:['overview','roll','spectrum','page','print']},parts,from,to,layout,answers:{type:'array'},page:int('ページ'),area:{type:'array',items:{type:'number',minimum:0,maximum:1},minItems:4,maxItems:4,description:'[左,上,幅,高さ] 0〜1'}},['piece','kind']),
 tool('compare','2つの版の違い。clip:true で、from〜to を同じ音量にそろえた聴き比べの WAV を作る（表情なし・a・b の3つ）。',{piece,a:int('古い版'),b:int('新しい版'),clip:{type:'boolean'},from,to},['piece','a','b']),
 tool('sounds','音を足す・調べる。make 設計図 patch で音色を作る（書き方は guide の topic=sounds）／add WAV を楽器にする（使ってよい録音だけ）／list／get／remove。返る inst を part に使う。',{action:{type:'string',enum:['make','add','list','get','remove']},name:str('楽器の名前'),patch:{type:'object'},styles:{type:'object',description:'奏法。名前 → patch に重ねる変更'},range:{type:'array',items:{type:'integer'},minItems:2,maxItems:2,description:'[最低,最高] MIDI 番号'},amp:{type:'string',enum:['clean','drive','lead','bass','none']},sound:str('音の id'),files:{type:'array',items:{type:'object',properties:{path:str('WAV の絶対パス'),note:str('c4 など'),layer:{type:'integer',description:'小さいほど弱い'}},required:['path']},maxItems:64},sustain:{type:'boolean',description:'伸ばせる音'}},['action']),
 tool('versions','list 一覧／name 名前を付ける（節目ごとに）／restore 過去の版に戻す（parts・from・to で一部だけも可）／lock 頼まれたパートを固定する。外せるのは利用者だけ。',{piece,action:{type:'string',enum:['list','name','restore','lock']},version:int('対象の版'),name:str('名前'),part:str('固定するパート'),parts,from,to},['piece','action']),
 tool('export','書き出し。wav stems midi text pdf（layout で選ぶ。先に see の page で確かめる）musicxml。場所を返す。',{piece,format:{type:'string',enum:['wav','stems','midi','text','pdf','musicxml']},layout},['piece','format'])
];
const text=v=>({type:'text',text:typeof v==='string'?v:JSON.stringify(v)}),say=(...v)=>({content:v.map(text)}),picture=png=>({type:'image',data:png.toString('base64'),mimeType:'image/png'});
const range=(p,x)=>{const a=x.from??1,b=Math.min(x.to??p.bars,p.bars);if(!(a>=1&&b>=a))throw Error('小節の範囲を確認してください（全 '+p.bars+' 小節）');return [a,b]};
const known=(p,list)=>{for(const id of list??[])if(!p.parts.some(q=>q.id===id))throw Error('パート '+id+' がありません。あるパート　'+p.parts.map(q=>q.id).join(' '))};
const near=(p,list)=>{const bars=Object.values(p.written??{}).flat();return bars.length?check(p,{from:Math.min(...bars),to:Math.max(...bars)}).slice(0,12):list??[]};
async function space(id,name){const d=join(store.dir(id),name);await mkdir(d,{recursive:true});return d}
// Requests as the AI reads them. One about an older version says so: bars may have moved since.
const shown=new Map();
const open=(m,id=m.id,now=m.version??m.versions?.at(-1)?.version)=>(m.requests??[]).filter(r=>!r.done).map(({at,phone,rev,told,...r})=>{shown.set(id+'/'+r.id,rev??1);return {...r,...(phone?{from_phone:true}:{}),...(r.heard?{heardVersion:r.heard,currentVersion:now,...(r.heard!==now?{caution:'第'+r.heard+'版を聴いて書かれた。その後に小節がずれていないか、compare で確かめる'}:{})}:{}),heard:undefined}});
const tried=new Map(),broken=p=>inspect(p,{look:['integrity']}).filter(f=>f.kind!=='無音').length;
const words={meter:'拍',high:'高さ',tension:'緊張',contrast:'長短',touch:'揺れ',mark:'記号',phrase:'フレーズの山'},times={swing:'スウィング',push:'前後の指示',lead:'主役の先行',ensemble:'合奏のずれ',rule:'音型の規則',hand:'手直し'};
/** Why one note is played as it is: every layer that touched it. */
function whyOf(p,{part,bar}){
 known(p,[part]);if(p.sound!==2)throw Error('sound 2 の曲だけです');const at=placeAt(p,bar),l=interpret(p,clock).notes.get(part)??[],x=l.reduce((b,x)=>Math.abs(x.n.at-at)<Math.abs((b?.n.at??1e12)-at)?x:b,null);if(!x)throw Error('その近くに音はありません');
 const r=v=>Math.round(v*10)/10,pick=(names,min)=>Object.fromEntries(Object.entries(names).filter(([k])=>Math.abs(x.why[k]??0)>=min).map(([k,n])=>[n,r(x.why[k])]));
 return {bar:placeOf(p,x.n.at),note:x.n.stroke??nameOf(x.n.midi),leader:x.lead,seconds:r(x.at),ms:pick(times,.5),dB:pick(words,.1),level:Math.round(x.curve[0]*100),gapMs:Math.round(x.gap),cents:r(x.cents),slurred:x.tied,...recordingOf(p,part,x.n)};
}
/** The recordings, when they are there. Reading a piece must work without them. */
const recordings=()=>{try{return soundsReady()?index():null}catch{return null}};
function recordingOf(p,part,n){
 const idx=recordings(),x=idx&&chosenFor(p,p.parts.find(q=>q.id===part),idx).find(x=>x.n.id===n.id);if(!x)return {};
 return {recording:{...(x.sets>1?{tone:Math.round(x.tone*100)}:{}),...(x.dot?{dot:x.dot==='stroke'?'短く弾いた録音':'伸ばす音を短く'}:{}),semitones:Math.round(x.far*10)/10}};
}
const inside=(bars,a,b)=>!bars||String(bars).split(',').some(s=>{const [x,y=x]=s.split('-').map(Number);return x<=b&&y>=a});
const call={
 async guide(x){if(x.stage)return say((stages[x.stage]??(()=>{throw Error('stage は '+Object.keys(stages).join(' ')+' です')})())());return say((topics[x.topic]??(()=>{throw Error('stage か topic を指定してください')})())())},
 async piece(x){return x.action==='start'?call.start_piece(x):x.action==='reply'?call.finish_request(x):x.action==='done'?call.mark_done(x):x.action==='send'?call.send_off(x):x.action==='about'?call.about(x):call.list_pieces()},
 async mark_done(x){
   const m=await store.meta(x.piece),version=x.version??m.version;await store.done(x.piece,version,client);
   // Marking is done, whatever becomes of the sending.
   const s=await sendOff(store.home).catch(e=>({state:'error',text:e.message}));
   return say('第'+version+'版を完成としました。奏で自動の送信が入っていれば、この版の音がスマホへ届きます。',{sending:s.state,note:s.text,...(['starting','working'].includes(s.state)?{next:'piece action=send で、送り終わるまで見届ける（1回45秒まで）。終わると奏は自動で閉じる'}:{})});
 },
 /** How the sending goes. 奏 that these tools started closes by itself; one the user opened stays. */
 async send_off(x){const s=await sendOff(store.home,45);return say({sending:s.state,note:s.text,...(s.sent?.length?{sent:s.sent}:{}),...(['starting','working'].includes(s.state)?{next:'まだ続いています。もう一度 action=send'}:{})})},
 /** Beside the music. What the user wrote is never replaced: it gets an idea next to it. */
 async about(x){
   const given=x.about??{},odd=Object.keys(given).filter(k=>!['cover','tags','pdf'].includes(k)&&!aboutFields.some(([f])=>f===k));if(odd.length)throw Error('使えない項目　'+odd.join(' ')+'。guide の topic=about を見てください');
   if(given.tags!=null&&!Array.isArray(given.tags))throw Error('tags は [{name,why}] です');
   let said;const {cover,pdf,tags=[],...fields}=given;if(pdf!=null)await attachPath(store,x.piece,pdf,client);const any=Object.keys(given).length,a=any?await store.about(x.piece,a=>{const r=aiWrites(a,{fields,tags,cover},client);said=r.said;return r.about}):(await store.meta(x.piece)).about,v=aboutView(a);
   return say({...(any?{written:said.written,ideas:said.ideas,...(said.ideas.length?{note:'利用者が書いた欄は変えず、案として出しました'}:{}),...(said.refused.length?{refused:said.refused}:{}),...(said.tags.length?{suggested:said.tags}:{}),...(said.cover?{cover:Math.abs(coverShape(a.cover[0])/1.6-1)<.04?'保存しました':'保存しました。横16：縦10でないため、切らずに収め、余白が付きます'}:{})}:{}),about:v.values,writtenByAI:Object.keys(v.by),hasCover:!!v.cover,...(v.pdf?{sourcePdf:v.pdf.name}:{}),existingTags:(await tagNames(store.home)).slice(0,200)});
 },
 async sounds(x){const old={make:'make_sound',add:'add_samples'}[x.action];return old?call[old](x):call.my_sounds(x)},
 async start_piece(x){
   loadMine();
   const band=ensembles[x.ensemble]??[],head='title '+String(x.title).replace(/\s+/g,' ')+'\n'+band.map(p=>'part '+p).join('\n')+'\n',own=/^\s*sound\s/m.test(x.text??''),p=pieceFrom(head+(own?'':'sound 2\n')+(x.text??''));if(p.sound===2&&!p.play){const line=await taste.line(p.bars);if(line)Object.assign(p,{play:parse(line,p).play})}
   if(!p.parts.length)throw Error('編成がありません。ensemble を選ぶか、text に part の行を書いてください');
   const made=await store.create(p,{by:client,summary:'曲を作る'});
   return say({piece:made.id,version:made.version,title:p.title,bars:p.bars,parts:p.parts.map(q=>q.id).join(' '),checks:near(p),next:'guide の stage=draft を読んでから、骨格を write する'});
 },
 async list_pieces(){const l=await store.list();return say(l.length?l.map(p=>({...p,requests:open(p,p.piece,p.version)})):'まだ曲がありません。start_piece で作ります。')},
 async read(x){
   const {meta,piece:p}=await store.load(x.piece,x.version);known(p,x.parts);const [a,b]=range(p,x);
   const info={version:meta.version,...(x.version&&x.version!==meta.version?{reading:x.version}:{}),bars:p.bars,seconds:Math.round(clock(p)(p.end)),locks:meta.locks,...(open(meta).length?{userRequests:open(meta)}:{})};
   if(x.outline)return say(info,headText(p),outline(p).map(o=>o.id+' '+o.name+'　'+o.notes+'音　'+(o.bars||'まだ空')).join('\n'));
   const t=format(p,{parts:x.parts,from:a,to:b,head:false});if(t.length>60000)throw Error('長すぎます（'+t.length+'字）。parts か from・to で絞ってください');
   return say(info,t||'その範囲に音はありません');
 },
 async write(x){
   let written;const r=await store.edit(x.piece,x.base,p=>{const next=parse(x.text,p);written=next.written;return next},{by:client,summary:x.summary});
   return say({version:r.version,bars:r.piece.bars,changed:Object.fromEntries(compare(r.before,r.piece).parts.map(c=>[c.part,c.change??[c.bars&&'音 '+c.bars,c.dynamics&&'強弱 '+c.dynamics,c.mix&&'mix'].filter(Boolean).join('　')])),checks:near({...r.piece,written})});
 },
 async transform(x){return call.shape(x)},
 async shape(x){
   if(x.op==='voice'){const {piece:p}=await store.load(x.piece);return say(voice(p,{...x.args}))}
   if(!spec(x.op))throw Error('op を確認してください。使えるもの　'+[...Object.keys(shapes),'transpose','copy','move','art','marks','dynamics','louder','play','invert','reverse','stretch','thin','arpeggiate','clear','voice'].join(' '));
   if(!x.base||!x.summary)throw Error('base（読んだときの version）と summary を付けてください');
   const place=[x.piece,x.op==='fix'?x.id:x.op,JSON.stringify(x.select??{})].join('/'),times=(tried.get(place)??0)+1;
   // The same remedy at the same place does not get better by being repeated.
   if(times>3)throw Error('同じ所への同じ直しが3回続きました。別の方法にするか、今の版を利用者に聴いてもらってください');
   const heard=x.op==='fix'?await work.known(x.piece,x.base):null;let n=0,did;
   try{
     const r=await store.edit(x.piece,x.base,p=>{const before=broken(p),t=shape(p,{...x.args,op:x.op,id:x.id??x.args?.id,select:x.select,sound:heard});if(broken(t.piece)>before&&x.op==='fix')throw Error('直すと、弾けない所や音の抜けが増えるため、元のままにしました');n=t.changed;did=t.did;return t.piece},{by:client,summary:x.summary});
     tried.set(place,times);const c=compare(r.before,r.piece);
     return say({version:r.version,notes:n,...(did?{did}:{}),changed:c.parts.slice(0,12),...(c.parts.length>12?{more:c.parts.length-12}:{}),checks:check(r.piece,{from:Math.min(x.select?.from??1,r.piece.bars),to:Math.min(r.piece.bars,x.select?.to??r.piece.bars)}).slice(0,3)});
   }catch(e){const s=spec(x.op);throw Error(e.message+(s&&!e.message.includes(s)&&/してください|です$/.test(e.message)?'\n'+x.op+'　'+s:''))}
 },
 async voice(x){const {piece:p}=await store.load(x.piece);return say(voice(p,x))},
 async inspect(x){
   const {meta,piece:p}=await store.load(x.piece);known(p,x.parts);const [a,b]=range(p,x);
   if(x.why)return say(whyOf(p,x.why));
   const l=inspect(p,{look:x.look,parts:x.parts,from:a,to:b,sound:await work.known(x.piece,meta.version),index:recordings()}),top=l.slice(0,x.more?20:5);
   return say({version:meta.version,found:l.length,issues:top.map(({fix,...f})=>({...f,...(fix?{fix:true}:{})})),...(l.length>top.length?{rest:Object.fromEntries(Map.groupBy(l.slice(top.length),f=>f.look).entries().map(([k,g])=>[k,g.length]))}:{}),next:'fix:true は shape op=fix id=… で直せる。意図どおりなら直さない'});
 },
 async render(x){
   if(x.action==='start'){const {piece:p,meta}=await store.load(x.piece,x.version),part=x.from||x.to?range(p,x):null;return say(work.start(x.piece,x.version??meta.version,part))}
   if(x.action==='stop')return say(work.stop(x.job));return say(await work.status(x.job,x.wait??0));
 },
 async listen(x){
   const {piece:p,meta}=await store.load(x.piece,x.version),[a,b]=range(p,x),n=x.version??meta.version,j=work.start(x.piece,n,null),s=await work.status(j.job,45);
   if(s.state==='error')throw Error(s.error);if(s.state!=='ready')return say({...s,next:'render action=status job='+s.job+' wait=45 で待つ'});
   const report=await reportOf(store,x.piece,n),num=v=>Math.round(v);
   return say({version:n,file:s.file,seconds:num(report.seconds),loudness:report.loudness,
     sections:report.sections.filter(s=>inside(s.bars,a,b)).slice(0,16).map(s=>s.name+' '+s.bars+' '+s.lufs+'　'+Object.entries(s.balance).map(([k,v])=>k+v).join(' ')),
     parts:Object.fromEntries(report.parts.map(q=>[q.id,num(q.lufs)])),
     remarks:[...report.remarks,...report.checks].filter(m=>inside(m.bars,a,b)).slice(0,8).map(m=>[m.kind,m.part,m.bars].filter(Boolean).join(' ')),note:'sections は LUFS と帯域の%。詳しい指摘と直しは inspect。良し悪しは利用者に聴いてもらう'});
 },
 async see(x){
   const {piece:p}=await store.load(x.piece);known(p,x.parts);
   if(x.kind==='print'){if(x.answers)return say((await settlePrint(store,x.piece,x.answers,client)).join('\n'));const r=await lookAtPrint(store,x.piece,x.page);return {content:[text(r.text),...r.images.map(data=>({type:'image',data,mimeType:'image/png'}))]}}
   if(x.kind==='spectrum'){const s=await sound(store,x.piece);return {content:[picture(spectrum(s.piece,s.r.out,clock(s.piece)))]}}
   if(x.kind==='page'){
     const o={what:'score',...x.layout};if(!['score','part'].includes(o.what))throw Error('page は what を score か part にしてください');if(o.what==='part')known(p,[o.part]);known(p,o.parts);const [d]=await sheets(p,o),n=x.page??1,q=d.pages[n-1];if(!q)throw Error('全 '+d.pages.length+' ページです');const area=x.area??[0,0,1,1];if(area[2]-area[0]<.05||area[3]-area[1]<.05)throw Error('area を確認してください');
     return {content:[text({name:d.name,page:n,pages:d.pages.length,bars:q.bars,systems:q.systems,size:d.size,staff_mm:d.staff,filled:Math.round(q.fill*100)+'%',turns:d.turns.filter(t=>t.turn),notes:d.notes}),picture(pagePng(q,1240,area))]};
   }
   const [a,b]=range(p,x);return {content:[picture(x.kind==='roll'?roll(p,{from:a,to:Math.min(b,a+7),parts:x.parts}):overview(p,{from:a,to:b,parts:x.parts}))]};
 },
 async compare(x){
   if(x.clip){const p=(await store.load(x.piece,x.b)).piece,[a,b]=range(p,{from:x.from??1,to:x.to??Math.min(p.bars,(x.from??1)+7)});return say(await hearings(store,x.piece,{a:x.a,b:x.b,from:a,to:b}))}
   const [a,b]=[(await store.load(x.piece,x.a)).piece,(await store.load(x.piece,x.b)).piece],get=v=>reportOf(store,x.piece,v),[s,t]=[await get(x.a),await get(x.b)];
   return say({...compare(a,b),...(s&&t?{sections:t.sections.map(k=>{const o=s.sections.find(q=>q.name===k.name);return {name:k.name,bars:k.bars,lufs:[o?.lufs??null,k.lufs]}}),parts_lufs:Object.fromEntries(t.parts.map(k=>[k.id,[s.parts.find(q=>q.id===k.id)?.lufs??null,k.lufs]]).filter(([,[u,v]])=>u==null||Math.abs(u-v)>=.5))}:{sound:'両方を listen すると音の差も出ます'})});
 },
 async make_sound(x){const d=await addPatch({...x,by:client});return say({inst:d.id,...describe(d),next:'part 名前 inst='+d.id+' で使える。利用者は「楽器を足す」で試聴できる'})},
 async add_samples(x){const d=await addSamples({...x,by:client});return say({inst:d.id,range:d.range,...describe(d)})},
 async my_sounds(x){
   if(x.action==='list')return say(loadMine().map(d=>({inst:d.id,name:d.name,range:d.range,kind:d.patch?'patch':'recordings',styles:Object.keys(d.styles??{}),state:d.state})));
   if(x.action==='get'){const {patch,styles,amp,name,range}=mineOf(x.sound);return say({name,range,amp,patch,styles})}
   await drop(x.sound,store);return say('片付けました。保存先の sounds/trash に残っています。');
 },
 async finish_request(x){
   const {version}=await store.meta(x.piece);let hit;
   await store.requests(x.piece,l=>{
     hit=l.find(r=>r.id===x.request);if(!hit)throw Error('その依頼はありません。取り下げられたかもしれません。list_pieces で読み直してください');
     if(hit.done)throw Error('その依頼には返事をしてあります　'+(hit.reply??''));
     // Written again on the phone after it was read here.
     const key=x.piece+'/'+hit.id;if(shown.has(key)&&shown.get(key)!==(hit.rev??1)){shown.set(key,hit.rev??1);throw Error('この依頼は、読んだ後に書き直されています。今の内容　'+hit.text+(hit.from?'（第'+hit.from+'〜'+hit.to+'小節）':'')+'。これに合わせて直してから、もう一度 finish_request してください')}
     return l.map(r=>r===hit?{...r,done:new Date().toISOString(),reply:String(x.reply).slice(0,600),doneVersion:version}:r)});
   return say('返事を画面に出しました。'+(hit.phone?'スマホにも、返事と第'+version+'版の音が届きます（PC の奏を開いてログインしている間）。':''));
 },
 async versions(x){
   if(x.action==='list'){const m=await store.meta(x.piece);return say({version:m.version,locks:m.locks,versions:m.versions.filter(v=>!v.became).slice(-60).reverse()})}
   if(x.action==='name'){if(!x.name)throw Error('name を指定してください');const m=await store.meta(x.piece);await store.name(x.piece,x.version??m.version,x.name);return say('第'+(x.version??m.version)+'版に名前を付けました。')}
   if(x.action==='lock')return say({locks:await store.lock(x.piece,x)});
   if(x.action!=='restore'||!x.version)throw Error('action と version を確認してください');
   const m=await store.meta(x.piece),old=(await store.load(x.piece,x.version)).piece,some=x.parts||x.from||x.to,r=await store.edit(x.piece,m.version,p=>some?restorePart(p,old,{parts:x.parts,from:x.from,to:x.to}):old,{by:client,summary:'第'+x.version+'版に戻す'+(some?'（一部）':''),from:x.version});return say({version:r.version,restored:x.version,...(some?{only:[x.parts?.join(' ')??'全パート',(x.from??1)+'-'+(x.to??r.piece.bars)].join(' ')}:{})});
 },
 async export(x){
   const {meta,piece:p}=await store.load(x.piece),dir=await space(x.piece,'export'),name=(p.title.replace(/[<>:"/\\|?*\x00-\x1f]/g,'').replace(/[. ]+$/,'').slice(0,60)||'曲')+' v'+meta.version;
   if(x.format==='midi'){const f=join(dir,name+'.mid');await writeFile(f,midi(p));return say({file:f})}
   if(x.format==='text'){const f=join(dir,name+'.txt');await writeFile(f,format(p));return say({file:f})}
   if(x.format==='wav'){const r=await renderPiece(p),f=join(dir,name+'.wav');await writeFile(f,wavFile(r.out.L,r.out.R));return say({file:f})}
   if(x.format==='pdf'){const o={what:'all',one:true,...x.layout};if(o.what==='part')known(p,[o.part]);known(p,o.parts);return say(await writePaper(p,dir,name,o))}
   if(x.format==='musicxml')return say({...await writeXml(p,dir,name,{parts:x.layout?.parts,pitch:x.layout?.pitch,marks:x.layout?.marks,slurs:x.layout?.slurs}),note:'移調楽器は移調譜で書き、実音との差も入っています'});
   if(x.format!=='stems')throw Error('format を確認してください');
   const folder=join(dir,name+' パート別');await mkdir(folder,{recursive:true});const jobs=[];await renderPiece(p,{},(q,s)=>jobs.push(writeFile(join(folder,q.id+'.wav'),wavFile(s.L,s.R))));await Promise.all(jobs);return say({folder,files:jobs.length,note:'共通の残響と全体の仕上げは含みません'});
 }
};
const supported=['2025-06-18','2025-03-26','2024-11-05'];
async function answer({method,params}){
 if(method==='initialize'){
   client=String(params?.clientInfo?.title??params?.clientInfo?.name??'AI').slice(0,60);
   return {protocolVersion:supported.includes(params?.protocolVersion)?params.protocolVersion:supported[0],capabilities:{tools:{}},serverInfo:{name:'kanade-compose',title:'奏　作曲',version},
     instructions:'奏の作曲の道具。「曲を作って」「映画のような壮大な曲を」などと頼まれたら、guide の stage=idea を読み、piece action=start で始める。段階は idea → draft → layers → express → finish → review。段階ごとに guide を読めば、そのとき使う操作が分かる。順番は守らなくてよい。頼まれたら最後まで書き、途中で細かく許可を求めない。版が残るので、大きく変えてよい。同じ所を直すのは3回まで。仕上がったら piece action=done で完成の印を付ける（この版だけがスマホへ自動で届く。途中の版には付けない）。終わったら WAV の場所と、ねらい、聴いて確かめてほしい所を短く伝える。「奏の依頼を進めて」「スマホで聴いて指示を書いておいた」と言われたら piece action=list の requests を読んで直し、action=reply で返事をする。返事は1つずつ、したことを書く。音は聴けないので、聴いたように言わない。利用者の楽譜の校訂は別のサーバー kanade で行う。'};
 }
 if(method==='ping')return {};
 if(method==='tools/list')return {tools};
 if(method==='tools/call'){
   if(!Object.hasOwn(call,params?.name))throw Object.assign(Error('Unknown tool'),{code:-32602});
   try{return await call[params.name](params.arguments??{})}
   catch(e){return {...say(e.message||'処理できませんでした。'),isError:true}}
 }
 throw Object.assign(Error('Method not found'),{code:-32601});
}
const send=message=>process.stdout.write(JSON.stringify({jsonrpc:'2.0',...message})+'\n');
let queue=Promise.resolve();
createInterface({input:process.stdin}).on('line',line=>{
 if(!line.trim())return;
 let message;try{message=JSON.parse(line)}catch{return send({id:null,error:{code:-32700,message:'Parse error'}})}
 if(message.id===undefined)return;
 queue=queue.then(async()=>{try{send({id:message.id,result:await answer(message)})}catch(e){send({id:message.id,error:{code:e.code??-32603,message:e.message}})}});
}).on('close',()=>queue.finally(()=>process.exit(0)));
