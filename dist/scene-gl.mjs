/** Intrinsic world-scene hit geometry; positions are normalized within the rendered scene. */
import { drawV03Backdrop } from './v03-ui.mjs';
import { drawV04Sprite } from './v04-ui.mjs';
const sceneFiles = {
  square: 'plaza', office: 'records', tower: 'belfry', pier: 'ferry', store: 'warehouse',
};
const imageURLs = Object.fromEntries(Object.entries(sceneFiles).map(([area, file]) => [
  area, new URL('./assets/' + file + '.svg', import.meta.url).href,
]));
const object = (id, label, description, kind, u, v, actions, mode = 'visible') =>
  ({id, label, description, kind, u, v, actions, mode});
const scenes = {
  square: [
    object('office-door', '文书房', '半掩的房门通往文书房。', 'door', .13, .44, ['go-office']),
    object('tower-door', '钟楼内侧', '一道石阶通向铜钟下面。', 'door', .86, .43, ['go-tower']),
    object('magistrate', '执政官', '灰金刺绣罩衣。他正在向围观者解释召唤的来由。', 'official', .24, .73, ['talk-official', 'press']),
    object('miya', '弥娅', '临时钟匠，袖口还沾着修钟用的铜粉。', 'worker', .48, .76, ['talk-miya', 'compare-miya']),
    object('ino', '伊诺', '城中抄写员，佩着写有「异客」的胸牌。', 'clerk', .74, .73, ['talk-ino', 'compare-ino']),
    object('register-board', '公示架', '一册登记簿摊开在公示架上。', 'notice', .64, .43, ['inspect-register']),
    object('case-table', '结案文书', '身份已确认。在这里决定召唤事件的收尾方式。', 'folder', .91, .80, ['ideal', 'compromise', 'forced', 'fight']),
  ],
  office: [
    object('square-door', '返回广场', '顺原路回到钟楼广场。', 'door', .12, .51, ['go-square']),
    object('register-desk', '登记簿', '文书房里的卷册记录着当班和召唤。', 'book', .48, .68, ['inspect-register']),
    object('transfer-note', '交接便条', '桌上摊着一张交接用的纸条。', 'book', .48, .68, ['inspect-note']),
    object('copper-key', '铜纹钥', '翻过案边，发现了落在阴影里的铜纹钥。', null, .76, .67, ['take-key'], 'hidden'),
  ],
  tower: [
    object('square-door', '返回广场', '顺石阶返回钟楼广场。', 'door', .14, .53, ['go-square']),
    object('tower-echo', '召唤残响', '回声夹使召唤余响显形；可以采集现场痕迹。', 'plinth', .53, .67, ['scan-echo'], 'tool'),
  ],
  pier: [
    object('warehouse-door', '前往仓房', '从栈桥渡口通往仓房；有工具可走近门。', 'door', .86, .43, ['go-store']),
    object('ferry-sign', '渡口告示', '一张新贴的告示向来往行人说明召唤的事。', 'notice', .19, .53, ['inspect-sign']),
    object('shipwright', '修船人', '手边是一袋受潮的工具，没带货运凭据。', 'worker', .37, .76, ['talk-shipwright', 'compare-shipwright']),
    object('merchant', '货主', '正在清点船货，在本地的收货名册上有姓名。', 'clerk', .65, .74, ['compare-merchant']),
    object('case-table', '结案文书', '确认身份之后，可以安排落脚或送返。', 'folder', .89, .80, ['ideal', 'compromise']),
  ],
  store: [
    object('pier-door', '返回渡口', '回到渡口，找在场的人比对线索。', 'door', .13, .52, ['go-pier']),
    object('warehouse-echo', '召唤残响', '回声夹使手推车附近的召唤残响显形。', 'crate', .60, .65, ['scan-echo'], 'tool'),
  ],
};
const guard = object('guard', '钟楼守卫', '盾牌拦在路中央。行动前确认要掷骰交手。', 'guard', .53, .73, ['roll']);
function sceneObjects(view) {
  if (view.phase === 'combat') return [guard];
  if (view.phase !== 'explore') return [];
  if (view.isV03) return view.authoredHotspots ?? [];
  return [...(scenes[view.area?.id]??[]),...(view.authoredHotspots??[])];
}
function boundsOf(bounds, obj) {
  const {x,y,w,h}=bounds;
  return {cx:x+obj.u*w, cy:y+obj.v*h,
    unit:Math.min(w/800, h/500) || 1};
}
function presentAction(a, selectedItem) {
  if (a.group === 'item' && (!a.itemId || selectedItem !== a.itemId)) {
    if (a.disabled) return a;
    return {
      ...a,
      disabled: true,
      posture: 'select-tool',
      disabledReason: '请先在随身手提箱选中' + (a.toolName || '对应道具'),
    };
  }
  return a;
}
function getActions(obj, view, selectedItem) {
  const matched = (view.actions ?? []).filter(a => obj.actions.includes(a.id));
  if (obj.mode === 'tool' || obj.mode === 'hidden') {
    return matched.filter(a =>
      a.posture !== 'completed' &&
      (a.group !== 'item' || selectedItem === a.itemId)
    );
  }
  return matched
    .filter(a => a.posture !== 'completed')
    .map(a => presentAction(a, selectedItem));
}
function hittable(obj, actions) {
  // Tool-revealed and hidden objects require an immediately executable action;
  // visible hotspots stay interactive whenever they have available or meaningfully locked actions.
  if (obj.mode === 'tool' || obj.mode === 'hidden') {
    return actions.some(a => !a.disabled);
  }
  return actions.length > 0;
}
function markerMode(obj, actions) {
  if (obj.mode !== 'visible') return obj.mode;
  return actions.some(a => a.group === 'item' && !a.disabled) ? 'tool' : 'visible';
}
function singleTravelAction(view, actions) {
  return view?.isV04 && actions.length === 1 && actions[0].v03Type === 'travel' && !actions[0].disabled && actions[0].cost > 0
    ? actions[0]
    : null;
}
function hotspotChip(obj, actions, view, cx, top, unit) {
  if (obj.mode === 'hidden') return null;
  const singleTravel = singleTravelAction(view, actions);
  const returnGate = view?.confrontation?.canReturn ? view.confrontation.returnGate : null;
  const isReturnReady = Boolean(
    returnGate &&
      returnGate.targetId === obj.id &&
      actions.some(a => a.id === returnGate.actionId && !a.disabled)
  );
  const label = singleTravel
    ? `${obj.label} · ${singleTravel.cost}时`
    : isReturnReady
    ? `${obj.label} · 可送还`
    : obj.label;
  const maxUnits = singleTravel || isReturnReady ? 172 : 135;
  const w = Math.min(maxUnits, Math.max(55, [...label].length * 14 + 14)) * unit;
  const h = 23 * unit;
  return {x:cx-w/2, y:top, w, h, label};
}
export function pointInRect(p, b) {
  return !!p && !!b && p.x >= b.x && p.y >= b.y && p.x < b.x + b.w && p.y < b.y + b.h;
}
export function pointInHotspot(target, p) {
  if (!target || !p) return false;
  if (Array.isArray(target.hitRects) && target.hitRects.length) {
    return target.hitRects.some(b => pointInRect(p, b));
  }
  return pointInRect(p, target);
}
const CHARACTER_SPRITE_KINDS = new Set(['official', 'worker', 'clerk', 'guard']);

