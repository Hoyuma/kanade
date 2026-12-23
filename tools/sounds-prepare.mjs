// Turn the raw recordings into playable takes: measured pitch, onset, loop and
// level. File names disagree about octaves, so the audio decides.
import {mkdir,readFile,rename,writeFile} from 'node:fs/promises';
import {basename,dirname,join} from 'node:path';
import {fft} from '../engine/dsp.mjs';
import {instruments} from '../engine/library.mjs';
import {flac} from './flac.mjs';
import {plan,soundHome} from './sounds.mjs';
export function wav(b){
 if(b.toString('latin1',0,4)!=='RIFF'||b.toString('latin1',8,12)!=='WAVE')throw Error('WAV ではありません');
 let fmt,data;
 for(let p=12;p+8<=b.length;){const id=b.toString('latin1',p,p+4),n=b.readUInt32LE(p+4);if(id==='fmt ')fmt=p+8;if(id==='data'){data=[p+8,Math.min(n,b.length-p-8)];break}p+=8+n+(n&1)}
 if(!fmt||!data)throw Error('WAV の中身を読めません');
 let kind=b.readUInt16LE(fmt);const ch=b.readUInt16LE(fmt+2),rate=b.readUInt32LE(fmt+4),bits=b.readUInt16LE(fmt+14);
 if(kind===0xFFFE)kind=b.readUInt16LE(fmt+24);
 if(![1,2].includes(ch)||rate<8000||rate>192000||!(kind===1&&[16,24,32].includes(bits)||kind===3&&bits===32))throw Error('対応していない WAV です');
 const size=bits/8,n=Math.floor(data[1]/size/ch),out=[new Float32Array(n),new Float32Array(n)];
 for(let i=0,p=data[0];i<n;i++)for(let c=0;c<ch;c++,p+=size){
   const v=kind===3?b.readFloatLE(p):bits===16?b.readInt16LE(p)/32768:bits===24?b.readIntLE(p,3)/8388608:b.readInt32LE(p)/2147483648;
   out[c][i]=v;if(ch===1)out[1][i]=v;
 }
 return {L:out[0],R:out[1],rate,frames:n};
}
// Normalised autocorrelation by FFT, near an expected period when one is known.
export function pitch(x,rate,from,to){
 const n=x.length,size=2**Math.ceil(Math.log2(n*2)),re=new Float64Array(size),im=new Float64Array(size);re.set(x);fft(re,im);
 for(let i=0;i<size;i++){re[i]=re[i]*re[i]+im[i]*im[i];im[i]=0}fft(re,im,true);
 const cum=new Float64Array(n+1);for(let i=0;i<n;i++)cum[i+1]=cum[i]+x[i]*x[i];
 const at=k=>2*re[k]/(cum[n-k]+cum[n]-cum[k]+1e-12);
 const lo=Math.max(2,Math.floor(rate/to)),hi=Math.min(n>>1,Math.ceil(rate/from)),v=[];let best=0;
 for(let k=lo;k<=hi;k++)best=Math.max(best,v[k]=at(k));
 for(let k=lo+1;k<hi;k++)if(v[k]>best*.93&&v[k]>=v[k-1]&&v[k]>=v[k+1]){const d=(v[k-1]-v[k+1])/2/(v[k-1]-2*v[k]+v[k+1]||1);return {hz:rate/(k+d),sure:v[k]}}
 return {hz:0,sure:0};
}
const semi={C:0,D:2,E:4,F:5,G:7,A:9,B:11},dyn={ppp:1,pp:2,p:3,quiet:3,soft:3,mp:4,medium:5,mf:5,f:6,loud:7,ff:7,fff:8};
export function label(file){
 // The band libraries: e2_mf_rr3, A#5_s6_soft_01, sn_center_vl10_rr1.
 const x=/^([a-g])(b|#)?(\d)_(?:s(\d)_)?(?:(soft|pp|p|mp|mf|ff|f|release|rel|staccato)_)?(?:rr)?(\d+)\.wav$/i.exec(basename(file));
 if(x&&(x[4]||/_rr\d/.test(file)&&/^[a-g]/.test(basename(file))))return {name:12*(+x[3]+1)+semi[x[1].toUpperCase()]+(x[2]==='#'?1:x[2]?-1:0),layer:x[5]==='soft'?1:x[4]?2:dyn[x[5]]??1,take:+x[6],...(x[4]?{string:+x[4]-1}:{})};
 const s=basename(file).replace(/\.wav$/i,''),n=/(?:^|_)([A-G])(#?)(\d)(?=_|$)/.exec(s),v=/_v[l]?(\d+)/.exec(s),w=/_(ppp|pp|p|mp|mf|fff|ff|f|quiet|medium|loud|soft)(?=\d|_|$)/.exec(s);
 return {name:n?12*(+n[3]+1)+semi[n[1]]+(n[2]?1:0):null,layer:v?+v[1]:w?dyn[w[1]]:1,take:+(/(?:rr|RR|_)(\d+)(?:_[A-Za-z]+)?$/.exec(s)?.[1]??1)};
}
const hz=m=>440*2**((m-69)/12),midi=h=>69+12*Math.log2(h/440),median=a=>[...a].sort((x,y)=>x-y)[a.length>>1];
// Only groups that are not there yet are made, so a piece can sound meanwhile.
const put=async(path,data)=>{await writeFile(path+'.new',data);await rename(path+'.new',path)};
/** Find the useful part of one recording: its start, onset, loop, level and pitch. */
export function measure(a,job){
 const {rate}=a;let peak=0;
 for(let i=0;i<a.frames;i++)peak=Math.max(peak,Math.abs(a.L[i]),Math.abs(a.R[i]));
 if(peak<1e-4)return null;
 const hop=Math.round(rate*.005),env=[];
 for(let i=0;i+hop<=a.frames;i+=hop){let s=0;for(let k=i;k<i+hop;k++)s+=a.L[k]**2+a.R[k]**2;env.push(Math.sqrt(s/hop/2))}
 const top=Math.max(...env),first=Math.max(0,env.findIndex(e=>e>top*.02)-1);
 let last=env.findLastIndex(e=>e>top*(job.ring?.0015:.02));
 const start=first*hop,end=Math.min(a.frames,(last+1)*hop,start+Math.round(job.max*rate));
 // Onset: the time until the tone reaches most of its settled level.
 const body=env.slice(first,Math.max(first+4,Math.floor(end/hop))),mid=job.looped?median(body.slice(Math.floor(body.length*.2),Math.ceil(body.length*.75))):top;
 const onset=Math.max(0,body.findIndex(e=>e>mid*.7))*.005;
 let note=null,sure=0;
 if(job.pitched){
   const mono=new Float32Array(Math.min(16384,end-start));const off=start+Math.min(Math.round((onset+(job.ring?.06:.12))*rate),Math.max(0,end-start-mono.length));
   for(let i=0;i<mono.length;i++)mono[i]=a.L[off+i]+a.R[off+i];
   const p=pitch(mono,rate,job.drum?60:hz(job.range[0]-3),job.drum?190:hz(job.range[1]+4));
   if(p.hz){note=midi(p.hz);sure=p.sure}
 }
 let loop=null;
 if(job.looped&&end-start>rate*1.2){
   // Search the steadiest pair of windows whose waveforms line up.
   const w=Math.round(rate*.03),z=Math.round(start+Math.max(onset+.25,(end-start)/rate*.22)*rate),limit=end-Math.round(rate*.12);let best=-2;
   for(const f of [.72,.8,.88,.95]){
     const b=Math.floor(z+(limit-z)*f)-w;if(b-z<rate*.45)continue;
     for(let s=z;s<z+Math.min(rate*.35,(b-z)*.4);s+=3){let xy=0,xx=0,yy=0;for(let k=0;k<w;k+=6){const p=a.L[s+k]+a.R[s+k],q=a.L[b+k]+a.R[b+k];xy+=p*q;xx+=p*p;yy+=q*q}
       const c=xy/Math.sqrt(xx*yy+1e-12)-Math.abs(Math.log(xx/yy||1))*.15;if(c>best){best=c;loop=[s-start,b-start]}}
   }
 }
 let s=0,c=0;const from=start+Math.round(onset*rate),to=job.looped?end-Math.round((end-from)*.2):Math.min(end,from+Math.round(rate*.35));
 for(let i=from;i<to;i++){s+=a.L[i]**2+a.R[i]**2;c+=2}
 return {rate,note,sure,onset,loop,rms:Math.sqrt(s/Math.max(1,c)),peak,frames:end-start,a,start,end};
}
/** The takes as they are stored: level even at full scale, 16 bits, one after another. */
export function store(takes,layers){
 const bytes=[],list=[];let offset=0;
 for(const t of takes){
   const scale=.98/t.peak,pcm=new Int16Array(t.frames*2);
   for(let i=0;i<t.frames;i++){pcm[2*i]=Math.round(t.a.L[t.start+i]*scale*32767);pcm[2*i+1]=Math.round(t.a.R[t.start+i]*scale*32767)}
   bytes.push(Buffer.from(pcm.buffer));
   list.push({file:t.file,root:t.root==null?null:Math.round(t.root*1000)/1000,layer:layers.indexOf(t.layer),take:t.take,rate:t.rate,frames:t.frames,offset,...(t.string!=null?{string:t.string}:{}),onset:Math.round(t.onset*1000)/1000,loop:t.loop,level:t.rms*scale});
   offset+=t.frames*4;
 }
 return {bytes:Buffer.concat(bytes),takes:list};
}
const read=async t=>(/\.flac$/i.test(t.file)?flac:wav)(await readFile(t.file));
/** One recording, or the same hit from several microphones mixed together. */
async function open(t,files,dir,mics){
 const a=await read(t);if(!mics)return a;const {L,R}=a,out={...a,L:L.map(v=>v*mics[0][1]),R:R.map(v=>v*mics[0][1])};
 for(const [mic,g] of mics.slice(1)){const o=files.find(x=>x.id===t.id&&dirname(x.path)===dir+'/'+mic&&basename(x.path)===basename(t.path));if(!o)continue;const b=await read(o),n=Math.min(a.frames,b.frames);if(b.rate!==a.rate)throw Error('録音の速さが違います　'+t.path);for(let i=0;i<n;i++){out.L[i]+=b.L[i]*g;out.R[i]+=b.R[i]*g}}
 return out;
}
export async function prepare(say=console.log,all=false){
 const files=await plan(),have=all?null:JSON.parse(await readFile(join(soundHome,'ready','index.json'),'utf8').catch(()=>'null')),groups={...have?.groups};
 const jobs=new Map();
 for(const [id,i] of Object.entries(instruments)){
   for(const [art,f] of Object.entries(i.shift?{}:i.release?{...i.arts,release:i.release}:i.arts??{}))if(!jobs.has(f))jobs.set(f,{f,range:i.range,looped:!i.hit&&!i.ring&&!i.keys&&!['spic','stac','pizz'].includes(art),pitched:true,drum:i.key==='timpani',ring:i.hit||i.ring||i.keys,max:i.frets?12:i.keys?9:7});
   for(const [name,[f,match,mics]] of Object.entries(i.strokes??{}).filter(([,v])=>Array.isArray(v)))jobs.set(id+'/'+name,{f,match,mics,pitched:false,ring:true,max:9});
 }
 await mkdir(join(soundHome,'ready'),{recursive:true});
 for(const [key,job] of jobs){
   if(groups[key])continue;
   const takes=[],colon=job.f.indexOf(':'),lib=job.f.slice(0,colon),dir=job.f.slice(colon+1);
   for(const t of files){
     if(t.id!==lib||dirname(t.path)!==dir+(job.mics?'/'+job.mics[0][0]:'')||job.match&&!job.match.test(basename(t.path)))continue;
     const l=label(t.path),m=measure(await open(t,files,dir,job.mics),job);if(!m)continue;
     takes.push({...l,file:basename(t.path),...m});
   }
   if(!takes.length){say('× '+key);continue}
   if(job.pitched){
     const seen=takes.filter(t=>t.name!=null&&t.sure>.8),shift=seen.length?12*Math.round(median(seen.map(t=>t.note-t.name))/12):0;
     for(const t of takes)if(t.name!=null){
       const want=t.name+shift;
       // The label wins over an octave error; the measurement wins on tuning.
       let d=t.note==null?0:t.note-want;d-=12*Math.round(d/12);t.root=want+(Math.abs(d)<.6&&t.sure>.7?d:0);
     }else t.root=t.note;
     // A kettledrum's pitch is its (1,1) mode, often weaker than the next one. Read from spectra.
     if(job.drum)for(const t of takes)t.root=(/Roll/.test(t.file)?[41.8,47.6,48.4,52.3,55]:[41.5,46.7,49.5,52.45,54.5])[/Timpani(\d)/.exec(t.file)[1]-1];
   }
   // Layers become 0..n-1; each keeps an even level from note to note.
   const layers=[...new Set(takes.map(t=>t.layer))].sort((a,b)=>a-b);
   const kept=store(takes,layers),list=kept.takes;
   const id=key.replace(/[^\w]+/g,'_');
   await put(join(soundHome,'ready',id+'.pcm'),kept.bytes);
   groups[key]={id,layers:layers.length,takes:list};
   const roots=[...new Set(list.map(t=>Math.round(t.root??0)))].sort((a,b)=>a-b);
   say(key+'　'+list.length+'件 '+layers.length+'層 '+(job.pitched?roots.join(','):'')+'　立ち上がり '+median(list.map(t=>t.onset)));
 }
 await put(join(soundHome,'ready','index.json'),JSON.stringify({version:1,groups}));
}
if(process.argv[1]?.endsWith('sounds-prepare.mjs'))await prepare(console.log,process.argv.includes('--all'));
