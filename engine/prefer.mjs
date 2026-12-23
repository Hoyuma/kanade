// Learning one listener's taste from "this one or that one". The best value of
// each setting is a hidden point; answers move it. Bayesian logistic fit of a
// bowl per setting, after preferential optimisation (González et al. 2017) but
// with few settings, since each answer costs the listener half a minute.
import {settings} from './express.mjs';
import {random} from './dsp.mjs';
export const asked={spread:[2,45],lead:[-5,30],legato:[.4,2],phrase:[0,2.6],final:[0,2.4],rubato:[0,1.8]};
const keys=Object.keys(asked),sigmoid=x=>1/(1+Math.exp(-x));
export const scaled=(k,v)=>2*(v-asked[k][0])/(asked[k][1]-asked[k][0])-1,plainValue=(k,z)=>{const [lo,hi]=asked[k],v=lo+(Math.max(-1,Math.min(1,z))+1)/2*(hi-lo);return Math.round(v*(hi>9?1:100))/(hi>9?1:100)};
const start=k=>scaled(k,settings[k].value);
/** answers: {a:{key:value}, b:{…}, pick:'a'|'b'|'same'|'neither'}. */
export function learn(answers){
 // Utility of z for one setting: 2·c·m·z − c·z², c kept positive; prior m = today's value.
 const out={};
 for(const k of keys){
   const own=answers.filter(x=>x.pick!=='neither'&&x.a[k]!=null&&x.b[k]!=null&&x.a[k]!==x.b[k]).map(x=>[scaled(k,x.a[k]),scaled(k,x.b[k]),x.pick==='a'?1:x.pick==='b'?0:.5]);let sum=0,mean=0,sq=0;const grid=[];
   for(let m=-1;m<=1.0001;m+=.05)for(const c of [.8,2,5]){let l=-((m-start(k))**2)/(2*.55**2);for(const [p,q,y] of own){const u=c*((q-m)**2-(p-m)**2),s=sigmoid(u)*.94+.03;l+=y*Math.log(s)+(1-y)*Math.log(1-s)}grid.push([m,l])}
   const top=Math.max(...grid.map(g=>g[1]));for(const [m,l] of grid){const w=Math.exp(l-top);sum+=w;mean+=w*m;sq+=w*m*m}mean/=sum;const sd=Math.sqrt(Math.max(0,sq/sum-mean*mean));
   if(!own.length)mean=start(k); // nothing was asked: nothing moves
   out[k]={value:own.length?plainValue(k,mean):settings[k].value,z:mean,sd,sure:Math.max(0,1-sd/.45),answers:own.length};
 }
 // The same question asked twice, sides changed: how steady the answers are.
 const seen=new Map();let twice=0,agree=0;for(const x of answers){const key=[JSON.stringify(x.a),JSON.stringify(x.b)].sort().join();const win=x.pick==='a'?JSON.stringify(x.a):x.pick==='b'?JSON.stringify(x.b):x.pick;if(seen.has(key)){twice++;if(seen.get(key)===win)agree++}else seen.set(key,win)}
 return {settings:out,count:answers.length,steady:twice?agree/twice:null};
}
/** The next pair: the setting known least, two values around what is believed. */
export function nextPair(answers,seed=answers.length+1){
 const r=random(seed*7919),t=learn(answers).settings;
 if(answers.length>=5&&answers.length%6===5){const x=answers[Math.floor(r()*answers.length)];if(x.pick!=='neither')return {key:x.key,a:x.b,b:x.a,again:true}}
 const k=keys.map(k=>[k,t[k].sd*(1+r()*.25)]).sort((x,y)=>y[1]-x[1])[0][0],half=Math.max(.22,Math.min(.6,t[k].sd*1.1)),mid=Math.max(-1+half,Math.min(1-half,t[k].z)),base=Object.fromEntries(keys.map(k=>[k,t[k].value]));
 const two=[{...base,[k]:plainValue(k,mid-half)},{...base,[k]:plainValue(k,mid+half)}];if(r()<.5)two.reverse();return {key:k,a:two[0],b:two[1]};
}
/** The line that puts what was learned into a piece. */
export const tasteLine=(answers,bars)=>{const t=learn(answers).settings,v=Object.entries(t).filter(([,x])=>x.answers>=2&&x.sure>.25);return v.length?'play 1-'+bars+' '+v.map(([k,x])=>k+'='+x.value).join(' '):null};
