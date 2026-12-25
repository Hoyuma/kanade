// タグの記録1件の形。端末とクラウドの両方で確かめる。
export const keyOk=k=>/^(s\/[\w-]{1,128}\/[\w-]{1,40}|t\/[\w-]{1,40}\/(name|yomi|pin|gone))$/.test(k);
export const factOk=([k,v,at,by]=[])=>typeof k==='string'&&keyOk(k)&&(/\/(name|yomi)$/.test(k)&&k[0]==='t'?typeof v==='string'&&v.length<=60:typeof v==='boolean')&&Number.isSafeInteger(at)&&at>0&&typeof by==='string'&&/^[\w-]{1,64}$/.test(by);
