import { STORAGE_KEY, saveKeyForProfile, knownProfile, createRun, loadSave, view, dispatch } from './game.mjs';
import { createRenderer } from './webgl.mjs';
import { SCENE, SAFE_SCENE, LAYOUT, drawHud, drawDialoguePortrait, drawMainMenu, computeRecentClueLayout, resolveSuitcaseSelectedCaption } from './hud-gl.mjs';
import { drawScene, pointInHotspot, renderedSceneObjects } from './scene-gl.mjs';
import { overlayBounds, mainMenuButton, radialMenuLayout, confirmLayout } from './ui-logic.mjs';
import {
  isKnownExpedition,
  saveKeyForExpedition,
  createV03RunForProfile,
  getUseActionsForItem,
  getPairMatchActionsForItem,
  getDiscardActionForItem,
  getRearrangeActions,
  getTransitionOption,
  canResumeV03FromHome,
  buildPickupCommandArgs,
  findAlternatePickupRotation,
  resolvePreviewGridItems,
  buildPairMatchCommandArgs,
  computeRearrangeCandidates,
  loadV03Engine,
  adaptV03View,
  buildV03Command,
  reasonText,
} from './v03-adapter.mjs';
import { validPlacements } from './v03-packing.mjs';
import { createV03SlotCoordinator } from './v03-storage.mjs';
import {
  minimapLayout,
  expandedMapLayout,
  settlementLayout,
  transitionPreviewLayout,
} from './v03-layout.mjs';
import {
  drawV03ExpandedMapModal,
  drawV03SettlementModal,
  drawV03TransitionPreviewModal,
  drawV03ReportsLedgerModal,
  drawV03UsePickerModal,
  drawV03PickupConfirmModal,
  drawV03PairMatchModal,
  drawV03RearrangeModal,
  describeV03NodeStatus,
} from './v03-ui.mjs';
import {
  V04_DESIRE_URL_PARAM,
  V04_DESIRE_SELF_INTERESTED_PROFILE,
  resolveCaseRoute,
  loadV04DesireEngine,
  createV04DesireRunForProfile,
  adaptV04DesireView,
  synthesizeV04Notice,
} from './v04-route.mjs';
import {
  drawV04SettlementModal,
  drawV04Journal,
  v04SettlementLayout,
  v04ResultSectionsLayout,
  drawV04ReadOnlySections,
  v04ConfrontationCardLayout,
  drawV04ConfrontationCard,
} from './v04-ui.mjs';
import {
  isNarrowViewport,
  HUD_RIGHT_RAIL_X,
  registerFullBodyPortrait,
  unregisterFullBodyPortrait,
  resetFullBodyPortraits,
  getFullBodyPortraitAsset,
  getScenePaginationOptions,
  createNarrowBoardPointerState,
  invalidateNarrowBoardPointer,
  handleNarrowBoardPointerDown,
  handleNarrowBoardPointerMove,
  handleNarrowBoardPointerUp,
  handleNarrowBoardPointerCancel,
  computeScrollYToRevealCard,
  normalizeSceneV1,
  extractSceneFromCommitResult,
  createScenePlayer,
  capturePlaybackBackdropSnapshot,
  buildPlaybackBackdropView,
  getSceneBeatSnapshot,
  advanceScenePlayer,
  skipScenePlayer,
  replayScenePlayer,
  findSpeakerAnchor,
  projectSpeakerAnchorToViewport,
  sceneOverlayLayout,
  drawV04SceneOverlay,
  isMobilePortraitRotateBlocked,
  drawMobilePortraitRotateOverlay,
  v04RecentClueModalLayout,
  drawV04RecentClueModal,
  defaultSelectedCardId,
  buildInvestigationBoardModel,
  v04BoardLayout,
  drawV04InvestigationBoard,
  v04NarrowSettingsLayout,
  drawV04NarrowSettingsModal,
} from './v04-investigation-ui.mjs';

const canvas = document.getElementById('game');
const COLORS = { cream:'#f9e7cb', brass:'#edbf82', line:'#9c7350', cut:'#5b4442', muted:'#cbb8a8', paper:'#272331', ink:'#181721', shadow:'#100f15' };
const W=1440, H=810;

const urlParams=new URL(location.href).searchParams;
const route=resolveCaseRoute(urlParams,{isKnownExpedition,saveKeyForExpedition,knownProfile,saveKeyForProfile});
const desireParam=route.desireParam;
const expeditionParam=route.expeditionParam;
const isV04DesireRoute=route.isV04Desire;
const isV03Route=route.isContractRoute;
const unknownRouteParam=route.unknownRouteParam;
const routeProfile=route.routeProfile;
const SAVE_KEY=route.saveKey;
const HOME_KEY=route.homeKey;
const SETTINGS_KEY=STORAGE_KEY+':settings';
const contractProfile=()=>isV04DesireRoute?desireParam:expeditionParam;
const adaptContractView=(raw,opts={})=>isV04DesireRoute
  ? adaptV04DesireView(raw,{saveNamespace:SAVE_KEY,...opts})
  : adaptV03View(raw,{saveNamespace:SAVE_KEY,...opts});
const createContractRun=(seed=0)=>isV04DesireRoute
  ? createV04DesireRunForProfile(v03Engine,seed,desireParam)
  : createV03RunForProfile(v03Engine,seed,expeditionParam);

let initial=null, homeMode=null, settings={reducedMotion:false,typewriter:true}, saveAvailable=true;
let v03Engine=null, v03Slot=null, v03Status=isV03Route?'loading':'legacy', v03Error=null, v03HasVerifiedSave=false, v03Busy=false;
const sessionScenes=new Map();
let state=null, last=null, lastWorldHotspots=[], lastRenderedSceneObjects=[], lastRecentClueLayout=null, lastConfrontationCardLayout=null;
let hitCoordSpace='logical', lastNarrowBoardLayout=null;
const narrowPointerState=createNarrowBoardPointerState();
let item=null, hits=[], hover=null, keyboard=null,
  dialog=null, radial=null, radialReasonText=null,
  mapFeedbackNodeId=null, mapFeedbackText=null,
  lastPaint=0, scheduled=false, hudHidden=false, inputReady=false;

try {
  const savedSettings=JSON.parse(localStorage.getItem(SETTINGS_KEY));
  if(savedSettings?.reducedMotion===true) settings.reducedMotion=true;
  if(savedSettings?.typewriter===false) settings.typewriter=false;
} catch { saveAvailable=false; }

if(!isV03Route) {
  try {
    if(SAVE_KEY) {
      const stored=loadSave(localStorage.getItem(SAVE_KEY));
      if(stored?.reform===routeProfile) initial=stored;
      homeMode=localStorage.getItem(HOME_KEY);
    }
  } catch { saveAvailable=false; }
  state=initial??createRun(0,0,routeProfile);
  last=view(state);
  dialog=unknownRouteParam
    ? {kind:'home',error:route.routeError||'未识别的试玩参数；为保护既有存档，未写入默认存档键。'}
    : homeMode||(!initial&&!routeProfile)
    ? {kind:'home'}
    : phaseDialog();
  if(!initial&&routeProfile&&!homeMode&&SAVE_KEY) persist();
} else {
  dialog={kind:'v03-loading'};
}

const ui={selectedItem:null,hover:null,focus:null,notice:null,inDialogue:false,mapFeedbackNodeId:null,mapFeedbackText:null};
const RECT=(x,y,w,h)=>({x,y,w,h});
const pick=(p,list=hits)=>p&&list.findLast(h=>pointInHotspot(h,p));
const hit=(h)=>hits.push(h);
const currentAction=(id)=>last?.actions?.find(a=>a.id===id&&!a.disabled)??null;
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

