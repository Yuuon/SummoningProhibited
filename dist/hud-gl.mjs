import { drawWorldPortrait } from './scene-gl.mjs';
const W=1440, H=810;
const P=Object.freeze({
  edge:'#0d1019', ink:'#17202c', plate:'#202431', plateHi:'#272c39',
  wood:'#29212a', woodHi:'#432e2e', woodLo:'#211a23',
  brass:'#e0ae79', dim:'#957054', line:'#684f46', pale:'#f7e6d2', note:'#cbb8a6',
  blue:'#a9c5c8', jade:'#a2c2ae', red:'#edaba0', worn:'#bda17f'
});
export const SCENE=Object.freeze({x:268,y:103,w:868,h:593});
export const LAYOUT=Object.freeze({
  width:W,height:H,scene:SCENE,
  left:Object.freeze({x:24,y:103,w:228,h:593}),
  right:Object.freeze({x:1152,y:103,w:264,h:593}),
  clock:Object.freeze({x:1152,y:103,w:264,h:162}),
  map:Object.freeze({x:1152,y:279,w:264,h:169}),
  suitcase:Object.freeze({x:1152,y:462,w:264,h:234}),
  dialogue:Object.freeze({x:288,y:552,w:824,h:132}),
  npc:Object.freeze({x:962,y:233,w:148,h:300})
});
const f=(r,value,x,y,{size=19,color=P.pale,weight=500,align='left',maxWidth,lineHeight}={}) =>
  r.text(value == null ? '' : String(value),x,y,{size,color,weight,align,maxWidth,lineHeight});
const fill=(r,b,c)=>r.rect(b.x,b.y,b.w,b.h,c);
const stroke=(r,b,c,t=1)=>r.outline(b.x,b.y,b.w,b.h,c,t);
const rr=(x,y,w,h)=>({x,y,w,h});
const isHot=(ui,id)=>ui.hover===id||ui.hover?.id===id||ui.focus===id||ui.focus?.id===id;
const reg=(hit,b,id,label,kind='button',props={})=>hit?.({...b,id,label,kind,...props});

