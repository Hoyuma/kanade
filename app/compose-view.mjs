// The four views of a piece. Each draws from the piece alone and reports what
// was touched; nothing here changes the music.
import {Q,barOf,dynamicsOf,layersOf,meterAt,segments} from './engine-notation.mjs';
import {gridLines} from './fine-values.mjs';
import {linesOf} from './sheet-plan.mjs';
import {instruments} from './engine-library.mjs';
import {strokeNames} from './engine-electro.mjs';
import {clefBase as base,crossed,inKey as keyAcc,keyFor,midiAt,pageNote,readingOf,stavesOf,strokeLine as drumLine} from './engine-notate.mjs';
export const esc=s=>String(s).replace(/[&<>"]/g,c=>'&#'+c.charCodeAt(0)+';');
const tint={'弦':'#a2562a','木管':'#2d7a5b','金管':'#b07a12','撥弦・鍵盤':'#3f68b0','打楽器':'#8a4a86','自作の音':'#4d5a68','シンセ':'#1f7f97','鍵盤・オルガン':'#3f68b0','エレキ・ギター':'#b3472f','ドラムセット・電子ドラム':'#6f4a9c','送られた音':'#5b6b2f'};
export const colorOf=p=>tint[instruments[p.inst].family];
export const strokes={...strokeNames,bd:'大太鼓',bdroll:'大太鼓ロール',crash:'合わせシンバル',swell:'シンバル cresc.',sus:'吊りシンバル',gong:'銅鑼',sd:'小太鼓',tom:'トム',tomstick:'トム（棒）',anvil:'金床',tri:'トライアングル',tree:'ウィンドチャイム'};
const kana=['ド','ド♯','レ','ミ♭','ミ','ファ','ファ♯','ソ','ソ♯','ラ','シ♭','シ'];
export const pitchName=n=>n.stroke?strokes[n.stroke]??n.stroke:kana[n.midi%12]+(Math.floor(n.midi/12)-1);
const FONT='"Yu Gothic UI",system-ui',phone=()=>innerWidth<=860;
export function canvas(w,h,draw,label){
 // A tall score on a dense screen would be a picture of 9 million dots. Above a
 // limit it is drawn a little coarser, so that drawing never holds up the music.
 const c=document.createElement('canvas'),r=Math.min(devicePixelRatio||1,Math.max(1,Math.sqrt((phone()?5e6:16e6)/(w*h))));c.width=Math.ceil(w*r);c.height=Math.ceil(h*r);c.style.width=w+'px';c.style.height=h+'px';c.setAttribute('role','img');c.setAttribute('aria-label',label);
 const g=c.getContext('2d');g.scale(r,r);draw(g,w,h);return c;
}
const cursor=(top,height)=>{const d=document.createElement('div');d.className='cur';d.style.top=top+'px';d.style.height=height+'px';return d};
const total=p=>p.end;
export function form(v,S,on){
 const P=S.piece,w=Math.max(330,v.clientWidth-28),lw=phone()?0:112,W=w-lw-2,bx=t=>lw+t/total(P)*W,wrap=document.createElement('div');wrap.className='form';
 const levels=new Map(P.parts.map(p=>[p.id,dynamicsOf(p)])),head=canvas(w,150,(g,w,h)=>{
   P.sections.forEach((s,i)=>{const a=bx(P.starts[s.from]),z=bx(P.starts[Math.min(s.to,P.bars)+1]);g.fillStyle=['#e4e8f3','#e3efe6','#f8ecd4','#f7dcd2','#e9e3f3'][i%5];g.beginPath();g.roundRect(a+1,2,Math.max(4,z-a-2),40,7);g.fill();if(S.range&&S.range[0]===s.from&&S.range[1]===s.to){g.strokeStyle='#4a3cc0';g.lineWidth=2;g.stroke()}g.save();g.beginPath();g.rect(a,0,z-a-4,44);g.clip();g.fillStyle='#1f1d1a';g.font='600 13px '+FONT;g.fillText(s.name,a+8,19);g.fillStyle='#6c665c';g.font='11.5px '+FONT;g.fillText(s.from+'–'+s.to,a+8,35);g.restore()});
   if(!P.sections.length){g.fillStyle='#6c665c';g.font='13px '+FONT;g.fillText('「曲の設定」で区間（始まり・サビなど）を作れます',lw+8,26)}
   const e=Array(P.bars+1).fill(0);for(const p of P.parts)if(on.heard(p.id))for(const n of p.notes)e[barOf(P,n.at)]+=n.dur*levels.get(p.id)(n.at)**1.6;const m=Math.max(...e)||1,pt=b=>[bx((P.starts[b]+P.starts[b+1])/2),h-12-e[b]/m*82];
   g.beginPath();g.moveTo(bx(0),h-10);for(let b=1;b<=P.bars;b++)g.lineTo(...pt(b));g.lineTo(bx(P.end),h-10);g.closePath();g.fillStyle='#4a3cc022';g.fill();g.beginPath();for(let b=1;b<=P.bars;b++)b>1?g.lineTo(...pt(b)):g.moveTo(...pt(b));g.strokeStyle='#4a3cc0';g.lineWidth=2;g.stroke();
   if(lw){g.fillStyle='#6c665c';g.font='12px '+FONT;g.fillText('盛り上がり',6,h-46)}
 },'区間と盛り上がり');
 const rh=phone()?18:20,rows=canvas(w,P.parts.length*rh+18,(g,w,h)=>{
   P.parts.forEach((p,r)=>{const y=r*rh,sel=p.id===S.part;if(sel){g.fillStyle='#ebe8fb';g.fillRect(0,y,w,rh)}
     if(lw){g.fillStyle=sel?'#4a3cc0':'#1f1d1a';g.font='12px '+FONT;g.save();g.beginPath();g.rect(0,y,lw-4,rh);g.clip();g.fillText(p.name,6,y+14);g.restore()}
     if(p.notes.length){g.fillStyle=colorOf(p);let lo=127,hi=0;for(const n of p.notes){lo=Math.min(lo,n.midi);hi=Math.max(hi,n.midi)}hi=Math.max(hi,lo+1);const lev=levels.get(p.id);for(const n of p.notes){g.globalAlpha=(on.heard(p.id)?1:.15)*(.25+.75*lev(n.at));g.fillRect(bx(n.at),y+rh-4-(n.midi-lo)/(hi-lo)*(rh-7),Math.max(1.4,bx(n.dur)-bx(0)-.5),2.4)}g.globalAlpha=1}
     g.strokeStyle='#ece7dc';g.beginPath();g.moveTo(0,y+rh);g.lineTo(w,y+rh);g.stroke()});
   g.fillStyle='#6c665c';g.font='11px '+FONT;const every=Math.max(1,Math.ceil(P.bars/14));for(let b=1;b<=P.bars;b+=every)g.fillText(b,bx(P.starts[b])+2,h-5);
 },'全パートの動き');
 const map=document.createElement('div');map.className='map';map.append(head,rows);wrap.append(map);v.append(wrap);const cur=cursor(12,150+P.parts.length*rh+18);v.append(cur);
 const at=e=>{const r=map.getBoundingClientRect();return [(e.clientX-r.left-lw)/W*total(P),e.clientY-r.top]};
 map.onclick=e=>{const [t,y]=at(e);if(y>150){const p=P.parts[Math.min(P.parts.length-1,(y-150)/rh|0)];if(p)on.part(p.id)}if(t>=0){on.seek(Math.min(t,P.end-1));if(y<44){const b=barOf(P,t),s=P.sections.find(s=>b>=s.from&&b<=s.to);if(s)on.range([s.from,Math.min(s.to,P.bars)],s.name)}}};
 map.ondblclick=()=>on.view('score');
 return {x:t=>{cur.style.left=bx(t)+14+'px'}};
}
// ---- Staves
const G={g:'\uE050',f:'\uE062',c:'\uE05C',t:'\uE05C',perc:'\uE069','#':'\uE262','##':'\uE263',b:'\uE260',bb:'\uE264',n:'\uE261',1:'\uE0A2',2:'\uE0A3',4:'\uE0A4',x:'\uE0A9'},R={1:'\uE4E3',2:'\uE4E4',4:'\uE4E5',8:'\uE4E6',16:'\uE4E7',32:'\uE4E8',64:'\uE4E9',128:'\uE4EA',256:'\uE4EB',512:'\uE4EC',1024:'\uE4ED'},flagUp={8:'\uE240',16:'\uE242',32:'\uE244',64:'\uE246',128:'\uE248',256:'\uE24A',512:'\uE24C',1024:'\uE24E'},flagDown={8:'\uE241',16:'\uE243',32:'\uE245',64:'\uE247',128:'\uE249',256:'\uE24B',512:'\uE24D',1024:'\uE24F'};
const letters='CDEFGAB',accName={'-2':'bb','-1':'b',0:'',1:'#',2:'##'};
const signs={'#':[38,35,39,36,33,37,34],b:[34,37,33,36,32,35,31]},shift={g:0,f:-14,c:-7,t:-9};
// Two readings of the same music. "full" is a conductor's score: every
// instrument, bracketed by family. "part" is one player's sheet: the whole
// piece on wrapped lines, with long rests gathered into one bar.
// 行を固定: every player keeps the same place on every page, so that an eye on one
// of them never loses it. The room of a staff is what the whole piece needs of it,
// worked out once. A piece is never changed in place, so it can be kept.
const reaches=new WeakMap();
function reach(P,l,mode){
 let known=reaches.get(P);if(!known)reaches.set(P,known=new Map());const key=[mode,l.p.id,l.i].join('/');
 if(!known.has(key)){let hi=base[l.clef]+8,lo=base[l.clef],bar=0,fifths;for(const n of [...l.notes].sort((a,b)=>a.at-b.at)){const b=barOf(P,n.at);if(b!==bar){bar=b;fifths=keyFor(P,b,l.shift.semi)}const k=pageNote(P,n,l.shift,fifths).step;hi=Math.max(hi,k);lo=Math.min(lo,k)}known.set(key,[hi,lo])}
 return known.get(key);
}
export const rowsKept=()=>{try{return localStorage.getItem('kanade-rows')!=='sounding'}catch{return true}};
export const keepRows=on=>{try{localStorage.setItem('kanade-rows',on?'steady':'sounding')}catch{}};
// How many bars a page of the score shows, song by song, on this device.
export const barChoices=[1,2,4,8,16];
export const barsKept=id=>{try{const n=+localStorage.getItem('kanade-bars:'+id);return barChoices.includes(n)?n:null}catch{return null}};
export const keepBars=(id,n)=>{try{if(n==null)localStorage.removeItem('kanade-bars:'+id);else localStorage.setItem('kanade-bars:'+id,n)}catch{}};
/** how: where the page has a plan of its own, whether it is auto, fixed or manual. */
export const barsSelect=(now,attr,how)=>'<select '+attr+' aria-label="1行の小節数">'+(how?'<option value="auto"'+(how==='auto'?' selected':'')+'>'+(how==='auto'?'自動 '+now+'小節':'自動')+'</option>'+(how==='manual'?'<option value="manual" selected>行ごとに指定</option>':''):'')+[...new Set([...barChoices,now])].sort((a,b)=>a-b).map(n=>'<option value="'+n+'"'+(n===now&&(!how||how==='fixed')?' selected':'')+'>'+n+'小節</option>').join('')+'</select>';
// The bars of a player's sheet: one by one, or a run of empty ones. cuts: bars that
// must begin a cell of their own, because a line was made to begin there.
const cellsKept=new WeakMap();
function cellsOf(P,me,cuts=[]){
 let known=cellsKept.get(P);if(!known)cellsKept.set(P,known=new Map());const key=me.id+'/'+cuts.join(),hit=known.get(key);if(hit)return hit.map(c=>({...c}));
 const cells=[],own=new Set(cuts),full=new Set();for(const n of me.notes)for(let b=barOf(P,n.at);b<=P.bars&&P.starts[b]<n.at+n.dur;b++)full.add(b);
 const mark=b=>own.has(b)||P.sections.some(s=>s.from===b)||P.meters.some(m=>m.bar===b)||P.keys.some(k=>k.bar===b)||P.tempos.some(t=>t.bar===b);
 for(let b=1;b<=P.bars;b++){const c=cells.at(-1);if(c&&c.rest&&!full.has(b)&&!mark(b))c.to=b;else cells.push({from:b,to:b,rest:!full.has(b)})}
 if(known.size>12)known.clear();known.set(key,cells);return cells.map(c=>({...c}));
}
// Room follows the notes, not the clock: every onset gets space, long gaps a little more.
function measureCells(P,lines,cells,sp,one){
 const rowsOf=lines.map(l=>layersOf({id:l.p.id,notes:l.notes}));
 for(const c of cells){
   if(c.to>c.from)c.marks=null;
   else{const a=P.starts[c.from],z=P.starts[c.from+1],on=new Set([a]);for(const rows of rowsOf)for(const lane of rows)for(const s of segments(P,lane,c.from))on.add(s.at);const t=[...on].sort((p,q)=>p-q);let sum=0;c.marks=[[a,0]];t.forEach((v,i)=>{sum+=Math.max(.62,((t[i+1]??z)-v)/Q)**.6;c.marks.push([t[i+1]??z,sum])});c.sum=sum}
   const label=(P.sections.find(s=>s.from===c.from)?.name.length??0)*14+(P.tempos.some(t=>t.bar===c.from)?92:0);c.need=one?Math.max(label+8,sp*Math.max(9,(c.sum??0)*3.6+3)):c.sum+.9;
 }
 return cells;
}
/** Sizes, players and heights of a page. S.page: {lines:[cells of a line…],widest,tight,gap,snug,sky}.
 *  gap: what each row takes in addition, to fill the screen. A score gives most of it to its staves.
 *  snug: {inside: what each staff gives up, rows: what each row does}, where they move together. */
function frame(P,S,width){
 const set=S.page,one=S.layout==='part',small=phone(),w=Math.max(330,width-2),lw=one?10:small?46:118,full=small?6:6.8,
   // Many bars on a page: everything gets smaller, the same on every page.
   sp=one?(small?8:10):Math.max(3.1,full*Math.min(1,(w-lw-full*10)/(set?.widest??S.span)/(full*12))),first=set?set.lines[0][0].from:S.bar,last=set?set.lines.at(-1).at(-1).to:Math.min(P.bars,first+S.span-1),me=P.parts.find(p=>p.id===S.part)??P.parts[0],steady=!one&&S.steady!==false,title=set?first===1:one||first===1;
 const shown=one?[me]:P.parts.filter(p=>steady||p.id===S.part||p.notes.some(n=>n.at<P.starts[last+1]&&n.at+n.dur>P.starts[first]));
 const lines=shown.flatMap(p=>stavesOf(p,S.pitch).map((s,i,all)=>({...s,p,i,all:all.length}))),top0=title?steady?82:102:set?.tight?40:steady?82:54;
 // A staff takes the height its own notes need, so nothing runs into its neighbour.
 let sum0=0;for(const l of lines){let hi=base[l.clef]+8,lo=base[l.clef];if(steady||one&&set)[hi,lo]=reach(P,l,S.pitch);else for(const n of l.notes){if(!one&&(n.at>=P.starts[last+1]||n.at+n.dur<=P.starts[first]))continue;const k=pageNote(P,n,l.shift,keyFor(P,first,l.shift.semi)).step;hi=Math.max(hi,k);lo=Math.min(lo,k)}
   l.above=sp*Math.max(3.4,(hi-base[l.clef]-8)/2+(one?3.4:2.8));l.below=sp*Math.max(one?5:3.6,(base[l.clef]-lo)/2+(one?5:4));l.low=sp*Math.max(3.1,(base[l.clef]-lo)/2+2.9);const tiny=l.notes.reduce((s,n)=>Math.min(s,n.dur),Q);if(tiny<Q/28){const more=sp*(1.9+.8*Math.max(0,Math.ceil(Math.log2(Q/64/tiny))));l.low+=more;l.below+=more} // five beams and more
   l.y=sum0+l.above;sum0+=l.above+sp*4+l.below}
 const gap=set?.gap??0,wide=one||gap<=0?0:gap*.85/lines.length;if(wide){lines.forEach((l,i)=>{l.y+=wide*i;l.below+=wide});sum0+=wide*lines.length}
 const snug=set?.snug;if(snug){let up=0;lines.forEach((l,i)=>{l.y-=up;const q=snug.inside[i]??0;l.below-=q;up+=q});sum0-=up}
 // Where each row begins, and the end of the last one.
 const sysH=gap-wide*lines.length+sum0+(one?sp*3.4:30),tops=[top0];for(let k=0;k<(set?.lines.length??0);k++)tops.push(tops[k]+sysH-(snug?.rows[k]??0));
 return {set,one,small,w,lw,sp,first,last,me,steady,title,lines,top0,sum0,sysH,tops,sky:snug?set.sky:null};
}
/** How far the rows can move together before anything of theirs meets. A row is as high as
 *  the highest and the lowest note of the whole piece need, with room for signs; few rows use
 *  all of it. → {inside: under each staff, pairs: after each row, ends: after a row that is the
 *  last of a page, sky: per row what each staff leaves free above and below}, or null where
 *  the staves change from page to page. */
export function slackOf(P,S,width,rows,widest){
 const f=frame(P,{...S,page:{lines:[rows[0]],widest}},width),{one,sp,lines}=f;if(!lines.length||!one&&!f.steady)return null;
 const rowAt=[],sky=rows.map(()=>({up:[],down:[]})),last=lines.length-1;rows.forEach((r,k)=>{for(let b=r[0].from;b<=r.at(-1).to;b++)rowAt[b]=k});
 lines.forEach((l,i)=>{
   const [hi,lo]=reach(P,l,S.pitch),B=base[l.clef],low=x=>sp*Math.max(3.1,(B-x)/2+2.9),seen=rows.map(r=>({hi:B+8,lo:B,plain:!r.some(c=>c.to>c.from),quiet:one||!l.p.dynamics.length}));
   for(const n of l.notes){const a=barOf(P,n.at),z=barOf(P,n.at+n.dur-1),step=pageNote(P,n,l.shift,keyFor(P,a,l.shift.semi)).step,odd=(n.layer??1)>1||n.dur%(Q/8)!==0;for(let k=rowAt[a];k<=rowAt[z];k++){const s=seen[k];s.hi=Math.max(s.hi,step);s.lo=Math.min(s.lo,step);if(odd)s.plain=false}}
   if(one)for(const d of l.p.dynamics){const k=rowAt[barOf(P,Math.min(d.at,P.end-1))];if(seen[k])seen[k].quiet=false}
   // One voice of simple values inside the staff needs little above it; without dynamics little below.
   seen.forEach((s,k)=>{sky[k].up[i]=(hi-s.hi)/2*sp+(s.plain&&s.hi===B+8?sp*(one?1.3:.7):0);sky[k].down[i]=low(lo)-low(s.lo)+(s.plain&&s.quiet?sp*1.2:0)});
 });
 // Under the dynamics half a space stays free, above a row its number or its words.
 const end=lines[last].below-lines[last].low-sp*.6+(one?sp*3.4:30),least=l=>Math.max(0,Math.min(...l)),words=rows.map(r=>r.some(c=>P.sections.some(s=>s.from===c.from)||P.tempos.some(t=>t.bar===c.from))?36:18);
 const ends=sky.map(s=>Math.max(0,s.down[last]+end+12)),pairs=sky.map((s,k)=>k+1<rows.length?Math.max(0,s.down[last]+end+sky[k+1].up[0]-words[k+1]):ends[k]);
 return {inside:lines.map((_,i)=>i===last?0:least(sky.map(s=>s.down[i]+s.up[i+1]+sp*.5))),pairs,ends,sky};
}
/** How tall such a page will be, without drawing it. */
export function pageHeight(P,S,width){const f=frame(P,S,width);return {top:f.top0,row:f.sysH,height:Math.ceil((S.page?f.tops.at(-1):f.top0+f.sysH)+20)}}
/** The whole piece in lines, as the plan wants them. auto: bars on a line of a full score. */
export function scoreLines(P,S,width,plan,auto){
 const cuts=[...plan.bars.how==='manual'?plan.bars.at:[],...plan.rows.how==='manual'?plan.rows.at:[]].sort((a,b)=>a-b);
 if(S.layout!=='part')return linesOf(Array.from({length:P.bars},(_,i)=>({from:i+1,to:i+1})),plan,{auto});
 const f=frame(P,{...S,page:null,bar:1,span:1},width);return linesOf(measureCells(P,f.lines,cellsOf(P,f.me,cuts),f.sp,true),plan,{room:f.w-f.lw-f.sp*9});
}
export function score(v,S,on){
 const P=S.piece,{set,one,small,w,lw,sp,first,last,me,steady,title,lines,top0,sum0,sysH,tops,sky}=frame(P,S,v.clientWidth),hits=[];
 let cells=[];
 if(set)cells=set.lines.flat().map(c=>({...c}));else if(!one)for(let b=first;b<=last;b++)cells.push({from:b,to:b});else cells=cellsOf(P,me);
 measureCells(P,lines,cells,sp,one);
 const systems=[];
 if(set){let k=0;for(const l of set.lines)systems.push(cells.slice(k,k+=l.length))}
 else{let row=[],used=0;const room=w-lw-sp*9;for(const c of cells){if(one&&row.length&&used+c.need>room){systems.push(row);row=[];used=0}row.push(c);used+=c.need}systems.push(row)}
 const geometry=systems.map((row,k)=>{
   const f=Math.max(...lines.map(l=>Math.abs(keyFor(P,row[0].from,l.shift.semi)))),m=meterAt(P,row[0].from),time=m.bar===row[0].from,x0=lw+sp*(4.6+f*.95+(time?2.6:0)),W=w-x0-14,sum=row.reduce((a,c)=>a+c.need,0),fill=one&&(set?row.at(-1).to===P.bars:k===systems.length-1)?Math.min(1,sum/(W*.75)):1,edge=[x0];for(const c of row)edge.push(edge.at(-1)+c.need/sum*W*fill);return {row,edge,x0,f,m,time,y:set?tops[k]:top0+k*sysH,up:sky?.[k].up[0]??0,down:sky?.[k].down};
 });
 const find=t=>{const b=barOf(P,t);for(const s of geometry){const i=s.row.findIndex(c=>b>=c.from&&b<=c.to);if(i>=0)return [s,i]}return null};
 const bx=(s,i,t)=>{const c=s.row[i],l=s.edge[i],r=s.edge[i+1],a=P.starts[c.from],z=P.starts[c.to+1];let u=(t-a)/(z-a);if(c.marks){const k=Math.max(1,c.marks.findIndex(m=>m[0]>t)),m=c.marks[k]??c.marks.at(-1),n=c.marks[k-1];u=(n[1]+(m[1]-n[1])*(t-n[0])/(m[0]-n[0]||1))/c.sum}const room=r-l,pad=Math.min(sp*1.9,room*.2);return l+pad+u*(room-pad-Math.min(sp*.3,room*.03))};
 const families=[];lines.forEach((l,r)=>{const f=instruments[l.p.inst].family,g=families.at(-1);if(g?.f===f)g.b=r;else families.push({f,a:r,b:r})});
 const c=canvas(w,(set?tops.at(-1):top0+systems.length*sysH)+20,(g,w,h)=>{
   g.fillStyle='#fffefb';g.fillRect(0,0,w,h);const line=(a,b,c,d)=>{g.beginPath();g.moveTo(a,b);g.lineTo(c,d);g.stroke()},tie=(a,z,y,s)=>{g.lineWidth=1.1;g.beginPath();g.moveTo(a,y);g.quadraticCurveTo((a+z)/2,y+s*sp*.9,z,y);g.stroke()},put=(ch,x,y,k=4)=>{g.font=sp*k+'px Bravura';g.fillText(ch,x,y)};
   if(title){g.fillStyle='#1f1d1a';g.textAlign='center';g.font='600 '+(steady?18:small?20:26)+'px "Yu Mincho",serif';g.fillText(P.title,w/2,steady?26:36);g.textAlign='left';if(one){g.font='15px "Yu Mincho",serif';const tone=readingOf(me).pitch;g.fillText(me.name+((S.pitch??'written')==='written'&&tone.letter!=='C'?'　in '+tone.letter.replace('b','♭'):''),12,46)}}
   for(const sys of geometry){
     const {row,edge,time,m,y:Y0}=sys,end=edge.at(-1),rowTop=r=>Y0+lines[r].y;
     let told=0,named=0;const above=Y0+sys.up;row.forEach((c,i)=>{g.fillStyle='#8a8378';g.font='12px '+FONT;const no=c.to>c.from?c.from+'–'+c.to:''+c.from;let x=edge[i]+3;if(x>=told){g.fillText(no,x,above-4);told=x+g.measureText(no).width+5}if(x<named)return;const s=P.sections.find(s=>s.from===c.from);if(s){g.fillStyle='#4a3cc0';g.font='600 13px '+FONT;g.fillText(s.name,x,above-20);x+=g.measureText(s.name).width+10}const t=P.tempos.find(t=>t.bar===c.from);if(t){g.fillStyle='#1f1d1a';put('\uE1D5',x,above-21,2.1);g.font='600 12px Georgia';g.fillText(' = '+t.from+(t.ramp?' → '+t.to:''),x+sp*1.2,above-20);x+=sp*1.2+g.measureText(' = '+t.from+(t.ramp?' → '+t.to:'')).width+8}if(s||t)named=x});
     // Bar lines run through a family; brackets hold it together.
     g.strokeStyle='#8b857b';g.lineWidth=.9;for(const [k,x] of [lw,...edge.slice(1)].entries())if(k||lines.length>1)for(const q of k?families:[{a:0,b:lines.length-1}])line(x,rowTop(q.a),x,rowTop(q.b)+sp*4);
     if(!one)for(const q of families){g.fillStyle='#33302a';const a=rowTop(q.a)-2,z=rowTop(q.b)+sp*4+2;if(q.b>q.a){g.fillRect(lw-7,a,3,z-a);g.fillRect(lw-7,a,8,1.6);g.fillRect(lw-7,z-1.6,8,1.6)}}
     if(row.at(-1).to===P.bars){g.fillStyle='#33302a';for(const q of families)g.fillRect(end-1,rowTop(q.a),3.4,rowTop(q.b)-rowTop(q.a)+sp*4)}
     lines.forEach(({p,clef,notes,i,all,shift:move},r)=>{
       const f=keyFor(P,row[0].from,move.semi);
       const top=rowTop(r),B=base[clef],Y=d=>top+sp*4-(d-B)*sp/2,sel=!one&&p.id===S.part,col=sel?'#30268a':'#242329';
       if(sel){g.fillStyle='#ebe8fb70';g.fillRect(0,top-lines[r].above,w,lines[r].above+sp*4+lines[r].below)}g.globalAlpha=on.heard(p.id)?1:.3;g.strokeStyle='#8b857b';g.lineWidth=.8;for(let k=0;k<5;k++)line(lw,top+k*sp,end,top+k*sp);
       g.fillStyle=col;g.strokeStyle=col;if(!i&&!one){g.font=(sel?'700 ':'')+'12px '+FONT;g.save();g.beginPath();g.rect(0,0,lw-9,h);g.clip();g.textAlign='right';const n=small?p.id:p.name;g.fillText(n,Math.max(lw-12,g.measureText(n).width+2),top+sp*2+4+(all>1?(rowTop(r+1)-top)/2:0));g.textAlign='left';g.restore()}
       put(G[clef],lw+4,clef==='g'?top+sp*3:clef==='f'||clef==='t'?top+sp:top+sp*2);
       if(clef!=='perc')for(let k=0;k<Math.abs(f);k++){const s=f>0?'#':'b';put(G[s],lw+4+sp*(3+k*.95),Y(clef==='t'&&f>0&&signs[s][k]+shift.t>30?signs[s][k]+shift.t-7:signs[s][k]+shift[clef]))}
       if(time)[...m.meter.split('/')].forEach((t,k)=>[...t].forEach((d,j)=>put(String.fromCharCode(0xE080+ +d),sys.x0-sp*2.4+j*sp*1.6-(t.length-1)*sp*.4,top+sp*(1+2*k))));
       const rows=layersOf({id:p.id,notes});
       for(const [ci,cell] of row.entries()){
         const b=cell.from,at=t=>bx(sys,ci,t),l=edge[ci],r1=edge[ci+1];
         if(cell.to>cell.from){const n=String(cell.to-cell.from+1),mid=(l+r1)/2;g.fillRect(l+sp*1.5,top+sp*1.6,r1-l-sp*3,sp*.8);g.fillRect(l+sp*1.5,top+sp,1.6,sp*2);g.fillRect(r1-sp*1.5-1.6,top+sp,1.6,sp*2);[...n].forEach((d,j)=>put(String.fromCharCode(0xE080+ +d),mid+(j-n.length/2)*sp*1.7,top-sp*1.6));continue}
         const fk=keyFor(P,b,move.semi),state=new Map(),stems=[];let any=false;
         if(ci){const q=meterAt(P,b);if(q.bar===b)[...q.meter.split('/')].forEach((t,k)=>[...t].forEach((d,j)=>put(String.fromCharCode(0xE080+ +d),l+3+j*sp*1.2,top+sp*(1+2*k),3)))}
         for(const [k,lane] of rows.entries())for(const s of segments(P,lane,b)){
           any=true;const x=at(s.at);
           if(!s.notes.length){if(!k){const bar=s.ticks===P.starts[b+1]-P.starts[b];put(bar?R[1]:R[s.value]??R[8],bar?(l+r1)/2-sp*.6:x,bar||s.value===1?top+sp:top+sp*2);if(!bar)for(let d=0;d<s.dots;d++){g.beginPath();g.arc(x+sp*(1.5+d*.5),top+sp*1.5,sp*.19,0,7);g.fill()}}continue}
           const ns=s.notes.map(n=>({n,...pageNote(P,n,move,fk)})).sort((a,b)=>a.step-b.step),mid=(ns[0].step+ns.at(-1).step)/2,up=rows.length>1?k%2===0:mid<B+4,nw=sp*1.18,head=s.value<=2?s.value:4;
           ns.forEach((q,j)=>{
             const y=Y(q.step),lit=S.sel.has(q.n.id);if(lit){g.fillStyle='#ffb52a66';g.beginPath();g.arc(x+nw/2,y,sp*1.3,0,7);g.fill()}g.lineWidth=.9;for(let l=B-2;l>=q.step;l-=2)line(x-sp*.35,Y(l),x+sp*1.5,Y(l));for(let l=B+10;l<=q.step;l+=2)line(x-sp*.35,Y(l),x+sp*1.5,Y(l));
             g.fillStyle=lit?'#c43d2b':col;const side=j&&q.step-ns[j-1].step===1&&!ns[j-1].side?nw*(up?1:-1):0;q.side=side;put(crossed(p,q.n)?G.x:G[head],x+side,y);
             if(q.letter&&s.first){const seen=state.get(q.step)??keyAcc(fk,q.letter);if(q.acc!==seen){put(G[accName[q.acc]||'n'],x-sp*1.2+Math.min(0,side),y,3.8);state.set(q.step,q.acc)}}
             for(let d=0;d<s.dots;d++){g.beginPath();g.arc(x+nw+sp*(.5+d*.5),y-(q.step%2===B%2?sp*.45:0),sp*.19,0,7);g.fill()}
             if(s.tied)tie(x+nw,s.at+s.ticks>=P.starts[b+1]?r1+sp*1.2:at(s.at+s.ticks),y+(up?1:-1)*sp*.7,up?1:-1);
             if(!ci&&s.at===P.starts[b]&&!s.first)tie(l,x,y+(up?1:-1)*sp*.7,up?1:-1);
             hits.push({n:q.n,p,x:x+nw/2,y})});
           const hiY=Y(ns.at(-1).step),loY=Y(ns[0].step);if(s.value>1)stems.push({...s,x:up?x+nw-.6:x+.5,tip:up?hiY:loY,far:up?loY:hiY,up,k});
           if(s.first){const n=ns[0].n,my=up?loY+sp*1.4:hiY-sp*1.4,d=up?1:-1;if(n.short||['spic','stac'].includes(n.art)&&s.ticks<=Q){g.beginPath();g.arc(x+nw/2,my,sp*.19,0,7);g.fill()}if(n.tenuto){g.lineWidth=1.4;line(x,my+d*sp*.5,x+nw,my+d*sp*.5)}if(n.accent){const y=my+d*sp;g.lineWidth=1.1;g.beginPath();if(n.accent>1){g.moveTo(x,y+sp*.4);g.lineTo(x+nw/2,y-sp*.5);g.lineTo(x+nw,y+sp*.4)}else{g.moveTo(x,y-sp*.35);g.lineTo(x+nw,y);g.lineTo(x,y+sp*.35)}g.stroke()}
             if(['pizz','trem','mute'].includes(n.art)&&p.notes.findLast(q=>q.at<n.at)?.art!==n.art){g.font='italic '+sp*1.5+'px Georgia';g.fillText({pizz:'pizz.',trem:'trem.',mute:'con sord.'}[n.art],x,top-sp*1.1)}}
         }
         if(!any)put(R[1],(l+r1)/2-sp*.6,top+sp);
         // Beams follow the beat; in 6/8 and its kin, the dotted beat.
         const q=meterAt(P,b),beat=/^(6|9|12)\/8$/.test(q.meter)?1.5*Q:Q,groups=[];
         for(const s of stems){const g0=groups.at(-1),k=Math.floor((s.at-P.starts[b])/beat);if(s.value>=8&&g0?.k===k&&g0.lane===s.k&&g0.end===s.at)g0.list.push(s),g0.end=s.at+s.ticks;else groups.push({k:s.value>=8?k:-1,lane:s.k,end:s.at+s.ticks,list:[s]})}
         for(const {list} of groups){
           // Beams and flags beyond the third need a longer stem.
           g.fillStyle=col;const L=sp*(3.3+.8*Math.max(0,Math.log2(Math.max(...list.map(s=>s.value)))-6)),number=(x,y)=>{g.font='italic 600 '+sp*1.5+'px Georgia';g.fillText(list[0].tuplet,x-sp*.4,y)};g.lineWidth=1.1;
           if(list.length===1){const s=list[0],e=s.up?s.tip-L:s.tip+L;line(s.x,s.far,s.x,e);if(s.value>=8)put((s.up?flagUp:flagDown)[s.value],s.x-.5,e);if(s.tuplet)number(s.x,e+(s.up?-sp*.5:sp*1.6));continue}
           const up=list.filter(s=>s.up).length*2>=list.length,xs=list.map(s=>s.x+(s.up===up?0:up?sp*1.08:-sp*1.08)),e=up?Math.min(...list.map(s=>Math.min(s.tip,s.far)))-L*.85:Math.max(...list.map(s=>Math.max(s.tip,s.far)))+L*.85,bar=(a,z,k)=>g.fillRect(a-.5,e+(up?k:-k-.55)*sp*.75,z-a+1,sp*.45);
           list.forEach((s,i)=>line(xs[i],up?Math.max(s.tip,s.far):Math.min(s.tip,s.far),xs[i],e));bar(xs[0],xs.at(-1),0);
           for(const [v,k] of [[16,1],[32,2],[64,3],[128,4],[256,5],[512,6],[1024,7]])list.forEach((s,i)=>{if(s.value<v)return;if(list[i+1]?.value>=v)bar(xs[i],xs[i+1],k);else if(!(list[i-1]?.value>=v))i?bar(xs[i]-sp,xs[i],k):bar(xs[i],xs[i]+sp,k)});
           if(list[0].tuplet)number((xs[0]+xs.at(-1))/2,e+(up?-sp*.5:sp*1.7));
         }
       }
       if(i===all-1){const a=P.starts[row[0].from],z=P.starts[row.at(-1).to+1],words=p.dynamics.filter(d=>d.at>=a&&d.at<z),run=p.dynamics.findLast(d=>d.at<=a),lev=dynamicsOf(p),X=t=>{const q=find(Math.min(t,z-1));return q&&q[0]===sys?bx(sys,q[1],Math.min(t,z)):end-14};
         if(!one&&run&&!words.some(d=>d.at===a)&&p.notes.some(n=>n.at<z&&n.at+n.dur>a))words.unshift({at:a,level:lev(a)});
         const y=top+sp*4+lines[r].low-(sys.down?.[r]??0);for(const [k,d] of words.entries()){if(!d.ramp&&words.slice(0,k).some(q=>!q.ramp&&q.at===d.at))continue;if(d.ramp){const e=p.dynamics.find(x=>x.at>d.at&&!x.ramp),grow=e&&e.level>=lev(d.at),x1=X(d.at)+sp*3,x2=Math.max(x1+sp*2,e&&e.at<z?X(e.at)-sp:end-6);g.lineWidth=1;g.beginPath();g.moveTo(grow?x2:x1,y-sp*1.1);g.lineTo(grow?x1:x2,y-sp*.5);g.lineTo(grow?x2:x1,y+sp*.1);g.stroke()}else{const l=d.level;g.font='italic 700 '+sp*1.75+'px Georgia';g.fillText(l>=.95?'fff':l>=.83?'ff':l>=.68?'f':l>=.53?'mf':l>=.39?'mp':l>=.25?'p':l>=.13?'pp':'ppp',X(d.at)-2,y)}}}
       g.globalAlpha=1;
     });
   }
 },one&&!set?me.name+'のパート譜':(one?me.name+'のパート譜':'スコア譜')+' 第'+first+'〜'+last+'小節');
 const nearStaff=y=>{let best=[geometry[0],lines[0]],far=Infinity;for(const s of geometry)for(const l of lines){const a=s.y+l.y,d=Math.max(a-y,y-a-sp*4,0);if(d<far){far=d;best=[s,l]}}return best};
 v.append(c);const cur=cursor(0,sum0);v.append(cur);
 c.onpointerdown=e=>{
   const r=c.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top,best=hits.map(t=>({t,d:Math.hypot(t.x-x,t.y-y)})).sort((a,b)=>a.d-b.d)[0],own=geometry.findLast(s=>y>=s.y-30)??geometry[0],[sys,row]=set?nearStaff(y):[own,lines[Math.max(0,lines.findLastIndex(l=>y-own.y>=l.y-l.above))]];if(!row)return;
   if(best?.d<(e.pointerType==='touch'?20:sp*1.4))return on.pick(best.t.p.id,best.t.n,e.shiftKey||e.ctrlKey);
   const i=Math.max(0,Math.min(sys.row.length-1,sys.edge.findLastIndex(q=>q<=x))),q=sys.row[i],a=P.starts[q.from],z=P.starts[q.to+1],t=(()=>{let lo=a,hi=z-1;for(let n=0;n<24;n++){const m=(lo+hi)/2;if(bx(sys,i,m)<x-sp*.6)lo=m;else hi=m}return lo})();
   if(S.tool==='draw'&&row.p.id===S.part&&x>sys.x0){const top=sys.y+row.y,step=base[row.clef]+Math.round((top+sp*4-y)/(sp/2)),b=barOf(P,t),at=P.starts[b]+Math.floor((t-P.starts[b])/S.step)*S.step;
     if(row.clef==='perc')return on.add(at,60,Object.entries(drumLine).sort((p,q)=>Math.abs(p[1]-step)-Math.abs(q[1]-step))[0][0]);
     return on.add(at,midiAt(step,keyAcc(keyFor(P,b,row.shift.semi),letters[(step%7+7)%7]))-row.shift.semi)}
   if(row.p.id!==S.part)on.part(row.p.id);on.seek(t)};
 // Where a bar of a player lies on this page, and which one lies at a point.
 const cellOf=bar=>{for(const s of geometry){const i=s.row.findIndex(c=>bar>=c.from&&bar<=c.to);if(i>=0)return [s,i]}return null};
 const rect=(s,i,bar,l)=>{const c=s.row[i],n=c.to-c.from+1,w=(s.edge[i+1]-s.edge[i])/n;return {x:s.edge[i]+(bar-c.from)*w,w,y:s.y+l.y,sp,end:s.edge.at(-1)}};
 // The staff that is nearest, however far apart the rows are.
 const map={sp,
   place(m){const l=lines.find(l=>l.p.id===m.part&&l.i===(m.staff??0)),q=l&&cellOf(m.bar);return q?rect(...q,m.bar,l):null},
   find(x,y){const [s,l]=nearStaff(y),i=Math.max(0,Math.min(s.row.length-1,s.edge.findLastIndex(q=>q<=x)));if(!l)return null;const c=s.row[i],n=c.to-c.from+1,bar=c.from+Math.max(0,Math.min(n-1,Math.floor((x-s.edge[i])/(s.edge[i+1]-s.edge[i])*n))),r=rect(s,i,bar,l);return {part:l.p.id,staff:l.i,row:s.y,bar,u:(x-r.x)/r.w,v:(y-r.y)/sp}}
 };
 let seen=null;
 return {map,row:sysH,bars:geometry.flatMap(s=>s.row.map((c,i)=>({from:c.from,to:c.to,x:s.edge[i],w:s.edge[i+1]-s.edge[i],y:s.y,h:sum0}))),rows:lines.map(l=>[l.p.id,l.i,Math.round((top0+l.y)*10)/10]),x:(t,moving)=>{const q=find(Math.min(t,P.end-1));cur.hidden=!q;if(!q)return;const [s,i]=q;cur.style.left=bx(s,i,t)-2+'px';cur.style.top=s.y+'px';if(set)return s.y;if(one&&s!==seen){if(seen||moving){const y=s.y-40;if(moving&&(y<v.scrollTop||y+sysH+40>v.scrollTop+v.clientHeight))v.scrollTo({top:y,behavior:'smooth'})}seen=s}}};
}
// ---- Piano roll
export function roll(v,S,on){
 const P=S.piece,p=P.parts.find(p=>p.id===S.part),def=instruments[p.inst],keys=def.strokes?Object.keys(def.strokes):null,w=v.clientWidth,kw=phone()?48:keys?112:60,laneH=phone()?66:96,H=v.clientHeight,first=S.bar,last=Math.min(P.bars,first+S.span-1),a=P.starts[first],z=P.starts[last+1],W=w-kw,span=z-a,here=p.notes.filter(n=>n.at<z&&n.at+n.dur>a),locked=on.locked(p.id),col=colorOf(p),lev=dynamicsOf(p);
 let lo=0,hi=keys?keys.length-1:0;const rowOf=n=>keys?keys.length-1-keys.indexOf(n.stroke):n.midi;if(!keys){lo=def.range[0];hi=def.range[1]}
 const top=20,rh=keys?Math.max(20,Math.min(30,(H-laneH-top)/keys.length)):Math.max(11,Math.min(18,(H-laneH-top)/30)),gh=rh*(hi-lo+1),bx=t=>kw+(t-a)/span*W,ny=m=>top+(hi-m)*rh;
 const box=document.createElement('div');box.className='rollbox';const sc=document.createElement('div');sc.className='rollscroll';box.append(sc);v.append(box);
 let ghost=null,area=null;
 const paint=g=>{
   g.fillStyle='#fffefb';g.fillRect(0,0,w,top+gh);
   for(let m=lo;m<=hi;m++){const black=!keys&&[1,3,6,8,10].includes(m%12);g.fillStyle=black?'#f4f1ea':'#fffefb';g.fillRect(kw,ny(m),W,rh);g.strokeStyle=!keys&&m%12===0?'#d8d1c2':'#eee9de';g.lineWidth=1;g.beginPath();g.moveTo(kw,ny(m)+rh);g.lineTo(w,ny(m)+rh);g.stroke();g.fillStyle=black?'#3a362f':'#fff';g.fillRect(0,ny(m),kw-2,rh-1);if(keys||!black&&rh>=13||m%12===0){g.fillStyle='#4b463d';g.font=Math.min(12,rh-2)+'px '+FONT;g.fillText(keys?strokes[keys[keys.length-1-m]]??keys[keys.length-1-m]:kana[m%12]+(Math.floor(m/12)-1),keys?6:kw-36,ny(m)+rh-(rh>18?7:3))}}
   for(let b=first;b<=last;b++)for(const line of gridLines(P.starts[b+1]-P.starts[b],S.step,W/span)){const t=P.starts[b]+line,bar=t===P.starts[b];g.strokeStyle=bar?'#a9a294':(t-P.starts[b])%Q===0?'#ddd7ca':'#f0ece3';g.beginPath();g.moveTo(bx(t),top);g.lineTo(bx(t),top+gh);g.stroke();if(bar){g.fillStyle='#6c665c';g.font='12px '+FONT;g.fillText(b,bx(t)+4,14)}}
   if(!keys)for(const o of P.parts)if(o!==p&&!instruments[o.inst].strokes&&on.heard(o.id)){g.globalAlpha=.1;g.fillStyle=colorOf(o);for(const n of o.notes)if(n.at<z&&n.at+n.dur>a&&n.midi>=lo&&n.midi<=hi)g.fillRect(Math.max(kw,bx(n.at)),ny(n.midi)+1,bx(n.at+n.dur)-Math.max(kw,bx(n.at))-1,rh-2)}
   g.globalAlpha=1;g.save();g.beginPath();g.rect(kw,0,W,top+gh);g.clip();
   const moved=ghost?.map;for(const n0 of ghost?.fresh?[...here,ghost.fresh]:here){const n=moved?.get(n0.id)??n0,x=bx(n.at),nw=Math.max(4,bx(n.at+n.dur)-x-1.5),y=ny(rowOf(n))+1,h=rh-2,brief=['spic','stac','pizz'].includes(n.art)||n.short;g.fillStyle=col;g.globalAlpha=(locked?.45:1)*(.35+.65*(n.play?.vel!=null?n.play.vel/100:lev(n.at)));g.beginPath();g.roundRect(x,y,brief?Math.min(nw,Math.max(6,rh*.9)):nw,h,3);g.fill();
     if(brief){g.globalAlpha=.25;g.fillRect(x,y+h/2-1,nw,2)}if(n.art==='trem'||n.art==='roll'){g.globalAlpha=.8;g.strokeStyle='#fff';for(let k=x+4;k<x+nw-3;k+=6){g.beginPath();g.moveTo(k,y+h-3);g.lineTo(k+3,y+3);g.stroke()}}
     g.globalAlpha=1;if(n.art==='leg'&&!moved){const x2=here.find(m=>m.at===n.at+n.dur&&(m.layer??1)===(n.layer??1));if(x2){g.strokeStyle=col;g.lineWidth=1.5;g.beginPath();g.moveTo(x+nw-1,y+h/2);g.lineTo(bx(x2.at)+2,ny(rowOf(x2))+rh/2);g.stroke();g.lineWidth=1}}
     if(S.sel.has(n0.id)||n0===ghost?.fresh){g.strokeStyle='#c43d2b';g.lineWidth=2.2;g.strokeRect(x-1,y-1,nw+2,h+2);g.lineWidth=1}}
   if(area){g.fillStyle='#4a3cc018';g.strokeStyle='#4a3cc0';g.fillRect(area[0],area[1],area[2]-area[0],area[3]-area[1]);g.strokeRect(area[0],area[1],area[2]-area[0],area[3]-area[1])}g.restore();
 };
 const c=canvas(w,top+gh,paint,p.name+'の打ち込み 第'+first+'〜'+last+'小節'),again=()=>{const g=c.getContext('2d'),r=devicePixelRatio||1;g.setTransform(r,0,0,r,0,0);paint(g)};sc.append(c);const cur=cursor(top,gh);sc.append(cur);
 const focus=here.length?here.reduce((s,n)=>s+rowOf(n),0)/here.length:p.notes.length?p.notes.reduce((s,n)=>s+rowOf(n),0)/p.notes.length:(lo+hi)/2;sc.scrollTop=S.scroll?.part===p.id?S.scroll.y:ny(focus)-(H-laneH)/2;sc.onscroll=()=>{S.scroll={part:p.id,y:sc.scrollTop}};
 const lane=canvas(w,laneH,g=>{g.fillStyle='#f7f4ed';g.fillRect(0,0,w,laneH);g.font='12px '+FONT;g.fillStyle='#6c665c';g.fillText('強弱',6,17);if(!phone())g.fillText('の曲線',6,33);for(const [t,l] of [['ff',.89],['mf',.6],['p',.32]]){const y=laneH-6-(laneH-14)*l;g.strokeStyle='#e2dccf';g.beginPath();g.moveTo(kw,y);g.lineTo(w,y);g.stroke();g.font='italic 12px Georgia';g.fillText(t,kw-17,y+4)}g.beginPath();g.moveTo(kw,laneH);for(let i=0;i<=240;i++)g.lineTo(kw+W*i/240,laneH-6-(laneH-14)*lev(a+span*i/240));g.lineTo(w,laneH);g.closePath();g.globalAlpha=.22;g.fillStyle=col;g.fill();g.globalAlpha=1;g.strokeStyle=col;g.lineWidth=2.2;g.stroke()},'強弱の曲線。なぞって描く');lane.className='lane';box.append(lane);
 lane.onpointerdown=e=>{if(locked)return on.refuse();lane.setPointerCapture(e.pointerId);const g=lane.getContext('2d'),pts=[];const put=e=>{const r=lane.getBoundingClientRect(),x=Math.max(kw,Math.min(w,e.clientX-r.left)),y=e.clientY-r.top;pts.push([a+(x-kw)/W*span,Math.max(.03,Math.min(1,(laneH-6-y)/(laneH-14)))]);g.fillStyle='#c43d2b';g.beginPath();g.arc(x,y,2.5,0,7);g.fill()};put(e);lane.onpointermove=put;lane.onpointerup=()=>{lane.onpointermove=lane.onpointerup=null;on.curve(pts)};lane.onpointercancel=()=>{lane.onpointermove=lane.onpointerup=null;on.redraw()}};
 const spot=e=>{const r=c.getBoundingClientRect();return [a+(e.clientX-r.left-kw)/W*span,hi-Math.floor((e.clientY-r.top-top)/rh),e.clientX-r.left,e.clientY-r.top]},snap=t=>{const b=barOf(P,Math.max(0,Math.min(P.end-1,t)));return P.starts[b]+Math.round((t-P.starts[b])/S.step)*S.step},floor=t=>{const b=barOf(P,t);return P.starts[b]+Math.floor((t-P.starts[b])/S.step)*S.step};let d=null;
 c.style.touchAction=S.tool==='draw'?'none':'pan-y';
 c.onpointerdown=e=>{const [t,m,x,y]=spot(e);if(e.button||m<lo||m>hi)return;if(x<kw)return on.audition(keys?{stroke:keys[keys.length-1-m],midi:60}:{midi:m});
   const n=here.findLast(n=>rowOf(n)===m&&t>=n.at&&t<=Math.max(n.at+n.dur,n.at+span*.012));c.setPointerCapture(e.pointerId);
   d={n,t,m,x0:e.clientX,y0:e.clientY,x,y,edge:n&&bx(n.at+n.dur)-x<Math.min(10,(bx(n.at+n.dur)-bx(n.at))*.35)};
   if(n){if(S.tool!=='erase'&&!S.sel.has(n.id)){on.select(e.shiftKey||e.ctrlKey?[...S.sel,n.id]:[n.id]);again()}}
   else if(S.tool==='draw'){if(locked){d=null;return on.refuse()}const at=floor(t);d.fresh={at,dur:S.step,midi:keys?60:m,...(keys?{stroke:keys[keys.length-1-m]}:{}),art:S.pen};ghost={fresh:d.fresh};on.audition(d.fresh);again()}};
 c.onpointermove=e=>{if(!d){const [t,m,x]=spot(e),n=here.findLast(n=>rowOf(n)===m&&t>=n.at&&t<=n.at+n.dur);c.style.cursor=n?bx(n.at+n.dur)-x<10?'ew-resize':'grab':S.tool==='draw'?'crosshair':'default';return}
   const [t,m,x,y]=spot(e);if(!d.moved&&Math.hypot(e.clientX-d.x0,e.clientY-d.y0)<5)return;d.moved=true;
   if(d.fresh){d.fresh.dur=Math.max(S.step,Math.min(P.end,snap(t))-d.fresh.at)}
   else if(d.n){if(locked)return;const dt=snap(d.n.at+t-d.t)-d.n.at,dm=keys?0:m-d.m,len=Math.max(S.step,snap(t)-d.n.at)-d.n.dur;d.change=d.edge?{len}:{dt,dm};ghost={map:new Map(p.notes.filter(n=>S.sel.has(n.id)).map(n=>[n.id,d.edge?{...n,dur:Math.max(S.step,n.dur+len)}:{...n,at:n.at+dt,midi:n.midi+dm}]))};if(dm!==d.heard&&!d.edge){d.heard=dm;on.audition({...d.n,midi:d.n.midi+dm})}}
   else area=[Math.min(d.x,x),Math.min(d.y,y),Math.max(d.x,x),Math.max(d.y,y)];again()};
 c.onpointerup=()=>{if(!d)return;const q=d;d=null;ghost=null;
   if(q.fresh)return on.add(q.fresh.at,q.fresh.midi,q.fresh.stroke,q.fresh.dur,true);
   if(area){const [x1,y1,x2,y2]=area;area=null;return on.select(here.filter(n=>bx(n.at+n.dur)>x1&&bx(n.at)<x2&&ny(rowOf(n))+rh>y1&&ny(rowOf(n))<y2).map(n=>n.id),true)}
   if(q.n){if(S.tool==='erase'&&!q.moved)return locked?on.refuse():on.erase([q.n.id]);if(q.moved)return locked?(on.refuse(),again()):on.move(q.change);on.audition(q.n);return on.select([...S.sel],true)}
   on.select([],true);on.seek(floor(q.t))};
 c.onpointercancel=()=>{d=ghost=area=null;again()};
 return {x:t=>{cur.hidden=t<a||t>=z;cur.style.left=bx(t)+'px'}};
}
// ---- Stage and faders
export function mixer(v,S,on){
 const P=S.piece,el=document.createElement('div');el.className='stage';v.append(el);const w=v.clientWidth-28,h=Math.min(360,Math.max(230,w*.42)),m=p=>S.live?.id===p.id?{...P.mix[p.id],...S.live.mix}:P.mix[p.id]??{},pan=p=>m(p).pan??instruments[p.inst].seat[0],depth=p=>m(p).depth??instruments[p.inst].seat[1],X=p=>w/2+pan(p)*w*.43*(.72+.28*depth(p)),Y=p=>h-34-depth(p)*(h-78);
 el.innerHTML='<div class="row"><h2 class="grow">舞台の席</h2><small>丸を動かすと、左右・遠近・残響が一緒に変わります</small></div>';
 const paint=g=>{const gr=g.createLinearGradient(0,0,0,h);gr.addColorStop(0,'#e7dcc6');gr.addColorStop(1,'#f8f1e2');g.fillStyle=gr;g.fillRect(0,0,w,h);g.strokeStyle='#cdbf9f';for(let i=1;i<5;i++){g.beginPath();g.ellipse(w/2,h+30,w*.13*i+30,h*.24*i+20,0,Math.PI,0);g.stroke()}g.textAlign='center';g.fillStyle='#7a6f58';g.font='12px '+FONT;g.fillText('客席　聴く位置',w/2,h-8);
   for(const p of [...P.parts].sort((a,b)=>(a.id===S.part)-(b.id===S.part))){const r=11+Math.max(0,8+(m(p).gain??0))*.7;g.globalAlpha=on.heard(p.id)?1:.25;g.fillStyle=colorOf(p);g.beginPath();g.arc(X(p),Y(p),r,0,7);g.fill();if(p.id===S.part){g.strokeStyle='#4a3cc0';g.lineWidth=3;g.stroke()}g.fillStyle='#fff';g.font='600 11px '+FONT;g.fillText(p.id.slice(0,5),X(p),Y(p)+4);g.globalAlpha=1}};
 const c=canvas(w,h,paint,'舞台の席'),again=()=>{const g=c.getContext('2d'),r=devicePixelRatio||1;g.setTransform(r,0,0,r,0,0);paint(g)};c.className='seats';el.append(c);
 c.onpointerdown=e=>{const r=c.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top,hit=P.parts.map(p=>[Math.hypot(X(p)-x,Y(p)-y),p]).sort((a,b)=>a[0]-b[0])[0];if(!hit||hit[0]>32)return;const p=hit[1];on.part(p.id,true);if(on.locked(p.id))return on.refuse();c.setPointerCapture(e.pointerId);
   c.onpointermove=e=>{const d=Math.max(0,Math.min(1,(h-34-(e.clientY-r.top))/(h-78)));S.live={id:p.id,mix:{depth:Math.round(d*100)/100,pan:Math.round(Math.max(-1,Math.min(1,(e.clientX-r.left-w/2)/(w*.43*(.72+.28*d))))*100)/100}};again()};c.onpointerup=()=>{const l=S.live;S.live=null;c.onpointermove=c.onpointerup=null;l?on.mix(p.id,l.mix):on.redraw()}};
 const s=document.createElement('div');s.className='strips';s.innerHTML=P.parts.map(p=>{const g=m(p).gain??0;return '<div class="strip '+(p.id===S.part?'sel':'')+'" style="--c:'+colorOf(p)+'" data-p="'+p.id+'"><span title="'+esc(p.name)+'">'+esc(p.name)+'</span><input type="range" min="-24" max="12" step=".5" value="'+g+'" aria-label="'+esc(p.name)+'の音量"'+(on.locked(p.id)?' disabled':'')+'><small>'+(g>0?'+':'')+g+' dB</small></div>'}).join('');el.append(s);
 s.oninput=e=>{e.target.nextElementSibling.textContent=(e.target.value>0?'+':'')+e.target.value+' dB'};s.onchange=e=>on.mix(e.target.closest('.strip').dataset.p,{gain:+e.target.value});s.onclick=e=>{const p=e.target.closest('.strip')?.dataset.p;if(p&&p!==S.part&&e.target.tagName!=='INPUT')on.part(p)};
 return {x(){}};
}
