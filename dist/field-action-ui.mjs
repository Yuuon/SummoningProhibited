import {LAYOUT} from './hud-gl.mjs';
import {radialMenuLayout,rect} from './ui-logic.mjs';
import {drawPixelNineSliceBox,drawThoughtBubbleFrame,isNarrowViewport,wrapBubbleText} from './v04-investigation-ui.mjs';
import {fieldCategories,fieldCategory} from './field-actions.mjs';

const text = (r,label,x,y,size,color = '#f9e7cb',weight = 650) => r.text(label,x,y,{size,color,weight});
const outline = (r,b,color,width) => r.outline(b.x,b.y,b.w,b.h,color,width);

export function drawActionRing(r,target,bounds,compact,ui,bind,choose) {
  const categories = new Map();
  for (const option of target.actions) {
    const key = fieldCategory(option);
    const category = categories.get(key) ?? {id:key,label:fieldCategories[key],locked:true};
    category.locked &&= option.status === 'locked' || option.status === 'unavailable';
    categories.set(key,category);
  }
  const list=[...categories.values()];
  if (!list.length) return;
  const maxRows=compact?Math.max(1,Math.floor((bounds.h-44)/48)):list.length;
  const columns=Math.ceil(list.length/maxRows);
  const rowCount=Math.ceil(list.length/columns);
  const columnStep=Math.min(182,Math.floor((bounds.w-16)/columns));
  const layout=radialMenuLayout(target,list.slice(0,rowCount),
    {...bounds,w:bounds.w-(columns-1)*columnStep},{compact,categories:true});
  const {anchor,header,items,railPoints}=layout;
  r.ring(anchor.x,anchor.y,compact ? 20 : 32,'#edbf82',2,.85);
  const first = railPoints[0];
  const last = railPoints.at(-1);
  r.line(anchor.x,anchor.y,first.x,(first.y+last.y)/2,'#c69b69',1.5,.65);
  for (let i=1;i<railPoints.length;i++) {
    const a=railPoints[i-1], b=railPoints[i];
    r.line(a.x,a.y,b.x,b.y,'#c69b69',2,.8);
  }
  r.rect(header.x,header.y,header.w,header.h,'#211b26',.98);
  r.text(target.label,header.x+10,header.y+4,{size:compact?14:16,weight:700,color:'#edbf82',
    maxWidth:header.w-20,maxLines:1});
  list.forEach((action,index)=>{
    const row=items[index%rowCount].rect;
    const column=Math.floor(index/rowCount);
    const b={...row,x:row.x+column*columnStep};
    const id='radial:'+action.id;
    const focused = ui.hover===id || ui.focus===id;
    r.rect(b.x+3,b.y+4,b.w,b.h,'#100c13',.7);
    r.rect(b.x,b.y,b.w,b.h,focused ? '#654636' : action.locked ? '#2b2733' : '#3b2c39');
    r.rect(b.x,b.y,3,b.h,action.locked?'#837779':'#bf9264');
    outline(r,b,focused?'#edbf82':'#967359',focused?2:1);
    text(r,action.label,b.x+13,b.y+(b.h-22)/2,17,action.locked?'#c3b6b4':'#f9e7cb');
    bind({...b,id,label:action.label,kind:'radial-category',run:()=>choose(action.id)});
  });
}

export function actionListLayout(r,bounds,options,{archive=false,faces=[]}={}) {
  const narrow=isNarrowViewport(bounds);
  const size=narrow?16:20, lineHeight=narrow?22:28, gap=8;
  const portrait = narrow ? rect(8,75,112,276) : LAYOUT.left;
  const head = portrait.x+portrait.w*.56;
  const header = archive
    ? rect(Math.max(12,(bounds.w-640)/2),18,Math.min(bounds.w-24,640),48)
    : rect(Math.max(8,head-82),narrow?14:74,narrow?160:210,46);
  const left = portrait.x+portrait.w+12;
  const right = bounds.w*(LAYOUT.right.x/LAYOUT.width)-12;
  const gaps=[];
  let edge=left;
  if (!narrow && !archive) {
    for (const face of [...faces].sort((a,b)=>a.x-b.x)) {
      const lo=face.x+face.w*.2-8;
      const hi=face.x+face.w*.8+8;
      if (hi<=edge || lo>=right) continue;
      if (lo>edge) gaps.push({x:edge,w:lo-edge});
      edge=Math.max(edge,hi);
    }
  }
  if (edge<right) gaps.push({x:edge,w:right-edge});
  const column = gaps.find(gap=>gap.w>=330) ?? gaps.reduce(
    (best,gap)=>gap.w>best.w?gap:best,{x:left,w:0});
  const x=archive?header.x:column.x;
  const width=archive?header.w:Math.min(narrow?420:480,Math.max(145,column.w));
  const y = header.y+header.h+(archive?12:20);
  const viewport = rect(x,y,width,Math.max(60,bounds.h-y-18));
  const buttonsRight = archive ? header.x+header.w : x+width;
  const close = archive ? rect(buttonsRight-78,header.y,78,44) : null;
  const back = archive ? null : rect(buttonsRight-164,header.y,78,44);
  let cursor=0;
  const rows=options.map(option=>{
    const lines=wrapBubbleText(option.label,width-50,size,{weight:650,measure:r.measure});
    const tag=option.redacted?'':
      option.status==='review'?'已读 · 回顾':
      option.status==='unavailable'?'已执行 · 无回顾':
      option.status==='locked'?'条件不足':option.cost>0?option.cost+' 时':'';
    const context = option.context ?? (option.status==='execute' &&
      option.fieldChoice?.category==='item' && option.toolName && !option.label.includes(option.toolName) ? option.toolName : '');
    const info=[context,tag].filter(Boolean).join(' · ');
    const infoLines=info?wrapBubbleText(info,width-50,14,{weight:550,measure:r.measure}):[];
    const h=Math.max(48,lines.length*lineHeight+infoLines.length*19+20);
    const row={option,lines,infoLines,tag,top:cursor,h};
    cursor+=h+gap;
    return row;
  });
  return {portrait,head,header,back,close,viewport,rows,size,lineHeight,
    maxScroll:Math.max(0,cursor-gap+8-viewport.h)};
}

