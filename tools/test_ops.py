"""Every command in many states of a score. None may end in an internal error or leave
a score that cannot be stored. Synthetic data only. Run after npm run build."""
import re,pathlib,sys
import functools,threading
from concurrent.futures import ThreadPoolExecutor
from playwright.sync_api import sync_playwright
from test_ui08 import Static,Server
from test_check import HOOK
keys=set(re.findall(r"""['"`:]([a-zA-Z]+(?::[\w.:#♯♭+/-]+)?)['"`]""",(pathlib.Path('app/palettes.mjs').read_text(encoding='utf8')+pathlib.Path('app/workspace.mjs').read_text(encoding='utf8')+pathlib.Path('app/expression.mjs').read_text(encoding='utf8'))))
main=pathlib.Path('app/main.mjs').read_text(encoding='utf8');cases=set(re.findall(r"case '(\w+)'",main))
extra={'fix:bars','fix:frame','fix:notes','fix:signs','fix:check','bar:0','bar:1','bar:3','splitBar:0','joinBars:0:1','blankAt:0','blankAt:8','dropBars:7:7','restCount:0','lane:1','lane:2','lane:3','laneSelect:0','laneAt:0:0','semi:1','semi:-1','pitch:7','alt:1','dur:1','dur:0.25','dot','triplet','tie','slur','rest','rhythm','strokes','memberPitch','memberSlur','memberTie:0','memberCue:1','tremolo:1','pair','scale:0.5','clearLane','laneShift:1','laneAdd','laneRest','putName:3','kind:note','kind:rest','addNext','chord:3','clearChord','settle:keep','settle:accept','check:1','issue:0','review:0:0','layout:page','layout:reflow','view:source','view:both','view:overlay','flow:scroll','flow:page','turn:1','zoom:1','zoom:0','size:rows:1','size:cols:-1','unit:bar','side:art:above','side:slur:above','tool:pen','mode:text','mode:input','mode:erase','pattern:1','beatPattern:1','figureRepeat:all','trillPitch:0','detail:octave:8','detail:ornament:trill','detail:curve:cresc'}
ops=sorted({k for k in keys|extra|cases if k.split(':')[0] in cases|{'lane','pair','tremolo','strokes','memberTie','memberCue','memberSlur','memberPitch','drum','tuning','laneAdd','laneRest','laneShift','laneSelect','clearLane','rhythm','play','route','tempo','bpm','loop','trillPitch','wedge'}}-{'art','bar','del','detach','dropBars','hot','issue','joinBars','jumpTo','laneAt','map','memoBar','open','organize','splitBar','blankAt','restCount','frames','review','request','peek','delete','trash','recover','purge','republish','recall','retarget','metadata','sync','select','pickBar','usePlan','removeMark','figure','pdf','file','attachHere','receive','muse','eraseCloud'})
MORE="""
K.ops=0;window.alert=()=>{};window.confirm=()=>true;window.prompt=(a,b)=>String(K.answer??b??'1');
K.prep=kind=>{dlg.close();leaveFix();Object.assign(u,{workspace:'correct',layout:'reflow',lane:1,laneIndex:0,rangeId:null,from:null,laneSlur:null,mode:'select',insert:false,route:false,stand:false,standInk:false,picks:null,fix:null,concert:false,flow:'page',pick:null,rehearse:null,palette:true});
 if(c!==K.song){c=K.song;tab='desk';ready=true}c.measures=copy(K.base);c.notes=[];undo=[];redo=[];view=kind==='source'?'source':'overlay';
 if(kind==='rest')c.measures[0].events[0].r=true;
 if(kind==='lane2')u.lane=2;
 if(kind==='chord'){c.measures[0].layers={2:[{...tone(22,8),id:'n-q1',chord:[{id:'n-q2',p:24,a:0}]}]};u.lane=2}
 if(kind==='long'){for(const m of c.measures.slice(2,5)){m.events=[{id:'n-'+crypto.randomUUID(),p:30,d:8,r:true,a:0,art:'',dyn:'',finger:''}]}c.measures[2].restSpan=3}
 if(kind==='page')u.layout='page';if(kind==='fix')enterFix();
 reset(kind==='last'?7:kind==='long'?3:0);if(kind==='range'){u.rangeId=c.bars[0][0].id;goto(1,1)}render(true)};
K.base0=()=>{K.base=copy(c.measures);K.song=c};
K.run=async op=>{let err=null;const old=console.error;const said=[];$('notice').textContent='';
 try{const before=JSON.stringify(c.measures);await Promise.race([act(op).catch(e=>{err=e;}),new Promise(r=>setTimeout(r,1500))]);stop();
  if(!err&&c){render();}}catch(e){err=e}
 const t=(err?.message??'')+' '+$('notice').textContent;const at=(err?.stack||'').split('\\n').slice(1,3).map(l=>l.trim().replace(/http.*\\//,'')).join(' < ');
 let valid='';try{const {validate}=await import('./document.mjs');validate(c)}catch(e){valid=e.message}
 return [t.trim(),at,valid,tab]};
"""
def go(origin,kinds,answer,w=1440,h=900):
    out=[]
    with sync_playwright() as p:
        b=p.chromium.launch(channel='msedge',headless=True);page=b.new_context(viewport=dict(width=w,height=h),service_workers='block').new_page();errs=[]
        page.on('pageerror',lambda e:errs.append(str(e)));page.on('filechooser',lambda f:None)
        page.route('**/*',lambda r:r.continue_() if r.request.url.startswith((origin,'blob:','data:')) else r.abort())
        page.route(origin+'main.mjs',lambda r:r.fulfill(content_type='text/javascript',body=pathlib.Path('dist/main.mjs').read_text(encoding='utf8')+HOOK+MORE))
        page.goto(origin);page.locator('.hit').first.wait_for();page.evaluate('K.recognised()');page.wait_for_timeout(500);page.evaluate('K.base0()')
        page.evaluate('a=>{K.answer=a}',answer)
        for kind in kinds:
            for op in ops:
                try:
                    page.evaluate('k=>K.prep(k)',kind);t,at,valid,tab=page.evaluate('o=>K.run(o)',op)
                except Exception as e:
                    out.append((kind,op,'EVAL '+str(e)[:200],'',''))
                    if 'null' in str(e) or 'closed' in str(e): break
                    continue
                if re.search(r'undefined|null|not a function|Cannot|is not|Failed|NaN|\[object',t) or valid or errs: out.append((kind,op,t[:150],at[:160],valid[:80]+' '+' '.join(errs)[:200]))
                errs.clear()
                if tab!='desk' or op=='library': page.evaluate("K.act('back')")
        b.close()
    return out
if __name__=='__main__':
    server=Server(('127.0.0.1',0),functools.partial(Static,directory='dist'));threading.Thread(target=server.serve_forever,daemon=True).start();o=f'http://127.0.0.1:{server.server_port}/'
    print(len(ops), 'commands')
    failed = False
    with ThreadPoolExecutor(4) as ex:
        for r in ex.map(lambda a:go(o,*a),[(['plain','rest','last'],None),(['lane2','chord','range'],None),(['long','page','source'],None),(['fix','plain'],'あ',390,844)]):
            for x in r:
                failed = True
                print(*x, sep=' | ', flush=True)
    server.shutdown()
    print('FAILED' if failed else 'every command in every state OK')
    sys.exit(failed)
