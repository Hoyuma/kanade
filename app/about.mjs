// 曲の情報・表紙・タグの候補。音楽とは別に持ち、版を増やさない。
// 1つずつ [値, 時刻, 書いた人] で持ち寄るので、別々の PC で書いても互いに消えない。
// PC の画面、AI の道具（MCP）、持ち出し用 PC との受け渡しで同じ決まりを使う。
export const aboutFields=[['composer','作曲'],['arranger','編曲'],['band','編成'],['event','演奏会'],['level','難度'],['tempoNote','目標テンポ・時間'],['publisher','出版・出典'],['memo','メモ']];
const names=new Set(aboutFields.map(([k])=>k)),USER='user',most={memo:500},coverMax=30000;
export const tidy=(k,v)=>{if(!names.has(k))return null;if(k==='level'){const n=Number(v);return v===''||v==null?'':Number.isInteger(n)&&n>=1&&n<=5?n:null}return typeof v==='string'?v.replace(/[\x00-\x08\x0b-\x1f\x7f]/g,'').trim().slice(0,most[k]??120):null};
const tagOk=t=>typeof t==='string'&&t.length>0&&t.length<=30&&!/[\x00-\x1f]/.test(t),who=s=>String(s??'').replace(/[\x00-\x1f]/g,'').slice(0,60)||'?';
export const blankAbout=()=>({facts:{},ideas:{},tags:{},cover:null,use:null});
const kinds=['own','pdf','ai','auto'],singles=['cover','use','own','page','pdf','share','paper'];
const pictureOk=u=>typeof u==='string'&&u.length<=64000&&/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(u),pdfOk=p=>!!p&&typeof p.name==='string'&&p.name.length>0&&p.name.length<=120&&!/[\x00-\x1f\\/]/.test(p.name)&&Number.isInteger(p.size)&&p.size>0&&/^[0-9a-f]{64}$/.test(p.hash);
const newer=(a,b)=>!b||a.at(-2)>b.at(-2)||a.at(-2)===b.at(-2)&&JSON.stringify(a)>JSON.stringify(b);
/** Only what is known, from whoever sent it. A clock far ahead must not win for ever. */
export function cleanAbout(x,now=Date.now()){
 const out=blankAbout(),when=t=>Number.isSafeInteger(t)&&t>0?t>now+600000?now:t:0;
 for(const part of ['facts','ideas'])for(const [k,f] of Object.entries(x?.[part]??{})){if(!Array.isArray(f))continue;const v=part==='ideas'&&f[0]===null?null:tidy(k,f[0]);if(names.has(k)&&(v!==null||part==='ideas'&&f[0]===null)&&when(f[1]))out[part][k]=[v,when(f[1]),who(f[2])]}
 for(const [t,f] of Object.entries(x?.tags??{}).slice(0,200))if(tagOk(t)&&Array.isArray(f)&&['new','yes','no'].includes(f[0])&&when(f[2]))out.tags[t]=[f[0],String(f[1]??'').slice(0,120),when(f[2]),who(f[3])];
 if(Array.isArray(x?.cover)&&when(x.cover[1])){const svg=x.cover[0]===null?null:coverOf(x.cover[0],true);if(x.cover[0]===null||svg)out.cover=[svg,when(x.cover[1]),who(x.cover[2])]}
 for(const k of ['own','page'])if(Array.isArray(x?.[k])&&pictureOk(x[k][0])&&when(x[k][1]))out[k]=[x[k][0],when(x[k][1]),who(x[k][2])];
 if(Array.isArray(x?.pdf)&&when(x.pdf[1])&&pdfOk(x.pdf[0])){const {name,size,hash}=x.pdf[0];out.pdf=[{name,size,hash},when(x.pdf[1]),who(x.pdf[2])]}
 if(Array.isArray(x?.share)&&typeof x.share[0]==='boolean'&&when(x.share[1]))out.share=[x.share[0],when(x.share[1]),who(x.share[2])];
 if(Array.isArray(x?.paper)&&typeof x.paper[0]==='boolean'&&when(x.paper[1]))out.paper=[x.paper[0],when(x.paper[1]),who(x.paper[2])];
 if(Array.isArray(x?.use)&&kinds.includes(x.use[0])&&when(x.use[1]))out.use=[x.use[0],when(x.use[1]),who(x.use[2])];
 return out;
}
/** What a phone shows. Ideas stay on the PC; a page that belongs to an older PDF is left out. */
export const forPhone=a=>{const {facts,tags,cover,use,own,page,pdf,share,paper}=a??{};return {facts:facts??{},ideas:{},tags:tags??{},cover:cover??null,use:use??null,...(own?{own}:{}),...(pdf?{pdf}:{}),...(pdf&&page?.[1]>=pdf[1]?{page}:{}),...(share?{share}:{}),...(paper?{paper}:{})}};
/** Bring two together: the newer of each. */
export function joinAbout(a,b){
 const out=structuredClone({...blankAbout(),...a});
 for(const part of ['facts','ideas','tags'])for(const [k,f] of Object.entries(b?.[part]??{}))if(newer(f,out[part][k]))out[part][k]=f;
 for(const k of singles)if(b?.[k]&&newer(b[k],out[k]))out[k]=b[k];
 return out;
}
/** What is in a that b does not have, or has older. */
export function missingIn(b,a){const out={facts:{},ideas:{},tags:{}};let any=false;for(const part of ['facts','ideas','tags'])for(const [k,f] of Object.entries(a?.[part]??{}))if(JSON.stringify(b?.[part]?.[k])!==JSON.stringify(f)&&newer(f,b?.[part]?.[k]))out[part][k]=f,any=true;for(const k of singles)if(a?.[k]&&JSON.stringify(b?.[k])!==JSON.stringify(a[k])&&newer(a[k],b?.[k]))out[k]=a[k],any=true;return any?out:null}
const next=(a,part,k,now)=>Math.max(now,((part?a[part][k]:a[k])?.at(-2)??0)+1);
/** The user writes: that is what counts, and an idea for the same place is settled. */
export function userWrites(about,fields,now=Date.now()){
 const a=structuredClone({...blankAbout(),...about});
 for(const [k,raw] of Object.entries(fields)){const v=tidy(k,raw);if(v===null)throw Error(k==='level'?'難度は1〜5です':'この欄には書けません');if((a.facts[k]?.[0]??'')!==v||a.facts[k]?.[2]!==USER&&a.facts[k])a.facts[k]=[v,next(a,'facts',k,now),USER];else if(!a.facts[k])continue;if(a.ideas[k]?.[0]!=null&&a.ideas[k][0]===v)a.ideas[k]=[null,next(a,'ideas',k,now),USER]}
 return a;
}
/** An AI writes: into an empty place, or over what an AI wrote. What the user wrote stays, and gets an idea beside it. */
export function aiWrites(about,{fields={},tags=[],cover},by,now=Date.now()){
 const a=structuredClone({...blankAbout(),...about}),said={written:[],ideas:[],refused:[],tags:[]};by=who(by);if(by===USER)by='AI';
 for(const [k,raw] of Object.entries(fields)){const v=tidy(k,raw),old=a.facts[k];if(v===null||v===''){said.refused.push(k);continue}
   if(old&&old[0]===v)continue;
   if(!old||old[2]!==USER){a.facts[k]=[v,next(a,'facts',k,now),by];said.written.push(k)}else{a.ideas[k]=[v,next(a,'ideas',k,now),by];said.ideas.push(k)}}
 for(const t of tags.slice(0,12)){const name=typeof t==='string'?t:t?.name;if(!tagOk(name)){said.refused.push('タグ '+String(name).slice(0,20));continue}
   // What the user has decided about is not asked again.
   if(a.tags[name]&&a.tags[name][0]!=='new')continue;a.tags[name]=['new',String(t?.why??'').replace(/[\x00-\x1f]/g,'').slice(0,120),next(a,'tags',name,now),by];said.tags.push(name)}
 if(cover!=null){a.cover=[coverOf(cover),next(a,null,'cover',now),by];said.cover=true}
 return {about:a,said};
}
export function settleIdea(about,k,take,now=Date.now()){const a=structuredClone(about),i=a.ideas[k];if(!i||i[0]===null)return a;if(take)a.facts[k]=[k==='memo'&&a.facts.memo?.[0]?(a.facts.memo[0]+'\n'+i[0]).slice(0,500):i[0],next(a,'facts',k,now),USER];a.ideas[k]=[null,next(a,'ideas',k,now),USER];return a}
/** picks: name → true (put on) or false. */
export function settleTags(about,picks,now=Date.now()){const a=structuredClone({...blankAbout(),...about});for(const [t,on] of Object.entries(picks))if(a.tags[t])a.tags[t]=[on?'yes':'no',a.tags[t][1],next(a,'tags',t,now),USER];return a}
/** A small picture for the cards: what the user chose, or the first page of the PDF. */
export function putPicture(about,k,url,by=USER,now=Date.now()){if(!['own','page'].includes(k)||!pictureOk(url))throw Error('表紙の画像を確かめてください');const a=structuredClone({...blankAbout(),...about});a[k]=[url,next(a,null,k,now),k==='own'?USER:who(by)];if(k==='own')a.use=['own',next(a,null,'use',now),USER];return a}
/** Which PDF the piece was made from. The file itself lies in the folder of the piece. */
export function putPdf(about,pdf,by=USER,now=Date.now()){if(!pdfOk(pdf))throw Error('PDF を確かめてください');if(about?.pdf?.[0].hash===pdf.hash)return about;const a=structuredClone({...blankAbout(),...about});a.pdf=[pdf,next(a,null,'pdf',now),who(by)];if(by===USER)a.use=['pdf',next(a,null,'use',now),USER];return a}
/** The PDF itself goes to the phones only for a piece the user has said so for. */
export const sharePdf=(about,on,now=Date.now())=>{const a=structuredClone({...blankAbout(),...about});a.share=[!!on,next(a,null,'share',now),USER];return a};
/** Pictures of the original print leave this PC only for a piece the user has said so for
 *  (decided 2026-12-26). The permission for the PDF itself is another one, and says nothing here. */