function drawReplayMark(r,x,y) {
  for (const [dx,dy,w,h] of [[2,0,6,2],[8,2,2,6],[4,8,4,2],[0,2,2,4],[0,4,5,2]]) {
    r.rect(x+dx,y+dy,w,h,'#2a655d');
  }
}

export function drawActionList(r,bounds,layout,{archive,category,options,scrollY,hover,focus},bind,callbacks) {
  const {header,head,portrait,viewport,back,close,size,lineHeight,maxScroll,rows}=layout;
  r.rect(bounds.x,bounds.y,bounds.w,bounds.h,'#16111c',archive?.81:.32);
  if (!archive) {
    r.image('./assets/portrait-investigator.svg',portrait.x,portrait.y,portrait.w,portrait.h,
      {fit:'contain',sourceWidth:100,sourceHeight:246});
  }
  const thought=!archive && category==='inspect';
  const speech=!archive && category==='talk';
  const bubble={cornerStyle:thought?'thought':'speech'};
  if (archive) drawPixelNineSliceBox(r,header);
  else {
    const bottom=header.y+header.h;
    const gap=portrait.y-bottom;
    drawThoughtBubbleFrame(r,header,{dots:[
      {x:head-9,y:bottom+6,r:5},
      {x:head-3,y:bottom+Math.round(gap*.65)+3,r:4},
      {x:head+2,y:portrait.y+4,r:3},
    ]});
  }
  const title=archive?'现场记录':speech?'问些什么呢？':thought?'检查什么呢？':fieldCategories[category];
  text(r,title,header.x+15,header.y+12,18,'#30242c');
  for (const [b,id,label,run] of [[back,'field:back','返回',callbacks.back],[close,'field:close','返回',callbacks.close]]) {
    if (!b) continue;
    const active=hover===id||focus===id;
    r.rect(b.x,b.y,b.w,b.h,active?'#684e3c':'#322833');
    outline(r,b,active?'#edbf82':'#a3826d',active?2:1);
    r.text(label,b.x+b.w/2,b.y+11,{size:16,color:'#f9e7cb',weight:650,align:'center'});
    bind({...b,id,label,run});
  }
  if (!options.length) {
    text(r,'这里当前没有可选行动。',viewport.x,viewport.y+12,size);
    return;
  }
  const offset=Math.min(maxScroll,scrollY);
  r.pushClip(viewport.x,viewport.y,viewport.w+8,viewport.h);
  for (const {option,top,h,lines,infoLines,tag} of rows) {
    const y=viewport.y+top-offset;
    if (y+h<=viewport.y || y>=viewport.y+viewport.h) continue;
    const id='field:option:'+option.key;
    const b=rect(viewport.x,y,viewport.w-10,h);
    const dim=option.status==='locked'||option.status==='unavailable';
    const active=!option.redacted&&(hover===id||focus===id);
    drawPixelNineSliceBox(r,b,{...bubble,fillColor:dim?'#d7ced0':thought?'#e1f0e9':'#f8eee2',
      borderColor:active?'#a75c38':dim?'#7f7077':'#775745'});
    if (option.status==='review') drawReplayMark(r,b.x+13,b.y+16);
    else r.rect(b.x+15,b.y+18,5,5,dim?'#84757e':'#9c683f');
    lines.forEach((line,i)=>text(r,line,b.x+32,b.y+9+i*lineHeight,size,'#332731'));
    infoLines.forEach((line,i)=>text(r,line,b.x+32,b.y+9+lines.length*lineHeight+i*19,14,
      option.status==='review'?'#2a655d':'#63515b',550));
    const hitY=Math.max(y,viewport.y), hitBottom=Math.min(y+h,viewport.y+viewport.h);
    if (hitBottom-hitY>=44) {
      bind({...rect(b.x,hitY,b.w,hitBottom-hitY),id,label:[option.label,tag].filter(Boolean).join(' · '),
        kind:archive?'field-record':'field-purpose',actionId:option.id,keepFocus:true,
        disabled:dim,tabSkip:option.redacted,disabledReason:option.disabledReason,run:()=>callbacks.select(option,id)});
    }
  }
  r.popClip();
  if (maxScroll>0) {
    const h=Math.max(18,viewport.h*viewport.h/(viewport.h+maxScroll));
    r.rect(viewport.x+viewport.w,viewport.y,3,viewport.h,'#615060');
    r.rect(viewport.x+viewport.w,viewport.y+(viewport.h-h)*offset/maxScroll,3,h,'#efc58c');
  }
}
