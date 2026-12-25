// Score text ⇄ piece. The text is how an AI writes music in few tokens, and it
// keeps the note:value spelling that the correction tools already use.
// Errors name the part, the bar and the token, so a writer can fix one bar.
import {instruments} from './library.mjs';
import {electronicArts} from './electro.mjs';
import {settings,warp} from './express.mjs';
// How a part is written down for its player. The sound never depends on it.
export const pitchForm=/^(C|Bb|A|F|G|Eb|D|Db|Ab|E)(-?8|-?15)?$/,clefForm=/^(g|f|c|t|gf)$/;
export const writingOf=p=>({...(pitchForm.test(p?.pitch??'')?{pitch:p.pitch}:{}),...(clefForm.test(p?.clef??'')?{clef:p.clef}:{}),...(typeof p?.abbr==='string'&&/^\S{1,16}$/.test(p.abbr)?{abbr:p.abbr}:{})});
// Ticks per quarter. A place or a length may also end in 128ths of a tick (39.375 is a
// 1024th), which a floating number holds without any error. That is a whole note in
// 16384 parts, the same steps the correction side counts in (app/model.mjs): 1024ths
// with up to four dots, and in 3, 5, 7 and 9, are exact. Every piece written with
// whole ticks before stays as it is, to the letter. docs/COMPOSE.md 4 says why.
export const Q=10080;
/** The nearest place a piece can hold, and whether a number is one. */
export const tick=x=>Math.round(x*128)/128,onTick=x=>Number.isInteger(x*128);
export const shortest=1024;
export const levels={ppp:.08,pp:.18,p:.32,mp:.46,mf:.6,f:.75,ff:.89,fff:1};
export const articulations={leg:'レガート',sus:'ふつう',nv:'ノンビブラート',vib:'ビブラート',spic:'スピッカート',stac:'スタッカート',pizz:'ピチカート',trem:'トレモロ',mute:'弱音器',roll:'ロール',bow:'弓で弾く',exp:'息を膨らませる',harmon:'ハーマンミュート',...electronicArts};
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
// Leading notes stay sharp in flat keys, as they are printed.
export const nameIn=(fifths,midi)=>nameOf(midi,fifths<0&&![1,6].includes(midi%12)&&!(midi%12===8&&fifths>-3)||fifths<-3&&midi%12===1);
// Move by scale steps in the key: a motif keeps its shape, not its semitones.
export function diatonic(midi,steps,key){
 const scale='cdefgab'.split('').map(l=>(step[l]+inKey(key.fifths,l)+12)%12).sort((a,b)=>a-b);
 let octave=Math.floor(midi/12),at=scale.findLastIndex(s=>s<=midi%12);
 if(at<0){at=6;octave--}
 const off=midi-(octave*12+scale[at]),to=at+steps;
 return (octave+Math.floor(to/7))*12+scale[(to%7+7)%7]+off;
}
const valueOf=text=>{
 const m=/^(\d+)(\.{0,4})(?:‹(\d+)(?::(\d+))?›)?$/.exec(text);if(!m)return 0;
 // Whole numbers above and below the line, divided once: nothing is lost on the way.
 const d=m[2].length,over=4*Q*[1,3,7,15,31][d]*(m[3]?m[4]??2**Math.floor(Math.log2(m[3]-.5)):1),under=m[1]*2**d*(m[3]??1);
 return +m[1]>=1&&+m[1]<=shortest&&over*128%under===0?over/under:0;
};
const meterTicks=m=>{const [a,b]=String(m).split('/').map(Number);const v=4*Q*a/b;if(!(v>0)||!Number.isInteger(v))throw Error('拍子を確認してください　'+m);return v};
function expand(text,motifs,where){
 const tuplet=t=>t.replace(/:(\d+\.{0,4})\((\d+(?::\d+)?)\)/g,':$1‹$2›'); // keep (3) apart from ( … )*3
 text=tuplet(text);
 for(let depth=0;/[$(]/.test(text)&&depth<9;depth++){
   text=text.replace(/\$([\p{L}\w]+)((?:[+-]\d+)?)((?:\/-?\d+)?)/gu,(_,name,semi,steps)=>{
     if(!motifs.has(name))throw Error(where+'　動機 $'+name+' がありません');
     return '⟨'+(+semi||0)+'⟩⟪'+(+steps.slice(1)||0)+'⟫ '+tuplet(motifs.get(name))+' ⟨⟩';
   });
   const next=text.replace(/\(([^()]*)\)(?:\*(\d+))?/g,(_,body,n=1)=>{if(+n>64)throw Error(where+'　繰り返しは64回までです');return Array(+n).fill(body).join(' ')});
   if(next===text)break;text=next;
 }
 return text;
}
const headWords=/^(title|by|key|meter|tempo|section|part|drop|bars|motif|mix|master|sound|play|phrase|lead|flow|bus)$/;
export const meterAt=(piece,bar)=>piece.meters.findLast(m=>m.bar<=bar)??piece.meters[0];
export const keyAt=(piece,bar)=>piece.keys.findLast(k=>k.bar<=bar)??piece.key;
export function barStarts(meters,count){
 const starts=[0,0];while(starts.length<count+2)starts.push(starts.at(-1)+meters.findLast(m=>m.bar<=starts.length-1).ticks);return starts;
}
export const barOf=(piece,at)=>{let lo=1,hi=piece.starts.length-1;while(lo<hi){const m=(lo+hi+1)>>1;if(piece.starts[m]<=at)lo=m;else hi=m-1}return lo};
export const emptyPiece=()=>({title:'無題',key:keyOf('C'),keys:[],meters:[{bar:1,meter:'4/4',ticks:4*Q}],tempos:[],sections:[],parts:[],motifs:{},mix:{},master:{},bars:0});
// ---- How it is to be played: directions over bars, kept apart from the notes.
/** A place written as 5.5 — bar 5, half way — and back. */
export const placeAt=(piece,x)=>{const b=Math.floor(x),s=piece.starts?.[b+1]!=null?piece.starts:barStarts(piece.meters,b+2);return Math.round(s[b]+(x-b)*(s[b+1]-s[b]))};
export const placeOf=(piece,at)=>{const b=barOf(piece,at);return Math.round((b+(at-piece.starts[b])/(piece.starts[b+1]-piece.starts[b]))*1e4)/1e4};
export const busRange={gain:[-24,24],comp:[-60,0],ratio:[1,20],para:[0,1.5],sat:[0,1],wet:[0,3],low:[-12,12],high:[-12,12]};
function direct(piece,word,rest,where,text){
 const known=id=>{if(!piece.parts.some(p=>p.id===id)&&!new RegExp('^\\s*part\\s+'+id.replace(/\W/g,'')+'\\b','m').test(text))throw Error(where+'　パート '+id+' がありません');return id};
 const bars=t=>{const m=/^(\d+)(?:-(\d+))?$/.exec(t??'');if(!m||+m[1]<1||+(m[2]??m[1])<+m[1]||+(m[2]??m[1])>2000)throw Error(where+'　小節を 9-16 のように書いてください');return [+m[1],+(m[2]??m[1])]};
 const pairs=(list,range)=>{const o={};for(const pair of list){const [k,v]=pair.split('=');if(!Object.hasOwn(range,k))throw Error(where+'　'+k+' は使えません。使えるもの　'+Object.keys(range).join(' '));const [lo,hi]=range[k].range??range[k];if(!(v!==''&&+v>=lo&&+v<=hi))throw Error(where+'　'+k+' は '+lo+'〜'+hi+' です');o[k]=+v}return o};
 const place=t=>{const v=+t;if(!(v>=1&&v<2001))throw Error(where+'　場所は小節の番号です。5.5 は5小節目の真ん中');return placeAt(piece,v)};
 if(word==='play'){const [from,to]=bars(rest[0]),parts=rest[1]&&!rest[1].includes('=')?rest[1].split(',').map(known):null,o=pairs(rest.slice(parts?2:1),settings);if(!Object.keys(o).length)throw Error(where+'　play 9-16 パート phrase=1.5 のように書いてください');
   const key=(parts??[]).join(),old=(piece.play??=[]).find(d=>d.from===from&&d.to===to&&(d.parts??[]).join()===key);if(old)Object.assign(old,o);else piece.play.push({from,to,...(parts?{parts}:{}),...o})}
 else if(word==='lead'){const [from,to]=bars(rest[0]);piece.leads=[...(piece.leads??[]).filter(l=>l.to<from||l.from>to),{from,to,part:known(rest[1]??'')}].sort((a,b)=>a.from-b.from)}
 else if(word==='phrase'){const id=known(rest[0]??'');if(rest.length<2)throw Error(where+'　phrase パート 1 5 9 のように、フレーズの始まる所を書いてください');(piece.phrases??={})[id]=[...new Set(rest.slice(1).map(place))].sort((a,b)=>a-b)}
 else if(word==='flow'){
   const hold=/^hold=([\d.]+)$/.exec(rest[1]??''),m=/^([\d.]+)-([\d.]+)$/.exec(rest[0]??''),f=/^([\d.]+)(?:>([\d.]+))?$/.exec(rest[1]??'');let o;
   if(hold){if(!(+hold[1]>0&&+hold[1]<=6))throw Error(where+'　hold は6秒までです');o={at:place(rest[0]),hold:+hold[1]}}
   else{if(!m||!f||!(+f[1]>=.3&&+f[1]<=3&&+(f[2]??f[1])>=.3&&+(f[2]??f[1])<=3))throw Error(where+'　flow 7.5-9 1>0.8（速さの倍率 0.3〜3）か flow 8.75 hold=0.4（止まる秒数）です');o={at:place(m[1]),end:place(m[2]),from:+f[1],to:+(f[2]??f[1])};if(o.end<=o.at)throw Error(where+'　flow の終わりは始まりより後です')}
   piece.flows=[...(piece.flows??[]).filter(x=>!(x.at===o.at&&!x.hold===!o.hold)),o].sort((a,b)=>a.at-b.at)}
 else{const id=rest[0]??'',names=[];if(!/^[a-z]\w{0,15}$/.test(id))throw Error(where+'　bus 名前 パート,パート para=0.5 のように書いてください');const old=piece.buses?.[id],list=rest[1]&&!rest[1].includes('=')?rest[1].split(',').map(known):old?.parts;if(!list?.length)throw Error(where+'　bus にまとめるパートを書いてください');void names;(piece.buses??={})[id]={...old,parts:list,...pairs(rest.slice(rest[1]?.includes('=')?1:2),busRange)}}
}
const upsert=(list,item,same)=>{const at=list.findIndex(same);if(at<0)list.push(item);else list[at]=item};
const noteOrder=(a,b)=>a.at-b.at||(a.layer??1)-(b.layer??1)||a.midi-b.midi||(a.stroke??'').localeCompare(b.stroke??'');
export const noteId=(part,n)=>part+'.'+(n.layer??1)+'.'+n.at+'.'+(n.stroke??n.midi);
// Without a base this reads a whole piece. With one, it reads an edit: header
// lines replace what they name, and written bars replace all layers of that
// part in those bars. Everything else stays as it was.
export function parse(text,base){
 const piece=base?structuredClone(base):emptyPiece(),oldMeters=JSON.stringify(piece.meters),oldStarts=base?.starts;
 const motifs=new Map(Object.entries(piece.motifs)),blocks=[],wrong=[];let block;
 for(const [n,raw] of text.split(/\r?\n/).entries()){
   const line=raw.replace(/(^|\s)\/\/.*$/,'').trim();if(!line)continue;
   const [word,...rest]=line.split(/\s+/),arg=rest.join(' '),where=(n+1)+'行目';
   if(line[0]==='@'){
     const at=Number(rest[0]),m=/^@(\w+)(?:\/([1-4]))?$/.exec(word);if(!m||!Number.isInteger(at)||at<1||at>2000)throw Error(where+'　@パート 小節番号 の形で書いてください。同じパートの2つ目の声部は @パート/2');
     blocks.push(block={part:m[1],layer:+(m[2]??1),bar:at,text:rest.slice(1).join(' '),line:n+1});continue;
   }
   if(!headWords.test(word)){if(!block)throw Error(where+'　読めない行です　'+line.slice(0,40));block.text+=' '+line;continue}
   block=null;
   if(word==='motif'){
     const m=/^motif\s+([\p{L}\w]+)\s*=\s*(.+)$/u.exec(line);if(!m)throw Error(where+'　motif 名前 = 音 の形で書いてください');
     motifs.set(m[1],m[2]);continue;
   }
   const span=/^(\d+)(?:-(\d+))?$/.exec(rest[0]??''),bar=span&&+span[1],need=()=>{if(!span||bar<1||bar>2000)throw Error(where+'　小節番号を確認してください')};
   if(word==='title')piece.title=arg.slice(0,120)||'無題';
   else if(word==='sound'){if(!['1','2'].includes(arg))throw Error(where+'　sound は 1（前の音）か 2（新しい演奏と音）です');if(arg==='2')piece.sound=2;else delete piece.sound}
   else if(['play','phrase','lead','flow','bus'].includes(word))direct(piece,word,rest,where,text);
   else if(word==='by'){if(arg)piece.by=arg.slice(0,120);else delete piece.by}
   else if(word==='bars'){need();piece.bars=bar}
   else if(word==='key'){if(span){need();upsert(piece.keys,{bar,...keyOf(rest[1]??'')},k=>k.bar===bar)}else piece.key=keyOf(arg)}
   else if(word==='meter'){need();if(!rest[1])throw Error(where+'　拍子を書いてください');upsert(piece.meters,{bar,meter:rest[1],ticks:meterTicks(rest[1])},m=>m.bar===bar)}
   else if(word==='tempo'){need();const [from,to=from]=(rest[1]??'').split('>').map(Number);if(!(from>=10&&to>=10&&from<=400&&to<=400))throw Error(where+'　テンポは10〜400です');upsert(piece.tempos,{bar,end:+(span[2]??span[1]),from,to,ramp:!!span[2],...(rest[2]?{text:rest.slice(2).join(' ').slice(0,60)}:{})},t=>t.bar===bar)}
   else if(word==='section'){need();const to=+(span[2]??span[1]);piece.sections=piece.sections.filter(s=>s.to<bar||s.from>to);piece.sections.push({from:bar,to,name:rest[1]??'区間',note:rest.slice(2).join(' ')})}
   else if(word==='part'){
     const id=rest[0],inst=/\binst=(\w+)/.exec(line)?.[1]??piece.parts.find(p=>p.id===id)?.inst??id;
     if(!/^\w{1,24}$/.test(id??''))throw Error(where+'　パートの名前は半角英数字で書いてください');
     if(!Object.hasOwn(instruments,inst))throw Error(where+'　楽器 '+inst+' がありません。使える楽器　'+Object.keys(instruments).join(' '));
     const old=piece.parts.find(p=>p.id===id),name=/\bname=(\S+)/.exec(line)?.[1]??old?.name??instruments[inst].name;
     const part=old??{id,inst,name,notes:[],dynamics:[]};Object.assign(part,{inst,name});if(!old)piece.parts.push(part);
     for(const k of ['pitch','clef','abbr']){const v=new RegExp('\\b'+k+'=(\\S*)').exec(line)?.[1];if(v===undefined)continue;if(!v){delete part[k];continue}if(writingOf({[k]:v})[k]===undefined)throw Error(where+'　'+k+'='+v+' は使えません。'+({pitch:'pitch は C Bb Eb F A などに、オクターブの -8 8 15 を付けられます（例 pitch=Bb8）',clef:'clef は g f c t gf です',abbr:'abbr は空白のない16字までです'})[k]);part[k]=v}
   }else if(word==='drop'){
     const [kind,what]=rest,at=+what,key={part:'parts',tempo:'tempos',key:'keys',meter:'meters',section:'sections'}[kind];
     if(kind==='motif')motifs.delete(what);
     else if(['play','lead','flow','phrase','bus'].includes(kind)){if(kind==='phrase'){if(what)delete piece.phrases?.[what];else delete piece.phrases}else if(kind==='bus'){if(what)delete piece.buses?.[what];else delete piece.buses}else{const f={play:'play',lead:'leads',flow:'flows'}[kind];if(what===undefined)delete piece[f];else piece[f]=(piece[f]??[]).filter(d=>kind==='flow'?Math.abs(placeOf(piece,d.at)-at)>.02:d.from!==at);if(!piece[f]?.length)delete piece[f]}}
     else if(!key)throw Error(where+'　drop part・tempo・key・meter・section・motif・play・lead・flow・phrase・bus のどれかです');
     else{const before=piece[key].length;piece[key]=piece[key].filter(x=>kind==='part'?x.id!==what:kind==='section'?x.from!==at:x.bar!==at);if(piece[key].length===before)throw Error(where+'　'+line+' に当たるものがありません');if(kind==='part')delete piece.mix[what]}
   }else{
     const id=word==='mix'?rest.shift():null;
     if(word==='mix'&&!piece.parts.some(p=>p.id===id)&&!new RegExp('^\\s*part\\s+'+String(id).replace(/\W/g,'')+'\\b','m').test(text))throw Error(where+'　パート '+id+' がありません');
     const target=word==='mix'?(piece.mix[id]??={}):piece.master,range=word==='mix'?mixRange:masterRange;
     for(const pair of rest){const [k,v]=pair.split('=');if(!Object.hasOwn(range,k))throw Error(where+'　'+k+' は使えません。使えるもの　'+Object.keys(range).join(' '));if(v==='')delete target[k];else if(v==null||!(+v>=range[k][0]&&+v<=range[k][1]))throw Error(where+'　'+k+' は '+range[k].join('〜')+' です');else target[k]=+v}
   }
 }
 for(const list of ['meters','keys','tempos'])piece[list].sort((a,b)=>a.bar-b.bar);piece.sections.sort((a,b)=>a.from-b.from);
 if(piece.meters[0]?.bar!==1)piece.meters.unshift({bar:1,meter:'4/4',ticks:4*Q});
 piece.motifs=Object.fromEntries(motifs);
 const starts=barStarts(piece.meters,2100);
 // Bars keep their music when the meter around them changes.
 const rebased=JSON.stringify(piece.meters)!==oldMeters&&oldStarts;
 if(rebased){const old={starts:oldStarts};for(const p of piece.parts){const move=x=>{const b=barOf(old,x.at);x.at=starts[b]+x.at-oldStarts[b]};p.notes.forEach(move);p.dynamics.forEach(move)}const to=at=>{const b=barOf(old,at);return starts[b]+at-oldStarts[b]};for(const f of piece.flows??[]){f.at=to(f.at);if(f.end)f.end=to(f.end)}for(const k of Object.keys(piece.phrases??{}))piece.phrases[k]=piece.phrases[k].map(to)}
 blocks.sort((a,b)=>a.bar-b.bar);
 const state=new Map(),fresh=new Map();
 for(const {part:id,layer,bar:first,text,line} of blocks){
   const part=piece.parts.find(p=>p.id===id);if(!part)throw Error(line+'行目　パート '+id+' がありません。先に part '+id+' と書いてください');
   const def=instruments[part.inst],lane=id+'/'+layer;
   const s=state.get(lane)??{value:Q,art:'sus',next:1};state.set(lane,s);
   const out=fresh.get(id)??{notes:[],dynamics:[],bars:new Set()};fresh.set(id,out);
   if(first<s.next)throw Error('@'+lane+' '+first+'　同じ小節を二重に書いています。別の声部なら @'+id+'/2');
   let shift=0,steps=0,previous=[];
   const cells=expand(text,motifs,'@'+id+' '+first).split('|');
   if(!cells.at(-1).trim())cells.pop();
   for(const [k,cell] of cells.entries()){
     const bar=first+k,size=meterAt(piece,bar).ticks,base=starts[bar],where='@'+id+' 第'+bar+'小節';
     let tokens=cell.match(/\{[^}]*\}|\[[^\]]*\]\S*|⟨[-\d]*⟩(?:⟪[-\d]+⟫)?|\S+/g)??[];
     if(tokens.length===1&&tokens[0]==='%'){if(!k){wrong.push(where+'　% の前の小節がありません');continue}tokens=previous}else previous=tokens;
     let at=0;out.bars.add(bar);
     try{
     for(const token of tokens){
       if(token[0]==='⟨'){[shift,steps]=[...token.matchAll(/-?\d+/g)].map(Number);shift??=0;steps??=0;continue}
       if(token[0]==='{'){
         for(const word of token.slice(1,-1).trim().split(/\s+/)){
           // {f@1.25} stands 1.25 beats into the bar, whatever notes are there.
           const placed=/^(.+)@(\d+(?:\.\d+)?)$/.exec(word),mark=placed?placed[1]:word,t=base+(placed?tick(placed[2]*Q):at);
           if(placed&&t>=base+size)throw Error(where+'　{'+word+'} は小節の外です。@ の後ろは小節の頭からの拍数で、0 以上 '+size/Q+' 未満です');
           if(mark==='<'||mark==='>')out.dynamics.push({at:t,ramp:true});
           else if(Object.hasOwn(levels,mark))out.dynamics.push({at:t,level:levels[mark]});
           else if(/^\d{1,3}$/.test(mark)&&+mark<=100)out.dynamics.push({at:t,level:+mark/100});
           else if(placed)throw Error(where+'　{'+word+'} は使えません。@ で場所を付けられるのは強弱と < > だけです');
           else if(articulations[word])s.art=word;
           else throw Error(where+'　{'+word+'} は使えません。強弱 '+Object.keys(levels).join(' ')+' か 0〜100、奏法 '+Object.keys(articulations).join(' '));
         }
         continue;
       }
       const m=/^(\[[^\]]+\]|[a-g](?:##|bb|#|b)?-?\d|r|[a-z]+)(?::([\d.]+(?:‹\d+(?::\d+)?›)?))?([~'!_^<>&]*)$/.exec(token);
       if(!m)throw Error(where+'　読めない語　'+token.replace('‹','(').replace('›',')'));
       if(m[2]){s.value=valueOf(m[2]);if(!s.value)throw Error(where+'　音価を確認してください　'+token.replace('‹','(').replace('›',')')+'　使えるのは :1〜:'+shortest+' と付点4つまで、連符は (3) (5) (7) (9) など')}
       if(m[1]!=='r'){
         const names=m[1][0]==='['?m[1].slice(1,-1).trim().split(/\s+/):[m[1]];
         for(const name of names){
           let midi=pitchOf(name),stroke;
           if(def.strokes){if(!Object.hasOwn(def.strokes,name))throw Error(where+'　打楽器 '+name+' がありません。'+Object.keys(def.strokes).join(' '));stroke=name;midi=60}
           else{
             if(midi==null)throw Error(where+'　音名を確認してください　'+name);
             midi+=shift;if(steps)midi=diatonic(midi,steps,keyAt(piece,bar));
             if(midi<def.range[0]||midi>def.range[1])throw Error(where+'　'+nameOf(midi)+' は'+def.name+'の音域外です（'+def.range.map(x=>nameOf(x)).join('〜')+'）');
           }
           const mark=m[3],same=n=>(n.layer??1)===layer&&n.midi===midi&&n.stroke===stroke,held=out.notes.findLast(n=>n.tie&&same(n)&&n.at+n.dur===base+at);
           if(held){held.dur+=s.value;if(mark.includes('&'))held.slur=true;if(!mark.includes('~'))delete held.tie;continue}
           if(out.notes.some(n=>n.at===base+at&&same(n)))continue;
           out.notes.push({at:base+at,dur:s.value,midi,...(layer>1?{layer}:{}),...(stroke?{stroke}:{}),art:s.art,
             ...(mark.includes('~')?{tie:true}:{}),...(mark.includes("'")?{short:true}:{}),...(/\^/.test(mark)?{accent:2}:/!/.test(mark)?{accent:1}:{}),
             ...(mark.includes('_')?{tenuto:true}:{}),...(mark.includes('&')?{slur:true}:{}),...(mark.includes('<')?{swell:mark.includes('>')?2:1}:mark.includes('>')?{swell:-1}:{})});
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
 piece.written={};
 for(const [id,out] of fresh){
   const part=piece.parts.find(p=>p.id===id),inside=at=>out.bars.has(barOf({starts},at)),level=dynamicsOf(part),old=new Map(part.notes.map(n=>[noteId(id,n),n]));
   piece.written[id]=[...out.bars].sort((a,b)=>a-b);
   const marks=part.dynamics.filter(d=>!inside(d.at));
   // The bar after an edit keeps the loudness it had.
   if(part.dynamics.length)for(const b of out.bars)if(!out.bars.has(b+1)&&part.notes.some(n=>n.at>=starts[b+1])&&!part.dynamics.some(d=>d.at===starts[b+1]&&!d.ramp)){
     const running=part.dynamics.findLast(d=>d.at<starts[b+1]);marks.push({at:starts[b+1],level:Math.round(level(starts[b+1])*100)/100});if(running?.ramp)marks.push({at:starts[b+1],ramp:true});
   }
   part.dynamics=[...marks,...out.dynamics].sort((a,b)=>a.at-b.at||(a.ramp?1:0)-(b.ramp?1:0));
   const kept=[];for(const n of part.notes)if(!inside(n.at)){const cut=[...out.bars].map(b=>starts[b]).filter(s=>s>n.at&&s<n.at+n.dur);if(cut.length)n.dur=Math.min(...cut)-n.at;kept.push(n)}
   // A note written again unchanged keeps how it was played by hand.
   for(const n of out.notes){const was=old.get(noteId(id,n));if(was?.play&&was.dur===n.dur)n.play=was.play;if(n.tie){const next=kept.find(k=>k.at===n.at+n.dur&&k.midi===n.midi&&(k.layer??1)===(n.layer??1));if(next){n.dur+=next.dur;kept.splice(kept.indexOf(next),1)}delete n.tie}}
   part.notes=[...kept,...out.notes];
   const first=part.dynamics[0];if(first?.ramp)throw Error('@'+id+'　最初の < の前に強弱を書いてください');
 }
 for(const sec of piece.sections)piece.bars=Math.max(piece.bars,sec.to);
 return settle(piece);
}
/** Put a piece in its one stored form: sorted, identified, with bar positions. */
export function settle(piece){
 piece.bars=Math.max(1,piece.bars);
 piece.starts=barStarts(piece.meters,piece.bars);piece.end=piece.starts[piece.bars+1];
 if(!piece.tempos.length)piece.tempos.push({bar:1,end:1,from:100,to:100,ramp:false});
 for(const p of piece.parts){
   // Always the same order of fields, so that two copies compare as text.
   const rest={...writingOf(p),notes:p.notes,dynamics:p.dynamics};for(const k of ['pitch','clef','abbr','notes','dynamics'])delete p[k];Object.assign(p,rest);
   const seen=new Set();p.notes=p.notes.filter(n=>{n.id=noteId(p.id,n);if(n.at<0||n.at>=piece.end||seen.has(n.id))return false;seen.add(n.id);n.dur=Math.min(n.dur,piece.end-n.at);return true}).sort(noteOrder);
   p.dynamics=p.dynamics.filter(d=>d.at<piece.end);
 }
 return piece;
}
export const mixRange={gain:[-60,24],grit:[-3,3],para:[0,1.5],sat:[0,1],pan:[-1,1],depth:[0,1],wet:[0,3],width:[0,2],players:[1,12],human:[0,4],attack:[.2,4],tune:[-100,100],pedal:[0,1],cut:[20,2000],low:[-18,18],lowHz:[40,800],mid:[-18,18],midHz:[100,8000],midQ:[.2,8],high:[-18,18],highHz:[1000,14000],comp:[-60,0],lp:[80,20000],chorus:[0,1],crush:[0,1],duck:[0,1],duckTime:[.05,1.5],ratio:[1,20],drive:[0,8],echo:[0,1],echoTime:[.02,2],echoBack:[0,.9]};
export const masterRange={target:[-30,-6],drive:[0,8],hall:[.3,8],wet:[0,3],low:[-12,12],mid:[-12,12],midHz:[100,8000],high:[-12,12],ceiling:[-6,-.1]};
// Seconds at a tick. A ramp changes the tempo linearly in beats, so the time is
// the exact integral and a bar line never drifts from the click.
export function clock(piece){const written=beats(piece);return piece.sound===2?warp(piece,written):written}
/** The written time alone, before anyone plays it. */
export function beats(piece){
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
   const now=pts.at(-1)?.to??.6;
   if(d.ramp){const next=part.dynamics.slice(i+1).find(x=>!x.ramp);pts.push({at:d.at,level:now,to:next?.level??now,end:next?.at??d.at})}
   else pts.push({at:d.at,level:d.level,to:d.level,end:d.at});
 }
 return tick=>{const p=pts.findLast(p=>p.at<=tick);if(!p)return pts[0]?.level??.6;return p.end>p.at?p.level+(p.to-p.level)*Math.min(1,(tick-p.at)/(p.end-p.at)):p.to};
}
// ---- Piece → text. Reads back to the same notes -------------------------------
const table=(values,tuplets,dots)=>{const out=new Map();for(const t of [...values.flatMap(v=>Array.from({length:dots+1},(_,d)=>v+'.'.repeat(d))),...tuplets.flatMap(v=>[3,5,7,9].map(n=>v+'('+n+')'))]){const v=valueOf(t.replace('(','‹').replace(')','›'));if(v&&!out.has(v))out.set(v,t)}return out};
/** Every printed value, a whole note first; the same names as on the correction side. */
export const printedValues=Array.from({length:11},(_,i)=>2**i);
// Down to 64ths as they have always been written, then everything there is.
const coarse=table([1,2,4,8,16,32,64],[2,4,8,16,32],2),values=new Map([...coarse,...table(printedValues,printedValues.slice(1),4)]);for(const v of coarse.keys())if(!Number.isInteger(v))coarse.delete(v);
const byLength=(a,b)=>b-a,sizes=[...values.keys()].sort(byLength),old=[...coarse.keys()].sort(byLength),even=sizes.filter(v=>!values.get(v).includes('('));
/** The fewest of some values that add up to a length, the longest first; null when six do not.
 *  Sums of two and three are kept, so that "not at all" is answered at once. */
function adding(list){
 const sums=[null,new Set(list)],known=new Map(),of=k=>{if(!sums[k]){const s=sums[k]=new Set();for(const a of of(k-1))for(const v of list)s.add(a+v)}return sums[k]};
 const can=(t,k)=>{if(t<=0)return false;if(k<4)return of(k).has(t);const rest=of(3);for(const s of of(k-3))if(rest.has(t-s))return true;return false},find=(t,k)=>{if(k===1)return [t];const v=list.find(v=>can(t-v,k-1));return [v,...find(t-v,k-1)]};
 return (t,most=6)=>{if(!known.has(t)){let made=null;for(let k=1;k<=most&&!made;k++)if(can(t,k))made=find(t,k);if(!made&&most<6)return null;known.set(t,made)}return known.get(t)};
}
const oldSum=adding(old),evenSum=adding(even),kin=[3,5,7,9].map(n=>adding(sizes.filter(v=>!values.get(v).includes('(')||values.get(v).endsWith('('+n+')')))),finest=Q/4096;
/** A length as printed values without tuplets: [[ticks, value, dots] …], or null. */
export const evenValues=ticks=>evenSum(ticks)?.map(v=>[v,+/^\d+/.exec(values.get(v))[0],values.get(v).split('.').length-1])??null;
// What 64ths can write stays as it was written. A finer length without a tuplet in it
// is made of plain values, then come plain ones with one kind of tuplet.
const ofKin=(ticks,most)=>{for(const sum of kin){const l=sum(ticks,most);if(l)return l}return null};
const spelled=ticks=>(ticks%(Q/16)===0?oldSum(ticks):ticks%finest===0?evenSum(ticks):null)??oldSum(ticks)??ofKin(ticks);
/** The same from a place in the bar: between two kinds of tuplet it divides at the plain
 *  point where the one ends and the other begins. */
const spelledAt=(at,ticks)=>{
 const whole=spelled(ticks);if(whole)return whole;
 for(let g=Q;g>=Q/256;g/=2)for(let c=(Math.floor(at/g)+1)*g;c<at+ticks;c+=g){const l=ofKin(c-at,3),r=l&&ofKin(at+ticks-c,3);if(r)return [...l,...r]}
 return null;
};
// A sign cuts a note only where a player could still read the pieces.
const neat=ticks=>{const l=ticks%finest===0?evenSum(ticks,4):ofKin(ticks,4);return !!l&&l.length<5};
function split(ticks){return spelled(ticks)??(()=>{throw Error('譜面テキストで書けない長さがあります（'+beatsText(ticks)+' 拍）')})()}
const beatsText=ticks=>String(+(ticks/Q).toFixed(8));
const levelName=v=>Object.entries(levels).find(([,x])=>Math.abs(x-v)<.004)?.[0]??String(Math.round(v*100));
export function layersOf(part){
 // Overlapping notes need separate lines. Notes keep the layer they have when it is free.
 const rows=[];
 for(const n of [...part.notes].sort(noteOrder)){
   let k=(n.layer??1)-1;const fits=r=>!r?.length||r.at(-1).at+r.at(-1).dur<=n.at||r.at(-1).at===n.at&&r.at(-1).dur===n.dur&&same(r.at(-1),n);
   if(!fits(rows[k]))k=[0,1,2,3].find(k=>fits(rows[k]))??-1;if(k<0)throw Error(part.id+'　同時に4声部を超えています');
   while(rows.length<=k)rows.push([]);rows[k].push(n);
 }
 return rows;
}
/** For the screen: a length without a written value takes the nearest one, so that
 *  one odd note never keeps a whole score from opening. */
const shown=(at,ticks)=>{const l=spelledAt(at,ticks);if(l)return l.map(v=>[v,v]);return [[ticks,sizes.reduce((a,b)=>Math.abs(b-ticks)<Math.abs(a-ticks)?b:a)]]};
/** What one line of a part looks like in a bar: notes and rests as written values. */
export function segments(piece,notes,bar){
 const a=piece.starts[bar],z=piece.starts[bar+1],here=notes.filter(n=>n.at<z&&n.at+n.dur>a),out=[];
 if(!here.length)return out;
 const cuts=[...new Set([a,z,...here.flatMap(n=>[Math.max(a,n.at),Math.min(z,n.at+n.dur)])])].sort((x,y)=>x-y);
 for(const [i,s] of cuts.slice(0,-1).entries()){
   const sound=here.filter(n=>n.at<=s&&n.at+n.dur>s);let t=s;
   for(const [v,w] of shown(s-a,cuts[i+1]-s)){const text=values.get(w),m=/^(\d+)(\.*)(?:\((\d+)\))?/.exec(text);out.push({at:t,ticks:v,value:+m[1],dots:m[2].length,tuplet:+(m[3]??0),notes:sound,first:sound[0]?.at===t,tied:!!sound[0]&&t+v<sound[0].at+sound[0].dur});t+=v}
 }
 return out;
}
const marksText=n=>(n.short?"'":'')+(n.accent===2?'^':n.accent?'!':'')+(n.tenuto?'_':'')+(n.slur?'&':'')+(n.swell===2?'<>':n.swell===1?'<':n.swell===-1?'>':'');
const same=(a,b)=>a.art===b.art&&marksText(a)===marksText(b);
const writingText=p=>Object.entries(writingOf(p)).map(([k,v])=>' '+k+'='+v).join('');
export function headText(piece){
 const out=['title '+piece.title,...(piece.by?['by '+piece.by]:[]),'key '+piece.key.name,...piece.keys.map(k=>'key '+k.bar+' '+k.name),...piece.meters.map(m=>'meter '+m.bar+' '+m.meter),
   ...piece.tempos.map(t=>'tempo '+t.bar+(t.ramp?'-'+t.end:'')+' '+t.from+(t.to!==t.from?'>'+t.to:'')+(t.text?' '+t.text:'')),'bars '+piece.bars,
   ...piece.sections.map(s=>'section '+s.from+'-'+s.to+' '+s.name+(s.note?' '+s.note:'')),...Object.entries(piece.motifs).map(([k,v])=>'motif '+k+' = '+v),
   ...piece.parts.map(p=>'part '+p.id+(p.inst!==p.id?' inst='+p.inst:'')+(p.name!==instruments[p.inst].name?' name='+p.name:'')+writingText(p)),
   ...Object.entries(piece.mix).filter(([,m])=>Object.keys(m).length).map(([k,m])=>'mix '+k+' '+Object.entries(m).map(x=>x.join('=')).join(' '))];
 if(piece.sound===2)out.splice(1,0,'sound 2');
 const values=o=>Object.entries(o).map(x=>x.join('=')).join(' ');
 for(const {from,to,parts,...o} of piece.play??[])out.push('play '+from+(to>from?'-'+to:'')+(parts?' '+parts.join():'')+' '+values(o));
 for(const l of piece.leads??[])out.push('lead '+l.from+(l.to>l.from?'-'+l.to:'')+' '+l.part);
 for(const [k,v] of Object.entries(piece.phrases??{}))out.push('phrase '+k+' '+v.map(at=>placeOf(piece,at)).join(' '));
 for(const f of piece.flows??[])out.push('flow '+placeOf(piece,f.at)+(f.hold?' hold='+f.hold:'-'+placeOf(piece,f.end)+' '+f.from+(f.to!==f.from?'>'+f.to:'')));
 for(const [k,{parts,...o}] of Object.entries(piece.buses??{}))out.push('bus '+k+' '+parts.join()+(Object.keys(o).length?' '+values(o):''));
 if(Object.keys(piece.master).length)out.push('master '+Object.entries(piece.master).map(x=>x.join('=')).join(' '));
 return out.join('\n');
}
const unwritten=(part,bar,at,ticks,note)=>part.name+'（'+part.id+'）第'+bar+'小節　'+(+(at/Q+1).toFixed(3))+'拍目から始まる'+(note?'音':'すき間')+'の長さ（'+beatsText(ticks)+' 拍）は、音符で書けません。音の始まりか長さを、'+shortest+'分音符までの音価か 3・5・7・9連符にそろえてください';
/** Where signs cut the line of notes, and which signs cannot. */
function signCuts(edges,signs){
 const all=[...new Set([...edges,...signs.map(d=>d.at)])].sort((x,y)=>x-y),fits=list=>list.every((t,i)=>!i||neat(t-list[i-1]));
 if(all.length===edges.length||fits(all))return {cuts:all,loose:[]};
 const cuts=[...edges];for(const d of signs){if(cuts.includes(d.at))continue;const i=cuts.findIndex(t=>t>d.at);if(neat(d.at-cuts[i-1])&&neat(cuts[i]-d.at))cuts.splice(i,0,d.at)}
 return {cuts,loose:signs.filter(d=>!cuts.includes(d.at))};
}
export function format(piece,{parts,from=1,to=piece.bars,head=true}={}){
 const out=head?[headText(piece)]:[];
 for(const part of piece.parts){
   if(parts&&!parts.includes(part.id))continue;
   for(const [row,notes] of layersOf(part).entries()){
     if(!notes.some(n=>n.at<piece.starts[to+1]&&n.at+n.dur>piece.starts[from])&&(row||!part.dynamics.some(d=>d.at>=piece.starts[from]&&d.at<piece.starts[to+1])))continue;
     const cells=[];let art='sus';
     for(let b=from;b<=to;b++){
       const a=piece.starts[b],z=piece.starts[b+1],here=notes.filter(n=>n.at<z&&n.at+n.dur>a),dyn=row?[]:part.dynamics.filter(d=>d.at>=a&&d.at<z);
       if(b===from&&!row&&from>1&&!dyn.some(d=>d.at===a&&!d.ramp)&&part.dynamics.length){const run=part.dynamics.findLast(d=>d.at<a);if(run){dyn.unshift({at:a,level:dynamicsOf(part)(a)});if(run.ramp&&!dyn.some(d=>d.at===a&&d.ramp))dyn.splice(1,0,{at:a,ramp:true})}}
       const edges=[...new Set([a,z,...here.flatMap(n=>[Math.max(a,n.at),Math.min(z,n.at+n.dur)])])].sort((x,y)=>x-y),{cuts,loose}=signCuts(edges,dyn),full=[];
       // A sign no printed value reaches names its place instead of cutting the notes.
       if(loose.length)full.push(['{'+loose.map(d=>(d.ramp?'<':levelName(d.level))+'@'+beatsText(d.at-a)).join(' ')+'}','','']);
       for(const [i,s] of cuts.slice(0,-1).entries()){
         const marks=dyn.filter(d=>d.at===s&&!loose.includes(d)).map(d=>d.ramp?'<':levelName(d.level)),sound=here.filter(n=>n.at<=s&&n.at+n.dur>s),e=cuts[i+1];
         if(sound[0]&&sound[0].art!==art)marks.unshift(art=sound[0].art);
         if(marks.length)full.push(['{'+marks.join(' ')+'}','','']);
         const pieces=spelledAt(s-a,e-s);let t=s;if(!pieces)throw Error(unwritten(part,b,s-a,e-s,sound.length));
         for(const v of pieces){
           const first=sound.length&&sound[0].at===t,tie=sound.length&&t+v<sound[0].at+sound[0].dur,names=sound.map(n=>n.stroke??nameIn(keyAt(piece,b).fifths,n.midi));
           full.push([!names.length?'r':names.length>1?'['+names.join(' ')+']':names[0],values.get(v),(first?marksText(sound[0]):'')+(tie?'~':'')]);t+=v;
         }
       }
       cells.push(full.length===1&&full[0][0]==='r'?'r:'+values.get(split(z-a)[0]):compact(full));
     }
     for(let i=cells.length-1;i>0;i--)if(cells[i]===cells[i-1]&&cells[i].length>4&&!cells[i].includes('{'))cells[i]='%';
     out.push('@'+part.id+(row?'/'+(row+1):'')+' '+from+' '+cells.join(' | '));
   }
 }
 return out.join('\n');
}
function compact(full){
 const write=list=>{let v='';return list.map(([n,val,m])=>{if(n[0]==='{')return n;const t=n+(val!==v?':'+val:'')+m;v=val;return t}).join(' ')};
 if(full.length>=4&&!full.some(t=>t[0][0]==='{'))for(let p=1;p<=full.length/2;p++)if(full.length%p===0&&full.every((t,i)=>i<p||t.join()===full[i-p].join())&&(p>1||full.length>3))return '('+write(full.slice(0,p))+')*'+full.length/p;
 return write(full);
}
