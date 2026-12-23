import {applyProposal,matchMissingIds,preservedRecognition} from './proposal.mjs';
import {validate,hydrate,readRecord} from './document.mjs';
import {ensure,jobBase,reviewCoverage,groupedReasons} from './jobs.mjs';
import {name} from './score.mjs';

export const reviewState={new:'結・要確認',held:'保留',accepted:'採用済み',kept:'現状を維持'};
export const openReview=m=>m.review?.decision==='new'||m.review?.decision==='held';
// A completed job remains available after adoption. Its original base will
// no longer match, so resolve its receipt before checking a fresh proposal.
export function adoptedPitch(c,row){
 const {spec}=row;
 if(row.state!=='done'||spec.op!=='batch'||spec.song!==c.id||!spec.targets.length||
    c.sourceId&&(c.sourceId!==spec.version||c.sourceHash!==spec.hash))return false;
 return spec.targets.every(t=>{
   const m=c.measures.find(v=>v.id===t.measure),r=m?.review;
   if(r?.decision!=='accepted'||r.job!==spec.id||r.revision!==spec.revision||r.version!==spec.version)return false;
   return r.changes.every(change=>{
     const n=m.events.find(v=>v.id===change.id);
     return n&&!n.r&&n.p===change.to[0]&&n.a===change.to[1];
   });
 });
}
import {attributes as attr,symbols} from './notation-identity.mjs';
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);

// Compare the returned pitch to the request first. Comparing only to today's
// score would offer to undo unrelated edits that the musician made later.
export async function pitchChoices(c,row,p,readRequest){
 const {spec}=row;
 const fail=message=>{throw Error(message)};
 if(row.state!=='done'||spec.op!=='batch'||spec.song!==c.id||
    c.sourceId&&(c.sourceId!==spec.version||c.sourceHash!==spec.hash))
   fail('依頼と原譜が異なります。元の曲で開いてください。');
 const {sourceId,sourceHash}=c,snapshot=JSON.stringify(c.measures);
 const base=await jobBase(c);
 let before=c;
 if(base!==spec.base){
   const e=await readRequest();
   if(!e?.score||e.deleted||e.id!==spec.revision||e.version!==spec.version||e.hash!==spec.hash||
      e.song!==spec.song||e.score.id!==c.id||await jobBase(e.score)!==spec.base)
     fail('依頼時の編集譜を確認できません。保存と同期を確認してください。');
   before=readRecord(e.score);
 }
 const choices=[];
 for(const t of spec.targets){
   if(!t.kinds.some(k=>k==='音高'||k==='臨時記号'))continue;
   const old=before.measures[t.index],i=c.measures.findIndex(m=>m.id===t.measure);
   const measure=c.measures[i],incoming=p.bars[t.index];
   if(!measure||old?.id!==t.measure||p.measureIds[t.index]!==t.measure||!incoming||
       incoming.length!==old.events.length||!equal(attr(old),attr(p.attributes?.[t.index]))||p.meters[t.index]!==old.meter||p.clefs[t.index]!==old.clef)
     fail('第 '+(t.index+1)+' 小節の対応を確認できません。小節と拍子を確認してください。');
   const changes=[];
   for(const [k,n] of old.events.entries()){
     const y=incoming[k];
     if(n.id!==y.id||!equal(symbols(n),symbols(y))||n.chord?.length||y.chord?.length)
       fail('第 '+(t.index+1)+' 小節の音符やリズムが依頼時と異なります。');
     if(!n.r&&(n.p!==y.p||n.a!==y.a))changes.push(y);
   }
   if(!changes.length)continue;
   if(changes.length>1)fail('一つの小節に複数の変更があります。変更する音を指定し直してください。');
   const y=changes[0],j=measure.events.findIndex(n=>n.id===y.id),n=measure.events[j];
   if(!n||n.r||n.chord?.length)fail('対象の音符が削除されたか、休符・和音に変わっています。');
   const r=measure.review, pending=openReview(measure), change=r?.changes[0];
   const sameRequest=r?.job===spec.id&&r.version===spec.version&&r.revision===spec.revision&&
     change?.id===y.id&&equal(change.to,[y.p,y.a]);
   if(pending&&!sameRequest)
     fail('第 '+(i+1)+' 小節に別の確認候補があります。校訂画面で先に採否を決めてください。');
   const identical=n.p===y.p&&n.a===y.a;
   if(identical&&!pending){
     choices.push({index:i,matched:true,accepted:sameRequest&&r.decision==='accepted',pitch:name(n)});
     continue;
   }
   const changed=base!==spec.base;
   const label='第 '+(i+1)+' 小節　'+(j+1)+' 番目（休符を含む）　現在 '+name(n)+' → 結 '+name(y);
   const apply=()=>{
     if(c.id!==spec.song||c.sourceId!==sourceId||c.sourceHash!==sourceHash||
        JSON.stringify(c.measures)!==snapshot)fail('比較中に譜面が変わりました。結果を開き直してください。');
     const next=hydrate(structuredClone(c)),target=next.measures[i].events[j];
     if(!identical){
       target.p=y.p;target.a=y.a;target.manual=true;
     }
     // Resolve the exact pending candidate atomically with the note. Keep
     // unrelated history and never apply the old snapshot to today's score.
     if(!r)review(next.measures[i],spec,[{id:n.id,from:[n.p,n.a],to:[y.p,y.a]}]);
     if(!r||sameRequest){
       const review=next.measures[i].review;
       review.decision='accepted';
       review.changes[0]={id:n.id,from:[n.p,n.a],to:[y.p,y.a],
         ...(n.manual?{manualBefore:JSON.stringify(n)}:{})};
     }
     return validate(next);
   };
   apply();
   choices.push({label,index:i,event:j,changed,pending,identical,apply});
 }
 return choices;
}
function review(m,spec,changes=[]){
 // A newer request takes the place of an older one that was never decided.
 m.review={decision:'new',job:spec.id,version:spec.version,revision:spec.revision,changes};
}

