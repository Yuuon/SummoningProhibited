import { STORAGE_KEY, createRun, loadSave, view, dispatch } from './game.mjs';
import { createRenderer } from './webgl.mjs';
import { SCENE, drawHud, drawDialoguePortrait } from './hud-gl.mjs';
import { drawScene } from './scene-gl.mjs';

const canvas = document.getElementById('game');
const COLORS = { cream:'#f9e7cb', brass:'#edbf82', line:'#9c7350', cut:'#5b4442', muted:'#cbb8a8', paper:'#272331', ink:'#181721', shadow:'#100f15' };
const W=1440, H=810;
let initial;
try { initial=loadSave(localStorage.getItem(STORAGE_KEY)); } catch {}
let state=initial??createRun(), last=view(state), item=null, hits=[], hover=null, keyboard=null, point=null, dialog=initial?null:{kind:'welcome'}, lastPaint=0, scheduled=false;
let saveAvailable=true;
const ui={selectedItem:null,hover:null,notice:null,inDialogue:false};
const RECT=(x,y,w,h)=>({x,y,w,h});
const pick=(p,list=hits)=>p&&list.findLast(h=>p.x>=h.x&&p.y>=h.y&&p.x<h.x+h.w&&p.y<h.y+h.h);
const hit=(h)=>hits.push(h);
const currentAction=(id)=>last.actions.find(a=>a.id===id&&!a.disabled);
const clearFocus=()=>{ keyboard=null; hover=null; };
const tOptions=(size=19,color=COLORS.cream,weight=500,extra={})=>({size,color,weight,...extra});
let r;
try { r=createRenderer(canvas,{width:W,height:H,onInvalidate:queue}); }
catch (err) {
  canvas.setAttribute('aria-label','此浏览器未能初始化 WebGL。请检查硬件加速或换用支持 WebGL 的浏览器。');
  canvas.title=canvas.getAttribute('aria-label');
  console.error('WebGL initialization failed',err);
}
const sRect=(a,color,alpha)=>r.rect(a.x,a.y,a.w,a.h,color,alpha);
const oRect=(a,color,line,alpha)=>r.outline(a.x,a.y,a.w,a.h,color,line,alpha);
const which=(id)=>hover===id||keyboard===id;
const P = {
  dialog:RECT(354,143,732,510), contextual:RECT(399,310,642,346),
  corners:(a)=>[[a.x,a.y,1,1],[a.x+a.w,a.y,-1,1],[a.x,a.y+a.h,1,-1],[a.x+a.w,a.y+a.h,-1,-1]]
};
const aLabels={brief:'外勤任务简报',help:'外勤手册',journal:'调查案卷',combat:'现场交手',resupply:'关间交接与补给',complete:'本轮外勤已结',failed:'本轮外勤中止'};
function change(next) { dialog=next; clearFocus(); queue(); }
function reset(seed) {
  state=createRun(seed,last.wallet); last=view(state); item=null; persist();
  change(null);
}
function persist() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch { saveAvailable=false; }
}
function commit(what, obj=null) {
  const prior=last;
  state=dispatch(state,what); last=view(state); persist();
  if (last.phase==='combat') { item=null; change({kind:'combat'}); }
  else if (['complete','failed','resupply'].includes(last.phase)) { item=null; change({kind:last.phase}); }
  else if (what.type==='identify') change({kind:'result',title:'案卷更新',text:last.notice});
  else if (what.id==='roll') { change({kind:'result',title:'交锋记录',text:last.notice}); }
  else if (what.id.startsWith('go-') || prior.phase==='resupply') { item=null; change(null); }
  else if (what.id==='wait') change(null);
  else {
    item=null;
    change({kind:'result',title:obj?.label??'现场记录',text:last.notice,
        eye:obj?.dialogue&&obj.label, portrait:obj?.portrait, portraitKind:obj?.portraitKind});
  }
}
function bind(h){
  if (!h?.id) return;
  hit(h);
}
function panel(a,title,kicker='时空管理局／外勤档案',closable=true) {
  r.rect(a.x+7,a.y+10,a.w,a.h,'#0d0b0f',0.7);
  sRect(a,COLORS.paper); oRect(a,COLORS.line,2);
  for(const [x,y,i,j] of P.corners(a)) {
    r.line(x,y,x+18*i,y,COLORS.brass,3); r.line(x,y,x,y+18*j,COLORS.brass,3);
  }
  r.text(kicker,a.x+26,a.y+14,tOptions(14,COLORS.brass,700));
  r.text(title,a.x+26,a.y+38,tOptions(28,COLORS.cream,750,{maxWidth:a.w-120}));
  r.line(a.x+25,a.y+78,a.x+a.w-25,a.y+78,COLORS.cut,2);
  if(closable) button(RECT(a.x+a.w-71,a.y+22,48,37),'关闭','modal-close',()=>change(null),{quiet:true});
}
function button(a,label,id,run,{quiet=false,disabled=false,chosen=false}={}) {
  const active=!disabled&&which(id);
  sRect(a, disabled?'#302936':chosen?'#765743':active?'#6b4a3a':quiet?'#322a37':'#482f38');
  oRect(a,disabled?'#52414b':active||chosen?COLORS.brass:COLORS.line,active||chosen?2:1);
  r.text(label,a.x+a.w/2,a.y+(a.h-21)/2,tOptions(17,disabled?'#ab9b99':COLORS.cream,650,{align:'center',maxWidth:a.w-12}));
  if(!disabled) bind({...a,id,label,run});
}
function para(s,x,y,w,size=20,color=COLORS.cream) {
  r.text(s,x,y,tOptions(size,color,500,{maxWidth:w,lineHeight:size*1.5}));
}
function actionButtons(actions,a,y,idPrefix,run) {
  const cols=actions.length>1?2:1, ww=(a.w-52-12*(cols-1))/cols;
  actions.forEach((s,i)=>button(RECT(a.x+26+(ww+12)*(i%cols),y+47*Math.floor(i/cols),ww,40),
    s.label+(s.cost?' · '+s.cost+' 时':''),idPrefix+s.id,()=>run(s),{disabled:s.disabled}));
}
function hotspot(target){
  if(!target.actions?.length) return;
  change({kind:'inspect', target});
}
function showJournal() { change({kind:'journal',index:Math.max(0,last.evidence.length-1),suspect:null}); }
function doHud(h) {
  if(h.id==='journal') { if(last.phase==='explore') showJournal(); return; }
  if(h.id==='help') { change({kind:'help'}); return; }
  if(h.id.startsWith('item:')) {
    item=item===h.itemId?null:h.itemId??h.id.slice(5);
    clearFocus(); queue(); return;
  }
  const id=h.actionId??(h.id.startsWith('action:')?h.id.slice(7):'');
  if(!id) return;
  const a=currentAction(id); if(!a)return;
  if(id==='wait') change({kind:'inspect',target:{label:'行动钟',description:'暂留原处，时间会继续向前走。',actions:[a]}});
  else if(a.group==='navigate') change({kind:'inspect',target:{label:a.label,description:a.detail,actions:[a]}});
}
function reportText(reports){return reports.map(o=>o.title+'：'+o.grade).join('　');}
function drawJournal(a,d){
  const x=a.x+26,w=a.w-52;
  const proof=last.evidence[d.index];
  para(last.identity?'身份已确认，可回到主要区域选择收尾。':'选择一条已收录的证据，再选择被召唤者。',x,a.y+96,w,18,COLORS.muted);
  sRect(RECT(x,a.y+132,w,159),'#1e1c27');
  oRect(RECT(x,a.y+132,w,159),COLORS.cut,1);
  if(proof) {
    const badge=proof.kind==='fact'?'确定事实':'人物说法';
    r.text(badge+'  '+(d.index+1)+'／'+last.evidence.length,x+16,a.y+143,tOptions(14,COLORS.brass,650));
    r.text(proof.title,x+16,a.y+165,tOptions(21,COLORS.cream,700,{maxWidth:w-32}));
    para(proof.text,x+16,a.y+198,w-32,17);
  } else para('还没有材料。你可以调查场景中的物件、与人物交谈，或对需要比对的目标使用回声夹。',x+16,a.y+155,w-32,18,COLORS.muted);
  button(RECT(x,a.y+302,120,38),'上一条','proof-prev',()=>change({...d,index:d.index-1}),{quiet:true,disabled:d.index<=0});
  button(RECT(x+130,a.y+302,120,38),'下一条','proof-next',()=>change({...d,index:d.index+1}),{quiet:true,disabled:d.index>=last.evidence.length-1});
  if(last.identity)return;
  para('确认对象',x,a.y+358,w,16,COLORS.brass);
  for(let i=0;i<last.suspects.length;i++){
    const c=last.suspects[i];
    button(RECT(x+i*164,a.y+383,153,39),c.name,'suspect:'+c.id,()=>change({...d,suspect:c.id}),{chosen:d.suspect===c.id});
  }
  button(RECT(x+w-221,a.y+447,221,44),'提交身份与当前证据','identify-confirm',
    ()=>commit({type:'identify',suspectId:d.suspect,evidenceId:proof.id}),{disabled:!(proof&&d.suspect)});
}
function popup(current) {
  if(!current)return;
  const k=current.kind;
  const phase=['resupply','complete','failed','combat'].includes(k);
  const context=k==='inspect'||k==='result';
  const hasPortrait=!!(current.eye||current.target?.dialogue);
  let a=hasPortrait?RECT(312,310,630,346):context?P.contextual:P.dialog;
  if(context&&!current.eye&&!current.target?.dialogue&&current.target&&current.target.y>=SCENE.y+SCENE.h*0.60)
    a={...a,y:180};
  r.rect(0,0,W,H,'#100e16',context?.32:.63);
  if(current.eye || current.target?.dialogue) {
    drawDialoguePortrait(r,{inDialogue:true,dialogueLabel:current.eye??current.target.label,dialoguePortrait:current.portrait??current.target?.portrait,portraitKind:current.portraitKind??current.target?.portraitKind});
  }
  hits=[];
  const title=k==='welcome'?aLabels.brief:k==='inspect'?current.target.label:k==='result'?current.title:k==='handoff'?'确认关间安排':aLabels[k]??'外勤记录';
  const canClose=!phase&&k!=='welcome';
  panel(a,title,context?'现场交互':undefined,canClose);
  const x=a.x+26,w=a.w-52,y=a.y+96;
  if(k==='welcome') {
    para('再处理两起工单，就能请到假。先到钟楼，查清谁被召来，再决定怎么收尾。',x,y+15,w,24);
    para('发光的对象可以直接互动。某些线索没有提示；回声夹也能让特定目标显形。',x,y+118,w,19,COLORS.muted);
    button(RECT(x,y+275,310,53),'进入钟楼广场','start',()=>reset(0));
    button(RECT(x+323,y+275,310,53),'证物换位版','alt-start',()=>reset(1),{quiet:true});
  } else if(k==='inspect') {
    const obj=current.target, filtered=obj.actions.map(a=>currentAction(a.id)??{...a,disabled:true});
    para(obj.description||'确认后执行互动；离开不消耗时间。',x,y+6,w,21);
    actionButtons(filtered,a,y+136,'confirm:',s=>commit({type:'act',id:s.id},obj));
  } else if(k==='result') {
    para(current.text??'',x,y+8,w,21);
    button(RECT(x,y+166,180,42),'返回现场','result-back',()=>change(null));
  } else if(k==='journal') drawJournal(a,current);
  else if(k==='help') {
    para('点场景里泛金光的人物、物件或出口，确认后才会行动。地图也可以用来前往相邻区域。',x,y+5,w,19);
    para('有些线索不会发光，也没有悬停提示。选中手提箱里的回声夹，可以看到特定可调查位置。',x,y+84,w,19);
    para('Tab 切换可见目标，Enter 确认，Esc 关闭窗口或取消选中的道具。看案卷不会耗时。',x,y+163,w,19);
    para(saveAvailable?'当前浏览器自动保存进度。':'当前浏览器无法保存进度。',x,y+238,w,18,COLORS.muted);
    button(RECT(x,y+312,220,44),'回到现场','help-return',()=>change(null));
  } else if(k==='combat') {
    para(last.notice,x,y+12,w,21);
    para('你与守卫依次掷骰，倒地会损失行动时间，不会直接失败。',x,y+108,w,18,COLORS.muted);
    actionButtons(last.actions,a,y+256,'combat:',s=>commit({type:'act',id:s.id}));
  } else if(k==='resupply') {
    const o=last.reports.at(-1);
    para(reportText(last.reports),x,y+4,w,23,COLORS.brass);
    para(o?.summary??'',x,y+46,w,20);
    para('补给点数 '+last.budget+'。回局须交回当地物品，直行则保留。',x,y+137,w,19,COLORS.muted);
    actionButtons(last.actions,a,y+244,'resupply:',s=>change({kind:'handoff',selected:s}));
  } else if(k==='handoff') {
    para(current.selected.detail,x,y+12,w,22);
    button(RECT(x,y+254,280,44),'确认'+current.selected.label,'handoff-confirm',()=>commit({type:'act',id:current.selected.id}));
    button(RECT(x+292,y+254,200,44),'返回比较','handoff-back',()=>change({kind:'resupply'}),{quiet:true});
  } else if(k==='complete'||k==='failed') {
    para(reportText(last.reports)||'本轮没有结案。',x,y+12,w,22,COLORS.brass);
    para(k==='failed'?'行动时间耗尽，未结案件不计奖励。':'两起召唤事件已处理。',x,y+61,w,20);
    para('本轮入账：'+(last.award??0)+'　局外货币余额：'+last.wallet,x,y+128,w,21);
    button(RECT(x,y+258,246,50),'再次出征','restart',()=>reset(0));
    button(RECT(x+258,y+258,246,50),'试试证物换位版','alt-restart',()=>reset(1),{quiet:true});
  }
}
function paint(now) {
  if(!r||r.gl?.isContextLost())return;
  hits=[];
  r.begin('#15131a');
  const viewHover=dialog?null:(hover??keyboard);
  Object.assign(ui,{selectedItem:item,hover:viewHover,notice:last.notice,inDialogue:!!(dialog?.target?.dialogue||dialog?.eye)});
  drawHud(r,last,ui,bind,now);
  const world=drawScene(r,SCENE,last,item,now,viewHover?.startsWith('scene:')?viewHover.slice(6):viewHover)??[];
  if(last.phase==='explore') for(const obj of world) bind({...obj,id:'scene:'+obj.id,label:obj.label,hidden:obj.mode==='hidden',run:()=>hotspot(obj)});
  if(!dialog&&last.phase!=='explore') dialog={kind:last.phase};
  if(dialog) popup(dialog);
  const focus=keyboard&&hits.find(h=>h.id===keyboard);
  if(focus&&!focus.hidden) oRect(focus,COLORS.cream,2);
  r.end();
}
function queue() {
  if(!scheduled){ scheduled=true; requestAnimationFrame(frame); }
}
function frame(ms){
  scheduled=false;
  if(!lastPaint||ms-lastPaint>=25){lastPaint=ms;paint(ms/1000);}
  queue();
}
function keyStep(dir) {
  const visible=hits.filter(h=>!h.hidden);
  if(!visible.length)return;
  const n=visible.findIndex(h=>h.id===keyboard);
  keyboard=visible[(n<0?(dir===1?0:visible.length-1):(n+dir+visible.length)%visible.length)].id;
  hover=null;
}
function fire(h){ if(h){keyboard=null; hover=null; if(h.run) h.run(); else doHud(h); queue();} }
canvas.addEventListener('pointermove',e=>{
  point=r?.toLogical(e);
  const h=pick(point);
  hover=h?.hidden?null:h?.id??null;
  canvas.style.cursor=hover?'pointer':'default';
});
canvas.addEventListener('pointerleave',()=>{hover=null;point=null;canvas.style.cursor='default';});
canvas.addEventListener('pointerup',e=>{if(r&&e.button===0){canvas.focus({preventScroll:true});fire(pick(r.toLogical(e)));}});
window.addEventListener('keydown',e=>{
  if(!r)return;
  if(e.key==='Tab'){e.preventDefault();keyStep(e.shiftKey?-1:1);}
  else if(e.key==='Enter'||e.key===' '){const h=hits.find(k=>k.id===keyboard); if(h){e.preventDefault();fire(h);}}
  else if(e.key==='Escape'){
    if(dialog?.kind==='handoff')change({kind:'resupply'});
    else if(dialog&&!['welcome','resupply','complete','failed','combat'].includes(dialog.kind))change(null);
    else if(item){item=null;clearFocus();queue();}
  }
});
if(r){canvas.focus({preventScroll:true});queue();}
