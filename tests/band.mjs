// A made-up march for full band: everything the page has to cope with, and no
// one's music. Transposing parts, two voices, brackets, long rests, changes of
// key and metre, percussion, ties over bar lines.
import {instruments} from '../engine/library.mjs';
import {nameOf} from '../engine/notation.mjs';
export const bandParts=['pic','fl1 inst=fl name=第1フルート','fl2 inst=fl name=第2フルート','ob1 inst=ob name=第1オーボエ','ob2 inst=ob name=第2オーボエ','bn1 inst=bn name=第1ファゴット','bn2 inst=bn name=第2ファゴット','ecl','cl1 inst=cl name=第1クラリネット','cl2 inst=cl name=第2クラリネット','cl3 inst=cl name=第3クラリネット','acl','bcl','cbcl','as1 inst=asax name=第1アルトサックス','as2 inst=asax name=第2アルトサックス','tsax','bsax','tp1 inst=tp name=第1トランペット','tp2 inst=tp name=第2トランペット','tp3 inst=tp name=第3トランペット','hn1 inst=hn name=第1ホルン','hn2 inst=hn name=第2ホルン','hn3 inst=hn name=第3ホルン','hn4 inst=hn name=第4ホルン','tb1 inst=tb name=第1トロンボーン','tb2 inst=tb name=第2トロンボーン','tb3 inst=tb name=第3トロンボーン','euph1 inst=euph name=第1ユーフォニアム','euph2 inst=euph name=第2ユーフォニアム pitch=Bb8 clef=g','tu','cb','timp','pc1 inst=perc name=小太鼓・大太鼓','pc2 inst=perc name=シンバル','glock','vib'];
export function band(){
 const meters=b=>b>=33&&b<49?3:b>=49&&b<57?'6/8':b>=57&&b<59?'7/8':4,shift=b=>b<33?-2:b<57?1:5,chords=[[0,4,7],[5,9,12],[7,11,14],[0,4,7],[9,12,16],[2,5,9],[7,11,14],[0,4,7]],scale=[0,2,4,5,7,9,11];
 const head='title 見本のマーチ\nby 合成した見本\nkey Bb\nkey 33 Db\nkey 57 F\nmeter 1 4/4\nmeter 33 3/4\nmeter 49 6/8\nmeter 57 7/8\nmeter 59 4/4\ntempo 1 120 Tempo di marcia\ntempo 31-32 120>96\ntempo 33 96 Meno mosso\ntempo 49 126\ntempo 59 132\ntempo 70-72 132>100\nbars 72\nsection 1-4 序奏\nsection 5-16 第1主題\nsection 17-32 第2主題\nsection 33-48 中間部\nsection 49-58 経過\nsection 59-72 再現\n'+bandParts.map(p=>'part '+p).join('\n');
 const out=[head];
 for(const def of bandParts){
   const id=def.split(' ')[0],inst=/inst=(\w+)/.exec(def)?.[1]??id,d=instruments[inst],n=+(/\d$/.exec(id)?.[0]??1),lo=d.range[0]+3,hi=d.range[1]-3,mid=(lo+hi)/2+(['pic','glock','ecl'].includes(inst)?0:3);
   const put=(pc,near=mid)=>{let m=60+pc;while(m<near-6)m+=12;while(m>near+6)m-=12;while(m<lo)m+=12;while(m>hi)m-=12;return nameOf(m,true)},tone=(b,k)=>chords[(b-1)%8][((k%3)+3)%3]+shift(b),step=(b,k)=>shift(b)+scale[((k%7)+7)%7],cells=[],low=[];
   const tune=['fl','ob','ecl','cl','pic','glock'].includes(inst)&&n===1||id==='tp1'||id==='as1',bass=['tu','cb','bsax','bcl','cbcl','bn'].includes(inst),after=['hn','tp','tb','acl'].includes(inst)||id==='as2';
   for(let b=1;b<=72;b++){
     const m=meters(b),t=(k,near)=>put(tone(b,k),near),s=(k,near)=>put(step(b,k),near),sil=m===4?'r:1':m===3?'r:2.':m==='6/8'?'r:2.':'r:2..';let c;
     if(d.strokes){const z=id==='pc1';c=m===4?(z?(b%8===0?'sd:16! sd sd sd sd:8 sd sd:8(3) sd sd [bd sd]:4':'bd:4 [bd sd]:8! sd bd:4 sd:8 sd'):b%8===1?'crash:4! r:4 r:2':b%8===0?'swell:1':'r:1'):m===3?(z&&b%4===1?'tri:4 r:2':sil):m==='6/8'?(z?'bd:4. sd:8 sd sd':sil):z?'bd:4 bd sd:8 sd sd':sil}
     else if(inst==='timp')c=m===4&&(b<5||b>58||b%8===0)?(b%8===0?'{roll f} '+t(0,43)+':1':'{sus} '+t(0,43)+':4 r '+t(2,43)+':4 r'):sil;
     else if(m===4&&b>=17&&b<33&&!bass&&!after&&!['euph','cl','tsax'].includes(inst))c=inst==='pic'||b<21&&b!==20?sil:tune?'{stac} r:8 '+s(b)+':16 '+s(b+1)+' '+s(b+2)+':8 '+s(b+3)+' r:2':sil;
     else if(m===4&&tune)c=['{leg}'+s(b)+':4. '+s(b+1)+':8 '+s(b+2)+':4 '+s(b+4),s(b+4)+':2~ '+s(b+4)+':8 '+s(b+3)+' '+s(b+2)+' '+s(b+1),'{sus}'+s(b)+':8(3)! '+s(b+1)+' '+s(b+2)+" "+s(b+3)+":4' "+s(b+4)+':16 '+s(b+3)+' '+s(b+2)+' '+s(b+1)+' '+s(b)+':8. '+s(b+1)+':16',inst==='cl'||inst==='fl'?s(b)+':16(5) '+[1,2,3,4].map(k=>s(b+k)).join(' ')+' '+s(b+5)+':4_ '+s(b+2)+':4(3) '+s(b+1)+' '+s(b):s(b+2)+':2. r:4'][b%4];
     else if(m===4&&bass)c='{sus} '+t(0)+":4' r "+t(2)+":4' r";
     else if(m===4&&after)c=n===1&&id!=='tb1'&&b%4===0?'r:8 '+t(n)+':4 '+t(n+1)+':4 '+t(n)+':8 '+t(n+1)+':4':"r:8 "+t(n)+":8' r "+t(n)+"' r "+t(n)+"' "+t(n)+"' "+t(n)+"'";
     else if(m===4)c=['{leg} '+t(1)+':2 '+t(2),s(b+1)+':4. '+s(b+2)+':8 '+s(b+3)+':2',t(2)+':1<>',s(b)+':4 '+s(b+1)+' '+s(b+2)+' r'][b%4];
     else if(m===3)c=inst==='euph'||inst==='cl'&&n===1||inst==='bn'?['{leg} '+s(b)+':2 '+s(b+2)+':4',s(b+1)+':4.& '+s(b+2)+':8& '+s(b+3)+':4',s(b+4)+':2.~',s(b+4+(b%4===0?-1:0))+':2.'][(b-33)%4]:inst==='vib'?'['+t(0)+' '+t(1)+' '+t(2)+']:2.':inst==='cb'?'{pizz} '+t(0)+':4 r:2':inst==='hn'&&b>40?t(n)+':2.':sil;
     else if(m==='6/8')c=bass||inst==='timp'?t(0)+':4. '+t(2)+':4.':tune?s(b)+':8 '+s(b+1)+' '+s(b+2)+' '+s(b+3)+':4 '+s(b+2)+':8':b%2?t(n)+':4 r:8 '+t(n)+':4 r:8':t(n)+':2.';
     else c=bass?t(0)+':4 '+t(0)+':4 '+t(2)+':4.':tune?s(b)+':8 '+s(b+1)+' '+s(b+2)+' '+s(b+3)+' '+s(b+4)+':8 '+s(b+2)+' '+s(b):t(n)+':4! '+t(n)+':4! '+t(n)+':4.!';
     if(b===1)c='{'+(tune?'f':'mf')+'}'+c;if(b===5)c='{mp}'+c;if(b===13)c='{<}'+c;if(b===16)c='{f}'+c;if(b===17)c='{p}'+c;if(b===33)c='{pp}'+c;if(b===41)c='{<}'+c;if(b===45)c='{mf}'+c;if(b===47)c='{>}'+c;if(b===49)c='{f}'+c;if(b===59)c='{ff}'+c;if(b===71)c='{>}'+c;if(b===72)c='{p}'+c;
     cells.push(c);
     if(inst==='tsax'||id==='hn1'||id==='euph1')low.push(m===4&&b>=59&&b<67?put(tone(b,0),mid-9)+':2 '+put(tone(b,2),mid-9)+':2':sil);
   }
   out.push('@'+id+' 1 '+cells.join(' | '));if(low.length)out.push('@'+id+'/2 1 '+low.join(' | '));
 }
 return out.join('\n');
}
