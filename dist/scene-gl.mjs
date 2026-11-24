/** Intrinsic world-scene hit geometry; positions are normalized within the rendered scene. */
const sceneFiles = {
  square: 'plaza', office: 'records', tower: 'belfry', pier: 'ferry', store: 'warehouse', works:'reform-works',control:'reform-control',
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
  works: [
    object('control-door','调压机房','穿过连廊可检查接收环和调压系统。','door',.86,.40,['go-control']),
    object('reform-poster','工务会公告','盖着工务会的章。你可以阅读公告或问领班消息来自哪。','notice',.17,.43,['reform-poster','reform-repeat']),
    object('reform-copy','接收副印','凭档号核对抄件与原件是否同源。','book',.44,.43,['reform-copy']),
    object('reform-witness','独立查证','这里有人留下了不经工务会的现场记录。','notice',.67,.43,['reform-witness']),
    object('eve','伊芙','她收起手里的工约附表，等你说明来意。','worker',.36,.75,['reform-wish','compare-eve']),
    object('eda','埃达','本地工牌上刻着一串旧编号。','clerk',.60,.75,['compare-eda']),
    object('case-table','结案文书','确认身份后可选择如何送返。','folder',.88,.80,['ideal','compromise','assist-repair']),
  ],
  control: [
    object('works-door','返回前庭','通往泵站前庭。','door',.16,.48,['go-works']),
    object('reform-arrival','接收环原簿','环形仪表在铜纸上压出与接收事件同刻的记录。','book',.39,.63,['reform-arrival']),
    object('reform-condition','调压检修台','这里能核实伊芙要求的条件。','plinth',.75,.63,['reform-condition']),
    object('reform-echo','接收环残响','回声夹让环上的召唤残响显形。','crate',.55,.43,['scan-echo'],'tool'),
  ],
  pier: [
    object('warehouse-door', '前往仓房', '从栈桥渡口通往仓房；有工具可走近门。', 'door', .86, .43, ['go-store']),
    object('old-lift','旧货梯','停在码头的检修吊篮。可先校准路轨，再乘它往返仓房。','plinth',.53,.46,['diagnose-lift','ride-lift']),
    object('ferry-sign', '渡口告示', '一张新贴的告示向来往行人说明召唤的事。', 'notice', .19, .53, ['inspect-sign']),
    object('shipwright', '修船人', '手边是一袋受潮的工具，没带货运凭据。', 'worker', .37, .76, ['talk-shipwright', 'compare-shipwright']),
    object('merchant', '货主', '正在清点船货，在本地的收货名册上有姓名。', 'clerk', .65, .74, ['compare-merchant']),
    object('case-table', '结案文书', '确认身份之后，可以安排落脚或送返。', 'folder', .89, .80, ['ideal', 'compromise']),
  ],
  store: [
    object('pier-door', '返回渡口', '回到渡口，找在场的人比对线索。', 'door', .13, .52, ['go-pier']),
    object('old-lift','旧货梯','先前校准的吊篮在仓房等候。','plinth',.79,.50,['ride-lift']),
    object('warehouse-echo', '召唤残响', '回声夹使手推车附近的召唤残响显形。', 'crate', .60, .65, ['scan-echo'], 'tool'),
  ],
};
const guard = object('guard', '钟楼守卫', '盾牌拦在路中央。行动前确认要掷骰交手。', 'guard', .53, .73, ['roll']);
function sceneObjects(view) {
  if (view.phase === 'combat') return [guard];
  if (view.phase !== 'explore') return [];
  const objects=scenes[view.area?.id]??[];
  if(view.area?.id!=='works') return objects;
  const wary=view.reform==='wary';
  return objects.map(o=>o.id==='eve'?{...o,description:wary?'她让出半步，绕到排风管后面，免得交谈被工务会听到。':'她把保证书搁在闸轮旁，请值班工人先留下。'}:
    o.id==='reform-witness'?{...o,label:wary?'装卸员的封袋':'值班交接簿',
      description:wary?'装卸员把接收环的底片单独装袋，未交给工务会。':'值班员自行保管的交接签底，不是工务会的抄件。'}:o);

}
function boundsOf(bounds, obj) {
  const {x,y,w,h}=bounds;
  return {cx:x+obj.u*w, cy:y+obj.v*h,
    unit:Math.min(w/800, h/500) || 1};
}
function getActions(obj, view, selectedItem) {
  return (view.actions ?? []).filter(a =>
    obj.actions.includes(a.id) &&
    (a.group !== 'item' || selectedItem === a.itemId)
  );
}
function hittable(obj, actions) {
  // Continue showing unavailable resolutions next to available ones, but don't create
  // a hit region if all ordinary actions have already been collected.
  return actions.some(a => !a.disabled);
}
function markerMode(obj, actions) {
  if (obj.mode !== 'visible') return obj.mode;
  return actions.some(a => a.group === 'item' && !a.disabled) ? 'tool' : 'visible';
}
export function hotspots(bounds, view, selectedItem) {
  const found = [];
  for (const obj of sceneObjects(view)) {
    const actions = getActions(obj, view, selectedItem);
    if (!hittable(obj, actions)) continue;
    const {cx,cy,unit} = boundsOf(bounds, obj);
    const character = ['official', 'worker', 'clerk', 'guard'].includes(obj.kind);
    const ww = (character ? 78 : obj.mode === 'hidden' ? 40 : 74)*unit;
    const hh = (character ? 116 : obj.mode === 'hidden' ? 36 : 82)*unit;
    found.push({id:obj.id,x:cx-ww/2,y:cy-(character ? 96 : obj.mode === 'hidden' ? 24 : 56)*unit,w:ww,h:hh,
      label:obj.label,description:obj.description,actions,mode:markerMode(obj,actions),
      dialogue:character && obj.kind!=='guard',portraitKind:character?obj.kind:null});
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

const GOLD='#efba72', TOOL='#8eeadb';
// Screen coverage and authored interactive placements are independent.
export function drawScene(r, bounds, view, selectedItem, t=0, hover=null, playBounds=bounds, settings={}) {
  const {x,y,w,h}=bounds, area=view.area?.id;
  r.rect(x,y,w,h,'#233447');
  if (imageURLs[area]) r.image(imageURLs[area],x,y,w,h,{fit:'cover'});
  if (view.moment==='黄昏') r.rect(x,y,w,h,'#362447',.21);
  const active = hotspots(playBounds,view,selectedItem);
  const hoverId=typeof hover==='string'?hover:hover?.id;
  for (const obj of sceneObjects(view)) {
    const {cx,cy,unit}=boundsOf(playBounds,obj);
    const target=active.find(a=>a.id===obj.id);
    if (obj.mode==='hidden' || (obj.mode==='tool' && !target)) continue;
    // Seed-specific desk/board and post-identification document don't exist in the other state.
    if (['case-table', 'register-board', 'register-desk', 'transfer-note','old-lift'].includes(obj.id) &&
        !(view.actions ?? []).some(a=>obj.actions.includes(a.id))) continue;
    const col=target?.mode==='tool'?TOOL:GOLD;
    const over=target?.id===hoverId;
    const pulse=settings.reducedMotion?.78:.72+.22*Math.sin(t*4+obj.u*10);
    if(target) {
      r.circle(cx,cy-6*unit,28*unit,col,over?.27:.10*pulse);
      r.ring(cx,cy-7*unit,28*unit,col,over?2*unit:unit,over?.85:.49*pulse);
    }
    sprite(r,obj.kind,cx,cy,unit);
    if(target) {
      const top = ['official','worker','clerk','guard'].includes(obj.kind)?cy-96*unit:cy-56*unit;
      const chipW=Math.min(135,Math.max(55,[...obj.label].length*14+14))*unit;
      r.rect(cx-chipW/2,top,chipW,23*unit,'#17202d',.95);
      r.outline(cx-chipW/2,top,chipW,23*unit,col,unit,over?1:.73);
      r.text(obj.label,cx,top+2*unit,{size:14*unit,weight:700,color:col,align:'center'});
    }
  }
  return active;
}
