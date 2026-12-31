import {setHairpin,hairpinSteps,exitLevel,setCurve,curveSteps} from './ramps.mjs';
import {setTrill,setTrillAlter} from './trills.mjs';
import {setOctave} from './octaves.mjs';
import {pressures} from './expression.mjs';
import {baseLine,setClef} from './clefs.mjs';
import {dots,printed,outgoingTie} from './rhythm.mjs';
import {laneAction,wholeRest,toggleCues} from './voices.mjs';
import {indexedRoute,playbackSlice} from './route.mjs';
import {routePanel,editRoute,wireRoute} from './route-ui.mjs';
import {preferences,songTools} from './preferences.mjs';
import {musicText} from './mxl.mjs';
import {printedBars,restStart} from './multirest.mjs';
import {zoomStep,swipe,nearby} from './turn.mjs';
import {keepStrips} from './strips.mjs';
import {rowsFrom} from './engraving.mjs';
import {besideOf,clearOf,wantOf} from './sheet-room.mjs';
import {cutAt,keepPlan,nextSpace,pageName,planKept,planOf} from './sheet-plan.mjs';
import {closeSheetSettings,cutBand,openSheetSettings} from './sheet-settings.mjs';
import {onNews,startPace} from './pace.mjs';
import {fingerMoves,lastPointer,lastSpot,onPenKey,openPen} from './pen.mjs';
import {openText,typing} from './text-box.mjs';
import {previewDialog,thumbnail,scanThumbnail,untouched,infoFields,cleanInfo,credit} from './preview.mjs';
import {inspect,rebuild,uprightDialog} from './upright.mjs';
import {aiDialog,requestDialog,watchAI} from './ai-ui.mjs';
import {fitDialog} from './fit-ui.mjs';
import {insertEmpty,insertBlank,copyRange,pasteRange} from './bar-ops.mjs';
import {checkDialog} from './check-ui.mjs';
import {pendingChecks,requestTargets,settleCheck,setRequest} from './checks.mjs';
import {issues,issueCard} from './issues.mjs';
import {fixView} from './fix-view.mjs';
import {frameEditor} from './frame-ui.mjs';
import {joinPanel,splitPanel} from './bar-ui.mjs';
import {alignDialog} from './align-ui.mjs';
import {locked,removeBars,setRest} from './bar-repair.mjs';
import {jobList} from './job-list.mjs';
import {receipts} from './receipt.mjs';
import {updateControls} from './updates.mjs';
import {jobDialog,jobLabel,jobInfo,refreshJobLabels,nextSong} from './job-ui.mjs';
import {shareJobs} from './job-share.mjs';
import {tabs as draftTabs,bindDrafts,draftsFor} from './job-drafts.mjs';
import {openReview,decide,outstanding,reviewAudit,summary as reviewSummary} from './rehearsal.mjs';
import {settingsForHistory,replaySettings} from './journal.mjs';
import {historyRange,visitPass,plans,position,practiceDialog,practicePanel,selectPlan,practiceStart,practiceRates,validateStart,savedRange} from './practice.mjs';
import {pcPanel,startPC} from './pc.mjs';
import {asked,firstRun,hostChip,onHost,startRole,startTravel} from './travel.mjs';
import {loadTags,onTags,syncTags} from './tags.mjs';
import {startInk,syncInk} from './ink-share.mjs';
import {onAbout,syncAbout} from './about-share.mjs';
import {look as lookAsks,passDecides,serveAsks} from './tag-asks.mjs';
import {afterDraw,drawBar,onSift,pickButton,sifted,tagLine} from './tag-ui.mjs';
import {look,setLook,viewBar} from './piece-about.mjs';
import './full-text.mjs';
import {host,post,desktop,onLogin,mobileProfile,rest,signedIn,travelling} from './sync.mjs';
import {shelfTools} from './shelf.mjs';
import {selection,applyRange} from './selection.mjs';
import {tempoMap} from './tempo.mjs';
import {beatUnits} from './expression.mjs';
import {beatPattern,pattern,repeatFigure,repeatVoices} from './simile.mjs';
import {addOssia} from './ossia.mjs';
import {annotation,createScore,finishEdit,playOrder,record,resolveMark,digest,hydrate} from './document.mjs';
import {io as transact,openLibrary,loadLibrary} from './storage.mjs';
import {region,notePoint} from './alignment.mjs';
import {entry} from './journal.mjs';
import {journal,append,archive} from './journal-store.mjs';
import {studyDialog} from './study-ui.mjs';
import {recordTake} from './recording.mjs';
import {manualReview} from './manual-review.mjs';
import {board,palette,transport} from './ui.mjs';
import {composeShelf,gather,linkOf,pieceAct,quiet,readiness,readyTag,shelfNav} from './music-shelf.mjs';
import {scoreStages,syncPage} from './sync-page.mjs';
import {sidePanel} from './workspace.mjs';
import {families,familyList,durations,signButton,noteSign,loadSigns} from './palettes.mjs';
import {scoreGestures} from './gestures.mjs';
import {top,workspace,recent,commands,categories,shortcut,transpose,reviews,checkList,viewOpen} from './workspace.mjs';
import {nearestRow,wire,inkGroups} from './ink.mjs';
import {wirePage,bindPageInk} from './page-ink.mjs';
import {navigatorDialog,jumpMatches} from './navigator.mjs';
import {annotatedPdf,printPdf} from './annotated-pdf.mjs';
import {density,detect,previewScan,bindScan,spread,standPower,zoomAnchor} from './reader.mjs';
import {time,meterLength,keyAlter,clickPositions,spans,setSlur,changeMeter,addTriplet,neighbor,marksOf} from './model.mjs';
import {attachSource,annotatedSvg,portable,unpack,download,local} from './transfer.mjs';
import {tone,study,resize,changeLength,xml,esc,midi,types,name} from './score.mjs';
import {indexMusic,project,projectVoices,linkSource} from './exchange.mjs';
import {partDialog,prepareImport,musicDialog,exportMusic,outputMusic} from './exchange-ui.mjs';
import {staff} from './staff.mjs';
import {detailKeys,validDetails} from './expression.mjs';
import {shiftPitch,setFormat,insertBefore,duplicateSelection,concertSheet} from './engraving.mjs';
import {instrumentRange} from './instrument-range.mjs';
import {instruments,instrument,toneOptions,chosenTone,sound as synth} from './orchestra.mjs';
import {wantsNew,instrumentsIn} from './sound-choice.mjs';
import {soundPicker,bindSoundPicker} from './sound-ui.mjs';
import * as paper from './paper.mjs';
import {menuOf,stays,swaps,holdPlace,keepFocus,placeMenu,closeOutside} from './menus.mjs';
import {placeCard,bindCard} from './card.mjs';
const $=id=>document.getElementById(id),page=$('screen'),dlg=$('modal'),copy=x=>structuredClone(x);
const btn=(op,s,on=false,cls='')=>'<button type="button" data-do="'+op+'" class="'+cls+(on?' on':'')+'">'+s+'</button>';
const options=(pairs,v)=>pairs.map(([k,t])=>'<option value="'+esc(k)+'" '+(String(v)===String(k)?'selected':'')+'>'+esc(t)+'</option>').join('');
const choose=(id,pairs,v,lab)=>'<select id="'+id+'" aria-label="'+lab+'">'+options(pairs,v)+'</select>';
const head=(title,tag,buttons='')=>'<div class="row between heading"><div><div class="eyebrow">'+esc(tag)+'</div><h1>'+esc(title)+'</h1></div><div class="row">'+buttons+'</div></div>';
const fit=(v,max)=>Math.min(max,Math.max(0,Math.round(+v||0)));
const keys=['concert','genre','part'],labels=['演奏会','ジャンル','楽器'];
let pending={op:null,trail:[]};
let filterText='',items=[],c,db,ready=false,tab='desk',view='both',start=0,at=0,j=0,count=innerWidth<=640?1:2,bpm=76,loop=false,tick=false,undo=[],redo=[],filters=['','',''],timer,ac,seq=0,playing=false,voices=new Set();
const u={expand:true,workspace:innerWidth>1000?'correct':'practice',layout:'reflow',page:1,visible:true,prefix:true,prefixTime:true,opacity:75,mode:'select',color:0,thick:false,duration:2,cols:innerWidth<=640?2:4,rows:innerWidth<=640?3:2,unit:'page',palette:true};
try{const q=JSON.parse(localStorage.getItem(innerWidth<=640?'kanade-phone':'kanade-layout'));if(q&&[q.cols,q.rows].every(n=>Number.isInteger(n)&&n>=1&&n<=32)&&q.cols<=16&&['bar','row','page'].includes(q.unit))Object.assign(u,{cols:q.cols,rows:q.rows,unit:q.unit})}catch{}
function persist(){if(u.fixing)return;try{const {cols,rows,unit}=u;localStorage.setItem(innerWidth<=640?'kanade-phone':'kanade-layout',JSON.stringify({cols,rows,unit}))}catch{}}
Object.assign(u,{group:'self',tool:'pen',solo:false,stylus:false,stamp:'Π',margin:0,zoom:1,flow:'page',sourceBreaks:false,stand:false,standInk:false,tablet:false,auto:false});
try{
 const prefs=JSON.parse(localStorage.getItem('kanade-reader'));
 if(prefs){
   for(const key of ['tablet','auto','stylus','prefix','prefixTime','sourceBreaks','rowsAuto'])if(typeof prefs[key]==='boolean')u[key]=prefs[key];
   if([0,2,4].includes(prefs.margin))u.margin=prefs.margin;
   if(['page','scroll'].includes(prefs.flow))u.flow=prefs.flow;
   if(prefs.zoom>=.25&&prefs.zoom<=3)u.zoom=Number(prefs.zoom);
   if(Object.hasOwn(inkGroups,prefs.group)){
     u.group=prefs.group;u.solo=prefs.solo===true;
   }
 }
}catch{}
function readerPrefs(){
 if(u.fixing)return;
 const {tablet,auto,stylus,prefix,prefixTime,margin,zoom,group,solo,flow,sourceBreaks,rowsAuto}=u;
 try{localStorage.setItem('kanade-reader',JSON.stringify({tablet,auto,stylus,prefix,prefixTime,margin,zoom,group,solo,flow,sourceBreaks,rowsAuto}))}catch{}
}
function notice(s){clearTimeout(timer);$('notice').hidden=false;$('notice').textContent=s;const inside=dlg.querySelector('.check-note');if(inside)inside.textContent=s;timer=setTimeout(()=>$('notice').hidden=true,2400)}
const io=action=>transact(db,action);
let practice=plans(),logs=[];
function refreshJournal(){
 const panel=page.querySelector('.practice-panel');
 if(panel){
   const y=panel.scrollTop;
   panel.outerHTML=practicePanel(c,practice,u,bpm,logs,at);
   page.querySelector('.practice-panel').scrollTop=y;
 }
}
async function logPractice(row,blob){
 const list=logs;
 await append(db,row,blob);
 if(list===logs&&row.song===c?.id){
   list.unshift(row);refreshJournal();
 }
 if(desktop())archive(db,row,blob).catch(()=>notice('履歴は端末のみ。苦手・履歴から PC 保管庫と照合してください。'));
}
function openStudy(tab,filter=false){
 const pos=position(c,u.rehearse);
 const bars=pos?c.measures.slice(pos.first-1,pos.last):[c.measures[at]];
 const target=pos?u.rehearse.target:undefined;
 function jump(i,k,e,showNotes=false){
   u.workspace='practice';u.mode='select';u.pick=null;
   const m=c.measures[i];
   if(showNotes||!ready||!m.regions.length&&m.sampleIndex==null){
     u.layout='reflow';view='edit';
   }
   if(e){
     // Recall a temporary range without overwriting the saved plan.
     const intact=position(c,e);
     const settings=replaySettings(e,!!intact);
     u.rehearse={ids:intact?e.ids:[c.measures[i].id],target:e.target,pass:settings.pass,lead:settings.lead,startId:intact?settings.startId:undefined};
     bpm=e.bpm;loop=settings.loop;tick=settings.tick;
     Object.assign(u,{rate:settings.rate,expand:settings.expand,afterJump:settings.afterJump});
     if(!intact)notice('範囲が変わったため、対象の小節だけを開きました。');
   }else if(!u.rehearse?.ids.includes(c.measures[i].id))u.rehearse=null;
   start=i;goto(i,k);render(true);
 }
 studyDialog({c,db,at,j,bpm,bars,rows:logs,dialog,jump,tab,filter,refresh:refreshJournal,
   log:(kind,i,k)=>logPractice({...entry(c,kind,[c.measures[i]],bpm,target,c.measures[i],c.measures[i].events[k]),playback:settingsForHistory(u,loop,tick)}),
   start:range=>{
     const row=entry(c,'take',range,bpm,target);
     const first=c.measures.indexOf(range[0]);
     const matches=pos&&range.length===bars.length&&first===pos.first-1;
     row.playback=settingsForHistory(u,loop,tick,matches?u.rehearse.pass??1:1,matches&&!!u.rehearse.lead||false);
     if(!position(c,row))return notice('範囲が変わりました。選び直してください。');
     if(!pos||range.length!==bars.length||first!==pos.first-1)u.rehearse={ids:row.ids,target:row.target};
     jump(first,0);
     recordTake(row,range,async(e,blob)=>{
       await logPractice(e,blob);
       if(c?.id===e.song)openStudy(2);
     },dir=>{
       const folio=page.querySelector('.folio');
       if(dir<0&&folio.scrollTop>1||dir>0&&folio.scrollTop+folio.clientHeight<folio.scrollHeight-1)
         folio.scrollBy(0,dir*folio.clientHeight*.85);
       else if(u.layout==='page'||dir<0&&start>0||dir>0&&start+count<c.measures.length)
         act(dir>0?'next':'prev').catch(fail);
     });
   },
   stamp:(i,k,text)=>{
     jump(i,k,null,true);u.visible=true;u.group='self';
     const m=c.measures[i],p=notePoint(m.events,k,m.clef,baseLine(m));
     edit(()=>c.notes.push(...annotation(c,{at:i,j:k,x:p.u,y:Math.min(-68,(p.v-6)*10),text,bpm,group:'self'})));
   }
 });
}
function pin(p){
 u.rehearse=p;
 practice.active=p?.id||null;
 bpm=p?.bpm??76;tick=p?.tick??false;loop=p?.loop??false;
 u.rate=p?.rate??100;u.expand=p?.expand??true;u.afterJump=p?.afterJump??false;
}
function toggleRepeatOption(name){
 const next={rate:u.rate,expand:u.expand,afterJump:!!u.afterJump,[name]:!u[name]};
 const plan=u.rehearse,pos=position(c,plan);
 if(plan?.id&&pos){
   try{validateStart(c,pos.first,pos.last,{...next,pass:plan.pass})}
   catch(e){notice(e.message+' 練習範囲の開始回を変更してください。');return false}
 }
 u[name]=next[name];
 if(plan?.id)savePractice();
 return true;
}
function savePractice(){
 if(u.rehearse?.id)Object.assign(u.rehearse,{bpm,tick,loop,rate:u.rate,expand:u.expand,afterJump:!!u.afterJump});
 io((s,f,state)=>state.put(practice,['practice',c.id])).catch(()=>notice('練習範囲を保存できません。CSV を書き出してください。'));
}
function save(x=c){originals.write(x).catch(e=>{notice(e.message);render()})}
function demo(i){
 const bass=i===1,bars=study(bass),ref=copy(bars);bars[0][0].a=0;
 return createScore({title:['木漏れ日のエチュード','低音のエチュード','弦のエチュード'][i],part:bass?'トロンボーン':'バイオリン',concert:['冬の室内楽会','夏の定期演奏会','春の定期演奏会'][i],genre:['室内楽','吹奏楽','管弦楽'][i],bass,bars,ref});
}
const originals=receipts({db:()=>db,items:()=>items,dialog,render,notice,activate,settle,eraseCloud:x=>library.erase(x),opened:()=>c,trashed:id=>library.trash.has(id),
 preview:(o,parent)=>{pending={op:null,trail:[{op:parent,top:0}]};return previewDialog({...o,dialog,dlg})},
 peek:(x,parent)=>{pending={op:'peek:'+x.id,trail:[{op:parent,top:0}]};return peek(x)}});
const library=shelfTools({db:()=>db,items:()=>items,originals,dialog,notice,
 remove:x=>{
   items=items.filter(y=>y!==x);
   if(x===c){stop();activation++;opening=false;c=null;paper.drop();ready=false;undo=[];redo=[];tab='shelf';if(dlg.open)dlg.close()}
   render();
 },
 restore:x=>{items.unshift(x);filters=['','',''];filterText='';tab='shelf';render()}
});
const status=originals.status;
function lastPosition(id){
 try{
   const pos=JSON.parse(localStorage.getItem('kanade-position:'+id))||JSON.parse(localStorage.getItem('kanade-position'));
   return pos?.id===id?pos:null;
 }catch{return null}
}
function reset(i=0){at=start=i;j=0}
let activation=0,opening=false;
async function activate(x){
 u.rangeId=null;u.route=false;u.routeView=null;u.routeGroup=0;u.routePaused=false;u.lane=1;u.laneIndex=0;
 const id=++activation,current=()=>activation===id&&c===x;
 leaveFix();u.picks=null;u.card=true;
 opening=true;
 try{
 u.insert=u.concert=false;u.pick=null;u.openRests=false;u.rate=100;u.tone=instrument(x);u.whole=false;
 practice=plans();logs=[];pin(null);
 stop();u.from=null;u.mode='select';u.layout='reflow';u.page=1;c=x;reset();undo=[];redo=[];ready=false;paper.drop();
 if(tab==='desk'&&page.firstChild)render();
 const saved=await io((s,f,state)=>state.get(['practice',x.id])).catch(()=>null);
 if(!current())return false;
 const entries=await journal(db,x.id).catch(e=>{if(current()&&db)notice(e.message);return []});
 if(!current())return false;
 logs=entries;
 practice=plans(saved);
 const previous=practice.plans.find(p=>p.id===practice.active);
 if(position(c,previous))pin(previous);
 if(c.ref&&!c.file){
 try{if(!await paper.sample(c.ref.map((b,i)=>staff(b,c.bass,i,-1,true)))||!current())return false;ready=true}
 catch{if(!current())return false;notice('見本の範囲調整を読み込めませんでした。')}
 }
 if(c.file)try{
   const file=await io((s,f)=>f.get(x.id));
   if(!current())return false;
   if(!file||await digest(file)!==x.sourceHash)throw Error();
   if(!current()||!await paper.openFile(file)||!current())return false;
   ready=true;
 }catch{if(!current())return false;notice('原譜を表示できません。端末の保存を確認してください。')}
 opening=false;
 tab='desk';view='edit';
 const pos=lastPosition(x.id);
 if(pos?.id===x.id){
   const i=x.measures.findIndex(m=>m.id===pos.measure);
   if(i>=0){
     start=Math.max(0,x.measures.findIndex(m=>m.id===pos.first));
     count=u.cols*u.rows;goto(i,Math.max(0,x.bars[i].findIndex(n=>n.id===pos.note)));
   }
   if(ready&&pos.page>0&&pos.page<=paper.pages()){u.page=pos.page;u.layout='page';view='source'}
   if(ready&&['edit','both','overlay','source'].includes(pos.view))view=pos.view;
 }else if(ready&&x.file){u.layout='page';view='source'}
 render(true);
 return true;
 }catch(e){
   if(current()){opening=true;notice('譜面を開けませんでした。'+e.message)}
   return false;
 }finally{
   if(id===activation&&opening){
     opening=false;ready=false;c=null;tab='shelf';paper.drop();render();
   }
 }
}
// A sync brought new contents for the open song. The screen in front stays as it is.
async function settle(x,source){
 if(c!==x||opening)return;
 stop();leaveFix();undo=[];redo=[];
 u.rangeId=null;u.picks=null;u.pick=null;u.lane=1;u.laneIndex=0;
 const pos=lastPosition(x.id),find=id=>x.measures.findIndex(m=>m.id===id),i=Math.max(0,find(pos?.measure));
 start=Math.min(i,Math.max(0,find(pos?.first)));at=i;j=Math.max(0,x.bars[i].findIndex(e=>e.id===pos?.note));
 if(source&&x.file)try{
   ready=false;const file=await fileOf(x);
   if(c!==x||opening)return;
   if(!file||await digest(file)!==x.sourceHash||!await paper.openFile(file))throw Error();
   if(c!==x||opening)return;
   ready=true;
 }catch{if(c===x&&!opening)notice('原譜を表示できません。端末の保存を確認してください。')}
 if(c===x&&!opening)render();
}
const n=()=>c.bars[at][j];
const activeFifths=()=>inlineFifths(c.measures[at],u.lane||1,u.lane>1?u.laneIndex||0:j);
 const focusedEvent=()=>{
   if(!(u.lane>1))return n();
   const events=c.measures[at].layers?.[u.lane]??[];
   return events[Math.min(u.laneIndex||0,events.length-1)];
 };
let copied;
const snap=()=>({...copy({bass:c.bass,measures:c.measures,notes:c.notes,skips:c.skips}),at,j,start,rangeId:u.rangeId,lane:u.lane,laneIndex:u.laneIndex});
function restore(r){u.rangeId=r.rangeId;u.lane=r.lane??1;u.laneIndex=r.laneIndex??0;c.bass=r.bass;c.measures=r.measures;c.notes=r.notes;if(r.skips)c.skips=r.skips;else delete c.skips;u.picks=null;start=r.start;at=r.at;j=r.j;if(at<start||at>=start+count)start=at}
const selectedVoice=()=>u.lane===1?c.bars:c.measures.map(m=>m.layers?.[u.lane]??[]);
let editFault;
function edit(change,manual=true,markVoice=true,stepped=false){
 stop();const before=snap();editFault=null;
 try{
 change();
 if(markVoice&&manual&&u.lane>1&&c.measures[at]?.layers?.[u.lane]){
   const bar=c.measures[at].layers[u.lane];
   for(const e of bar)for(const t of e.chord??[])t.id??='n-'+crypto.randomUUID();
   c.measures[at].voicesEdited=true;
 }
 spans(c.bars);finishEdit(c,before,manual,stepped);
 if(c.notes.filter(m=>m.needsTarget).length>before.notes.filter(m=>m.needsTarget).length)notice('音がなくなったメモは小節に残しました。書き込み一覧で音を指定し直せます。');
 undo.push(before);if(undo.length>50)undo.shift();redo=[];save()
 }catch(e){editFault=e;restore(before);notice(e.message)}
 render()
}
function swap(a,b){if(!a.length)return;b.push(snap());restore(a.pop());save();render()}
// ---- 紙面. How many measures and rows is one choice for this device; places cut by
// hand belong to one song. Both are only about the screen, never about the music.
function planNow(){
 const own=planKept('score:'+c.id),hand=k=>own?.[k].how==='manual'?own[k]:null;
 return {bars:hand('bars')??{how:u.auto?'auto':'fixed',n:u.cols,at:[]},rows:hand('rows')??{how:u.rowsAuto??u.stand?'auto':'fixed',n:u.rows,at:[]},space:own?.space??100};
}
function setPlan(p,quiet){
 keepPlan('score:'+c.id,planOf(p));u.whole=false;u.fit=u.fit&&!u.stand;
 if(p.bars.how!=='manual'){u.auto=p.bars.how==='auto';if(!u.auto)u.cols=p.bars.n}
 if(p.rows.how!=='manual'){u.rowsAuto=p.rows.how==='auto';if(!u.rowsAuto)u.rows=p.rows.n;u.unit='page'}
 persist();readerPrefs();if(!quiet)render(true);
}
/** Another count was chosen elsewhere: places cut by hand give way to it. */
function dropCut(k){const p=planKept('score:'+c.id);if(p?.[k].how==='manual'){p[k]={...p[k],how:'fixed'};keepPlan('score:'+c.id,p)}if(k==='rows'){u.rowsAuto=false;readerPrefs()}}
const ownCuts=p=>{const set=k=>p[k].how==='manual'?new Set(p[k].at.map(id=>c.measures.findIndex(m=>m.id===id)).filter(i=>i>=0)):null,bars=set('bars'),pages=set('rows');return bars||pages?{bars,pages}:null};
const rowCount=()=>u.rowsNow??u.rows;
/** How far the rows of this song can move together: the white under one and above the next, as
 *  a part of their height. The least that was seen counts, so that all pages keep one distance. */
