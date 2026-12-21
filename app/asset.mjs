import {validateContainer,musicText} from './mxl.mjs';
export const isMusic=kind=>kind==='musicxml'||kind==='mxl';
// Only the received file and this allowlist of metadata cross the sync boundary.
export const chunkSize=4*1024*1024;
export const kinds={pdf:'application/pdf',png:'image/png',jpg:'image/jpeg',musicxml:'application/vnd.recordare.musicxml+xml',mxl:'application/vnd.recordare.musicxml'};
const key=s=>typeof s==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(s);
export const checksum=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
export function asset(input){
 const {song,version,title,part,kind,size,hash}=input;
 if(!key(song)||!key(version)||![title,part].every(s=>typeof s==='string'&&s.length<1024&&!/[\x00-\x1F]/.test(s))||
    !checksum(hash)||typeof kind!=='string'||!Object.hasOwn(kinds,kind)||!Number.isSafeInteger(size)||size<1||size>(isMusic(kind)?1:24)*chunkSize)
   throw Error('原本の版・容量・形式を確認してください。');
 return {song,version,title,part,kind,size,hash};
}
export function manifest(input){
 const meta=asset(input),chunks=input.chunks;
 if(!Array.isArray(chunks)||chunks.length!==Math.ceil(meta.size/chunkSize)||!chunks.every(checksum))
   throw Error('分割数またはハッシュが不正です');
 return {...meta,chunks};
}
export function same(a,b){
 return a&&b&&['song','version','kind','hash','size'].every(k=>a[k]===b[k]);
}
export const hex=bytes=>Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
export async function identify(file){
 const bytes=hex(await file.slice(0,8).arrayBuffer());
 if(bytes.startsWith('255044462d'))return 'pdf';
 if(bytes.startsWith('ffd8ff'))return 'jpg';
 if(bytes==='89504e470d0a1a0a')return 'png';
 if(bytes.startsWith('504b0304')){await validateContainer(file);return 'mxl'}
 if(file.size<=chunkSize&&/<score-partwise[\s>]/.test(await musicText(file)))return 'musicxml';
 throw Error('PDF、PNG、JPEG、MusicXML、MXL を選んでください。');
}
