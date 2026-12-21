import {notePoint,inRow} from './alignment.mjs';
import paths from './glyphs.mjs';
import {name,esc} from './score.mjs';
import {spans} from './model.mjs';
const glyph=(k,x,y,s)=>'<path transform="translate('+x+' '+y+') scale('+s+' -'+s+')" d="'+paths[k]+'"/>';
const path=(d,size=1)=>'<path d="'+d+'" stroke="currentColor" stroke-width="'+size+'" fill="none"/>';
const text=(x,y,size,label,extra='')=>'<text x="'+x+'" y="'+y+'" font-size="'+size+'" '+extra+'>'+esc(label)+'</text>';
const dot=(x,y,r)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'"/>';
const head=(x,y,open=false)=>'<ellipse cx="'+x+'" cy="'+y+'" rx="5.8" ry="3.85" transform="rotate(-20 '+x+' '+y+')" stroke="currentColor" stroke-width="1.65" fill="'+(open?'#fffefb':'currentColor')+'"/>';
const bow=(k,x,y)=>path(k==='up-bow'?'M'+(x-5)+' '+(y-10)+'l5 11 5 -11':'M'+(x-5)+' '+y+'v-10h10v10',1.65)+(k==='down-bow'?path('M'+(x-5)+' '+(y-9)+'h10',3):'');
export function layout(c,ids,cols,options={}){
 const bars=[],notes=[],baseIndex=c.bars.slice(0,ids[0]).reduce((s,b)=>s+b.length,0);
 let min=0,max=8;
 for(const i of ids)for(const n of c.bars[i]){
 if(n.r)continue;
 const l=n.p-(c.clefs[i]?18:30);
 max=Math.max(max,l+(n.art?2:0)+(n.bow?2:0)+(n.finger?2:0)+(n.tri?2:0));min=Math.min(min,l)
 }
 const line=99+(max-8)*5,h=line+53-min*5;
 let x=3;
 ids.forEach((i,idx)=>{
 const f=c.clefs[i],clef=(!idx&&options.prefix!==false)||(!!i&&f!==c.clefs[i-1]),meter=(!idx&&options.prefix&&options.prefixTime)||(!i&&options.prefix!==false)||(!!i&&c.meters[i]!==c.meters[i-1]);
 const prefix=(clef?36:0)+(meter?23:0),b=c.bars[i],base=f?18:30;
 const width=Math.max(182,b.length*(b.some(n=>n.grace)?58:b.some(n=>n.a)?38:30)+16);
 const left=x+prefix,step=width/b.length;
 const bar={x,left,i,id:c.measures?.[i].id,w:width+prefix,width,clef,f,meter,step,base};
 bars.push(bar);
 b.forEach((n,j)=>{
 const point=notePoint(b,j,f),level=8-2*point.v;
 const [nx,ny]=inRow(bar,line,point);
 notes.push({x:nx,y:ny,level,n,i,j,step,k:baseIndex+notes.length,bar,estimated:point.estimated});
 });
 const row=notes.slice(-b.length);
 row.forEach((p,j)=>{
 p.hitStart=j?(p.x+row[j-1].x)/2:left;
 p.hitEnd=j<row.length-1?(p.x+row[j+1].x)/2:left+width;
 });
 x+=bar.w;
 });
 return {w:x+4+(cols-ids.length)*182,h,line,bars,notes,end:x};
}
export function locate(g,x,y){
 const b=g.bars.find(b=>x>=b.x&&x<=b.x+b.w);
 if(!b)return null;
 return {at:b.i,x:(x-b.x)/b.w,musicX:(x-b.left)/b.width,y:y-g.line,j:g.notes.find(n=>n.i===b.i&&x<=n.hitEnd)?.j??0,
 p:Math.max(7,Math.min(56,b.base+Math.round((g.line-y)/5)))}
}
function note(pos,line,prev,active,beam){
 const {n,x,y,level:l,step}=pos,sgn=beam?.sgn??(l<4?1:-1),tx=x+5.25*sgn,ty=beam?.ty??y-31*sgn;
 let s=active?'<rect x="'+(x-step*.46)+'" y="'+(line-54)+'" width="'+step*.92+'" height="68" rx="4" fill="#4a3cc01a"/>':'';
 s+='<g'+(active?' color="#4a3cc0"':'')+'>';
 if(n.r){
 s+=n.d<4?glyph(n.d<=1?'shortrest':'rest',x-6,line,.04):'<rect x="'+(x-6)+'" y="'+(line-(n.d===8?30:24))+'" width="12" height="4"/>';
 if(n.d===.5)s+=dot(x-2,y+6,2.7)
 }else{
 if((prev.get(n.p)||0)!==n.a)s+=glyph(['flat','natural','sharp'][n.a+1],x-19,y+4,n.a===1?.026:.032);
 prev.set(n.p,n.a);
 for(let a=10;a<=l;a+=2)s+=path('M'+(x-10)+' '+(line-a*5)+'h20');
 for(let a=-2;a>=l;a-=2)s+=path('M'+(x-10)+' '+(line-a*5)+'h20');
 if(n.grace){
 const gx=x-(n.a?26:16),gy=y-5*n.grace;
 s+='<g transform="translate('+gx+' '+gy+') scale(.63)">'+head(0,0)+path('M5 0v-30q14 7 7 18M-3 -8l17 -16',1.8)+'</g>';
 }
 s+=head(x,y,n.d>=4);
 if(n.d<8)s+=path('M'+tx+' '+y+'V'+ty,1.3);
 if(n.d<=1&&!beam)for(let k=0;k<(n.d===1?1:2);k++)s+='<path d="M'+tx+' '+(ty+k*sgn*7)+'q14 '+(9*sgn)+' 7 '+(21*sgn)+' q3 '+(-9*sgn)+' -7 '+(-15*sgn)+'Z"/>';
 let t=Math.min(line-47,y-10,n.d===8?y:ty)-3-(n.tri?14:0);
 if(n.art){
 if(n.art==='fermata')s+=path('M'+(x-8)+' '+t+'q8 -15 16 0',1.7)+dot(x,t-2,1.7);
 else if(n.art==='staccato')s+=dot(x,t-2,2.1);
 else if(n.art==='mordent')s+=path('M'+(x-9)+' '+t+'l4 -6 5 6 4 -6 5 6',2);
 else s+=text(x,t,17,({trill:'tr',tenuto:'–',accent:'>',turn:'∽',staccatissimo:'▾','strong-accent':'∧'})[n.art],'font-weight="bold" font-style="italic"');
 t-=14;
 }
 if(n.finger){s+=text(x,t,13,n.finger);t-=15}
 if(n.bow)s+=bow(n.bow,x,t);
 }
 if(n.d===3||n.d===6)s+=dot(x+11,y-(l%2?0:4),1.75);
 const low=Math.max(line+26,y+19);
 if(n.dyn)s+=text(x,low,19,n.dyn,'font-weight="bold" font-style="italic"');
 if(n.wedge){
 const a=x-7,b=Math.min(pos.bar.x+pos.bar.w-3,x+step*.9),up=n.wedge==='crescendo',v=low+12;
 s+=path('M'+(up?b:a)+' '+(v-4)+'L'+(up?a:b)+' '+v+'L'+(up?b:a)+' '+(v+4),1.15)
 }
 return s+'</g>'
}
function beams(notes){
 const groups=new Map();let s='';
 for(let q=0;q<notes.length;q++){
 const t=notes[q],group=notes.slice(q,q+(t.n.tri===1?3:2));
 if(t.n.r||t.n.d>1||t.n.tri>1||group.length<2||!group.every(p=>!p.n.r&&p.i===t.i&&p.n.d===t.n.d&&!!p.n.tri===!!t.n.tri))continue;
 const sgn=group.reduce((v,e)=>v+e.level,0)/group.length<4?1:-1;
 const ty=(sgn===1?Math.min:Math.max)(...group.map(p=>p.y))-29*sgn;
 group.forEach(p=>groups.set(p.k,{sgn,ty}));
 for(let r=0;r<(t.n.d===.5?2:1);r++)s+=path('M'+(t.x+sgn*5.25)+' '+(ty+sgn*r*7)+'h'+(group.at(-1).x-t.x),4.6);
 q+=group.length-1
 }
 return {groups,s}
}
export function system(c,g,at,j,source=false){
 const {w,h,bars,notes,line,end}=g,top=line-40;
 let s='<svg class="system" viewBox="0 0 '+w+' '+h+'" font-family="Times New Roman,Georgia,serif" fill="currentColor" text-anchor="middle" aria-label="第'+(bars[0].i+1)+'小節からの'+(source?'原譜':'編集譜')+'">';
 for(let k=0;k<5;k++)s+=path('M3 '+(top+k*10)+'H'+end,.85);
 for(const b of bars){
 const {i,x,w,clef,f,meter}=b;
 s+=path('M'+(x+w)+' '+top+'v40',i===c.bars.length-1?3:1.2);
 if(i===c.bars.length-1)s+=path('M'+(x+w-5)+' '+top+'v40');
 if(clef)s+=glyph(f?'F':'G',x+1,line,.04);
 if(meter)for(const [k,n] of c.meters[i].split('/').entries())s+=text(x+(clef?45:11),top+18.5+k*20,26,n,'font-weight="bold"');
 if(!source)s+='<g class="bar-number" data-do="select:'+i+':0"><rect x="'+x+'" y="1" width="28" height="22" rx="5" fill="'+(i===at?'#ebe8fb':'transparent')+'"/>'+text(x+14,17,12,i+1,'font-family="Yu Gothic UI,system-ui,sans-serif" fill="'+(i===at?'#4a3cc0':'#a39d92')+'"'+(i===at?' font-weight="700"':''))+'</g>';
 }
 const beam=beams(notes);s+=beam.s;let prev;
 for(const [k,p] of notes.entries()){
 if(!p.j)prev=new Map();
 s+=note(p,line,prev,!source&&at===p.i&&j===p.j,beam.groups.get(p.k));
 if(p.n.tri===1){
 const t=Math.min(top-11,...notes.slice(k,k+3).map(v=>Math.min(v.y-16,v.level<4?v.y-39:v.y))),x=p.x,x2=notes[k+2].x;
 s+=path('M'+x+' '+t+'v-5h'+(p.step-7)+'m14 0h'+(p.step-7)+'v5')+text((x+x2)/2,t,14,'3','font-style="italic"')
 }
 }
 for(const [a,b,type] of spans(c.bars)){
 if(b<notes[0].k||a>notes.at(-1).k)continue;
 const p=notes.find(n=>n.k===a),q=notes.find(n=>n.k===b),x=p?p.x+4:bars[0].left-5,z=q?q.x-4:end-1;
 const y=type==='tie'?Math.max(p?.y??0,q?.y??0)+8:Math.max(line+7,...notes.filter(n=>n.k>=a&&n.k<=b).map(n=>n.y+12));
 const lift=type==='tie'?8:13;
 s+='<path d="M'+x+' '+y+'q'+(z-x)/2+' '+lift+' '+(z-x)+' 0q'+(x-z)/2+' '+(lift+3.6)+' '+(x-z)+' 0"/>'
 }
 if(!source)for(const p of notes)s+='<rect class="hit" data-do="select:'+p.i+':'+p.j+'" role="button" tabindex="0" aria-label="'+(p.i+1)+'小節目 '+(p.j+1)+'音目 '+name(p.n)+'" x="'+p.hitStart+'" y="23" width="'+(p.hitEnd-p.hitStart)+'" height="'+(h-23)+'" fill="transparent"/>';
 return s+'<g class="marks"></g></svg>'
}