const white=new Map();
function closest(folio){
 const pairs=[...folio.querySelectorAll('.pair')],key=[c.id,view,u.cols,innerWidth>innerHeight].join('/'),free=pairs.map(el=>{
   const r=el.getBoundingClientRect();let a=r.bottom,b=r.top;
   for(const x of el.querySelectorAll('svg.system :is(path,text,ellipse,circle,rect:not(.hit)),.original'))if(!x.closest('.marks')){const q=x.getBoundingClientRect();if(q.width||q.height){a=Math.min(a,q.top);b=Math.max(b,q.bottom)}}
   return r.height?[Math.max(0,a-r.top)/r.height,Math.max(0,r.bottom-b)/r.height]:[0,0]});
 let least=white.get(key)??.45;free.forEach(([,b],k)=>{if(free[k+1])least=Math.min(least,b+free[k+1][0])});if(white.size>40)white.clear();white.set(key,least);
 // 8 pixels lie between two rows already; something of that stays.
 return tall=>Math.max(0,Math.floor(tall*least)-2);
}
/** Where the pages begin when all of the song is laid out as it is now. */
function sheetStarts(){
 const ids=u.printed.ids,rows=rowsFrom(ids,c.measures,0,u.cols,Infinity,u.sourceBreaks,u.own),out=[];
 rows.forEach((r,k)=>{if(u.own?.pages?!k||u.own.pages.has(r[0]):k%rowCount()===0)out.push(r[0])});return {rows,pages:out};
}
/** On other pages the notes may leave less room than here: then the press goes one further, so that it shows. */
function setSpace(v){
 const p=planNow(),was=p.space,rows=rowCount(),own=p.rows.how==='auto'&&u.flow==='page'&&!u.cutting,d=Math.sign(v-was);setPlan({...p,space:v});
 while(own&&v!==100&&rowCount()===rows){const next=nextSpace(v,d,u.spaceLook);if(next==null||next===v){setPlan({...planNow(),space:was});u.spaceEnd=[d,was,innerWidth,innerHeight,c.id].join();break}setPlan({...planNow(),space:v=next})}
}
const sheetHost={
 plan:planNow,flow:()=>u.flow,setPlan,setFlow:v=>act('flow:'+v).catch(fail),cut:startCut,
 other:()=>u.layout==='page'?'「原譜どおり」では、原譜の行と小節のまま表示します。':null,reflow:()=>act('layout:reflow').catch(fail),
 space:{now:()=>planNow().space,next:d=>u.spaceLook&&u.spaceEnd!==[d,planNow().space,innerWidth,innerHeight,c.id].join()?nextSpace(planNow().space,d,u.spaceLook):null,set:setSpace},full:()=>u.stand,
 note:()=>u.layout==='page'?'':u.flow==='scroll'?'':'全部で '+sheetStarts().pages.length+' ページ。'
};
function startCut(what){
 const p=planNow();if(u.layout==='page')return;
 if(p[what].how!=='manual'){const s=sheetStarts();p[what]={...p[what],how:'manual',at:(what==='bars'?s.rows.map(r=>r[0]):s.pages).map(i=>c.measures[i].id)};}
 u.cutting=what;u.pick=null;if(u.mode!=='select')u.mode='select';u.hud=false;setPlan(p);
 cutBand({space:sheetHost.space,what:()=>u.cutting,set:startCut,done(){u.cutting=null;cutBand(null);render(true)},again(){const q=planNow(),k=u.cutting;q[k]={...q[k],how:'auto',at:[]};u.cutting=null;setPlan(q);startCut(k)}});
}
function endCut(){closeSheetSettings();if(u.cutting){u.cutting=null;cutBand(null)}}
function desk(fresh){
 // The focus view is for correcting. Any command that leads elsewhere ends it.
 if(u.fixing&&u.workspace!=='correct')leaveFix();
 const refocus=keepFocus(page);
 const range=position(c,u.rehearse);
 if(u.rehearse)u.rehearse.label=range?.label||'範囲を再指定';
 u.highlight=new Set(u.workspace!=='practice'||u.stand?[]:u.pick!=null?[u.pick]:
   range?u.rehearse.ids.map((_,i)=>i+range.first-1):[]);
 const plan=planNow();if(u.auto)u.cols=density(innerWidth);
 u.own=u.fixing||u.whole?null:ownCuts(plan);if(u.fixing||plan.rows.how!=='auto')u.rowsNow=null;
 if(u.whole){start=0;u.layout='reflow'}
 const printed=printedBars(c,u.openRests&&u.layout!=='page');
 const scroll=(u.flow==='scroll'||!!u.cutting)&&!u.whole;
 start=scroll?0:printed.heads[start]??0;
 const sheetOfBar=i=>u.own?.pages&&!scroll?Math.max(0,...[...u.own.pages].filter(k=>k<=i)):i;start=sheetOfBar(start);
 u.sheets=null;if(u.cutting){u.printed=printed;const s=sheetStarts(),of=s.pages.map(i=>s.rows.findIndex(r=>r[0]===i));u.sheets=new Map(s.pages.map((i,k)=>{const n=(of[k+1]??s.rows.length)-of[k],over=!!u.fits&&n>u.fits;return [i,{k:k+1,over,name:pageName(k+1,n,over)}]}))}
 const visible=()=>rowsFrom(printed.ids,c.measures,printed.ids.indexOf(start),u.cols,u.whole||scroll||u.own?.pages?Infinity:rowCount(),u.sourceBreaks,u.own&&{...u.own,stop:!scroll});
 const following=rows=>printed.ids[printed.ids.indexOf(rows.at(-1).at(-1))+1]??c.measures.length;
 let shown=visible();
 if(at<start||at>=following(shown)){start=sheetOfBar(printed.heads[at]);shown=visible()}
 count=following(shown)-start;
 u.printed=printed;
 readerPrefs();
 document.body.classList.toggle('tablet',u.tablet);
 document.body.classList.toggle('locked',u.stand);
 try{
 const pos=JSON.stringify({id:c.id,first:c.measures[start].id,measure:c.measures[at].id,note:n().id,view,page:u.layout==='page'?u.page:0,time:Date.now()});
 localStorage.setItem('kanade-position',pos);localStorage.setItem('kanade-position:'+c.id,pos);
 }catch{}
 if(u.concert){
   try{concertSheet(c)}catch{u.concert=false;notice('実音が表示範囲を越えたため記譜音に戻しました')}
 }
 u.canFrame=ready&&!!c.file;u.rangeSize=u.rangeId?selection(selectedVoice(),u.rangeId,focusedEvent()).length:0;
 if(u.picks&&u.picks[1]>=c.measures.length)u.picks=null;
 const state=board(c,{...u,rows:shown.length,scroll},at,j,start,view,ready);
 if(u.layout==='page'&&!state.list.length&&!u.stand){
   const help='<p class="hint">枠の外の書き込みはこのページに残ります。'+btn('scan','枠を検出')+btn('map:'+at,'第 '+(at+1)+' 小節の枠を指定')+(pendingChecks(c).length?btn('checkup','小節ごとに見比べて確認',false,'prime'):'')+'</p>';
   state.html=help+(view==='edit'?'':state.html);
 }
 const open=[...page.querySelectorAll('details')].map(d=>d.open);
 const oldPane=page.querySelector('.folio');
 const align=!fresh&&oldPane&&+oldPane.dataset.zoom!==u.zoom?zoomAnchor(oldPane):null;
 const scrollX=page.querySelector('.folio')?.scrollLeft||0,top=page.querySelector('.folio')?.scrollTop||0;
 const putStrips=keepStrips(page);
 const routeFocus=document.activeElement?.closest('.route-panel');
 const scrollY=page.querySelector('.palette')?.scrollTop||0,fixY=page.querySelector('.fix-body')?.scrollTop||0;
 const practiceY=page.querySelector('.practice-panel')?.scrollTop||0;
 u.event=j;
 const detailY=page.querySelector('.palette .details')?.scrollTop||0;
 const tools=!u.stand&&u.route?routePanel(c,u):!u.stand&&u.workspace==='correct'&&u.palette?sidePanel(c,u,at,palette(c,u,at,j),{why:locked(c,u.picks?.[0]??at),ready:u.canFrame}):'';
 if(oldPane){oldPane.fitObserver?.disconnect();oldPane.room?.close();oldPane.cardObserver?.disconnect();oldPane.observers?.forEach(o=>o.disconnect());paper.unmount(oldPane)}
 const panel=!u.route&&!u.stand&&u.workspace==='practice'?practicePanel(c,practice,u,bpm,logs,at):'';
 // A score without notes has nothing to play. It offers to get them instead.
 const stage=u.workspace!=='correct'&&untouched(c)&&readiness(c),soundless=stage&&['none','make'].includes(stage.state)?stage:null;
 const why=u.workspace==='correct'?locked(c,u.picks?.[0]??at):'';
 page.innerHTML=u.fixing?fixView(c,u,at,j,view,state.html,{ready:u.canFrame,why,start,count}):
   workspace(c,u,at,view,ready,paper.pages(),state.html,tools,soundless?quiet(c,soundless):transport(c,u,start,count,bpm,loop,tick),panel,cardHere()?issueCard(c,at,{fix:u.fix,left:pendingChecks(c).filter(p=>!p.request).length,why,picks:u.picks,anchored:true}):'');
 anchorCard();
 const folio=page.querySelector('.folio');
 wireRoute(page,c,u,offset=>{stop();play(null,offset).catch(fail)});
 if(routeFocus)page.querySelector('.route-panel')?.focus({preventScroll:true});
 folio.dataset.zoom=u.zoom;
 if(playing&&page.querySelector('.play'))page.querySelector('.play').textContent='■ 停止';
 folio.classList.toggle('scroll-flow',scroll);
 // 行間. 自動: it says how many rows a page takes; what is left goes between them.
 // Otherwise it is the distance itself, and a page may become longer than the screen.
 const s=plan.space/100,own=plan.rows.how==='auto',spaced=u.layout!=='page'&&!u.fixing&&!u.whole,sheetEl=folio.querySelector('.sheet'),near=spaced&&(s<1||u.stand)?closest(folio):()=>0;
 folio.classList.toggle('spaced',spaced);if(spaced)nearestRow(folio,()=>['pen','erase','text','stamp'].includes(u.mode)&&!u.cutting&&(!u.stand||u.standInk));
 const heights=()=>[...folio.querySelectorAll('.pair')].map(el=>el.offsetHeight),gapTo=(tall,extra=0)=>Math.round(wantOf(tall+extra,s,{give:near(tall)+extra})-tall);
 /** Outside a page that is fitted to the screen: the rows simply lie that far apart. */
 const loosen=()=>{
   if(!folio.isConnected||!folio.clientHeight)return;const all=heights(),tall=Math.max(1,...all),n=all.length,sum=all.reduce((a,b)=>a+b,0)+8*(n-1),room=folio.clientHeight-sum;
   let extra=0;if(!scroll&&u.stand)extra=room>0?Math.min(tall*.6,room/n):n>1&&-room<=near(tall)*(n-1)?room/(n-1):0;
   sheetEl.style.setProperty('--spread',(s===1?Math.floor(extra):gapTo(tall,extra))+'px');
 };
 if(spaced)loosen();
 // Pages cut by hand may be longer than the screen: those are read by scrolling in them.
 const long=u.layout!=='page'&&(u.own?.pages&&folio.scrollHeight>folio.clientHeight+2||spaced&&s>1&&!own&&!scroll);
 if(spaced&&(scroll||long)){const seen=new ResizeObserver(loosen);seen.observe(folio);folio.fitObserver=seen}
 if(!scroll&&!long&&(u.fit||u.stand)&&!(u.stand&&u.layout==='page')){
   folio.classList.add('fit-page');
   const sheet=folio.querySelector('.sheet');
   const fitSheet=()=>{
     if(!folio.isConnected||!folio.clientHeight)return;
     const width=folio.clientWidth-4-(u.stand?besideOf(page.querySelector('.stand-ink')):0),height=folio.clientHeight-4;
     sheet.style.setProperty('--spread','0px');
     sheet.style.width=Math.max(width,...Array.from(sheet.querySelectorAll('.line'),el=>parseFloat(el.style.minWidth)*1.08))+'px';
     const pairs=[...sheet.querySelectorAll('.pair')],high=Math.max(1,...pairs.map(el=>el.offsetHeight));
     // Too high by a little: the rows move together before everything gets smaller.
     let shut=0;if(spaced&&(s<1||u.stand)&&pairs.length>1){shut=Math.max(0,Math.min(near(high),Math.ceil((sheet.scrollHeight*Math.min(1,width/sheet.scrollWidth)-height)/(pairs.length-1))));if(shut)sheet.style.setProperty('--spread',-shut+'px')}
     const scale=Math.min(1,width/sheet.scrollWidth,height/sheet.scrollHeight);
     sheet.style.transform='scale('+scale+')';
     // The rows share what is left of the screen. A last page with fewer rows keeps their distance, and begins at the top.
     const most=u.stand&&plan.rows.how==='auto'?Math.max(pairs.length,rowCount()):pairs.length;
     if(pairs.length){
       const left=height/scale-sheet.scrollHeight-(most-pairs.length)*high;let gap=u.stand?Math.max(0,Math.min(high*Math.max(.6,s-.4),Math.floor(left/most))):0;
       // Fixed rows, or a window: the distance that was asked for, as far as there is room.
       if(shut)gap=-shut;if(spaced&&s!==1&&!(own&&u.stand))gap=Math.min(gapTo(high,gap),Math.max(gap,Math.floor(left/Math.max(1,pairs.length))));
       // The last page keeps the distance of the full ones, which may be closer than the usual.
       if(own&&s<1&&!shut&&most>pairs.length)gap=Math.min(gap,Math.floor((height/scale-most*high)/most));
       sheet.style.setProperty('--spread',Math.max(gap,-near(high))+'px');
     }
     sheet.style.left=(width+4-sheet.scrollWidth*scale)/2+'px';
     sheet.style.top=(most>pairs.length?2:Math.max(0,(folio.clientHeight-sheet.scrollHeight*scale)/2))+'px';
   };
   fitSheet();
   const observer=new ResizeObserver(fitSheet);
   observer.observe(folio);observer.observe(sheet);
   folio.fitObserver=observer;
 }
 // What another distance would show, for the buttons of 紙面.
 {const tall=Math.max(1,...heights());u.fits=Math.max(1,Math.floor((folio.clientHeight+8+near(tall))/(tall+8-near(tall))));let most=null;u.spaceLook=v=>v>=100?''+v:''+Math.round(Math.max(tall*v/100,tall-(most??=closest(folio)(tall))))}
 // 自動: as many rows as this screen holds, measured on the rows that were just drawn.
 if(plan.rows.how==='auto'&&!scroll&&!u.fixing&&!u.whole&&u.layout!=='page'){
   const el=folio.querySelector('.sheet'),spread=el.style.getPropertyValue('--spread');el.style.setProperty('--spread','0px');
   const all=[...folio.querySelectorAll('.pair')].map(el=>el.offsetHeight),tall=Math.max(...all),rest=folio.querySelector('.sheet').scrollHeight-all.reduce((a,b)=>a+b,0),fit=k=>{const want=wantOf(tall,k,{give:closest(folio)(tall)});return Math.max(1,Math.min(12,Math.floor((folio.clientHeight-Math.max(0,all.length>1?rest-8*(all.length-1):0)+10+Math.max(0,tall-want))/(want+8))))},n=fit(s);u.spaceLook=v=>'n'+fit(v/100);
   el.style.setProperty('--spread',spread||'0px');const was=rowCount();if(tall>0&&!u.refit)u.rowsNow=n;
   if(tall>0&&n!==was&&!u.refit){u.refit=true;try{return render(fresh)}finally{u.refit=false}}
 }
 if(!u.stand&&u.workspace==='correct')bindDrafts({root:page,c,u,index:at,db,notice}).catch(fail);
 if(!fresh){
   folio.scrollLeft=scrollX;folio.scrollTop=top;
   align?.(folio);
   if(panel)page.querySelector('.practice-panel').scrollTop=practiceY;
 }
 swipe(folio,{active:()=>!scroll&&!u.cutting&&!typing()&&!dlg.open&&(u.mode!=='pen'||u.stylus)&&!folio.classList.contains('inking'),turn:dir=>act('flip:'+dir).catch(fail)});
 // As on the screen of a composed piece: the edges turn, the middle shows the controls.
 // While a pen writes, the finger still does this.
 if(u.stand){folio.room=clearOf(folio,{bottom:[page.querySelector('.standbar')].filter(Boolean),on:()=>u.stand&&u.hud});folio.room.now()}
 if(u.stand)folio.onclick=e=>{
   if(u.cutting||typing()||u.standInk&&u.mode!=='select'&&!(['pen','erase'].includes(u.mode)&&(u.stylus||fingerMoves())&&lastPointer()==='touch'))return;
   const x=e.clientX/innerWidth;if(x<.26||x>.74)act(x<.5?'prev':'next').catch(fail);else{u.hud=!u.hud;page.querySelector('.studio').classList.toggle('hud',u.hud)}
 };
 page.querySelectorAll('details').forEach((d,i)=>{if(open[i]!=null)d.open=open[i]});
 if(tools&&!u.route&&page.querySelector('.palette'))page.querySelector('.palette').scrollTop=scrollY;
 const fixBody=page.querySelector('.fix-body');if(fixBody&&fixTab===u.fix)fixBody.scrollTop=fixY;fixTab=u.fix;
 const details=page.querySelector('.palette .details');
 putStrips();
 if(details&&!u.freshFamily)details.scrollTop=detailY;
 u.freshFamily=false;
 if(u.workspace==='correct'&&!u.stand)for(const el of page.querySelectorAll('rect.hit[data-do="select:'+at+':'+j+'"]'))el.dataset.chosen='';
 if(scroll)followScroll(folio,fresh);
 if(playing&&currentVisit){
   const badge=page.querySelector('.route-now');
   if(badge)badge.textContent=currentVisit.label;
   page.querySelector('.route-panel')?.track?.(currentVisit.offset,currentVisit.label);
 }
 for(const [k,v] of Object.entries({undo:!undo.length,redo:!redo.length,...(scroll?{}:{prev:u.layout==='page'?u.page<=1:start===0,next:u.whole||(u.layout==='page'?u.page+spread(u)>paper.pages():pageStart(1)==null)}),'turn:-1':u.page<=1,'turn:1':u.page>=paper.pages()})){
   const el=page.querySelector('[data-do="'+k+'"]');if(el)el.disabled=v;
 }
 refocus();
 const observers=[];
 const showPage=canvas=>{
   const num=+canvas.dataset.pageNumber;
   paper.full(canvas,num).then(display=>{
     if(!folio.isConnected||!display?.isConnected)return;
     const overlay=display.parentElement.querySelector('.page-ink');
     try{wirePage(overlay,c,num,u,bpm,marks=>edit(()=>c.notes.push(...marks)),placeNote)}
     catch(e){
       const warning=document.createElement('span');
       warning.className='ink-error';warning.setAttribute('role','alert');
       warning.textContent=num+' ページの書き込みを表示できません。'+e.message;
       overlay.replaceWith(warning);
     }
     // The default canvas placeholder is short until PDF.js has rendered.
     if(align)align(folio);
     else if(!fresh&&top>folio.scrollTop)folio.scrollTop=top;
   }).catch(()=>{if(folio.isConnected)notice('ページを表示できません')});
 };
 const originalPages=[...page.querySelectorAll('.original-page')];
 if(!scroll)for(const canvas of page.querySelectorAll('.original'))showPage(canvas);
 else observers.push(nearby(folio,originalPages,el=>showPage(el.querySelector('.original')),el=>{
   const old=el.querySelector('.original'),blank=document.createElement('canvas');
   blank.className='original';blank.dataset.pageNumber=old.dataset.pageNumber;
   blank.style.aspectRatio=String(paper.pageRatio(+old.dataset.pageNumber)||old.width/old.height);
   old.replaceWith(blank);
 }));
 const missingRatios=new Set();
 const boxOf=el=>{const cut=state.cuts[el.dataset.cut];return cut.region||paper.sampleBox(cut.index)};
 if(scroll)observers.push(nearby(folio,page.querySelectorAll('[data-cut]'),el=>{
   const box=boxOf(el);
   paper.crop(el,box).then(()=>{
     if(c?.file&&!box.pageRatio&&!u.ratioSeen?.has(box.page)&&folio.isConnected){(u.ratioSeen??=new Set()).add(box.page);desk(false)}
   }).catch(()=>{});
 },el=>{el.width=el.height=1}));
 folio.observers=observers;
 const crops=scroll?[]:Array.from(page.querySelectorAll('[data-cut]'),el=>{
   const box=boxOf(el);
   if(c.file&&!paper.pageRatio(box.page))missingRatios.add(box.page);
   return paper.crop(el,box).catch(()=>el.replaceWith('読み込み失敗'));
 });
 if(missingRatios.size)Promise.all(crops).then(()=>{
   if(folio.isConnected&&[...missingRatios].some(paper.pageRatio))desk(false);
 });
 page.querySelectorAll('.system').forEach((svg,k)=>{
 const {g,layer}=state.list[k];
 // Include cropped source layers, even when there is no rendered note head.
 for(const p of g.notes){
   const marker=document.createElementNS('http://www.w3.org/2000/svg','rect');
   marker.dataset.play=p.i+'-'+p.j;
   for(const [key,value] of Object.entries({x:p.x-10,y:Math.min(g.line-49,p.y-10),width:20,height:Math.max(60,p.y-g.line+60,g.line-p.y+20),rx:6}))
     marker.setAttribute(key,value);
   svg.append(marker);
 }
 wire(svg,g,layer,c,u,m=>edit(()=>c.notes.push(...annotation(c,{...m,bpm,group:u.group,tool:m.tool??u.tool}))),placeNote,(p,l)=>{
 if(l==='edit'&&u.mode==='input'){if(u.concert)return notice('記譜音に戻して入力してください');at=p.at;j=p.j;enterPitch(p.p,false)}
 else act('select:'+p.at+':'+Math.min(p.j,c.bars[p.at].length-1)).catch(fail)
 })
 });
}
let fixTab;
// The question stands beside its measure where there is room for both.
const roomy=()=>innerWidth>1080&&innerHeight>600;
const cardHere=()=>u.card!==false&&u.workspace==='correct'&&!u.stand&&!u.fixing&&!u.route&&roomy()&&(issues(c).has(at)||!!u.fix);
function anchorCard(){
 const card=page.querySelector('.issue-card.anchored'),pane=card?.parentElement,folio=pane?.querySelector('.folio');
 if(!card)return;
 const place=()=>{
   if(!card.isConnected)return;
   const marks=[...folio.querySelectorAll('.ask-box[data-issue="'+at+'"],.system .hit[data-chosen],.system .hit[data-do="select:'+at+':0"]')];
   placeCard(card,marks.find(el=>el.matches('.ask-box'))??marks[0]);
 };
 bindCard(card,place);
 place();folio.addEventListener('scroll',place,{passive:true});
 // Pictures of the source change the height of the systems after they load. The
 // window and the card itself change their size as well.
 const seen=new ResizeObserver(place);for(const el of [folio.querySelector('.sheet'),pane,card])seen.observe(el);folio.cardObserver=seen;
}
// Correcting only. Everything it changes about the display is put back.
const kept=['cols','rows','layout','flow','fit','whole','unit','zoom','auto','strip','palette','openRests','margin'];
function enterFix(){
 if(u.fixing)return;
 u.before={...Object.fromEntries(kept.map(k=>[k,u[k]])),view};
 let cols=innerWidth<=640?2:innerWidth<=1080||innerHeight>innerWidth?3:4;
 try{cols=Math.min(8,Math.max(1,+localStorage.getItem('kanade-fix-cols')||cols))}catch{}
 Object.assign(u,{fixing:true,workspace:'correct',cols,rows:innerWidth>innerHeight&&innerHeight>=800?2:1,layout:'reflow',flow:'page',fit:false,whole:false,unit:'row',zoom:1,auto:false,strip:true,mode:'select',route:false,insert:false,fix:null,picks:null,margin:0});
 view=ready?'both':'edit';start=at;
}
function leaveFix(){
 if(!u.fixing)return;
 const {view:old,...rest}=u.before;
 Object.assign(u,rest,{fixing:false,fix:null,picks:null,before:null});view=old;
}
// Keep the current measure or page in view on the continuous score.
let shownAt=null,shownPage=null;
function followScroll(folio,fresh){
 const target=u.layout==='page'?folio.querySelector('.original-page:has([data-page-number="'+u.page+'"])'):
   folio.querySelector('[data-play^="'+u.printed.heads[at]+'-"]')?.closest('.pair');
 const moved=u.layout==='page'?shownPage!==u.page:shownAt!==at;
 if(target&&(fresh||moved)){
   if(fresh||u.layout==='page')folio.scrollTop+=target.getBoundingClientRect().top-folio.getBoundingClientRect().top-8;
   else target.scrollIntoView({block:'nearest'});
 }
 shownAt=at;shownPage=u.page;
 if(u.layout!=='page')return;
 let wait=false;
 folio.addEventListener('scroll',()=>{
   if(wait)return;wait=true;
   requestAnimationFrame(()=>{
     wait=false;if(!folio.isConnected)return;
     const area=folio.getBoundingClientRect(),line=area.top+area.height*.4;
     const now=[...folio.querySelectorAll('.original-page')].find(el=>el.getBoundingClientRect().bottom>line);
     const num=+now?.querySelector('canvas')?.dataset.pageNumber;
     if(!num||num===u.page)return;
     u.page=shownPage=num;
     for(const el of page.querySelectorAll('.page-now'))el.textContent=num;
   });
 },{passive:true});
}
// The first measure one step away. Rows can be shortened by a break, so count
// real rows instead of assuming a fixed number of measures per page.
function pageStart(dir,unit=u.unit){
 const {ids,heads}=u.printed,k=ids.indexOf(heads[start]);
 if(unit==='bar')return ids[k+dir]??null;
 if(dir>0){
   const paged=u.own?.pages&&unit==='page',rows=rowsFrom(ids,c.measures,k,u.cols,paged?Infinity:unit==='row'?1:rowCount(),u.sourceBreaks,u.own&&{...u.own,stop:paged});
   return ids[ids.indexOf(rows.at(-1).at(-1))+1]??null;
 }
 if(!k)return null;
 if(u.own?.pages&&unit==='page')return Math.max(0,...[...u.own.pages].filter(i=>i<ids[k]));
 const rows=rowsFrom(ids,c.measures,0,u.cols,Infinity,u.sourceBreaks,u.own),row=rows.findIndex(r=>r.includes(ids[k]));
 return rows[Math.max(0,row-(unit==='row'?(rows[row][0]===ids[k]?1:0):rowCount()))][0];
}
function placeNote(p,layer,index){
 const old=c.notes[index];
 if(old&&u.mode==='erase')return edit(()=>c.notes.splice(index,1));
 if(old?.points||(!old&&!p))return;
 const target=old??p.newMark;
 const insert=text=>edit(()=>{
   if(old)old.text=text;
   else if(p.newMark)c.notes.push({...p.newMark,text});
   else c.notes.push(...annotation(c,{...p,text,layer,color:u.color,bpm,group:u.group}));
 });
 if(u.mode==='stamp'&&!old)return insert(u.stamp);
 const label=target?.page?target.page+' ページ':'第'+((target?resolveMark(c,target).at:p.at)+1)+'小節';
 // The box is open already: this press says where the words belong instead.
 const box=typing();
 if(box?.score&&!old){box.target=insert;box.label(label+'に書く');ghost(box.value);return}
 const done=()=>document.querySelector('.tb-ghost')?.remove();
 const made=openText(document.body,{id:'memo',label:label+(old?'の言葉を直す':'に書く'),value:old?.text??'',max:500,old:!!old,mark:'data-do="memo"',hint:old?'':'紙面を押すと、置く場所を変えられます。',on:{
   input:ghost,put(text){done();made.target(text)},drop:done,remove(){done();edit(()=>c.notes.splice(index,1))}}});
 made.score=true;made.target=insert;if(!old)ghost('');
}
/** Shows the words where they will stand while they are typed. */
function ghost(text){
 let el=document.querySelector('.tb-ghost');if(!el){el=document.createElement('div');el.className='tb-ghost';el.setAttribute('aria-hidden','true');document.body.append(el)}
 const {x,y}=lastSpot();if(typing()?.moved!==x+','+y){el.style.left=Math.min(x,innerWidth-90)+'px';el.style.top=y+'px'}el.style.color=['#be3f37','#185ca1','#17694e','#303238'][u.color??0];el.textContent=text||'ここに書く';el.classList.toggle('empty',!text);
}
function goto(i,k){if(u.layout==='page')u.page=c.measures[i].regions[0]?.page||u.page;at=i;j=k;if(at<start||at>=start+count)start=at}
// The position behind a measure, or behind the long rest that contains it.
function afterRest(i){const head=restStart(c,i);return head<0?i+1:head+c.measures[head].restSpan}
function stepBy(dir){
 const pos=neighbor(c.bars,at,j,dir);if(pos)goto(...pos)
}
// The rest of a whole 5/4 bar has a length that no note has. This in every voice.
function prepareRest(){
 const row=selectedVoice()[at],e=focusedEvent();
 if(!e?.r||e.slot||Object.hasOwn(types,e.d))return;
 resize(row,row.indexOf(e),2,c.meters[at]);
 if(u.lane>1)for(const t of row)t.id??='n-'+crypto.randomUUID();
}
function enterPitch(p,forward){
 if(u.lane>1){
   const note=focusedEvent();if(!note)return notice('先に声部の「＋ 音符」を使ってください');
   return edit(()=>{note.p=p;note.r=false;if(forward&&c.measures[at].layers[u.lane][u.laneIndex+1])u.laneIndex++});
 }
 edit(()=>{
 prepareRest();
 if(u.insert&&u.mode==='input'){
   if(!j&&outgoingTie(c.bars[at-1]?.at(-1)))throw Error('小節をまたぐタイの途中には挿入できません');
   insertBefore(c.bars[at],j,[tone(p,u.duration)],c.meters[at]);if(forward)stepBy(1);return
 }
 if(u.mode==='input'&&u.duration!==n().d&&!n().tri)resize(c.bars[at],j,u.duration,c.meters[at]);
 n().r=false;n().p=p;if(forward)stepBy(1)
 })
}
import {playingDialog,techniqueKeys,portamento} from './techniques.mjs';
import {audition} from './harmony.mjs';
import {inlineDialog,inlineClicks,freeTime,inlineFifths} from './inline.mjs';
import {parseGraceText,graceText,putGraces} from './graces.mjs';
import {removeSlur,hasSlur} from './connections.mjs';
function slur(){
 if(u.from){u.from=null;render();return}
 const all=c.bars.flat();
 if(n().slur){
 const pair=spans(c.bars).find(([a,b,k,start,,end])=>k==='slur'&&start==null&&end==null&&(all[a]===n()||all[b]===n()));
 if(pair)return edit(()=>removeSlur(all[pair[0]],all[pair[1]],pair[4]??1))
 }
 if(n().r)throw Error('音符を選択してください');
 u.mode='select';u.from=[at,j];notice('スラーの終点を選んでください');render()
}
const slim=matchMedia('(max-width:740px),(max-height:510px)');slim.addEventListener('change',()=>{if(tab==='shelf'&&shelfKind==='score')render()});
// The player keeps its own list and place. Its files are brought in once the shelf is there,
// so that the first press can already sound.
let player=null,onShelf={rows:[],ids:[],label:'すべての曲'},bringing;
const thePlayer=()=>bringing??=import('./player-view.mjs').then(m=>{m.init({db,notice,rows:async()=>(await gather(db)).rows,shown:()=>tab,open:()=>{stop();if(dlg.open)dlg.close();tab='player';render()},
 visit:(piece,go)=>openPiece(piece,{...go,home:'player'})});m.setShelfRows(onShelf.rows);m.showing(onShelf);return player=m},e=>{bringing=null;throw e});