function objectVisualBounds(bounds, obj) {
  const {cx, cy, unit} = boundsOf(bounds, obj);
  const character = CHARACTER_SPRITE_KINDS.has(obj.kind);
  const ww = (character ? 78 : obj.mode === 'hidden' ? 40 : 74) * unit;
  const hh = (character ? 116 : obj.mode === 'hidden' ? 36 : 82) * unit;
  const top = cy - (character ? 96 : obj.mode === 'hidden' ? 24 : 56) * unit;
  const body = {x: cx - ww / 2, y: top, w: ww, h: hh};
  return {cx, cy, unit, character, body, top};
}

function isObjectRenderedInFrame(obj, target, view) {
  if (!obj) return false;
  if (obj.mode === 'hidden' || (obj.mode === 'tool' && !target)) return false;
  // Seed-specific desk/board and post-identification document don't exist in the other state.
  if ((obj.liveOnly || ['case-table', 'register-board', 'register-desk', 'transfer-note'].includes(obj.id)) &&
      !(view.actions ?? []).some(a => obj.actions.includes(a.id))) return false;
  return true;
}

function buildRenderedObjectEntry(obj, target, playBounds) {
  const {character, body} = objectVisualBounds(playBounds, obj);
  const chip = target?.chip ?? null;
  return {
    id: obj.id,
    ...body,
    chip,
    label: obj.label,
    description: obj.description,
    actions: target?.actions ?? [],
    mode: obj.mode ?? 'visible',
    rendered: true,
    spriteKind: obj.kind ?? null,
    isCharacter: character || obj.dialogue === true || Boolean(obj.portraitKind),
    ...(obj.speakerId ? {speakerId: obj.speakerId} : {}),
    ...(obj.stageGroup ? {stageGroup: obj.stageGroup} : {}),
    ...(obj.protectGroup ? {protectGroup: obj.protectGroup} : {}),
    ...(obj.protected === true ? {protected: true} : {}),
    ...(obj.protectWithSpeaker === true ? {protectWithSpeaker: true} : {}),
    dialogue: typeof obj.dialogue === 'boolean' ? obj.dialogue : (character && obj.kind !== 'guard'),
    portraitKind: obj.portraitKind ?? (character ? obj.kind : null),
  };
}

