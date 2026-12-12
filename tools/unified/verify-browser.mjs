import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {execute,loadBuild,sha} from './verify.mjs';
import {crossSiteHandoffRoutes,pursuitR04RescueFirst,pursuitR12Revisit,trendR05OriginalRoutes,uprisingR04OpenFirst,
  uprisingR12OpenFirst,trendR04Revisit,uprisingR11PublishFirst,privateReviewPaths,testimonyPaths,independentReviewPaths,trialRevisits,arrangementFirst,arrangementRevisits,
  continuityFirst,continuityRevisits,continuityDeadlines,custodyFirst,custodyRevisits,custodyDeadlines,
  contactHandoffCases,witnessedStatementCases,escortedReviewCases,escortedReviewVisit,escortedReviewEdges,
  signRecovery,signAll,signRevisit,signLimits,pledgedReturnPaths,siteReturnPaths,protectedReviewPaths,
  accountabilityCases,accountabilityRevisits,primaryRoutes,reliefRecovery,reliefEarly,reliefRevisits,reliefCycles,reliefPad,relocationFirst,relocationRevisits,relocationLimits} from './routes.mjs';
import {serveUnified} from './serve.mjs';

const [root,playwright,chrome,reportPath,output] = process.argv.slice(2);
assert(root && playwright && chrome && reportPath && output,
  'Usage: node tools/unified/verify-browser.mjs BUILD_ROOT PLAYWRIGHT_MODULE CHROME NODE_REPORT BROWSER_REPORT');
const {chromium} = await import(pathToFileURL(resolve(playwright)));
const {first,complete,alternatives=[]} = JSON.parse(await readFile(reportPath,'utf8'));
const build = await loadBuild(resolve(root));
const {directory} = build;
const {server,url} = await serveUnified(root,0);
const profile = await mkdtemp(join(tmpdir(),'unified-chrome-'));
const moduleResponses = new Map(), pending = [], issues = [];
let context;

function raw(page,row) {
  return page.evaluate(row => {
    const key = Object.keys(localStorage).find(key =>
      key.startsWith('summoning-unified-isolated:') && key.includes(':'+row+':{'));
    return key ? localStorage.getItem(key) : null;
  },row);
}

async function progress(page,revision) {
  await page.waitForFunction(revision => {
    const dataset = document.querySelector('#progress').dataset;
    const message = document.querySelector('#message');
    if (message.dataset.code) throw new Error(message.textContent);
    return dataset.revision === String(revision) && !document.querySelector('#case-row').disabled;
  },revision);
  return page.locator('#progress').evaluate(element => ({...element.dataset}));
}

