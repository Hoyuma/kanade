import {musicText,isMxl} from './mxl.mjs';
import {xml,esc} from './score.mjs';
import {digest} from './document.mjs';
import {desktop,post} from './sync.mjs';
import {download} from './transfer.mjs';
import {indexMusic,project,linkSource,preserve,compareReturn,sourceFile} from './exchange.mjs';

const $=id=>document.getElementById(id);
const limit=4*1024**2;
const key=(song,hash)=>['xml-archive',song,hash];
const archive=async(io,song,file)=>{
 if(!file?.size||file.size>64*1024**2)throw Error('退避上限は 64 MiB です。元のファイルを別途保管してください');
 const hash=await digest(file);
 await io((s,f)=>f.put(file,key(song,hash)));
 return hash;
};

function voices(el,index){
 el.replaceChildren();
 for(const [lane,{p,staff,voice}] of index.lanes){
   el.add(new Option('パート '+(p+1)+' ・ 五線 '+staff+' ・ 声部 '+voice,lane));
 }
 el.hidden=el.length<2;
}

// Archive is a local recovery path even for scores outside the editable range.
export function prepareImport(form,io){
 const file=form.elements.xml,lane=$('xmlLane'),status=$('xmlRange'),list=$('xmlArchive');
 async function refresh(){
   const keys=await io((s,f)=>f.getAllKeys(IDBKeyRange.bound(['xml-archive'],['xml-archive',[]])));
   list.replaceChildren();list.hidden=!keys.length;
   for(const k of keys){
     const b=document.createElement('button');b.type='button';
     b.textContent='退避した XML '+k[2].slice(0,10);
     b.onclick=async()=>{
       const data=await io((s,f)=>f.get(k));
       if(data&&await digest(data)===k[2])download(data,'original-'+k[2].slice(0,10)+(await isMxl(data)?'.mxl':'.musicxml'));
       else status.textContent='原文を照合できません';
     };
     list.append(b);
   }
 }
 file.onchange=async()=>{
   const f=file.files[0];
   const submit=form.querySelector('.prime');
   submit.disabled=!!f;
   lane.replaceChildren();lane.hidden=true;status.textContent='';
   if(!f)return;
   try{
     if(f.size>limit)throw Error('4 MiB を超えています');
     const index=indexMusic(await musicText(f));
     if(f!==file.files[0])return;
     voices(lane,index);
     status.textContent='全 '+index.parts.length+' パート、'+index.lanes.size+' 声部。和音の追加音 '+index.events.filter(e=>e.chord).length+' 音は原文に残します。';
   }catch(e){if(f===file.files[0])status.textContent=e.message}
   finally{if(f===file.files[0])submit.disabled=false}
 };
 $('archiveXml').onclick=async()=>{
   try{
     await archive(io,'only',file.files[0]);
     status.textContent='原文をこのブラウザだけに退避しました。PC への保存・同期はありません。';
     await refresh();
   }catch(e){status.textContent=e.message}
 };
 refresh().catch(()=>status.textContent='端末の保存を確認できません');
}

async function original(c,io,originals){
 const link=c.measures[0].xmlLink;
 if(!link?.returned)return originals.xmlFile(c);
 return io((s,f)=>f.get(key(c.id,link.hash)));
}
async function output(c,io,originals){
 if(!c.measures[0].xmlLink){
   if(await originals.xmlFile(c))throw Error('この編集譜は XML 原文との対応を復元できません。');
   return xml(c);
 }
 return preserve(c,await original(c,io,originals));
}
export async function exportMusic(c,io,originals){
 try{download(sourceFile(await output(c,io,originals)),c.title+'.musicxml')}
 catch(e){
   if(confirm(e.message+'\n選択した声部だけの編集用コピーを保存しますか？ 他の声部・未知の記号・組版は含みません。'))
     download(sourceFile(xml(c)),c.title+'-melody.musicxml');
 }
}

