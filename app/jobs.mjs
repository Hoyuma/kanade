import {isMusic} from './asset.mjs';
// This is the entire request envelope. Device capabilities and rendered images never travel with it.
export const topics=['音高','リズム','音価','臨時記号','奏法記号','強弱','スラー・タイ','装飾音','運指・弓','連符','繰り返し','文字'];
export const jobName={waiting:'受付済み・自宅 PC 待ち',running:'処理中',failed:'中断・再試行可',done:'完了・要確認',cancelled:'取消済み',removed:'クラウドの結果を削除済み'};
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
 return {xml,boxes:regions,holds,report:report.map(safeMessage),skipped};
}
export function requiresVersion(spec,asset,revision){
 ensure(asset.song===spec.song&&asset.version===spec.version&&asset.hash===spec.hash&&
  revision.id===spec.revision&&revision.song===spec.song&&revision.version===spec.version&&revision.hash===spec.hash&&!revision.deleted);
 ensure(!isMusic(asset.kind)||spec.op==='batch');
}
export const maxResult=4*1024*1024;
export async function jobBase(score){
 const data=new TextEncoder().encode(JSON.stringify([score.id,score.sourceId,score.sourceHash,score.measures]));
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