function activeViewportBounds() {
  const bounds=canvas?.getBoundingClientRect?.();
  if(bounds&&bounds.width>0&&bounds.height>0) {
    return {x:0,y:0,w:Math.round(bounds.width),h:Math.round(bounds.height)};
  }
  const vp=r?.getViewport?.();
  return vp?{x:0,y:0,w:vp.width,h:vp.height}:SCENE;
}
function isTouchMobileDevice() {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches === true;
}
function isMobilePortraitGuardActive() {
  return isMobilePortraitRotateBlocked(activeViewportBounds(), {
    isTouchMobile: isTouchMobileDevice(),
    isV04Scene: dialog?.kind === 'v04-scene',
  });
}
function useViewportOverlayFor(current) {
  if(!current) return false;
  const vp=activeViewportBounds();
  if(!isNarrowViewport(vp)) return false;
  if(current.kind==='v04-scene') return true;
  if(current.kind==='recent-clue-full') return true;
  if(current.kind==='settings') return true;
  if(current.kind==='journal'&&last?.isV04&&last?.investigation?.version===1) return true;
  return false;
}
function isNarrowClueBoardActive() {
  return (
    hitCoordSpace==='viewport'&&
    dialog?.kind==='journal'&&
    last?.isV04&&
    last?.investigation?.version===1&&
    !!lastNarrowBoardLayout&&
    lastNarrowBoardLayout.mode==='narrow'&&
    isNarrowViewport(activeViewportBounds())
  );
}
function needsNarrowBoardTouchTakeover() {
  if(!r||r.lost||r.gl?.isContextLost()) return false;
  if(dialog?.kind!=='journal'||!last?.isV04||last?.investigation?.version!==1) return false;
  if(!isNarrowViewport(activeViewportBounds())) return false;
  if(!lastNarrowBoardLayout||lastNarrowBoardLayout.mode!=='narrow') return false;
  return (lastNarrowBoardLayout.cardMaxScroll??0)>0||(lastNarrowBoardLayout.detailMaxScroll??0)>0;
}
function syncCanvasTouchAction() {
  if(!canvas) return;
  const want=needsNarrowBoardTouchTakeover()?'none':'';
  if(canvas.style.touchAction!==want) canvas.style.touchAction=want;
}
function toActivePoint(e) {
  return hitCoordSpace==='viewport'?r.toViewport(e):r.toLogical(e);
}
function pointInBox(pt, box) {
  return !!pt&&!!box&&pt.x>=box.x&&pt.x<=box.x+box.w&&pt.y>=box.y&&pt.y<=box.y+box.h;
}
function scrollNarrowBoard(zone, deltaY) {
  if(!dialog||dialog.kind!=='journal'||!lastNarrowBoardLayout) return false;
  if(zone==='cards') {
    const max=lastNarrowBoardLayout.cardMaxScroll??0;
    const prev=dialog.cardScrollY??0;
    const next=Math.max(0,Math.min(max,prev+deltaY));
    if(next===prev) return false;
    dialog={...dialog,cardScrollY:next};
    queue();
    return true;
  }
  if(zone==='detail') {
    const max=lastNarrowBoardLayout.detailMaxScroll??0;
    const prev=dialog.detailScrollY??0;
    const next=Math.max(0,Math.min(max,prev+deltaY));
    if(next===prev) return false;
    dialog={...dialog,detailScrollY:next};
    queue();
    return true;
  }
  return false;
}
function change(next) {
  dialog=next;
  invalidateNarrowBoardPointer(narrowPointerState);
  if(!next||next.kind!=='journal') lastNarrowBoardLayout=null;
  syncCanvasTouchAction();
  if(next){radial=null;radialReasonText=null;}
  inputReady=false; lastPaint=0;
  hits=[]; clearFocus(); canvas.style.cursor='default'; queue();
}
function phaseDialog() {
  if(!last) return null;
  if(last.isV03) return last.phase==='explore'&&!last.settlement?null:{kind:last.phase==='failed'?'failed':'complete'};
  return last.phase==='explore'?null:{kind:last.phase};
}
function visitProfile(profile) {
  if(!isV03Route&&!unknownRouteParam&&profile===routeProfile) {
    if(homeMode==='saved') continueRun(dialog);
    else reset(0);
    return;
  }
  const next=new URL(location.href);
  next.search='';
  if(profile) next.searchParams.set('reform',profile);
  location.assign(next.href);
}
function v03SourceMeta() {
  const meta=v03Slot?.getSnapshotMeta();
  return {
    sourceRevision:last?.revision??null,
    sourceRawSave:meta?.expectedRawSave??null,
    sourceCaseIndex:last?.caseIndex??null,
    sourceCampaignStatus:last?.campaignStatus??null,
  };
}
function runV03SlotOp(fn, onError=null) {
  if(v03Busy) return false;
  v03Busy=true;
  queue();
  Promise.resolve()
    .then(fn)
    .catch(err=>{
      saveAvailable=false;
      if(onError) onError(err);
      else change({
        kind:'result',
        title:'存档操作未能完成',
        text:err?.message||'本地存档协调出现异常，当前进度未改动。',
        returnDialog:phaseDialog(),
      });
    })
    .finally(()=>{
      v03Busy=false;
      queue();
    });
  return true;
}
function resolveReviewableScene(targetRev=last?.revision) {
  if(!isV04DesireRoute||!state||!last||last.phase==='failed'||!Number.isSafeInteger(targetRev)) return null;
  if(typeof v03Engine?.v04Review==='function') {
    try {
      return normalizeSceneV1(v03Engine.v04Review(state,targetRev),{expectedRevision:targetRev});
    } catch { return null; }
  }
  return sessionScenes.get(targetRev)??null;
}
function applyV03ConflictOutcome(res) {
  sessionScenes.clear();
  if(res.status==='conflict-recovered') {
    state=res.state;
    homeMode=res.homeMode??null;
    v03HasVerifiedSave=true;
    v03Status='ready';
    saveAvailable=true;
    last=adaptContractView(res.rawView,{noticeOverride:res.message});
    item=null; hudHidden=false; radial=null; radialReasonText=null;
    mapFeedbackNodeId=null; mapFeedbackText=null;
    change({
      kind:'result',
      title:'存档进度已更新',
      text:res.message,
      returnDialog:homeMode?{kind:'home'}:phaseDialog(),
    });
    return;
  }
  if(res.status==='conflict-corrupt') {
    homeMode=res.homeMode??null;
    v03HasVerifiedSave=false;
    v03Status='corrupt-save';
    item=null; hudHidden=false; radial=null; radialReasonText=null;
    mapFeedbackNodeId=null; mapFeedbackText=null;
    change({kind:'v03-corrupt-save',error:res.error});
    return;
  }
  if(res.status==='conflict-empty') {
    homeMode=res.homeMode??null;
    v03HasVerifiedSave=false;
    item=null; hudHidden=false; radial=null; radialReasonText=null;
    mapFeedbackNodeId=null; mapFeedbackText=null;
    change({
      kind:'result',
      title:'存档状态已变更',
      text:res.message,
      returnDialog:{kind:'home'},
    });
  }
}
function visitExpedition(profile='wary') {
  if(isV03Route&&!isV04DesireRoute&&expeditionParam===profile) {
    if(!v03Engine||!v03Slot) {
      change({kind:'v03-unavailable',error:v03Error||'v0.3 后端引擎尚未就绪。'});
      return;
    }
    if(canResumeV03FromHome(homeMode,last,v03HasVerifiedSave)) continueRun(dialog);
    else reset(0,dialog);
    return;
  }
  const next=new URL(location.href);
  next.search='';
  next.searchParams.set('expedition',profile);
  location.assign(next.href);
}
function visitDesire(profile=V04_DESIRE_SELF_INTERESTED_PROFILE) {
  if(isV04DesireRoute&&desireParam===profile) {
    if(!v03Engine||!v03Slot) {
      change({kind:'v03-unavailable',error:v03Error||'v0.4《欲望》后端引擎尚未就绪。'});
      return;
    }
    if(canResumeV03FromHome(homeMode,last,v03HasVerifiedSave)) continueRun(dialog);
    else reset(0,dialog);
    return;
  }
  const next=new URL(location.href);
  next.search='';
  next.searchParams.set(V04_DESIRE_URL_PARAM,profile);
  location.assign(next.href);
}
function reset(seed, returnDialog=null, {allowOverwriteCorrupt=false}={}) {
  if(isV03Route) {
    if(!v03Engine||!v03Slot) return;
    runV03SlotOp(async ()=>{
      const res=await v03Slot.resetRun({
        seed,
        allowOverwriteCorrupt,
        prevRevision:last?.revision??null,
      });
      if(res.status==='ok') {
        sessionScenes.clear();
        state=res.state;
        homeMode=null;
        v03HasVerifiedSave=true;
        v03Status='ready';
        saveAvailable=true;
        last=adaptContractView(res.rawView);
        item=null; hudHidden=false; radial=null; radialReasonText=null;
        mapFeedbackNodeId=null; mapFeedbackText=null;
        change(null);
        return;
      }
      if(res.status.startsWith('conflict-')) { applyV03ConflictOutcome(res); return; }
      if(res.status==='engine-error') {
        v03Status='unavailable';
        v03Error=res.error;
        change({kind:'v03-unavailable',error:v03Error});
        return;
      }
      saveAvailable=false;
      if(res.status==='lock-unavailable') v03Status='read-only';
      if(returnDialog&&(returnDialog.kind==='home'||returnDialog.kind==='v03-corrupt-save')) {
        change({...returnDialog,error:res.error});
      } else {
        change({kind:'result',title:res.status==='lock-unavailable'?'只读模式：未能重新开始':'未能重新开始',text:res.error,returnDialog:returnDialog??phaseDialog()});
      }
    });
    return;
  }
  state=createRun(seed,last?.wallet??0,routeProfile);
  last=view(state);
  item=null; hudHidden=false; radial=null; radialReasonText=null;
  mapFeedbackNodeId=null; mapFeedbackText=null;
  persist();
  setHome(null);
  change(null);
}
function persist(value=state) {
  if(!SAVE_KEY) return false;
  try { localStorage.setItem(SAVE_KEY,JSON.stringify(value)); saveAvailable=true; return true; }
  catch { saveAvailable=false; return false; }
}
function setHome(mode) {
  if(!HOME_KEY) return false;
  try {
    if(mode) localStorage.setItem(HOME_KEY,mode);
    else localStorage.removeItem(HOME_KEY);
    homeMode=mode;
    return true;
  } catch { saveAvailable=false; return false; }
}
function pauseToHome(back, {fromMenu=true}={}) {
  if(isV03Route) {
    if(!v03Slot) return;
    runV03SlotOp(async ()=>{
      const res=await v03Slot.pauseToHome({prevRevision:last?.revision??null});
      if(res.status==='ok') {
        homeMode='saved';
        saveAvailable=true;
        item=null; hudHidden=false; radial=null; radialReasonText=null;
        mapFeedbackNodeId=null; mapFeedbackText=null;
        change({kind:'home'});
        return;
      }
      if(res.status.startsWith('conflict-')) { applyV03ConflictOutcome(res); return; }
      saveAvailable=false;
      if(res.status==='lock-unavailable') v03Status='read-only';
      if(fromMenu) change({kind:'menu',back,error:res.error||'没能写入存档，尚未离开现场。'});
      else change({kind:'result',title:res.status==='lock-unavailable'?'只读模式：未能保存进度':'未能保存进度',text:res.error||'没能写入存档，尚未离开现场。',returnDialog:back??phaseDialog()});
    });
    return;
  }
  if(!persist()||!setHome('saved')) { change({kind:'menu',back,error:'没能写入存档，尚未离开现场。'}); return; }
  item=null; hudHidden=false; radial=null; radialReasonText=null;
  mapFeedbackNodeId=null; mapFeedbackText=null;
  change({kind:'home'});
}
function finishV03ToHomeIdle(back) {
  if(!v03Slot) return;
  runV03SlotOp(async ()=>{
    const res=await v03Slot.finishToHomeIdle({prevRevision:last?.revision??null});
    if(res.status==='ok') {
      homeMode='idle';
      saveAvailable=true;
      item=null; hudHidden=false; radial=null; radialReasonText=null;
      mapFeedbackNodeId=null; mapFeedbackText=null;
      change({kind:'home'});
      return;
    }
    if(res.status.startsWith('conflict-')) { applyV03ConflictOutcome(res); return; }
    saveAvailable=false;
    if(res.status==='lock-unavailable') v03Status='read-only';
    change({kind:'result',title:res.status==='lock-unavailable'?'只读模式：未能返回主菜单':'未能返回主菜单',text:res.error||'没能更新本地存档。',returnDialog:back??phaseDialog()});
  });
}
function continueRun(home) {
  if(isV03Route) {
    if(!v03Slot) return;
    runV03SlotOp(async ()=>{
      const res=await v03Slot.continueFromHome({prevRevision:last?.revision??null});
      if(res.status==='ok') {
        sessionScenes.clear();
        state=res.state;
        homeMode=null;
        v03HasVerifiedSave=true;
        saveAvailable=true;
        last=adaptContractView(res.rawView);
        change(phaseDialog());
        return;
      }
      if(res.status.startsWith('conflict-')) { applyV03ConflictOutcome(res); return; }
      saveAvailable=false;
      if(res.status==='lock-unavailable') v03Status='read-only';
      change({...home,error:res.error||'没能更新本地存档。请检查浏览器设置。'});
    });
    return;
  }
  if(!setHome(null)) { change({...home,error:'没能更新本地存档。请检查浏览器设置。'}); return; }
  change(phaseDialog());
}
function abandonRun(back) {
  if(isV03Route) {
    if(!v03Engine||!v03Slot) return;
    runV03SlotOp(async ()=>{
      const res=await v03Slot.abandonRun({prevRevision:last?.revision??null});
      if(res.status==='ok') {
        sessionScenes.clear();
        state=res.state;
        homeMode='idle';
        v03HasVerifiedSave=true;
        saveAvailable=true;
        last=adaptContractView(res.rawView);
        item=null; hudHidden=false; radial=null; radialReasonText=null;
        mapFeedbackNodeId=null; mapFeedbackText=null;
        change({kind:'home'});
        return;
      }
      if(res.status.startsWith('conflict-')) { applyV03ConflictOutcome(res); return; }
      saveAvailable=false;
      if(res.status==='lock-unavailable') v03Status='read-only';
      change({kind:'menu',back,error:res.error||'没能保存更改。'});
    });
    return;
  }
  let cleared=null;
  try {
    cleared=createRun(0,last?.wallet??0,routeProfile);
  } catch { cleared=null; }
  if(!cleared||!persist(cleared)||!setHome('idle')) { change({kind:'menu',back,error:'没能保存更改。'}); return; }
  state=cleared;
  last=view(state);
  item=null; hudHidden=false; radial=null; radialReasonText=null;
  mapFeedbackNodeId=null; mapFeedbackText=null;
  change({kind:'home'});
}
function toggleMotion(screen) {
  const next={...settings,reducedMotion:!settings.reducedMotion};
  settings=next;
  try {
    localStorage.setItem(SETTINGS_KEY,JSON.stringify(next));
    change({...screen,error:null});
  } catch { change({...screen,error:'设置仅在当前页面生效。'}); }
}
function toggleTypewriter(screen) {
  const next={...settings,typewriter:!settings.typewriter};
  settings=next;
  try {
    localStorage.setItem(SETTINGS_KEY,JSON.stringify(next));
    change({...screen,error:null});
  } catch { change({...screen,error:'设置仅在当前页面生效。'}); }
}
function closeMenu(screen) {
  const backRadial=screen?.backRadial??null;
  change(screen?.back??null);
  if(!dialog&&backRadial&&last?.phase==='explore'){radial={targetId:backRadial,inspectedId:null};queue();}
}
function openMenu() {
  if(dialog?.kind==='home'||dialog?.kind==='v03-loading'||dialog?.kind==='v03-unavailable'||dialog?.kind==='v03-corrupt-save')return;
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
  return !!live&&(live.group!=='item'||(live.itemId!=null&&item===live.itemId));
}
function selectFieldAction(target, action, returnRadial=null, returnDialog=null) {
  if(!inputAllowed()||!actionUsable(action)) return;
  const live=currentAction(action.id);
  let directPickup=false;
  if(live.v03Type==='pickup' && live.pickupPreview?.fits) {
    const raw=last.rawV03?.actions?.find(a=>a.id===live.id);
    const held=last.rawV03?.box?.items;
    const incoming=raw?.pickupPreview?.item??raw?.item;
    const placements=raw?.pickupPreview?.placements;
    if(Array.isArray(held) && held.every(item=>item?.rotation===0 || item?.rotation===90) &&
      incoming && validPlacements([...held,incoming],placements)) {
      const tiles=resolvePreviewGridItems(last.v03Box,live,placements);
      directPickup=!tiles.some(tile=>!tile.isNew && (tile.moved || tile.rotated)) &&
        !findAlternatePickupRotation(last.v03Box,live,placements);
    }
  }
  const direct=last.isV03
    ? ['interact','travel','wait'].includes(live.v03Type) || directPickup
    : ['inspect','talk','navigate','wait','item'].includes(live.group);
  if(!direct || live.requiresConfirmation || live.meta?.consumes?.length) {
    openConfirm(target,live,returnRadial,returnDialog);
    return;
  }
  if(last.isV03) {
    const args=live.v03Type==='pickup'?buildPickupCommandArgs(live):null;
    commitV03(live,target,args);
  } else {
    commit({type:'act',id:live.id},target);
  }
}
function openConfirm(target, action, returnRadial=null, returnDialog=null, extraArgs=null) {
  if(!actionUsable(action)) return;
  const live=currentAction(action.id);
  if(last?.isV03 && live.v03Type==='use' && Array.isArray(live.useTargets) && live.useTargets.length>0 && !extraArgs) {
    change({kind:'use-target-picker',itemId:live.itemId,prevItem:item});
    return;
  }
  if(last?.isV03 && live.v03Type==='pairMatch' && !extraArgs) {
    change({
      kind:'pair-match-picker',
      actionId:live.id,
      itemId:live.itemId,
      firstTargetId:null,
      secondTargetId:null,
      returnRadial,
      returnDialog,
    });
    return;
  }
  if(last?.isV03 && live.v03Type==='pickup' && live.pickupPreview) {
    const pv=live.pickupPreview;
    const defaultDiscard=!pv.fits&&pv.discardOptions.length>0?0:null;
    change({
      kind:'confirm',
      confirmMode:'pickup',
      target,
      action:live,
      actionId:live.id,
      selectedDiscardIndex:defaultDiscard,
      returnRadial,
      returnDialog,
      extraArgs:null,
      committed:false,
      error:null,
      ...v03SourceMeta(),
    });
    return;
  }
  const confirmMode=last?.isV03&&live.v03Type==='discard'?'discard':'standard';
  change({
    kind:'confirm',
    confirmMode,
    target,
    action:live,
    actionId:live.id,
    returnRadial,
    returnDialog,
    extraArgs,
    committed:false,
    error:null,
    ...(last?.isV03?v03SourceMeta():{}),
  });
}
function cancelConfirm(current) {
  const backId=current?.returnRadial??null;
  const backDialog=current?.returnDialog??null;
  change(backDialog);
  if(!backDialog&&backId&&last?.phase==='explore'){radial={targetId:backId,inspectedId:null};queue();}
}
function confirmExecute(current) {
  if(!inputAllowed()||current.committed) return;
  const live=currentAction(current.actionId);
  if(!live||(live.group==='item'&&(live.itemId==null||item!==live.itemId))) { cancelConfirm(current); return; }
  let finalArgs=current.extraArgs??null;
  if(last?.isV03 && current.confirmMode==='pickup' && live.pickupPreview) {
    const pv=live.pickupPreview;
    if(!pv.fits && (current.selectedDiscardIndex==null || !pv.discardOptions?.[current.selectedDiscardIndex])) {
      return;
    }
    finalArgs=buildPickupCommandArgs(live,current.selectedDiscardIndex,current.customPlacements??null);
  }
  current.committed=true;
  if(last?.isV03) {
    commitV03(live,current.target,finalArgs,current);
  } else {
    commit({type:'act',id:live.id},current.target);
  }
}
function confirmTransitionExecute(current) {
  if(!inputAllowed()||!current||current.committed) return;
  const live=currentAction(current.actionId);
  if(!live||live.v03Type!=='transition'||live.disabled) {
    change(phaseDialog());
    return;
  }
  const opt=getTransitionOption(last,live.id);
  const mode=opt?.mode??live.v03Args?.mode??live.target??current.mode;
  current.committed=true;
  commitV03(live,{label:opt?.label??live.label},mode?{mode}:null,current);
}
function dismiss() {
  if(dialog?.kind==='menu') closeMenu(dialog);
  else if(dialog?.kind==='settings'||dialog?.kind==='abandon')change(dialog.returnTo);
  else if(dialog?.kind==='v04-scene')change(dialog.afterSceneDialog??dialog.returnDialog??null);
  else if(dialog?.kind==='handoff')change({kind:'resupply'});
  else if(dialog?.kind==='v03-transition-preview')change({kind:'complete'});
  else if(dialog?.kind==='v03-reports-ledger')change(dialog.returnDialog??phaseDialog());
  else if(dialog?.kind==='confirm'||dialog?.kind==='pair-match-picker')cancelConfirm(dialog);
  else if(dialog?.kind==='use-target-picker'){item=dialog.prevItem??null;change(null);}
  else if(dialog&&!['home','resupply','complete','failed','combat','v03-loading','v03-unavailable','v03-corrupt-save'].includes(dialog.kind))change(null);
  else if(radial)closeRadial();
  else if(item){item=null;clearFocus();queue();}
}
function inputAllowed() { return inputReady&&!v03Busy&&!r?.lost&&!r?.gl?.isContextLost(); }

function synthesizeV03Notice(prior, nextRaw, action, dispatchResult=null) {
  const parts=[];
  if(typeof dispatchResult?.message==='string'&&dispatchResult.message.trim()) {
    parts.push(dispatchResult.message.trim());
  }
  if(action?.v03Type==='transition') {
    const lt=nextRaw?.lastTransition??null;
    const modeLabel=lt?.label??action?.label??'转场';
    const deltaPts=Number.isFinite(Number(lt?.supplyPoints))?Number(lt.supplyPoints):0;
    const totalPts=Number.isFinite(Number(nextRaw?.supplyPoints))?Number(nextRaw.supplyPoints):null;
    const targetName=lt?.targetLabel??nextRaw?.title??'下一站';
    const ptsTag=totalPts!=null?`（补给点 +${deltaPts}，累计 ${totalPts}）`:'';
    if(nextRaw?.campaignStatus==='finished') {
      return `已完成「${modeLabel}」返回${targetName}${ptsTag}。`;
    }
    return `已完成「${modeLabel}」${ptsTag}，进入${targetName}。${nextRaw?.description??''}`;
  }
  const priorBoxMap=new Map((prior?.rawV03?.box?.items??[]).map(it=>[it.instanceId,it]));
  const nextBoxItems=nextRaw?.box?.items??[];
  const nextBoxMap=new Map(nextBoxItems.map(it=>[it.instanceId,it]));
  const gainedItems=nextBoxItems.filter(it=>!priorBoxMap.has(it.instanceId));
  const removedItems=(prior?.rawV03?.box?.items??[]).filter(it=>!nextBoxMap.has(it.instanceId));
  if(removedItems.length && action?.v03Type==='pickup') {
    parts.push(`已舍弃：${removedItems.map(it=>it.label??it.instanceId).join('、')}`);
  } else if(removedItems.length && action?.v03Type==='discard') {
    parts.push(`已从手提箱舍弃：${removedItems.map(it=>it.label??it.instanceId).join('、')}`);
  }
  if(gainedItems.length) {
    parts.push(`已放入手提箱：${gainedItems.map(it=>it.label??it.instanceId).join('、')}`);
  }
  if(action?.v03Type==='rearrange' && !gainedItems.length && !removedItems.length) {
    parts.push('已更新手提箱 3×3 排格（未消耗行动时间）。');
  }
  const priorEvIds=new Set((prior?.rawV03?.evidence??[]).map(e=>e.id));
  const added=(nextRaw?.evidence??[]).filter(e=>!priorEvIds.has(e.id));
  if(added.length) {
    parts.push(added.map(e=>{
      const tag=e.role==='photo'||e.derivedFrom?'[照片] ':e.capabilities?.includes('seal.inspect')?'[原件] ':'';
      return `${tag}${e.label??e.title??e.id}${e.text?'：'+e.text:''}`;
    }).join('；'));
  }
  if(!prior?.v03Identity?.confirmed && nextRaw?.identity?.confirmed) {
    const confLine=nextRaw?.description && nextRaw.description!==prior?.area?.description
      ? `身份核对已确认。${nextRaw.description}`
      : '身份核对已确认，可继续推进后续交涉或送返。';
    parts.push(confLine);
  } else if(nextRaw?.position && nextRaw.position===prior?.position && nextRaw?.description && nextRaw.description!==prior?.area?.description) {
    parts.push(nextRaw.description);
  }
  if(parts.length) return parts.join('\n');
  if(nextRaw?.position && nextRaw.position!==prior?.position) {
    const dest=(nextRaw.region?.nodes??[]).find(n=>n.id===nextRaw.position);
    return `已到达${dest?.label??nextRaw.position}。${nextRaw.description??''}`;
  }
  return nextRaw?.notice || `已完成：${action?.label??action?.id}`;
}