/**
 * Pure geometry of objects actually rendered in this frame (independent of whether they currently
 * have executable interactive actions). Hidden objects are NEVER included even if they have actions;
 * visible drawn characters ARE included even when all their actions are completed/unavailable.
 */
export function renderedSceneObjects(playBounds, view, selectedItem) {
  const active = hotspots(playBounds, view, selectedItem);
  const rendered = [];
  for (const obj of sceneObjects(view)) {
    const target = active.find(a => a.id === obj.id) ?? null;
    if (!isObjectRenderedInFrame(obj, target, view)) continue;
    rendered.push(buildRenderedObjectEntry(obj, target, playBounds));
  }
  return rendered;
}

export function hotspots(bounds, view, selectedItem) {
  const found = [];
  for (const obj of sceneObjects(view)) {
    const actions = getActions(obj, view, selectedItem);
    if (!hittable(obj, actions)) continue;
    const {cx, unit, character, body, top} = objectVisualBounds(bounds, obj);
    const chip = hotspotChip(obj, actions, view, cx, top, unit);
    const hitRects = chip && chip.w > body.w ? [body, {x:chip.x, y:chip.y, w:chip.w, h:chip.h}] : [body];
    found.push({id:obj.id, ...body, chip, hitRects,
      label:obj.label,description:obj.description,actions,mode:markerMode(obj,actions),
      spriteKind:obj.kind??null,
      ...(obj.speakerId?{speakerId:obj.speakerId}:{}),
      ...(obj.stageGroup?{stageGroup:obj.stageGroup}:{}),
      ...(obj.protectGroup?{protectGroup:obj.protectGroup}:{}),
      ...(obj.protected===true?{protected:true}:{}),
      ...(obj.protectWithSpeaker===true?{protectWithSpeaker:true}:{}),
      dialogue:typeof obj.dialogue==='boolean'?obj.dialogue:(character && obj.kind!=='guard'),
      portraitKind:obj.portraitKind??(character?obj.kind:null)});
  }
  return found;
}

