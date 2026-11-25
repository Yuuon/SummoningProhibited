import { STORAGE_KEY, saveKeyForProfile, knownProfile, createRun, loadSave, view, dispatch } from './game.mjs';
import { createRenderer } from './webgl.mjs';
import { SCENE, SAFE_SCENE, drawHud, drawDialoguePortrait, drawMainMenu } from './hud-gl.mjs';
import { drawScene } from './scene-gl.mjs';
import { overlayBounds, mainMenuButton, radialMenuLayout, confirmLayout } from './ui-logic.mjs';

const canvas = document.getElementById('game');
const COLORS = { cream:'#f9e7cb', brass:'#edbf82', line:'#9c7350', cut:'#5b4442', muted:'#cbb8a8', paper:'#272331', ink:'#181721', shadow:'#100f15' };
const W=1440, H=810;
const profileParam=new URL(location.href).searchParams.get('reform');
const routeProfile=knownProfile(profileParam)?profileParam:undefined;
const SAVE_KEY=saveKeyForProfile(routeProfile), HOME_KEY=SAVE_KEY+':home', SETTINGS_KEY=STORAGE_KEY+':settings';
let initial, homeMode=null, settings={reducedMotion:false}, saveAvailable=true;
try {
  const stored=loadSave(localStorage.getItem(SAVE_KEY));
  if(stored?.reform===routeProfile) initial=stored;
  homeMode=localStorage.getItem(HOME_KEY);
  const savedSettings=JSON.parse(localStorage.getItem(SETTINGS_KEY));
  if(savedSettings?.reducedMotion===true) settings.reducedMotion=true;
} catch { saveAvailable=false; }
let state=initial??createRun(0,0,routeProfile), last=view(state), item=null, hits=[], hover=null, keyboard=null,
  dialog=homeMode||(!initial&&!routeProfile)?{kind:'home'}:phaseDialog(), radial=null, radialReasonText=null,
  lastPaint=0, scheduled=false, hudHidden=false, inputReady=false;
