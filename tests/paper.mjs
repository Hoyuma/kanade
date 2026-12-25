import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {spawn} from 'node:child_process';
import {existsSync,readFileSync} from 'node:fs';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {setTimeout as delay} from 'node:timers/promises';
import {Q,format,layersOf} from '../engine/notation.mjs';
import {accept,transform} from '../engine/piece.mjs';
import {beamGroups,keyFor,pageNote,pitchOption,readingOf,slursOf,stavesOf,values,writtenKey} from '../engine/notate.mjs';
import {musicxml} from '../engine/musicxml.mjs';
import {pieceFrom} from '../tools/pieces.mjs';
import {pagePng,paperFonts,pdfOf,sheets} from '../tools/paper.mjs';
import {band} from './band.mjs';
import {fine} from './fine.mjs';
const sample=name=>pieceFrom(readFileSync(new URL('../engine/pieces/'+name+'.txt',import.meta.url),'utf8')),names=['dawn-fleet','neon-rain','afternoon-highway'],march=pieceFrom(band());
const browser=process.env.KANADE_TEST_BROWSER||[...[process.env['ProgramFiles(x86)'],process.env.ProgramFiles].filter(Boolean).flatMap(r=>[join(r,'Microsoft','Edge','Application','msedge.exe'),join(r,'Google','Chrome','Application','chrome.exe')]),'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/usr/bin/google-chrome','/usr/bin/chromium'].find(existsSync);

