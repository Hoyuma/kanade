import {isMusic} from './asset.mjs';
// This is the entire request envelope. Device capabilities and rendered images never travel with it.
export const topics=['音高','リズム','音価','臨時記号','奏法記号','強弱','スラー・タイ','装飾音','運指・弓','連符','繰り返し','文字'];
export const jobName={waiting:'受付済み・自宅 PC 待ち',running:'処理中',failed:'中断・再試行可',done:'結果あり',cancelled:'取消済み',removed:'クラウドの結果を削除済み',elsewhere:'完了・結果は依頼した PC にあります'};
const key=s=>typeof s==='string'&&/^[\w-]{1,128}$/.test(s);
const short=(s,n=240)=>typeof s==='string'&&s.length<=n&&!/[\u0000-\u0008\u000b-\u001f]/.test(s);
const hex=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
export function ensure(ok){
 if(!ok)throw Object.assign(Error('依頼の版・対象・状態が一致しません。最新の保存と同期を確認してください。'),{jobStatus:409});
}
export function requestSpec(value){
 const {id,song,version,hash,revision,base,op,pages,targets,context}=value;
 ensure([id,song,version,revision].every(key)&&/^job-[0-9a-f-]{36}$/.test(id)&&hex(hash)&&hex(base));
 ensure(['transcribe','batch'].includes(op)&&short(pages,9)&&short(context)&&Array.isArray(targets));
 const [a,b=a]=pages.split('-').map(Number);
 ensure((pages===''||(/^[1-9]\d{0,3}(-[1-9]\d{0,3})?$/.test(pages)&&b>=a))&&
   (op==='transcribe'?!context&&!targets.length:!pages&&targets.length>0&&targets.length<=32));
 const seen=new Set();
 const items=targets.map(({index,measure,kinds,text})=>{
   ensure(Number.isInteger(index)&&index>=0&&index<512&&!seen.has(index)&&key(measure)&&short(text));
   ensure(Array.isArray(kinds)&&kinds.length>0&&kinds.length<=topics.length&&kinds.every(k=>topics.includes(k)));
   seen.add(index);
   return {index,measure,kinds,text};
 });
 return {id,song,version,hash,revision,base,op,pages,targets:items,context};
}
/** Newest first. Requests made before 0.10 have no time and keep their order. */
export const byTime=rows=>rows.map((r,k)=>[r,k]).sort(([a,j],[b,k])=>(b.at??0)-(a.at??0)||j-k).map(([r])=>r);
/** One history from the PC and the cloud. The PC's own copy of a request wins. */
export function mergeRows(local,cloud){
 const known=new Set(local.map(r=>r.spec.id)),times=new Map(cloud.map(r=>[r.spec.id,r.at]));
 return byTime([...local.map(r=>({...r,at:r.at??times.get(r.spec.id)})),...cloud.filter(r=>!known.has(r.spec.id)).map(r=>({...r,far:true}))]);
}
const localPath=/(?:\b[a-z]:[\\/]|\\\\|file:[\\/]|\/(?:home|users|var\/folders|tmp|private\/tmp)\/)/i;
export const safeMessage=s=>localPath.test(s)?'処理内容は PC で確認してください。':s;
export function progress(value){
 const {stage='',total=0,count=0,span='',reason=''}=value;
 ensure(short(stage,160)&&short(reason,300)&&short(span,40)&&[total,count].every(i=>Number.isInteger(i)&&i>=0&&i<=9999)&&count<=total);
 return {stage:safeMessage(stage),total,count,span:safeMessage(span),reason:safeMessage(reason)};
}
export function resultData(value){
 const {xml,boxes={},holds=[],report=[],skipped=[]}=value;
 ensure(typeof xml==='string'&&xml.includes('<score-partwise')&&!/<!ENTITY|<!\[|\0/i.test(xml));
 const withoutCapabilities=xml.replace(/<encoding>\s*(?:<supports(?: (?:type|element|attribute|value)="[a-zA-Z0-9_.:-]{1,80}"){1,4} ?\/>\s*)+<\/encoding>/g,'');
 ensure(!/<(?:[\w.-]+:)?(?:source|miscellaneous|encoding)(?:[\s/>])/i.test(withoutCapabilities)&&!localPath.test(xml));
 ensure(Array.isArray(report)&&report.length<=512&&report.every(t=>short(t,1024))&&Array.isArray(holds)&&holds.every(i=>Number.isInteger(i)&&i>=0&&i<12000));
 ensure(Array.isArray(skipped)&&skipped.every(i=>Number.isInteger(i)&&i>0&&i<=9999));
 const regions={};
 for(const [i,r] of Object.entries(boxes)){
   const {page,x,y,w,h,staffTop,staffSpace,anchors=[]}=r;
   ensure(/^\d{1,5}$/.test(i)&&Number.isInteger(page)&&page>0&&page<=9999&&[x,y,w,h].every(Number.isFinite)&&
     x>=0&&y>=0&&w>=.01&&h>=.01&&x+w<=1.00001&&y+h<=1.00001);
   ensure(staffTop==null&&staffSpace==null||Number.isFinite(staffTop)&&Number.isFinite(staffSpace)&&staffSpace>0&&staffTop>=y&&staffTop+4*staffSpace<=y+h+1e-8);
   ensure(Array.isArray(anchors)&&anchors.every((u,j)=>Number.isFinite(u)&&u>=0&&u<=1&&(!j||u>anchors[j-1])));
   regions[i]={page,x,y,w,h,staffTop,staffSpace,anchors};
 }
 // Preserve the exact v1 property order and bytes used for the PC digest.
 const result={xml,boxes:regions,holds,report:report.map(safeMessage),skipped};
 if(value.assessment===undefined){
   if(report.some(t=>t.startsWith('照合記録 v2 ・')))throw Error('照合記録が届いていません。PC と奏を更新して再取得してください。');
   return result;
 }
 const a=value.assessment;
 ensure(a&&a.version===2&&key(a.revision)&&typeof a.mapped==='boolean'&&
   Object.keys(a).every(k=>['version','revision','mapped','uncertainFrom','intervals','reasons','findings'].includes(k)));
 const {version,revision,mapped,uncertainFrom,intervals,reasons,findings}=a;
 ensure(Array.isArray(intervals)&&intervals.length>0&&intervals.length<=12000);
 const inRange=i=>Number.isInteger(i)&&i>=0&&i<intervals.length;
 ensure((uncertainFrom===null||inRange(uncertainFrom))&&(mapped||uncertainFrom===0));
 let total=0;
 for(const row of intervals){
   ensure(Array.isArray(row)&&row.length===3&&row[0]===total&&Number.isInteger(row[1])&&row[1]>0&&row[1]<=99&&
     ['checked','failed','pending'].includes(row[2]));
   total+=row[1];
 }
 ensure(total<=12000&&holds.every(i=>i<total)&&Object.keys(regions).every(i=>+i<total));
 ensure(Array.isArray(reasons)&&reasons.every(t=>short(t,4096)&&t.trim())&&Array.isArray(findings));
 const marked=new Set();
 for(const row of findings){
   ensure(Array.isArray(row)&&row.length===2&&(row[0]===null||inRange(row[0]))&&
     Number.isInteger(row[1])&&row[1]>=0&&row[1]<reasons.length);
   if(row[0]!==null)marked.add(row[0]);
 }
 const expected=intervals.flatMap(([start,n],i)=>marked.has(i)?Array.from({length:n},(_,j)=>start+j):[]);
 ensure(expected.length===holds.length&&expected.every((i,j)=>holds[j]===i));
 return {...result,assessment:{version,revision,mapped,uncertainFrom,intervals,reasons:reasons.map(safeMessage),findings}};
}
export function requiresVersion(spec,asset,revision){
 ensure(asset.song===spec.song&&asset.version===spec.version&&asset.hash===spec.hash&&
  revision.id===spec.revision&&revision.song===spec.song&&revision.version===spec.version&&revision.hash===spec.hash&&!revision.deleted);
 ensure(!isMusic(asset.kind)||spec.op==='batch');
}
export const maxResult=4*1024*1024;
// A note on how to correct a measure is an instruction, not a change of the music.
export async function jobBase(score){
 const measures=score.measures.map(m=>{if(m.request==null)return m;const {request,...music}=m;return music});
 const data=new TextEncoder().encode(JSON.stringify([score.id,score.sourceId,score.sourceHash,measures]));
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),v=>v.toString(16).padStart(2,'0')).join('');
}