function playerTab(){
 if(player&&page.querySelector(':scope>.kp')){for(const n of [...page.childNodes])if(!n.matches?.('.kp'))n.remove();return}
 page.innerHTML='<p role="status">開いています…</p>';thePlayer().then(m=>{if(tab==='player'){const nav=page.querySelector('.shelf-nav');m.page(page);if(nav)page.append(nav)}}).catch(fail);
}
async function openPiece(id,go){
 if(dlg.open)dlg.close();stop();player?.pause();const back=()=>{tab=go?.home??'shelf';shelfKind='compose';render()};if(desktop())return compose(id,go,back);
 const {openListen}=await import('./listen.mjs');return openListen(db,back,id,go);
}
let shelfKind=sessionStorage.getItem('kanade-kind')==='score'?'score':'compose',findPiece='',freshPieces;
function shelf(){
 if(shelfKind==='compose'){freshPieces=composeShelf({page,db,shown:()=>tab==='shelf'&&shelfKind==='compose',find:findPiece,onfind:v=>findPiece=v,onlist:l=>{onShelf=l;player?.setShelfRows(l.rows);player?.showing(l)}});return}
 const all=items.map(x=>({id:x.id,state:linkOf(status(x)),x})),rows=all.filter(sifted).map(r=>r.x).filter(x=>filters.every((f,i)=>!f||x[keys[i]]===f));
 // Only the songs move. On a phone the tools that are seldom needed come after them.
 const rare=head('音楽棚',rows.length+' 件の楽譜',btn('recent','最近開いた')+btn('marks','書き込み一覧')+btn('trash','ごみ箱 '+library.trash.size)+btn('syncList','同期の一覧')+btn('jobs','結への依頼')+btn('cloud','クラウドから取得')+(signedIn()?btn('checkRemoved','削除を確認'):'')+btn('receive','持ち出しを読込')+btn('import','＋ 取り込む')+btn('new','＋ 新しい楽譜',false,'prime'))+
  '<div class="row shelf-selects">'+keys.map((k,i)=>choose('filter'+i,[['',labels[i]+' すべて'],...[...new Set(items.map(x=>x[k]))].map(x=>[x,x])],filters[i],labels[i])).join('')+btn('clear','解除',false,'quiet')+'</div>',narrow=slim.matches;
 page.innerHTML='<div class="shelf-head">'+(narrow?'':rare)+
 '<div class="row shelf-tools"><input type="search" placeholder="曲名・パート・演奏会・タグで探す" id="filterText" aria-label="棚を探す" value="'+esc(filterText)+'">'+pickButton()+(narrow?btn('import','＋ 取り込む',false,'phone-only prime'):'')+'</div><div class="row shelf-look">'+viewBar()+'</div><div class="sift"></div></div><div class="collection scores as-'+look.view+'">'+
 rows.map(x=>'<article class="album panel" data-song="'+esc(x.id)+'"><div class="cover"><span>'+esc(x.concert)+'</span><b>'+esc(x.title)+'</b></div>'+
   '<button type="button" class="thumb" data-do="peek:'+x.id+'" aria-label="'+esc(x.title)+'をプレビュー"></button>'+
   '<div class="hint">'+esc(x.part)+'　·　'+esc(x.genre)+'　·　'+x.bars.length+' 小節'+(credit(x)?'<br>'+esc(credit(x)):'')+'</div>'+
   tagLine(x.id)+'<div>'+readyTag(readiness(x))+'</div><div class="row between"><span class="link '+linkOf(status(x))+'">'+esc(status(x))+'</span></div>'+
   '<div class="row">'+btn('open:'+x.id,'譜面を開く',false,'prime')+btn('metadata:'+x.id,'楽曲情報')+btn('request:'+x.id,esc(jobLabel(x)))+btn('organize:'+x.id,'整理・削除')+'</div></article>').join('')+'</div>'+(!rows.length?'<p>一致する楽譜はありません。</p>':'')+(narrow?'<div class="shelf-foot">'+rare+'</div>':'');
 page.querySelector('.shelf-look').onclick=e=>{const el=e.target.closest('[data-shelf]');if(el){setLook(el.dataset.shelf);render()}};
 drawBar(page.querySelector('.sift'),all);afterDraw(page.querySelector('.collection'));
 fillThumbs(rows);
 filterShelf();
}
// Draw the first page of each score when its card comes into view.
let thumbObserver;
function fillThumbs(rows){
 thumbObserver?.disconnect();
 thumbObserver=new IntersectionObserver(list=>{
   for(const {target,isIntersecting} of list){
     if(!isIntersecting)continue;
     thumbObserver.unobserve(target);
     const x=rows.find(r=>r.id===target.closest('.album').dataset.song);
     if(!x)continue;
     if(!x.file||!untouched(x)){target.innerHTML=thumbnail(x);continue}
     io((s,f)=>f.get(x.id)).then(file=>file?scanThumbnail(x,file):null).then(url=>{
       if(!target.isConnected)return;
       if(!url){target.innerHTML=thumbnail(x);return}
       const image=new Image();image.alt='';image.src=url;target.replaceChildren(image);
     }).catch(()=>{if(target.isConnected)target.innerHTML=thumbnail(x)});
   }
 },{rootMargin:'200px'});
 for(const el of page.querySelectorAll('.album .thumb'))thumbObserver.observe(el);
}
async function peek(x){
 const file=x.file&&db?await io((s,f)=>f.get(x.id)).catch(()=>null):null;
 const facts=infoFields.filter(([k])=>x.info?.[k]).map(([k,label])=>'<div><dt>'+label+'</dt><dd>'+esc(x.info[k])+'</dd></div>').join('');
 return previewDialog({title:x.title,part:[x.part,x.concert,x.bars.length+' 小節'].filter(Boolean).join('　·　'),score:x,file,dialog,dlg,
   facts:facts?'<dl class="song-facts">'+facts+'</dl>':'',
   actions:btn('open:'+x.id,'譜面を開く',false,'prime')+btn('metadata:'+x.id,'楽曲情報')+btn('sync:'+x.id,'保存と同期')});
}
function filterShelf(){
 const term=filterText.trim().toLowerCase();
 for(const el of page.querySelectorAll('.album'))el.hidden=!(el.textContent+' '+(el.querySelector('.tagline')?.dataset.words??'')).toLowerCase().includes(term);
}
let onlySong=false,freshSync;
function syncTab(){
 freshSync=syncPage({page,db,kind:shelfKind,shown:()=>tab==='sync',notice,
   scores:()=>items.map(x=>({id:x.id,title:x.title,part:x.part,stages:scoreStages({...originals.stages(x),deviceIsPC:desktop()&&!travelling(),away:travelling()})}))});
}
function book(){
 const scoped=onlySong&&c;
 page.innerHTML=head('書き込み一覧',scoped?c.title:'小節と原譜ページのメモ',(c?btn('back','‹ '+esc(c.title)+'に戻る'):'')+(scoped?btn('marks','全曲の書き込み'):''))+'<div class="list">'+((scoped?[c]:items).flatMap(x=>x.notes.map((m,i)=>'<article class="panel"><small>'+esc(x.concert)+'　·　'+esc(x.part)+'</small><h3>'+esc(x.title)+'　'+(m.page?m.page+' ページ':'第 '+(resolveMark(x,m).at+1)+' 小節')+' ・ '+inkGroups[m.group??'self']+'</h3><p style="white-space:pre-wrap">'+esc(m.points?'手書きメモ':m.text)+'</p><div class="row">'+btn('recall:'+x.id+':'+i,m.page?'このページを開く':'この小節を開く')+(m.needsTarget?btn('retarget:'+x.id+':'+i,'音を再指定'):'')+btn('del:'+x.id+':'+i,'削除',false,'quiet')+'</div></article>')).join('')||'<div class="panel">練習室で小節を選び、メモを残すとここから開けます。</div>')+'</div>';
}
function storage(){
 page.innerHTML=head('端末の保存',db?'このブラウザ内に保存':'一時モード')+'<div class="list"><div class="row">'+btn('pref:1','‹ 設定に戻る')+'</div><div class="panel"><h2>原譜は1曲に1ファイル</h2><p>ページ番号と範囲を保存し、開くたびに切り出します。原譜を外しても編集譜とメモは残ります。</p><p class="hint">端末のファイル選択画面から読み込みます。原本と編集の同期は「設定」→「保存と同期」で個別に実行します。ブラウザのデータを消すと記録が失われるため、編集譜は書き出して保管してください。</p></div>'+
 items.map(x=>'<div class="panel row between"><div><strong>'+esc(x.title)+'</strong><div class="hint">'+(x.file?esc(x.file.name)+'　'+(x.file.size/1048576).toFixed(2)+' MiB　·　'+x.measures.reduce((n,m)=>n+m.regions.length,0)+' 枠':'原譜なし')+'</div></div><div class="row">'+(x.file?btn('detach:'+x.id,'原譜を外す'):'')+btn('delete:'+x.id,'端末から削除',false,'danger')+'</div></div>').join('')+'</div>';
}
function render(fresh=false){
 const refocus=keepFocus($('top'),page);
 document.body.classList.toggle('editing',tab==='desk'&&!!c);
 document.body.classList.toggle('fixing',tab==='desk'&&!!c&&!!u.fixing);
 if(!c&&tab==='desk')tab='shelf';
 if(tab!=='desk'||opening)paper.unmount(page);
 if(opening&&tab==='desk'){
   $('top').innerHTML=btn('recent','奏',false,'seal')+btn('library','音楽棚');
   page.innerHTML='<p role="status">譜面を開いています…</p>';
   return;
 }
 $('top').innerHTML=top(c,u,at,tab,c?status(c):'',shelfKind);
 if(tab!=='desk')$('top').querySelector('.push')?.insertAdjacentHTML('afterend',hostChip());
 try{sessionStorage.setItem('kanade-here',tab);sessionStorage.setItem('kanade-kind',shelfKind)}catch{}
 document.body.classList.toggle('on-shelf',tab!=='desk');
 const marker=$('top').querySelector('.state');
 if(marker&&c)marker.dataset.song=c.id;
 ({desk,shelf,book,storage,sync:syncTab,player:playerTab})[tab](fresh);
 if(tab==='desk')player?.pause();else if(tab==='shelf'&&!player)setTimeout(()=>thePlayer().catch(()=>{}),600);player?.refreshMini();
 if(tab!=='desk'){page.insertAdjacentHTML('beforeend',shelfNav(tab));page.style.setProperty('--shelf-top',$('top').offsetHeight+'px')}
 // What is brought into view must not end up under the part that stays.
 document.documentElement.style.scrollPaddingTop=tab==='shelf'?$('top').offsetHeight+(page.querySelector('.shelf-head')?.offsetHeight??0)+8+'px':'';
 if(tab==='desk'&&u.rangeId){
   const selected=new Set(selection(selectedVoice(),u.rangeId,focusedEvent()));
   if(u.lane>1)for(const el of page.querySelectorAll('.lane-notes [data-do^="laneSelect:"]')){
     if(selected.has(c.measures[at].layers?.[u.lane]?.[+el.dataset.do.split(':')[1]]))el.classList.add('on');
   }
   for(const el of page.querySelectorAll('rect.hit[data-do^="select:"]')){
     const [,a,b]=el.dataset.do.split(':');
     if(selected.has(c.bars[a]?.[b]))el.setAttribute('fill','rgba(24,135,140,.18)');
   }
   const caption=page.querySelector('[data-do="rangeSelect"]');
   if(caption)caption.textContent='解除（'+selected.size+'個）';
 }
 refocus();
}
// Windows opened from a window remember their way back. Tabs of the settings
// replace each other, so switching between them adds no step.
function follow(b){
 const op=b.dataset.do,from=dlg.now;
 if(!dlg.contains(b)||!from?.op||op==='jobs'){pending={op,trail:[]};return}
 const sibling=op===from.op||op.startsWith('request:')&&/^(request:|yui$|draftBatch$)/.test(from.op)||swaps(from.op,op);
 pending={op,trail:sibling?from.trail:[...from.trail,{op:from.op,top:scroller()?.scrollTop??0}]};
}
const scroller=()=>[dlg,...dlg.querySelectorAll('.sync-scroll,.pref-columns>div')].find(el=>el.scrollHeight>el.clientHeight+1);
function dialog(title,body){
 dlg.className="";dlg.now=pending;
 dlg.innerHTML='<div class="row between dialog-head">'+(pending.trail.length?btn('goBack','‹ 戻る',false,'go-back'):'')+'<h2>'+esc(title)+'</h2>'+btn('close','閉じる')+'</div>'+body;
 dlg.classList.toggle('menu',!!menuOf(pending.op)?.near);
 dlg.showModal();placeMenu(dlg,pending.op);
}
closeOutside(dlg);
// Draw the open window again after a setting in it has changed.
async function reopen(){
 const now=dlg.now,put=holdPlace(dlg);
 if(!dlg.open||!now?.op)return;
 pending=now;await act(now.op);
 if(dlg.open)put();
}
async function stayIn(b,op){
 const now=dlg.now,swap=swaps(now.op,op),put=holdPlace(dlg);
 try{
   if(swap)follow(b);else pending=now;
   await act(op);
   // Another item of the settings starts at its top, with the focus on its name.
   if(swap){const next=dlg.querySelector('[data-do="'+op+'"]');if(dlg.open)next?.focus({preventScroll:true})}
   else if(dlg.open&&dlg.now===now){await reopen();put()}
 }catch(e){dlg.close();fail(e)}
}
// Reopen the parent window. False when this window was opened from the score.
function back(){
 const trail=(dlg.now??pending).trail,last=trail.at(-1);
 if(!last)return false;
 pending={op:last.op,trail:trail.slice(0,-1)};
 act(last.op).then(()=>requestAnimationFrame(()=>{const el=scroller();if(el)el.scrollTop=last.top})).catch(fail);
 return true;
}
const fileOf=x=>io((s,f)=>f.get(x.id));
const aiPanel=()=>aiDialog({c,ready,dialog,dlg,notice,fileOf,items:()=>items,current:()=>c,isReady:()=>ready,
 show:i=>{goto(i,0);render(true)},
 edit:(change,i)=>{edit(()=>{change();u.rangeId=null;goto(Math.min(i,c.measures.length-1),0)},true,true,true);if(editFault)throw editFault},
 settle:change=>{edit(change,false);return !editFault},
 undoLast:()=>{const mine=undo.at(-1),song=c;return ()=>{if(c!==song||undo.at(-1)!==mine)return false;swap(undo,redo);return true}}});