const people = {
  official:['#514f60','#7c6f6c','#bf9b58','#e4b993','#767172'],
  worker:['#283d4d','#466f77','#91b7b5','#d89f78','#352b3a'],
  clerk:['#463648','#7c5361','#c38e8e','#be876d','#362937'],
  guard:['#3b4557','#667180','#a9bab8','#a67563','#889496'],
};
function sprite(r, kind, x, y, scale) {
  const rect=(dx,dy,w,h,c,a=1)=>r.rect(x+dx*scale,y+dy*scale,w*scale,h*scale,c,a);
  if (people[kind]) {
    const [shadow,coat,trim,skin,hair]=people[kind];
    rect(-21,-4,42,8,'#0e141b',.75); rect(-14,-25,11,24,shadow); rect(4,-25,11,24,shadow);
    rect(-17,-4,15,5,'#172131'); rect(4,-4,15,5,'#172131');
    rect(-21,-54,42,30,shadow); rect(-16,-55,32,35,coat);
    rect(-18,-57,36,8,trim); rect(-13,-56,26,8,coat);
    rect(-7,-53,3,30,trim); rect(4,-52,3,28,trim,.85);
    rect(-14,-43,27,4,trim,.35); rect(-18,-26,36,8,shadow);
    rect(-23,-38,7,12,skin); rect(17,-38,7,12,skin);
    rect(-12,-76,24,23,hair); rect(-8,-72,17,19,skin);
    rect(-12,-72,4,14,hair); rect(7,-69,6,12,hair);
    rect(-4,-65,3,2,'#34222c'); rect(5,-65,2,2,'#34222c');
    rect(0,-59,7,2,'#884d57');
    if (kind==='official') {
      rect(-14,-80,28,8,'#25263b'); rect(-17,-75,34,4,trim); rect(-2,-83,5,6,trim);
      rect(23,-33,3,30,trim);
    } else if (kind==='worker') {
      rect(-12,-75,23,6,'#3b4f58'); rect(-16,-71,30,3,trim);
      rect(20,-32,13,11,'#77554a'); rect(24,-37,6,5,trim);
    } else if (kind==='clerk') {
      rect(-12,-73,5,22,hair); rect(7,-73,7,22,hair);
      rect(5,-43,13,8,'#d7c092'); rect(8,-41,6,2,'#79614f');
    } else {
      rect(-17,-78,34,12,trim); rect(-5,-73,10,7,'#33394b');
      rect(13,-44,26,27,'#8d6947'); rect(17,-40,18,17,'#b38a64'); rect(24,-40,4,17,'#e0af66');
    }
    return;
  }
  if (kind === 'door') {
    rect(-21,-43,42,55,'#263347'); rect(-17,-41,34,50,'#856c54');
    rect(-13,-37,26,45,'#303d51'); rect(-12,-31,24,40,'#414e60');
    rect(-9,-29,2,38,'#4b6173'); rect(8,-12,5,4,'#d4aa65');
    rect(-23,7,46,5,'#716760'); rect(-21,-45,42,6,'#978270');
  } else if (kind === 'notice') {
    rect(-16,-28,5,29,'#534835'); rect(11,-28,5,29,'#534835');
    rect(-21,-39,42,19,'#885e46'); rect(-16,-36,32,13,'#ceb288');
    rect(-10,-32,20,2,'#705846'); rect(-10,-27,14,2,'#705846'); rect(-24,-39,48,3,'#574b42');
  } else if (kind === 'book' || kind === 'folder') {
    rect(-23,-15,46,19,'#5b473b'); rect(-25,-16,50,5,'#92735d');
    rect(-15,-28,30,14,kind==='folder'?'#87644c':'#5e4753');
    rect(-12,-26,24,8,'#d3bf99'); rect(-2,-26,3,8,'#897057');
    rect(-8,-22,4,1,'#746454'); rect(4,-22,7,1,'#746454');
    rect(-20,-9,4,13,'#766053'); rect(16,-9,4,13,'#766053');
  } else if (kind === 'plinth') {
    rect(-28,-9,56,13,'#586272'); rect(-23,-18,46,14,'#717482');
    rect(-27,-20,54,5,'#848797'); rect(-18,-8,37,12,'#535969');
    rect(-14,-19,28,2,'#9d94a0',.5);
  } else if (kind === 'crate') {
    rect(-22,-22,43,25,'#59483e'); rect(-20,-23,39,4,'#8b725e');
    rect(-17,-18,4,20,'#776552'); rect(13,-18,4,20,'#776552');
    rect(-17,-18,31,2,'#7d6a56'); rect(-16,-9,31,2,'#7d6a56');
    rect(22,-6,8,8,'#556272');
  } else {
    drawV04Sprite(r, kind, x, y, scale);
  }
}

