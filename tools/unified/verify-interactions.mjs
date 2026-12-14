import assert from 'node:assert/strict';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {primaryRoutes} from './routes.mjs';
import {loadBuild,sha,snapshot,choose,pointers} from './verify.mjs';
import {serveUnified} from './serve.mjs';

const [root,pw,chrome]=process.argv.slice(2);
assert(root&&Boolean(pw)===Boolean(chrome),'Usage: node tools/unified/verify-interactions.mjs BUILD_ROOT [PLAYWRIGHT_MODULE CHROME]');
const {directory,read,buildV03Command,cold}=await loadBuild(resolve(root));
const runtime=path=>import(pathToFileURL(join(resolve(root),path)));
const {createFixedCaseConsumer}=await runtime('tools/unified/consumer-core.mjs');
const {slotKey}=await runtime('tools/unified/slots.mjs');
const find=(s,id)=>s.view().actions.find(a=>a.id===id);
const command=(s,id)=>buildV03Command(s.view(),find(s,id)??{id});

async function configuration() {
  const source=directory.rows.get('desire.r10').binding;
  const pack=JSON.parse(await read(source.path));
  pack.id=pack.configId='interaction-fixture';
  const survey='survey:point-site0-2:scan', inquire='inquire:subject:follow';
  pack.interactions={
    flags:['noted','matched','asked'],
    actions:[
      {id:'scan',verb:'survey',target:'point-site0-2',at:'site0',outcomes:[
        {id:'match',when:{flags:['noted'],facts:['id-b']},cost:1,set:['matched'],clear:['noted']},
        {id:'note',cost:2,set:['noted']},
      ]},
      {id:'follow',verb:'inquire',target:'subject',at:'site2',visibleWhen:{flags:['matched'],without:['asked']},
        requires:{selected:'subject'},outcomes:[{id:'done',cost:1,set:['asked']}]},
    ],
    topics:[{id:'id-a',requires:{flags:['matched']},set:['asked']}],
  };
  pack.story.notices=[{when:{event:'surveyed',variant:'scan',state:{flags:['matched'],without:['noted']}},text:'MATCH'}];
  function fixture(data) {
    const bytes=Buffer.from(JSON.stringify(data));
    const binding={...source,caseId:data.id,configId:data.configId,bundleSha256:sha(Buffer.from('interaction-fixture')),packSha256:sha(bytes)};
    const consumer=createFixedCaseConsumer({manifest:[binding],readPack:()=>bytes,sha256:sha});
    return {consumer,start:()=>consumer.createRun(binding,7)};
  }
  const {consumer,start}=fixture(pack);
  let s=await start();
  async function step(id) {
    const before=command(s,id), result=s.submit(before);
    assert(result.ok,id+' '+JSON.stringify(result.reason));
    s=await consumer.loadSave(result.session.raw);
    assert.equal(s.raw,result.session.raw);
    assert.equal(s.submit(before).reason.code,'staleRevision');
    return result;
  }
  const readA='read:point-site0-2:id-a';
  assert.equal(s.submit(command(s,readA)).ok,false);
  assert.equal(s.submit({...command(s,survey),args:{targetId:'subject'}}).ok,false);
  await step(survey);
  assert.equal(s.view().elapsed,2);
  assert.deepEqual(snapshot(s).flags,['noted']);
  assert.equal(s.submit(command(s,survey)).ok,false);
  await step('move:go-0-2');
  assert(!find(s,inquire)&&!find(s,survey));
  await step('move:go-2-1');
  await step('read:point-site1-2:id-b');
  await step('move:go-1-0');
  assert.equal(find(s,survey).cost,1);
  assert.equal((await step(survey)).message,'MATCH');
  assert.deepEqual(snapshot(s).flags,['matched']);
  assert(find(s,readA).enabled);
  const checkpoint=s;
  await step('move:go-0-2');
  assert.equal(find(s,inquire).enabled,false);
  await step('focus:subject');
  await step(inquire);
  assert(!find(s,inquire));
  assert.deepEqual(snapshot(s).flags,['matched','asked']);
  assert.equal(s.submit(command(s,'verify:subject')).ok,false);
  assert(!snapshot(s).verified&&!snapshot(s).consentReceipt);
  const forged=JSON.parse(s.raw);
  forged.state.flags=[];
  await assert.rejects(consumer.loadSave(JSON.stringify(forged)));
  s=checkpoint;
  await step(readA);
  assert.deepEqual(snapshot(s).flags,['matched','asked']);
  await step('move:go-0-2');
  assert(!find(s,inquire)&&find(s,'verify:subject').enabled);
  for(const invalid of [{set:['pending-subject']},{cost:0},{consent:true},{when:{facts:['unknown']}}]) {
    const copy=structuredClone(pack);
    Object.assign(copy.interactions.actions[0].outcomes[0],invalid);
    await assert.rejects(fixture(copy).start());
  }
  console.log('Configuration-only interaction fixture passed');
}
await configuration();

