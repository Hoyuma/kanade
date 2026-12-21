import {applyProposal,matchMissingIds,preservedRecognition} from './proposal.mjs';
import {validate,hydrate} from './document.mjs';
import {ensure,jobBase} from './jobs.mjs';
import {name} from './score.mjs';

export const reviewState={new:'結・要確認',held:'保留',accepted:'採用済み',kept:'現状を維持'};
export const openReview=m=>m.review?.decision==='new'||m.review?.decision==='held';
const attr=m=>[m.fifths??0,m.chromatic??0,m.pickup??null,m.rehearsal||'',!!m.repeatStart,m.repeatEnd||0];
const symbols=n=>[n.d,n.r,n.tri||0,n.art,n.dyn,n.finger,n.bow||'',n.slur||'',!!n.tie,n.wedge||'',n.grace||0,n.tremolo||0,!!n.courtesy];
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function review(m,spec,changes=[]){
 if(openReview(m))throw Error('前回の要確認・保留があります。先に採否を決めてください。');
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
 for(const t of spec.targets)decide(trial,t.index,'accepted',{confirmManual:true});
 validate(trial);
 return validate(next);
}

export function decide(c,index,decision,{confirmManual=false}={}){
 const m=c.measures[index],r=m.review;
 ensure(openReview(m)&&['accepted','kept','held'].includes(decision));
 if(decision==='accepted'){
   ensure((!c.sourceId||c.sourceId===r.version)&&Array.isArray(r.changes)&&r.changes.length<=1);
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
 if(spec.pages&&next.measures.some(m=>m.regions.length||m.events.some(n=>!n.r||n.manual)))
   throw Error('指定ページだけの認識で曲全体を置き換えられません。結果の XML を別の曲で開いてください。');
 await matchMissingIds(next,p);
 const holds=new Set(data.holds);
 const preserve=preservedRecognition(next,p,data.boxes);
 const kept=new Set(preserve.values());
 if(next.measures.some(m=>openReview(m)&&!kept.has(m)))throw Error('前回の要確認・保留があります。先に採否を決めてください。');
 applyProposal(next,p,null,data.boxes,preserve);
 for(const [i,m] of next.measures.entries()){
   if(preserve.has(i)||m.review)continue;
   const anchors=data.boxes[i]?.anchors;
   if(anchors?.length===m.events.length&&!m.regions.length&&!m.events.some(n=>n.manual||n.u!=null)){
     m.events.forEach((n,j)=>n.u=anchors[j]);
   }
   if(holds.has(i))review(m,spec);
 }
 return validate(next);
}
