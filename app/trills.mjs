// Inclusive notation edges, stored per voice. An old isolated ornament
// without edges retains its original private MusicXML representation.
const phase=(i,size)=>size===1?'single':i===0?'start':i+1===size?'stop':'continue';
const conflict=()=>{throw Error('トリル延長線の始点と終点を含む、同じ声部の音符を選択してください')};
const marks=['flat-flat','three-quarters-flat','flat','quarter-flat','natural','quarter-sharp','sharp','three-quarters-sharp','double-sharp'];
const validAlter=a=>a==null||Number.isInteger(a*2)&&typeof a==='number'&&Math.abs(a)<=2;
const ornaments=['trill','turn','inverted-turn','mordent','inverted-mordent'];
const allowed=n=>!n.r&&!n.cue&&!n.slot&&!n.pair&&!n.tremolo&&!n.roll&&!n.chord?.length&&n.drum==null&&
 !n.glide&&!n.delivery&&!n.partial&&!n.vibrato&&n.effect!=='tremolo'&&(!n.ornament||n.ornament==='trill')&&
 ![n.art,...n.extraArts??[]].some(a=>ornaments.includes(a));

export function setTrill(events,number=1){
 if(!events.length||!Number.isInteger(number)||number<1||number>16)conflict();
 const clear=events.every((n,i)=>n.trillPhase===phase(i,events.length))||
   events.length===1&&!events[0].trillPhase&&events[0].ornament==='trill';
 if(!clear&&events.some(n=>n.trillPhase))conflict();
 if(!clear&&events.some(n=>!allowed(n)))
   throw Error('休符、和音、別の装飾・奏法を含まない単音の範囲を選択してください');
 events.forEach((n,i)=>{
   if(clear){
     for(const key of ['trillNumber','trillPhase','trillAlter','ornament'])delete n[key];
   }else{
     n.ornament='trill';n.trillPhase=phase(i,events.length);
     if(number!==1)n.trillNumber=number;
   }
 });
}

export function setTrillAlter(row,head,alter){
 const start=row.indexOf(head);
 if(start<0||!['start','single'].includes(head.trillPhase)||!validAlter(alter))conflict();
 let end=start;
 while(row[end]&&!['stop','single'].includes(row[end].trillPhase))end++;
 if(!row[end])conflict();
 for(const n of row.slice(start,end+1)){
   if(alter==null)delete n.trillAlter;
   else n.trillAlter=alter;
 }
}

export function validTrills(rows){
 let active;
 for(const row of rows)for(const n of row){
   const edge=n.trillPhase;
   if(edge==null){
     if(active||n.trillNumber!=null||n.trillAlter!=null)return false;
     continue;
   }
   const number=n.trillNumber??1;
   if(!allowed(n)||n.ornament!=='trill'||!validAlter(n.trillAlter)||!Number.isInteger(number)||number<1||number>16)return false;
   if(!active){
     if(edge==='single')continue;
     if(edge!=='start')return false;
     active=n;
   }else{
     if(number!==(active.trillNumber??1)||active.trillAlter!==n.trillAlter)return false;
     if(edge==='stop')active=null;
     else if(edge!=='continue')return false;
   }
 }
 return !active;
}

export function trillXML(n){
 const edge=n.trillPhase;
 if(!edge||edge==='continue')return '';
 const tag=type=>'<wavy-line type="'+type+'" number="'+(n.trillNumber??1)+'"/>';
 const opening=edge!=='stop';
 const sign=opening&&n.trillAlter!=null?'<accidental-mark placement="above">'+marks[4+2*n.trillAlter]+'</accidental-mark>':'';
 return '<ornaments>'+(opening?'<trill-mark/>'+tag('start'):'')+(edge!=='start'?tag('stop'):'')+sign+'</ornaments>';
}

// A missing end, conflicting number or overlapping line must not silently
// change which notes are ornamented. Studio can mark system continuations.
export function readTrills(){
 let active;
 return {
   append(el,n){
     const tags=[...el.querySelectorAll('ornaments > wavy-line')];
     if(!active&&!tags.length)return;
     if(tags.some(t=>!['start','continue','stop'].includes(t.getAttribute('type'))))conflict();
     const performance=['start-note','trill-step','two-note-turn','accelerate','beats','second-beat','last-beat'];
     for(const tag of [...tags,...el.querySelectorAll('ornaments > trill-mark')])
       if(performance.some(name=>tag.hasAttribute(name)))
         throw Error('トリルの開始音・間隔・速度に追加指定があります。原文を確認してください');
     const kinds=tags.map(t=>t.getAttribute('type')).join(',');
     const opens=kinds==='start'||kinds==='start,stop';
     if(active?!['','continue','stop'].includes(kinds):!opens)conflict();
     if(el.querySelectorAll('ornaments > trill-mark').length!==Number(opens)||n.ornament)conflict();
     const signs=[...el.querySelectorAll('ornaments > accidental-mark')];
     if(opens){
       const value=tags[0].getAttribute('number')??'1';
       if(!/^([1-9]|1[0-6])$/.test(value))conflict();
       active={number:+value};
       if(signs.length){
         const index=marks.indexOf(signs[0].textContent.trim());
         if(signs.length>1||index<0||(signs[0].getAttribute('placement')??'above')!=='above')
           throw Error('トリル補助音の臨時記号を原文で確認してください');
         active.alter=(index-4)/2;
       }
     }else if(signs.length)conflict();
     if(tags.some(t=>(t.getAttribute('number')??'1')!==String(active.number)))conflict();
     n.ornament='trill';
     n.trillPhase=kinds==='start,stop'?'single':kinds||'continue';
     if(active.number!==1)n.trillNumber=active.number;
     if(active.alter!=null)n.trillAlter=active.alter;
     if(kinds.endsWith('stop'))active=null;
   },
   finish(){if(active)conflict()}
 };
}
