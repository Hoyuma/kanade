// A FLAC reader (RFC 9639), enough for the drum recordings: one or two
// channels, 16 or 24 bits. Every frame is checked against its CRC-16.
const crcTable=new Uint16Array(256).map((_,i)=>{let c=i<<8;for(let k=0;k<8;k++)c=c&0x8000?(c<<1)^0x8005:c<<1;return c});
export function flac(b){
 if(b.toString('latin1',0,4)!=='fLaC')throw Error('FLAC ではありません');
 let p=4,last=false,rate=0,ch=0,bits=0,total=0;
 while(!last){last=!!(b[p]&128);const type=b[p]&127,n=b.readUIntBE(p+1,3);p+=4;if(type===0){rate=b.readUIntBE(p+10,3)>>4;ch=(b[p+12]>>1&7)+1;bits=((b[p+12]&1)<<4|b[p+13]>>4)+1;total=(b[p+13]&15)*2**32+b.readUInt32BE(p+14)}p+=n}
 if(!rate||ch>2||bits<8||bits>24||!total||total>2e8)throw Error('対応していない FLAC です');
 const out=[new Float32Array(total),new Float32Array(total)],scale=1/2**(bits-1);let at=0,pos=p*8;
 const bit=()=>{const v=b[pos>>3]>>(7-(pos&7))&1;pos++;return v};
 const get=n=>{let v=0;while(n>0){const off=pos&7,take=Math.min(8-off,n);v=v*2**take+(b[pos>>3]>>(8-off-take)&(1<<take)-1);pos+=take;n-=take}return v};
 const signed=n=>{const v=get(n);return v>=2**(n-1)?v-2**n:v};
 const unary=()=>{let n=0;while(!(pos&7)&&b[pos>>3]===0){n+=8;pos+=8;if(pos>>3>=b.length)throw Error('FLAC が途中で切れています')}while(!bit())n++;return n};
 const residual=(x,order,size)=>{
   const wide=get(2),pb=wide?5:4,parts=1<<get(4);if(wide>1)throw Error('FLAC の残差を読めません');
   for(let k=0,i=order;k<parts;k++){const r=get(pb),end=(k+1)*(size/parts);if(r===(wide?31:15)){const n=get(5);for(;i<end;i++)x[i]=n?signed(n):0}else for(;i<end;i++){const v=unary()*2**r+get(r);x[i]=v%2?-(v+1)/2:v/2}}
 };
 const sub=(size,bps)=>{
   bit();const type=get(6);let wasted=0;if(bit())wasted=unary()+1;bps-=wasted;const x=new Float64Array(size);
   if(type===0)x.fill(signed(bps));
   else if(type===1)for(let i=0;i<size;i++)x[i]=signed(bps);
   else{
     const order=type>=32?type-31:type-8;if(type<8||type>12&&type<32)throw Error('FLAC の種類を読めません');
     for(let i=0;i<order;i++)x[i]=signed(bps);let c,shift=0;
     if(type>=32){const prec=get(4)+1;shift=signed(5);c=Array.from({length:order},()=>signed(prec))}else c=[[],[1],[2,-1],[3,-3,1],[4,-6,4,-1]][order];
     residual(x,order,size);const div=2**shift;
     for(let i=order;i<size;i++){let s=0;for(let k=0;k<order;k++)s+=c[k]*x[i-1-k];x[i]+=Math.floor(s/div)}
   }
   if(wasted)for(let i=0;i<size;i++)x[i]*=2**wasted;return x;
 };
 while(at<total){
   const start=pos>>3;if(get(14)!==0x3ffe)throw Error('FLAC の区切りが見つかりません');get(2);
   const bs=get(4),sr=get(4),mode=get(4),ss=get(3);bit();let lead=0;while(b[pos>>3]&(128>>lead))lead++;pos+=8*Math.max(1,lead);
   const size=bs===1?192:bs<6?576<<(bs-2):bs===6?get(8)+1:bs===7?get(16)+1:256<<(bs-8);if(sr===12)get(8);else if(sr>12)get(16);get(8);
   const bps=[bits,8,12,0,16,20,24,32][ss],a=sub(size,bps+(mode===9?1:0)),c=mode?sub(size,bps+(mode===8||mode===10?1:0)):a;
   pos=(pos+7)&~7;let crc=0;for(let i=start;i<pos>>3;i++)crc=(crc<<8&0xffff)^crcTable[crc>>8^b[i]];if(get(16)!==crc)throw Error('FLAC が壊れています');
   for(let i=0,n=Math.min(size,total-at);i<n;i++){
     let l=a[i],r=c[i];if(mode===8)r=l-r;else if(mode===9)l+=r;else if(mode===10){const m=l*2+(Math.abs(r)%2);l=(m+r)/2;r=(m-r)/2}
     out[0][at+i]=l*scale;out[1][at+i]=r*scale;
   }
   at+=size;
 }
 return {L:out[0],R:out[1],rate,frames:total};
}