// Insert free actions at the first eligible actor along the existing reference
// path. The original commands must remain legal without script rewrites.
async function varyOrder() {
  let focused=0,attempted=0;
  for(const [id,row] of directory.rows) {
    const source=pointers(await directory.sourceMap(row));
    let s=await directory.consumer().createRun(row.binding,row.seed??7);
    if(!Object.hasOwn(snapshot(s),'consentReceipt')) continue;
    let changed=false;
    function take(action) {
      const result=s.submit(buildV03Command(s.view(),action));
      assert(result.ok,id+' '+action.id);
      return result.session;
    }
    for(const name of primaryRoutes[id]) {
      if(!changed) {
        const focus=s.view().actions.find(a=>a.enabled&&a.id.startsWith('focus:'));
        if(focus) {
          s=await cold(take(focus));
          changed=true;
          focused++;
          const attempt=s.view().actions.find(a=>a.enabled&&a.id.startsWith('attempt:'));
          if(attempt) {
            s=await cold(take(attempt));
            assert(!snapshot(s).verified&&!snapshot(s).consentReceipt);
            const exit=await cold(take(find(s,'closeInquiry:case')));
            assert.equal(exit.view().phase,'failed');
            assert(!exit.view().report);
            attempted++;
          }
        }
      }
      s=take(choose(s.view(),source,name));
    }
    assert.equal((await cold(s)).view().phase,'complete',id);
  }
  assert(focused>0&&attempted>0);
  console.log({focused,attempted});
}
await varyOrder();

