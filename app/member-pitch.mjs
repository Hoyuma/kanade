import {alterations,members,matchesTone,tieOK} from './model.mjs';

// A tie can move between the first and an additional chord tone. Follow
// its written pitch, including the accidental, before changing any pitch.
export function memberChain(rows,current,index){
 const all=rows.flat(),at=all.indexOf(current),tone=members(current)[index];
 if(at<0||!tone||current.r||tone.drum!=null||!Number.isInteger(index))
   throw Error('音高のある構成音を選択してください');
 const find=n=>n===current?tone:members(n).find(t=>matchesTone(t,tone));
 let first=at,last=at;
 while(first>0&&find(all[first-1])?.tie){
   if(!tieOK(all[first-1],all[first],tone))throw Error('タイの始点を確認してください');
   first--;
 }
 while(find(all[last])?.tie){
   if(!tieOK(all[last],all[last+1],tone))throw Error('タイの終点を確認してください');
   last++;
 }
 return all.slice(first,last+1).map(n=>({n,t:find(n)}));
}

export function changeMember(rows,current,index,p,a,includeTies){
 if(!Number.isInteger(p)||p<7||p>56||!alterations.includes(a))throw Error('音域と臨時記号を確認してください');
 const chain=memberChain(rows,current,index);
 if(chain.length>1&&!includeTies)throw Error('タイでつないだ音をまとめて変更するか、先にタイを解除してください');
 if(chain.some(({n,t})=>members(n).some(other=>other!==t&&other.p===p&&other.a===a)))
   throw Error('同じ和音の構成音と重なります');
 for(const {n,t} of chain){
   if(t.p===p&&t.a===a)continue;
   t.p=p;t.a=a;n.manual=true;
 }
}
