import assert from 'node:assert/strict';

export function canvasDriver(page) {
  page.setDefaultTimeout(0);
  const errors=[],seen=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.on('response',r=>{if(!r.ok())errors.push(r.status()+' '+r.url());seen.push(new URL(r.url()).pathname)});
  const debug=()=>page.evaluate(()=>globalThis.__uiHitDebug());
  const frame=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
  const idle=async()=>{
    await frame();
    while((await debug()).v03Busy) await frame();
    assert.deepEqual(errors,[]);
  };
  async function click(id) {
    const d=await debug();
    const hit=d.hits.find(h=>h.id===id);
    assert(hit&&!hit.disabled,JSON.stringify([id,d.dialogKind,d.hits.map(h=>[h.id,h.label])]));
    const {x,y,w,h}=hit.cssRect;
    await page.mouse.click(x+w/2,y+h/2);
    await idle();
  }
  async function dismiss() {
    for(;;) {
      const d=await debug();
      if(d.dialogKind==='v04-scene') await click('scene-play:advance');
      else if(d.dialogKind==='result') await click('result-back');
      else break;
    }
  }
  async function select(v,id,checkCancel) {
    const action=v.actions.find(a=>a.id===id), point=v.hotspots.find(p=>p.actions.includes(id));
    assert(action.enabled&&(point||action.entry==='case'),id);
    if(action.type==='use') {
      const item=(await debug()).hits.find(h=>h.id==='item:'+action.args.instanceId);
      assert(item);
      await click(item.id);
    }
    if(action.entry==='case') {
      await click('field:exit');
      await click('confirm-cancel');
      await dismiss();
      await checkCancel();
      await click('field:exit');
    } else await click('scene:'+point.id);
    if((await debug()).radialTarget) {
      await click('radial:'+action.fieldChoice.category);
      const choice=(await debug()).hits.find(h=>h.actionId===id);
      assert(choice,JSON.stringify([id,(await debug()).hits.map(h=>h.id)]));
      await click(choice.id);
    }
  }
  async function act(v,id,checkCancel) {
    await select(v,id,checkCancel);
    if((await debug()).dialogKind==='confirm') await click('confirm-ok');
  }
  return {debug,idle,click,dismiss,select,act,errors,seen};
}