// Batch proofreading never copies entire returned measures. Extract only authorized pitch changes.
export function proposePitch(score,spec,p){
 ensure(!score.bars.some(b=>b.some(n=>n.chord?.length))&&!p.bars.some(b=>b.some(n=>n.chord?.length)));
 const next=hydrate(structuredClone(score));
 const targets=new Map(spec.targets.map(t=>[t.index,t]));
 ensure(p.bars.length===score.measures.length);
 for(const [i,m] of next.measures.entries()){
   const t=targets.get(i);
   ensure(p.measureIds[i]===m.id&&p.numbers[i]===m.number&&p.meters[i]===m.meter&&p.clefs[i]===m.clef&&
     equal(attr(p.attributes[i]),attr(m))&&p.bars[i].length===m.events.length);
   const changes=[];
   for(const [j,n] of m.events.entries()){
     const incoming=p.bars[i][j];
     ensure(n.id===incoming.id&&equal(symbols(n),symbols(incoming)));
     if(n.r||n.p===incoming.p&&n.a===incoming.a)continue;
     ensure(t?.measure===m.id&&t.kinds.some(k=>k==='音高'||k==='臨時記号'));
     const change={id:n.id,from:[n.p,n.a],to:[incoming.p,incoming.a]};
     if(n.manual)change.manualBefore=JSON.stringify(n);
     changes.push(change);
   }
   if(t){
     ensure(t.measure===m.id&&changes.length<=1);
     review(m,spec,changes);
   }
 }
 // Test the resulting ties and range before offering individual adoptions.
 const trial=hydrate(structuredClone(next));
 for(const t of spec.targets)if(trial.measures[t.index].review.changes.length)decide(trial,t.index,'accepted',{confirmManual:true});
 validate(trial);
 return validate(next);
}

export function decide(c,index,decision,{confirmManual=false}={}){
 const m=c.measures[index],r=m.review;
 ensure(openReview(m)&&['accepted','kept','held'].includes(decision));
 if(decision==='accepted'){
   ensure((!c.sourceId||c.sourceId===r.version)&&Array.isArray(r.changes)&&r.changes.length===1);
   for(const change of r.changes){
     const n=m.events.find(n=>n.id===change.id);
     if(!n||n.r||!equal([n.p,n.a],change.from)||
        (n.manual||change.manualBefore!=null)&&change.manualBefore!==JSON.stringify(n))
       throw Error('候補の作成後に音符が変わりました。「このまま」で閉じ、もう一度依頼してください。');
     if(n.manual&&!confirmManual)throw Error('手修正した音の変更には確認が必要です。');
     [n.p,n.a]=change.to;
     n.manual=true;
   }
 }
 r.decision=decision;
 validate(c);
}

export function summary(m){
 if(!m.review||!Object.hasOwn(reviewState,m.review.decision))return '';
 const change=m.review.changes?.[0];
 const pitch=pair=>Array.isArray(pair)&&pair.every(Number.isInteger)?name({p:pair[0],a:pair[1]}):'要確認';
 return reviewState[m.review.decision]+(change?.manualBefore?' ・ 手修正した音':'')+
   (change?'　'+pitch(change.from)+' → '+pitch(change.to):'');
}

