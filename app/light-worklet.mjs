// 軽い音の再生機。全部の音を1つの位置から読むので、パートどうしはずれない。
// 速さを変えても高さは変えない。止める・動かす・鳴らすは、次の約20ミリ秒で効く。
const N=1024,H=N/2,window_=Float32Array.from({length:N},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/N));
class Light extends AudioWorkletProcessor{
 constructor(){
   super();Object.assign(this,{tracks:[],gains:[],now:[],size:0,on:false,at:0,speed:1,loop:null,order:0,read:H,told:0,quiet:true});
   this.out=[new Float32Array(H),new Float32Array(H)];this.tail=[new Float32Array(H),new Float32Array(H)];
   this.port.onmessage=({data:m})=>{
     if(m.tracks){this.tracks=m.tracks;this.size=m.tracks[0][0].length;this.now=m.tracks.map(()=>1);if(!this.gains.length)this.gains=m.tracks.map(()=>1)}
     if(m.gains)this.gains=m.gains;if('loop'in m)this.loop=m.loop;if(m.speed)this.speed=m.speed;
     if(m.at!=null){this.at=m.at;this.fresh=true}if(m.on!=null){this.on=m.on;if(m.on)this.fresh=true}
     if(m.order){this.order=m.order;this.told=0}
     if(m.end)this.done=true;
   };
 }
 /** How alike two places are, listening to everything together. */
 like(a,b){let s=0,e=1e-9;for(const [l] of this.tracks)for(let i=0;i<H;i+=8){const x=l[a+i]||0,y=l[b+i]||0;s+=x*y;e+=y*y}return s/Math.sqrt(e)}
 make(){
   const {out,tail}=this;for(const c of [0,1]){out[c].set(tail[c]);tail[c].fill(0)}
   if(!this.on||!this.tracks.length){this.quiet=true;return}
   if(this.loop&&this.at>=this.loop[1]-H){this.at=this.loop[0];this.fresh=true}
   if(this.at>=this.size){this.on=false;this.port.postMessage({ended:true,order:this.order});return}
   // The next piece of sound goes where it joins the last one best.
   let g=Math.round(this.at);
   if(!this.fresh&&this.speed!==1){const want=this.last+H;let best=-Infinity,pick=g;for(let d=-240;d<=240;d+=6){const v=this.like(want,g+d);if(v>best){best=v;pick=g+d}}for(let d=-4;d<=4;d+=2){const v=this.like(want,pick+d);if(v>best){best=v;pick=pick+d}}g=Math.max(0,pick)}
   for(const [k,t] of this.tracks.entries()){
     const from=this.now[k],to=this.gains[k]??1,l=t[0],r=t[1]??t[0];this.now[k]=to;if(!from&&!to)continue;
     for(let i=0;i<N;i++){const w=window_[i]*(from+(to-from)*Math.min(1,i/H)),x=(l[g+i]||0)*w,y=(r[g+i]||0)*w;if(i<H){out[0][i]+=x;out[1][i]+=y}else{tail[0][i-H]+=x;tail[1][i-H]+=y}}
   }
   this.last=g;this.fresh=false;this.quiet=false;this.at+=H*this.speed;
 }
 process(_,[o]){
   if(this.done)return false;
   for(let i=0;i<o[0].length;i++){if(this.read>=H){this.make();this.read=0}o[0][i]=this.out[0][this.read];if(o[1])o[1][i]=this.out[1][this.read];this.read++}
   // Where the sound that leaves now belongs in the music.
   if(this.on&&--this.told<0){this.told=7;this.port.postMessage({at:Math.max(0,this.at-(H-this.read+o[0].length)*this.speed),t:currentTime,order:this.order})}
   return true;
 }
}
registerProcessor('kanade-light',Light);
