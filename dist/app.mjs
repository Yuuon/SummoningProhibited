import {archiveOptions,createFieldHistory,fieldCategory,fieldChoiceKey,fieldOptions} from './field-actions.mjs';
import {actionListLayout,drawActionList,drawActionRing} from './field-action-ui.mjs';
import {prototypeSourceKey} from './v1-field-data.mjs';
import {entries,entrySaveKey,entryURL,resolveEntry,roomEntry,poolTrialEntryFor,loadRegisteredEntry} from './runtime-entries.mjs';
import {ACTIVE_SAVE_KEY,activeEntry,createActiveSaveStore} from './runtime-slot-entry.mjs';
import {isEndingRouteChoice} from './v04-false-ending.mjs';
import { createRenderer } from './webgl.mjs';
import { SCENE, SAFE_SCENE, LAYOUT, drawHud, drawDialoguePortrait, drawMainMenu, computeRecentClueLayout, resolveSuitcaseSelectedCaption } from './hud-gl.mjs';
import { drawScene, pointInHotspot, renderedSceneObjects } from './scene-gl.mjs';
import { overlayBounds, mainMenuButton, confirmLayout } from './ui-logic.mjs';
import {
  getUseActionsForItem,
  getDiscardActionForItem,
  suitcaseToolChoices,
  getRearrangeActions,
  getTransitionOption,
  buildPickupCommandArgs,
  findAlternatePickupRotation,
  resolvePreviewGridItems,
  buildPairMatchCommandArgs,
  computeRearrangeCandidates,
  buildV03Command,
  reasonText,
  remainingUses,
} from './v03-adapter.mjs';
import { validPlacements } from './v03-packing.mjs';
import {
  minimapLayout,
  pickupConfirmLayout,
  expandedMapLayout,
  settlementLayout,
  transitionPreviewLayout,
} from './v03-layout.mjs';
import {
  drawV03ExpandedMapModal,
  drawV03SettlementModal,
  drawV03TransitionPreviewModal,
  drawV03ReportsLedgerModal,
  drawV03PickupConfirmModal,
  drawV03PairMatchModal,
  drawV03RearrangeModal,
  describeV03NodeStatus,
} from './v03-ui.mjs';
import {
  adaptRuntimeView,
  extractFlashbacksFromCommitResult,
  flashbackToSceneV1,
  synthesizeV04Notice,
} from './v04-route.mjs';
import {
  drawV04SettlementModal,
  drawV04Journal,
  v04SettlementLayout,
  v04CampaignHubLayout,
  drawV04CampaignHubModal,
  drawV04FalseEndingModal,
  drawV04TokenStrip,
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
  findSpeakerAnchor,
  usesSceneAnchor,
  projectSpeakerAnchorToViewport,
  sceneOverlayLayout,
  drawV04SceneOverlay,
  isMobilePortraitRotateBlocked,
  drawMobilePortraitRotateOverlay,
  v04RecentClueModalLayout,
  drawV04RecentClueModal,
  composeBoardCardFullText,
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

const resumeHash=/^#resume-(\d+)(-prototype)?$/.exec(location.hash);
const resumeRevision=resumeHash ? Number(resumeHash[1]) : null;
if(resumeHash) history.replaceState(null,'',resumeHash[2]?'#prototype':location.pathname+location.search);
const selectedRoute=()=>resolveEntry(new URL(location.href),roomEntry);
const route=selectedRoute();
let entry;
try { entry=await loadRegisteredEntry(route.entry); }
catch (err) { route.error='无法载入所选案包。'+err.message; }
window.addEventListener('hashchange',()=>{
  if(location.hash.startsWith('#resume-') || selectedRoute().entry!==route.entry) location.reload();
});
const activeSaves=createActiveSaveStore();
const activeSlot=entry ? activeSaves.forEntry(entry) : null;
let saveOverview=null;
let slotEntry=null;
const isV04CampaignRoute=Boolean(entry?.campaign);
const SAVE_KEY=entry?.session.saveKey ?? null;
const SETTINGS_KEY=prototypeSourceKey+':settings';
function adaptContractView(raw,opts={}) {
  const options={saveNamespace:SAVE_KEY,...opts};
  if (!raw.run) return adaptRuntimeView(raw,options);
  const field=raw.region ? adaptRuntimeView({...raw,title:raw.publicTitle??raw.title},options) : {phase:'room',actions:[],rawV03:raw};
  return {...field,run:raw.run,revision:raw.revision};
}

let homeMode=null, settings={reducedMotion:false,typewriter:true,lowDifficultyHints:false}, saveAvailable=true;
const v03Engine=entry?.session.engine, v03Slot=activeSlot?.slot;
let v03Status=entry?'loading':'menu', v03Error=null, v03HasVerifiedSave=false, v03Busy=false;
const sessionScenes=new Map();
let reviewedFieldState=null, fieldHistory=createFieldHistory();
let fieldOptionsView=null, fieldOptionsItem=null, optionsByTarget=null;
let lastFieldListLayout=null, recentlyClosedDialogue=null;
const sessionExchangeRevisions=new Map();
let lastTokenStrip=null;
let state=null, last=null, lastWorldHotspots=[], lastRenderedSceneObjects=[], lastRecentClueLayout=null, lastConfrontationCardLayout=null;
let hitCoordSpace='logical', lastNarrowBoardLayout=null;
const narrowPointerState=createNarrowBoardPointerState();
let item=null, hits=[], hover=null, keyboard=null,
  dialog=null, radial=null,
  mapFeedbackNodeId=null, mapFeedbackText=null,
  lastPaint=0, scheduled=false, hudHidden=false, inputReady=false;

try {
  const savedSettings=JSON.parse(localStorage.getItem(SETTINGS_KEY));
  if(savedSettings?.reducedMotion===true) settings.reducedMotion=true;
  if(savedSettings?.typewriter===false) settings.typewriter=false;
  // Without a difficulty selector, hints require an explicit low-difficulty setting.
  if(savedSettings?.lowDifficultyHints===true) settings.lowDifficultyHints=true;
} catch { saveAvailable=false; }

dialog=entry ? {kind:'v03-loading'} : {kind:'home',error:route.error};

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
    isV04Scene: dialog?.kind === 'v04-scene' || dialog?.kind === 'field-choices' || !!radial,
  });
}
function useViewportOverlayFor(current) {
  if(!current) return false;
  if(saveDialogKinds.has(current.kind)) return true;
  if(current.kind==='home'&&entry) return true;
  const vp=activeViewportBounds();
  if(!isNarrowViewport(vp)) return false;
  if(current.kind==='v04-scene'||current.kind==='v04-false-ending') return true;
  if(['recent-clue-full','field-choices','field-records'].includes(current.kind)) return true;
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
  const want=needsNarrowBoardTouchTakeover()||isFieldList(dialog)?'none':'';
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
  if(next?.kind!=='journal') lastNarrowBoardLayout=null;
  lastFieldListLayout=null;
  syncCanvasTouchAction();
  if(next) radial=null;
  inputReady=false; lastPaint=0;
  hits=[]; clearFocus(); keyboard=next?.focusId??null; canvas.style.cursor='default'; queue();
}
function captureSourceMeta() {
  const meta=v03Slot?.getSnapshotMeta?.();
  return {
    sourceRevision:last?.revision??null,
    sourceRawSave:meta?meta.expectedRawSave:undefined,
    sourceHomeMode:meta?meta.expectedHomeMode:undefined,
    sourceCaseIndex:last?.caseIndex??null,
    sourceCampaignStatus:last?.campaignStatus??null,
  };
}
function pickSourceMeta(source) {
  if(!source||source.sourceRawSave===undefined||source.sourceHomeMode===undefined) return null;
  return {
    sourceRevision:source.sourceRevision??null,
    sourceRawSave:source.sourceRawSave,
    sourceHomeMode:source.sourceHomeMode,
    sourceCaseIndex:source.sourceCaseIndex??null,
    sourceCampaignStatus:source.sourceCampaignStatus??null,
  };
}
function formatRejectReason(reason, fallback='该行动未能执行。') {
  if(!reason) return fallback;
  if(typeof reason==='string') return reason.trim()||fallback;
  if(!settings.lowDifficultyHints && reason.requirement) return reason.requirement;
  if(typeof reason.text==='string'&&reason.text.trim()) return reason.text.trim();
  if(typeof reason.message==='string'&&reason.message.trim()) return reason.message.trim();
  return reasonText(reason)||fallback;
}
function retrySlotBoot() {
  runV03SlotOp(()=>readSlotEntry());
}
function toMenu() {
  location.assign(entryURL(location,null));
}
function phaseDialog() {
  if(!last) return null;
  const snap=captureSourceMeta();
  if(last.run && last.run.phase!=='field') return {kind:'run-panel',...snap};
  if(last.isV04Campaign) {
    if(last.campaignStatus==='falseEnding') {
      return last.falseEnding?.presentation==='credits'
        ? {kind:'v04-false-ending',creditsStartedMs:performance.now(),...snap}
        : {kind:'v04-false-ending',...snap};
    }
    if(last.campaignStatus==='resupply') return {kind:'resupply',...snap};
    if(last.campaignStatus==='failed') return {kind:'failed',...snap};
    if(last.campaignStatus==='finished'||last.campaignStatus==='awaitingTransition') return {kind:'complete',...snap};
    return null;
  }
  if(last.isV03 && last.phase==='combat') return {kind:'combat',...snap};
  if(last.isV03) return last.phase==='explore'&&!last.settlement?null:{kind:last.phase==='failed'?'failed':'complete',...snap};
  return last.phase==='explore'?null:{kind:last.phase,...snap};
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
function resolveReviewableScene(targetRev=last?.revision, {expectedCaseIndex=null,expectedRunNumber=null}={}) {
  if(!state||!last||last.phase==='failed'||!Number.isSafeInteger(targetRev)) return null;
  const review=v03Engine?.review??v03Engine?.v04Review;
  if(typeof review==='function') {
    try {
      const reviewed=normalizeSceneV1(review(state,targetRev),{expectedRevision:targetRev});
      if(!reviewed) return null;
      if(isV04CampaignRoute) {
        if(expectedCaseIndex!=null&&reviewed.caseIndex!=null&&reviewed.caseIndex!==expectedCaseIndex) return null;
        if(expectedRunNumber!=null&&reviewed.runNumber!=null&&reviewed.runNumber!==expectedRunNumber) return null;
      }
      return reviewed;
    } catch { return null; }
  }
  return sessionScenes.get(targetRev)??null;
}
function exchangeSessionKey(viewModel) {
  return `${viewModel?.runNumber??1}:${viewModel?.caseIndex??0}:${viewModel?.caseId??''}`;
}
function resolveExchangeRevision(viewModel=last) {
  if(!viewModel?.confrontation?.hasExchange) return null;
  const cached=sessionExchangeRevisions.get(exchangeSessionKey(viewModel));
  if(Number.isSafeInteger(cached)&&resolveReviewableScene(cached,{expectedCaseIndex:viewModel.caseIndex,expectedRunNumber:viewModel.runNumber})) {
    return cached;
  }
  const rawRev=viewModel.confrontation.exchangeRevision;
  if(Number.isSafeInteger(rawRev)&&resolveReviewableScene(rawRev,{expectedCaseIndex:viewModel.caseIndex,expectedRunNumber:viewModel.runNumber})) {
    return rawRev;
  }
  return null;
}
function openFlashbackReplay(flashbackId, returnDialog=null) {
  if(!isV04CampaignRoute||!flashbackId) return false;
  const fb=(last?.truth?.flashbacks??[]).find(row=>row&&row.id===flashbackId)??null;
  if(!fb) return false;
  const frag=fb.fragmentId?(last?.truth?.fragments??[]).find(f=>f.id===fb.fragmentId):null;
  const scene=flashbackToSceneV1(fb,{feedback:frag?[`已记录真相碎片：${frag.label}`]:[]});
  if(!scene) return false;
  const back=returnDialog??phaseDialog();
  change(createScenePlayer(scene,{
    nowMs:performance.now(),
    typewriter:settings.typewriter,
    isReplay:true,
    returnDialog:back,
    afterSceneDialog:back,
  }));
  return true;
}
function applyV03ConflictOutcome(res) {
  if(res.status==='conflict-active') {
    showSaveConflict();
    return;
  }
  sessionScenes.clear();
  sessionExchangeRevisions.clear();
  if(res.status==='conflict-recovered') {
    state=res.state;
    homeMode=res.homeMode??null;
    v03HasVerifiedSave=true;
    v03Status='ready';
    v03Error=null;
    saveAvailable=true;
    last=adaptContractView(res.rawView,{noticeOverride:res.message});
    item=null; hudHidden=false; radial=null;
    mapFeedbackNodeId=null; mapFeedbackText=null;
    change({
      kind:'result',
      title:'存档进度已更新',
      text:res.message,
      returnDialog:homeMode?{kind:'home'}:phaseDialog(),
      dismissToReturnDialog:true,
    });
    return;
  }
  if(res.status==='conflict-corrupt') {
    homeMode=res.homeMode??null;
    v03HasVerifiedSave=false;
    v03Status='corrupt-save';
    v03Error=res.error;
    item=null; hudHidden=false; radial=null;
    mapFeedbackNodeId=null; mapFeedbackText=null;
    change({kind:'v03-corrupt-save',saveStatus:res.saveStatus??'invalid',error:res.error});
    return;
  }
  if(res.status==='conflict-empty') {
    homeMode=res.homeMode??null;
    v03HasVerifiedSave=false;
    item=null; hudHidden=false; radial=null;
    mapFeedbackNodeId=null; mapFeedbackText=null;
    change({
      kind:'result',
      title:'存档状态已变更',
      text:res.message,
      returnDialog:{kind:'home'},
    });
  }
}
function reset(seed, returnDialog=null, approval) {
  if(!v03Engine) return;
  if(!v03Slot) return;
  const {replay,...home}=returnDialog??{};
  const replayError=error=>change({...home,focusId:replay.trigger,error});
  runV03SlotOp(async ()=>{
    const res=await v03Slot.resetRun({
      seed,
      prevRevision:last?.revision??null,
      requireVerified:!!replay,
      approval,
    });
    if(res.status==='ok') {
      saveOverview=activeSlot.current();
      sessionScenes.clear();
      sessionExchangeRevisions.clear();
      state=res.state;
      homeMode=null;
      v03HasVerifiedSave=true;
      v03Status='ready';
      v03Error=null;
      saveAvailable=true;
      last=adaptContractView(res.rawView);
      item=null; hudHidden=false; radial=null;
      mapFeedbackNodeId=null; mapFeedbackText=null;
      change(phaseDialog());
      return;
    }
    if(handleStartOutcome(res,returnDialog,token=>reset(seed,returnDialog,token),approval)) return;
    if(replay) {
      if(res.status.startsWith('conflict-')) applyV03ConflictOutcome(res);
      else replayError(res.error);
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
  },replay ? err=>replayError(err.message) : null);
}
function pauseToHome(back, {fromMenu=true}={}) {
  if(!v03Slot) return;
  if(!ownsActive()) { toMenu(); return; }
  runV03SlotOp(async ()=>{
    const res=await v03Slot.pauseToHome({prevRevision:last?.revision??null});
    if(res.status==='ok') {
      homeMode='saved';
      saveAvailable=true;
      item=null; hudHidden=false; radial=null;
      mapFeedbackNodeId=null; mapFeedbackText=null;
      toMenu();
      return;
    }
    if(res.status.startsWith('conflict-')) { applyV03ConflictOutcome(res); return; }
    saveAvailable=false;
    if(res.status==='lock-unavailable') v03Status='read-only';
    if(fromMenu) change({kind:'menu',back,error:res.error||'没能写入存档，尚未离开现场。'});
    else change({kind:'result',title:res.status==='lock-unavailable'?'只读模式：未能保存进度':'未能保存进度',text:res.error||'没能写入存档，尚未离开现场。',returnDialog:back??phaseDialog()});
  });
}
function finishToHomeIdle(back) {
  if(!v03Slot) return;
  if(!ownsActive()) { toMenu(); return; }
  runV03SlotOp(async ()=>{
    const res=await v03Slot.finishToHomeIdle({prevRevision:last?.revision??null});
    if(res.status==='ok') {
      homeMode='idle';
      saveAvailable=true;
      item=null; hudHidden=false; radial=null;
      mapFeedbackNodeId=null; mapFeedbackText=null;
      toMenu();
      return;
    }
    if(res.status.startsWith('conflict-')) { applyV03ConflictOutcome(res); return; }
    saveAvailable=false;
    if(res.status==='lock-unavailable') v03Status='read-only';
    change({kind:'result',title:res.status==='lock-unavailable'?'只读模式：未能返回主菜单':'未能返回主菜单',text:res.error||'没能更新本地存档。',returnDialog:back??phaseDialog()});
  });
}
async function continueRun() {
  const res=await v03Slot.continueFromHome({prevRevision:last?.revision??null});
  if(res.status==='ok') {
    saveOverview=activeSlot.current();
    state=res.state;
    homeMode=null;
    v03HasVerifiedSave=true;
    v03Status='ready';
    v03Error=null;
    saveAvailable=true;
    last=adaptContractView(res.rawView);
    change(phaseDialog());
    return;
  }
  if(res.status.startsWith('conflict-')) { applyV03ConflictOutcome(res); return; }
  saveAvailable=false;
  if(res.status==='lock-unavailable') v03Status='read-only';
  showSaveFailure('未能继续当前对局',res.error,{kind:'home'});
}
function abandonRun(back, {replay=false}={}) {
  if(!v03Engine) return;
  if(!v03Slot) return;
  runV03SlotOp(async ()=>{
    if(replay && (!entry.poolPreview || !ownsActive() || back.replay.expectedRaw!==activeSlot.current()?.raw)) {
      showSaveConflict(back);
      return;
    }
    const res=await v03Slot.abandonRun({prevRevision:last?.revision??null});
    if(res.status==='ok') {
      if(replay) { await readSlotEntry(null,true); return; }
      sessionScenes.clear();
      sessionExchangeRevisions.clear();
      state=res.state;
      homeMode='idle';
      v03HasVerifiedSave=true;
      v03Status='ready';
      v03Error=null;
      saveAvailable=true;
      last=adaptContractView(res.rawView);
      item=null; hudHidden=false; radial=null;
      mapFeedbackNodeId=null; mapFeedbackText=null;
      toMenu();
      return;
    }
    if(res.status.startsWith('conflict-')) { applyV03ConflictOutcome(res); return; }
    saveAvailable=false;
    if(res.status==='lock-unavailable') v03Status='read-only';
    if(replay) { showSaveFailure('未能重玩',res.error,back); return; }
    change({kind:'menu',back,error:res.error||'没能保存更改。'});
  });
}
function toggleSetting(screen,key) {
  settings={...settings,[key]:!settings[key]};
  try {
    localStorage.setItem(SETTINGS_KEY,JSON.stringify(settings));
    change({...screen,error:null});
  } catch { change({...screen,error:'设置仅在当前页面生效。'}); }
}
function closeMenu(screen) {
  const backRadial=screen?.backRadial??null;
  change(screen?.back??null);
  if(!dialog&&backRadial&&last?.phase==='explore'){radial={targetId:backRadial,inspectedId:null,...captureSourceMeta()};queue();}
}
function openMenu() {
  if(dialog?.kind==='home'||dialog?.kind==='v03-loading'||dialog?.kind==='v03-unavailable'||dialog?.kind==='v03-corrupt-save')return;
  if(dialog?.kind==='menu') { closeMenu(dialog); return; }
  if(dialog?.kind==='settings'||dialog?.kind==='abandon') { change(dialog.returnTo); return; }
  const backRadial=!dialog&&radial?radial.targetId:null;
  change({kind:'menu',back:dialog??phaseDialog(),backRadial});
}
function closeRadial() {
  change(null);
  radial=null;
}
function openRadial(target, focusId=null) {
  if (!target?.actions?.length) { closeRadial(); return; }
  change(null);
  radial={targetId:target.id,...captureSourceMeta()};
  keyboard=focusId;
}
function fieldUses(target,action=null) {
  const itemId=action ? action.itemId : item;
  if(!itemId||!target) return [];
  return getUseActionsForItem(last,itemId).filter(use => !use.disabled &&
    (!action || use.action.id===action.id) &&
    (!use.targetId || use.targetId===target.id) &&
    target.actions.some(a=>a.id===use.action.id && a.status==='execute'));
}
function clickFieldTarget(target) {
  const uses=fieldUses(target);
  if(uses.length===1) {
    selectFieldAction(target,uses[0].action);
  } else openRadial(target);
}
function actionUsable(a) {
  const live=a&&currentAction(a.id);
  return !!live && (live.group!=='item' || last.v03Box?.items.some(it=>it.id===live.itemId || it.instanceId===live.itemId));
}
function isIdentitySubmission(action) {
  return action?.v03Type==='identify' || (action?.v03Type==='interact' && action.entry==='case-file');
}
function submitIdentity(action, target, args, sourceDialog) {
  const live=action&&currentAction(action.id);
  if(inputAllowed() && isIdentitySubmission(live) && actionUsable(live)) {
    commitV03(live,target,args,sourceDialog);
  }
}
function canPickupDirectly(action) {
  const raw=last.rawV03?.actions?.find(a=>a.id===action.id);
  const held=last.rawV03?.box?.items;
  const incoming=raw?.pickupPreview?.item??raw?.item;
  const placements=raw?.pickupPreview?.placements;
  if(!action.pickupPreview?.fits || !Array.isArray(held) ||
    !held.every(item=>item?.rotation===0 || item?.rotation===90) ||
    !incoming || !validPlacements([...held,incoming],placements)) return false;
  const tiles=resolvePreviewGridItems(last.v03Box,action,placements);
  return !tiles.some(tile=>!tile.isNew && (tile.moved || tile.rotated)) &&
    !findAlternatePickupRotation(last.v03Box,action,placements);
}
function selectFieldAction(target, action, returnRadial=null, returnDialog=null, sourceMeta=null) {
  if(!inputAllowed()||!actionUsable(action)) return;
  const live=currentAction(action.id);
  if (target.id && !live.fieldChoice?.repeatable &&
      readFieldHistory().records.some(record=>record.position===last.position &&
        record.key===fieldChoiceKey(live))) return;
  const snapMeta=pickSourceMeta(sourceMeta)??captureSourceMeta();
  if(live.entry==='case-file' && isIdentitySubmission(live)) {
    showJournal({selectedIdentifyId:live.id,sourceMeta:snapMeta});
    return;
  }
  if(fieldConfirmationMode(live)) {
    openConfirm(target,live,{returnRadial,returnDialog,sourceMeta:snapMeta});
    return;
  }
  const source=returnDialog??snapMeta;
  // These are the field command types with an interaction defined by the framework.
  switch(live.v03Type) {
    case 'interact':
    case 'identify':
    case 'travel':
    case 'wait':
      commitV03(live,target,null,source);
      return;
    case 'use': {
      const [use]=fieldUses(target,live);
      if(use) commitV03(live,target,use.extraArgs,source);
      return;
    }
    case 'pairMatch':
      change({
        kind:'pair-match-picker',
        actionId:live.id,
        itemId:live.itemId,
        firstTargetId:null,
        secondTargetId:null,
        returnRadial,
        returnDialog,
        ...snapMeta,
      });
      return;
    case 'pickup':
      if(canPickupDirectly(live)) commitV03(live,target,buildPickupCommandArgs(live),source);
      else openConfirm(target,live,{returnRadial,returnDialog,sourceMeta:snapMeta});
      return;
    case 'discard':
      openConfirm(target,live,{returnRadial,returnDialog,sourceMeta:snapMeta});
  }
}
const transitionMode=action=>action.v03Args?.mode??action.target??null;
function fieldConfirmationMode(action) {
  if(!entry?.room || !action) return null;
  // These flags belong to the live field command, not the legacy confirmation bit.
  const raw=last.rawV03.actions.find(a=>a.id===action.id);
  return raw?.fieldReturn?'field-return':raw?.fieldConfirmation?'field-action':null;
}
function confirmationMode(action) {
  const mode=fieldConfirmationMode(action);
  if(mode) return mode;
  if(action?.v03Type==='discard') return 'discard';
  if(action?.v03Type==='pickup' && action.pickupPreview) return 'pickup';
  if(last?.isV04Campaign && action?.entry==='campaign') {
    if(action.v03Type==='transition' && transitionMode(action)==='restart') return 'restart';
    if(action.v03Type==='interact' && last.campaignStatus==='finished' && !last.falseEnding) return 'ending-entry';
    if(action.v03Type==='interact' && last.campaignStatus==='falseEnding' &&
      isEndingRouteChoice(last.falseEnding?.stage,action.id)) return 'ending-route';
  }
  return null;
}
function openConfirm(target, action, {returnRadial=null,returnDialog=null,sourceMeta=null}={}) {
  if(!actionUsable(action)) return;
  const live=currentAction(action.id);
  const confirmMode=confirmationMode(live);
  if(!confirmMode) return;
  const snapMeta=pickSourceMeta(sourceMeta)??captureSourceMeta();
  const preview=confirmMode==='pickup'?live.pickupPreview:null;
  change({
    kind:'confirm',
    confirmMode,
    target,
    action:live,
    actionId:live.id,
    returnRadial,
    returnDialog,
    ...(preview ? {discardPage:0,selectedDiscardIndex:null} : {}),
    ...(confirmMode==='ending-route' ? {endingStage:last.falseEnding.stage} : {}),
    committed:false,
    error:null,
    ...snapMeta,
  });
}
function cancelConfirm(current) {
  const backId=current?.returnRadial??null;
  const backDialog=current?.returnDialog??null;
  change(backDialog);
  if(!backDialog&&backId&&last?.phase==='explore'){radial={targetId:backId,inspectedId:null,...captureSourceMeta()};queue();}
}
function confirmExecute(current) {
  if(!inputAllowed()||current.committed) return;
  if(current.confirmMode==='ending-route') {
    if(current!==dialog) return;
    if(current.endingStage!==last?.falseEnding?.stage) { change(phaseDialog()); return; }
  }
  const live=currentAction(current.actionId);
  if(!actionUsable(live)||confirmationMode(live)!==current.confirmMode) { cancelConfirm(current); return; }
  let finalArgs=current.confirmMode==='restart'?{mode:transitionMode(live)}:null;
  if(current.confirmMode==='pickup') {
    const pv=live.pickupPreview;
    if(!pv.fits && !pickupConfirmLayout(SCENE,pv,current.discardPage).discardButtons
      .some(button=>button.index===current.selectedDiscardIndex)) return;
    finalArgs=buildPickupCommandArgs(live,current.selectedDiscardIndex,current.customPlacements??null);
  }
  current.committed=true;
  commitV03(live,current.target,finalArgs,current);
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
  if(saveDialogKinds.has(dialog?.kind)) change(dialog.back??{kind:'home'});
  else if(dialog?.kind==='home'&&dialog.replay) cancelReplay(dialog);
  else if(dialog?.kind==='home'&&dialog.page) change({kind:'home'});
  else if(dialog?.kind==='menu') closeMenu(dialog);
  else if(dialog?.kind==='settings'||dialog?.kind==='abandon')change(dialog.returnTo);
  else if(dialog?.kind==='field-choices') returnToRing(dialog);
  else if(dialog?.kind==='field-records') change(dialog.returnDialog);
  else if(dialog?.kind==='v04-scene')change(dialog.afterSceneDialog??dialog.returnDialog??null);
  else if(dialog?.kind==='handoff')change({kind:'resupply',...(pickSourceMeta(dialog)??captureSourceMeta())});
  else if(dialog?.kind==='v03-transition-preview')change({kind:'complete',...(pickSourceMeta(dialog)??captureSourceMeta())});
  else if(dialog?.kind==='v03-reports-ledger')change(dialog.returnDialog??phaseDialog());
  else if(dialog?.kind==='confirm'||dialog?.kind==='pair-match-picker')cancelConfirm(dialog);
  else if(dialog?.kind==='recent-clue-full')change(dialog.returnDialog??null);
  else if(dialog?.kind==='result'&&dialog.dismissToReturnDialog)change(dialog.returnDialog??null);
  else if(dialog&&!['home','run-panel','resupply','complete','failed','combat','v04-false-ending','v03-loading','v03-unavailable','v03-corrupt-save'].includes(dialog.kind))change(null);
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
    const ptsTag=totalPts!=null?`（补给点 +${deltaPts}，累计 ${totalPts}）`:'';
    if(nextRaw?.campaignStatus==='finished') {
      return `已完成「${modeLabel}」返回${lt?.targetLabel??'管理局'}${ptsTag}。`;
    }
    const targetName=nextRaw?.publicTitle??lt?.targetLabel??nextRaw?.title??'下一站';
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

const ORDINARY_LEGACY_GROUPS=new Set(['talk','inspect','item','navigate','wait']);
const ORDINARY_CONTRACT_TYPES=new Set(['interact','use','pairMatch','travel','wait','pickup','discard','rearrange']);

function isIdentityConfirmed(viewModel, rawView=null) {
  if(viewModel?.v03Identity&&typeof viewModel.v03Identity==='object') return Boolean(viewModel.v03Identity.confirmed);
  if(rawView?.identity&&typeof rawView.identity==='object') return Boolean(rawView.identity.confirmed);
  if(viewModel?.identity&&typeof viewModel.identity==='object') return Boolean(viewModel.identity.confirmed);
  return Boolean(viewModel?.identity);
}

function buildBriefCommitFeedback({prior,next,nextRaw=null,action=null,obj=null,actionGroup=null,actionType=null}) {
  const actLabel=String(action?.label||obj?.label||'').trim();
  const priorEvIds=new Set((prior?.evidence??[]).map(e=>e.id));
  const addedEvCount=(next?.evidence??[]).filter(e=>!priorEvIds.has(e.id)).length;
  const priorBox=prior?.v03Box?.items??prior?.rawV03?.box?.items??prior?.items??[];
  const nextBox=next?.v03Box?.items??nextRaw?.box?.items??next?.items??[];
  const itemKey=it=>it?.instanceId??it?.id;
  const itemLabel=it=>it?.name??it?.label??it?.id??'物件';
  const priorBoxIds=new Set(priorBox.map(itemKey));
  const nextBoxIds=new Set(nextBox.map(itemKey));
  const gainedItems=nextBox.filter(it=>!priorBoxIds.has(itemKey(it)));
  const removedItems=priorBox.filter(it=>!nextBoxIds.has(itemKey(it)));
  const movedArea=Boolean(
    (next?.position&&prior?.position&&next.position!==prior.position) ||
    (next?.area?.id&&prior?.area?.id&&next.area.id!==prior.area.id)
  );
  const parts=[];
  if(movedArea) {
    parts.push(`已到达：${next?.area?.name||next?.position||actLabel||'新区域'}`);
  } else if(actionType==='rearrange'&&!gainedItems.length&&!removedItems.length) {
    parts.push('已更新手提箱排格');
  } else if(actionType==='wait'||actionGroup==='wait') {
    parts.push(actLabel?`已完成：${actLabel}`:'已原地等候');
  } else if(gainedItems.length||removedItems.length) {
    if(gainedItems.length) parts.push(`已放入手提箱：${gainedItems.map(itemLabel).join('、')}`);
    if(removedItems.length) parts.push(`已移除：${removedItems.map(itemLabel).join('、')}`);
  } else if(actLabel) {
    parts.push(`已完成：${actLabel}`);
  } else {
    parts.push('已完成现场行动');
  }
  if(addedEvCount>0) {
    parts.push(`案卷新增 ${addedEvCount} 条（可于案卷查阅）`);
  }
  return parts.join(' · ');
}

function resolveOrdinaryHudNotice({prior,next,nextRaw=null,action=null,obj=null,actionGroup=null,actionType=null,hasScenePlayback=false,authoredNotice=null}) {
  const discoveries=(next?.evidence??[]).filter(ev=>!(prior?.evidence??[]).some(old=>old.id===ev.id));
  const brief=buildBriefCommitFeedback({prior,next,nextRaw,action,obj,actionGroup,actionType});
  const candidate=typeof authoredNotice==='string'?authoredNotice.trim():'';
  const discovery=discoveries.length ? (action?.discoveryHint || `已记入案卷：${discoveries.map(e=>e.title||e.label).filter(Boolean).join('、')}`) : brief;
  if(hasScenePlayback || !candidate) return discovery;
  const evItems=[...(next?.evidence??[]),...(nextRaw?.evidence??[]),...(next?.investigation?.board?.cards??[])];
  const matchesEvidence=evItems.some(ev=>{
    if(!ev||typeof ev!=='object') return false;
    if(typeof ev.text==='string'&&ev.text.trim()===candidate) return true;
    if(typeof ev.summary==='string'&&ev.summary.trim()===candidate) return true;
    return Array.isArray(ev.sections)&&ev.sections.some(sec=>typeof sec?.text==='string'&&sec.text.trim()===candidate);
  });
  return matchesEvidence?discovery:candidate;
}

function resolvePostCommitFeedback({
  prior,
  next,
  nextRaw=null,
  action=null,
  obj=null,
  phaseModal=null,
  hasScenePlayback=false,
  addedSectionEv=null,
  fullNotice=null,
  authoredNotice=null,
}) {
  const noticeText=typeof fullNotice==='string'&&fullNotice.trim()
    ? fullNotice.trim()
    : typeof next?.notice==='string'&&next.notice.trim()
    ? next.notice.trim()
    : '';
  const actionType=action?.v03Type??action?.type??null;
  const actionGroup=action?.group??null;

  if(phaseModal) {
    return {dialog:phaseModal,hudFeedback:null,useBriefNotice:false};
  }
  if(prior?.phase==='combat'||actionGroup==='combat'||actionType==='combat') {
    return {
      dialog:{kind:'result',title:'交锋记录',text:noticeText||next?.notice||''},
      hudFeedback:null,
      useBriefNotice:false,
    };
  }
  if(actionType==='transition') return {dialog:null,hudFeedback:next?.area?.name ? `已到达${next.area.name}` : null,useBriefNotice:true};
  if(prior?.phase==='resupply'||(prior?.caseIndex!=null&&next?.caseIndex!=null&&next.caseIndex!==prior.caseIndex)) {
    return {
      dialog:null,
      hudFeedback:hasScenePlayback?null:buildBriefCommitFeedback({prior,next,nextRaw,action,obj,actionGroup,actionType}),
      useBriefNotice:true,
    };
  }

  const priorIdConfirmed=isIdentityConfirmed(prior,prior?.rawV03);
  const nextIdConfirmed=isIdentityConfirmed(next,nextRaw);
  const isIdentifyAction=actionType==='identify'||actionGroup==='identify'||action?.entry==='case-file';
  if(!priorIdConfirmed&&nextIdConfirmed) return {
    dialog:null,
    hudFeedback:next.confrontation
      ? '身份已核实。请在现场继续和当事人交涉，取得本人同意后再送还。'
      : '身份已核实。请返回现场继续处理。',
    useBriefNotice:true,
  };
  if(isIdentifyAction) return {dialog:{kind:'result',title:'身份核对',text:noticeText},hudFeedback:null,useBriefNotice:false};

  const priorHasExchange=Boolean(prior?.confrontation?.hasExchange||prior?.rawV03?.confrontation?.exchange);
  const nextHasExchange=Boolean(next?.confrontation?.hasExchange||nextRaw?.confrontation?.exchange);
  if(!priorHasExchange&&nextHasExchange) return {
    dialog:null,hudFeedback:next.confrontation?.guidanceLine || '已记下双方议定的条件。',useBriefNotice:true,
  };

  const isOrdinaryContract=Boolean(
    action?.v03Type&&
    ORDINARY_CONTRACT_TYPES.has(action.v03Type)&&
    action?.entry!=='case-file'&&
    action?.entry!=='campaign'
  );
  const isOrdinaryLegacy=Boolean(!action?.v03Type&&actionGroup&&ORDINARY_LEGACY_GROUPS.has(actionGroup));
  if(isOrdinaryContract||isOrdinaryLegacy) {
    return {
      dialog:null,
      hudFeedback:resolveOrdinaryHudNotice({prior,next,nextRaw,action,obj,actionGroup,actionType,hasScenePlayback,authoredNotice}),
      useBriefNotice:true,
    };
  }

  return {
    dialog:{
      kind:'result',
      title:obj?.label??action?.label??'现场记录',
      text:noticeText||next?.notice||'',
      sections:addedSectionEv?.sections??null,
      sectionSourceLabel:addedSectionEv?.sourceLabel??null,
      eye:obj?.dialogue&&obj.label,
      portrait:obj?.portrait,
      portraitKind:obj?.portraitKind,
    },
    hudFeedback:null,
    useBriefNotice:false,
  };
}

function commitV03(action, obj=null, extraArgs=null, sourceDialog=null, approval) {
  if(!v03Engine||!v03Slot||!last?.rawV03) {
    if(sourceDialog&&'committed' in sourceDialog) sourceDialog.committed=false;
    return;
  }
  const prior=last;
  const fallbackMeta=captureSourceMeta();
  const sourceRevision=sourceDialog&&sourceDialog.sourceRevision!==undefined?sourceDialog.sourceRevision:fallbackMeta.sourceRevision;
  const sourceRawSave=sourceDialog&&sourceDialog.sourceRawSave!==undefined?sourceDialog.sourceRawSave:fallbackMeta.sourceRawSave;
  const sourceHomeMode=sourceDialog&&sourceDialog.sourceHomeMode!==undefined?sourceDialog.sourceHomeMode:fallbackMeta.sourceHomeMode;
  const sourceCaseIndex=sourceDialog&&sourceDialog.sourceCaseIndex!==undefined?sourceDialog.sourceCaseIndex:fallbackMeta.sourceCaseIndex;
  const sourceCampaignStatus=sourceDialog&&sourceDialog.sourceCampaignStatus!==undefined?sourceDialog.sourceCampaignStatus:fallbackMeta.sourceCampaignStatus;
  const selection=['field-choices','journal','pair-match-picker'].includes(sourceDialog?.kind)?sourceDialog:null;
  const started=runV03SlotOp(async ()=>{
    const res=await v03Slot.commitCommand({
      buildCommand:diskRawView=>{
        const diskAction=(diskRawView?.actions??[]).find(a=>a.id===action.id)??action;
        return buildV03Command(diskRawView,diskAction,extraArgs);
      },
      sourceRevision,
      sourceRawSave,
      sourceHomeMode,
      sourceCaseIndex,
      sourceCampaignStatus,
      approval,
      actionLabel:action?.v03Type==='transition'?'转场确认':'行动确认',
    });
    if(res.status==='ok') {
      saveOverview=activeSlot.current();
      radial=null;
      state=res.state;
      saveAvailable=true;
      v03HasVerifiedSave=true;
      v03Status='ready';
      v03Error=null;
      const nextRaw=res.rawView;
      const committedScene=extractSceneFromCommitResult(res,action?.id);
      const committedFlashbacks=extractFlashbacksFromCommitResult(res);
      if(isV04CampaignRoute&&!prior?.confrontation?.hasExchange&&nextRaw?.confrontation?.exchange) {
        sessionExchangeRevisions.set(
          `${nextRaw.runNumber??1}:${nextRaw.caseIndex??0}:${nextRaw.caseId??''}`,
          nextRaw.revision
        );
      }
      if(action?.v03Type==='transition') {
        sessionExchangeRevisions.clear();
      }
      let noticeOverride=prior?.isV04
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
      const priorEvIds=new Set((prior?.evidence??[]).map(e=>e.id));
      const addedSectionEv=(last.evidence??[]).find(e=>!priorEvIds.has(e.id)&&e.sections?.length)??null;
      const flashbackScenes=committedFlashbacks
        .map(fb=>{
          const frag=fb.fragmentId?(nextRaw?.truth?.fragments??[]).find(f=>f.id===fb.fragmentId):null;
          return flashbackToSceneV1(fb,{feedback:frag?[`已记录真相碎片：${frag.label}`]:[]});
        })
        .filter(Boolean);
      const playbackQueue=[...(committedScene?[committedScene]:[]),...flashbackScenes];
      const nextRawNotice=typeof nextRaw?.notice==='string'?nextRaw.notice.trim():'';
      const priorRawNotice=typeof prior?.rawV03?.notice==='string'?prior.rawV03.notice.trim():'';
      const authoredNotice=
        (typeof res.dispatchResult?.message==='string'&&res.dispatchResult.message.trim()) ||
        (nextRawNotice&&nextRawNotice!==priorRawNotice?nextRawNotice:null);
      const outcome=resolvePostCommitFeedback({
        prior,
        next:last,
        nextRaw,
        action,
        obj,
        phaseModal:phaseDialog(),
        hasScenePlayback:playbackQueue.length>0,
        addedSectionEv,
        fullNotice:noticeOverride,
        authoredNotice,
      });
      if(outcome.useBriefNotice) {
        last={...last,notice:outcome.hudFeedback??null};
      }
      const finalDialog=outcome.dialog;
      if(last.phase==='failed') {
        sessionScenes.clear();
      } else if(committedScene) {
        sessionScenes.set(committedScene.revision,committedScene);
      }
      if(playbackQueue.length>0) {
        const backdropSnapshot=capturePlaybackBackdropSnapshot(prior);
        let nextAfter=finalDialog;
        for(let i=playbackQueue.length-1;i>=0;i--) {
          nextAfter=createScenePlayer(playbackQueue[i],{
            nowMs:performance.now(),
            typewriter:settings.typewriter,
            isReplay:false,
            afterSceneDialog:nextAfter,
            backdropSnapshot,
          });
        }
        change(nextAfter);
      } else {
        change(finalDialog);
      }
      return;
    }
    if(res.status==='active-blocked' && sourceDialog) sourceDialog.committed=false;
    if(handleStartOutcome(res,sourceDialog??phaseDialog(),
      token=>commitV03(action,obj,extraArgs,sourceDialog,token),approval)) return;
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
        if(sourceDialog&&'committed' in sourceDialog) sourceDialog.committed=false;
        change({
          kind:'result',
          title:res.status==='lock-unavailable'?'只读模式：未能写入存档':action?.v03Type==='transition'?'转场未能保存':'未能保存进度',
          text:res.error,
          returnDialog:selection??phaseDialog(),
          dismissToReturnDialog:true,
        });
      }
      return;
    }
    if(res.status==='rejected'&&res.reason?.code==='mustContinueFromHome') {
      if(sourceDialog&&'committed' in sourceDialog) sourceDialog.committed=false;
      homeMode=res.homeMode??null;
      item=null; hudHidden=false; radial=null;
      mapFeedbackNodeId=null; mapFeedbackText=null;
      const errText=formatRejectReason(res.reason,'此存档仍在主菜单，请先选择继续。');
      change({
        kind:'result',
        title:action?.v03Type==='transition'?'转场未执行':'行动未执行',
        text:errText,
        returnDialog:{kind:'home'},
        dismissToReturnDialog:true,
      });
      return;
    }
    if(sourceDialog&&'committed' in sourceDialog) sourceDialog.committed=false;
    const errText=formatRejectReason(res.reason,'该行动未能执行。');
    last=adaptContractView(res.rawView??v03Engine.v03View(state),{noticeOverride:errText});
    change({kind:'result',title:action?.v03Type==='transition'?'转场未执行':'行动未执行',text:errText,
      returnDialog:selection??phaseDialog(),dismissToReturnDialog:true});
  }, err=>{
    if(sourceDialog&&['v03-transition-preview','confirm','rearrange-box'].includes(sourceDialog.kind)) {
      sourceDialog.committed=false;
      change({...sourceDialog,committed:false,error:err?.message||'未能写入本地存档，当前进度未改动。'});
    } else {
      if(sourceDialog&&'committed' in sourceDialog) sourceDialog.committed=false;
      change({
        kind:'result',
        title:action?.v03Type==='transition'?'转场未能保存':'未能保存进度',
        text:err?.message||'未能写入本地存档，当前进度未改动。',
        returnDialog:selection??phaseDialog(),
        dismissToReturnDialog:true,
      });
    }
  });
  if(!started&&sourceDialog&&'committed' in sourceDialog) sourceDialog.committed=false;
}

function handleV03MapNodeClick(nodeId, fromExpanded=false, sourceMeta=null) {
  const node=(last?.regionGraph?.nodes??[]).find(n=>n.id===nodeId);
  if(!node) return;
  mapFeedbackNodeId=node.id;
  mapFeedbackText=describeV03NodeStatus(node);
  const enabledTravel=(node.travelActions??[]).find(a=>!a.disabled)??null;
  if(enabledTravel) {
    const snapMeta=pickSourceMeta(sourceMeta)??captureSourceMeta();
    selectFieldAction(
      {label:node.label,description:enabledTravel.detail||node.description||`前往 ${node.label}。`},
      enabledTravel,
      null,
      fromExpanded?{kind:'expanded-map',...snapMeta}:null,
      snapMeta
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
function showJournal({selectedIdentifyId=null,selectedProofId=null,sourceMeta=null}={}) {
  const snapMeta=pickSourceMeta(sourceMeta)??captureSourceMeta();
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
      selectedIdentifyId,
      selectedProofId,
      ...snapMeta,
    });
    return;
  }
  const suspect=selectedIdentifyId ? currentAction(selectedIdentifyId)?.v03Args?.suspectId : null;
  change({kind:'journal',index:Math.max(0,(last?.evidence?.length??0)-1),suspect:suspect??null,...snapMeta});
}
function openSuitcaseTool(choice,snap) {
  item=choice.tool.id;
  change({kind:'pair-match-picker',itemId:item,actionId:choice.action.id,firstTargetId:null,secondTargetId:null,...snap});
}
function doHud(h) {
  if(h.id==='modal-close') { dismiss(); return; }
  if(h.id==='hud:recent-clue') {
    const fullText=h.fullText||last?.notice;
    if(fullText&&!dialog) change({kind:'recent-clue-full',text:fullText,scrollY:0});
    return;
  }
  if(h.id==='journal') { if(last?.phase==='explore') showJournal(); return; }
  if(h.id==='menu') { openMenu(); return; }
  if(h.id==='weapon') { change({kind:'weapon'}); return; }
  if(h.id==='help') { change({kind:'help'}); return; }
  if(h.id==='map:expand') { if(last?.isV03&&last.phase==='explore') change({kind:'expanded-map',...captureSourceMeta()}); return; }
  if(h.id==='v03:pair-picker') {
    if(!last?.isV03||last.phase!=='explore') return;
    const choices=suitcaseToolChoices(last,'pair',item);
    const snap=captureSourceMeta();
    if(choices.length===1) openSuitcaseTool(choices[0],snap);
    else if(choices.length) change({kind:'tool-choice',...snap});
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
          discardAct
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
        change({kind:'rearrange-box',actionId:rearrAct.id,candidates,selectedIndex:0,committed:false,error:null,...captureSourceMeta()});
      }
    }
    return;
  }
  if(h.id.startsWith('map:node:')&&h.nodeId) { handleV03MapNodeClick(h.nodeId,false); return; }
  if(h.id.startsWith('expanded:node:')&&h.nodeId) { handleV03MapNodeClick(h.nodeId,true,pickSourceMeta(dialog)); return; }
  if(h.id.startsWith('v04:replay-flashback:')&&h.flashbackId) {
    openFlashbackReplay(h.flashbackId,dialog??phaseDialog());
    return;
  }
  if(h.id==='v04:settlement-replay') {
    if(last?.isV04&&last.phase==='complete') {
      const revScene=resolveReviewableScene(last.revision,{expectedCaseIndex:last.caseIndex,expectedRunNumber:last.runNumber});
      if(revScene) {
        const back=dialog?.kind==='complete'?{...dialog}:{kind:'complete',...captureSourceMeta()};
        change(createScenePlayer(revScene,{
          nowMs:performance.now(),
          typewriter:settings.typewriter,
          isReplay:true,
          returnDialog:back,
          afterSceneDialog:back,
        }));
      }
    }
    return;
  }
  if(h.id==='v04:settlement-replay-exchange') {
    const exchangeRev=resolveExchangeRevision();
    if(last?.isV04&&last.phase==='complete'&&exchangeRev!=null) {
      const revScene=resolveReviewableScene(exchangeRev,{expectedCaseIndex:last.caseIndex,expectedRunNumber:last.runNumber});
      if(revScene) {
        const back=dialog?.kind==='complete'?{...dialog}:{kind:'complete',...captureSourceMeta()};
        change(createScenePlayer(revScene,{
          nowMs:performance.now(),
          typewriter:settings.typewriter,
          isReplay:true,
          returnDialog:back,
          afterSceneDialog:back,
        }));
      }
    }
    return;
  }
  if(h.id==='v04:confrontation-replay-exchange') {
    const exchangeRev=h.revision??resolveExchangeRevision();
    if(last?.isV04&&last.phase==='explore'&&exchangeRev!=null) {
      const revScene=resolveReviewableScene(exchangeRev,{expectedCaseIndex:last.caseIndex,expectedRunNumber:last.runNumber});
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
  if(h.id==='v03:restart') { openReplay({kind:'home'},currentReplaySeed(),'replay'); return; }
  if(h.id==='v03:finish-home') {
    if((last?.isV04Campaign && !['finished','failed'].includes(last.campaignStatus)) ||
        last?.settlement?.isAwaitingTransition) {
      pauseToHome(dialog,{fromMenu:false});
    } else {
      finishToHomeIdle(dialog);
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
  if(h.id.startsWith('v04:ending:')&&last?.isV04Campaign) {
    const action=currentAction(h.actionId);
    if(action?.entry==='campaign'&&action.v03Type==='interact') {
      const target={label:action.label};
      if(confirmationMode(action)) openConfirm(target,action,{returnDialog:dialog,sourceMeta:dialog});
      else selectFieldAction(target,action,null,dialog,dialog);
    }
    return;
  }
  if(h.id.startsWith('v03:transition:')&&h.actionId) {
    const a=currentAction(h.actionId);
    if(a&&a.v03Type==='transition') {
      const mode=transitionMode(a);
      const snapMeta=pickSourceMeta(dialog)??captureSourceMeta();
      const hasRawPreview=['direct','resupply','finalReturn'].includes(mode) &&
        Array.isArray(last?.rawV03?.transitionPreview) &&
        last.rawV03.transitionPreview.some(p=>p&&(p.actionId===a.id||(mode&&p.mode===mode)));
      if(hasRawPreview&&last.settlement) {
        const opt=getTransitionOption(last,a.id);
        change({
          kind:'v03-transition-preview',
          actionId:a.id,
          mode:opt?.mode??mode,
          committed:false,
          error:null,
          ...snapMeta,
        });
      } else if(confirmationMode(a)==='restart') {
        openConfirm({label:`第 ${(last?.runNumber??1)+1} 轮出征`},a,
          {returnDialog:dialog??phaseDialog(),sourceMeta:snapMeta});
      } else if((mode==='depart' && last.isV04Campaign && a.entry==='campaign' && last.campaignStatus==='resupply') ||
        (last.rawV03?.continuation==='handoff' && ['carry','refill','exchange'].includes(mode))) {
        // These choices already show their consequences on the handoff screen.
        commitV03(a,{label:a.label},{mode},dialog??snapMeta);
      }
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
  if(h.kind==='wait') selectFieldAction({label:'行动钟'},a);
  else if(a.group==='navigate') selectFieldAction({label:a.label,description:a.detail},a,null);
}
function readFieldHistory() {
  if(state!==reviewedFieldState) {
    reviewedFieldState=state;
    fieldHistory=(state && v03Engine?.reviewField?.(state)) || createFieldHistory();
  }
  return fieldHistory;
}
function liveFieldOptions() {
  if(last===fieldOptionsView && item===fieldOptionsItem) return optionsByTarget;
  fieldOptionsView=last;
  fieldOptionsItem=item;
  const records=readFieldHistory().records.filter(record=>record.position===last.position);
  optionsByTarget=new Map((last.authoredHotspots??[]).map(point=>[point.id,fieldOptions(point,
    last.actions.filter(action=>point.actions.includes(action.id)),
    records,item)]));
  return optionsByTarget;
}
function isFieldList(current) {
  return current?.kind==='field-choices'||current?.kind==='field-records';
}
function openFieldChoices(target,category) {
  change({kind:'field-choices',targetId:target.id,category,scrollY:0,...captureSourceMeta()});
}
function returnToRing(current) {
  openRadial(lastWorldHotspots.find(point=>point.id===current.targetId),'radial:'+current.category);
}
function scrollFieldList(delta) {
  if(!isFieldList(dialog)||!lastFieldListLayout) return;
  dialog.scrollY=Math.max(0,Math.min(lastFieldListLayout.maxScroll,dialog.scrollY+delta));
  hover=null;
  queue();
}
function openFieldReview(scene,back,focusId,historicalField=false) {
  const returnDialog={...back,focusId};
  const player=createScenePlayer(scene,{
    nowMs:performance.now(),typewriter:settings.typewriter,isReplay:true,returnDialog,afterSceneDialog:returnDialog,
  });
  if(player) change(historicalField?{...player,historicalField:true}:player);
}
function fieldArchive() {
  return archiveOptions(readFieldHistory().records);
}
function drawArchiveEntry(back,buttonRect) {
  if(!fieldArchive().length) return;
  button(buttonRect,'现场记录','journal:field-records',()=>change({
    kind:'field-records',scrollY:0,returnDialog:{...back,focusId:'journal:field-records'},
  }),{quiet:true});
}
function drawFieldList(current,world,bounds) {
  const archive=current.kind==='field-records';
  const target=world.find(point=>point.id===current.targetId);
  const options=archive ? fieldArchive() : (target?.actions??[]).filter(option=>
    fieldCategory(option)===current.category);
  const annotated=options.map(option=>{
    if(option.redacted||option.key!==current.inspectedKey) return option;
    const reason=(settings.lowDifficultyHints && option.disabledGuidance) || option.disabledReason;
    return {...option,context:reason};
  });
  lastFieldListLayout=actionListLayout(r,bounds,annotated,{
    archive,faces:lastRenderedSceneObjects.filter(point=>point.isCharacter),
  });
  current.scrollY=Math.min(current.scrollY,lastFieldListLayout.maxScroll);
  drawActionList(r,bounds,lastFieldListLayout,{
    archive,category:current.category,options:annotated,scrollY:current.scrollY,hover,focus:keyboard,
  },bind,{
    back:()=>returnToRing(current),close:()=>change(current.returnDialog),
    select:(option,id)=>{
      if(dialog!==current||option.redacted) return;
      const back={...current,focusId:id};
      if(option.status==='review') {
        if(option.record.scene) openFieldReview(option.record.scene,current,id,true);
        else change({kind:'recent-clue-full',title:option.label,text:option.record.feedback.join('\n'),
          returnLabel:'返回',scrollY:0,returnDialog:back});
      }
      else if(option.status==='execute') selectFieldAction(target,option,null,back,current);
      else if(option.status==='locked') change({...back,inspectedKey:current.inspectedKey===option.key?null:option.key});
    },
  });
}
function drawJournal(a,d){
  if(last.isV04) {
    drawV04Journal(r,a,d,last,{button,para,sRect,oRect,tOptions,COLORS,change});
    return;
  }
  const x=a.x+26,w=a.w-52;
  const evList=Array.isArray(last.evidence)?last.evidence:[];
  const proofIdx=evList.length?Math.max(0,Math.min(evList.length-1,d.index??0)):0;
  const proof=evList[proofIdx];
  if(last.isV03) {
    const idInfo=last.v03Identity;
    const summary=last.v03EvidenceSummary??{totalCount:last.evidence.length,uniqueSourceCount:0,photoCount:0,originalCount:0,claimCount:0};
    const sourcesStr=idInfo.verifiedSourceLabels.join('、') || '暂无';
    const headerMsg=idInfo.confirmed
      ? `身份已确认（独立核对来源：${sourcesStr}）。`
      : `身份待确认 · 已核实独立来源：${sourcesStr}。`;
    r.text(headerMsg,x,a.y+92,tOptions(16,idInfo.confirmed?'#a2c2ae':COLORS.cream,650,{maxWidth:w,maxLines:1}));
    const countMsg=`案卷共 ${summary.totalCount} 份材料`;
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
      r.text((proofIdx+1)+'／'+evList.length,x+w-16,a.y+156,tOptions(14,COLORS.muted,650,{align:'right'}));
      r.text(proof.title,x+16,a.y+184,tOptions(20,COLORS.cream,700,{maxWidth:w-32,maxLines:1}));
      const hasV03Meta=Boolean(proof.derivedFromLabel||proof.sameSourcePeers?.length||proof.capabilityNote);
      r.text(proof.text||'已记入案卷。',x+16,a.y+214,tOptions(16,COLORS.cream,500,{maxWidth:w-32,lineHeight:23,maxLines:hasV03Meta?3:6}));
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
    button(RECT(x,a.y+382,120,38),'上一条','proof-prev',()=>change({...d,index:proofIdx-1}),{quiet:true,disabled:proofIdx<=0});
    button(RECT(x+130,a.y+382,120,38),'下一条','proof-next',()=>change({...d,index:proofIdx+1}),{quiet:true,disabled:proofIdx>=evList.length-1});
    const consumables=(last.v03Box?.items??[]).filter(it=>it.usesLeft!=null);
    const camText=consumables.length
      ? ' · '+consumables.map(c=>`${c.name}剩 ${remainingUses(c)}`).join(' · ')
      : '';
    const summaryText=`累计耗时 ${last.elapsed} 时${last.parTime!=null?' · 基准 '+last.parTime+' 时':''}${last.timeLimit!=null?' · 预算 '+last.timeLimit+' 时':''}${camText}`;
    const choices=last.actions.filter(action=>action.entry==='case-file' && action.v03Args?.suspectId &&
      idInfo.candidates.some(candidate=>candidate.id===action.v03Args.suspectId));
    if(!idInfo.confirmed && choices.length) {
      const submitWidth=220,spacing=8;
      const width=Math.min(153,(w-submitWidth-spacing*choices.length)/choices.length);
      choices.forEach((action,i)=>{
        const candidate=idInfo.candidates.find(c=>c.id===action.v03Args.suspectId);
        button(RECT(x+i*(width+spacing),a.y+432,width,38),candidate.label,'suspect:'+candidate.id,
          ()=>change({...d,suspect:candidate.id}),{chosen:d.suspect===candidate.id,disabled:action.disabled});
      });
      const selected=choices.find(action=>action.v03Args.suspectId===d.suspect);
      button(RECT(x+w-submitWidth,a.y+432,submitWidth,38),'提交身份与当前证据','identify-confirm',
        ()=>submitIdentity(selected,{label:idInfo.candidates.find(c=>c.id===d.suspect).label},
          {suspectId:d.suspect,evidenceIds:[proof.id]},d),{disabled:!proof || !selected || selected.disabled});
      para(summaryText,x,a.y+477,w,15,COLORS.brass);
    } else para(summaryText,x,a.y+434,w,15,COLORS.brass);
    return;
  }
}
function buildLiveBoardModel() {
  if(!last?.isV04||last?.investigation?.version!==1) return null;
  return buildInvestigationBoardModel(last.investigation,{
    position:last.position,
    areaName:last.area?.name??last.position,
    elapsed:last.elapsed,
    parTime:last.parTime,
    timeLimit:last.timeLimit,
    actions:last.actions,
    hotspots:last.authoredHotspots,
    evidence:last.evidence,
    v03Identity:last.v03Identity,
    showHints:settings.lowDifficultyHints,
    evidenceReviews:readFieldHistory().evidence,
  });
}
function scenePlaybackOptions(current) {
  return {
    typewriter:settings.typewriter,
    reducedMotion:settings.reducedMotion,
    sceneBounds:useViewportOverlayFor(current)?activeViewportBounds():SCENE,
    r,
    renderedObjects:lastRenderedSceneObjects,
  };
}
function handleSceneAdvance(current,intent,input) {
  if(current!==dialog||current?.kind!=='v04-scene'||isMobilePortraitGuardActive()) return;
  const res=advanceScenePlayer(current,performance.now(),{...scenePlaybackOptions(current),intent,input});
  if(res.player===current) return;
  if(res.status==='finished') { change(res.nextDialog??null); return; }
  change(res.player);
}
function reportReadingScale() {
  const vp = activeViewportBounds();
  if (vp.w <= vp.h || !isNarrowViewport(vp)) return null;
  return r.getProjection().scaleY;
}
function popup(current, world=[], overlayBoundsRect=SCENE) {
  if(!current)return;
  const k=current.kind;
  if(saveDialogKinds.has(k)) {
    hits=[];
    drawSaveDialog(current,overlayBoundsRect);
    return;
  }
  if(k==='home'&&entry) {
    hits=[];
    drawSlotEntry(current,overlayBoundsRect);
    return;
  }
  if(k==='run-panel') {
    hits=[];
    drawRunPanel(current);
    return;
  }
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
    });
    return;
  }
  if(isFieldList(current)) {
    hits=[];
    if(isMobilePortraitGuardActive()) drawMobilePortraitRotateOverlay(r,overlayBoundsRect,null,bind);
    else drawFieldList(current,world,overlayBoundsRect);
    return;
  }
  if(k==='recent-clue-full') {
    hits=[];
    drawV04RecentClueModal(r,overlayBoundsRect,current.text??'',{...ui,hover:hover??keyboard,focus:keyboard},bind,{
      scrollY:current.scrollY??0,
      title:current.title,
      returnLabel:current.returnLabel,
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
      onToggleMotion:()=>toggleSetting(current,'reducedMotion'),
      onToggleTypewriter:()=>toggleSetting(current,'typewriter'),
      onToggleHints:()=>toggleSetting(current,'lowDifficultyHints'),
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
        const isIdentityProofCard=Boolean(nextCardId&&boardModel?.identityProofFacts?.some(f=>f.id===nextCardId));
        const narrow=isNarrowViewport(overlayBoundsRect);
        const switchedLane=narrow&&targetCard&&targetCard.lane!==(current.narrowLaneId||current.laneFilter);
        const nextDialog={
          ...current,
          selectedCardId:nextCardId,
          ...(isIdentityProofCard?{selectedProofId:nextCardId}:{}),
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
      onSelectProof:proofId=>change({...current,selectedProofId:proofId}),
      onIdentifySubmit:(action,extraArgs=null)=>{
        if(!action||action.disabled) return;
        const label=action.candidateLabel||action.targetHotspotLabel||action.label;
        submitIdentity(action,{label},extraArgs,current);
      },
      onOpenFullText:card=>{
        if(!card||!boardModel?.cardsById?.has(card.id)) return;
        if(!(last?.evidence??[]).some(ev=>ev?.id===card.id)) return;
        const text=composeBoardCardFullText(boardModel,card);
        if(!text) return;
        change({
          kind:'recent-clue-full',
          title:card.title||'线索全文',
          returnLabel:'返回线索板',
          text,
          scrollY:0,
          returnDialog:{...current},
        });
      },
      onReplayEvidence:cardId=>{
        const review=boardModel.evidenceReviews.get(cardId);
        if (!review) return;
        openFieldReview(review.scene,current,'board:review-evidence');
      },
    });
    lastNarrowBoardLayout=drawnLayout?.mode==='narrow'?drawnLayout:null;
    if(drawnLayout) {
      const {panel}=drawnLayout;
      drawArchiveEntry(current,drawnLayout.mode==='narrow'
        ? RECT(panel.x+126,panel.y+2,102,44) : RECT(panel.x+248,panel.y+10,112,40));
    }
    return;
  }
  if(k==='expanded-map'&&last?.isV03) {
    hits=[];
    drawV03ExpandedMapModal(r,last,SCENE,{...ui,hover:hover??keyboard,focus:keyboard},bind);
    return;
  }
  if(k==='tool-choice') {
    hits=[];
    const a=overlayBounds(k);
    r.rect(0,0,W,H,'#100e16',.63);
    panel(a,'选择使用的道具','随身手提箱');
    const choices=suitcaseToolChoices(last,'pair',item).map(choice=>{
      const {tool,action}=choice;
      const at=Number.isInteger(tool.x)&&Number.isInteger(tool.y)?` · ${tool.x+1}列${tool.y+1}行`:'';
      return {...choice,label:tool.name+at+(action?' · '+action.label:'')};
    });
    actionButtons(choices,a,a.y+100,'tool-choice:',choice=>openSuitcaseTool(choice,pickSourceMeta(current)));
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
          const args=buildPairMatchCommandArgs(livePair,current.firstTargetId,current.secondTargetId);
          commitV03(livePair,{label:`${fOpt.label} ↔ ${sOpt.label}`},args,current);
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
          onDiscardPage:discardPage=>change({...current,discardPage,selectedDiscardIndex:null,customPlacements:null,error:null}),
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
        onCancel:()=>change({kind:'complete',...(pickSourceMeta(current)??captureSourceMeta())}),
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
  if(k==='v04-false-ending'&&last?.campaignStatus==='falseEnding') {
    hits=[];
    const creditsElapsedMs=current.creditsStartedMs==null ? 0 : performance.now()-current.creditsStartedMs;
    lastTokenStrip=drawV04FalseEndingModal(r,last,overlayBoundsRect,{
      ...ui,hover:hover??keyboard,focus:keyboard,creditsElapsedMs,
    },bind);
    return;
  }
  if(last?.isV04Campaign&&((k==='resupply'&&last.campaignStatus==='resupply')||(k==='complete'&&last.campaignStatus==='finished'))) {
    hits=[];
    lastTokenStrip=drawV04CampaignHubModal(r,last,SCENE,{...ui,hover:hover??keyboard,focus:keyboard},bind);
    return;
  }
  if((k==='complete'||k==='failed')&&last?.isV03&&last.settlement) {
    hits=[];
    const canReplayScene=k==='complete'&&last.phase==='complete'&&!!resolveReviewableScene(last.revision,{expectedCaseIndex:last.caseIndex,expectedRunNumber:last.runNumber});
    const exchangeRev=resolveExchangeRevision();
    const canReplayExchange=
      k==='complete'&&last.phase==='complete'&&exchangeRev!=null&&exchangeRev!==last.revision&&!!resolveReviewableScene(exchangeRev,{expectedCaseIndex:last.caseIndex,expectedRunNumber:last.runNumber});
    if(last.isV04) lastTokenStrip=drawV04SettlementModal(r,last,SCENE,{...ui,hover:hover??keyboard,focus:keyboard},bind,{
      canReplayScene,canReplayExchange,readingScale:reportReadingScale(),handoverPage:current.handoverPage,
      onHandoverPage:page=>change({...current,handoverPage:page}),
    });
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
    : k==='v03-loading' ? '正在读取存档'
    : k==='v03-unavailable' ? '暂时无法打开存档'
    : k==='v03-corrupt-save' ? '无法恢复本地存档'
    : ({home:'异世界召唤？禁止！',menu:'主菜单',settings:'设置',abandon:'放弃本轮？',weapon:'万用雨伞'})[k]??aLabels[k]??'外勤记录';
  const canClose=!phase&&!['home','v03-loading','v03-unavailable','v03-corrupt-save'].includes(k);
  panel(a,title,k==='confirm'?'行动确认':context?'现场交互':undefined,canClose);
  const x=a.x+26,w=a.w-52,y=a.y+96;
  if(k==='v03-loading') {
    para(entry.label,x,y+24,w,20,COLORS.muted);
    return;
  }
  if(k==='v03-unavailable'||k==='v03-corrupt-save') {
    para(current.error||'无法验证当前存档。',x,y+16,w,20,'#efb6a8');
    button(RECT(x,y+230,200,48),'重试读取','slot-retry',retrySlotBoot);
    button(RECT(x+218,y+230,240,48),'返回主菜单','slot-home',toMenu,{quiet:true});
    return;
  }
  if(k==='home') {
    drawEntryMenu(current,x,y,w);
  } else if(k==='menu') {
    para(current.error??'现场已暂停。返回调查不会消耗行动时间。',x,y+14,w,21,current.error?'#efb6a8':COLORS.muted);
    button(mainMenuButton(k,'resume'),'返回调查','menu-resume',()=>closeMenu(current),{quiet:true});
    button(mainMenuButton(k,'save-home'),'保存并返回主菜单','menu-save-home',()=>pauseToHome(current.back));
    button(mainMenuButton(k,'settings'),'设置','menu-settings',()=>change({kind:'settings',returnTo:current}),{quiet:true});
    button(mainMenuButton(k,'abandon'),'放弃本轮','menu-abandon',()=>change({kind:'abandon',returnTo:current,focusId:'abandon-cancel'}),
      {quiet:true,disabled:!ownsActive()||last?.phase==='complete'||last?.phase==='failed'});
    para('H 显示／隐藏界面 · G 展开地区图 · Esc 关闭当前浮窗',x,y+231,w,18,COLORS.muted);
    if(isV04CampaignRoute&&last?.truth) {
      const frags=last.truth.fragments??[];
      const req=last.truth.milestones?.requiredFragmentCount??0;
      const fbs=last.truth.flashbacks??[];
      r.text(`真相碎片 ${frags.length}/${req} · 已收录闪回 ${fbs.length} 条`,a.x+380,a.y+384,tOptions(14,COLORS.brass,650,{maxWidth:326,maxLines:1}));
      if(last.runTokens) {
        lastTokenStrip=drawV04TokenStrip(r,last.runTokens,RECT(a.x+380,a.y+404,316,26));
      }
      if(fbs.length>0) {
        const shown=fbs.slice(0,2);
        const bw=shown.length>1?326:326;
        shown.forEach((fb,idx)=>{
          button(RECT(a.x+26+idx*354,a.y+434,bw,44),`重看闪回 · ${fb.title||fb.id}`,'menu-flashback-'+fb.id,()=>openFlashbackReplay(fb.id,current),{quiet:true});
        });
      }
    }
  } else if(k==='settings') {
    para(current.error??'关闭脉动后互动目标仍保留光环与标签；关闭打字机后现场对白与思考整句立即显示。',x,y+16,w,19,COLORS.muted);
    button(mainMenuButton(k,'reduced-motion'),'减少光效动画：'+(settings.reducedMotion?'开':'关'),'settings-reduced-motion',()=>toggleSetting(current,'reducedMotion'),{chosen:settings.reducedMotion});
    button(mainMenuButton(k,'typewriter'),'打字机效果：'+(settings.typewriter?'开':'关'),'settings-typewriter',()=>toggleSetting(current,'typewriter'),{chosen:settings.typewriter});
    button(mainMenuButton(k,'hints'),'低难度提示：'+(settings.lowDifficultyHints?'开':'关'),
      'settings-hints',()=>toggleSetting(current,'lowDifficultyHints'),{chosen:settings.lowDifficultyHints});
    button(mainMenuButton(k,'back'),'返回','settings-back',dismiss,{quiet:true});
  } else if(k==='abandon') {
    para('放弃当前对局，保留已经取得的永久进度。',x,y+16,w,22);
    button(mainMenuButton(k,'confirm'),'确认放弃本轮','abandon-confirm',()=>abandonRun(current.returnTo.back));
    button(mainMenuButton(k,'cancel'),'取消','abandon-cancel',dismiss,{quiet:true});
  } else if(k==='weapon') {
    para('角色武器与能力',x,y+12,w,22,COLORS.brass);
    const entries=['致命武器攻击','非致命武器攻击','技能','魔法'];
    entries.forEach((label,i)=>{
      button(RECT(x+(i%2)*348,y+84+Math.floor(i/2)*57,330,46),label,'weapon-category-'+i,()=>{}, {disabled:true});
    });
    para('本次调查没有可用的雨伞招式。',x,y+231,w,19,COLORS.muted);
  } else if(k==='confirm') {
    const obj=current.target, live=liveConfirm;
    const unavailable=!actionUsable(current.action);
    const layout=confirmLayout(current);
    const targetName=live?.meta?.target||obj?.label||'现场';
    const costLabel=(live?.cost??0)>0?live.cost+' 行动时间':'不消耗行动时间';
    const discarding=current.confirmMode==='discard';
    sRect(RECT(x,y-4,w,92),'#1e1c27');
    oRect(RECT(x,y-4,w,92),COLORS.cut,1);
    r.text('目标：'+targetName,x+14,y+6,tOptions(16,COLORS.cream,650,{maxWidth:w-180,maxLines:1}));
    r.text('耗时：'+costLabel,x+w-14,y+6,tOptions(16,COLORS.brass,700,{align:'right'}));
    if(discarding) {
      r.text(`物品消耗：移除「${targetName}」（现场库存不刷新）`,x+14,y+34,
        tOptions(15,'#efb6a8',600,{maxWidth:w-28,maxLines:1}));
    } else if(current.confirmMode==='ending-route') {
      r.text('确定后将锁定本轮结局走向。',x+14,y+34,tOptions(15,COLORS.brass,600));
    }
    const confirmText=current.error||live?.detail||obj?.description||`确认后执行「${live.label}」。`;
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
    actionButtons(filtered,a,y+136,'confirm:',s=>selectFieldAction(obj,s,null,current,current));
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
  } else if(k==='journal') {
    drawJournal(a,current);
    drawArchiveEntry(current,RECT(a.x+240,a.y+31,134,42));
  }
  else if(k==='help') {
    para('点现场热点，选择行动类别，再点主角气泡中的目的。也可点地图上可达的邻点直接前往。',x,y+5,w,19);
    para('有些线索不会发光，也没有悬停提示。选中手提箱里的回声夹，可以看到特定可调查位置。',x,y+84,w,19);
    para('Tab 切换可见目标，Enter 确认，Esc 关闭窗口或取消选中的道具。看案卷不会耗时。',x,y+163,w,19);
    para(saveAvailable?'当前浏览器自动保存进度。':v03Status==='read-only'?'当前处于只读模式（Web Locks 不可用），无法写入存档。':'当前浏览器无法保存进度。',x,y+238,w,18,COLORS.muted);
    button(RECT(x,y+312,220,44),'回到现场','help-return',()=>change(null));
  } else if(k==='combat') {
    para(last.notice,x,y+12,w,21);
    para('你与守卫依次掷骰，倒地会损失行动时间，不会直接失败。',x,y+108,w,18,COLORS.muted);
    actionButtons(last.actions,a,y+256,'combat:',s=>selectFieldAction({label:s.label},s,null,current,current));
  }
}
function paint(now) {
  lastTokenStrip=null;
  if(!r||r.lost||r.gl?.isContextLost()) { hits=[]; inputReady=false; hitCoordSpace='logical'; lastNarrowBoardLayout=null; syncCanvasTouchAction(); return; }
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
  if(entry?.poolPreview&&dialog?.kind==='home') {
    lastWorldHotspots=[]; lastRenderedSceneObjects=[];
    lastRecentClueLayout=null; lastConfrontationCardLayout=null;
  } else if(last && (last.rawV03?.region || !last.run)) {
    renderView=dialog?.kind==='v04-scene'
      ? buildPlaybackBackdropView(last,dialog,{priorBackdrop:dialog.backdropSnapshot??null})
      : last;
    if(renderView===last && last.phase==='explore') renderView={...last,fieldOptionsByTarget:liveFieldOptions()};
    world=drawScene(r,SCENE,renderView,item,now,worldHover,SAFE_SCENE,settings)??[];
    lastWorldHotspots=world;
    lastRenderedSceneObjects=Array.isArray(world.renderedObjects)
      ? world.renderedObjects
      : renderedSceneObjects(SAFE_SCENE,renderView,item);
    const activeRadialTarget=!dialog&&last.phase==='explore'&&radial
      ?world.find(h=>h.id===radial.targetId)??null
      :null;
    if(radial&&!dialog&&!activeRadialTarget) { radial=null; }
    if(last.phase==='explore'&&!dialog&&!activeRadialTarget) {
      for(const obj of world) bind({...obj,id:'scene:'+obj.id,label:obj.label,kind:'scene',hidden:obj.mode==='hidden',run:()=>clickFieldTarget(obj)});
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
        suppressRecentClue:sceneActive||isFieldList(dialog),
        isMobileLandscape,
        viewportCssScale,
        sceneOverlayOwnsLeftPortrait:(sceneActive||dialog?.kind==='field-choices')&&!portraitGuard,
      },activeRadialTarget?null:bind,now);
      if((entry?.fieldRound||last.run?.fixedField)&&!dialog&&!activeRadialTarget&&last.phase==='explore') {
        const exit=last.actions.find(a=>a.entry==='case');
        const info=last.rawV03.blockedResolution??(last.rawV03.focused?'调查对象 · '+last.rawV03.focused.label:'');
        if(info) {
          r.rect(340,80,540,40,COLORS.paper,.9);
          r.text(info,350,90,tOptions(15,COLORS.cream,600,{maxWidth:515}));
        }
        if(exit) button(RECT(895,80,180,40),exit.label,'field:exit',
          ()=>selectFieldAction({label:exit.label,description:'确认结束调查？本案将以未送还结束。'},exit),
          {disabled:exit.disabled});
      }
      lastRecentClueLayout=hudOut?.recentClue??null;
      if(renderView?.confrontation?.visibleInScene&&!sceneActive) {
        const exRev=resolveExchangeRevision(renderView);
        const canReplayExchange=Boolean(
          renderView.confrontation.hasExchange &&
          exRev!=null &&
          resolveReviewableScene(exRev,{expectedCaseIndex:renderView.caseIndex,expectedRunNumber:renderView.runNumber})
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
    if(!dialog && !hudHidden && last.runTokens) lastTokenStrip=drawV04TokenStrip(r,last.runTokens);
    if(activeRadialTarget) {
      const ringBounds=isMobileLandscape?vpBounds:SCENE;
      const project=box=>{
        if(!isMobileLandscape) return box;
        const p=r.logicalToViewportCss(box.x,box.y);
        const end=r.logicalToViewportCss(box.x+box.w,box.y+box.h);
        return RECT(p.x,p.y,end.x-p.x,end.y-p.y);
      };
      if(isMobileLandscape||portraitGuard) {
        r.setProjection('viewport');
        hitCoordSpace='viewport';
      }
      hits=[];
      if(portraitGuard) drawMobilePortraitRotateOverlay(r,vpBounds,null,bind);
      else {
        bind({...ringBounds,id:'radial:dismiss',label:'关闭菜单',hidden:true,tabSkip:true,run:closeRadial});
        for(const obj of world) {
          bind({...obj,...project(obj),hitRects:obj.hitRects?.map(project),id:'scene:'+obj.id,label:obj.label,
            kind:'scene',hidden:obj.mode==='hidden',tabSkip:true,
            run:()=>obj.id===activeRadialTarget.id?closeRadial():clickFieldTarget(obj)});
        }
        drawActionRing(r,{...activeRadialTarget,...project(activeRadialTarget)},ringBounds,isMobileLandscape,
          {hover,focus:keyboard},bind,category=>openFieldChoices(activeRadialTarget,category));
      }
    }
    if(!dialog&&(last.phase!=='explore'||last.campaignStatus==='falseEnding')) dialog=phaseDialog();
  }
  if(dialog) {
    const vpOverlay=useViewportOverlayFor(dialog);
    if(vpOverlay) {
      r.setProjection('viewport');
      hitCoordSpace='viewport';
    }
    popup(dialog,world,vpOverlay?activeViewportBounds():SCENE);
    const suppressMainMenu=isFieldList(dialog)||saveDialogKinds.has(dialog.kind)||
      ['home','run-panel','settings','abandon','v03-loading','v03-unavailable','v03-corrupt-save','expanded-map','tool-choice','pair-match-picker','rearrange-box','v03-transition-preview','v03-reports-ledger','v04-scene','recent-clue-full','v04-false-ending'].includes(dialog.kind) ||
      (dialog.kind==='journal'&&last?.isV04&&last?.investigation?.version===1) ||
      (last?.isV03&&dialog.confirmMode==='pickup') ||
      (last?.isV04Campaign&&dialog.kind==='resupply') ||
      (last?.isV03&&['complete','failed'].includes(dialog.kind));
    if(!hudHidden&&!suppressMainMenu) {
      if(vpOverlay) { r.setProjection('logical'); hitCoordSpace='logical'; }
      drawMainMenu(r,{...ui,hover:hover??keyboard},bind);
    }
  }
  const fieldOverlay=dialog?.kind==='result' || dialog?.kind==='inspect' ||
    (dialog?.kind==='v04-scene'&&!isMobilePortraitGuardActive());
  if(last?.runTokens && !hudHidden && fieldOverlay) {
    const restoreViewport=hitCoordSpace==='viewport';
    if(restoreViewport) r.setProjection('logical');
    lastTokenStrip=drawV04TokenStrip(r,last.runTokens);
    if(restoreViewport) r.setProjection('viewport');
  }
  if(keyboard&&!hits.some(h=>h.id===keyboard)) keyboard=null;
  const focus=keyboard&&hits.find(h=>h.id===keyboard);
  if(focus&&!focus.hidden) oRect(focus,COLORS.cream,2);
  r.end();
  syncCanvasTouchAction();
  inputReady=!r.lost&&!r.gl?.isContextLost();
  if(saveDialogKinds.has(dialog?.kind)) {
    const accessible=[dialog.title,dialog.text,...hits.map(h=>h.label)].join(' · ');
    if(canvas.getAttribute('aria-label')!==accessible) canvas.setAttribute('aria-label',accessible);
  } else if(entry&&(dialog?.kind==='home'||(entry.poolPreview&&dialog?.kind==='run-panel'))) {
    const summary=dialog.replay?replayPrompt(dialog.replay):slotProgress();
    const accessible=[entry.label,summary,dialog.error,...hits.map(h=>h.label)].filter(Boolean).join(' · ');
    if(canvas.getAttribute('aria-label')!==accessible) canvas.setAttribute('aria-label',accessible);
  } else if(last?.isV03) {
    const ariaParts=[last.title||'异世界召唤？禁止！',last.area?.name||last.position||''];
    if(dialog?.kind==='v03-transition-preview') ariaParts.push('关间转场预览与确认窗口');
    else if(dialog?.kind==='v03-reports-ledger') ariaParts.push('连关案卷与历史证据窗口');
    else if(dialog?.kind==='complete'||dialog?.kind==='failed') ariaParts.push(last.settlement?.isCampaignFinished?'连关收官结案报告':'结案报告与转场选择');
    else if(dialog?.kind==='confirm'&&dialog.confirmMode==='pickup') ariaParts.push('手提箱拾取预览确认窗口');
    else if(dialog?.kind==='pair-match-picker') ariaParts.push('双点取样配对窗口');
    else if(dialog?.kind==='rearrange-box') ariaParts.push('手提箱排格整理窗口');
    else if(dialog?.kind==='confirm') ariaParts.push('行动确认窗口');
    else if(dialog?.kind==='field-choices') ariaParts.push('现场行动选择');
    else if(dialog?.kind==='field-records') ariaParts.push('案卷现场记录');
    else if(dialog?.kind==='v04-scene') ariaParts.push('调查现场短拍播放');
    else if(dialog?.kind==='v04-false-ending') {
      const ending=last.falseEnding;
      if(ending?.presentation) {
        ariaParts.push(ending.description,...(ending.credits??[]));
        if(ending.presentation==='home'&&last.truth?.milestones?.trueEndingCompleted) ariaParts.push('真结局已完成');
      } else ariaParts.push(ending?.title,ending?.lastRoundText);
    }
    else if(dialog?.kind==='journal') ariaParts.push(last?.investigation?.version===1?'调查线索板':'调查案卷');
    if(lastTokenStrip) {
      const recorded=last.runTokens.slots.filter(slot=>slot.lit);
      ariaParts.push(`本轮信物 ${recorded.length}/${last.runTokens.slots.length}`,...recorded.map(slot=>slot.label));
    }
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
  if(isFieldList(dialog) && lastFieldListLayout) {
    const {viewport,maxScroll}=lastFieldListLayout;
    const rows=lastFieldListLayout.rows.filter(row=>!row.option.redacted);
    const controls=visible.filter(h=>h.id==='field:back'||h.id==='field:close').map(h=>h.id);
    const ids=[...controls,...rows.map(row=>'field:option:'+row.option.key)];
    const old=ids.indexOf(keyboard);
    const next=old<0?(dir===1?0:ids.length-1):(old+dir+ids.length)%ids.length;
    const row=rows[next-controls.length];
    if(row) {
      const y=dialog.scrollY;
      if(row.top<y || row.top+row.h>y+viewport.h) {
        const top=row.top<y||row.h>viewport.h ? row.top : row.top+row.h-viewport.h+8;
        dialog.scrollY=Math.min(top,maxScroll);
      }
    }
    keyboard=ids[next]; hover=null; queue();
    return;
  }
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
    const selectedTool=boxItems.find(it=>it.instanceId===item);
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
    const v03Debug=last?.isV03&&!(entry?.poolPreview&&dialog?.kind==='home')?{
      mode:last.routeKind||'v03',
      isV04:!!last.isV04,
      isV04Campaign:!!last.isV04Campaign,
      saveKey:SAVE_KEY,
      v03Status,
      caseId:last.caseId??null,
      caseIndex:last.caseIndex??0,
      totalCaseCount:last.totalCaseCount??null,
      runNumber:last.runNumber??null,
      campaignId:last.campaignId??null,
      campaignProfile:last.campaignProfile??null,
      campaignStatus:last.campaignStatus??null,
      falseEnding:last.falseEnding??null,
      ...(last.runTokens ? {runTokens:last.runTokens} : {}),
      tokenStrip:lastTokenStrip??null,
      nextCaseTitle:last.nextCaseTitle??null,
      supplyPoints:last.supplyPoints??null,
      scoreTotal:last.scoreTotal??null,
      truth:last.truth??null,
      reportsCount:last.reports?.length??0,
      lastTransition:last.lastTransition??null,
      profile:last.profile??null,
      configId:last.configId??null,
      firstEntrance:last.firstEntrance??null,
      revision:last.revision??0,
      position:last.position,
      areaDescription:last.area?.description??null,
      elapsed:last.elapsed,
      ...(last.parTime!=null && dialog?.kind!=='v03-reports-ledger' ? {parTime:last.parTime} : {}),
      timeLimit:last.timeLimit,
      phase:last.phase,
      identityConfirmed:last.v03Identity?.confirmed??false,
      verifiedSources:last.v03Identity?.verifiedSources??[],
      cameraUsesLeft:selectedTool?.usesLeft??null,
      cameraMaxUses:selectedTool?.maxUses??null,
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
      confirmMode:dialog?.kind==='confirm'?dialog.confirmMode:null,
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
        projectedSupplyPoints:activeTransitionPreview.supplyPointsAfter??((last.supplyPoints??0)+activeTransitionPreview.supplyPoints),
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
      canReplaySettlement:last.phase==='complete'&&!!resolveReviewableScene(last.revision,{expectedCaseIndex:last.caseIndex,expectedRunNumber:last.runNumber}),
      canReplayExchange:Boolean(
        resolveExchangeRevision()!=null &&
        resolveExchangeRevision()!==last.revision
      ),
      campaignHubLayout:last.isV04Campaign&&(last.campaignStatus==='resupply'||last.campaignStatus==='finished')
        ? v04CampaignHubLayout(SCENE,last)
        : null,
      settlementLayout:last.settlement
        ? (last.isV04
          ? v04SettlementLayout(SCENE,{
              transitionActions:last.settlement.transitionActions,
              resultOnly:last.settlement.resultOnly,
              handoverSteps:last.settlement.handoverSteps,
              readingScale:reportReadingScale(),handoverPage:dialog?.handoverPage,measure:r.measure,
              notes:last.settlement.notes,
              canReplayScene:last.phase==='complete'&&!!resolveReviewableScene(last.revision,{expectedCaseIndex:last.caseIndex,expectedRunNumber:last.runNumber}),
              canReplayExchange:Boolean(
                last.phase==='complete' &&
                resolveExchangeRevision()!=null &&
                resolveExchangeRevision()!==last.revision
              ),
              isCampaign:!!last.isV04Campaign,
              reportsCount:last.reports?.length??0,
              flashbacks:last.truth?.flashbacks??[],
            })
          : settlementLayout(SCENE,last.settlement.transitionActions,{reportsCount:last.reports?.length??0,resultOnly:last.settlement.resultOnly}))
        : null,
    }:{
      mode:entry ? 'slot' : 'menu',
      isV04:false,
      isV04Campaign:isV04CampaignRoute,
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
    const activeSceneAnchor=activeSceneSnap&&usesSceneAnchor(activeSceneSnap)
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
    const activeRecentClueText=dialog?.kind==='v04-scene'
      ? null
      : last?.notice;
    const activeRecentClue=activeRecentClueText&&!hudHidden&&dialog?.kind!=='home'
      ? computeRecentClueLayout(
          activeRecentClueText,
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
        exchangePending:last.confrontation.exchangePending,
        silverAndContractPending:last.confrontation.silverAndContractPending,
        replayExchangeLabel:last.confrontation.replayExchangeLabel??null,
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
        exchangePending:Boolean(last?.confrontation?.exchangePending),
        silverAndContractPending:Boolean(last?.confrontation?.silverAndContractPending),
        replayExchangeLabel:last?.confrontation?.replayExchangeLabel??null,
      },
      canvasTouchAction:typeof getComputedStyle==='function'&&canvas?getComputedStyle(canvas).touchAction:null,
      renderProjection:proj,
      settings:{...settings},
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
        selectedCardText:activeBoardLayout.selectedCardText??null,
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
        canReplay:activeBoardModel.evidenceReviews.has(activeBoardLayout.selectedCard?.id),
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
const dialogueAdvanceId='scene-play:advance';
// Dialogue uses canvas CSS coordinates even in the letterbox. Other gestures use the hit projection.
function pointerGesturePoint(e) {
  return dialog?.kind==='v04-scene' ? r.toViewport(e) : toActivePoint(e);
}
canvas.addEventListener('pointerdown',e=>{
  if(!inputAllowed()||isMobilePortraitGuardActive()||!(e.button===0||e.pointerType==='touch')) return;
  const pt=pointerGesturePoint(e);
  const hitId=dialog?.kind==='v04-scene' && pt ? dialogueAdvanceId : pick(pt)?.id;
  const blocked=recentlyClosedDialogue && performance.now()<recentlyClosedDialogue.until &&
    Math.hypot(e.clientX-recentlyClosedDialogue.x,e.clientY-recentlyClosedDialogue.y)<20;
  let zone=null;
  if(isFieldList(dialog) && pointInBox(pt,lastFieldListLayout?.viewport)) zone='field';
  else if(isNarrowClueBoardActive()) {
    if(pointInBox(pt,lastNarrowBoardLayout.cardViewport)&&lastNarrowBoardLayout.cardMaxScroll>0) zone='cards';
    else if(pointInBox(pt,lastNarrowBoardLayout.detailViewport)&&lastNarrowBoardLayout.detailMaxScroll>0) zone='detail';
  }
  const res=handleNarrowBoardPointerDown(narrowPointerState,{
    pointerId:e.pointerId,pt,hitId:blocked?null:hitId,zone,isPrimary:e.isPrimary!==false,
  });
  // A tap that starts while typing can only reveal, even if the page fills before release.
  if(res.started&&narrowPointerState.gesture.startHitId===dialogueAdvanceId) {
    const snap=getSceneBeatSnapshot(dialog,performance.now(),scenePlaybackOptions(dialog));
    narrowPointerState.gesture.revealOnly=!snap.pageFullyRevealed;
  }
  if(res.multiTouch) hover=null;
});
canvas.addEventListener('pointermove',e=>{
  if(!inputAllowed()||isMobilePortraitGuardActive()){ hover=null; canvas.style.cursor='default'; return; }
  if(e.pointerType==='mouse'&&(e.buttons&1)===0&&narrowPointerState.gesture?.pointerId===e.pointerId) {
    handleNarrowBoardPointerCancel(narrowPointerState,{pointerId:e.pointerId});
  }
  const pt=pointerGesturePoint(e);
  const res=handleNarrowBoardPointerMove(narrowPointerState,{pointerId:e.pointerId,pt});
  if(res.handled) {
    if(res.scrolled) {
      if(res.scrollZone==='field') scrollFieldList(res.scrollDeltaY);
      else scrollNarrowBoard(res.scrollZone,res.scrollDeltaY);
    }
    hover=null;
    canvas.style.cursor='default';
    return;
  }
  // Hover still refers to the drawn bubble, in the renderer's hit coordinates.
  const h=pick(dialog?.kind==='v04-scene'?toActivePoint(e):pt);
  hover=h?.hidden?null:h?.id??null;
  canvas.style.cursor=!hover?'default':h?.disabled?'not-allowed':'pointer';
});
function cancelCanvasPointer(e) {
  hover=null;
  canvas.style.cursor='default';
  handleNarrowBoardPointerCancel(narrowPointerState,{pointerId:e.pointerId});
}
canvas.addEventListener('pointerleave',cancelCanvasPointer);
canvas.addEventListener('pointercancel',cancelCanvasPointer);
canvas.addEventListener('pointerup',e=>{
  if(!(e.button===0||e.pointerType==='touch')) return;
  if(!inputAllowed()||isMobilePortraitGuardActive()) {
    handleNarrowBoardPointerCancel(narrowPointerState,{pointerId:e.pointerId});
    return;
  }
  const wasDialogue=dialog?.kind==='v04-scene';
  const pt=pointerGesturePoint(e);
  const endHit=wasDialogue ? null : pick(pt);
  const revealOnly=narrowPointerState.gesture?.revealOnly;
  const endActionId=wasDialogue && pt ? dialogueAdvanceId : endHit?.id;
  const res=handleNarrowBoardPointerUp(narrowPointerState,{pointerId:e.pointerId,pt,endHitId:endActionId});
  if(!res.allowClick) return;
  canvas.focus({preventScroll:true});
  if(wasDialogue) handleSceneAdvance(dialog,revealOnly?'reveal':'step','pointer');
  else fire(endHit);
  if(wasDialogue&&dialog?.kind!=='v04-scene') {
    recentlyClosedDialogue={x:e.clientX,y:e.clientY,until:performance.now()+320};
  }
});
canvas.addEventListener('wheel',e=>{
  if(!inputAllowed()||isMobilePortraitGuardActive()) return;
  if(isFieldList(dialog) && pointInBox(toActivePoint(e),lastFieldListLayout?.viewport)) {
    e.preventDefault();
    scrollFieldList(e.deltaY/(r.getProjection().scaleY||1));
    return;
  }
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
  if(dialog?.kind==='v04-scene') {
    if(e.defaultPrevented||e.ctrlKey||e.metaKey||e.altKey||e.repeat||e.isComposing||e.keyCode===229) return;
    if(e.target?.isContentEditable||e.target?.closest?.('input, textarea, select')) return;
    if(e.shiftKey&&e.key!=='Tab') return;
    // These commands are suspended during playback, including as advance keys.
    if(['h','m','g'].includes(e.key.toLowerCase())) return;
    const printable=[...e.key].length===1;
    const ordinary=printable ||
      ['Enter','ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Backspace','Delete','Insert','Home','End','PageUp','PageDown'].includes(e.key);
    if(!ordinary&&e.key!=='Tab'&&e.key!=='Escape') return;
    e.preventDefault();
    if(isMobilePortraitGuardActive()) return;
    if(e.key==='Tab') keyStep(e.shiftKey?-1:1);
    else if(e.key==='Escape') dismiss();
    else handleSceneAdvance(dialog,'step','keyboard');
    return;
  }
  if(isMobilePortraitGuardActive()) { e.preventDefault(); return; }
  const k=e.key.toLowerCase();
  const inSaveDialog=saveDialogKinds.has(dialog?.kind);
  if((inSaveDialog||dialog?.kind==='home') && (e.ctrlKey||e.metaKey||e.altKey||e.isComposing||e.keyCode===229)) return;
  const blockBgShortcuts=isFieldList(dialog)||dialog?.kind==='recent-clue-full'||!!dialog?.replay||inSaveDialog;
  if(!blockBgShortcuts&&k==='h'&&!e.repeat&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
    hudHidden=!hudHidden; hits=[]; clearFocus(); canvas.style.cursor='default'; queue();
  } else if(!blockBgShortcuts&&k==='m'&&!e.repeat&&!e.ctrlKey&&!e.metaKey&&!e.altKey)openMenu();
  else if(!blockBgShortcuts&&k==='g'&&last?.isV03&&last.phase==='explore'&&!e.repeat&&!e.ctrlKey&&!e.metaKey&&!e.altKey) {
    if(dialog?.kind==='expanded-map') change(null);
    else if(!dialog) change({kind:'expanded-map',...captureSourceMeta()});
  }
  else if(isFieldList(dialog)&&['ArrowDown','ArrowUp','PageDown','PageUp'].includes(e.key)) {
    e.preventDefault();
    scrollFieldList((e.key.startsWith('Page')?160:48)*(e.key.endsWith('Down')?1:-1));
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
  else if(inSaveDialog && ['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key)) {
    e.preventDefault(); keyStep(['ArrowUp','ArrowLeft'].includes(e.key)?-1:1);
  }
  else if(e.key==='Tab'){e.preventDefault();keyStep(e.shiftKey?-1:1);}
  else if(e.key==='Enter'||e.key===' '){
    if(e.repeat){e.preventDefault();return;}
    const h=hits.find(k=>k.id===keyboard);
    if(h){e.preventDefault();fire(h);}
  }
  else if(e.key==='Escape')dismiss();
});
canvas.addEventListener('webglcontextlost',()=>{invalidateNarrowBoardPointer(narrowPointerState);lastNarrowBoardLayout=null;syncCanvasTouchAction();inputReady=false;hits=[];clearFocus();canvas.style.cursor='default';});

const saveDialogKinds=new Set(['active-switch','legacy-reset','save-conflict','save-failed']);
const ownsActive=()=>Boolean(entry && saveOverview?.data?.active?.key===entrySaveKey(entry));
const currentReplaySeed=()=>state ? entry.session.replaySeed?.(state)??0 : 0;

function showSaveConflict(back=null) {
  change({kind:'save-conflict',title:'进度已在其他窗口更新',text:'请重新读取当前对局。',
    back,focusId:'save-reload'});
}
function showSaveFailure(title,text,back) {
  change({kind:'save-failed',title,text:text||'保存失败，原对局仍可继续。',back,focusId:'save-reload'});
}
function showLegacyReset(current,renewScope=false) {
  const pending=current.purge && !renewScope;
  const text=renewScope?'旧进度已变化。确认后将清空当前检测到的旧游戏进度，设置会保留。':
    pending?'上次清理未完成。可以继续清理已确认的旧进度，设置会保留。':
    '每次只保留一个进行中的对局。开始前将清空本游戏的旧进度，设置会保留。';
  change({kind:'legacy-reset',current,renewScope,title:'存档规则已更新',text,
    confirmLabel:pending?'继续清理旧进度':'清空旧进度并开始',
    back:{kind:'home',legacyBlocked:true},focusId:'save-cancel'});
}
function handleStartOutcome(res,back,start,approval) {
  if(res.status==='active-blocked') {
    change({kind:'active-switch',current:res.current,start,back,focusId:'save-cancel',
      title:'已有进行中的对局',text:'当前：'+activeEntry(res.current).label+'\n切换将放弃当前对局的未结算进度。'});
  } else if(res.status==='cleanup-required') {
    showLegacyReset(activeSaves.inspect());
  } else if(approval!==undefined && res.status!=='ok') {
    if(res.status.startsWith('conflict-')) showSaveConflict(back);
    else showSaveFailure('未能切换新对局',res.error??res.reason?.text,back);
  } else return false;
  return true;
}

function resumeCurrent(current) {
  runV03SlotOp(async ()=>{
    const live=activeSaves.inspect();
    const owner=activeEntry(live);
    if(!owner || live.raw!==current.raw) { showSaveConflict(dialog); return; }
    if(entry && entrySaveKey(entry)===entrySaveKey(owner)) {
      await readSlotEntry(live.data.revision);
      return;
    }
    const url=new URL(entryURL(location,owner));
    url.hash='resume-'+live.data.revision+(owner.alternate?'-prototype':'');
    location.assign(url.href);
  });
}

function openTrials() { toMenu(); }

async function readSlotEntry(wantedRevision=null,openPreviewRoom=false) {
  const overview=activeSaves.inspect();
  saveOverview=overview;
  state=null; last=null; homeMode=null; v03HasVerifiedSave=false; slotEntry=null;
  item=null; radial=null; hudHidden=false;
  sessionScenes.clear(); sessionExchangeRevisions.clear();
  if(overview.status) {
    saveAvailable=false;
    change({kind:'home',error:overview.error});
    return;
  }
  if(overview.purge || overview.legacy.length) { showLegacyReset(overview); return; }
  if(!activeSlot) { change({kind:'home',error:route.error}); return; }
  const boot=await v03Slot.boot();
  slotEntry=boot;
  if(boot.status==='cleanup-required') { showLegacyReset(activeSaves.inspect()); return; }
  saveOverview=boot.current??overview;
  v03HasVerifiedSave=boot.status==='ok'&&boot.hasVerifiedSave;
  homeMode=boot.homeMode??null;
  state=v03HasVerifiedSave?boot.state:null;
  last=boot.status==='ok'&&(v03HasVerifiedSave||entry.room)?adaptContractView(boot.rawView):null;
  v03Status=boot.status==='ok'?'ready':boot.status;
  saveAvailable=boot.status==='ok';
  if(wantedRevision!==null) {
    if(!ownsActive() || saveOverview.data.revision!==wantedRevision) { showSaveConflict(); return; }
    if(!v03HasVerifiedSave) { change({kind:'home',error:boot.error}); return; }
    if(homeMode==='saved') { await continueRun(); return; }
    const live=activeSaves.inspect();
    if(live.raw!==saveOverview.raw) { showSaveConflict(); return; }
    change(phaseDialog());
    return;
  }
  if(boot.status==='ok' && entry.room && (entry.poolPreview
    ? openPreviewRoom && !ownsActive() : !activeEntry(saveOverview))) {
    change(phaseDialog());
    return;
  }
  change({kind:'home',error:boot.error});
}

function submitRun(actionId,args,current,approval) {
  const snap=pickSourceMeta(current)??captureSourceMeta();
  runV03SlotOp(async()=>{
    const command={type:'run',actionId,args,revision:snap.sourceRevision};
    const res=v03HasVerifiedSave
      ? await v03Slot.commitCommand({...snap,approval,buildCommand:()=>command})
      : await v03Slot.resetRun({seed:{firstCommand:command},approval});
    if(handleStartOutcome(res,current,token=>submitRun(actionId,args,current,token),approval)) return;
    if(res.status.startsWith('conflict-')) { applyV03ConflictOutcome(res); return; }
    if(res.status!=='ok') {
      change({...current,error:res.error??res.reason?.text??'本次操作未能保存。'});
      return;
    }
    state=res.state;
    saveOverview=activeSlot.current();
    v03HasVerifiedSave=true;
    v03Status='ready'; saveAvailable=true; homeMode=null;
    const fixedTransition=entry.fieldRound||last.run?.fixedField||res.rawView.run.fixedField;
    last=adaptContractView(res.rawView);
    item=null; hudHidden=false;
    if((actionId==='launch'||(fixedTransition&&['advance','swap'].includes(actionId))) && state.phase==='field') {
      sessionScenes.clear();
      sessionExchangeRevisions.clear();
    }
    const panel=phaseDialog();
    const message=res.dispatchResult?.message;
    change(panel && message ? {...panel,error:message} : panel);
  });
}
function drawRunPanel(current) {
  const run=last.run;
  const room=run.phase==='room', supply=run.phase==='supply', settled=run.phase==='settlement';
  const editing=current.transfer;
  const swap=(run.phase==='between'||supply)&&!current.confirmAdvance&&!current.confirmReturn&&!editing?run.swap:null;
  const failure=entry.fieldRound?'本轮调查未完成':'行动时间耗尽';
  const title=room?entry.label:supply?'管理局补给':settled?(run.failed?failure:'本轮出征完成'):'关间交接';
  const bounds=RECT(310,108,820,580);
  panel(bounds,editing?'整理随行支给':swap&&current.swapOpen?'更换下一关':title,room?(entry.poolPreview?'独立试玩 · 共五关':'出发准备'):`本轮出征 · 第 ${run.stage} / ${run.count} 关`,false);
  const x=bounds.x+38,y=bounds.y+104,w=bounds.w-76;
  const showReport=(report,i)=>{
    const {solution,elapsed,total}=report.breakdown??{};
    const {speaker,quote}=report.outcome??{};
    const line=entry.fieldRound&&speaker&&quote?speaker+'：'+quote:quote;
    const text=[solution,line,report.outcome?.result,...(report.handoverSteps??[]),
      ...(report.notes??[]),`用时 ${elapsed??'—'}　得分 ${total??'—'}`].filter(Boolean).join('\n');
    change({kind:'recent-clue-full',title:`第 ${i+1} 关成果`,text,scrollY:0,returnDialog:current,returnLabel:'返回'});
  };
  const control=(id,label,left,top,act,disabled=false,width=265)=>
    button(RECT(x+left,y+top,width,46),label,'run-'+id,act,{disabled});
  const send=(id,args={})=>submitRun(id,args,current);
  function describeReturn(manifest,preview) {
    const {keep,exchange,refills,supplyPoints}=manifest;
    const title=(room||settled?'通关归局':'中途补给')+(preview?'预览':'收据');
    const bonus=run.reportPoints==null?'':'　结案补给 +'+run.reportPoints;
    const total=preview?run.points+supplyPoints+(run.reportPoints??0):
      room?run.lastSettlement.supplyPoints:run.points;
    const summary=title+'　物品兑换 +'+supplyPoints+bonus+(room?'　上轮共 ':'　本轮共 ')+total+' 补给点';
    const details=[
      '交回异界物　'+(exchange.map(i=>i.label+' +'+i.points+' 点').join('、')||'无'),
      '保留支给　'+(keep.map(i=>i.label).join('、')||'无'),
      '补满次数　'+(refills.map(i=>i.label+' '+i.from+'→'+i.to).join('、')||'无'),
    ].join('\n');
    const show=()=>change({kind:'recent-clue-full',title,
      text:summary+'\n'+details,scrollY:0,returnDialog:current,returnLabel:'返回'});
    return {summary,details,show};
  }
  function drawReturn(manifest,top,preview) {
    const {summary,details,show}=describeReturn(manifest,preview);
    para(summary,x,y+top,w,18,COLORS.brass);
    r.text(details,x,y+top+30,tOptions(17,COLORS.cream,500,{maxWidth:w,lineHeight:24,maxLines:3}));
    control('return-details','查看完整清单',0,top+108,show);
    para('补给点仅限本轮，不计入局外货币。',x+285,y+top+118,w-285,17);
  }
  function returnControls(id,label) {
    if(current.confirmReturn===id) {
      control(id+'-ok','确认'+label,0,364,()=>send(id));
      control(id+'-cancel','取消',285,364,()=>change({...current,confirmReturn:null,error:null}));
    } else control(id,label,285,364,()=>change({...current,confirmReturn:id,error:null}));
  }
  if(editing) {
    const returning=current.confirmReturn==='resupply';
    const page=current.capacityPage,rows=run.capacity;
    const update=patch=>change({...current,error:null,...patch});
    para('点选随行支给寄存，或点选寄存件取回。再次点选可撤销。',x,y,w,19);
    para(returning?'确认后按清单回局补给，寄存件也会补满。':'出发保留剩余次数。寄存件可在关间取回，归局一并结算。',x,y+30,w,17,COLORS.brass);
    rows.slice(page*8,page*8+8).forEach(({instanceId:id,label,stored,usesLeft,maxUses,width,height},i)=>{
      const active=editing.includes(id);
      const status=active?(stored?'取回':'寄存'):(stored?'已存':'随行');
      const count=maxUses===null?'':' '+usesLeft+'/'+maxUses;
      const rect=RECT(x+(i%2)*378,y+66+Math.floor(i/2)*54,366,46);
      button(rect,(active?'✓ ':'')+status+' · '+label+count+' · '+width+'×'+height,'run-capacity-item:'+id,
        ()=>update({transfer:active?editing.filter(k=>k!==id):[...editing,id]}),{chosen:active});
    });
    if(page>0) control('capacity-prev','上一页',0,290,()=>update({capacityPage:page-1}),false,155);
    if((page+1)*8<rows.length) control('capacity-next','下一页',170,290,()=>update({capacityPage:page+1}),false,155);
    para('已选 '+editing.length+' 件',x+385,y+300,330,18);
    control('capacity-ok',returning?'确认调整并回局补给':'确认调整并出发',0,364,
      ()=>send(returning?'resupply':'advance',{transfer:editing}),!editing.length);
    control('capacity-cancel','取消',285,364,()=>update({transfer:null,confirmAdvance:false,confirmReturn:null}));
  } else if(swap&&current.swapOpen) {
    const {id,label,usesLeft,choices}=swap;
    const name=category=>category==='standard'?'标准':'异常';
    const selected=choices.find(c=>c.category===current.swapCategory&&!c.reason);
    para(label+'　剩余 '+usesLeft+' 次',x,y,w,20,COLORS.brass);
    if(selected) {
      const {category}=selected;
      para('消耗一次，随机换为'+name(category)+'关并立即出发？',x,y+68,w,22);
      control('swap-ok','确认使用并出发',0,300,()=>send('swap',{id,category}));
    } else {
      choices.forEach(({category,reason},i)=>{
        const top=60+i*104;
        control('swap-'+category,'换为'+name(category)+'关…',0,top,
          ()=>change({...current,swapCategory:category}),!!reason);
        if(reason) r.text(reason.text,x+285,y+top+8,tOptions(17,COLORS.muted,500,{maxWidth:w-285,lineHeight:24,maxLines:4}));
      });
    }
    control('swap-cancel','取消',285,300,()=>change({...current,swapOpen:false,swapCategory:null,error:null}));
  } else if(room||supply) {
    if(run.sharedInventory) {
      const receipt=supply?run.returnReceipt:run.lastSettlement?.round===run.round && run.lastSettlement.returnReceipt;
      para(room?'本轮共 '+run.count+' 关　　局外货币 '+run.wallet:'补给完成　　补给点 '+run.points,x,y,w);
      if(receipt) drawReturn(receipt,60,false);
      else para((run.count===2?'两关':'本轮')+'共用手提箱。直行保留物品和剩余次数，回局可交回异界物并补满支给。',x,y+62,w,18);
    } else if(entry.fieldRound) para(`本轮共 ${run.count} 关　　局外货币 ${run.wallet}。各案独立配备，物品不跨关。`,x,y,w);
    else para(room?`局外货币 ${run.wallet}　　支给额度 ${run.loadoutCost} / ${run.limit}`:
      `补给点 ${run.points}　　随行物品：${run.bag.map(i=>i.label).join('、')||'无'}`,x,y,w);
    const page=current.page??0,rows=run.equipment.slice(page*3,page*3+3);
    rows.forEach((g,i)=>{
      const top=75+i*76;
      const owned=run.bag.some(item=>item.instanceId===g.id);
      para(g.label+(g.unit?' · '+g.remaining+g.unit:''),x,y+top+3,254,20);
      if(room) {
        control('select-'+g.id,(g.selected?'撤下':'携带')+' · '+g.cost,255,top,()=>send('select',{id:g.id}),
          !g.selected&&run.loadoutCost+g.cost>run.limit,194);
        if(g.nextPrice!==null) control('upgrade-'+g.id,'提升 · '+g.nextPrice,470,top,()=>send('upgrade',{id:g.id}),g.nextPrice>run.wallet,195);
      } else if(owned && g.refundable) {
        control('refund-'+g.id,'撤回兑换 · 退 '+g.points+' 点',255,top,()=>send('refund',{id:g.id}));
      } else if(g.canStore) {
        control('store-'+g.id,'暂存管理局',255,top,()=>send('store',{id:g.id}));
      } else if(g.stored) {
        control('retrieve-'+g.id,'取回暂存支给',255,top,()=>send('retrieve',{id:g.id}));
      } else control('exchange-'+g.id,owned?'已携带':'兑换 · '+g.points,255,top,()=>send('exchange',{id:g.id}),owned||g.points>run.points);
    });
    if(page>0) control('prev','上一页',0,297,()=>change({...current,page:page-1}),false,160);
    if((page+1)*3<run.equipment.length) control('next','下一页',180,297,()=>change({...current,page:page+1}),false,160);
    // Do not put departure under the just-committed return confirmation.
    const settledReceipt=room && run.lastSettlement?.round===run.round && run.lastSettlement.returnReceipt;
    if(settledReceipt && !run.sharedInventory)
      control('return-details','查看上轮归局收据',285,280,describeReturn(settledReceipt,false).show);
    const departureLeft=settledReceipt||(supply&&run.sharedInventory)?285:0;
    control(room?'launch':'advance',room?(entry.poolPreview?'出发':'开始新一轮'):'整备完毕，出发',departureLeft,364,
      ()=>send(room?'launch':'advance'));
    if(room && run.lastSettlement?.reports.length) control('last-report','查看上轮结案记录',0,280,()=>{
      const text=run.lastSettlement.reports.map((report,i)=>
        '第 '+(i+1)+' 关 · '+(report.breakdown?.solution??'已送还')+' · '+(report.breakdown?.total??'—')+' 分').join('\n');
      change({kind:'recent-clue-full',title:'上轮结案记录',text,scrollY:0,returnDialog:current,returnLabel:'返回'});
    });
  } else {
    const reports=run.reports;
    const report=reports.at(-1);
    para(settled?`已完成 ${reports.length} 关　　局外货币 +${run.earned}`:
      `本关已完成　　用时 ${last.rawV03.elapsed}　　得分 ${report?.breakdown?.total??'—'}`,x,y,w,23);
    if(settled) {
      const showFailure=run.failed&&entry.fieldRound;
      const compact=reports.length>=3&&(run.returnPreview||showFailure);
      const size=compact?3:4, page=current.page??0, start=page*size;
      if(showFailure) para(last.rawV03.notice,x,y+(compact?198:reports.length===2?164:150),w,19);
      reports.slice(start,start+size).forEach((rep,i)=>control('report-'+i,
        `第 ${start+i+1} 关 · ${rep.breakdown?.solution??'已送还'} · ${rep.breakdown?.total??'—'} 分`,0,(compact?40:57)+i*49,
        ()=>showReport(rep,start+i),false,620));
      if(reports.length>size) control('reports',page?'上一页':'下一页',compact?635:0,compact?40:272,
        ()=>change({...current,page:page?0:1}),false,compact?109:265);
      if(run.returnPreview) {
        drawReturn(run.returnPreview,compact?198:184,true);
        returnControls('home','通关归局');
      } else control('home','确认并返回房间',0,364,()=>send('home'));
    } else {
      control('report','查看本关成果',0,130,()=>showReport(report,reports.length-1));
      if(entry.fieldRound) {
        if(run.sharedInventory) {
          const contents=run.bag.map(i=>i.label+(i.maxUses===null?'':' '+i.usesLeft+'/'+i.maxUses)).join('、')||'无';
          r.text('直行保留物品和剩余次数，新关重新调查。随身物品　'+contents,x,y+48,
            tOptions(17,COLORS.cream,500,{maxWidth:w,lineHeight:24,maxLines:3}));
          if(!current.confirmAdvance) drawReturn(run.returnPreview,190,true);
        } else para('进入下一关将开始独立调查，仅保留本轮结案记录。',x,y+68,w,19);
        if(current.confirmAdvance) {
          control('advance-ok','确认进入下一关',0,364,()=>send('advance'));
          control('advance-cancel','取消',285,364,()=>change({...current,confirmAdvance:false,error:null}));
        } else {
          if(!current.confirmReturn) control('advance',run.sharedInventory?'带物直行':'前往下一关',0,364,()=>change({...current,confirmAdvance:true}));
          if(run.sharedInventory) returnControls('resupply','回管理局补给');
        }
      } else {
        para('直行保留随身物品；回局上交异界物品，补充支给。',x,y+68,w,19);
        control('advance','带物直行',0,364,()=>send('advance'));
        control('resupply','回管理局补给',285,364,()=>send('resupply'));
      }
    }
  }
  if(swap&&!current.swapOpen) control('swap','换关 · '+swap.label+'（剩余 '+swap.usesLeft+' 次）',285,supply?238:130,
    ()=>change({...current,swapOpen:true,error:null}),false,w-285);
  if(run.capacity?.length&&!editing&&!current.swapOpen&&(supply||current.confirmAdvance||current.confirmReturn))
    control('capacity','寄存或取回支给…',supply?0:285,supply?238:130,
      ()=>change({...current,transfer:[],capacityPage:0,error:null}));
  control('trials','返回主菜单',570,364,openTrials,false,174);
  if(current.error) para(current.error,x,y+420,w,16,'#efb6a8');
}

function replayPrompt({layout}) {
  if(layout) return '确认以「'+layout+'」从头开始？';
  if(entry.poolPreview) return '放弃本轮，回到出发准备？已结算进度会保留。';
  return '确认重玩？本轮调查将从头开始。';
}

function openReplay(current,seed,id,layout) {
  const replay={seed,layout,trigger:'preview-'+id};
  if(entry.poolPreview) replay.expectedRaw=saveOverview.raw;
  change({...current,replay,focusId:'preview-replay-cancel'});
}

function cancelReplay(current) {
  const {replay,...home}=current;
  change({...home,focusId:replay.trigger});
}

function slotProgress() {
  if(!v03HasVerifiedSave) return entry.poolPreview && slotEntry?.status==='ok'?'未开始 · 共 5 关':'';
  if(ownsActive()) {
    if(last.run?.phase==='settlement') return '进行中 · 待确认结算';
    if(last.run) return last.run.phase==='room'?'进行中 · 出发准备':
      `进行中 · 第 ${last.run.stage} / ${last.run.count} 关`;
    return ['complete','failed'].includes(last.phase)?'进行中 · 待确认结果':'进行中';
  }
  if(last.run) return last.run.lastSettlement?'结案后记录 · 局外货币 '+last.run.wallet:'出发准备';
  if(last.campaignStatus==='abandoned')
    return '已记录真相碎片 '+(last.truth?.fragments?.length??0)+' 条';
  return '结案后记录';
}

function drawSlotEntry(current,vp) {
  const actions=[];
  const owner=activeEntry(saveOverview);
  const continuing=()=>resumeCurrent(saveOverview);
  const valid=slotEntry?.status==='ok'&&!current.legacyBlocked;
  const blank=valid&&!v03HasVerifiedSave;
  const archived=valid&&v03HasVerifiedSave&&!ownsActive();
  const replaySeed=currentReplaySeed();
  const report=saveOverview?.data?.records[entrySaveKey(entry)]?.report;
  if(owner) actions.push(['continue','继续当前对局 · '+owner.label,continuing]);
  if(valid && entry.room && !ownsActive())
    actions.push(['new','查看出发准备',()=>change(phaseDialog())]);
  if(archived && !entry.room && state?.status!=='abandoned')
    actions.push(['report','查看结案报告',()=>change(phaseDialog())]);
  if(archived && report) actions.push(['report','查看结案报告',()=>openArchivedReport(report,current)]);
  if(valid && v03HasVerifiedSave && !entry.campaign && !entry.room) {
    const id=archived?'new':'replay';
    actions.push([id,archived?'开始新一轮':'重玩',()=>openReplay(current,replaySeed,id)]);
  }
  if(valid && v03HasVerifiedSave && entry.poolPreview && ownsActive())
    actions.push(['replay','重玩',()=>openReplay(current,null,'replay')]);
  if(!entry.room && blank) actions.push(['new','开始调查',()=>reset(0,current)]);
  if(archived && entry.campaign && state?.status==='abandoned') {
    actions.push(['new','开始下一轮出征',()=>{
      const action=currentAction('transition-restart');
      if(action) commitV03(action,{label:action.label},{mode:'restart'},current);
    }]);
  }
  if((blank||archived) && entry.alternate) {
    const seed=replaySeed%2===0?1:0;
    const layout=seed?'证物换位版':'原版证物布局';
    actions.push(['alternate',layout,()=>archived?openReplay(current,seed,'alternate',layout):reset(seed,current)]);
  }
  actions.push(['retry','重新读取',retrySlotBoot],['menu','返回主菜单',toMenu]);
  const panelW=Math.min(790,vp.w-24), panelH=150+Math.ceil(actions.length/2)*56;
  const bounds=RECT((vp.w-panelW)/2,Math.max(6,(vp.h-panelH)/2),panelW,panelH);
  const x=bounds.x+26,y=bounds.y+92,w=bounds.w-52;
  r.rect(0,0,vp.w,vp.h,'#100e16',.72);
  panel(bounds,entry.label,entry.poolPreview?'共五关':'时空管理局／外勤档案',false);
  const text=current.replay ? replayPrompt(current.replay) :
    [slotProgress(),current.error||(owner&&!ownsActive()?'已有进行中的对局 · '+owner.label:'')].filter(Boolean).join(' · ');
  para(text,x,y,w,17,!current.replay&&current.error?'#efb6a8':COLORS.muted);
  const shown=current.replay ? [
    ['replay-cancel','取消',()=>cancelReplay(current)],
    ['replay-confirm','确认重玩',()=>entry.poolPreview?abandonRun(current,{replay:true}):reset(current.replay.seed,current)],
  ] : actions;
  const width=(w-12)/2;
  shown.forEach(([id,label,run],i)=>button(RECT(x+(i%2)*(width+12),y+54+Math.floor(i/2)*56,width,44),
    label,'preview-'+id,run,{quiet:current.replay?i===0:i>0,disabled:v03Busy}));
}

function openArchivedReport(raw,back) {
  const snapshot=v03Engine.loadV03Save(raw);
  if(!['finished','failed'].includes(snapshot?.status)) {
    showSaveFailure('无法读取结案报告','结案记录未通过核验。',back);
    return;
  }
  const report=v03Engine.v03View(snapshot);
  const text=(report.reports??[]).map(row=>[row.title,row.outcome?.result,
    row.breakdown?.total==null?null:'得分 '+row.breakdown.total].filter(Boolean).join(' · ')).join('\n');
  change({kind:'recent-clue-full',title:'出征结案报告',text:text||(report.phase==='failed'?'行动时间耗尽':'本轮已结案'),
    scrollY:0,returnDialog:back,returnLabel:'返回'});
}

function drawSaveDialog(current,vp) {
  const width=Math.min(700,vp.w-24), height=290;
  const bounds=RECT((vp.w-width)/2,Math.max(6,(vp.h-height)/2),width,height);
  const x=bounds.x+26,y=bounds.y+87,w=bounds.w-52;
  r.rect(0,0,vp.w,vp.h,'#100e16',.76);
  panel(bounds,current.title,undefined,false);
  para(current.text,x,y,w,17);
  const controls=[];
  if(current.kind==='active-switch') {
    controls.push(['continue','继续当前对局',()=>resumeCurrent(current.current)],
      ['confirm','放弃并开始新对局',()=>current.start(current.current.data.revision)]);
  } else if(current.kind==='legacy-reset') {
    controls.push(['confirm',current.confirmLabel,()=>runV03SlotOp(async ()=>{
      const res=await activeSaves.purgeLegacy(current.current,{renewScope:current.renewScope});
      if(res.status==='ok') await readSlotEntry();
      else if(res.status==='conflict-active') showSaveConflict(current.back);
      else if(res.status==='legacy-changed') showLegacyReset(res.current,true);
      else showSaveFailure('未能清空旧进度',res.error,current.back);
    },err=>showSaveFailure('未能清空旧进度',err.message,current.back))]);
  } else controls.push(['reload','重新读取',reloadSaveView]);
  controls.push(['cancel','取消',dismiss]);
  controls.forEach(([id,label,run],i)=>button(RECT(x,y+64+i*43,Math.min(w,420),38),label,'save-'+id,run,
    {quiet:id==='cancel',disabled:v03Busy}));
}

function reloadSaveView() {
  runV03SlotOp(async ()=>{
    const live=activeSaves.inspect();
    if(entry && ownsActive() && activeEntry(live) && live.data.active.key!==entrySaveKey(entry)) {
      toMenu();
      return;
    }
    await readSlotEntry();
  });
}

function drawEntryMenu(current,x,y,w) {
  const buttons=[];
  const choose=(id,label,run)=>buttons.push({id,label,run});
  const go=item=>location.assign(entryURL(location,item));
  const back=()=>change({kind:'home'});
  if(!current.page) {
    if(current.error) para(current.error,x,y+12,w,17,'#efb6a8');
    const owner=activeEntry(saveOverview);
    if(owner) choose('continue','继续当前对局 · '+owner.label,()=>resumeCurrent(saveOverview));
    choose('room',roomEntry.label,()=>go(roomEntry));
    const poolTrial=poolTrialEntryFor(new URL(location.href));
    if(poolTrial) choose(poolTrial.selector,poolTrial.label,()=>go(poolTrial));
    choose('cases','单案调查',()=>change({kind:'home',page:'cases',focusId:'entry-back'}));
    choose('campaign','四案出征',()=>change({kind:'home',page:'campaign',focusId:'entry-back'}));
    choose('settings','设置',()=>change({kind:'settings',returnTo:current}));
    if(current.error||current.legacyBlocked) choose('retry','重新读取',retrySlotBoot);
  } else {
    const owner=activeEntry(saveOverview);
    const rows=entries.filter(item=>Boolean(item.campaign)===(current.page==='campaign'));
    para(current.page==='campaign'?'选择出征性格':'选择案件',x,y+12,w,21);
    const offset=current.offset??0;
    const visible=rows.length>8 ? rows.slice(offset,offset+6) : rows;
    for(const item of visible) {
      const id=entrySaveKey(item);
      const suffix=owner && entrySaveKey(owner)===id ? ' · 进行中' :
        saveOverview?.data?.records[id] ? ' · 结案后记录' : '';
      choose(item.selector || 'prototype',item.label+suffix,()=>go(item));
    }
    if(offset>0) choose('prev','上一页',()=>change({...current,offset:offset-6,focusId:'entry-back'}));
    if(rows.length>8 && offset+6<rows.length) choose('next','下一页',()=>change({...current,offset:offset+6,focusId:'entry-back'}));
    choose('back','返回主菜单',back);
  }
  buttons.forEach(({id,label,run},i)=>button(RECT(x+(i%2)*345,y+78+Math.floor(i/2)*56,324,46),
    label,'entry-'+id,run,{quiet:i>0}));
}

window.addEventListener('storage',event=>{
  if(event.key!==ACTIVE_SAVE_KEY || v03Busy || saveDialogKinds.has(dialog?.kind) || dialog?.replay) return;
  const live=activeSaves.inspect();
  if(live.raw===saveOverview?.raw) return;
  if(!entry) {
    if(!live.status && !live.purge && !live.legacy.length) { saveOverview=live; queue(); }
    else retrySlotBoot();
  } else if(ownsActive() && dialog?.kind!=='home') showSaveConflict();
  else if(dialog?.kind==='home') retrySlotBoot();
});
runV03SlotOp(()=>readSlotEntry(resumeRevision));

if(r){canvas.focus({preventScroll:true});queue();}