test('MusicXML read back by the app sounds exactly like the piece',{skip:!browser&&'Set KANADE_TEST_BROWSER to a Chromium executable'},async t=>{
 const pieces=[...names.map(n=>[n,sample(n)]),['march',march],['fine',pieceFrom(fine)]],scores=[...pieces.map(([name,p])=>({name,xml:musicxml(p)})),{name:'march concert',xml:musicxml(march,{pitch:'concert'})}],results=[];let done;
 const profile=await mkdtemp(join(tmpdir(),'kanade-paper-')),server=createServer(async(q,res)=>{
   if(q.url==='/result'){let s='';for await(const c of q)s+=c;const r=JSON.parse(s);if(r==='done')done=true;else if(r.error)done=Error(r.error);else results.push(r);return res.end()}
   if(q.url==='/scores')return res.end(JSON.stringify(scores));
   if(q.url==='/'){res.setHeader('Content-Type','text/html');return res.end('<!doctype html><script type=module>try{await import("/fixture.mjs")}catch(e){await fetch("/result",{method:"POST",body:JSON.stringify({error:e.stack})})}</script>')}
   if(/^\/[a-z-]+\.mjs$/.test(q.url))try{const b=await readFile(new URL(q.url==='/fixture.mjs'?'./browser/paper.mjs':'../app'+q.url,import.meta.url));res.setHeader('Content-Type','text/javascript');return res.end(b)}catch{}
   res.writeHead(404).end();
 });server.listen(0,'127.0.0.1');await once(server,'listening');
 const child=spawn(browser,['--headless','--disable-gpu','--no-first-run','--no-default-browser-check','--disable-background-networking','--user-data-dir='+profile,'--remote-debugging-address=127.0.0.1','--remote-debugging-port=0','http://127.0.0.1:'+server.address().port+'/'],{windowsHide:true,stdio:'ignore'});
 t.after(async()=>{
   // Edge may hand over to another process: close the one that owns this profile.
   try{const [port,path]=(await readFile(join(profile,'DevToolsActivePort'),'utf8')).trim().split(/\r?\n/),w=new WebSocket('ws://127.0.0.1:'+port+path);await once(w,'open',{signal:AbortSignal.timeout(3000)});w.send('{"id":1,"method":"Browser.close"}');await once(w,'close',{signal:AbortSignal.timeout(3000)})}catch{}
   if(child.exitCode===null)child.kill();server.close();server.closeAllConnections();await rm(profile,{recursive:true,force:true,maxRetries:10,retryDelay:150}).catch(()=>{})});
 const end=Date.now()+90000;while(!done){if(Date.now()>end)assert.fail('ブラウザーから返事がありません');await delay(50)}if(done instanceof Error)throw done;
 const line=n=>[n[0],Math.round(n[1]*Q*128)/128,Math.round(n[2]*Q*128)/128,n[3]].join();
 for(const r of results){
   const p=pieces.find(([n])=>r.name.startsWith(n))[1],want=p.parts.flatMap((q,i)=>q.notes.map(n=>[i,n.at/Q,n.dur/Q,n.stroke??n.midi])).map(line).sort(),got=r.notes.map(line).sort();
   assert.deepEqual(r.wrong,[],r.name);assert.equal(got.length,want.length,r.name+' の音の数');assert.deepEqual(got,want,r.name);assert.ok(r.bars.every(b=>b===p.bars),r.name);
   if(process.env.KANADE_SHOW)console.log(r.name,want.length,r.lanes,r.readable.slice(0,5),r.readable.length);
 }
 assert.equal(results.length,scores.length);
});
const piece=(body,head='')=>pieceFrom('title 試し\n'+head+'\n'+body),part=(p,id)=>p.parts.find(q=>q.id===id);
const written=(p,id,mode='written')=>{const q=part(p,id),[s]=stavesOf(q,mode);return q.notes.map(n=>{const k=keyFor(p,1,s.shift.semi),t=pageNote(p,n,s.shift,k);return t.letter+['♭♭','♭','','♯','×'][t.acc+2]+Math.floor(t.step/7)}).join(' ')};
test('each instrument reads its own pitch and key, and a part can choose another',()=>{
 const p=piece('@cl 1 bb3:4 d4 f4 bb4\n@asax 1 bb3:4 d4 f4 bb4\n@tsax 1 bb3:4 d4 f4 bb4\n@hn 1 bb3:4 d4 f4 bb4\n@pic 1 bb5:1\n@cb 1 bb1:1\n@e2 1 bb2:1\n@tp 1 bb4:1','key Bb\nmeter 1 4/4\npart cl\npart asax\npart tsax\npart hn\npart pic\npart cb\npart tp pitch=C\npart e2 inst=euph pitch=Bb8 clef=g');
 assert.equal(written(p,'cl'),'C4 E4 G4 C5');assert.equal(written(p,'asax'),'G4 B4 D5 G5');assert.equal(written(p,'tsax'),'C5 E5 G5 C6');assert.equal(written(p,'hn'),'F4 A4 C5 F5');
 assert.equal(written(p,'pic'),'B♭4');assert.equal(written(p,'cb'),'B♭2');assert.equal(written(p,'cb','concert'),'B♭2','実音の譜面でも、オクターブの習慣は残す');assert.equal(written(p,'tp'),'B♭4');assert.equal(written(p,'e2'),'C4');assert.equal(written(p,'cl','concert'),'B♭3 D4 F4 B♭4');
 assert.deepEqual(['cl','asax','hn'].map(id=>keyFor(p,1,readingOf(part(p,id)).pitch.semi)),[0,1,-1]);
 assert.equal(writtenKey(4,9),-5,'ホ長調の E♭ 管は変ニ長調で書く');assert.equal(writtenKey(5,2),-5);assert.equal(writtenKey(-6,9),-3);
 const again=pieceFrom(format(p));assert.equal(part(again,'e2').pitch,'Bb8');assert.equal(part(again,'e2').clef,'g');assert.equal(accept(JSON.parse(JSON.stringify(p))).parts.find(q=>q.id==='tp').pitch,'C');
 assert.throws(()=>piece('','part cl pitch=H'),/使えません/);assert.equal(pitchOption('__proto__'),null);
});
test('names follow the chord and the line, the same in every part',()=>{
 const p=piece('@cl 1 g#4:4 a4 ab4 g4\n@vln1 1 e5:4 e5 c5 c5\n@vln2 1 b4:4 c5 eb5 e5','key C\npart cl\npart vln1\npart vln2');
 assert.equal(written(p,'cl','concert'),'G♯4 A4 A♭4 G4');assert.equal(written(p,'cl'),'A♯4 B4 B♭4 A4');
});
test('values keep the beats visible and fill every bar',()=>{
 const p=piece('@cl 1 c5:8 d5:4 e5 f5 g5:8 | c5:4 d5:2 e5:4 | c5:8 d5:2~ d5:8 e5:4 | c5:4(3) d5 e5 f5:16(5) g5 a5 g5 f5 r:4 | r:8 c5 r:2 r:4','key C\npart cl'),show=b=>values(p,layersOf(part(p,'cl'))[0],b).map(v=>(v.rest?'r':'')+v.value+'.'.repeat(v.dots)+(v.tuplet?'/'+v.tuplet.n:'')+(v.tied?'~':'')).join(' ');
 assert.equal(show(1),'8 4 4~ 8 8 8'.replace('4 4~ 8 8','4 8~ 8 4'));assert.equal(show(2),'4 2 4');assert.equal(show(4),'4/3 4/3 4/3 16/5 16/5 16/5 16/5 16/5 r4');assert.equal(show(5),'r8 8 r4 r2');
 for(const q of [...names.map(sample),march])for(const x of q.parts)for(const s of stavesOf(x))for(const lane of layersOf({id:x.id,notes:s.notes}))for(let b=1;b<=q.bars;b++){const v=values(q,lane,b);let t=q.starts[b];for(const e of v){assert.equal(e.at,t,x.id+' '+b);t+=e.ticks}assert.equal(t,q.starts[b+1]);for(const g of beamGroups(q,v,b))assert.ok(g.every(i=>v[i].value>=8&&!v[i].rest))}
});
test('slurs are written by hand or drawn from legato, and survive an edit',()=>{
 const p=piece('@cl 1 {leg} c5:4 d5 e5 r | {sus} c5:4& d5& e5 f5','key C\npart cl'),q=part(p,'cl'),at=l=>slursOf(p,l).map(s=>s.map(t=>t/Q));
 assert.deepEqual(at(q.notes),[[4,6]]);assert.deepEqual(at(q.notes.filter(n=>n.at<4*Q)),[[0,2]]);assert.deepEqual(slursOf(p,q.notes,'none'),[]);
 assert.ok(part(pieceFrom(format(p)),'cl').notes[3].slur);assert.ok(part(transform(p,{op:'marks',select:{from:1,to:1},add:['slur']}).piece,'cl').notes[0].slur);
});
test('pages: nothing leaves the sheet, rests are gathered, pages turn in a rest',async()=>{
 const inside=d=>{for(const [n,p] of d.pages.entries())for(const q of p.items){const xs=q.k==='l'?[q.x1,q.x2]:q.k==='p'?q.ops.flatMap(([,...v])=>v.filter((_,i)=>i%2===0)):[q.x],ys=q.k==='l'?[q.y1,q.y2]:q.k==='p'?q.ops.flatMap(([,...v])=>v.filter((_,i)=>i%2)):[q.y];assert.ok(Math.min(...xs)>14&&Math.max(...xs)<p.w-14&&Math.min(...ys)>14&&Math.max(...ys)<p.h-14,d.name+' '+(n+1)+'ページ')}};
 const all=await sheets(march,{what:'all'});all.forEach(inside);assert.equal(all.length,38);assert.ok(all[0].staff>=3.5&&all[0].size==='A3');assert.ok(all.slice(1).every(d=>d.staff>=6&&d.pages.length<=2));for(const d of all)assert.deepEqual([d.pages[0].bars[0],d.pages.at(-1).bars[1]],[1,72]);
 // Three at a time, each in its own thread.
 for(const n of names)(await sheets(sample(n),{what:'all'})).forEach(inside);
 await Promise.all([['A4',false],['B4',true],['A3',true]].map(async([size,wide])=>inside((await sheets(march,{what:'score',size,wide,away:true}))[0])));
 const cells=[];for(let b=1;b<=190;b++)cells.push(b%31>27||b%31===0?'r:1':'c5:8 d5 e5 f5 g5 f5 e5 d5');const long=piece('@cl 1 '+cells.join(' | '),'tempo 1 132\npart cl'),[d]=await sheets(long,{what:'part',part:'cl'});assert.ok(d.pages.length>=3);assert.ok(d.turns.filter(t=>t.turn).every(t=>t.seconds>3),JSON.stringify(d.turns));assert.ok(d.pages.at(-1).fill>.35);
 const [cue]=await sheets(march,{what:'part',part:'as2',cues:true});assert.ok(cue.cues.length);inside(cue);
 await assert.rejects(sheets(march,{what:'part',part:'cl1',size:'A9'}),/用紙/);
});
test('the PDF holds letters and lines, no pictures, and the picture of a page has ink',async()=>{
 const list=await sheets(march,{what:'part',part:'cl1'}),b=pdfOf(list,'題').toString('latin1');assert.match(b,/^%PDF-/);assert.match(b,/FontFile3/);assert.match(b,/ToUnicode/);assert.doesNotMatch(b,/\/Subtype \/Image/);
 const xref=+/startxref\n(\d+)/.exec(b)[1];assert.equal(b.slice(xref,xref+4),'xref');for(const m of b.slice(xref).matchAll(/^(\d{10}) 00000 n/gm))assert.match(b.slice(+m[1],+m[1]+12),/^\d+ 0 obj/);
 const both=pdfOf(await sheets(march,{what:'parts',parts:['cl1','hn1']}),'題',{double:true}).toString('latin1');assert.match(both,/\/Outlines/);
 assert.ok(paperFonts().music.gid(0xe050));assert.ok(pagePng(list[0].pages[0],600).length>8000);
});
