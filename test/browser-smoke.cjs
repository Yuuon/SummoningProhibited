const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const http = process.env.TEST_URL || 'http://127.0.0.1:8091/';
const storage='summoning-prototype-v01';
const settingsKey=storage+':settings';
const overlaps=(a,b)=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;
const center=h=>[h.x+h.w/2,h.y+h.h/2];
const inside=(a,b)=>a.x>=b.x&&a.y>=b.y&&a.x+a.w<=b.x+b.w&&a.y+a.h<=b.y+b.h;
const overlapPoint=(a,b)=>{
  const x1=Math.max(a.x,b.x), y1=Math.max(a.y,b.y);
  const x2=Math.min(a.x+a.w,b.x+b.w), y2=Math.min(a.y+a.h,b.y+b.h);
  assert.ok(x2>x1&&y2>y1,'expected overlapping rectangles');
  return [(x1+x2)/2,(y1+y2)/2];
};

async function geometry(page,name,args={}) {
  return page.evaluate(async({key,name,args})=>{
    const [{hotspots},{drawHud,SCENE,SAFE_SCENE,LAYOUT},{view,loadSave,createRun,saveKeyForProfile},
      {overlayBounds,mainMenuButton,radialMenuLayout,confirmLayout}]=await Promise.all([
        import('/scene-gl.mjs'),import('/hud-gl.mjs'),import('/game.mjs'),import('/ui-logic.mjs'),
      ]);
    const profile=new URL(location.href).searchParams.get('reform');
    const state=loadSave(localStorage.getItem(saveKeyForProfile(profile)))||createRun(0,0,profile);
    const v=view(state);
    if(name==='layout')return {scene:SCENE,safe:SAFE_SCENE,layout:LAYOUT};
    if(name==='targets')return hotspots(SAFE_SCENE,v,args.selectedItem);
    if(name==='hud'){
      const reader=new Proxy({}, {get:()=>()=>{}});
      const hits=[];
      drawHud(reader,v,{},h=>hits.push(h),0);
      return hits.map(({x,y,w,h,id,label})=>({x,y,w,h,id,label}));
    }
    if(name==='radial')return radialMenuLayout(args.target,args.actions??args.target.actions,SCENE);
    if(name==='confirm')return confirmLayout({target:args.target,eye:args.eye});
    if(name==='menu')return mainMenuButton(args.kind,args.id);
    return overlayBounds(args.kind,{target:args.target,eye:args.eye});
  },{key:storage,name,args});
}

