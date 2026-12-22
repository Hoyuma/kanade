// Inspect generated partwise XML on both sides of the desktop bridge.
// Source-preserving exports can include other parts than the current editor.
export function studioRisks(raw,{playback=false,cueMarked=false}={}){
 if(!/octave-shift|slur|steal-time-previous|staff-type/.test(raw))return [];
 if(raw.includes('<!['))return ['CDATA を含む MusicXML の声部指定を確認してください。'];
 const warnings=new Set(),staffs=new Map();
 const xml=raw.replace(/<!--[\s\S]*?-->|<\?[\s\S]*?\?>/g,'');
 const tags=/<(\/?)(?:[\w.-]+:)?([\w.-]+)(?=[\s/>])((?:[^<>"']|"[^"<]*"|'[^'<]*')*)>/g;
 let item;
 for(const hit of xml.matchAll(tags)){
   const [,end,name,attrs]=hit;
   if(!end&&name==='staff-type'){
     const start=hit.index+hit[0].length,role=xml.slice(start,xml.indexOf('<',start)).trim();
     if(role==='cue'&&!cueMarked||role.includes('&')||!role)warnings.add('Studio 4.7.8 で合図譜の指定が失われ、不要な音が鳴ることがあります。');
   }
   if(name==='part'){staffs.clear();item=null;continue}
   if(name==='note'||name==='direction'){
     if(!end){item={staff:1,voice:'1'};continue}
     if(!item)continue;
     if(item.cue&&item.after)warnings.add('Studio 4.7.8 でキューの後打音が次の通常音の前打音に移ることがあります。');
     if(!playback&&item.chord&&item.slur)
       warnings.add('Studio 4.7.8 では和音の構成音に付けたスラーが先頭音に移ることがあります。');
     const row=staffs.get(item.staff)??{voices:new Set()};
     staffs.set(item.staff,row);
     if(name==='note')row.voices.add(item.voice);
     row.shift||=item.shift;row.after||=item.after;
     if(row.voices.size>1){
       if(row.shift)warnings.add('Studio 4.7.8 では複声部の五線でオクターブ線の声部指定が失われ、記譜音や発音が変わることがあります。');
       if(row.after)warnings.add('Studio 4.7.8 では後打音が別の声部の前打音に移ることがあります。');
     }
     item=null;
   }else if(!end&&item){
     if(name==='slur'||name==='chord'||name==='cue')item[name]=true;
     if(name==='grace'&&/\ssteal-time-previous\s*=/.test(attrs))item.after=true;
     if(name==='octave-shift')item.shift=true;
     if(name==='staff'||name==='voice'){
       const start=hit.index+hit[0].length;
       const text=xml.slice(start,xml.indexOf('<',start)).trim();
       if(!text||text.includes('&'))warnings.add('MusicXML の声部と五線番号を確認してください。');
       if(name==='voice')item.voice=text;
       else if(Number.isSafeInteger(+text)&&+text>0)item.staff=+text;
       else warnings.add('MusicXML の五線番号を確認してください。');
     }
   }
 }
 return [...warnings];
}
