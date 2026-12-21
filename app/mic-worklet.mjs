// The UI thread only receives complete blocks. No monitoring into the speakers.
class Microphone extends AudioWorkletProcessor {
 constructor(){
   super();
   this.reset();
   this.port.onmessage=()=>{this.flush();this.port.postMessage(null);this.done=true};
 }
 reset(){this.block=new Int16Array(4096);this.used=0}
 flush(){
   if(this.used)this.port.postMessage(this.block.slice(0,this.used));
   this.reset();
 }
 process(inputs){
   if(this.done)return false;
   for(const x of inputs[0]?.[0]||[]){
     this.block[this.used++]=Math.round(Math.max(-1,Math.min(1,x))*32767);
     if(this.used===this.block.length)this.flush();
   }
   return true;
 }
}
registerProcessor('microphone',Microphone);