if(!initial&&routeProfile&&!homeMode) persist();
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
  corners:(a)=>[[a.x,a.y,1,1],[a.x+a.w,a.y,-1,1],[a.x,a.y+a.h,1,-1],[a.x+a.w,a.y+a.h,-1,-1]]
};
const aLabels={help:'外勤手册',journal:'调查案卷',combat:'现场交手',resupply:'关间交接与补给',complete:'本轮外勤已结',failed:'本轮外勤中止'};
function change(next) {
  dialog=next;
  if(next){radial=null;radialReasonText=null;}
  hits=[]; clearFocus(); canvas.style.cursor='default'; queue();
}
function phaseDialog() { return last.phase==='explore'?null:{kind:last.phase}; }
function visitProfile(profile) {
  if(profile===routeProfile) {
    if(homeMode==='saved') continueRun(dialog);
    else reset(0);
    return;
  }
  const next=new URL(location.href);
  if(profile) next.searchParams.set('reform',profile); else next.searchParams.delete('reform');
  location.assign(next.href);
}
function reset(seed) {
  state=createRun(seed,last.wallet,routeProfile); last=view(state); item=null; hudHidden=false; radial=null; radialReasonText=null;
  persist();
  setHome(null);
  change(null);
}
function persist(value=state) {
  try { localStorage.setItem(SAVE_KEY,JSON.stringify(value)); saveAvailable=true; return true; }
  catch { saveAvailable=false; return false; }
}
function setHome(mode) {
  try {
    if(mode) localStorage.setItem(HOME_KEY,mode);
    else localStorage.removeItem(HOME_KEY);
    homeMode=mode;
    return true;
  } catch { saveAvailable=false; return false; }
}
function pauseToHome(back) {
  if(!persist()||!setHome('saved')) { change({kind:'menu',back,error:'没能写入存档，尚未离开现场。'}); return; }
  item=null; hudHidden=false; radial=null; radialReasonText=null; change({kind:'home'});
}
function continueRun(home) {
  if(!setHome(null)) { change({...home,error:'没能更新本地存档。请检查浏览器设置。'}); return; }
  change(phaseDialog());
}
function abandonRun(back) {
  const cleared=createRun(0,last.wallet,routeProfile);
  if(!persist(cleared)||!setHome('idle')) { change({kind:'menu',back,error:'没能保存更改。'}); return; }
  state=cleared; last=view(state); item=null; hudHidden=false; radial=null; radialReasonText=null;
  change({kind:'home'});
}
function toggleMotion(screen) {
  const next={reducedMotion:!settings.reducedMotion};
  settings=next;
  try {
    localStorage.setItem(SETTINGS_KEY,JSON.stringify(next));
    change({...screen,error:null});
  } catch { change({...screen,error:'设置仅在当前页面生效。'}); }
}
function closeMenu(screen) {
  const backRadial=screen?.backRadial??null;
  change(screen?.back??null);
  if(!dialog&&backRadial&&last.phase==='explore'){radial={targetId:backRadial,inspectedId:null};queue();}
}
function openMenu() {
  if(dialog?.kind==='home')return;
  if(dialog?.kind==='menu') { closeMenu(dialog); return; }
  if(dialog?.kind==='settings'||dialog?.kind==='abandon') { change(dialog.returnTo); return; }
  const backRadial=!dialog&&radial?radial.targetId:null;
  change({kind:'menu',back:dialog??phaseDialog(),backRadial});
}
function closeRadial() {
  radial=null; radialReasonText=null; clearFocus(); canvas.style.cursor='default'; queue();
}
function openRadial(target) {
  if(!target?.actions?.length) return;
  if(radial?.targetId===target.id) { closeRadial(); return; }
  radial={targetId:target.id,inspectedId:null}; radialReasonText=null; clearFocus(); canvas.style.cursor='default'; queue();
}
function actionUsable(a) {
  if(!a) return false;
  const live=currentAction(a.id);
  return !!live&&(live.group!=='item'||item===live.itemId);
}
function openConfirm(target, action, returnRadial=null) {
  if(!actionUsable(action)) return;
  const live=currentAction(action.id);
  change({kind:'confirm',target,action:live,actionId:live.id,returnRadial,committed:false});
}
function cancelConfirm(current) {
  const backId=current?.returnRadial??null;
  change(null);
  if(backId&&last.phase==='explore'){radial={targetId:backId,inspectedId:null};queue();}
}
function confirmExecute(current) {
  if(!inputAllowed()||current.committed) return;
  const live=currentAction(current.actionId);
  if(!live||(live.group==='item'&&item!==live.itemId)) { cancelConfirm(current); return; }
  current.committed=true;
  commit({type:'act',id:live.id},current.target);
}
function dismiss() {
  if(dialog?.kind==='menu') closeMenu(dialog);
  else if(dialog?.kind==='settings'||dialog?.kind==='abandon')change(dialog.returnTo);
  else if(dialog?.kind==='handoff')change({kind:'resupply'});
  else if(dialog?.kind==='confirm')cancelConfirm(dialog);
  else if(dialog&&!['home','resupply','complete','failed','combat'].includes(dialog.kind))change(null);
  else if(radial)closeRadial();
  else if(item){item=null;clearFocus();queue();}
}
function inputAllowed() { return inputReady&&!r?.lost&&!r?.gl?.isContextLost(); }
function commit(what, obj=null) {
  const prior=last;
  radial=null; radialReasonText=null;
  state=dispatch(state,what); last=view(state); persist();
  if (last.phase==='combat') { item=null; change({kind:'combat'}); }
  else if (['complete','failed','resupply'].includes(last.phase)) { item=null; change({kind:last.phase}); }
  else if (what.type==='identify') change({kind:'result',title:'案卷更新',text:last.notice});
  else if (what.id==='roll') { change({kind:'result',title:'交锋记录',text:last.notice}); }
  else if (last.area.id!==prior.area.id || prior.phase==='resupply') { item=null; change(null); }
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
  if(closable) button(RECT(a.x+a.w-71,a.y+22,48,37),'关闭','modal-close',dismiss,{quiet:true});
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
function showJournal() { change({kind:'journal',index:Math.max(0,last.evidence.length-1),suspect:null}); }
function doHud(h) {
  if(h.id==='journal') { if(last.phase==='explore') showJournal(); return; }
  if(h.id==='menu') { openMenu(); return; }
  if(h.id==='weapon') { change({kind:'weapon'}); return; }
  if(h.id==='help') { change({kind:'help'}); return; }
  if(h.id.startsWith('item:')) {
    item=item===h.itemId?null:h.itemId??h.id.slice(5);
    clearFocus(); queue(); return;
  }
  const id=h.actionId??(h.id.startsWith('action:')?h.id.slice(7):'');
  if(!id) return;
  const a=currentAction(id); if(!a)return;
  if(id==='wait') openConfirm({label:'行动钟',description:'暂留原处，时间会继续向前走。'},a,null);
  else if(a.group==='navigate') openConfirm({label:a.label,description:a.detail},a,null);
}
function drawRadial(target) {
  const layout=radialMenuLayout(target,target.actions,SCENE);
  if(!layout) { radialReasonText=null; return; }
  const {anchor,header,reasonBox,items,railPoints,railMid}=layout;
  r.ring(anchor.x,anchor.y,target.mode==='hidden'?20:32,COLORS.brass,2,.85);
  if(railPoints.length>1) {
    const startX=Math.min(railMid.x,Math.max(anchor.x,target.x+target.w-4));
    r.line(startX,anchor.y,railMid.x,railMid.y,COLORS.brass,1.5,.55);
    for(let i=0;i<railPoints.length-1;i++) {
      r.line(railPoints[i].x,railPoints[i].y,railPoints[i+1].x,railPoints[i+1].y,COLORS.brass,2,.72);
    }
    r.circle(railPoints[0].x,railPoints[0].y,3,COLORS.brass,.85);
    r.circle(railPoints[railPoints.length-1].x,railPoints[railPoints.length-1].y,3,COLORS.brass,.85);
  }
  r.rect(header.x+3,header.y+4,header.w,header.h,'#0d0b0f',.65);
  sRect(header,'#1b1824',.96);
  oRect(header,COLORS.line,1.5);
  r.rect(header.x+1,header.y+1,3,header.h-2,COLORS.brass);
  r.text(target.label||'现场目标',header.x+12,header.y+5,tOptions(14,COLORS.brass,700,{maxWidth:header.w-20,maxLines:1}));
  bind({...header,id:'radial:header',label:target.label||'现场目标',kind:'radial-header',hidden:true,tabSkip:true,run:()=>{}});

  const focusedId=hover??keyboard;
  const focusedItem=items.find(it=>'radial:'+it.action.id===focusedId)??null;
  const reasonItem=focusedItem
    ?(focusedItem.action.disabled?focusedItem:null)
    :items.find(it=>it.action.disabled&&it.action.id===radial?.inspectedId)??null;

  for(const {action,rect:b} of items) {
    const id='radial:'+action.id;
    const disabled=!!action.disabled;
    const active=which(id)||(disabled&&reasonItem?.action.id===action.id);
    const isTool=action.group==='item';
    const tickX=Math.max(4,b.x-10);
    r.line(tickX,b.y+b.h/2,b.x,b.y+b.h/2,disabled?'#6a5a60':COLORS.brass,1.5,disabled?.55:.8);
    r.rect(b.x+4,b.y+5,b.w,b.h,'#0d0b0f',.68);
    sRect(b,disabled?(active?'#342c39':'#25212d'):active?'#6b4a3a':isTool?'#2a3f44':'#3a2934',.97);
    oRect(b,disabled?(active?'#a78e80':'#564751'):active?COLORS.brass:isTool?'#8eeadb':COLORS.line,active?2:1.5);
    r.rect(b.x+1,b.y+1,3,b.h-2,disabled?'#6d5c62':active?COLORS.brass:isTool?'#8eeadb':'#c69362');
    const costText=action.cost>0?action.cost+' 时':'';
    const baseSize=b.h<34?13:15;
    const costSize=Math.max(12,baseSize-2);
    const costOpts=tOptions(costSize,disabled?'#7f7175':COLORS.brass,650,{align:'right'});
    const costW=costText?Math.ceil(r.measure(costText,costOpts)):0;
    const labelMaxW=Math.max(48,b.w-12-(costText?costW+22:12));
    const labelColor=disabled?'#9d9093':COLORS.cream;
    let labelSize=baseSize;
    while(labelSize>13&&r.measure(action.label,tOptions(labelSize,labelColor,650))>labelMaxW) labelSize--;
    const singleLine=r.measure(action.label,tOptions(labelSize,labelColor,650))<=labelMaxW;
    if(singleLine) {
      const textY=b.y+Math.max(4,Math.floor((b.h-labelSize*1.35)/2));
      r.text(action.label,b.x+12,textY,tOptions(labelSize,labelColor,650,{maxWidth:labelMaxW,maxLines:1}));
    } else {
      const wrapSize=b.h>=48?14:13;
      const lh=b.h>=48?18:16;
      const textY=b.y+Math.max(3,Math.floor((b.h-lh*2)/2));
      r.text(action.label,b.x+12,textY,tOptions(wrapSize,labelColor,650,{maxWidth:labelMaxW,lineHeight:lh,maxLines:2}));
    }
    if(costText) {
      const costY=b.y+Math.max(4,Math.floor((b.h-costSize*1.35)/2));
      r.text(costText,b.x+b.w-10,costY,costOpts);
    }
    bind({
      ...b,id,label:action.label,kind:'radial-action',actionId:action.id,disabled,
      disabledReason:action.disabledReason??null,keepFocus:disabled,
      run:disabled?()=>{if(radial)radial.inspectedId=action.id;}:()=>openConfirm(target,action,target.id),
    });
  }

  if(reasonItem?.action.disabledReason) {
    radialReasonText=reasonItem.action.disabledReason;
    r.rect(reasonBox.x+3,reasonBox.y+4,reasonBox.w,reasonBox.h,'#0d0b0f',.68);
    sRect(reasonBox,'#1b1824',.97);
    oRect(reasonBox,'#a78e80',1.5);
    r.rect(reasonBox.x+1,reasonBox.y+1,3,reasonBox.h-2,'#c69362');
    r.text(radialReasonText,reasonBox.x+12,reasonBox.y+7,tOptions(13,'#e8d0bc',550,{maxWidth:reasonBox.w-20,lineHeight:17,maxLines:2}));
    bind({...reasonBox,id:'radial:reason',label:radialReasonText,kind:'radial-reason',hidden:true,tabSkip:true,run:()=>{}});
  } else {
    radialReasonText=null;
  }
}
function reportText(reports){return reports.map(o=>o.title+'：'+o.grade).join('　');}
function drawJournal(a,d){
  const x=a.x+26,w=a.w-52;
  const proof=last.evidence[d.index];
  para(last.identity?'身份已确认，可回到主要区域选择收尾。':last.identitySourcesRequired>1?'选择人选和一条身份事实，案卷须能从 '+last.identitySourcesRequired+' 处独立来源佐证。':'选择一条已收录的证据，再选择被召唤者。',x,a.y+96,w,18,COLORS.muted);
  sRect(RECT(x,a.y+132,w,159),'#1e1c27');
  oRect(RECT(x,a.y+132,w,159),COLORS.cut,1);
  if(proof) {
    const badge=proof.kind==='fact'?'确定事实':'人物说法';
    const source=proof.sourceLabel;
    r.text(badge+(source?' · 来源：'+source:'')+'  '+(d.index+1)+'／'+last.evidence.length,x+16,a.y+143,tOptions(14,COLORS.brass,650));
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
  const context=k==='inspect'||k==='confirm'||k==='result';
  const a=overlayBounds(k,current);
  r.rect(0,0,W,H,'#100e16',context?.32:.63);
  if(current.eye || current.target?.dialogue) {
    drawDialoguePortrait(r,{inDialogue:true,dialogueLabel:current.eye??current.target.label,dialoguePortrait:current.portrait??current.target?.portrait,portraitKind:current.portraitKind??current.target?.portraitKind});
  }
  hits=[];
  const liveConfirm=k==='confirm'?(currentAction(current.actionId)??current.action):null;
  const title=k==='confirm'?(liveConfirm?.label??'确认行动'):k==='inspect'?current.target.label:k==='result'?current.title:k==='handoff'?'确认关间安排':({home:'异世界召唤？禁止！',menu:'主菜单',settings:'设置',abandon:'放弃本轮？',weapon:'万用雨伞'})[k]??aLabels[k]??'外勤记录';
  const canClose=!phase&&k!=='home';
  panel(a,title,k==='confirm'?'行动确认':context?'现场交互':undefined,canClose);
  const x=a.x+26,w=a.w-52,y=a.y+96;
  if(k==='home') {
    para(routeProfile?'《改革》试玩：每个版本各自保存，不会替换原型 0.1 的调查。':'外勤工单等着你。查清谁被召来，再决定怎么处理。',x,y+15,w,23);
    para(current.error??'点发光的目标展开行动；有些线索只在选中回声夹后显形。',x,y+76,w,17,current.error?'#efb6a8':COLORS.muted);
    for(const [p,name] of [['justice','正义感'],['wary','多疑']]) {
      const own=routeProfile===p, label=own?(homeMode==='saved'?'继续试玩 · ':'重新试玩 · '):'试办改革 · ';
      button(mainMenuButton(k,'reform-'+p),label+name,'home-reform-'+p,()=>visitProfile(p),{chosen:own});
    }
    if(routeProfile) button(mainMenuButton(k,'new'),'返回原型 0.1','home-legacy',()=>visitProfile(),{quiet:true});
    else if(homeMode==='saved')button(mainMenuButton(k,'continue'),'继续调查','home-continue',()=>continueRun(current));
    else {
      button(mainMenuButton(k,'new'),'原型 0.1 · 开始调查','home-new',()=>reset(0));
      button(mainMenuButton(k,'alternate'),'证物换位版','home-alternate',()=>reset(1),{quiet:true});
    }
    button(mainMenuButton(k,'settings'),'设置','home-settings',()=>change({kind:'settings',returnTo:current}),{quiet:true});
  } else if(k==='menu') {
    para(current.error??'现场已暂停。返回调查不会消耗行动时间。',x,y+14,w,21,current.error?'#efb6a8':COLORS.muted);
    button(mainMenuButton(k,'resume'),'返回调查','menu-resume',()=>closeMenu(current),{quiet:true});
    button(mainMenuButton(k,'save-home'),'保存并返回主菜单','menu-save-home',()=>pauseToHome(current.back));
    button(mainMenuButton(k,'settings'),'设置','menu-settings',()=>change({kind:'settings',returnTo:current}),{quiet:true});
    button(mainMenuButton(k,'abandon'),'放弃本轮','menu-abandon',()=>change({kind:'abandon',returnTo:current}),{quiet:true,disabled:last.phase==='complete'||last.phase==='failed'});
    para('H 显示／隐藏现场界面　·　Esc 关闭当前浮窗',x,y+231,w,18,COLORS.muted);
    if(routeProfile) button(mainMenuButton(k,'legacy'),'返回原型 0.1','menu-legacy',()=>{
      if(!persist()){change({...current,error:'没能保存试玩进度，尚未离开。'});return;}
      visitProfile();
    },{quiet:true});
  } else if(k==='settings') {
    para(current.error??'关闭脉动后，互动目标仍保留光环与标签。',x,y+16,w,20,COLORS.muted);
    button(mainMenuButton(k,'reduced-motion'),'减少光效动画：'+(settings.reducedMotion?'开':'关'),'settings-reduced-motion',()=>toggleMotion(current),{chosen:settings.reducedMotion});
    button(mainMenuButton(k,'back'),'返回','settings-back',dismiss,{quiet:true});
  } else if(k==='abandon') {
    para('本轮的行动和案卷将结束，已经取得的局外货币会保留。',x,y+16,w,22);
    button(mainMenuButton(k,'confirm'),'确认放弃本轮','abandon-confirm',()=>abandonRun(current.returnTo.back));
    button(mainMenuButton(k,'cancel'),'取消','abandon-cancel',dismiss,{quiet:true});
  } else if(k==='weapon') {
    para('角色武器与能力',x,y+12,w,22,COLORS.brass);
    const entries=['致命武器攻击','非致命武器攻击','技能','魔法'];
    entries.forEach((label,i)=>{
      button(RECT(x+(i%2)*348,y+84+Math.floor(i/2)*57,330,46),label+' · 待定','weapon-category-'+i,()=>{}, {disabled:true});
    });
    para('仅显示分类。具体动作与规则待定。',x,y+231,w,19,COLORS.muted);
  } else if(k==='confirm') {
    const obj=current.target, live=liveConfirm;
    const unavailable=!actionUsable(current.action);
    const layout=confirmLayout(current);
    const targetName=live?.meta?.target||obj?.label||'现场';
    const costLabel=(live?.cost??0)>0?live.cost+' 行动时间':'不消耗行动时间';
    const tools=live?.meta?.tools??[];
    const consumes=live?.meta?.consumes??[];
    const toolLabel=tools.length?'使用工具（不消耗）：'+tools.join('、'):'使用工具：无';
    const consumeLabel='物品消耗：'+(consumes.length
      ?consumes.map(c=>c.amount!=null?`${c.label} × ${c.amount}${c.unit??''}`:c.label).join('、')
      :'无');
    sRect(RECT(x,y-4,w,92),'#1e1c27');
    oRect(RECT(x,y-4,w,92),COLORS.cut,1);
    r.text('目标：'+targetName,x+14,y+6,tOptions(16,COLORS.cream,650,{maxWidth:w-180,maxLines:1}));
    r.text('耗时：'+costLabel,x+w-14,y+6,tOptions(16,COLORS.brass,700,{align:'right'}));
    r.text(toolLabel,x+14,y+34,tOptions(15,tools.length?'#8eeadb':COLORS.muted,600,{maxWidth:w-28,maxLines:1}));
    r.text(consumeLabel,x+14,y+60,tOptions(15,consumes.length?'#efb6a8':COLORS.muted,600,{maxWidth:w-28,maxLines:1}));
    para(live?.detail||obj?.description||'确认后执行该行动；取消不消耗时间。',x,y+102,w,18,COLORS.cream);
    button(layout.confirm,'确定','confirm-ok',()=>confirmExecute(current),{disabled:unavailable});
    button(layout.cancel,'取消','confirm-cancel',()=>cancelConfirm(current),{quiet:true});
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
    button(RECT(x,y+258,207,50),'再次出征','restart',()=>reset(last.seed));
    if(!last.reform)button(RECT(x+222,y+258,207,50),'试试证物换位版','alt-restart',()=>reset(1),{quiet:true});
    button(RECT(x+444,y+258,207,50),'返回主菜单','finish-home',()=>{setHome('idle');change({kind:'home'});},{quiet:true});
  }
}
function paint(now) {
  if(!r||r.lost||r.gl?.isContextLost()) { hits=[]; radialReasonText=null; inputReady=false; return; }
  inputReady=false; hits=[];
  if(!r.begin('#15131a'))return;
  const viewHover=dialog?null:(hover??keyboard);
  const worldHover=viewHover?.startsWith('scene:')?viewHover.slice(6):viewHover;
  Object.assign(ui,{selectedItem:item,hover:radial?null:viewHover,notice:last.notice,inDialogue:!!(dialog?.target?.dialogue||dialog?.eye),reducedMotion:settings.reducedMotion});
  const world=drawScene(r,SCENE,last,item,now,worldHover,SAFE_SCENE,settings)??[];
  const activeRadialTarget=!dialog&&last.phase==='explore'&&radial
    ?world.find(h=>h.id===radial.targetId)??null
    :null;
  if(radial&&!dialog&&!activeRadialTarget) { radial=null; radialReasonText=null; }
  if(last.phase==='explore'&&!activeRadialTarget) {
    for(const obj of world) bind({...obj,id:'scene:'+obj.id,label:obj.label,kind:'scene',hidden:obj.mode==='hidden',run:()=>openRadial(obj)});
  }
  if(!hudHidden&&dialog?.kind!=='home') drawHud(r,last,ui,activeRadialTarget?null:bind,now);
  if(activeRadialTarget) {
    bind({x:0,y:0,w:W,h:H,id:'radial:dismiss',label:'关闭菜单',kind:'radial-dismiss',hidden:true,tabSkip:true,run:closeRadial});
    for(const obj of world) {
      const same=obj.id===activeRadialTarget.id;
      bind({...obj,id:'scene:'+obj.id,label:obj.label,kind:'scene',hidden:obj.mode==='hidden',tabSkip:true,
        run:()=>(same?closeRadial():openRadial(obj))});
    }
    drawRadial(activeRadialTarget);
  } else {
    radialReasonText=null;
  }
  if(!dialog&&last.phase!=='explore') dialog=phaseDialog();
  if(dialog) {
    popup(dialog);
    if(!hudHidden&&!['home','settings','abandon'].includes(dialog.kind))
      drawMainMenu(r,{...ui,hover:hover??keyboard},bind);
  }
  const focus=keyboard&&hits.find(h=>h.id===keyboard);
  if(focus&&!focus.hidden) oRect(focus,COLORS.cream,2);
  r.end();
  inputReady=!r.lost&&!r.gl?.isContextLost();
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
  const visible=hits.filter(h=>!h.hidden&&!h.tabSkip);
  if(!visible.length)return;
  const n=visible.findIndex(h=>h.id===keyboard);
  keyboard=visible[(n<0?(dir===1?0:visible.length-1):(n+dir+visible.length)%visible.length)].id;
  hover=null;
  queue();
}
function fire(h){
  if(h&&inputAllowed()){
    if(!h.keepFocus){keyboard=null; hover=null;}
    if(h.run) h.run(); else doHud(h);
    queue();
  }
}
if(typeof globalThis!=='undefined') {
  globalThis.__uiHitDebug=()=>({
    inputReady:inputAllowed(),
    hudHidden,
    dialogKind:dialog?.kind??null,
    radialTarget:radial?.targetId??null,
    radialReason:radialReasonText,
    hover,
    keyboard,
    hits:hits.map(({x,y,w,h,id,label,kind,hidden,disabled,disabledReason,actionId})=>({
      x,y,w,h,id,label,
      ...(kind?{kind}:{}),
      ...(hidden?{hidden:true}:{}),
      ...(disabled?{disabled:true}:{}),
      ...(disabledReason?{disabledReason}:{}),
      ...(actionId?{actionId}:{}),
    })),
  });
}
canvas.addEventListener('pointermove',e=>{
  if(!inputAllowed())return;
  const h=pick(r.toLogical(e));
  hover=h?.hidden?null:h?.id??null;
  canvas.style.cursor=!hover?'default':h?.disabled?'not-allowed':'pointer';
});
canvas.addEventListener('pointerleave',()=>{hover=null;canvas.style.cursor='default';});
canvas.addEventListener('pointerup',e=>{if(inputAllowed()&&(e.button===0||e.pointerType==='touch')){canvas.focus({preventScroll:true});fire(pick(r.toLogical(e)));}});
window.addEventListener('keydown',e=>{
  if(!inputAllowed())return;
  if(e.key.toLowerCase()==='h'&&!e.repeat&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
    hudHidden=!hudHidden; hits=[]; clearFocus(); canvas.style.cursor='default'; queue();
  } else if(e.key.toLowerCase()==='m'&&!e.repeat&&!e.ctrlKey&&!e.metaKey&&!e.altKey)openMenu();
  else if(e.key==='Tab'){e.preventDefault();keyStep(e.shiftKey?-1:1);}
  else if(e.key==='Enter'||e.key===' '){const h=hits.find(k=>k.id===keyboard); if(h){e.preventDefault();fire(h);}}
  else if(e.key==='Escape')dismiss();
});
canvas.addEventListener('webglcontextlost',()=>{inputReady=false;hits=[];radialReasonText=null;clearFocus();canvas.style.cursor='default';});

if(r){canvas.focus({preventScroll:true});queue();}