function interact(page) {
  const tick=async()=>{
    await page.waitForTimeout(110);
    await page.waitForFunction(()=>window.__uiHitDebug?.().inputReady || (window.__qaLost && !window.__qaRestored));
  };
  const saved=()=>page.evaluate(async()=>{
    const {saveKeyForProfile}=await import('/game.mjs');
    return JSON.parse(localStorage.getItem(saveKeyForProfile(new URL(location.href).searchParams.get('reform'))));
  });
  const settings=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),settingsKey);
  const debugUi=()=>page.evaluate(()=>window.__uiHitDebug?.()??null);
  const click=async(x,y)=>{await page.mouse.click(x,y);await tick();};
  const keypress=async(key)=>{await page.keyboard.press(key);await tick();};
  const choose=async h=>{assert.ok(h,'click target exists');await click(...center(h));};
  const open=async(id,item=null)=>{
    const h=(await geometry(page,'targets',{selectedItem:item})).find(h=>h.id===id);
    assert.ok(h,'hotspot exists: '+id);
    await choose(h);
    const dbg=await debugUi();
    assert.equal(dbg.radialTarget,id,'clicking hotspot opens radial menu: '+id);
    assert.equal(dbg.dialogKind,null,'clicking hotspot does not immediately open modal');
    return h;
  };
  const hud=async id=>{
    const h=(await geometry(page,'hud')).find(h=>h.id===id);
    await choose(h);return h;
  };
  const menu=(kind,id)=>geometry(page,'menu',{kind,id}).then(choose);
  const pickAction=async(h,id=null)=>{
    const layout=await geometry(page,'radial',{target:h});
    assert.ok(layout,'radial layout exists');
    const action=id?h.actions.find(a=>a.id===id):h.actions.find(a=>!a.disabled)??h.actions[0];
    assert.ok(action,'listed action exists: '+(id??'first'));
    const entry=layout.items.find(it=>it.action.id===action.id);
    assert.ok(entry,'radial action button exists');
    const hit=(await debugUi()).hits.find(h=>h.id==='radial:'+action.id);
    assert.ok(hit&&!hit.disabled,action.id);
    await choose(hit);
    return {action,layout,entry};
  };
  const confirmOk=async h=>{
    const c=await geometry(page,'confirm',{target:h});
    await choose(c.confirm);
    return c;
  };
  const confirmCancel=async h=>{
    const c=await geometry(page,'confirm',{target:h});
    await choose(c.cancel);
    return c;
  };
  const act=async(h,id=null)=>{
    const {action}=await pickAction(h,id);
    const dbg=await debugUi();
    if(action.group==='close'){
      assert.equal(dbg.dialogKind,'confirm',action.id);
      await confirmOk(h);
    }else{
      assert.equal(dbg.dialogKind,action.group==='navigate'?null:'result',action.id);
    }
  };
  const identity=async(index=0)=>{
    const a=await geometry(page,'overlay',{kind:'journal'});
    await hud('journal');
    await click(a.x+26+164*index+76,a.y+403);
    await click(a.x+a.w-26-111,a.y+469);
    assert.equal((await debugUi()).dialogKind,'result','identity submission returns its result');
    await keypress('Escape');
  };
  const shot=async name=>{
    if(process.env.SCREENSHOTS)await page.screenshot({path:process.env.SCREENSHOTS+'/'+name+'.png'});
  };
  return {saved,settings,debugUi,click,open,hud,menu,pickAction,confirmOk,confirmCancel,act,identity,shot,keypress,tick};
}

