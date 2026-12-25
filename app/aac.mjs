// A finished WAV → AAC in an M4A file, with the encoder that Windows gives to
// the browser (WebCodecs). The container is written here: one sound track, its
// index first, so that a phone can seek and play it without anything else.
export const canEncode=async()=>typeof AudioEncoder==='function'&&(await AudioEncoder.isConfigSupported({codec:'mp4a.40.2',sampleRate:48000,numberOfChannels:2,bitrate:160000}).catch(()=>({}))).supported===true;
const u32=n=>[n>>>24&255,n>>>16&255,n>>>8&255,n&255],u16=n=>[n>>8&255,n&255],str=s=>[...s].map(c=>c.charCodeAt(0));
const box=(name,...parts)=>{const body=parts.flat();return [...u32(body.length+8),...str(name),...body]},full=(name,flags,...parts)=>box(name,u32(flags),...parts);
/** frames: Uint8Array of one AAC frame each, 1024 samples. delay: samples of
 *  silence the encoder puts in front; the player is told to skip them. */
export function m4a(frames,{rate=48000,description,samples,delay=0,bitrate=160000,channels=2}){
 const size=frames.reduce((n,f)=>n+f.length,0),length=frames.length*1024,shown=Math.min(samples??length,length-delay),matrix=[...u32(65536),...u32(0),...u32(0),...u32(0),...u32(65536),...u32(0),...u32(0),...u32(0),...u32(0x40000000)];
 const tag=(t,...b)=>{const d=b.flat();return [t,0x80,0x80,0x80,d.length,...d]},peak=Math.max(...frames.map(f=>f.length));
 const esds=full('esds',0,tag(3,u16(1),[0],tag(4,[0x40,0x15],[0,...u16(peak)],u32(Math.round(bitrate*1.2)),u32(bitrate),tag(5,[...description])),tag(6,[2])));
 const entry=box('mp4a',[0,0,0,0,0,0],u16(1),u32(0),u32(0),u16(channels),u16(16),u32(0),[...u16(rate),0,0],esds);
 const make=at=>box('moov',
   full('mvhd',0,u32(0),u32(0),u32(rate),u32(shown),u32(65536),u16(256),Array(10).fill(0),matrix,Array(24).fill(0),u32(2)),
   box('trak',full('tkhd',3,u32(0),u32(0),u32(1),u32(0),u32(shown),Array(8).fill(0),u16(0),u16(0),u16(256),u16(0),matrix,u32(0),u32(0)),
     box('edts',full('elst',0,u32(1),u32(shown),u32(delay),u32(65536))),
     box('mdia',full('mdhd',0,u32(0),u32(0),u32(rate),u32(length),u16(0x55c4),u16(0)),full('hdlr',0,u32(0),str('soun'),Array(12).fill(0),str('Kanade'),[0]),
       box('minf',full('smhd',0,u32(0)),box('dinf',full('dref',0,u32(1),full('url ',1))),
         box('stbl',full('stsd',0,u32(1),entry),full('stts',0,u32(1),u32(frames.length),u32(1024)),full('stsc',0,u32(1),u32(1),u32(frames.length),u32(1)),full('stsz',0,u32(0),u32(frames.length),frames.flatMap(f=>u32(f.length))),full('stco',0,u32(1),u32(at)))))));
 const top=box('ftyp',str('M4A '),u32(0),str('M4A '),str('mp42'),str('isom')),index=make(0),at=top.length+index.length+8;
 return new Blob([new Uint8Array([...top,...make(at),...u32(size+8),...str('mdat')]),...frames],{type:'audio/mp4'});
}
/** The 16-bit WAV the engine writes: two channels, or one for a part of its own. */
export function wavOf(bytes){
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),tag=i=>String.fromCharCode(...bytes.subarray(i,i+4));let at=12,rate=0,channels=0,ok=tag(0)==='RIFF';
 while(ok&&at+8<=bytes.length){const n=v.getUint32(at+4,true);if(tag(at)==='fmt '){rate=v.getUint32(at+12,true);channels=v.getUint16(at+10,true);ok=v.getUint16(at+8,true)===1&&(channels===1||channels===2)&&v.getUint16(at+22,true)===16}else if(tag(at)==='data'&&rate)return {rate,channels,pcm:new Int16Array(bytes.buffer.slice(bytes.byteOffset+at+8,bytes.byteOffset+at+8+Math.min(n,bytes.length-at-8)&~1))};at+=8+n+n%2}
 throw Error('仕上げの音を読めません');
}
// Silence before the first sample. Measured: Windows' encoder adds none.
export const encoderDelay=0;
export async function encode(bytes,progress=()=>{},bitrate=160000){
 const {rate,channels,pcm}=wavOf(bytes),samples=pcm.length/channels,frames=[];let description,wrong=null;
 const e=new AudioEncoder({error:x=>wrong=x,output:(c,m)=>{const b=new Uint8Array(c.byteLength);c.copyTo(b);frames.push(b);if(m?.decoderConfig?.description)description??=new Uint8Array(ArrayBuffer.isView(m.decoderConfig.description)?m.decoderConfig.description.buffer.slice(m.decoderConfig.description.byteOffset,m.decoderConfig.description.byteOffset+m.decoderConfig.description.byteLength):m.decoderConfig.description)}});
 try{
   e.configure({codec:'mp4a.40.2',sampleRate:rate,numberOfChannels:channels,bitrate,aac:{format:'aac'}});
   const step=rate/5|0,put=(data,from,n)=>{const d=new AudioData({format:'s16',sampleRate:rate,numberOfFrames:n,numberOfChannels:channels,timestamp:Math.round(from/rate*1e6),data});e.encode(d);d.close()};
   for(let i=0;i<samples;i+=step){
     if(wrong)throw wrong;const n=Math.min(step,samples-i);put(pcm.subarray(i*channels,(i+n)*channels),i,n);
     if(e.encodeQueueSize>24){progress(i/samples);while(e.encodeQueueSize>8&&!wrong)await new Promise(ok=>e.addEventListener('dequeue',ok,{once:true}))}
   }
   // The end of the music is still inside the encoder: push it out with silence.
   put(new Int16Array(2048*channels),samples,2048);await e.flush();if(wrong)throw wrong;
 }finally{if(e.state!=='closed')e.close()}
 if(!frames.length||!description)throw Error('音を圧縮できませんでした');
 return {file:m4a(frames,{rate,description,samples,delay:encoderDelay,bitrate,channels}),seconds:samples/rate};
}
