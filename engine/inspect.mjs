// The audit. Reads a piece as it will be played, and the sound when there is
// one, and names what a listener may trip over: where, how much, and — when a
// remedy is mechanical — the edit that would try it. Taste is not judged.
import {artsOf,instruments} from './library.mjs';
import {hash,interpret,phrasesOf,valueAt} from './express.mjs';
import {Q,barOf,clock,dynamicsOf,nameOf,placeOf} from './notation.mjs';
import {check,midi} from './piece.mjs';
import {chosenFor,fretted} from './play.mjs';
export const looks={timing:'発音のずれと主役の先行',dynamics:'強弱の平坦・張り付き・段差・山の位置',articulation:'奏法とつながり',takes:'使われた録音',harmony:'低域の密集・並行・交差・解決しない音',phrase:'フレーズ・息・山場',balance:'帯域の重なりと埋もれ（音が要る）',space:'左右と奥行き・モノラルで消える音（音が要る）',integrity:'音域・音割れ・運指・MIDI'};
const spans=a=>{const s=[...new Set(a)].sort((x,y)=>x-y),out=[];for(const b of s){const l=out.at(-1);if(l&&l[1]===b-1)l[1]=b;else out.push([b,b])}return out.map(([x,y])=>x===y?''+x:x+'-'+y).join(',')},round=(x,d=1)=>Math.round(x*10**d)/10**d,sd=a=>{const m=a.reduce((x,y)=>x+y,0)/a.length;return Math.sqrt(a.reduce((x,y)=>x+(y-m)**2,0)/a.length)};
const wind=d=>['木管','金管'].includes(d.family),sung=d=>['弦','木管','金管'].includes(d.family);
/** sound: {out:{meta},stems} of the same version, when it has been made. */
export function inspect(piece,{look,parts,from=1,to=piece.bars,sound,index}={}){
 const names=look?.length?look:Object.keys(looks),read=interpret(piece,clock),found=[],a=piece.starts[from],z=piece.starts[to+1],bar=n=>barOf(piece,n.at),mine=piece.parts.filter(p=>!parts||parts.includes(p.id)),within=n=>n.at>=a&&n.at<z,whole=from+(to>from?'-'+to:'');
 for(const n of names)if(!looks[n])throw Error('look は '+Object.keys(looks).join(' ')+' から選んでください');
 const add=(look,weight,kind,part,bars,what,fix,note)=>found.push({look,weight,kind,...(part?{part}:{}),bars:typeof bars==='string'?bars:spans(bars),what,...(fix?{fix}:{}),...(note?{note}:{})});
 const doing={
  timing(){
    if(piece.sound!==2)return add('timing',5,'前の演奏のまま',null,whole,'音ごとの独立したずれだけで、合奏として動きません',{text:'sound 2'},'音も変わります。前の版に戻せます');
    const by=new Map(),human=new Set(piece.parts.filter(p=>!['シンセ'].includes(instruments[p.inst].family)&&!(instruments[p.inst].hit&&!instruments[p.inst].mics&&instruments[p.inst].family!=='打楽器')).map(p=>p.id));
    for(const [id,l] of read.notes)if(human.has(id))for(const x of l)if(within(x.n)){const g=by.get(x.n.at)??by.set(x.n.at,new Map()).get(x.n.at);if(!g.has(id))g.set(id,(x.at-x.written[0])*1000)}
    const pairs=[],lead=[];for(const [at,g] of by){const v=[...g.values()];for(let i=0;i<v.length;i++)for(let j=i+1;j<v.length;j++)pairs.push(v[i]-v[j]);const chief=read.leaders.find(l=>barOf(piece,at)<=l.to)?.part;if(g.has(chief)&&v.length>2)lead.push(g.get(chief)-(v.reduce((x,y)=>x+y,0)-g.get(chief))/(v.length-1))}
    if(pairs.length>20){const s=Math.sqrt(pairs.reduce((x,y)=>x+y*y,0)/pairs.length);if(s<4&&human.size>2)add('timing',3,'そろいすぎ',null,whole,'奏者間のずれ '+round(s)+' ミリ秒',{text:'play '+whole+' spread=14'});if(s>38)add('timing',4,'ばらばら',null,whole,'奏者間のずれ '+round(s)+' ミリ秒',{text:'play '+whole+' spread=18'})}
    if(lead.length>8){const m=lead.reduce((x,y)=>x+y,0)/lead.length;if(m>6)add('timing',3,'主役が遅れる',null,whole,'周りより平均 '+round(m)+' ミリ秒遅い',{text:'play '+whole+' lead=8'},'ジャズなどでわざと遅らせるなら、そのままで')}
  },
  dynamics(){
    for(const p of mine){const l=(read.notes.get(p.id)??[]).filter(x=>within(x.n)),def=instruments[p.inst];if(l.length<8)continue;const level=dynamicsOf(p),w=l.map(x=>level(x.n.at)),bars=[...new Set(l.map(x=>bar(x.n)))];
      if(bars.length>=8&&Math.max(...w)-Math.min(...w)<.06&&!def.strokes&&valueAt(piece,'phrase',p.id,l[0].n.at)<1.6)add('dynamics',2+Math.min(2,bars.length/16),'平坦',p.id,bars,bars.length+'小節のあいだ、書かれた強弱がほぼ一定',{text:'play '+whole+' '+p.id+' phrase=2'},'大きな流れは dynamics で描く方が効きます');
      const high=l.filter(x=>x.curve[0]>.97);if(high.length>l.length*.4&&l.length>12)add('dynamics',3,'天井に張り付き',p.id,high.map(x=>bar(x.n)),'音の '+Math.round(100*high.length/l.length)+'% が最大の強さ',{op:'louder',args:{by:-10},select:{parts:[p.id],from,to}});
      for(const [i,d] of p.dynamics.entries()){const o=p.dynamics[i-1];if(!o||d.ramp||o.ramp||d.at<a||d.at>=z)continue;const ph=phrasesOf(piece,p).find(q=>d.at>q.from+Q&&d.at<q.end-Q);if(ph&&Math.abs(d.level-o.level)>.33)add('dynamics',1.5,'フレーズの途中の段差',p.id,[barOf(piece,d.at)],Math.round(o.level*100)+' から '+Math.round(d.level*100)+' へ急に変わる',null,'subito のつもりなら、そのままで')}
      for(const ph of phrasesOf(piece,p)){if(ph.from<a||ph.end>z||ph.notes<6||def.strokes)continue;let best=0,at=0;for(let k=0;k<=16;k++){const v=level(ph.from+(ph.end-ph.from)*k/16-(k===16?1:0));if(v>best+.01){best=v;at=k/16}}const span=best-Math.min(level(ph.from),level(ph.end-1));if(span>.12&&Math.abs(at-ph.turn)>.45)add('dynamics',1.6,'山の位置のずれ',p.id,[barOf(piece,ph.from)+0],'旋律の頂点は '+round(placeOf(piece,ph.from+(ph.end-ph.from)*ph.turn),2)+'、強弱の山は '+round(placeOf(piece,Math.min(ph.end-1,ph.from+(ph.end-ph.from)*at)),2))}
    }
  },
  articulation(){
    for(const p of mine){const def=instruments[p.inst],own=p.notes.filter(within),arts=artsOf(def);if(!sung(def))continue;
      let run=[];const close=()=>{if(run.length>=6&&arts.includes('leg'))add('articulation',2.4,'切れた旋律',p.id,run.map(bar),run.length+'音が、ひと弓・ひと息でつながらない',{op:'art',args:{art:'leg'},select:{parts:[p.id],from:bar(run[0]),to:bar(run.at(-1))}});run=[]};
      for(const [i,n] of own.entries()){const o=own[i-1],step=o&&n.at-(o.at+o.dur)<10&&n.at>o.at&&Math.abs(n.midi-o.midi)<=5&&n.midi!==o.midi&&n.dur>=Q/2;if(n.art==='sus'&&!n.slur&&!n.accent&&(step||!run.length))run.push(n);else{close();if(n.art==='sus'&&!n.slur)run=[n]}}close();
      const fast=own.filter((n,i)=>{const o=own[i-1];return o&&o.midi===n.midi&&n.art==='sus'&&!n.short&&read.sec(n.at)-read.sec(o.at)<.22});const short=arts.includes('spic')?'spic':arts.includes('stac')?'stac':null;if(fast.length>6)add('articulation',2.2,'重い連打',p.id,fast.map(bar),fast.length+'音を、伸ばす録音で連打している',short&&{op:'art',args:{art:short},select:{parts:[p.id],from:Math.min(...fast.map(bar)),to:Math.max(...fast.map(bar))}});
      const none=own.filter(n=>!arts.includes(n.art)&&n.art!=='leg');if(none.length)add('articulation',2,'ない奏法',p.id,none.map(bar),[...new Set(none.map(n=>n.art))].join('・')+' の録音はなく、ふつうの音で鳴る',{op:'art',args:{art:'sus'},select:{parts:[p.id],from,to,art:none[0].art}});
    }
  },
  // What the player reached for. These are places to read the score at, not faults:
  // whether a run of dots is tongued or merely let go is a musical decision.
  takes(){
    if(!index||piece.sound!==2)return look?.includes('takes')&&add('takes',0,'録音が分からない',null,whole,'録音素材の準備ができた sound 2 の曲で見られます');
    for(const p of mine){if(!sung(instruments[p.inst]))continue;const l=chosenFor(piece,p,index).filter(x=>within(x.n));if(l.length<4)continue;
      const step=l.filter((x,i)=>{const o=l[i-1];return o&&o.file===x.file&&x.sets>1&&x.n.at>o.n.at&&x.n.at-o.n.at-o.n.dur<10&&Math.abs(x.tone-o.tone)>.5&&Math.abs(x.loud-o.loud)<.12});if(step.length)add('takes',1.7,'続く線で音色が変わる',p.id,step.map(x=>bar(x.n)),step.length+'か所、強さはほぼ同じまま別の組の録音へ移る',{text:'play '+whole+' '+p.id+' even=2'},'場面の変わり目なら、そのままで');
      const dots=l.filter(x=>x.dot),bars=[...Map.groupBy(dots,x=>bar(x.n))].filter(([,g])=>new Set(g.map(x=>x.dot)).size>1).map(([b])=>b);if(bars.length)add('takes',1.2,'点の音の弾き方が2通り',p.id,bars,'短く弾いた録音 '+dots.filter(x=>x.dot==='stroke').length+'音、伸ばす音を短く '+dots.filter(x=>x.dot==='held').length+'音',null,'歯切れよくなら dots=2、歌う線の軽い切りなら dots=1 を play で');
      const held=l.filter(x=>!x.dot&&x.sets>1),v=held.map(x=>x.loud).sort((a,b)=>a-b),t=held.map(x=>x.tone).sort((a,b)=>a-b),q=(a,k)=>a[Math.floor((a.length-1)*k)];if(held.length>12&&q(v,.9)-q(v,.1)>.25&&q(t,.9)-q(t,.1)<.1)add('takes',1.6,'音色が強弱についてこない',p.id,whole,'強弱は '+Math.round(q(v,.1)*100)+'〜'+Math.round(q(v,.9)*100)+' と動くが、録音はほぼ同じ組',null,'山を明るくするなら、その小節だけ bright=15 を play で');
      const far=l.filter(x=>x.far>5);if(far.length>l.length*.3)add('takes',1.1,'遠い録音',p.id,far.map(x=>bar(x.n)),far.length+'音は、5半音より離れた録音から作る',null,'音域か楽器を替えると自然になることがある')}
  },
  harmony(){
    const tones=piece.parts.filter(p=>!instruments[p.inst].strokes).flatMap(p=>p.notes.filter(n=>within(n)&&n.dur>=Q/2).map(n=>({p,n}))),low=new Map();
    const by=Map.groupBy(tones,x=>x.n.at);let past=null,runs=[];
    for(const at of [...by.keys()].sort((x,y)=>x-y)){
      const on=tones.filter(x=>x.n.at<=at&&x.n.at+x.n.dur>at).sort((x,y)=>x.n.midi-y.n.midi),deep=[...new Set(on.filter(x=>x.n.midi<48).map(x=>x.n.midi))];for(let i=1;i<deep.length;i++)if(deep[i]-deep[i-1]<5)low.set(barOf(piece,at),nameOf(deep[i-1])+'・'+nameOf(deep[i]));
      if(on.length<3)continue;const b=on[0].n.midi,t=on.at(-1).n.midi,gap=(t-b)%12;if(past&&past.gap===gap&&(gap===0||gap===7)&&t!==past.t&&b!==past.b&&Math.sign(t-past.t)===Math.sign(b-past.b)&&on[0].p.id!==on.at(-1).p.id)runs.push(barOf(piece,at));past={b,t,gap};
    }
    if(low.size)add('harmony',2+Math.min(1.5,low.size/8),'低い所の密集',null,[...low.keys()],'c3 より下で4半音以内　'+[...low.values()].slice(0,2).join('、'),null,'上の音を1オクターブ上げるか抜く');
    if(runs.length>1)add('harmony',1.4,'外声の並行',null,runs,'低音と最上声が同じ向きに 5度・8度で動く　'+runs.length+'か所',null,'厚みのための重ねなら、そのままで');
    const order=['vln1','vln2','vla','vc','cb'],s=order.map(k=>piece.parts.find(p=>p.inst===k)).filter(Boolean);for(let i=1;i<s.length;i++){const bad=s[i].notes.filter(n=>within(n)&&n.dur>=Q&&s[i-1].notes.some(m=>m.at===n.at&&m.midi<n.midi));if(bad.length>2)add('harmony',1.2,'声部の交差',s[i].id,bad.map(bar),s[i-1].id+' より高い音が '+bad.length+'か所')}
    for(const p of mine){if(!read.leaders.some(l=>l.part===p.id))continue;const l=read.notes.get(p.id)??[],hang=l.filter((x,i)=>{if(!within(x.n)||!x.lead||x.written[1]-x.written[0]<.6)return false;const c=((x.n.midi-read.harmony.at(x.n.at).root)%12+12)%12,n=l[i+1];return [1,6,8].includes(c)&&(!n||Math.abs(n.n.midi-x.n.midi)>2||n.n.at-x.n.at-x.n.dur>Q)});if(hang.length)add('harmony',1.3,'解決しない音',p.id,hang.map(x=>bar(x.n)),hang.slice(0,3).map(x=>nameOf(x.n.midi)).join('・')+' が、次の音へ進まずに終わる')}
  },
  phrase(){
    for(const r of check(piece,{from,to}))if(r.kind==='息継ぎ'&&mine.some(p=>p.id===r.part))add('phrase',2.5,'息が続かない',r.part,r.bars,r.hint,{breath:r.part,bars:r.bars});
    for(const p of mine){if(!sung(instruments[p.inst])||p.notes.filter(within).length<16)continue;const long=phrasesOf(piece,p).filter(q=>q.from>=a&&q.from<z&&(q.end-q.from)/(4*Q)>=8.5);if(long.length)add('phrase',1.4,'区切りのない長い線',p.id,long.map(q=>barOf(piece,q.from)),'8小節を超えて、区切りが見つからない',null,'phrase '+p.id+' 小節… で始まる所を書くと、山と間が付きます')}
    if(from===1&&to===piece.bars&&piece.bars>=16){const load=Array.from({length:piece.bars},(_,i)=>piece.parts.reduce((s,p)=>{const l=dynamicsOf(p),at=piece.starts[i+1];return s+(p.notes.some(n=>n.at<piece.starts[i+2]&&n.at+n.dur>at)?10**(l(at)*1.6):0)},0)),top=load.indexOf(Math.max(...load))+1;if(top<piece.bars*.4)add('phrase',1.5,'早すぎる山場',null,[top],'いちばん厚く強いのが第'+top+'小節。後半に山がない')}
  },
  balance(){
    if(!sound)return add('balance',0,'音がまだない',null,whole,'render か listen の後に見られます');const keys=['sub','low','lowMid','mid','high','air'],db=x=>10*Math.log10(x+1e-12),e=sound.stems.map(s=>s.bands);if(!e[0]?.low?.length)return;
    for(const p of mine){const i=piece.parts.indexOf(p),hidden=[],who=new Map();for(let b=from;b<=to;b++){if(!p.notes.some(n=>n.at<piece.starts[b+1]&&n.at+n.dur>piece.starts[b]))continue;const own=keys.reduce((x,k)=>e[i][k][b-1]>e[i][x][b-1]?k:x),rest=piece.parts.map((q,j)=>[q.id,j===i?0:e[j][own][b-1]]).sort((x,y)=>y[1]-x[1]),over=db(rest.reduce((s,r)=>s+r[1],0))-db(e[i][own][b-1]);if(over>14){hidden.push(b);who.set(rest[0][0],(who.get(rest[0][0])??0)+1)}}
      if(hidden.length>1){const lead=read.leaders.some(l=>l.part===p.id&&hidden.some(b=>b>=l.from&&b<=l.to)),top=[...who].sort((x,y)=>y[1]-x[1])[0][0];add('balance',lead?4.5:1.5+Math.min(1,hidden.length/16),lead?'主役が埋もれる':'埋もれる',p.id,hidden,'いちばん強い帯域でも 14dB 以上負ける。主に '+top+' に隠れる',{mix:p.id,gain:lead?3:2})}}
    // A tune is followed by its beginnings: the first 50 ms of each of its notes
    // against everyone else at that moment.
    if(sound.moment)for(const p of mine){const i=piece.parts.indexOf(p),l=(read.notes.get(p.id)??[]).filter(x=>x.lead&&within(x.n)),step=Math.max(1,Math.ceil(l.length/40)),lost=[];let seen=0;for(let k=0;k<l.length;k+=step){const w=sound.moment(l[k].at);if(!w)break;seen++;const rest=w.reduce((s,v,j)=>s+(j===i?0:v),0);if(db(rest)-db(w[i])>13)lost.push(bar(l[k].n))}
      if(seen>5&&lost.length>seen*.4)add('balance',3.4,'出だしの埋もれ',p.id,lost,'主役の音の '+Math.round(100*lost.length/seen)+'% で、出だし50ミリ秒が周りに 13dB 以上負ける',{op:'marks',args:{add:['accent']},select:{parts:[p.id],from:Math.min(...lost),to:Math.max(...lost)}},'アクセントで足りなければ、周りの同じ拍の打点を薄くする')}
    const all=sound.out?.meta?.bands??null;if(all){const m=[];for(let b=from;b<=to;b++){const t=keys.reduce((s,k)=>s+all[k][b-1],0);if(t>0&&all.lowMid[b-1]/t>.55)m.push(b)}if(m.length>2)add('balance',1.8,'こもり',null,m,'250〜800Hz が半分を超える',null,'中低域の和音を開く・抜く、mix の mid を下げる')}
  },
  space(){
    if(!sound)return add('space',0,'音がまだない',null,whole,'render か listen の後に見られます');
    for(const p of mine){const s=sound.stems[piece.parts.indexOf(p)];if(s?.phase<-.15)add('space',2.5,'モノラルで消える',p.id,whole,'左右の相関 '+round(s.phase,2),{mix:p.id,width:.5})}
    const seats=piece.parts.map(p=>[p.id,piece.mix[p.id]?.pan??instruments[p.inst].seat[0]]),mid=seats.filter(s=>Math.abs(s[1])<.12);if(seats.length>=6&&mid.length>seats.length*.7)add('space',1.6,'中央に集中',null,whole,seats.length+'パート中 '+mid.length+' が中央');
  },
  integrity(){
    if(sound?.out?.meta&&sound.out.meta.peak>-.3)add('integrity',4,'割れるおそれ',null,whole,'真のピーク '+round(sound.out.meta.peak)+' dB',{master:'ceiling',value:-1.2});
    for(const p of mine){const f=fretted(piece,p,read.sec);if(f)for(const [why,g] of Map.groupBy(f.wrong.filter(w=>w.at>=a&&w.at<z),w=>w.why))add('integrity',3,'弾けない',p.id,g.map(w=>barOf(piece,w.at)),why)}
    for(const r of check(piece,{from,to}))if(['速すぎる','無音'].includes(r.kind))add('integrity',2,r.kind,r.part,r.bars,r.hint);
    const w=midiErrors(piece);if(w.length)add('integrity',4,'MIDI',null,whole,w.join('、'));
  }
 };
 for(const n of names)doing[n]();
 // The name of a finding holds where and what it is, so an edit cannot hit another.
 return found.sort((x,y)=>y.weight-x.weight).map(({weight,...f})=>({id:f.look[0]+hash([f.kind,f.part,f.bars].join('|')).toString(36).slice(-4),...f}));
}
/** Read our own MIDI file back: every note ends, none is lost. */
export function midiErrors(piece){
 const b=midi(piece);let p=14,on=0,off=0,hanging=0;const wrong=[];
 while(p+8<=b.length){const end=p+8+b.readUInt32BE(p+4);p+=8;const held=new Map();let run=0;const vlq=()=>{let v=0,c;do{c=b[p++];v=v<<7|c&127}while(c&128);return v};
   while(p<end){vlq();let s=b[p];if(s&128)p++;else s=run;if(s<240)run=s;if(s===255){p++;const n=vlq();p+=n;continue}const k=s>>4,x=b[p++],y=k===12||k===13?0:b[p++],key=(s&15)+'/'+x;if(k===9&&y){on++;held.set(key,(held.get(key)??0)+1)}else if(k===8||k===9){off++;held.set(key,(held.get(key)??0)-1)}}
   hanging+=[...held.values()].filter(v=>v>0).length;p=end}
 const want=piece.parts.reduce((s,q)=>s+q.notes.length,0);if(on!==want)wrong.push('音の数が違います '+on+'/'+want);if(hanging)wrong.push('鳴りっぱなし '+hanging);return wrong;
}