function horizontal(r,x,y,w,c=P.line) {r.rect(x,y,w,1,c);}
function vertical(r,x,y,h,c=P.line) {r.rect(x,y,1,h,c);}
function trim(r,b,color=P.dim,t=2,sz=10) {
  const {x,y,w,h}=b;
  for(const [a,z,sx,sy] of [[x,y,1,1],[x+w,y,-1,1],[x,y+h,1,-1],[x+w,y+h,-1,-1]]) {
    r.rect(sx===1?a:a-sz,sy===1?z:z-t,sz,t,color);
    r.rect(sx===1?a:a-t,sy===1?z:z-sz,t,sz,color);
  }
}
function rivet(r,x,y) {
  r.circle(x,y,4,P.woodLo);
  r.circle(x,y,2.5,P.dim);
  r.rect(x-1.5,y-.5,3,1,P.woodHi);
}
function woodFrame(r,b,interior=P.plate) {
  fill(r,b,P.woodLo);
  r.rect(b.x+2,b.y+2,b.w-4,b.h-4,P.woodHi);
  r.rect(b.x+6,b.y+6,b.w-12,b.h-12,interior);
  stroke(r,rr(b.x+5,b.y+5,b.w-10,b.h-10),P.line);
  trim(r,b,P.dim,2,13);
}
function heading(r,b,left,right) {
  const y=b.y+13;
  r.rect(b.x+6,b.y+6,b.w-12,36,P.wood);
  r.rect(b.x+14,y+1,3,19,P.dim);
  f(r,left,b.x+29,y,{size:18,weight:710,color:P.brass});
  if(right)f(r,right,b.x+b.w-16,y+3,{size:13,color:P.note,align:'right'});
  horizontal(r,b.x+7,b.y+42,b.w-14);
}
function button(r,b,ui,hit,id,label,{kind='button',accent=false,compact=false,props={}}={}) {
  const over=isHot(ui,id);
  fill(r,b,over?'#755741':accent?'#493437':'#2b2936');
  stroke(r,b,over?P.brass:accent?P.dim:P.line);
  if(accent||over)r.rect(b.x+1,b.y+1,3,b.h-2,over?P.brass:P.dim);
  f(r,label,b.x+b.w*.5,b.y+(compact?6:8),{size:compact?16:19,align:'center',weight:650,color:over?'#fff1d7':P.pale});
  reg(hit,b,id,label,kind,props);
}
function diamond(r,x,y,sz,light=P.brass) {
  // Small faceted emblem drawn from nested horizontal strips.
  for(let dy=-sz;dy<=sz;dy++) {
    const pad=sz-Math.abs(dy);
    r.rect(x-pad,y+dy,pad*2+1,1,light);
  }
  r.rect(x-1,y-1,3,3,P.wood);
}
function symbol(r,id,x,y,c=P.brass) {
  if(id==='clamp') {
    r.rect(x+5,y+3,18,4,c); r.rect(x+5,y+7,4,17,c);
    r.rect(x+5,y+22,18,4,c); r.rect(x+20,y+7,4,6,c); r.rect(x+20,y+16,4,6,c);
    r.rect(x+9,y+13,11,3,P.blue); r.rect(x+12,y+10,2,9,P.blue);
  } else if(id==='key') {
    r.ring(x+10,y+10,6,c,2); r.rect(x+13,y+12,11,4,c);
    r.rect(x+20,y+15,3,7,c); r.rect(x+16,y+15,2,4,c);
  } else if(id==='lockpick') {
    r.rect(x+4,y+15,22,3,c); r.rect(x+5,y+15,7,8,c);
    r.rect(x+23,y+9,3,6,c); r.rect(x+20,y+8,6,3,c);
  } else {
    diamond(r,x+13,y+14,7,c);
  }
}
function leftPanel(r,v,ui,hit) {
  const b=LAYOUT.left;
  woodFrame(r,b,'#211f2b');
  heading(r,b,'外勤调查员');
  const img=rr(b.x+18,b.y+56,b.w-36,325);
  fill(r,img,'#131a25');
  const injured=(v.health??6)<5, grave=(v.health??6)<4;
  r.rect(img.x+7,img.y+7,img.w-14,img.h-14,grave?'#402c38':injured?'#342b39':'#1c2833');
  r.rect(img.x+12,img.y+17,img.w-24,2,grave?'#724d4d':'#4d565c');
  r.rect(img.x+12,img.y+img.h-19,img.w-24,2,grave?'#724d4d':'#4d565c');
  r.image(ui.portrait||'./assets/portrait.svg',img.x+8,img.y+18,img.w-16,img.h-32,{fit:'contain',alpha:grave?.72:injured?.88:1});
  if(injured) {
    r.rect(img.x+7,img.y+8,3,img.h-16,grave?'#ad6b65':'#957054');
    r.rect(img.x+img.w-10,img.y+8,3,img.h-16,grave?'#ad6b65':'#957054');
  }
  stroke(r,img,P.line);
  trim(r,img,grave?'#b1766d':P.dim,2,12);
  const theX=b.x+20, cy=b.y+400;
  f(r,'现场状态',theX,cy,{size:14,color:P.note,weight:630});
  const hcol=grave?P.red:injured?P.brass:P.jade;
  r.circle(theX+8,cy+35,4,hcol);
  f(r,v.healthLabel||'无碍',theX+23,cy+21,{size:24,color:hcol,weight:780});
  f(r,grave?'伤势严重，请留出撤退时间。':injured?'受伤，仍可继续调查。':'状态稳定，可以继续调查。',theX,cy+60,{size:16,maxWidth:b.w-39,color:P.note});
  horizontal(r,theX,b.y+501,b.w-40);
  button(r,rr(theX,b.y+516,b.w-40,50),ui,hit,'journal','调查案卷', {accent:true,kind:'journal'});
}
function clockPanel(r,v,ui,hit) {
  const b=LAYOUT.clock;
  woodFrame(r,b,'#252534');
  heading(r,b,'行动钟',v.moment||'日间');
  const x=b.x+67, y=b.y+102, n=Math.min(30,Math.max(0,v.time??30));
  const tone=n<=6?P.red:n<=12?P.brass:P.jade;
  const pulse=n<=6 && Math.floor((ui.now||0)/550)%2===1;
  r.circle(x,y,42,'#1c1a22');
  r.ring(x,y,43,P.brass,2);
  r.ring(x,y,38,P.line);
  for(let i=0;i<12;i++){
    const t=i*Math.PI/6-Math.PI*.5;
    const a=i%3===0?29:32;
    r.line(x+Math.cos(t)*a,y+Math.sin(t)*a,x+Math.cos(t)*35,y+Math.sin(t)*35,i%3===0?P.brass:P.dim,i%3===0?2:1);
  }
  const t=(30-n)*Math.PI*2/30-Math.PI/2;
  r.line(x,y,x+Math.cos(t)*26,y+Math.sin(t)*26,pulse?P.pale:tone,3);
  r.circle(x,y,4,P.brass);
  f(r,String(n).padStart(2,'0'),b.x+124,b.y+45,{size:38,color:pulse?P.pale:tone,weight:800});
  f(r,'剩余行动时间',b.x+126,b.y+91,{size:15,color:P.note});
  const wait=(v.actions??[]).find(a=>a.id==='wait'&&!a.disabled);
  if(wait)button(r,rr(b.x+124,b.y+117,123,28),ui,hit,'action:wait','原地等候',
    {kind:'wait',compact:true,props:{actionId:wait.id}});
}
function mapArrangement(areas,b) {
  if(areas.length<2)return areas.map((a)=>({a,x:b.x+b.w*.5,y:b.y+93}));
  if(areas.length===2)return areas.map((a,i)=>({a,x:b.x+(i?189:75),y:b.y+93}));
  const square=areas.find(x=>x.id==='square')||areas[0];
  const others=areas.filter(x=>x!==square);
  return [{a:square,x:b.x+132,y:b.y+87},...others.map((a,i)=>({a,x:b.x+(i?193:71),y:b.y+141}))];
}
function mapPanel(r,v,ui,hit) {
  const b=LAYOUT.map;
  woodFrame(r,b,'#242533');
  heading(r,b,'地区图','现场点位');
  for(let yy=b.y+47;yy<b.y+b.h-6;yy+=16)horizontal(r,b.x+8,yy,b.w-16,'#2e303c');
  for(let xx=b.x+12;xx<b.x+b.w-6;xx+=16)vertical(r,xx,b.y+43,b.h-50,'#2e303c');
  const nodes=mapArrangement(v.areas??[],b), first=nodes[0];
  for(const node of nodes.slice(1)){
    r.line(first.x,first.y,node.x,node.y,P.dim,1.5);
  }
  for(const {a,x,y} of nodes){
    const goto=(v.actions??[]).find(k=>k.group==='navigate'&&k.target===a.id&&!k.disabled);
    const id=goto?'action:'+goto.id:null;
    const over=id&&isHot(ui,id);
    const w=nodes.length===3?98:108;
    const n=rr(x-w/2,y-16,w,32);
    fill(r,n,a.current?'#544138':over?'#544138':'#222633');
    stroke(r,n,a.current||over?P.brass:P.line);
    r.circle(n.x+10,y,a.current?3:2,a.current?P.jade:P.dim);
    f(r,a.name,x+4,y-10,{size:15,color:a.current?P.pale:goto?P.blue:P.note,align:'center',weight:a.current?710:550});
    if(goto)reg(hit,n,id,a.name,'navigate',{actionId:goto.id});
  }
}
function suitcasePanel(r,v,ui,hit) {
  const b=LAYOUT.suitcase, used=Array(9).fill(false), cx=b.x+20, cy=b.y+55, sw=73, sh=49, dx=76, dy=51;
  woodFrame(r,b,'#30272e');
  heading(r,b,'随身手提箱','3 × 3');
  for(let i=0;i<9;i++){
    const x=cx+(i%3)*dx, y=cy+Math.floor(i/3)*dy;
    fill(r,rr(x,y,sw,sh),'#231e28');
    stroke(r,rr(x,y,sw,sh),P.line);
    for(let z=2;z<sw-4;z+=6)r.rect(x+z,y+4,2,1,'#392d34');
  }
  for(const obj of v.items??[]){
    const tw=Math.min(3,Math.max(1,obj.width||1)), th=Math.min(3,Math.max(1,obj.height||1));
    let slot=-1, cover=[];
    for(let i=0;i<9;i++){
      if(i%3+tw>3||Math.floor(i/3)+th>3)continue;
      const cells=Array.from({length:tw*th},(_,j)=>i+j%tw+Math.floor(j/tw)*3);
      if(cells.every(k=>!used[k])){slot=i;cover=cells;break;}
    }
    if(slot<0)continue;
    cover.forEach(i=>used[i]=true);
    const n=rr(cx+(slot%3)*dx,cy+Math.floor(slot/3)*dy,tw*dx-3,th*dy-2);
    const id='item:'+obj.id, active=ui.selectedItem===obj.id, over=isHot(ui,id);
    fill(r,n,active?'#51413d':over?'#433537':'#37303a');
    stroke(r,n,active?P.jade:over?P.brass:P.dim,active?2:1);
    symbol(r,obj.id,n.x+(tw===1?23:9),n.y+(tw===1?2:10),active?P.jade:P.brass);
    const isCompact=obj.name.length>4;
    f(r,obj.name,tw===1?n.x+n.w/2:n.x+42,n.y+(tw===1?30:15),{
      size:tw===1?(isCompact?12:14):17,align:tw===1?'center':'left',weight:700,color:active?'#d3e6cf':P.pale});
    reg(hit,n,id,obj.name,'item',{itemId:obj.id,detail:obj.detail});
  }
  // Latches and inventory hint drawn separately; no HTML tooltips.
  rivet(r,b.x+12,b.y+b.h-13);rivet(r,b.x+b.w-12,b.y+b.h-13);
  f(r,ui.selectedItem?'使用中 · 再点道具取消':'选择道具后，点击场景目标',b.x+b.w/2,b.y+b.h-24,{size:15,color:ui.selectedItem?P.jade:P.note,align:'center'});
}
export function drawHud(r,v,ui={},hit,now=0) {
  const head=rr(24,23,1392,65);
  r.rect(0,0,W,H,P.edge);
  r.rect(12,12,W-24,H-24,'#161925');
  stroke(r,rr(12,12,W-24,H-24),'#3d3340');
  fill(r,head,P.woodLo);
  r.rect(head.x+2,head.y+2,head.w-4,head.h-4,P.woodHi);
  r.rect(head.x+6,head.y+6,head.w-12,head.h-12,'#262430');
  trim(r,head,P.dim,2,15);
  diamond(r,56,54,13);
  vertical(r,87,35,40);
  f(r,'时空管理局  /  外勤调查科',108,33,{size:14,color:P.brass,weight:650});
  f(r,'异世界召唤？禁止！',108,50,{size:26,weight:800});
  vertical(r,434,35,40);
  f(r,'案件 '+String((v.caseIndex??0)+1).padStart(2,'0')+' / 02',457,34,{size:15,color:P.brass,weight:660});
  f(r,v.title||'外勤工作台',457,53,{size:24,weight:730});
  diamond(r,1135,55,7);
  f(r,'局外货币  '+(v.wallet??0),1150,42,{size:18,color:P.brass,weight:660});
  button(r,rr(1290,35,106,40),ui,hit,'help','操作说明',{compact:true,kind:'help'});
  leftPanel(r,v,ui,hit);
  fill(r,SCENE,'#111722');
  const c=LAYOUT.scene;
  stroke(r,rr(c.x-2,c.y-2,c.w+4,c.h+4),P.dim);
  clockPanel(r,v,{...ui,now},hit);
  mapPanel(r,v,ui,hit);
  suitcasePanel(r,v,ui,hit);
  const memo=rr(24,711,1392,75);
  woodFrame(r,memo,'#222431');
  f(r,'现场记录',memo.x+22,memo.y+19,{size:17,color:P.brass,weight:700});
  vertical(r,memo.x+120,memo.y+15,44);
  f(r,ui.notice??v.notice??v.area?.description??'',memo.x+140,memo.y+17,{
    size:17,color:P.pale,maxWidth:memo.w-162,lineHeight:22});
}
export function drawDialoguePortrait(r,ui={}) {
  if(!ui.inDialogue||!ui.dialogueLabel)return;
  const n=LAYOUT.npc;
  fill(r,n,'#26232e');
  stroke(r,n,P.dim);
  trim(r,n,P.brass,2,8);
  const who=ui.dialogueLabel;
  if(ui.dialoguePortrait){
    r.image(ui.dialoguePortrait,n.x+7,n.y+7,n.w-14,n.h-45,{fit:'contain',alpha:1});
  } else if (!drawWorldPortrait(r,{x:n.x+6,y:n.y+6,w:n.w-12,h:n.h-47},ui.portraitKind)) {
    const x=n.x+n.w/2,y=n.y+25;
    r.circle(x,y+79,52,'#302a36');
    // Placeholder bust: stacked pixel shapes, not a reused protagonist.
    r.rect(x-31,y+49,62,44,'#231d29');
    r.rect(x-24,y+64,48,50,'#9c7466');
    r.rect(x-20,y+70,40,32,'#af8871');
    r.rect(x-11,y+108,22,27,'#966b60');
    r.rect(x-40,y+127,80,23,'#564653');
    r.rect(x-52,y+149,104,60,'#393546');
    r.rect(x-45,y+157,18,48,'#474050');
    r.rect(x+27,y+157,18,48,'#474050');
    r.rect(x-10,y+136,20,67,'#70534a');
    r.rect(x-12,y+87,5,2,'#4c3942');r.rect(x+7,y+87,5,2,'#4c3942');
  }
  r.rect(n.x+4,n.y+n.h-40,n.w-8,36,P.woodLo);
  f(r,who,n.x+n.w/2,n.y+n.h-32,{size:18,color:P.brass,align:'center',weight:740});
}
