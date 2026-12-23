// Small pictures of single measures for the windows that change them.
import {layout,system} from './system.mjs';
import {printedBars} from './multirest.mjs';
import {hydrate,finishEdit} from './document.mjs';

/** One measure as an image. Notes answer to `attr` instead of page commands. */
export function measureView(score,i,{attr='data-none',at=-1,prefix=true}={}){
 const g=layout(score,[i],1,{prefix,printed:printedBars(score)});
 return system(score,g,at<0?-1:i,at).replaceAll('data-do="',attr+'="');
}
/** Try a change on a copy with the checks of a real edit. */
export function trial(c,change){
 const next=hydrate(structuredClone({...c})),before=structuredClone({measures:c.measures,notes:c.notes,bass:c.bass});
 try{const value=change(next);finishEdit(next,before);return {next,value}}
 catch(e){return {error:e.message}}
}
/** The smallest box around frames that share a page. */
export function around(regions,pad=.12){
 const list=regions.filter(r=>r.page===regions[0].page);
 const x=Math.min(...list.map(r=>r.x)),y=Math.min(...list.map(r=>r.y)),w=Math.max(...list.map(r=>r.x+r.w))-x,h=Math.max(...list.map(r=>r.y+r.h))-y;
 const px=w*pad,x0=Math.max(0,x-px),x1=Math.min(1,x+w+px);
 return {box:{page:regions[0].page,x:x0,y,w:x1-x0,h},left:(x-x0)/(x1-x0),width:w/(x1-x0)};
}
