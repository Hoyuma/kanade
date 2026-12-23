// A synthesizer played from a description. The built-in electronic instruments
// and the sounds an AI sends are the same kind of thing: plain data, checked
// against the table below, never code.
import {random} from './dsp.mjs';
const n=(lo,hi,d)=>({lo,hi,d}),pick=(...of)=>({of,d:of[0]});
const wave=pick('saw','sine','triangle','square','pulse','noise');
// Everything a patch may say, with its limits. Times in seconds, pitch in
// semitones, filter movement in octaves, `beats` in quarter notes.
export const schema={
 osc:{list:6,of:{wave,semi:n(-48,48,0),cents:n(-100,100,0),gain:n(0,2,1),unison:n(1,9,1),spread:n(0,100,0),width:n(.02,.98,.5),hz:n(0,12000,0)}},
 fm:{list:4,of:{to:n(0,5,0),ratio:n(0,32,1),index:n(0,40,1),decay:n(0,20,0),keep:n(0,1,0)}},
 string:{of:{damp:n(0,1,.5),bright:n(0,1,.6),pick:n(.02,.5,.18),mute:n(0,1,0)}},
 formant:{of:{from:pick('a','e','i','o','u'),to:pick('a','e','i','o','u'),mix:n(0,1,1),time:n(0,8,0)}},
 filter:{of:{type:pick('low','high','band'),hz:n(20,20000,8000),key:n(0,1,0),q:n(0,1,.1),env:n(-8,8,0),a:n(0,8,.002),d:n(.001,12,.3),s:n(0,1,0),level:n(0,6,0)}},
 lfo:{of:{to:pick('filter','amp','pitch'),beats:n(0,16,0),hz:n(0,200,5),depth:n(0,8,0),shape:pick('sine','triangle','saw','square'),delay:n(0,8,0)}},
 amp:{of:{a:n(0,8,.004),d:n(.001,20,.3),s:n(0,1,1),r:n(.003,8,.08)}},
 pitch:{of:{from:n(-60,60,0),time:n(.001,4,.05)}},
 vibrato:{of:{hz:n(0,12,5.2),cents:n(0,200,0),delay:n(0,4,.3)}},
 noise:{of:{gain:n(0,2,0),decay:n(.001,8,.05),hz:n(40,16000,6000),q:n(0,1,.2)}},
 drive:n(0,12,0),crush:n(0,1,0),glide:n(0,1,0),width:n(0,1,.6),hit:n(0,1,0),level:n(-24,24,0)
};
export function checkPatch(raw,at='patch',table=schema){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error(at+' は項目の集まりで書いてください');
 const out={};
 for(const [k,v] of Object.entries(raw)){
   if(!Object.hasOwn(table,k))throw Error(at+'.'+k+' は使えません。使えるもの　'+Object.keys(table).join(' '));
   const t=table[k],where=at+'.'+k;
   if(t.list){if(!Array.isArray(v)||v.length>t.list)throw Error(where+' は'+t.list+'個までの配列です');out[k]=v.map((x,i)=>checkPatch(x,where+'['+i+']',t.of))}
   else if(Array.isArray(t.of)){if(!t.of.includes(v))throw Error(where+' は '+t.of.join(' ')+' のどれかです');out[k]=v}
   else if(t.of)out[k]=checkPatch(v,where,t.of);
   else{if(typeof v!=='number'||!(v>=t.lo&&v<=t.hi))throw Error(where+' は '+t.lo+'〜'+t.hi+' です');out[k]=v}
 }
 if(table===schema&&!out.osc?.length&&!out.string&&!out.noise)throw Error(at+' に osc・string・noise のどれかが要ります');
 return out;
}
export const mergePatch=(a,b)=>{if(!b)return a;const o={...a};for(const [k,v] of Object.entries(b))o[k]=v&&typeof v==='object'&&!Array.isArray(v)?{...a[k],...v}:v;return o};
const fill=(x,t)=>Object.fromEntries(Object.entries(t).map(([k,r])=>[k,x?.[k]??r.d]));
const blep=(p,d)=>p<d?(p/=d,p+p-p*p-1):p>1-d?(p=(p-1)/d,p*p+p+p+1):0;
const vowels={a:[730,1090,2440],e:[530,1840,2480],i:[270,2290,3010],o:[570,840,2410],u:[300,870,2240]};
const shape=(s,x)=>{x-=Math.floor(x);return s==='sine'?Math.sin(6.2831853*x):s==='triangle'?1-4*Math.abs(x-.5):s==='saw'?1-2*x:x<.5?1:-1};
/** One note. curve is its loudness over time (0..1); beat is a quarter note in seconds. */
export function patchVoice(patch,{midi,dur,curve,seed,beat=.5,from=null},rate){
 const rnd=random(seed),hz=440*2**((midi-69)/12),amp=fill(patch.amp,schema.amp.of),hit=!!patch.hit,life=hit?Math.min(6,amp.a+amp.d*(amp.s>0?3:1.6)+.05):dur,tail=hit?0:Math.min(8,amp.r*1.6+(patch.string?.12:0)),N=Math.ceil((life+tail)*rate),L=new Float32Array(N),R=new Float32Array(N);
 const level=t=>{const x=Math.min(1,Math.max(0,t/Math.max(.001,dur)))*(curve.length-1),i=Math.min(curve.length-2,x|0);return curve[i]+(curve[i+1]-curve[i])*(x-i)};
 const f=patch.filter&&fill(patch.filter,schema.filter.of),lfo=patch.lfo&&fill(patch.lfo,schema.lfo.of),vib=patch.vibrato&&fill(patch.vibrato,schema.vibrato.of),bend=patch.pitch&&fill(patch.pitch,schema.pitch.of),nz=patch.noise&&fill(patch.noise,schema.noise.of),fo=patch.formant&&fill(patch.formant,schema.formant.of),wide=patch.width??.6,glide=patch.glide&&from!=null&&from!==midi?{semi:from-midi,time:patch.glide}:null;
 const mods=(patch.fm??[]).map(m=>({...fill(m,schema.fm.of),p:0})),voices=[];
 for(const [i,o0] of (patch.osc??[]).entries()){const o=fill(o0,schema.osc.of),u=Math.round(o.unison);for(let k=0;k<u;k++){const x=u>1?k/(u-1)*2-1:0,pan=x*wide*(i%2?-1:1);voices.push({wave:o.wave,i,r:2**((o.semi+(o.cents+x*o.spread*(1+.15*(rnd()-.5)))/100)/12),fixed:o.hz,w:o.width,g:o.gain/Math.sqrt(u),l:Math.sqrt((1-pan)/2)*1.414,rr:Math.sqrt((1+pan)/2)*1.414,p:o.wave==='sine'&&u===1?0:rnd()})}}
 // Two state-variable filters in series would be steep; one, driven, is musical.
 let s1L=0,s2L=0,s1R=0,s2R=0,n1=0,n2=0,lfoPhase=0,g=0,k=1,cut=1000,hold=0,hl=0,hr=0;const bank=fo&&[0,1,2].map(()=>({aL:0,bL:0,aR:0,bR:0}));
 let line,at=0,string=null,lpS=0;
 if(patch.string){string=fill(patch.string,schema.string.of);const P=rate/hz-.5,size=Math.max(4,Math.ceil(P));line=new Float32Array(size+2);string.frac=Math.min(1,Math.max(0,size-P));string.size=size;let z=0;const soft=.15+.8*string.bright*(.45+.55*level(0));for(let i=0;i<size;i++){z+=soft*((rnd()*2-1)-z);line[i]=z}
   // The pick's place takes out every harmonic that has a node there.
   const d=Math.max(1,Math.round(size*string.pick)),copy=line.slice();for(let i=0;i<size;i++)line[i]=copy[i]-copy[(i+size-d)%size]*.85;string.loop=Math.min(.99985,(1-.0045*(1-string.damp)**2*(hz/110)**-.2-.02*string.mute-.00006*hz/100));string.lp=.5+.48*string.bright-.36*string.mute}
 // Stable at any pitch, unlike the simpler two-integrator form.
 const nzG=nz?Math.tan(Math.PI*Math.min(.45,nz.hz/rate)):0,nzH=nz?1/(1+nzG*(nzG+1.4-1.3*nz.q)):0;
 const env=t=>{const a=t<amp.a?t/amp.a:amp.s+(1-amp.s)*Math.exp(-(t-amp.a)/amp.d*2.6);return !hit&&t>dur?a*Math.exp(-(t-dur)/amp.r*4.5):a};
 for(let i=0;i<N;i++){
   const t=i/rate;
   if((i&15)===0){
     if(lfo)lfoPhase=lfo.beats?t/(lfo.beats*beat):t*lfo.hz;
     if(f){const e=t<f.a?t/f.a:f.s+(1-f.s)*Math.exp(-(t-f.a)/f.d*2.6),m=lfo?.to==='filter'?shape(lfo.shape,lfoPhase)*lfo.depth*Math.min(1,(t+1e-4)/(lfo.delay||1e-4)):0;cut=Math.min(rate*.45,Math.max(18,f.hz*2**(f.key*(midi-60)/12+f.env*e+m-f.level*(1-level(t)))));g=Math.tan(Math.PI*cut/rate);k=2-1.92*f.q}
   }
   let mod=1;if(bend)mod*=2**(bend.from/12*Math.exp(-t/bend.time*3));if(glide)mod*=2**(glide.semi/12*Math.exp(-t/glide.time*4));if(vib&&t>vib.delay)mod*=2**(vib.cents/1200*Math.sin(6.2831853*vib.hz*t)*Math.min(1,(t-vib.delay)*3));if(lfo?.to==='pitch')mod*=2**(shape(lfo.shape,lfo.beats?t/(lfo.beats*beat):t*lfo.hz)*lfo.depth/12);
   let a=0,b=0;
   for(const m of mods){m.p+=hz*m.ratio*mod/rate;m.v=Math.sin(6.2831853*m.p)*m.index*(m.decay?m.keep+(1-m.keep)*Math.exp(-t/m.decay*2.6):1)*(.35+.65*level(t))/6.2831853}
   for(const v of voices){
     const d=(v.fixed||hz*v.r)*(v.fixed&&!bend?1:mod)/rate;v.p+=d;if(v.p>=1)v.p-=Math.floor(v.p);let ph=v.p;for(const m of mods)if(m.to===v.i)ph+=m.v;ph-=Math.floor(ph);let y;
     switch(v.wave){case 'sine':y=Math.sin(6.2831853*ph);break;case 'triangle':y=1-4*Math.abs(ph-.5);break;case 'noise':y=rnd()*2-1;break;case 'saw':y=2*ph-1-blep(ph,d);break;default:{const w=v.wave==='square'?.5:v.w,q=(ph+1-w)%1;y=(ph<w?1:-1)+blep(ph,d)-blep(q,d)-(2*w-1)}}
     y*=v.g;a+=y*v.l;b+=y*v.rr;
   }
   if(string){const j=(at+1)%string.size,x=line[at]*(1-string.frac)+line[j]*string.frac;lpS+=string.lp*(x-lpS);const muted=!hit&&t>dur?.93:1;line[at]=(string.lp>.985?x:lpS*.5+x*.5*(string.lp)+lpS*.5*(1-string.lp))*string.loop*muted;at=j;a+=x*1.6;b+=x*1.6}
   if(nz){const x=(rnd()*2-1)*nz.gain*Math.exp(-t/nz.decay*2.6),v3=x-n2,v1=nzH*(n1+nzG*v3),v2=n2+nzG*v1;n1=2*v1-n1;n2=2*v2-n2;a+=v1*1.8;b+=v1*1.8}
   if(patch.drive){const d=1+patch.drive;a=Math.tanh(a*d)/Math.sqrt(d);b=Math.tanh(b*d)/Math.sqrt(d)}
   if(f){const h=1/(1+g*(g+k));let v3=a-s2L,v1=h*(s1L+g*v3),v2=s2L+g*v1;s1L=2*v1-s1L;s2L=2*v2-s2L;a=f.type==='low'?v2:f.type==='band'?v1*1.4:a-k*v1-v2;v3=b-s2R;v1=h*(s1R+g*v3);v2=s2R+g*v1;s1R=2*v1-s1R;s2R=2*v2-s2R;b=f.type==='low'?v2:f.type==='band'?v1*1.4:b-k*v1-v2}
   if(fo){const x=fo.time?Math.min(1,t/fo.time):lfo?.to==='filter'?.5+.5*shape('sine',lfo.beats?t/(lfo.beats*beat):t*lfo.hz):level(t),p=vowels[fo.from],q=vowels[fo.to];let oa=0,ob=0;for(let c=0;c<3;c++){const fc=p[c]*(q[c]/p[c])**x,w=2*Math.sin(Math.PI*fc/rate),z=bank[c],res=.13;z.aL+=w*z.bL;z.bL+=w*(a-z.aL-res*z.bL);z.aR+=w*z.bR;z.bR+=w*(b-z.aR-res*z.bR);oa+=z.bL*[1,.7,.35][c];ob+=z.bR*[1,.7,.35][c]}a=a*(1-fo.mix)+oa*.5*fo.mix;b=b*(1-fo.mix)+ob*.5*fo.mix}
   if(patch.crush){if(hold--<=0){const q=2**(12-9*patch.crush);hl=Math.round(a*q)/q;hr=Math.round(b*q)/q;hold=Math.floor(patch.crush*14)}a=hl;b=hr}
   let e=env(t);if(lfo?.to==='amp')e*=1-Math.min(1,lfo.depth)*(.5-.5*shape(lfo.shape,lfo.beats?t/(lfo.beats*beat):t*lfo.hz));
   L[i]=a*e;R[i]=b*e;
 }
 // Level: hits by their peak, held sounds by their body, so parts compare.
 let top=0,s=0;const to=Math.min(N,Math.round(rate*Math.min(Math.max(.08,dur),1.5)));for(let i=0;i<N;i++){const p=Math.max(Math.abs(L[i]),Math.abs(R[i]));if(p>top)top=p;if(i<to)s+=L[i]*L[i]+R[i]*R[i]}
 const gain=(hit?.55/(top||1):Math.min(.1/Math.sqrt(s/2/to||1),.7/(top||1)))*10**((patch.level??0)/20),fade=Math.min(N,Math.round(rate*.004));
 for(let i=0;i<N;i++){const z=gain*(N-i<fade?(N-i)/fade:1);L[i]*=z;R[i]*=z;if(!Number.isFinite(L[i])||!Number.isFinite(R[i]))throw Error('この設定では音が発散します。q・index・drive を下げてください')}
 return [L,R];
}
