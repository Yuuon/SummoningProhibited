// Shared logical geometry for canvas drawing and screen hit testing.
import { SCENE, SAFE_SCENE } from './hud-gl.mjs';
export const rect=(x,y,w,h)=>({x,y,w,h});
export function overlayBounds(kind,{target,eye}={}) {
  if(kind==='confirm') {
    if(eye||target?.dialogue) return rect(312,296,630,366);
    return rect(399,target&&target.y>=SAFE_SCENE.y+SAFE_SCENE.h*.60?174:296,642,366);
  }
  if(kind==='home') return rect(354,93,732,624);
  if(kind!=='inspect'&&kind!=='result') return rect(354,143,732,510);
  if(eye||target?.dialogue) return rect(312,310,630,346);
  return rect(399,target&&target.y>=SAFE_SCENE.y+SAFE_SCENE.h*.60?180:310,642,346);
}
export function confirmLayout(current={}) {
  const a=overlayBounds('confirm',current);
  const y=a.y+a.h-64;
  return {
    panel:a,
    confirm:rect(a.x+26,y,210,44),
    cancel:rect(a.x+250,y,160,44),
    close:rect(a.x+a.w-71,a.y+22,48,37),
  };
}
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const textUnits=s=>{
  let u=0;
  for(const ch of String(s??'')) u+=ch.codePointAt(0)>0x2e7f?1:.58;
  return u;
};
export function radialMenuLayout(target, actions=[], bounds=SCENE, {compact=false,categories=false}={}) {
  const list=Array.isArray(actions)?actions:[];
  const n=list.length;
  if(!target||n===0) return null;
  const margin=compact?8:16;
  const headerH=28, headerGap=compact?4:8, reasonH=categories?0:44, reasonGap=categories?0:8;
  const anchor={x:target.x+target.w/2, y:target.y+target.h/2};
  const availH=Math.max(120,bounds.h-margin*2-headerH-headerGap-reasonH-reasonGap);
  const rowMetrics=list.map(a=>{
    const costText=(a?.cost??0)>0?a.cost+' 时':'';
    const labelW=Math.ceil(textUnits(a?.label)*15.6);
    const costReserve=costText?Math.ceil(textUnits(costText)*13.5)+34:24;
    return {labelW,costReserve,neededW:labelW+costReserve};
  });
  const minWidth=compact?124:248;
  const maxNeededW=Math.max(minWidth,...rowMetrics.map(m=>m.neededW));
  const preliminaryBulge=n>=3?44:0;
  const maxBtnW=Math.min(compact?166:304,Math.max(compact?124:140,bounds.w-margin*2-preliminaryBulge));
  const btnW=clamp(maxNeededW,Math.min(minWidth,maxBtnW),maxBtnW);
  const needsWrap=rowMetrics.some(m=>m.neededW>btnW);
  let gap=compact?4:8;
  let btnH=compact?44:needsWrap?52:42;
  if(n*btnH+(n-1)*gap>availH) {
    gap=n>1?clamp(Math.floor((availH-n*30)/(n-1)),4,8):8;
    if (!compact) btnH=clamp(Math.floor((availH-(n-1)*gap)/n),24,needsWrap?52:42);
  }
  const step=btnH+gap;
  const listH=n*btnH+(n-1)*gap;
  const halfListH=listH/2;
  const halfSpan=((n-1)*step)/2;
  const bulge=n>=3?clamp(Math.round(halfSpan*.24),16,44):n===2?10:0;
  const curveBulge=n>=3?bulge:0;
  const finalBtnW=Math.min(btnW,Math.max(140,bounds.w-margin*2-curveBulge));
  const minArcCy=bounds.y+margin+headerH+headerGap+halfListH;
  const maxArcCy=bounds.y+bounds.h-margin-reasonH-reasonGap-halfListH;
  const arcCy=minArcCy<=maxArcCy?clamp(anchor.y,minArcCy,maxArcCy):(minArcCy+maxArcCy)/2;
  const preferredBaseX=Math.max(target.x+target.w+22,anchor.x+56);
  const minBaseX=bounds.x+margin;
  const maxBaseX=Math.max(minBaseX,bounds.x+bounds.w-margin-finalBtnW-curveBulge);
  const baseX=Math.round(clamp(preferredBaseX,minBaseX,maxBaseX));
  const radius=n>=3?(halfSpan*halfSpan+bulge*bulge)/(2*bulge):110;
  const arcCx=n>=3?baseX-(radius-bulge):n===2?baseX-Math.sqrt(Math.max(1,radius*radius-halfSpan*halfSpan)):baseX-radius;

  const items=list.map((action,i)=>{
    const itemCy=arcCy-halfListH+btnH/2+i*step;
    const dy=itemCy-arcCy;
    const dx=n>=3?Math.sqrt(Math.max(0,radius*radius-dy*dy))-(radius-bulge):0;
    const x=clamp(Math.round(baseX+dx),bounds.x+margin,bounds.x+bounds.w-margin-finalBtnW);
    const y=clamp(Math.round(itemCy-btnH/2),bounds.y+margin+headerH+headerGap,bounds.y+bounds.h-margin-reasonH-reasonGap-btnH);
    return {action,rect:rect(x,y,finalBtnW,btnH),dy};
  });

  const topY=items[0].rect.y;
  const bottomY=items[n-1].rect.y+items[n-1].rect.h;
  const headerX=clamp(baseX,bounds.x+margin,bounds.x+bounds.w-margin-finalBtnW);
  const header=rect(headerX,clamp(topY-headerGap-headerH,bounds.y+margin,bounds.y+bounds.h-margin-headerH),finalBtnW,headerH);
  const reasonW=Math.min(bounds.x+bounds.w-margin-headerX,Math.max(finalBtnW,276));
  const reasonBox=rect(headerX,clamp(bottomY+reasonGap,bounds.y+margin,bounds.y+bounds.h-margin-reasonH),reasonW,reasonH);

  const railPoints=[];
  const railInset=10;
  const railSpan=n>1?Math.max(halfSpan,24):26;
  const samples=12;
  for(let i=0;i<=samples;i++) {
    const t=i/samples;
    const py=arcCy-railSpan+t*railSpan*2;
    const dy=py-arcCy;
    const px=n>=3
      ?baseX-railInset+Math.sqrt(Math.max(0,radius*radius-dy*dy))-(radius-bulge)
      :baseX-railInset+(n===2?bulge*(1-(dy/railSpan)*(dy/railSpan)):6*(1-(dy/railSpan)*(dy/railSpan)));
    railPoints.push({
      x:clamp(Math.round(px),bounds.x+4,bounds.x+bounds.w-4),
      y:clamp(Math.round(py),bounds.y+4,bounds.y+bounds.h-4),
    });
  }
  const railMid=railPoints[Math.floor(railPoints.length/2)];
  return {anchor,arc:{cx:arcCx,cy:arcCy,r:radius,bulge},header,reasonBox,items,railPoints,railMid};
}
// Keep the save-and-return button below the landing menu's active rows.
// A repeated click stays on empty space even after full-page navigation.
const menuSlots={
  menu:{resume:[26,154,326,48],settings:[380,154,326,48],abandon:[26,234,326,48],'save-home':[380,234,326,48],legacy:[26,370,326,48]},
  settings:{'reduced-motion':[26,190,326,48],typewriter:[380,190,326,48],hints:[26,252,326,48],back:[26,316,210,48]},
  abandon:{confirm:[26,235,244,48],cancel:[292,235,220,48]},
  home:{continue:[26,277,324,51],'reform-justice':[26,207,324,51],'reform-wary':[380,207,324,51],new:[26,277,324,51],alternate:[380,277,324,51],'expedition-wary':[26,347,324,48],'expedition-indecisive':[380,347,324,48],'desire-self-interested':[26,412,324,48],'desire-justice':[380,412,324,48],'expedition-self-interested':[26,476,324,48],'campaign-justice':[380,476,324,48],settings:[26,542,168,44]}
};
export function mainMenuButton(kind, action) {
  const a=overlayBounds(kind), slot=menuSlots[kind]?.[action];
  return slot?rect(a.x+slot[0],a.y+slot[1],slot[2],slot[3]):null;
}