function commitV03(action, obj=null, extraArgs=null, sourceDialog=null) {
  if(!v03Engine||!v03Slot||!last?.rawV03) {
    if(sourceDialog) sourceDialog.committed=false;
    return;
  }
  const prior=last;
  const fallbackMeta=v03SourceMeta();
  const sourceRevision=sourceDialog?.sourceRevision??fallbackMeta.sourceRevision;
  const sourceRawSave=sourceDialog?.sourceRawSave!==undefined?sourceDialog.sourceRawSave:fallbackMeta.sourceRawSave;
  const sourceCaseIndex=sourceDialog?.sourceCaseIndex??fallbackMeta.sourceCaseIndex;
  const sourceCampaignStatus=sourceDialog?.sourceCampaignStatus??fallbackMeta.sourceCampaignStatus;
  const started=runV03SlotOp(async ()=>{
    const res=await v03Slot.commitCommand({
      buildCommand:diskRawView=>buildV03Command(diskRawView,action,extraArgs),
      sourceRevision,
      sourceRawSave,
      sourceCaseIndex,
      sourceCampaignStatus,
      actionLabel:action?.v03Type==='transition'?'转场确认':'行动确认',
    });
    if(res.status==='ok') {
      radial=null; radialReasonText=null;
      state=res.state;
      saveAvailable=true;
      v03HasVerifiedSave=true;
      v03Status='ready';
      const nextRaw=res.rawView;
      const committedScene=isV04DesireRoute?extractSceneFromCommitResult(res,action?.id):null;
      let noticeOverride=isV04DesireRoute
        ? synthesizeV04Notice(prior,nextRaw,action,res.dispatchResult)
        : synthesizeV03Notice(prior,nextRaw,action,res.dispatchResult);
      if(committedScene?.feedback?.length) {
        const extraFb=committedScene.feedback.filter(line=>!noticeOverride||!noticeOverride.includes(line));
        if(extraFb.length) noticeOverride=[noticeOverride,extraFb.join('；')].filter(Boolean).join('\n');
      }
      last=adaptContractView(nextRaw,{noticeOverride});
      item=null;
      mapFeedbackNodeId=null;
      mapFeedbackText=null;
      if(last.phase==='failed') {
        sessionScenes.clear();
        change({kind:'failed'});
      } else if(committedScene) {
        sessionScenes.set(committedScene.revision,committedScene);
        const afterSceneDialog=(last.phase==='complete'||last.settlement)?{kind:'complete'}:null;
        const backdropSnapshot=capturePlaybackBackdropSnapshot(prior);
        change(createScenePlayer(committedScene,{
          nowMs:performance.now(),
          typewriter:settings.typewriter,
          isReplay:false,
          afterSceneDialog,
          backdropSnapshot,
        }));
      } else if(last.phase==='complete'||last.settlement) {
        change({kind:'complete'});
      } else if(action?.v03Type==='transition'||last.caseIndex!==prior.caseIndex||last.position!==prior.position) {
        change(null);
      } else {
        const priorEvIds=new Set((prior?.evidence??[]).map(e=>e.id));
        const addedSectionEv=isV04DesireRoute
          ? (last.evidence??[]).find(e=>!priorEvIds.has(e.id)&&Array.isArray(e.sections)&&e.sections.length>0)??null
          : null;
        change({
          kind:'result',
          title:obj?.label??action.label??'现场记录',
          text:last.notice,
          sections:addedSectionEv?.sections??null,
          sectionSourceLabel:addedSectionEv?.sourceLabel??null,
          eye:obj?.dialogue&&obj.label,
          portrait:obj?.portrait,
          portraitKind:obj?.portraitKind,
        });
      }
      return;
    }
    if(res.status.startsWith('conflict-')) {
      applyV03ConflictOutcome(res);
      return;
    }
    if(res.status==='write-failed'||res.status==='storage-unavailable'||res.status==='lock-unavailable') {
      saveAvailable=false;
      if(res.status==='lock-unavailable') v03Status='read-only';
      if(sourceDialog&&['v03-transition-preview','confirm','rearrange-box'].includes(sourceDialog.kind)) {
        sourceDialog.committed=false;
        change({...sourceDialog,committed:false,error:res.error});
      } else {
        if(sourceDialog) sourceDialog.committed=false;
        change({
          kind:'result',
          title:res.status==='lock-unavailable'?'只读模式：未能写入存档':action?.v03Type==='transition'?'转场未能保存':'未能保存进度',
          text:res.error,
          returnDialog:phaseDialog(),
        });
      }
      return;
    }
    if(sourceDialog) sourceDialog.committed=false;
    const errText=reasonText(res.reason)||'该行动未能执行。';
    last=adaptContractView(res.rawView??v03Engine.v03View(state),{noticeOverride:errText});
    change({kind:'result',title:action?.v03Type==='transition'?'转场未执行':'行动未执行',text:errText,returnDialog:phaseDialog()});
  }, err=>{
    if(sourceDialog&&['v03-transition-preview','confirm','rearrange-box'].includes(sourceDialog.kind)) {
      sourceDialog.committed=false;
      change({...sourceDialog,committed:false,error:err?.message||'未能写入本地存档，当前进度未改动。'});
    } else {
      if(sourceDialog) sourceDialog.committed=false;
      change({
        kind:'result',
        title:action?.v03Type==='transition'?'转场未能保存':'未能保存进度',
        text:err?.message||'未能写入本地存档，当前进度未改动。',
        returnDialog:phaseDialog(),
      });
    }
  });
  if(!started&&sourceDialog) sourceDialog.committed=false;
}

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

