import {validCount} from './route.mjs';

// Count words belong to a physical repeat ending, independent of the
// selected voice. Never turn an ambiguous number of extra passes into a total.
const normalize=t=>t.normalize('NFKC').trim().replace(/\s+/gu,' ');
const total=/^(?:[×x]\s*(\d+)|(\d+)\s*(?:[x×]|times|volte)|(?:合計\s*)?(\d+)\s*回)$/iu;
// Studio exports the printed instruction but can drop after-jump. Keep
// both, and reject disagreement rather than silently changing the route.
export const repeatLabel=m=>'×'+m.repeatEnd+(m.repeatAfterJump==null?'':' (D.C./D.S.後は'+(m.repeatAfterJump?'反復':'省略')+')');
const marked=/^×(\d+) \(D\.C\.\/D\.S\.後は(反復|省略)\)$/u;
export function countLabel(text){
 const s=normalize(text);
 return total.test(s)||/(?:[×x]\s*\d|\d\s*(?:[×x]|(?:(?:more|additional|extra)\s+)?times?\b|volte\b|回)|(?:追加|もう|あと|合計)\s*\d)/iu.test(s);
}
export function readRepeat(m){
 const all=[...m.querySelectorAll(':scope > barline > repeat')];
 const start=all.find(e=>e.getAttribute('direction')==='forward');
 const end=all.find(e=>e.getAttribute('direction')==='backward');
 const fail=()=>{throw Error('第'+m.getAttribute('number')+'小節　反復線と初回を含む合計回数を確認してください')};
 if(all.length!==Number(!!start)+Number(!!end)||start?.hasAttribute('times')||start?.hasAttribute('after-jump'))fail();
 // Mid-bar repeats require splitting the bar and moving note anchors.
 if(start&&start.parentElement.hasAttribute('location')&&start.parentElement.getAttribute('location')!=='left'||
    end&&end.parentElement.hasAttribute('location')&&end.parentElement.getAttribute('location')!=='right')fail();
 const printed=new Set(),attrs={repeatStart:!!start,repeatEnd:0};
 if(!end)return {printed,attrs};
 let count;
 if(end.hasAttribute('times')){
   const value=end.getAttribute('times').trim();
   if(!/^\+?\d+$/.test(value)||!validCount(count=Number(value)))fail();
 }
 if(end.hasAttribute('after-jump')){
   const value=end.getAttribute('after-jump');
   if(!['yes','no'].includes(value)||m.querySelector('barline > ending'))fail();
   attrs.repeatAfterJump=value==='yes';
 }
 for(const d of m.querySelectorAll(':scope > direction')){
   if(d.querySelector('other-play[type="kanade-literal"],other-play[type="kanade-direction"]'))continue;
   const words=[...d.querySelectorAll('direction-type > words')];
   const text=normalize(words.map(w=>w.textContent).join(''));
   if(!countLabel(text))continue;
   const mark=marked.exec(text);
   if(mark){
     const replay=mark[2]==='反復';
     if(m.querySelector('barline > ending')||attrs.repeatAfterJump!=null&&attrs.repeatAfterJump!==replay)fail();
     attrs.repeatAfterJump=replay;
   }
   const parts=mark||total.exec(text);
   if(!parts)fail();
   const n=Number(parts[1]??parts[2]??parts[3]);
   if(!validCount(n)||count!=null&&n!==count)fail();
   count=n;printed.add(d);
 }
 attrs.repeatEnd=count??2;
 return {printed,attrs,end};
}