// Compare the same public person before and after changing only the private
// identity bindings. Keep action labels, evidence, positions and costs fixed.
const identityPairs=[
  ['reform.r08','eve','eda','read:reform-copy:arrival-copy',['read:reform-witness:witness']],
  ['triumph.r04','hs_target_hero','hs_clinic_apprentice','read:hs_credit_counter:doc_clinic_army_seal',
    ['move:e-clinic-archive','read:hs_merit_desk:doc_refuse_solo_merit','move:e-archive-clinic']],
];
const firstAttempt=id=>'attempt:'+id+':pending-'+id;
const supplement=id=>'attempt:'+id+':supplemented-'+id;
const move=(s,id)=>{
  const next=s.submit(command(s,id));
  assert(next.ok,id+' '+JSON.stringify(next.reason));
  return next.session;
};
async function identityChecks() {
  const previous=process.env.PREVIOUS_UNIFIED_BUILD&&await loadBuild(resolve(process.env.PREVIOUS_UNIFIED_BUILD));
  for(const [row,person,other,one,rest] of identityPairs) {
    const binding=directory.rows.get(row).binding;
    const pack=JSON.parse(await read(binding.path));
    delete pack.world.entities.find(e=>e.id===person).summoned;
    pack.world.entities.find(e=>e.id===other).summoned=true;
    for(const fact of pack.world.facts) if(fact.identifies===person) fact.identifies=other;
    // Post-identification refusal rules must name the same recipient.
    for(const refusal of pack.world.refusals??[]) if(refusal.afterIdentity) refusal.target=other;
    const bytes=Buffer.from(JSON.stringify(pack));
    const flipped={...binding,packSha256:sha(bytes),bundleSha256:sha(bytes)};
    const alternate=createFixedCaseConsumer({manifest:[flipped],readPack:()=>bytes,sha256:sha});
    const initial=await directory.consumer().createRun(binding,7), swapped=await alternate.createRun(flipped,7);
    for(const id of [person,other]) {
      const focus='focus:'+id, attempt=firstAttempt(id), verify='verify:'+id;
      for(const path of [[focus,attempt,one,supplement(id)],[one,focus,attempt],[one,...rest]]) {
        let normal=initial, flip=swapped;
        assert.deepEqual(normal.view(),flip.view());
        for(const step of path) {
          normal=await cold(move(normal,step));
          flip=await alternate.loadSave(move(flip,step).raw);
          assert.deepEqual(normal.view(),flip.view(),row+' '+step);
          assert.deepEqual(normal.reviewField(),flip.reviewField());
        }
        if(!find(normal,verify).enabled) {
          assert(!normal.submit(command(normal,verify)).ok);
          continue;
        }
        for(const [s,correct] of [[normal,id===person],[flip,id===other]]) {
          const result=move(s,verify);
          assert.equal(result.view().identity.confirmed,correct);
          assert.equal(!!find(result,'negotiate:'+id),correct);
          assert(!snapshot(result).consentReceipt);
          assert.equal(result.submit(command(result,verify)).ok,false);
        }
      }
    }
    if(previous) {
      const old=await previous.directory.consumer().createRun(binding,7);
      for(const id of [person,other]) {
        for(const path of [[one,'focus:'+id,firstAttempt(id)],['focus:'+id,firstAttempt(id),one],
          ...(id===other?[[one,...rest,'focus:'+id,firstAttempt(id)]]:[])]) {
          const original=path.reduce(move,old);
          const restored=await cold(await directory.consumer().loadSave(original.raw));
          assert.equal(restored.raw,original.raw);
          assert(!snapshot(restored).verified);
          if(path[0]===one) {
            assert(!find(restored,supplement(id)));
            assert.match(restored.view().notice,/仍无法确认/);
            assert.match(restored.reviewField().records.at(-1).feedback[0],/仍无法确认/);
          } else assert(find(restored,supplement(id)).enabled);
          const continued=path.length===3?rest.reduce(move,restored):restored;
          assert((await cold(move(continued,'verify:'+person))).view().identity.confirmed);
        }
      }
    }
    console.log(row,'identity swap passed',previous?'and five prior saves continued':'');
  }
}
await identityChecks();



const desire = [
  'move:go-0-2','focus:subject','attempt:subject:pending-subject',
  'move:go-2-1','read:point-site1-2:id-b','releaseTracking:point-site1-3:track','checkContractRange:point-site1-3:limit',
  'move:go-1-2','attempt:subject:supplemented-subject','move:go-2-0','read:point-site0-2:id-a','move:go-0-2',
  'checkReturnSite:point-site2-3:neutral','verify:subject','negotiate:subject','runTrial:subject:trial',
  'offer:subject:agree','return:subject',
];
const refuse = [
  'read:point-site0-2:id-a','move:go-0-1','read:point-site1-2:id-b','move:go-1-2',
  'verify:subject','negotiate:subject','raise:subject:refusal0','move:go-2-0','closeInquiry:case',
];
const despair = [
  'move:e-ration-walkway','focus:hs_target_hero','attempt:hs_target_hero:pending-hs_target_hero',
  'move:e-walkway-logistics','read:hs_bounty_desk:doc_bounty_transcript','move:e-logistics-ration',
  'read:hs_voucher_desk:doc_empty_ration_stub','move:e-ration-walkway','verify:hs_target_hero',
  'negotiate:hs_target_hero','raise:hs_target_hero:note_refuse_empty_iou','move:e-walkway-berth',
  'allocate:hs_berth_allocator:rec_seat_diversion_order','move:e-berth-walkway',
  'allocate:hs_walkway_handover_post:state_seat_diverted_stranded',
  'offer:hs_target_hero:act_deal_diverted_seat_hero','return:hs_target_hero',
];
const discard = ['read:courier:read-receipt','takeMaterial:courier:take-original','discardMaterial:receipt-1'];