async function open(address) {
  const page = await context.newPage();
  page.on('response',response => {
    const path = new URL(response.url()).pathname.slice(1);
    if (!Object.hasOwn(directory.fingerprints.runtime,path) || moduleResponses.has(path)) return;
    pending.push(response.body().then(bytes => moduleResponses.set(path,sha(bytes))));
  });
  await page.goto(address,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(() => !document.querySelector('#case-row').disabled);
  return page;
}

async function use(page,session,id,{cancel=false}={}) {
  const view = session.view();
  const action = view.actions.find(action => action.id === id && action.enabled);
  assert(action,id+' not enabled at '+view.position);
  const hotspot = view.hotspots.find(point => point.actions.includes(id))?.id;
  assert(hotspot,id+' has no hotspot');
  const instance = action.v03Args?.instanceId ?? action.args?.instanceId;
  const item = view.box.items.find(item => item.instanceId === instance) ??
    (id.startsWith('use:') && view.box.items.find(item => id.endsWith(':'+item.instanceId)));
  if(item) await page.selectOption('#items',item.instanceId);
  await page.selectOption('#target',hotspot);
  await page.locator('button[data-action='+JSON.stringify(id)+']').click();
  const dialog = page.locator('#confirm');
  if (await dialog.evaluate(node => node.open)) {
    await dialog.locator(`button[value=${cancel?'cancel':'confirm'}]`).click();
  } else assert(!cancel,id+' lacks a confirmation');
}

async function traceRefusal(page,address,row,steps,{afterAction,afterReady=false,lateDisclosure=false,afterFiling=false,contractProof=false,initial=[],refusalRoute}={}) {
  const branch = afterAction?steps.indexOf(afterAction):afterReady?steps.findIndex(id=>id.startsWith('readyCollaborator:')):
    afterFiling?steps.findIndex(id=>id.startsWith('fileDisclosureDossier:')):
    contractProof?steps.findIndex(id=>contractStep(id))-1:steps.indexOf('negotiate:subject');
  assert(refusalRoute||branch>=0);
  const route=refusalRoute??(lateDisclosure?lateDisclosureRefusal(row,steps):[...initial,...steps.slice(0,branch+1),'raise:subject:refusal0']);
  const claim=route.at(-1).split(':').at(-1);
  await page.locator('#start').click();
  await page.locator('#confirm button[value=confirm]').click();
  await progress(page,0);
  for (const [index,id] of route.entries()) {
    const session = await directory.consumer().loadSave(await raw(page,row));
    if(reviewPlans[row]?.escort&&id.startsWith('raise:')) {
      const {review,escort}=reviewPlans[row],view=session.view();
      const present=view.sceneActors.some(actor=>actor.id===escort);
      const choice=view.actions.find(action=>action.id===review);
      assert.equal(choice.enabled,present);
      await page.selectOption('#target',choice.args.targetId);
      const control=page.locator('button[data-action='+JSON.stringify(review)+']');
      assert(await control.isVisible());
      assert.equal(await control.isDisabled(),!present);
      if(!present) assert.equal(await control.getAttribute('title'),choice.disabledReason.text);
    }
    await use(page,session,id);
    await progress(page,index+1);
  }
  const saved = await raw(page,row);
  await page.close();
  const resumed = await open(address);
  try {
    await resumed.locator('#resume').click();
    const state = await progress(resumed,route.length);
    assert.equal(state.phase,'explore');
    assert.equal(await raw(resumed,row),saved);
    const view = (await directory.consumer().loadSave(saved)).view();
    assert.equal(view.evidence.find(fact=>fact.id===claim)?.kind,'claim');
    assert.equal(view.consentReceipt,null);
    assert.equal(view.report,null);
    assert(!view.actions.some(action=>action.enabled&&steps.slice(-3).includes(action.id)));
    if(row==='desire.r10') {
      assert([7,10].includes(view.elapsed));
      assert.equal(view.fieldTrialState.environment.siteCheck?.revision??0,view.elapsed===10?7:0);
      assert.equal(view.fieldTrialState.trial,null);
      assert(!view.actions.some(a=>a.enabled&&/^(checkReturnSite|runTrial|offer|return|raise):/.test(a.id)));
    }
    if(row==='lost.r05') {
      const {carriedReturnState:property,undertakingReceipt}=JSON.parse(saved).state;
      assert.deepEqual([property.phase,property.redemption?.revision,undertakingReceipt],
        route.length===9?['redeemed',3,null]:['pledged',undefined,null]);
      assert(!view.actions.some(a=>a.enabled&&/^(restoreProperty|sign|offer|return|raise):/.test(a.id)));
    }
    if(row==='fall.r04') {
      const s=JSON.parse(saved).state;
      assert.deepEqual([s.elapsed,s.evidence.includes('scene')],route.length===8?[8,true]:[7,false]);
      assert.deepEqual(s.witnessProtection,{protection:null,account:null});
      assert.equal(s.independentReviewReceipt,null);
      assert(!view.actions.some(a=>a.enabled&&/^(compare|raise|offer|return):/.test(a.id)));
    }
    if(row==='fall.r08') {
      const s=JSON.parse(saved).state;
      assert.deepEqual([s.elapsed,s.testimonyReceipt,s.evidence.includes('private')],afterAction?[11,null,true]:[7,null,false]);
      assert(!view.actions.some(a=>a.enabled&&/^(compare|giveTestimony|raise|offer|return):/.test(a.id)));
    }
    if(row==='trend.r08') {
      const s=JSON.parse(saved).state;
      assert.deepEqual([s.elapsed,s.privateReviewReceipt,s.evidence.includes('check')],afterAction?[9,null,true]:[7,null,false]);
      assert(!view.actions.some(a=>a.enabled&&/^(compare|destroyReviewRecord|raise|offer|return):/.test(a.id)));
    }
    if(row==='desire.r11') {
      const {accountability,obligations}=JSON.parse(saved).state;
      assert.equal(accountability,null);
      assert.equal(obligations['desire-r11-dispute'],route.some(x=>x.startsWith('releaseObligation:'))?'released':'active');
      assert(!view.actions.some(a=>a.enabled&&/^(raise|offer|return|compare|releaseObligation|holdIssuer):/.test(a.id)));
    } else if(accountabilityRevisits[row]) {
      const {accountability,publicDisclosureState}=JSON.parse(saved).state;
      const publication=Object.values(publicDisclosureState)[0];
      assert.equal(publication.followup,null);
      assert.deepEqual(accountability,publication.publish?.accountability??null);
      assert(!view.actions.some(a=>a.enabled&&/^(raise|offer|return|followPublicDisclosure|publishDisclosure):/.test(a.id)));
    }
    if(stagedSteps[row]) {
      const {preventionState,history}=JSON.parse(saved).state;
      const stopped=history.find(step=>step.id===stagedSteps[row].stop);
      assert.deepEqual(preventionState,{status:'refused',result:stopped?.event.prevention??null});
      assert(!view.actions.some(action=>action.enabled&&action.id===stagedSteps[row].finish));
    }
    if(preventionSteps[row]) {
      const {preventionState:record,history}=JSON.parse(saved).state;
      assert.deepEqual([record.status,record.result],['refused',null]);
      const checked=history.find(step=>step.id===preventionSteps[row]);
      if(row==='fall.r11') assert.deepEqual(record.preservation,checked?.event.preservation??null);
    }
    if(row==='pursuit.r12') {
      assert.equal(JSON.parse(saved).state.obligations['pursuit-r12-dispute'],'released');
      assert(['clean','neutral'].every(id=>view.evidence.some(f=>f.id===id)));
    }
    if(relocationFirst[row]) {
      const escort=row==='trend.r07';
      assert.equal(view.elapsed,escort?(route.length===1?1:3):(route.length===6?6:8));
      assert(!view.actions.some(action=>/^(sign|relocate|return):/.test(action.id)));
      if(!escort) {
        assert.equal(await resumed.locator('#target option[value="point-site2-5"]').count(),0);
        assert.equal(await resumed.locator('button[data-action="sign:point-site2-5"]').count(),0);
      }
    }
    if(custodyFirst[row]) {
      const {custodyState:record,elapsed}=JSON.parse(saved).state;
      const shared=row==='reform.r12';
      assert.equal(elapsed,shared?(record.seal?12:8):(record.seal?9:6));
      assert.equal(!!record.witness,!!record.seal);
      assert.equal(record.completion,null);
      assert(!view.actions.some(a=>a.enabled&&/^(witnessCustody|sealCustody|shareCustody|sign|offer|return):/.test(a.id)));
    }
    if(continuityFirst[row]) {
      const {continuityState:record,elapsed}=JSON.parse(saved).state;
      const trial=row==='despair.r11', isolated=!!record.isolation;
      assert.equal(elapsed,(trial?6:7)+(isolated?3:0));
      assert.equal(record.status,isolated?'isolated':'initial');
      assert.equal(!!record.trial,trial&&isolated);
      assert.equal(record.verification,null);
      assert(!view.actions.some(a=>a.enabled&&/^(testContinuity|isolateFunction|verifyContinuity|offer|return):/.test(a.id)));
    }
    if(arrangementFirst[row]) {
      const {arrangementState:record,elapsed}=JSON.parse(saved).state;
      const issued=row==='trend.r12', late=!!record.release;
      assert.equal(elapsed,(issued?7:6)+(late?2:0));
      assert.equal(record.confirmation,null);
      assert.equal(Boolean(record.credential),issued&&late);
      assert.equal(view.evidence.some(f=>f.id===(issued?'pass':'stop')),late);
      assert(!view.actions.some(a=>a.enabled&&/^(releaseObligation|issueCredential|compare|offer|return):/.test(a.id)));
    }
    if(trialRevisits[row]) {
      const {fieldTrialState:record,history}=JSON.parse(saved).state;
      assert(!view.actions.some(a=>a.enabled&&/^(runTrial|recoverTrial|compare|offer|return):/.test(a.id)));
      assert.equal(record.recovery,null);
      const trial=history.find(step=>step.event.type==='field-trial');
      assert.equal(record.status,trial?'pending-recovery':'untried');
      assert.deepEqual(record.trial,trial?.event.trial??null);
      if(afterAction) assert.equal(route.length,row==='lost.r06'?8:10);
    }
    if(row==='cult.r04') {
      assert.equal(view.elapsed,refusalRoute?7:10);
      assert.equal(view.evidence.some(f=>f.id==='meet'),!refusalRoute);
      assert(!view.actions.some(a=>a.enabled&&/^(completeHandoff|offer|return):/.test(a.id)));
    }
    const handoff=JSON.parse(saved).state.localHandoffState;
    if(reviewPlans[row]) {
      assert.equal(Boolean(handoff.review),!!afterAction);
      assert(!view.actions.some(action=>action.enabled&&action.id===reviewPlans[row].review));
    }
    if(handoff&&!Object.hasOwn(handoff,'ready')) {
      assert.equal(handoff.complete,null);
      assert(!view.actions.some(action=>action.enabled&&action.id.startsWith('completeHandoff:')));
    }
    if(row==='uprising.r04') {
      assert(['trap','receive'].every(id=>view.evidence.some(f=>f.id===id)));
      assert(!view.evidence.some(f=>f.id==='rescue'));
    }
    if (afterReady) {
      assert.equal(handoff.ready.revision,branch+1);
      assert.equal(handoff.complete,null);
    }
    const disclosure=Object.values(JSON.parse(saved).state.publicDisclosureState??{})[0];
    if(row==='triumph.r12') {
      const published=route.some(id=>id.startsWith('publishDisclosure:'));
      assert.deepEqual([view.elapsed,!!disclosure.publish,disclosure.followup],[published?10:7,published,null]);
      if(published) assert.equal(disclosure.publish.contractRevision,disclosure.contract.revision);
      assert(!view.actions.some(a=>a.enabled&&(disclosureStep(a.id)||/^(raise|offer|return):/.test(a.id))));
    }
    if(lateDisclosure) {
      const [past,blocked]=Object.hasOwn(disclosure,'prepare')?['prepare','publish']:['publish','followup'];
      assert(disclosure[past]);
      assert.equal(disclosure[blocked],null);
      assert(!view.actions.some(action=>action.enabled&&disclosureStep(action.id)));
    }
    if(afterFiling) {
      assert.deepEqual([disclosure.file.revision,disclosure.public,disclosure.hearing],[branch+1,null,null]);
      assert(!view.actions.some(action=>action.enabled&&(dossierStep(action.id)||action.id.startsWith('return:'))));
    }
    if(contractProof) {
      const {contractReceipts,obligations}=JSON.parse(saved).state;
      assert.deepEqual([contractReceipts,Object.values(obligations)],[{},['active']]);
      assert(!view.actions.some(action=>action.enabled&&(contractStep(action.id)||action.id.startsWith('offer:'))));
    }
    return {revision:route.length,site:state.position,coldSha256:sha(saved),
      ...(afterFiling?{claim,fileRevision:disclosure.file.revision}:{}),
      ...(lateDisclosure||row==='triumph.r12'?{claim,disclosure}:{}),
      ...(afterReady?{readyRevision:handoff.ready.revision}:{})};
  } finally {
    await resumed.close();
  }
}

async function resumeCorrection(page,address,row,id,revision,{beforeIdentity=false}={}) {
  const saved=await raw(page,row);
  const {publicCorrectionState,consentReceipt,history,verified}=JSON.parse(saved).state;
  const {reconcile,publish}=publicCorrectionState;
  if(beforeIdentity) assert.equal(verified,null);
  const event=history.at(-1).event;
  if(id.startsWith('reconcilePublicRecord:')) {
    assert.equal(event.type,'public-record-reconciled');
    assert.deepEqual([reconcile.revision,publish,consentReceipt],[revision,null,null]);
  } else if(id.startsWith('publishPublicCorrection:')) {
    assert.equal(event.type,'public-record-corrected');
    assert.deepEqual([publish.revision,publish.reconcileRevision,consentReceipt],[revision,reconcile.revision,null]);
  } else {
    assert.equal(event.type,'agreed');
    assert.deepEqual([consentReceipt.revision,consentReceipt.publicCorrectionRevision],[revision,publish.revision]);
  }
  await page.close();
  const resumed=await open(address);
  await resumed.locator('#resume').click();
  assert.equal((await progress(resumed,revision)).phase,'explore');
  assert.equal(await raw(resumed,row),saved);
  return {page:resumed,stage:{action:id,revision,reconcileRevision:reconcile.revision,publishRevision:publish?.revision??null,
    identified:!!verified,coldSha256:sha(saved)}};
}

const correctionStep=id=>/^(reconcilePublicRecord|publishPublicCorrection):/.test(id);
const summoningSourceStep=id=>/^(confirmSourceProtection|cutSummoningSource|verifySummoningSource):/.test(id);
const warChoiceStep=id=>id.endsWith(':explain-return')||id.endsWith(':ask-both-to-leave')||id.startsWith('offer:');

async function resumeWarChoice(page,address,row,id,revision) {
  const saved=await raw(page,row);
  const {actorPositions,consentReceipt,history}=JSON.parse(saved).state;
  const event=history.at(-1).event;
  if(id.startsWith('offer:')) {
    assert.equal(event.type,'agreed');
    assert.equal(consentReceipt.offerId,id.split(':').at(-1));
    assert.equal(consentReceipt.basisRevision,event.basisRevision);
    const basis=history[consentReceipt.basisRevision-1].event;
    assert.equal(basis.type,consentReceipt.offerId==='choose-return'?'relocated':'researched');
  } else {
    assert.equal(consentReceipt,null);
    if(id.startsWith('relocate:')) {
      assert.deepEqual(event.actors,['royal-coach','escort']);
      assert.deepEqual([actorPositions['royal-coach'],actorPositions.escort],['warehouse-outside','warehouse-outside']);
    }
  }
  await page.close();
  const resumed=await open(address);
  await resumed.locator('#resume').click();
  assert.equal((await progress(resumed,revision)).phase,'explore');
  assert.equal(await raw(resumed,row),saved);
  return {page:resumed,stage:{action:id,revision,basisRevision:consentReceipt?.basisRevision??null,coldSha256:sha(saved)}};
}

async function resumeSummoningSource(page,address,row,id,revision,{before=false,unidentified=false}={}) {
  const saved=await raw(page,row);
  const {summoningSourceState:state,consentReceipt,history,verified}=JSON.parse(saved).state;
  if(unidentified) assert.equal(verified,null);
  const event=history.at(-1).event;
  if(before) assert.deepEqual([state.mode,state.records.cut,consentReceipt],['active',undefined,null]);
  else if(id.startsWith('offer:')) {
    assert.equal(event.type,'agreed');
    assert.deepEqual([consentReceipt.revision,consentReceipt.sourceCutRevision],[revision,state.records.cut.revision]);
  } else {
    const operation=event.sourceRecord;
    assert.deepEqual(state.records[operation.resultFact],operation);
    assert.equal(operation.revision,revision);
    assert.equal(operation.instanceKey,state.instanceKey);
    assert.equal(consentReceipt,null);
    if(event.type==='source-protection-confirmed') assert.equal(state.mode,'active');
    else assert.equal(state.mode,'disconnected');
  }
  await page.close();
  const resumed=await open(address);
  await resumed.locator('#resume').click();
  assert.equal((await progress(resumed,revision)).phase,'explore');
  assert.equal(await raw(resumed,row),saved);
  return {page:resumed,stage:{action:id,before,revision,identified:!!verified,mode:state.mode,
    records:Object.fromEntries(Object.entries(state.records).map(([fact,record])=>[fact,record.revision])),coldSha256:sha(saved)}};
}

const disclosureStep=id=>/^(issueDisclosurePermit|signWitnessContract|preparePublicDisclosure|publishDisclosure|followPublicDisclosure):/.test(id);
const statementCheckpoint=(row,id)=>['uprising.r12','triumph.r12'].includes(row)&&['verify:subject','negotiate:subject','offer:subject:agree'].includes(id);

async function resumeDisclosure(page,address,row,id,revision,{beforeIdentity=false}={}) {
  const saved=await raw(page,row);
  const {publicDisclosureState,consentReceipt,history,verified}=JSON.parse(saved).state;
  const [record]=Object.values(publicDisclosureState);
  if(beforeIdentity) assert.equal(verified,null);
  const event=history.at(-1).event;
  if(id.startsWith('offer:')) {
    assert.equal(event.type,'agreed');
    assert.deepEqual([consentReceipt.consent,consentReceipt.revision,consentReceipt.disclosureRevision,
      consentReceipt.disclosureBasisRevision],[true,revision,record.publish.revision,(record.followup??record.publish).revision]);
  } else if(statementCheckpoint(row,id)) {
    assert.equal(event.type,id==='verify:subject'?'identified':'opened');
    assert.equal(record.publish,null);
    assert.equal(verified,'subject');
  } else {
    const receipt=event.disclosure;
    assert.deepEqual(receipt,record[receipt.stage]);
    assert.equal(receipt.revision,revision);
    assert.equal(consentReceipt,null);
    for(const input of receipt.inputs) {
      assert.equal(history[input.revision-1].id,input.actionId);
      assert(history[input.revision-1].event.facts.includes(input.fact));
    }
    if(row==='triumph.r12') {
      const expected={
        permit:['disclosure-permitted','point-site2-3'],contract:['witness-contract-signed','point-site2-4'],
        publish:['statement-published','subject'],followup:['statement-archived','point-site2-4'],
      };
      assert.equal(receipt.method,'witnessed-statement');
      assert.deepEqual([event.type,receipt.target],expected[receipt.stage]);
      if(receipt.stage==='publish') {
        assert.deepEqual([verified,receipt.permitRevision,receipt.contractRevision],
          ['subject',record.permit.revision,record.contract.revision]);
        assert.equal(history[receipt.identityRevision-1].event.type,'identified');
        assert.equal(history[receipt.openedRevision-1].event.type,'opened');
      } else if(receipt.stage==='followup') {
        assert.deepEqual([receipt.target,receipt.contractRevision,receipt.publicationRevision],
          [record.contract.target,record.contract.revision,record.publish.revision]);
      }
    } else if(row==='uprising.r12') {
      assert.equal(receipt.method,'subject-statement');
      if(receipt.stage==='prepare') {
        assert.deepEqual([event.type,receipt.target,record.publish],['public-disclosure-prepared','point-site2-3',null]);
        assert.equal(verified,revision===8?'subject':null);
      } else {
        assert.deepEqual([event.type,receipt.target,receipt.at,verified],['material-disclosed','subject','site2','subject']);
        assert.equal(history[receipt.openedRevision-1].id,'negotiate:subject');
        assert.deepEqual(receipt.inputs.map(input=>input.revision),[record.prepare.revision,
          history.findIndex(entry=>entry.id==='read:point-site1-3:promise')+1]);
      }
    } else if(record.prepare&&receipt.stage==='publish') {
      assert.equal(event.type,'hearing-dossier-submitted');
      assert.deepEqual(receipt.inputs.map(input=>input.revision),[record.prepare.revision]);
    }
    if(receipt.stage==='followup') assert.deepEqual(receipt.inputs.map(input=>input.revision),[record.publish.revision]);
  }
  await page.close();
  const resumed=await open(address);
  await resumed.locator('#resume').click();
  assert.equal((await progress(resumed,revision)).phase,'explore');
  assert.equal(await raw(resumed,row),saved);
  if(row==='triumph.r12') {
    const view=(await directory.consumer().loadSave(saved)).view();
    const enabled=verb=>view.actions.filter(a=>a.enabled&&a.id.startsWith(verb+':')).length;
    const opened=history.some(e=>e.event.type==='opened');
    assert.equal(enabled('raise'),opened&&!record.followup?2:0);
    assert.equal(enabled('publishDisclosure'),opened&&record.permit&&record.contract&&!record.publish?1:0);
    assert.equal(enabled('followPublicDisclosure'),record.publish&&!record.followup?1:0);
    assert.equal(enabled('offer'),record.followup&&!consentReceipt?1:0);
    assert.equal(enabled('return'),consentReceipt?1:0);
  }
  if(row==='uprising.r12') {
    const view=(await directory.consumer().loadSave(saved)).view();
    const enabled=id=>view.actions.some(a=>a.enabled&&a.id===id);
    assert.equal(enabled('raise:subject:refusal0'),!record.publish&&history.some(e=>e.event.type==='opened'));
    assert.equal(enabled('offer:subject:agree'),!!record.publish&&!consentReceipt);
    assert.equal(enabled('return:subject'),!!consentReceipt);
  }
  return {page:resumed,stage:{action:id,revision,event:event.type,identified:!!verified,
    publicationRevision:record.publish?.revision??null,coldSha256:sha(saved)}};
}

function lateDisclosureRefusal(row,steps) {
  if(row==='uprising.r12') return [...steps.slice(0,steps.indexOf('negotiate:subject')+1),'raise:subject:refusal0'];
  const stop=steps.findIndex(id=>id.startsWith(row==='triumph.r11'?'preparePublicDisclosure:':'publishDisclosure:'));
  assert(stop>=0);
  const prefix=steps.slice(0,stop+1);
  if(row==='cult.r12') prefix.push(...steps.slice(stop+1).filter(id=>/^(move|verify|negotiate):/.test(id)));
  return [...prefix,'raise:subject:'+(row==='outsider.r12'?'refusal1':'refusal0')];
}

async function resumeActionOffer(page,address,row,id,revision) {
  const saved=await raw(page,row);
  const {history,consentReceipt}=JSON.parse(saved).state;
  if(id.startsWith('offer:')) {
    const {event}=history.at(-1);
    assert.deepEqual([event.type,event.offer,event.target,event.at],['agreed',id.split(':').at(-1),'subject','site2']);
    assert.deepEqual([consentReceipt.revision,consentReceipt.recipientId,consentReceipt.at],[revision,'subject','site2']);
    assert.deepEqual(consentReceipt.actionBasis,event.actionBasis);
    for(const basis of consentReceipt.actionBasis) {
      assert(basis.revision<revision);
      const used=history[basis.revision-1];
      assert.deepEqual([used.id,used.event.target,used.event.at],[basis.actionId,basis.target,basis.at]);
      assert(used.event.facts.includes(basis.record));
      if(basis.openedRevision) assert.equal(history[basis.openedRevision-1].event.type,'opened');
    }
  } else assert.equal(consentReceipt,null);
  await page.close();
  const resumed=await open(address);
  await resumed.locator('#resume').click();
  assert.equal((await progress(resumed,revision)).phase,'explore');
  assert.equal(await raw(resumed,row),saved);
  return {page:resumed,stage:{revision,offer:consentReceipt?.offerId??null,
    actionBasis:consentReceipt?.actionBasis??null,coldSha256:sha(saved)}};
}

const dossierStep=id=>/^(fileDisclosureDossier|publishDossier|verifyDossierHearing|offer):/.test(id);

async function resumeDossier(page,address,row,id,revision) {
  const saved=await raw(page,row);
  const {publicDisclosureState,consentReceipt,history}=JSON.parse(saved).state;
  const [record]=Object.values(publicDisclosureState);
  const {file,public:published,hearing}=record;
  const event=history.at(-1).event;
  const active=published??hearing;
  assert(file&&!(published&&hearing));
  if(id.startsWith('fileDisclosureDossier:')) {
    assert.equal(event.type,'dossier-filed');
    assert.deepEqual([file.revision,active,consentReceipt],[revision,null,null]);
    assert.equal(file.inputs.length,2);
    assert.equal(history[file.inputs[0].openedRevision-1].event.type,'opened');
  } else if(id.startsWith('offer:')) {
    assert.equal(event.type,'agreed');
    assert.deepEqual([consentReceipt.consent,consentReceipt.offerId,consentReceipt.revision,
      consentReceipt.fileRevision,consentReceipt.disclosureMethod,consentReceipt.disclosureRevision],
    [true,id.split(':').at(-1),revision,file.revision,active.method,active.revision]);
  } else {
    assert.equal(event.type,published?'dossier-published':'dossier-hearing-verified');
    assert.deepEqual([active.revision,active.fileRevision,consentReceipt],[revision,file.revision,null]);
    assert.deepEqual(event.disclosure,active);
  }
  await page.close();
  const resumed=await open(address);
  await resumed.locator('#resume').click();
  assert.equal((await progress(resumed,revision)).phase,'explore');
  assert.equal(await raw(resumed,row),saved);
  return {page:resumed,stage:{action:id,revision,event:event.type,fileRevision:file.revision,
    method:active?.method??null,resolutionRevision:active?.revision??null,coldSha256:sha(saved)}};
}

const contractStep=id=>/^(settleObligation|releaseObligation):/.test(id);
const contractCheckpoint=(id,next)=>contractStep(id)||id.startsWith('offer:')||typeof next==='string'&&contractStep(next);

async function resumeContract(page,address,row,id,revision) {
  const saved=await raw(page,row);
  const {contractReceipts,obligations,consentReceipt,history,inventory,transaction}=JSON.parse(saved).state;
  const [relationId]=Object.keys(obligations), receipt=contractReceipts[relationId], mode=obligations[relationId];
  const event=history.at(-1).event;
  assert.deepEqual(inventory,{});
  assert.equal(transaction,undefined);
  if(id.startsWith('offer:')) {
    assert.equal(event.type,'agreed');
    assert.deepEqual([consentReceipt.recipientId,consentReceipt.offerId,consentReceipt.consent,consentReceipt.obligationRelationId,
      consentReceipt.obligationOutcome,consentReceipt.obligationRevision],[receipt.target,id.split(':').at(-1),true,relationId,mode,receipt.revision]);
  } else if(contractStep(id)) {
    assert.equal(event.type,mode==='settled'?'obligation-settled':'obligation-released');
    assert.deepEqual(receipt,event.contractReceipt);
    assert.deepEqual([receipt.revision,receipt.received,consentReceipt],[revision,mode==='settled',null]);
    assert(receipt.contractRevision<receipt.verificationRevision&&receipt.verificationRevision<receipt.revision);
  } else assert.deepEqual([mode,receipt,consentReceipt],['active',undefined,null]);
  await page.close();
  const resumed=await open(address);
  await resumed.locator('#resume').click();
  assert.equal((await progress(resumed,revision)).phase,'explore');
  assert.equal(await raw(resumed,row),saved);
  return {page:resumed,stage:{action:id,revision,event:event.type,mode,receiptRevision:receipt?.revision??null,coldSha256:sha(saved)}};
}

async function traceOriginalContracts(address,row,build) {
  const entry=build.directory.rows.get(row);
  const results=[];
  for(const route of trendR05OriginalRoutes) {
    const {session,steps}=await execute(build,entry,route);
    const {revision,elapsed,report}=session.view();
    assert.deepEqual([elapsed,report.score],[13,96]);
    results.push(await traceAlternate(address,row,{revision,elapsed,score:report.score,coldSha256:sha(session.raw),
      steps:steps.map(({command})=>command.actionId)},{contract:true}));
  }
  return results;
}

const identityCheckStep=id=>/^(read:point-site0-2:purge|compare:subject:period|offer:subject:agree)$/.test(id);

async function resumeIdentityCheck(page,address,row,id,revision,earlyWitness) {
  const saved=await raw(page,row);
  const {history,evidence,verified,consentReceipt}=JSON.parse(saved).state;
  const event=history.at(-1).event;
  const sequence=history.map(entry=>entry.event);
  const opened=sequence.findIndex(event=>event.type==='opened');
  const identified=sequence.findIndex(event=>event.type==='identified'&&event.outcome==='confirmed');
  const witness=sequence.findIndex(event=>event.facts?.includes('witness'));
  assert.equal(verified,'subject');
  assert(identified>=0);
  if(id.startsWith('read:')) {
    assert.deepEqual([event.type,event.target,event.facts,consentReceipt],['researched','point-site0-2',['purge'],null]);
    assert.equal(evidence.includes('witness'),earlyWitness);
    assert.equal(opened<0,earlyWitness);
    if(earlyWitness) assert(witness<identified);
  } else if(id.startsWith('compare:')) {
    assert.deepEqual([event.type,event.at,event.target,history.at(-1).args.materialIds,consentReceipt],
      ['compared','site1','subject',['purge','witness'],null]);
    assert(opened>=0&&opened<revision-1);
  } else {
    assert.equal(event.type,'agreed');
    assert.deepEqual([consentReceipt.recipientId,consentReceipt.offerId,consentReceipt.revision,consentReceipt.consent],
      ['subject','agree',revision,true]);
  }
  await page.close();
  const resumed=await open(address);
  await resumed.locator('#resume').click();
  assert.equal((await progress(resumed,revision)).phase,'explore');
  assert.equal(await raw(resumed,row),saved);
  return {page:resumed,stage:{action:id,revision,event:event.type,opened:opened>=0,earlyWitness,coldSha256:sha(saved)}};
}

const departureStep=id=>/^(relocate:|offer:subject:|move:go-0-2$)/.test(id);
const preventionSteps={'pursuit.r11':'read:point-site1-4:chain','fall.r11':'read:point-site2-3:check'};
const materialCheckStep=(id,row)=>/^(compare:subject:|offer:subject:agree$)/.test(id)||id===preventionSteps[row]||
  row==='fall.r04'&&['protectWitness:point-site0-3','read:point-site0-4:voice','read:point-site2-3:scene'].includes(id)||
  row==='fall.r08'&&id==='giveTestimony:subject:court'||
  row==='trend.r08'&&['negotiate:subject','destroyReviewRecord:subject:destroy'].includes(id);
const materialCheckPlans={
  'fall.r04':{judge:['scene','voice']},
  'fall.r08':{private:['power','chain','secret']},
  'trend.r08':{check:['id-a','id-b','copy']},
  'pursuit.r11':{stop:['chain','audit']},
  'fall.r11':{stop:['check','appeal']},
  'lost.r11':{repair:['order']},
  'fall.r06':{witness:['timeline']},
  'outsider.r08':{secret:['private','page'],origin:['id-b']},
  'fall.r10':{safe:['route','receive']},
};
const stagedSteps={
  'trend.r04':{stop:'compare:subject:stop',finish:'completeHandoff:point-site2-3:patrol-handoff',result:'takeover'},
  'uprising.r11':{stop:'preventAtSite:point-site1-3:stop',finish:'publishDisclosure:point-site2-3:uprising-r11-dispute',result:'reveal'},
};
const reviewPlans={
  'despair.r08':{review:'read:point-site2-4:verify',finish:'completeHandoff:subject:group-evacuation',escort:'point-site0-3'},
  'despair.r10':{review:'read:point-site1-3:signal',finish:'completeHandoff:subject:post-handoff',initial:[],early:6},
  'reform.r09':{review:'read:point-site2-3:retest',finish:'completeHandoff:point-site2-4:rules-handoff',
    initial:['read:optional-report:report'],early:8},
};
const transactionStages={
  'desire.r10':{'releaseTracking:point-site1-3:track':'tracking-released',
    'checkContractRange:point-site1-3:limit':'contract-range-checked','checkReturnSite:point-site2-3:neutral':'return-site-checked',
    'runTrial:subject:trial':'field-trial','offer:subject:agree':'agreed'},
  'lost.r05':{'redeemPledge:point-site0-2':'pledge-redeemed','sign:point-site1-3':'signed',
    'restoreProperty:subject':'property-restored','offer:subject:agree':'agreed'},
  'outsider.r04':{
    'liftDetention:hs_detention_guards':'detention-lifted','confirmEvacuation:hs_safe_exit_post':'evacuation-confirmed',
    'confrontOrder:hs_minister':'order-confronted','offer:hs_target_hero:act_agree_hero':'agreed',
    'raise:hs_minister:note_refuse_block_minister_first':'refused','raise:hs_target_hero:note_refuse_missing_proof':'refused',
    'raise:hs_target_hero:note_refuse_dispatch_before_rescue':'refused','raise:hs_target_hero:note_refuse_missing_dispatch_expose':'refused',
  },
  'triumph.r04':{'sign:hs_bereaved_rep':'signed','sign:hs_clinic_receiver':'signed',
    'raise:hs_target_hero:note_refuse_unsettled_leave':'refused','raise:hs_target_hero:note_refuse_royal_feud':'refused',
    'offer:hs_target_hero:act_confirm_handover_hero':'agreed'},
  'desire.r11':{'compare:subject:compare':'compared','releaseObligation:point-site1-3:desire-r11-dispute':'obligation-released',
    'holdIssuer:point-site1-3:desire-r11-dispute':'issuer-held-accountable','offer:subject:agree':'agreed'},
  'outsider.r11':{'read:point-site2-3:audit':'researched',
    'publishDisclosure:point-site2-3:outsider-r11-dispute':'material-disclosed',
    'followPublicDisclosure:subject:outsider-r11-dispute':'public-disclosure-followed-up','offer:subject:agree':'agreed'},
  'reform.r06':{
    'dispatch:hs_duty_technician':'relief-dispatched',
    'testScenario:hs_pressure_test_rig:doc_controlled_test_data':'scenario-tested',
    'testScenario:hs_pressure_test_rig:rec_wrong_param_failure':'scenario-tested',
    'takeover:hs_onsite_review_bench':'relief-on-post',
    'raise:hs_target_eve:note_refuse_debate_only':'refused',
    'raise:hs_target_eve:note_refuse_wrong_params':'refused',
    'raise:hs_target_eve:note_refuse_data_only':'refused',
    'raise:hs_target_eve:note_refuse_arrival_unverified':'refused',
    'offer:hs_target_eve:act_complete_demo_handover_eve':'agreed',
  },
  'outsider.r06':{
    'reviewRecords:hs_oath_compare_desk:doc_oath_order_mismatch':'records-compared',
    'dispatch:hs_original_witness':'relief-dispatched',
    'takeover:hs_onsite_witness_post':'relief-on-post',
    'raise:hs_target_hero:note_refuse_motive_only':'refused',
    'raise:hs_target_hero:note_refuse_no_witness':'refused',
    'raise:hs_target_hero:note_refuse_written_witness_only':'refused',
    'offer:hs_target_hero:act_witness_resolve_oath_hero':'agreed',
  },
  'trend.r07':{'relocate:point-site0-3:leave':'relocated','compare:subject:show':'compared','offer:subject:agree':'agreed'},
  'despair.r07':{'relocate:point-site2-4:quiet':'relocated','sign:point-site2-5':'signed','offer:subject:agree':'agreed'},
  'reform.r12':{'read:point-site1-3:joint':'researched','read:point-site1-4:manual':'researched',
    'witnessCustody:point-site2-3:witness':'custody-witnessed','sealCustody:point-site2-3:seal':'custody-sealed',
    'shareCustody:point-site2-3:shared':'custody-shared','offer:subject:agree':'agreed'},
  'fall.r05':{'read:point-site0-2:letter':'researched','witnessCustody:point-site0-2:witness':'custody-witnessed',
    'sealCustody:point-site0-2:seal':'custody-sealed','sign:subject':'signed','offer:subject:agree':'agreed'},
  'despair.r11':{'read:point-site0-2:plan':'researched','testContinuity:point-site1-3:trial':'continuity-tested',
    'isolateFunction:point-site1-4:core':'function-isolated','verifyContinuity:point-site1-3:beacon':'continuity-verified',
    'offer:subject:agree':'agreed'},
  'reform.r10':{'read:point-site1-3:stop':'researched','isolateFunction:point-site1-3:separate':'function-isolated',
    'read:point-site2-3:backup':'researched','verifyContinuity:point-site2-3:drill':'continuity-verified','offer:subject:agree':'agreed'},
  'lost.r12':{'releaseObligation:point-site1-3:lost-r12-dispute':'obligation-released',
    'read:point-site0-2:stop':'researched','compare:subject:choice':'compared','offer:subject:agree':'agreed'},
  'trend.r12':{'releaseObligation:point-site2-4:trend-r12-dispute':'obligation-released',
    'issueCredential:point-site2-4:trend-r12-dispute':'credential-issued','compare:subject:leave':'compared','offer:subject:agree':'agreed'},
  'lost.r06':{'compare:subject:show':'compared','runTrial:subject:demo':'field-trial','offer:subject:agree':'agreed'},
  'lost.r09':{'compare:subject:cross':'compared','runTrial:subject:trial':'field-trial',
    'recoverTrial:subject:recover':'trial-recovered','offer:subject:agree':'agreed'},
  ...Object.fromEntries(Object.entries(reviewPlans).map(([row,{review,finish}])=>[row,
    {[review]:'researched',[finish]:'local-handoff-completed','offer:subject:agree':'agreed'}])),
  'uprising.r11':{[stagedSteps['uprising.r11'].stop]:'site-prevented',[stagedSteps['uprising.r11'].finish]:'material-disclosed',
    'offer:subject:agree':'agreed'},
  'trend.r04':{[stagedSteps['trend.r04'].stop]:'compared',[stagedSteps['trend.r04'].finish]:'local-handoff-completed',
    'offer:subject:agree':'agreed'},
  'pursuit.r04':{
    'read:point-site1-2:local':'researched',
    'releaseObligation:point-site0-3:pursuit-r04-dispute':'obligation-released',
    'move:go-0-2':'moved',
    'read:point-site2-4:rescue':'researched',
    'completeHandoff:point-site2-5:patient-handoff':'local-handoff-completed',
    'negotiate:subject':'opened',
    'offer:subject:agree':'agreed',
  },
  'uprising.r04':{
    'read:point-site1-4:trap':'researched',
    'read:point-site2-3:receive':'researched',
    'negotiate:subject':'opened',
    'completeHandoff:point-site1-4:rescue-handoff':'local-handoff-completed',
    'offer:subject:agree':'agreed',
  },
  'pursuit.r12':{
    'releaseObligation:point-site0-2:pursuit-r12-dispute':'obligation-released',
    'read:point-site1-3:neutral':'researched',
    'compare:subject:check':'compared',
    'offer:subject:agree':'agreed',
  },
  'cult.r04':{
    'read:point-site0-2:ration':'researched',
    'read:point-site1-4:rotation':'researched',
    'read:point-site2-3:meet':'researched',
    'completeHandoff:point-site2-4:contact-handoff':'local-handoff-completed',
    'offer:subject:agree':'agreed',
  },
  'pursuit.r06':{
    'read:point-site1-2:proof':'researched',
    'read:point-site1-3:person':'researched',
    'completeHandoff:point-site1-3:protection-handoff':'local-handoff-completed',
    'offer:subject:agree':'agreed',
  },
  'despair.r12':{
    'read:point-site0-2:capacity':'researched',
    'read:point-site1-3:survey':'researched',
    'completeHandoff:point-site1-3:transport-handoff':'local-handoff-completed',
    'offer:subject:agree':'agreed',
  },
  'cult.r08':{
    'compare:subject:verify':'compared',
    'clearPassage:point-site2-3:concealed-passage':'passage-cleared',
    'offer:subject:agree':'agreed',
  },
  'war.r04':{
    'read:point-site2-4:guard':'researched',
    'beginPassage:subject:tower-passage':'passage-departed',
    'clearPassage:point-site2-5:tower-passage':'passage-cleared',
    'offer:subject:agree':'agreed',
  },
  'uprising.r06':{
    'readyCollaborator:point-site1-4:debt-handoff':'collaborator-ready',
    'completeHandoff:subject:debt-handoff':'local-handoff-completed',
    'offer:subject:agree':'agreed',
  },
  'despair.r09':{
    'readyCollaborator:point-site0-3:engineer-handoff':'collaborator-ready',
    'completeHandoff:subject:engineer-handoff':'local-handoff-completed',
    'offer:subject:agree':'agreed',
  },
  'fall.r09':{
    'read:point-site2-4:cross':'researched',
    'compare:subject:reason':'compared',
    'sign:subject':'signed',
    'offer:subject:agree':'agreed',
  },
};

function traceTransactionRefusal(page,address,row,steps) {
  if(relocationFirst[row]) return traceRefusal(page,address,row,steps,
    {refusalRoute:[...steps.slice(0,steps.findIndex(id=>id.startsWith('relocate:'))),relocationRefusal(row)]});
  if(custodyFirst[row]) return traceRefusal(page,address,row,steps.filter(step=>!step.startsWith('shareCustody:')));
  if(continuityFirst[row]) return traceRefusal(page,address,row,steps.filter(step=>!step.startsWith('verifyContinuity:')));
  if(trialRevisits[row]) return traceRefusal(page,address,row,steps,{afterAction:steps.at(-4)});
  if(reviewPlans[row]) return traceRefusal(page,address,row,alternatives.find(item=>item.row===row).steps,
    {initial:reviewPlans[row].initial,afterAction:reviewPlans[row].review});
  if(row==='uprising.r11') return traceRefusal(page,address,row,alternatives.find(item=>item.row===row).steps,
    {afterAction:'read:point-site2-3:protect'});
  if(row==='pursuit.r04') return traceRefusal(page,address,row,alternatives.find(entry=>entry.row===row).steps);
  if(row==='uprising.r04') {
    const receive=steps.indexOf('read:point-site2-3:receive');
    assert(receive>0);
    return traceRefusal(page,address,row,[...steps.slice(0,receive+1),...steps.slice(steps.indexOf('verify:subject'))]);
  }
  const options={
    'trend.r04':{afterAction:stagedSteps[row]?.stop},
    'cult.r08':{afterAction:'compare:subject:verify'},
    'despair.r09':{initial:['read:optional-brief:brief']},
    'uprising.r06':{afterReady:true},
    'fall.r09':{afterAction:'compare:subject:reason'},
  };
  const route=row==='war.r04'?[steps[0],'read:optional-archive:archive',...steps.slice(1)]:
    steps.filter((id,i)=>!id.startsWith('completeHandoff:')||i>steps.indexOf('negotiate:subject'));
  return traceRefusal(page,address,row,route,options[row]);
}

async function resumeTransaction(page,address,row,id,revision) {
  const saved=await raw(page,row);
  const {history,inventory,position,verified,consentReceipt,localHandoffState,undertakingReceipt,localPassageState,obligations}=JSON.parse(saved).state;
  const {event,args}=history.at(-1), eventType=transactionStages[row][id];
  const findRevision=type=>history.findIndex(({event})=>event.type===type)+1;
  assert.equal(event.type,eventType);
  assert.deepEqual(inventory,{});
  if(row==='desire.r10') {
    const {environment,trial}=JSON.parse(saved).state.fieldTrialState;
    const {release,rangeCheck,siteCheck}=environment;
    for(const [record,type] of [[release,'tracking-released'],[rangeCheck,'contract-range-checked'],
      [siteCheck,'return-site-checked'],[trial,'field-trial']]) {
      assert.equal(record?.revision??0,findRevision(type));
      if(!record) continue;
      const source=history[record.revision-1].event;
      assert.deepEqual(source.receipt??source.trial,record);
      assert.equal(record.packSha256,directory.rows.get(row).binding.packSha256);
    }
    if(rangeCheck) assert.equal(rangeCheck.releaseRevision,release.revision);
    if(siteCheck) assert.equal(siteCheck.rangeRevision,rangeCheck.revision);
    if(trial) {
      assert.deepEqual([trial.releaseRevision,trial.rangeRevision,trial.siteRevision,trial.preview.stopped,trial.preview.returned],
        [release.revision,rangeCheck.revision,siteCheck.revision,true,false]);
      assert.equal(trial.subject,verified);
      assert.equal(trial.at,position);
    }
    if(consentReceipt) {
      assert.equal(consentReceipt.trialRevision,trial.revision);
      assert.deepEqual(consentReceipt.siteBasis,event.siteBasis);
      assert.equal(event.siteBasis.siteRevision,siteCheck.revision);
    }
  } else if(row==='lost.r05') {
    const {carriedReturnState:property,objectHolders}=JSON.parse(saved).state;
    assert.equal(property.redemption?.revision??0,findRevision('pledge-redeemed'));
    assert.equal(property.restoration?.revision??0,findRevision('property-restored'));
    assert.deepEqual(objectHolders,property.restoration?{[property.instanceId]:'subject'}:{});
    if(undertakingReceipt) assert.deepEqual([undertakingReceipt.signerId,undertakingReceipt.target,
      undertakingReceipt.revision],['point-site1-2','point-site1-3',findRevision('signed')]);
    assert.equal(property.settlement?.revision??0,findRevision('agreed'));
    if(consentReceipt) {
      assert.deepEqual(property.settlement,event.settlement);
      for(const proof of [event,consentReceipt]) assert.deepEqual(
        [proof.settlementRevision,proof.undertakingRevision,proof.redemptionRevision,proof.restorationRevision],
        [revision,undertakingReceipt.revision,property.redemption.revision,property.restoration.revision]);
    }
  } else if(row==='outsider.r04') {
    const {release,confirmation,confrontation}=JSON.parse(saved).state.protectedReview;
    for(const [record,type,target,source] of [
      [release,'detention-lifted','hs_detention_guards','muster-detention-guards'],
      [confirmation,'evacuation-confirmed','hs_safe_exit_post','muster-safe-exit-post'],
      [confrontation,'order-confronted','hs_minister','muster-minister-confront'],
    ]) {
      assert.equal(record?.revision??0,findRevision(type));
      if(!record) continue;
      assert.deepEqual(history[record.revision-1].event.receipt,record);
      assert.deepEqual([record.at,record.target,record.source],['reg-muster',target,source]);
    }
    if(confirmation) assert.deepEqual([confirmation.releaseRevision,confirmation.groupEvacuated],[release.revision,true]);
    if(confrontation) {
      assert.equal(confrontation.confirmationRevision,confirmation.revision);
      assert.deepEqual(confrontation.materials.map(r=>r.source),['verification-roster-desk','gate-dispatch-desk']);
    }
    if(consentReceipt) for(const proof of [event,consentReceipt])
      assert.deepEqual([proof.releaseRevision,proof.confirmationRevision,proof.confrontationRevision],
        [release.revision,confirmation.revision,confrontation.revision]);
  } else if(row==='triumph.r04') {
    const {priorSignatureReceipt:first}=JSON.parse(saved).state;
    if(eventType==='refused') assert.equal(event.target,'hs_target_hero');
    if(first) {
      assert.deepEqual([first.signerId,first.at,first.revision],['hs_bereaved_rep','reg-commissariat',findRevision('signed')]);
      assert.deepEqual(history[first.revision-1].event.signature,first);
    }
    if(undertakingReceipt) {
      const final=undertakingReceipt;
      assert.deepEqual([final.signerId,final.at,final.priorSignatureRevision],
        ['hs_clinic_receiver','reg-clinic',first.revision]);
      assert.deepEqual(history[final.revision-1].event.signature,final);
      assert(final.acceptance.received&&final.acceptance.allocationLocked&&final.acceptance.sealed);
    }
    if(eventType==='signed') assert.equal(event.target==='hs_bereaved_rep'?first.revision:undertakingReceipt.revision,revision);
    if(consentReceipt) for(const proof of [event,consentReceipt]) {
      assert.deepEqual([proof.priorSignatureRevision,proof.undertakingRevision],[first.revision,undertakingReceipt.revision]);
    }
  } else if(row==='desire.r11') {
    const {accountability:record}=JSON.parse(saved).state;
    const comparison=findRevision('compared'), release=findRevision('obligation-released');
    assert.deepEqual(history[comparison-1].args.materialIds,['original','chain']);
    assert.equal(obligations['desire-r11-dispute'],release?'released':'active');
    const audit=findRevision('issuer-held-accountable');
    if(!audit) assert.equal(record,null);
    else {
      assert.deepEqual(history[audit-1].event.accountability,record);
      assert.deepEqual([record.comparisonRevision,record.releaseRevision,record.revision,record.accountableParty,
        record.responsibleSource],[comparison,release,audit,'issuer','point-site1-3']);
      if(consentReceipt) assert.equal(consentReceipt.accountabilityRevision,audit);
    }
  } else if(accountabilityRevisits[row]) {
    const {accountability:record,publicDisclosureState}=JSON.parse(saved).state;
    const {publish,followup}=Object.values(publicDisclosureState)[0];
    if(!publish) assert.equal(record,null);
    else {
      assert.deepEqual(record,publish.accountability);
      assert.deepEqual([record.revision,record.commandAuthority,record.summoningOrder],
        [findRevision('material-disclosed'),'revoked','invalidated']);
      if(followup) assert.equal(followup.inputs[0].revision,record.revision);
      if(consentReceipt) assert.deepEqual([consentReceipt.accountabilityRevision,consentReceipt.disclosureBasisRevision],
        [record.revision,followup.revision]);
    }
  } else if(reliefEarly[row]) {
    const appoint=row==='reform.r06';
    const {actorPositions,reliefRecords:{checks,dispatch,takeover,performance}}=JSON.parse(saved).state;
    if(event.verification) assert.deepEqual(checks[event.variant],event.verification);
    if(appoint&&dispatch) assert.deepEqual([dispatch.stage,actorPositions[dispatch.unit]],['arrived','reg-demofield']);
    if(appoint&&eventType==='scenario-tested') {
      assert.equal(event.verification.result,args.scenario==='original-test'?'reproducible':'failed');
      if(event.verification.result==='failed'&&!findRevision('relief-on-post')) assert.equal(takeover,null);
    }
    if(dispatch) assert.equal(dispatch.revision,findRevision('relief-dispatched'));
    if(takeover) {
      assert.equal(actorPositions[dispatch.unit],takeover.at);
      assert.equal(takeover.dispatchRevision,dispatch.revision);
      if(appoint) {
        assert.equal(takeover.stage,'handover-signed');
        assert.equal(history[takeover.recordRevision-1].event.verification.result,'reproducible');
      } else assert.equal(takeover.recordRevision,findRevision('records-compared'));
    }
    if(consentReceipt) {
      assert.deepEqual(performance,event.performance);
      assert.equal(performance.verificationRevision,takeover.revision);
      assert.equal(consentReceipt.performanceRevision,revision);
      assert.equal(performance.operation,appoint?'appoint-successor':'release-obligation');
    } else assert.equal(performance,null);
  } else if(relocationFirst[row]) {
    const escort=row==='trend.r07', at=escort?'site0':'site2', who=escort?'subject':'point-site2-4';
    const basis=findRevision('relocated'), {actorPositions}=JSON.parse(saved).state;
    const moved=history[basis-1].event;
    assert.deepEqual([moved.from,moved.actors,moved.to,actorPositions[who]],
      [at,[who],escort?'site2':'offscene',moved.to]);
    if(eventType==='relocated') assert.equal(position,at);
    if(escort) {
      assert.equal(actorPositions['point-site0-3'],'site0');
      if(eventType==='compared') assert.deepEqual(args.materialIds,['id-a','id-b','schedule']);
    } else if(undertakingReceipt) {
      assert.deepEqual([undertakingReceipt.signerId,undertakingReceipt.at,undertakingReceipt.revision],
        ['point-site2-5','site2',findRevision('signed')]);
    }
    if(consentReceipt) assert.deepEqual([consentReceipt.basisRevision,event.basisRevision],[basis,basis]);
  } else if(custodyFirst[row]) {
    const {witness,seal,completion,instanceKey}=JSON.parse(saved).state.custodyState;
    if(eventType==='researched') assert.equal(event.at,position);
    if(event.custody) {
      assert.equal(event.custody.instanceKey,instanceKey);
      assert.deepEqual([event.custody.revision,event.custody.at,event.custody.target],[revision,position,args.targetId]);
    }
    if(witness) assert.equal(witness.revision,findRevision('custody-witnessed'));
    if(seal) assert.equal(seal.witnessRevision,witness.revision);
    if(completion) {
      assert.equal(completion.sealRevision,seal.revision);
      if(row==='reform.r12') assert.deepEqual([completion.teams.fact,completion.edition.fact,seal.object],
        ['joint','manual','restricted-pages']);
      else {
        assert.equal(undertakingReceipt.revision,completion.revision);
        assert.equal(undertakingReceipt.prerequisites[0].revision,seal.revision);
        assert.deepEqual([witness.participant.at,completion.participant.at],['site0','site1']);
      }
    }
    if(consentReceipt) assert.deepEqual([consentReceipt.witnessRevision,consentReceipt.sealRevision,consentReceipt.completionRevision],
      [witness.revision,seal.revision,completion.revision]);
  } else if(continuityFirst[row]) {
    const {trial,isolation,verification,status,instanceKey}=JSON.parse(saved).state.continuityState;
    assert.equal(status,verification?'verified':isolation?'isolated':'initial');
    if(eventType==='researched') assert.equal(event.at,position);
    if(event.continuity) {
      assert.equal(event.continuity.instanceKey,instanceKey);
      assert.deepEqual([event.continuity.revision,event.continuity.at,event.continuity.target],[revision,position,args.targetId]);
    }
    if(trial) assert.equal(trial.revision,findRevision('continuity-tested'));
    if(isolation) assert.equal(isolation.revision,findRevision('function-isolated'));
    if(verification) {
      assert.equal(verification.isolationRevision,isolation.revision);
      if(!trial) assert.equal(verification.independentEvidence.revision,1+history.findIndex(h=>h.id==='read:point-site2-3:backup'));
    }
    if(consentReceipt) assert.deepEqual([consentReceipt.isolationRevision,consentReceipt.verificationRevision],
      [isolation.revision,verification.revision]);
  } else if(arrangementFirst[row]) {
    const {release,credential,confirmation}=JSON.parse(saved).state.arrangementState;
    const issued=row==='trend.r12';
    if(eventType==='obligation-released') {
      assert.deepEqual(event.release,release);
      assert.equal(release.signedByHotspot,issued?undefined:'point-site1-3');
      assert.equal(obligations[release.relationId],'released');
    }
    if(eventType==='credential-issued') {
      assert.deepEqual(event.credential,credential);
      assert.equal(credential.releaseRevision,release.revision);
    }
    if(confirmation) {
      assert.deepEqual([confirmation.target,confirmation.at,confirmation.effect,confirmation.releaseRevision,confirmation.evidenceRevision],
        ['subject',position,issued?'anonymous-exit':'personal-timing',release.revision,
          issued?credential.revision:1+history.findIndex(h=>h.id==='read:point-site0-2:stop')]);
      if(consentReceipt) assert.equal(consentReceipt.comparisonRevision,confirmation.revision);
    }
  } else if(trialRevisits[row]) {
    const {trial,recovery,status}=JSON.parse(saved).state.fieldTrialState;
    const sample=row==='lost.r09';
    assert.equal(position,sample?'site2':'site1');
    assert.equal(verified,'subject');
    const compared=findRevision('compared');
    assert.deepEqual(history[compared-1].args.materialIds,sample?['id-a','id-b']:['decay']);
    assert.equal(status,!trial?'untried':sample&&!recovery?'pending-recovery':'completed');
    if(trial) {
      assert.equal(trial.comparisonRevision,compared);
      assert.deepEqual(history[trial.revision-1].event.trial,trial);
      if(sample) {
        const piece=history[trial.object.revision-1];
        assert.deepEqual([piece.id,piece.event.at,trial.object.trialRevision],['read:point-site0-3:piece','site0',trial.revision]);
      } else assert.deepEqual(trial.preview,{at:'site1',recipientId:'subject',policy:'voluntary'});
    }
    if(recovery) {
      assert.equal(recovery.trialRevision,trial.revision);
      assert.deepEqual(recovery.object,trial.object);
      assert.deepEqual(history[recovery.revision-1].event.recovery,recovery);
    }
    if(consentReceipt) for(const r of [consentReceipt,event])
      assert.deepEqual([r.trialRevision,r.recoveryRevision],[trial.revision,recovery?.revision]);
  } else if(reviewPlans[row]) {
    const {review,complete}=localHandoffState;
    assert.deepEqual(review,history[review.revision-1].event.review);
    if(reviewPlans[row].escort) {
      const {actor,inviteRevision,moveRevisions,at}=review.escort;
      assert.equal(actor,reviewPlans[row].escort);
      assert.deepEqual([at,inviteRevision,JSON.parse(saved).state.actorPositions[actor]],['site2',review.inputs[0].revision,'site2']);
      assert(moveRevisions.length);
      for(const n of moveRevisions) {
        assert(n>inviteRevision&&n<review.revision);
        const move=history[n-1].event;
        assert.deepEqual([move.outcome,move.escort],['escorted',{actor,inviteRevision}]);
      }
      assert(!history.slice(review.revision).some(x=>x.event.escort));
    }
    for(const input of review.inputs) {
      const step=history[input.revision-1];
      assert(input.revision<review.revision);
      assert.deepEqual([step.id,step.event.at,step.event.target,step.event.facts],
        [input.actionId,input.at,input.source,[input.fact]]);
    }
    if(id===reviewPlans[row].review) assert.equal(complete,null);
    else {
      assert.deepEqual(complete,history[complete.revision-1].event.handoff);
      assert.equal(complete.reviewRevision,review.revision);
      if(reviewPlans[row].escort) {
        assert.deepEqual(history[complete.revision-1].args.materialIds,['verify']);
        assert(complete.identityRevision<complete.openedRevision&&complete.openedRevision<complete.revision);
      } else if(row==='despair.r10') {
        assert.deepEqual(history[complete.revision-1].args.materialIds,['signal']);
        assert(complete.openedRevision<complete.revision);
      } else if(!findRevision('opened')) assert.equal(verified,null);
      if(consentReceipt) assert.deepEqual([consentReceipt.reviewRevision,consentReceipt.handoffRevision],
        [review.revision,complete.revision]);
    }
  } else if(stagedSteps[row]) {
    const {preventionState,publicDisclosureState}=JSON.parse(saved).state;
    const stop=history.findIndex(step=>step.id===stagedSteps[row].stop)+1;
    const finish=history.findIndex(step=>step.id===stagedSteps[row].finish)+1;
    assert(stop&&preventionState.result.revision===stop);
    assert.deepEqual(preventionState.result,history[stop-1].event.prevention);
    assert.equal(preventionState.status,finish?'completed':'prevented');
    assert.equal(preventionState.completionRevision,finish||undefined);
    if(localHandoffState) {
      assert.deepEqual(preventionState.result.inputs.map(input=>input.fact),['risk','receipt']);
      assert.equal(localHandoffState.complete?.preventionRevision,finish?stop:undefined);
      if(consentReceipt) assert.equal(consentReceipt.handoffRevision,finish);
    } else {
      const {publish}=Object.values(publicDisclosureState)[0];
      assert.equal(publish?.preventionRevision,finish?stop:undefined);
      if(finish) {
        assert.equal(publish.target,'point-site2-3');
        assert.deepEqual(publish.inputs.map(i=>i.fact),['raw','protect','stop']);
        assert.equal(publish.credentialRevision,publish.inputs[1].revision);
        if(!findRevision('identified')) assert.equal(verified,null);
      }
      if(consentReceipt) assert.equal(consentReceipt.disclosureRevision,finish);
    }
    if(consentReceipt) assert.equal(consentReceipt.preventionRevision,stop);
  } else if(row==='pursuit.r04') {
    const relation='pursuit-r04-dispute', release=findRevision('obligation-released');
    const research=fact=>history.findIndex(({event})=>event.type==='researched'&&event.variant===fact)+1;
    const local=research('local'), rescue=research('rescue'), done=findRevision('local-handoff-completed');
    assert.deepEqual(obligations,{[relation]:release?'released':'active'});
    if(release) {
      assert(local>0&&local<release);
      assert.deepEqual(history[release-1].event,{type:'obligation-released',target:'point-site0-3',at:'site0',
        scope:'mistaken-association',materials:['local'],facts:['clear'],revision:release,relationId:relation});
    }
    if(!done) assert.equal(localHandoffState.complete,null);
    else {
      assert(release&&rescue&&done>Math.max(release,rescue));
      const record=localHandoffState.complete;
      assert.deepEqual([record.at,record.hotspotId,record.revision,record.sourceFact],['site2','point-site2-5',done,'safe']);
      assert.deepEqual(record.inputs.map(input=>[input.fact,input.actionId,input.revision]),[
        ['clear',history[release-1].id,release],['rescue',history[rescue-1].id,rescue]]);
      assert.deepEqual(history[done-1].event.handoff,record);
      if(done===revision) assert.equal(verified,done===12?'subject':null);
      if(consentReceipt) assert.equal(consentReceipt.handoffRevision,done);
    }
  } else if(row==='pursuit.r12') {
    const relation='pursuit-r12-dispute', release=findRevision('obligation-released'), check=findRevision('compared');
    assert.deepEqual(obligations,{[relation]:release?'released':'active'});
    if(release) {
      const receipt=history[release-1].event;
      assert.deepEqual([receipt.at,receipt.target,receipt.relationId,receipt.revision,receipt.facts],
        ['site0','point-site0-2',relation,release,['clean']]);
    }
    if(check) {
      const neutral=history.findIndex(({id})=>id==='read:point-site1-3:neutral')+1;
      const entry=history[check-1];
      assert(neutral>0&&release>0&&check>Math.max(release,neutral));
      assert.deepEqual(entry.args,{targetId:'subject',materialIds:['clean','neutral']});
      assert.deepEqual([entry.event.obligationRevision,entry.event.materialRevision],[release,neutral]);
      if(consentReceipt) assert.deepEqual([consentReceipt.obligationRevision,consentReceipt.materialRevision,
        consentReceipt.comparisonRevision],[release,neutral,check]);
    }
  } else if(localPassageState) {
    const {departure,clearance,blockers}=localPassageState;
    assert.equal(position,'site2');
    assert.deepEqual(Object.values(blockers),[clearance?'passed':'blocking']);
    if(eventType==='compared') assert.deepEqual(args.materialIds,['watch','sign']);
    if(eventType==='passage-departed') {
      assert.equal(clearance,null);
      assert.deepEqual(departure.fieldCheckRevisions,[history.findIndex(({id})=>id==='read:point-site2-4:guard')+1]);
      assert.equal(departure.revision,revision);
    }
    if(clearance) {
      assert.deepEqual([clearance.at,clearance.target,clearance.party,clearance.revision],
        ['site2',row==='war.r04'?'point-site2-5':'point-site2-3',['investigator','subject'],findRevision('passage-cleared')]);
      if(row==='war.r04') assert.equal(clearance.departureRevision,departure.revision);
      else assert.equal(clearance.comparedRevision,findRevision('compared'));
    }
    if(consentReceipt) assert.equal(consentReceipt.passageRevision,clearance.revision);
  } else if(localHandoffState&&!Object.hasOwn(localHandoffState,'ready')) {
    const {complete}=localHandoffState;
    if(eventType==='researched'||eventType==='opened'&&!findRevision('local-handoff-completed')) assert.equal(complete,null);
    else {
      const [site,hotspot,result,inputs,beforeIdentity,completionAt='site1']={
        'cult.r04':['site2','point-site2-4','rescue',['ration','rotation','meet'],[6,8],'site2'],
        'pursuit.r06':['site1','point-site1-3','transfer',['person','proof'],[6]],
        'despair.r12':['site1','point-site1-3','receive',['survey','capacity'],[6]],
        'uprising.r04':['site2','point-site1-4','rescue',['trap','receive'],[9,10]],
      }[row];
      assert.deepEqual([complete.at,position,complete.hotspotId,complete.sourceFact,complete.revision],
        [completionAt,eventType==='local-handoff-completed'?completionAt:site,hotspot,result,findRevision('local-handoff-completed')]);
      if(row==='cult.r04') {
        assert.deepEqual(complete.inputs.map(r=>[r.at,r.target]),[
          ['site0','point-site0-2'],['site1','point-site1-4'],['site2','point-site2-3']]);
        if(consentReceipt) assert.equal(event.handoffRevision,complete.revision);
      }
      assert.deepEqual(complete.inputs.map(input=>input.fact),inputs);
      for(const input of complete.inputs) {
        const entry=history[input.revision-1];
        assert(input.revision<complete.revision);
        assert.deepEqual([entry.id,entry.event.type,entry.event.at,entry.event.target,entry.event.facts],
          [input.actionId,'researched',input.at,input.target,[input.fact]]);
      }
      assert.deepEqual(history[complete.revision-1].event.handoff,complete);
      if(eventType==='local-handoff-completed') assert.equal(verified,beforeIdentity.includes(revision)?null:'subject');
      if(consentReceipt) assert.equal(consentReceipt.handoffRevision,complete.revision);
    }
  } else if(localHandoffState) {
    const {ready,complete}=localHandoffState;
    const crossSite=row==='despair.r09';
    const [site,hotspot,collaborator,readyFact,handoffFact]=crossSite?
      ['site2','point-site0-3','engineer','engineer','transfer']:
      ['site1','point-site1-4','witness-contact','witness','handover'];
    assert.deepEqual([ready.at,ready.hotspotId,ready.collaboratorId,ready.sourceFact,ready.revision],
      [site,hotspot,collaborator,readyFact,findRevision('collaborator-ready')]);
    if(crossSite) {
      assert.equal(ready.dispatchAt,'site0');
      assert.equal(history[ready.revision-1].event.at,'site0');
      assert.equal(position,eventType==='collaborator-ready'?'site0':'site2');
      if(complete) {
        const check=history.findIndex(({id})=>id==='read:point-site0-3:check')+1;
        const capacity=history.findIndex(({id})=>id==='read:point-site2-3:capacity')+1;
        assert(check>0&&capacity>0);
        assert.deepEqual(complete.evidenceRevisions,{check,capacity});
      }
    }
    if(complete) assert.deepEqual([complete.at,complete.participants,complete.readyRevision,complete.sourceFact,complete.revision],
      [site,['investigator',collaborator,'subject'],ready.revision,handoffFact,findRevision('local-handoff-completed')]);
    if(consentReceipt) assert.equal(consentReceipt.handoffRevision,complete.revision);
  } else {
    const cross=history.findIndex(({id})=>id==='read:point-site2-4:cross');
    const materials=history.slice(0,cross).filter(({event})=>['log','burn'].includes(event.variant));
    assert.deepEqual(materials.map(({event})=>[event.variant,event.target]).sort(),
      [['burn','point-site1-2'],['log','point-site2-3']]);
    if(eventType==='compared') assert.deepEqual([args.materialIds,event.target,event.at],[['cross'],'subject','site2']);
    if(undertakingReceipt) assert.deepEqual([undertakingReceipt.signerId,undertakingReceipt.at,
      undertakingReceipt.revision,undertakingReceipt.prerequisites],['subject','site2',findRevision('signed'),
      [{actionId:'compare:subject:reason',fact:'reason',revision:findRevision('compared')}]]);
    if(consentReceipt) assert.equal(consentReceipt.undertakingRevision,undertakingReceipt.revision);
  }
  const recipient=['triumph.r04','outsider.r04'].includes(row)?'hs_target_hero':reliefEarly[row]?verified:'subject';
  assert.equal(Boolean(consentReceipt),eventType==='agreed');
  if(consentReceipt) assert.deepEqual([consentReceipt.recipientId,consentReceipt.consent,consentReceipt.revision],
    [recipient,true,revision]);
  await page.close();
  const resumed=await open(address);
  await resumed.locator('#resume').click();
  assert.equal((await progress(resumed,revision)).phase,'explore');
  assert.equal(await raw(resumed,row),saved);
  const view=(await directory.consumer().loadSave(saved)).view();
  assert.equal(view.actions.some(action=>action.enabled&&action.id==='return:'+recipient),Boolean(consentReceipt));
  if(row==='outsider.r04') {
    assert.deepEqual(view.protectedReview,JSON.parse(saved).state.protectedReview);
    assert.equal(view.actions.some(a=>a.enabled&&a.id==='offer:hs_target_hero:act_agree_hero'),
      Boolean(view.protectedReview.confrontation&&findRevision('opened')&&!consentReceipt));
  }
  if(reviewPlans[row]?.escort) {
    const {review,complete}=localHandoffState;
    assert(!view.actions.some(a=>a.id==='raise:subject:refusal0'));
    assert.deepEqual(view.groupEvacuation,complete?{completed:true,revision:complete.revision,reviewRevision:review.revision}:null);
  }
  if(relocationFirst[row]) {
    assert(!view.region.nodes.some(node=>node.id==='offscene'));
    assert(!view.actions.some(action=>action.id===relocationRefusal(row)));
    if(eventType==='relocated'&&row==='despair.r07') {
      assert(!view.sceneActors.some(actor=>actor.id==='point-site2-4'));
      assert(view.actions.some(a=>a.id==='sign:point-site2-5'));
    }
  }
  if(custodyFirst[row]&&['custody-shared','signed'].includes(eventType)) {
    assert(!view.actions.some(a=>a.enabled&&a.id==='raise:subject:refusal0'));
    assert.equal(view.actions.some(a=>a.enabled&&a.id==='offer:subject:agree'),!!findRevision('opened'));
  }
  if(continuityFirst[row]&&eventType==='continuity-verified') {
    assert(!view.actions.some(a=>a.enabled&&a.id==='raise:subject:refusal0'));
    assert.equal(view.actions.some(a=>a.enabled&&a.id==='offer:subject:agree'),!!findRevision('opened'));
  }
  if(arrangementFirst[row]&&eventType==='compared') {
    assert(!view.actions.some(a=>a.enabled&&a.id==='raise:subject:refusal0'));
    assert(view.actions.some(a=>a.enabled&&a.id==='offer:subject:agree'));
  }
  if(trialRevisits[row]&&!consentReceipt) {
    const done=JSON.parse(saved).state.fieldTrialState.status==='completed';
    assert.equal(view.actions.some(a=>a.enabled&&a.id==='raise:subject:refusal0'),!done);
    assert.equal(view.actions.some(a=>a.enabled&&a.id==='offer:subject:agree'),done);
  }
  if(localHandoffState?.complete?.inputs) assert(!view.actions.some(action=>action.id==='raise:subject:refusal0'));
  if(stagedSteps[row]&&findRevision('opened')&&!consentReceipt) {
    const done=history.some(step=>step.id===stagedSteps[row].finish);
    assert.equal(view.actions.some(a=>a.enabled&&a.id==='raise:subject:refusal0'),!done);
    assert.equal(view.actions.some(a=>a.enabled&&a.id==='offer:subject:agree'),done);
  }
  if(row==='pursuit.r04'&&position==='site2'&&findRevision('opened')&&!consentReceipt) {
    assert.equal(view.actions.some(a=>a.enabled&&a.id==='raise:subject:refusal0'),!findRevision('obligation-released'));
    assert.equal(view.actions.some(a=>a.enabled&&a.id==='offer:subject:agree'),!!localHandoffState.complete);
  }
  if(row==='uprising.r04'&&position==='site2') {
    assert(!view.actions.some(a=>a.id.startsWith('completeHandoff:')));
    if(findRevision('opened')&&!consentReceipt) {
      assert.equal(view.actions.some(a=>a.enabled&&a.id==='raise:subject:refusal0'),!localHandoffState.complete);
      assert.equal(view.actions.some(a=>a.enabled&&a.id==='offer:subject:agree'),!!localHandoffState.complete);
    }
  }
  if(row==='pursuit.r12'&&eventType==='compared') assert(!view.actions.some(action=>action.id==='raise:subject:refusal0'));
  if(localPassageState&&['compared','passage-departed','passage-cleared'].includes(eventType)) {
    assert.equal(view.actions.some(action=>action.id==='raise:subject:refusal0'),eventType==='compared');
    assert.equal(view.localPassage.status,eventType==='passage-cleared'?'clear':'blocked');
  }
  return {page:resumed,stage:{action:id,revision,event:eventType,coldSha256:sha(saved)}};
}

async function preventionBoundaries(address,row,steps) {
  const staged=stagedSteps[row];
  const earlyRoute=row==='uprising.r11'?steps.filter(id=>id.startsWith('move:')||id.includes(':id-')||
    ['verify:subject','negotiate:subject','offer:subject:agree','return:subject'].includes(id)):
    alternatives.find(entry=>entry.row===row).steps;
  const early=await traceRefusal(await open(address),address,row,earlyRoute);
  assert.equal(early.revision,7);
  const last=staged?.finish??'compare:subject:stop';
  const route=steps.slice(0,steps.indexOf(last));
  if(route.length%2===0) route.push('move:go-2-0','move:go-0-1','move:go-1-2');
  while(route.length<31) route.push('move:go-2-1','move:go-1-2');
  const exhausted=await exhaustAction(address,row,route,last,state=>{
    assert.deepEqual([state.preventionState.result?.revision??null,state.evidence.includes(staged?.result??'stop')],
      [staged?steps.indexOf(staged.stop)+1:null,false]);
  });
  return {early,exhausted};
}

const relocationRefusal=row=>row==='trend.r07'?'raise:point-site0-3:refusal0':'raise:subject:refusal0';
async function stagedBoundaries(address,row,steps,{branches,deadlines,success,expected=[32,31,60],options}) {
  const refused=[];
  const commands=async route=>(await execute(build,directory.rows.get(row),route)).steps.map(s=>s.command.actionId);
  for(const branch of branches) {
    const refusalRoute=await commands(branch);
    refused.push(await traceRefusal(await open(address),address,row,steps,{refusalRoute}));
  }
  const exhausted={};
  for(const route of deadlines) {
    const path=await commands(route),last=path.pop();
    let before;
    exhausted[last]=await exhaustAction(address,row,path,last,state=>{
      const data=[state.fieldTrialState,state.carriedReturnState,state.objectHolders,state.undertakingReceipt,state.witnessProtection,state.independentReviewReceipt,state.accountability,state.publicDisclosureState,state.obligations,state.evidence,state.privateReviewReceipt,state.testimonyReceipt,state.actorPositions,state.localHandoffState];
      if(row==='trend.r08') {
        const disposed=last==='offer:subject:agree';
        assert.deepEqual([state.privateReviewReceipt?.revision,state.evidence.includes('check'),
          state.evidence.includes('refusal0')],[disposed?31:undefined,disposed,false]);
      }
      if(state.elapsed===31) before=data;
      else assert.deepEqual(data,before);
    });
  }
  return {refused,exhausted,success:await traceTransactionRoute(address,row,success,expected,options)};
}

async function receiptBoundaries(address,row,{deadlines,success},limit,score) {
  const exhausted={};
  for(const path of deadlines) {
    const {steps}=await execute(build,directory.rows.get(row),path);
    const ids=steps.map(({command})=>command.actionId), last=ids.pop();
    let before;
    exhausted[last]=await exhaustAction(address,row,ids,last,state=>{
      const data=[state.evidence,state.protectedReview,state.priorSignatureReceipt,state.undertakingReceipt];
      if(state.elapsed===limit-1) before=data;
      else assert.deepEqual(data,before);
    },limit);
  }
  return {exhausted,success:await traceTransactionRoute(address,row,success,[limit,limit-1,score])};
}

async function protectedReviewRoutes(address,row) {
  const paths=protectedReviewPaths();
  return {
    recovery:await traceTransactionRoute(address,row,paths.early,[18,17,88]),
    beforeTalk:await traceTransactionRoute(address,row,paths.beforeTalk,[18,17,88]),
    late:await traceTransactionRoute(address,row,paths.late,[18,17,88]),
    allActions:await traceTransactionRoute(address,row,paths.all,[20,19,84]),
    boundaries:await receiptBoundaries(address,row,paths,36,52),
  };
}

async function reliefBoundaries(address,row,steps) {
  const cycle=reliefCycles[row], finish=primaryRoutes[row].slice(-2), prefix=primaryRoutes[row].slice(0,-2);
  const padded=time=>reliefPad(prefix,cycle[0],cycle,time);
  const {steps:actions}=await execute(build,directory.rows.get(row),padded(33));
  let prior;
  const exhausted=await exhaustAction(address,row,actions.map(step=>step.command.actionId),steps.at(-2),state=>{
    const {reliefRecords,actorPositions,evidence}=state;
    assert.equal(reliefRecords.performance,null);
    if(state.elapsed===33) prior=[reliefRecords,actorPositions,evidence];
    else assert.deepEqual([reliefRecords,actorPositions,evidence],prior);
  },34);
  const success=await traceTransactionRoute(address,row,[...padded(32),...finish],[34,33,56]);
  return {exhausted,success};
}

async function relocationBoundaries(address,row,steps) {
  const refusal=relocationRefusal(row);
  const early=await traceRefusal(await open(address),address,row,steps,{refusalRoute:row==='trend.r07'?[refusal]:
    [...alternatives.find(item=>item.row===row).steps.slice(0,5),refusal]});
  const exhausted={};
  for(const {path,last} of relocationLimits(row,steps,refusal,id=>'move:'+id).exhausted) {
    let prior;
    exhausted[last]=await exhaustAction(address,row,path,last,state=>{
      const data=[state.actorPositions,state.evidence,state.undertakingReceipt,state.consentReceipt];
      if(state.elapsed===31) prior=data;
      else assert.deepEqual(data,prior);
    });
  }
  const finish=await traceTransactionRoute(address,row,relocationLimits(row).success,[32,31,60]);
  return {early,exhausted,finish};
}

async function custodyBoundaries(address,row,steps) {
  const early=await traceRefusal(await open(address),address,row,alternatives.find(item=>item.row===row).steps);
  const exhausted={};
  for(const {path,last} of custodyDeadlines(row,steps,id=>'move:'+id)) {
    let prior;
    exhausted[last]=await exhaustAction(address,row,path,last,state=>{
      const data=[state.custodyState,state.evidence,state.consentReceipt];
      if(state.elapsed===31) prior=data;
      else assert.deepEqual(data,prior);
    });
  }
  return {early,exhausted};
}

async function continuityBoundaries(address,row,steps) {
  const early=await traceRefusal(await open(address),address,row,alternatives.find(item=>item.row===row).steps);
  const exhausted={};
  for(const {path,last} of continuityDeadlines(row,steps,id=>'move:'+id)) {
    let prior;
    exhausted[last]=await exhaustAction(address,row,path,last,state=>{
      const data=[state.continuityState,state.evidence,state.consentReceipt];
      if(state.elapsed===31) prior=data;
      else assert.deepEqual(data,prior);
    });
  }
  return {early,exhausted};
}

async function arrangementBoundaries(address,row,steps) {
  const early=await traceRefusal(await open(address),address,row,alternatives.find(item=>item.row===row).steps);
  const issued=row==='trend.r12', exhausted={};
  const cycle=issued?['move:go-2-1','move:go-1-2']:['move:go-1-0','move:go-0-1'];
  for(const verb of issued?['releaseObligation','issueCredential','compare','offer']:['releaseObligation','compare']) {
    const index=steps.findIndex(id=>id.startsWith(verb+':'));
    const route=verb==='releaseObligation'?[issued?'move:go-0-2':'move:go-0-1']:steps.slice(0,index);
    if(route.length%2===0) route.push('move:go-2-0','move:go-0-1','move:go-1-2');
    for(let i=route.length;i<31;i+=2) route.push(...cycle);
    exhausted[verb]=await exhaustAction(address,row,route,steps[index],state=>{
      const {release,credential,confirmation}=state.arrangementState;
      assert.deepEqual([!!release,!!credential,!!confirmation],
        [verb!=='releaseObligation',issued&&['compare','offer'].includes(verb),verb==='offer']);
    });
  }
  return {early,exhausted};
}

async function trialBoundaries(address,row,steps) {
  const early=await traceRefusal(await open(address),address,row,steps);
  const reversible=row==='lost.r09', route=steps.slice(0,-3);
  const rounds=reversible?11:12;
  for(let i=0;i<rounds;i++) route.push(...(reversible?['move:go-2-1','move:go-1-2']:['move:go-1-0','move:go-0-1']));
  const exhausted=await exhaustAction(address,row,route,steps.at(-3),state=>{
    assert.equal(state.fieldTrialState.status,reversible?'pending-recovery':'untried');
    assert.equal(state.fieldTrialState.trial?.revision,reversible?9:undefined);
    assert(!state.evidence.includes(reversible?'recover':'demo'));
    assert.equal(state.fieldTrialState.recovery,null);
  });
  return {early,exhausted};
}

async function reviewedHandoffBoundaries(address,row,steps) {
  const plan=reviewPlans[row];
  const early=await traceRefusal(await open(address),address,row,alternatives.find(item=>item.row===row).steps,
    {initial:plan.initial});
  assert.equal(early.revision,plan.early);
  // Two-way trips preserve parity. The two-site case reaches 31 at consent.
  const subject=row==='despair.r10', last=subject?'offer:subject:agree':plan.finish;
  const route=steps.slice(0,steps.indexOf(last));
  while(route.length<31) route.push(...(subject?['move:go-1-0','move:go-0-1']:['move:go-2-1','move:go-1-2']));
  const exhausted=await exhaustAction(address,row,route,last,state=>{
    assert.equal(state.localHandoffState.review.revision,steps.indexOf(plan.review)+1);
    assert.equal(Boolean(state.localHandoffState.complete),subject);
  });
  return {early,exhausted};
}

async function exhaustAction(address,row,route,last,check,limit=32) {
  let page=await open(address);
  try {
    await page.locator('#start').click();
    await page.locator('#confirm button[value=confirm]').click();
    await progress(page,0);
    assert.equal(route.length,limit-1);
    for(const [i,id] of [...route,last].entries()) {
      const session=await directory.consumer().loadSave(await raw(page,row));
      await use(page,session,id);
      await progress(page,i+1);
      if(i<limit-2) continue;
      const saved=await raw(page,row);
      await page.close();
      page=await open(address);
      await page.locator('#resume').click();
      assert.equal((await progress(page,i+1)).phase,i===limit-2?'explore':'failed');
      assert.equal(await raw(page,row),saved);
      const state=JSON.parse(saved).state;
      assert.deepEqual([state.elapsed,state.consentReceipt],[i+1,null]);
      check(state);
      if(i===limit-1) assert.equal(state.history.at(-1).event.type,'exhausted');
    }
    return sha(await raw(page,row));
  } finally {if(!page.isClosed()) await page.close();}
}

async function resumeMaterialCheck(page,address,row,id,revision) {
  const saved=await raw(page,row);
  const {history,inventory,consentReceipt,preventionState}=JSON.parse(saved).state;
  const {event,args}=history.at(-1);
  const result=id.split(':').at(-1), plan=materialCheckPlans[row];
  assert.deepEqual(inventory,{});
  const comparisons=history.filter(({event})=>event.type==='compared');
  if(preventionSteps[row]) {
    const cross=history.findIndex(step=>step.id===preventionSteps[row])+1;
    assert(cross>0);
    if(row==='fall.r11') {
      const record=preventionState.preservation;
      assert.deepEqual(record,history[cross-1].event.preservation);
      assert.deepEqual([record.original.fact,history[record.original.revision-1].id,record.at,record.target,record.revision],
        ['origin','read:point-site0-3:origin','site2','point-site2-3',cross]);
    } else assert(!Object.hasOwn(preventionState,'preservation'));
    if(comparisons.length) {
      const stopped=preventionState.result;
      assert.equal(preventionState.status,'prevented');
      assert.deepEqual(stopped,comparisons[0].event.prevention);
      assert.deepEqual([stopped.subject,stopped.at,stopped.conclusion.revision,stopped.independent.fact,
        stopped.revision,stopped.preservationRevision],
        ['subject','site2',cross,plan.stop[1],history.indexOf(comparisons[0])+1,row==='fall.r11'?cross:undefined]);
      if(consentReceipt) assert.deepEqual([consentReceipt.preventionRevision,event.preventionRevision],
        [stopped.revision,stopped.revision]);
    } else assert.deepEqual([preventionState.status,preventionState.result,consentReceipt],['pending',null,null]);
  }
  const expectedRole={'lost.r11':'向导','fall.r06':'独立证人'}[row];
  if(expectedRole) {
    const {witness}=comparisons[0].event;
    const seen=history.indexOf(comparisons[0])+1;
    assert.deepEqual([witness.role,witness.revision,witness.at,witness.subject,witness.resultFact],
      [expectedRole,seen,'site2','subject',Object.keys(plan)[0]]);
    assert.deepEqual(witness.inputs.map(input=>input.fact),
      row==='lost.r11'?['time','entry']:['order','clock','civil']);
    for(const record of [...witness.inputs,witness.conclusion]) {
      const step=history[record.revision-1];
      assert.deepEqual([step.id,step.event.type,step.event.at,step.event.target,step.event.facts],
        [record.actionId,'researched',record.at,record.source,[record.fact]]);
    }
    if(consentReceipt) assert.deepEqual([event.witnessRevision,consentReceipt.witnessRevision],[seen,seen]);
  }
  assert.deepEqual(comparisons.map(({event,args})=>[event.at,event.target,event.variant,args.materialIds]),
    Object.entries(plan).slice(0,comparisons.length).map(([fact,materials])=>[row==='trend.r08'?'site1':'site2','subject',fact,materials]));
  if(row==='fall.r04') {
    const {witnessProtection:{protection,account},independentReviewReceipt:receipt}=JSON.parse(saved).state;
    if(protection) assert.deepEqual(history[protection.protectionRevision-1].event.protection,protection);
    if(account) {
      assert.equal(account.protectionRevision,protection.protectionRevision);
      assert.deepEqual(history[account.accountRevision-1].event.account,account);
    }
    if(receipt) {
      assert.deepEqual(comparisons[0].event.independentReview,receipt);
      assert.deepEqual([receipt.protectionRevision,receipt.accountRevision,receipt.inspectionRevision,receipt.reviewRevision],
        [protection.protectionRevision,account.accountRevision,history.findIndex(s=>s.id==='read:point-site2-3:scene')+1,
          history.indexOf(comparisons[0])+1]);
      if(consentReceipt) assert.deepEqual([event.reviewRevision,consentReceipt.reviewRevision],
        [receipt.reviewRevision,receipt.reviewRevision]);
    } else assert(!comparisons.length&&!consentReceipt);
  }
  if(row==='fall.r08') {
    const {testimonyReceipt:receipt,evidence}=JSON.parse(saved).state;
    const proof=comparisons[0].event.testimonyBasis;
    assert.deepEqual(proof.inputs.map(r=>r.fact),plan.private);
    for(const r of proof.inputs) {
      const step=history[r.revision-1];
      assert.deepEqual([step.id,step.event.type,step.event.at,step.event.target,step.event.facts],
        [r.actionId,'researched',r.at,r.source,[r.fact]]);
    }
    if(receipt) {
      const {comparisonRevision,testimonyRevision}=receipt;
      assert.deepEqual([receipt.at,receipt.subject,receipt.sourceAction,comparisonRevision,receipt.inputs],
        ['site2','subject','do-court',history.indexOf(comparisons[0])+1,proof.inputs]);
      assert.deepEqual(history[testimonyRevision-1].event.receipt,receipt);
      if(consentReceipt) for(const record of [consentReceipt,event])
        assert.deepEqual([record.comparisonRevision,record.testimonyRevision],[comparisonRevision,testimonyRevision]);
    } else assert(!consentReceipt&&!evidence.includes('court'));
  }
  if(row==='trend.r08') {
    const {privateReviewReceipt:receipt,evidence}=JSON.parse(saved).state;
    if(comparisons.length) {
      const proof=comparisons[0].event.privateReview;
      assert.deepEqual(proof.inputs.map(r=>r.fact),plan.check);
      assert.equal(proof.condition.fact,'private');
      assert(evidence.includes('copy'));
    }
    if(receipt) {
      const comparisonRevision=history.indexOf(comparisons[0])+1;
      assert.deepEqual([receipt.subject,receipt.at,receipt.comparisonRevision,receipt.record,receipt.publicRegistration],
        ['subject','site1',comparisonRevision,'review-slip',false]);
      assert.deepEqual(history[receipt.revision-1].event.disposal,receipt);
      if(consentReceipt) assert.deepEqual([consentReceipt.comparisonRevision,consentReceipt.disposalRevision,
        event.comparisonRevision,event.disposalRevision],[comparisonRevision,receipt.revision,comparisonRevision,receipt.revision]);
    } else assert(!consentReceipt&&!evidence.includes('destroy'));
  }
  if(row==='fall.r04'&&id.startsWith('protectWitness:')) {
    assert.deepEqual([event.type,event.at,event.protection.protectionRevision],['witness-protected','site0',revision]);
  } else if(row==='fall.r04'&&id.startsWith('read:')) {
    assert.equal(event.type,'researched');
    if(event.variant==='voice') assert.equal(event.account.accountRevision,revision);
  } else if(id==='negotiate:subject') {
    assert.equal(event.type,'opened');
  } else if(id.startsWith('giveTestimony:')) {
    assert.deepEqual([event.type,event.receipt.testimonyRevision,consentReceipt],['subject-testified',revision,null]);
  } else if(id.startsWith('destroyReviewRecord:')) {
    assert.deepEqual([event.type,event.disposal.revision,consentReceipt],['review-record-destroyed',revision,null]);
  } else if(id===preventionSteps[row]) {
    assert.equal(event.type,'researched');
  } else if(id.startsWith('compare:')) {
    assert.deepEqual([event.type,event.variant,event.facts,args.targetId,consentReceipt],
      ['compared',result,[result],'subject',null]);
  } else {
    assert.equal(event.type,'agreed');
    assert.equal(comparisons.length,Object.keys(plan).length);
    assert.deepEqual([consentReceipt.recipientId,consentReceipt.offerId,consentReceipt.revision,consentReceipt.consent],
      ['subject','agree',revision,true]);
  }
  await page.close();
  const resumed=await open(address);
  await resumed.locator('#resume').click();
  assert.equal((await progress(resumed,revision)).phase,'explore');
  assert.equal(await raw(resumed,row),saved);
  const view=(await directory.consumer().loadSave(saved)).view();
  assert.equal(view.actions.some(action=>action.enabled&&action.id==='return:subject'),Boolean(consentReceipt));
  if(preventionState?.result) assert(!view.actions.some(a=>a.id==='raise:subject:refusal0'));
  if(row==='fall.r04'&&view.witnessProtection.protection)
    assert(!view.actions.some(a=>a.id==='raise:subject:refusal0'));
  if(row==='fall.r08') {
    assert.equal(view.actions.some(a=>a.enabled&&a.id==='raise:subject:refusal0'),!view.testimonyReceipt);
    assert.equal(view.actions.some(a=>a.enabled&&a.id==='offer:subject:agree'),!!view.testimonyReceipt&&!consentReceipt);
  }
  if(row==='trend.r08') {
    assert.equal(view.actions.some(a=>a.enabled&&a.id==='raise:subject:refusal0'),!view.privateReviewReceipt);
    assert.equal(view.actions.some(a=>a.enabled&&a.id==='offer:subject:agree'),!!view.privateReviewReceipt&&!consentReceipt);
  }
  return {page:resumed,stage:{action:id,revision,event:event.type,materials:args.materialIds,coldSha256:sha(saved)}};
}

async function resumeDeparture(page,address,row,id,revision) {
  const saved=await raw(page,row);
  const {history,actorPositions,verified,consentReceipt}=JSON.parse(saved).state;
  const index=history.findIndex(({event})=>event.type==='relocated');
  const event=history[index].event;
  const basisRevision=index+1, opened=history.findIndex(({event})=>event.type==='opened');
  assert.equal(verified,'subject');
  assert(event.actors.every(actor=>actorPositions[actor]===event.to));
  assert.equal(event.to,'offscene');
  if(id.startsWith('offer:')) assert.deepEqual([consentReceipt.recipientId,consentReceipt.consent,consentReceipt.basisRevision],
    ['subject',true,basisRevision]);
  else assert.equal(consentReceipt,null);
  if(row==='desire.r07') {
    assert.equal(actorPositions['point-site1-3'],'site2');
    assert(history.some(({event})=>event.type==='moved'&&event.outcome==='escorted'));
  }
  await page.close();
  const resumed=await open(address);
  await resumed.locator('#resume').click();
  assert.equal((await progress(resumed,revision)).phase,'explore');
  assert.equal(await raw(resumed,row),saved);
  const session=await directory.consumer().loadSave(saved), view=session.view();
  assert.equal(await resumed.locator('#target option[value='+JSON.stringify(event.target)+']').count(),0);
  assert(!view.sceneActors.some(({id})=>event.actors.includes(id)));
  assert(!view.region.nodes.some(({id})=>id==='offscene'));
  if(!consentReceipt) {
    const fact=view.evidence.find(({id})=>id===event.facts[0]);
    const scene=session.review(basisRevision);
    assert(scene.beats.length);
    await resumed.locator('#journal').click();
    const card=resumed.locator('#review details').filter({hasText:fact.label});
    await card.locator('summary').click();
    await card.getByRole('button',{name:'回顾对白'}).click();
    assert((await resumed.locator('#review-content').innerText()).includes(scene.beats[0].text));
    await resumed.locator('#review button').click();
    assert.equal(await raw(resumed,row),saved);
  }
  return {page:resumed,stage:{action:id,revision,basisRevision,actors:event.actors,beforeOpening:opened<0||basisRevision<=opened,
    reviewed:!consentReceipt,coldSha256:sha(saved)}};
}

async function traceDepartureReturn(address,row,steps,build) {
  const index=steps.findIndex(id=>id.startsWith('relocate:'));
  assert(index>=0);
  const route=[...steps.slice(0,index+1),'move:go-2-0','move:go-0-2',...steps.slice(index+1)];
  const {session}=await execute(build,build.directory.rows.get(row),route);
  const {revision,elapsed,report}=session.view();
  assert.equal(elapsed,row==='desire.r07'?14:13);
  return traceAlternate(address,row,{revision,elapsed,score:report.score,coldSha256:sha(session.raw),steps:route},{departure:true});
}

async function traceTransactionRoute(address,row,route,expected,options={transaction:true}) {
  const {session,steps}=await execute(build,directory.rows.get(row),route);
  const {revision,elapsed,report}=session.view();
  assert.deepEqual([revision,elapsed,report.score],expected);
  return traceAlternate(address,row,{revision,elapsed,score:report.score,coldSha256:sha(session.raw),
    steps:steps.map(({command})=>command.actionId)},options);
}

async function traceAlternate(address,row,expected,{correction=false,summoningSource=false,warChoice=false,disclosure=false,actionOffer=false,filed=false,contract=false,identityCheck=false,departure=false,materialCheck=false,transaction=false}={}) {
  let page = await open(address);
  try {
    const coldStages=[];
    await page.locator('#start').click();
    await page.locator('#confirm button[value=confirm]').click();
    await progress(page,0);
    for (const [index,id] of expected.steps.entries()) {
      if(summoningSource&&id.startsWith('cutSummoningSource:')) {
        const resumed=await resumeSummoningSource(page,address,row,id,index,{before:true,unidentified:row==='cult.r11'});
        page=resumed.page;
        coldStages.push(resumed.stage);
      }
      const session = await directory.consumer().loadSave(await raw(page,row));
      if(row==='triumph.r04'&&id==='read:hs_dressing_rack:doc_clinic_shortage_list'&&session.view().priorSignatureReceipt) {
        const sign=session.view().actions.find(a=>a.id==='sign:hs_clinic_receiver');
        assert.equal(sign.disabledReason.code,'worldConditionRequired');
        await page.selectOption('#target',sign.args.targetId);
        // Locked talk actions deliberately hide the source label and action ID.
        const control=page.locator('#target-actions').getByRole('button',{name:'条件不足',exact:true});
        assert(await control.isVisible()&&await control.isDisabled());
        assert.equal(await control.getAttribute('data-action'),null);
        assert.equal(await control.getAttribute('title'),'');
        assert.equal(await raw(page,row),session.raw);
      }
      if((warChoice||actionOffer||filed||contract||identityCheck||departure||materialCheck||transaction||disclosure)&&id.startsWith('return:')) {
        const saved=await raw(page,row);
        await use(page,session,id,{cancel:true});
        assert.equal(await raw(page,row),saved);
      }
      await use(page,session,id);
      await progress(page,index+1);
      if(actionOffer&&(id.startsWith('offer:')||expected.steps[index+1]?.startsWith('offer:'))) {
        const resumed=await resumeActionOffer(page,address,row,id,index+1);
        page=resumed.page;
        coldStages.push(resumed.stage);
      }
      if(departure&&departureStep(id)) {
        const resumed=await resumeDeparture(page,address,row,id,index+1);
        page=resumed.page;
        coldStages.push(resumed.stage);
      }
      if(materialCheck&&materialCheckStep(id,row)) {
        const resumed=await resumeMaterialCheck(page,address,row,id,index+1);
        page=resumed.page;
        coldStages.push(resumed.stage);
      }
      if(transaction&&Object.hasOwn(transactionStages[row],id)) {
        const resumed=await resumeTransaction(page,address,row,id,index+1);
        page=resumed.page;
        coldStages.push(resumed.stage);
      }
      if(identityCheck&&identityCheckStep(id)) {
        const resumed=await resumeIdentityCheck(page,address,row,id,index+1,true);
        page=resumed.page;
        coldStages.push(resumed.stage);
      }
      if(contract&&contractCheckpoint(id,expected.steps[index+1])) {
        const resumed=await resumeContract(page,address,row,id,index+1);
        page=resumed.page;
        coldStages.push(resumed.stage);
      }
      if(filed&&dossierStep(id)) {
        const resumed=await resumeDossier(page,address,row,id,index+1);
        page=resumed.page;
        coldStages.push(resumed.stage);
      }
      if(disclosure&&(disclosureStep(id)||statementCheckpoint(row,id))) {
        const resumed=await resumeDisclosure(page,address,row,id,index+1,
          {beforeIdentity:!['uprising.r12','triumph.r12'].includes(row)&&!id.startsWith('followPublicDisclosure:subject:')});
        page=resumed.page;
        coldStages.push(resumed.stage);
      }
      if(correction&&correctionStep(id)) {
        const resumed=await resumeCorrection(page,address,row,id,index+1,{beforeIdentity:true});
        page=resumed.page;
        coldStages.push(resumed.stage);
      }
      if(summoningSource&&summoningSourceStep(id)) {
        const resumed=await resumeSummoningSource(page,address,row,id,index+1,{unidentified:row==='cult.r11'});
        page=resumed.page;
        coldStages.push(resumed.stage);
      }
      if(warChoice&&warChoiceStep(id)) {
        const resumed=await resumeWarChoice(page,address,row,id,index+1);
        page=resumed.page;
        coldStages.push(resumed.stage);
      }
    }
    const archive = await raw(page,row);
    assert.equal(sha(archive),expected.coldSha256);
    await page.close();
    page = await open(address);
    await page.locator('#resume').click();
    const after = await progress(page,expected.revision);
    assert.equal(after.phase,'complete');
    assert.equal(Number(after.elapsed),expected.elapsed);
    assert.equal(await page.locator('#response').getByText(`${expected.score} 分`,{exact:true}).count(),1);
    assert.equal(await raw(page,row),archive);
    const settlement=warChoice||actionOffer||filed||contract||identityCheck||departure||materialCheck||transaction||disclosure?await traceSettlement(page,archive):null;
    if(settlement) assert(settlement.resultOnly&&settlement.baselineInvariant&&!settlement.canvasLeaks&&!settlement.actualPageLeaks);
    return {revision:expected.revision,elapsed:expected.elapsed,score:expected.score,coldSha256:sha(archive),
      ...(settlement?{settlement}:{}),
      ...(correction||summoningSource||warChoice||disclosure||actionOffer||filed||contract||identityCheck||departure||materialCheck||transaction?{coldStages}:{})};
  } finally {
    if(!page.isClosed()) await page.close();
  }
}

async function traceSettlement(page,save) {
  return page.evaluate(async save => {
    const {readCatalog} = await import('/tools/unified/directory.mjs');
    const {adaptRuntimeView} = await import('/dist/v04-route.mjs');
    const {drawV04SettlementModal} = await import('/dist/v04-ui.mjs');
    const {createRenderer} = await import('/dist/webgl.mjs');
    const {SCENE} = await import('/dist/hud-gl.mjs');
    const directory = await readCatalog();
    const session = await directory.consumer().loadSave(save);
    const view = session.view();
    const model = adaptRuntimeView(view,{lowDifficultyHints:false});
    const canvas = document.createElement('canvas');
    canvas.width = 1440;
    canvas.height = 810;
    document.body.append(canvas);
    const renderer = createRenderer(canvas);
    function draw(current) {
      if(!renderer.begin()) throw Error('No WebGL frame');
      const calls = [];
      const instrumented = new Proxy(renderer,{get(target,key) {
        if(!['text','rect','line','circle'].includes(key)) return target[key];
        return (...args) => { calls.push([key,...args]); return target[key](...args); };
      }});
      drawV04SettlementModal(instrumented,current,SCENE,{},()=>{});
      renderer.end();
      return calls;
    }
    function withBenchmark(parTime,resultOnly) {
      const breakdown=view.report.breakdown??{total:view.report.score};
      const report = {...view.report,breakdown:{...breakdown,parTime}};
      return draw(adaptRuntimeView({...view,resultOnly,report},{lowDifficultyHints:false}));
    }
    const actual = draw(model);
    const baselineInvariant = [null,18,40].every(parTime =>
      JSON.stringify(withBenchmark(parTime,true))===JSON.stringify(actual));
    const detailed = withBenchmark(19,false);
    const detailedWithout = withBenchmark(null,false);
    const detailedOver = withBenchmark(18,false);
    const detailedWide = withBenchmark(40,false);
    canvas.remove();
    const barFill = calls => calls.find(call=>call[0]==='rect'&&call[6]===0.9);
    const labels = calls => calls.filter(call=>call[0]==='text').map(call=>call[1]);
    const shapeCounts = calls => ['line','circle'].map(kind=>calls.filter(call=>call[0]===kind).length);
    const clockStart = actual.findIndex(call=>call[0]==='text'&&call[1]==='行动时钟');
    const clockEnd = actual.findIndex(call=>call[0]==='text'&&call[1].startsWith('剩余预算'));
    const privateLabel = /基准|起评分|评分明细|耗时调整|巧解加分/;
    if(view.fieldTrialState?.trial?.operation==='site-return-preview') {
      const internal=/siteBasis|trialRevision|packSha256|bundleSha256|releaseRevision|siteRevision|基准|分项|快于|慢于/;
      const content=[...labels(actual),document.body.innerText,...Array.from(document.querySelectorAll('[aria-label]'),e=>e.getAttribute('aria-label'))];
      if(content.some(text=>internal.test(text))) throw Error('Private trial data visible in settlement');
    }
    if(view.carriedDeparture) {
      const internal=/instanceId|redemptionRevision|settlementRevision|restorationRevision|undertakingRevision|carriedReturnState/;
      if(labels(actual).some(label=>internal.test(label))||internal.test(document.body.innerText))
        throw new Error('Carried return internals visible in settlement');
    }
    const {history,consentReceipt} = JSON.parse(session.raw).state;
    const proof = history.find(entry=>entry.event?.type==='procedure-effective')?.event.procedure;
    const last = history.at(-1);
    return {resultOnly:model.settlement.resultOnly,parTime:view.report.breakdown?.parTime??null,timeLimit:view.timeLimit,
      elapsed:view.elapsed,score:view.report.score,procedureRevision:proof?.revision,
      receipt:consentReceipt,returned:{revision:view.revision,action:last?.id,event:last?.event.type},
      canvasText:labels(actual).filter(label=>/最终评价|实际耗时|剩余预算/.test(label)||label===String(view.report.score)),
      clockShapes:shapeCounts(actual.slice(clockStart,clockEnd)),
      baselineInvariant,canvasLeaks:labels(actual).some(label=>privateLabel.test(label)),
      actualPageLeaks:privateLabel.test(document.body.innerText),canvasAria:document.querySelector('#game').getAttribute('aria-label'),
      detailed:{
        markerLabel:labels(detailed).includes('基准 19'),
        markerShapes:shapeCounts(detailed).map((count,index)=>count-shapeCounts(detailedWithout)[index]),
        barColors:[barFill(detailed)?.[5],barFill(detailedOver)?.[5]],
        barWidths:[barFill(detailed)?.[3],barFill(detailedWide)?.[3]],
      }};
  },save);
}

try {
  for(const route of ['/dist/index.html','/legacy/','/dist/cases/royal-mandate-r05-exploration.json']) {
    assert.equal((await fetch(new URL(route,url))).status,404,route);
  }
  context = await chromium.launchPersistentContext(profile,{executablePath:chrome,headless:true,timeout:0,
    args:['--enable-unsafe-swiftshader','--disable-background-networking','--no-first-run'],
    viewport:{width:1440,height:960}});
  context.setDefaultTimeout(0);
  context.setDefaultNavigationTimeout(0);
  // Detect a missing selector through its immediate invariant, independent of any wait limit.
  const checks = [], completed = [], handoffRows = new Set(['lost.r07','cult.r10']);
  const agreementRows = new Set(['uprising.r05','pursuit.r05']);
  const correctionRows = new Set(['triumph.r09','reform.r11']);
  const sourceRows = new Set(['cult.r06','cult.r11']);
  const actionOfferRows = new Set(['royal-mandate.r10']);
  const departureRows = new Set(['cult.r07','fall.r07','desire.r07']);
  const materialCheckRows = new Set(Object.keys(materialCheckPlans));
  const transactionRows = new Set(Object.keys(transactionStages));
  const identityCheckRows = new Set(['cult.r09']);
  const contractRows = new Set(['trend.r05']);
  const filedRows = new Set(['fall.r12']);
  const disclosureRows = new Set(['outsider.r12','cult.r12','triumph.r11','triumph.r12','uprising.r12']);
  const refusalRows = new Set(['lost.r08','desire.r08','lost.r10',...handoffRows]);
  const fullRows = new Set([
    'royal-mandate.r05','royal-mandate.r12','triumph.r10','desire.r04','pursuit.r10','trend.r10','war.r07',
    ...refusalRows,...agreementRows,...correctionRows,...sourceRows,...disclosureRows,...actionOfferRows,...filedRows,...contractRows,...identityCheckRows,...departureRows,...materialCheckRows,...transactionRows,
  ]);
  let d3;
  for(const check of first) {
    const row = check.row;
    let page;
    try {
      page = await open(url);
      const selector = page.locator('#case-row');
      assert.equal(await selector.locator('option').count(),directory.rows.size+1);
      assert((await selector.locator(`option[value="${row}"]`).textContent()).startsWith(check.title+' · '+row));
      await selector.selectOption(row);
      assert.equal(new URL(page.url()).searchParams.get('row'),row);
      await page.locator('#start').click();
      const initial = await progress(page,0);
      assert.equal(initial.caseId,check.binding.caseId);
      assert.equal(initial.configId,check.binding.configId);
      assert.equal(initial.packVersion,check.binding.packVersion);
      let session = await directory.consumer().loadSave(await raw(page,row));
      await use(page,session,check.command.actionId);
      await progress(page,1);
      const saved = await raw(page,row);
      assert.equal(sha(saved),check.coldSha256);
      await page.close();
      const address = url+'?row='+encodeURIComponent(row);
      page = await open(address);
      assert.equal(await page.locator('#case-row').inputValue(),row);
      await page.locator('#resume').click();
      const state = await progress(page,1);
      assert.equal(state.position,check.position);
      assert.equal(Number(state.elapsed),check.elapsed);
      assert.equal(await raw(page,row),saved);
      checks.push({row,entry:new URL(address).pathname+new URL(address).search,revision:1,command:check.command,
        position:state.position,source:check.source,packSha256:check.binding.packSha256,coldSha256:sha(saved),
        runtimeSha256:check.runtimeSha256});
      if (!fullRows.has(row)) continue;
      const expected = complete.find(record => record.row === row);
      let revision = 1;
      const coldStages=[];
      for(const id of expected.steps.slice(1)) {
        if(sourceRows.has(row)&&id.startsWith('cutSummoningSource:')) {
          const resumed=await resumeSummoningSource(page,address,row,id,revision,{before:true});
          page=resumed.page;
          coldStages.push(resumed.stage);
        }
        session = await directory.consumer().loadSave(await raw(page,row));
        if ((['triumph.r10','war.r07'].includes(row)||actionOfferRows.has(row)||filedRows.has(row)||contractRows.has(row)||identityCheckRows.has(row)||departureRows.has(row)||materialCheckRows.has(row)||transactionRows.has(row)||disclosureRows.has(row)) && id.startsWith('return:')) {
          const before = await raw(page,row);
          const writes = await page.evaluate(() => {
            const original = Storage.prototype.setItem;
            window.confirmWrites = 0;
            Storage.prototype.setItem = function(...args) { window.confirmWrites++; return original.apply(this,args); };
            return window.confirmWrites;
          });
          await use(page,session,id,{cancel:true});
          assert.equal(await raw(page,row),before);
          assert.equal(await page.evaluate(()=>window.confirmWrites),writes);
        }
        await use(page,session,id);
        await progress(page,++revision);
        const handoffStage=handoffRows.has(row)&&/^(readyCollaborator|completeHandoff|offer):/.test(id);
        const agreementStage=agreementRows.has(row)&&/^(sign|offer):/.test(id);
        if(row==='war.r07'&&warChoiceStep(id)) {
          const resumed=await resumeWarChoice(page,address,row,id,revision);
          page=resumed.page;
          coldStages.push(resumed.stage);
        } else if(correctionRows.has(row)&&(correctionStep(id)||id.startsWith('offer:'))) {
          const resumed=await resumeCorrection(page,address,row,id,revision);
          page=resumed.page;
          coldStages.push(resumed.stage);
        } else if(actionOfferRows.has(row)&&(id.startsWith('offer:')||expected.steps[revision]?.startsWith('offer:'))) {
          const resumed=await resumeActionOffer(page,address,row,id,revision);
          page=resumed.page;
          coldStages.push(resumed.stage);
        } else if(departureRows.has(row)&&departureStep(id)) {
          const resumed=await resumeDeparture(page,address,row,id,revision);
          page=resumed.page;
          coldStages.push(resumed.stage);
        } else if(materialCheckRows.has(row)&&materialCheckStep(id,row)) {
          const resumed=await resumeMaterialCheck(page,address,row,id,revision);
          page=resumed.page;
          coldStages.push(resumed.stage);
        } else if(transactionRows.has(row)&&Object.hasOwn(transactionStages[row],id)) {
          const resumed=await resumeTransaction(page,address,row,id,revision);
          page=resumed.page;
          coldStages.push(resumed.stage);
        } else if(identityCheckRows.has(row)&&identityCheckStep(id)) {
          const resumed=await resumeIdentityCheck(page,address,row,id,revision,false);
          page=resumed.page;
          coldStages.push(resumed.stage);
        } else if(contractRows.has(row)&&contractCheckpoint(id,expected.steps[revision])) {
          const resumed=await resumeContract(page,address,row,id,revision);
          page=resumed.page;
          coldStages.push(resumed.stage);
        } else if(filedRows.has(row)&&dossierStep(id)) {
          const resumed=await resumeDossier(page,address,row,id,revision);
          page=resumed.page;
          coldStages.push(resumed.stage);
        } else if(disclosureRows.has(row)&&(disclosureStep(id)||id.startsWith('offer:')||statementCheckpoint(row,id))) {
          const resumed=await resumeDisclosure(page,address,row,id,revision);
          page=resumed.page;
          coldStages.push(resumed.stage);
        } else if(sourceRows.has(row)&&(summoningSourceStep(id)||id.startsWith('offer:'))) {
          const resumed=await resumeSummoningSource(page,address,row,id,revision);
          page=resumed.page;
          coldStages.push(resumed.stage);
        } else if (handoffStage||agreementStage) {
          const checkpoint=await raw(page,row);
          const {localHandoffState,undertakingReceipt,consentReceipt,history}=JSON.parse(checkpoint).state;
          await page.close();
          page=await open(address);
          await page.locator('#resume').click();
          assert.equal((await progress(page,revision)).phase,'explore');
          assert.equal(await raw(page,row),checkpoint);
          if(agreementStage) {
            assert.equal(undertakingReceipt.kind,'subject-agreement');
            assert.deepEqual([undertakingReceipt.signerId,undertakingReceipt.at,undertakingReceipt.revision],['subject','site1',9]);
            assert.equal(history.at(-1).event.type,id.startsWith('sign:')?'signed':'agreed');
            if(id.startsWith('sign:')) assert.equal(consentReceipt,null);
            else assert.deepEqual([consentReceipt.consent,consentReceipt.revision,consentReceipt.undertakingRevision],[true,10,9]);
            coldStages.push({action:id,revision,undertakingReceipt,consentReceipt,coldSha256:sha(checkpoint)});
          } else coldStages.push({action:id,revision,readyRevision:localHandoffState.ready.revision,
            handoffRevision:localHandoffState.complete?.revision??null,consentRevision:consentReceipt?.revision??null,
            coldSha256:sha(checkpoint)});
        }
      }
      const archive = await raw(page,row);
      assert.equal(sha(archive),expected.coldSha256);
      await page.close();
      page = await open(address);
      await page.locator('#resume').click();
      const after = await progress(page,expected.revision);
      assert.equal(after.phase,'complete');
      assert.equal(Number(after.elapsed),expected.elapsed);
      assert.equal(await page.locator('#response').getByText(`${expected.score} 分`,{exact:true}).count(),1);
      assert.equal(await raw(page,row),archive);
      if(row==='desire.r04') {
        d3 = await traceSettlement(page,archive);
        assert.deepEqual([d3.resultOnly,d3.parTime,d3.elapsed,d3.timeLimit,d3.score],[true,19,19,32,70]);
        assert.equal(d3.procedureRevision,15);
        assert.deepEqual([d3.receipt.consent,d3.receipt.revision,d3.receipt.procedureRevision],[true,17,15]);
        assert.deepEqual(d3.returned,{revision:18,action:'return:petition-writer',event:'returned'});
        assert.deepEqual(d3.canvasText,['最终评价','70','实际耗时：19 / 预算 32 时','剩余预算 13 时']);
        assert.deepEqual(d3.clockShapes,[0,0]);
        assert(d3.baselineInvariant && !d3.canvasLeaks && !d3.actualPageLeaks);
        assert.equal(d3.canvasAria,'调查结果。用时 19 时，预算 32 时。');
        assert.equal(await raw(page,row),archive);
        const {markerLabel,markerShapes,barColors,barWidths} = d3.detailed;
        assert(markerLabel);
        assert.deepEqual(markerShapes,[1,1]);
        assert(barColors.every(Boolean) && barColors[0]!==barColors[1]);
        assert(barWidths.every(Boolean) && barWidths[0]!==barWidths[1]);
      }
      let settlement;
      if(correctionRows.has(row)||disclosureRows.has(row)||actionOfferRows.has(row)||filedRows.has(row)||contractRows.has(row)||identityCheckRows.has(row)||departureRows.has(row)||materialCheckRows.has(row)||transactionRows.has(row)||row==='war.r07') {
        settlement=await traceSettlement(page,archive);
        assert(settlement.resultOnly&&settlement.baselineInvariant&&!settlement.canvasLeaks&&!settlement.actualPageLeaks,
          JSON.stringify(settlement));
        const budget=row==='triumph.r04'?28:['war.r07','outsider.r04'].includes(row)?36:reliefEarly[row]?34:32;
        assert.deepEqual(settlement.canvasText,['最终评价',String(expected.score),`实际耗时：${expected.elapsed} / 预算 ${budget} 时`,
          `剩余预算 ${budget-expected.elapsed} 时`]);
        assert.deepEqual(settlement.clockShapes,[0,0]);
        assert.equal(await raw(page,row),archive);
      }
      completed.push({row,revision,elapsed:expected.elapsed,score:expected.score,coldSha256:sha(archive),
        ...(row==='triumph.r10'?{cancelWrites:0}:{}),
        ...(refusalRows.has(row)?{refusal:await traceRefusal(page,address,row,expected.steps,{afterReady:handoffRows.has(row)})}:{}),
        ...(agreementRows.has(row)?{coldStages}:{}),
        ...(correctionRows.has(row)?{coldStages,settlement,
          alternate:await traceAlternate(address,row,alternatives.find(entry=>entry.row===row),{correction:true})}:{}),
        ...(departureRows.has(row)?{coldStages,cancelWrites:0,settlement,
          refusal:await traceRefusal(page,address,row,expected.steps),
          alternate:await traceAlternate(address,row,alternatives.find(entry=>entry.row===row),{departure:true}),
          revisit:await traceDepartureReturn(address,row,expected.steps,build)}:{}),
        ...(materialCheckRows.has(row)?{coldStages,cancelWrites:0,settlement,
          refusal:await traceRefusal(page,address,row,expected.steps,{
            ...(row==='fall.r04'?{refusalRoute:(await execute(build,directory.rows.get(row),independentReviewPaths().early))
              .steps.map(step=>step.command.actionId)}:{}),
            initial:row==='fall.r06'?['read:optional-list:list']:[],
            afterAction:row==='fall.r08'?'compare:subject:private':row==='outsider.r08'?'compare:subject:secret':row==='trend.r08'?'compare:subject:check':undefined,
          }),
          ...(preventionSteps[row]?{boundaries:await preventionBoundaries(address,row,expected.steps)}:{}),
          ...(row==='fall.r04'?{
            boundaries:await stagedBoundaries(address,row,expected.steps,{...independentReviewPaths(),
              branches:[independentReviewPaths().late],options:{materialCheck:true}}),
            revisit:await traceTransactionRoute(address,row,independentReviewPaths().revisit,[14,13,96],{materialCheck:true}),
            delayed:await traceTransactionRoute(address,row,independentReviewPaths().delayed,[14,13,96],{materialCheck:true})}:{}),
          ...(row==='fall.r08'?{
            boundaries:await stagedBoundaries(address,row,expected.steps,{...testimonyPaths(),
              branches:[testimonyPaths().early],options:{materialCheck:true}}),
            revisit:await traceTransactionRoute(address,row,testimonyPaths().revisit,[15,14,94],{materialCheck:true})}:{}),
          ...(row==='trend.r08'?{
            boundaries:await stagedBoundaries(address,row,expected.steps,{...privateReviewPaths(),
              branches:[privateReviewPaths().early],expected:[31,30,62],options:{materialCheck:true}}),
            revisit:await traceTransactionRoute(address,row,privateReviewPaths().revisit,[13,12,98],{materialCheck:true})}:{}),
          alternate:await traceAlternate(address,row,alternatives.find(entry=>entry.row===row),{materialCheck:true})}:{}),
        ...(transactionRows.has(row)?{coldStages,cancelWrites:0,settlement,
          ...(row==='desire.r10'?{
            control:await (await import('./verify-site-return.mjs')).checkBrowserTrial(page,archive,
              process.argv[7]??resolve('../SummoningProhibited-story-completion/docs/story-drafts/candidate-data')),
          }:{}),
          ...(['desire.r10','lost.r05','triumph.r04','outsider.r04'].includes(row)||reliefEarly[row]||accountabilityRevisits[row]||reviewPlans[row]?.escort?{}:{refusal:await traceTransactionRefusal(page,address,row,expected.steps)}),
          alternate:await traceAlternate(address,row,alternatives.find(entry=>entry.row===row),{transaction:true})}:{}),
          ...(row==='desire.r10'?{
            boundaries:await stagedBoundaries(address,row,expected.steps,siteReturnPaths()),
            early:await traceTransactionRoute(address,row,siteReturnPaths().early,[12,11,100]),
            revisit:await traceTransactionRoute(address,row,siteReturnPaths().revisit,[14,13,96])}:{}),
          ...(row==='lost.r05'?{
            boundaries:await stagedBoundaries(address,row,expected.steps,{...pledgedReturnPaths(),
              deadlines:pledgedReturnPaths().deadlines.slice(4)}),
            early:await traceTransactionRoute(address,row,pledgedReturnPaths().early,[14,13,96]),
            revisit:await traceTransactionRoute(address,row,pledgedReturnPaths().revisit,[14,13,96]),
            delayed:await traceTransactionRoute(address,row,pledgedReturnPaths().delayed,[14,13,96])}:{}),
        ...(stagedSteps[row]?{boundaries:await preventionBoundaries(address,row,expected.steps)}:{}),
        ...(row==='cult.r04'?{
          boundaries:await stagedBoundaries(address,row,expected.steps,{...contactHandoffCases(),branches:[contactHandoffCases().early]}),
          fieldFirst:await traceTransactionRoute(address,row,contactHandoffCases().first,[14,13,96]),
          revisit:await traceTransactionRoute(address,row,contactHandoffCases().revisit,[14,13,96])}:{}),
        ...(row==='outsider.r04'?await protectedReviewRoutes(address,row):{}),
        ...(row==='triumph.r04'?{boundaries:await receiptBoundaries(address,row,signLimits(),28,62),
          recovery:await traceTransactionRoute(address,row,signRecovery,[18,17,82]),
          allActions:await traceTransactionRoute(address,row,signAll,[17,16,84]),
          revisit:await traceTransactionRoute(address,row,signRevisit,[15,14,88])}:{}),
        ...(reviewPlans[row]?.escort?{boundaries:await stagedBoundaries(address,row,expected.steps,escortedReviewCases()),
          revisit:await traceTransactionRoute(address,row,escortedReviewVisit,[15,14,94]),
          allEdges:await traceTransactionRoute(address,row,escortedReviewEdges,[18,17,88])}:
          reviewPlans[row]?{boundaries:await reviewedHandoffBoundaries(address,row,expected.steps)}:{}),
        ...(accountabilityRevisits[row]?{boundaries:await stagedBoundaries(address,row,expected.steps,accountabilityCases(row)),
          revisit:await traceTransactionRoute(address,row,accountabilityRevisits[row],row==='desire.r11'?[14,13,96]:[16,15,92])}:{}),
        ...(reliefEarly[row]?{boundaries:await reliefBoundaries(address,row,expected.steps),
          beforeOpening:await traceTransactionRoute(address,row,reliefEarly[row],row==='reform.r06'?[20,19,84]:[19,18,86]),
          revisit:await traceTransactionRoute(address,row,reliefRevisits[row],row==='reform.r06'?[18,17,88]:[17,16,90])}:{}),
        ...(row==='reform.r06'?{recovery:await traceTransactionRoute(address,row,reliefRecovery,[20,19,84])}:{}),
        ...(relocationFirst[row]?{boundaries:await relocationBoundaries(address,row,expected.steps),
          fieldFirst:await traceTransactionRoute(address,row,relocationFirst[row],row==='trend.r07'?[12,11,100]:[14,13,96]),
          revisit:await traceTransactionRoute(address,row,relocationRevisits[row],row==='trend.r07'?[14,13,96]:[13,12,98])}:{}),
        ...(custodyFirst[row]?{boundaries:await custodyBoundaries(address,row,expected.steps),
          fieldFirst:await traceTransactionRoute(address,row,custodyFirst[row],row==='reform.r12'?[17,16,90]:[11,10,102]),
          revisit:await traceTransactionRoute(address,row,custodyRevisits[row],row==='reform.r12'?[16,15,92]:[13,12,98])}:{}),
        ...(continuityFirst[row]?{boundaries:await continuityBoundaries(address,row,expected.steps),
          fieldFirst:await traceTransactionRoute(address,row,continuityFirst[row],row==='despair.r11'?[13,12,98]:[16,15,92]),
          revisit:await traceTransactionRoute(address,row,continuityRevisits[row],row==='despair.r11'?[13,12,98]:[14,13,96])}:{}),
        ...(arrangementFirst[row]?{boundaries:await arrangementBoundaries(address,row,expected.steps),
          releaseFirst:await traceTransactionRoute(address,row,arrangementFirst[row],[12,11,100]),
          revisit:await traceTransactionRoute(address,row,arrangementRevisits[row],row==='lost.r12'?[12,11,100]:[13,12,98])}:{}),
        ...(trialRevisits[row]?{boundaries:await trialBoundaries(address,row,expected.steps),
          revisit:await traceTransactionRoute(address,row,trialRevisits[row],row==='lost.r06'?[12,11,100]:[14,13,96])}:{}),
        ...(row==='trend.r04'?{revisit:await traceTransactionRoute(address,row,trendR04Revisit,[16,15,92])}:{}),
        ...(row==='uprising.r11'?{publishFirst:await traceTransactionRoute(address,row,uprisingR11PublishFirst,[17,16,90])}:{}),
        ...(row==='despair.r09'?{dispatchAfterOpening:await traceTransactionRoute(address,row,
          crossSiteHandoffRoutes.dispatchAfterOpening,[16,15,92])}:{}),
        ...(row==='pursuit.r04'?{rescueFirst:await traceTransactionRoute(address,row,pursuitR04RescueFirst,[14,13,96])}:{}),
        ...(row==='pursuit.r12'?{revisit:await traceTransactionRoute(address,row,pursuitR12Revisit,[12,11,100])}:{}),
        ...(row==='uprising.r04'?{openFirst:await traceTransactionRoute(address,row,uprisingR04OpenFirst,[15,14,94])}:{}),
        ...(row==='uprising.r12'?{openFirst:await traceTransactionRoute(address,row,uprisingR12OpenFirst,[14,13,96],{disclosure:true})}:{}),
        ...(identityCheckRows.has(row)?{coldStages,cancelWrites:0,settlement,
          refusal:await traceRefusal(page,address,row,expected.steps,{initial:['read:optional-hearsay:hearsay']}),
          alternate:await traceAlternate(address,row,alternatives.find(entry=>entry.row===row),{identityCheck:true})}:{}),
        ...(contractRows.has(row)?{coldStages,cancelWrites:0,settlement,
          refusal:await traceRefusal(page,address,row,expected.steps,{contractProof:true}),
          alternate:await traceAlternate(address,row,alternatives.find(entry=>entry.row===row),{contract:true}),
          originalOrders:await traceOriginalContracts(address,row,build)}:{}),
        ...(filedRows.has(row)?{coldStages,cancelWrites:0,settlement,
          refusal:await traceRefusal(page,address,row,expected.steps,{afterFiling:true}),
          alternate:await traceAlternate(address,row,alternatives.find(entry=>entry.row===row),{filed:true})}:{}),
        ...(actionOfferRows.has(row)?{coldStages,cancelWrites:0,settlement,
          alternate:await traceAlternate(address,row,alternatives.find(entry=>entry.row===row),{actionOffer:true})}:{}),
        ...(disclosureRows.has(row)?{coldStages,settlement,cancelWrites:0,
          ...(row==='triumph.r12'?{}:{refusal:await traceRefusal(page,address,row,expected.steps,{lateDisclosure:true})}),
          alternate:await traceAlternate(address,row,alternatives.find(entry=>entry.row===row),{disclosure:true})}:{}),
        ...(row==='triumph.r12'?{
          boundaries:await stagedBoundaries(address,row,expected.steps,{...witnessedStatementCases(),options:{disclosure:true}}),
          first:await traceTransactionRoute(address,row,witnessedStatementCases().first,[14,13,96],{disclosure:true}),
          openFirst:await traceTransactionRoute(address,row,witnessedStatementCases().openFirst,[14,13,96],{disclosure:true}),
          revisit:await traceTransactionRoute(address,row,witnessedStatementCases().revisit,[14,13,96],{disclosure:true})}:{}),
        ...(sourceRows.has(row)?{coldStages,
          alternate:await traceAlternate(address,row,alternatives.find(entry=>entry.row===row),{summoningSource:true})}:{}),
        ...(row==='war.r07'?{coldStages,cancelWrites:0,settlement,
          alternate:await traceAlternate(address,row,alternatives.find(entry=>entry.row===row),{warChoice:true})}:{}),
        ...(handoffRows.has(row)?{coldStages,alternate:await traceAlternate(address,row,alternatives.find(entry=>entry.row===row))}:{})});
    } catch(error) {
      issues.push({row,error:error.message});
      console.error(row,error.message);
    } finally {
      if(page && !page.isClosed()) await page.close();
    }
  }
  await Promise.all(pending);
  for (const [path,digest] of moduleResponses) assert.equal(digest,directory.fingerprints.runtime[path],path);
  const required = ['tools/unified/consumer-core.mjs','dist/system-exploration.mjs','dist/world-fieldwork.mjs',
    'dist/world-local-passage.mjs','dist/v04-route.mjs','dist/v04-ui.mjs',
    ...(Object.hasOwn(directory.fingerprints.runtime,'dist/world-local-handoff.mjs')?['dist/world-local-handoff.mjs']:[]),
    ...(Object.hasOwn(directory.fingerprints.runtime,'dist/world-field-trial.mjs')?['dist/world-field-trial.mjs']:[]),
    ...(first.some(item=>item.row==='desire.r10')?['dist/world-site-trial.mjs']:[]),
    ...(Object.hasOwn(directory.fingerprints.runtime,'dist/world-obligations.mjs')?['dist/world-obligations.mjs']:[]),
    ...(Object.hasOwn(directory.fingerprints.runtime,'dist/world-subject-agreement.mjs')?['dist/world-subject-agreement.mjs']:[]),
    ...(Object.hasOwn(directory.fingerprints.runtime,'dist/world-linked-signatures.mjs')?['dist/world-linked-signatures.mjs']:[]),
    ...(Object.hasOwn(directory.fingerprints.runtime,'dist/world-private-review.mjs')?['dist/world-private-review.mjs']:[]),
    ...(Object.hasOwn(directory.fingerprints.runtime,'dist/world-subject-testimony.mjs')?['dist/world-subject-testimony.mjs']:[]),
    ...(Object.hasOwn(directory.fingerprints.runtime,'dist/world-protected-review.mjs')?['dist/world-protected-review.mjs']:[]),
    ...(Object.hasOwn(directory.fingerprints.runtime,'dist/world-witness-protection.mjs')?['dist/world-witness-protection.mjs']:[]),
    ...(Object.hasOwn(directory.fingerprints.runtime,'dist/world-pledged-property.mjs')?['dist/world-pledged-property.mjs']:[]),
    ...(Object.hasOwn(directory.fingerprints.runtime,'dist/world-public-correction.mjs')?['dist/world-public-correction.mjs']:[]),
    ...(Object.hasOwn(directory.fingerprints.runtime,'dist/world-summoning-source.mjs')?['dist/world-summoning-source.mjs']:[]),
    ...(Object.hasOwn(directory.fingerprints.runtime,'dist/world-public-disclosure.mjs')?['dist/world-public-disclosure.mjs']:[]),
    ...(Object.hasOwn(directory.fingerprints.runtime,'dist/world-witnessed-check.mjs')?['dist/world-witnessed-check.mjs']:[]),
    ...(Object.hasOwn(directory.fingerprints.runtime,'dist/world-prevention.mjs')?['dist/world-prevention.mjs']:[]),
    ...Object.keys(directory.fingerprints.runtime).filter(path=>path.includes('procedure'))];
  for (const path of required) assert(moduleResponses.has(path),'Browser did not request '+path);
  await writeFile(output,JSON.stringify({browser:context.browser()?.version(),checks,completed,
    moduleResponses:Object.fromEntries([...moduleResponses].sort()),d3,issues},null,2)+'\n');
  console.log(JSON.stringify({first:checks.length,complete:completed.length,d3:!!d3,issues,modules:moduleResponses.size}));
  if(issues.length) process.exitCode = 1;
} finally {
  try { await context?.close(); } finally {
    server.close();
    await rm(profile,{recursive:true,force:true});
  }
}