/** Draw a distinct matching pixel character as an inspect/dialogue portrait. */
export function drawWorldPortrait(r,bounds,kind) {
  if (!people[kind]) return false;
  const {x,y,w,h}=bounds, u=Math.min(w/79,h/96);
  r.rect(x,y,w,h,'#22212d');
  r.circle(x+w/2,y+h*.49,Math.min(w,h)*.31,'#4a3a46',.55);
  sprite(r,kind,x+w/2,y+h*.92,u);
  return true;
}

const GOLD='#efba72', TOOL='#8eeadb', LOCKED='#b7a598';
// Screen coverage and authored interactive placements are independent.
export function drawScene(r, bounds, view, selectedItem, t=0, hover=null, playBounds=bounds, settings={}) {
  const {x,y,w,h}=bounds, area=view.area?.id;
  r.rect(x,y,w,h,'#233447');
  const image=view.area?.image?new URL('./assets/'+view.area.image,import.meta.url).href:(view.isV03?null:imageURLs[area]);
  if(image) r.image(image,x,y,w,h,{fit:'cover'});
  else if(view.isV03) drawV03Backdrop(r,bounds,view.area,view.moment);
  if (!view.isV03 && view.moment==='黄昏') r.rect(x,y,w,h,'#362447',.21);
  const active = hotspots(playBounds,view,selectedItem);
  const rendered = [];
  const hoverId=typeof hover==='string'?hover:hover?.id;
  for (const obj of sceneObjects(view)) {
    const {cx,cy,unit}=boundsOf(playBounds,obj);
    const target=active.find(a=>a.id===obj.id) ?? null;
    if (!isObjectRenderedInFrame(obj, target, view)) continue;
    const ready=target?.actions?.some(a=>!a.disabled);
    const col=!ready?LOCKED:target?.mode==='tool'?TOOL:GOLD;
    const over=target?.id===hoverId;
    const pulse=settings.reducedMotion?.78:.72+.22*Math.sin(t*4+obj.u*10);
    if(target) {
      r.circle(cx,cy-6*unit,28*unit,col,over?.27:(ready?.10:.06)*pulse);
      r.ring(cx,cy-7*unit,28*unit,col,over?2*unit:unit,over?.85:(ready?.49:.36)*pulse);
    }
    sprite(r,obj.kind,cx,cy,unit);
    if(target?.chip) {
      const {x:chipX, y:chipY, w:chipW, h:chipH, label:chipLabel} = target.chip;
      r.rect(chipX, chipY, chipW, chipH, '#17202d', .95);
      r.outline(chipX, chipY, chipW, chipH, col, unit, over?1:(ready?.73:.55));
      r.text(chipLabel, chipX+chipW/2, chipY+2*unit, {size:14*unit, weight:700, color:col, align:'center'});
    }
    rendered.push(buildRenderedObjectEntry(obj, target, playBounds));
  }
  Object.defineProperty(active, 'renderedObjects', {
    value: rendered,
    enumerable: false,
    configurable: true,
  });
  return active;
}
