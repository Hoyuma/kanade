export const types={1:'eighth',2:'quarter',3:'quarter',4:'half',6:'half',8:'whole'};
export const tone=(p,d=2,r=false)=>({p,d,r,a:0,art:'',dyn:'',finger:''});
export function study(bass=false,blank=false,size=8){
 return Array.from({length:size},(_,i)=>Array.from({length:4},(_,j)=>{
 const t=tone((bass?18:30)+(i*3+j*(i%2?2:1)+1)%8,2,blank);
 if(!blank&&!i&&!j){t.dyn='mf';t.a=1}
 return t;
 }));
}
export const midi=n=>12*(1+Math.floor(n.p/7))+[0,2,4,5,7,9,11][n.p%7]+n.a;
export const name=n=>n.r?'休符':['ド','レ','ミ','ファ','ソ','ラ','シ'][n.p%7]+['♭','','♯'][n.a+1]+Math.floor(n.p/7);
export function check(bars){
 return bars.length>0&&bars.length<=512&&bars.every(b=>b.reduce((s,n)=>s+n.d,0)===8&&b.every(n=>
 Number.isInteger(n.p)&&n.p>=7&&n.p<=56&&[-1,0,1].includes(n.a)&&Object.hasOwn(types,n.d)&&
 ['','staccato','tenuto','accent','trill','fermata'].includes(n.art)&&['','p','mp','mf','f','ff','pp'].includes(n.dyn)&&/^[0-7]?$/.test(n.finger)));
}
export function resize(bar,i,d){
 if(!Object.hasOwn(types,d))throw Error('音価が不正です');
 let diff=d-bar[i].d,j=i+1;
 while(diff>0&&bar[j]?.r)diff-=bar[j++].d;
 if(diff>0)throw Error('後ろの休符が足りません。残す音符は自動で消しません。');
 const r=[];
 for(const len of [8,6,4,3,2,1])if(-diff>=len){r.push(tone(bar[i].p,len,true));diff+=len}
 bar.splice(i+1,j-i-1,...r);bar[i].d=d;
}
export function rect(a,b){
 const fit=x=>Math.max(0,Math.min(1,x)),x=fit(Math.min(a.x,b.x)),y=fit(Math.min(a.y,b.y));
 return {x,y,w:fit(Math.max(a.x,b.x))-x,h:fit(Math.max(a.y,b.y))-y};
}
export const valid=b=>b&&[b.x,b.y,b.w,b.h].every(Number.isFinite)&&b.x>=0&&b.y>=0&&b.w>=.01&&b.h>=.01&&b.x+b.w<1.00001&&b.y+b.h<1.00001;
export const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
export function xml(c){
 if(!check(c.bars))throw Error('記譜内容を確認してください');
 let s='<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0"><movement-title>'+esc(c.title)+'</movement-title><part-list><score-part id="P1"><part-name>'+esc(c.part)+'</part-name></score-part></part-list><part id="P1">';
 c.bars.forEach((bar,i)=>{
 s+='<measure number="'+(i+1)+'">';
 if(!i)s+='<attributes><divisions>2</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>'+(c.bass?'F':'G')+'</sign><line>'+(c.bass?4:2)+'</line></clef></attributes>';
 for(const n of bar){
 if(n.dyn)s+='<direction><direction-type><dynamics><'+n.dyn+'/></dynamics></direction-type></direction>';
 s+='<note>'+(n.r?'<rest/>':'<pitch><step>'+'CDEFGAB'[n.p%7]+'</step><alter>'+n.a+'</alter><octave>'+Math.floor(n.p/7)+'</octave></pitch>')+'<duration>'+n.d+'</duration><type>'+types[n.d]+'</type>'+([3,6].includes(n.d)?'<dot/>':'');
 if((n.art||n.finger)&&!n.r){
 s+='<notations>';
 if(n.art==='trill')s+='<ornaments><trill-mark/></ornaments>';
 else if(n.art==='fermata')s+='<fermata/>';
 else if(n.art)s+='<articulations><'+n.art+'/></articulations>';
 if(n.finger)s+='<technical><fingering>'+n.finger+'</fingering></technical>';
 s+='</notations>';
 }
 s+='</note>';
 }
 s+='</measure>';
 });
 return s+'</part></score-partwise>';
}
export function parse(text){
 if(/<!ENTITY|<!\[|\0/i.test(text))throw Error('特殊な XML は扱えません');
 const doc=new DOMParser().parseFromString(text,'application/xml');
 const v=(e,k)=>e.querySelector(k)?.textContent.trim(),bad=doc.querySelector('parsererror,chord,backup,forward,grace,tie,tied,transpose,repeat,ending,unpitched,multiple-rest,cue,octave-shift,measure-repeat,tuplet,time-modification,slur,lyric,wedge,pedal,glissando,clef-octave-change');
 if(bad||doc.documentElement.tagName!=='score-partwise'||doc.querySelectorAll('part').length!==1)throw Error('未対応の記号または形式です '+(bad?.tagName||''));
 let div=0,meter='',dyn='';const clef=v(doc,'clef sign'),bass=clef==='F';
 if(!['G','F'].includes(clef)||doc.querySelectorAll('clef').length!==1||+v(doc,'clef line')!==(bass?4:2))throw Error('固定のト音またはヘ音に対応しています');
 const bars=Array.from(doc.querySelectorAll('part > measure'),m=>{
 const b=[];
 for(const x of m.children){
 if(v(x,'divisions'))div=+v(x,'divisions');
 if(v(x,'beats'))meter=v(x,'beats')+'/'+v(x,'beat-type');
 if(+v(x,'fifths'))throw Error('調号非対応');
 if(x.tagName==='direction')dyn=x.querySelector('dynamics')?.firstElementChild?.tagName||'';
 if(x.tagName!=='note')continue;
 const r=!!x.querySelector('rest'),deg='CDEFGAB'.indexOf(v(x,'step'));
 if(meter!=='4/4'||(!r&&deg<0))throw Error('音高または拍子が対象外です');
 const n=tone(r?(bass?21:33):7*Number(v(x,'octave'))+deg,2*Number(v(x,'duration'))/div,r);
 n.a=Number(v(x,'alter')||0);n.dyn=dyn;dyn='';
 n.art=x.querySelector('fermata')?'fermata':x.querySelector('trill-mark')?'trill':x.querySelector('articulations')?.firstElementChild?.tagName||'';
 n.finger=v(x,'fingering')||'';b.push(n);
 }
 return b;
 });
 if(!check(bars))throw Error('未対応の音価・記号または小節長です');
 return {bars,bass,title:v(doc,'movement-title'),part:v(doc,'part-name')};
}
