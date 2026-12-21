// Compatibility for the loopback prototype and manually imported files.
// This module never enters the persistent queue or sends a remote request.
import {connectYui,download,local} from './transfer.mjs';
import {applyProposal,matchMissingIds,preservedRecognition} from './proposal.mjs';
import {xml,esc,parse} from './score.mjs';
import {staff} from './staff.mjs';
const $=id=>document.getElementById(id);
export function manualReview({c,at,j,dialog,dlg,act,fail,io,current,adopt}){
 const original=c,id=c.id,base=xml(c),number=at+1;
 let operation=c.file?'transcribe':'inspect',result,proposed,target;
 dialog('結に依頼','<p>'+esc(c.title)+'　·　'+esc(c.part)+'</p><div class="row" id="tasks"></div><div id="request"></div>'+
 '<div class="hint" id="hostinfo"></div><div class="row" id="send"></div><div id="response" role="status"></div><div class="row" id="decision"></div>');
 const response=$('response'),decision=$('decision'),send=$('send');
 $('request').oninput=()=>{response.textContent='';decision.replaceChildren()};
 const active=()=>response.isConnected&&dlg.open;
 const action=(where,label,fn,primary=false)=>{
 const b=document.createElement('button');b.textContent=label;b.className=primary?'prime':'';b.onclick=fn;where.append(b);return b
 };
 function form(){
 response.textContent='';decision.replaceChildren();send.replaceChildren();$('tasks').replaceChildren();
 for(const [key,label] of [['transcribe','打ち込み'],['inspect','精密精査'],['correct','小節を修正']]){
 const button=action($('tasks'),label,()=>{operation=key;form()});button.classList.toggle('on',operation===key)
 }
 const full=operation==='transcribe';
 $('request').innerHTML=full?'<p>原譜を結で認識し、最良版の MusicXML を確認します。Qwen の画像校正には対応モデルの起動が必要です。</p>'+(c.file?'<label class="field">原譜ページ（空欄で全体）<input id="pages" placeholder="例　2-4"></label>':'<p>原譜を追加してください。</p>'):
 '<label class="field">対象小節<input id="target" type="number" min="1" max="'+c.bars.length+'" value="'+number+'"></label>'+
 (operation==='correct'?'<label class="field">音高の指示<input id="correction" maxlength="80" value="'+(j+1)+'音目はファ♯"></label>':'<p>指定した小節の原譜と編集譜を画像で照合し、修正候補を最大1件提示します。</p>');
 $('hostinfo').textContent=local()?(full?'送信先はこのPCの結。ページ指定時も原譜1ファイルを渡します。':'送信先はこのPCの結。編集譜のXMLと、精査時は対象小節の画像を渡します。'):
 '手動の取り込みと依頼文コピー用の画面です。楽譜は送信されません。';
 if(local()&&(!full||c.file))action(send,'結で実行',run,true);
 if(!local()||full&&!c.file)action(send,'依頼文をコピー',async()=>{
 try{
 const text=full?'楽譜を打ち込んで':operation==='correct'?$('target').value+'小節目の'+$('correction').value:'第'+$('target').value+'小節の音高・音価・記号を原譜と比較してください。';
 await navigator.clipboard.writeText(text);response.textContent='依頼文をコピーしました。楽譜の添付は含みません。'
 }catch{response.textContent='コピーできませんでした'}
 });
 action(send,'原譜の範囲を指定',()=>{dlg.close();act('map:'+at).catch(fail)});
 if(full)action(send,'MusicXMLを読み込む',()=>{
 const el=document.createElement('input');el.type='file';el.accept='.musicxml,.xml';
 el.onchange=async()=>{try{if(!el.files[0])return;if(el.files[0].size>4194304)throw Error('4 MiB以内のXMLに対応しています');const source=await el.files[0].text();if(active()&&operation==='transcribe')review({xml:source,report:['手元のファイルを確認']})}catch(e){response.textContent=e.message}};el.click()
 });
 }
 async function run(){
 const full=operation==='transcribe';target=full?0:+$('target').value-1;
 const pages=$('pages')?.value.trim()||'';
 if(!Number.isInteger(target)||!c.bars[target]||!/^(?:[1-9]\d{0,3}(?:-[1-9]\d{0,3})?)?$/.test(pages)){response.textContent='対象小節またはページ指定を確認してください';return}
 const text=operation==='correct'?(target+1)+'小節目の'+$('correction').value.trim():'';
 const fields=dlg.querySelectorAll('#tasks button,#send button,input');
 fields.forEach(el=>el.disabled=true);decision.replaceChildren();response.textContent='結で処理中です。閉じると結果を破棄します。';
 try{
 const file=full?await io((s,f)=>f.get(id)):null;
 if(full&&!file)throw Error('原譜を選択してください');
 const data=await connectYui(operation,c,target,text,pages,base,file);
 if(active())review(data)
 }catch(e){if(active())response.textContent=e.message}
 finally{fields.forEach(el=>el.disabled=false)}
 }
 function review(data){
 if(!active())return;
 const requestedTarget=target;
 decision.replaceChildren();result=data;response.textContent=result.report.filter(Boolean).join('\n');
 if(!data.xml)return;
 action(decision,'結果のXMLを保存',()=>download(new Blob([data.xml]),c.title+'-yui.musicxml'));
 try{if(data.xml.length>4194304)throw Error('XMLが大きすぎます');proposed=parse(data.xml)}
 catch(e){response.append('\n奏の編集対象外です。XMLを保存できます。'+e.message);return}
 const full=operation==='transcribe';
 if(!full&&proposed.bars.length!==c.bars.length){response.append('\n小節数が異なります');return}
 const index=full?0:requestedTarget;
 response.append('\n'+(full?'最初の小節を表示。採用すると全'+proposed.bars.length+'小節を置換します。手修正や対応を保てない場合は置換を停止します。':'第'+(target+1)+'小節のみ修正します。'));
 const pane=document.createElement('div');pane.className='compare';
 pane.innerHTML='<div>現在'+staff(c.bars[index],c.clefs[index],index,-1,true)+'</div><div>候補'+staff(proposed.bars[index],proposed.clefs[index],index,-1,true)+'</div>';response.append(pane);
 const candidate=proposed,boxes=result.boxes;
 action(decision,full?'全小節を置換':'この小節を採用',async()=>{
 try{await matchMissingIds(original,candidate)}catch{response.textContent='小節の対応を確認できません。';return}
 if(!active()||proposed!==candidate)return;
 if(current()!==original||xml(c)!==base){response.textContent='譜面が変わっています。再実行してください';decision.replaceChildren();return}
 dlg.close();
 adopt(()=>applyProposal(c,candidate,full?null:index,boxes,
   full&&boxes?preservedRecognition(c,candidate,boxes):undefined),full?null:index)
 },true);
 action(decision,'現状を維持',()=>dlg.close())
 }
 form()
}
