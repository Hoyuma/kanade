// Physical ranges are leaves. Repeated subtrees share one copy of their
// children. Both the list and the player address the same visit offsets.
export function compoundIndex(bars,blocks,targets,fail){
 const checked=n=>{
   if(!Number.isSafeInteger(n))throw Error('演奏順の小節数が安全に扱える上限を超えます');
   return n;
 };
 const concat=(items,count=1,pass=0,of=0)=>{
   let width=0,height=0;
   const children=items.map(node=>{
     const child={node,x:width,y:height};
     width=checked(width+node.length);height=checked(height+node.rows);
     return child;
   });
   const fold=count>1&&items.length===1&&items[0].leaf&&!items[0].marked;
   return {children,width,height,count,pass,of,fold,first:items[0]?.first,last:items.at(-1)?.last,length:checked(width*count),rows:fold?1:checked(height*count)};
 };
 function build(start,end,once,owner){
   const nodes=[];
   for(let i=start;i<=end;){
     const block=blocks.get(i);
     if(block&&block!==owner){
       if((block.last??block.to)>end)fail(i,'反復範囲が交差しています');
       const main=build(i,(block.split??block.to+1)-1,once,block);
       const single=once&&!block.replay;
       if(!block.choices)nodes.push(single?concat(main,1,1,1):concat(main,block.count));
       else{
         const branches=new Map(),common=concat(main);
         for(let n=single?block.count:1;n<=block.count;n++){
           const branch=block.choices.get(n);
           if(!branches.has(branch))branches.set(branch,concat(build(branch.from,branch.to,once,block)));
           nodes.push(concat([common,branches.get(branch)].filter(node=>node.length),1,single?1:n,single?1:block.count));
         }
       }
       i=(block.last??block.to)+1;
     }else{
       const index=i++,marked=!!bars[index].signs;
       if(!marked)while(i<=end&&!blocks.has(i)&&!bars[i].signs)i++;
       nodes.push({leaf:true,index,first:index,last:i-1,marked,length:i-index,rows:1});
     }
   }
   return nodes.filter(n=>n.length);
 }
 const tree=once=>concat(build(0,bars.length-1,once));
 // Return a whole display row, whether the query used row or visit units.
 function locate(root,pos,byRow=false){
   let x=0,y=0,pass=1,count=1,outerFinal=true,node=root;
   while(!node.leaf){
     const round=node.fold?0:Math.floor((pos-(byRow?y:x))/(byRow?node.height:node.width));
     x+=round*node.width;y+=round*node.height;
     const parentFinal=outerFinal;
     if(node.count>1||node.of){
       pass=node.pass||round+1;count=node.of||node.count;
       outerFinal&&=pass===count;
     }
     if(node.fold){
       const index=node.children[0].node.index;
       return {index,end:index+node.width-1,x,y,pass:1,count,times:count,outerFinal:false,parentFinal};
     }
     const a=node.children;
     let lo=0,hi=a.length;
     while(lo+1<hi){
       const mid=Math.floor((lo+hi)/2),v=a[mid];
       if((byRow?y+v.y:x+v.x)<=pos)lo=mid;else hi=mid;
     }
     x+=a[lo].x;y+=a[lo].y;node=a[lo].node;
   }
   return {index:node.index,end:node.index+node.length-1,x,y,pass,count,times:1,outerFinal};
 }
 // Find an actual visit, not a printed number. Final-only is used for
 // jump instructions: an earlier pass may contain the same printed sign.
 function find(root,index,from=0,finalOnly=false){
   const absent=new Set();
   function visit(node,offset){
     if(offset+node.length<=from||absent.has(node))return -1;
     if(node.leaf&&typeof index==='function'){
       for(let i=Math.max(0,from-offset);i<node.length;i++)if(index(bars[node.index+i]))return offset+i;
       return -1;
     }
     if(node.leaf)return index>=node.index&&index<node.index+node.length&&offset+index-node.index>=from?offset+index-node.index:-1;
     if(finalOnly&&node.of&&node.pass!==node.of)return -1;
     const start=finalOnly?node.count-1:Math.max(0,Math.floor((from-offset)/node.width));
     // A partial pass and at most one complete pass suffice.
     const rounds=offset+start*node.width<from?2:1;
     for(let n=start;n<Math.min(start+rounds,node.count);n++){
       for(const child of node.children){
         const result=visit(child.node,offset+n*node.width+child.x);
         if(result>=0)return result;
       }
     }
     if(offset>=from)absent.add(node);
     return -1;
   }
   return visit(root,0);
 }
 const full=tree(false),legs=[],used=new Set();
 const exits=bars.flatMap((m,i)=>m.signs?[i]:[]);
 let root=full,once,from=0,jumped=false,mode,length=0,rowCount=0;
 while(from<root.length){
   let end=root.length,action=-1;
   for(const i of exits){
     const s=bars[i].signs;
     const stop=jumped&&((s.fine&&(!mode||mode==='fine'))||(s.tocoda&&(!mode||mode==='coda')));
     const jump=(s.dacapo||s.dalsegno)&&!used.has(i);
     if(!stop&&!jump)continue;
     const pos=find(root,i,from,!stop);
     if(pos>=0&&pos<end){end=pos+1;action=i}
   }
   const y=locate(root,from).y,extent=locate(root,end-1).y-y+1;
   legs.push({root,from,end,y,offset:length,row:rowCount,jumped});
   length=checked(length+end-from);rowCount=checked(rowCount+extent);
   if(action<0)break;
   const s=bars[action].signs;
   if(s.fine){mode=null;break}
   if(s.tocoda){
     mode='plain';from=find(root,targets.get('coda'+s.tocoda));
     if(from<0)fail(action,'コーダが演奏範囲外です');
   }else{
     if(mode==='fine'||mode==='coda')fail(action,'移動先の終止条件より前に別のジャンプがあります');
     used.add(action);jumped=true;mode=bars[action].jumpMode;
     const dest=s.dalsegno?targets.get('segno'+s.dalsegno):0;
     if(dest>=action)fail(action,'ジャンプが循環します');
     root=once??=tree(true);
     from=find(root,dest);
     if(from<0)fail(action,'戻り先が演奏範囲外です');
   }
 }
 if(mode==='fine'||mode==='coda')fail(bars.length-1,mode==='fine'?'Fine に到達できません':'To Coda に到達できません');
 function row(n){
   const leg=legs.findLast(l=>l.row<=n),r=locate(leg.root,n-leg.row+leg.y,true);
   return {offset:leg.offset+r.x-leg.from,index:r.index,end:r.end,pass:r.pass,count:r.count,
     times:r.times,outerFinal:r.outerFinal,measure:bars[r.index],jumped:leg.jumped};
 }
 const rows={length:rowCount,at:row,slice(a,b){
   return Array.from({length:Math.max(0,Math.min(b,rowCount)-a)},(_,i)=>row(a+i));
 }};
 function at(n){
   if(!Number.isSafeInteger(n)||n<0||n>=length)return;
   const l=legs.findLast(l=>l.offset<=n),pos=n-l.offset+l.from,r=locate(l.root,pos);
   const width=r.end-r.index+1,index=r.index+(pos-r.x)%width;
   const pass=r.pass+Math.floor((pos-r.x)/width);
   return {index,measure:bars[index],pass,count:r.count,jumped:l.jumped,
     outerFinal:r.times===1?r.outerFinal:r.parentFinal&&pass===r.count};
 }
 function prefix(n){
   const result=[],completed=new Map();
   // Tempo is restored at the beginning of a repeated block. Keep the
   // first complete pass and any partial passes either side of it.
   function collect(node,a,b){
     if(a>=b)return;
     const full=a===0&&b===node.length;
     // The common part of alternate endings may itself contain thousands
     // of repeats. A backward edge restores the first entrance state, so
     // the exit of that entire shared subtree can be reused as well.
     if(full&&completed.has(node)&&result.at(-1).index>=node.first){
       const restore=completed.get(node);
       if(restore!==result.length-1&&result.at(-1).restore!==restore)
         result.push({index:node.last,measure:bars[node.last],restore});
       return;
     }
     if(node.leaf){
       for(let j=a;j<b;j++)result.push({index:node.index+j,measure:bars[node.index+j]});
       if(full&&!completed.has(node))completed.set(node,result.length-1);
       return;
     }
     const first=Math.floor(a/node.width),last=Math.floor((b-1)/node.width);
     const passes=[first];
     if(first<last&&a%node.width&&first+1<last)passes.push(first+1);
     if(first<last&&(b%node.width||a%node.width&&first+1===last))passes.push(last);
     for(const k of passes){
       for(const {node:child,x} of node.children){
         const start=k*node.width+x;
         collect(child,Math.max(0,a-start),Math.min(child.length,b-start));
       }
     }
     if(full&&!completed.has(node))completed.set(node,result.length-1);
   }
   for(const l of legs){
     if(l.offset>=n)break;
     collect(l.root,l.from,Math.min(l.end,l.from+n-l.offset));
   }
   return result;
 }
 // Count appearances in a prefix, sharing totals for repeated subtrees.
 // Search within each leg so a return to Segno is counted separately.
 function occurrence(index,n){
   const totals=new Map();
   function count(node,size){
     if(size<=0)return 0;
     if(node.leaf)return +(index>=node.index&&index-node.index<size);
     if(size===node.length&&totals.has(node))return totals.get(node);
     const rounds=Math.floor(size/node.width),tail=size%node.width;
     let value=0;
     for(const {node:child,x} of node.children){
       if(rounds)value+=rounds*count(child,child.length);
       if(x<tail)value+=count(child,Math.min(tail-x,child.length));
       else if(!rounds)break;
     }
     if(size===node.length)totals.set(node,value);
     return value;
   }
   for(const l of legs){
     const before=count(l.root,l.from),available=count(l.root,l.end)-before;
     if(n>available){n-=available;continue}
     let lo=l.from,hi=l.end;
     while(lo+1<hi){
       const mid=lo+Math.floor((hi-lo)/2);
       if(count(l.root,mid)-before<n)lo=mid;else hi=mid;
     }
     return l.offset+(lo-l.from);
   }
   return -1;
 }
 return {length,rows,at,prefix,occurrence,first:id=>next(m=>m.id===id,0),next};
 function next(match,start){
   for(const l of legs){
     const from=l.from+Math.max(0,start-l.offset);
     if(from>=l.end)continue;
     const pos=find(l.root,match,from);
     if(pos>=0&&pos<l.end)return l.offset+pos-l.from;
   }
   return -1;
 }
}
