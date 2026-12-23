import {time, sum} from './model.mjs';

// Page coordinates are normalized after PDF rotation. A measure may span pages.
export function region(box, origin='manual', order=0) {
  const {page,x,y,w,h}=box;
  const staffSpace=box.staffSpace ?? h/14;
  return {page,x,y,w,h,order,origin,manual:origin==='manual',
    staffTop:box.staffTop ?? y+5*staffSpace, staffSpace};
}

export function fragments(regions) {
  const total=regions.reduce((t,r)=>t+r.w,0);
  let offset=0;
  return regions.map(r=>{
    const start=offset/total;
    offset+=r.w;
    return {region:r,start,end:offset/total};
  });
}

function project({region:r,start,end},{u,v}) {
  return {page:r.page,x:r.x+r.w*(u-start)/(end-start),y:r.staffTop+v*r.staffSpace};
}

export function onPage(regions,{u,v}) {
  const parts=fragments(regions);
  const part=parts.find(p=>u<p.end) ?? parts.at(-1);
  return part ? project(part,{u,v}) : null;
}

export function fromPage(regions,{page,x,y}) {
  for (const {region:r,start,end} of fragments(regions)) {
    if (r.page===page && x>=r.x && x<=r.x+r.w && y>=r.y && y<=r.y+r.h)
      return {u:start+(x-r.x)/r.w*(end-start),v:(y-r.staffTop)/r.staffSpace};
  }
  return null;
}

// Positions learned from the scan stay useful while the notes do. When added
// events would be squeezed between two of them, the bar is spaced by its rhythm.
export function spaced(events){
  if(events.length<2||events.every(n=>n.u==null)||events.every(n=>n.u!=null))return events;
  const at=events.map((_,j)=>place(events,j).u),room=.22/events.length;
  const tight=events.some((n,j)=>n.u==null&&(at[j]-(j?at[j-1]:0)<(j?room:room/2)||(j+1<events.length?at[j+1]-at[j]<room:1-at[j]<room/2)));
  return tight?events.map(({u,...n})=>n):events;
}
// The one estimate of where an event stands. Drawing, writing, pictures for the
// AI and cuts all use it, so that they never disagree.
export function notePoint(events,j,bass,base=bass?18:30) {
  const n=events[j],{u,estimated}=place(spaced(events),j);
  return {u,v:n.r?2:4-(n.p-base)/2,estimated};
}
/** The same estimate at any time of the bar, for the other voices. */
export function timeAxis(events) {
  const list=spaced(events),total=sum(events);
  if(list.every(n=>n.u==null))return t=>.08+.84*t/total;
  const knots=[];let t=0;
  for(const [j,n] of list.entries()){knots.push([t,place(list,j).u]);t+=time(n)}
  knots.push([total,Math.min(1,knots.at(-1)[1]+(1-knots.at(-1)[1])*.98)]);
  return t=>{
    const k=Math.max(0,knots.findLastIndex(([at])=>at<=t+1e-9)),[a,x]=knots[k],[b,y]=knots[k+1]??knots[k];
    return b>a?x+(y-x)*(t-a)/(b-a):x;
  };
}
function place(events,j) {
  const n=events[j];
  let u=n.u;
  if (u==null) {
    // Interpolate in rhythm space between known anchors, keeping hit areas ordered.
    let left=j-1,right=j+1;
    while (left>=0 && events[left].u==null) left--;
    while (right<events.length && events[right].u==null) right++;
    const beat=k=>sum(events.slice(0,k))+.54*time(events[k]);
    const from=left<0?0:beat(left),to=right===events.length?sum(events):beat(right);
    const start=events[left]?.u??0,end=events[right]?.u??1;
    u=start+(beat(j)-from)/(to-from)*(end-start);
  }
  return {u,estimated:n.u==null};
}

// Stored coordinates divide a measure by normalized page width. Reflow
// divides it by staff-space width, which can vary across page breaks.
export function reflowFragments(regions,widths,total){
  let offset=0;
  return fragments(regions).map(({region,start:u0,end:u1},k)=>{
    const start=offset/total;
    offset+=widths[k];
    return {region,start,end:offset/total,u0,u1};
  });
}
function convert(parts,value,from,to,low,high){
  if(!parts||parts.length<2||value<=0||value>=1)return value;
  const p=parts.find(p=>value<p[to])??parts.at(-1);
  return p[low]+(value-p[from])*(p[high]-p[low])/(p[to]-p[from]);
}
export const storedU=(bar,x)=>convert(bar.parts,(x-bar.left)/bar.width,'start','end','u0','u1');
export const inRow=(bar,line,{u,v})=>[
  bar.left+bar.width*convert(bar.parts,u,'u0','u1','start','end'),line-40+10*v
];
export const rowPoint=p=>({u:Math.min(1,Math.max(0,p.musicX>=0?p.musicX:p.x)),v:4+p.y/10});

// Interpolate even when a fast pointer skips entire measures. Reverse strokes
// cross at 0 → 1. Each result can then reflow independently.
export function splitStroke(measures,points) {
  const segments=[];
  let last;
  function start(at,p) {
    segments.push({measureId:measures[at].id,points:[p]});
  }
  for (const {at,u,v} of points) {
    if (!last) start(at,{u,v});
    else {
      const dir=Math.sign(at-last.at), edge=dir>0?1:0;
      const distance=at-last.at+u-last.u;
      for (let i=last.at;i!==at;i+=dir) {
        const fraction=distance ? (i-last.at+edge-last.u)/distance : .5;
        const y=last.v+(v-last.v)*fraction;
        segments.at(-1).points.push({u:edge,v:y});
        start(i+dir,{u:1-edge,v:y});
      }
      segments.at(-1).points.push({u,v});
    }
    last={at,u,v};
  }
  return segments;
}


// Split at region boundaries before projecting, so a stroke never draws
// diagonally from one system to the next, even on the same page.
export function pageStroke(regions,points) {
  const parts=fragments(regions),paths=[];
  if (!parts.length || !points.length) return paths;
  const index=u=>u===1 ? parts.length-1 : parts.findIndex(p=>u<p.end);
  let last=points[0],i=index(last.u);
  paths.push([project(parts[i],last)]);
  for (const p of points.slice(1)) {
    const next=index(p.u),dir=Math.sign(next-i);
    while (i!==next) {
      const u=dir===1?parts[i].end:parts[i].start;
      const edge={u,v:last.v+(p.v-last.v)*(u-last.u)/(p.u-last.u)};
      paths.at(-1).push(project(parts[i],edge));
      i+=dir;
      paths.push([project(parts[i],edge)]);
    }
    paths.at(-1).push(project(parts[i],p));
    last=p;
  }
  return paths;
}
