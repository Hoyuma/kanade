// 楽譜の書き出し. Shows the very PDF that will be saved, at its real size, and
// lets each part say how its player reads. The pages are made on this computer.
import {esc} from './compose-view.mjs';
import {clefChoices,pitchChoices,readingOf} from './engine-notate.mjs';
import {openDocument} from './paper.mjs';
const kept='kanade-compose-paper',first={what:'score',scoreSize:'',scoreWide:false,partSize:'A4',pitch:'written',scorePitch:'written',scoreStaff:'',partStaff:'',marks:'letters',numbers:'system',slurs:'auto',cues:false,start:'right',one:true,double:true,real:false};
const recall=()=>{try{return {...first,...JSON.parse(localStorage.getItem(kept)??'{}')}}catch{return {...first}}};
const pick=(key,name,list,now)=>'<label>'+name+'<select data-w="'+key+'">'+list.map(([v,t])=>'<option value="'+v+'"'+(String(now)===String(v)?' selected':'')+'>'+esc(t)+'</option>').join('')+'</select></label>',tick=(key,name,now)=>'<label class="tick"><input type="checkbox" data-w="'+key+'"'+(now?' checked':'')+'><span>'+name+'</span></label>';
/** host: { box: dialog element, S, api, save, edit(change,id), locked(id), fail } */
export function openPaper(host){
 const {box,S,api}=host,o=recall();let part=S.part,show=o.what==='parts'?part:'score',page=0,doc=null,turn=0,timer,busy=false;
 const $=s=>box.querySelector(s),me=()=>S.piece.parts.find(p=>p.id===part),isScore=()=>show==='score',played=()=>S.piece.parts.filter(p=>p.notes.length);
 if(!me()?.notes.length)part=played()[0]?.id??part;
 const settings=k=>k==='score'?{what:'score',size:o.scoreSize||null,wide:o.scoreWide,pitch:o.scorePitch,staff:+o.scoreStaff||null,marks:o.marks,numbers:o.numbers,slurs:o.slurs}:{what:'part',part:k,size:o.partSize,pitch:o.pitch,staff:+o.partStaff||null,marks:o.marks,numbers:o.numbers,slurs:o.slurs,cues:o.cues,start:o.start};
 const whole=()=>({what:o.what==='one'?'part':o.what,part,one:o.one,double:o.double,scoreSize:o.scoreSize||null,scoreWide:o.scoreWide,partSize:o.partSize,scorePitch:o.scorePitch,partPitch:o.pitch,scoreStaff:+o.scoreStaff||null,partStaff:+o.partStaff||null,marks:o.marks,numbers:o.numbers,slurs:o.slurs,cues:o.cues,start:o.start});
 function draw(){
   if(o.what==='score')show='score';else if(o.what==='one'||o.what==='parts'&&show==='score')show=part;
   const p=me(),r=readingOf(p),mine=o.what!=='score',score=o.what==='score'||o.what==='all',many=o.what==='parts'||o.what==='all',usual=(k,list)=>[['','ふつう（'+list.find(x=>x[0]===r.usual[k])?.[1]+'）'],...list];
   const pitches=pitchChoices.map(c=>[c.id,c.name]),clefs=Object.entries(clefChoices),stave=[3.5,4,4.5,5,5.5,6,6.5,7,7.5,8].map(v=>[v,v+' mm']);
   const low=$('.pset')?.scrollTop??0;box.innerHTML='<div class="scoreout"><header class="row"><h2 class="grow">楽譜を書き出す</h2><button data-c="shut" aria-label="閉じる">閉じる</button></header><div class="pset">'+
     '<div class="seg" role="group" aria-label="書き出すもの">'+[['score','総譜'],['one','1パート'],['parts','全パート'],['all','両方']].map(([k,t])=>'<button data-p="what:'+k+'" class="'+(o.what===k?'on':'')+'" aria-pressed="'+(o.what===k)+'">'+t+'</button>').join('')+'</div>'+
     (score?'<h3>総譜</h3><div class="fields">'+pick('scoreSize','用紙',[['','自動'],['A4','A4'],['B4','B4'],['A3','A3']],o.scoreSize)+pick('scoreWide','向き',[['false','縦'],['true','横']],o.scoreWide)+pick('scorePitch','音',[['written','移調譜'],['concert','実音']],o.scorePitch)+pick('scoreStaff','五線の高さ',[['','自動'],...stave],o.scoreStaff)+'</div>':'')+
     (mine?'<h3>パート譜</h3><div class="fields">'+pick('partSize','用紙',[['A4','A4'],['B5','B5'],['B4','B4'],['A3','A3']],o.partSize)+pick('pitch','音',[['written','移調譜'],['concert','実音']],o.pitch)+pick('partStaff','五線の高さ',[['','自動'],...stave.filter(([v])=>v>=5.5)],o.partStaff)+pick('start','めくり',[['right','両面（1ページ目が右）'],['left','両面（1ページ目が左）'],['none','めくらない（並べる）']],o.start)+'</div>'+tick('cues','8小節以上休んだ後に、ほかのパートの合図の音符を入れる',o.cues):'')+
     '<h3>共通</h3><div class="fields">'+pick('marks','練習記号',[['letters','A・B・C'],['names','区間の名前'],['bars','小節番号'],['none','なし']],o.marks)+pick('numbers','小節番号',[['system','段の頭'],['all','すべての小節']],o.numbers)+pick('slurs','スラー',[['auto','付けた所と、レガート'],['marked','付けた所だけ'],['none','なし']],o.slurs)+'</div>'+
     (many?tick('one','1つの PDF にまとめる（外すとパート別のファイル）',o.one)+(o.one?tick('double','両面印刷用に、各パートを右ページから始める',o.double):''):'')+
     '<h3>パートの読み方</h3><small>移調譜での管と音部記号。曲に保存します。音は変わりません。</small><div class="fields">'+pick('part','パート',S.piece.parts.map(q=>[q.id,q.name]),part)+(r.clef==='perc'?'':pick('own.pitch','管・高さ',usual('pitch',pitches),p.pitch??'')+pick('own.clef','音部記号',usual('clef',clefs),p.clef??''))+'<label>略称<input data-w="own.abbr" maxlength="16" value="'+esc(p.abbr??'')+'" placeholder="'+esc(readingOf({...p,abbr:undefined}).abbr)+'"></label></div>'+
     '<div class="row"><button class="prime" data-p="pdf">PDF を保存</button><button data-p="xml">MusicXML を保存</button></div><small>MusicXML は、MuseScore などで開いて直せる形式です。いつも全パートが入ります。</small><p class="pdone" role="status"></p></div>'+
     '<div class="pview"><div class="row pbar">'+(o.what==='parts'||o.what==='all'?'<select data-w="show" aria-label="見本に出すもの">'+(o.what==='all'?'<option value="score">総譜</option>':'')+played().map(q=>'<option value="'+q.id+'"'+(show===q.id?' selected':'')+'>'+esc(q.name)+'</option>').join('')+'</select>':'')+'<button data-p="turn:-1" aria-label="前のページ">‹</button><span class="pno"></span><button data-p="turn:1" aria-label="次のページ">›</button><span class="grow"></span><div class="seg"><button data-p="real:0" class="'+(o.real?'':'on')+'">全体</button><button data-p="real:1" class="'+(o.real?'on':'')+'">実寸</button></div></div><div class="pnote" role="status"></div><div class="psheet" tabindex="0"></div></div></div>';
   $('.pset').scrollTop=low;localStorage.setItem(kept,JSON.stringify(o));
 }
 // Only the newest wish is drawn. An older answer that comes late is dropped.
 async function preview(){
   const id=++turn,k=show;$('.pnote').textContent='見本を作っています…';$('.psheet').classList.add('wait');
   try{await host.save();if(id!==turn)return;if(S.dirty)throw Error('先に曲を保存できるようにしてください');const r=await api('paper',{piece:S.id,version:S.version,options:settings(k)});if(id!==turn||!box.open)return;const bytes=Uint8Array.from(atob(r.pdf),c=>c.charCodeAt(0)),next=await openDocument(new File([bytes],'a.pdf',{type:'application/pdf'}));if(id!==turn||!box.open)return next.close();
     doc?.close();doc=Object.assign(next,{info:r});page=Math.min(page,doc.pages-1);const turns=r.turns.filter(t=>t.turn);
     $('.pnote').textContent=[r.size+(r.wide?' 横':'')+'　五線 '+r.staff+' mm　'+doc.pages+'ページ',...(turns.length?['めくり　'+turns.map(t=>t.after+'→'+(t.after+1)+'ページ（'+(t.seconds>=1?'休み約'+Math.round(t.seconds)+'秒':'休みなし')+'）').join('、')]:[]),...r.cues.map(c=>'合図　第'+c.bar+'小節から '+c.from),...r.notes].join('\n');await sheet();
   }catch(e){if(id===turn&&box.open){$('.pnote').textContent=e.message;$('.psheet').textContent='';}}finally{if(id===turn)$('.psheet')?.classList.remove('wait')}
 }
 async function sheet(){
   if(!doc)return;const id=turn,here=page,v=$('.psheet'),mm=96/25.4,[w,h]=[doc.info.mm[0]*mm,doc.info.mm[1]*mm],k=o.real?1:Math.min((v.clientWidth-4)/w,Math.max(.3,(v.clientHeight-4)/h)),c=await doc.render(here+1,Math.min(5000,Math.max(w,h)*k*(devicePixelRatio||1)));if(id!==turn||here!==page||!box.open)return;
   c.style.width=w*k+'px';c.style.height=h*k+'px';c.setAttribute('role','img');c.setAttribute('aria-label',(isScore()?'総譜':S.piece.parts.find(p=>p.id===show)?.name)+' '+(here+1)+'ページ');v.replaceChildren(c);v.scrollTop=0;$('.pno').textContent=(here+1)+' / '+doc.pages;
 }
 async function save(kind){
   if(busy)return;busy=true;const out=$('.pdone');out.textContent='書き出しています…';try{await host.save();const r=await api('paperOut',{piece:S.id,kind,options:whole()});$('.pdone').textContent='保存しました　'+r.file+(r.files>1?'（'+r.files+'個のファイル）':'')+(r.notes?.length?'\n'+r.notes.slice(0,6).join('\n'):'')}catch(e){$('.pdone').textContent=e.message}finally{busy=false}
 }
 const soon=()=>{clearTimeout(timer);timer=setTimeout(()=>{if(box.open)preview()},250)};
 box.onchange=e=>{
   const k=e.target.dataset.w;if(!k)return;e.stopPropagation();const v=e.target.type==='checkbox'?e.target.checked:e.target.value==='true'?true:e.target.value==='false'?false:e.target.value;
   if(k==='show'){show=v;page=0;if(v!=='score')part=v}
   else if(k==='part'){part=v;if(!isScore()&&me().notes.length){show=v;page=0}}
   else if(k.startsWith('own.')){if(host.locked(part)){host.fail(Error('固定したパートです。左の「固」で外せます'));draw();return}const f=k.slice(4);host.edit((_,p)=>{const t=String(v).trim().replace(/\s+/g,'');if(t)p[f]=t;else delete p[f]},part)}
   else o[k]=v;draw();soon();
 };
 box.onclick=e=>{const [op,v]=(e.target.closest('[data-p]')?.dataset.p??'').split(':');if(!op)return;e.stopPropagation();
   if(op==='what'){o.what=v;page=0;if(v==='all')show='score';draw();soon()}
   if(op==='turn'&&doc){page=Math.max(0,Math.min(doc.pages-1,page+ +v));sheet()}
   if(op==='real'){o.real=v==='1';draw();doc&&($('.pnote').textContent='');preview()}
   if(op==='pdf'||op==='xml')save(op)};
 const end=()=>{turn++;clearTimeout(timer);doc?.close();doc=null;box.onchange=null;box.classList.remove('wide');box.removeEventListener('close',end)};box.addEventListener('close',end);
 box.classList.add('wide');draw();if(!box.open)box.showModal();preview();
}
