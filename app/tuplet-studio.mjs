import {base,divisions,duration,groupAt,kinds,levels,nestedValid,total,withLevels} from './rhythm.mjs';

// Studio 4.7.8 can both lengthen and crash on nested MusicXML tuplets.
// Check only the tuplet elements in the note's notation. Keep lanes
// independent; ties, slurs, beams and <tuplet-actual> are not brackets.
export function nestedXML(raw){
 if(!raw.includes('tuplet'))return false;
 const active=new Map(),running=new Map();
 let note,bar=0;
 const tags=/<(\/?)(?:[\w.-]+:)?([\w.-]+)(?=[\s/>])((?:[^<>"']|"[^"<]*"|'[^'<]*')*)>/g;
 // No text within an XML comment is an actual note or endpoint.
 let comment=raw.indexOf('<!--');
 for(let hit;(hit=tags.exec(raw));){
   if(comment!==-1&&hit.index>=comment){
     const end=raw.indexOf('-->',comment+4);
     if(end===-1)return true;
     tags.lastIndex=end+3;
     comment=raw.indexOf('<!--',end+3);
     continue;
   }
   const [,end,tag,attrs]=hit;
   if(tag==='part'&&!end){active.clear();running.clear()}
   if(tag==='measure'&&!end)bar++;
   if(tag==='backup'&&!end)running.clear();
   if(tag==='note'){
     if(!end){note={marks:[],voice:'1',staff:'1'};continue}
     if(!note)continue;
     const staff=Number(note.staff);
     if(note.marks.length&&(!Number.isSafeInteger(staff)||staff<=0||!note.voice))return true;
     for(const type of note.marks){
       const open=active.get(note.voice)??new Map();
       // Entries remain in opening order. A previous measure's group
       // is still open after unrelated backups on the next measure.
       const carries=open.values().next().value<bar;
       if(type==='start'){
         // A continuous voice may cross the keyboard staves. A backup
         // allows another staff to start a separate voice of the same
         // name, without closing its neighbours' outstanding brackets.
         if(open.has(staff)||running.has(note.voice)||carries)return true;
         open.set(staff,bar);
         active.set(note.voice,open);
         running.set(note.voice,staff);
       }else{
         const target=open.has(staff)?staff:running.get(note.voice)??(carries&&open.size===1?open.keys().next().value:null);
         open.delete(target);
         if(!open.size)active.delete(note.voice);
         if(target===running.get(note.voice))running.delete(note.voice);
       }
     }
     note=null;
   }
   if(!note||end)continue;
   if(tag==='voice'||tag==='staff'){
     const stop=raw.indexOf('<',tags.lastIndex);
     if(stop>=0)note[tag]=raw.slice(tags.lastIndex,stop).replace(/&#(x[\da-fA-F]+|\d+);/g,(_,n)=>{
       const cp=Number(n.startsWith('x')?'0'+n:n);
       return cp<=0x10ffff?String.fromCodePoint(cp):'';
     }).trim();
   }
   if(tag==='tuplet'){
     let type;
     for(const [,name,,value] of attrs.matchAll(/\s([\w.:-]+)\s*=\s*(["'])(.*?)\2/gs))
       if(name==='type')type=value;
     if(type!=='start'&&type!=='stop')return true;
     note.marks.push(type);
   }
 }
 return false;
}
export const nestedMeasures=measures=>measures.some(m=>[m.events,...Object.values(m.layers??{})]
 .some(row=>row?.some(n=>n.innerRatio)));

const gcd=(a,b)=>b?gcd(b,a%b):a;
const fail=()=>{throw Error('入れ子連符の実長と発音を保った演奏専用版を作れません。奏で確認してください')};
const writable=Object.keys(kinds).map(Number).sort((a,b)=>b-a);
const plain=new Set(['p','a','d','id','r','tie','chord','manual','u','dyn','finger','lyric','stem','courtesy']);
function pieces(n,d){
 if(kinds[d])return [{...n,d}];
 // A non-dyadic duration cannot be rounded. Only plain notes and rests
 // may be split: a repeated attack or expression would change playback.
 if(!Number.isSafeInteger(d*128)||Object.entries(n).some(([k,x])=>
    !plain.has(k)&&x!==false&&x!==''&&x!=null))fail();
 const result=[];
 while(d>0){
   const size=writable.find(x=>x<=d);
   if(!size||result.length>=16)fail();
   d-=size;
   const e={...n,d:size};
   if(n.chord)e.chord=n.chord.map(c=>({...c}));
   if(result.length){e.dyn='';e.finger='';delete e.lyric;delete e.courtesy}
   for(const member of [e,...e.chord??[]]){
     if(d&&!n.r)member.tie=true;
     if(result.length)delete member.id;
   }
   result.push(e);
 }
 return result;
}

// Use the GCD of exact sounding durations. For 5:4 containing 3:2 the
// common pulse is 4/15 of a quarter. Its eighth-note spelling yields
// 15:8, with three pulses written as a dotted quarter and one as an
// eighth. The source hierarchy and its ratios never change.
function flatten(group){
 if(group.some(n=>n.pair||n.fan||n.beam&&n.beam!=='none'||n.slot))fail();
 const div=divisions([group]);
 const spans=group.map(n=>duration(n,div));
 const common=spans.reduce(gcd);
 const count=spans.reduce((a,b)=>a+b,0)/common;
 const unit=2*common/div;
 const binary=Number.isSafeInteger(unit*128);
 let normal,step;
 if(binary){normal=count;step=unit}
 else{
   if(count>4096)fail();
   // Prefer a conventional compressed group (15:8 over 15:16).
   const size=2*spans.reduce((a,b)=>a+b,0);
   const targets=base.map(d=>[d,size/(div*d)]).filter(([,b])=>Number.isInteger(b)&&b>=1&&b<=4096);
   if(!targets.length)fail();
   [step,normal]=targets.findLast(([,n])=>n<=count)??targets[0];
 }
 const result=[];
 for(const [j,n] of group.entries()){
   const segment=pieces(withLevels(n,[]),step*(spans[j]/common));
   if(result.length+segment.length>4096)fail();
   result.push(...segment);
 }
 const out=binary?result:result.map((e,j)=>withLevels(e,[[count,normal,!j,j===result.length-1]],[]));
 if(String(total(out))!==String(total(group))||!nestedValid(out))fail();
 return out;
}
export function studioTuplets(events){
 if(!events.some(n=>n.innerRatio))return events;
 if(!nestedValid(events))fail();
 const out=[];
 for(let i=0;i<events.length;i++){
   if(!levels(events[i])[0]?.[2]){out.push(events[i]);continue}
   const group=groupAt(events,i,0);
   if(!group)fail();
   const source=events.slice(i,group.z+1);
   const row=source.some(n=>n.innerRatio)?flatten(source):source;
   if(out.length+row.length>4096)fail();
   out.push(...row);
   i=group.z;
 }
 if(out.length>4096||!nestedValid(out)||String(total(events))!==String(total(out)))fail();
 return out;
}
