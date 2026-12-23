import {studioRisks} from './studio-risks.mjs';
export {studioRisks};
import {musicText,isMxl} from './mxl.mjs';
import {xml,esc} from './score.mjs';
import {digest} from './document.mjs';
import {desktop,post} from './sync.mjs';
import {download} from './transfer.mjs';
import {countRule,countLabel,writtenCounts,originalCounts} from './ensemble-counts.mjs';
import {isMusic} from './asset.mjs';
import {ensembleUI} from './ensemble-ui.mjs';
import {studioCopy,studioNavigation,playbackCopy,isPlayback,cueStaffCopy} from './studio-copy.mjs';
import {nestedXML,nestedMeasures} from './tuplet-studio.mjs';
import {orderedLanes} from './staff-roles.mjs';
import {partList,extractPart,indexMusic,project,projectVoices,linkSource,preserve,compareReturn,sourceFile,matchingLane} from './exchange.mjs';

const $=id=>document.getElementById(id);
const limit=4*1024**2;
const key=(song,hash)=>['xml-archive',song,hash];
const idHash=c=>digest(sourceFile(JSON.stringify(c.measures.map(m=>[m.id,...m.events.map(n=>n.chord?.length?[n.id,n.p,n.a,...n.chord.map(t=>[t.id,t.p,t.a])]:n.id)]))));
// Studio 4.7.8 can add rests or fail when reimporting nested tuplets.
// Warn before generating an edition, including voices kept in the source.
export function studioWarnings(c,index){
 const edited=[],linked=[],source=new Map(),active=new Map();
 for(const [i,m] of c.measures.entries()){
   if([m.events,...Object.values(m.layers??{})].some(row=>row.some(n=>n.innerRatio)))edited.push(i+1);
   if(m.tuning&&m.staffKind!=='TAB')linked.push(i+1);
 }
 for(const e of index?.events??[]){
   if(e.chord||e.grace)continue;
   const count=(active.get(e.lane)??0)+e.el.querySelectorAll('tuplet[type="start"]').length;
   if(count>1){
     if(!source.has(e.p))source.set(e.p,new Set());
     source.get(e.p).add(e.i+1);
   }
   active.set(e.lane,Math.max(0,count-e.el.querySelectorAll('tuplet[type="stop"]').length));
 }
 const ranges=nums=>{
   const spans=[];
   for(const i of nums){
     if(spans.at(-1)?.[1]===i-1)spans.at(-1)[1]=i;
     else spans.push([i,i]);
   }
   return spans.map(([a,b])=>a===b?a:a+'〜'+b).join('、')+'小節目';
 };
 const locations=edited.length?['編集譜 '+ranges(edited)]:[];
 for(const [p,measures] of source)locations.push('原文のパート'+(p+1)+' '+ranges(measures));
 const messages=[];
 if(c.measures.some(m=>m.repeatStart||m.repeatEnd||m.signs?.dacapo||m.signs?.dalsegno)){
   messages.push('Studio 4.7.8 では入れ子や共通の番括弧、移動先のタイで演奏順や発音が変わることがあります。長休符は複数小節をまとめて表示するため位置を照合できない場合があります。');
 }
 if(index?.roles?.length||c.measures[0]?.xmlLink?.staffRoles?.length)messages.push('原文に代替譜・校訂案・別表記・合図譜の指定があります。Studio 4.7.8 で指定が失われ、複数の譜表が同時に鳴ることがあります。');
 if(index?.doc.querySelector('other-notation'))messages.push('原文に独自注記があります。MuseScore Studio 4.7.8 では変換が停止することがあります。原文は別に保存してください。');
 if(locations.length)messages.push('入れ子連符（'+locations.join(' ／ ')+'）は MuseScore Studio 4.7.8 で余分な休符が入るか、異常終了することがあります。入れ子を含む編集用 .mscz の自動生成は保留します。');
 if(linked.length)messages.push('五線とTABの併記（'+ranges(linked)+'）は MuseScore Studio 4.7.8 で調弦やフレットが失われることがあります。運指を渡すときはTABのみの表示で書き出してください。');
 return messages.join(' ');
}
const archive=async(io,song,file)=>{
 if(!file?.size||file.size>64*1024**2)throw Error('退避上限は 64 MiB です。元のファイルを別途保管してください');
 const hash=await digest(file);
 await io((s,f)=>f.put(file,key(song,hash)));
 return hash;
};

