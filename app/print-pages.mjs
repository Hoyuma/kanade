// 原譜のページを、送れる画像にする。白い紙に、線の切れない細かさで。元の PDF は PC から出さない。
// Grey that belongs to the paper becomes white, ink becomes one of three darks. Four
// tones pack very small without loss, and staff lines stay whole (docs/PRINT.md, 5).
export const fullSide=3300,smallSide=1300;
/** Four tones from grey, against the paper around each dot. data: RGBA, changed in place. */
export function whiten(data,W,H){
 const w=Math.max(1,W>>5),h=Math.max(1,H>>5),seen=new Uint32Array(w*h*16),paper=new Float32Array(w*h),grey=new Uint8Array(W*H);
 for(let i=0,j=0;i<grey.length;i++,j+=4)grey[i]=(data[j]*299+data[j+1]*587+data[j+2]*114+500)/1000|0;
 for(let y=0;y<H;y++){const r=Math.min(h-1,y>>5)*w,o=y*W;for(let x=0;x<W;x++)seen[(r+Math.min(w-1,x>>5))*16+(grey[o+x]>>4)]++}
 // The paper of a tile is the tone that most of its lighter half has. A tile full of ink asks its neighbours.
 for(let t=0;t<w*h;t++){let k=15,top=0;for(let q=15;q>=6;q--)if(seen[t*16+q]>top){top=seen[t*16+q];k=q}paper[t]=top?k*16+8:0}
 const at=(x,y)=>{let m=0;for(let j=Math.max(0,y-1);j<=Math.min(h-1,y+1);j++)for(let i=Math.max(0,x-1);i<=Math.min(w-1,x+1);i++)m=Math.max(m,paper[j*w+i]);return m||255},near=Float32Array.from(paper,(_,t)=>at(t%w,t/w|0));
 for(let y=0;y<H;y++){const r=Math.min(h-1,y>>5)*w,o=y*W;for(let x=0;x<W;x++){const v=grey[o+x]/near[r+Math.min(w-1,x>>5)],c=v>.84?255:v>.62?170:v>.38?85:0,j=(o+x)*4;data[j]=data[j+1]=data[j+2]=c;data[j+3]=255}}
 return data;
}
const encode=async(c,quality)=>{const b=await c.convertToBlob({type:'image/webp',quality});if(b.type!=='image/webp')throw Error('この PC のブラウザー部品では、原譜を画像にできません');return b};
/** picture: a page, upright and level. full: every line, for looking closely. small: to turn quickly. Runs in a worker. */
export async function pagePictures(picture){
 const {width:w,height:h}=picture,canvas=new OffscreenCanvas(w,h),g=canvas.getContext('2d',{willReadFrequently:true});g.drawImage(picture,0,0);const d=g.getImageData(0,0,w,h);whiten(d.data,w,h);g.putImageData(d,0,0);
 // Quality 1 is lossless WebP here.
 const full=await encode(canvas,1),k=Math.min(1,smallSide/Math.max(w,h)),c=new OffscreenCanvas(Math.round(w*k),Math.round(h*k)),s=c.getContext('2d');s.imageSmoothingQuality='high';s.drawImage(canvas,0,0,c.width,c.height);
 return {w,h,full,small:await encode(c,.45)};
}