// A newer annotation does not change a job's input. A new source, an edit
// inside any measure, a deletion or competing heads must block the result.
export async function checkScore(spec,score){
 ensure(score?.id===spec.song&&await jobBase(score)===spec.base);
 ensure(spec.op!=='batch'||score.measures.every(m=>m.events.every(n=>!n.chord?.length)));
 ensure(spec.targets.every(t=>score.measures[t.index]?.id===t.measure));
}
export async function checkHead(spec,rows,read){
 const heads=rows.filter(e=>e.head&&!e.local);
 const head=heads[0];
 ensure(heads.length===1&&!head.deleted&&head.version===spec.version&&head.hash===spec.hash);
 if(head.id!==spec.revision)await checkScore(spec,(await read(head)).score);
 return head;
}
export function retarget(score,targets){
 return targets.map(t=>{
   const index=score.measures.findIndex(m=>m.id===t.measure);
   if(index<0)throw Error('下書きの小節がなくなりました。下書きから外し、選び直してください。');
   return {...t,index};
 });
}

// What the print itself answered about a result. It is kept beside the result,
// whose bytes stay exactly as they were received.
const answers=new WeakMap();
export const answer=(data,found)=>answers.set(data,found);
// Only questions about what was compared. Ties, tuplets, repeats, clefs, metres
// and missing measures are still asked.
const answered=/^(?:音価を推定|拍数が合いません|音符・休符を読み取れません|音の高さが線と間|2通りの読み取りで音が異なります|原譜との比較は未完了|原譜の比較ができません)/;
// The same real XML positions drive preview, correction, and the adoption receipt.
export function reviewCoverage(data,size){
 const {assessment:a,report=[],holds=[],boxes={},skipped=[]}=data;
 const global=[],local=new Map();
 const add=(i,text)=>{
   if(!Number.isInteger(i)||i<0||i>=size)throw Error('指摘の小節が範囲外です。結果を再取得してください。');
   if(!local.has(i))local.set(i,new Set());
   local.get(i).add(text);
 };
 let checked=0,failed=0,pending=0,first=null;
 if(a){
   const {intervals,reasons,findings,uncertainFrom}=a;
   ensure(intervals.at(-1)[0]+intervals.at(-1)[1]===size);
   for(const [i,r] of findings){
     if(i===null){global.push(reasons[r]);continue}
     const [start,n]=intervals[i];
     for(let j=start;j<start+n;j++)add(j,reasons[r]);
   }
   for(const [i,[start,n,status]] of intervals.entries()){
     if(status==='checked')checked++;
     else if(status==='failed')failed++;
     else pending++;
     for(let j=start;j<start+n;j++){
       if(status!=='checked')add(j,status==='failed'?'原譜の比較ができませんでした':'原譜との比較は未完了です');
       if(uncertainFrom!==null&&i>=uncertainFrom){
         first??=j;add(j,'原譜上の位置が不確かです。長休符と段の区切りを確認してください');
       }
     }
   }
   if(!a.mapped)global.push('原譜全体の位置対応を確認できません');
   if(!checked&&report.length)global.push(...report.filter(t=>!t.startsWith('照合記録 v2')));
 }else{
   global.push('旧形式のため依頼全体の照合範囲は不明です');
   for(const t of report){
     const m=/^第\s*(\d+)\s*小節/.exec(t);
     if(m&&+m[1]>0&&+m[1]<=size)add(+m[1]-1,t.slice(m[0].length).trim()||'旧形式で理由が未保存');
     else global.push(t);
   }
   for(const i of holds)if(!local.has(i))add(i,'旧形式で理由が未保存');
 }
 // With the key signature in doubt, heights and accidentals do not settle a pitch.
 const found=answers.get(data),cleared=[],unsure=[...global,...[...local.values()].flatMap(r=>[...r])].some(t=>t.includes('調号'));
 for(const i of found?.proved??[]){
   const left=[...local.get(i)??[]].filter(t=>!answered.test(t)||unsure&&t.startsWith('2通り'));
   if(!local.has(i)||left.length)continue;
   local.delete(i);cleared.push(i);
 }
 for(const [i,text] of found?.hints??[])if(local.has(i))local.set(i,new Set([text,...local.get(i)]));
 if(first!==null&&!local.has(first))first=null;
 if(skipped.length)global.push('対象外の原譜ページ　'+skipped.join('、'));
 const missing=Array.from({length:size},(_,i)=>i).filter(i=>!boxes[i]);
 if(missing.length)global.push('原譜の位置枠なし　'+ranges(missing));
 const summary=a?'比較成立 '+checked+' / '+a.intervals.length+' 区間 ・ 評価不能 '+failed+' ・ 未完了 '+pending:'比較範囲不明';
 return {global:[...new Set(global)],local,...(found?{cleared,hinted:[...found.hints.keys()].filter(i=>local.has(i))}:{}),summary:summary+(cleared.length?' ・ 原譜と一致し確認を省略 '+cleared.length+' 小節':''),first:first??(local.size?Math.min(...local.keys()):null)};
}

export function ranges(indices){
 const runs=[];
 for(const i of [...new Set(indices)].sort((a,b)=>a-b)){
   if(runs.at(-1)?.[1]===i)runs.at(-1)[1]++;
   else runs.push([i+1,i+1]);
 }
 return runs.map(([a,b])=>a===b?a:a+'〜'+b).join('、')+' 小節';
}

export function groupedReasons(local){
 const groups=new Map();
 for(const [i,reasons] of local)for(const reason of reasons){
   if(!groups.has(reason))groups.set(reason,[]);
   groups.get(reason).push(i);
 }
 return [...groups].map(([reason,indices])=>({reason,indices}));
}
