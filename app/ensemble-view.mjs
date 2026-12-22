import {layout,system} from './system.mjs';
import {esc,name} from './score.mjs';
import {baseLine} from './clefs.mjs';
import {crossed,drawCrossing,staffAccidentals} from './ensemble-beams.mjs';
import {roleAt,roleNames} from './staff-roles.mjs';

const label=(x,y,s,size=12)=>'<text x="'+x+'" y="'+y+'" font-size="'+size+'" text-anchor="start">'+esc(s)+'</text>';
// Share exact attack columns and the left edge of the music. A longer key
// signature or TAB prefix on one staff must not shift the other hands.
export function ensembleGraphic(session,at,selected){
 const records=session.byBar[at],bySheet=new Map(),times=new Map();
 for(const r of records){
   const key=String(r.onset);
   times.set(key,r.onset[0]/r.onset[1]);
   if(!bySheet.has(r.sheet))bySheet.set(r.sheet,[]);
   bySheet.get(r.sheet).push(r);
 }
 const rows=session.sheets.map(sheet=>({sheet,g:layout(sheet,[at],1,{prefix:true})}));
 const keys=new Map(records.map(r=>[r.n,String(r.onset)])),space=new Map(),bases=new Map();
 for(const {g} of rows){
   const bar=g.bars[0];
   for(const [n,change] of bar.changes??[]){
     bases.set(n,baseLine(change.staff));
     if(change.space){
       const key=keys.get(n);
       space.set(key,Math.max(space.get(key)??0,change.space));
     }
   }
 }
 const reserve=[...space.values()].reduce((a,b)=>a+b,0);
 const minimum=Math.max(330,times.size*50,...rows.map(({g})=>g.bars[0].width));
 const width=minimum+reserve;
 let extra=0;
 const xs=new Map([...times].sort((a,b)=>a[1]-b[1]).map(([key],j)=>{
   extra+=space.get(key)??0;
   return [key,((j+.5)*minimum/times.size+extra)/width];
 }));
 const points=new Map(records.map(r=>[r.n,xs.get(String(r.onset))]));
 const links=crossed(session,at),hidden=new Set(links.flat().map(r=>r.n));
 const participants=new Set(links.flat().map(r=>session.sheets.find(s=>s.p===r.sheet.p&&s.staff===r.display)));
 const accidentals=links.length?staffAccidentals(session,at):null;
 const positions=new Map();
 let topY=5;
 for(const {sheet,g} of rows){
   positions.set(sheet,{bottom:topY+g.line,top:topY+g.line-40,sheet,g});
   topY+=g.h+3;
 }
 const left=Math.max(...rows.map(({g})=>g.bars[0].left));
 // An end clef sits outside the attack columns. Reserve the largest
 // trailing area on every staff to keep the right barlines aligned.
 const right=Math.max(...rows.map(({g:{bars:[b]}})=>b.x+b.w-b.left-b.width));
 let y=5,body='',hits='',first=null;
 const xAt=r=>120+left+width*points.get(r.n);
 const w=width+left+right+134;
 for(const [i,{sheet,g}] of rows.entries()){
   const bar=g.bars[0],x0=120+left-bar.left;
   const x=n=>points.get(n)??.5;
   bar.w=bar.left-bar.x+width+right;bar.width=width;bar.step=width/Math.max(1,times.size);
   const drums=bar.positions?.drums??new Map();
   for(const {t,n} of bySheet.get(sheet)??[])if(drums.has(t))drums.get(t).u=x(n);
   bar.positions={count:times.size,x,drums};
   for(const p of g.notes){
     p.x=bar.left+width*x(p.n)+(drums.get(p.n)?.offset??0);p.step=bar.step;
     if(hidden.has(p.n))p.n={...p.n,r:true,slot:true,beam:undefined};
     else if(participants.has(sheet))p.accidentals=accidentals.get(p.n);
   }
   g.end=bar.x+bar.w;g.w=g.end+6;g.print=true;
   const top=y+g.line-40,bottom=y+g.line;
   if(i===0||sheet.p!==rows[i-1].sheet.p){
     first=top;
     body+=label(5,top-12,'P'+(sheet.p+1),11)+label(5,top+5,sheet.name.slice(0,9),11);
   }
   const pair=session.sheets.filter(item=>item.p===sheet.p).length===2;
   const kind=roleAt(sheet,at);
   const staff=kind!=='regular'?roleNames[kind]:pair&&/^[12]$/.test(sheet.staff)?(sheet.staff==='1'?'上段':'下段'):'五線';
   body+=label(5,top+24,staff+' '+sheet.staff,11);
   if(sheet.p!==rows[i+1]?.sheet.p&&first!==top){
     const mid=(first+bottom)/2;
     body+='<path data-brace="'+sheet.p+'" d="M111 '+first+' Q98 '+(first+10)+' 105 '+(mid-8)+' L99 '+mid+
       ' L105 '+(mid+8)+' Q98 '+(bottom-10)+' 111 '+bottom+'" fill="none" stroke="currentColor" stroke-width="2"/>';
   }
   const svg=system(sheet,g,-1,-1,true);
   body+=svg.replace('<svg class="system"','<svg x="'+x0+'" y="'+y+'" width="'+g.w+'" height="'+g.h+'"');
   for(const r of bySheet.get(sheet)??[]){
     if(r.n.r)continue;
     const xPos=xAt(r)+(drums.get(r.t)?.offset??0);
     const target=r.display===sheet.staff?sheet:session.sheets.find(t=>t.p===sheet.p&&t.staff===r.display);
     const base=target===sheet&&bases.has(r.n)?bases.get(r.n):baseLine(target.measures[at]);
     const yPos=positions.get(target).bottom-(r.t.p-base)*5;
     const active=r.serial===selected,changed=session.changes.has(r.serial);
     hits+='<circle data-pick="'+r.serial+'" cx="'+xPos+'" cy="'+yPos+'" r="12" fill="'+
       (active?'#4a3cc02b':'transparent')+'" stroke="'+(active?'#4a3cc0':changed?'#007d70':'none')+'"><title>'+
       esc(sheet.name+' 五線'+r.display+' 声部'+r.voice+' '+name(r.t))+'</title></circle>';
   }
   y+=g.h+3;
 }
 for(const run of links)body+=drawCrossing(session,positions,run,xAt,accidentals);
 body+=hits;
 return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+w+' '+y+'" width="'+w+'" height="'+y+
   '" style="color:#222;background:white;touch-action:pan-x pan-y" aria-label="合奏譜 第'+(at+1)+'小節">'+body+'</svg>';
}