const xmlReport=(events,i)=>{
 const rows=events.filter(e=>e.i===i);
 return rows.map(e=>'P'+(e.p+1)+' ・ 五線 '+e.staff+' ・ 声部 '+e.voice+'　'+(e.chord?'和音 ':'')+
   e.pitch+(e.alter?' ('+(e.alter>0?'+':'')+e.alter+')':'')+'　開始 '+e.onset.join('/')+'　長さ '+e.duration.join('/')+
   (e.transpose?'　移調 '+e.transpose:'')+(e.beams.length?'　連桁 '+e.beams.join(' / '):'')+
   (e.ties.length?'　タイ '+e.ties.join(' / '):'')+(e.tuplet?'　'+e.tuplet+' 連符':'')).join('\n');
};
export async function musicDialog({c,at,io,originals,dialog,edit}){
 const link=c.measures[0].xmlLink;
 dialog('MuseScore と往復','<h3>'+esc(c.title)+'</h3>'+
   (link?'<p>'+esc(link.summary)+'</p><p class="hint">校訂・再生は選んだ声部のみ。音高修正は原文に戻せます。ほかの声部、異なる音価の和音、未対応の記号は原文で確認してください。曲名やパート名は原文のままです。</p>':'')+
   '<div class="row" id="xmlActions"></div><details id="xmlInfo" hidden><summary>原文の第 '+(at+1)+' 小節（四分音符単位）</summary><pre style="white-space:pre-wrap"></pre></details>'+
   '<p class="hint" id="xmlLimit"></p><section id="editions"></section>'+
   '<h3>戻りの差分を確認</h3><p>浄書・印刷は MuseScore で行います。編集後に保存し、下の欄で MusicXML を選んでください。PC 通常版は生成した .mscz からも戻せます。</p>'+
   '<input aria-label="戻りの MusicXML" type="file" id="returned" accept=".musicxml,.xml,.mxl"><select id="returnLane" aria-label="戻す声部" hidden></select>'+
   '<p id="xmlStatus" role="status"></p><section id="returnInfo"></section>');
 const status=$('xmlStatus'),actions=$('xmlActions'),editions=$('editions'),info=$('returnInfo'),lane=$('returnLane');
 const present=()=>status.isConnected&&status.closest('dialog').open;
 const initial=JSON.stringify(c);
 const stillCurrent=()=>present()&&initial===JSON.stringify(c);
 const api=async(mode,data={})=>(await post('/vault/muse',JSON.stringify({song:c.id,mode,...data}))).json();
 const action=(el,text,fn,primary=false)=>{
   const b=document.createElement('button');b.textContent=text;
   if(primary)b.className='prime';
   b.onclick=async()=>{
     b.disabled=true;status.textContent='処理中…';
     try{await fn();if(status.textContent==='処理中…')status.textContent=''}
     catch(e){status.textContent=e.message+'　PC の操作は MuseScore 4 と保管庫を確認してください。'}
     finally{b.disabled=false}
   };
   el.append(b);
 };
 let revision=0;
 async function preview(file){
   const token=++revision;
   info.replaceChildren();lane.hidden=true;
   if(!file)return;
   if(file.size>limit)throw Error('4 MiB を超えています。原文を別途保管してください');
   const hash=await archive(io,c.id,file);
   const index=indexMusic(await musicText(file));
   if(!stillCurrent()||token!==revision)return;
   voices(lane,index);
   if(index.lanes.has(link?.lane))lane.value=link.lane;
   status.textContent='戻りの原文を端末に退避しました。新しい楽譜の「退避した XML」からも取得できます。';
   lane.onchange=()=>{
     info.replaceChildren();
     action(info,'戻りの原文を保存',async()=>download(file,c.title+(await isMxl(file)?'-return.mxl':'-return.musicxml')));
     try{
       const result=project(index,lane.value);
       const {differences,blocked,next}=compareReturn(c,result.music);
       if(index.lanes.has(link?.lane)&&result.lane!==link.lane)
         blocked.push('元の声部と異なります。対応する声部を選択してください。');
       const report=document.createElement('p');
       report.style.whiteSpace='pre-wrap';
       report.textContent=[result.summary,'音・記号の差分 '+differences.length+' 件',...differences,
         ...blocked.map(s=>'保留　'+s),'声部外の変更・印刷レイアウトは原文で確認してください。'].join('\n');
       info.append(report);
       if(blocked.length)return;
       action(info,'差分を採用して戻る',async()=>{
         // A returned part cannot replace other parts in the original score.
         if(!link)await linkSource({measures:next},file,result,true);
         if(!stillCurrent()||token!==revision||lane.value!==result.lane||!report.isConnected)throw Error('対象が変わりました。再度照合してください');
         next[0].returnHash=hash;
         status.closest('dialog').close();
         edit(()=>{c.measures=next});
       },true);
     }catch(e){info.append(document.createTextNode(e.message))}
   };
   lane.onchange();
 }
 $('returned').onchange=e=>preview(e.target.files[0]).catch(e=>status.textContent=e.message);
 action(actions,'MusicXML を書き出す',()=>exportMusic(c,io,originals));
 const copy=xml(c);
 let full=copy;
 try{
   const raw=await original(c,io,originals);
   if(link&&(!raw||await digest(raw)!==link.hash))throw Error('XML 原文がありません。元の端末で確認してください。');
   if(!present())return;
   if(raw){
     action(actions,'XML 原文を保存',async()=>download(raw,c.title+(await isMxl(raw)?'-original.mxl':'-original.musicxml')));
     const index=indexMusic(await musicText(raw));
     if(!present())return;
     $('xmlInfo').hidden=false;
     $('xmlInfo').querySelector('pre').textContent=xmlReport(index.events,at);
     full=await preserve(c,raw);
   }
 }catch(e){
   if(!present())return;
   full=null;
   $('xmlLimit').textContent=e.message+'　選択声部版では他の声部・未知の記号・組版が省かれます。';
 }
 if(!desktop()||!present())return;
 const current=full??copy,hash=await digest(sourceFile(current));
 async function list(){
   const items=(await api('status')).filter(r=>r.mscz);
   editions.replaceChildren();
   for(const item of items){
     const row=document.createElement('section');row.className='panel';
     const match=item.hash===hash;
     row.textContent=(match?'生成元が一致':'古い版・再生成してください')+'　'+new Date(+item.edition.split('-')[0]).toLocaleString('ja-JP');
     const ref={edition:item.edition};
     action(row,'MuseScore で開く',()=>api('open',ref));
     if(match)action(row,'保存済み .mscz から戻す',async()=>{
       const returned=await api('read',ref);
       if(returned.hash!==hash)throw Error('生成元が異なります');
       await preview(sourceFile(returned.xml));
     });
     editions.append(row);
   }
 }
 if(full)action(actions,'編集版を PC に保存',async()=>{
   await api('save',{xml:full});status.textContent='PC 保管庫の MuseScore に MusicXML を保存しました。';
 });
 action(actions,(full?'':'選択声部版の ')+'.mscz を生成・再生成',async()=>{
   await api('make',{xml:current});await list();
 },true);
 try{await list()}catch{status.textContent='PC 保管庫の一覧を取得できませんでした。'}
}
