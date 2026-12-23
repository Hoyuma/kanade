// MCP server (stdio, no dependency) for writing music. Separate from the
// correction server on purpose: here the AI owns a draft and writes to it
// directly, there it may only propose changes to the user's own scores.
import {createInterface} from 'node:readline';
import {readFileSync} from 'node:fs';
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {articulations,clock,format,headText,parse} from '../engine/notation.mjs';
import {check,compare,midi,operations,outline,transform,voice} from '../engine/piece.mjs';
import {pieceFrom,pieceStore} from './pieces.mjs';
import {addPatch,addSamples,describe,drop,loadMine,mineOf} from './my-sounds.mjs';
import {renderPiece,wavFile} from './compose.mjs';
import {reportOf,sound} from './compose-sound.mjs';
import {ensembles,topics} from './compose-guide.mjs';
import {overview,roll,spectrum} from './compose-picture.mjs';
import {pagePng,sheets,writePaper,writeXml} from './paper.mjs';

const store=pieceStore(),version=JSON.parse(readFileSync(new URL('../package.json',import.meta.url))).version;
let client='AI';
const str=description=>({type:'string',description}),int=description=>({type:'integer',minimum:1,description});
const piece=str('start_piece か list_pieces が返す piece'),base=int('読んだときの version。進んでいたら断られる'),summary=str('何をねらって変えたか。版の一覧に出る'),parts={type:'array',items:{type:'string'},description:'パート名。省略で全部'},from=int('最初の小節'),to=int('最後の小節');
const tool=(name,description,properties,required=[])=>({name,description,inputSchema:{type:'object',properties,required,additionalProperties:false}});
const layout={type:'object',description:'紙面の決めごと。省略すると見やすい既定。詳しくは guide の paper',properties:{what:{type:'string',enum:['score','part','parts','all'],description:'総譜／1パート／全パート／両方'},part:str('what=part のときのパート名'),parts:{type:'array',items:{type:'string'},description:'総譜・全パートを絞る'},size:{type:'string',enum:['A4','A3','B4','B5']},wide:{type:'boolean',description:'横向き'},pitch:{type:'string',enum:['written','concert'],description:'移調譜（既定）か実音'},staff:{type:'number',minimum:2,maximum:9,description:'五線の高さ mm'},marks:{type:'string',enum:['letters','names','bars','none']},numbers:{type:'string',enum:['system','all']},slurs:{type:'string',enum:['auto','marked','none']},cues:{type:'boolean',description:'長い休みの後に合図の音符'},start:{type:'string',enum:['right','left','none'],description:'めくり。1ページ目が右／左／並べて置く'},one:{type:'boolean',description:'全パートを1つの PDF に'},double:{type:'boolean',description:'両面用に各パートを奇数ページから'}},additionalProperties:false};
const tools=[
 tool('guide','作曲の手引きを1つ読む。初めて書く前に process と text。必要になったら instruments（音域と奏法）orchestration expression mix film electronic（EDM・ロックなど）sounds（音色を作る）paper（移調楽器と、総譜・パート譜の書き出し）。',{topic:{type:'string',enum:Object.keys(topics)}},['topic']),
 tool('start_piece','新しい曲を作る。ensemble か text の part 行で編成を決める。text には key・tempo・section・motif と、書ける所まで音を書ける。',{title:str('曲名'),ensemble:{type:'string',enum:Object.keys(ensembles)},text:str('譜面テキスト')},['title']),
 tool('list_pieces','曲の一覧と、利用者が固定した所。requests は、まだ返事をしていない依頼（PC の画面とスマホで書かれたもの）を全曲分。',{}),
 tool('read','曲を読む。parts・from・to で絞る。outline:true は音を出さず、頭の行と、どのパートがどの小節で鳴るかだけ（最初はこれ）。',{piece,parts,from,to,outline:{type:'boolean'},version:int('過去の版')},['piece']),
 tool('write','譜面テキストで書く。書いた小節は置き換わり、ほかは変わらない。複数のパートと区間、tempo・mix などの頭の行を1回にまとめてよい。text の書き方は guide の text。返る checks は機械的な指摘で、意図どおりなら無視してよい。',{piece,base,text:str('譜面テキスト'),summary},['piece','base','text','summary']),
 tool('transform','選んだ音をまとめて変える。同じ旋律を重ねる、オクターブを移す、強弱の曲線を複数パートへ描くときは write より短く済む。\n'+Object.entries(operations).map(([k,v])=>k+'　'+v).join('\n'),{piece,base,summary,
   select:{type:'object',description:'parts、from、to、low・high（MIDI番号）、art、voice（top 和音の一番上／bottom）',properties:{parts,from,to,low:{type:'integer'},high:{type:'integer'},art:{type:'string',enum:Object.keys(articulations)},voice:{type:'string',enum:['top','bottom']}},additionalProperties:false},
   op:{type:'string',enum:Object.keys(operations)},args:{type:'object',description:'op ごとの引数'}},['piece','base','op','summary']),
 tool('voice','和音の列を、低い方から並べたパートへなめらかに割り振った譜面テキストの案を返す。曲は変えない。直して write する。例 chords "Dm | Bb/D | Gm7 A7"',{piece,chords:str('小節を | で区切る'),parts:{type:'array',items:{type:'string'},minItems:2,maxItems:6,description:'低い方から'},from},['piece','chords','parts']),
 tool('listen','曲を音にして、区間ごとの音量と帯域、パートの音量、埋もれ・こもり・息継ぎ・ぶつかりを返す。WAV も作り、場所を返す（利用者に聴いてもらう）。変えたパートだけ作り直すので速い。from・to は報告を絞るだけ。',{piece,from,to,version:int('過去の版')},['piece']),
 tool('see','曲の画像。overview 全パートの動きと強弱、roll 選んだパートの音の重なり（8小節まで）、spectrum 音の帯域の流れ、page 印刷する楽譜の1ページ（layout と page。area で拡大）。',{piece,kind:{type:'string',enum:['overview','roll','spectrum','page']},parts,from,to,layout,page:int('ページ。1から'),area:{type:'array',items:{type:'number',minimum:0,maximum:1},minItems:4,maxItems:4,description:'見る範囲 [左,上,右,下]。0〜1'}},['piece','kind']),
 tool('compare','2つの版の違い。パートごとの小節、強弱、ミックス。両方を listen 済みなら音量の差も返す。',{piece,a:int('古い版'),b:int('新しい版')},['piece','a','b']),
 tool('finish_request','利用者が奏の画面で書いた依頼（read・list_pieces の userRequests／requests）を終えたら、何をしたかを添えて閉じる。画面に返事として出る。',{piece,request:str('依頼の id'),reply:str('したこと。1〜3文')},['piece','request','reply']),
 tool('make_sound','ない音色を設計図（patch）で作り、奏の楽器に足す。返る id（u_…）を part の inst に使う。sound に id を渡すと作り直す。返る数値（立ち上がり、長さ、低中高の割合、音程のずれ）を見て直す。書き方は guide の sounds。',{name:str('楽器の名前'),patch:{type:'object',description:'osc・filter・amp など'},styles:{type:'object',description:'奏法。名前 → patch に重ねる変更'},range:{type:'array',items:{type:'integer'},minItems:2,maxItems:2,description:'[最低,最高] MIDI 番号'},amp:{type:'string',enum:['clean','drive','lead','bass','none'],description:'楽器全体にかけるアンプ'},sound:str('作り直す音の id')},[]),
 tool('add_samples','この PC にある WAV を楽器として奏に足す。あなたが計算して書き出した WAV でもよい。音の高さは測って決め、note を書けばそれを使う。権利のある録音だけを使う。',{name:str('楽器の名前'),files:{type:'array',items:{type:'object',properties:{path:str('WAV の絶対パス'),note:str('c4 など'),layer:{type:'integer',description:'強さの段。小さいほど弱い'}},required:['path']},maxItems:64},sustain:{type:'boolean',description:'伸ばせる音なら true（中を継ぎ目なく繰り返す）'},range:{type:'array',items:{type:'integer'},minItems:2,maxItems:2}},['name','files']),
 tool('my_sounds','足した音の一覧・設計図の読み出し・片付け。',{action:{type:'string',enum:['list','get','remove']},sound:str('音の id')},['action']),
 tool('versions','list 版の一覧／name 版に名前を付ける（節目ごとに）／restore 過去の版を新しい版として戻す／lock 利用者に頼まれたパート（と小節）を固定する。外せるのは利用者だけ。',{piece,action:{type:'string',enum:['list','name','restore','lock']},version:int('対象の版'),name:str('名前'),part:str('固定するパート'),from,to},['piece','action']),
 tool('export','ファイルに書き出す。wav 完成した音、stems パートごとの音、midi、text 譜面テキスト、pdf 総譜・パート譜（layout で選ぶ）、musicxml ほかの楽譜ソフト用。場所を返す。pdf の前に see の page で紙面を確かめる。',{piece,format:{type:'string',enum:['wav','stems','midi','text','pdf','musicxml']},layout},['piece','format'])
];
const text=v=>({type:'text',text:typeof v==='string'?v:JSON.stringify(v)}),say=(...v)=>({content:v.map(text)}),picture=png=>({type:'image',data:png.toString('base64'),mimeType:'image/png'});
const range=(p,x)=>{const a=x.from??1,b=Math.min(x.to??p.bars,p.bars);if(!(a>=1&&b>=a))throw Error('小節の範囲を確認してください（全 '+p.bars+' 小節）');return [a,b]};
const known=(p,list)=>{for(const id of list??[])if(!p.parts.some(q=>q.id===id))throw Error('パート '+id+' がありません。あるパート　'+p.parts.map(q=>q.id).join(' '))};
const near=(p,list)=>{const bars=Object.values(p.written??{}).flat();return bars.length?check(p,{from:Math.min(...bars),to:Math.max(...bars)}).slice(0,12):list??[]};
async function space(id,name){const d=join(store.dir(id),name);await mkdir(d,{recursive:true});return d}
// Requests as the AI reads them. One about an older version says so: bars may have moved since.
const shown=new Map();
const open=(m,id=m.id,now=m.version??m.versions?.at(-1)?.version)=>(m.requests??[]).filter(r=>!r.done).map(({at,phone,rev,told,...r})=>{shown.set(id+'/'+r.id,rev??1);return {...r,...(phone?{from_phone:true}:{}),...(r.heard?{heardVersion:r.heard,currentVersion:now,...(r.heard!==now?{caution:'第'+r.heard+'版を聴いて書かれた。その後に小節がずれていないか、compare で確かめる'}:{})}:{}),heard:undefined}});
const inside=(bars,a,b)=>!bars||String(bars).split(',').some(s=>{const [x,y=x]=s.split('-').map(Number);return x<=b&&y>=a});
const call={
 async guide(x){return say((topics[x.topic]??(()=>{throw Error('topic を確認してください')})())())},
 async start_piece(x){
   loadMine();
   const band=ensembles[x.ensemble]??[],head='title '+String(x.title).replace(/\s+/g,' ')+'\n'+band.map(p=>'part '+p).join('\n')+'\n',p=pieceFrom(head+(x.text??''));
   if(!p.parts.length)throw Error('編成がありません。ensemble を選ぶか、text に part の行を書いてください');
   const made=await store.create(p,{by:client,summary:'曲を作る'});
   return say({piece:made.id,version:made.version,title:p.title,bars:p.bars,parts:p.parts.map(q=>q.id).join(' '),checks:near(p),next:'guide の process と text を読んでから、骨格を write する'});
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
 async transform(x){
   let n=0;const r=await store.edit(x.piece,x.base,p=>{const t=transform(p,{...x.args,op:x.op,select:x.select});n=t.changed;return t.piece},{by:client,summary:x.summary});
   return say({version:r.version,notes:n,changed:compare(r.before,r.piece).parts,checks:check(r.piece,{from:x.select?.from??1,to:Math.min(r.piece.bars,x.select?.to??r.piece.bars)}).slice(0,12)});
 },
 async voice(x){const {piece:p}=await store.load(x.piece);return say(voice(p,x))},
 async listen(x){
   const {piece:p,version:n,path,r,report}=await sound(store,x.piece,x.version),[a,b]=range(p,x);
   return say({version:n,file:path,rebuiltParts:p.parts.length-r.reused,...report,checks:undefined,sections:report.sections.filter(s=>inside(s.bars,a,b)),remarks:undefined},
     {remarks:[...report.remarks,...report.checks].filter(m=>inside(m.bars,a,b)).slice(0,25),note:'file は利用者が聴ける WAV。良し悪しは利用者に聴いてもらって決める'});
 },
 async see(x){
   const {piece:p}=await store.load(x.piece);known(p,x.parts);
   if(x.kind==='spectrum'){const s=await sound(store,x.piece);return {content:[picture(spectrum(s.piece,s.r.out,clock(s.piece)))]}}
   if(x.kind==='page'){
     const o={what:'score',...x.layout};if(!['score','part'].includes(o.what))throw Error('page は what を score か part にしてください');if(o.what==='part')known(p,[o.part]);known(p,o.parts);const [d]=await sheets(p,o),n=x.page??1,q=d.pages[n-1];if(!q)throw Error('全 '+d.pages.length+' ページです');const area=x.area??[0,0,1,1];if(area[2]-area[0]<.05||area[3]-area[1]<.05)throw Error('area を確認してください');
     return {content:[text({name:d.name,page:n,pages:d.pages.length,bars:q.bars,systems:q.systems,size:d.size,staff_mm:d.staff,filled:Math.round(q.fill*100)+'%',turns:d.turns.filter(t=>t.turn),notes:d.notes}),picture(pagePng(q,1240,area))]};
   }
   const [a,b]=range(p,x);return {content:[picture(x.kind==='roll'?roll(p,{from:a,to:Math.min(b,a+7),parts:x.parts}):overview(p,{from:a,to:b,parts:x.parts}))]};
 },
 async compare(x){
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
   if(x.action==='list'){const m=await store.meta(x.piece);return say({version:m.version,locks:m.locks,versions:m.versions.slice(-60).reverse()})}
   if(x.action==='name'){if(!x.name)throw Error('name を指定してください');const m=await store.meta(x.piece);await store.name(x.piece,x.version??m.version,x.name);return say('第'+(x.version??m.version)+'版に名前を付けました。')}
   if(x.action==='lock')return say({locks:await store.lock(x.piece,x)});
   if(x.action!=='restore'||!x.version)throw Error('action と version を確認してください');
   const m=await store.meta(x.piece),old=(await store.load(x.piece,x.version)).piece,r=await store.edit(x.piece,m.version,()=>old,{by:client,summary:'第'+x.version+'版に戻す',from:x.version});return say({version:r.version,restored:x.version});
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
     instructions:'奏の作曲の道具。「曲を作って」「映画のような壮大な曲を」などと頼まれたら、guide の process と text を読み、start_piece で始め、骨格 → 重ね方 → 表情 → 聴き取りと直しの順に、listen で確かめながら仕上げる。頼まれたら最後まで書き、途中で細かく許可を求めない。版が残るので、大きく変えてよい。終わったら WAV の場所と、ねらい、聴いて確かめてほしい所を短く伝える。「奏の依頼を進めて」「奏に指示を書いておいたからやっておいて」と言われたら、list_pieces で全曲の requests を読む → 曲と区間ごとにまとめて read し、section・from・to・parts の所を直す → listen で確かめる → finish_request で1件ずつ、何をどう変えたかを返事する。聞き返さず、読み取れる範囲で直す。caution があれば compare で小節のずれを確かめる。スマホで書かれた依頼（from_phone）の返事はスマホに出るので、短く書く。音は聴けないので、聴いたように言わない。利用者の楽譜の校訂は別のサーバー kanade で行う。'};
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
