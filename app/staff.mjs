import paths from './glyphs.mjs';
import {dotted,baseDuration} from './model.mjs';
import {name,esc,pitchSign} from './score.mjs';
const glyph=(k,x,y,s)=>'<path transform="translate('+x+' '+y+') scale('+s+' -'+s+')" d="'+paths[k]+'"/>';
export function staff(bar,bass,idx,pick=-1,ref=false,meter="4/4"){
 const base=bass?18:30,w=Math.max(320,58+bar.length*48),inc=(w-60)/bar.length;
 const levels=bar.filter(n=>!n.r).map(n=>n.p-base);
 const top=50+5*(Math.max(8,...levels)-8),line=top+40,height=line+49-5*Math.min(0,...levels);
 let s='<svg class="staff" viewBox="0 0 '+w+' '+height+'" fill="currentColor" font-family="Times New Roman,Georgia,serif" text-anchor="middle">';
 const path=(d,size=1)=>'<path d="'+d+'" stroke="currentColor" stroke-width="'+size+'" fill="none"/>';
 for(let i=0;i<5;i++)s+=path('M3 '+(top+10*i)+'H'+(w-4));
 s+=path('M'+(w-4)+' '+top+'v40')+glyph(bass?'F':'G',4,line,.04);
 const digits=/^\d{1,2}\/\d{1,2}$/.test(meter)?meter.split('/'):['',''];
 for(const i of [19,39])s+='<text x="44" y="'+(top+i)+'" font-size="22" font-weight="bold">'+digits[i===19?0:1]+'</text>';
 let prev=new Map();
 bar.forEach((n,i)=>{
 const x=56+inc*(i+.5),lev=n.p-base,y=n.r?line-20:line-lev*5,sign=lev<4?1:-1,tx=x+5.4*sign,ty=y-32*sign;
 const zone='x="'+(x-inc/2)+'" y="2" width="'+inc+'" height="'+(height-4)+'" rx="7"';
 if(pick===i)s+='<rect '+zone+' fill="#4a3cc01f"/>';
 if(n.r)s+=n.d<4?glyph(baseDuration(n.d)===1?'shortrest':'rest',x-7,line,.04):'<rect x="'+(x-6)+'" y="'+(line-(n.d===8?30:24))+'" width="12" height="4"/>';
 else{
 if(!Number.isInteger(n.a))s+='<text x="'+(x-16)+'" y="'+(y+5)+'">'+esc(pitchSign(n.a))+'</text>';
 else if(Math.abs(n.a)===2)s+='<text x="'+(x-16)+'" y="'+(y+5)+'">'+(n.a===2?'×':'♭♭')+'</text>';
 else if((prev.get(n.p)||0)!==n.a)s+=glyph(['flat','natural','sharp'][n.a+1],x-21,y+4,n.a===1 ? .026:.032);
 prev.set(n.p,n.a);
 for(let l=10;l<=lev;l+=2)s+=path('M'+(x-10)+' '+(line-l*5)+'h20');
 for(let l=-2;l>=lev;l-=2)s+=path('M'+(x-10)+' '+(line-l*5)+'h20');
 s+='<ellipse cx="'+x+'" cy="'+y+'" rx="6" ry="4" transform="rotate(-20 '+x+' '+y+')" stroke="currentColor" stroke-width="1.9" fill="'+(n.d>=4?'#fffefb':'currentColor')+'"/>';
 if(n.d<8)s+=path('M'+tx+' '+y+'V'+ty,1.45);
 if(baseDuration(n.d)===1)s+='<path d="M'+tx+' '+ty+'q14 '+(9*sign)+' 7 '+(21*sign)+' q3 '+(-9*sign)+' -7 '+(-15*sign)+'Z"/>';
 const t=Math.min(y-9,ty)-4;
 if(n.art==='fermata')s+=path('M'+(x-8)+' '+t+'q8 -15 16 0',1.7)+'<circle cx="'+x+'" cy="'+(t-2)+'" r="1.7"/>';
 else if(n.art)s+='<text x="'+x+'" y="'+t+'" font-size="16" font-weight="bold" font-style="italic">'+(({trill:'tr',staccato:'•',tenuto:'–',accent:'&gt;'})[n.art]??esc(n.art))+'</text>';
 if(n.finger)s+='<text x="'+x+'" y="'+(t-(n.art?16:0))+'" font-size="13">'+n.finger+'</text>';
 }
 if(dotted(n.d))s+='<circle cx="'+(x+11)+'" cy="'+(y-3)+'" r="2"/>';
 if(n.dyn)s+='<text x="'+x+'" y="'+(height-12)+'" font-size="18" font-style="italic" font-weight="bold">'+n.dyn+'</text>';
 if(!ref)s+='<rect tabindex="0" role="button" data-do="select:'+idx+':'+i+'" aria-label="'+(idx+1)+'小節目 '+(i+1)+'音目 '+name(n)+'" '+zone+' fill="transparent"/>';
 });
 return s+'</svg>';
}
