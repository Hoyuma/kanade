import test from 'node:test';
import assert from 'node:assert/strict';
import {anchor,spot,choose} from '../app/card.mjs';
import {stays,swaps,menuOf} from '../app/menus.mjs';

const box=(left,top,w,h)=>({left,top,right:left+w,bottom:top+h});
const hit=(a,b)=>Math.min(a.right,b.right)>Math.max(a.left,b.left)&&Math.min(a.bottom,b.bottom)>Math.max(a.top,b.top);
test('a moved card keeps its distance from the nearer sides and stays inside',()=>{
 const big={w:1500,h:850};
 for(const [left,top] of [[40,60],[1090,60],[40,560],[1090,560]]){
   const p=anchor(left,top,390,240,big);
   assert.deepEqual(spot(p,390,240,big),[left,top]);
   for(const r of [{w:700,h:500},{w:420,h:300},{w:300,h:200}]){
     const [x,y]=spot(p,390,240,r);
     assert.ok(x>=8&&y>=8);
     if(r.w>406)assert.ok(x+390<=r.w-8);
     if(r.h>256)assert.ok(y+240<=r.h-8);
   }
   // The stored place is not lost by a small window.
   assert.deepEqual(spot(p,390,240,big),[left,top]);
 }
});
test('the first place hides no music beside narrow systems and never its own measure',()=>{
 const r={w:1500,h:850},lines=[0,200,400,600].map(y=>box(530,y+10,440,190));
 for(const mark of [box(530,10,390,190),box(530,410,280,190),box(700,610,200,190)]){
   const p=choose(mark,lines,390,240,r),card=box(p.left,p.top,390,240);
   assert.ok(lines.every(l=>!hit(card,l)),JSON.stringify(p));
 }
 const full=[0,200,400,600].map(y=>box(10,y+10,1480,190));
 for(const line of full)for(const x of [10,400,1100]){
   const mark=box(x,line.top,370,190),p=choose(mark,full,390,240,r);
   assert.ok(!hit(box(p.left,p.top,390,240),mark),JSON.stringify([mark,p]));
 }
});
test('settings stay, everything that moves on closes',()=>{
 for(const [from,op] of [['preferences','tablet'],['pref:0','stylus'],['pref:0','size:cols:1'],['inkGroup','group:self'],['inkGroup','solo'],['chooseCols','cols:3'],['trash','recover:x']])assert.ok(stays(from,op),from+' '+op);
 for(const [from,op] of [['nextUnit','unitLength:1'],['stamps','stamp:p'],['families','family:3'],['more','stand'],['more','append'],['commands','view:both'],['recent','open:x'],['pref:1','storage'],['inkGroup','close'],['meta','size:cols:1'],[null,'solo'],['constructor','solo']])assert.ok(!stays(from,op),from+' '+op);
 assert.ok(swaps('pref:0','pref:2')&&swaps('preferences','syncList')&&!swaps('more','preferences')&&!swaps('syncList','cloud'));
 assert.ok(menuOf('pref:1')&&!menuOf('meta')&&!menuOf(null));
});