function handleV03MapNodeClick(nodeId, fromExpanded=false) {
  const node=(last?.regionGraph?.nodes??[]).find(n=>n.id===nodeId);
  if(!node) return;
  mapFeedbackNodeId=node.id;
  mapFeedbackText=describeV03NodeStatus(node);
  const enabledTravel=(node.travelActions??[]).find(a=>!a.disabled)??null;
  if(enabledTravel) {
    selectFieldAction(
      {label:node.label,description:enabledTravel.detail||node.description||`前往 ${node.label}。`},
      enabledTravel,
      null,
      fromExpanded?{kind:'expanded-map'}:null
    );
    return;
  }
  // Current, non-adjacent, blocked, or map-info-only edge without visible travel action:
  // never bypass action gates, never open confirm, never spend time.
  queue();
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
function showJournal() {
  if(last?.isV04&&last?.investigation?.version===1) {
    const boardModel=buildLiveBoardModel();
    const initialSelectedCardId=boardModel
      ? (boardModel.promptMode?null:defaultSelectedCardId(boardModel))
      : defaultSelectedCardId(last.investigation.board);
    change({
      kind:'journal',
      boardMode:true,
      laneFilter:'all',
      narrowLaneId:null,
      narrowSubView:'board',
      cardScrollY:0,
      detailScrollY:0,
      selectedCardId:initialSelectedCardId,
      selectedLinkId:null,
      expandedStacks:[],
      pageByLane:{},
      selectedIdentifyId:null,
    });
    return;
  }
  change({kind:'journal',index:Math.max(0,(last?.evidence?.length??0)-1),suspect:null});
}
function doHud(h) {
  if(h.id==='modal-close') { dismiss(); return; }
  if(h.id==='hud:recent-clue') {
    if(last?.isV03&&last.notice&&!dialog) change({kind:'recent-clue-full',text:last.notice,scrollY:0});
    return;
  }
  if(h.id==='journal') { if(last?.phase==='explore') showJournal(); return; }
  if(h.id==='menu') { openMenu(); return; }
  if(h.id==='weapon') { change({kind:'weapon'}); return; }
  if(h.id==='help') { change({kind:'help'}); return; }
  if(h.id==='map:expand') { if(last?.isV03&&last.phase==='explore') change({kind:'expanded-map'}); return; }
  if(h.id==='v03:use-picker') {
    if(last?.isV03&&last.phase==='explore') {
      const targetItemId=h.itemId??item;
      if(targetItemId) { const prevItem=item; item=targetItemId; change({kind:'use-target-picker',itemId:targetItemId,prevItem}); }
    }
    return;
  }
  if(h.id==='v03:pair-picker') {
    if(last?.isV03&&last.phase==='explore') {
      const pairAct=(h.actionId?(last.actions??[]).find(a=>a.id===h.actionId):null)??getPairMatchActionsForItem(last,h.itemId??item)[0]??null;
      if(pairAct) {
        item=h.itemId??pairAct.itemId??item;
        change({
          kind:'pair-match-picker',
          actionId:pairAct.id,
          itemId:item,
          firstTargetId:null,
          secondTargetId:null,
          returnRadial:null,
          returnDialog:null,
        });
      }
    }
    return;
  }
  if(h.id==='v03:discard-item') {
    if(last?.isV03&&last.phase==='explore') {
      const targetItemId=h.itemId??item;
      const discardAct=(h.actionId?currentAction(h.actionId):null)??getDiscardActionForItem(last,targetItemId);
      if(discardAct&&!discardAct.disabled) {
        item=targetItemId??discardAct.itemId??item;
        const boxItem=(last.v03Box?.items??[]).find(it=>it.id===targetItemId||it.instanceId===discardAct.instanceId)??null;
        openConfirm(
          {
            label:boxItem?.name||discardAct.label,
            description:'确认后将该物件从 3×3 手提箱中移除（现场库存不会重新刷新）；取消将保留原物且不消耗行动时间。',
          },
          discardAct,
          null,
          null,
          null
        );
      }
    }
    return;
  }
  if(h.id==='v03:rearrange-open') {
    if(last?.isV03&&last.phase==='explore') {
      const rearrAct=(h.actionId?currentAction(h.actionId):null)??getRearrangeActions(last).find(a=>!a.disabled)??null;
      if(rearrAct) {
        const candidates=computeRearrangeCandidates(last.v03Box);
        change({kind:'rearrange-box',actionId:rearrAct.id,candidates,selectedIndex:0,committed:false,error:null,...v03SourceMeta()});
      }
    }
    return;
  }
  if(h.id==='use-pick:cancel') { item=null; change(null); return; }
  if(h.id.startsWith('use-pick:')&&h.pickKey&&dialog?.kind==='use-target-picker') {
    const entries=getUseActionsForItem(last,dialog.itemId);
    const chosen=entries.find(e=>e.key===h.pickKey);
    if(chosen&&!chosen.disabled) {
      item=dialog.itemId;
      openConfirm(
        {label:chosen.targetLabel||chosen.label,description:chosen.description||`${chosen.label}。取消不消耗次数与时间。`},
        chosen.action,
        null,
        {kind:'use-target-picker',itemId:dialog.itemId,prevItem:dialog.prevItem??null},
        chosen.extraArgs
      );
    }
    return;
  }
  if(h.id.startsWith('map:node:')&&h.nodeId) { handleV03MapNodeClick(h.nodeId,false); return; }
  if(h.id.startsWith('expanded:node:')&&h.nodeId) { handleV03MapNodeClick(h.nodeId,true); return; }
  if(h.id==='v04:settlement-replay') {
    if(last?.isV04&&last.phase==='complete') {
      const revScene=resolveReviewableScene(last.revision);
      if(revScene) {
        change(createScenePlayer(revScene,{
          nowMs:performance.now(),
          typewriter:settings.typewriter,
          isReplay:true,
          returnDialog:{kind:'complete'},
          afterSceneDialog:{kind:'complete'},
        }));
      }
    }
    return;
  }
  if(h.id==='v04:settlement-replay-exchange') {
    const exchangeRev=last?.confrontation?.exchangeRevision??null;
    if(last?.isV04&&last.phase==='complete'&&exchangeRev!=null) {
      const revScene=resolveReviewableScene(exchangeRev);
      if(revScene) {
        change(createScenePlayer(revScene,{
          nowMs:performance.now(),
          typewriter:settings.typewriter,
          isReplay:true,
          returnDialog:{kind:'complete'},
          afterSceneDialog:{kind:'complete'},
        }));
      }
    }
    return;
  }
  if(h.id==='v04:confrontation-replay-exchange') {
    const exchangeRev=h.revision??last?.confrontation?.exchangeRevision??null;
    if(last?.isV04&&last.phase==='explore'&&exchangeRev!=null) {
      const revScene=resolveReviewableScene(exchangeRev);
      if(revScene) {
        change(createScenePlayer(revScene,{
          nowMs:performance.now(),
          typewriter:settings.typewriter,
          isReplay:true,
          returnDialog:null,
          afterSceneDialog:null,
        }));
      }
    }
    return;
  }
  if(h.id==='v03:restart') { reset(0,dialog); return; }
  if(h.id==='v03:finish-home') {
    if(last?.settlement?.isAwaitingTransition) {
      pauseToHome(dialog,{fromMenu:false});
    } else {
      finishV03ToHomeIdle(dialog);
    }
    return;
  }
  if(h.id==='v03:reports-ledger') {
    if(last?.isV03 && (last.reports?.length??0)>0) {
      change({
        kind:'v03-reports-ledger',
        caseIdx:Math.max(0,last.reports.length-1),
        evidenceIdx:0,
        returnDialog:dialog??phaseDialog(),
      });
    }
    return;
  }
  if(h.id.startsWith('v03:transition:')&&h.actionId) {
    const a=currentAction(h.actionId);
    if(a&&a.v03Type==='transition') {
      const opt=getTransitionOption(last,a.id);
      change({
        kind:'v03-transition-preview',
        actionId:a.id,
        mode:opt?.mode??a.v03Args?.mode??a.target??null,
        committed:false,
        error:null,
        ...v03SourceMeta(),
      });
    }
    return;
  }
  if(h.id.startsWith('item:')) {
    item=item===h.itemId?null:h.itemId??h.id.slice(5);
    clearFocus(); queue(); return;
  }
  const id=h.actionId??(h.id.startsWith('action:')?h.id.slice(7):'');
  if(!id) return;
  const a=currentAction(id); if(!a)return;
  if(id==='wait') openConfirm({label:'行动钟',description:'暂留原处，时间会继续向前走。'},a,null);
  else if(a.group==='navigate') selectFieldAction({label:a.label,description:a.detail},a,null);
}
function drawRadial(target) {
  const topLimit=lastConfrontationCardLayout?.rect
    ? lastConfrontationCardLayout.rect.y+lastConfrontationCardLayout.rect.h+6
    : SCENE.y;
  const bottomLimit=lastRecentClueLayout?.rect
    ? lastRecentClueLayout.rect.y-6
    : SCENE.y+SCENE.h;
  const radialCanvas=(topLimit>SCENE.y||bottomLimit<SCENE.y+SCENE.h)
    ? {x:SCENE.x,y:topLimit,w:SCENE.w,h:Math.max(260,bottomLimit-topLimit)}
    : SCENE;
  const layout=radialMenuLayout(target,target.actions,radialCanvas);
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
    const isZeroCostReturn=action.cost===0&&last?.confrontation?.returnGate?.actionId===action.id;
    const costText=action.cost>0?action.cost+' 时':isZeroCostReturn?'0 时':'';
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
      run:disabled?()=>{if(radial)radial.inspectedId=action.id;}:()=>selectFieldAction(target,action,target.id),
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
  if(last.isV04) {
    drawV04Journal(r,a,d,last,{button,para,sRect,oRect,tOptions,COLORS,change});
    return;
  }
  const x=a.x+26,w=a.w-52;
  const proof=last.evidence[d.index];
  if(last.isV03) {
    const idInfo=last.v03Identity;
    const summary=last.v03EvidenceSummary??{totalCount:last.evidence.length,uniqueSourceCount:0,photoCount:0,originalCount:0,claimCount:0};
    const sourcesStr=idInfo.verifiedSources.length?idInfo.verifiedSources.join('、'):'暂无';
    const headerMsg=idInfo.confirmed
      ? `身份已确认（独立核对来源：${sourcesStr}）。`
      : `身份待确认 · 已核实独立来源：${sourcesStr}。`;
    r.text(headerMsg,x,a.y+92,tOptions(16,idInfo.confirmed?'#a2c2ae':COLORS.cream,650,{maxWidth:w,maxLines:1}));
    const countMsg=`共收录 ${summary.totalCount} 条（${summary.uniqueSourceCount} 处来源；原件 ${summary.originalCount} · 照片 ${summary.photoCount} · 说法 ${summary.claimCount}；同源不叠加独立来源）`;
    r.text(countMsg,x,a.y+116,tOptions(13,COLORS.muted,500,{maxWidth:w,maxLines:1}));
    sRect(RECT(x,a.y+142,w,226),'#1e1c27');
    oRect(RECT(x,a.y+142,w,226),COLORS.cut,1);
    if(proof) {
      const badgeStyles={
        photo:{bg:'#1f3b40',border:'#8eeadb',fg:'#8eeadb'},
        original:{bg:'#243a2e',border:'#a2c2ae',fg:'#a2c2ae'},
        traitCue:{bg:'#383125',border:'#e0ae79',fg:'#e0ae79'},
        claim:{bg:'#322834',border:'#b89db0',fg:'#d7c1d0'},
        fact:{bg:'#2d2a38',border:'#a9c5c8',fg:'#a9c5c8'},
      };
      const bs=badgeStyles[proof.mediaKind]||badgeStyles.fact;
      const badgeLabel=proof.mediaBadge||(proof.kind==='fact'?'确定事实':'人物说法');
      const badgeW=Math.max(66,badgeLabel.length*14+20);
      sRect(RECT(x+14,a.y+152,badgeW,24),bs.bg);
      oRect(RECT(x+14,a.y+152,badgeW,24),bs.border,1);
      r.text(badgeLabel,x+14+badgeW/2,a.y+156,tOptions(13,bs.fg,720,{align:'center'}));
      const source=proof.sourceLabel;
      r.text(source?'来源：'+source:'来源：现场记录',x+24+badgeW,a.y+156,tOptions(14,COLORS.brass,650,{maxWidth:w-badgeW-110,maxLines:1}));
      r.text((d.index+1)+'／'+last.evidence.length,x+w-16,a.y+156,tOptions(14,COLORS.muted,650,{align:'right'}));
      r.text(proof.title,x+16,a.y+184,tOptions(20,COLORS.cream,700,{maxWidth:w-32,maxLines:1}));
      r.text(proof.text||'已记入案卷。',x+16,a.y+214,tOptions(16,COLORS.cream,500,{maxWidth:w-32,lineHeight:23,maxLines:3}));
      let metaY=a.y+288;
      if(proof.derivedFromLabel) {
        r.text('拍自原件：'+proof.derivedFromLabel,x+16,metaY,tOptions(13,'#8eeadb',650,{maxWidth:w-32,maxLines:1}));
        metaY+=20;
      }
      if(proof.sameSourcePeers?.length) {
        r.text('同源不叠加：与「'+proof.sameSourcePeers.join('、')+'」同属一源',x+16,metaY,tOptions(13,'#e0ae79',600,{maxWidth:w-32,maxLines:1}));
        metaY+=20;
      }
      if(proof.capabilityNote) {
        r.text(proof.capabilityNote,x+16,metaY,tOptions(13,proof.cannotVerifySeal?'#efb6a8':COLORS.muted,550,{maxWidth:w-32,lineHeight:18,maxLines:2}));
      }
    } else {
      para('还没有收录材料。点击场景目标调查线索，或在右侧地区图前往可通行节点。',x+16,a.y+170,w-32,18,COLORS.muted);
    }
    button(RECT(x,a.y+382,120,38),'上一条','proof-prev',()=>change({...d,index:d.index-1}),{quiet:true,disabled:d.index<=0});
    button(RECT(x+130,a.y+382,120,38),'下一条','proof-next',()=>change({...d,index:d.index+1}),{quiet:true,disabled:d.index>=last.evidence.length-1});
    const consumables=(last.v03Box?.items??[]).filter(it=>it.usesLeft!=null);
    const camText=consumables.length
      ? ' · '+consumables.map(c=>`${c.name}剩 ${c.usesLeft}/${c.maxUses??c.usesLeft}`).join(' · ')
      : '';
    const summaryText=`累计耗时 ${last.elapsed} 时${last.parTime!=null?' · 基准 parTime '+last.parTime+' 时':''}${last.timeLimit!=null?' · 预算 '+last.timeLimit+' 时':''}${camText}`;
    para(summaryText,x,a.y+434,w,15,COLORS.brass);
    return;
  }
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
function buildLiveBoardModel() {
  if(!last?.isV04||last?.investigation?.version!==1) return null;
  const revScene=resolveReviewableScene(last.revision);
  return buildInvestigationBoardModel(last.investigation,{
    position:last.position,
    areaName:last.area?.name??last.position,
    elapsed:last.elapsed,
    parTime:last.parTime,
    timeLimit:last.timeLimit,
    actions:last.actions,
    hotspots:last.authoredHotspots,
    v03Identity:last.v03Identity,
    canReplay:!!revScene,
    replayRevision:revScene?revScene.revision:null,
  });
}
function handleSceneAdvance(current) {
  if(!current||current.kind!=='v04-scene'||isMobilePortraitGuardActive()) return;
  const bounds=useViewportOverlayFor(current)?activeViewportBounds():SCENE;
  const res=advanceScenePlayer(current,performance.now(),{
    typewriter:settings.typewriter,
    reducedMotion:settings.reducedMotion,
    sceneBounds:bounds,
    r,
    worldHotspots:lastRenderedSceneObjects,
    renderedObjects:lastRenderedSceneObjects,
  });
  if(res.status==='ignored-guard') return;
  if(res.status==='finished') { change(res.nextDialog??null); return; }
  dialog=res.player;
  clearFocus();
  queue();
}
function handleSceneSkip(current) {
  if(!current||current.kind!=='v04-scene'||isMobilePortraitGuardActive()) return;
  const res=skipScenePlayer(current,performance.now());
  if(res.status==='ignored-guard') return;
  change(res.nextDialog??null);
}
function handleSceneReplay(current) {
  if(!current||current.kind!=='v04-scene'||isMobilePortraitGuardActive()) return;
  const next=replayScenePlayer(current,performance.now(),{typewriter:settings.typewriter});
  if(next) { dialog=next; clearFocus(); queue(); }
}
function popup(current, world=[], overlayBoundsRect=SCENE) {
  if(!current)return;
  const k=current.kind;
  if(k==='v04-scene') {
    hits=[];
    if(isMobilePortraitGuardActive()) {
      const snap=getSceneBeatSnapshot(current,performance.now(),{
        typewriter:settings.typewriter,
        reducedMotion:settings.reducedMotion,
        sceneBounds:overlayBoundsRect,
        r,
        worldHotspots:lastRenderedSceneObjects,
        renderedObjects:lastRenderedSceneObjects,
      });
      drawMobilePortraitRotateOverlay(r,overlayBoundsRect,snap,bind);
      return;
    }
    drawV04SceneOverlay(r,current,overlayBoundsRect,{...ui,hover:hover??keyboard,focus:keyboard},bind,performance.now(),{
      worldHotspots:lastRenderedSceneObjects,
      renderedObjects:lastRenderedSceneObjects,
      typewriter:settings.typewriter,
      reducedMotion:settings.reducedMotion,
      callbacks:{
        onAdvance:()=>handleSceneAdvance(current),
        onSkip:()=>handleSceneSkip(current),
        onReplay:()=>handleSceneReplay(current),
      },
    });
    return;
  }
  if(k==='recent-clue-full') {
    hits=[];
    drawV04RecentClueModal(r,overlayBoundsRect,current.text??'',{...ui,hover:hover??keyboard,focus:keyboard},bind,{
      scrollY:current.scrollY??0,
      callbacks:{
        onClose:()=>dismiss(),
        onScroll:delta=>{
          const lay=v04RecentClueModalLayout(overlayBoundsRect,current.text??'',{
            scrollY:current.scrollY??0,
            measure:typeof r?.measure==='function'?r.measure:null,
          });
          const nextY=Math.max(0,Math.min(lay.maxScroll,(current.scrollY??0)+delta));
          if(nextY!==(current.scrollY??0)) { dialog={...current,scrollY:nextY}; queue(); }
        },
      },
    });
    return;
  }
  if(k==='settings'&&isNarrowViewport(overlayBoundsRect)) {
    hits=[];
    drawV04NarrowSettingsModal(r,overlayBoundsRect,settings,{...ui,hover:hover??keyboard,focus:keyboard},bind,{
      error:current.error,
      onToggleMotion:()=>toggleMotion(current),
      onToggleTypewriter:()=>toggleTypewriter(current),
      onClose:dismiss,
    });
    return;
  }
  if(k==='journal'&&last?.isV04&&last?.investigation?.version===1) {
    hits=[];
    const boardModel=buildLiveBoardModel();
    const drawnLayout=drawV04InvestigationBoard(r,boardModel,overlayBoundsRect,{...ui,hover:hover??keyboard,focus:keyboard},bind,current,{
      onClose:()=>dismiss(),
      onLaneFilter:laneId=>{
        const nextCardId=(()=>{
          if(!boardModel||laneId==='all') return current.selectedCardId;
          const curCard=current.selectedCardId?boardModel.cardsById.get(current.selectedCardId):null;
          if(boardModel.promptMode) {
            return curCard&&curCard.lane===laneId?curCard.id:null;
          }
          if(!isNarrowViewport(overlayBoundsRect)) return current.selectedCardId;
          if(curCard&&curCard.lane===laneId) return curCard.id;
          const laneLead=boardModel.leadByLane.get(laneId);
          if(laneLead?.anchor?.cardId&&boardModel.cardsById.has(laneLead.anchor.cardId)) return laneLead.anchor.cardId;
          return boardModel.cards.find(c=>c.lane===laneId)?.id??current.selectedCardId;
        })();
        change({
          ...current,
          laneFilter:laneId,
          narrowLaneId:laneId==='all'?current.narrowLaneId:laneId,
          narrowSubView:'board',
          selectedCardId:nextCardId,
          selectedLinkId:null,
          cardScrollY:0,
          detailScrollY:0,
        });
      },
      onSelectCard:cardId=>{
        const isPrompt=Boolean(boardModel?.promptMode);
        const nextCardId=!cardId||(isPrompt&&cardId===current.selectedCardId)?null:cardId;
        const targetCard=nextCardId?(boardModel?.cardsById?.get(nextCardId)??null):null;
        const narrow=isNarrowViewport(overlayBoundsRect);
        const switchedLane=narrow&&targetCard&&targetCard.lane!==(current.narrowLaneId||current.laneFilter);
        const nextDialog={
          ...current,
          selectedCardId:nextCardId,
          selectedLinkId:null,
          narrowSubView:'board',
          detailScrollY:0,
          ...(switchedLane?{cardScrollY:0}:{}),
          ...(narrow&&targetCard?{narrowLaneId:targetCard.lane,laneFilter:targetCard.lane}:{}),
        };
        if(narrow&&boardModel&&targetCard) {
          const preview=v04BoardLayout(overlayBoundsRect,boardModel,nextDialog);
          nextDialog.cardScrollY=computeScrollYToRevealCard(preview,nextCardId);
        }
        change(nextDialog);
      },
      onSelectLink:(link,otherCardId,otherLane)=>{
        if(isNarrowViewport(overlayBoundsRect)&&otherCardId) {
          const nextDialog={
            ...current,
            selectedCardId:otherCardId,
            selectedLinkId:link.id,
            narrowSubView:'board',
            cardScrollY:0,
            detailScrollY:0,
            ...(otherLane?{narrowLaneId:otherLane,laneFilter:otherLane}:{}),
          };
          if(boardModel) {
            const preview=v04BoardLayout(overlayBoundsRect,boardModel,nextDialog);
            nextDialog.cardScrollY=computeScrollYToRevealCard(preview,otherCardId);
          }
          change(nextDialog);
          return;
        }
        change({...current,selectedLinkId:current.selectedLinkId===link.id?null:link.id,selectedCardId:link.from.cardId});
      },
      onToggleStack:stackKey=>{
        const prev=Array.isArray(current.expandedStacks)?current.expandedStacks:[];
        const next=prev.includes(stackKey)?prev.filter(x=>x!==stackKey):[...prev,stackKey];
        change({...current,expandedStacks:next});
      },
      onPageLane:(laneId,page)=>change({...current,pageByLane:{...(current.pageByLane??{}),[laneId]:Math.max(0,page)}}),
      onNarrowSubView:subView=>change({...current,narrowSubView:subView}),
      onScrollCards:delta=>scrollNarrowBoard('cards',delta),
      onScrollDetail:delta=>scrollNarrowBoard('detail',delta),
      onSelectIdentify:actionId=>change({...current,selectedIdentifyId:current.selectedIdentifyId===actionId?null:actionId}),
      onIdentifySubmit:action=>{
        if(!action||action.disabled) return;
        const evIds=Array.isArray(action.v03Args?.evidenceIds)?action.v03Args.evidenceIds:[];
        const evNames=evIds.map(eid=>boardModel?.cardsById?.get(eid)?.title??eid);
        const detail=action.detail||(evNames.length
          ? `向「${action.targetHotspotLabel||action.label}」提交两处独立核验（${evNames.join('、')}）；取消不消耗行动时间。`
          : '确认后提交当前公开的身份核验动作；取消不消耗行动时间。');
        openConfirm(
          {label:action.targetHotspotLabel||action.label||'提交身份核验',description:detail},
          action,
          null,
          {...current}
        );
      },
      onReplayScene:()=>{
        const revScene=resolveReviewableScene(last.revision);
        if(!revScene) return;
        change(createScenePlayer(revScene,{
          nowMs:performance.now(),
          typewriter:settings.typewriter,
          isReplay:true,
          returnDialog:{...current},
          afterSceneDialog:{...current},
        }));
      },
    });
    lastNarrowBoardLayout=drawnLayout?.mode==='narrow'?drawnLayout:null;
    return;
  }
  if(k==='expanded-map'&&last?.isV03) {
    hits=[];
    drawV03ExpandedMapModal(r,last,SCENE,{...ui,hover:hover??keyboard,focus:keyboard},bind);
    return;
  }
  if(k==='use-target-picker'&&last?.isV03) {
    hits=[];
    const itemObj=(last.v03Box?.items??[]).find(it=>it.id===current.itemId)??null;
    const entries=getUseActionsForItem(last,current.itemId);
    drawV03UsePickerModal(r,last,itemObj,entries,SCENE,{...ui,hover:hover??keyboard,focus:keyboard},bind);
    return;
  }
  if(k==='pair-match-picker'&&last?.isV03) {
    hits=[];
    const livePair=(last.actions??[]).find(a=>a.id===current.actionId)??null;
    const itemObj=(last.v03Box?.items??[]).find(it=>it.id===current.itemId||it.instanceId===livePair?.instanceId)??null;
    drawV03PairMatchModal(
      r,
      last,
      livePair,
      itemObj,
      current,
      SCENE,
      {...ui,hover:hover??keyboard,focus:keyboard},
      bind,
      {
        onSelectFirst:id=>change({...current,firstTargetId:current.firstTargetId===id?null:id}),
        onSelectSecond:id=>change({...current,secondTargetId:current.secondTargetId===id?null:id}),
        onProceed:()=>{
          if(!livePair||livePair.disabled||!current.firstTargetId||!current.secondTargetId||current.firstTargetId===current.secondTargetId) return;
          const opts=livePair.pairOptions??{first:[],second:[]};
          const fOpt=opts.first.find(o=>o.id===current.firstTargetId);
          const sOpt=opts.second.find(o=>o.id===current.secondTargetId);
          if(!fOpt||!sOpt||fOpt.disabled||sOpt.disabled) return;
          item=itemObj?.id??current.itemId??livePair.itemId;
          openConfirm(
            {
              label:`${fOpt.label} ↔ ${sOpt.label}`,
              description:`使用「${itemObj?.name||livePair.toolName||'取样片'}」比对「${fOpt.label}」与「${sOpt.label}」。确认合法配对后扣 1 次，取消不扣次数与时间。`,
            },
            livePair,
            current.returnRadial??null,
            {...current},
            buildPairMatchCommandArgs(livePair,current.firstTargetId,current.secondTargetId)
          );
        },
        onCancel:()=>cancelConfirm(current),
      }
    );
    return;
  }
  if(k==='rearrange-box'&&last?.isV03) {
    hits=[];
    const liveRearr=currentAction(current.actionId);
    drawV03RearrangeModal(
      r,
      last,
      liveRearr,
      current,
      SCENE,
      {...ui,hover:hover??keyboard,focus:keyboard},
      bind,
      {
        onSelect:idx=>change({...current,selectedIndex:idx,error:null}),
        onApply:()=>{
          const cand=current.candidates?.[current.selectedIndex??0];
          if(!liveRearr||liveRearr.disabled||!cand||current.committed) return;
          current.committed=true;
          commitV03(liveRearr,{label:'整理手提箱'},{placements:cand.placements},current);
        },
        onCancel:()=>change(null),
      }
    );
    return;
  }
  if(k==='confirm'&&current.confirmMode==='pickup'&&last?.isV03) {
    hits=[];
    const livePickup=currentAction(current.actionId)??current.action;
    if(livePickup?.pickupPreview) {
      drawV03PickupConfirmModal(
        r,
        last,
        {...current,action:livePickup},
        SCENE,
        {...ui,hover:hover??keyboard,focus:keyboard},
        bind,
        {
          onSelectDiscard:idx=>change({...current,selectedDiscardIndex:idx,customPlacements:null,error:null}),
          onToggleRotate:nextPlacements=>change({...current,customPlacements:nextPlacements,error:null}),
          onConfirm:()=>confirmExecute(current),
          onCancel:()=>cancelConfirm(current),
        }
      );
      return;
    }
  }
  if(k==='v03-transition-preview'&&last?.isV03&&last.settlement) {
    hits=[];
    drawV03TransitionPreviewModal(
      r,
      last,
      current,
      SCENE,
      {...ui,hover:hover??keyboard,focus:keyboard},
      bind,
      {
        onSelectOption:opt=>{
          if(!opt||current.committed) return;
          change({...current,actionId:opt.actionId,mode:opt.mode,committed:false,error:null});
        },
        onConfirm:()=>confirmTransitionExecute(current),
        onCancel:()=>change({kind:'complete'}),
      }
    );
    return;
  }
  if(k==='v03-reports-ledger'&&last?.isV03) {
    hits=[];
    drawV03ReportsLedgerModal(
      r,
      last,
      current,
      SCENE,
      {...ui,hover:hover??keyboard,focus:keyboard},
      bind,
      {
        onSelectCase:idx=>change({...current,caseIdx:idx,evidenceIdx:0}),
        onStepEvidence:delta=>change({...current,evidenceIdx:Math.max(0,(current.evidenceIdx??0)+delta)}),
        onBack:()=>change(current.returnDialog??phaseDialog()),
      }
    );
    return;
  }
  if((k==='complete'||k==='failed')&&last?.isV03&&last.settlement) {
    hits=[];
    const canReplayScene=k==='complete'&&last.phase==='complete'&&!!resolveReviewableScene(last.revision);
    const exchangeRev=last.confrontation?.exchangeRevision??null;
    const canReplayExchange=
      k==='complete'&&last.phase==='complete'&&exchangeRev!=null&&exchangeRev!==last.revision&&!!resolveReviewableScene(exchangeRev);
    if(last.isV04) drawV04SettlementModal(r,last,SCENE,{...ui,hover:hover??keyboard,focus:keyboard},bind,{canReplayScene,canReplayExchange});
    else drawV03SettlementModal(r,last,SCENE,{...ui,hover:hover??keyboard,focus:keyboard},bind);
    return;
  }
  const phase=['resupply','complete','failed','combat'].includes(k);
  const context=k==='inspect'||k==='confirm'||k==='result';
  const a=overlayBounds(k,current);
  r.rect(0,0,W,H,'#100e16',context?.32:.63);
  if(current.eye || current.target?.dialogue) {
    drawDialoguePortrait(r,{inDialogue:true,dialogueLabel:current.eye??current.target.label,dialoguePortrait:current.portrait??current.target?.portrait,portraitKind:current.portraitKind??current.target?.portraitKind});
  }
  hits=[];
  const liveConfirm=k==='confirm'?(currentAction(current.actionId)??current.action):null;
  const title=k==='confirm'
    ? (liveConfirm?.label??'确认行动')
    : k==='inspect'
    ? current.target.label
    : k==='result'
    ? current.title
    : k==='handoff'
    ? '确认关间安排'
    : k==='v03-loading'
    ? (isV04DesireRoute?'正在载入《欲望》试玩…':'正在载入《征战》试玩…')
    : k==='v03-unavailable'
    ? (current.readOnly
        ? (isV04DesireRoute?'《欲望》只读保护（无法写入存档）':'《征战》只读保护（无法写入存档）')
        : (isV04DesireRoute?'《欲望》试玩暂未就绪':'《征战》试玩暂未就绪'))
    : k==='v03-corrupt-save'
    ? '无法恢复本地存档'
    : ({home:'异世界召唤？禁止！',menu:'主菜单',settings:'设置',abandon:'放弃本轮？',weapon:'万用雨伞'})[k]??aLabels[k]??'外勤记录';
  const canClose=!phase&&!['home','v03-loading','v03-unavailable','v03-corrupt-save'].includes(k);
  panel(a,title,k==='confirm'?'行动确认':context?'现场交互':undefined,canClose);
  const x=a.x+26,w=a.w-52,y=a.y+96;
  if(k==='v03-loading') {
    para(isV04DesireRoute?'正在通过本地模块加载 dist/v04-desire.mjs，未改动既有旧档与 v0.3 存档。':'正在通过本地模块加载 dist/v03-engine.mjs，未改动既有旧档。',x,y+24,w,20,COLORS.muted);
    return;
  }
  if(k==='v03-unavailable') {
    para(current.error||(isV04DesireRoute?'未能加载 v0.4《欲望》后端引擎（dist/v04-desire.mjs）。':'未能加载 v0.3 后端引擎（dist/v03-engine.mjs）。'),x,y+18,w,20,'#efb6a8');
    para(
      current.readOnly
        ? '说明：因跨标签页存档锁（Web Locks）不可用，已阻止写入本地存档，也未改动既有 v0.1/v0.2/v0.3/v0.4 其他存档键。'
        : '说明：生产页面不回退到 mock 数据，也不读写既有 v0.1/v0.2/v0.3 存档键。',
      x,y+110,w,17,COLORS.muted
    );
    button(RECT(x,y+230,240,48),'返回原型 0.1 主菜单','v03-back-legacy',()=>visitProfile(),{quiet:true});
    return;
  }
  if(k==='v03-corrupt-save') {
    para(current.error||'该存档槽中的旧数据未通过校验，无法恢复。',x,y+16,w,20,'#efb6a8');
    para(`为避免误覆写，已保留 ${SAVE_KEY} 中的原值。如需重新开始，请明确确认开启新局。`,x,y+108,w,17,COLORS.muted);
    button(RECT(x,y+230,260,48),'开启新局（覆盖此槽）','v03-corrupt-new',()=>reset(0,current,{allowOverwriteCorrupt:true}));
    button(RECT(x+278,y+230,220,48),'返回原型 0.1 主菜单','v03-corrupt-home',()=>visitProfile(),{quiet:true});
    return;
  }
  if(k==='home') {
    const activeExpTitle=last?.title||(isV04DesireRoute?'欲望 · 利己':expeditionParam==='indecisive'?'征战 · 没主见':'征战 · 多疑');
    const homeLead=isV04DesireRoute
      ? `《${activeExpTitle}》试玩（v0.4）：独立存档空间，不改动 v0.3《征战》或既有旧档。`
      : isV03Route
      ? `《${activeExpTitle}》试玩（v0.3）：独立存档空间，不改动其他性格或既有旧档。`
      : routeProfile
      ? '《改革》试玩：每个版本各自保存，不会替换原型 0.1 的调查。'
      : '外勤工单等着你。查清谁被召来，再决定怎么处理。';
    para(homeLead,x,y+15,w,22);
    para(current.error??'点发光的目标展开行动；有些线索只在选中对应道具后显形或启用。',x,y+76,w,17,current.error?'#efb6a8':COLORS.muted);
    for(const [p,name] of [['justice','正义感'],['wary','多疑']]) {
      const own=!isV03Route&&routeProfile===p, label=own?(homeMode==='saved'?'继续试玩 · ':'重新试玩 · '):'试办改革 · ';
      button(mainMenuButton(k,'reform-'+p),label+name,'home-reform-'+p,()=>visitProfile(p),{chosen:own});
    }
    if(isV03Route||routeProfile||unknownRouteParam) button(mainMenuButton(k,'new'),'返回原型 0.1','home-legacy',()=>visitProfile(),{quiet:true});
    else if(homeMode==='saved')button(mainMenuButton(k,'continue'),'继续调查','home-continue',()=>continueRun(current));
    else {
      button(mainMenuButton(k,'new'),'原型 0.1 · 开始调查','home-new',()=>reset(0));
      button(mainMenuButton(k,'alternate'),'证物换位版','home-alternate',()=>reset(1),{quiet:true});
    }
    for(const [expProfile,expName] of [['wary','多疑'],['indecisive','没主见']]) {
      const own=isV03Route&&!isV04DesireRoute&&expeditionParam===expProfile;
      const resumable=own&&canResumeV03FromHome(homeMode,last,v03HasVerifiedSave);
      const expLabel=own
        ? (resumable?`继续征战 · ${expName} (v0.3)`:`重新征战 · ${expName} (v0.3)`)
        : `征战试玩 · ${expName} (v0.3)`;
      button(mainMenuButton(k,'expedition-'+expProfile),expLabel,'home-expedition-'+expProfile,()=>visitExpedition(expProfile),{chosen:own});
    }
    {
      const own=isV04DesireRoute&&desireParam===V04_DESIRE_SELF_INTERESTED_PROFILE;
      const resumable=own&&canResumeV03FromHome(homeMode,last,v03HasVerifiedSave);
      const desireLabel=own
        ? (resumable?'继续欲望 · 利己 (v0.4)':'重新欲望 · 利己 (v0.4)')
        : '欲望试玩 · 利己 (v0.4)';
      button(mainMenuButton(k,'desire-self-interested'),desireLabel,'home-desire-self-interested',()=>visitDesire(V04_DESIRE_SELF_INTERESTED_PROFILE),{chosen:own});
    }
    button(mainMenuButton(k,'settings'),'设置','home-settings',()=>change({kind:'settings',returnTo:current}),{quiet:true});
    const isoNote=isV04DesireRoute
      ? `当前独立存档：${SAVE_KEY}（与 v0.3 及旧档隔离）`
      : isV03Route
      ? `当前独立存档：${SAVE_KEY}（与旧档及其他性格隔离）`
      : 'v0.3 / v0.4 独立存档：各试玩模式均单独隔离，不混写旧档';
    r.text(isoNote,x+186,a.y+484,tOptions(13,COLORS.muted,500,{maxWidth:w-186,lineHeight:18,maxLines:2}));
  } else if(k==='menu') {
    para(current.error??'现场已暂停。返回调查不会消耗行动时间。',x,y+14,w,21,current.error?'#efb6a8':COLORS.muted);
    button(mainMenuButton(k,'resume'),'返回调查','menu-resume',()=>closeMenu(current),{quiet:true});
    button(mainMenuButton(k,'save-home'),'保存并返回主菜单','menu-save-home',()=>pauseToHome(current.back));
    button(mainMenuButton(k,'settings'),'设置','menu-settings',()=>change({kind:'settings',returnTo:current}),{quiet:true});
    button(mainMenuButton(k,'abandon'),'放弃本轮','menu-abandon',()=>change({kind:'abandon',returnTo:current}),{quiet:true,disabled:last?.phase==='complete'||last?.phase==='failed'});
    para(isV03Route?'H 显示／隐藏界面 · G 展开地区图 · Esc 关闭当前浮窗':'H 显示／隐藏现场界面　·　Esc 关闭当前浮窗',x,y+231,w,18,COLORS.muted);
    if(isV03Route||routeProfile) button(mainMenuButton(k,'legacy'),'返回原型 0.1','menu-legacy',()=>{
      if(isV03Route) {
        if(!v03Slot) { change({...current,error:'没能保存试玩进度，尚未离开。'}); return; }
        runV03SlotOp(async ()=>{
          const res=await v03Slot.verifyBeforeLeave({prevRevision:last?.revision??null});
          if(res.status==='ok') { visitProfile(); return; }
          if(res.status.startsWith('conflict-')) { applyV03ConflictOutcome(res); return; }
          saveAvailable=false;
          if(res.status==='lock-unavailable') v03Status='read-only';
          change({...current,error:res.error||'没能保存试玩进度，尚未离开。'});
        });
        return;
      }
      if(!persist()){change({...current,error:'没能保存试玩进度，尚未离开。'});return;}
      visitProfile();
    },{quiet:true});
  } else if(k==='settings') {
    para(current.error??'关闭脉动后互动目标仍保留光环与标签；关闭打字机后现场对白与思考整句立即显示。',x,y+16,w,19,COLORS.muted);
    button(mainMenuButton(k,'reduced-motion'),'减少光效动画：'+(settings.reducedMotion?'开':'关'),'settings-reduced-motion',()=>toggleMotion(current),{chosen:settings.reducedMotion});
    button(mainMenuButton(k,'typewriter'),'打字机效果：'+(settings.typewriter?'开':'关'),'settings-typewriter',()=>toggleTypewriter(current),{chosen:settings.typewriter});
    button(mainMenuButton(k,'back'),'返回','settings-back',dismiss,{quiet:true});
  } else if(k==='abandon') {
    para(isV04DesireRoute?'本轮《欲望》试玩进度将重置，v0.3《征战》与既有旧版三份存档不受影响。':isV03Route?'本轮《征战》试玩进度将重置，其他性格与既有旧版三份存档不受影响。':'本轮的行动和案卷将结束，已经取得的局外货币会保留。',x,y+16,w,22);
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
    const toolLabel=tools.length
      ? (consumes.length?'使用工具：':'使用工具（不消耗）：')+tools.join('、')
      : '使用工具：无';
    const consumeLabel='物品消耗：'+(consumes.length
      ?consumes.map(c=>c.amount!=null?`${c.label} × ${c.amount}${c.unit??''}`:c.label).join('、')
      :live?.v03Type==='discard'
      ?`移除「${targetName}」（现场库存不刷新）`
      :'无');
    sRect(RECT(x,y-4,w,92),'#1e1c27');
    oRect(RECT(x,y-4,w,92),COLORS.cut,1);
    r.text('目标：'+targetName,x+14,y+6,tOptions(16,COLORS.cream,650,{maxWidth:w-180,maxLines:1}));
    r.text('耗时：'+costLabel,x+w-14,y+6,tOptions(16,COLORS.brass,700,{align:'right'}));
    r.text(toolLabel,x+14,y+34,tOptions(15,tools.length?'#8eeadb':COLORS.muted,600,{maxWidth:w-28,maxLines:1}));
    r.text(consumeLabel,x+14,y+60,tOptions(15,consumes.length||live?.v03Type==='discard'?'#efb6a8':COLORS.muted,600,{maxWidth:w-28,maxLines:1}));
    const evArgIds=Array.isArray(live?.v03Args?.evidenceIds)?live.v03Args.evidenceIds:[];
    const evArgNames=evArgIds.length
      ? evArgIds.map(eid=>(last?.evidence??[]).find(e=>e.id===eid)?.title??eid)
      : [];
    const defaultConfirmHint=live?.v03Type==='use'||live?.v03Type==='pairMatch'
      ? (consumes.length?'确认后使用该道具；取消不扣次数与时间。':'确认后使用该道具（不消耗次数）；取消不消耗时间。')
      : live?.v03Type==='discard'
      ? '确认后将移除该物件；取消保留原物，不消耗时间。'
      : evArgNames.length
      ? `持已核验记录（${evArgNames.join('、')}）向「${targetName}」提交确认；取消不消耗时间。`
      : '确认后执行本项现场行动；取消不消耗时间。';
    const confirmText=current.error||live?.detail||obj?.description||defaultConfirmHint;
    const confirmSize=current.error||confirmText.length>62?15:17;
    r.text(
      confirmText,
      x,
      y+100,
      tOptions(confirmSize,current.error?'#efb6a8':COLORS.cream,500,{maxWidth:w,lineHeight:confirmSize===15?22:25,maxLines:4})
    );
    button(layout.confirm,'确定','confirm-ok',()=>confirmExecute(current),{disabled:unavailable});
    button(layout.cancel,'取消','confirm-cancel',()=>cancelConfirm(current),{quiet:true});
  } else if(k==='inspect') {
    const obj=current.target, filtered=obj.actions.map(a=>currentAction(a.id)??{...a,disabled:true});
    para(obj.description||'确认后执行互动；离开不消耗时间。',x,y+6,w,21);
    actionButtons(filtered,a,y+136,'confirm:',s=>last?.isV03?commitV03(s,obj):commit({type:'act',id:s.id},obj));
  } else if(k==='result') {
    const resText=String(current.text??'');
    const secLayout=last?.isV04&&Array.isArray(current.sections)&&current.sections.length>0
      ? v04ResultSectionsLayout(a,current.sections)
      : null;
    if(secLayout) {
      r.text(resText,x,y,tOptions(15,COLORS.cream,500,{maxWidth:w,lineHeight:21,maxLines:2}));
      drawV04ReadOnlySections(r,secLayout,{sRect,oRect,tOptions,COLORS,sourceLabel:current.sectionSourceLabel});
    } else {
      const resSize=resText.length>88?17:20;
      r.text(resText,x,y+6,tOptions(resSize,COLORS.cream,500,{maxWidth:w,lineHeight:Math.round(resSize*1.45),maxLines:6}));
    }
    button(RECT(x,a.y+a.h-64,180,42),current.returnDialog?'返回':'返回现场','result-back',()=>change(current.returnDialog??null));
  } else if(k==='journal') drawJournal(a,current);
  else if(k==='help') {
    para('点泛金光的人物、物件或出口打开菜单，选普通行动即可执行。也可点地图上可达的邻点直接前往。',x,y+5,w,19);
    para('有些线索不会发光，也没有悬停提示。选中手提箱里的回声夹，可以看到特定可调查位置。',x,y+84,w,19);
    para('Tab 切换可见目标，Enter 确认，Esc 关闭窗口或取消选中的道具。看案卷不会耗时。',x,y+163,w,19);
    para(saveAvailable?'当前浏览器自动保存进度。':v03Status==='read-only'?'当前处于只读模式（Web Locks 不可用），无法写入存档。':'当前浏览器无法保存进度。',x,y+238,w,18,COLORS.muted);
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
  if(!r||r.lost||r.gl?.isContextLost()) { hits=[]; radialReasonText=null; inputReady=false; hitCoordSpace='logical'; lastNarrowBoardLayout=null; syncCanvasTouchAction(); return; }
  inputReady=false; hits=[]; hitCoordSpace='logical'; lastNarrowBoardLayout=null;
  if(!r.begin('#15131a'))return;
  const viewHover=dialog?null:(hover??keyboard);
  const worldHover=viewHover?.startsWith('scene:')?viewHover.slice(6):viewHover;
  Object.assign(ui,{
    selectedItem:item,
    hover:radial?null:viewHover,
    focus:keyboard,
    notice:last?.notice??null,
    inDialogue:!!(dialog?.target?.dialogue||dialog?.eye),
    reducedMotion:settings.reducedMotion,
    mapFeedbackNodeId,
    mapFeedbackText,
  });

  let world=[];
  let renderView=last;
  if(last) {
    renderView=dialog?.kind==='v04-scene'
      ? buildPlaybackBackdropView(last,dialog,{priorBackdrop:dialog.backdropSnapshot??null})
      : last;
    world=drawScene(r,SCENE,renderView,item,now,worldHover,SAFE_SCENE,settings)??[];
    lastWorldHotspots=world;
    lastRenderedSceneObjects=Array.isArray(world.renderedObjects)
      ? world.renderedObjects
      : renderedSceneObjects(SAFE_SCENE,renderView,item);
    const activeRadialTarget=!dialog&&last.phase==='explore'&&radial
      ?world.find(h=>h.id===radial.targetId)??null
      :null;
    if(radial&&!dialog&&!activeRadialTarget) { radial=null; radialReasonText=null; }
    if(last.phase==='explore'&&!dialog&&!activeRadialTarget) {
      for(const obj of world) bind({...obj,id:'scene:'+obj.id,label:obj.label,kind:'scene',hidden:obj.mode==='hidden',run:()=>openRadial(obj)});
    }
    const vpBounds=activeViewportBounds();
    const isMobileLandscape=isNarrowViewport(vpBounds)&&vpBounds.w>=vpBounds.h;
    const viewportCssScale=vpBounds.w>0&&vpBounds.h>0?Math.min(vpBounds.w/W,vpBounds.h/H):1;
    const sceneActive=dialog?.kind==='v04-scene';
    const portraitGuard=isMobilePortraitGuardActive();
    lastRecentClueLayout=null;
    lastConfrontationCardLayout=null;
    if(!hudHidden&&dialog?.kind!=='home') {
      const hudOut=drawHud(r,renderView,{
        ...ui,
        notice:renderView?.notice??null,
        suppressRecentClue:sceneActive,
        isMobileLandscape,
        viewportCssScale,
        sceneOverlayOwnsLeftPortrait:sceneActive&&!portraitGuard,
      },activeRadialTarget?null:bind,now);
      lastRecentClueLayout=hudOut?.recentClue??null;
      if(renderView?.confrontation?.visibleInScene&&!sceneActive) {
        const canReplayExchange=Boolean(
          renderView.confrontation.hasExchange &&
          renderView.confrontation.exchangeRevision!=null &&
          resolveReviewableScene(renderView.confrontation.exchangeRevision)
        );
        lastConfrontationCardLayout=drawV04ConfrontationCard(
          r,
          renderView.confrontation,
          {...ui,hover:activeRadialTarget?null:(hover??keyboard),focus:keyboard},
          activeRadialTarget||dialog?null:bind,
          {
            canReplayExchange,
            isMobileLandscape,
            viewportCssScale,
            measure:typeof r?.measure==='function'?r.measure:null,
          }
        );
      }
    }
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
  }
  if(dialog) {
    const vpOverlay=useViewportOverlayFor(dialog);
    if(vpOverlay) {
      r.setProjection('viewport');
      hitCoordSpace='viewport';
    }
    popup(dialog,world,vpOverlay?activeViewportBounds():SCENE);
    const suppressMainMenu=
      ['home','settings','abandon','v03-loading','v03-unavailable','v03-corrupt-save','expanded-map','use-target-picker','pair-match-picker','rearrange-box','v03-transition-preview','v03-reports-ledger','v04-scene','recent-clue-full'].includes(dialog.kind) ||
      (dialog.kind==='journal'&&last?.isV04&&last?.investigation?.version===1) ||
      (last?.isV03&&dialog.confirmMode==='pickup') ||
      (last?.isV03&&['complete','failed'].includes(dialog.kind));
    if(!hudHidden&&!suppressMainMenu) {
      if(vpOverlay) { r.setProjection('logical'); hitCoordSpace='logical'; }
      drawMainMenu(r,{...ui,hover:hover??keyboard},bind);
    }
  }
  if(keyboard&&!hits.some(h=>h.id===keyboard)) keyboard=null;
  const focus=keyboard&&hits.find(h=>h.id===keyboard);
  if(focus&&!focus.hidden) oRect(focus,COLORS.cream,2);
  r.end();
  syncCanvasTouchAction();
  inputReady=!r.lost&&!r.gl?.isContextLost();
  if(last?.isV03) {
    const ariaParts=[last.title||'异世界召唤？禁止！',last.area?.name||last.position||''];
    if(dialog?.kind==='v03-transition-preview') ariaParts.push('关间转场预览与确认窗口');
    else if(dialog?.kind==='v03-reports-ledger') ariaParts.push('连关案卷与历史证据窗口');
    else if(dialog?.kind==='complete'||dialog?.kind==='failed') ariaParts.push(last.settlement?.isCampaignFinished?'连关收官结案报告':'结案报告与转场选择');
    else if(dialog?.kind==='confirm'&&dialog.confirmMode==='pickup') ariaParts.push('手提箱拾取预览确认窗口');
    else if(dialog?.kind==='pair-match-picker') ariaParts.push('双点取样配对窗口');
    else if(dialog?.kind==='rearrange-box') ariaParts.push('手提箱排格整理窗口');
    else if(dialog?.kind==='use-target-picker') ariaParts.push('道具对象选择窗口');
    else if(dialog?.kind==='confirm') ariaParts.push('行动确认窗口');
    else if(dialog?.kind==='v04-scene') ariaParts.push('调查现场短拍播放');
    else if(dialog?.kind==='journal') ariaParts.push(last?.investigation?.version===1?'调查线索板':'调查案卷');
    const nextAria=ariaParts.filter(Boolean).join(' · ')+'。使用鼠标、触控或 Tab/Enter/Esc 操作。';
    if(canvas.getAttribute('aria-label')!==nextAria) canvas.setAttribute('aria-label',nextAria);
  }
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
  globalThis.__uiHitDebug=()=>{
    const boxItems=last?.isV03?(last.v03Box?.items??[]):[];
    const camItem=last?.isV03
      ? (boxItems.find(it=>it.itemId==='I06'||it.instanceId.includes('camera'))??boxItems.find(it=>it.usesLeft!=null)??null)
      : null;
    const journalEv=last?.isV03&&dialog?.kind==='journal'?last.evidence?.[dialog.index]??null:null;
    const activeTransitionPreview=last?.isV03&&dialog?.kind==='v03-transition-preview'
      ? getTransitionOption(last,dialog.actionId||dialog.mode)
      : null;
    const activeLedgerReport=last?.isV03&&dialog?.kind==='v03-reports-ledger'
      ? last.reports?.[Math.max(0,Math.min((last.reports?.length??1)-1,dialog.caseIdx??0))]??null
      : null;
    const activeLedgerEv=activeLedgerReport
      ? activeLedgerReport.evidence?.[Math.max(0,Math.min((activeLedgerReport.evidence?.length??1)-1,dialog.evidenceIdx??0))]??null
      : null;
    const v03Debug=last?.isV03?{
      mode:last.isV04?'v04-desire':'v03',
      isV04:!!last.isV04,
      saveKey:SAVE_KEY,
      v03Status,
      caseId:last.caseId??null,
      caseIndex:last.caseIndex??0,
      totalCaseCount:last.totalCaseCount??null,
      campaignStatus:last.campaignStatus??null,
      supplyPoints:last.supplyPoints??null,
      reportsCount:last.reports?.length??0,
      lastTransition:last.lastTransition??null,
      profile:last.profile??null,
      configId:last.configId??null,
      firstEntrance:last.firstEntrance??null,
      revision:last.revision??0,
      position:last.position,
      areaDescription:last.area?.description??null,
      elapsed:last.elapsed,
      parTime:last.parTime,
      timeLimit:last.timeLimit,
      phase:last.phase,
      identityConfirmed:last.v03Identity?.confirmed??false,
      verifiedSources:last.v03Identity?.verifiedSources??[],
      cameraUsesLeft:camItem?.usesLeft??null,
      cameraMaxUses:camItem?.maxUses??null,
      selectedItem:item,
      boxWidth:last.v03Box?.width??3,
      boxHeight:last.v03Box?.height??3,
      boxUsedCells:last.v03Box?.usedCells??0,
      boxSlots:boxItems.map(it=>({
        instanceId:it.instanceId,
        itemId:it.itemId,
        label:it.name,
        x:it.x,
        y:it.y,
        width:it.width,
        height:it.height,
        baseWidth:it.baseWidth,
        baseHeight:it.baseHeight,
        rotation:it.rotation,
        rotatable:it.rotatable,
        usesLeft:it.usesLeft,
        maxUses:it.maxUses,
      })),
      confirmMode:dialog?.kind==='confirm'?dialog.confirmMode??'standard':null,
      transitionOptions:last.settlement?.transitionOptions?.map(o=>({
        mode:o.mode,
        actionId:o.actionId,
        label:o.label,
        targetLabel:o.targetLabel,
        keepCount:o.keep.length,
        refillsCount:o.refills.length,
        exchangeCount:o.exchange.length,
        supplyPoints:o.supplyPoints,
      }))??null,
      transitionPreviewDialog:activeTransitionPreview?{
        actionId:activeTransitionPreview.actionId,
        mode:activeTransitionPreview.mode,
        label:activeTransitionPreview.label,
        targetLabel:activeTransitionPreview.targetLabel,
        committed:!!dialog.committed,
        keep:activeTransitionPreview.keep,
        refills:activeTransitionPreview.refills,
        exchange:activeTransitionPreview.exchange,
        deltaSupplyPoints:activeTransitionPreview.supplyPoints,
        confirmedSupplyPoints:last.supplyPoints??0,
        projectedSupplyPoints:(last.supplyPoints??0)+activeTransitionPreview.supplyPoints,
        layout:transitionPreviewLayout(SCENE,last.settlement?.transitionOptions??[]),
      }:null,
      reportsLedgerDialog:dialog?.kind==='v03-reports-ledger'?{
        caseIdx:dialog.caseIdx??0,
        evidenceIdx:dialog.evidenceIdx??0,
        reportCount:last.reports?.length??0,
        caseId:activeLedgerReport?.caseId??null,
        currentEvidence:activeLedgerEv?{
          id:activeLedgerEv.id,
          isPhoto:activeLedgerEv.isPhoto,
          source:activeLedgerEv.source,
          derivedFrom:activeLedgerEv.derivedFrom,
          capabilities:activeLedgerEv.capabilities,
        }:null,
      }:null,
      pickupPreviewState:dialog?.kind==='confirm'&&dialog.confirmMode==='pickup'?{
        actionId:dialog.actionId,
        fits:!!dialog.action?.pickupPreview?.fits,
        discardOptionCount:dialog.action?.pickupPreview?.discardOptions?.length??0,
        selectedDiscardIndex:dialog.selectedDiscardIndex??null,
      }:null,
      pairMatchState:dialog?.kind==='pair-match-picker'?{
        actionId:dialog.actionId,
        firstTargetId:dialog.firstTargetId??null,
        secondTargetId:dialog.secondTargetId??null,
      }:null,
      usePickerItemId:dialog?.kind==='use-target-picker'?dialog.itemId:null,
      evidenceSummary:last.v03EvidenceSummary??null,
      resultSections:dialog?.kind==='result'?(dialog.sections??null):null,
      journalEntry:journalEv?{
        id:journalEv.id,
        kind:journalEv.kind,
        kindLabel:journalEv.kindLabel??null,
        isClaim:!!journalEv.isClaim,
        isFact:journalEv.isFact!==false,
        mediaKind:journalEv.mediaKind,
        mediaBadge:journalEv.mediaBadge,
        isPhoto:journalEv.isPhoto,
        isOriginal:journalEv.isOriginal,
        cannotVerifySeal:journalEv.cannotVerifySeal,
        sourceLabel:journalEv.sourceLabel,
        sameSourceCount:journalEv.sameSourceCount,
        derivedFromLabel:journalEv.derivedFromLabel,
        capabilityNote:journalEv.capabilityNote,
        sections:journalEv.sections??[],
      }:null,
      mapFeedbackText,
      minimapBounds:LAYOUT.map,
      minimapNodes:minimapLayout(last.regionGraph,LAYOUT.map).nodes.map(({node,rect})=>({
        id:node.id,label:node.label,shortName:node.shortName,visited:node.visited,
        canTravel:node.canTravel,blockedTravel:node.blockedTravel,displayState:node.displayState,
        travelCost:node.travelCost,disabledReason:node.disabledReason,rect,
      })),
      minimapEdges:minimapLayout(last.regionGraph,LAYOUT.map).edges.map(({edge})=>({
        id:edge.id,from:edge.from,to:edge.to,bidirectional:edge.bidirectional,
        cost:edge.cost,activeFromCurrent:edge.activeFromCurrent,
        blockedFromCurrent:edge.blockedFromCurrent,infoOnlyFromCurrent:edge.infoOnlyFromCurrent,
      })),
      expandedMapNodes:dialog?.kind==='expanded-map'
        ? expandedMapLayout(last.regionGraph,SCENE).nodes.map(({node,rect})=>({id:node.id,displayState:node.displayState,rect}))
        : null,
      expandedMapEdges:dialog?.kind==='expanded-map'
        ? expandedMapLayout(last.regionGraph,SCENE).edges.map(({edge})=>({
            id:edge.id,from:edge.from,to:edge.to,bidirectional:edge.bidirectional,
            cost:edge.cost,activeFromCurrent:edge.activeFromCurrent,
            blockedFromCurrent:edge.blockedFromCurrent,infoOnlyFromCurrent:edge.infoOnlyFromCurrent,
          }))
        : null,
      confrontation:last.confrontation??null,
      settlementColumns:last.settlement?.scoreColumns?.map(c=>({id:c.id,title:c.title,valueText:c.valueText,numericValue:c.numericValue??null}))??null,
      settlementOutcomeLines:last.settlement?.caseHeader?.outcomeLines??null,
      settlementNotes:last.settlement?.notes??[],
      handoverSteps:last.settlement?.handoverSteps??null,
      settlementTime:last.settlement?.timeComparison??null,
      canReplaySettlement:last.phase==='complete'&&!!resolveReviewableScene(last.revision),
      canReplayExchange:Boolean(
        last.confrontation?.exchangeRevision!=null &&
        last.confrontation.exchangeRevision!==last.revision &&
        resolveReviewableScene(last.confrontation.exchangeRevision)
      ),
      settlementLayout:last.settlement
        ? (last.isV04
          ? v04SettlementLayout(SCENE,{
              transitionActions:last.settlement.transitionActions,
              handoverSteps:last.settlement.handoverSteps,
              notes:last.settlement.notes,
              canReplayScene:last.phase==='complete'&&!!resolveReviewableScene(last.revision),
              canReplayExchange:Boolean(
                last.phase==='complete' &&
                last.confrontation?.exchangeRevision!=null &&
                last.confrontation.exchangeRevision!==last.revision &&
                resolveReviewableScene(last.confrontation.exchangeRevision)
              ),
            })
          : settlementLayout(SCENE,last.settlement.transitionActions,{reportsCount:last.reports?.length??0}))
        : null,
    }:{
      mode:isV04DesireRoute?'v04-desire':isV03Route?'v03':routeProfile?'reform':'legacy',
      isV04:isV04DesireRoute,
      saveKey:SAVE_KEY,
      v03Status,
    };
    const proj=r?.getProjection?.()??{mode:'logical',width:W,height:H,cssWidth:W,cssHeight:H,dpr:1,scaleX:1,scaleY:1,offsetX:0,offsetY:0};
    const vpBounds=activeViewportBounds();
    const isMobileLandscape=isNarrowViewport(vpBounds)&&vpBounds.w>=vpBounds.h;
    const viewportCssScale=vpBounds.w>0&&vpBounds.h>0?Math.min(vpBounds.w/W,vpBounds.h/H):1;
    const mobilePortraitBlocked=isMobilePortraitGuardActive();
    const overlayBoundsRect=useViewportOverlayFor(dialog)?vpBounds:SCENE;
    const activeBoardModel=last?.isV04&&dialog?.kind==='journal'&&last?.investigation?.version===1
      ? buildLiveBoardModel()
      : null;
    const activeBoardLayout=activeBoardModel?v04BoardLayout(overlayBoundsRect,activeBoardModel,dialog):null;
    const activePlaybackBackdrop=dialog?.kind==='v04-scene'&&last
      ? buildPlaybackBackdropView(last,dialog,{priorBackdrop:dialog.backdropSnapshot??null})
      : null;
    const activeSceneSnap=dialog?.kind==='v04-scene'
      ? getSceneBeatSnapshot(dialog,performance.now(),{
          typewriter:settings.typewriter,
          reducedMotion:settings.reducedMotion,
          sceneBounds:overlayBoundsRect,
          r,
          worldHotspots:lastRenderedSceneObjects,
          renderedObjects:lastRenderedSceneObjects,
        })
      : null;
    const activeSceneAnchor=activeSceneSnap&&activeSceneSnap.presentationStyle==='overhead-speech'
      ? (()=>{
          const raw=findSpeakerAnchor(lastRenderedSceneObjects,activeSceneSnap.beat,dialog.actionId);
          if(!raw) return null;
          if(isNarrowViewport(overlayBoundsRect)&&typeof r?.logicalToViewportCss==='function') {
            return projectSpeakerAnchorToViewport(raw,r);
          }
          return raw;
        })()
      : null;
    const activeSceneLayout=activeSceneSnap&&!mobilePortraitBlocked
      ? sceneOverlayLayout(overlayBoundsRect,activeSceneSnap,{
          anchor:activeSceneAnchor,
          worldHotspots:lastRenderedSceneObjects,
          renderedObjects:lastRenderedSceneObjects,
          r,
          reducedMotion:settings.reducedMotion,
          measure:typeof r?.measure==='function'?r.measure:null,
        })
      : null;
    const activeRecentClue=last?.isV03&&!hudHidden&&dialog?.kind!=='home'
      ? computeRecentClueLayout(
          dialog?.kind==='v04-scene'?null:last?.notice,
          {
            isMobileLandscape,
            suppress:dialog?.kind==='v04-scene',
            viewportCssScale,
            measure:typeof r?.measure==='function'?r.measure:null,
          }
        )
      : null;
    const activeConfrontationCard=last?.confrontation?.visibleInScene&&!hudHidden&&dialog?.kind!=='home'&&dialog?.kind!=='v04-scene'
      ? v04ConfrontationCardLayout(last.confrontation,{
          canReplayExchange:Boolean(
            last.confrontation.hasExchange &&
            last.confrontation.exchangeRevision!=null &&
            resolveReviewableScene(last.confrontation.exchangeRevision)
          ),
          isMobileLandscape,
          viewportCssScale,
          measure:typeof r?.measure==='function'?r.measure:null,
        })
      : null;
    const activeSuitcaseCaption=resolveSuitcaseSelectedCaption(last,item);
    const activeSettingsLayout=dialog?.kind==='settings'
      ? (isNarrowViewport(overlayBoundsRect)
          ? v04NarrowSettingsLayout(overlayBoundsRect)
          : {mode:'desktop',panel:overlayBounds('settings'),reducedMotionBtn:mainMenuButton('settings','reduced-motion'),typewriterBtn:mainMenuButton('settings','typewriter'),backBtn:mainMenuButton('settings','back')})
      : null;
    const toCssRect=({x,y,w,h})=>({
      x:Math.round((proj.offsetX+x*proj.scaleX)*100)/100,
      y:Math.round((proj.offsetY+y*proj.scaleY)*100)/100,
      w:Math.round((w*proj.scaleX)*100)/100,
      h:Math.round((h*proj.scaleY)*100)/100,
    });
    const toCssPt=(x,y)=>({
      x:Math.round((proj.offsetX+x*proj.scaleX)*100)/100,
      y:Math.round((proj.offsetY+y*proj.scaleY)*100)/100,
    });
    const logicalRectToCss=rc=>{
      if(!rc) return null;
      if(typeof r?.logicalToViewportCss==='function') {
        const p1=r.logicalToViewportCss(rc.x,rc.y);
        const p2=r.logicalToViewportCss(rc.x+rc.w,rc.y+rc.h);
        const x=Math.round(Math.min(p1.x,p2.x)*100)/100;
        const y=Math.round(Math.min(p1.y,p2.y)*100)/100;
        const w=Math.round(Math.abs(p2.x-p1.x)*100)/100;
        const h=Math.round(Math.abs(p2.y-p1.y)*100)/100;
        return {x,y,w,h};
      }
      return toCssRect(rc);
    };
    const visualUnionRect=h=>{
      if(!h) return null;
      let x1=h.x, y1=h.y, x2=h.x+h.w, y2=h.y+h.h;
      if(h.chip) {
        x1=Math.min(x1,h.chip.x); y1=Math.min(y1,h.chip.y);
        x2=Math.max(x2,h.chip.x+h.chip.w); y2=Math.max(y2,h.chip.y+h.chip.h);
      }
      return {x:x1,y:y1,w:x2-x1,h:y2-y1};
    };
    return {
      inputReady:inputAllowed(),
      hudHidden,
      hitCoordSpace,
      mobilePortraitBlocked,
      suitcaseCaption:activeSuitcaseCaption?.text??null,
      recentClue:activeRecentClue?{
        visible:true,
        rect:activeRecentClue.rect,
        cssRect:logicalRectToCss(activeRecentClue.rect),
        lineCount:activeRecentClue.lineCount,
        totalLineCount:activeRecentClue.totalLineCount,
        maxLines:activeRecentClue.maxLines,
        fontSize:activeRecentClue.fontSize,
        cssFontSize:activeRecentClue.cssFontSize,
        badgeFontSize:activeRecentClue.badgeFontSize,
        cssBadgeFontSize:activeRecentClue.cssBadgeFontSize,
        cssHeight:activeRecentClue.cssHeight,
        cssScale:activeRecentClue.cssScale,
        overflow:activeRecentClue.overflow,
        text:activeRecentClue.text,
      }:{
        visible:false,
        rect:null,
        cssRect:null,
        lineCount:0,
        totalLineCount:0,
        maxLines:isMobileLandscape?2:3,
        fontSize:null,
        cssFontSize:null,
        badgeFontSize:null,
        cssBadgeFontSize:null,
        cssHeight:null,
        cssScale:viewportCssScale,
        overflow:false,
        text:null,
      },
      confrontationCard:activeConfrontationCard?{
        visible:true,
        rect:activeConfrontationCard.rect,
        cssRect:logicalRectToCss(activeConfrontationCard.rect),
        replayExchangeBtn:activeConfrontationCard.replayExchangeBtn,
        phase:last.confrontation.phase,
        statusTag:last.confrontation.statusTag,
        statusPill:last.confrontation.statusPill,
        headline:last.confrontation.headline,
        summaryLine:last.confrontation.summaryLine,
        guidanceLine:last.confrontation.guidanceLine,
        canReturn:last.confrontation.canReturn,
        silverAndContractPending:last.confrontation.silverAndContractPending,
      }:{
        visible:false,
        rect:null,
        cssRect:null,
        replayExchangeBtn:null,
        phase:last?.confrontation?.phase??null,
        statusTag:null,
        statusPill:null,
        headline:null,
        summaryLine:null,
        guidanceLine:null,
        canReturn:Boolean(last?.confrontation?.canReturn),
        silverAndContractPending:Boolean(last?.confrontation?.silverAndContractPending),
      },
      canvasTouchAction:typeof getComputedStyle==='function'&&canvas?getComputedStyle(canvas).touchAction:null,
      renderProjection:proj,
      settings:{reducedMotion:!!settings.reducedMotion,typewriter:settings.typewriter!==false},
      settingsLayout:activeSettingsLayout,
      hasInvestigationBoard:last?.investigation?.version===1,
      boardState:activeBoardModel&&activeBoardLayout?{
        layoutMode:activeBoardLayout.mode??'desktop',
        orientation:activeBoardLayout.orientation??'landscape',
        activeLaneId:activeBoardLayout.activeLaneId??null,
        narrowSubView:activeBoardLayout.activeSubView??null,
        cardScrollY:activeBoardLayout.cardScrollY??0,
        cardMaxScroll:activeBoardLayout.cardMaxScroll??0,
        cardViewport:activeBoardLayout.cardViewport??null,
        detailScrollY:activeBoardLayout.detailScrollY??0,
        detailMaxScroll:activeBoardLayout.detailMaxScroll??0,
        detailViewport:activeBoardLayout.detailViewport??null,
        metrics:activeBoardLayout.metrics??null,
        laneFilter:dialog.laneFilter||'all',
        selectedCardId:activeBoardLayout.selectedCard?.id??null,
        selectedCardSections:(activeBoardLayout.selectedCard?.sections??[]).map(s=>({label:s.label,text:s.text})),
        selectedLinkId:dialog.selectedLinkId??null,
        expandedStacks:Array.isArray(dialog.expandedStacks)?[...dialog.expandedStacks]:[],
        uniqueSourceCount:activeBoardModel.uniqueSourceCount,
        factCount:activeBoardModel.factCount,
        claimCount:activeBoardModel.claimCount,
        lanes:activeBoardModel.lanes.map(l=>({id:l.id,label:l.label})),
        cards:activeBoardModel.cards.map(c=>({id:c.id,lane:c.lane,kind:c.kind,title:c.title,source:c.source,sourceLabel:c.sourceLabel,stackId:c.stackId,derivedFrom:c.derivedFrom,keywords:[...c.keywords],sections:c.sections.map(s=>({label:s.label,text:s.text}))})),
        links:activeBoardModel.links.map(lk=>({id:lk.id,from:lk.from,to:lk.to,label:lk.label})),
        leads:activeBoardModel.leads.map(ld=>({id:ld.id,lane:ld.lane,anchor:ld.anchor,text:ld.text})),
        identityConfirmed:activeBoardModel.identityConfirmed,
        verifiedSources:[...activeBoardModel.verifiedSources],
        selectedIdentifyId:activeBoardLayout.selectedIdentify?.id??null,
        identifyTargetIds:activeBoardLayout.identifyTargetButtons.map(b=>b.action.id),
        canSubmitIdentify:!!activeBoardLayout.canSubmitIdentify,
        identifyActionId:activeBoardLayout.activeIdentify?.id??null,
        identifyActionEnabled:activeBoardLayout.activeIdentify?!activeBoardLayout.activeIdentify.disabled:false,
        identifyDisabledReason:activeBoardLayout.activeIdentify?.disabledReason??null,
        canReplay:activeBoardModel.canReplay,
      }:null,
      scenePlayer:activeSceneSnap?{
        layoutMode:activeSceneLayout?.mode??(isNarrowViewport(overlayBoundsRect)?'narrow':'desktop'),
        mobilePortraitBlocked,
        metrics:activeSceneLayout?.metrics??null,
        revision:dialog.revision,
        actionId:dialog.actionId,
        isReplay:!!dialog.isReplay,
        beatIndex:activeSceneSnap.beatIndex,
        beatCount:activeSceneSnap.beatCount,
        pageIndex:activeSceneSnap.pageIndex,
        pageCount:activeSceneSnap.pageCount,
        isLastPage:activeSceneSnap.isLastPage,
        pageLines:[...activeSceneSnap.pageLines],
        visibleLines:[...activeSceneSnap.visibleLines],
        mode:activeSceneSnap.beat.mode,
        speakerId:activeSceneSnap.beat.speakerId,
        speakerLabel:activeSceneSnap.beat.speakerLabel,
        counterpartId:activeSceneSnap.counterpartId??null,
        counterpartLabel:activeSceneSnap.counterpartLabel??null,
        rightPortraitStatus:activeSceneSnap.rightPortraitStatus??'none',
        fullText:activeSceneSnap.fullText,
        visibleText:activeSceneSnap.visibleText,
        revealed:activeSceneSnap.fullyRevealed,
        transitionProgress:activeSceneSnap.transitionProgress,
        reducedMotion:!!activeSceneSnap.reducedMotion,
        presentationStyle:activeSceneSnap.presentationStyle,
        leftDimmed:activeSceneSnap.speakerDimming.left,
        rightDimmed:activeSceneSnap.speakerDimming.right,
        feedback:[...activeSceneSnap.feedback],
        anchor:activeSceneAnchor,
        leftFrameX:activeSceneLayout?.leftFrameX??0,
        rightRailX:activeSceneLayout?.rightRailX??HUD_RIGHT_RAIL_X,
        rightRailCssX:activeSceneLayout?toCssPt(activeSceneLayout.rightRailX,0).x:null,
        tail:activeSceneLayout?.tail??null,
        tailCss:activeSceneLayout?.tail?{
          dir:activeSceneLayout.tail.dir,
          ...(({x:baseX,y:baseY})=>({baseX,baseY}))(toCssPt(activeSceneLayout.tail.baseX,activeSceneLayout.tail.baseY)),
          ...(({x:tipX,y:tipY})=>({tipX,tipY}))(toCssPt(activeSceneLayout.tail.tipX,activeSceneLayout.tail.tipY)),
        }:null,
        thoughtDots:activeSceneLayout?.thoughtDots??[],
        bubbles:(activeSceneLayout?.bubbles??[]).map(b=>({
          messageId:b.messageId,
          beatIndex:b.beatIndex,
          role:b.role,
          mode:b.mode,
          speakerId:b.speakerId,
          speakerLabel:b.speakerLabel,
          fullText:b.fullText,
          visibleText:b.visibleText,
          compressed:!!b.compressed,
          alpha:b.alpha,
          startAlpha:b.startAlpha??b.alpha,
          endAlpha:b.endAlpha??b.alpha,
          transitionProgress:b.transitionProgress,
          pageIndex:b.pageIndex,
          pageCount:b.pageCount,
          rect:b.rect,
          cssRect:toCssRect(b.rect),
          targetRect:b.targetRect,
          fromRect:b.fromRect,
          trajectoryRect:b.trajectoryRect,
          tail:b.tail??null,
          tailBounds:b.tailBounds??null,
          tailBoundsCss:b.tailBounds?toCssRect(b.tailBounds):null,
          thoughtDots:b.thoughtDots??[],
          dotsBounds:b.dotsBounds??null,
          dotsBoundsCss:b.dotsBounds?toCssRect(b.dotsBounds):null,
        })),
        renderedCharacters:(activeSceneLayout?.renderedCharacters??[]).map(c=>({
          id:c.id,
          label:c.label,
          rect:c.rect,
          bodyRect:c.bodyRect,
          chipRect:c.chipRect,
          cssRect:c.rect?toCssRect(c.rect):null,
        })),
        allFramesClean:activeSceneLayout?.allFramesClean??true,
        bubbleRect:activeSceneLayout?.bubbleRect??null,
        bubbleCssRect:activeSceneLayout?.bubbleRect?toCssRect(activeSceneLayout.bubbleRect):null,
        groupBounds:activeSceneLayout?.groupBounds??null,
        feedbackRect:activeSceneLayout?.feedbackRect??null,
        feedbackCssRect:activeSceneLayout?.feedbackRect?toCssRect(activeSceneLayout.feedbackRect):null,
        leftPortraitCount:activeSceneLayout?.leftPortraitRect?1:0,
        leftPortraitRect:activeSceneLayout?.leftPortraitRect??null,
        leftPortraitCssRect:activeSceneLayout?.leftPortraitRect?toCssRect(activeSceneLayout.leftPortraitRect):null,
        rightPortraitRect:activeSceneLayout?.rightPortraitRect??null,
        rightPortraitCssRect:activeSceneLayout?.rightPortraitRect?toCssRect(activeSceneLayout.rightPortraitRect):null,
        controlsRect:activeSceneLayout?.controlsRect??null,
        controls:activeSceneLayout?.controls??null,
        zeroBubbleOverlap:activeSceneLayout?.zeroBubbleOverlap??true,
        respectsRightRail:activeSceneLayout?.respectsRightRail??true,
        compressedHistory:activeSceneLayout?.compressedHistory??false,
        evictedBySpace:activeSceneLayout?.evictedBySpace??0,
        clampedInsideCanvas:activeSceneLayout?.clampedInsideCanvas??true,
      }:null,
      playbackBackdrop:activePlaybackBackdrop?{
        phase:activePlaybackBackdrop.phase,
        areaName:activePlaybackBackdrop.area?.name??null,
        areaDescription:activePlaybackBackdrop.area?.description??null,
        notice:activePlaybackBackdrop.notice??null,
        hasSettlement:!!activePlaybackBackdrop.settlement,
        hasReport:!!activePlaybackBackdrop.currentReport,
        worldHotspots:lastWorldHotspots.map(h=>({
          id:h.id,
          label:h.label,
          x:h.x,y:h.y,w:h.w,h:h.h,
          chip:h.chip?{x:h.chip.x,y:h.chip.y,w:h.chip.w,h:h.chip.h,label:h.chip.label}:null,
          cssBodyRect:logicalRectToCss(h),
          cssChipRect:h.chip?logicalRectToCss(h.chip):null,
          cssVisualRect:logicalRectToCss(visualUnionRect(h)),
        })),
        renderedObjects:lastRenderedSceneObjects.map(h=>({
          id:h.id,
          label:h.label,
          mode:h.mode,
          rendered:!!h.rendered,
          isCharacter:!!h.isCharacter,
          actionCount:Array.isArray(h.actions)?h.actions.length:0,
          x:h.x,y:h.y,w:h.w,h:h.h,
          chip:h.chip?{x:h.chip.x,y:h.chip.y,w:h.chip.w,h:h.chip.h,label:h.chip.label}:null,
          cssBodyRect:logicalRectToCss(h),
          cssChipRect:h.chip?logicalRectToCss(h.chip):null,
          cssVisualRect:logicalRectToCss(visualUnionRect(h)),
        })),
      }:null,
      dialogKind:dialog?.kind??null,
      dialogTitle:dialog?.title??null,
      dialogText:dialog?.text??null,
      dialogError:dialog?.error??null,
      homeMode,
      v03LockMode:v03Slot?.lockMode??null,
      v03ReadOnly:v03Status==='read-only',
      v03Busy,
      radialTarget:radial?.targetId??null,
      radialReason:radialReasonText,
      hover,
      keyboard,
      ...v03Debug,
      hits:hits.map(({x,y,w,h,id,label,kind,hidden,disabled,disabledReason,actionId,nodeId,chip,hitRects})=>({
        x,y,w,h,id,label,
        cssRect:toCssRect({x,y,w,h}),
        ...(kind?{kind}:{}),
        ...(hidden?{hidden:true}:{}),
        ...(disabled?{disabled:true}:{}),
        ...(disabledReason?{disabledReason}:{}),
        ...(actionId?{actionId}:{}),
        ...(nodeId?{nodeId}:{}),
        ...(chip?{chip}:{}),
        ...(hitRects?{hitRects}:{}),
      })),
    };
  };
  globalThis.__v04PortraitAssets=Object.freeze({
    register:(speakerId,config)=>{ const res=registerFullBodyPortrait(speakerId,config); queue(); return res; },
    unregister:speakerId=>{ const res=unregisterFullBodyPortrait(speakerId); queue(); return res; },
    reset:()=>{ resetFullBodyPortraits(); queue(); },
    get:speakerId=>getFullBodyPortraitAsset(speakerId),
  });
}
function handleViewportChange() {
  invalidateNarrowBoardPointer(narrowPointerState);
  hover=null;
  canvas.style.cursor='default';
  if(!isNarrowViewport(activeViewportBounds())) {
    lastNarrowBoardLayout=null;
  }
  syncCanvasTouchAction();
  queue();
}
window.addEventListener('resize',handleViewportChange);
window.addEventListener('orientationchange',handleViewportChange);
window.addEventListener('blur',()=>{
  invalidateNarrowBoardPointer(narrowPointerState);
  narrowPointerState.activePointers.clear();
  narrowPointerState.suppressedUntilAllUp=false;
  hover=null;
  canvas.style.cursor='default';
});
canvas.addEventListener('pointerdown',e=>{
  if(!inputAllowed()||isMobilePortraitGuardActive())return;
  if(!(e.button===0||e.pointerType==='touch')) return;
  if(isNarrowClueBoardActive()) {
    const pt=toActivePoint(e);
    if(!pt) return;
    let zone=null;
    if(pointInBox(pt,lastNarrowBoardLayout.cardViewport)&&(lastNarrowBoardLayout.cardMaxScroll??0)>0) zone='cards';
    else if(pointInBox(pt,lastNarrowBoardLayout.detailViewport)&&(lastNarrowBoardLayout.detailMaxScroll??0)>0) zone='detail';
    const h=pick(pt);
    const hitId=!h||h.hidden?null:h.id;
    const res=handleNarrowBoardPointerDown(narrowPointerState,{
      pointerId:e.pointerId,
      pt,
      hitId,
      zone,
      isPrimary:e.isPrimary!==false,
    });
    if(res.multiTouch) hover=null;
  }
});
canvas.addEventListener('pointermove',e=>{
  if(!inputAllowed()||isMobilePortraitGuardActive()){ hover=null; canvas.style.cursor='default'; return; }
  if(e.pointerType==='mouse'&&(e.buttons&1)===0&&narrowPointerState.gesture?.pointerId===e.pointerId) {
    handleNarrowBoardPointerCancel(narrowPointerState,{pointerId:e.pointerId});
  }
  const pt=toActivePoint(e);
  if(isNarrowClueBoardActive()&&pt) {
    const res=handleNarrowBoardPointerMove(narrowPointerState,{pointerId:e.pointerId,pt});
    if(res.handled) {
      if(res.scrolled&&res.scrollZone) scrollNarrowBoard(res.scrollZone,res.scrollDeltaY);
      hover=null;
      canvas.style.cursor='default';
      return;
    }
  }
  const h=pick(pt);
  hover=h?.hidden?null:h?.id??null;
  canvas.style.cursor=!hover?'default':h?.disabled?'not-allowed':'pointer';
});
canvas.addEventListener('pointerleave',e=>{
  hover=null;
  canvas.style.cursor='default';
  handleNarrowBoardPointerCancel(narrowPointerState,{pointerId:e.pointerId});
});
canvas.addEventListener('pointercancel',e=>{
  hover=null;
  canvas.style.cursor='default';
  handleNarrowBoardPointerCancel(narrowPointerState,{pointerId:e.pointerId});
});
canvas.addEventListener('pointerup',e=>{
  if(!(e.button===0||e.pointerType==='touch')) return;
  if(!inputAllowed()||isMobilePortraitGuardActive()) {
    handleNarrowBoardPointerCancel(narrowPointerState,{pointerId:e.pointerId});
    return;
  }
  const inNarrow=isNarrowClueBoardActive();
  const pt=toActivePoint(e);
  const endHit=pick(pt);
  const endHitId=!endHit||endHit.hidden?null:endHit.id;
  const res=handleNarrowBoardPointerUp(narrowPointerState,{
    pointerId:e.pointerId,
    pt,
    endHitId,
    inNarrowBoard:inNarrow,
  });
  if(!res.allowClick) return;
  canvas.focus({preventScroll:true});
  fire(endHit);
});
canvas.addEventListener('wheel',e=>{
  if(!inputAllowed()||isMobilePortraitGuardActive()) return;
  if(dialog?.kind==='recent-clue-full') {
    const bounds=useViewportOverlayFor(dialog)?activeViewportBounds():SCENE;
    const lay=v04RecentClueModalLayout(bounds,dialog.text??'',{
      scrollY:dialog.scrollY??0,
      measure:typeof r?.measure==='function'?r.measure:null,
    });
    if(lay.maxScroll>0) {
      e.preventDefault();
      const nextY=Math.max(0,Math.min(lay.maxScroll,(dialog.scrollY??0)+e.deltaY));
      if(nextY!==(dialog.scrollY??0)) { dialog={...dialog,scrollY:nextY}; queue(); }
    }
    return;
  }
  if(hitCoordSpace!=='viewport'||dialog?.kind!=='journal'||!lastNarrowBoardLayout) return;
  const pt=r.toViewport(e);
  if(!pt) return;
  let zone=null;
  if(pointInBox(pt,lastNarrowBoardLayout.cardViewport)) zone='cards';
  else if(pointInBox(pt,lastNarrowBoardLayout.detailViewport)) zone='detail';
  if(zone) {
    e.preventDefault();
    scrollNarrowBoard(zone,e.deltaY);
  }
},{passive:false});
window.addEventListener('keydown',e=>{
  if(!inputAllowed())return;
  if(isMobilePortraitGuardActive()) { e.preventDefault(); return; }
  const k=e.key.toLowerCase();
  const blockBgShortcuts=dialog?.kind==='v04-scene'||dialog?.kind==='recent-clue-full';
  if(!blockBgShortcuts&&k==='h'&&!e.repeat&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
    hudHidden=!hudHidden; hits=[]; clearFocus(); canvas.style.cursor='default'; queue();
  } else if(!blockBgShortcuts&&k==='m'&&!e.repeat&&!e.ctrlKey&&!e.metaKey&&!e.altKey)openMenu();
  else if(!blockBgShortcuts&&k==='g'&&last?.isV03&&last.phase==='explore'&&!e.repeat&&!e.ctrlKey&&!e.metaKey&&!e.altKey) {
    if(dialog?.kind==='expanded-map') change(null);
    else if(!dialog) change({kind:'expanded-map'});
  }
  else if(dialog?.kind==='recent-clue-full'&&(e.key==='ArrowDown'||e.key==='ArrowUp'||e.key==='PageDown'||e.key==='PageUp')) {
    e.preventDefault();
    const bounds=useViewportOverlayFor(dialog)?activeViewportBounds():SCENE;
    const lay=v04RecentClueModalLayout(bounds,dialog.text??'',{
      scrollY:dialog.scrollY??0,
      measure:typeof r?.measure==='function'?r.measure:null,
    });
    const step=e.key.startsWith('Page')?160:64;
    const delta=e.key.endsWith('Down')?step:-step;
    const nextY=Math.max(0,Math.min(lay.maxScroll,(dialog.scrollY??0)+delta));
    if(nextY!==(dialog.scrollY??0)) { dialog={...dialog,scrollY:nextY}; queue(); }
  }
  else if(dialog?.kind==='journal'&&lastNarrowBoardLayout&&(e.key==='ArrowDown'||e.key==='ArrowUp'||e.key==='PageDown'||e.key==='PageUp')) {
    e.preventDefault();
    const step=e.key.startsWith('Page')?180:72;
    const dir=e.key.endsWith('Down')?step:-step;
    if(!scrollNarrowBoard('detail',dir)) scrollNarrowBoard('cards',dir);
  }
  else if(e.key==='Tab'){e.preventDefault();keyStep(e.shiftKey?-1:1);}
  else if(e.key==='Enter'||e.key===' '){
    if(e.repeat){e.preventDefault();return;}
    const h=hits.find(k=>k.id===keyboard);
    if(h){e.preventDefault();fire(h);}
    else if(dialog?.kind==='v04-scene'){e.preventDefault();handleSceneAdvance(dialog);}
  }
  else if(e.key==='Escape')dismiss();
});
canvas.addEventListener('webglcontextlost',()=>{invalidateNarrowBoardPointer(narrowPointerState);lastNarrowBoardLayout=null;syncCanvasTouchAction();inputReady=false;hits=[];radialReasonText=null;clearFocus();canvas.style.cursor='default';});

if(isV03Route) {
  (isV04DesireRoute?loadV04DesireEngine():loadV03Engine('./v03-engine.mjs')).then(res=>{
    if(!res.ok) {
      v03Status='unavailable';
      v03Error=res.error;
      change({kind:'v03-unavailable',error:v03Error});
      return;
    }
    v03Engine=res.engine;
    v03Slot=createV03SlotCoordinator({
      saveKey:SAVE_KEY,
      homeKey:HOME_KEY,
      profile:contractProfile(),
      engine:v03Engine,
      createRun:(_eng,seed)=>createContractRun(seed),
    });
    runV03SlotOp(async ()=>{
      const boot=await v03Slot.boot();
      if(boot.status==='storage-unavailable') {
        saveAvailable=false;
        v03Status='unavailable';
        v03Error=boot.error;
        change({kind:'v03-unavailable',error:v03Error});
        return;
      }
      if(boot.status==='lock-unavailable') {
        saveAvailable=false;
        v03Status='read-only';
        v03Error=boot.error;
        homeMode=boot.homeMode??null;
        v03HasVerifiedSave=false;
        change({kind:'v03-unavailable',readOnly:true,error:v03Error});
        return;
      }
      if(boot.status==='read-only') {
        state=boot.state;
        homeMode=boot.homeMode??null;
        v03HasVerifiedSave=!!boot.hasVerifiedSave;
        saveAvailable=false;
        v03Status='read-only';
        v03Error=boot.error;
        last=adaptContractView(boot.rawView,{noticeOverride:boot.error});
        change(
          homeMode
            ? {kind:'home',error:boot.error}
            : {kind:'result',title:'只读模式（无法写入存档）',text:boot.error,returnDialog:phaseDialog()}
        );
        return;
      }
      if(boot.status==='corrupt') {
        homeMode=boot.homeMode??null;
        v03HasVerifiedSave=false;
        v03Status='corrupt-save';
        change({kind:'v03-corrupt-save',error:boot.error});
        return;
      }
      if(boot.status==='engine-error') {
        v03Status='unavailable';
        v03Error=boot.error;
        change({kind:'v03-unavailable',error:v03Error});
        return;
      }
      state=boot.state;
      homeMode=boot.homeMode??null;
      v03HasVerifiedSave=!!boot.hasVerifiedSave;
      saveAvailable=true;
      v03Status='ready';
      last=adaptContractView(boot.rawView);
      change(homeMode?{kind:'home'}:phaseDialog());
    });
  });
}

if(r){canvas.focus({preventScroll:true});queue();}