(async()=>{
  const browser=await chromium.launch({headless:true,
    ...(process.env.CHROME_BINARY?{executablePath:process.env.CHROME_BINARY}:{}),
    args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  try {
    const page=await browser.newPage({viewport:{width:1440,height:810}});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error') errors.push(m.text());});
    await page.goto(http,{waitUntil:'networkidle'});
    await page.waitForFunction(()=>document.querySelector('canvas').width>300);
    assert.deepEqual(await page.locator('body > *').evaluateAll(es=>es.map(e=>e.tagName)),['CANVAS']);
    assert.ok(await page.evaluate(()=>document.querySelector('canvas').getContext('webgl') instanceof WebGLRenderingContext));

    const {saved,settings,debugUi,click,open,hud,menu,pickAction,confirmOk,confirmCancel,act,identity,shot,keypress,tick}=interact(page);
    const {scene,safe,layout}=await geometry(page,'layout');
    assert.deepEqual(scene,{x:0,y:0,w:1440,h:810});
    assert.ok(inside(safe,scene));
    assert.equal(await saved(),null);
    await menu('home','new');
    assert.equal((await saved()).time,30);
    await shot('webgl-rack-plaza');

    // Debug hit inspection must expose UI rects without leaking save data.
    const dbgInitial=await debugUi();
    assert.ok(dbgInitial&&Array.isArray(dbgInitial.hits));
    for(const forbidden of ['wallet','seed','reports','items','evidence','state','save']) {
      assert.equal(Object.hasOwn(dbgInitial,forbidden),false,'debug helper must not expose save field: '+forbidden);
    }

    // Glow, unlabeled hidden key, and tool-only hit all share the safe staging geometry.
    const checkTargets=async(selectedItem=null)=>{
      const exposed=await geometry(page,'hud');
      const targets=await geometry(page,'targets',{selectedItem});
      for(const h of targets){
        assert.ok(inside(h,scene),'target within full viewport: '+h.id);
        for(const ui of [layout.left,layout.right,...exposed]) assert.ok(!overlaps(h,ui),h.id+' overlaps '+(ui.id??'HUD silhouette'));
      }
    };
    const coVisible=await geometry(page,'hud');
    await checkTargets();
    const clampHit=coVisible.find(h=>h.id==='item:clamp');
    assert.ok(clampHit);
    const [clampX,clampY]=center(clampHit);
    const paintClip={x:Math.floor(clampX-20),y:Math.floor(clampY-14),width:40,height:28};
    const luggagePaint=await page.screenshot({clip:paintClip});
    const prior=await saved();
    await keypress('h');
    const worldPaint=await page.screenshot({clip:paintClip});
    assert.notDeepEqual(worldPaint,luggagePaint,'H actually removes luggage rendering');
    await page.mouse.move(clampX,clampY);await tick();
    assert.equal(await page.locator('canvas').evaluate(el=>el.style.cursor),'default','hidden HUD is not hot');
    await click(clampX,clampY);
    assert.deepEqual(await saved(),prior,'visibility toggle and clicks on hidden luggage never spend time');
    await keypress('h');
    assert.deepEqual(await page.screenshot({clip:paintClip}),luggagePaint,'show HUD restores luggage, including no hidden hit side effect');

    // Umbrella can be clicked independently of inventory and does not execute a weapon action.
    await hud('weapon');await shot('webgl-rack-umbrella');
    assert.deepEqual(await saved(),prior);
    await keypress('Escape');

    // Right-side hotspot radial menu may overlap right HUD and MUST win hit priority over covered HUD.
    const hudBeforeRadial=await geometry(page,'hud');
    const officeMapNode=hudBeforeRadial.find(h=>h.id==='action:go-office');
    assert.ok(officeMapNode,'map office node exists');
    const towerPreview=await open('tower-door');
    assert.equal((await saved()).time,30,'opening radial menu never spends time');
    const towerRadial=await geometry(page,'radial',{target:towerPreview});
    assert.ok(inside(towerRadial.header,scene),'radial header inside canvas');
    assert.ok(inside(towerRadial.reasonBox,scene),'radial reason box inside canvas');
    for(const it of towerRadial.items) assert.ok(inside(it.rect,scene),'radial item inside canvas');
    const towerDbg=await debugUi();
    const towerBtnHit=towerDbg.hits.find(h=>h.id==='radial:go-tower');
    assert.ok(towerBtnHit,'radial:go-tower hit exists');
    assert.ok(overlaps(towerBtnHit,layout.right),'right-side radial menu overlaps right HUD');
    assert.ok(overlaps(towerBtnHit,officeMapNode),'tower-door radial button overlaps map go-office button');
    const [ovX,ovY]=overlapPoint(towerBtnHit,officeMapNode);
    // H and M remain usable while radial menu is open.
    await keypress('h');
    assert.equal((await debugUi()).hudHidden,true);
    assert.equal((await debugUi()).radialTarget,'tower-door','H keeps radial menu open');
    await keypress('h');
    assert.equal((await debugUi()).hudHidden,false);
    await keypress('m');
    assert.equal((await debugUi()).dialogKind,'menu','M opens main menu from radial');
    await keypress('Escape');
    assert.equal((await debugUi()).dialogKind,null);
    assert.equal((await debugUi()).radialTarget,'tower-door','Esc from menu restores radial');

    // Clicking another hotspot switches directly; grayed-out action shows reason on hover, click, and Tab focus without confirming.
    const miyaPreview=await open('miya');
    const miyaDbg=await debugUi();
    const lockedCompare=miyaDbg.hits.find(h=>h.id==='radial:compare-miya');
    assert.ok(lockedCompare&&lockedCompare.disabled,'compare-miya is shown grayed out before echo');
    assert.ok(lockedCompare.disabledReason&&lockedCompare.disabledReason.includes('残响'),'locked reason cites echo prerequisite');
    const [lcX,lcY]=center(lockedCompare);
    await page.mouse.move(lcX,lcY);await tick();
    assert.equal(await page.locator('canvas').evaluate(el=>el.style.cursor),'not-allowed');
    assert.equal((await debugUi()).radialReason,lockedCompare.disabledReason,'hovering grayed action shows disabled reason');
    await click(lcX,lcY);
    assert.equal((await debugUi()).dialogKind,null,'clicking grayed action does not enter confirmation');
    assert.equal((await debugUi()).radialReason,lockedCompare.disabledReason,'clicking grayed action keeps reason visible');
    assert.equal((await saved()).time,30);
    await page.mouse.move(20,20);await tick();
    await keypress('Tab');
    await keypress('Tab');
    assert.equal((await debugUi()).keyboard,'radial:compare-miya','Tab reaches grayed action in radial menu');
    assert.equal((await debugUi()).radialReason,lockedCompare.disabledReason,'keyboard focus displays grayed action reason');
    await keypress('Enter');
    assert.equal((await debugUi()).dialogKind,null,'Enter on grayed action does not enter confirmation');
    assert.equal((await saved()).time,30);

    // Clicking outside onto HUD closes radial menu without triggering underlying HUD action (weapon).
    const weaponHit=hudBeforeRadial.find(h=>h.id==='weapon');
    await chooseHit(page,weaponHit,tick);
    assert.equal((await debugUi()).radialTarget,null,'clicking outside closes radial menu');
    assert.equal((await debugUi()).dialogKind,null,'outside click over HUD does not fire weapon popup');
    assert.equal((await saved()).time,30);

    // Unavailable actions/hotspots remain hidden (case-table absent before identity).
    assert.ok(!(await geometry(page,'targets')).some(h=>h.id==='case-table'),'case-table hidden before identity');

    const door=await open('office-door');
    assert.equal((await saved()).time,30);
    await act(door);assert.equal((await saved()).area,'office');
    await checkTargets();
    const key=(await geometry(page,'targets')).find(h=>h.id==='copper-key');
    assert.equal(key.mode,'hidden');
    const [kx,ky]=center(key);
    await page.mouse.move(kx,ky);await tick();
    assert.equal(await page.locator('canvas').evaluate(el=>el.style.cursor),'default');
    await click(kx,ky);assert.ok(!(await saved()).items.includes('key'));
    assert.equal((await debugUi()).radialTarget,'copper-key','hidden clue opens radial menu');
    await shot('webgl-rack-hidden-popup');
    await act(key);assert.ok((await saved()).items.includes('key'));
    await keypress('Escape');
    assert.ok(!(await geometry(page,'targets')).some(h=>h.id==='copper-key'),'collected hidden clue is omitted');
    const exit=await open('square-door');await act(exit);
    assert.equal((await saved()).area,'square');
    await open('tower-door');
    const beforeTower=await saved();
    await click(ovX,ovY);
    assert.equal((await debugUi()).dialogKind,null);
    assert.equal((await saved()).time,beforeTower.time-1,'overlapping radial travel executes once');
    assert.equal((await saved()).area,'tower');
    assert.equal((await geometry(page,'targets')).find(h=>h.id==='tower-echo'),undefined);
    const echo=(await geometry(page,'targets',{selectedItem:'clamp'})).find(h=>h.id==='tower-echo');
    assert.equal(echo.mode,'tool');
    await checkTargets('clamp');
    const [ex,ey]=center(echo);
    await page.mouse.move(ex,ey);await tick();
    assert.equal(await page.locator('canvas').evaluate(el=>el.style.cursor),'default');
    const t=(await saved()).time;
    await click(ex,ey);assert.equal((await saved()).time,t);
    assert.equal((await debugUi()).radialTarget,null,'tool-only object cannot be opened without clamp');
    const clip={x:Math.floor(ex-35),y:Math.floor(ey-35),width:70,height:70};
    const before=await page.screenshot({clip});
    await hud('item:clamp');
    await page.mouse.move(ex,ey);await tick();
    assert.equal(await page.locator('canvas').evaluate(el=>el.style.cursor),'pointer');
    assert.notDeepEqual(await page.screenshot({clip}),before);
    await click(ex,ey);await act(echo);
    assert.ok((await saved()).evidence.includes('echo'));
    await keypress('Escape');
    assert.equal((await geometry(page,'targets',{selectedItem:'clamp'})).find(h=>h.id==='tower-echo'),undefined,'scanned echo is omitted');

    // Save-return is distinct from abandon: survive a reload exactly, not as a new seed.
    const persisted=await saved();
    await hud('menu');await menu('menu','settings');
    const initialized=await settings();
    await menu('settings','reduced-motion');
    const changed=await settings();
    assert.equal(changed.reducedMotion,!initialized?.reducedMotion);
    assert.deepEqual(await saved(),persisted);
    await menu('settings','back');
    await menu('menu','save-home');
    assert.deepEqual(await saved(),persisted);
    await page.reload({waitUntil:'networkidle'});await tick();
    assert.deepEqual(await settings(),changed);
    assert.deepEqual(await saved(),persisted);
    await menu('home','continue');
    assert.deepEqual(await saved(),persisted);
    const fromTower=await open('square-door');await act(fromTower);
    assert.equal((await saved()).area,'square');

    // After echo is collected, visible hotspot shows unselected clamp action grayed out with tool-selection reason.
    const miyaUnselected=await open('miya');
    const selectClampHit=(await debugUi()).hits.find(h=>h.id==='radial:compare-miya');
    assert.ok(selectClampHit&&selectClampHit.disabled&&selectClampHit.disabledReason.includes('回声夹'),
      'unselected tool action on visible hotspot explains selecting clamp');
    await keypress('Escape');
    await hud('item:clamp');
    const miya=await open('miya','clamp');await act(miya,'compare-miya');
    assert.ok((await saved()).evidence.includes('match'));
    await keypress('Escape');
    await identity();
    assert.equal((await saved()).identity,'miya');

    // Right-side case-table radial overlaps suitcase HUD and wins priority; ideal is grayed out with reason.
    const file=await open('case-table');
    const fileDbg=await debugUi();
    const idealHit=fileDbg.hits.find(h=>h.id==='radial:ideal');
    const compHit=fileDbg.hits.find(h=>h.id==='radial:compromise');
    assert.ok(idealHit&&idealHit.disabled&&idealHit.disabledReason,'case-table ideal is grayed out with reason');
    assert.ok(compHit&&overlaps(compHit,layout.suitcase),'case-table compromise overlaps suitcase HUD');
    const [cxOv,cyOv]=overlapPoint(compHit,layout.suitcase);
    await click(cxOv,cyOv);
    assert.equal((await debugUi()).dialogKind,'confirm');
    const beforeClose=await saved();
    await confirmCancel(file);
    assert.equal((await debugUi()).radialTarget,'case-table');
    assert.deepEqual(await saved(),beforeClose,'cancelling closure costs nothing');
    await click(cxOv,cyOv);
    await confirmOk(file);
    assert.equal((await saved()).phase,'resupply');
    await shot('webgl-rack-resupply');

    // Synthesise earned wallet with ordinary engine actions, then use real UI and reload to
    // check that confirmed abandon loses the active run but never the accumulated wallet.
    const earned=await page.evaluate(async key=>{
      const {createRun,dispatch}=await import('/game.mjs');
      const act=(s,id)=>dispatch(s,{type:'act',id});
      const step=(s,ids)=>ids.reduce(act,s);
      const identify=(s,suspectId,evidenceId)=>dispatch(s,{type:'identify',suspectId,evidenceId});
      let s=identify(step(createRun(),['go-tower','scan-echo','go-square','compare-miya']),'miya','match');
      s=step(s,['compromise','continue','go-store','scan-echo','go-pier','compare-shipwright']);
      s=act(identify(s,'shipwright','match'),'compromise');
      s=step(createRun(1,s.wallet),['go-office','take-key']);
      localStorage.setItem(key,JSON.stringify(s));
      return s;
    },storage);
    assert.ok(earned.wallet>0);
    await page.reload({waitUntil:'networkidle'});await tick();
    await keypress('m');
    await menu('menu','abandon');await menu('abandon','cancel');
    assert.deepEqual(await saved(),earned,'cancelling abandon leaves the session intact');
    await menu('menu','abandon');await menu('abandon','confirm');
    await page.reload({waitUntil:'networkidle'});await tick();
    await menu('home','new');
    assert.equal((await saved()).wallet,earned.wallet,'wallet persists after discard and reload');
    assert.equal((await saved()).time,30);
    assert.equal((await saved()).area,'square');
    assert.ok(!(await saved()).items.includes('key'),'run-specific inventory was discarded');

    // Before a fresh GPU frame there must be no usable old confirmation region, and restored confirmation executes at most once.
    await hud('action:wait');
    assert.equal((await debugUi()).dialogKind,'confirm');
    const preLoss=await saved();
    const confirmGeom=await geometry(page,'confirm');
    const contextLoss=await page.evaluate(()=>{
      const canvas=document.querySelector('canvas'), gl=canvas.getContext('webgl');
      const ext=gl.getExtension('WEBGL_lose_context');
      if(!ext)return false;
      window.__qaRestore=()=>ext.restoreContext();
      canvas.addEventListener('webglcontextlost',()=>{window.__qaLost=true;},{once:true});
      canvas.addEventListener('webglcontextrestored',()=>{window.__qaRestored=true;},{once:true});
      ext.loseContext();
      return true;
    });
    assert.equal(contextLoss,true,'isolated Chrome exposes WEBGL_lose_context');
    await page.waitForFunction(()=>window.__qaLost===true);
    assert.equal((await debugUi()).hits.length,0,'context loss clears hit regions');
    await click(...center(confirmGeom.confirm));
    await keypress('Tab');await keypress('Tab');await keypress('Enter');
    assert.deepEqual(await saved(),preLoss,'pointer and keyboard cannot apply old hit targets on blank canvas');
    await page.evaluate(()=>window.__qaRestore());
    await page.waitForFunction(()=>window.__qaRestored===true);
    await tick();
    await page.mouse.click(...center(confirmGeom.confirm));
    await page.mouse.click(...center(confirmGeom.confirm));
    await tick();
    assert.equal((await saved()).area,preLoss.area);
    assert.equal((await saved()).time,preLoss.time-1,'restored confirmation executes exactly once');
    assert.deepEqual(errors,[]);

    // Fresh profiles follow both Reform variants through the same WebGL entry points.
    // Verify on the canvas that a duplicate cannot unlock closure, then distinguish the
    // two routes by the actual evidence, remedy and its persistent downstream effect.
    for(const profile of ['justice','wary']){
      const reform=await browser.newPage({viewport:{width:1440,height:810}});
      try {
        reform.on('pageerror',e=>errors.push(e.message));
        reform.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
        await reform.goto(http,{waitUntil:'networkidle'});
        const p=interact(reform);
        const use=async(h,id=null,selected=null)=>{
          const target=await p.open(h,selected);
          await p.act(target,id);
          if ((await p.debugUi()).dialogKind === 'result') await p.keypress('Escape');
          return target;
        };
        if(profile==='justice'){
          await p.menu('home','new');
          await use('office-door');
          await p.keypress('m');await p.menu('menu','save-home');
        }
        const original=await reform.evaluate(key=>localStorage.getItem(key),storage);
        await p.menu('home','reform-'+profile);
        await reform.waitForURL(u=>u.searchParams.get('reform')===profile);
        await reform.waitForLoadState('networkidle');
        assert.equal((await p.saved()).area,'works');
        assert.equal((await p.saved()).reform,profile);
        assert.deepEqual(await reform.locator('body > *').evaluateAll(es=>es.map(e=>e.tagName)),['CANVAS']);
        const exposed=await geometry(reform,'hud');
        for(const h of await geometry(reform,'targets')){
          assert.ok(inside(h,scene),'Reform target within full viewport: '+h.id);
          for(const ui of [layout.left,layout.right,...exposed]) assert.ok(!overlaps(h,ui),h.id+' overlaps '+(ui.id??'HUD silhouette'));
        }
        if(profile==='justice'){
          await use('reform-poster','reform-poster');
          await use('reform-poster','reform-repeat');
          assert.ok(!(await geometry(reform,'targets')).some(h=>h.id==='reform-poster'),'completed poster actions omit hotspot');
        }
        await use('reform-copy');
        await use('control-door');
        await use('reform-arrival');
        await use('works-door');
        await p.identity();
        assert.equal((await p.saved()).identity,null,'copy and original do not open closure through real UI');
        assert.ok(!(await geometry(reform,'targets')).some(h=>h.id==='case-table'));
        const witness=await use('reform-witness');
        assert.equal(witness.actions[0].label,profile==='justice'?'请值班员出示交接签底':'核对装卸员的封袋底片');
        await p.identity();
        assert.equal((await p.saved()).identity,'eve');
        const options=(await geometry(reform,'targets')).find(x=>x.id==='case-table').actions;
        assert.ok(options.find(a=>a.id==='ideal').disabled);
        assert.ok(options.find(a=>a.id==='ideal').disabledReason,'locked ideal explains missing prerequisites');
        if(profile==='justice'){
          await use('eve','reform-wish');
          await use('control-door');
          const condition=await use('reform-condition');
          assert.equal(condition.actions[0].label,'验证独立试纸');
          await use('works-door');
          await p.act(await p.open('case-table'),'ideal');
          assert.equal((await p.saved()).reports[0].grade,'S');
          assert.equal((await p.saved()).exposure,3);
          const trialResult=await p.saved();
          await p.keypress('m'); await p.menu('menu','legacy');
          await reform.waitForURL(u=>!u.searchParams.has('reform')); await reform.waitForLoadState('networkidle');
          assert.equal(await reform.evaluate(key=>localStorage.getItem(key),storage),original);
          await p.menu('home','continue');
          assert.equal((await p.saved()).area,'office');
          await p.keypress('m'); await p.menu('menu','save-home');
          await p.menu('home','reform-justice');
          await reform.waitForURL(u=>u.searchParams.get('reform')==='justice'); await reform.waitForLoadState('networkidle');
          assert.deepEqual(await p.saved(),trialResult);
        }else{
          await p.act(await p.open('case-table'),'assist-repair');
          assert.equal((await p.saved()).reports[0].grade,'A');
          assert.ok((await p.saved()).items.includes('gauge'));
          // Reload with no prior popup: resupply must be restored, not an inert map.
          await reform.reload({waitUntil:'networkidle'});await p.tick();
          const a=await geometry(reform,'overlay',{kind:'resupply'});
          await p.click(a.x+150,a.y+360);
          await p.click(a.x+145,a.y+370);
          assert.equal((await p.saved()).area,'pier');
          // Visible hotspot with carried gauge shows unselected-tool and locked reasons instead of disappearing.
          const liftUnselected=await p.open('old-lift');
          const liftDbg=await p.debugUi();
          const diagHit=liftDbg.hits.find(h=>h.id==='radial:diagnose-lift');
          const rideHit=liftDbg.hits.find(h=>h.id==='radial:ride-lift');
          assert.ok(diagHit&&diagHit.disabled&&diagHit.disabledReason.includes('旁通标尺'),'unselected gauge shows tool selection reason');
          assert.ok(rideHit&&rideHit.disabled&&rideHit.disabledReason.includes('旧货梯已校准'),'uncalibrated ride-lift shows evidence reason');
          await p.click(...center(diagHit));
          assert.equal((await p.debugUi()).dialogKind,null,'clicking unselected-tool action does not enter confirm');
          assert.equal((await p.saved()).time,30);
          await p.keypress('Escape');
          await p.hud('item:gauge');
          await use('old-lift','diagnose-lift','gauge');
          assert.ok((await p.saved()).evidence.includes('bypass'));
          await use('old-lift','ride-lift');
          assert.equal((await p.saved()).area,'store');
          assert.ok(!(await geometry(reform,'targets')).some(h=>h.id==='warehouse-echo'),'tool-only warehouse-echo hidden without clamp');
          await p.hud('item:clamp');
          await use('warehouse-echo','scan-echo','clamp');
          await use('old-lift','ride-lift');
          await p.hud('item:clamp');
          await use('shipwright','compare-shipwright','clamp');
          await p.identity();
          await p.act(await p.open('case-table'),'compromise');
          assert.equal((await p.saved()).phase,'complete');
          assert.equal((await p.saved()).reports[1].elapsed,10);
        }
      }finally {await reform.close();}
    }
    assert.deepEqual(errors,[]);

    // 2x landscape touch: start run, open radial, tap grayed action for reason, tap enabled action then cancel back.
    const small=await browser.newPage({viewport:{width:844,height:390},deviceScaleFactor:2,hasTouch:true,isMobile:true});
    await small.goto(http,{waitUntil:'networkidle'});
    const client=await small.locator('canvas').boundingBox();
    const scale=Math.min(client.width/1440,client.height/810);
    const tapLogical=async(x,y)=>{
      await small.touchscreen.tap(client.x+(client.width-1440*scale)/2+x*scale,client.y+(client.height-810*scale)/2+y*scale);
      await small.waitForTimeout(160);
    };
    const [x,y]=center(await geometry(small,'menu',{kind:'home',id:'new'}));
    await tapLogical(x,y);
    assert.equal(await small.evaluate(key=>JSON.parse(localStorage.getItem(key)).time,storage),30);
    const touchMiya=(await geometry(small,'targets')).find(h=>h.id==='miya');
    await tapLogical(...center(touchMiya));
    const touchRadial=await geometry(small,'radial',{target:touchMiya});
    const touchLocked=touchRadial.items.find(it=>it.action.id==='compare-miya');
    await tapLogical(...center(touchLocked.rect));
    const touchDbg1=await small.evaluate(()=>window.__uiHitDebug?.());
    assert.equal(touchDbg1.dialogKind,null,'touch on grayed action does not confirm');
    assert.ok(touchDbg1.radialReason&&touchDbg1.radialReason.includes('残响'),'touch on grayed action displays reason');
    const touchTalk=touchRadial.items.find(it=>it.action.id==='talk-miya');
    await tapLogical(...center(touchTalk.rect));
    assert.equal((await small.evaluate(()=>window.__uiHitDebug?.())).dialogKind,'result');
    const touchSave=()=>small.evaluate(key=>JSON.parse(localStorage.getItem(key)),storage);
    const afterTalk=await touchSave();
    assert.equal(afterTalk.time,28);
    assert.ok(afterTalk.evidence.includes('wish'));
    const touchHit=async id=>{
      const h=await small.evaluate(id=>window.__uiHitDebug().hits.find(h=>h.id===id),id);
      await tapLogical(...center(h));
    };
    await touchHit('result-back');
    await touchHit('action:wait');
    assert.equal((await small.evaluate(()=>window.__uiHitDebug())).dialogKind,'confirm');
    await touchHit('confirm-cancel');
    assert.equal((await small.evaluate(()=>window.__uiHitDebug())).dialogKind,null);
    assert.deepEqual(await touchSave(),afterTalk,'touch cancel spends no time');
    console.log('Full-stage WebGL scene, radial arc menu over right HUD priority, grayed-out reasons, one-tap ordinary actions and confirmed closure, hidden clue, clamped reveal, keyboard-only HUD, umbrella preview, persistent settings and save/resume, cancel/confirm discard, preserved wallet, context-loss single-execution gating, 2× landscape touch, and all three routes: passed.');
  } finally { await browser.close(); }
})().catch(e=>{console.error(e); process.exitCode=1;});

async function chooseHit(page,h,tick){
  assert.ok(h,'hit exists');
  await page.mouse.click(...center(h));
  await tick();
}
