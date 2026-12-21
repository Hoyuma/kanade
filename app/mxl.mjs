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
 return async(name,max=limit)=>{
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
}
export async function isMxl(file){
 const sig=new Uint8Array(await file.slice(0,4).arrayBuffer());
 return sig[0]===80&&sig[1]===75&&sig[2]===3&&sig[3]===4;
}
export async function musicText(file){
 assert(file.size<=limit);
 if(!await isMxl(file))return decodeXml(new Uint8Array(await file.arrayBuffer()));
 const get=await archive(file);
 const container=await get('META-INF/container.xml',65536);
 assert(!/<!ENTITY|<!DOCTYPE|<!\[|\0/i.test(container));
 const doc=new DOMParser().parseFromString(container,'application/xml');
 const path=doc.querySelector('container > rootfiles > rootfile')?.getAttribute('full-path');
 assert(path&&!doc.querySelector('parsererror'));
 return get(path);
}
export async function validateContainer(file){
 const read=await archive(file);
 const metadata=await read('META-INF/container.xml',65536);
 assert(/<rootfile\s/.test(metadata));
}
