// Called only behind the loopback origin / X-Kanade checks in vault.mjs.
// The browser never supplies a file path, command line or executable.
import {createHash} from 'node:crypto';
import {copyFile,mkdir,mkdtemp,readFile,writeFile,readdir,stat,rm} from 'node:fs/promises';
import {join,isAbsolute} from 'node:path';
import {spawn} from 'node:child_process';
import {itinerary,validSigns,labels,codaChains} from '../app/route.mjs';
import {nestedXML} from '../app/tuplet-studio.mjs';
import {studioRisks} from '../app/studio-risks.mjs';

const hash=data=>createHash('sha256').update(data).digest('hex');
const limit=4*1024**2;
const playbackXML=xml=>xml.includes('<movement-title>【奏・演奏専用】')||
  /<measure\b[^>]*\bid=["']kanade-playback-/.test(xml);
const binary=()=>{
 const path=process.env.KANADE_MUSESCORE||join(process.env.ProgramFiles||'C:\\Program Files','MuseScore 4','bin','MuseScore4.exe');
 if(!isAbsolute(path))throw Error('MuseScore の絶対パスが必要です');
 return path;
};
// Studio can emit many warnings even for a successful conversion. Only
// its exit status and the verified destination file are used here.
const convert=(file,to)=>new Promise((resolve,reject)=>{
 const proc=spawn(binary(),['-o',to,file],{windowsHide:true,timeout:120000,stdio:'ignore'});
 proc.once('error',reject);
 proc.once('close',(code,signal)=>{
   if(code===0)resolve();
   else reject(Error(signal?'MuseScore の変換が中断されました':'MuseScore の変換に失敗しました'));
 });
});
function valid(xml){
 if(typeof xml!=='string'||Buffer.byteLength(xml)>limit||!/<score-partwise[\s>]/.test(xml)||
    /<!ENTITY|<!\[|<image[\s>]|<credit-image[\s>]|\x00|<\?xml-stylesheet/i.test(xml)||
    /<!DOCTYPE/i.test(xml.replace(/<!DOCTYPE\s+score-partwise\s+PUBLIC\s+"[^"]+"\s+"https?:\/\/www.musicxml.org\/dtds\/partwise.dtd"\s*>/i,'')))
   throw Error('受け渡しできない XML です');
}
async function fromStudio(file,dest){
 await convert(file,dest);
 if((await stat(dest)).size>limit)throw Error('戻り XML が 4 MiB を超えました。MuseScore から別途保存してください');
 const xml=await readFile(dest,'utf8');
 valid(xml);
 return xml;
}
// Studio may import jump instructions as inert StaffText. Only replace
// exact, generated labels in a disposable native conversion. Do not edit
// an existing .mscz or infer a destination from an arbitrary text string.
export function nativeNavigation(text,bars){
 if(!Array.isArray(bars)||!bars.length||bars.length>512||
    !/<museScore version="4\.[0-9]+">/.test(text)||/<(?:Jump|Marker)\b/.test(text))return;
 const seen=new Set(),plan=[];
 // Repeat barlines can coexist with explicit local jump pairs. Never
 // infer a destination across a first/second ending. Studio must also
 // produce exactly the intended sequence of visits before publication.
 const chains=codaChains(bars.map(b=>({signs:b?.signs,jumpMode:b?.jumpMode})));
 let mode;
 for(const bar of bars){
   if(!bar||bar.signs?.dacapo&&bar.signs.dacapo!=='yes'||bar.signs?.fine&&bar.signs.fine!=='yes'||!validSigns(bar.signs)||
      bar.endingStart!=null||bar.endingStop!=null)return;
   const keys=Object.keys(bar.signs??{});
   if(keys.length>1)return;
   const k=keys[0];
   plan.push(k);
   if(!k)continue;
   if(seen.has(k)&&!chains)return;
   seen.add(k);
   if(k==='dacapo'||k==='dalsegno')mode=bar.jumpMode;
 }
 mode??=seen.has('fine')?'fine':seen.has('tocoda')?'coda':'plain';
 if(seen.has('dacapo')===seen.has('dalsegno')||seen.has('segno')!==seen.has('dalsegno')||
    seen.has('fine')!==(mode==='fine')||seen.has('tocoda')!==(mode==='coda')||
    seen.has('coda')!==(mode==='coda')||!['coda','fine','plain',undefined].includes(mode))return;
 const replay=bars.some(b=>b.repeatAfterJump===true)&&bars.every(b=>!b.repeatEnd||b.repeatAfterJump===true);
 const measures=text.split(/(?=<Measure(?:\s|>))/);
 if(measures.length!==bars.length+1)return;
 for(const [i,k] of plan.entries()){
   if(!k)continue;
   const block=measures[i+1],end=block.indexOf('</Measure>');
   if(end<0)return;
   const isJump=k==='dacapo'||k==='dalsegno';
   const suffix=chains?.get(i)??'';
   const id=k==='coda'?'codab':k;
   const printed=bars[i].jumpMode;
   const value=k==='segno'||k==='coda'?'<sym>'+k+'</sym>':labels[k]+(!isJump?'':printed==='coda'?' al Coda':printed==='fine'?' al Fine':printed==='plain'?' (最後まで)':'');
   const title='<text>'+value+'</text>';
   const hits=block.slice(0,end).split('<StaffText>').slice(1)
     .map(part=>part.split('</StaffText>')[0]).filter(t=>t.includes(title));
   if(hits.length!==1||!/^<eid>[^<>]+<\/eid>\s*$/.test(hits[0].split(title)[0].trim())||
      hits[0].split(title).length!==2||hits[0].split(title)[1].trim())return;
   const native=isJump?'<Jump>'+title+'<jumpTo>'+(k==='dacapo'?'start':'segno'+suffix)+'</jumpTo><playUntil>'+
     (mode==='coda'?'tocoda'+suffix:mode==='fine'?'fine':'end')+'</playUntil><continueAt>'+
     (mode==='coda'?'codab'+suffix:'')+'</continueAt>'+(replay?'<playRepeats>1</playRepeats>':'')+'</Jump>':
     '<Marker><markerType>'+id+'</markerType>'+title+'<label>'+id+suffix+'</label></Marker>';
   // After the last voice Studio associates a marker with the wrong
   // track on polyphonic staves and silently ignores it on playback.
   const anchor=block.slice(0,end).includes('<voice>')?'<voice>':'</Measure>';
   measures[i+1]=block.replace('<StaffText>'+hits[0]+'</StaffText>','').replace(anchor,native+anchor);
 }
 return measures.join('');
}
export function positionOrder(text){
 const events=[...text.matchAll(/<event elid="(\d+)" position="(\d+)">/g)];
 if(!events.length||events.length>32768||events.length!==(text.match(/<event\b/g)??[]).length||
    events.some((e,i)=>!Number.isSafeInteger(+e[1])||!Number.isSafeInteger(+e[2])||i&&+e[2]<=+events[i-1][2]))
   throw Object.assign(Error('MuseScore の演奏位置を確認できません'),{routeMismatch:true});
 return events.map(e=>+e[1]);
}
async function positions(file,work){
 const pos=join(work,'positions.mpos');
 await convert(file,pos);
 if((await stat(pos)).size>16*1024**2)throw Error('演奏順の検証用ファイルが大きすぎます');
 return positionOrder(await readFile(pos,'utf8'));
}
async function studioScore(path,out,dir,bars){
 if(!bars){await convert(path,out);return}
 if(!Array.isArray(bars)||!bars.length||bars.length>512)throw Error('演奏順の小節数を確認してください');
 const expected=itinerary(bars).map(v=>v.index);
 const work=await mkdtemp(join(dir,'navigation-'));
 const read=async file=>{
   if((await stat(file)).size>16*1024**2)throw Error('演奏順の検証用ファイルが大きすぎます');
   return readFile(file,'utf8');
 };
 try{
   const source=join(work,'source.mscx'),edited=join(work,'routed.mscx');
   let native;
   if(bars.some(b=>b.signs?.dacapo||b.signs?.dalsegno)){
     await convert(path,source);
     native=nativeNavigation(await read(source),bars);
   }
   if(native)await writeFile(edited,native,{flag:'wx',mode:0o600});
   await convert(native?edited:path,out);
   const events=await positions(out,work);
   if(events.length!==expected.length||events.some((id,i)=>id!==expected[i]))
     throw Object.assign(Error('MuseScore の演奏位置と譜面の順序が一致しません。反復・標識・長休符を確認してください'),{routeMismatch:true});
   return {visits:expected.length,orderHash:hash(JSON.stringify(events))};
 }finally{await rm(work,{recursive:true,force:true,maxRetries:3})}
}
export async function muse(home,{song,mode,xml,edition,navigation,playback}){
 if(typeof song!=='string'||!/^[a-zA-Z0-9_-]{1,128}$/.test(song))throw Error('曲 ID が不正です');
 const folder=join(home,'MuseScore',hash(song));
 if(mode==='status'){
   let dirs;
   try{dirs=await readdir(folder)}catch(e){if(e.code==='ENOENT')return [];throw e}
   const result=[];
   for(const id of dirs.sort().reverse()){
     if(!/^\d{13}-[a-zA-Z0-9]{6}$/.test(id))continue;
     try{
       const item=JSON.parse(await readFile(join(folder,id,'version.json'),'utf8'));
       if(item.song===song&&item.edition===id)result.push(item);
     }catch{/* A failed or interrupted conversion isn't a usable edition. */}
   }
   return result;
 }
 if(mode==='save'||mode==='make'){
   valid(xml);
   if(mode==='make'&&nestedXML(xml))throw Error('入れ子連符を含む編集用 .mscz の自動生成は保留します');
   if(mode==='make'&&Array.isArray(navigation)){
     const s=navigation.findIndex(m=>m?.slideDeparture);
     if(s>=0)throw Object.assign(Error('第'+(s+1)+'小節から移動する回にも滑奏が鳴ります。演奏専用版で確認してください'),
       {museStatus:422,routeMismatch:true});
     const i=navigation.findIndex(m=>m?.tieArrival);
     if(i>=0)throw Object.assign(Error('第'+(i+1)+'小節へ戻った時にタイの終点が再発音されません。演奏専用版で確認してください'),
       {museStatus:422,routeMismatch:true});
   }
   if(mode==='make'&&playback==null&&playbackXML(xml))throw Error('演奏専用コピーを編集譜として生成できません');
   if(playback!=null){
     if(mode!=='make'||!Array.isArray(playback)||!playback.length||playback.length>512||
        playback.some(n=>!Number.isSafeInteger(n)||n<1||n>512)||
        !xml.includes('<movement-title>【奏・演奏専用】')||navigation!=null)
       throw Error('演奏専用コピーの小節対応を確認してください');
     navigation=playback.map(()=>({}));
   }
   if(mode==='make'){
     const warnings=studioRisks(xml,{playback:playback!=null});
     if(warnings.length)throw Error(warnings.join(' ')+' .mscz の生成を保留します。');
   }
   await mkdir(folder,{recursive:true,mode:0o700});
   const dir=await mkdtemp(join(folder,Date.now()+'-'));
   const path=join(dir,'score.musicxml');
   await writeFile(path,xml,{flag:'wx',mode:0o600});
   const digest=hash(xml);
   if(hash(await readFile(path))!==digest)throw Error('書き込みを確認できません');
   let baseline,route;
   if(mode==='make'){
     const out=join(dir,'score.mscz');
     try{
       route=await studioScore(path,out,dir,navigation);
     }catch(error){
       // This folder was allocated above for this attempt. It has no
       // version record and has never been available in the edition list.
       await rm(dir,{recursive:true,force:true,maxRetries:3});
       if(navigation&&error?.routeMismatch)throw Object.assign(error,{museStatus:422});
       throw error;
     }
     if(!(await stat(out)).size)throw Error('変換失敗');
     baseline=hash(await fromStudio(out,join(dir,'baseline.musicxml')));
   }
   const item={song,hash:digest,edition:dir.slice(folder.length+1),mscz:mode==='make',baseline,...route,
     ...(playback?{playback}:{})};
   await writeFile(join(dir,'version.json'),JSON.stringify(item,null,2),{flag:'wx',mode:0o600});
   return item;
 }
 if(typeof edition!=='string'||!/^\d{13}-[a-zA-Z0-9]{6}$/.test(edition))throw Error('版 ID を確認してください');
 const dir=join(folder,edition),file=join(dir,'score.mscz');
 const item=JSON.parse(await readFile(join(dir,'version.json'),'utf8'));
 const source=await readFile(join(dir,'score.musicxml'));
 if(item.song!==song||item.edition!==edition||!item.mscz||
    hash(source)!==item.hash||!(await stat(file)).size)throw Error('生成元を確認できません');
 if(mode==='open'){
   await new Promise((ok,fail)=>{
     const proc=spawn(binary(),[file],{detached:true,stdio:'ignore'});
     proc.once('error',fail);proc.once('spawn',()=>{proc.unref();ok()});
   });
   return {opened:true};
 }
 if(mode==='read'){
   if(item.playback||playbackXML(source.toString('utf8')))throw Error('演奏専用コピーは編集譜へ戻せません');
   const baseline=item.baseline&&await readFile(join(dir,'baseline.musicxml'),'utf8');
   if(item.baseline&&hash(baseline)!==item.baseline)throw Error('生成時の XML と一致しません');
   const temp=await mkdtemp(join(dir,'return-'));
   try{
     // XML alone can omit the native Jump.playRepeats switch. Check the
     // actual visit order from the same snapshot used for XML export.
     const snapshot=join(temp,'return.mscz');
     await copyFile(file,snapshot);
     if(item.orderHash!=null&&hash(JSON.stringify(await positions(snapshot,temp)))!==item.orderHash)
       throw Error('MuseScore の演奏順が生成時から変わりました。反復とジャンプを確認してください');
     const xml=await fromStudio(snapshot,join(temp,'score.musicxml'));
     return {hash:item.hash,xml,baseline};
   }finally{await rm(temp,{recursive:true,force:true,maxRetries:3})}
 }
 throw Error('未知の操作です');
}
