// Shared logical geometry for canvas drawing and screen hit testing.
import { SAFE_SCENE } from './hud-gl.mjs';
export const rect=(x,y,w,h)=>({x,y,w,h});
export function overlayBounds(kind,{target,eye}={}) {
  if(kind!=='inspect'&&kind!=='result') return rect(354,143,732,510);
  if(eye||target?.dialogue) return rect(312,310,630,346);
  return rect(399,target&&target.y>=SAFE_SCENE.y+SAFE_SCENE.h*.60?180:310,642,346);
}
const menuSlots={
  menu:{resume:[26,154,326,48],'save-home':[380,154,326,48],settings:[26,218,326,48],abandon:[380,218,326,48],legacy:[26,370,326,48]},
  settings:{'reduced-motion':[26,190,326,48],back:[26,316,210,48]},
  abandon:{confirm:[26,235,244,48],cancel:[292,235,220,48]},
  home:{continue:[26,277,324,51],'reform-justice':[26,207,324,51],'reform-wary':[380,207,324,51],new:[26,277,324,51],alternate:[380,277,324,51],settings:[26,353,232,48]}
};
export function mainMenuButton(kind, action) {
  const a=overlayBounds(kind), slot=menuSlots[kind]?.[action];
  return slot?rect(a.x+slot[0],a.y+slot[1],slot[2],slot[3]):null;
}
