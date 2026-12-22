// A bounded, in-memory MXL reader. No member is extracted to a filesystem.
const limit=4*1024**2;
const assert=ok=>{if(!ok)throw Error('MXL の形式・展開後の容量を確認してください')};
const decoder=new TextDecoder('utf-8',{fatal:true});
// Decode XML members independently from ZIP entry names. The container
// and the score can use different encodings in the same archive.
function decodeXml(bytes){
 const [a,b]=bytes;
 const encoding=a===0xff&&b===0xfe||a===60&&b===0?'utf-16le':
   a===0xfe&&b===0xff||a===0&&b===60?'utf-16be':'utf-8';
 try{return new TextDecoder(encoding,{fatal:true}).decode(bytes)}
 catch{throw Error('XML の文字コードを確認してください。UTF-8 と UTF-16 に対応しています。')}
}
const crcTable=Uint32Array.from({length:256},(_,i)=>{
 for(let j=0;j<8;j++)i=i&1?0xedb88320^(i>>>1):i>>>1;
 return i;
});
function crc32(data){
 let n=-1;
 for(const b of data)n=crcTable[(n^b)&255]^(n>>>8);
 return (~n)>>>0;
}
async function archive(file){
 assert(file.size<=limit);
 const bytes=new Uint8Array(await file.arrayBuffer()),v=new DataView(bytes.buffer);
 const u16=i=>v.getUint16(i,true),u32=i=>v.getUint32(i,true);
 let end=bytes.length-22;
 const min=Math.max(0,end-65535);
 while(end>=min&&u32(end)!==0x06054b50)end--;
 assert(end>=min&&end+22+u16(end+20)===bytes.length&&u32(end+4)===0);
 let pos=u32(end+16),count=u16(end+10);
 assert(pos+u32(end+12)===end&&count<=2048&&count===u16(end+8));
 const entries=new Map();
 while(count--){
   assert(u32(pos)===0x02014b50);
   const name=decoder.decode(bytes.subarray(pos+46,pos+46+u16(pos+28)));
   assert(name&&!entries.has(name)&&!name.startsWith('/')&&!name.includes('\\')&&!name.split('/').includes('..'));
   entries.set(name,pos);
   pos+=46+u16(pos+28)+u16(pos+30)+u16(pos+32);
 }
 assert(pos===end&&entries.has('META-INF/container.xml'));
 const get=async(name,max=limit)=>{
   const e=entries.get(name);
   assert(e!==undefined);
   const offset=u32(e+42),size=u32(e+24),method=u16(e+10);
   assert(!((u16(e+8)|u16(offset+6))&1)&&[0,8].includes(method)&&u32(offset)===0x04034b50&&u16(offset+8)===method);
   const start=offset+30+u16(offset+26)+u16(offset+28),stop=start+u32(e+20);
   assert(size>0&&size<=max&&stop<=u32(end+16));
   assert(decoder.decode(bytes.subarray(offset+30,offset+30+u16(offset+26)))===name);
   let stream=file.slice(start,stop).stream();
   if(method===8)stream=stream.pipeThrough(new DecompressionStream('deflate-raw'));
   const reader=stream.getReader(),data=new Uint8Array(size);
   let used=0;
   try{
     for(;;){
       const {done,value}=await reader.read();
       if(done)break;
       assert(value.length+used<=size);
       data.set(value,used);used+=value.length;
     }
   }finally{await reader.cancel()}
   assert(used===size&&crc32(data)===u32(e+16));
   return decodeXml(data);
 };
 return {get,entries,bytes,end,u16,u32};
}
export async function isMxl(file){
 const sig=new Uint8Array(await file.slice(0,4).arrayBuffer());
 return sig[0]===80&&sig[1]===75&&sig[2]===3&&sig[3]===4;
}
async function scorePath(get){
 const container=await get('META-INF/container.xml',65536);
 assert(!/<!ENTITY|<!DOCTYPE|<!\[|\0/i.test(container));
 const doc=new DOMParser().parseFromString(container,'application/xml');
 const path=doc.querySelector('container > rootfiles > rootfile')?.getAttribute('full-path');
 assert(path&&!doc.querySelector('parsererror'));
 return path;
}
export async function musicText(file){
 assert(file.size<=limit);
 if(!await isMxl(file))return decodeXml(new Uint8Array(await file.arrayBuffer()));
 const {get}=await archive(file);
 return get(await scorePath(get));
}
// Preserve non-score members, including images, byte for byte. Rewrite the
// selected rootfile and the ZIP offsets in a new Blob, never the source.
export async function editedMxl(file,text){
 const {get,entries,bytes,end,u16,u32}=await archive(file);
 const name=await scorePath(get);
 const initial=await get(name);
 if(initial===text)return file;
 text=text.replace(/^<\?xml\s+[^?]*\?>/i,
   declaration=>declaration.replace(/\bencoding\s*=\s*(['"])utf-16(?:le|be)?\1/i,'encoding="UTF-8"'));
 const entry=entries.get(name),offset=u32(entry+42),central=u32(end+16);
 const body=offset+30+u16(offset+26)+u16(offset+28);
 const tail=body+u32(entry+20);
 const other=[...entries.values()].filter(x=>x!==entry);
 const after=Math.min(central,...other.map(e=>u32(e+42)).filter(i=>i>offset));
 const descriptor=u16(offset+6)&8;
 assert(name!=='META-INF/container.xml'&&other.every(e=>{
   const start=u32(e+42);
   if(start>=central||u32(start)!==0x04034b50)return false;
   const stop=start+30+u16(start+26)+u16(start+28)+u32(e+20);
   return stop<=offset||start>=after&&stop<=central;
 })&&
   (descriptor?after===tail+12||after===tail+16:after===tail));
 const data=new TextEncoder().encode(text);
 assert(data.length&&data.length<=limit);
 const method=u16(entry+10);
 const payload=method===0?data:new Uint8Array(await new Response(
   new Blob([data]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
 const crc=crc32(data),delta=body+payload.length-after;
 const header=bytes.slice(offset,body),directory=bytes.slice(central);
 const head=new DataView(header.buffer),dir=new DataView(directory.buffer);
 head.setUint16(6,u16(offset+6)&~8,true);
 dir.setUint16(entry-central+8,u16(entry+8)&~8,true);
 for(const [i,value] of [crc,payload.length,data.length].entries()){
   head.setUint32(14+i*4,value,true);
   dir.setUint32(entry-central+16+i*4,value,true);
 }
 for(const e of other){
   const start=u32(e+42);
   if(start>=after)dir.setUint32(e-central+42,start+delta,true);
 }
 dir.setUint32(end-central+16,central+delta,true);
 const result=new Blob([bytes.subarray(0,offset),header,payload,bytes.subarray(after,central),directory],
   {type:'application/vnd.recordare.musicxml'});
 assert(await musicText(result)===text);
 return result;
}
export async function validateContainer(file){
 const {get}=await archive(file);
 const metadata=await get('META-INF/container.xml',65536);
 assert(/<rootfile\s/.test(metadata));
}
