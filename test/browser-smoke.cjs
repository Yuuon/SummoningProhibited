const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const http = process.env.TEST_URL || 'http://127.0.0.1:8091/';
const storage='summoning-prototype-v01';
const settingsKey=storage+':settings';
const overlaps=(a,b)=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;
const center=h=>[h.x+h.w/2,h.y+h.h/2];
const inside=(a,b)=>a.x>=b.x&&a.y>=b.y&&a.x+a.w<=b.x+b.w&&a.y+a.h<=b.y+b.h;

async function geometry(page,name,args={}) {
  return page.evaluate(async({key,name,args})=>{
    const [{hotspots},{drawHud,SCENE,SAFE_SCENE,LAYOUT},{view,loadSave,createRun,saveKeyForProfile},
      {overlayBounds,mainMenuButton}]=await Promise.all([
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
    if(name==='menu')return mainMenuButton(args.kind,args.id);
    return overlayBounds(args.kind,{target:args.target,eye:args.eye});
  },{key:storage,name,args});
}

function interact(page) {
  const tick=()=>page.waitForTimeout(110);
  const saved=()=>page.evaluate(async()=>{
    const {saveKeyForProfile}=await import('/game.mjs');
    return JSON.parse(localStorage.getItem(saveKeyForProfile(new URL(location.href).searchParams.get('reform'))));
  });
  const settings=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),settingsKey);
  const click=async(x,y)=>{await page.mouse.click(x,y);await tick();};
  const keypress=async(key)=>{await page.keyboard.press(key);await tick();};
  const choose=async h=>{assert.ok(h,'click target exists');await click(...center(h));};
  const open=async(id,item=null)=>{
    const h=(await geometry(page,'targets',{selectedItem:item})).find(h=>h.id===id);
    await choose(h);return h;
  };
  const hud=async id=>{
    const h=(await geometry(page,'hud')).find(h=>h.id===id);
    await choose(h);return h;
  };
  const menu=(kind,id)=>geometry(page,'menu',{kind,id}).then(choose);
  const confirm=async(h,id)=>{
    const a=await geometry(page,'overlay',{kind:'inspect',target:h});
    const actions=h.actions;
    const index=id?actions.findIndex(a=>a.id===id):0;
    assert.ok(index>=0,'listed action exists');
    const cols=actions.length>1?2:1;
    const width=(a.w-52-12*(cols-1))/cols;
    await click(a.x+26+(width+12)*(index%cols)+width/2,a.y+96+136+47*Math.floor(index/cols)+20);
  };
  const identity=async(index=0)=>{
    const a=await geometry(page,'overlay',{kind:'journal'});
    await hud('journal');
    await click(a.x+26+164*index+76,a.y+403);
    await click(a.x+a.w-26-111,a.y+469);
    await keypress('Escape');
  };
  const shot=async name=>{
    if(process.env.SCREENSHOTS)await page.screenshot({path:process.env.SCREENSHOTS+'/'+name+'.png'});
  };
  return {saved,settings,click,open,hud,menu,confirm,identity,shot,keypress,tick};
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

    const {saved,settings,click,open,hud,menu,confirm,identity,shot,keypress,tick}=interact(page);
    const {scene,safe,layout}=await geometry(page,'layout');
    assert.deepEqual(scene,{x:0,y:0,w:1440,h:810});
    assert.ok(inside(safe,scene));
    assert.equal(await saved(),null);
    await menu('home','new');
    assert.equal((await saved()).time,30);
    await shot('webgl-rack-plaza');

    // A glow hit should open confirmation but not commit until confirmed.
    // Glow, unlabeled hidden key, and tool-only hit all share the new safe staging geometry.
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

    const door=await open('office-door');
    assert.equal((await saved()).time,30);
    await confirm(door);assert.equal((await saved()).area,'office');
    await checkTargets();
    const key=(await geometry(page,'targets')).find(h=>h.id==='copper-key');
    assert.equal(key.mode,'hidden');
    const [kx,ky]=center(key);
    await page.mouse.move(kx,ky);await tick();
    assert.equal(await page.locator('canvas').evaluate(el=>el.style.cursor),'default');
    await click(kx,ky);assert.ok(!(await saved()).items.includes('key'));
    await shot('webgl-rack-hidden-popup');
    await confirm(key);assert.ok((await saved()).items.includes('key'));
    await keypress('Escape');
    const exit=await open('square-door');await confirm(exit);
    assert.equal((await saved()).area,'square');
    const tower=await open('tower-door');await confirm(tower);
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
    const clip={x:Math.floor(ex-35),y:Math.floor(ey-35),width:70,height:70};
    const before=await page.screenshot({clip});
    await hud('item:clamp');
    await page.mouse.move(ex,ey);await tick();
    assert.equal(await page.locator('canvas').evaluate(el=>el.style.cursor),'pointer');
    assert.notDeepEqual(await page.screenshot({clip}),before);
    await click(ex,ey);await confirm(echo);
    assert.ok((await saved()).evidence.includes('echo'));
    await keypress('Escape');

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
    const fromTower=await open('square-door');await confirm(fromTower);
    assert.equal((await saved()).area,'square');
    await hud('item:clamp');
    const miya=await open('miya','clamp');await confirm(miya,'compare-miya');
    assert.ok((await saved()).evidence.includes('match'));
    await keypress('Escape');
    await identity();
    assert.equal((await saved()).identity,'miya');
    const file=await open('case-table');await confirm(file,'compromise');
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

    // Before a fresh GPU frame there must be no usable old confirmation region.
    const liveDoor=await open('office-door');
    const preLoss=await saved();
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
    await confirm(liveDoor);
    await keypress('Tab');await keypress('Tab');await keypress('Enter');
    assert.deepEqual(await saved(),preLoss,'pointer and keyboard cannot apply old hit targets on blank canvas');
    await page.evaluate(()=>window.__qaRestore());
    await page.waitForFunction(()=>window.__qaRestored===true);
    await tick();
    await confirm(liveDoor);
    assert.equal((await saved()).area,'office');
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
          await p.confirm(target,id);
          await p.keypress('Escape');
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
        if(profile==='justice'){
          await use('eve','reform-wish');
          await use('control-door');
          const condition=await use('reform-condition');
          assert.equal(condition.actions[0].label,'验证独立试纸');
          await use('works-door');
          await p.confirm(await p.open('case-table'),'ideal');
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
          await p.confirm(await p.open('case-table'),'assist-repair');
          assert.equal((await p.saved()).reports[0].grade,'A');
          assert.ok((await p.saved()).items.includes('gauge'));
          // Reload with no prior popup: resupply must be restored, not an inert map.
          await reform.reload({waitUntil:'networkidle'});await p.tick();
          const a=await geometry(reform,'overlay',{kind:'resupply'});
          await p.click(a.x+150,a.y+360);
          await p.click(a.x+145,a.y+370);
          assert.equal((await p.saved()).area,'pier');
          assert.ok(!(await geometry(reform,'targets')).some(x=>x.id==='old-lift'),'uncalibrated lift requires selecting the gauge');
          await p.hud('item:gauge');
          await use('old-lift','diagnose-lift','gauge');
          assert.ok((await p.saved()).evidence.includes('bypass'));
          await use('old-lift','ride-lift');
          assert.equal((await p.saved()).area,'store');
          await p.hud('item:clamp');
          await use('warehouse-echo','scan-echo','clamp');
          await use('old-lift','ride-lift');
          await p.hud('item:clamp');
          await use('shipwright','compare-shipwright','clamp');
          await p.identity();
          await p.confirm(await p.open('case-table'),'compromise');
          assert.equal((await p.saved()).phase,'complete');
          assert.equal((await p.saved()).reports[1].elapsed,10);
        }
      }finally {await reform.close();}
    }
    assert.deepEqual(errors,[]);

    const small=await browser.newPage({viewport:{width:844,height:390},deviceScaleFactor:2,hasTouch:true,isMobile:true});
    await small.goto(http,{waitUntil:'networkidle'});
    const client=await small.locator('canvas').boundingBox();
    const scale=Math.min(client.width/1440,client.height/810);
    const [x,y]=center(await geometry(small,'menu',{kind:'home',id:'new'}));
    await small.touchscreen.tap(client.x+(client.width-1440*scale)/2+x*scale,client.y+(client.height-810*scale)/2+y*scale);
    await small.waitForTimeout(250);
    assert.equal(await small.evaluate(key=>JSON.parse(localStorage.getItem(key)).time,storage),30);
    console.log('Full-stage WebGL scene, clear hotspot bounds, clamped reveal, hidden clue, keyboard-only HUD, umbrella preview, persistent settings and save/resume, cancel/confirm discard, preserved wallet, context-loss gating and restoration, 2× landscape touch, and both Reform routes including corroboration, reload at handoff and the usable lift: passed.');
  } finally { await browser.close(); }
})().catch(e=>{console.error(e); process.exitCode=1;});
