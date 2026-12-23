// Score text ⇄ piece. The text is how an AI writes music in few tokens, and it
// keeps the note:value spelling that the correction tools already use.
// Errors name the part, the bar and the token, so a writer can fix one bar.
import {instruments} from './library.mjs';
export const Q=10080; // ticks per quarter: exact for 64ths, triplets, 5, 7 and 9
export const levels={ppp:.08,pp:.18,p:.32,mp:.46,mf:.6,f:.75,ff:.89,fff:1};
export const articulations={leg:'レガート',sus:'ふつう',nv:'ノンビブラート',vib:'ビブラート',spic:'スピッカート',stac:'スタッカート',pizz:'ピチカート',trem:'トレモロ',mute:'弱音器',roll:'ロール',bow:'弓で弾く'};
const step={c:0,d:2,e:4,f:5,g:7,a:9,b:11},order='fcgdaeb';
export const keyOf=text=>{
 const m=/^([A-G])([#b]?)(m?)$/.exec(text);if(!m)throw Error('調は C、F#m、Bb のように書いてください　'+text);
 const major={C:0,D:2,E:4,F:-1,G:1,A:3,B:5}[m[1]]+(m[2]==='#'?7:m[2]==='b'?-7:0);
 return {name:text,fifths:major-(m[3]?3:0),minor:!!m[3]};
};
const inKey=(fifths,letter)=>fifths>0?+(order.indexOf(letter)<fifths):-(order.split('').reverse().indexOf(letter)<-fifths);
export function pitchOf(text){
 const m=/^([a-g])(##|bb|#|b)?(-?\d)$/.exec(text);if(!m)return null;
 return 12*(+m[3]+1)+step[m[1]]+({'#':1,b:-1,'##':2,bb:-2}[m[2]]??0);
}
export const nameOf=(midi,flat=false)=>(flat?['c','db','d','eb','e','f','gb','g','ab','a','bb','b']:['c','c#','d','d#','e','f','f#','g','g#','a','a#','b'])[midi%12]+(Math.floor(midi/12)-1);
// Move by scale steps in the key: a motif keeps its shape, not its semitones.
export function diatonic(midi,steps,key){
 const scale='cdefgab'.split('').map(l=>(step[l]+inKey(key.fifths,l)+12)%12).sort((a,b)=>a-b);
 let octave=Math.floor(midi/12),at=scale.findLastIndex(s=>s<=midi%12);
 if(at<0){at=6;octave--}
 const off=midi-(octave*12+scale[at]),to=at+steps;
 return (octave+Math.floor(to/7))*12+scale[(to%7+7)%7]+off;
}
const valueOf=text=>{
 const m=/^(\d+)(\.{0,2})(?:‹(\d+)(?::(\d+))?›)?$/.exec(text);if(!m)return 0;
 let v=4*Q/m[1];v*=[1,1.5,1.75][m[2].length];
 if(m[3])v*=(m[4]??2**Math.floor(Math.log2(m[3]-.5)))/m[3];
 return Number.isInteger(v)?v:0;
};
const meterTicks=m=>{const [a,b]=m.split('/').map(Number);const v=4*Q*a/b;if(!(v>0)||!Number.isInteger(v))throw Error('拍子を確認してください　'+m);return v};
function expand(text,motifs,where){
 const tuplet=t=>t.replace(/:(\d+\.{0,2})\((\d+(?::\d+)?)\)/g,':$1‹$2›'); // keep (3) apart from ( … )*3
 text=tuplet(text);
 for(let depth=0;/[$(]/.test(text)&&depth<9;depth++){
   text=text.replace(/\$([\p{L}\w]+)((?:[+-]\d+)?)((?:\/-?\d+)?)/gu,(_,name,semi,steps)=>{
     if(!motifs.has(name))throw Error(where+'　動機 $'+name+' がありません');
     return '⟨'+(+semi||0)+'⟩⟪'+(+steps.slice(1)||0)+'⟫ '+tuplet(motifs.get(name))+' ⟨⟩';
   });
   const next=text.replace(/(?<![\d.])\(([^()]*)\)\*(\d+)/g,(_,body,n)=>{if(+n>64)throw Error(where+'　繰り返しは64回までです');return Array(+n).fill(body).join(' ')});
   if(next===text)break;text=next;
 }
 return text;
}
export function parse(text){
 const piece={title:'無題',key:keyOf('C'),keys:[],meters:[],tempos:[],sections:[],parts:[],mix:{},master:{},bars:0};
 const motifs=new Map(),blocks=[],wrong=[];let block;
 for(const [n,raw] of text.split(/\r?\n/).entries()){
   const line=raw.replace(/(^|\s)\/\/.*$/,'').trim();if(!line)continue;
   const [word,...rest]=line.split(/\s+/),arg=rest.join(' '),where=(n+1)+'行目';
   if(line[0]==='@'){
     const at=Number(rest[0]);if(!Number.isInteger(at)||at<1)throw Error(where+'　@パート 小節番号 の形で書いてください');
     blocks.push(block={part:word.slice(1),bar:at,text:rest.slice(1).join(' '),line:n+1});continue;
   }
   if(word==='motif'){
     const m=/^motif\s+([\p{L}\w]+)\s*=\s*(.+)$/u.exec(line);if(!m)throw Error(where+'　motif 名前 = 音 の形で書いてください');
     motifs.set(m[1],m[2]);block=null;continue;
   }
   const span=/^(\d+)(?:-(\d+))?$/.exec(rest[0]??'');
   if(word==='title')piece.title=arg;
   else if(word==='key'){if(span)piece.keys.push({bar:+span[1],...keyOf(rest[1])});else piece.key=keyOf(arg)}
   else if(word==='meter')piece.meters.push({bar:+span[1],meter:rest[1],ticks:meterTicks(rest[1])});
   else if(word==='tempo'){const [from,to=from]=rest[1].split('>').map(Number);if(!(from>=10&&to>=10&&from<=400&&to<=400))throw Error(where+'　テンポは10〜400です');piece.tempos.push({bar:+span[1],end:+(span[2]??span[1]),from,to,ramp:!!span[2]})}
   else if(word==='section')piece.sections.push({from:+span[1],to:+span[2],name:rest[1],note:rest.slice(2).join(' ')});
   else if(word==='part'){
     const id=rest[0],inst=/inst=(\w+)/.exec(line)?.[1]??id;
     if(!instruments[inst])throw Error(where+'　楽器 '+inst+' がありません。使える楽器　'+Object.keys(instruments).join(' '));
     piece.parts.push({id,inst,name:/name=(\S+)/.exec(line)?.[1]??instruments[inst].name,notes:[],dynamics:[]});
   }else if(word==='mix'||word==='master'){
     const target=word==='mix'?(piece.mix[rest.shift()]??={}):piece.master;
     for(const pair of rest){const [k,v]=pair.split('=');if(!Number.isFinite(+v))throw Error(where+'　'+pair);target[k]=+v}
   }else if(block&&!/^(title|key|meter|tempo|section|part|mix|master)$/.test(word)){block.text+=' '+line;continue}
   block=null;
 }
 piece.meters.sort((a,b)=>a.bar-b.bar);
 if(piece.meters[0]?.bar!==1)piece.meters.unshift({bar:1,meter:'4/4',ticks:4*Q});
 const meterAt=b=>piece.meters.findLast(m=>m.bar<=b),keyAt=b=>piece.keys.findLast(k=>k.bar<=b)??piece.key;
 const starts=[0,0];const startOf=b=>{while(starts.length<=b)starts.push(starts.at(-1)+meterAt(starts.length-1).ticks);return starts[b]};
 blocks.sort((a,b)=>a.bar-b.bar);
 const state=new Map();
 for(const {part:id,bar:first,text,line} of blocks){
   const part=piece.parts.find(p=>p.id===id);if(!part)throw Error(line+'行目　パート '+id+' がありません');
   const def=instruments[part.inst];
   const s=state.get(id)??{value:Q,art:'sus',next:1};state.set(id,s);
   if(first<s.next)throw Error('@'+id+' '+first+'　同じ小節を二重に書いています');
   let shift=0,steps=0,previous=[];
   const cells=expand(text,motifs,'@'+id+' '+first).split('|');
   if(!cells.at(-1).trim())cells.pop();
   for(const [k,cell] of cells.entries()){
     const bar=first+k,size=meterAt(bar).ticks,base=startOf(bar),where='@'+id+' 第'+bar+'小節';
     let tokens=cell.match(/\{[^}]*\}|\[[^\]]*\]\S*|⟨[-\d]*⟩(?:⟪[-\d]+⟫)?|\S+/g)??[];
     if(tokens.length===1&&tokens[0]==='%')tokens=previous;else previous=tokens;
     let at=0;
     try{
     for(const token of tokens){
       if(token[0]==='⟨'){[shift,steps]=[...token.matchAll(/-?\d+/g)].map(Number);shift??=0;steps??=0;continue}
       if(token[0]==='{'){
         for(const word of token.slice(1,-1).trim().split(/\s+/)){
           if(word==='<'||word==='>'){const last=part.dynamics.at(-1);if(last)part.dynamics.push({at:base+at,level:last.ramp?null:last.level,ramp:true});else throw Error(where+'　< の前に強弱を書いてください')}
           else if(levels[word]!=null)part.dynamics.push({at:base+at,level:levels[word]});
           else if(articulations[word])s.art=word;
           else throw Error(where+'　{'+word+'} は使えません。強弱 '+Object.keys(levels).join(' ')+'、奏法 '+Object.keys(articulations).join(' '));
         }
         continue;
       }
       const m=/^(\[[^\]]+\]|[a-g](?:##|bb|#|b)?-?\d|r|[a-z]+)(?::([\d.]+(?:‹\d+(?::\d+)?›)?))?([~'!_^<>]*)$/.exec(token);
       if(!m)throw Error(where+'　読めない語　'+token);
       if(m[2]){s.value=valueOf(m[2]);if(!s.value)throw Error(where+'　音価を確認してください　'+token)}
       if(m[1]!=='r'){
         const names=m[1][0]==='['?m[1].slice(1,-1).trim().split(/\s+/):[m[1]];
         for(const name of names){
           let midi=pitchOf(name),stroke;
           if(def.strokes){if(!def.strokes[name])throw Error(where+'　打楽器 '+name+' がありません。'+Object.keys(def.strokes).join(' '));stroke=name;midi=60}
           else{
             if(midi==null)throw Error(where+'　音名を確認してください　'+name);
             midi+=shift;if(steps)midi=diatonic(midi,steps,keyAt(bar));
             if(midi<def.range[0]||midi>def.range[1])throw Error(where+'　'+nameOf(midi)+' は'+def.name+'の音域外です（'+def.range.map(x=>nameOf(x)).join('〜')+'）');
           }
           const mark=m[3],held=part.notes.findLast(n=>n.tie&&n.midi===midi&&n.at+n.dur===base+at);
           if(held){held.dur+=s.value;held.tie=mark.includes('~');continue}
           part.notes.push({id:id+'.'+bar+'.'+part.notes.length,at:base+at,dur:s.value,midi,...(stroke?{stroke}:{}),art:s.art,
             ...(mark.includes('~')?{tie:true}:{}),...(mark.includes("'")?{short:true}:{}),...(/!/.test(mark)?{accent:1}:{}),...(/\^/.test(mark)?{accent:2}:{}),
             ...(mark.includes('_')?{tenuto:true}:{}),...(mark.includes('<')?{swell:mark.includes('>')?2:1}:mark.includes('>')?{swell:-1}:{})});
         }
       }
       at+=s.value;
     }
     if(tokens.length&&at!==size)throw Error(where+'　長さが拍子と違います。'+(at/Q)+' 拍ありますが、'+(size/Q)+' 拍にしてください');
     }catch(e){wrong.push(e.message)}
     s.next=bar+1;piece.bars=Math.max(piece.bars,bar);
   }
 }
 // Report every wrong bar at once: a writer fixes them in one pass.
 if(wrong.length)throw Error(wrong.slice(0,30).join('\n')+(wrong.length>30?'\nほか '+(wrong.length-30)+' 件':''));
 for(const sec of piece.sections)piece.bars=Math.max(piece.bars,sec.to);
 piece.starts=Array.from({length:piece.bars+2},(_,b)=>startOf(b));
 piece.end=piece.starts[piece.bars+1];
 if(!piece.tempos.length)piece.tempos.push({bar:1,end:1,from:100,to:100});
 return piece;
}
// Seconds at a tick. A ramp changes the tempo linearly in beats, so the time is
// the exact integral and a bar line never drifts from the click.
export function clock(piece){
 const points=[];let bpm=100;
 for(const t of [...piece.tempos].sort((a,b)=>a.bar-b.bar)){
   const a=piece.starts[Math.min(t.bar,piece.bars+1)],b=t.ramp?piece.starts[Math.min(t.end+1,piece.bars+1)]:a;
   points.push({at:a,from:t.from,to:t.to,end:b});
 }
 if(points[0].at>0)points.unshift({at:0,from:points[0].from,to:points[0].from,end:0});
 const segs=[];let time=0;
 for(const [i,p] of points.entries()){
   const next=points[i+1]?.at??Infinity,end=Math.min(p.end,next);
   if(end>p.at){segs.push({at:p.at,end,from:p.from,slope:(p.to-p.from)/(p.end-p.at),time});time+=p.to===p.from?(end-p.at)/Q*60/p.from:60/Q/((p.to-p.from)/(p.end-p.at))*Math.log((p.from+(p.to-p.from)*(end-p.at)/(p.end-p.at))/p.from)}
   bpm=p.to;segs.push({at:end,end:next,from:bpm,slope:0,time});if(next<Infinity)time+=(next-end)/Q*60/bpm;
 }
 return tick=>{const s=segs.findLast(s=>s.at<=tick)??segs[0],d=tick-s.at;return s.time+(s.slope?60/Q/s.slope*Math.log(1+s.slope*d/s.from):d/Q*60/s.from)};
}
// Continuous dynamics: steps at a mark, straight lines across a hairpin.
export function dynamicsOf(part){
 const pts=[];
 for(const [i,d] of part.dynamics.entries()){
   const level=d.level??part.dynamics[i-1]?.level??.6;
   if(d.ramp){const next=part.dynamics.slice(i+1).find(x=>!x.ramp);pts.push({at:d.at,level:pts.at(-1)?.level??level,to:next?.level??level,end:next?.at??d.at})}
   else pts.push({at:d.at,level,to:level,end:d.at});
 }
 return tick=>{const p=pts.findLast(p=>p.at<=tick);if(!p)return pts[0]?.level??.6;return p.end>p.at?p.level+(p.to-p.level)*Math.min(1,(tick-p.at)/(p.end-p.at)):p.level};
}
