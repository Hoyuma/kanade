// 原譜の計算は画面と別の所で行う。再生と操作を止めないため。
import {detect} from './print-detect.mjs';
import {fit} from './print-fit.mjs';
import {settle} from './engine-notation.mjs';
import {mapOf} from './print-map.mjs';
onmessage=({data:{id,page,up,fit:job}})=>{
 try{
   if(page){const {width:w,height:h,data}=page,g=new Uint8Array(w*h);for(let i=0,j=0;i<g.length;i++,j+=4)g[i]=(data[j]*299+data[j+1]*587+data[j+2]*114+500)/1000|0;return postMessage({id,value:detect(g,w,h,up)})}
   const piece=settle(job.piece);postMessage({id,value:mapOf(fit(piece,job.pages,job.pins),job.pages)});
 }catch(e){postMessage({id,error:e.message})}
};