export const paperGoes=about=>about?.paper?.[0]===true;
export const paperToPhone=(about,on,now=Date.now())=>{const a=structuredClone({...blankAbout(),...about});a.paper=[!!on,next(a,null,'paper',now),USER];return a};
const has={own:a=>!!a.own,pdf:a=>!!a.pdf,ai:a=>!!a.cover?.[0],auto:()=>true};
/** What the user picked, if it is still there; or the first there is. */
const using=a=>a.use&&has[a.use[0]](a)?a.use[0]:kinds.find(k=>has[k](a));
/** The same from another device, later perhaps: what was decided first stays. */
export const decideTags=(about,picks,now=Date.now())=>settleTags(about,Object.fromEntries(Object.entries(picks).filter(([t])=>about?.tags?.[t]?.[0]==='new')),now);
export const useCover=(about,which,now=Date.now())=>{if(!kinds.includes(which)||!has[which]({...blankAbout(),...about}))throw Error('表紙を選び直してください');const a=structuredClone({...blankAbout(),...about});a.use=[which,next(a,null,'use',now),USER];return a};
/** For lists: plain values, who wrote them, ideas, waiting tags. The picture itself is fetched when it is shown. */
export function aboutView(about){
 const a={...blankAbout(),...about},values={},by={},ideas={};for(const [k,[v,,w]] of Object.entries(a.facts))if(v!==''){values[k]=v;if(w!==USER)by[k]=w}for(const [k,[v,,w]] of Object.entries(a.ideas))if(v!=null&&v!==values[k])ideas[k]=[v,w];
 return {values,by,ideas,tags:Object.entries(a.tags).filter(([,f])=>f[0]==='new').map(([name,[,why,,w]])=>({name,why,by:w})),cover:a.cover?.[0]?a.cover[1]:0,own:a.own?.[1]??0,pdf:a.pdf?{name:a.pdf[0].name,size:a.pdf[0].size,at:a.pdf[1]}:null,page:a.pdf&&a.page?.[1]>=a.pdf[1]?a.page[1]:0,share:!!a.share?.[0],paper:paperGoes(a),use:using(a)};
}
// ---- A picture from an AI. Only shapes and colours: no script, no style, nothing fetched, no words.
const shapes={svg:'viewBox',g:'',defs:'',path:'d',rect:'x y width height rx ry',circle:'cx cy r',ellipse:'cx cy rx ry',line:'x1 y1 x2 y2',polyline:'points',polygon:'points',linearGradient:'x1 y1 x2 y2 gradientUnits gradientTransform',radialGradient:'cx cy r fx fy gradientUnits gradientTransform',stop:'offset stop-color stop-opacity',clipPath:'clipPathUnits'};
const common='id fill stroke stroke-width stroke-linecap stroke-linejoin stroke-dasharray stroke-opacity fill-opacity fill-rule opacity transform clip-path',paint=/^url\(#[\w-]{1,40}\)$/;
export function coverOf(svg,quiet=false){
 const no=m=>{if(quiet)return null;throw Error('表紙の SVG　'+m)};
 if(typeof svg!=='string'||!svg.trim())return no('文字で渡してください');if(svg.length>coverMax)return no('大きすぎます（'+svg.length+'字、上限 '+coverMax+'字）。形を減らしてください');
 const src=svg.replace(/<!--[\s\S]*?-->/g,'').trim(),open=[];let out='',at=0,n=0;const re=/<(\/?)([A-Za-z][\w:-]*)((?:\s+[\w:-]+\s*=\s*(?:"[^"<>]*"|'[^'<>]*'))*)\s*(\/?)>/g;
 for(let m;m=re.exec(src);){
   if(src.slice(at,m.index).trim())return no('図形だけにしてください（文字は使えません）');at=re.lastIndex;const [,end,tag,rest,self]=m;
   if(!Object.hasOwn(shapes,tag))return no('使えない要素　'+tag.slice(0,20)+'。使えるもの　'+Object.keys(shapes).join(' '));
   if(end){if(open.pop()!==tag)return no('閉じ方が合いません　'+tag);out+='</'+tag+'>';continue}
   if((tag==='svg')!==(n===0)||++n>1500)return no(n>1500?'形が多すぎます':'svg を1つだけにしてください');
   const allowed=new Set((common+' '+shapes[tag]).split(' ')),seen=new Set();let attrs='';
   for(const [,k,,v1,v2] of rest.matchAll(/([\w:-]+)\s*=\s*("([^"]*)"|'([^']*)')/g)){
     const v=(v1??v2).trim();if(k==='xmlns'||tag==='svg'&&['width','height','preserveAspectRatio'].includes(k))continue;
     if(!allowed.has(k))return no('使えない指定　'+tag+' の '+k.slice(0,20));if(seen.has(k))return no('同じ指定が2つあります　'+k);seen.add(k);
     if(/[&\\]/.test(v)||/url/i.test(v)&&!paint.test(v)||!/^[-+\w\s.,#%()]*$/.test(v))return no('使えない値　'+k);attrs+=' '+k+'="'+v+'"';
   }
   if(tag==='svg'){if(!/^[-\d.]+(?:[\s,]+[-\d.]+){3}$/.test(/ viewBox="([^"]*)"/.exec(attrs)?.[1]??''))return no('viewBox を付けてください（横16：縦10。例　0 0 160 100）');attrs=' xmlns="http://www.w3.org/2000/svg"'+attrs+' preserveAspectRatio="xMidYMid meet"'}
   out+='<'+tag+attrs+(self?'/>':'>');if(!self)open.push(tag);
 }
 if(!n||open.length||src.slice(at).trim())return no('形を確かめてください。属性は " で囲み、要素は閉じます');return out;
}
/** Whole, never cut: another shape than 16:10 gets a margin, and its maker is told. */
export const coverShape=svg=>{const [,,w,h]=/ viewBox="([^"]*)"/.exec(svg)[1].split(/[\s,]+/).map(Number);return w/h};
export const coverUrl=svg=>'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
// ---- The picture that is always there: how the piece begins.
/** The first bars with music, and the two players that tell most: the tune and the bass. */
export function opening(piece,span=3){
 const parts=piece.parts.filter(p=>p.notes.length);if(!parts.length)return null;
 const first=Math.min(...parts.map(p=>p.notes[0].at)),from=Math.max(1,piece.starts.findLastIndex((s,b)=>b>0&&s<=first)),to=Math.min(piece.bars,from+span-1),a=piece.starts[from],z=piece.starts[to+1];
 const cut=parts.map(p=>({...p,notes:p.notes.filter(n=>n.at>=a&&n.at<z)})).filter(p=>p.notes.length),high=p=>p.notes.reduce((s,n)=>s+(n.midi??0),0)/p.notes.length,tune=[...cut].sort((p,q)=>Math.min(q.notes.length,24)*2+high(q)-Math.min(p.notes.length,24)*2-high(p))[0],bass=[...cut].filter(p=>p!==tune).sort((p,q)=>high(p)-high(q))[0];
 const keep=cut.filter(p=>p===tune||p===bass),ids=new Set(keep.map(p=>p.id)),{written,...rest}=piece;void written;
 return {piece:{...rest,sections:[],parts:keep.map(p=>({...p,name:' ',dynamics:p.dynamics.filter(d=>d.at<z)})),mix:Object.fromEntries(Object.entries(piece.mix??{}).filter(([k])=>ids.has(k)))},bar:from,span:to-from+1,part:tune.id};
}