function appSettings(section=0){
 dlg.section=section;
 const put=keepStrips(dlg);
 dialog('設定',preferences(u));
 dlg.className='preferences';
 const panes=dlg.querySelectorAll('[data-pref]');
 for(const pane of panes)pane.hidden=+pane.dataset.pref!==section;
 for(const b of dlg.querySelectorAll('[data-do^="pref:"]'))b.classList.toggle('on',b.dataset.do==='pref:'+section);
 if(section===2)updateControls(panes[2],originals.beforeUpgrade);
 put();
 dlg.scrollTop=0;
}
function settings(fresh,target=c){
 const x=fresh?{title:'',concert:'未分類',part:'バイオリン',genre:'未分類'}:target;
 dialog(fresh?'新しい楽譜':'楽曲情報','<form id="meta"><div class="fields">'+['title',...keys].map((k,i)=>'<label class="field">'+['曲名',...labels][i]+'<input name="'+k+'" maxlength="80" value="'+esc(x[k])+'"></label>').join('')+
 infoFields.map(([k,label])=>'<label class="field'+(k==='memo'?' wide':'')+'">'+label+(k==='memo'?'<textarea name="info-memo" rows="3" maxlength="500">'+esc(x.info?.memo??'')+'</textarea>':'<input name="info-'+k+'" maxlength="120" value="'+esc(x.info?.[k]??'')+'">')+'</label>').join('')+
 (fresh?'<label class="field">音部記号<select name="clef"><option>ト音</option><option>ヘ音</option></select></label><label class="field">空の小節数<input type="number" name="len" min="1" max="512" value="8" required></label>':'')+'</div>'+
 (fresh?'<label class="field">MusicXML を取り込む（任意）<input type="file" name="xml" accept=".musicxml,.xml,.mxl"></label><select id="xmlLane" aria-label="編集する声部" hidden></select><p class="hint">XML、MXL（展開前・後とも 4 MiB）・512 小節まで。声部1の選択時は同じ五線の対応する声部2〜4も読み込みます。未対応の記号・組版は原文に残します。範囲外は原文のみ端末に退避できます（64 MiB まで）。</p><p id="xmlRange"></p><button type="button" id="archiveXml">原文だけ退避</button><div id="xmlArchive" hidden></div>':'')+
 '<p id="warn" class="danger" role="alert"></p><button class="prime">保存</button></form>');
 if(fresh)prepareImport($('meta'),io);
 $('meta').onsubmit=async e=>{
 e.preventDefault();const data=new FormData(e.target),field=k=>String(data.get(k)||'').trim();
 try{
 const info=Object.fromEntries(['title',...keys].map(k=>[k,field(k)||'未分類'])),extra=cleanInfo(Object.fromEntries(infoFields.map(([k])=>[k,field('info-'+k)])));
 if(fresh){
 let bass=field('clef')==='ヘ音',bars=study(bass,true,+field('len'));
 const file=data.get('xml');
 let edition;
 if(file?.size){
 if(file.size>4194304)throw Error('XML は4 MiB以内です');
 const lane=$('xmlLane').value||undefined;
 edition=projectVoices(indexMusic(await musicText(file)),lane);
 const r=edition.music;bars=r.bars;bass=r.bass;info.meters=r.meters;info.clefs=r.clefs;info.measureIds=r.measureIds;info.numbers=r.numbers;info.attributes=r.attributes;
 if(!field('title'))info.title=r.title||file.name;
 if(r.part&&info.part==='バイオリン')info.part=r.part;
 }else if(!field('title'))throw Error('曲名を入力してください。');
 const next=createScore({...info,bars,bass});
 if(extra)next.info=extra;
 if(file?.size){await linkSource(next,file,edition);await originals.store(next,file,null,true)}
 else await originals.store(next,new File([xml(next)],'initial.musicxml',{type:'application/vnd.recordare.musicxml+xml'}),null,true);
 items.unshift(next);filters=['','',''];filterText='';dlg.close();await activate(next);return
 }else{Object.assign(target,info);if(extra)target.info=extra;else delete target.info;dlg.close();filters=['','',''];render()}
 save(target)
 if(back())return
 }catch(e){$('warn').textContent=e.message}
 };
}
// The alternative staff belongs to a new song. The open edition, its received
// original and its handwriting stay exactly as they are.
function ossiaDialog(){
 const song=c;
 dialog('代替譜（ossia）を追加','<form id="ossia"><p>選んだ小節を小さい別の五線に写し、新しい曲として開きます。今の編集譜と原譜は変わりません。</p>'+
   '<div class="fields"><label class="field">最初の小節<input name="first" type="number" min="1" max="'+c.measures.length+'" value="'+(at+1)+'" required></label>'+
   '<label class="field">最後の小節<input name="last" type="number" min="1" max="'+c.measures.length+'" value="'+(at+1)+'" required></label></div>'+
   '<p class="hint">作成後は「パート譜」→「合奏・大譜表を開く」で代替譜の音高を変え、練習で差し替える五線を選べます。</p>'+
   '<p role="alert"></p><button class="prime">新しい曲として作成</button></form>');
 const form=$('ossia'),button=form.querySelector('.prime');
 form.onsubmit=async e=>{
   e.preventDefault();button.disabled=true;
   try{
     let base,place={p:0,staff:'1'};
     const link=song.measures[0].xmlLink;
     try{
       base=await outputMusic(song,io,originals);
       if(link){
         place=indexMusic(base).lanes.get(link.lane);
         if(!place)throw Error('編集中の五線を XML 原文で特定できません。');
       }
     }catch(error){
       if(!confirm(error.message+'\n今の五線の編集譜だけを使って代替譜を作りますか？ 他の声部・未知の記号・組版は含みません。'))return;
       base=xml(song);place={p:0,staff:'1'};
     }
     const {text}=addOssia(base,place.p,place.staff,+form.elements.first.value-1,+form.elements.last.value-1);
     const file=new File([text],'ossia.musicxml',{type:'application/vnd.recordare.musicxml+xml'});
     if(file.size>4194304)throw Error('XML は4 MiB以内です');
     const edition=projectVoices(indexMusic(text)),r=edition.music;
     const next=createScore({title:(song.title+'（代替譜付き）').slice(0,80),part:song.part,concert:song.concert,genre:song.genre,
       bars:r.bars,bass:r.bass,meters:r.meters,clefs:r.clefs,measureIds:r.measureIds,numbers:r.numbers,attributes:r.attributes});
     await linkSource(next,file,edition);
     if(!form.isConnected||c!==song)throw Error('曲が切り替わりました。代替譜は作成していません');
     await originals.store(next,file,null,true);
     items.unshift(next);dlg.close();await activate(next);
     notice('代替譜付きの新しい曲を作成しました。「パート譜」から合奏・大譜表を開いてください');
   }catch(error){const box=form.querySelector('[role=alert]');if(box)box.textContent=error.message}
   finally{button.disabled=false}
 };
}
function map(i,suggested){
 if(!ready)throw Error('原譜を選んでください');
 const m=c.measures[i];
 const boxes=c.measures.map(m=>m.regions[0]??m.candidates[0]);
 if(m.sampleIndex!=null&&!boxes[i])boxes[i]=paper.sampleBox(m.sampleIndex);
 if(u.layout==='page'&&!boxes[i])boxes[i]={x:.08,y:.2,w:.4,h:.18,page:u.page};
 if(suggested&&!m.regions.length)boxes[i]=suggested;
 const store=b=>{
 const {page,x,y,w,h,pageRatio}=b,prev=boxes[i];
 const sameRows=prev&&prev.page===page&&prev.y===y&&prev.h===h;
 const count=u.printed.folds.get(i)??1;
 for(const member of c.measures.slice(i,i+count)){
   member.regions[0]={...region(sameRows?{...prev,x,w}:{page,x,y,w,h}),pageRatio};
   member.candidates=[];
 }
 u.page=page;
 };
 paper.map(dlg,i,boxes,b=>{at=i;j=0;edit(()=>store(b))},(after,box,changed)=>{
   let next=i;const total=c.measures.length;
   edit(()=>{
     if(changed||!m.regions.length)store(box);
     if(after)next=afterRest(i);
     insertBlank(c,next);goto(next,0);
   });
   if(c.measures.length===total)return;
   // Suggest the space beside the frame, or the same place when it is full.
   const x=after?box.x+box.w:Math.max(0,box.x-box.w),w=Math.min(box.w,after?1-x:box.x);
   map(next,w>.02?{...box,x,w}:box);
 })
}
async function scan(){
 if(!ready||!c.file)throw Error('PDF・画像を先に追加してください。');
 const current=c,num=u.layout==='page'?u.page:c.measures[at].regions[0]?.page??u.page;
 const src=await paper.load(num);
 if(c!==current||dlg.open||u.stand)return;
 const canvas=document.createElement('canvas'),k=Math.min(1,2100/Math.max(src.width,src.height));
 canvas.width=Math.round(src.width*k);canvas.height=Math.round(src.height*k);
 const ctx=canvas.getContext('2d');ctx.drawImage(src,0,0,canvas.width,canvas.height);
 // A part marked as left out is not proposed again.
 const inside=(r,s)=>s.page===r.page&&r.x+r.w/2>s.x&&r.x+r.w/2<s.x+s.w&&r.y+r.h/2>s.y&&r.y+r.h/2<s.y+s.h;
 const boxes=detect(ctx.getImageData(0,0,canvas.width,canvas.height),num).filter(r=>!(c.skips??[]).some(s=>inside(r,s)));
 if(!boxes.length)return dialog('枠が見つかりません','<p>水平な五線を検出できませんでした。「枠を調整」で手動指定できます。</p>'+btn('map:'+at,'枠を調整'));
 const currentPage=c.measures.findIndex(m=>[...m.regions,...m.candidates].some(r=>r.page===num));
 const preceding=c.measures.findLastIndex(m=>[...m.regions,...m.candidates].some(r=>r.page<num));
 const firstIndex=currentPage>=0?currentPage:Math.max(at,preceding+1);
 let layout=c.measures;
 const link=c.measures[0].xmlLink;
 if(link&&!link.layoutKnown&&link.ids.length===layout.length&&link.ids.every(([id],k)=>id===layout[k].id)){
   try{
     const raw=link.returned?await io((s,f)=>f.get(['xml-archive',c.id,link.hash])):await originals.xmlFile(c);
     if(raw&&await digest(raw)===link.hash)layout=project(indexMusic(await musicText(raw)),link.lane).music.attributes;
   }catch{notice('XML の段割りを取得できません。各枠の小節数を確認してください。')}
   if(c!==current||dlg.open||u.stand)return;
 }
 dialog(num+' ページの小節候補','<form><label>先頭小節 <input type="number" required min="1" max="'+(c.measures.length+1)+'" name="first"></label> <output></output><p>小節線や段は推定です。番号と範囲を確認してください。手で調整した枠は保持します。</p><div class="scan"></div><div class="row"><button value="save">候補を保存</button><button class="prime" value="bind">確認した枠で組む</button></div></form>');
 previewScan(dlg,canvas,boxes,firstIndex,c,(first,bind,mapped,options)=>edit(()=>{
   bindScan(c,first,mapped,bind,options);
   if(bind){reset(first);u.layout='reflow';view=c.measures[0].xmlLink?'overlay':'source'}
 },false),layout);
}
function attach(target=at,fresh=false,replacement=false,given=null,suffix='（別版）'){
 if(!db)throw Error('端末に保存できません');
 const input=document.createElement('input'),x=c,id=activation;
 const current=()=>id===activation&&c===x;
 input.type='file';input.accept='application/pdf,image/jpeg,image/png,.pdf,.png,.jpg,.jpeg';
 const use=async f=>{
 if(!f||!current())return;
 const original=page.inert;
 page.inert=$('top').inert=true;
 let opened=false;
 try{
 const bass=replacement&&x.bass;
 const base=fresh?createScore({bars:study(bass,true),bass,title:f.name.replace(/\.[^.]+$/,''),concert:'未分類',part:'バイオリン',genre:'未分類'}):x;
 const next=await attachSource(base,f);
 if(replacement){
   next.title=x.title.slice(0,990)+suffix;next.concert=x.concert;next.part=x.part;next.genre=x.genre;if(x.info)next.info={...x.info};
 }
 if(!current()||!await paper.openFile(f)||!current())return;
 opened=true;
 await originals.store(next,f,null,fresh);
 if(!current())return;
 if(fresh){u.concert=u.insert=false;u.whole=false;u.rate=100;u.tone=instrument(next);items.unshift(next);filters=['','',''];filterText='';c=next;practice=plans();logs=[];pin(null);tab='desk';reset();u.mode='select';u.from=null;u.pick=null}else Object.assign(x,next);
 ready=true;undo=[];redo=[];u.page=1;u.whole=false;
 const linked=!fresh&&!!c.measures[0].xmlLink&&!c.measures.some(m=>m.regions.length);
 u.layout=fresh||linked?'page':'reflow';view=fresh||linked?'source':'both';render(true);
 if(linked)notice('編集譜と書き込みを保持しました。「枠を検出」で原譜と小節を合わせてください。')
 }catch(e){if(opened&&c===x&&c)await activate(c);notice(e.message||'原譜を開けません。形式、空き容量、96 MiB 上限を確認してください。')}
 finally{page.inert=$('top').inert=original}
 };
 if(given)return use(given);
 input.onchange=()=>use(input.files[0]);
 input.click();
}
// Sideways scans become an upright score of their own. The received original and
// anything already written on it stay in the first score.
const facingOf=new Map();
async function lookAtPages(x){
 if(!facingOf.has(x.sourceHash)){
   const file=await io((s,f)=>f.get(x.id));
   if(!file)throw Error('原譜を表示できません。端末の保存を確認してください。');
   facingOf.set(x.sourceHash,await inspect(file));
 }
 return facingOf.get(x.sourceHash);
}
async function makeUpright(x,turns,progress){
 const file=await io((s,f)=>f.get(x.id)),next=await rebuild(file,turns,progress);
 if(c!==x)throw Error('曲が切り替わりました。作り直していません。');
 await attach(0,true,true,next,'（縦向き）');
 if(c===x)throw Error('縦向きの原譜を保存できませんでした。端末の空き容量を確認してください。');
 facingOf.set(c.sourceHash,{needed:false,certain:true,turns:[],pages:turns.length});
}
async function openUpright(found,then){
 const x=c,file=await io((s,f)=>f.get(x.id));
 if(!file)throw Error('先に原譜を追加してください');
 return uprightDialog({file,found:found??await lookAtPages(x),dialog,dlg,apply:async(turns,progress)=>{
   await makeUpright(x,turns,progress);
   if(dlg.open)dlg.close();
   notice('縦向きの原譜で新しい楽譜を作りました。元の楽譜は棚に残っています。');
   then?.();
 }});
}
// Before a request, straighten an untouched sideways scan without asking.
async function uprightFirst(){
 const x=c;
 if(!ready||!x.file||x.measures.some(m=>m.regions.length)||x.notes.length||!untouched(x))return true;
 if(!facingOf.has(x.sourceHash))notice('原譜の向きを確認しています…');
 const found=await lookAtPages(x).catch(()=>null);
 if(c!==x)return false;
 if(!found?.needed)return true;
 if(!found.certain){await openUpright(found,()=>yuiDialog());return false}
 await makeUpright(x,found.turns,(p,n)=>notice('横向きの原譜を縦に直しています… '+p+' / '+n));
 notice('横向きの原譜を縦に直し、新しい楽譜として棚に追加しました。');
 return true;
}
let previewIds,visitOffset,playback,finishAudio,currentVisit,live=null;
function followNote(i,k){
 const target=c.measures[i].regions[0]?.page;
 if(u.layout==='page'&&!target&&c.measures[i].sampleIndex==null){
   u.layout='reflow';view='edit';start=i;at=i;j=k;render(true);
 }else if(u.flow!=='scroll'&&(u.layout==='page'?target&&u.page!==target:i<start||i>=start+count)){
   if(target)u.page=target;
   start=i;at=i;j=k;render(true);
 }
 for(const el of page.querySelectorAll('.sounding'))el.classList.remove('sounding');
 const head=u.printed.heads[i];
 const markers=page.querySelectorAll('[data-play="'+head+'-'+(head===i?k:0)+'"]');
 for(const el of markers)el.classList.add('sounding');
 if(!u.fit&&!u.stand)markers[0]?.scrollIntoView({block:'nearest',inline:'nearest'});
}
function playbackOptions(){
 const pos=position(c,u.rehearse);
 dialog('音源と再生範囲','<form id="playOptions">'+soundPicker(heardOn())+'<label class="field">楽器<select id="voice">'+toneOptions(u.tone)+'</select></label>'+
   '<label class="field">練習倍率（楽譜の速度指定にも適用）<select id="practiceRate">'+practiceRates.map(p=>'<option value="'+p+'"'+(p===(u.rate??100)?' selected':'')+'>'+p+'%</option>').join('')+'</select></label>'+
   '<div class="fields">'+['開始小節','終了小節'].map((s,i)=>'<label class="field">'+s+'<input id="bound'+i+'" type="number" required min="1" max="'+c.bars.length+'" value="'+(i?pos?.last??c.bars.length:pos?.first??at+1)+'"></label>').join('')+
   '</div><p>楽器と倍率は、選ぶとすぐに反映します。範囲はページをまたいで指定できます。反復をオンにすると停止まで繰り返します。</p><div class="row"><button type="button" id="entire">全曲</button><button type="button" id="free">選択小節から曲末まで</button><button class="prime">範囲を固定</button></div></form>');
 bindSoundPicker(dlg,heardOn,()=>{if(playing)stop()});
 let rateChanged=false;
 const showRate=()=>{
   if(rateChanged)return;
   const saved=savedRange(c,practice,+$('bound0').value,+$('bound1').value);
   $('practiceRate').value=String(saved?.rate??u.rate);
 };
 $('bound0').oninput=$('bound1').oninput=showRate;
 const chooseTone=()=>{u.rate=Number($('practiceRate').value);localStorage.setItem('kanade-tone:'+c.id,$('voice').value);u.tone=instrument(c)};
 $('voice').onchange=()=>{chooseTone();render();bindSoundPicker(dlg,heardOn)};
 $('practiceRate').onchange=()=>{rateChanged=true;chooseTone();if(u.rehearse?.id)savePractice();render()};
 $('entire').onclick=()=>{$('bound0').value=1;$('bound1').value=c.bars.length;showRate()};
 $('free').onclick=()=>{chooseTone();dlg.close();act('unpin').catch(fail)};
 $('playOptions').onsubmit=e=>{
   e.preventDefault();
   const first=+$('bound0').value,last=+$('bound1').value;
   if(first>last)return notice('開始と終了の小節を確認してください。');
   chooseTone();dlg.close();
   if(pos?.first===first&&pos.last===last){if(u.rehearse?.id)savePractice();return render()}
   const saved=savedRange(c,practice,first,last);
   if(saved){
     if(rateChanged)saved.rate=u.rate;
     return usePlan(saved);
   }
   usePlan(selectPlan(c,practice,first,last,{bpm,loop,tick,pass:1,rate:u.rate,expand:u.expand,afterJump:!!u.afterJump,target:Math.max(bpm,100),step:4,lead:false}));
 };
}
function stop(){
 finishAudio?.();finishAudio=null;
 for(const el of page.querySelectorAll('.sounding'))el.classList.remove('sounding');
 playback=null;currentVisit=null;
 previewIds=null;
 playing=false;seq++;for(const o of voices)try{o.stop()}catch{}voices=new Set();
 live?.end();live=null;
 const b=page.querySelector('.play');if(b)b.textContent='▶ 再生'
}
const toneNamed=name=>instruments.find(t=>t.name===name);
const heardOn=()=>instrumentsIn(c.measures,u.tone,chosenTone(c)?'':c.part,toneNamed);
// The engine's sound, or null where the old one is wanted or has to do.
async function openLive(){
 if(!desktop()||!wantsNew())return null;
 try{
   const {shelfSound}=await import('./shelf-sound.mjs');
   return await shelfSound(ac,heardOn().map(x=>x.inst),{part:chosenTone(c)?null:{tone:u.tone,name:c.part}});
 }catch(e){notice('今までの音で再生します。'+e.message);return null}
}
import {scheduleNote,playCost,sustainPlan,playingStyles,cutSilences,releaseTails} from './performance.mjs';
// A phone call or another app can leave the clock of the sound standing, and
// asking it to go on may never be answered. Then a new one is made.
async function awake(){
 const go=()=>Promise.race([ac.resume(),new Promise(ok=>setTimeout(ok,900))]);
 ac??=new AudioContext();if(ac.state!=='running')await go();if(ac.state==='running')return;
 const old=ac;ac=new AudioContext();old.close?.().catch(()=>{});await go();
 if(ac.state!=='running')throw Error('音を始められません。もう一度「再生」を押してください。');
}
async function play(preview,offset){
 if(playing){
   const m=playback?.times.findLast(t=>t.start<=ac.currentTime)?.measure;
   if(m)logPractice({...entry(c,'stop',playback.bars,bpm,u.rehearse?.target,m),playback:playback.settings}).catch(e=>notice(e.message));
   stop();return
 }
 if(!preview&&u.rehearse&&!position(c,u.rehearse))return notice('小節構成が変わりました。練習範囲を選び直してください。');
 previewIds=preview;visitOffset=offset;
 let lead=offset==null&&!preview&&u.rehearse?.lead;
 const id=++seq;playing=true;try{await awake()}catch(e){if(seq===id)stop();throw e}if(seq!==id)return;
 page.querySelector('.play').textContent='■ 停止';
 const player=await openLive();if(seq!==id)return player?.end();
 live=player;
 const origin=at;
 do{
 let t=ac.currentTime+(live?.12:.05);let beat=60/bpm;
 const sounds=[],markers=[];let line=1;
 const sound=(...args)=>{args.from={lane:line};sounds.push(args)};
 let activeTone=u.tone;
 const range=preview||u.rehearse?.ids;
 const costs=new Map(),shown=[];
 const cost=m=>{
   if(!costs.has(m))costs.set(m,[m.events,...Object.values(m.layers??{})].reduce((sum,b)=>sum+b.reduce((n,e)=>n+playCost(e),0),0));
   return costs.get(m);
 };
 playback=!preview&&(u.workspace==='practice'||u.rehearse?.id)?{bars:shown,times:[]}:null;
 const ramps=hairpinSteps(c.measures,time),curves=curveSteps(c.measures,time);
 let route,positionInRoute,end;
 function fill(){
   const originOffset=positionInRoute;
   const slice=playbackSlice(route,originOffset,range,cost,end);
   positionInRoute=slice.next;end=slice.end;
   const visits=slice.visits,order=visits.map(v=>v.measure);
   const timing=tempoMap(slice.clock,slice.start,visits.length,bpm,u.rate,ramps,curves);
   beat=timing.beats[0];
   if(playback&&!shown.length){
     // Record the practice range, independently of the audio buffer.
     shown.push(...historyRange(c.measures,route,originOffset,end,range));
   }
   if(playback&&!playback.settings){
     const pass=offset==null?u.rehearse?.pass??1:visitPass(route,originOffset);
     playback.settings={...settingsForHistory(u,loop,tick,pass,offset==null&&!!u.rehearse?.lead),startId:order[0].id};
   }
   if(lead&&order[0].free)lead=false;
   if(lead){
     const meter=order[0].meter;
     for(const k of clickPositions(meter))sound(t+k*beat,k?980:1440,.08,.08);
     t+=meterLength(meter)/2*beat;lead=false;
   }
   const sustain=sustainPlan(visits,timing);
   const expression=playingStyles(slice.clock,slice.start,c.measures,slice.next<slice.end?route.at(slice.next).index:undefined);
   let cursor=0;
   const levels=pressures,rests=[],edges=[];
   for(const [visit,measure] of order.entries()){
     if(visit&&visits[visit-1].index+1!==visits[visit].index)edges.push(t);
     const {styles,soundName}=expression[visit];
     activeTone=soundName?instruments.find(a=>a.name===soundName)??u.tone:u.tone;
     playback?.times.push({start:t,measure});
     const {meter,events,chromatic=0,pickup,endDynamics}=measure;
     const seconds=timing.bars[visit],primary=timing.voiceClock[visit](events);
     for(const [from,to] of timing.rests[visit])rests.push([t+from,t+to]);
     const timbres=[];
     let q=0,voiceTone=activeTone;
     for(const e of events){
       if(e.soundName)voiceTone=instruments.find(a=>a.name===e.soundName)??u.tone;
       timbres.push([q,voiceTone]);q+=time(e)/2;
     }
     const entryLevels=timing.dynamics[visit];
     let volume=entryLevels[0];
     for(const [number,lane] of Object.entries(measure.layers??{})){
       const local=timing.voiceClock[visit](lane);line=+number;
       let offset=0,level=entryLevels[number-1]??volume;
       for(let k=0;k<lane.length;k++){
         const voice=timbres.findLast(([q])=>q<=offset)?.[1]??activeTone;
         const e=lane[k],idx=k,pos=offset,start=local(offset);offset+=time(e)/2;
         const len=local(offset)-start-timing.silences[visit](offset);
         if(e.dyn)level=levels[e.dyn]??level;
         scheduleNote(sound,lane,idx,t+start,len,timing.beatAt[visit](pos),level*.72,voice,chromatic,styles.get(e)??e,sustain[visit][number][idx],level?exitLevel(level,ramps.get(e))/level:1,local,pos);
         level=exitLevel(level,ramps.get(e));

       }
     }
     line=1;
     if(tick)for(const [k,accent] of inlineClicks(measure))sound(t+seconds(k),accent?1440:980,.08,.08);
     for(const [index,e] of events.entries()){
     beat=timing.beats[cursor];activeTone=timbres[index][1];
     markers.push({t,i:visits[visit].index,k:index,offset:originOffset+visit});
     const len=timing.lengths[cursor];
     if(e.dyn)volume=levels[e.dyn];
     cursor++;
     const sounding=len-timing.silences[visit](timbres[index][0]+time(e)/2);
     scheduleNote(sound,events,index,t,sounding,beat,volume,activeTone,chromatic,styles.get(e)??e,sustain[visit][1][index],volume?exitLevel(volume,ramps.get(e))/volume:1,primary,timbres[index][0]);
     volume=exitLevel(volume,ramps.get(e));
     t+=len;
     }
   }
   sounds.sort((a,b)=>a[0]-b[0]);
   cutSilences(sounds,rests);
   releaseTails(sounds,edges,t,{route,next:positionInRoute,end,visits,bpm,rate:u.rate,ramps,curves});
 }
 try{
   const direct=preview?playOrder(c,preview).map(measure=>({measure,index:c.measures.indexOf(measure),pass:1,count:1})):null;
   route=indexedRoute(c.measures,{skip:!u.expand,afterJump:u.afterJump},direct);
   const selected=!preview&&u.rehearse;
   positionInRoute=offset??(selected&&(selected.pass>1||selected.startId)?
     practiceStart(route,c.measures.findIndex(m=>m.id===(selected.startId??range[0])),selected.pass):
     route.first(range?range[0]:c.measures[origin].id));
   fill();
   await new Promise((resolve,reject)=>{
   let timer,next=0,mark=0,previous;
   finishAudio=()=>{clearTimeout(timer);resolve()};
   function pulse(){
     try{
       const now=ac.currentTime,out=now-(ac.outputLatency||0); // out: what is heard at this moment
       if(positionInRoute<end&&t<now+1.5){
         sounds.splice(0,next);next=0;
         if(mark>1){markers.splice(0,mark-1);mark=1}
         if(playback){
           const k=playback.times.findLastIndex(item=>item.start<=now);
           if(k>0)playback.times.splice(0,k);
         }
         fill();
       }
       while(next<sounds.length&&sounds[next][0]<now+1.5){
         // A few seconds at a time: a long piece starts as fast as a short one.
         if(live&&sounds[next].voices===undefined)try{
           let stop=next;while(stop<sounds.length&&sounds[stop][0]<sounds[next][0]+3)stop++;
           live.prepare(sounds.slice(next,stop));
         }catch(e){live.end();live=null;notice('今までの音に戻しました。'+e.message)}
         const args=sounds[next++];
         if(args[0]+args[2]>now){if(live&&args.voices)live.play(args,args[0],voices);else synth(ac,voices,...args)}
       }
       while(mark<markers.length&&markers[mark].t<=out)mark++;
       const cursor=markers[mark-1];
       if(cursor&&(previous!==cursor||!page.querySelector('.sounding'))){
         followNote(cursor.i,cursor.k);previous=cursor;
         const current=route.at(cursor.offset),nextVisit=cursor.offset+1<end?route.at(cursor.offset+1):null;
         const badge=page.querySelector('.route-now');
         const label='第'+(current.measure.number??cursor.i+1)+'小節 '+(current.count>1?current.pass+'/'+current.count+'回 ':'')+(nextVisit?'→ '+(nextVisit.measure.number??nextVisit.index+1):'終止');
         if(badge)badge.textContent=label;
         if(!preview){
           currentVisit={offset:cursor.offset,label};
           page.querySelector('.route-panel')?.track?.(currentVisit.offset,label);
         }
       }
       if(now>=t&&positionInRoute===end)return resolve();
       timer=setTimeout(pulse,26);
     }catch(error){reject(error)}
   }
   pulse();
   });
 }catch(error){if(seq===id){stop();notice(error.message)}return}
 if(seq!==id)return;
 if(playback)logPractice({...entry(c,'complete',shown,bpm,u.rehearse?.target),playback:playback.settings}).catch(e=>notice(e.message));
 if(offset==null&&!preview&&u.rehearse?.id){
   u.rehearse.completed++;savePractice();
   const button=page.querySelector('.transport [data-do="practicePlan"]');
   if(button)button.textContent='範囲・テンポ '+u.rehearse.completed+' 回';
   const completed=page.querySelector('.practice-panel .saved.on small');
   if(completed)completed.textContent=u.rehearse.completed+' 回';
 }
 // Only the first round may begin in the middle.
 offset=visitOffset=undefined;
 }while(!preview&&loop);
 stop();
}
function tempo(value){
 // Go on from the bar that is sounding, not from where it began.
 const resume=playing,preview=previewIds,here=preview?visitOffset:currentVisit?.offset??visitOffset;
 stop();bpm=Math.min(192,Math.max(36,value));
 if(u.rehearse?.id)savePractice();
 render();
 if(resume)return play(preview,here);
}
function usePlan(plan){
 const pos=position(c,plan);
 if(!pos)return notice('小節構成が変わりました。練習範囲を選び直してください。');
 u.pick=null;pin(plan);savePractice();goto(pos.first-1,0);
 if(u.layout==='page'&&!c.measures[pos.first-1].regions.length&&c.measures[pos.first-1].sampleIndex==null){
   u.layout='reflow';view='edit';
 }
 render(true);
}
// 作曲 is a screen of its own over the desk. It needs the PC, so only there.
async function compose(id,go,back=()=>{tab='shelf';shelfKind='compose';render()}){
 if(!desktop())return notice('作曲モードは PC の奏で使えます。');
 stop();const {openCompose}=await import('./compose.mjs');
 player?.pause();await openCompose($('compose'),back,id,db,go);
}
async function act(key){
 const [op,v,i]=key.split(':'),x=items.find(t=>t.id===v);
 if(op==='shelf'){stop();shelfKind=v==='score'?'score':'compose';if(tab!=='sync')tab='shelf';if(dlg.open)dlg.close();return render()}
 if(op==='newPiece')return compose('new');
 if(op==='piece')return openPiece(v);
 if(op==='player'){stop();if(dlg.open)dlg.close();tab='player';return render()}
 if(/^stream(All|Mix|From|Next|Last)$/.test(op)){
   // Called without a wait when it can be: a phone lets sound begin only from the press itself.
   const m=player??await thePlayer(),{ids,label}=onShelf;stop();
   if(op==='streamNext'||op==='streamLast'){m.add(v,op==='streamNext');return notice(op==='streamNext'?'次に流します':'最後に足しました')}
   if(dlg.open)dlg.close();return m.flow(ids,{label,shuffle:op==='streamMix',...(op==='streamFrom'?{first:v}:{})});
 }
 if(op==='syncAll'){stop();if(tab==='desk')shelfKind='score';tab='sync';if(dlg.open)dlg.close();return render()}
 if(op.startsWith('piece')||/^yui(Tags|Go|Stop|Close)$/.test(op)){const again=()=>tab==='sync'?freshSync?.():freshPieces?.();await pieceAct({op,piece:v,rest:key.split(':').slice(2),db,dialog,dlg,notice,again});return tab==='sync'?freshSync?.():freshPieces?.()}
 if(op==='arrange'){if(!desktop())return notice('作曲モードは PC の奏で使えます。');const {arrangeDialog}=await import('./arrange-ui.mjs');return arrangeDialog({c,io,originals,dialog,dlg,bpm,open:compose})}
 if(opening&&!['open','recent','library','close','recall','request'].includes(op))return;
 if(u.stand&&!['unlock','leaveStand','keepStand','turn','prev','next','flip','standInk','close'].includes(op)&&
   !['standTab','sheetSet','penSet','cutBar','flow','layout'].includes(op)&&!(u.standInk&&['tool','mode','color','thick','stylus','stamps','stamp','inkGroup','group','solo','undo','redo','visible','removeMark'].includes(op)))return;
 if(view==='source'&&['addNext','pitchBy','kind','semi','respell','dot','pitch','putName','dur','art','tie','slur','wedge','grace','dyn','finger','bow','meter','key','courtesy','tremolo','clef','alt','rest','triplet'].includes(op))view='both';
 if(op==='play'){
   const r=!playing&&tab==='desk'&&c&&untouched(c)&&readiness(c);
   if(r&&['none','make'].includes(r.state))return notice(r.text+'。'+r.note);
   return play();
 }
 if(op==='route'){
   u.route=!u.route;
   return render();
 }
 if(c&&u.lane>1&&['clearLane','undo','redo','workspace'].includes(op))u.laneSlur=null;
 // In the focus view a range may reach over the few measures on the screen.
 if(c&&['workspace','lane','clearLane','mode','tool',...u.fixing?[]:['prev','next','flip']].includes(op))u.rangeId=null;
 if(c&&op==='detail'&&v==='curve'&&u.lane===1){
   const range=selection(c.bars,u.rangeId,n());
   if(view==='source')view='both';
   return edit(()=>setCurve(range.length?range:[n()],i));
 }
 if(c&&['grace','appoggiatura','afterGrace'].includes(op)&&focusedEvent()?.graces)return act('graceRun');
 if(c&&op==='detail'&&v==='octave'){
   const current=focusedEvent();
   if(!current||current.r)return notice('始点か終点の音符を選択してください');
   const range=selection(selectedVoice(),u.rangeId,current);
   if(u.rangeId&&!range.length)return notice('同じ声部の範囲を選択してください');
   if(view==='source')view='both';
   return edit(()=>setOctave(range.length?range:[current],Number(i),u.lane));
 }
 if(c&&op==='detail'&&v==='ornament'&&i==='trill'){
   const current=focusedEvent();
   if(!current||current.r)return notice('音符を選択してください');
   const range=selection(selectedVoice(),u.rangeId,current);
   if(view==='source')view='both';
   return edit(()=>setTrill(range.length?range:[current],u.lane));
 }
 if(c&&op==='trillPitch'){
   const current=focusedEvent();
   if(!['single','start'].includes(current?.trillPhase))return notice('トリル延長線の先頭を選択してください');
   if(v==null)return dialog('トリルの上の補助音','<p>延長線の全音に適用します。</p><div class="row">'+
     btn('trillPitch:auto','調号と臨時記号に従う',current.trillAlter==null)+
     ['𝄫','−150¢','♭','−50¢','♮','+50¢','♯','+150¢','𝄪'].map((sign,k)=>
       btn('trillPitch:'+(k/2-2),sign,current.trillAlter===k/2-2)).join('')+'</div>');
   dlg.close();
   return edit(()=>setTrillAlter(selectedVoice().flat(),current,v==='auto'?null:Number(v)));
 }
 if(c&&op==='wedge'){
   const current=focusedEvent();
   if(!current)return notice('声部に音符を入力してください');
   const range=selection(selectedVoice(),u.rangeId,current);
   return edit(()=>setHairpin(range.length?range:[current],v));
 }
 if(c&&u.lane===1&&u.rangeId&&['triplet','beam','dur','tie','slur','semi','dyn','bow','finger','art','wedge','words'].includes(op)){
   const selected=selection(c.bars,u.rangeId,n());
   if(selected.length>1){
     const arg=op==='words'&&!v?prompt('先頭の音符への指示'):v;
     if(arg===null)return;
     return edit(()=>{const id=n().id;applyRange(c,selected,op,arg,transpose);j=c.bars[at].findIndex(t=>t.id===id)});
   }
 }
 if(c&&(u.lane>1&&['step','scale','dot','triplet','tie','slur'].includes(op)||['pair','tremolo','strokes','memberTie','memberCue','memberSlur','memberPitch','drum','tuning','lane','laneAdd','laneRest','laneShift','laneSelect','clearLane','rhythm'].includes(op)||
    ((u.lane>1||n()?.slot)&&['dur','rest','semi'].includes(op)))){
   return laneAction({c,u,at,j,op,v,edit,dialog,dlg,reset:goto,render,transpose,reopen});
 }
 if(c&&u.lane>1&&['respell','pitch','grace','dyn','finger','art','bow','alt','chord','clearChord','tremolo','wedge','courtesy','head','cue','words','lyric','string','fret','fermata','tech','appoggiatura','hand','pressure','positionText','quarterTone','parenthesized','arpeggio'].includes(op)&&!focusedEvent())return notice('声部に音符を入力してください');
 if(c&&u.lane>1&&['mode','meter','customMeter','pair','pulse','metric','tempoMark'].includes(op))
   return notice('この操作は声部1で使用できます');
 if(op==='bpm')return tempo(bpm+Number(v));
 if(op==='tempo')return tempo(+v);
 if(op==='loop'){loop=!loop;if(u.rehearse?.id)savePractice();page.querySelector('[data-do="loop"]').classList.toggle('on',loop);return}
 stop();
 if(!['select','slur','next','prev','flip','view'].includes(op))u.from=null;
 switch(op){
 case 'figureRepeat':{
   return edit(()=>{
     const row=selectedVoice(),current=focusedEvent();
     if(!current)throw Error('声部に音符を入力してください');
     const chosen=selection(row,u.rangeId,current),permit=(to,rests,v=u.lane)=>{
       if(c.notes.some(mark=>rests.some(n=>n.id===mark.noteId)))throw Error('反復先にメモのある休符があります');
       return !(rests.some(n=>n.manual)||v>1&&c.measures[to].voicesEdited)||
         confirm('第'+(to+1)+'小節の声部'+v+'に編集履歴があります。休符'+rests.length+'個を選択音型に置き換えますか？');
     };
     const [i,k]=v==='all'?repeatVoices(c.measures,at,u.lane,current,chosen,permit):
       repeatFigure(c.measures,at,row[at].indexOf(current),chosen,permit,u.lane);
     u.rangeId=null;u.route=false;
     if(u.lane===1)goto(i,k);
     else{u.laneIndex=k;goto(i,i===at?j:0)}
   });
 }
 case 'beatPattern':return edit(()=>{
   const row=selectedVoice();
   beatPattern(c.measures[at],row[at].indexOf(focusedEvent()),+v,c.notes,row[at-1]?.at(-1),u.lane,
     rests=>confirm('第'+(at+1)+'小節の声部'+u.lane+'に編集履歴があります。休符'+rests.length+'個を直前の'+v+'拍で置き換えますか？'));
   u.rangeId=null;
 });
 case 'pattern':return edit(()=>{pattern(c.measures,at,+v,c.notes);j=0});
 case 'routeEdit':return editRoute({c,at,dialog,edit,dlg,preset:v,mode:i});
 case 'jumpRepeat':toggleRepeatOption('afterJump');break;
 case 'playSettings':return playbackOptions();
 case 'fit':u.fit=!u.fit;if(!u.fit)u.whole=false;else u.flow='page';u.zoom=1;return render(true);
 case 'pagination':{
   dialog('ページの表示','<form id="pagesForm"><div class="fields"><label class="field">横の小節数<input type="number" required min="1" max="16" value="'+u.cols+'" id="columns"></label><label class="field">1ページの行数<input type="number" required min="1" max="32" value="'+u.rows+'" id="lines"></label></div><p>「全曲を1ページ」は横の小節数を使い、行数を自動で決めます。</p><div class="row"><button value="whole">全曲を1ページ</button><button class="prime" value="paged">行数で改ページ</button></div></form>');
   $('pagesForm').onsubmit=e=>{
     e.preventDefault();dropCut('bars');dropCut('rows');u.own=null;u.auto=false;u.zoom=1;u.fit=true;u.flow='page';u.whole=e.submitter?.value==='whole';
     u.cols=+$('columns').value;u.rows=+$('lines').value;u.unit='page';
     u.layout='reflow';if(!ready)view='edit';
     start=0;const rows=rowsFrom(u.printed.ids,c.measures,0,u.cols,Infinity,u.sourceBreaks),k=rows.findIndex(r=>r.includes(u.printed.heads[at]));start=rows[Math.floor(k/u.rows)*u.rows][0];
     persist();render(true);reopen().catch(fail);
   };
   return;
 }
 case 'study':return openStudy(+v||0);
 case 'hot':await act('jumpTo:'+v);return openStudy(1,true);
 case 'retryBar':
   await logPractice({...entry(c,'retry',[c.measures[at]],bpm,u.rehearse?.target,c.measures[at],n()),playback:settingsForHistory(u,loop,tick)});
   return notice('第 '+(at+1)+' 小節の弾き直しを記録しました。');
 case 'tick':tick=!tick;if(u.rehearse?.id)savePractice();break;
 case 'beam':return notice('範囲選択で2音以上を指定してください');
 case 'family':u.family=Math.max(0,Math.min(families.length-1,+v||0));u.folded=false;u.panel='signs';if(!u.palette)u.palette=true;u.workspace='correct';u.freshFamily=true;break;
 case 'families':return dialog('分類を選択',familyList(u.family||0)+'<p>'+btn('commands','名前から検索')+'</p>');
 case 'viewbar':u.viewbar=!viewOpen(u);break;
 case 'sidebar':
   if(u.palette&&u.panel==='check')u.panel='signs';else{u.palette=true;u.panel='check'}break;
 case 'panel':
   if(v==='frame')return act('frames:'+at);
   u.panel=v==='notes'?'signs':v;u.palette=true;u.folded=false;u.mode='select';u.freshFamily=true;
   if(v==='notes')u.family=0;if(v==='signs'&&!u.family)u.family=4;break;
 case 'foldPane':u.folded=!u.folded;break;
 case 'soloVoice':u.soloVoice=!u.soloVoice;break;
 case 'tint':u.tint=u.tint===false;break;
 case 'clearRange':u.rangeId=null;break;
 case 'cancelSlur':u.from=u.laneSlur=null;break;
 case 'nextUnit':return dialog('次に入力する音価','<div class="signs next-units">'+durations.map(([d,t])=>signButton([t,'unitLength:'+d,()=>noteSign(d)],u.duration===d)).join('')+'</div><p>選択中の音は変わりません。</p>');
 case 'unitLength':u.duration=+v;break;
 case 'kind':{
   const e=focusedEvent();
   if(!e||e.slot)return act(v==='rest'?'laneRest':'laneAdd');
   if(!!e.r===(v==='rest'))return;
   return act('rest');
 }
 case 'laneAt':goto(+v,0);u.laneIndex=+i;u.mode='select';u.palette=true;{
   const pos=(c.measures[at].layers?.[u.lane]??[]).slice(0,+i).reduce((s,t)=>s+time(t),0);let end=0;
   j=Math.max(0,c.bars[at].findIndex(t=>(end+=time(t))>pos+1e-9));
 }break;
 case 'addNext':{
   const e=focusedEvent(),lane=u.lane||1;
   if(!e||e.slot)return act('laneAdd');
   const rows=selectedVoice(),k=rows[at].indexOf(e);
   const [m,q]=k+1<rows[at].length?[at,k+1]:[at+1,0];
   if(m>=c.measures.length)return notice('曲の末尾です。「小節・配置」の「末尾に追加」で小節を足せます');
   const select=()=>{goto(m,lane===1?q:0);if(lane>1)u.laneIndex=q};
   const target=rows[m]?.[q];
   if(!target||target.slot){select();u.laneIndex=0;return act('laneAdd')}
   if(!target.r){select();notice('次の音を選びました。音を短くすると空いた位置に入力できます');break}
   if(c.measures[m].restSpan||target.tri||target.ratio)return notice('長休符か連符の中です。対象を選んで直接入力してください');
   const d=u.duration||2;
   // Fill free time only. A longer entry must never overwrite a later note.
   let free=0;
   for(const t of rows[m].slice(q)){if(!t.r||t.slot||t.tri||t.ratio)break;free+=t.d}
   if(d>free+1e-9)return notice('空いている長さより長いため入力できません。「次」の音価を短くしてください');
   return edit(()=>{
     select();
     if(target.d!==d)changeLength(selectedVoice(),m,q,d,c.meters[m]);
     const note=selectedVoice()[m][q];
     note.r=false;note.p=e.r?note.p:e.p;note.a=e.r?0:e.a;
     if(e.drum!=null)note.drum=e.drum;
     if(lane>1){
       for(const t of c.measures[m].layers[lane])t.id??='n-'+crypto.randomUUID();
       c.measures[m].voicesEdited=true;
     }
   });
 }
 case 'putName':{
   const e=focusedEvent();if(!e||e.slot)return notice('先に音符か休符を選んでください');
   // The nearest note of that name to the one before, as when singing on.
   const row=selectedVoice(),before=row.slice(0,at+1).flat(),i=before.indexOf(e),near=e.r?before.slice(0,i<0?0:i).findLast(t=>!t.r)?.p??(c.clefs[at]?20:32):e.p;
   const p=[-1,0,1].map(k=>(Math.floor(near/7)+k)*7+Number(v)).filter(p=>p>=7&&p<=56).sort((a,b)=>Math.abs(a-near)-Math.abs(b-near))[0];
   return edit(()=>{prepareRest();const t=focusedEvent();t.r=false;t.p=p;t.a=keyAlter(activeFifths(),p)});
 }
 case 'side':{
   const row=selectedVoice(),current=focusedEvent(),chosen=new Set(selection(row,u.rangeId,current).concat(current??[])),all=row.flat();
   if(v==='art'){
     const notes=all.filter(n=>chosen.has(n)&&!n.r&&!n.slot);
     if(!notes.length)return notice('音符を選択してください');
     return edit(()=>{for(const n of notes)if(i==='auto')delete n.artSide;else n.artSide=i});
   }
   // A slur is chosen by any note under it. Its first note keeps the side.
   const found=spans(row).filter(([a,b,kind])=>kind==='slur'&&all.slice(a,b+1).some(n=>chosen.has(n)));
   if(!found.length)return notice('スラーの付いた音を選択してください');
   return edit(()=>{for(const [a] of found)if(i==='auto')delete all[a].slurSide;else all[a].slurSide=i});
 }
 case 'pitchBy':{
   const delta=+v,range=u.lane===1?selection(c.bars,u.rangeId,n()):[];
   if(!delta)return;
   return edit(()=>{
     for(let k=0;k<Math.abs(delta);k++){
       if(range.length>1)applyRange(c,range,'semi',Math.sign(delta),transpose);
       else transpose(focusedEvent(),Math.sign(delta));
     }
   });
 }
 case 'rangeSelect':u.mode='select';u.from=null;u.rangeId=u.rangeId?null:focusedEvent()?.id;break;
 case 'rangeMeasure':u.mode='select';u.from=null;u.rangeId=c.bars[at][0].id;j=c.bars[at].length-1;break;
 case 'select':{
 if(u.lane>1){
   const m=c.measures[+v],target=m.layers?.[u.lane]??[];
   const pos=m.events.slice(0,+i).reduce((s,t)=>s+time(t),0);let end=0;
   u.laneIndex=Math.max(0,target.findIndex(t=>(end+=time(t))>pos));
 }
 if(u.workspace==='correct')u.palette=true;
 if(u.from){const [a,k]=u.from;u.from=null;return edit(()=>{setSlur(c.bars,c.bars[a][k],c.bars[+v][+i]);goto(+v,+i)})}
 goto(+v,+i);break}
 case 'step':stepBy(+v);break;
 case 'tool':
   u.mode=u.mode==='pen'&&u.tool===v?'select':'pen';u.tool=v;u.workspace='ink';u.visible=true;break;
 case 'mode':
   if(v==='pen')return act('tool:pen');
   if(['erase','text','stamp'].includes(v)){u.workspace='ink';u.visible=true}
   if(v==='input')u.workspace='correct';
   u.insert=false;u.mode=u.mode===v?'select':v;u.from=null;
   if(u.mode==='input'){u.duration=Object.hasOwn(types,n().d)?n().d:2;if(view==='source')view='edit'}
   break;
 case 'inkGroup':return dialog('書き込みの組','<p>書き込む組を選択します。組ごとに表示・PDF 出力できます。</p><div class="row">'+Object.entries(inkGroups).map(([k,t])=>btn('group:'+k,t,u.group===k)).join('')+'</div><p>'+btn('solo',u.solo?'すべて表示':'選んだ組だけ表示')+'</p>');
 case 'group':u.group=v;u.visible=true;break;
 case 'solo':u.solo=!u.solo;u.visible=true;break;
 case 'stylus':u.stylus=!u.stylus;readerPrefs();break;
 case 'stamps':return dialog('記号を選んで譜面に置く','<div class="row">'+['Π','∨','ʼ','↗','○','0','1','2','3','4','5','6','7','p','f','sfz'].map(s=>btn('stamp:'+s,s,u.stamp===s)).join('')+'</div>');
 case 'stamp':u.stamp=v;u.workspace='ink';u.visible=true;u.mode='stamp';break;
 case 'scan':return scan();
 case 'bindInk':
   if(confirm('このページの書き込みのうち、確定枠に収まるものを小節にも表示します。小節線をまたぐ線は分割します。'))return edit(()=>bindPageInk(c,u.page));
   return;
 case 'margin':u.margin=(u.margin+2)%6;notice(u.margin?'上下に五線 '+u.margin+' 間隔分を追加しました':'標準の余白に戻しました');break;
 case 'zoom':u.fit=u.whole=false;u.zoom=zoomStep(u.zoom,+v);break;
 case 'flow':
   u.flow=v==='scroll'?'scroll':'page';
   if(u.flow==='scroll')u.fit=u.whole=false;
   u.viewbar=viewOpen(u)||null;readerPrefs();return render(true);
 case 'sourceBreaks':u.sourceBreaks=!u.sourceBreaks;return render(true);
 case 'flip':{
   if(u.whole)return;
   if(u.layout==='page')return act('turn:'+v);
   const next=pageStart(+v,'page');if(next==null)return;
   reset(next);return render(true);
 }
 case 'tablet':u.tablet=!u.tablet;readerPrefs();break;
 case 'stand':{
   leaveFix();
   // Never chosen on this device: as many measures as its width suits.
   try{if(!localStorage.getItem(innerWidth<=640?'kanade-phone':'kanade-layout'))u.auto=true}catch{}
   const inking=u.workspace==='ink';endCut();u.stand=true;u.hud=false;u.standInk=false;u.pick=null;u.mode='select';u.restoreView=view;u.restoreWorkspace=u.workspace;
   if(u.layout==='page')view='source';
   standPower(true).then(ok=>{if(!ok&&u.stand)notice('消灯抑制は利用できません。端末の設定を確認してください。')});
   try{if(!localStorage.getItem('kanade-full-told')){localStorage.setItem('kanade-full-told','1');notice('中央を押すと操作が出ます。端を押すか、横に払うと送れます')}}catch{}
   if(inking){u.standInk=true;u.mode='pen'}return render(true);
 }
 case 'unlock':
   dlg.className='stand-confirm';
   dlg.innerHTML='<h2>編集ロックを解除しますか？</h2><div class="row">'+btn('keepStand','譜面台を続ける')+btn('leaveStand','編集に戻る',false,'prime')+'</div>';
   dlg.showModal();return;
 case 'keepStand':return;
 case 'standTab':
   u.hud=false;if(v==='correct'){await act('leaveStand');return act('fixView')}
   if((v==='ink')!==u.standInk)return act('standInk');break;
 case 'sheetSet':u.hud=false;page.querySelector('.studio')?.classList.remove('hud');return openSheetSettings(sheetHost);
 case 'penSet':return openPen();
 case 'cutBar':{if(!u.cutting)return;const p=planNow();return setPlan(cutAt(p,u.cutting,c.measures[+v].id,c.measures[0].id))}
 case 'standInk':
   u.standInk=!u.standInk;u.mode='select';
   if(u.standInk)return act('tool:'+(u.tool||'pen'));
   break;
 case 'leaveStand':
   endCut();u.stand=u.standInk=u.hud=false;u.mode='select';view=u.restoreView;u.workspace=u.restoreWorkspace??u.workspace;standPower(false);return render(true);
 case 'replaceSource':
   if(confirm('別の原譜を新しい版として棚に追加します。現在の原譜、校訂、枠、書き込みは元の曲に残ります。'))return attach(0,true,true);
   return;
 case 'pcSettings':if(desktop())return pcPanel({db,notice,dialog,access:originals.access,items:()=>items});return;
 case 'preferences':case 'pref':return appSettings(+v||0);
 case 'sync':return originals.show(x||c||items[0]);
 case 'syncList':return originals.overview(v||'all');
 case 'cloud':case 'vault':return originals.browse(op==='vault');
 case 'recent':{
 const ordered=[...items].sort((a,b)=>(lastPosition(b.id)?.time||0)-(lastPosition(a.id)?.time||0));
 dialog('最近開いた楽譜',recent(ordered,status));
 dlg.className='drawer';return
 }
 case 'library':stop();if(tab==='desk')shelfKind='score';tab='shelf';break;
 case 'back':tab='desk';break;
 case 'marks':onlySong=v==='current';tab='book';break;
 case 'storage':tab='storage';break;
 case 'request':return requestFor(x);
 case 'checkup':return checkup();
 case 'ai':return aiPanel();
 case 'aiAsk':return requestDialog({items:()=>items,dialog,dlg,notice,activate,fileOf});
 case 'upright':if(!ready||!c.file)return notice('先に原譜（PDF・画像）を追加してください');return openUpright();
 case 'import':return dialog('ファイルから取り込む','<div class="row">'+(c&&!c.file?btn('file','開いている曲に原譜を追加（編集を保持）',false,'prime'):'')+btn('pdf','PDF・画像で別の曲を作る')+btn('new','MusicXML・新規作成')+btn('receive','持ち出しを読込')+'</div><p>'+(desktop()?'受領原本を PC 保管庫とこのブラウザに保存します。':'この端末に保存します。')+'初期設定はローカル限定です。取り込み後、「設定」→「保存と同期」で曲ごとにクラウド同期を許可できます。</p>');
 case 'more':dialog('この楽譜　'+c.title,songTools());dlg.className='song-tools';return;
 case 'navigator':return navigatorDialog(c,at,u.page,ready,dialog,edit,num=>{
   const first=c.measures.findIndex(m=>m.regions.some(r=>r.page===num));
   if(first!==-1)reset(first);
   u.page=num;u.layout='page';view='source';render(true);
 });
 case 'jumpTo':{
   reset(+v);u.mode='select';
   const m=c.measures[at];
   if(!m.regions.length&&m.sampleIndex==null){u.layout='reflow';view='edit'}
   if(u.layout==='page')u.page=m.regions[0]?.page??1;
   render(true);
   const r=m.regions[0]??(m.sampleIndex!=null?paper.sampleBox(m.sampleIndex):null);
   if(r&&u.layout==='page'){
     const folio=page.querySelector('.folio');
     paper.load(u.page).then(()=>{
       const canvas=folio.querySelector('.original[data-page-number="'+u.page+'"]');
       if(canvas?.isConnected)folio.scrollTo(Math.max(0,canvas.clientWidth*r.x-12),Math.max(0,canvas.parentElement.offsetTop+canvas.clientHeight*r.y-12));
     }).catch(e=>{if(folio.isConnected)fail(e)});
   }
   return;
 }
 case 'commands':{
 dialog('コマンド','<div class="row"><input id="query" placeholder="日本語・英語・キー・小節番号" type="search">'+choose('category',[['','全分類'],...categories.map(k=>[k,k])],'','分類')+btn('navigator','ナビゲーター')+'</div><div id="results"></div>');
 const filter=()=>{
   const q=$('query').value,cat=$('category').value,moves=cat?'':jumpMatches(c,q),found=commands(q,cat);
   $('results').innerHTML=moves+(moves&&found==='該当なし'?'':found);
 };
 $('query').oninput=$('category').onchange=filter;filter();$('query').focus();return
 }
 case 'checks':
   u.reviewTab=v==='requests'?'requests':'reviews';
   dialog('校訂',draftTabs(checkList(c,at)));
   dlg.addEventListener('close',()=>{
     if(c&&!u.stand&&u.workspace==='correct')bindDrafts({root:page,c,u,index:at,db,notice}).catch(fail);
   },{once:true});
   return bindDrafts({root:dlg,c,u,index:at,db,notice});
 case 'draftBatch':return yuiDialog(true);
 case 'check':{
 const list=reviews(c);
 if(!list.length)return notice('要確認の小節はありません');
 if(+v<0)list.reverse();
 const r=list.find(r=>(r.i-at)*+v>0)||list[0];return act('review:'+r.i+':'+r.j)
 }
 case 'review':goto(+v,+i);u.mode='select';u.workspace='correct';u.card=true;if(u.fixing)break;u.palette=true;u.layout='reflow';if(ready)view='overlay';break;
 case 'hearHarmony':{
   const e=focusedEvent(),m=c.measures[at];
   if(!e||e.r||e.drum!=null||e.cue)return notice('発音する主音を選択してください');
   const groups=audition(e,m.chromatic??0,p=>keyAlter(activeFifths(),p));
   if(!groups.length)return notice('コードまたは数字付き低音を入力してください');
   stop();ac??=new AudioContext();
   const token=++seq;
   ac.resume().then(()=>{
     if(token!==seq)return;
     const t=ac.currentTime+.03;
     groups.forEach((group,i)=>group.forEach(p=>synth(ac,voices,t+i*1.1,440*2**((p-69)/12),.95,.18/Math.sqrt(group.length),instruments.find(x=>x.name==='ピアノ'))));
   }).catch(()=>notice('音源を開始できませんでした'));
   return notice(groups.length>1?'コード、続いて低音と指定した音程を鳴らします。':'指定した和声を鳴らします。');
 }
 case 'hear':{
   const first=Math.max(0,at-1),last=Math.min(c.measures.length,at+2);
   const ids=c.measures.slice(first,last).map(m=>m.id);
   if(!u.rehearse?.id){
     u.rehearse={ids};
     render();
   }
   return play(ids)
 }
 case 'pick':
   u.pick=u.pick==null?-1:null;
   u.mode='select';u.workspace='practice';
   if(u.pick!=null){
     if(u.layout==='page'&&!c.measures.some(m=>m.regions.some(r=>r.page===u.page)||m.sampleIndex!=null)){
       u.layout='reflow';view='edit';
     }
     notice('反復の始点と終点の小節を順に押してください。');
   }
   break;
 case 'pickBar':{
   if(u.pick==null)return;
   if(u.pick<0){u.pick=+v;notice('終点の小節を押してください。');break}
   const first=Math.min(u.pick,+v)+1,last=Math.max(u.pick,+v)+1;
   const prior=savedRange(c,practice,first,last);
   return usePlan(prior||selectPlan(c,practice,first,last,{bpm,loop,tick,rate:u.rate,expand:u.expand,afterJump:!!u.afterJump,
     target:u.rehearse?.target??Math.max(100,bpm),step:u.rehearse?.step??4,lead:!!u.rehearse?.lead}));
 }
 case 'usePlan':return usePlan(practice.plans[+v]);
 case 'practicePlan':return practiceDialog({c,prefs:practice,pinned:u.rehearse,start,count,bpm,loop,tick,rate:u.rate,expand:u.expand,afterJump:!!u.afterJump,dialog,choose:(p,stay)=>{
   if(!stay)dlg.close();
   if(p)return usePlan(p);
   u.pick=null;u.rehearse=null;practice.active=null;
   savePractice();
   render();
 }});
 case 'unpin':u.pick=null;u.rehearse=null;practice.active=null;savePractice();break;
 case 'reviewedSource':return edit(()=>{
   const m=c.measures[at];
   if(!outstanding(c,m).length)return;
   reviewAudit(c).seen.push(m.id);
   const ref=c.measures.find(b=>b.recognition)?.recognition;
   if(ref&&m.review?.job===ref.id&&!m.review.changes.length)m.review.decision='kept';
 },false);
 case 'decision':{
   const measure=c.measures[at];
   if(!openReview(measure))return notice('この小節には未決定の提案がありません');
   if(v==='accepted'&&!measure.review.changes.length)return notice('音高の変更候補がありません。原譜を確認してください');
   if(v==='held'&&measure.review.decision==='held')return notice('この小節は保留中です');
   const manual=v==='accepted'&&!!measure.review?.changes[0]?.manualBefore;
   if(manual&&!confirm('第 '+(at+1)+' 小節　'+reviewSummary(measure)+'\nこの音の音高だけを変更しますか？'))return;
   return edit(()=>decide(c,at,v,{confirmManual:manual}),false);
 }
 case 'useFrame':case 'skipFrame':return edit(()=>{
   const m=c.measures[at];
   if(op==='useFrame'&&!m.regions.length)m.regions=m.candidates.map(r=>({...r,manual:true}));
   m.candidates=[];
 },false);
 case 'magnify':{
   const m=c.measures[at],r=m.regions[0]||m.candidates[0]||(m.sampleIndex!=null?paper.sampleBox(m.sampleIndex):null);
   if(!r||!ready)return notice('原譜と枠を先に指定してください。');
   dialog('第 '+(at+1)+' 小節 ・ 原譜ルーペ','<canvas id="zoomBar" style="width:100%"></canvas>'+staff(m.events,m.clef,at,j,true)+btn('map:'+at,'枠を調整'));
   return paper.crop($('zoomBar'),r)
 }
 case 'workspace':endCut();leaveFix();u.route=false;u.lane=1;u.workspace=v;u.pick=null;u.mode='select';u.palette=true;break;
 case 'visible':u.visible=!u.visible;if(!u.visible&&u.workspace==='ink')u.mode='select';break;
 case 'prefix':case 'prefixTime':u[op]=!u[op];break;
 case 'layout':
 // Keep the row open while its own controls are used.
 u.whole=false;u.viewbar=v==='page'?null:viewOpen(u)||null;
 if(v==='page'&&!ready)return notice('先に原譜を追加してください');
 u.layout=v;
 if(v==='page')u.page=c.measures[at].regions[0]?.page||u.page;
 return render(true);
 case 'turn':{
 if(+v>0&&u.page+spread(u)>paper.pages())return;
 u.page=Math.min(paper.pages(),Math.max(1,u.page+Number(v)*spread(u)));
 const index=c.measures.findIndex(m=>m.regions.some(r=>r.page===u.page));
 if(index>=0)reset(index);
 return render(true)
 }
 case 'chooseCols':return dialog('1行の小節数','<div class="row">'+[1,2,3,4,6].map(k=>btn('cols:'+k,k+'小節',u.cols===k)).join('')+'</div>');
 case 'cols':dropCut('bars');u.whole=false;u.auto=v==='auto';u.cols=u.auto?density(innerWidth):+v;if(at>=start+u.cols*u.rows)start=at;persist();break;
 case 'palette':u.mode='select';u.palette=u.workspace!=='correct'||!u.palette;u.workspace='correct';break;
 case 'semi':case 'respell':return edit(()=>transpose(focusedEvent(),+v||0));
 case 'dot':{
 const value=u.mode==='input'?u.duration:n().d;
 const d=printed(value)*(dots(value)?1:1.5);
 if(!types[d])throw Error('音価・連符で付点数を確認してください');
 return act('dur:'+d)
 }
 case 'color':u.color=+v;break;
 case 'thick':u.thick=!u.thick;break;
 case 'removeMark':dlg.close();return edit(()=>c.notes.splice(+v,1));
 case 'size':dropCut(v==='cols'?'bars':'rows');u.whole=false;if(v==='cols')u.auto=false;u[v]=Math.max(1,Math.min(v==='cols'?16:32,u[v]+Number(i)));count=u.rows*u.cols;if(at>=start+count)start=at;persist();break;
 case 'unit':u.unit=v;persist();break;
 case 'yui':return yuiDialog();
 case 'travel':return travel();
 case 'dur':if(c.measures[at].free&&u.mode!=='input')return edit(()=>{
   if(n().tri||n().ratio||n().pair||!Object.hasOwn(types,v))throw Error('通常音の音価を指定してください');
   n().d=Number(v);
 });
 if(u.mode==='input'){u.duration=+v;break}return edit(()=>changeLength(c.bars,at,j,+v,c.meters[at]));
 case 'triplet':{
 if(!n().tri)return edit(()=>addTriplet(c.bars[at],j));
 const first=j-n().tri+1;
 if(c.bars[at].slice(first+1,first+3).some(e=>e.inline))return notice('途中の譜表変更を先に移動してください');
 if(c.bars[at].slice(first,first+3).some(e=>outgoingTie(e)||hasSlur(e)))
   return notice('先にタイとスラーを解除してください');
 if(!confirm('3音を先頭の音または休符にまとめますか？'))return;
 return edit(()=>{j-=n().tri-1;const note={...n(),d:n().d*2};delete note.tri;delete note.tie;c.bars[at].splice(j,3,note)})
 }
 case 'customMeter':{
   const raw=prompt('拍子（例　7/8、3+2+2/8）',c.meters[at]);
   if(raw==null)return;
   const value=raw.normalize('NFKC').replace(/\s/g,'');
   if(!meterLength(value))return notice('分母は1・2・4・8・16・32、分子は8組まで、長さは八分音符64個以内です');
   return act('meter:'+value);
 }
 case 'meter':return edit(()=>{
   const m=c.measures[at],symbol=['common','cut'].includes(v);
   changeMeter(c,at,symbol?v==='common'?'4/4':'2/2':v);
   if(symbol)m.timeSymbol=v;else delete m.timeSymbol;
   j=Math.min(j,c.bars[at].length-1)
 });
 case 'expand':if(toggleRepeatOption('expand'))notice(u.expand?'楽譜の反復を展開します。':'反復展開を解除しました');break;
 case 'repeat':return edit(()=>{const m=c.measures[at];m.routeEdited=true;if(v==='start')m.repeatStart=!m.repeatStart;else{m.repeatEnd=m.repeatEnd?0:2;if(!m.repeatEnd)delete m.repeatAfterJump}});
 case 'rehearsal':{
   const label=prompt('練習番号（80文字以内）',c.measures[at].rehearsal||'');
   if(label===null)return;
   return edit(()=>{c.measures[at].rehearsal=label.trim()})
 }
 case 'courtesy':return edit(()=>{const event=focusedEvent();if(event.r)throw Error('音符を選択してください');event.courtesy=!event.courtesy});
 case 'scale':return act('dur:'+n().d*Number(v));
 case 'quarterTone':return dialog('微分音　半音の半分単位','<div class="row">'+[-1.5,-.5,0,.5,1.5].map(a=>btn('alt:'+a,(a>0?'+':'')+(a*100)+'セント',focusedEvent().a===a)).join('')+'</div>');
 case 'parenthesized':case 'arpeggio':return edit(()=>{
   if(focusedEvent().r||op==='arpeggio'&&!focusedEvent().chord?.length)throw Error(op==='arpeggio'?'和音を選択してください':'音符を選択してください');
   if(op==='parenthesized')focusedEvent().head??='normal';
   if(focusedEvent()[op])delete focusedEvent()[op];else focusedEvent()[op]=true;
 });
 case 'pressure':{
   const value=prompt('強弱記号 '+Object.keys(pressures).join(' '),focusedEvent().dyn||'mf');
   if(value===null)return;
   if(!Object.hasOwn(pressures,value))return notice('一覧から強弱記号を指定してください');
   return act('dyn:'+value);
 }
 case 'hand':return act('words:'+(focusedEvent().words==='m.d.'?'m.s.':'m.d.'));
 case 'positionText':{
   const value=prompt('ポジション（空欄で解除）',focusedEvent().words?.replace(/^Pos\. /,'')??'1');
   if(value!=null)return edit(()=>{if(value)focusedEvent().words='Pos. '+value;else delete focusedEvent().words});
   return;
 }
 case 'wholeRest':return edit(()=>{
   const v=u.lane||1;
   wholeRest(c,at,v,v===1?j:u.laneIndex||0);
   if(v!==1)u.laneIndex=Math.min(u.laneIndex||0,c.measures[at].layers[v].length-1);
 });
 case 'noteNames':case 'repitch':{
   const selected=focusedEvent(),replace=op==='repitch';
   if(!selected||selected.slot||replace&&selected.r)return notice('入力先の音符を選択してください');
   if(selected.chord?.length||selected.tie)return notice('タイ・和音のない音を選択してください');
   dialog(replace?'リピッチ':'音名入力','<p>音価を維持します。オクターブを省略すると近い音を選びます。</p><form id="noteNames"><label class="field">音名<input name="pitch" autocomplete="off" placeholder="C4、F#4、Bb3" required maxlength="3"></label><p role="alert"></p><button class="prime">適用</button></form>');
   const form=$('noteNames');form.elements.pitch.focus();
   form.onsubmit=e=>{
     e.preventDefault();
     const matched=form.elements.pitch.value.normalize('NFKC').trim().match(/^([a-g])([#♯♭b♮]?)([1-8]?)$/i);
     const error=form.querySelector('[role="alert"]');
     if(!matched){error.textContent='A〜G と臨時記号、オクターブを確認してください';return}
     const step='CDEFGAB'.indexOf(matched[1].toUpperCase());
     const p=matched[3]?7*Number(matched[3])+step:selected.p+(step-selected.p%7+10)%7-3;
     if(p<7||p>56){error.textContent='C1〜C8の範囲を指定してください';return}
     const a=matched[2]?({'#':1,'♯':1,'♭':-1,b:-1,B:-1,'♮':0})[matched[2]]:keyAlter(activeFifths(),p);
     dlg.close();edit(()=>{selected.p=p;selected.a=a;selected.r=false});
   };
   return;
 }
 case 'songNotebook':{
   if(!c)return notice('先に曲を開いてください');
   if(!desktop())return notice('曲のノートは自宅PCの奏から綴で開けます');
   const result=await (await post('/vault/notebook',JSON.stringify({id:c.id}))).json();
   return notice(result.opened?'曲のノートを綴に渡しました':'綴の実行ファイルを確認してください');
 }
 case 'insertMode':
   if(u.lane>1)return notice('挿入は声部1で使えます');
   u.insert=!(u.mode==='input'&&u.insert);u.mode=u.insert?'input':'select';
   if(u.insert){u.duration=n().d;view='edit'}
   notice(u.insert?'挿入モード ・ 小節末の休符を使います':'挿入モードを解除しました');break;
 case 'duplicate':return edit(()=>{
   if(u.lane>1)throw Error('声部1で選択してください');
   const range=selection(c.bars,u.rangeId,n());
   j=duplicateSelection(c.bars[at],range.length?range:[n()],c.meters[at]);u.rangeId=null;
 });
 case 'concertPitch':
   if(!u.concert)concertSheet(c);
   u.concert=!u.concert;view='edit';u.layout='reflow';
   notice(u.concert?'実音表示 ・ 入力は記譜音で行います':'記譜音表示');break;
 case 'ambitus':return instrumentRange({c,at,dialog,dlg,edit:fn=>edit(fn,true,false),current:()=>c});
 case 'transposition':{
   const value=prompt('選択音または選択範囲を移調（半音数、±1〜48）','2');
   if(value===null)return;
   return edit(()=>{const range=u.lane>1?[]:selection(c.bars,u.rangeId,n());
     shiftPitch(range.length?range:[focusedEvent()].filter(Boolean),Number(value))});
 }
 case 'chooseKey':{
   const key=prompt('調号の数（♭ は負、♯ は正、−7〜7）',c.measures[at].fifths??0);
   if(key==null)return;
   if(!/^[+-]?[0-7]$/.test(key.trim()))return notice('−7〜7の整数で指定してください');
   return act('key:'+Number(key));
 }
 case 'atonal':return edit(()=>{const m=c.measures[at];m.fifths=0;m.atonal=true});
 case 'fingeringInk':
   u.group='self';u.workspace='ink';u.visible=true;
   return dialog('運指を選び、楽譜に書き込む','<div class="row">'+[0,1,2,3,4,5,6,7].map(s=>btn('stamp:'+s,s)).join('')+'</div>');
 case 'format':{
   const label={above:'上の余白',below:'下の余白',fixed:'段下の固定間隔',horizontal:'左の空き幅',vertical:'上の空き高さ',caption:'段の見出し',scale:'小節の幅（%）'}[v];
   const value=label?prompt(label+'（空欄で解除）',c.measures[at].format?.[v]??(v==='scale'?110:v==='caption'?'':24)):'';
   if(value===null)return;
   u.layout='reflow';if(view==='source')view='edit';
   return edit(()=>setFormat(c.measures[at],v,value.trim()));
 }
 case 'prall':return dialog('プラルの開始音','<div class="row">'+btn('detail:ornament:up','下から上行')+btn('detail:ornament:down','上から下行')+'</div>');
 case 'chooseLine':return dialog('選択音に線を付ける','<div class="row">'+btn('detail:line:plain','直線')+btn('detail:line:arrow','矢印')+'</div>');
 case 'changeVoice':{
   dialog('この音から楽器を変更','<form id="changeInstrument"><select id="targetVoice"><option value="">変更を解除</option>'+toneOptions(instruments.find(t=>t.name===focusedEvent()?.soundName)??u.tone)+'</select><button>適用</button></form>');
   $('changeInstrument').onsubmit=e=>{e.preventDefault();const sound=$('targetVoice').value;dlg.close();edit(()=>{
     const t=focusedEvent();if(!t||t.r||u.lane>1)throw Error('声部1の音符を選択してください');
     if(sound)t.soundName=sound;else delete t.soundName;
   })};return;
 }
 case 'annotation':case 'effect':case 'detail':case 'afterGrace':{
   const t=focusedEvent();
   if(!t||t.r)return notice('音符を選択してください');
   if(u.lane>1&&['curve','systemText','systemLine'].includes(v))return notice('段全体の指定は声部1で行います');
   const key=op==='effect'?'effect':op==='afterGrace'?'afterGrace':v;
   if(!detailKeys.includes(key))return;
   const label={harmony:'コード（例 C/E、F#m7、Bbmaj7、Dm7b5）',figures:'低音上の音程（例 6 4、#6 n4）',staffLine:'譜表の指示',systemLine:'段の指示',systemText:'段テキスト'}[key];
   const value=op==='annotation'?prompt(label+'（空欄で解除）',t[key]??''):op==='effect'?v:i??true;
   if(value===null)return;
   if(view==='source')view='both';
   return edit(()=>{
     const clear=op==='annotation'?!value.trim():t[key]===value;
     const note=t;
     if(clear)delete note[key];else note[key]=op==='annotation'?value.trim():value;
     if(key==='afterGrace'){
       if(clear){delete note.grace;delete note.graceType;delete note.longGrace}
       else{note.grace=note.p===7?1:-1;note.graceType='eighth';note.longGrace=false}
     }
     if(note.short&&[note.art,...note.extraArts??[]].includes('staccatissimo')||note.ornament==='trill'&&[note.art,...note.extraArts??[]].includes('trill')||note.ornament==='picking'&&note.tremolo)throw Error('同じ記号がすでにあります');
     if(!validDetails(note))throw Error(label??'記号の指定を確認してください');
   });
 }
 case 'flipStem':return edit(()=>{
   const e=focusedEvent();
   if(!e||e.r||e.d>=8)throw Error('符幹のある音符を選択してください');
   const up=e.stem?e.stem==='up':e.p-baseLine(c.measures[at])<4;
   e.stem=up?'down':'up';
 });
 case 'metric':return edit(()=>{
   const e=focusedEvent();delete e.tempo;delete e.unit;delete e.dottedBeat;
   if(e.metric===v)delete e.metric;else e.metric=v;
 });
 case 'pulse':return edit(()=>{
   const e=focusedEvent();delete e.metric;e.tempo=80*beatUnits[v]*(+i?1.5:1);
   if(v==='quarter'&&!+i){delete e.unit;delete e.dottedBeat}
   else{e.unit=v;e.dottedBeat=!!+i}
 });
 case 'tech':return edit(()=>{
   if(focusedEvent().r)throw Error('音符を選択してください');
   if(focusedEvent().tech===v)delete focusedEvent().tech;else focusedEvent().tech=v;
 });
 case 'freeTime':return edit(()=>freeTime(c.measures[at]));
 case 'inline':
   return inlineDialog({m:c.measures[at],v:u.lane||1,j:u.lane>1?u.laneIndex||0:j,dlg,dialog,edit});
 case 'portamento':return edit(()=>portamento(selectedVoice(),at,focusedEvent()));
 case 'ossia':return ossiaDialog();
 case 'playingTech':return playingDialog({e:focusedEvent(),events:selectedVoice()[at],following:selectedVoice()[at+1]?.[0],dlg,dialog,edit});
 case 'graceRun':{
   const e=focusedEvent();
   if(!e||e.r||e.drum!=null||e.pair)return notice('装飾する主音を選択してください');
   dialog('前打音・後打音','<form id="graces"><p>演奏する順に音名と音価を入力します。例　D4/16 C#4/8長　（長を付けると長前打音）</p><p>8・16・32分、♯・♭・重変化記号、同音を指定できます。前後合わせて8音まで。空欄で解除します。</p>'+
     [false,true].map(after=>'<label class="field">'+(after?'後打音':'前打音')+'<input name="'+(after?'tail':'lead')+'" value="'+esc(graceText(e,after))+'" maxlength="112"></label>').join('')+
     '<p role="alert"></p><button class="prime">適用</button></form>');
   const form=$('graces');
   form.onsubmit=ev=>{
     ev.preventDefault();
     try{
       const notes=[...parseGraceText(form.elements.lead.value,false),...parseGraceText(form.elements.tail.value,true)];
       putGraces({...e},notes);
       if(e!==focusedEvent())throw Error('主音を選び直してください');
       dlg.close();edit(()=>putGraces(e,notes));
     }catch(error){form.querySelector('[role=alert]').textContent=error.message}
   };
   return;
 }
 case 'appoggiatura':return edit(()=>{
   if(focusedEvent().r)throw Error('主音を選択してください');
   delete focusedEvent().afterGrace;focusedEvent().grace=focusedEvent().grace||(focusedEvent().p===56?-1:1);focusedEvent().graceType=v;focusedEvent().longGrace=i==='long';
 });
 case 'fermata':return edit(()=>{
   const e=focusedEvent();if(!marksOf(e).includes('fermata')){
     if(!e.art)e.art='fermata';else (e.extraArts??=[]).push('fermata');
   }
   e.fermataShape=v;
 });
 case 'addInterval':{
   const degree=prompt('追加する音程（2〜8度）','3');
   if(degree&&/^[2-8]$/.test(degree))return act('chord:'+degree);return;
 }
 case 'cue':return edit(()=>{
   const rows=selectedVoice(),e=focusedEvent();
   toggleCues(rows,u.rangeId?selection(rows,u.rangeId,e):[e]);
 });
 case 'head':case 'string':return edit(()=>{if(focusedEvent().r)throw Error('音符を選択してください');const value=op==='string'?+v:v;if(focusedEvent()[op]===value)delete focusedEvent()[op];else focusedEvent()[op]=value});
 case 'words':case 'lyric':case 'tempoMark':case 'fret':{
   const field=op==='tempoMark'?'tempo':op;
   const value=v??prompt(({words:'譜表テキスト',lyric:'歌詞',tempo:'四分音符の速度 20〜360',fret:'フレット 0〜36'})[field],focusedEvent()[field]??'');
   if(value==null)return;
   return edit(()=>{
     if(field==='tempo'){delete focusedEvent().metric;delete focusedEvent().unit;delete focusedEvent().dottedBeat}
     if(!value||focusedEvent()[field]===value)delete focusedEvent()[field];
     else focusedEvent()[field]=['fret','tempo'].includes(field)?Number(value):value;
   });
 }
 case 'break':return edit(()=>{
   const m=c.measures[at];
   if(m.breakBefore===v&&(m.breakManual||u.sourceBreaks)){delete m.breakBefore;delete m.breakManual}
   else{m.breakBefore=v;m.breakManual=true}
   m.routeEdited=true;
 });
 case 'barline':return edit(()=>{
   const m=c.measures[at],key='barline';
   if(m[key]===v)delete m[key];else m[key]=v;
   m.routeEdited=true;
 });
 case 'key':return edit(()=>{delete c.measures[at].atonal;c.measures[at].fifths=+v});
 case 'chord':return edit(()=>{
   const root=focusedEvent();
   if(root.r)throw Error('先に音符を選択してください');
   const delta=/^[a-g]$/.test(v)?('cdefgab'.indexOf(v)-root.p%7+7)%7||7:Number(v)-1;
   const p=root.p+delta;
   if(p>56||p<7||delta===0)throw Error('選択した音域を確認してください');
   if(!root.chord)root.chord=[];
   const index=root.chord.findIndex(t=>t.p===p);
   if(root.chord[index]?.slur)throw Error('先に構成音のスラーを解除してください');
   if(index>=0)root.chord.splice(index,1);
   else root.chord.push({p,a:keyAlter(activeFifths(),p)});
   if(!root.chord.length)delete root.chord;
 });
 case 'clearChord':return edit(()=>{
   if(focusedEvent().chord?.some(t=>t.slur))throw Error('先に構成音のスラーを解除してください');
   delete focusedEvent().chord;
 });
 case 'bars':return dialog('第 '+(at+1)+' 小節','<p>表示順の番号を使います。印刷番号と既存の小節 ID は保持します。</p><div class="row">'+btn('insert','前に挿入')+btn('insertAfter','後ろに挿入')+btn('insertMany','数を決めて挿入')+btn('removeBar','小節を削除')+btn('split','選択音の手前で分割')+btn('join','次の小節と結合')+'</div><h3>同じ曲の中で音符・休符をコピー</h3><div class="row">'+btn('copy','この小節')+btn('copyRange','ここから範囲を指定')+btn('paste','ここに貼り付け')+'</div>');
 case 'fold':u.openRests=!u.openRests;break;
 case 'restGroup':{
   const head=restStart(c,at),first=head<0?at:head,group=c.measures[first].restSpan;
   dialog('長休符（指定小節休み）','<form id="restGroup"><label class="field">第 '+(first+1)+' 小節からの休み<input id="restCount" type="number" min="2" max="512" required value="'+(group||2)+'"></label><p>既存の休みをまとめても小節数は変わりません。挿入すると、選択位置の前に指定した数の空小節を追加します。音符や書き込みは残ります。</p><div class="row"><button value="group" class="prime">既存の休みをまとめる</button><button value="add">休みを挿入</button>'+(group?'<button value="clear" formnovalidate>まとめを解除</button>':'')+'</div></form>');
   $('restGroup').onsubmit=e=>{
     e.preventDefault();
     const size=+$('restCount').value,mode=e.submitter?.value;
     dlg.close();
     edit(()=>{
       if(mode==='clear'){delete c.measures[first].restSpan;return}
       if(!Number.isInteger(size)||size<2||size>512)throw Error('2〜512 小節で指定してください。');
       if(mode==='add'){
         if(size+c.measures.length>512)throw Error('追加すると512小節を超えます。');
         const base=Number(c.measures[0].number);
         const sequential=[0,1].includes(base)&&c.measures.every((m,k)=>m.number===String(k+base));
         for(let k=0;k<size;k++)insertEmpty(c,first+k);
         if(sequential)c.measures.forEach((m,k)=>m.number=String(k+base));
       }else if(first+size>c.measures.length||c.measures.slice(first+1,first+size).some(m=>m.restSpan)){
         throw Error('他の長休符または曲末を越えます。追加する場合は「休みを挿入」を選択してください。');
       }
       c.measures[first].restSpan=size;
       u.openRests=false;u.layout='reflow';if(view==='source')view='edit';goto(first,0);
     });
   };
   return;
 }
 case 'insert':return edit(()=>{insertBlank(c,at);goto(at,0)});
 case 'insertAfter':return edit(()=>{const next=afterRest(at);insertBlank(c,next);goto(next,0)});
 case 'insertMany':{
   dialog('空の小節を差し込む','<form id="blankForm"><p>第 '+(at+1)+' 小節の前か後ろに、休符だけの小節を追加します。書き込みと原譜の枠は元の小節に残ります。</p><label class="field">小節数<input name="count" type="number" min="1" max="64" value="1" required></label><div class="row"><button value="before">前に差し込む</button><button class="prime" value="after">後ろに差し込む</button></div></form>');
   $('blankForm').onsubmit=e=>{
     e.preventDefault();
     const count=+e.target.elements.count.value,pos=e.submitter?.value==='before'?at:afterRest(at);
     dlg.close();edit(()=>{insertBlank(c,pos,count);goto(pos,0)});
   };
   return;
 }
 case 'fitTuplet':{
   const row=selectedVoice(),current=focusedEvent(),range=u.rangeId?selection(row,u.rangeId,current):[];
   if(!current||current.slot)return notice('音符を選択してください');
   return fitDialog({bar:row[at],range,at,voice:u.lane||1,dialog,dlg,apply:(change,first)=>edit(()=>{
     change();u.rangeId=null;
     if(u.lane>1)u.laneIndex=first;else j=first;
   })});
 }
 case 'removeBar':return act('dropBars:'+at+':'+at);
 case 'split':return act('splitBar:'+at);
 case 'join':return act('joinBars:'+at+':'+(at+1));
 case 'fixView':if(u.fixing)leaveFix();else enterFix();tab='desk';return render(true);
 case 'fixCols':u.cols=Math.min(8,Math.max(1,u.cols+Number(v)));try{localStorage.setItem('kanade-fix-cols',u.cols)}catch{}return render(true);
 case 'fixPlay':return playing?stop():play(c.measures.slice(start,start+count).map(m=>m.id));
 case 'barMode':u.strip=!u.strip;u.picks=null;if(u.strip&&u.layout==='page'){u.layout='reflow';if(view==='source')view=ready?'overlay':'edit'}break;
 case 'bar':{
   const i=+v,p=u.picks;
   // First press picks one, the next one stretches the choice to it.
   u.picks=!p||p[1]>p[0]?[i,i]:p[0]===i?null:[Math.min(i,p[0]),Math.max(i,p[0])];
   if(u.picks){at=u.picks[0];j=0;u.rangeId=null;u.fix='bars';u.card=true}
   break;
 }
 case 'pickClear':u.picks=null;break;
 case 'issue':goto(+v,0);u.lane=1;u.rangeId=u.picks=null;u.card=true;u.fix=null;u.mode='select';if(!roomy()&&!u.fixing)enterFix();break;
 case 'issueClose':u.card=false;u.fix=u.picks=null;break;
 case 'fix':
   if(v==='frame')return act('frames:'+at);
   u.fix=v==='check'||!u.fixing&&u.fix===v?null:v;u.picks=null;
   if(v==='notes'&&!u.fixing)u.family=0;
   if(v==='signs'&&u.family===11)u.family=4;
   if(['notes','signs'].includes(v)){u.palette=true;u.folded=false;u.mode='select';u.freshFamily=true}
   break;
 case 'settle':{
   const p=pendingChecks(c).find(p=>p.i===at),old=at,last=undo.at(-1);
   if(!p)return notice('この小節の確認は済んでいます');
   const manual=v==='accept'&&!!p.pitch?.manualBefore;
   if(manual&&!confirm('手で直した音です。この音の音高を提案どおりに変えますか？'))return;
   edit(()=>settleCheck(c,old,{accept:v==='accept',confirmManual:manual}),false);
   if(undo.at(-1)===last)return;
   const rest=pendingChecks(c).filter(p=>!p.request),next=rest.find(p=>p.i>old)??rest[0];
   // The same tools stay open for the next measure.
   u.picks=null;if(!u.fixing)u.fix=null;if(next)goto(next.i,0);
   notice('第 '+(old+1)+' 小節を確定しました。'+(rest.length?'残り '+rest.length:'確認はすべて済みました'));break;
 }
 case 'memoBar':{
   const i=+v;
   dialog('第 '+(i+1)+' 小節の直し方','<form id="memoForm"><p>あとで自分が直すときや、結・Claude Code・Codex に頼むときに使います。</p><textarea id="memoText" rows="3" maxlength="240" placeholder="例　2拍目はミ♭。最後の2つは8分音符でタイ">'+esc(c.measures[i].request??'')+'</textarea><p class="row"><button class="prime">メモして保留</button></p></form>');
   $('memoText').focus();
   $('memoForm').onsubmit=e=>{
     e.preventDefault();const text=$('memoText').value;dlg.close();
     edit(()=>setRequest(c,i,text),false);
     const rest=pendingChecks(c).filter(p=>!p.request),next=rest.find(p=>p.i>i)??rest[0];
     if(text.trim()&&next){if(!u.fixing)u.fix=null;goto(next.i,0);render()}
     notice(text.trim()?'第 '+(i+1)+' 小節をメモ付きで保留しました。':'メモを消しました。');
   };
   return;
 }
 case 'splitBar':case 'joinBars':{
   const a=+v,z=op==='splitBar'?a:+i,why=Array.from({length:z-a+1},(_,k)=>locked(c,a+k)).find(Boolean);
   if(a<0||z>=c.measures.length)return notice('隣の小節がありません');
   if(why)return notice(why);
   dialog(op==='splitBar'?'小節を分ける':'小節をまとめる','<div class="bar-host"></div>');dlg.className='bar-dialog';
   const options={c,reader:ready&&c.file?paper:null,cancel:()=>dlg.close(),apply:change=>{
     const last=undo.at(-1);dlg.close();
     edit(()=>{change(c);u.picks=null;goto(a,0)});
     if(undo.at(-1)!==last)notice(op==='splitBar'?'2つに分けました。「↶」で戻せます。':'1つにまとめました。「↶」で戻せます。');
   }};
   const host=dlg.querySelector('.bar-host');
   return op==='splitBar'?splitPanel(host,{...options,i:a}):joinPanel(host,{...options,first:a,last:z});
 }
 case 'blankAt':{
   const pos=Math.min(c.measures.length,Math.max(0,+v)),last=undo.at(-1);
   edit(()=>{insertBlank(c,pos);u.picks=null;u.fix='notes';goto(pos,0)});
   if(undo.at(-1)!==last)notice('第 '+(pos+1)+' 小節として空の小節を入れました。'+(u.canFrame?'原譜に場所があれば「原譜の枠」で枠を付けられます。':''));
   return;
 }
 case 'dropBars':{
   const a=+v,z=+i,text='第 '+(a+1)+(z>a?'〜'+(z+1):'')+' 小節';
   if(!confirm(text+'を削除しますか？ 「↶」で戻せます。'))return;
   return edit(()=>{removeBars(c,a,z);u.picks=null;goto(Math.min(a,c.measures.length-1),0)});
 }
 case 'restCount':{
   const head=restStart(c,+v),now=head<0?1:c.measures[head].restSpan,text=prompt('何小節の休みですか（1〜512）',String(now));
   if(text==null)return;
   return edit(()=>{setRest(c,head<0?+v:head,Number(text));goto(head<0?+v:head,0)});
 }
 case 'frames':{
   if(!u.canFrame)return notice(ready?'練習見本の枠は「表示」の「枠を調整」で直せます':'先に原譜（PDF・画像）を追加してください');
   const i=v===undefined?at:+v;
   return frameEditor({c,at:i,page:u.layout==='page'?u.page:0,reader:paper,dialog,dlg,notice,save:(next,first)=>{
     const last=undo.at(-1);dlg.close();
     edit(()=>{c.measures=next.measures;c.notes=next.notes;if(next.skips)c.skips=next.skips;else delete c.skips;goto(Math.min(first??i,c.measures.length-1),0)});
     if(undo.at(-1)!==last)notice('原譜の枠を保存しました。「↶」で戻せます。');
   }});
 }
 case 'align':{
   if(!u.canFrame)return notice(ready?'原譜のある曲で使えます':'先に原譜（PDF・画像）を追加してください');
   return alignDialog({c,at,picks:u.picks,reader:paper,dialog,dlg,busy:['waiting','running'].includes(jobInfo(c)?.state),
     go:i=>{dlg.close();goto(i,0);u.picks=null;u.card=true;render(true)},
     apply:(change,count)=>{
       const last=undo.at(-1);dlg.close();
       // Positions are no correction by hand, so no note is marked as one.
       edit(()=>{change(c);u.picks=null},false);
       if(undo.at(-1)!==last)notice(count?count+' 小節の音符を原譜の位置に合わせました。「取消」で戻せます。':'音の長さで並べ直しました。「取消」で戻せます。');
     }});
 }
 case 'jobs':return jobList({items,dialog,dlg,refresh:()=>refreshJobLabels(items,originals,true),hasSource:x=>originals.list(x).some(m=>x.sourceId?m.version===x.sourceId:m.kind==='musicxml'||m.kind==='mxl')});
 case 'copy':case 'copyRange':{
   const end=op==='copy'?at+1:prompt('最後の小節（'+(at+1)+'〜'+c.measures.length+'）',String(at+1));
   if(end===null)return;
   copied=copyRange(c,at,Number(end));return notice(copied.events.length+' 小節をコピーしました。')
 }
 case 'paste':{
   if(copied?.song!==c.id)throw Error('この曲の小節をコピーしてください');
   if(confirm('ここから '+copied.events.length+' 小節の音と休符を置き換えますか？'))return edit(()=>{pasteRange(c,at,copied);goto(at,0)});
   return;
 }
 case 'staffClef':case 'clef':return edit(()=>setClef(c.measures[at],op==='staffClef'?v:+v?'F':'G'));
 case 'tie':return edit(()=>{n().tie=!n().tie;spans(c.bars)});
 case 'slur':return slur();
 case 'grace':case 'dyn':case 'art':case 'bow':case 'finger':case 'wedge':return edit(()=>{
 if(focusedEvent().r&&op!=='dyn'&&op!=='wedge')throw Error('音符を選択してください');
 if(op==='art'){
   const marks=marksOf(focusedEvent());
   const add=v.split(',');
   const next=add.every(mark=>marks.includes(mark))?marks.filter(mark=>!add.includes(mark)):[...new Set([...marks,...add])];
   if(!next.includes('fermata'))delete focusedEvent().fermataShape;
   focusedEvent().art=next.shift()||'';
   if(next.length)focusedEvent().extraArts=next;else delete focusedEvent().extraArts;
   return
 }
 if(op==='grace'){delete focusedEvent().afterGrace;delete focusedEvent().longGrace;delete focusedEvent().graceType}
 const value=op==='grace'?+v:v;focusedEvent()[op]=focusedEvent()[op]===value?(op==='grace'?0:''):value
 });
 case 'metadata':return settings(false,x);
 case 'attachHere':if(c!==x&&!await activate(x))return;tab='desk';render();return attach(0);
 case 'organize':case 'delete':case 'trash':case 'recover':case 'purge':case 'eraseCloud':case 'republish':case 'checkRemoved':
   try{await library.action(op,v)}finally{if(tab==='shelf')render()}
   if(op==='purge'||op==='recover')return dlg.open?undefined:library.action('trash');
   return;
 case 'new':case 'meta':return settings(op==='new');
 case 'view':
 if(v!=='edit'&&!ready)return notice('先に原譜を追加してください');
 view=v;if(v==='source'&&u.mode==='input')u.mode='select';break;
 case 'map':return ready&&(c.file||c.ref?.[c.measures[+v].sampleIndex])?map(+v):attach(+v);
 case 'pdf':return attach(0,true);
 case 'receive':return bringIn();
 case 'file':return attach(v===undefined?at:+v);
 case 'prev':case 'next':if(u.whole)return;{
   const dir=op==='prev'?-1:1;
   if(u.flow==='scroll'&&u.layout!=='page'){const pane=page.querySelector('.folio');pane.scrollBy({top:dir*pane.clientHeight*.85,behavior:'smooth'});return}
   if(u.layout==='page')return act('turn:'+dir);
   const next=pageStart(dir);if(next==null)return;
   reset(next);break;
 }
 case 'undo':return swap(undo,redo);
 case 'redo':return swap(redo,undo);
 case 'pitch':return edit(()=>{prepareRest();const note=focusedEvent();note.p=Math.max(7,fit(note.p+Number(v),56));note.r=false});
 case 'alt':return edit(()=>{prepareRest();const note=focusedEvent();note.r=false;note.a=+v});
 case 'rest':return edit(()=>{prepareRest();n().r=!n().r;n().finger=n().art=n().bow='';n().grace=n().a=0;delete n().courtesy;delete n().tremolo;delete n().roll;delete n().graces;delete n().chord;delete n().extraArts;for(const key of [...techniqueKeys,...detailKeys.filter(k=>!['curve','curvePhase'].includes(k)),'artSide','stem','tech','arpeggio','parenthesized','graceType','longGrace','fermataShape','head','string','fret','drum','cue','beam'])delete n()[key]});
 case 'append':if(c.bars.length>=512)throw Error('512小節が上限です');return edit(()=>{insertBlank(c,c.bars.length);reset(c.bars.length-1)});
 case 'parts':return partDialog({c,io,originals,dialog,at,stop});
 case 'export':return exportMusic(c,io,originals);
 case 'muse':return musicDialog({c,at,io,originals,dialog,edit});
 case 'open':if(x===c&&!opening){tab='desk';break}return activate(x);
 case 'close':return dlg.close();
 case 'peek':return peek(x);
 case 'clear':filters=['','',''];filterText='';break;
 case 'retarget':{
 const m=x.notes[+i],bar=x.measures[resolveMark(x,m).at];
 const answer=prompt('メモを付ける音の番号（1〜'+bar.events.length+'）');
 if(answer===null)return;
 const note=bar.events[Number(answer)-1];if(!note)throw Error('音の番号を確認してください');
 const assign=()=>{m.noteId=note.id;delete m.needsTarget};
 if(x!==c){if(!await activate(x))return;tab='book'}
 return edit(assign)
 }
 case 'recall':{
 const m=x.notes[+i],p=resolveMark(x,m);if(!await activate(x))return;u.group=m.group??'self';u.visible=true;bpm=m.bpm;
 if(m.page){if(!ready)return notice('このページの原譜を追加してください');u.layout='page';u.page=m.page;view='source'}
 else{reset(p.at);j=Math.max(0,p.j);view=m.layer==='source'&&ready?'source':'edit';u.layout='reflow'}
 break}
 case 'del':if(confirm('メモを削除しますか？')){if(x===c)return edit(()=>x.notes.splice(+i,1));x.notes.splice(+i,1);save(x)}break;
 case 'detach':if(confirm('端末の原譜コピーを削除します。枠・編集譜・メモは残り、同じ原譜を選び直せます。')){
 await originals.removable(x);
 const next=hydrate({...x,file:null});await io((s,f)=>{originals.guardSong(s,x.id);s.put(record(next),x.id);f.delete(x.id)});Object.assign(x,next);originals.remember(x);
 if(x===c){paper.drop();ready=false;undo=[];redo=[];view='edit';u.layout='reflow'}
 }break;

 }
 render();
}
function fail(e){stop();notice(e.message||'処理を完了できませんでした')}
let opener=null;
dlg.onclose=()=>{
 if(dlg.open)return;
 dlg.replaceChildren();
 // The button that opened it may have been drawn anew in the meantime.
 if(opener&&document.activeElement===document.body)document.querySelector('#top [data-do="'+opener+'"],#screen [data-do="'+opener+'"]')?.focus({preventScroll:true});
 opener=null;
};
scoreGestures(document,{
 active:()=>!!c&&u.workspace==='correct'&&u.mode==='select'&&(u.lane||1)===1&&!u.stand&&!dlg.open&&!u.from,
 note:(a,b)=>c.bars[a]?.[b],selected:(a,b)=>at===a&&j===b||!!u.rangeId&&selection(c.bars,u.rangeId,n()).includes(c.bars[a]?.[b]),
 label:(e,delta)=>{const t=copy(e);for(let k=0;k<Math.abs(delta);k++)transpose(t,Math.sign(delta));return name(t)},
 select:(a,b)=>{u.rangeId=null;goto(a,b)},move:delta=>act('pitchBy:'+delta).catch(fail),refresh:()=>render()});
let dragAnchor;
 document.addEventListener('pointerdown',e=>{
   dragAnchor=null;
   if(e.pointerType!=='mouse'||e.button!==0||!c||u.mode!=='select'||u.workspace!=='correct'||u.lane!==1||dlg.open)return;
   const hit=e.target.closest('rect.hit[data-do^="select:"]');
   if(hit)dragAnchor={x:e.clientX,hit};
 });
 document.addEventListener('pointerup',e=>{
   const previous=dragAnchor;dragAnchor=null;
   if(!previous||Math.abs(e.clientX-previous.x)<8||!previous.hit.isConnected)return;
   const end=document.elementFromPoint(e.clientX,e.clientY)?.closest('rect.hit[data-do^="select:"]');
   if(!end||end===previous.hit)return;
   const [,i,j]=previous.hit.dataset.do.split(':');
   u.rangeId=c.bars[i][j].id;u.from=null;act(end.dataset.do).catch(fail);
 });
 document.onclick=e=>{
 const b=e.target.closest('[data-page],[data-do]');if(!b)return;
 if(dlg.contains(b)&&(stays(dlg.now?.op,b.dataset.do)||swaps(dlg.now?.op,b.dataset.do))){stayIn(b,b.dataset.do);return}
 if(b.dataset.do==='goBack'){const now=dlg.now;dlg.close();dlg.now=now;back();return}
 follow(b);
 if(dlg.contains(b))dlg.close();
 else opener=b.matches(':focus-visible')?b.dataset.do:null;
 if(e.shiftKey&&!u.rangeId&&(b.dataset.do?.startsWith('select:')||b.dataset.do?.startsWith('laneSelect:')||b.dataset.do?.startsWith('laneAt:')))u.rangeId=focusedEvent()?.id;
 act(b.dataset.do).catch(fail);
};
document.onkeydown=e=>{
 if(u.stand){
   if(dlg.open){if(e.key==='Enter')e.preventDefault();return}
   const flip=({ArrowLeft:'prev',ArrowRight:'next',PageUp:'prev',PageDown:'next',' ':'next'})[e.key];
   if(flip){e.preventDefault();act(flip).catch(fail)}
   return;
 }
 if(e.target.matches('rect[data-do]')&&['Enter',' '].includes(e.key)){e.preventDefault();act(e.target.dataset.do).catch(fail);return}
 if(!c||opening||tab!=='desk'||page.inert||dlg.open||e.target.closest('input,select,textarea,.route-panel')||e.isComposing)return;
 const key=e.key.toLowerCase(),mod=e.metaKey||e.ctrlKey;
 if(e.shiftKey&&u.lane>1&&['ArrowRight','ArrowLeft'].includes(e.key)){
   e.preventDefault();u.rangeId??=focusedEvent()?.id;u.mode='select';u.from=null;
   act(e.key==='ArrowRight'?'step:1':'step:-1').catch(fail);return;
 }
 if(e.shiftKey&&u.lane===1&&['ArrowRight','ArrowLeft'].includes(e.key)){
   e.preventDefault();u.rangeId??=n().id;u.mode='select';u.from=null;stepBy(e.key==='ArrowRight'?1:-1);render();return;
 }
 const cmd=shortcut(e);pending={op:cmd,trail:[]};
 if(key==='escape'){const idle=!u.rangeId&&!u.picks&&u.mode==='select'&&!u.from&&!u.laneSlur;if(u.fixing&&idle)leaveFix();else if(idle&&u.workspace==='correct'&&viewOpen(u))u.viewbar=false;u.picks=null;u.rangeId=null;u.mode='select';u.pick=null;u.from=null;render();return}
 if(cmd){e.preventDefault();act(cmd).catch(fail);return}
 if(!mod&&u.mode==='input'&&/^[a-g]$/.test(key)){
 const p=focusedEvent()?.p??30,delta=('cdefgab'.indexOf(key)-p%7+10)%7-3;
 e.preventDefault();enterPitch(p+delta,true)
 }
};
page.oninput=e=>{

 if(e.target.id==='filterText'){filterText=e.target.value;filterShelf();return}
 if(e.target.id==='opacity'){u.opacity=+e.target.value;page.querySelector('.studio').style.setProperty('--opacity',u.opacity/100)}
 if(e.target.id==='speed'){bpm=+e.target.value;$('tempo').textContent='♩ = '+bpm}
};
page.onchange=e=>{
 const {id,value}=e.target;
 // The shelf of pieces draws itself. Drawn anew here, it would swallow the press that ended the typing.
 if(id==='filterText'||id==='findPiece'||e.target.closest('.kp,.shelf-look,.draft-editor,.visit,.route-seek'))return;
 if(id==='speed'){tempo(+value)?.catch(fail);return}

 stop();
 if(id.startsWith('filter'))filters[+id.at(-1)]=value;

 if(id==='mark')return act('jumpTo:'+value);
 if(id==='jump'){reset(fit(+value-1,c.bars.length-1));goto(at,0)}


 render();
};
async function init(){
 let first=false;
 await startRole();
 try{
 db=await openLibrary();
 await loadTags(db).catch(()=>setTimeout(()=>notice('タグを読み込めませんでした。曲はそのまま使えます。'),0));
 await originals.load();
 items=await loadLibrary(db,n=>setTimeout(()=>notice(n+' 曲を読み込めませんでした。元のデータは端末に残しています。'),0));
 items.forEach(originals.remember);items=await library.load(items);
 if(!asked())await firstRun({db});
 if(!items.length&&!localStorage.getItem('ka-welcome')&&!travelling()){
 first=true;
 items=[0,1,2].map(demo);
 await io(s=>{for(const x of items)s.add(record(x),x.id)});items.forEach(originals.remember);localStorage.setItem('ka-welcome','1');
 }
 }catch{db=null;items=[demo(0)];notice('保存データを開けません。元のデータを残し、一時モードで起動しました。')}
 if(db){
   const reconnect=()=>{library.check();refreshJobLabels(items,originals)};
   onLogin(()=>{reconnect();if(tab==='shelf')render()});
   addEventListener('online',reconnect);
   startInk(db);
   // One question to the cloud decides which of these run (pace.mjs). What only waits
   // on this device is looked for here, without asking the cloud.
   const quiet=f=>()=>f().catch(()=>{}),every=(ms,f)=>setInterval(()=>{if(signedIn()&&Date.now()>rest.until)f()},ms),again=()=>{if(tab!=='shelf')return;if(shelfKind==='score')render();else freshPieces?.draw()};
   onSift(again);onTags(again);onAbout(()=>tab==='sync'?freshSync?.():tab==='shelf'&&shelfKind==='compose'&&freshPieces?.());
   onNews(['tags'],()=>syncTags());onNews(['ink'],()=>syncInk());onNews(['about'],()=>syncAbout(db,true));onNews(['asks'],()=>desktop()&&host()?serveAsks():lookAsks());
   every(60000,()=>{syncTags(true);syncInk(true);passDecides()});if(desktop())every(20000,()=>{if(host())syncAbout(db)});
   document.addEventListener('visibilitychange',()=>{if(!document.hidden)reconnect()});
   setInterval(()=>{if(tab==='shelf'||dlg.open&&dlg.now?.op==='jobs')refreshJobLabels(items,originals)},20000);
   if(desktop()){setInterval(()=>shareJobs(db,items,originals),20000);onLogin(()=>setTimeout(()=>shareJobs(db,items,originals),4000));
     onNews(['sound'],quiet(()=>import('./sound-send.mjs').then(m=>m.relay())));every(20000,quiet(()=>import('./sound-send.mjs').then(m=>m.relayDue())));
     // Composed pieces, between the host and the computers taken along.
     onNews(['piece'],quiet(()=>import('./piece-sync.mjs').then(m=>m.passPieces())));every(20000,quiet(()=>import('./piece-sync.mjs').then(m=>m.piecesDue())))}
   if(!desktop())onNews(['sound'],async()=>{const m=await import('./listen-store.mjs');await m.sync(db);return m.status.error?60000:undefined});
   startPace();
   if(!desktop())mobileProfile(db).catch(()=>notice('ログインを復元できません。接続後に再試行するか、設定からログインしてください。'));
 }
 if(db)watchAI({items:()=>items});
 if(db&&travelling()){startTravel({originals,notice});onHost(()=>{const el=$('top').querySelector('.host-chip');if(el)el.outerHTML=hostChip()})}
 if(db&&desktop())startPC(db,notice).catch(()=>travelling()||notice('PC 設定から接続とログインを確認してください。'));
 if(!items.length){tab='shelf';render();return}
 // The shelf comes first. Only a page that the browser itself loaded again goes
 // back to the score that was open in it, and the very first start shows a sample.
 if(!first&&sessionStorage.getItem('kanade-here')!=='desk'){tab='shelf';render();return}
 let position;
 try{position=JSON.parse(localStorage.getItem('kanade-position'))}catch{}
 await activate(items.find(x=>x.id===position?.id)||items.find(x=>x.title.startsWith('木漏れ日'))||items[0]);

}
let wide=roomy();
addEventListener('resize',()=>{
 const now=roomy(),turned=now!==wide;wide=now;
 if(typing())return;
 if(c&&tab==='desk'&&(u.stand||u.auto||u.fit||turned&&u.workspace==='correct'&&!u.fixing&&!document.activeElement?.matches('input,textarea')))render();
 if(dlg.open)placeMenu(dlg,dlg.now?.op);
});
document.addEventListener('visibilitychange',async()=>{
 if(u.stand&&document.visibilityState==='visible'&&!await standPower(true,false)&&u.stand)
   notice('消灯抑制を再開できません。端末の設定を確認してください。');
});
u.rubOut=list=>edit(()=>{const gone=new Set(list);c.notes=c.notes.filter((_,i)=>!gone.has(i))});
onPenKey({active:()=>tab==='desk'&&!!c&&!opening&&!dlg.open&&!u.cutting&&!u.fixing&&u.workspace!=='correct'&&!document.body.classList.contains('composing'),writing:()=>u.stand?!!u.standInk:u.workspace==='ink',act:a=>{
 const go=op=>act(op).catch(fail);typing()?.close();document.querySelector('.tb-ghost')?.remove();
 if(a==='next'||a==='prev'||a==='undo')return go(a);if(a==='ink')return u.stand?go('standInk'):go(u.workspace==='ink'?'workspace:practice':'tool:'+(u.tool||'pen'));
 if(a==='erase')return go(u.mode==='erase'?'tool:'+(u.tool||'pen'):'mode:erase');if(a==='text')return go(u.mode==='text'?'tool:'+(u.tool||'pen'):'mode:text');
 if(a==='marker')return go(u.tool==='marker'&&u.mode==='pen'?'tool:pen':u.tool==='marker'?'mode:pen':'tool:marker');if(a==='color')return go('color:'+((u.color+1)%4));}});
init().catch(fail);
// Signs are centred by their outline, which needs the font.
loadSigns().then(ok=>{if(ok&&c&&tab==='desk'&&u.workspace==='correct'&&!playing)render()}).catch(()=>{});
function travel(){
 dialog('この曲を持ち出す','<h3>'+esc(c.title)+'</h3><p>編集譜・手書き・メモ・範囲を .kanade に保存します。音楽棚の「持ち出しを読込」で別の曲として開けます。原譜を含めない場合、同じ PDF・画像を選ぶと枠が戻ります。</p>'+
 (c.file?'<label><input type="checkbox" id="withFile"> 原譜も含める（'+(c.file.size/1048576).toFixed(1)+' MiB）</label>':'')+'<p class="hint">暗号化されません。貸譜や持ち出せない資料の取り扱いに注意してください。</p><button class="prime" id="take">この端末に保存</button><p>編集譜と書き込みを、奏の外で読める画像にします。原譜は含みません。</p><button id="svgExport">書き込み付き SVG</button><h3>編集譜を印刷</h3><p>記譜音で A4 縦の PDF にします。原譜・書き込みは含みません。横 '+u.cols+' 小節、最大 '+u.rows+' 段。指定した改段・改ページと段の高さに合わせて分けます。</p><button id="printScore">印刷用 PDF を保存</button><p role="alert" id="packmsg"></p>');
 $('printScore').onclick=async e=>{
   const button=e.currentTarget,msg=$('packmsg'),score=c;
   button.disabled=true;
   try{
     const file=await printPdf(score,u,(i,total)=>{
       if(!dlg.open||!button.isConnected||score!==c)throw Error('中断しました。');
       msg.textContent=i+' / '+total+' ページを作成中…';
     });
     download(file,score.title+'-編集譜.pdf');msg.textContent='印刷用 PDF を作成しました。';
   }catch(err){msg.textContent=err.message}
   finally{button.disabled=false}
 };
 $('svgExport').onclick=()=>download(new Blob([annotatedSvg(c)],{type:'image/svg+xml'}),c.title+'.svg');
 if(ready){
   const msg=$('packmsg'),out=document.createElement('button');
   out.textContent='書き込み付き原譜 PDF（'+(u.solo?inkGroups[u.group]:'全組')+'）';
   msg.before(out);msg.textContent='PDF はページを画像化した閲覧用の別ファイルです。原譜と書き込みを含みます。';
   out.onclick=async()=>{
     out.disabled=true;
     const update=(p,n)=>{
       if(!dlg.open||!out.isConnected)throw Error('中断しました。');
       msg.textContent=p+' / '+n+' ページを出力中…';
     };
     try{
       const file=await annotatedPdf(c,u,update);
       download(file,c.title+'-書き込み.pdf');msg.textContent='PDF を作成しました。';
     }catch(e){msg.textContent=e.message}
     finally{out.disabled=false}
   };
 }
 $('take').onclick=async()=>{
 try{const file=$('withFile')?.checked?await io((s,f)=>f.get(c.id)):null;
 if($('withFile')?.checked&&!file)throw Error('原譜を取得できません');
 download(await portable(c,file),c.title+'.kanade');dlg.close()}catch(e){$('packmsg').textContent=e.message}
 }
}
function bringIn(){
 const field=document.createElement('input');field.type='file';field.accept='.kanade';
 field.onchange=async()=>{
 if(!field.files[0])return;
 try{const {x,file}=await unpack(field.files[0]);
 await io((s,f)=>{if(file)f.add(file,x.id);s.add(record(x),x.id)});items.unshift(x);filters=['','',''];filterText='';await activate(x)}
 catch{notice('持ち出しファイルの形式・容量を確認してください')}
 };field.click()
}
async function yuiDialog(batch=false){
 if(local())return legacyYui();
 if(!batch&&!await uprightFirst())return;
 const current=c;
 return jobDialog({x:c,index:at,next:()=>nextSong(items,c),originals,dialog,db,notice,legacy:legacyYui,batch,source:ready&&!!c.file,
   redraw:()=>{if(c===current&&!u.stand&&u.workspace==='correct')bindDrafts({root:page,c,u,index:at,db,notice}).catch(fail)},
   adopt:(next,index,event=0)=>{
     if(c!==current||!dlg.open)return;
     dlg.close();
     tab='desk';
     edit(()=>{
       c.measures=next.measures;c.bass=next.bass;
       reset(index);j=event;u.layout='reflow';u.workspace='correct';u.palette=true;u.mode='select';
       view=ready?'overlay':'edit';
     },false);
   }
 });
}
// Run when the window is really closed. Windows that replace each other under
// the same command keep waiting, and a step to another command gives it up.
function whenClosed(then){
 const op=dlg.now?.op;
 const check=()=>{
   if(dlg.open&&dlg.now?.op===op)return;
   dlg.removeEventListener('close',check);
   if(!dlg.open)then();
 };
 dlg.addEventListener('close',check);
 return ()=>dlg.removeEventListener('close',check);
}
// Ask Yui, read its result and adopt it over the shelf or the side view. The
// score behind the window stays as it was.
async function requestFor(x){
 if(local()){if((c!==x||opening)&&!await activate(x))return;return yuiDialog()}
 const here=x===c&&!opening,drawer=pending.trail.at(-1)?.op==='recent',onDesk=here&&tab==='desk';
 let reader,watching;
 const leave=()=>{watching?.();dlg.close()};
 const open=(title,body)=>{
   dialog(title,body);
   watching??=whenClosed(()=>{
     reader?.then(r=>r?.close()).catch(()=>{});
     for(const el of page.querySelectorAll('.album [data-do="request:'+x.id+'"]'))el.textContent=jobLabel(x);
     if(drawer){pending={op:'recent',trail:[]};act('recent').catch(fail)}
   });
 };
 const place=lastPosition(x.id),index=here?at:Math.max(0,x.measures.findIndex(m=>m.id===place?.measure));
 return jobDialog({x,index,next:()=>nextSong(items,x),originals,dialog:open,db,notice,source:!!x.file&&(!here||ready),
   legacy:async()=>{leave();if(!(x===c&&!opening)&&!await activate(x))return;tab='desk';render();legacyYui()},
   reader:here?null:()=>reader??=fileOf(x).then(async file=>file&&await digest(file)===x.sourceHash?paper.readerOf(file):null).catch(()=>null),
   straighten:async()=>{
     if(!x.file||x.measures.some(m=>m.regions.length)||x.notes.length||!untouched(x))return true;
     const found=await lookAtPages(x).catch(()=>null);
     if(!found?.needed)return true;
     if(!confirm('原譜が横向きです。曲を開き、縦に直してから依頼しますか？'))throw Error('横向きのままでは正しく読めません。依頼していません。');
     leave();
     if(x===c&&!opening||await activate(x)){tab='desk';await yuiDialog()}
     return false;
   },
   redraw:()=>{if(onDesk&&c===x&&!u.stand&&u.workspace==='correct'&&tab==='desk')bindDrafts({root:page,c,u,index:at,db,notice}).catch(fail)},
   adopt:(next,first,event=0)=>{
     if(!dlg.open||!items.includes(x))return;
     const revert=take(x,next,first,event),left=pendingChecks(x).length;
     dlg.close();
     open('採用しました','<p>'+esc(x.title)+'　'+x.bars.length+' 小節</p><p>'+(left?'原譜と見比べて確認する小節が '+left+' か所あります。あとから「校訂」でも確認できます。':'確認が必要な小節はありません。')+'</p>'+
       '<p role="alert"></p><div class="row"><button type="button" id="adoptOpen" class="prime">'+(left?'譜面を開いて確認する':'譜面を開く')+'</button><button type="button" id="adoptUndo">採用を取り消す</button></div>');
     $('adoptOpen').onclick=async()=>{
       leave();
       try{if(x===c&&!opening||await activate(x)){tab='desk';u.workspace='correct';u.palette=true;goto(first,0);render(true);if(left)checkup()}}catch(e){fail(e)}
     };
     $('adoptUndo').onclick=()=>{
       try{revert();dlg.close();notice('採用を取り消しました。結の結果は残っています。')}catch(e){dlg.querySelector('[role=alert]').textContent=e.message}
     };
   }});
}
// Put an adopted edition into a score, open or not, and return its undo.
function take(x,next,first,event){
 const put=()=>{x.measures=next.measures;x.bass=next.bass};
 if(x===c&&!opening){
   const last=undo.at(-1);
   edit(()=>{put();reset(first);j=event;u.layout='reflow';u.workspace='correct';u.palette=true;u.mode='select';view=ready?'overlay':'edit'},false);
   const mine=undo.at(-1);
   if(mine===last)throw Error('採用できませんでした。譜面は変わっていません。');
   return ()=>{if(c!==x||undo.at(-1)!==mine)throw Error('採用の後に編集があります。譜面を開いて「取消」で戻してください。');swap(undo,redo)};
 }
 const state=()=>copy({bass:x.bass,measures:x.measures,notes:x.notes}),before=state();
 try{put();spans(x.bars);finishEdit(x,before,false)}catch(e){Object.assign(x,before);throw e}
 const after=JSON.stringify(state());
 save(x);render();
 return ()=>{if(JSON.stringify(state())!==after)throw Error('採用の後に編集があります。譜面を開いて確認してください。');Object.assign(x,before);save(x);render()};
}
// One measure at a time: the original above, the entered notes below.
function checkup(){
 if(!c||opening)return;
 if(!pendingChecks(c).length)return notice('確認が必要な小節はありません');
 Object.assign(u,{lane:1,laneIndex:0,rangeId:null,from:null,laneSlur:null,mode:'select',insert:false,route:false,workspace:'correct'});
 tab='desk';render();
 const window={op:'checkup',trail:[]};
 pending=window;
 checkDialog({c,reader:ready?paper:null,dialog,dlg,
   state:()=>({at,j,undo:undo.length>0}),go:(i,k)=>{goto(i,k);render()},
   run:async key=>{const old=view;await act(key).catch(fail);if(view!==old&&old==='source'){view=old;render()}},
   settle:change=>{const last=undo.at(-1);edit(change,false);return undo.at(-1)!==last},
   toYui:async()=>{
     try{
       const {state,save:keep}=await draftsFor(db,c);
       if(state.pending)throw Error('送信待ちの依頼があります。先に「結に依頼」で送るか解除してください。');
       const add=requestTargets(c,state.targets),all=c.measures.filter(m=>m.request).length;
       state.targets.push(...add);await keep();dlg.close();render();
       if(all>state.targets.length)notice('一度に頼めるのは 32 小節までです。残りは次の依頼に入れてください。');
       pending={op:'draftBatch',trail:[{op:'checkup',top:0}]};await yuiDialog(true);
     }catch(e){notice(e.message)}
   },
   listen:i=>playing?stop():play([c.measures[i].id]).catch(fail),
   leave:fix=>{dlg.close();if(!u.fixing)enterFix();u.fix=fix??'notes';start=at;render(true)},
   openMap:i=>{dlg.close();dlg.className='';pending={op:'frames:'+i,trail:[]};
     if(u.canFrame)act('frames:'+i).catch(fail);else map(i);
     whenClosed(()=>{if(c&&pendingChecks(c).length)checkup()})}});
 dlg.addEventListener('close',()=>{if(playing)stop()},{once:true});
}
function legacyYui(){
 manualReview({c,at,j,dialog,dlg,act,fail,io,current:()=>c,
   adopt:(apply,index)=>edit(()=>{
     apply();
     if(index==null)reset();else goto(index,0);
     view='both';
   },false)});
}