async function player() {
  const {chromium}=await import(pathToFileURL(resolve(pw)));
  const {server,url}=await serveUnified(resolve(root),0);
  let browser;
  try {
    browser=await chromium.launch({executablePath:chrome,headless:true,timeout:0,
      args:['--enable-unsafe-swiftshader','--disable-background-networking']});
    const page=await browser.newPage({viewport:{width:1350,height:940}});
    page.setDefaultTimeout(0);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    const control=selector=>page.locator(selector);
    const click=selector=>control(selector).click();
    const saved=row=>page.evaluate(key=>localStorage.getItem(key),slotKey(directory.rows.get(row)));
    let s,row;
    const raw=()=>saved(row);
    async function check() {
      await page.waitForFunction(revision=>document.querySelector('#message').textContent||
        (!document.querySelector('#start').disabled&&document.querySelector('#progress').dataset.revision===revision),
        String(s.view().revision));
      assert.deepEqual(errors,[]);
      assert.equal(await control('#message').textContent(),'');
      assert.equal(await control('#progress').getAttribute('data-revision'),String(s.view().revision));
      assert.equal(await control('#progress').getAttribute('data-phase'),s.view().phase);
      assert.equal(await raw(),s.raw);
    }
    async function open(id) {
      row=id;
      await page.goto(url+'?row='+row);
      assert.equal(await control('#case-row').inputValue(),id);
      await start();
    }
    async function start() {
      const old=await raw();
      await click('#start');
      if(old) await click('#confirm button[value=confirm]');
      const entry=directory.rows.get(row);
      s=await directory.consumer().createRun(entry.binding,entry.seed??7);
      await check();
      assert.equal(await control('#items').inputValue(),'');
      assert.equal(await control('#case-status').textContent(),'');
    }
    async function resume() {
      await page.reload();
      await click('#resume');
      await check();
      assert.equal(await control('#items').inputValue(),'');
    }
    const button=id=>control('[data-action='+JSON.stringify(id)+']').first();
    async function go(id,cancel=false) {
      const v=s.view(), action=find(s,id);
      assert(action?.enabled,id+' at '+v.position);
      const point=v.hotspots.find(p=>p.actions.includes(id));
      if(point) await page.selectOption('#target',point.id);
      if(action.type==='discard') await page.selectOption('#items',action.args.instanceId);
      assert(await button(id).isVisible(),id);
      assert(await button(id).isEnabled(),id);
      await button(id).click();
      const modal=await control('#confirm').isVisible();
      assert.equal(modal,!!(cancel||action.fieldReturn||action.fieldConfirmation||action.type==='discard'),id);
      if(modal) {
        await page.evaluate(()=>{
          window.dialogClosed=new Promise(done=>document.querySelector('#confirm').addEventListener('close',()=>done(),{once:true}));
        });
        await click(cancel?'#confirm button[value=cancel]':'#confirm button[value=confirm]');
        await page.evaluate(()=>window.dialogClosed);
      }
      if(!cancel) {
        const result=s.submit(command(s,id));
        assert(result.ok,id);
        s=await directory.consumer().loadSave(result.session.raw);
      }
      await check();
    }
    async function path(ids) {
      for(const id of ids) await go(id);
    }
    async function review(target,id) {
      await page.selectOption('#target',target);
      assert(await button(id).isEnabled(),id);
      await button(id).click();
      assert(await control('#review').isVisible());
      assert(await control('#review-content').textContent());
      await click('#review button');
      await check();
    }
    const status=()=>control('#case-status').textContent();
    const response=()=>control('#response').textContent();
    async function report() {
      await resume();
      assert.equal(s.view().phase,'complete');
      assert.equal(s.view().resultOnly,true);
      assert.doesNotMatch(await response(),/基准|标准时|parTime|最优用时/);
      assert.match(await response(),/分/);
      console.log(row,s.view().phase,s.view().revision,s.view().elapsed);
    }

    // The real page uses lowDifficultyHints:false. Inspect labels, titles,
    // disabled states and costs, including previously read choices.
    async function panel(id) {
      await page.selectOption('#target',id);
      return control('#target-actions button').evaluateAll(nodes=>nodes
        .filter(n=>/^(verify|focus|attempt):/.test(n.dataset.action))
        .map(n=>[n.textContent,n.title,n.disabled]));
    }
    for(const [name,subject,other,one] of identityPairs) {
      await open(name);
      const results=[];
      const people=[subject,other,...(name==='triumph.r04'?['hs_clinic_receiver']:[])];
      for(const id of people) {
        await start();
        const states=[await panel(id)];
        assert(find(s,'verify:'+id)&&!find(s,'verify:'+id).enabled);
        await go('focus:'+id);
        await go(firstAttempt(id));
        states.push(await response(),await panel(id));
        await go(one);
        await resume();
        states.push(await panel(id));
        await go(supplement(id));
        states.push(await response(),await panel(id));
        await start();
        await go(one);
        await go('focus:'+id);
        await go(firstAttempt(id));
        states.push(await response(),await panel(id));
        assert(!find(s,supplement(id))&&!snapshot(s).verified);
        results.push(states);
      }
      for(const result of results.slice(1)) assert.deepEqual(result,results[0],name);
      await start();
      const map=pointers(await directory.sourceMap(directory.rows.get(name)));
      for(const step of primaryRoutes[name]) {
        const id=choose(s.view(),map,step).id;
        if(id==='verify:'+subject) {
          assert.deepEqual(await panel(subject),await panel(other));
          await go('verify:'+other);
          assert(!snapshot(s).verified&&!snapshot(s).consentReceipt);
          await resume();
        }
        await go(id);
      }
      await report();
    }

    await open('desire.r10');
    await path(desire.slice(0,2));
    assert.match(await status(),/调查对象/);
    assert(!find(s,desire[8]));
    const attempt=command(s,desire[2]);
    await go(desire[2]);
    assert.match(await response(),/无法核实/);
    assert(!snapshot(s).verified&&!snapshot(s).consentReceipt);
    assert.equal(s.submit(command(s,'verify:subject')).ok,false);
    assert.equal(s.submit(attempt).reason.code,'staleRevision');
    await resume();
    await review('subject',desire[2]);
    await path(desire.slice(3,9));
    assert.match(await response(),/仍无法确认/);
    assert(!snapshot(s).verified&&!find(s,desire[8]));
    await path(desire.slice(9,13));
    assert.equal(find(s,'verify:subject').cost,0);
    await path(desire.slice(13,-1));
    await go(desire.at(-1),true);
    await go(desire.at(-1));
    await report();
    await start();
    assert(!snapshot(s).flags);
    assert(!find(s,'closeInquiry:case'));
    await path(desire.slice(0,3));
    await go('closeInquiry:case',true);
    await go('closeInquiry:case');
    await resume();
    assert.equal(s.view().phase,'failed');
    assert.match(await response(),/身份未核实/);
    assert(!s.view().report&&!snapshot(s).consentReceipt);
    await start();
    await path(refuse.slice(0,4));
    assert.equal(find(s,'verify:subject').cost,1);
    await path(refuse.slice(4,7));
    assert.match(await status(),/均已被拒绝/);
    await go(refuse[7]);
    await resume();
    assert.match(await status(),/均已被拒绝/);
    await go(refuse.at(-1),true);
    await go(refuse.at(-1));
    await resume();
    assert.match(await response(),/未执行送还/);
    assert.equal(s.view().phase,'failed');
    assert(!s.view().report&&!snapshot(s).consentReceipt&&!s.view().actions.length);
    const closed=s.raw;
    console.log(row,'closed after refusal',s.view().revision);

    await open('despair.r05');
    await path(despair.slice(0,3));
    await resume();
    await path(despair.slice(3,11));
    assert(!find(s,'closeInquiry:case'));
    assert.doesNotMatch(await status(),/均已被拒绝/);
    await path(despair.slice(11));
    await report();
    await start();
    const limit=s.view().timeLimit;
    for(let i=0;i<limit;i++) await go(i%2?'move:e-logistics-ration':'move:e-ration-logistics');
    await resume();
    assert.equal(s.view().phase,'failed');
    assert.match(await response(),/时数已耗尽/);
    console.log(row,'exhausted',limit);

    await open('war.r07');
    await path(discard.slice(0,2));
    await go(discard[2],true);
    await go(discard[2]);
    await resume();
    assert(!s.view().box.items.some(item=>item.instanceId==='receipt-1'));
    await open('royal-mandate.r05');
    await go('talk:hs_peddler');
    await review('hs_peddler','talk:hs_peddler');
    await page.selectOption('#items','echo-clip');
    await start();
    assert.equal(await saved('desire.r10'),closed);
    assert.deepEqual(errors,[]);
    console.log('Discard, free review, restart and slot isolation passed');
  } finally {
    try { await browser?.close(); } finally { server.close(); }
  }
}
if(pw) await player();
