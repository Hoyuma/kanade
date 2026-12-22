import {indexMusic} from './exchange.mjs';
import {privateNotation} from './score.mjs';

// Studio 4.7.8 may stall while importing <other-notation>. Only recognized,
// hidden Kanade marks are relocated in a detached interchange copy. Unknown
// notations (including contents of unselected parts) stay in the original.
const movable=tag=>tag.matches('part > measure > note > notations > other-notation')&&
 tag.getAttribute('type')==='single'&&tag.getAttribute('print-object')==='no'&&tag.attributes.length===2&&
 tag.childNodes.length===1&&tag.firstChild.nodeType===3&&privateNotation(tag.textContent);
export function studioCopy(raw){
 if(!raw.includes('other-notation'))return {text:raw,moved:0};
 const {doc}=indexMusic(raw);
 const tags=[...doc.querySelectorAll('other-notation')];
 if(!tags.length)return {text:raw,moved:0};
 const unknown=tags.filter(tag=>!movable(tag)).length;
 if(unknown)return {text:raw,moved:0,unknown};
 const seen=new Set();
 for(const tag of tags){
   const parent=tag.parentElement,note=parent.parentElement;
   const element=k=>doc.createElementNS(note.namespaceURI,k);
   if(!seen.has(note)){
     if(note.querySelector(':scope > play > other-play[type="kanade-notation"]'))return {text:raw,moved:0,unknown:1};
     seen.add(note);
   }
   let play=note.querySelector(':scope > play');
   if(!play){play=element('play');note.insertBefore(play,note.querySelector(':scope > listen'))}
   const other=element('other-play');
   other.setAttribute('type','kanade-notation');other.textContent=tag.textContent;
   play.append(other);
   tag.remove();
   if(!parent.childNodes.length&&!parent.attributes.length)parent.remove();
 }
 const text=new XMLSerializer().serializeToString(doc).replace(/^<\?xml\s+[^?]*\?>/i,'');
 if(!indexMusic(text).doc.documentElement.isEqualNode(doc.documentElement))
   throw Error('Studio用コピーの注記を照合できません');
 return {text,moved:tags.length};
}