export async function prepareReview(c,row,p,data){
 const {spec}=row;
 ensure(row.state==='done'&&spec.song===c.id&&spec.base===await jobBase(c));
 if(c.sourceId)ensure(c.sourceId===spec.version&&c.sourceHash===spec.hash);
 if(spec.op==='batch')return proposePitch(c,spec,p);
 const next=hydrate(structuredClone(c));
 // Only a person's work outlives a new reading. What an earlier result left
 // open, without an edit by hand, is asked again only if it is still in doubt.
 for(const m of next.measures)if(openReview(m)&&!m.events.some(n=>n.manual)&&!m.voicesEdited&&!m.routeEdited)delete m.review;
 if(spec.pages&&next.measures.some(m=>m.regions.length||m.events.some(n=>!n.r||n.manual)))
   throw Error('指定ページだけの認識で曲全体を置き換えられません。結果の XML を別の曲で開いてください。');
 await matchMissingIds(next,p);
 const holds=reviewCoverage(data,p.bars.length).local;
 const preserve=preservedRecognition(next,p,data.boxes,!!c.sourceId&&!!c.sourceHash);
 const kept=new Set(preserve.values());
 applyProposal(next,p,null,data.boxes,preserve);
 // Written instructions outlive a new reading of the same printed measure.
 for(const [i,m] of c.measures.entries()){
   if(!m.request||next.measures.some(n=>n.request===m.request&&n.id===m.id))continue;
   const same=next.measures.filter(n=>n.number===m.number),to=next.measures.find(n=>n.id===m.id)??(next.measures.length===c.measures.length?next.measures[i]:same.length===1?same[0]:null);
   if(to)to.request??=m.request;
 }
 for(const [i,m] of next.measures.entries()){
   if(preserve.has(i)||m.review)continue;
   const anchors=data.boxes[i]?.anchors;
   if(anchors?.length===m.events.length&&!m.regions.length&&!m.events.some(n=>n.manual||n.u!=null)){
     m.events.forEach((n,j)=>n.u=anchors[j]);
   }
   if(holds.has(i))review(m,spec);
 }
 validate(next);
 keptBars.set(next,new Set(Array.from(kept,m=>m.id)));
 return next;
}
// Measures that a full reading left as they were, for the score it returned.
const keptBars=new WeakMap();

// Kept measures retain prior decisions. Findings from this attempt live independently.
export function recordReview(next,spec,receipt,coverage,consent){
 const {global,local,summary}=coverage;
 const unverified=!!(global.length||local.size);
 ensure(!unverified||consent===true);
 const groups=groupedReasons(local).map(({reason,indices})=>({reason,ids:indices.map(i=>next.measures[i].id)}));
 const audit={source:spec.version,revision:spec.revision,base:spec.base,summary,global,groups,unverified,seen:[]};
 for(const m of next.measures){delete m.recognition;delete m.detachedAudit}
 next.measures[0].recognition={...receipt,audit};
 return validate(next);
}
export function reviewAudit(c){
 return c.measures.find(m=>m.recognition)?.recognition?.audit??c.measures.find(m=>m.detachedAudit)?.detachedAudit;
}
export function outstanding(c,m){
 const audit=reviewAudit(c);
 if(!audit||audit.seen.includes(m.id))return [];
 return audit.groups.filter(g=>g.ids.includes(m.id)).map(g=>g.reason);
}

// Findings never pile up over several requests. The latest reading decides:
// a measure it replaced asks only its own questions, a measure a person has
// settled asks none, and a measure left as it was keeps its earlier question.
export function includeEarlierReview(coverage,before,next,omit=null,held=[]){
 const audit=reviewAudit(before),old=new Map(before.measures.map(m=>[m.id,m])),kept=keptBars.get(next),left=new Set(held);
 const seen=new Set(audit?.seen),music=m=>JSON.stringify([m.events,m.layers??null,m.meter]);
 for(const [i,m] of next.measures.entries()){
   const prior=old.get(m.id);
   if(!prior||music(prior)!==music(m))continue;
   const reasons=(audit?.groups??[]).filter(g=>g.reason!==omit&&g.ids.includes(m.id)).map(g=>g.reason.replace(/^(?:前回未確認 ・ )+/,''));
   const settled=prior.review&&!openReview(prior)||reasons.length&&seen.has(m.id);
   if(settled){if(!left.has(i))coverage.local.delete(i);continue}
   if(!reasons.length||!left.has(i)&&!kept?.has(m.id))continue;
   coverage.local.set(i,new Set([...reasons.map(t=>'前回未確認 ・ '+t),...left.has(i)?coverage.local.get(i)??[]:[]]));
 }
}
