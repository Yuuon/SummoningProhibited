import { drawWorldPortrait } from './scene-gl.mjs';
import { drawV03Minimap, drawV03BoxItems } from './v03-ui.mjs';
import {
  getUseActionsForItem,
  getPairMatchActionsForItem,
  getDiscardActionForItem,
  getRearrangeActions,
} from './v03-adapter.mjs';
const W=1440, H=810;
const P=Object.freeze({
  edge:'#0d1019', ink:'#17202c', plate:'#202431', plateHi:'#272c39',
  wood:'#29212a', woodHi:'#432e2e', woodLo:'#211a23',
  brass:'#e0ae79', dim:'#957054', line:'#684f46', pale:'#f7e6d2', note:'#cbb8a6',
  blue:'#a9c5c8', jade:'#a2c2ae', red:'#edaba0', worn:'#bda17f'
});
export const SCENE=Object.freeze({x:0,y:0,w:1440,h:810});
export const SAFE_SCENE=Object.freeze({x:325,y:72,w:775,h:680});
export const LAYOUT=Object.freeze({
  width:W,height:H,scene:SCENE,safeScene:SAFE_SCENE,
  left:Object.freeze({x:3,y:149,w:300,h:738}),
  right:Object.freeze({x:1120,y:0,w:320,h:810}),
  clock:Object.freeze({x:1140,y:76,w:275,h:139}),
  map:Object.freeze({x:1143,y:238,w:264,h:169}),
  weapon:Object.freeze({x:1144,y:431,w:261,h:68}),
  suitcase:Object.freeze({x:1142,y:529,w:264,h:234}),
  menu:Object.freeze({x:1297,y:18,w:117,h:38}),
  journal:Object.freeze({x:22,y:93,w:120,h:38}),
  dialogue:Object.freeze({x:324,y:548,w:720,h:132}),
  npc:Object.freeze({x:940,y:223,w:144,h:285})
});
const THEMES=Object.freeze({
  investigator:Object.freeze({
    railShadow:'#30201c',rail:'#654437',railHi:'#8a6046',grain:'#a17451',
    metal:'#b79562',leather:'#63463c',leatherHi:'#8b6051',umbrella:'#384047',
    weaponName:'万用雨伞',portrait:'./assets/portrait-investigator.svg'
  })
});
const themeFor=(view,ui)=>THEMES[ui.roleId ?? view.roleId]??THEMES.investigator;
const f=(r,value,x,y,{size=19,color=P.pale,weight=500,align='left',maxWidth,lineHeight,maxLines}={}) =>
  r.text(value == null ? '' : String(value),x,y,{size,color,weight,align,maxWidth,lineHeight,maxLines});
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
  } else if(id==='gauge') {
    r.rect(x+3,y+11,23,8,c); r.rect(x+4,y+13,21,4,'#4e8585');
    for(let i=7;i<24;i+=4)r.rect(x+i,y+11,1,5,P.ink);
  } else if(id==='lockpick') {
    r.rect(x+4,y+15,22,3,c); r.rect(x+5,y+15,7,8,c);
    r.rect(x+23,y+9,3,6,c); r.rect(x+20,y+8,6,3,c);
  } else {
    diamond(r,x+13,y+14,7,c);
  }
}
function leftPortrait(r,v,ui,hit,theme) {
  const box=LAYOUT.left;
  const wounded=(v.health??6)<5, grave=(v.health??6)<4;
  if(!ui.sceneOverlayOwnsLeftPortrait) {
    r.image(ui.portrait||theme.portrait,box.x,box.y,box.w,box.h,
      {fit:'contain',sourceWidth:100,sourceHeight:246,alpha:grave?.75:wounded?.88:1});
  }
  const state=grave?P.red:wounded?P.brass:P.jade;
  r.circle(29,68,4,state);
  f(r,v.healthLabel||'无碍',40,57,{size:16,color:state,weight:720});
  button(r,LAYOUT.journal,ui,hit,'journal',v.investigation?.version===1?'线索板':'调查案卷',{accent:true,compact:true,kind:'journal'});
}
function clockPanel(r,v,ui,hit,theme) {
  const b=LAYOUT.clock, x=b.x+67, y=b.y+66;
  const maxT=v.isV03&&Number.isFinite(v.timeLimit)&&v.timeLimit>0?v.timeLimit:30;
  const n=Math.min(maxT,Math.max(0,v.time??maxT));
  const tone=n<=6?P.red:n<=12?P.brass:P.jade;
  const pulse=!ui.reducedMotion&&n<=6&&Math.floor((ui.now||0)*1.82)%2===1;
  r.line(x,y-77,x+15,y-61,theme.metal,2);
  r.line(x,y-77,x-15,y-61,theme.metal,2);
  r.circle(x+3,y+5,67,'#0d0a0b',.6);
  r.circle(x,y,65,theme.railShadow);
  r.ring(x,y,62,theme.railHi,5);
  r.ring(x,y,54,P.brass,2);
  r.circle(x,y,50,'#202630');
  for(let i=0;i<12;i++){
    const t=i*Math.PI/6-Math.PI*.5, a=i%3===0?39:43;
    r.line(x+Math.cos(t)*a,y+Math.sin(t)*a,x+Math.cos(t)*47,y+Math.sin(t)*47,i%3===0?P.brass:P.dim,i%3===0?2:1);
  }
  const t=(maxT-n)*Math.PI*2/Math.max(1,maxT)-Math.PI/2;
  r.line(x,y,x+Math.cos(t)*33,y+Math.sin(t)*33,pulse?P.pale:tone,3);
  r.circle(x,y,4,P.brass);
  r.rect(b.x+140,b.y+13,113,67,'#2a2020',.92);
  f(r,String(n).padStart(2,'0'),b.x+151,b.y+17,{size:34,color:pulse?P.pale:tone,weight:800});
  if(v.isV03) {
    f(r,v.clockBadge||(v.parTime!=null?'基准 '+v.parTime:'v0.3'),b.x+244,b.y+28,{size:14,color:P.brass,align:'right'});
    f(r,'已耗 '+(v.elapsed??0)+' 时',b.x+151,b.y+55,{size:14,color:P.note});
  } else {
    f(r,v.moment||'日间',b.x+244,b.y+30,{size:15,color:P.note,align:'right'});
    f(r,'剩余行动时间',b.x+151,b.y+55,{size:14,color:P.note});
  }
  const wait=(v.actions??[]).find(a=>a.id==='wait'&&!a.disabled);
  if(wait)button(r,rr(1285,177,115,31),ui,hit,'action:wait','原地等候',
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
  if(v.regionGraph) {
    drawV03Minimap(r,v.regionGraph,b,ui,hit);
    return;
  }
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
function suitcasePanel(r,v,ui,hit,theme) {
  const b=LAYOUT.suitcase, used=Array(9).fill(false), cx=b.x+20, cy=b.y+55, sw=73, sh=49, dx=76, dy=51;
  r.rect(b.x+4,b.y+6,b.w-4,b.h,'#120d13',.65);
  r.rect(b.x+101,b.y-13,62,18,'#493137');
  r.outline(b.x+100,b.y-15,64,18,P.dim,3);
  r.rect(b.x,b.y,b.w,b.h,'#37252a');
  r.rect(b.x+3,b.y+3,b.w-6,b.h-6,theme.leather);
  r.rect(b.x+7,b.y+7,b.w-14,b.h-14,'#30272e');
  stroke(r,rr(b.x+7,b.y+7,b.w-14,b.h-14),P.dim);
  for(const dx of [10,b.w-16]) {
    r.rect(b.x+dx,b.y+31,6,b.h-43,theme.leatherHi);
    r.rect(b.x+dx-1,b.y+b.h-26,8,12,'#a17c56');
  }
  for(const dx of [15,b.w-32]){
    r.rect(b.x+dx,b.y+2,16,8,'#846145');
    rivet(r,b.x+dx+8,b.y+6);
  }
  heading(r,b,'随身手提箱',v.v03Box?null:'3 × 3');
  if(v.v03Box) {
    const boxItems=v.v03Box.items??[];
    const selectedObj=boxItems.find(it=>it.id===ui.selectedItem)??null;
    const selectedUse=selectedObj?getUseActionsForItem(v,selectedObj.id):[];
    const selectedPair=selectedObj?getPairMatchActionsForItem(v,selectedObj.id):[];
    const selectedDiscard=selectedObj?getDiscardActionForItem(v,selectedObj.id):null;
    const anyUseTool=selectedUse.length
      ? selectedObj
      : boxItems.find(it=>getUseActionsForItem(v,it.id).length>0)??null;
    const anyPairTool=selectedPair.length
      ? selectedObj
      : boxItems.find(it=>getPairMatchActionsForItem(v,it.id).length>0)??null;
    const rearrangeAct=getRearrangeActions(v).find(a=>!a.disabled)??null;

    // Build up to 2 compact non-overlapping contextual buttons in suitcase heading (right side)
    const headerBtns=[];
    if(selectedDiscard && !selectedDiscard.disabled) {
      headerBtns.push({
        id:'v03:discard-item',
        label:'舍弃',
        kind:'discard-item',
        accent:'coral',
        w:46,
        props:{itemId:selectedObj.id,actionId:selectedDiscard.id},
      });
    } else if(rearrangeAct && boxItems.length>0) {
      headerBtns.push({
        id:'v03:rearrange-open',
        label:'整理',
        kind:'rearrange-open',
        accent:'brass',
        w:46,
        props:{actionId:rearrangeAct.id},
      });
    }

    if(selectedPair.length>0) {
      headerBtns.push({
        id:'v03:pair-picker',
        label:'配对',
        kind:'pair-picker',
        accent:'teal',
        w:52,
        props:{itemId:selectedObj.id,actionId:selectedPair[0].id},
      });
    } else if(selectedUse.length>0) {
      headerBtns.push({
        id:'v03:use-picker',
        label:'选对象',
        kind:'use-picker',
        accent:'teal',
        w:60,
        props:{itemId:selectedObj.id},
      });
    } else if(!selectedObj && anyUseTool) {
      headerBtns.push({
        id:'v03:use-picker',
        label:'选对象',
        kind:'use-picker',
        accent:'teal',
        w:60,
        props:{itemId:anyUseTool.id},
      });
    } else if(!selectedObj && anyPairTool) {
      headerBtns.push({
        id:'v03:pair-picker',
        label:'配对',
        kind:'pair-picker',
        accent:'teal',
        w:52,
        props:{itemId:anyPairTool.id,actionId:getPairMatchActionsForItem(v,anyPairTool.id)[0]?.id},
      });
    } else if(anyUseTool && headerBtns.length<2) {
      headerBtns.push({
        id:'v03:use-picker',
        label:'选对象',
        kind:'use-picker',
        accent:'teal',
        w:60,
        props:{itemId:anyUseTool.id},
      });
    }

    if(headerBtns.length>0) {
      let rx=b.x+b.w-10;
      for(let i=headerBtns.length-1;i>=0;i--) {
        const hb=headerBtns[i];
        rx-=hb.w;
        const pb=rr(rx,b.y+11,hb.w,24);
        const over=isHot(ui,hb.id);
        const bg=over
          ? (hb.accent==='coral'?'#6b393c':'#3d5a62')
          : hb.accent==='coral'
          ? '#43252a'
          : hb.accent==='brass'
          ? '#3a3029'
          : '#26303d';
        const br=over
          ? P.brass
          : hb.accent==='coral'
          ? P.red
          : hb.accent==='brass'
          ? P.brass
          : '#8eeadb';
        const fg=over?'#fff1d7':hb.accent==='coral'?P.red:hb.accent==='brass'?P.brass:'#8eeadb';
        fill(r,pb,bg);
        stroke(r,pb,br);
        f(r,hb.label,pb.x+pb.w*0.5,pb.y+4,{size:12,align:'center',weight:700,color:fg});
        reg(hit,pb,hb.id,hb.label,hb.kind,hb.props);
        rx-=4;
      }
    } else {
      f(r,'3 × 3',b.x+b.w-16,b.y+16,{size:13,color:P.note,align:'right'});
    }
  }
  for(let i=0;i<9;i++){
    const x=cx+(i%3)*dx, y=cy+Math.floor(i/3)*dy;
    fill(r,rr(x,y,sw,sh),'#231e28');
    stroke(r,rr(x,y,sw,sh),P.line);
    for(let z=2;z<sw-4;z+=6)r.rect(x+z,y+4,2,1,'#392d34');
  }
  if(v.v03Box) {
    drawV03BoxItems(r,v.v03Box,b,ui,hit);
  } else for(const obj of v.items??[]){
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
  rivet(r,b.x+12,b.y+b.h-13);rivet(r,b.x+b.w-12,b.y+b.h-13);
  suitcaseFooter(r,b,v,ui);
}

export function resolveSuitcaseSelectedCaption(v, selectedItemId) {
  if(!v||!selectedItemId) return null;
  if(v.v03Box) {
    const boxItems=v.v03Box.items??[];
    const sel=boxItems.find(it=>it.id===selectedItemId)??null;
    if(!sel) return null;
    const localUse=getUseActionsForItem(v,sel.id).length>0;
    const localPair=getPairMatchActionsForItem(v,sel.id).length>0;
    const canDiscard=!!getDiscardActionForItem(v,sel.id);
    const rem=sel.usesLeft!=null?(sel.maxUses!=null?`${sel.usesLeft}/${sel.maxUses}`:`×${sel.usesLeft}`):null;
    if(sel.usesLeft!=null && sel.usesLeft<=0) {
      return {text:`${sel.name}已用完（${rem}）`,depleted:true,itemId:sel.id,name:sel.name};
    }
    if(localPair) {
      return {text:`${sel.name}${rem?' · 剩 '+rem:''} · 可配对`,depleted:false,itemId:sel.id,name:sel.name};
    }
    if(localUse) {
      return {text:`${sel.name}${rem?' · 剩 '+rem:''} · 可使用`,depleted:false,itemId:sel.id,name:sel.name};
    }
    if(canDiscard) {
      return {text:`${sel.name}（${sel.width}×${sel.height}）· 可舍弃`,depleted:false,itemId:sel.id,name:sel.name};
    }
    return {text:`${sel.name}${rem?' · 剩 '+rem:''}（${sel.width}×${sel.height}）`,depleted:false,itemId:sel.id,name:sel.name};
  }
  const legacyItems=v.items??[];
  const sel=legacyItems.find(it=>it.id===selectedItemId)??null;
  if(!sel) return null;
  return {text:`${sel.name} · 已选中`,depleted:false,itemId:sel.id,name:sel.name};
}

function measureNoticeWidth(str, fontSize, measure) {
  if(typeof measure==='function') return measure(String(str??''),{size:fontSize,weight:500});
  let w=0;
  for(const ch of String(str??'')) w+=ch.codePointAt(0)>0x2e7f?fontSize:fontSize*0.58;
  return w;
}

function wrapNoticeLines(text, maxWidth, fontSize, measure) {
  const lines=[];
  for(const para of String(text??'').split('\n')) {
    const trimmed=para.trim();
    if(!trimmed) continue;
    let cur='';
    const tokens=trimmed.match(/[\p{Script=Han}\u3000-\u303f\uff00-\uffef]|[^\s\p{Script=Han}\u3000-\u303f\uff00-\uffef]+|\s+/gu)||[trimmed];
    for(const tok of tokens) {
      const next=cur+tok;
      if(cur&&measureNoticeWidth(next,fontSize,measure)>maxWidth) {
        lines.push(cur.trimEnd());
        cur=tok.trimStart();
      } else {
        cur=next;
      }
      if(cur&&measureNoticeWidth(cur,fontSize,measure)>maxWidth) {
        const big=cur;
        cur='';
        for(const ch of big) {
          if(cur&&measureNoticeWidth(cur+ch,fontSize,measure)>maxWidth) {
            lines.push(cur.trimEnd());
            cur='';
          }
          cur+=ch;
        }
      }
    }
    if(cur.trim()) lines.push(cur.trimEnd());
  }
  return lines.length?lines:[''];
}

function trimLineWithEllipsis(line, maxWidth, fontSize, measure) {
  let out=String(line??'').trimEnd();
  if(measureNoticeWidth(out+'…',fontSize,measure)<=maxWidth) return out+'…';
  const chars=[...out];
  while(chars.length>1&&measureNoticeWidth(chars.join('')+'…',fontSize,measure)>maxWidth) {
    chars.pop();
  }
  return chars.join('')+'…';
}

export function computeRecentClueLayout(
  notice,
  {isMobileLandscape=false,suppress=false,viewportCssScale=null,measure=null}={}
) {
  if(suppress) return null;
  const raw=typeof notice==='string'?notice.trim():'';
  if(!raw) return null;
  const cssScale=Number.isFinite(viewportCssScale)&&viewportCssScale>0
    ? viewportCssScale
    : isMobileLandscape
      ? 390/810
      : 1;
  const x=isMobileLandscape?316:336;
  const w=isMobileLandscape?790:756;
  const bottomY=794;
  const maxLines=isMobileLandscape?2:3;
  const fontSize=isMobileLandscape?Math.max(16,Math.ceil(14/cssScale)):14;
  const lineHeight=isMobileLandscape?Math.ceil(fontSize*1.32):20;
  const badgeFontSize=isMobileLandscape?Math.max(14,Math.ceil(14/cssScale)):13;
  const padX=isMobileLandscape?Math.max(14,Math.round(10/cssScale)):14;
  const padTop=isMobileLandscape?Math.max(9,Math.round(6/cssScale)):9;
  const padBottom=padTop;
  const textWidth=w-padX*2;
  const allLines=wrapNoticeLines(raw,textWidth,fontSize,measure);
  const overflow=allLines.length>maxLines;
  const visibleLineCount=Math.min(allLines.length,maxLines);
  const badgeReserve=Math.ceil(
    measureNoticeWidth('查看全文 ▸',badgeFontSize,measure)+(isMobileLandscape?Math.max(20,Math.round(10/cssScale)):18)
  );
  const displayLines=allLines.slice(0,visibleLineCount);
  if(overflow&&displayLines.length>0) {
    const lastIdx=displayLines.length-1;
    displayLines[lastIdx]=trimLineWithEllipsis(displayLines[lastIdx],Math.max(80,textWidth-badgeReserve),fontSize,measure);
  }
  const contentH=visibleLineCount*lineHeight;
  const minTouchLogicalH=isMobileLandscape?Math.ceil(46/cssScale):36;
  const h=Math.max(overflow?minTouchLogicalH:36,padTop+contentH+padBottom);
  const y=bottomY-h;
  const rect=rr(x,y,w,h);
  const contentTop=y+Math.max(padTop,Math.floor((h-contentH)/2));
  const badgeY=contentTop+(visibleLineCount-1)*lineHeight;
  return {
    rect,
    text:raw,
    allLines,
    displayLines,
    lineCount:visibleLineCount,
    totalLineCount:allLines.length,
    maxLines,
    fontSize,
    lineHeight,
    badgeFontSize,
    padX,
    padTop,
    contentTop,
    badgeY,
    overflow,
    isMobileLandscape:!!isMobileLandscape,
    cssScale,
    cssFontSize:Number((fontSize*cssScale).toFixed(2)),
    cssBadgeFontSize:Number((badgeFontSize*cssScale).toFixed(2)),
    cssWidth:Number((w*cssScale).toFixed(2)),
    cssHeight:Number((h*cssScale).toFixed(2)),
  };
}

function suitcaseFooter(r,b,v,ui) {
  if(v.isV04) {
    const caption=resolveSuitcaseSelectedCaption(v,ui.selectedItem);
    if(!caption) return;
    f(r,caption.text,b.x+b.w/2,b.y+b.h-24,{
      size:13,
      color:caption.depleted?P.red:P.jade,
      align:'center',
      maxWidth:b.w-34,
    });
    return;
  }
  let bagHint='选择道具后，点击场景目标';
  if(v.v03Box) {
    const boxItems=v.v03Box.items??[];
    const sel=boxItems.find(it=>it.id===ui.selectedItem)??null;
    if(!boxItems.length) {
      bagHint='空手调查中 · 无需专用道具';
    } else if(sel) {
      const cap=resolveSuitcaseSelectedCaption(v,ui.selectedItem);
      bagHint=cap?cap.text:`已选${sel.name} · 再点取消`;
    } else {
      const anyUse=boxItems.find(it=>getUseActionsForItem(v,it.id).length>0)??null;
      const anyPair=boxItems.find(it=>getPairMatchActionsForItem(v,it.id).length>0)??null;
      const anyConsumable=boxItems.find(it=>it.usesLeft!=null)??null;
      const anyDiscard=(v.actions??[]).some(a=>a.v03Type==='discard'&&!a.disabled);
      if(anyUse && anyUse.usesLeft!=null) {
        bagHint=anyUse.usesLeft<=0
          ? `${anyUse.name}已用完（0/${anyUse.maxUses??0}）· 点「选对象」查看原因`
          : `${anyUse.name}剩 ${anyUse.usesLeft}/${anyUse.maxUses??anyUse.usesLeft} · 选中或点「选对象」`;
      } else if(anyUse) {
        bagHint=`${anyUse.name}可用 · 选中或点「选对象」`;
      } else if(anyPair) {
        const rem=anyPair.usesLeft!=null?`剩 ${anyPair.usesLeft}/${anyPair.maxUses??anyPair.usesLeft}`:'可配对';
        bagHint=`${anyPair.name}${rem} · 选中或点「配对」`;
      } else if(anyConsumable) {
        const rem=`${anyConsumable.usesLeft}/${anyConsumable.maxUses??anyConsumable.usesLeft}`;
        bagHint=anyConsumable.usesLeft<=0
          ? `${anyConsumable.name}已用完（${rem}）`
          : `${anyConsumable.name}剩 ${rem} · 占 ${v.v03Box.usedCells??0}/9 格`;
      } else {
        bagHint=`已占 ${v.v03Box.usedCells??0}/9 格 · ${anyDiscard?'点物件选用或舍弃':'点物件选用'}`;
      }
    }
  } else if(ui.selectedItem) {
    bagHint='使用中 · 再点道具取消';
  }
  f(r,bagHint,b.x+b.w/2,b.y+b.h-24,{size:v.v03Box?13:15,color:ui.selectedItem?P.jade:P.note,align:'center',maxWidth:b.w-34});
}
function hangingRack(r,theme) {
  // Solid post and projecting branches connect the individual physical objects.
  r.rect(1406,72,26,708,'#110e16',.65);
  r.rect(1400,65,28,715,theme.railShadow);
  r.rect(1405,72,18,706,theme.rail);
  r.rect(1407,80,5,691,theme.railHi);
  for(let i=0;i<16;i++){
    const at=97+i*41;
    r.rect(1417+(i%3),at,2,12+i%5,theme.grain);
  }
  r.rect(1396,65,36,12,theme.railHi);
  r.rect(1402,58,24,6,theme.railShadow);
  r.rect(1387,777,50,16,theme.railShadow);
  r.rect(1377,791,61,8,theme.railHi);
  for(const [yy,xx] of [[69,1207],[228,1175],[414,1162],[777,1151]]){
    r.rect(xx+4,yy+6,1421-xx,10,'#160d16',.65);
    r.rect(xx,yy,1423-xx,10,theme.rail);
    r.rect(xx,yy+1,1423-xx,3,theme.railHi);
    r.rect(xx,yy+1,11,7,theme.railShadow);
    rivet(r,xx+7,yy+5);
  }
  r.line(1163,237,1257,226,theme.metal,1.4);
  r.line(1394,237,1257,226,theme.metal,1.4);
  r.circle(1257,228,3,theme.metal);
}
function umbrella(r,ui,hit,theme){
  const b=LAYOUT.weapon, over=isHot(ui,'weapon');
  r.line(1192,414,1192,450,theme.metal,2);
  r.ring(1192,450,5,theme.metal,2);
  r.line(1201,447,1191,447,over?P.brass:'#c1916b',5);
  r.line(1191,447,1187,453,over?P.brass:'#c1916b',5);
  r.line(1187,453,1193,460,over?P.brass:'#c1916b',5);
  r.line(1193,460,1205,461,'#c1916b',4);
  r.line(1204,460,1356,463,'#171721',6);
  r.line(1234,451,1346,462,theme.umbrella,9);
  r.line(1228,460,1347,463,over?'#647c81':theme.umbrella,14);
  r.line(1234,468,1346,463,'#272e35',9);
  r.line(1261,451,1264,471,'#987365',6);
  r.line(1348,463,1368,463,theme.metal,3);
  r.rect(1240,476,104,23,'#281f26',.94);
  if(over)stroke(r,rr(1240,476,104,23),P.brass);
  f(r,theme.weaponName,1292,479,{size:15,align:'center',weight:680,color:over?P.pale:P.brass});
  reg(hit,b,'weapon',theme.weaponName,'weapon');
}
export function drawHud(r,v,ui={},hit,now=0) {
  const theme=themeFor(v,ui);
  const name=v.title||'外勤现场';
  r.rect(16,17,296,32,'#181821',.85);
  f(r,v.headerLabel||('外勤 '+String((v.caseIndex??0)+1).padStart(2,'0')+' / 02  ·  '+name),25,22,
    {size:18,color:P.pale,weight:660,maxWidth:281});
  const v03SubHeader = v.isV03
    ? v.supplyPoints != null
      ? (v.parTime != null ? `补给点 ${v.supplyPoints} · 基准 ${v.parTime} 时` : `补给点 ${v.supplyPoints} · 独立档`)
      : (v.walletBadge || (v.parTime != null ? `基准 ${v.parTime} 时 · 独立档` : 'v0.3 独立档'))
    : '局外货币 ' + (v.wallet ?? 0);
  f(r,v03SubHeader,157,67,{size:15,color:P.brass,weight:650});
  leftPortrait(r,v,ui,hit,theme);
  hangingRack(r,theme);
  clockPanel(r,v,{...ui,now},hit,theme);
  mapPanel(r,v,ui,hit);
  umbrella(r,ui,hit,theme);
  suitcasePanel(r,v,ui,hit,theme);
  drawMainMenu(r,ui,hit);
  const proj=typeof r?.getProjection==='function'?r.getProjection():null;
  const viewportCssScale=Number.isFinite(ui.viewportCssScale)&&ui.viewportCssScale>0
    ? ui.viewportCssScale
    : proj&&Number.isFinite(proj.scaleX)&&Number.isFinite(proj.scaleY)&&proj.scaleX>0&&proj.scaleY>0
      ? Math.min(proj.scaleX,proj.scaleY)
      : null;
  const recentClue=v.isV03&&!ui.suppressRecentClue
    ? computeRecentClueLayout(v.notice,{
        isMobileLandscape:!!ui.isMobileLandscape,
        suppress:!!ui.suppressRecentClue,
        viewportCssScale,
        measure:typeof r.measure==='function'?r.measure:null,
      })
    : null;
  if(recentClue) {
    const nb=recentClue.rect;
    const over=recentClue.overflow&&isHot(ui,'hud:recent-clue');
    fill(r,nb,over?'#232536':'#171923',.92);
    stroke(r,nb,over?P.brass:recentClue.overflow?'#8d6c53':'#534644',over?2:1);
    if(recentClue.overflow) r.rect(nb.x+1,nb.y+1,3,nb.h-2,over?P.brass:P.dim);
    recentClue.displayLines.forEach((line,idx)=>{
      f(r,line,nb.x+recentClue.padX,recentClue.contentTop+idx*recentClue.lineHeight,{
        size:recentClue.fontSize,
        color:P.note,
        maxWidth:nb.w-recentClue.padX*2,
        maxLines:1,
      });
    });
    if(recentClue.overflow) {
      f(r,'查看全文 ▸',nb.x+nb.w-recentClue.padX,recentClue.badgeY,{
        size:recentClue.badgeFontSize,
        color:over?P.pale:P.brass,
        weight:700,
        align:'right',
      });
      reg(hit,nb,'hud:recent-clue','查看最近线索全文','recent-clue',{fullText:recentClue.text});
    }
  }
  return {recentClue};
}
export function drawMainMenu(r,ui={},hit) {
  button(r,LAYOUT.menu,ui,hit,'menu','主菜单',{accent:true,compact:true,kind:'menu'});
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
