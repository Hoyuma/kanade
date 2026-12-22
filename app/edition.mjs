import {readRecord,record,uid} from './document.mjs';
import {matchesXml} from './score.mjs';
import {isMusic,chunkSize} from './asset.mjs';

export const editionLimit=4*chunkSize;
export const editId=id=>typeof id==='string'&&/^e-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id);
export function edition(m,c,parents=[],deleted=false,id=uid('e')){
 const score=deleted?null:record(c);
 // Removing the local page cache never detaches the verified source from a revision.
 if(score&&!isMusic(m.kind)&&score.sourceId===m.version&&score.sourceHash===m.hash)score.file={name:'original.'+m.kind,size:m.size};
 return verifyEdition(m,{id,song:m.song,version:m.version,hash:m.hash,parents,deleted,score});
}
export function verifyEdition(m,e){
 const {id,song,version,hash,parents,deleted,score}=e;
 if(!editId(id)||song!==m.song||version!==m.version||hash!==m.hash||
    !Array.isArray(parents)||parents.length>64||new Set(parents).size!==parents.length||
    parents.some(p=>!editId(p)||p===id)||typeof deleted!=='boolean')
   throw Error('編集版の参照先が違います。');
 if(deleted){
   if(!parents.length||score!==null)throw Error('削除の対象がありません。');
 }else{
   const c=readRecord(score);
   if(c.id!==song||c.ref||c.ensemble&&isMusic(m.kind)&&c.ensemble.hash!==hash||c.sourceId!==(isMusic(m.kind)?null:version)||
      c.sourceHash!==(isMusic(m.kind)?null:hash)||c.file?.size!==(isMusic(m.kind)?undefined:m.size)||
      !matchesXml(c,score.musicxml,score.schemaVersion))throw Error('編集譜と受領原本を確認してください。');
 }
 return {id,song,version,hash,parents,deleted,score};
}
export function describe(e,checksum,size){
 const {id,song,version,hash,parents,deleted,score}=e;
 return {id,song,version,hash,parents,deleted,checksum,size,title:score?.title,concert:score?.concert,part:score?.part};
}

// Merge only additions relative to an identical musical and annotation base.
export function combineInk(base,left,right){
 if(!base||!left||!right||[left,right].some(x=>x.version!==base.version||x.hash!==base.hash||x.song!==base.song))return;
 const a=base.score,b=left.score,c=right.score;
 if(!a||!b||!c)return;
 const without=s=>JSON.stringify({...s,notes:[]});
 if(without(a)!==without(b)||without(a)!==without(c))return;
 const same=(x,y)=>JSON.stringify(x)===JSON.stringify(y);
 const notes=new Map(a.notes.map(n=>[n.id,n]));
 for(const branch of [b,c]){
   const map=new Map(branch.notes.map(n=>[n.id,n]));
   if(a.notes.some(n=>!same(map.get(n.id),n)))return;
   for(const n of branch.notes){
     if(notes.has(n.id)&&!same(notes.get(n.id),n))return;
     notes.set(n.id,n);
   }
 }
 return readRecord({...a,notes:[...notes.values()]});
}
