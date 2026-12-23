"""After npm run build, run against an isolated, synthetic Chrome context.
Only the test response contains the fixture. No user profile or remote requests.
Add --all-widths to exercise touch targets and --keyboard to activate focused results with Enter.
Drafts stay in IndexedDB. Audio uses an oscillator. The two desktop API calls
are intercepted to check the outgoing request without launching a desktop app.
"""
import threading,http.server,functools,pathlib,html,sys


def main(width,height):
    keyboard="--keyboard" in sys.argv
    print("Chrome",width,height,"Enter" if keyboard else "pointer",flush=True)
    from playwright.sync_api import sync_playwright
    class Static(http.server.SimpleHTTPRequestHandler):
     def log_message(self,*a):pass
     def do_POST(self):self.send_error(403)
    class Server(http.server.ThreadingHTTPServer):
     request_queue_size=128
    server=Server(('127.0.0.1',0),functools.partial(Static,directory='dist'))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    origin='http://127.0.0.1:'+str(server.server_port)
    expected=[]
    for line in pathlib.Path('docs/NOTATION-COMMANDS.md').read_text(encoding='utf8').splitlines():
     if line.startswith('| ') and line[2].isdigit():
      row=line[2:-2].split(' | ')
      assert int(row[0])==len(expected)+1
      expected.append([html.unescape(row[2]),row[3]])
    assert len(expected)==329
    with sync_playwright() as p:
     b=p.chromium.launch(channel='chrome',headless=True)
     page=b.new_page(service_workers='block',has_touch=width<1440,viewport={'width':width,'height':height})
     page.set_default_timeout(18000)
     page.route('**/*',lambda route:route.continue_() if route.request.url.startswith(origin+'/') or route.request.url.startswith(('blob:','data:')) else route.abort())
     errors=[]
     page.on('pageerror',lambda e:errors.append(str(e)))
     # Simulate PC availability for two commands only, with no native process.
     page.route(origin+'/sync.mjs',lambda route:route.fulfill(content_type='text/javascript',
      body=pathlib.Path('dist/sync.mjs').read_text(encoding='utf8').replace(
       "desktop=()=>location.origin===", "desktop=()=>!!window.pc08||location.origin===")))
     page.route(origin+'/main.mjs',lambda route:route.fulfill(content_type='text/javascript',body=pathlib.Path("dist/main.mjs").read_text(encoding="utf8")+"""
    let initial08;
    window.fixture08=async id=>{
     window.pc08=id===28||id===31;window.calls08=[];
     if(id===10){dlg.close();render();return}
     ready=false;
     if(id===24)logs=[];
     u.prefix=u.prefixTime=u.visible=u.expand=true;tick=false;
     stop();dlg.close();c=demo(0);items=[c];tab='desk';u.workspace='correct';u.layout='reflow';u.mode='select';u.lane=1;
     u.concert=u.insert=false;u.rangeId=null;view='edit';start=at=j=0;undo=[];redo=[];
     c.bars[0][3].r=true;
     if([47,49,53].includes(id)){c.bars[0][0].d=3;c.bars[0][1].d=1}
     if(id===176)c.bars[0][0].dyn='p';
     if(id===7||id===8){
      const first=c.bars[0][0];c.measures[0].review={decision:'new',job:'job',revision:'rev',version:c.sourceId,changes:[{id:first.id,from:[first.p,first.a],to:[first.p,1]}]};
     }
     if(id===40||id===41){const len=id===40?16:32;c.measures[0].meter=len/2+'/4';c.bars[0].push({...tone(31,len-8===24?16:8,true),id:'long1'});if(id===41)c.bars[0].push({...tone(31,8,true),id:'long2'})}
     if(id===284||id===285)for(const bar of c.bars.slice(3,5))for(const e of bar)e.r=true;
     if(id>=290&&id<=295){
       at=3;
       if(id>=293)c.measures[1].signs={segno:'1'};
       if(id===291||id===294)c.measures[2].signs={fine:'yes'};
       if(id===292||id===295){c.measures[2].signs={tocoda:'1'};c.measures[5].signs={coda:'1'}}
     }
     if(id===81)c.bars[0][0].a=1;
     if(id===71){j=2;delete c.measures[0].sampleIndex}
     u.rehearse=null;u.rate=100;
     if(id===29||id===328)window.xml08=null;
     if(id===5||id===6){at=2;c.ref=copy(c.bars);c.bars[1][0].p++;c.bars[3][0].p++}
     initial08={count:c.bars.length,p:c.bars[0][0].p,midi:midi(c.bars[0][0]),id};
     if(id===26||id===27){undo.push(snap());n().p++;if(id===27)swap(undo,redo)}
     if(id===326)c.measures[0].format={caption:'test'};
     if(id===37){c.bars[0][0].d=1;c.bars[0][1].d=3}
     if(id===58)c.bars[0][1].p=c.bars[0][0].p;if(id===236)c.bars[0][0].chord=[{p:35,a:0,id:'synthetic'}];if(id===284||id===285)at=3;if(id>=126&&id<=133)for(const n of c.bars[0].slice(1))n.r=true;render();
     if(id===24)await io(s=>s.put(record(c),c.id));
     if([9,11,16,17,19,30].includes(id)){
       const canvas=document.createElement('canvas');canvas.width=800;canvas.height=600;
       const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,800,600);
       ctx.fillStyle='black';for(let i=0;i<5;i++)ctx.fillRect(50,60+i*15,700,2);
       const f=new File([await new Promise(ok=>canvas.toBlob(ok))],'sample.png',{type:'image/png'});
       if(id===9){
         const {attachSource}=await import('./transfer.mjs');
         c=await attachSource(c,f);items=[c];await originals.store(c,f,null,true);
       }else{
         ready=await paper.openFile(f);
         if(id===30)c.notes.push({page:1,sourceId:c.sourceId,group:'self',color:0,points:[{u:.2,v:.5},{u:.8,v:.5}],thick:true});
       }
     }
     $('notice').textContent='';
    };
    window.read08=()=>JSON.stringify(c.measures);
    window.reopen08=async (id,before)=>{
      const {record,readRecord}=await import('/document.mjs');
      const saved=record(c),next=readRecord(structuredClone(saved));
      const {projectVoices,indexMusic,compareReturn}=await import('/exchange.mjs');
      const round=projectVoices(indexMusic(saved.musicxml)).music;
      const changes=compareReturn(next,round);
      if(changes.blocked.length||changes.differences.length)
         throw Error('MusicXML '+[...changes.blocked,...changes.differences].slice(0,3).join(' / '));
      const after=window.read08();
      if(record(next).musicxml!==saved.musicxml||JSON.stringify(next.measures)!==after)
        throw Error('save/reload changed score '+id);
      if(id===26||id===27)return 'history';
      if(!undo.length)return 'no history';
      await act('undo');
      if(window.read08()!==before)throw Error('undo changed score '+id);
      await act('redo');
      if(window.read08()!==after||record(c).musicxml!==saved.musicxml)throw Error('redo changed score '+id);
      return 'reopened';
    };
    window.assert08=async op=>{
     const [k,v,i]=op.split(':'),m=c.measures[at],e=m.events[0];
     const target={detail:v,annotation:v,effect:'effect',head:'head',staffClef:'staffKind',flipStem:'stem',curve:'curve',appoggiatura:'graceType',afterGrace:'afterGrace',art:'art',dyn:'dyn',string:'string',finger:'finger',tech:'tech',words:'words',metric:'metric',bow:'bow',wedge:'wedge',tremolo:'tremolo',fermata:'fermataShape'}[k];
     const old=initial08;
     if(k==='practicePlan')return u.rehearse?.ids?.length===3&&at===1;
     if(k==='navigator')return at===3;
     if(k==='pagination')return u.cols===5&&u.rows===3&&!u.whole;
     if(k==='playSettings')return u.rate===75&&u.rehearse?.ids?.length===3;
     if(k==='ambitus')return dlg.textContent.includes((await import('/engraving.mjs')).rangeLabel(c.measures.flatMap(m=>[m.events,...Object.values(m.layers??{})])))&&dlg.textContent.includes('〜');
     if(k==='export'||k==='parts'){
       const doc=await window.xml08;
       return doc?.documentElement.localName==='score-partwise'&&doc.querySelectorAll('part > measure').length===old.count;
     }
     if(k==='yui')return !!$('addTarget')&&$('drafts').textContent.includes('ファ');
     if(k==='draftBatch')return !!dlg.querySelector('.batch-layout')&&$('drafts').querySelector('textarea')?.value==='1音目はファ♯';
     if(k==='study')return logs.some(row=>row.kind==='take'&&row.audio?.duration>100)&&!!dlg.querySelector('.take-pair article');
     if(k==='travel'){
       if(!window.pdf08||!await paper.openFile(window.pdf08))return false;
       const canvas=await paper.load(1),ctx=canvas.getContext('2d');
       const x=Math.floor(canvas.width/2),y=Math.floor(canvas.height/2);
       const pixels=ctx.getImageData(x-3,y-3,6,6).data;
       return pixels.some((value,i)=>i%4!==3&&value<180);
     }
     if(k==='muse'){
       const make=window.calls08.find(x=>x.mode==='make'),open=window.calls08.find(x=>x.mode==='open');
       const xml=new DOMParser().parseFromString(make?.xml||'','application/xml');
       return open?.song===c.id&&open.edition==='1-test'&&make.song===c.id&&xml.querySelectorAll('part > measure').length===old.count;
     }
     if(k==='songNotebook')return window.calls08.length===1&&window.calls08[0].id===c.id&&$('notice').textContent.includes('綴に渡しました');
     if(k==='library')return tab==='shelf';
     if(k==='undo'||k==='redo')return e.p===old.p+Number(k==='redo');
     if(k==='check')return at===2+Number(v);
     if(['prefix','prefixTime','visible','expand'].includes(k))return !u[k]&&!('undefined' in u)&&(k!=='prefix'&&k!=='prefixTime'||JSON.parse(localStorage.getItem('kanade-reader'))[k]===false);
     if(k==='play'){const good=playing;await act('play');return good&&!playing}
     if(k==='tick')return tick;
     if(k==='addInterval')return e.chord?.[0]?.p===e.p+2;
     if(k==='bars')return old.id===71?c.bars.length===old.count+1&&c.bars[0].filter(n=>!n.r).length===2:copied?.song===c.id&&copied?.events.length===1;
     if(k==='restGroup')return c.bars.length===old.count+2&&c.measures[0].restSpan===2;
     if(k==='insert'||k==='append')return c.bars.length===old.count+1&&c.bars[k==='insert'?0:old.count].every(n=>n.r);
     if(k==='semi')return midi(e)===old.midi+Number(v);
     if(k==='pitch')return e.p===old.p+Number(v);
     if(k==='respell')return midi(e)===old.midi&&e.p!==old.p;
     if(k==='courtesy'||k==='parenthesized')return e[k]===true;
     if(k==='atonal')return m.atonal&&m.fifths===0;
     if(k==='chooseKey')return m.fifths===2;
     if(k==='customMeter')return m.meter==='3+2+3/8';
     if(k==='pressure')return e.dyn==='pp';
     if(k==='rehearsal')return m.rehearsal==='test';
     if(k==='lyric')return e.lyric==='test';
     if(k==='hand')return e.words==='m.d.';
     if(k==='rhythm'&&v==='dots')return e.d===3.5;
     if(k==='repitch'||k==='noteNames')return e.p===28&&e.a===1;
     if(k==='fingeringInk')return u.mode==='stamp'&&u.stamp==='3'&&u.group==='self';
     if(k==='chooseCols')return u.cols===3;
     if(k==='slur')return e.slur==='start'&&m.events[2].slur==='stop';
     if(k==='changeVoice')return !!e.soundName;
     if(k==='prall')return e.ornament==='down';
     if(k==='quarterTone')return e.a===.5;
     if(k==='chooseLine')return e.line==='arrow';
     if(k==='afterGrace')return e.afterGrace&&!!e.grace;
     if(k==='appoggiatura')return e.graceType===v&&e.longGrace===(i==='long');
     if(k==='effect')return e.effect===v;
     if(k==='mode')return u.mode===v;
     if(k==='tie')return e.tie===true;
     if(k==='rest'||k==='wholeRest')return e.r;
     if(k==='insertMode')return u.insert===true;
     if(k==='concertPitch')return u.concert===true;
     if(k==='duplicate')return m.events[1].p===e.p&&m.events[1].id!==e.id;
     if(k==='layout')return u.layout===v;
     if(k==='transposition')return midi(e)===67;
     if(k==='flipStem')return !!e.stem;
     if(k==='fermata')return e.fermataShape===v;
     if(k==='metric')return e.metric===v;
     if(k==='pulse')return e.tempo===80*beatUnits[v]*(+i?1.5:1);
     if(k==='barline')return m.barline===v;
     if(k==='break')return m.breakBefore===v;
     if(k==='clef')return m.clef===!!Number(v);
     if(k==='repeat')return v==='start'?m.repeatStart:m.repeatEnd===2;
     if(k==='scale')return e.d===2*Number(v);
     if(k==='dot')return e.d===3;
     if(k==='triplet')return e.tri===1;
     if(k==='pair')return e.pair==='start'&&m.events[1].pair==='stop';
     if(k==='positionText')return !!e.words;
     if(k==='arpeggio')return e.arpeggio;
     if(k==='staffClef')return ['percussion','TAB'].includes(v)?m.staffKind===v:!!m.cLine||!!m.clefShift;
     if(k==='art')return v.split(',').every(a=>marksOf(e).includes(a));
     if(k==='detail')return e[v]===(v==='octave'?Number(i):i??true);
     if(k==='dur')return e.d===Number(v);
     if(k==='decision')return m.review.decision===v;
     if(k==='meter'){
       if(v==='common'||v==='cut')return m.timeSymbol===v&&m.meter===(v==='common'?'4/4':'2/2')&&
         xml(c).includes('<time symbol="'+v+'">');
       return m.meter===v&&m.timeSymbol==null;
     }
     if(k==='key')return m.fifths===Number(v);
     if(k==='alt')return e.a===Number(v);
     if(k==='pattern')return m.pattern===Number(v);
     if(k==='routeEdit'){
       if(old.id>=290&&old.id<=295){
         const dc=old.id<293,kind=(old.id-290)%3;
         const want=[0,1,2,3,...(dc?[0]:[]),1,2];
         if(kind!==1)for(let j=kind===0?3:5;j<c.measures.length;j++)want.push(j);
         const actual=playbackSlice(indexedRoute(c.measures),0).visits.map(v=>v.index);
         return !!m.signs?.[dc?'dacapo':'dalsegno']&&m.jumpMode===['plain','fine','coda'][kind]&&actual.join()===want.join();
       }
       if(v==='begin')return m.repeatStart;
       if(v==='end'||v==='both')return m.repeatEnd===2&&(v!=='both'||c.measures[at+1].repeatStart);
       if(v==='ending')return m.endingStart===i[0]&&m.endingStop===i[0]&&m.endingType===(old.id===301?'discontinue':'stop');
       return !!m.signs?.[v]&&(!i||m.jumpMode===i);
     }
     if(k==='workspace')return u.workspace===v;
     if(k==='view')return view===v;
     if(k==='lane')return u.lane===Number(v);
     if(k==='format')return v==='reset'?!m.format:!!m.format?.[v];
     if(k==='rhythm'&&v!=='dots')return !!e.ratio&&e.ratio[0]===Number(v||14);
     if(target)return v&&k!=='annotation'&&k!=='effect'&&k!=='appoggiatura'&&k!=='fermata'?String(e[target])===v:!!e[target];
     return null;
    };

    """))
     def press(x,y):
      if keyboard:
       page.keyboard.press("Enter")
      elif width<1440:
       page.touchscreen.tap(x,y)
      else:
       page.mouse.click(x,y)
     page.goto(origin)
     page.expose_function("pressCommand08", press)
     try:
      page.wait_for_selector('[data-do="commands"]',timeout=45000)
     except Exception:
      print('initialization',errors,page.locator('body').inner_text()[:80])
      raise
     data=page.evaluate("""async ([expected,keyboard])=>{
     const rows=[],wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
     const click=op=>document.querySelector('[data-do="'+op+'"]').click();
     window.prompt=(question,value)=>question.includes('強弱記号')?'pp':question.includes('コード')?'F#m7':question.includes('低音上')?'6 4':question.includes('調号')?'2':question.includes('拍子')?'3+2+3/8':String(value||'test');
     window.confirm=()=>false;
     const blobs=new Map(),createBlob=URL.createObjectURL.bind(URL);
     URL.createObjectURL=b=>{const url=createBlob(b);blobs.set(url,b);return url};
     HTMLAnchorElement.prototype.click=function(){
       if(this.download?.endsWith('.pdf'))window.pdf08=blobs.get(this.href);
       else if(this.download)window.xml08=blobs.get(this.href).text().then(t=>new DOMParser().parseFromString(t,'application/xml'));
     };
     // Exercise the recorder with an oscillator only. Never open the real microphone.
     const audio=new AudioContext(),out=audio.createMediaStreamDestination(),tone=audio.createOscillator();
     tone.connect(out);tone.start();
     navigator.mediaDevices.getUserMedia=async()=>out.stream;
     const network=window.fetch.bind(window);
     window.fetch=async(path,opts)=>{
       if(!window.pc08||!['/vault/muse','/vault/notebook'].includes(path))return network(path,opts);
       const call=JSON.parse(opts.body);window.calls08.push(call);
       if(path==='/vault/notebook')return Response.json({opened:true});
       if(call.mode==='status')return Response.json(window.calls08.some(x=>x.mode==='make')?[{mscz:true,edition:'1-test'}]:[]);
       return Response.json({});
     };
     const until=async fn=>{for(let n=0;n<150;n++){if(fn())return;await wait(20)}throw Error('deadline '+fn.toString()+' '+document.querySelector('.record-bar')?.innerText+' '+document.querySelector('dialog')?.innerText.slice(0,180))};
     for(let i=0;i<329;i++){
       await window.fixture08(i+1);const before=window.read08();
       click('commands');const button=document.querySelectorAll('#results button')[i],[label,op]=expected[i];
       if(button.querySelector('span').textContent!==label||button.dataset.do!==op)throw Error('catalog mismatch '+(i+1));
       button.scrollIntoView({block:'center',inline:'center',behavior:'instant'});
       const box=button.getBoundingClientRect();
       const hit=document.elementFromPoint(box.x+box.width/2,box.y+box.height/2);
       if(!hit||!button.contains(hit)||box.width<24||box.height<24)
         throw Error('unreachable command '+(i+1)+' '+JSON.stringify(box));
       if(keyboard){
         button.focus({preventScroll:true});
         if(document.activeElement!==button)throw Error('keyboard focus failed '+(i+1));
       }
       let pressed=false;
       button.addEventListener('click',event=>{pressed=event.isTrusted},{once:true});
       await window.pressCommand08(box.x+box.width/2,box.y+box.height/2);
       await wait(28);
       if(!pressed)throw Error('activation failed '+(i+1));
       if(op==='muse'){
         const make=()=>[...document.querySelectorAll('#xmlActions button')].find(e=>e.textContent.includes('.mscz'));
         await until(make);make().click();
         await until(()=>document.querySelector('#editions button'));document.querySelector('#editions button').click();
         await until(()=>window.calls08.some(x=>x.mode==='open'));
       }
       if(op==='yui'){
         await until(()=>document.querySelector('#addTarget'));
         document.querySelector('#targetText').value='1音目はファ♯';document.querySelector('#addTarget').click();
         await until(()=>!document.querySelector('#addTarget').disabled);
       }
       if(op==='draftBatch')await until(()=>document.querySelector('.batch-layout'));
       if(op==='study:2'){
         await audio.resume();await until(()=>document.querySelector('#recordTake'));document.querySelector('#recordTake').click();
         await until(()=>document.querySelector('.record-bar button')?.disabled===false);
         await wait(650);document.querySelector('.record-bar button').click();
         await until(()=>document.querySelector('.take-pair article'));tone.stop();await audio.close();
       }
       if(op==='travel'){
         [...document.querySelectorAll('dialog button')].find(el=>el.textContent.startsWith('書き込み付き原譜 PDF')).click();
         await until(()=>window.pdf08);
       }
       if(op==='practicePlan'){const f=document.querySelector('#practicePlan');f.elements.first.value=2;f.elements.last.value=4;f.querySelector('.prime').click()}
       if(op==='navigator')document.querySelector('#overview [data-do="jumpTo:3"]').click();
       if(op==='pagination'){document.querySelector('#columns').value=5;document.querySelector('#lines').value=3;document.querySelector('#pagesForm .prime').click()}
       if(op==='playSettings'){document.querySelector('#practiceRate').value='75';document.querySelector('#bound1').value=3;document.querySelector('#playOptions .prime').click()}
       if(op==='parts')document.querySelector('#saveStaff').click();
       if(op==='bars')document.querySelector('dialog [data-do="'+(i+1===71?'split':'copy')+'"]').click();
       if(op==='bars'&&i+1===71){
         await until(()=>document.querySelector('[data-pick$=":2"]'));
         document.querySelector('[data-pick$=":2"]').dispatchEvent(new MouseEvent('click',{bubbles:true}));
         document.querySelector('[data-bar="apply"]').click();
       }
       if(op==='restGroup')document.querySelector('#restGroup [value="add"]').click();
       if(op.startsWith('routeEdit:'))document.querySelector('#editRoute button.prime')?.click();
       if(op.startsWith('rhythm')&&op!=='rhythm:dots')document.querySelector('#rhythm [value="group"]')?.click();
       if(op==='rhythm:dots')document.querySelector('#rhythm button[value="length"]').click();
       if(op==='repitch'||op==='noteNames'){document.querySelector('#noteNames input').value='C#4';document.querySelector('#noteNames button.prime').click()}
       if(op==='fingeringInk')click('stamp:3');
       if(op==='chooseCols')document.querySelector('dialog [data-do="cols:3"]').click();
       if(op==='prall')click('detail:ornament:down');
       if(op==='chooseLine')click('detail:line:arrow');
       if(op==='changeVoice'){document.querySelector('#targetVoice').selectedIndex=1;document.querySelector('#changeInstrument button').click()}
       if(op==='quarterTone')click('alt:0.5');
       if(op==='slur')document.querySelector('[data-do="select:0:2"]').dispatchEvent(new MouseEvent('click',{bubbles:true}));
       const verified=await window.assert08(op);
       if(verified===false)rows.push(['FAILED',i+1,op]);
       const title=document.querySelector('dialog[open] h2')?.textContent;
       const notice=document.querySelector('#notice')?.textContent;
       const edited=before!==window.read08();
       let reopened=null;
       if(edited){
         try{reopened=await window.reopen08(i+1,before)}
         catch(e){rows.push(['FAILED',i+1,op,e.message])}
       }
       rows.push([i+1,op,edited?'edit':title?'dialog':notice?'notice':'other',title||notice||'',reopened,verified]);
     }
     return rows;
    }""",[expected,keyboard])
     import collections
     print('manual',[(r[0],r[1]) for r in data if r[-1] is None])
     print([r for r in data if r[0]=='FAILED'])
     print('checked',sum(r[-1] is True for r in data))
     print('storage and history',collections.Counter(r[4] for r in data if r[0]!='FAILED'))
     print('no history',[(r[0],r[1]) for r in data if r[0]!='FAILED' and r[4]=='no history'])
     print(collections.Counter(r[2] for r in data))
     print([(r[0],r[3][:32]) for r in data if r[2]=='notice'])
     b.close()
    server.shutdown()
    assert not errors,errors
    assert len(data)==329 and not any(r[0]=='FAILED' for r in data)
    assert all(r[-1] is True for r in data)
    assert all(r[4] in ('reopened','history') for r in data if r[2]=='edit')


if __name__ == "__main__":
    sizes=[(1440,940),(1180,820),(820,1180),(390,844),(320,700)]
    for size in sizes if '--all-widths' in sys.argv else sizes[:1]:
        main(*size)