function voices(el,index){
 el.replaceChildren();
 for(const {lane,p,staff,voice,label} of orderedLanes(index)){
   el.add(new Option('パート '+(p+1)+' ・ 五線 '+staff+' ・ 声部 '+voice+(label?'（'+label+'）':''),lane));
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
     if(k[1]!=='only'){
       const remove=document.createElement('button');remove.type='button';
       remove.textContent='退避分を削除';
       remove.onclick=async()=>{
         if(!confirm('未使用の戻り原文をこの端末から削除しますか？ 過去の編集版を復元したとき組版を再利用できなくなります。'))return;
         let inUse=false;
         await io((s,f)=>{
           const score=s.get(k[1]);
           score.onsuccess=()=>{
             const m=score.result?.measures[0];
             inUse=m?.returnHash===k[2]||m?.xmlLink?.hash===k[2];
             if(!inUse)f.delete(k);
           };
         });
         status.textContent=inUse?'編集中の楽譜が参照しているので残しました。':'端末内の退避分を削除しました。';
         await refresh();
       };
       list.append(remove);
     }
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
     const report=()=>{
       try{status.textContent=projectVoices(index,lane.value).summary}
       catch(e){status.textContent=e.message}
     };
     lane.onchange=report;
     report();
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

export async function original(c,io,originals){
 const link=c.measures[0].xmlLink;
 if(!link?.returned)return originals.xmlFile(c);
 return io((s,f)=>f.get(key(c.id,link.hash)));
}
export async function outputMusic(c,io,originals){
 if(!c.measures[0].xmlLink){
   if(await originals.xmlFile(c))throw Error('この編集譜は XML 原文との対応を復元できません。');
   return xml(c);
 }
 return preserve(c,await original(c,io,originals));
}
function scoreCounts(target,c,at){
 const panel=document.createElement('section'),size=c.measures.length;
 const voices=[1,2,3,4].filter(v=>v===1||c.measures.some(m=>m.layers?.[v]?.length));
 const number=(name,n)=>'<input type="number" name="'+name+'" value="'+n+'" min="1" max="'+size+'">';
 panel.id='scoreCounts';
 panel.innerHTML='<h3>音数</h3><p>編集譜・全曲　'+countLabel(writtenCounts(c.measures))+'</p>'+
   '<div class="row"><label>開始小節 '+number('countFrom',at+1)+'</label><label>終了小節 '+number('countTo',at+1)+'</label>'+
   '<label>声部 <select name="countVoice"><option value="">すべて</option>'+
   voices.map(v=>'<option>'+v+'</option>').join('')+'</select></label></div>'+
   '<p name="countRange" aria-live="polite"></p><p class="hint">'+countRule+'</p>';
 const field=name=>panel.querySelector('[name="'+name+'"]');
 function update(){
   const left=+field('countFrom').value,right=+field('countTo').value,voice=+field('countVoice').value||undefined;
   try{
     const count=writtenCounts(c.measures,left-1,right-1,voice);
     field('countRange').textContent='編集譜 '+left+'〜'+right+'小節　'+countLabel(count);
   }catch(e){field('countRange').textContent=e.message}
 }
 update();panel.oninput=update;
 target.after(panel);
 return (title,index)=>{
   const item=document.createElement('details'),summary=document.createElement('summary');
   if(!index){summary.textContent=title+'の音数は未評価です'}
   else{
     const {total,parts}=originalCounts(index);
     summary.textContent=title+'・全パート　'+countLabel(total,true);
     for(const {p,name} of partList(index)){
       const line=document.createElement('p');
       line.textContent='P'+(p+1)+' '+name+'　'+countLabel(parts[p],true);
       item.append(line);
     }
   }
   item.prepend(summary);panel.append(item);
 };
}

export async function partDialog({c,io,originals,dialog,at=0,stop}){
 dialog('パート譜','<section id="partCopies"><p>編集中の五線をMusicXMLで保存します。入力した声部を含み、原文だけにある記号・他の五線は含みません。</p><button class="prime" id="saveStaff">編集した五線を書き出す</button><div id="partSource"></div><p role="status" id="partMessage"></p></section>');
 const status=$('partMessage'),target=$('partSource');
 const showCounts=scoreCounts(target,c,at);
 const notice=document.createElement('p');
 notice.textContent=studioWarnings(c);notice.hidden=!notice.textContent;
 $('saveStaff').before(notice);
 const save=fn=>{try{fn();status.textContent='MusicXMLの保存を開始しました'}catch(e){status.textContent=e.message}};
 $('saveStaff').onclick=()=>save(()=>download(sourceFile(xml(c)),c.title+'-edited.musicxml'));
 const link=c.measures[0].xmlLink;
 function offerBand(file,raw,sourceHash,label){
   const ensemble=document.createElement('button'),box=document.createElement('section');
   ensemble.type='button';ensemble.textContent=label;
   ensemble.onclick=async()=>{
     ensemble.disabled=true;
     try{
       await ensembleUI({box,file,raw,c,io,at,stop,originals,sourceHash});
       ensemble.hidden=true;
       box.scrollIntoView({block:'start'});
     }catch(e){ensemble.disabled=false;status.textContent=e.message}
   };
   target.prepend(ensemble,box);
 }
 // The receipt may differ from the current Studio return. Verify its
 // bytes independently before showing the original denominator.
 if(!link||link.returned){
   try{
     const receipt=originals.list?.(c).find(m=>isMusic(m.kind));
     const file=receipt&&await originals.xmlFile(c);
     const index=file&&receipt.hash===await digest(file)?indexMusic(await musicText(file)):null;
     if(!target.isConnected||c.measures[0].xmlLink!==link)return;
     showCounts('受領原本',index);
   }catch{showCounts('受領原本')}
 }
 // Replacing the first measure or returning a Studio edit may remove or
 // change its link. The ensemble continues to use the immutable receipt.
 if(c.ensemble&&(!link||link.returned)){
   try{
     const expected=c.ensemble,file=await originals.xmlFile(c);
     const verifiedHash=file&&await digest(file);
     if(!file||verifiedHash!==expected.hash)throw Error('合奏譜の受領原本をこの端末に取得してください');
     const text=await musicText(file);
     if(!target.isConnected||c.ensemble!==expected||c.measures[0].xmlLink!==link)return;
     offerBand(file,text,verifiedHash,'受領原本の合奏・大譜表を開く');
   }catch(e){status.textContent=e.message}
   if(!link)return;
 }
 if(!link){status.textContent='原文からのパート抽出はMusicXMLを読み込んだ曲で使えます';return}
 try{
   const file=await original(c,io,originals);
   if(!file||await digest(file)!==link.hash||c.measures[0].xmlLink!==link)throw Error('元のMusicXMLをこの端末で確認してください');
   const raw=await musicText(file),index=indexMusic(raw),parts=partList(index);
   if(!target.isConnected||c.measures[0].xmlLink!==link)return;
   showCounts(link.returned?'戻り譜':'受領原本',index);
   notice.textContent=studioWarnings(c,index);notice.hidden=!notice.textContent;
   const label=document.createElement('label'),choice=document.createElement('select'),button=document.createElement('button');
   label.className='field';label.textContent='原文から抽出（全五線・全声部を含み、奏の編集は含みません）';
   for(const p of parts)choice.add(new Option((p.p+1)+'　'+p.name+'　'+p.count+'小節',p.p));
   choice.value=String(index.lanes.get(c.measures[0].xmlLink.lane)?.p??0);
   label.append(choice);button.textContent='原文のパート譜を書き出す';
   button.onclick=()=>save(()=>download(sourceFile(extractPart(index,+choice.value)),c.title+'-part-'+(+choice.value+1)+'.musicxml'));
   target.append(label,button);
   offerBand(file,raw,link.returned?undefined:link.hash,link.returned?'戻り譜の合奏・大譜表を開く':'合奏・大譜表を開く');
 }catch(e){showCounts(link.returned?'戻り譜':'受領原本');status.textContent=e.message}
}
export async function exportMusic(c,io,originals){
 try{download(sourceFile(await outputMusic(c,io,originals)),c.title+'.musicxml')}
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
   (link?'<p>'+esc(link.summary)+'</p><p class="hint">校訂・再生は取り込めた声部が対象です。音高修正は原文に戻せます。ほかの声部、異なる音価の和音、未対応の記号は原文で確認してください。曲名やパート名は原文のままです。</p>':'')+
   '<p id="studioWarning" role="status" hidden></p><div class="row" id="xmlActions"></div><details id="xmlInfo" hidden><summary>原文の第 '+(at+1)+' 小節（四分音符単位）</summary><pre style="white-space:pre-wrap"></pre></details>'+
   '<p class="hint" id="xmlLimit"></p><section id="editions"></section>'+
   '<h3>戻りの差分を確認</h3><p>浄書・印刷は MuseScore で行います。編集後に保存し、下の欄で MusicXML を選んでください。PC 通常版は生成した .mscz からも戻せます。</p>'+
   '<input aria-label="戻りの MusicXML" type="file" id="returned" accept=".musicxml,.xml,.mxl"><select id="returnLane" aria-label="戻す声部" hidden></select>'+
   '<p id="xmlStatus" role="status"></p><section id="returnInfo"></section>');
 const status=$('xmlStatus'),actions=$('xmlActions'),editions=$('editions'),info=$('returnInfo'),lane=$('returnLane');
 const notice=$('studioWarning');
 notice.textContent=studioWarnings(c);notice.hidden=!notice.textContent;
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
 async function preview(file,baseline,expected=link?.lane){
   const token=++revision;
   info.replaceChildren();lane.hidden=true;
   if(!file)return;
   if(file.size>limit)throw Error('4 MiB を超えています。原文を別途保管してください');
   const index=indexMusic(await musicText(file));
   if(isPlayback(index))throw Error('演奏専用コピーは編集譜へ戻せません。反復を展開していない編集版を選んでください');
   const target=matchingLane(index,expected,sourceIndex);
   const reference=baseline&&indexMusic(baseline);
   if(!stillCurrent()||token!==revision)return;
   voices(lane,index);
   if(target)lane.value=target;
   else if(!expected&&index.lanes.size>1){
     lane.add(new Option('戻す声部を選択してください',''),0);
     lane.value='';
   }
   status.textContent='採用時に戻りの原文を端末に退避します。'+(reference?'生成直後の MuseScore 出力とも照合します。':'');
   lane.onchange=()=>{
     info.replaceChildren();
     action(info,'戻りの原文を保存',async()=>download(file,c.title+(await isMxl(file)?'-return.mxl':'-return.musicxml')));
     if(!lane.value)return;
     try{
       const result=project(index,lane.value);
       const {differences,blocked,warnings,next}=compareReturn(c,result.music,sourceIndex);
       if(expected&&result.lane!==target)
         blocked.push('元のパート・五線・声部と一致しません。戻す声部を確認してください。');
       if(reference){
         const base=project(reference,matchingLane(reference,expected,sourceIndex)||result.lane);
         const prior=compareReturn(c,base.music,sourceIndex);
         if(prior.blocked.length||prior.differences.length||base.lane!==result.lane)
           blocked.push('生成直後の MuseScore 出力にすでに差があります。変換結果を確認してください。');
       }
       const report=document.createElement('p');
       report.style.whiteSpace='pre-wrap';
       report.textContent=[result.summary,'音・記号の差分 '+differences.length+' 件',...differences,
         ...warnings.map(s=>'要確認　'+s),
         ...blocked.map(s=>'保留　'+s),'未指定の符幹方向は組版として原文に保持します。声部外の変更・印刷レイアウトは原文で確認してください。'].join('\n');
       info.append(report);
       if(blocked.length)return;
       let check;
       if(warnings.length){
         const label=document.createElement('label');
         check=document.createElement('input');check.type='checkbox';
         label.append(check,'小節の位置と音高の変更を確認しました');info.append(label);
       }
       action(info,'差分を採用して戻る',async()=>{
         if(check&&!check.checked)throw Error('対象小節を確認してください');
         // A returned part cannot replace other parts in the original score.
         if(!link)await linkSource({measures:next},file,result,true);
         const hash=await archive(io,c.id,file);
         next[0].returnIds=await idHash({measures:next});
         next[0].returnLane=result.lane;
         if(!stillCurrent()||token!==revision||lane.value!==result.lane||!report.isConnected)throw Error('対象が変わりました。再度照合してください');
         next[0].returnHash=hash;
         status.closest('dialog').close();
         edit(()=>{c.measures=next});
       },true);
       if(check){
         const accept=info.lastElementChild;
         accept.disabled=true;
         check.onchange=()=>{accept.disabled=!check.checked};
       }
     }catch(e){info.append(document.createTextNode(e.message))}
   };
   lane.onchange();
 }
 $('returned').onchange=e=>preview(e.target.files[0]).catch(e=>status.textContent=e.message);
 action(actions,'MusicXML を書き出す',()=>exportMusic(c,io,originals));
 const copy=xml(c);
 let full=copy,sourceIndex;
 try{
   const raw=await original(c,io,originals);
   if(link&&(!raw||await digest(raw)!==link.hash))throw Error('XML 原文がありません。元の端末で確認してください。');
   if(!present())return;
   if(raw){
     action(actions,'XML 原文を保存',async()=>download(raw,c.title+(await isMxl(raw)?'-original.mxl':'-original.musicxml')));
     const index=indexMusic(await musicText(raw));
     sourceIndex=index;
     if(!present())return;
     notice.textContent=studioWarnings(c,index);notice.hidden=!notice.textContent;
     $('xmlInfo').hidden=false;
     $('xmlInfo').querySelector('pre').textContent=xmlReport(index.events,at);
     full=await preserve(c,raw);
   }
 }catch(e){
   if(!present())return;
   full=null;
   $('xmlLimit').textContent=e.message+'　選択声部版では他の声部・未知の記号・組版が省かれます。';
 }
 if(!present())return;
 if(full&&sourceIndex?.roles.some(r=>r[3]==='cue')&&sourceIndex.roles.every(r=>['regular','cue'].includes(r[3]))){
   notice.hidden=false;
   notice.textContent+=' 合図譜の役割は Studio で失われます。';
   try{
     const checked=cueStaffCopy(full);
     notice.textContent+='発音確認用の別ファイルでは合図譜の各音にもキューを付けます。編集には原文を使用してください。';
     action(actions,'合図譜の発音確認用 MusicXML を保存',()=>{
       if(!stillCurrent())throw Error('編集譜が変わりました。開き直してください');
       download(sourceFile(checked),c.title+'-cue-check.musicxml');
     });
   }catch(e){notice.textContent+=e.message+'。'}
 }
 const risks=studioRisks(full??copy);
 if(risks.length){
   notice.hidden=false;
   notice.textContent+=' '+risks.join(' ')+' 編集用 .mscz の生成を保留します。元の編集譜と MusicXML を保持してください。';
 }
 if(!desktop())return;
 let navigation,hold;
 const warn=text=>{notice.hidden=false;notice.textContent+=' '+text};
 const tieMessage=bars=>{
   const slide=bars?.findIndex(b=>b.slideDeparture)??-1;
   if(slide>=0)return '第'+(slide+1)+'小節から直後へ進まない回にもStudioが滑奏の途中音を鳴らすため、編集用 .mscz を保留します。演奏専用版では実際に進む回だけ滑奏します。Studioでは半音刻みの発音になることがあります。';
   const at=bars?.findIndex(b=>b.tieArrival)??-1;
   if(at>=0)return '第'+(at+1)+'小節に戻ると、Studio 4.7.8でタイの終点が再発音されないため編集用 .mscz の生成を保留します。MusicXMLまたは演奏専用版を選んでください。';
 };
 try{
   navigation=studioNavigation(c.measures,full?sourceIndex:null);
   hold=tieMessage(navigation);
 }catch(error){hold=error.message}
 if(hold)warn(hold);
 const compatible=(text,label)=>{
   const result=studioCopy(text);
   if(nestedXML(text)){
     warn(label+'に入れ子連符があります。元の比率と括弧はMusicXMLで保存してください。');
     result.nested=true;
   }
   if(result.moved||result.unknown){
     notice.hidden=false;
     notice.textContent+=' '+label+'　'+(result.unknown?
       '未識別の独自注記 '+result.unknown+'件を原文に保持しました。この版の自動変換は保留します。':
       '奏の非表示注記 '+result.moved+'件を Studio 用コピーだけで移します。Studio が省いた記号は戻りの差分で確認してください。');
   }
   return result;
 };
 const prepared=compatible(full??copy,'編集版');
 const current=prepared.text,hash=await digest(sourceFile(current));
 let layout,layoutHash,layoutNavigation;
 const first=c.measures[0];
 if(first.returnIds){
   try{
     if(first.returnIds!==await idHash(c))throw Error('小節・音の構成が変わりました。');
     const file=await io((s,f)=>f.get(key(c.id,first.returnHash)));
     if(!file||await digest(file)!==first.returnHash)throw Error('この端末に戻りの原文がありません。');
     const index=indexMusic(await musicText(file));
     if(JSON.stringify(index.roles)!==JSON.stringify(sourceIndex?.roles??link?.staffRoles??[]))
       throw Error('戻りの代替譜・校訂案・合図譜・別表記の指定が異なります。');
     if(sourceIndex&&[...sourceIndex.lanes.keys()].some(lane=>!matchingLane(index,lane,sourceIndex)))
       throw Error('戻りのパート・声部構成が異なります。');
     const result=project(index,first.returnLane),snapshot={measures:[{...first},...c.measures.slice(1)]};
     layoutNavigation=studioNavigation(c.measures,index);
     const held=tieMessage(layoutNavigation);
     if(held)throw Error(held);
     await linkSource(snapshot,file,result,true);
     const prepared=compatible(await preserve(snapshot,file),'戻りの組版');
     const issues=studioRisks(prepared.text);
     if(issues.length)throw Error(issues.join(' '));
     if(!prepared.unknown&&!prepared.nested&&!risks.length){
       layout=prepared.text;
       layoutHash=await digest(sourceFile(layout));
     }
   }catch(e){
     if(!present())return;
     $('xmlLimit').textContent+='　戻りの組版の引き継ぎを保留しました。'+e.message;
   }
 }
 if(!stillCurrent())return;
 async function list(){
   const items=(await api('status')).filter(r=>r.mscz);
   editions.replaceChildren();
   for(const item of items){
     const row=document.createElement('section');row.className='panel';
     const match=!item.playback&&(item.hash===hash||!!layoutHash&&item.hash===layoutHash);
     row.textContent=(item.playback?'演奏専用・編集譜への戻し不可':match?'生成元が一致':'古い版・再生成してください')+'　'+new Date(+item.edition.split('-')[0]).toLocaleString('ja-JP')+
       (item.visits?'　生成時の小節位置を照合済み（'+item.visits+'小節分・発音未照合）':navigation?'　演奏順未照合':'');
     if(item.playback){
       const map=document.createElement('details'),title=document.createElement('summary');
       title.textContent='演奏時の小節と元の小節位置';
       map.append(title,item.playback.map((m,k)=>(k+1)+'→'+m).join('、'));
       row.append(map);
     }
     const ref={edition:item.edition};
     action(row,'MuseScore で開く',()=>api('open',ref));
     if(match)action(row,'保存済み .mscz から戻す',async()=>{
       const returned=await api('read',ref);
       if(returned.hash!==item.hash)throw Error('生成元が異なります');
       await preview(sourceFile(returned.xml),returned.baseline,item.hash===layoutHash?first.returnLane:full?link?.lane:'[0,"1","1"]');
     });
     editions.append(row);
   }
 }
 if(full)action(actions,'編集版を PC に保存',async()=>{
   await api('save',{xml:full});status.textContent='PC 保管庫の MuseScore に MusicXML を保存しました。';
 });
 if(layout)action(actions,'戻りの組版で .mscz を再生成',async()=>{
   await api('make',{xml:layout,navigation:layoutNavigation});await list();
 },true);
 if(!prepared.unknown&&!prepared.nested&&!hold&&!risks.length)action(actions,(full?'':'選択声部版の ')+'.mscz を生成・再生成'+(layout?'（組版をリセット）':''),async()=>{
   await api('make',{xml:current,navigation});await list();
 },!layout);
 const tuplets=nestedMeasures(c.measures);
 if(navigation||tuplets||risks.length){
   notice.hidden=false;
   if(risks.length)warn('演奏専用版は発音確認用です。スラーの所属音や音のつながりは保証されません。');
   if(c.measures.some(m=>Object.keys(m.layers??{}).length&&[m.events,...Object.values(m.layers)].some(row=>row.some(n=>n.octave))))
     warn('演奏専用版では各声部のオクターブ線を外し、その高低を音符に反映します。');
   if(c.measures.some(m=>[m.events,...Object.values(m.layers??{})].some(row=>row.some(n=>n.grace||n.graces?.length))))
     warn('Studio では装飾音とその前後の音の発音時刻が変わることがあります。');
   if(tuplets)warn('演奏専用版は入れ子を同じ実長の単層の音符やタイに置き換えます。括弧や比率は変わります。');
   notice.textContent+=' 演奏専用コピーは選択した五線の声部だけを演奏順に展開します。戻った後は譜面に指定された箇所のみ反復します。原文の他パートや組版は含みません。編集譜には戻せません。展開後512小節・8,192音までです。';
   action(actions,risks.length?'発音確認用の演奏専用 .mscz を別に作成':tuplets?'連符を換算した演奏専用 .mscz を別に作成':'反復を展開した演奏専用 .mscz を別に作成',async()=>{
     if(!stillCurrent())throw Error('編集譜が変わりました。開き直してください');
     const copy=playbackCopy(c),issues=studioRisks(copy.xml,{playback:true});
     if(issues.length)throw Error(issues.join(' ')+' 演奏専用版を保留します。');
     await api('make',copy);await list();
   });
 }
 try{await list()}catch{status.textContent='PC 保管庫の一覧を取得できませんでした。'}
}
