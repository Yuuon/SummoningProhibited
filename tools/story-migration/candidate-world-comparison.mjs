import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {basename,join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {catalogSession,validateCatalogPack} from '../../dist/v04-shared-runtime-sessions.mjs';
import {createSystemExploration} from '../../dist/system-exploration.mjs';
import {obligationScopes} from '../../dist/world-obligations.mjs';
import {readerVersionForPack} from '../unified/consumer-core.mjs';
import {protectedStages} from '../../dist/world-protected-review.mjs';
import {compileReliefVerification} from './relief-verification.mjs';
import {compileAccountability} from './accountability.mjs';
import {compileWitnessedStatement} from './witnessed-statement.mjs';
import {digest,json,sha256} from './producer.mjs';
import {sharedTopicSources} from './topic-interactions.mjs';
import {planFieldDeparture} from './field-departure.mjs';
import {compilePledgedProperty} from './pledged-property.mjs';
import {siteTrialStages} from '../../dist/world-site-trial.mjs';
import {allocationStages} from '../../dist/world-allocation.mjs';
import {compileAllocation} from './allocation.mjs';

const siteVerbs=siteTrialStages.map(step=>step.verb);

const protectedFields=Object.fromEntries(protectedStages.map(({verb})=>[verb,['category','requires','grant']]));
const eventFor={talk:'talked',observe:'observed',sign:'signed',signSubject:'signed',verify:'identified',negotiate:'opened',
  raise:'refused',offer:'agreed',return:'returned',dispatch:'relief-dispatched',takeover:'relief-on-post',
  reviewRecords:'records-compared',
  protectWitness:'witness-protected',
  redeemPledge:'pledge-redeemed',restoreProperty:'property-restored',
  testScenario:'scenario-tested',
  holdIssuer:'issuer-held-accountable',
  ...Object.fromEntries(protectedStages.map(({verb,type})=>[verb,type])),
  ...Object.fromEntries(siteTrialStages.map(({verb,type})=>[verb,type])),
  allocate:null, // The five fixed stages have distinct result events.
  runTrial:'field-trial',recoverTrial:'trial-recovered',destroyReviewRecord:'review-record-destroyed',giveTestimony:'subject-testified',
  testContinuity:'continuity-tested',isolateFunction:'function-isolated',verifyContinuity:'continuity-verified',
  witnessCustody:'custody-witnessed',sealCustody:'custody-sealed',shareCustody:'custody-shared',
  check:'compared',present:'compared',transfer:'transferred',read:'researched',ask:'researched',relocate:'relocated',use:'used',
  issueCredential:'credential-issued',releaseObligation:'obligation-released',settleObligation:'obligation-settled',clearPassage:'passage-cleared',divertPassage:'passage-cooperated',
  beginPassage:'passage-departed',preventAtSite:'site-prevented',
  readyCollaborator:'collaborator-ready',completeHandoff:'local-handoff-completed',
  authorizeCarry:'carry-authorized',haltPublication:'publication-stopped',resolvePublicationConflict:'publication-conflict-resolved',
  reconcilePublicRecord:'public-record-reconciled',publishPublicCorrection:'public-record-corrected',
  issueDisclosurePermit:'disclosure-permitted',signWitnessContract:'witness-contract-signed',
  preparePublicDisclosure:'public-disclosure-prepared',publishDisclosure:'material-disclosed',
  followPublicDisclosure:'public-disclosure-followed-up',fileDisclosureDossier:'dossier-filed',
  publishDossier:'dossier-published',verifyDossierHearing:'dossier-hearing-verified',
  confirmSourceProtection:'source-protection-confirmed',cutSummoningSource:'summoning-source-cut',
  verifySummoningSource:'summoning-source-verified'};
const disclosureOperations=new Map([
  ['issueDisclosurePermit','permit'],['signWitnessContract','contract'],
  ['preparePublicDisclosure','prepare'],['publishDisclosure','publish'],['followPublicDisclosure','followup'],
  ['fileDisclosureDossier','file'],['publishDossier','public'],['verifyDossierHearing','hearing'],
]);
const sourceOperations=new Map([
  ['confirmSourceProtection','protection'],['cutSummoningSource','cut'],['verifySummoningSource','checks'],
]);
const investigationKeys=['investigationLanes','investigationCards','investigationLeads','investigationLinks'];

// Bind the source action, location, original result and beat before linking any later step.
function reviewSources({source,subject,returnRule,actionVerbs,sourceActions,mappedActions,facts,check}) {
  const at=returnRule.position;
  const same=(list,expected)=>Array.isArray(list)&&list.length===expected.length&&list.every((id,i)=>id===expected[i]);
  const locate=(name,verb)=>{
    const a=sourceActions.get(name), path='/actions/'+source.actions.indexOf(a);
    const mapped=Object.entries(mappedActions).find(([,entry])=>entry.id===name);
    check(a&&actionVerbs.get(name)===verb&&mapped&&a.cost===(verb==='return'?0:1),path,'缺原动作或成本不符 '+name);
    const [actionId,entry]=mapped;
    Object.assign(entry,{target:path+'/target',at:path+'/at',cost:path+'/cost',
      ...(a.requires?{requires:path+'/requires'}:{}),...(a.afterIdentity?{identity:path+'/afterIdentity'}:{}),
      ...(a.visibleWhen?.excludes?{excludes:path+'/visibleWhen/excludes'}:{})});
    if(a.grant) {
      const fact=facts.get(a.grant), evidence='/evidence/'+source.evidence.indexOf(fact);
      const beat=source.investigation.investigationBeats[name]?.[0];
      check(fact?.kind===(verb==='raise'?'claim':'fact')&&fact.source===a.target&&!fact.derivedFrom&&
        source.actions.filter(other=>other.grant===a.grant).length===1&&beat?.[0]==='me'&&beat[1]===fact.text,
      path+'/grant','须回指原短拍、唯一结果与现场来源');
      Object.assign(entry,{result:path+'/grant',source:evidence+'/source',beat:entry.beats+'/0'});
    }
    if(verb!=='read'&&verb!=='protectWitness'&&!siteVerbs.includes(verb)) {
      check(a.target===subject&&a.at===at&&(verb==='verify'||a.afterIdentity===true),path,'须对应同地本人');
      if(['present','destroyReviewRecord','giveTestimony','raise','runTrial'].includes(verb)) {
        check(a.category==='talk'&&a.visibleWhen?.completedAction===source.fieldNegotiation.opening.id,
          path+'/visibleWhen/completedAction','须已向本人开谈');
        entry.opening=path+'/visibleWhen/completedAction';
      }
    }
    return {a,path,entry,actionId};
  };
  return {locate,same};
}

function compileWitnessProtection(spec,context) {
  const {source,check,actionVerbs,omissions,materialChecks,offers,returnRule}=context;
  const {locate,same}=reviewSources(context);
  const {protection,independentAccount,inspection,refusal,review}=spec;
  const denied=locate(refusal,'raise');
  const claim=denied.a.grant;
  check(Object.keys(spec).every(k=>['protection','independentAccount','inspection','refusal','review'].includes(k))&&
    !denied.a.requires?.length&&same([...actionVerbs.values()].sort(),
      ['verify','negotiate','read','read','protectWitness','read','read',review?'present':'omit','raise','offer','return'].sort()),
  '/actions','须保留身份、安置、各项实查和原拒绝动作');
  function step(name,verb,requires) {
    const {a,entry,path,actionId}=locate(name,verb);
    const points=source.hotspots[a.at], index=points.findIndex(p=>p.id===a.target);
    const {id:sourceAction,at,target,grant:fact}=a;
    check(points[index]?.kind==='ledger'&&points[index].mode==='visible'&&a.category==='inspect'&&
      a.afterIdentity===undefined&&a.visibleIf===undefined&&same(a.requires??[],requires)&&
      Object.keys(a.visibleWhen??{}).length===1&&same(a.visibleWhen?.excludes,[claim])&&
      !source.identityRule.proof.includes(fact),path,'须绑定原现场、唯一前置与拒绝窗口');
    entry.hotspot='/hotspots/'+at+'/'+index;
    return {sourceAction,actionId,at,target,fact};
  }
  const safe=step(protection,'protectWitness',[]);
  const account=step(independentAccount,'read',[safe.fact]);
  const scene=step(inspection,'read',[]);
  const rule={protection:safe,independentAccount:account,inspection:scene,refusal:claim};
  const pending=source.actions.find(a=>actionVerbs.get(a.id)===(review?'present':'omit'));
  const materials=[scene.fact,account.fact];
  check(new Set([safe.target,account.target,scene.target]).size===3&&safe.at===account.at&&
    same(pending?.requires,materials)&&same(denied.a.visibleWhen.excludes,[pending.grant,claim,safe.fact]),
  '/actions','安置、独立口供与勘验须分源，拒绝仅在安置前开放');
  if(!review) {
    check(omissions.length===3&&omissions[0].id===pending.id&&omissions[1].agreement&&omissions[2].returnRule,
      '/actions','取证切片不开放审理和结案');
    return rule;
  }
  const {a,entry,path,actionId}=locate(review.action,'present');
  const consent=locate(review.agreement,'offer'), [comparison]=materialChecks;
  locate(returnRule.actionId,'return');
  check(Object.keys(review).every(k=>['action','agreement'].includes(k))&&!omissions.length&&
    a===pending&&materialChecks.length===1&&same(comparison.materials,materials)&&
    !comparison.requires.length&&same(comparison.excludes,[claim])&&comparison.resultFact===a.grant&&
    !source.identityRule.proof.includes(a.grant)&&scene.at===a.at,
    path,'审理须依原序在本人处提交现场勘验和独立口供');
  check(offers.length===1&&offers[0].id===review.agreement&&same(consent.a.requires,[a.grant])&&
    same(offers[0].excludes,[claim])&&!offers[0].visibleWith.length,
    consent.path,'本人同意须另行引用本次审理结果');
  entry.worldRule='/world/witnessProtection/review';
  entry.evidence='/evidence/'+source.evidence.indexOf(context.facts.get(a.grant));
  consent.entry.review=path+'/grant';
  rule.review={sourceAction:a.id,actionId,at:a.at,subject:a.target,resultFact:a.grant,agreement:review.agreement};
  return rule;
}

function compileSubjectTestimony(spec,context) {
  const {source,subject,returnRule,actionVerbs,materialChecks,offers,refusals,followup,check}=context;
  const {comparison,action,agreement,refusal}=spec, [rule]=materialChecks, [rejected]=refusals;
  const {locate,same}=reviewSources(context);
  check(!followup&&Object.keys(spec).every(k=>['comparison','action','agreement','refusal'].includes(k))&&
    materialChecks.length===1&&refusals.length===1&&offers.length===1&&offers[0].id===agreement&&
    [...actionVerbs.values()].filter(v=>v==='giveTestimony').length===1,
  '/actions','出庭须绑定一次本人核对及唯一协议');
  const identity=locate([...actionVerbs].find(([,v])=>v==='verify')?.[0],'verify');
  const opening=locate(source.fieldNegotiation.opening.id,'negotiate');
  const review=locate(comparison,'present'), testimony=locate(action,'giveTestimony');
  const refusalStep=locate(refusal,'raise'), consent=locate(agreement,'offer'), send=locate(returnRule.actionId,'return');
  check(rule.materials.length===3&&!rule.requires.length&&same(review.a.requires,rule.materials)&&
    same(rule.excludes,[rejected.claim])&&rule.materials.every(fact=>!source.identityRule.proof.includes(fact)),
  review.path+'/requires','本人须按原序核对三项独立实查');
  const readings=rule.materials.map(fact=>{
    const input=locate(source.actions.find(a=>a.grant===fact)?.id,'read'), {a,path,actionId}=input;
    check(a.target!==subject&&!a.afterIdentity&&!a.requires?.length&&!a.visibleIf?.length&&
      same(a.visibleWhen?.excludes,rule.excludes),path,'实查须保留原拒绝窗口');
    return {path,record:{fact,source:a.target,at:a.at,actionId}};
  });
  const {a,path,entry}=testimony, resultFact=a.grant;
  check(same(a.requires,[rule.resultFact])&&same(a.visibleWhen.excludes,rule.excludes),
    path+'/requires','须在本人私验后独立出庭');
  check(!rejected.requires.length&&same(rejected.excludes,[resultFact,rejected.claim]),
    refusalStep.path+'/visibleWhen','拒绝窗口须持续至出庭');
  check(same(consent.a.requires,[resultFact])&&same(consent.a.visibleWhen?.excludes,rule.excludes),
    consent.path+'/requires','本人同意须依据本次出庭');
  entry.worldRule='/world/subjectTestimony';
  const pointers={identity:identity.path,opening:opening.path,inputs:readings.map(r=>r.path),
    comparison:review.path,testimony:path,refusal:refusalStep.path,agreement:consent.path,
    agreementRequires:consent.path+'/requires/0',send:send.path};
  return {pointers,rule:{subject,at:a.at,comparison:rule.resultFact,comparisonAction:comparison,
    inputs:readings.map(r=>r.record),sourceAction:action,requires:a.requires,excludes:rule.excludes,
    resultFact,cost:a.cost,refusal:rejected.id,agreement}};
}

function compilePrivateReview(spec,context) {
  const {source,subject,returnRule,actionVerbs,mappedActions,materialChecks,offers,refusals,followup,check}=context;
  const {locate,same}=reviewSources(context);
  const {comparison,disposal,agreement,refusal}=spec, at=returnRule.position;
  const [rule]=materialChecks, [rejected]=refusals;
  check(!followup&&Object.keys(spec).every(k=>['comparison','disposal','agreement','refusal'].includes(k))&&
    materialChecks.length===1&&refusals.length===1&&offers.length===1&&offers[0].id===agreement&&
    [...actionVerbs.values()].filter(v=>v==='destroyReviewRecord').length===1,
  '/actions','私验凭据须单独办理并绑定唯一协议');
  const identity=locate([...actionVerbs].find(([,v])=>v==='verify')?.[0],'verify');
  const opening=locate(source.fieldNegotiation.opening.id,'negotiate');
  const review=locate(comparison,'present'), dispose=locate(disposal,'destroyReviewRecord');
  const refusalStep=locate(refusal,'raise'), consent=locate(agreement,'offer'), send=locate(returnRule.actionId,'return');
  const proof=source.identityRule.proof, [condition]=rule.requires;
  check(rule.requires.length===1&&proof.length===2&&same(identity.a.visibleIf,[condition])&&
    same(rule.materials,[...proof,review.a.requires?.[1]])&&same(review.a.requires,[condition,rule.materials[2]])&&
    same(rule.excludes,[rejected.claim]),review.path+'/requires','私验须有现场条件、原双证及独立抄件');
  const reading=(fact,requires)=>{
    const {a,actionId,path}=locate(source.actions.find(action=>action.grant===fact)?.id,'read');
    check(a.target!==subject&&!a.afterIdentity&&same(a.requires??[],requires)&&
      same(a.visibleWhen?.excludes??[],requires.length?[]:rule.excludes),path,'私验实查前置或排除不符');
    return {fact,source:a.target,at:a.at,actionId};
  };
  const prior=reading(condition,[]), inputs=rule.materials.map(fact=>reading(fact,proof.includes(fact)?[condition]:[]));
  const resultFact=dispose.a.grant;
  check(resultFact&&same(dispose.a.requires,[rule.resultFact])&&same(dispose.a.visibleWhen.excludes,rule.excludes),
    dispose.path+'/requires','仅可处理本次已核对的查验纸条');
  check(same(rejected.excludes,[resultFact,rejected.claim])&&!rejected.requires.length&&
    same(consent.a.requires,[resultFact])&&same(consent.a.visibleWhen?.excludes,rule.excludes),
  consent.path+'/requires','凭据处理后方可关闭拒绝并取得本人同意');
  dispose.entry.worldRule='/world/privateReview/disposal';
  const pointers={identity:identity.path,opening:opening.path,condition:mappedActions[prior.actionId].path,
    inputs:inputs.map(r=>mappedActions[r.actionId].path),comparison:review.path,disposal:dispose.path,
    refusal:refusalStep.path,agreement:consent.path,agreementRequires:consent.path+'/requires/0',send:send.path};
  return {pointers,rule:{subject,at,comparison:rule.resultFact,sourceAction:comparison,condition:prior,inputs,
    disposal:{sourceAction:disposal,requires:dispose.a.requires,excludes:rule.excludes,cost:dispose.a.cost,resultFact},
    refusal:rejected.id,agreement}};
}

// Both projections audit the same trial. Only the full projection binds consent and return.
function compileSiteTrial(spec,context) {
  const {source,subject,returnRule,actionVerbs,check}=context;
  const {locate,same}=reviewSources(context);
  const {id,operation,settlement}=spec, at=returnRule.position;
  const stages=[...siteTrialStages,{key:'action',verb:'runTrial'}];
  check(same(Object.keys(spec).sort(),['id','operation','refusal',...(settlement?['settlement']:[]),...stages.map(s=>s.key)].sort())&&
    typeof id==='string'&&id.length>0&&same([...actionVerbs.values()].sort(),
      ['verify','negotiate','read','read',...stages.map(s=>s.verb),'raise','offer','return'].sort()),
  '/actions','环境试转须保留原身份、现场核验、本人试转及拒绝');
  const denied=locate(spec.refusal,'raise'), refusal=denied.a.grant;
  const inputs=source.identityRule.proof.map((fact,i)=>{
    const {a,path,actionId}=locate(source.actions.find(a=>a.grant===fact)?.id,'read');
    check(a.category==='inspect'&&a.target===source.identityRule.sources[i]&&!a.requires?.length&&
      !a.afterIdentity&&!a.visibleWhen&&!a.visibleIf,path,'身份实查须保持原独立来源');
    return {actionId,source:a.target,at:a.at,fact};
  });
  const rule={id,operation,subject,at,previewSite:{recipientId:subject,at,policy:'voluntary'},inputs,refusal};
  const pointers={previewSite:'/fieldNegotiation/returnRule',identity:'/identityRule/proof',refusal:denied.path};
  let previous;
  for(const {key,verb} of stages) {
    const {a,path,entry}=locate(spec[key]?.[0],verb);
    const point=source.hotspots[a.at].find(p=>p.id===a.target);
    check(same(spec[key],[a.id,a.at,a.target,a.grant])&&a.grant&&
      same(a.requires??[],previous?[previous]:[])&&same(a.visibleWhen?.excludes,[refusal])&&
      (key==='action'||point.kind==='ledger'&&point.mode==='visible'&&a.category==='inspect'),
    path,'试转须按原动作、目标、地点、前序事实与拒绝窗口办理');
    rule[key]={sourceAction:a.id,target:a.target,at:a.at,cost:a.cost,requires:a.requires??[],
      excludes:a.visibleWhen.excludes,resultFact:a.grant};
    entry.worldRule='/world/fieldTrial/'+key;
    pointers[key]={action:path,hotspot:'/hotspots/'+a.at+'/'+source.hotspots[a.at].indexOf(point),
      source:entry.source,beat:entry.beat};
    previous=a.grant;
  }
  check(rule.release.target===rule.rangeCheck.target&&rule.release.at===rule.rangeCheck.at&&
    rule.release.at!==at&&rule.siteCheck.at===at&&rule.siteCheck.target!==rule.release.target&&
    !denied.a.requires?.length&&same(denied.a.visibleWhen.excludes,[previous,refusal]),
  '/actions','须在原边界分别办理，再于送还现场核实地点，试转前保留拒绝');
  if(settlement) {
    check(same(Object.keys(settlement).sort(),['agreement','departure'])&&context.offers.length===1,
      '/fieldNegotiation','完整试转须有独立的本人同意和手动送还');
    const consent=locate(settlement.agreement,'offer'), departure=locate(settlement.departure,'return');
    const [offer]=context.offers, agreement=source.fieldNegotiation.agreements[consent.a.id];
    const beats=source.investigation.investigationBeats[consent.a.id];
    check(offer.id===consent.a.id&&agreement?.tier==='optimal'&&
      same(beats?.[0],[subject,agreement.outcome.quote])&&same(beats?.[1],['me',agreement.receipt.summary])&&
      departure.a.id===returnRule.actionId&&departure.a.target===returnRule.targetId,
    consent.path,'须回指原本人答复、协议回执与送还节点');
    offer.fieldTrial=id;
    rule.settlement={agreement:offer.id,departure:departure.a.id};
    pointers.settlement={agreement:consent.path,trial:consent.path+'/requires/0',
      response:consent.entry.beats+'/0',receipt:'/fieldNegotiation/agreements/'+consent.a.id+'/receipt',
      departure:departure.path};
  }
  return {rule,pointers};
}

// Trial stages follow a real comparison. Keep the original source of each
// reading, including multiple readings available at the same hotspot.
function compileTrial(spec,{source,subject,returnRule,actionVerbs,sourceActions,mappedActions,materialChecks,
  facts,offers,refusals,check}) {
  const {operation,id,comparison,action,recovery,sample}=spec, reversible=operation==='reversible-comparison';
  const count=verb=>[...actionVerbs.values()].filter(value=>value===verb).length;
  check(Object.keys(spec).every(k=>['operation','id','comparison','action','recovery','sample'].includes(k))&&
    (reversible||operation==='return-preview'&&sample===undefined&&recovery===undefined)&&
    count('runTrial')===1&&count('recoverTrial')===Number(reversible)&&
    materialChecks.length===1&&offers.length===1&&refusals.length===1,'/actions','试验模式、核对或收回动作不符');
  const [rule]=materialChecks, [refusal]=refusals;
  const at=returnRule.position;
  const pointers={returnRule:'/fieldNegotiation/returnRule',agreement:'/fieldNegotiation/agreements/'+offers[0].id,
    refusal:mappedActions['raise:'+subject+':'+refusal.id]?.path};
  const locate=(name,verb)=>{
    const a=sourceActions.get(name), path='/actions/'+source.actions.indexOf(a);
    check(a&&actionVerbs.get(name)===verb,path,'试验缺原动作 '+name);
    const fact=facts.get(a.grant), evidence='/evidence/'+source.evidence.indexOf(fact);
    const actionId=[verb==='present'?'compare':verb,a.target,a.grant].join(':');
    const entry=mappedActions[actionId], beats=source.investigation.investigationBeats[name];
    check(entry?.id===name&&a.cost===1&&fact?.kind==='fact'&&!fact.derivedFrom&&fact.source===a.target&&
      source.actions.filter(other=>other.grant===a.grant).length===1&&beats?.some(([,text])=>text===fact.text),
    path+'/grant','试验须回指唯一原事实、热点与短拍');
    Object.assign(entry,{at:path+'/at',target:path+'/target',cost:path+'/cost',result:path+'/grant',source:evidence+'/source',
      ...(a.visibleWhen?.excludes?{excludes:path+'/visibleWhen/excludes'}:{})});
    if(verb!=='read') {
      check(a.at===at&&a.target===subject&&a.category==='talk'&&a.afterIdentity===true&&
        a.visibleWhen?.completedAction===source.fieldNegotiation.opening.id&&
        a.visibleWhen.excludes?.length===1&&a.visibleWhen.excludes[0]===refusal.claim,
      path,'试验各步须绑定原地点、已开谈本人及拒绝条件');
      Object.assign(entry,{requires:path+'/requires',identity:path+'/afterIdentity',opening:path+'/visibleWhen/completedAction'});
    }
    return {a,entry,path,actionId};
  };
  const read=name=>{
    const {a,actionId,path}=locate(name,'read');
    check(!a.requires?.length&&a.target!==subject&&a.afterIdentity===undefined,path,'试验材料须可独立实查');
    return {fact:a.grant,source:a.target,at:a.at,actionId};
  };
  const {a:compared,path}=locate(comparison,'present');
  pointers.comparison=path;
  check(compared.grant===rule.resultFact&&compared.requires?.length===rule.materials.length&&
    rule.materials.every((fact,i)=>compared.requires[i]===fact),path+'/requires','须按原材料顺序核对');
  const inputs=rule.materials.map(fact=>read(source.actions.find(a=>a.grant===fact)?.id));
  const object=reversible?read(sample):null;
  pointers.inputs=inputs.map(input=>mappedActions[input.actionId].path);
  if(object) pointers.sample=mappedActions[object.actionId].path;
  function stage(name,verb,requires,key) {
    const {a,entry,path}=locate(name,verb);
    check(a.requires?.length===requires.length&&requires.every((fact,i)=>a.requires[i]===fact),
      path+'/requires','试验或收回缺原前置');
    entry.worldRule='/world/fieldTrial/'+key;
    pointers[key]=path;
    return {sourceAction:name,cost:a.cost,resultFact:a.grant,requires,excludes:a.visibleWhen.excludes};
  }
  const trial=stage(action,'runTrial',object?[compared.grant,object.fact]:[compared.grant],'action');
  const restore=reversible?stage(recovery,'recoverTrial',[trial.resultFact],'recovery'):null;
  const final=(restore??trial).resultFact;
  check(offers[0].requires.length===1&&offers[0].requires[0]===final&&refusal.excludes[0]===final,
    '/fieldNegotiation/agreements','试验最后一步才可关闭拒绝并允许本人同意');
  offers[0].fieldTrial=id;
  return {pointers,rule:{id,operation,subject,at,comparison:compared.grant,inputs,action:trial,refusal:refusal.id,
    ...(restore?{sample:object,recovery:restore}:{})}};
}

function compileArrangement(spec,{source,subject,returnRule,actionVerbs,sourceActions,mappedActions,materialChecks,
  facts,offers,refusals,check}) {
  const {relationId,action,arrangement}=spec;
  const {mode,signedByHotspot,evidence,confirmation,effect}=arrangement;
  const issued=mode==='issued-after-release';
  check(Object.keys(arrangement).every(k=>['mode','signedByHotspot','evidence','confirmation','effect'].includes(k))&&
    (issued||mode==='independent')&&materialChecks.length===1&&offers.length===1&&refusals.length===1,
  '/actions','既有安排须有确定的凭据模式、本人核对及唯一同意和拒绝');
  const [rule]=materialChecks, [refusal]=refusals, [offer]=offers;
  const pointers={relation:'/fieldNegotiation/dispute/id',agreement:'/fieldNegotiation/agreements/'+offer.id,
    refusal:mappedActions['raise:'+subject+':'+refusal.id]?.path};
  function locate(name,verb,requires,stage) {
    const a=sourceActions.get(name), path='/actions/'+source.actions.indexOf(a);
    check(a&&actionVerbs.get(name)===verb,path,'缺原办理动作 '+name);
    const fact=facts.get(a.grant), evidencePath='/evidence/'+source.evidence.indexOf(fact);
    const variant=verb==='present'||verb==='read'?a.grant:relationId;
    const actionId=[verb==='present'?'compare':verb,a.target,variant].join(':');
    const entry=mappedActions[actionId], points=source.hotspots[a.at], index=points.findIndex(p=>p.id===a.target);
    const hotspot='/hotspots/'+a.at+'/'+index;
    check(entry?.id===name&&a.cost===1&&fact?.kind==='fact'&&!fact.derivedFrom&&fact.source===a.target&&
      source.actions.filter(other=>other.grant===a.grant).length===1&&
      source.investigation.investigationBeats[name]?.some(([,text])=>text===fact.text),
    path+'/grant','办理结果须回指唯一原事实、热点与短拍');
    check((a.requires??[]).length===requires.length&&requires.every((id,i)=>a.requires[i]===id),
      path+'/requires','办理依据或来源顺序不符');
    check(a.visibleWhen?.excludes?.length===1&&a.visibleWhen.excludes[0]===refusal.claim,
      path+'/visibleWhen','原拒绝须排除后续手续');
    if(verb==='present') {
      check(a.at===returnRule.position&&a.target===subject&&a.afterIdentity===true&&
        a.visibleWhen.completedAction===source.fieldNegotiation.opening.id&&a.grant===rule.resultFact&&
        !rule.requires.length&&rule.materials.length===requires.length&&requires.every((id,i)=>rule.materials[i]===id),
      path,'须由原现场已开谈本人按原顺序核对全部凭据');
    } else {
      check(a.category==='inspect'&&a.afterIdentity===undefined&&!a.visibleWhen.completedAction&&
        points[index]?.kind==='ledger'&&points[index].actions.includes(name)&&a.target!==subject,
      path,'手续须在原办理热点独立执行');
    }
    Object.assign(entry,{result:path+'/grant',source:evidencePath+'/source',hotspot});
    pointers[stage]=path;
    return {a,actionId,hotspot};
  }
  const {a:release,hotspot}=locate(action,'releaseObligation',[],'release');
  const {a:proof,actionId}=locate(evidence,issued?'issueCredential':'read',issued?[release.grant]:[],'evidence');
  check(issued?signedByHotspot===undefined&&effect==='anonymous-exit'&&release.target===proof.target&&release.at===proof.at:
    signedByHotspot===release.target&&effect==='personal-timing'&&release.target!==proof.target,
  pointers.evidence,'签字撤单须另取独立依据，连续签发须绑定原撤销热点');
  if(!issued) pointers.signedByHotspot=hotspot+'/label';
  const {a:choice}=locate(confirmation,'present',issued?[proof.grant]:[release.grant,proof.grant],'confirmation');
  check(release.at===choice.at&&offer.requires.length===1&&offer.requires[0]===choice.grant&&
    refusal.excludes[0]===choice.grant,pointers.agreement,'本人核对完成才可关闭拒绝并取得同意');
  return {pointers,rule:{sourceAction:action,...(issued?{}:{signedByHotspot}),offer:offer.id,
    evidence:{mode,actionId,sourceAction:evidence,target:proof.target,at:proof.at,fact:proof.grant,cost:proof.cost},
    confirmation:{sourceAction:confirmation,at:choice.at,target:choice.target,effect,resultFact:choice.grant}}};
}

// Only the two source-backed sequences are supported. Resolve source actions
// by ID, and trace every dependency to its single producer and original hotspot.
function compileContinuity(spec,{source,subject,returnRule,actionVerbs,sourceActions,mappedActions,facts,offers,refusals,check}) {
  const {id,trial,independentEvidence}=spec;
  check(Object.keys(spec).every(k=>['id','prerequisite','trial','isolation','independentEvidence','verification'].includes(k))&&
    (trial?independentEvidence===undefined:trial===undefined&&independentEvidence)&&offers.length===1&&refusals.length===1,
  '/actions','复验须有原试验或独立依据、唯一的本人同意及拒绝');
  const [refusal]=refusals, [offer]=offers;
  const pointers={agreement:'/fieldNegotiation/agreements/'+offer.id,refusal:mappedActions['raise:'+subject+':'+refusal.id]?.path};
  const rule={id,offer:offer.id,refusal:refusal.id};
  function stage(slot,verb,inputs) {
    const name=spec[slot], a=sourceActions.get(name), path='/actions/'+source.actions.indexOf(a);
    check(a&&actionVerbs.get(name)===verb,path,'复验缺原现场动作 '+name);
    const {target,at,grant,cost}=a, actionId=[verb,target,grant].join(':');
    const entry=mappedActions[actionId], fact=facts.get(grant), points=source.hotspots[at];
    const index=points.findIndex(point=>point.id===target);
    check(entry?.id===name&&target!==subject&&a.category==='inspect'&&points[index]?.kind==='ledger'&&
      cost===1&&a.afterIdentity===undefined&&!a.visibleIf&&Object.keys(a.visibleWhen??{}).length===1&&
      a.visibleWhen.excludes?.length===1&&a.visibleWhen.excludes[0]===refusal.claim,
    path,'复验须保留原独立热点、耗时与拒绝窗口');
    check(fact?.kind==='fact'&&fact.source===target&&!fact.derivedFrom&&!source.identityRule.proof.includes(grant)&&
      source.actions.filter(other=>other.grant===grant).length===1&&
      source.investigation.investigationBeats[name]?.some(([,text])=>text===fact.text),
    path+'/grant','缺唯一原实查结果、来源或短拍');
    check((a.requires??[]).length===inputs.length&&inputs.every((input,i)=>input.resultFact===a.requires[i]),
      path+'/requires','现场前置须按原顺序逐项绑定');
    pointers[slot]=path;
    Object.assign(entry,{sourceAction:path+'/id',at:path+'/at',target:path+'/target',cost:path+'/cost',
      hotspot:'/hotspots/'+at+'/'+index,excludes:path+'/visibleWhen/excludes',result:path+'/grant',
      source:'/evidence/'+source.evidence.indexOf(fact)+'/source',worldRule:'/world/continuityCheck/'+slot,
      inputs:inputs.map((input,i)=>({actionId:input.actionId,requires:path+'/requires/'+i,
        grant:mappedActions[input.actionId].result,source:mappedActions[input.actionId].source}))});
    const result={actionId,sourceAction:name,at,target,cost,resultFact:grant,requires:a.requires??[],excludes:a.visibleWhen.excludes};
    rule[slot]=result;
    return result;
  }
  const first=stage('prerequisite','read',[]);
  const before=trial?stage('trial','testContinuity',[first]):first;
  const changed=stage('isolation','isolateFunction',[before]);
  const inputs=[changed];
  if(independentEvidence) inputs.push(stage('independentEvidence','read',[]));
  const final=stage('verification','verifyContinuity',inputs);
  check(final.at===returnRule.position&&final.target!==changed.target&&
    (trial?before.target===final.target&&before.at===changed.at&&![changed.target,final.target].includes(first.target):
      first.target===changed.target&&inputs[1].target===final.target),
  pointers.verification,'须在原保留功能热点复验，不得代用隔离对象');
  check(offer.requires.length===1&&offer.requires[0]===final.resultFact&&refusal.excludes[0]===final.resultFact,
    pointers.agreement,'复验完成后才关闭拒绝并允许本人同意');
  offer.continuityCheck=id;
  return {rule,pointers};
}

function compileCustody(spec,{source,subject,returnRule,actionVerbs,sourceActions,mappedActions,facts,offers,refusals,undertaking,check}) {
  const {id,mode,role,object}=spec, shared=mode==='shared-custody';
  check(Object.keys(spec).every(k=>['id','mode','role','object','readings','witness','seal','completion'].includes(k))&&
    Array.isArray(spec.readings)&&offers.length===1&&refusals.length===1&&
    (shared?role==='joint-teams'&&object==='restricted-pages'&&spec.readings.length===2&&!undertaking:
      mode==='subject-agreement'&&role==='independent-party'&&object==='token'&&spec.readings.length===1&&
      undertaking?.kind==='subject-agreement'),'/actions','见证、保管对象与原办理方式不符');
  const [refusal]=refusals, [offer]=offers;
  const pointers={agreement:'/fieldNegotiation/agreements/'+offer.id,refusal:mappedActions['raise:'+subject+':'+refusal.id]?.path};
  function stage(name,verb,inputs,slot) {
    const a=sourceActions.get(name), path='/actions/'+source.actions.indexOf(a);
    check(a&&actionVerbs.get(name)===verb,path,'缺见证保管原动作 '+name);
    const {at,target,grant,cost}=a, signing=verb==='signSubject';
    const actionId=signing?'sign:'+subject:[verb,target,grant].join(':');
    const entry=mappedActions[actionId], fact=facts.get(grant), index=source.hotspots[at].findIndex(p=>p.id===target);
    const beat=source.investigation.investigationBeats[name]?.findIndex(([,text])=>text===fact?.text);
    check(entry?.id===name&&cost===1&&fact?.kind==='fact'&&fact.source===target&&!fact.derivedFrom&&
      !source.identityRule.proof.includes(grant)&&source.actions.filter(other=>other.grant===grant).length===1&&
      a.label?.trim()&&beat>=0,path+'/grant','见证保管须回指原动作、唯一原事实、来源及短拍');
    check(!a.visibleIf&&a.visibleWhen?.excludes?.length===1&&a.visibleWhen.excludes[0]===refusal.claim&&
      (signing?target===subject&&at===returnRule.position&&a.afterIdentity===true&&
        a.visibleWhen.completedAction===source.fieldNegotiation.opening.id:
        a.category==='inspect'&&target!==subject&&source.hotspots[at][index]?.kind==='ledger'&&
        a.afterIdentity===undefined&&Object.keys(a.visibleWhen).length===1),
    path,'须保留原热点、本人签约条件和拒绝窗口');
    check((a.requires??[]).length===inputs.length&&inputs.every((input,i)=>a.requires[i]===input.resultFact),
      path+'/requires','见证、封存与后续手续须按原材料顺序绑定');
    const evidence='/evidence/'+source.evidence.indexOf(fact);
    Object.assign(entry,{at:path+'/at',target:path+'/target',cost:path+'/cost',sourceAction:path+'/id',
      hotspot:'/hotspots/'+at+'/'+index,excludes:path+'/visibleWhen/excludes',result:path+'/grant',source:evidence+'/source',
      resultBeat:entry.beats+'/'+beat, custodyRule:'/world/witnessedCustody/'+slot,
      inputs:inputs.map((input,i)=>({actionId:input.actionId,requires:path+'/requires/'+i,
        grant:mappedActions[input.actionId].result,source:mappedActions[input.actionId].source}))});
    return {actionId,sourceAction:name,at,target,cost,resultFact:grant,requires:a.requires??[],excludes:a.visibleWhen.excludes};
  }
  const readings=spec.readings.map((name,i)=>stage(name,'read',[],'readings/'+i));
  const witness={...stage(spec.witness,'witnessCustody',shared?readings:[],'witness'),role};
  const seal={...stage(spec.seal,'sealCustody',[witness],'seal'),object};
  const completion={...stage(spec.completion,shared?'shareCustody':'signSubject',shared?[seal]:[seal,...readings],'completion'),mode};
  const origin=stage=>mappedActions[stage.actionId];
  Object.assign(pointers,{readings:readings.map(input=>origin(input).path),witness:origin(witness).path,
    seal:origin(seal).path,completion:origin(completion).path,roleSource:origin(witness).resultBeat,
    objectSource:origin(seal).path+'/label',...(shared?{groupSource:origin(readings[0]).resultBeat,
      editionSource:origin(readings[1]).resultBeat}:{signatureWitness:origin(completion).path+'/label'})});
  check(witness.at===seal.at&&witness.target===seal.target&&completion.at===returnRule.position&&
    (shared?completion.target===seal.target&&readings.every(input=>input.target!==seal.target)&&readings[0].target!==readings[1].target:
      readings[0].target===seal.target&&undertaking.sources[0].actionId===seal.actionId&&
      undertaking.sources[1].actionId===readings[0].actionId),
  pointers.completion,'后续手续须沿用本次封存和原材料来源');
  check(offer.requires.length===1&&offer.requires[0]===completion.resultFact&&refusal.excludes[0]===completion.resultFact,
    pointers.agreement,'共管或本人签约完成后才能关闭拒绝并取得同意');
  offer.witnessedCustody=id;
  return {pointers,rule:{id,readings,witness,seal,completion,refusal:refusal.id,offer:offer.id}};
}

// Bind the two independent signers to their original speech and evidence.
// Only the last input of the second signature may come from another receipt.
function compileLinkedSignatures(spec,{source,actionVerbs,facts,subject,check,id}) {
  const {investigationBeats,investigationSpeakers}=source.investigation;
  const signers=[...actionVerbs].filter(([,verb])=>verb==='sign');
  check(signers.length===2&&Object.keys(spec).every(k=>['id','subjectOfTransfer','priorSignature','completion'].includes(k)),
    '/actions','关联签认须声明两次原办理');
  const pointers={};
  function stage(ref,prior) {
    const index=source.actions.findIndex(a=>a.id===ref?.action);
    const a=source.actions[index], path='/actions/'+index;
    check(a&&actionVerbs.get(a.id)==='sign'&&a.category==='talk'&&a.target!==subject&&
      !a.visibleWhen&&a.requires?.length===(prior?3:1)&&Object.keys(ref).every(k=>['action','beat'].includes(k)),
      path,'签认须绑定原第三方、材料和单独办理动作');
    const evidence=facts.get(a.grant), point=source.hotspots[a.at].findIndex(p=>p.id===a.target);
    const speaker=investigationBeats[a.id]?.[ref.beat]?.[0];
    check(Number.isInteger(ref.beat)&&source.hotspots[a.at][point]?.dialogue&&
      investigationSpeakers[speaker]?.anchorId===a.target&&evidence?.kind==='fact'&&!evidence.derivedFrom&&
      source.actions.filter(other=>other.grant===a.grant).length===1,path,'缺签认人原话、现场或唯一签认凭据');
    const key='sign:'+id(a.target);
    pointers[key]={worldRule:'/world/undertaking'+(prior?'':'/priorSignature'),cost:path+'/cost',
      hotspot:'/hotspots/'+a.at+'/'+point,source:'/evidence/'+source.evidence.indexOf(evidence)+'/source',
      performance:'/investigation/investigationBeats/'+a.id+'/'+ref.beat,
      speaker:'/investigation/investigationSpeakers/'+speaker,
      inputs:a.requires.map((fact,i)=>({requires:path+'/requires/'+i,
        action:'/actions/'+source.actions.findIndex(origin=>origin.grant===fact),
        source:'/evidence/'+source.evidence.findIndex(e=>e.id===fact)+'/source'}))};
    return {sourceAction:a.id,signer:id(a.target),at:id(a.at),requires:a.requires.map(id),
      evidenceSource:evidence.source,receiptFact:id(a.grant),cost:a.cost};
  }
  const priorSignature=stage(spec.priorSignature,false), final=stage(spec.completion,true);
  check(priorSignature.signer!==final.signer&&priorSignature.at!==final.at&&
    final.requires[1]===priorSignature.requires[0]&&final.requires[2]===priorSignature.receiptFact,
  '/actions','接收人须凭独立清单、同一分配依据和真实前签办理');
  const readings=final.requires.slice(0,2).map(fact=>{
    const origins=source.actions.filter(a=>a.grant===fact), [a]=origins, evidence=facts.get(fact);
    check(origins.length===1&&actionVerbs.get(a.id)==='read'&&!a.requires?.length&&
      evidence?.kind==='fact'&&!evidence.derivedFrom&&!source.identityRule.proof.includes(fact),
    '/actions','签认材料须来自唯一原实查');
    return {fact,actionId:['read',id(a.target),fact].join(':'),sourceAction:a.id,
      target:id(a.target),at:id(a.at),source:evidence.source};
  });
  const offer=source.actions.filter(a=>actionVerbs.get(a.id)==='offer');
  check(offer.length===1&&JSON.stringify(offer[0].requires)===JSON.stringify([...final.requires,final.receiptFact]),
    '/fieldNegotiation/agreements','同意须保留原四项依据');
  return {rule:{id:spec.id,subjectOfTransfer:spec.subjectOfTransfer,...final,priorSignature,readings},pointers};
}

// Preserve the distinction between a source in the evidence ledger, the
// original action target and the speaker anchored to that target.
function compileProtectedReview(spec,{source,subject,returnRule,actionVerbs,sourceActions,mappedActions,facts,offers,id,check}) {
  const {investigationBeats,investigationSpeakers}=source.investigation;
  const same=(a,b)=>Array.isArray(a)&&a.length===b.length&&a.every((v,i)=>v===b[i]);
  check(Object.keys(spec).every(k=>['materials','release','confirmation','confrontation','agreement'].includes(k))&&
    Array.isArray(spec.materials)&&spec.materials.length===2,'/actions','须指定两份独立原材料和三项现场办理');
  function origin(a,verb,sourceId,beat,rulePath) {
    const path='/actions/'+source.actions.indexOf(a);
    check(a&&actionVerbs.get(a.id)===verb&&a.target!==subject&&a.cost===1&&
      a.afterIdentity===undefined&&!a.visibleIf&&!a.visibleWhen&&a.category===(verb==='read'?'inspect':'talk'),
    path,'原实查或现场办理的类型、目标、成本或先决条件不符');
    const list=source.hotspots[a.at], index=list.findIndex(h=>h.id===a.target), point=list[index];
    const fact=facts.get(a.grant), speaker=investigationBeats[a.id]?.[beat]?.[0];
    check(point?.actions.includes(a.id)&&(verb==='read'||point.dialogue&&a.at===returnRule.position)&&
      Number.isInteger(beat)&&investigationSpeakers[speaker]?.anchorId===a.target&&
      investigationSpeakers[speaker].role==='field'&&fact?.kind==='fact'&&!fact.derivedFrom&&
      fact.source===sourceId&&fact.sourceLabel===point.label&&!source.identityRule.proof.includes(a.grant)&&
      source.actions.filter(other=>other.grant===a.grant).length===1,
    path+'/grant','缺原现场发言、热点或唯一原事实来源');
    const actionId=[verb,id(a.target),...(verb==='read'?[id(a.grant)]:[])].join(':');
    const entry=mappedActions[actionId];
    check(entry?.id===a.id,path,'原动作与办理热点不符');
    Object.assign(entry,{at:path+'/at',target:path+'/target',cost:path+'/cost',result:path+'/grant',
      hotspot:'/hotspots/'+a.at+'/'+index,source:'/evidence/'+source.evidence.indexOf(fact)+'/source',
      performance:entry.beats+'/'+beat,speaker:'/investigation/investigationSpeakers/'+speaker,
      worldRule:'/world/protectedReview/'+rulePath});
    return {sourceAction:a.id,target:id(a.target),at:id(a.at),source:fact.source,fact:id(a.grant),
      speaker:id(speaker),beat,...(verb==='read'?{actionId}:{})};
  }
  const materials=spec.materials.map((input,i)=>{
    const a=source.actions.find(row=>row.grant===input.fact);
    check(a&&!a.requires?.length&&Object.keys(input).every(k=>['fact','source'].includes(k)),
      '/actions','现场凭据须回指独立实查');
    return origin(a,'read',input.source,0,'materials/'+i);
  });
  const rule={materials,agreement:id(spec.agreement)}, records=[...materials];
  function dependencies(a,expected,entry) {
    check(same(a.requires,expected.map(record=>record.fact)),entry.path+'/requires','须按原顺序引用现场依据');
    entry.inputs=expected.map((record,i)=>({requires:entry.path+'/requires/'+i,
      action:'/actions/'+source.actions.indexOf(sourceActions.get(record.sourceAction)),
      source:'/evidence/'+source.evidence.indexOf(facts.get(record.fact))+'/source'}));
  }
  for(const {name,verb} of protectedStages) {
    const ref=spec[name], a=sourceActions.get(ref?.action);
    check(a&&Object.keys(ref).every(k=>['action','source','beat'].includes(k))&&
      [...actionVerbs.values()].filter(v=>v===verb).length===1,'/actions','缺独立现场动作 '+verb);
    const stage=origin(a,verb,ref.source,ref.beat,name);
    const [roster,dispatch]=materials;
    const expected=name==='release'?[roster]:name==='confirmation'?[roster,rule.release]:[roster,dispatch,rule.confirmation];
    dependencies(a,expected,mappedActions[verb+':'+stage.target]);
    rule[name]={...stage,cost:a.cost,requires:a.requires.map(id)};
    records.push(stage);
  }
  for(const key of ['target','source','fact']) check(new Set(records.map(r=>r[key])).size===5,
    '/actions','两项材料和三次办理须分别绑定原目标与来源');
  const agreement=sourceActions.get(spec.agreement);
  check(offers.length===1&&offers[0].id===rule.agreement&&agreement&&actionVerbs.get(agreement.id)==='offer'&&
    !agreement.visibleWhen&&!agreement.visibleIf,'/fieldNegotiation/agreements','须保留本人原协议及拒绝后继续资格');
  dependencies(agreement,records,mappedActions['offer:'+id(subject)+':'+rule.agreement]);
  return rule;
}

export function compileCandidateComparison(bytes,row,ledgerRow,mapping) {
  function check(condition,path,message) {
    if(!condition) throw new Error(`${row}${path}：${message}`);
  }
  const {candidate}=ledgerRow??{};
  check(ledgerRow?.status==='isolated-candidate'&&candidate?.sha256===mapping.sha256&&
    sha256(bytes)===mapping.sha256,'/','原包字节与固定台账不符');
  const source=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
  check(source.id===candidate.id&&source.version===candidate.version,'/','案包身份与台账不符');
  const {identityRule,fieldNegotiation,investigation}=source;
  const subject=identityRule.suspectId;
  const {opening,returnRule,agreements,copy}=fieldNegotiation;
  check(Array.isArray(candidate.agreements)&&agreements&&typeof agreements==='object'&&!Array.isArray(agreements),
    '/fieldNegotiation/agreements','缺原包或台账的本人协议记录');
  const approvedAgreements=new Set(candidate.agreements), compiledAgreements=new Map();
  check(approvedAgreements.size>0&&approvedAgreements.size===candidate.agreements.length&&
    Object.keys(agreements).length===approvedAgreements.size&&Object.keys(agreements).every(id=>approvedAgreements.has(id)),
    '/fieldNegotiation/agreements','原包协议 ID 须与台账完全一致');
  const {agreementActions={}}=mapping;
  const {field,materialInputs,partial,itemUse,followup,subjectAgreement,fieldClaims=[],handlers={}}=mapping;
  const materialWitness=mapping.scope==='material-check-witness';
  const protectionOnly=mapping.scope==='witness-protection-only';
  const pledgeOnly=mapping.scope==='pledged-property-only';
  const siteOnly=mapping.scope==='site-trial-only';
  const allocationOnly=mapping.scope==='allocation-only';
  const deliverySample=mapping.scope==='allocation-delivery';
  const allocationDelivery=deliverySample||mapping.scope===undefined&&mapping.delivery?.returnAction!==undefined;
  const usesAllocation=allocationOnly||allocationDelivery;
  const noSettlement=protectionOnly||pledgeOnly||siteOnly||allocationOnly;
  check(allocationDelivery===(mapping.delivery!==undefined)&&(!allocationDelivery||mapping.delivery)&&
    (!deliverySample||mapping.delivery.returnAction===undefined)&&
    usesAllocation===Boolean(mapping.allocation)&&(!usesAllocation||field&&mapping.sourceAudit===true&&
    Object.keys(field).every(k=>k==='beats')&&approvedAgreements.size===2&&
    Object.values(agreements).filter(a=>a.tier==='optimal').length===1&&
    Object.keys(mapping).every(k=>['cells','sha256','scope','field','sourceAudit','allocation','delivery','actions'].includes(k))),
  '/actions','名额处置切片须单独保留两份原协议的来源');
  const siteTrial=mapping.fieldTrial?.operation==='site-return-preview';
  check((!siteOnly||siteTrial)&&(!siteTrial||field&&mapping.sourceAudit===true&&
    (siteOnly?mapping.fieldTrial.settlement===undefined:mapping.scope===undefined&&mapping.fieldTrial.settlement)&&
    Object.keys(field).every(k=>k==='beats')&&approvedAgreements.size===1&&
    Object.keys(mapping).every(k=>['scope','cells','sha256','field','sourceAudit','actions','fieldTrial'].includes(k))),
  '/actions','环境试转须区分技术见证与完整本人送还');
  const pledgeFull=mapping.pledgedReturn!==undefined;
  check((pledgeOnly||pledgeFull)===Boolean(mapping.pledgedProperty)&&(!mapping.pledgedProperty||
    field&&mapping.sourceAudit===true&&Object.keys(field).every(k=>k==='beats')&&approvedAgreements.size===1&&
    Object.keys(mapping).every(k=>['cells','sha256','field','sourceAudit','actions','pledgedProperty',
      pledgeOnly?'scope':'pledgedReturn'].includes(k))),'/actions','原物手续须明确区分技术切片与签单结清');
  const withReview=mapping.witnessProtection?.review!==undefined;
  check((mapping.scope===undefined||materialWitness||noSettlement||deliverySample)&&
    Boolean(mapping.witnessProtection)===(protectionOnly||withReview)&&
    (!withReview||mapping.scope===undefined&&mapping.witnessProtection.review&&materialInputs),
    '/actions','未知局部对照范围或安置映射不符');
  if(mapping.witnessProtection) check(field&&Object.keys(field).every(k=>k==='beats')&&
    Object.keys(mapping).every(k=>['cells','sha256','scope','field','sourceAudit','witnessProtection',
      protectionOnly?'omissions':'materialInputs','actions'].includes(k))&&
    (!protectionOnly||Object.keys(mapping.omissions??{}).length===1)&&approvedAgreements.size===1,
    '/actions','独立取证须绑定原热点及唯一原协议');
  if(materialWitness) check(field&&materialInputs&&!partial&&!mapping.obligation&&
    mapping.omissions&&Object.keys(mapping.omissions).length>0&&
    mapping.actions.every(([verb])=>['read','ask','verify','negotiate','present','raise','offer','return','omit'].includes(verb)),
  '/actions','局部只支持原材料、现场核对及其拒绝分支');
  const actors=field?source.actors??[]:[];
  const actorOrigins=new Map(actors.map(actor=>[actor.id,actor.at]));
  const facts=new Map(source.evidence.map(fact=>[fact.id,fact]));
  const names=new Map(), usedIds=new Map();
  function id(value) {
    if(names.has(value)) return names.get(value);
    const normalized=value.toLowerCase().replace(/[^a-z0-9_-]+/g,'-');
    check(/^[a-z][a-z0-9_-]*$/.test(normalized)&&!usedIds.has(normalized),'/','标识无效或转换冲突 '+value);
    names.set(value,normalized);
    usedIds.set(normalized,value);
    return normalized;
  }
  const targetId=ref=>id(field?.aliases?.[ref]??ref);
  const actionVerbs=new Map(mapping.actions.map(([verb,id])=>[id,verb]));
  const shared=sharedTopicSources(source);
  for(const members of shared.values()) for(const action of members)
    check(field&&['read','ask'].includes(actionVerbs.get(action))&&id(action)===action,
      '/sharedTopicFacts','共享事实须绑定普通调查主题');
  check(actionVerbs.size===mapping.actions.length&&source.actions.length===actionVerbs.size&&
    Object.keys(investigation.investigationBeats).length===(field?.beats??source.actions.length),'/actions','动作或短拍分母与映射不符');
  const departure=planFieldDeparture(source,mapping,{id,targetId,check,actionVerbs});
  const allocation=usesAllocation?compileAllocation(mapping.allocation,{source,actionVerbs,facts,check,delivery:mapping.delivery}):null;
  const sourceActions=new Map();
  const observations=new Map(), questions=new Map(), checks=new Map(), refusals=[], offers=[], readings=new Map();
  const inventory=[];
  const attendance=new Map();
  const topics=[], relocations=[], materialChecks=[];
  const choices={}, scenes=[], receipts={}, endings=[];
  const mappedActions={}, mappedEdges={};
  const witnessOmissions=[];
  let undertaking, relief, transfer, identity, obligation, omitted, passage, passageCooperation, carriedReturn, localPublication;
  const linked=mapping.undertaking?.priorSignature===undefined?null:
    compileLinkedSignatures(mapping.undertaking,{source,actionVerbs,facts,subject,check,id});
  if(linked) undertaking=linked.rule;
  const pledge=mapping.pledgedProperty?compilePledgedProperty(source,mapping.pledgedProperty,
    {actionVerbs,facts,subject,id,check,completion:mapping.pledgedReturn}):null;
  if(pledge) ({undertaking,carriedReturn}=pledge);
  let passageDeparture, passageFieldChecks;
  let localHandoff, localHandoffSource, publicCorrection, publicDisclosure, settlementAction, contractSource;
  let reviewEscort;
  let initialBindingSource;
  const summoningSource=mapping.summoningSource?{checks:[]}:null;
  const statement=mapping.publicDisclosure==='subject-statement';
  const witnessed=mapping.publicDisclosure==='witnessed-statement'?
    compileWitnessedStatement(source,{actionVerbs,facts,subject,id,check}):null;
  if(witnessed) publicDisclosure=witnessed.rule;
  const independentDisclosure=mapping.publicDisclosure==='independent-witness';
  let siteStop, siteStopSource, issuerResult;
  for(const [index,action] of source.actions.entries()) {
    const sourceId=action.id, verb=actionVerbs.get(sourceId);
    const publishesStatement=(statement||witnessed)&&verb==='publishDisclosure';
    const path='/actions/'+index;
    const {target,at,grant,requires=[],negotiation,identify,afterIdentity,label,detail}=action;
    const local=targetId(target);
    const validCost=['dispatch','takeover'].includes(verb)?Number.isSafeInteger(action.cost)&&action.cost>0:
      action.cost===(verb==='return'?0:1);
    // omit is a partial source pointer, never a runtime verb or an event.
    const witnessOmit=verb==='omit'&&(materialWitness||protectionOnly)&&Object.hasOwn(mapping.omissions,sourceId);
    const partialOmit=verb==='omit'&&field&&mapping.obligation&&partial?.action===sourceId;
    const reason=witnessOmit?mapping.omissions[sourceId]:partialOmit?partial.reason:undefined;
    check((Object.hasOwn(eventFor,verb)||typeof reason==='string'&&reason.trim())&&
      !sourceActions.has(sourceId)&&validCost&&action.entry==='hotspot'&&
      source.hotspots[at].some(p=>p.id===target&&p.actions.includes(sourceId))&&
      Array.isArray(requires)&&requires.every(fact=>facts.has(fact))&&(!grant||facts.has(grant)),path,'动作、现场、时数或材料不符');
    const common=['id','at','target','cost','entry','label','detail','publicHints'];
    const fields={talk:['category','grant'],observe:['category','grant'],sign:['category','requires','grant'],
      signSubject:['category','requires','grant','afterIdentity'],
      protectWitness:['category','grant'],
      allocate:['category','requires','grant'],
      redeemPledge:['category','grant','requires'],restoreProperty:['category','grant','requires','afterIdentity'],
      runTrial:['category','requires','grant','afterIdentity'],recoverTrial:['category','requires','grant','afterIdentity'],
      ...Object.fromEntries(siteVerbs.map(verb=>[verb,['category','requires','grant']])),
      ...protectedFields,
      destroyReviewRecord:['category','requires','grant','afterIdentity'],
      giveTestimony:['category','requires','grant','afterIdentity'],
      testContinuity:['category','grant','requires'],isolateFunction:['category','grant','requires'],
      verifyContinuity:['category','grant','requires'],
      witnessCustody:['category','grant','requires'],sealCustody:['category','grant','requires'],
      shareCustody:['category','grant','requires'],
      raise:['category','requires','afterIdentity','grant'],verify:['identify'],negotiate:['afterIdentity','negotiation','category'],
      offer:['afterIdentity','negotiation','category','requires'],return:['afterIdentity','negotiation'],
      dispatch:['category','requires','grant'],takeover:['category','requires','grant'],
      reviewRecords:['category','requires','grant'],
      testScenario:['category','requires','grant'],
      holdIssuer:['category','requires','grant'],
      check:['category','requires','grant'],present:['category','requires','grant','afterIdentity'],transfer:['category','requires','grant'],
      read:['category','grant','requires','afterIdentity'],ask:['category','grant','requires','afterIdentity'],
      relocate:['category','requires','grant','actorMoves'],releaseObligation:['category','requires','grant','afterIdentity'],
      settleObligation:['category','requires','grant','afterIdentity'],
      issueCredential:['category','requires','grant'],
      beginPassage:['category','requires','grant','afterIdentity'],preventAtSite:['category','grant'],
      clearPassage:['category','requires','grant','afterIdentity'],divertPassage:['category','requires','grant'],
      readyCollaborator:['category','requires','grant'],completeHandoff:['category','requires','grant','afterIdentity'],
      authorizeCarry:['category','requires','grant','afterIdentity'],
      haltPublication:['category','requires','grant'],resolvePublicationConflict:['category','requires','grant','afterIdentity'],
      reconcilePublicRecord:['category','requires','grant'],publishPublicCorrection:['category','requires','grant'],
      ...Object.fromEntries([...disclosureOperations.keys()].map(verb=>[verb,
        ['category','requires','grant',...(verb==='followPublicDisclosure'?['afterIdentity']:[])]])),
      ...Object.fromEntries([...sourceOperations.keys()].map(verb=>[verb,['category','requires','grant']])),
      use:['category','grant','requires','type','instanceId'],
      omit:['category','requires','grant']};
    const withConditions=field&&(siteVerbs.includes(verb)||verb==='sign'&&(pledge||departure?.sign===sourceId)||sourceOperations.has(verb)||disclosureOperations.has(verb)||
      ['allocate','read','ask','relocate','raise','offer','verify','present','releaseObligation','settleObligation',
      'beginPassage','clearPassage','divertPassage','readyCollaborator','completeHandoff','preventAtSite',
      'protectWitness','redeemPledge','restoreProperty','holdIssuer','issueCredential','runTrial','recoverTrial','destroyReviewRecord','giveTestimony',
      'testContinuity','isolateFunction','verifyContinuity',
      'witnessCustody','sealCustody','shareCustody',
      'authorizeCarry','haltPublication','resolvePublicationConflict','signSubject','use','omit',
      'reconcilePublicRecord','publishPublicCorrection'].includes(verb));
    for(const name of Object.keys(action)) check(common.includes(name)||fields[verb].includes(name)||
      withConditions&&(name==='visibleWhen'||name==='visibleIf'&&['verify','read','ask','offer'].includes(verb))||
      (witnessOmit||publishesStatement)&&name==='afterIdentity',
    path+'/'+name,'动作含未映射字段');
    const {visibleIf=[],visibleWhen={}}=action;
    check(!withConditions||visibleWhen&&typeof visibleWhen==='object'&&!Array.isArray(visibleWhen),
      path+'/visibleWhen','在场与排除条件须为对象');
    const {excludes=[],actorPresent,completedAction}=visibleWhen;
    if(withConditions) {
      for(const name of Object.keys(visibleWhen)) check(name==='excludes'&&verb!=='verify'||
        name==='requires'&&usesAllocation&&verb==='offer'||
        name==='actorPresent'&&['read','ask','verify','offer'].includes(verb)||
        name==='completedAction'&&(['raise','present','ask','releaseObligation','settleObligation','beginPassage','clearPassage','completeHandoff','authorizeCarry',
          'resolvePublicationConflict','restoreProperty','signSubject','followPublicDisclosure','runTrial','recoverTrial','destroyReviewRecord','giveTestimony'].includes(verb)||publishesStatement||witnessOmit),
      path+'/visibleWhen/'+name,'未映射条件');
      check(Array.isArray(visibleIf)&&visibleIf.every(fact=>facts.has(fact)),path+'/visibleIf','未知前置事实');
      check(Array.isArray(excludes)&&excludes.every(fact=>facts.has(fact)),path+'/visibleWhen/excludes','未知排除事实');
      check(actorPresent===undefined||actorOrigins.has(actorPresent),path+'/visibleWhen/actorPresent','未知在场人物');
    }
    const scenePassage=verb==='clearPassage'&&mapping.passage?.completionTarget!==undefined;
    const onsiteHandoff=verb==='completeHandoff'&&mapping.localHandoff?.kind==='hotspot';
    if(completedAction!==undefined||publishesStatement||(verb==='clearPassage'&&!scenePassage)||(verb==='completeHandoff'&&!onsiteHandoff)||
      ['present','beginPassage','authorizeCarry','runTrial','recoverTrial','destroyReviewRecord','giveTestimony',
      'resolvePublicationConflict','signSubject','settleObligation'].includes(verb)) {
      check(completedAction===opening.id&&
      target===subject&&at===returnRule.position&&afterIdentity===true,path+'/visibleWhen/completedAction','须完成原本人开谈');
    }
    if(verb==='read'&&afterIdentity!==undefined) check(typeof afterIdentity==='boolean',
      path+'/afterIdentity','调查身份条件须为布尔值');
    if(afterIdentity!==undefined&&['ask','releaseObligation'].includes(verb)) {
      check(afterIdentity===false||afterIdentity===true&&target===subject&&at===returnRule.position,
        path+'/afterIdentity','身份条件须绑定现场本人');
    }
    const handler=handlers[sourceId];
    if(handler) {
      const hotspot=source.hotspots[at].find(point=>point.id===target);
      check(field&&['read','ask'].includes(verb)&&handler.at===at&&handler.target===target&&actorPresent===undefined&&
        facts.get(grant)?.source===hotspot.id,path,'办理人须随原现场材料绑定');
      const participant={id:id(handler.id),at:id(at),label:hotspot.label,u:hotspot.u,v:hotspot.v,kind:'person'};
      const prior=attendance.get(participant.id);
      check(!prior||prior.at===participant.at&&prior.label===participant.label,path,'办理人的现场来源不一致');
      attendance.set(participant.id,participant);
    }
    const participant=actorPresent??handler?.id;
    const presence=participant===undefined?{}:{present:[id(participant)]};
    const identityMaterials=mapping.identityMaterials?.[sourceId]??[];
    const openingPointer=completedAction?path+'/visibleWhen/completedAction':null;
    if(['verify','negotiate','offer','return'].includes(verb)) check(target===subject&&at===returnRule.position&&
      (verb==='verify'?identify===true:afterIdentity===true),path,'现场本人身份或条件不符');
    const when={event:eventFor[verb],target:local};
    let passageCheckPointers;
    let correctionSource;
    switch(verb) {
      case 'allocate': {
        const stage=allocationStages.find(({name})=>allocation?.rule[name].sourceAction===sourceId);
        check(stage,path,'缺原名额处置来源');
        when.event=stage.type;
        when.acquired=id(grant);
        when.variant=id(grant);
        break;
      }
      case 'redeemPledge':
      case 'restoreProperty':
        check(pledge&&pledge.pointers[sourceId],path,'缺原物办理来源');
        when.acquired=id(grant);
        break;
      case 'protectWitness':
        check(mapping.witnessProtection?.protection===sourceId,path,'缺安置原节点');
        when.acquired=id(grant);
        break;
      case 'liftDetention':
      case 'confirmEvacuation':
      case 'confrontOrder':
        check(field&&mapping.protectedReview&&grant,path,'缺现场办理声明或原结果');
        break;
      case 'talk':
      case 'observe': {
        check(grant&&action.category===(verb==='talk'?'talk':'inspect'),path,'普通动作类型不符');
        const table=verb==='talk'?questions:observations;
        check(!table.has(target),path,'同一热点有未区分的普通回应');
        table.set(target,[id(grant)]);
        break;
      }
      case 'read':
      case 'ask':
        check(field&&grant&&action.category===(verb==='ask'?'talk':'inspect'),path,'调查主题类型不符');
        if(fieldClaims.includes(sourceId)) check(verb==='ask'&&completedAction&&facts.get(grant).kind==='claim'&&
          facts.get(grant).source===target&&!identityRule.proof.includes(grant),path+'/grant','未核实的现场说法须保留为陈述');
        when.variant=shared.has(grant)?id(sourceId):id(grant);
        topics.push({id:when.variant,target:local,at:id(at),kind:verb,records:[id(grant)],requires:requires.map(id),
          ...(shared.has(grant)?{independent:true}:{}),
          ...(visibleIf.length?{visibleWith:visibleIf.map(id)}:{}),...(excludes.length?{hideWith:excludes.map(id)}:{}),...presence,
          ...(completedAction?{requiresOpened:true}:{}),...(afterIdentity?{requiresIdentity:true}:{})});
        break;
      case 'relocate': {
        if(departure?.action===sourceId) {
          when.variant=departure.relocation.id;
          relocations.push(departure.relocation);
          break;
        }
        const moves=action.actorMoves;
        check(field&&action.category==='inspect'&&Array.isArray(moves)&&moves.length>0,path+'/actorMoves','缺现场人员迁移');
        const to=moves[0].to;
        const people=new Set();
        for(const [i,move] of moves.entries()) {
          const pointer=path+'/actorMoves/'+i;
          for(const name of Object.keys(move)) check(['actorId','to'].includes(name),pointer+'/'+name,'未映射人员迁移条件');
          check(actorOrigins.get(move.actorId)===at&&!people.has(move.actorId),pointer+'/actorId','人物须唯一且在原场');
          check(move.to===to&&move.to!==at&&source.nodes.some(n=>n.id===to&&!n.terminal),pointer+'/to','迁移须抵达同一有效地点');
          people.add(move.actorId);
        }
        check(facts.get(grant)?.kind==='fact'&&facts.get(grant).source===target,path+'/grant','迁移事实须来自当前原热点');
        when.variant=id(sourceId);
        relocations.push({id:when.variant,at:id(at),target:local,actors:[...people].map(id),to:id(to),
          requires:requires.map(id),excludes:excludes.map(id),resultFact:id(grant),cost:action.cost});
        break;
      }
      case 'use': {
        const kit=source.inventory;
        const [item]=kit?.items??[], [tool]=kit?.tools??[], [endpoint]=kit?.targets??[];
        check(field&&itemUse?.action===sourceId&&itemUse.instanceId===action.instanceId&&action.type==='use'&&
          action.category==='item'&&facts.get(grant)?.kind==='fact'&&facts.get(grant).source===target&&
          source.actions.filter(other=>other.grant===grant).length===1&&!readings.has(local),
        path+'/instanceId','使用须绑定原发放实例及唯一现场结果');
        check(requires.join()===itemUse.requires.join(),path+'/requires','指定实例检验缺原材料前置');
        check(excludes.join()===itemUse.excludes.join(),path+'/visibleWhen/excludes','指定实例检验缺原拒绝排除');
        check(kit?.items?.length===1&&item?.instanceId===action.instanceId&&item.origin==='bureau'&&
          item.width===1&&item.height===1&&item.rotatable===false&&item.maxUses===null,
        '/inventory/items/0','初始物品须是原局方无限次实例');
        check(kit.initial?.length===1&&kit.initial[0]===item.instanceId&&kit.discardable?.length===0,
          '/inventory/initial/0','实例须初始在箱且不可丢弃');
        check(kit.tools?.length===1&&tool?.instanceId===item.instanceId&&tool.removeWhenEmpty===false&&
          typeof tool.protocol==='string','/inventory/tools/0','检验协议须绑定同一实例');
        check(kit.targets?.length===1&&endpoint?.id===target&&endpoint.at===at&&endpoint.protocol===tool.protocol&&
          kit.endpoints?.length===0,'/inventory/targets/0','目标、地点或协议与原使用动作不符');
        when.acquired=id(grant);
        const instanceId=id(item.instanceId), medium=id(tool.protocol);
        readings.set(local,{instanceId,medium,records:[id(grant)],requires:requires.map(id),
          excludes:excludes.map(id),cost:action.cost,once:true});
        inventory.push({id:instanceId,visual:item.itemId,label:item.label,origin:item.origin,medium,x:0,y:0,uses:item.maxUses});
        break;
      }
      case 'sign':
        if(pledge) break;
        if(linked) {
          check(field&&linked.pointers['sign:'+local],path,'缺关联签认原主体');
          break;
        }
        check(!undertaking&&requires.length===2&&facts.get(grant)?.kind==='fact',path,'缺签收材料或签收凭据');
        check(mapping.undertaking?.excludes===undefined,path+'/visibleWhen','签认排除条件只能取自原行动');
        undertaking={...mapping.undertaking,signer:id(target),at:id(at),requires:requires.map(id),
          receiptFact:id(grant),cost:action.cost,...(excludes.length?{excludes:excludes.map(id)}:{})};
        break;
      case 'signSubject': {
        check(field&&subjectAgreement&&!undertaking&&action.category==='talk'&&facts.get(grant)?.kind==='fact'&&
          facts.get(grant).source===target&&requires.length>0,path,'本人约定须由现场本人按原依据签实');
        const sources=requires.map((fact,i)=>{
          const producers=source.actions.map((other,j)=>other.grant===fact?j:-1).filter(j=>j>=0);
          const [j]=producers, pointer=path+'/requires/'+i;
          const origin=source.actions[j]?.id, custody=mapping.witnessedCustody;
          const sealed=custody?.mode==='subject-agreement'&&custody.completion===sourceId&&
            custody.seal===origin&&actionVerbs.get(origin)==='sealCustody'&&i===0;
          check(producers.length===1&&j<index&&(sealed||['present','ask','read'].includes(actionVerbs.get(origin)))&&
            facts.get(fact).kind==='fact'&&facts.get(fact).source===source.actions[j].target,
          pointer,'签约依据须回指唯一的原核对、说明、勘验或封存动作');
          const [actionId]=Object.entries(mappedActions).find(([,record])=>record.path==='/actions/'+j);
          return {fact:id(fact),actionId};
        });
        undertaking={kind:'subject-agreement',id:id(subjectAgreement.id),signer:local,at:id(at),requires:requires.map(id),
          excludes:excludes.map(id),receiptFact:id(grant),cost:action.cost,sources};
        break;
      }
      case 'witnessCustody':
      case 'sealCustody':
      case 'shareCustody': {
        const slot={witnessCustody:'witness',sealCustody:'seal',shareCustody:'completion'}[verb];
        check(field&&mapping.witnessedCustody?.[slot]===sourceId&&grant,path,'缺对应见证保管步骤或原结果');
        when.variant=id(grant);
        break;
      }
      case 'testContinuity':
      case 'isolateFunction':
      case 'verifyContinuity': {
        const stage={testContinuity:'trial',isolateFunction:'isolation',verifyContinuity:'verification'}[verb];
        check(field&&mapping.continuityCheck?.[stage]===sourceId&&grant,path,'缺对应现场复验步骤或原结果');
        when.variant=id(grant);
        break;
      }
      case 'confirmSourceProtection':
      case 'cutSummoningSource':
      case 'verifySummoningSource': {
        const slot=sourceOperations.get(verb), result=facts.get(grant);
        check(field&&summoningSource&&action.category==='inspect'&&target!==subject&&result?.kind==='fact'&&
          result.source===target&&requires.length>0&&
          (slot==='checks'?summoningSource.cut:!summoningSource[slot]),path,'召唤源操作缺原场、产出或必要记录');
        const inputPointers=[];
        const inputs=requires.map((fact,i)=>{
          const matches=Object.entries(mappedActions).filter(([,entry])=>sourceActions.get(entry.id).grant===fact);
          const [[actionId,origin]=[]]=matches;
          const evidence=facts.get(fact);
          const [kind]=actionId?.split(':')??[];
          check(matches.length===1&&source.actions.filter(action=>action.grant===fact).length===1&&
            evidence.kind==='fact'&&typeof evidence.source==='string'&&!evidence.derivedFrom&&
            (slot==='checks'?kind==='cutSummoningSource':kind==='read'||slot==='cut'&&kind==='confirmSourceProtection'),
          path+'/requires/'+i,'召唤源操作缺匹配的来源动作');
          inputPointers.push({actionId,requires:path+'/requires/'+i,grant:origin.path+'/grant',
            source:'/evidence/'+source.evidence.indexOf(evidence)+'/source'});
          return {fact:id(fact),source:evidence.source,actionId};
        });
        const data={sourceAction:id(sourceId),at:id(at),target:local,cost:action.cost,excludes:excludes.map(id),
          inputs,resultFact:id(grant)};
        const suffix=slot==='checks'?'/'+summoningSource.checks.length:'';
        if(slot==='checks') summoningSource.checks.push(data);
        else summoningSource[slot]=data;
        when.variant=data.resultFact;
        correctionSource={sourceAction:path+'/id',at:path+'/at',target:path+'/target',cost:path+'/cost',
          result:path+'/grant',resultSource:'/evidence/'+source.evidence.indexOf(result)+'/source',
          ...(action.visibleWhen?.excludes?{excludes:path+'/visibleWhen/excludes'}:{}),
          inputs:inputPointers,worldRule:'/world/summoningSource/'+slot+suffix};
        break;
      }
      case 'preventAtSite': {
        const result=facts.get(grant), hotspot=source.hotspots[at].findIndex(p=>p.id===target);
        check(field&&independentDisclosure&&!siteStop&&target!==subject&&action.category==='inspect'&&
          source.hotspots[at][hotspot]?.kind==='ledger'&&excludes.length===1&&
          result?.kind==='fact'&&!result.derivedFrom&&result.source===target&&
          source.actions.filter(a=>a.grant===grant).length===1&&
          investigation.investigationBeats[sourceId]?.some(([,text])=>text===result.text),
        path,'现场叫停须绑定原独立热点、排除条件及唯一结果短拍');
        when.variant=id(grant);
        siteStop={sourceAction:id(sourceId),at:id(at),target:local,cost:action.cost,excludes:excludes.map(id),resultFact:id(grant)};
        siteStopSource={action:path+'/id',at:path+'/at',target:path+'/target',hotspot:'/hotspots/'+at+'/'+hotspot,
          cost:path+'/cost',excludes:path+'/visibleWhen/excludes',result:'/evidence/'+source.evidence.indexOf(result),
          beats:'/investigation/investigationBeats/'+sourceId,worldRule:'/world/publicDisclosure/prevention'};
        correctionSource={prevention:siteStopSource};
        break;
      }
      case 'issueDisclosurePermit':
      case 'signWitnessContract':
      case 'preparePublicDisclosure':
      case 'publishDisclosure':
      case 'followPublicDisclosure':
      case 'fileDisclosureDossier':
      case 'publishDossier':
      case 'verifyDossierHearing': {
        if(witnessed) {
          const step=witnessed.steps.get(sourceId);
          check(field&&step&&step.actionId===[verb,local,publicDisclosure.recordId].join(':'),path,'见证发表动作与原办理点不符');
          when.variant=publicDisclosure.recordId;
          when.event=step.event;
          break;
        }
        check(!['issueDisclosurePermit','signWitnessContract'].includes(verb),path,'仅见证发表可使用独立准许和见证契');
        const stage=disclosureOperations.get(verb), result=facts.get(grant);
        const recordId=fieldNegotiation.dispute?.id;
        const method=mapping.publicDisclosure;
        const resolution=stage==='public'||stage==='hearing';
        const priorStep=resolution?publicDisclosure?.resolutions?.[stage]:publicDisclosure?.[stage];
        const stageAllowed=stage==='file'?method==='filed'&&!publicDisclosure:
          resolution?method==='filed'&&publicDisclosure?.file:
          stage==='prepare'?(method==='hearing'||statement)&&!publicDisclosure:
          stage==='publish'?(method==='hearing'||statement?publicDisclosure?.prepare:
            (method==='materials'||independentDisclosure)&&!publicDisclosure):
          method==='materials'&&publicDisclosure?.publish;
        check(field&&typeof recordId==='string'&&!priorStep&&stageAllowed&&
          ['talk','inspect'].includes(action.category)&&result?.kind==='fact'&&result.source===target&&
          (afterIdentity===undefined||publishesStatement||stage==='followup'&&afterIdentity===true&&completedAction===opening.id)&&
          requires.length>0,path,'公开材料缺少原办理动作、地点或前置材料');
        const earlier=resolution?publicDisclosure.file:stage==='followup'?publicDisclosure.publish:
          stage==='publish'?publicDisclosure?.prepare:null;
        if(earlier) check(requires.includes(earlier.resultFact)&&(!resolution||requires.length===1),
          path+'/requires','须引用本次入卷、公开或核定结果');
        if(independentDisclosure) {
          check(siteStop&&requires.length===3&&requires[2]===siteStop.resultFact&&
            facts.get(requires[1]).source===target&&target!==subject&&action.category==='inspect'&&
            source.hotspots[at].find(p=>p.id===target)?.kind==='ledger'&&
            excludes.length===1&&excludes[0]===siteStop.excludes[0]&&
            source.actions.filter(a=>a.grant===grant).length===1&&
            investigation.investigationBeats[sourceId]?.some(([,text])=>text===result.text),
          path,'独立公开须凭原档、同一见证热点的保护凭证和现场叫停记录办理');
          siteStopSource.completion=path;
        } else if(statement) {
          check(stage==='prepare'?target!==subject&&action.category==='inspect'&&requires.length===1:
            earlier.at===id(at)&&target===subject&&action.category==='talk'&&requires.length===2,
          path,'本人声明须先在同地独立热点准备，再由已开谈的本人发表');
          check(investigation.investigationBeats[sourceId]?.some(([,text])=>text===result.text),
            path+'/grant','准备与发表须各自回指原结果短拍');
        } else if(stage==='hearing'||stage==='publish'&&earlier)
          check(earlier.at===id(at)&&earlier.target===local,path,'听证须在核定卷宗的受理点提交');
        const inputPointers=[], inputSources=new Set(), originalStatements=[];
        const inputs=requires.map((fact,i)=>{
          const matches=Object.entries(mappedActions).filter(([,entry])=>sourceActions.get(entry.id).grant===fact);
          const [[actionId,origin]=[]]=matches;
          const evidence=facts.get(fact);
          const [kind]=actionId?.split(':')??[];
          check(matches.length===1&&source.actions.filter(action=>action.grant===fact).length===1&&
            evidence.kind==='fact'&&typeof evidence.source==='string'&&!evidence.derivedFrom&&!inputSources.has(evidence.source)&&
            (independentDisclosure?kind===(i===2?'preventAtSite':'read')&&sourceActions.get(origin.id).target===evidence.source&&
              !identityRule.proof.includes(fact)&&origin.beats:
            fact===earlier?.resultFact?kind===(resolution?'fileDisclosureDossier':
              stage==='publish'?'preparePublicDisclosure':'publishDisclosure'):
              ['read','ask'].includes(kind)&&sourceActions.get(origin.id).target===evidence.source),
          path+'/requires/'+i,'所用材料须回指唯一原动作和独立的来源，或本次办理记录');
          inputSources.add(evidence.source);
          const original=sourceActions.get(origin.id);
          if(statement&&fact!==earlier?.resultFact) {
            check(kind==='read'&&(stage==='prepare'?original.at===at&&original.target===target:
              original.target!==subject&&original.target!==earlier.target),
            path+'/requires/'+i,'准备须核实原渠道，发表须另有独立实查依据');
          }
          if(stage==='file'&&kind==='ask') {
            check(original.target===subject&&original.at===at&&original.afterIdentity===true&&
              original.visibleWhen?.completedAction===opening.id,origin.path,'入卷的原陈述须由已认人开谈后的现场本人提供');
            originalStatements.push(fact);
          }
          inputPointers.push({actionId,requires:path+'/requires/'+i,grant:origin.path+'/grant',
            source:'/evidence/'+source.evidence.indexOf(evidence)+'/source',
            ...(stage==='file'&&kind==='ask'?{identity:origin.path+'/afterIdentity',
              opening:origin.path+'/visibleWhen/completedAction'}:{})});
          return {fact:id(fact),source:evidence.source,actionId};
        });
        if(stage==='file') check(inputs.length===2&&originalStatements.length===1&&
          inputs.some(input=>input.source!==subject),path+'/requires','入卷须有现场本人原陈述与独立证物');
        publicDisclosure??={recordId:id(recordId),method,...(stage==='file'?{resolutions:{}}:{}),
          ...(independentDisclosure?{prevention:siteStop}:{})};
        when.variant=publicDisclosure.recordId;
        if(verb==='publishDisclosure'&&method==='hearing') when.event='hearing-dossier-submitted';
        const stages=resolution?publicDisclosure.resolutions:publicDisclosure;
        stages[stage]={sourceAction:id(sourceId),at:id(at),target:local,category:action.category,cost:action.cost,
          excludes:excludes.map(id),resultFact:id(grant),resultSource:result.source,inputs,
          ...(afterIdentity?{requiresIdentity:true,requiresOpened:true}:{})};
        correctionSource={recordId:'/fieldNegotiation/dispute/id',sourceAction:path+'/id',at:path+'/at',target:path+'/target',
          cost:path+'/cost',category:path+'/category',result:path+'/grant',resultSource:'/evidence/'+source.evidence.indexOf(result)+'/source',
          ...(action.visibleWhen?.excludes?{excludes:path+'/visibleWhen/excludes'}:{}),
          ...(openingPointer?{opening:openingPointer,identity:path+'/afterIdentity'}:{}),
          inputs:inputPointers,worldRule:'/world/publicDisclosure/'+(resolution?'resolutions/':'')+stage};
        break;
      }
      case 'reconcilePublicRecord':
      case 'publishPublicCorrection': {
        const step=verb==='reconcilePublicRecord'?'reconcile':'publish';
        const result=facts.get(grant), recordId=fieldNegotiation.dispute?.id;
        check(field&&mapping.publicCorrection===true&&typeof recordId==='string'&&
          (step==='reconcile'?!publicCorrection:publicCorrection?.reconcile&&!publicCorrection.publish)&&
          ['talk','inspect'].includes(action.category)&&result?.kind==='fact'&&typeof result.source==='string'&&
          requires.length>0,path,'公开更正缺固定记录、原经办动作或前置材料');
        if(step==='publish') check(requires.includes(publicCorrection.reconcile.resultFact),path+'/requires','公开更正须引用本次核定');
        const inputPointers=[];
        const inputs=requires.map((fact,i)=>{
          const sourceIndex=source.evidence.findIndex(item=>item.id===fact);
          const matches=Object.entries(mappedActions).filter(([,entry])=>sourceActions.get(entry.id).grant===fact);
          const [[actionId,origin]=[]]=matches;
          const original=facts.get(fact);
          const special=step==='publish'&&fact===publicCorrection.reconcile.resultFact;
          check(matches.length===1&&source.actions.filter(action=>action.grant===fact).length===1&&
            (special?actionId.startsWith('reconcilePublicRecord:'):['read','ask'].includes(actionId?.split(':')[0]))&&
            original.kind==='fact'&&typeof original.source==='string'&&!original.derivedFrom,
          path+'/requires/'+i,'缺原始材料来源动作或本次核定');
          inputPointers.push({actionId,requires:path+'/requires/'+i,grant:origin.path+'/grant',source:'/evidence/'+sourceIndex+'/source'});
          return {fact:id(fact),source:original.source,actionId};
        });
        publicCorrection??={recordId:id(recordId)};
        when.variant=publicCorrection.recordId;
        publicCorrection[step]={at:id(at),target:local,category:action.category,cost:action.cost,excludes:excludes.map(id),
          resultFact:id(grant),resultSource:result.source,inputs};
        correctionSource={recordId:'/fieldNegotiation/dispute/id',at:path+'/at',target:path+'/target',cost:path+'/cost',
          category:path+'/category',result:path+'/grant',resultSource:'/evidence/'+source.evidence.indexOf(result)+'/source',
          ...(action.visibleWhen?.excludes?{excludes:path+'/visibleWhen/excludes'}:{}),inputs:inputPointers,
          worldRule:'/world/publicCorrection/'+step};
        break;
      }
      case 'reviewRecords':
      case 'testScenario':
        check(field&&mapping.relief?.verification?.checks.includes(sourceId)&&grant&&action.category==='inspect',
          path,'核验须绑定原现场动作');
        when.variant=id(grant);
        break;
      case 'dispatch':
        check(mapping.relief&&!relief&&action.category==='talk'&&facts.get(grant)?.kind==='fact',
          path,'缺独立调派来源');
        relief={unit:mapping.relief.unit,dispatchAt:id(at),dispatcher:id(target),dispatchRequires:requires.map(id),
          dispatchFact:id(grant),dispatchCost:action.cost};
        break;
      case 'takeover':
        check(relief&&!relief.postAt&&action.category==='talk'&&facts.get(grant)?.kind==='fact'&&
          requires.map(id).includes(relief.dispatchFact),path,'岗位核验须绑定原调派');
        Object.assign(relief,{postAt:id(at),postTarget:id(target),takeoverRequires:requires.map(id),onPostFact:id(grant),
          takeoverCost:action.cost});
        break;
      case 'check':
        check(!checks.has(target)&&action.category==='inspect'&&requires.length===1&&facts.get(grant)?.kind==='fact',
          path,'缺现场比对材料或结果');
        checks.set(target,[{material:id(requires[0]),result:id(grant),showMissing:true}]);
        when.acquired=id(grant);
        break;
      case 'giveTestimony':
        check(field&&mapping.subjectTestimony?.action===sourceId&&grant,path,'缺本人出庭声明或原结果');
        when.variant=id(grant);
        break;
      case 'destroyReviewRecord':
        check(field&&mapping.privateReview?.disposal===sourceId&&grant,path,'缺私验手续或原结果');
        when.variant=id(grant);
        break;
      case 'releaseTracking':
      case 'checkContractRange':
      case 'checkReturnSite':
        check(siteTrial&&grant,path,'缺环境试转声明或原结果');
        when.variant=id(grant);
        break;
      case 'runTrial':
      case 'recoverTrial':
        check(field&&mapping.fieldTrial&&grant,path,'缺对应试验或原结果');
        when.variant=id(grant);
        break;
      case 'present': {
        const materials=materialInputs?.[sourceId];
        check(action.category==='talk'&&Array.isArray(materials)&&materials.length>0&&
          identityMaterials.every(id=>identityRule.proof.includes(id)&&materials.includes(id)&&!requires.includes(id))&&
          materials.every(id=>(requires.includes(id)||identityMaterials.includes(id))&&facts.get(id)?.kind==='fact'&&!facts.get(id).derivedFrom)&&
          new Set(materials.map(id=>facts.get(id).source)).size===materials.length,
        path+'/requires','出示材料须有独立的原来源与前置绑定');
        check(facts.get(grant)?.kind==='fact'&&facts.get(grant).source===target,path+'/grant','核对结论须来自现场本人');
        if(obligation?.initialBinding&&mapping.obligation.verifiedBy===sourceId) {
          const [released,independent]=materials;
          const origins=source.actions.filter(entry=>entry.grant===independent);
          check(materials.length===2&&released===obligation.resultFact&&requires.length===2&&
            materials.every((fact,i)=>requires[i]===fact)&&origins.length===1&&actionVerbs.get(origins[0].id)==='read'&&
            origins[0].target!==subject&&origins[0].target===facts.get(independent).source&&
            source.actions.filter(entry=>entry.grant===grant).length===1,
          path+'/requires','须由本人按原顺序核对解除结果及另一来源的独立实查凭证');
          obligation.verifiedBy=id(grant);
          Object.assign(initialBindingSource,{verification:path,independent:'/actions/'+source.actions.indexOf(origins[0]),
            materialSources:materials.map(fact=>'/evidence/'+source.evidence.indexOf(facts.get(fact))+'/source')});
        }
        when.variant=id(grant);
        materialChecks.push({at:id(at),target:local,materials:materials.map(id),requires:requires.filter(id=>!materials.includes(id)).map(id),
          excludes:excludes.map(id),requiresOpened:true,resultFact:when.variant,cost:action.cost});
        break;
      }
      case 'divertPassage': {
        const spec=mapping.passage;
        check(field&&spec?.interference&&!passageCooperation&&action.category==='inspect'&&at===returnRule.position&&
          requires.length===1&&requires[0]===spec.compared&&facts.get(grant)?.kind==='fact'&&facts.get(grant).source===target,
        path,'现场协作须绑定原参照热点与本人核对');
        when.variant=id(spec.id);
        passageCooperation={target:local,actor:id(subject),participant:id(spec.interference),excludes:excludes.map(id),
          resultFact:id(grant),cost:action.cost};
        break;
      }
      case 'beginPassage':
      case 'clearPassage': {
        const spec=mapping.passage;
        const begin=verb==='beginPassage';
        check(field&&spec&&!passage&&at===returnRule.position&&Boolean(spec.interference)===Boolean(passageCooperation)&&
          (scenePassage?action.category==='inspect'&&target===spec.completionTarget&&target!==subject&&
            afterIdentity===undefined&&!completedAction&&!passageCooperation:action.category==='talk')&&
          facts.get(grant)?.kind==='fact'&&facts.get(grant).source===target,
        path,'现场通行须绑定原本人或指定勘验热点及其结果来源');
        when.variant=id(spec.id);
        if(begin) check(!passageDeparture&&spec.completionTarget&&spec.fieldChecks&&
          spec.departure?.action===sourceId&&spec.departure.resultFact===grant,path,'带离须回指本人的原行动与结果');
        else check(Boolean(spec.departure)===Boolean(passageDeparture)&&
          (!scenePassage||Boolean(spec.fieldChecks)===Boolean(passageDeparture)),path,'缺本次现场通行的带离步骤');
        if(passageDeparture) {
          check(requires.length===1&&id(requires[0])===passageDeparture.resultFact,
            path+'/requires','须回指本次实际带离');
        } else if(spec.fieldChecks!==undefined) {
          check(spec.compared===undefined&&!passageCooperation&&Array.isArray(spec.fieldChecks)&&
            requires.length>0&&spec.fieldChecks.length===requires.length&&new Set(spec.fieldChecks).size===requires.length&&
            new Set(requires).size===requires.length,path+'/requires','现场勘验须逐项对应原前置，不与本人核对混用');
          passageCheckPointers=[];
          passageFieldChecks=spec.fieldChecks.map((sourceId,i)=>{
            const fact=requires[i];
            const sourceIndex=source.actions.findIndex(action=>action.id===sourceId);
            const origin=source.actions[sourceIndex], originalFact=facts.get(fact);
            const pointer=path+'/requires/'+i;
            check(origin&&actionVerbs.get(origin.id)==='read'&&origin.grant===fact&&
              source.actions.filter(action=>action.grant===fact).length===1,pointer,'须回指唯一取得该事实的原勘验动作');
            const actionPath='/actions/'+sourceIndex;
            const evidencePath='/evidence/'+source.evidence.indexOf(originalFact);
            check(originalFact.kind==='fact'&&originalFact.source===origin.target&&!originalFact.derivedFrom,
              evidencePath,'通行依据须为原勘验热点直接取得的事实');
            const target=targetId(origin.target), actionId=['read',target,id(fact)].join(':');
            passageCheckPointers.push({actionId,action:actionPath,evidence:evidencePath,requires:pointer});
            return {actionId,at:id(origin.at),target,fact:id(fact)};
          });
        } else check(requires.length===1&&requires[0]===(passageCooperation?.resultFact??spec.compared),
          path,'缺须由本人核对支持的现场通行裁决');
        const stage={excludes:excludes.map(id),resultFact:id(grant),cost:action.cost};
        if(begin) {
          passageDeparture=stage;
          break;
        }
        passage={id:when.variant,at:id(at),party:['investigator',id(subject)],blockers:spec.blockers,
          ...(passageFieldChecks?{fieldChecks:passageFieldChecks}:{compared:id(spec.compared)}),...stage,
          ...(scenePassage?{completionTarget:local}:{}),...(passageDeparture?{departure:passageDeparture}:{}),
          ...(passageCooperation?{cooperation:passageCooperation}:{})};
        break;
      }
      case 'readyCollaborator': {
        const spec=mapping.localHandoff;
        const dispatch=spec?.dispatch;
        const hotspotIndex=source.hotspots[at].findIndex(point=>point.id===target);
        const hotspot=source.hotspots[at][hotspotIndex], evidence=facts.get(grant);
        const speaker=spec?.fromSpeaker?investigation.investigationSpeakers[spec.collaborator]:null;
        const hotspotPointer='/hotspots/'+at+'/'+hotspotIndex;
        check(field&&spec&&!localHandoff&&hotspot.kind==='ledger'&&target!==subject&&
          action.category==='inspect'&&(dispatch!==undefined||at===returnRule.position)&&
          evidence?.kind==='fact'&&evidence.source===target&&
          (spec.fromSpeaker?speaker?.role==='field'&&speaker.label:evidence.sourceLabel===hotspot.label),
        path,'协作者及就位须有原热点和来源');
        localHandoff={id:id(spec.id),at:id(returnRule.position),hotspot:local,subject:id(subject),collaborator:id(spec.collaborator),
          ready:{requires:requires.map(id),excludes:excludes.map(id),fact:id(grant),cost:action.cost}};
        localHandoffSource={hotspot:hotspotPointer,ready:path,
          collaborator:spec.fromSpeaker?'/investigation/investigationSpeakers/'+spec.collaborator:
            '/evidence/'+source.evidence.findIndex(fact=>fact.id===grant)+'/sourceLabel'};
        if(dispatch!==undefined) {
          const location=source.nodes.findIndex(node=>node.id===dispatch?.destination), destination=source.nodes[location];
          const arrivalBeat=investigation.investigationBeats[sourceId]?.findIndex(([,text])=>
            typeof text==='string'&&text===evidence.text&&destination?.label&&text.includes(destination.label));
          check(dispatch&&typeof dispatch==='object'&&!Array.isArray(dispatch)&&
            Object.keys(dispatch).every(key=>['action','destination','arrivalFact'].includes(key))&&
            dispatch.action===sourceId&&dispatch.arrivalFact===grant&&dispatch.destination===returnRule.position&&
            dispatch.destination!==at&&arrivalBeat>=0,path,'跨地点调派须绑定原到场事实、短拍及交班地点');
          localHandoff.dispatchAt=id(at);
          const arrival='/evidence/'+source.evidence.indexOf(evidence);
          Object.assign(localHandoffSource,{collaborator:arrival+'/text',dispatch:{action:path+'/id',at:path+'/at',
            hotspot:path+'/target',cost:path+'/cost',arrivalFact:path+'/grant',arrival,
            arrivalBeat:'/investigation/investigationBeats/'+sourceId+'/'+arrivalBeat,
            destination:'/nodes/'+location,returnSite:'/fieldNegotiation/returnRule/position'}});
        }
        when.variant=localHandoff.id;
        break;
      }
      case 'completeHandoff': {
        const spec=mapping.localHandoff, beats=investigation.investigationBeats[sourceId];
        const result=facts.get(grant);
        const contact=spec?.receiverInput!==undefined;
        if(contact) check(onsiteHandoff&&Object.keys(spec).every(k=>
          ['kind','id','hotspot','evidenceInputs','receiverInput'].includes(k))&&
          !mapping.obligation&&!mapping.prevention&&!mapping.relief&&excludes.length===1,
        path,'接应确认仅适用于同地、无额外手续的原热点交接');
        if(spec?.reviewBasis!==undefined) {
          const basis=spec.reviewBasis, onsite=spec.kind==='hotspot';
          const index=source.hotspots[at].findIndex(point=>point.id===target);
          const beat=beats?.findIndex(([,text])=>text===result?.text);
          check(field&&!localHandoff&&typeof spec.id==='string'&&spec.id&&target===spec.hotspot&&at===returnRule.position&&
            Object.keys(spec).every(key=>['kind','id','hotspot','reviewBasis'].includes(key))&&
            (onsite?target!==subject&&source.hotspots[at][index]?.kind==='ledger'&&action.category==='inspect'&&
              afterIdentity===undefined&&completedAction===undefined:
              spec.kind==='subject'&&target===subject&&action.category==='talk'&&afterIdentity===true&&completedAction===opening.id),
          path,'交接须保留原办理主体、地点和开谈条件');
          check(result?.kind==='fact'&&result.source===target&&!result.derivedFrom&&beat>=0&&
            source.actions.filter(a=>a.grant===grant).length===1,path+'/grant','交接缺唯一的原结果和短拍');
          check(requires.length===1&&Array.isArray(basis?.inputs)&&basis.inputs.length===2&&
            Object.keys(basis).every(k=>['inputs','conclusion','escort'].includes(k)),path+'/requires','交接须引用一次双源核验');
          function reading(fact,dependencies,pointer) {
            const matches=source.actions.filter(a=>a.grant===fact), original=matches[0], evidence=facts.get(fact);
            check(matches.length===1&&actionVerbs.get(original.id)==='read'&&original.target!==subject&&
              evidence?.kind==='fact'&&!evidence.derivedFrom&&!identityRule.proof.includes(fact)&&evidence.source===original.target&&
              (original.requires??[]).length===dependencies.length&&dependencies.every((v,i)=>v===original.requires[i]),
            pointer,'交接核验须逐项回指原实查与原前置，不能以陈述或同名结果替代');
            const actionId=['read',targetId(original.target),id(fact)].join(':'), entry=mappedActions[actionId];
            check(entry?.id===original.id&&entry.beats&&investigation.investigationBeats[original.id]
              .some(([,text])=>text===evidence.text),pointer,'缺原实查或核验结果短拍');
            return {record:{fact,actionId,source:evidence.source,at:id(original.at)},
              link:{action:entry.path,requires:pointer,at:entry.path+'/at',target:entry.path+'/target',
                grant:entry.path+'/grant',source:'/evidence/'+source.evidence.indexOf(evidence)+'/source',beats:entry.beats}};
          }
          const review=reading(requires[0],basis.inputs,path+'/requires/0');
          const inputs=basis.inputs.map((fact,i)=>reading(fact,[],review.link.action+'/requires/'+i));
          check(mappedActions[review.record.actionId].id===basis.conclusion&&
            new Set(inputs.map(input=>input.record.source)).size===2,review.link.action,'核验必须来自两个独立来源');
          const ruleId=id(spec.id);
          localHandoff={kind:spec.kind,id:ruleId,at:id(at),hotspot:local,subject:id(subject),
            complete:{requires:requires.map(id),excludes:excludes.map(id),fact:id(grant),cost:action.cost},
            reviewBasis:{inputs:inputs.map(input=>input.record),conclusion:review.record,
              completion:{actionId:[verb,local,ruleId].join(':'),sourceAction:sourceId,target:local,at:id(at),resultFact:id(grant)}}};
          localHandoffSource={hotspot:'/hotspots/'+at+'/'+index,complete:path,
            result:'/evidence/'+source.evidence.indexOf(result),resultBeat:'/investigation/investigationBeats/'+sourceId+'/'+beat,
            reviewBasis:{inputs:inputs.map(input=>input.link),conclusion:review.link,completion:path,
              ...(onsite?{}:{identity:path+'/afterIdentity',opening:openingPointer})}};
          if(basis.escort!==undefined) {
            const spec=basis.escort, input=inputs[0], invite=sourceActions.get(spec?.invite);
            const points=source.hotspots[invite?.at], actorIndex=points?.findIndex(point=>point.id===spec?.actor);
            const actor=points?.[actorIndex];
            check(!onsite&&!departure&&!actors.length&&actor?.kind==='ledger'&&actor.actions.includes(invite.id)&&
              Object.keys(spec).every(k=>['actor','invite','requiredAt','completion'].includes(k))&&
              spec.completion==='group-evacuation'&&spec.requiredAt===basis.conclusion&&
              spec.invite===mappedActions[input.record.actionId].id&&invite.target===spec.actor&&
              invite.at!==at&&input.record.source===spec.actor&&id(spec.actor)===spec.actor&&
              review.record.at===id(at)&&review.record.source!==spec.actor&&excludes.length>0,
              review.link.action,'同行者须由原实查热点邀请，抵达核验处后办理原集体撤离');
            const actorPath='/hotspots/'+invite.at+'/'+actorIndex;
            const origin={actor:actorPath,invite:input.link.action,source:input.link.source,
              requiredAt:review.link.action,requires:input.link.requires,excludes:path+'/visibleWhen/excludes',
              completion:localHandoffSource.resultBeat};
            localHandoff.reviewBasis.escort={actor:spec.actor,invite:input.record.actionId,
              requiredAt:review.record.actionId,completion:spec.completion};
            localHandoffSource.reviewBasis.escort=origin;
            reviewEscort={actor:spec.actor,fact:input.record.fact,source:origin,
              excludes:[review.record.fact,...localHandoff.complete.excludes]};
          }
          when.variant=ruleId;
          break;
        }
        check(spec?.releaseInput===undefined||onsiteHandoff,path+'/requires','仅原热点交接可引用解除记录');
        if(onsiteHandoff) {
          const index=source.hotspots[at].findIndex(point=>point.id===target);
          const beat=beats?.findIndex(([,text])=>text===result?.text);
          check(field&&!localHandoff&&typeof spec.id==='string'&&spec.id&&
            Object.keys(spec).every(key=>['kind','id','hotspot','completionAt','evidenceInputs','releaseInput','preventionInput','receiverInput'].includes(key))&&
            target===spec.hotspot&&target!==subject&&source.hotspots[at][index]?.kind==='ledger'&&
            action.category==='inspect'&&afterIdentity===undefined&&completedAction===undefined,
          path,'现场接续须在原办理热点实查，不附加协作者或开谈条件');
          check(result?.kind==='fact'&&result.source===target&&!result.derivedFrom&&result.text&&beat>=0&&
            source.actions.filter(other=>other.grant===grant).length===1,path+'/grant','接续须有唯一的原结果事实及对应短拍');
          check(spec.completionAt===undefined?at===returnRule.position:spec.completionAt===at&&at!==returnRule.position,
            path+'/at','异地接续必须明确绑定原办理地点，并保留本人送还地点');
          localHandoff={kind:'hotspot',id:id(spec.id),at:id(returnRule.position),hotspot:local,subject:id(subject)};
          localHandoffSource={hotspot:'/hotspots/'+at+'/'+index,complete:path,
            result:'/evidence/'+source.evidence.indexOf(result),resultBeat:'/investigation/investigationBeats/'+sourceId+'/'+beat};
          if(spec.completionAt!==undefined) {
            localHandoff.completionAt=id(at);
            localHandoffSource.completionAt=path+'/at';
            localHandoffSource.subjectAt='/fieldNegotiation/returnRule/position';
          }
        } else {
          const spoken=spec?.fromSpeaker?beats?.findIndex(([speaker])=>speaker===spec.collaborator):-1;
          const readyIndex=requires.indexOf(localHandoff?.ready?.fact);
          check(field&&localHandoff&&!localHandoff.complete&&action.category==='talk'&&
            id(at)===localHandoff.at&&readyIndex>=0&&
            result?.kind==='fact'&&result.source===target&&(!spec.fromSpeaker||spoken>=0),
          path,'实际交接须引用同地协作者、原材料和就位');
          Object.assign(localHandoffSource,{complete:path,readyRequires:path+'/requires/'+readyIndex,
            ...(spoken>=0?{collaboratorBeat:'/investigation/investigationBeats/'+sourceId+'/'+spoken}:{})});
        }
        localHandoff.complete={requires:requires.map(id),excludes:excludes.map(id),fact:id(grant),cost:action.cost};
        if(spec.preventionInput!==undefined) {
          const stop=sourceActions.get(mapping.prevention?.action);
          check(onsiteHandoff&&spec.completionAt===undefined&&spec.evidenceInputs===undefined&&spec.releaseInput===undefined&&
            mapping.prevention?.completion===sourceId&&stop?.grant===spec.preventionInput&&
            requires.length===1&&requires[0]===stop.grant&&at===stop.at,
          path+'/requires','现场接续须单独引用同场制止结果');
          localHandoff.preventionInput=id(stop.grant);
          localHandoffSource.preventionInput={requires:path+'/requires/0',action:'/actions/'+source.actions.indexOf(stop),
            result:'/evidence/'+source.evidence.indexOf(facts.get(stop.grant))};
        } else if(onsiteHandoff||localHandoff.dispatchAt!==undefined) {
          const {evidenceInputs,releaseInput}=spec, materials=onsiteHandoff?requires:requires.filter(fact=>id(fact)!==localHandoff.ready.fact);
          const count=contact?3:2;
          check(Array.isArray(evidenceInputs)&&evidenceInputs.length===count&&new Set(evidenceInputs).size===count&&
            materials.length===count&&evidenceInputs.every((fact,i)=>onsiteHandoff?materials[i]===fact:materials.includes(fact)),
          path+'/requires',contact?'交接须含原序三份独立实查':'交接须保留两份原独立实查材料');
          if(contact) {
            check(spec.receiverInput===materials[2],path+'/requires/2','末项须为原接应确认');
            localHandoff.receiverInput=id(spec.receiverInput);
            localHandoffSource.receiverInput=path+'/requires/2';
          }
          if(releaseInput!==undefined) {
            check(onsiteHandoff&&materials.includes(releaseInput)&&obligation?.resultFact===id(releaseInput)&&
              obligation.scope==='mistaken-association'&&mapping.obligation.relationId===fieldNegotiation.dispute?.id&&
              !obligation.initialBinding&&!mapping.contractSettlement&&!partial&&obligation.requires.length===1&&
              !obligation.requiresIdentity&&!materials.map(id).includes(obligation.requires[0]),
            path+'/requires','交接须引用本案凭独立材料实际解除的原误关联');
            localHandoff.releaseInput=id(releaseInput);
          }
          const sources=new Set(), pointers=[];
          localHandoff.evidenceInputs=evidenceInputs.map(fact=>{
            const evidence=facts.get(fact), matches=source.actions.filter(action=>action.grant===fact);
            const [original]=matches, [actionId,entry]=Object.entries(mappedActions).find(([,entry])=>entry.id===original?.id)??[];
            const requiresPointer=path+'/requires/'+requires.indexOf(fact);
            const release=fact===releaseInput;
            check(matches.length===1&&entry&&actionVerbs.get(original.id)===(release?'releaseObligation':'read')&&evidence?.kind==='fact'&&
              !evidence.derivedFrom&&evidence.source===original.target&&!sources.has(original.target),
            requiresPointer,'交接依据须各自回指原热点实查或指定的解除动作');
            if(release) {
              const [basis]=original.requires, actions=source.actions.filter(a=>a.grant===basis);
              check(actions.length===1&&actionVerbs.get(actions[0].id)==='read'&&facts.get(basis)?.source===actions[0].target,
                entry.path+'/requires','解除须有独立实查来源');
              localHandoffSource.releaseInput={relation:'/fieldNegotiation/dispute/id',action:entry.path,
                prerequisite:entry.path+'/requires/0',investigation:'/actions/'+source.actions.indexOf(actions[0]),
                source:'/evidence/'+source.evidence.indexOf(facts.get(basis))+'/source'};
            }
            sources.add(original.target);
            pointers.push({actionId,requires:requiresPointer,at:entry.path+'/at',target:entry.path+'/target',
              grant:entry.path+'/grant',source:'/evidence/'+source.evidence.indexOf(evidence)+'/source'});
            if(contact) {
              const points=source.hotspots[original.at], index=points.findIndex(p=>p.id===original.target);
              const lines=investigation.investigationBeats[original.id];
              check(points[index]?.kind==='ledger'&&original.target!==target&&original.target!==subject&&
                !identityRule.proof.includes(fact)&&!original.requires?.length&&!original.afterIdentity&&!original.visibleIf&&
                original.visibleWhen?.excludes?.length===1&&original.visibleWhen.excludes[0]===excludes[0]&&
                lines?.[0]?.[1]===evidence.text&&evidence.sourceLabel===points[index].label&&
                (fact!==spec.receiverInput||original.at===at),
              requiresPointer,'须回指独立原调查和短拍，接应须同地且与办理热点分开');
              Object.assign(pointers.at(-1),{action:entry.path,hotspot:'/hotspots/'+original.at+'/'+index,
                sourceLabel:'/evidence/'+source.evidence.indexOf(evidence)+'/sourceLabel',beat:entry.beats+'/0'});
            }
            return {fact:id(fact),actionId};
          });
          localHandoffSource.evidenceInputs=pointers;
        } else check(spec.evidenceInputs===undefined,path+'/requires','跨地点实查声明须有独立调派');
        when.variant=localHandoff.id;
        break;
      }
      case 'authorizeCarry': {
        const spec=mapping.carriedReturn;
        check(field&&spec&&!carriedReturn&&action.category==='talk'&&requires.length===1&&requires[0]===spec.compared&&
          excludes.includes(spec.refusal)&&facts.get(grant)?.kind==='fact'&&facts.get(grant).source===target,
        path,'随身放行须绑定原本人、核对记录与扣物拒绝');
        when.variant=id(spec.id);
        carriedReturn={id:when.variant,at:id(at),holder:local,instanceId:id(spec.instanceId),compared:id(spec.compared),
          refusal:id(spec.refusal),excludes:excludes.map(id),resultFact:id(grant),cost:action.cost};
        break;
      }
      case 'haltPublication': {
        const spec=mapping.localPublication;
        check(field&&spec&&!localPublication&&action.category==='inspect'&&at!==returnRule.position&&
          requires.length===1&&requires[0]===spec.compared&&facts.get(grant)?.kind==='fact'&&facts.get(grant).source===target,
        path,'停印停发须在发行地点回指原本人核对');
        when.variant=id(spec.id);
        localPublication={id:when.variant,pathId:id(spec.pathId),materialId:id(spec.materialId),at:id(at),target:local,
          compared:id(spec.compared),excludes:excludes.map(id),resultFact:id(grant),cost:action.cost};
        break;
      }
      case 'resolvePublicationConflict': {
        const spec=mapping.localPublication?.conflict;
        check(field&&spec&&localPublication&&!localPublication.conflict&&action.category==='talk'&&
          requires.length===1&&requires[0]===localPublication.resultFact&&facts.get(grant)?.kind==='fact'&&facts.get(grant).source===target,
        path,'解除私斗须回指此前实际停印停发');
        when.variant=localPublication.id;
        localPublication.conflict={id:id(spec.id),at:id(at),actor:local,counterpart:id(spec.counterpart),excludes:excludes.map(id),
          resultFact:id(grant),cost:action.cost};
        break;
      }
      case 'settleObligation':
        check(field&&mapping.contractSettlement?.action===sourceId&&!settlementAction&&typeof mapping.obligation?.relationId==='string'&&
          action.category==='talk'&&facts.get(grant)?.kind==='fact'&&facts.get(grant).source===target,
          path,'合同结清须由现场本人按原动作办理');
        settlementAction=action;
        when.acquired=id(grant);
        break;
      case 'issueCredential':
        check(mapping.obligation?.arrangement?.mode==='issued-after-release'&&
          mapping.obligation.arrangement.evidence===sourceId,path,'须绑定本次撤销后的签发动作');
        when.acquired=id(grant);
        break;
      case 'holdIssuer':
        check(mapping.accountability?.mode==='issuer-after-release'&&mapping.accountability.action===sourceId&&
          !partial&&!issuerResult&&obligation?.scope==='agreement'&&obligation.relationId===fieldNegotiation.dispute?.id&&
          grant&&requires.length===1&&requires[0]===obligation.resultFact&&target===obligation.target&&at===obligation.at,
          path,'问责动作须引用本次原契解除');
        issuerResult=grant;
        when.variant=obligation.relationId;
        break;
      case 'releaseObligation': {
        const relation=mapping.obligation;
        check(field&&relation?.action===sourceId&&!obligation&&obligationScopes.includes(relation.scope),path,'缺唯一、有效的源关系范围');
        check(action.category===(target===subject?'talk':'inspect'),path+'/category','解除须绑定原现场交互');
        check(facts.get(grant)?.kind==='fact'&&facts.get(grant).source===target,path+'/grant','解除事实须来自原现场');
        obligation={relationId:id(relation.relationId),scope:relation.scope,at:id(at),target:local,requires:requires.map(id),
          excludes:excludes.map(id),requiresOpened:Boolean(completedAction),requiresIdentity:afterIdentity===true,
          resultFact:id(grant),cost:action.cost};
        if(relation.scope==='arrangement'||relation.arrangement!==undefined) {
          check(relation.scope==='arrangement'&&relation.arrangement&&relation.relationId===fieldNegotiation.dispute?.id&&
            relation.initialBinding===undefined&&relation.verifiedBy===undefined&&!mapping.contractSettlement&&!partial,
          path,'须绑定原有安排，不可混用误关联或结清');
        } else if(relation.initialBinding!==undefined||relation.verifiedBy!==undefined||!requires.length) {
          const index=source.hotspots[at].findIndex(point=>point.id===target);
          check(relation.initialBinding===true&&relation.scope==='mistaken-association'&&
            relation.relationId===fieldNegotiation.dispute?.id&&actionVerbs.get(relation.verifiedBy)==='present'&&
            !partial&&!mapping.contractSettlement&&target!==subject&&source.hotspots[at][index].kind==='ledger'&&
            !requires.length&&!completedAction&&afterIdentity===undefined&&!facts.get(grant).derivedFrom&&
            source.actions.filter(entry=>entry.grant===grant).length===1,
          path,'无前置解除仅限原热点已存在的误关联，须有后续本人核对');
          obligation.initialBinding=true;
          initialBindingSource={relation:'/fieldNegotiation/dispute/id',hotspot:'/hotspots/'+at+'/'+index,release:path};
        }
        when.acquired=obligation.resultFact;
        break;
      }
      case 'omit': {
        const beats='/investigation/investigationBeats/'+sourceId;
        check(Array.isArray(investigation.investigationBeats[sourceId])&&investigation.investigationBeats[sourceId].length>0,
          beats,'待决原动作缺短拍来源');
        check(source.actions.filter(a=>a.grant===grant).length===1&&!requires.includes(grant)&&
          source.actions.filter(a=>a.id===sourceId).length===1,path+'/grant','待决结果须来自唯一原动作');
        if(witnessOmit) {
          check(['talk','inspect'].includes(action.category)&&
            facts.get(grant)?.kind==='fact'&&facts.get(grant).source===target&&
            (afterIdentity===undefined||afterIdentity===true&&target===subject&&at===returnRule.position),
          path,'局部见证的后续影响缺匹配的原节点或原因');
          witnessOmissions.push({id:sourceId,path,result:path+'/grant',resultFact:grant,requires:path+'/requires',
            ...(openingPointer?{opening:openingPointer}:{}),
            ...(visibleWhen.excludes?{excludes:path+'/visibleWhen/excludes'}:{}),
            beats,reason});
          continue;
        }
        check(partialOmit&&partial.resultFact===grant&&!omitted&&
          action.category==='inspect'&&requires.includes(obligation?.resultFact)&&facts.get(grant)?.kind==='fact'&&
          facts.get(grant).source===target,path,'局部对照所缺的后续裁决须有原节点');
        omitted={id:sourceId,path,result:path+'/grant',requires:path+'/requires',excludes:path+'/visibleWhen/excludes',
          beats,reason};
        continue;
      }
      case 'transfer':
        check(mapping.transfer&&!transfer&&facts.get(grant)?.kind==='fact'&&requires.includes(mapping.transfer.allocation.warrant),
          path,'兑付须引用原核拨与实收事实');
        transfer={...mapping.transfer,at:id(at),target:id(target),handler:id(target),recipient:id(subject),
          present:[id(target),id(subject)],requires:requires.map(id),receipt:id(grant),cost:action.cost,immediate:false};
        break;
      case 'raise':
        check(facts.get(grant)?.kind==='claim',path,'拒绝回应只能记录原陈述');
        refusals.push({id:id(grant),target:local,requires:requires.map(id),afterIdentity:afterIdentity===true,claim:id(grant),
          ...(field?{at:id(at),excludes:excludes.map(id)}:{}),...(completedAction?{requiresOpened:true}:{})});
        when.acquired=id(grant);
        break;
      case 'verify':
        when.outcome='confirmed';
        if(field) identity={at:id(at),visibleWith:visibleIf.map(id),...presence};
        break;
      case 'negotiate':
        check(negotiation==='open'&&sourceId===opening.id,path,'开谈契约不符');
        break;
      case 'offer': {
        const agreement=agreements[sourceId];
        const selectedResolutions=Object.entries(publicDisclosure?.resolutions??{}).filter(([,step])=>requires.includes(step.resultFact));
        const selectedResolution=selectedResolutions.length===1?selectedResolutions[0][0]:null;
        check(negotiation==='agree'&&['optimal','other'].includes(agreement?.tier)&&approvedAgreements.has(sourceId)&&
          (!(mapping.undertaking||subjectAgreement)||undertaking&&requires.map(id).includes(undertaking.receiptFact))&&
          (!mapping.relief||relief?.postAt&&requires.map(id).includes(relief.onPostFact))&&
          (!mapping.transfer||transfer&&requires.map(id).includes(transfer.receipt))&&
          (!mapping.passage||passage&&requires.includes(passage.resultFact))&&
          (!mapping.localHandoff||localHandoff?.complete&&requires.includes(localHandoff.complete.fact))&&
          (!mapping.carriedReturn||carriedReturn&&requires.includes(carriedReturn.resultFact))&&
          (!mapping.localPublication||localPublication?.conflict&&requires.includes(localPublication.conflict.resultFact))&&
          (!mapping.publicCorrection||publicCorrection?.publish&&requires.map(id).includes(publicCorrection.publish.resultFact))&&
          (!mapping.publicDisclosure||(publicDisclosure?.method==='filed'?selectedResolution:
            publicDisclosure?.publish&&(independentDisclosure||statement||publicDisclosure.method==='hearing'||publicDisclosure.followup)&&
              requires.map(id).includes((publicDisclosure.followup??publicDisclosure.publish).resultFact)))&&
          (!summoningSource||summoningSource.cut&&(summoningSource.checks.length?
            summoningSource.checks.every(check=>requires.map(id).includes(check.resultFact)):
            requires.map(id).includes(summoningSource.cut.resultFact)))&&
          (!mapping.obligation||obligation&&(obligation.initialBinding?
            obligation.verifiedBy&&requires.length===1&&requires[0]===obligation.verifiedBy:
            obligation.scope==='arrangement'?requires.length===1&&requires[0]===sourceActions.get(mapping.obligation.arrangement.confirmation)?.grant:
            localHandoff?.releaseInput!==undefined?requires.length===1&&requires[0]===localHandoff.complete.fact:
            issuerResult?requires.length===1&&requires[0]===issuerResult:
              mapping.contractSettlement||requires.includes(partial?.resultFact??obligation.resultFact))),
        path,'同意缺少原包授权或前置步骤');
        if(allocationOnly) {
          witnessOmissions.push(allocation.omittedOffer(action,path));
          continue;
        }
        if(pledge) {
          check(requires.length===2&&requires[0]===carriedReturn.restoration.fact&&requires[1]===undertaking.receiptFact&&
            excludes.length===1&&excludes[0]===carriedReturn.refusal&&!visibleIf.length&&!actorPresent&&action.category==='talk',
            path,'后续协议须保留本人收回及雇主签单前置');
        }
        if(siteTrial) {
          check(requires.length===1&&requires[0]===sourceActions.get(mapping.fieldTrial.action?.[0])?.grant&&
            excludes.length===1&&excludes[0]===sourceActions.get(mapping.fieldTrial.refusal)?.grant&&
            !visibleIf.length&&!actorPresent&&action.category==='talk',path,'原协议须仅凭试转结果且未拒绝');
        }
        if(siteOnly) {
          witnessOmissions.push({id:sourceId,path,requires:path+'/requires',agreement:'/fieldNegotiation/agreements/'+sourceId,
            reason:'现场试转见证不执行本人同意。'});
          continue;
        }
        if(pledgeOnly) {
          witnessOmissions.push({id:sourceId,path,requires:path+'/requires',agreement:'/fieldNegotiation/agreements/'+sourceId,
            reason:'本切片不执行结清及本人同意。'});
          continue;
        }
        if(protectionOnly) {
          check(requires.length===1&&requires[0]===witnessOmissions[0]?.resultFact,path,'本人协议须依赖未开放的原审理');
          witnessOmissions.push({id:sourceId,path,requires:path+'/requires',agreement:'/fieldNegotiation/agreements/'+sourceId,
            reason:'本切片没有独立审理结果，不生成同意方案。'});
          continue;
        }
        when.offer=id(sourceId);
        const offer={id:when.offer,requires:requires.filter(fact=>facts.get(fact).kind==='fact').map(id),
          visibleWith:(allocationDelivery?visibleWhen.requires??[]:visibleIf).map(id),
          ...(allocationDelivery?{present:[allocation.rule.delivery.handler]}:{}),
          ...(field?{excludes:excludes.map(id),...presence}:{}),
          ...(undertaking?{undertaking:undertaking.id}:{}),...(relief?{relief:relief.unit}:{}),
          ...(transfer?{transfer:transfer.id}:{}),...(obligation?{obligation:obligation.relationId}:{})};
        offers.push(offer);
        compiledAgreements.set(sourceId,{offer,tier:agreement.tier,runtimeId:['offer',local,offer.id].join(':')});
        if(passage) offers.at(-1).passage=passage.id;
        if(localHandoff) offers.at(-1).localHandoff=localHandoff.id;
        if(carriedReturn&&!pledge) offers.at(-1).fieldEffect=carriedReturn.id;
        if(localPublication) offers.at(-1).fieldEffect=localPublication.id;
        if(publicCorrection) offers.at(-1).publicCorrection=publicCorrection.recordId;
        if(publicDisclosure) offer.publicDisclosure=publicDisclosure.recordId;
        if(independentDisclosure) offer.prevention=siteStop.resultFact;
        if(selectedResolution) offer.disclosureResolution=selectedResolution;
        if(summoningSource) offers.at(-1).summoningSource=true;
        if(obligation?.initialBinding||obligation?.scope==='arrangement') offer.obligationOutcome='released';
        receipts[when.offer]=agreement.receipt;
        endings.push({when:{event:'returned',target:id(subject),basis:'voluntary',offer:when.offer},
          label:agreement.offer.label,...agreement.outcome,handoverSteps:[...agreement.receipt.steps,copy.returnedStep]});
        break;
      }
      case 'return':
        check(negotiation==='return'&&sourceId===returnRule.actionId&&target===returnRule.targetId,path,'送还地点或目标不符');
        if(noSettlement) {
          witnessOmissions.push({id:sourceId,path,returnRule:'/fieldNegotiation/returnRule',reason:'未开放本人同意和送还。'});
          continue;
        }
        when.basis='voluntary';
        break;
    }
    const runtimeId=[['check','present'].includes(verb)?'compare':verb==='signSubject'?'sign':verb,local,
      verb==='use'?id(action.instanceId):verb==='raise'?id(grant):verb==='check'?id(requires[0]):['releaseObligation','settleObligation','issueCredential'].includes(verb)?id(mapping.obligation.relationId):
        when.offer??when.variant].filter(Boolean).join(':');
    const beats=investigation.investigationBeats[sourceId];
    const backdrop=investigation.investigationBackdrops?.[sourceId];
    check(Array.isArray(beats)&&beats.length>0||field&&['verify','return'].includes(verb)&&beats===undefined&&!backdrop,path,'缺原短拍');
    mappedActions[runtimeId]={id:sourceId,path,...(beats?{beats:'/investigation/investigationBeats/'+sourceId,
      story:'/story/nodes/'+scenes.length}:{}),...(backdrop?{backdrop:'/investigation/investigationBackdrops/'+sourceId}:{}),
      ...(verb==='use'?{instance:path+'/instanceId',item:'/inventory/items/0',initial:'/inventory/initial/0',
        protocol:'/inventory/tools/0/protocol',target:'/inventory/targets/0',at:path+'/at',cost:path+'/cost',
        ...(action.requires?{requires:path+'/requires'}:{}),excludes:path+'/visibleWhen/excludes',result:path+'/grant'}:{}),
      ...(handler?{handler:{id:participant,hotspot:'/hotspots/'+at+'/'+source.hotspots[at].findIndex(point=>point.id===target),
        result:path+'/grant'}}:{}),
      ...(verb==='sign'&&field&&mapping.sourceAudit?{signer:path+'/target',location:path+'/at',materials:path+'/requires',receipt:path+'/grant'}:{}),
      ...(verb==='sign'&&linked?linked.pointers[runtimeId]:{}),
      ...(verb==='sign'&&excludes.length?{excludes:path+'/visibleWhen/excludes',cost:path+'/cost',worldRule:'/world/undertaking'}:{}),
      ...(verb==='signSubject'?{signer:path+'/target',location:path+'/at',cost:path+'/cost',identity:path+'/afterIdentity',
        opening:openingPointer,requires:path+'/requires',excludes:path+'/visibleWhen/excludes',receipt:path+'/grant',
        worldRule:'/world/undertaking',sources:undertaking.sources.map(({actionId},i)=>({
          actionId,source:mappedActions[actionId].path+'/grant',requires:path+'/requires/'+i,
        }))}:{}),
      ...(correctionSource??witnessed?.pointers.get(sourceId)??{}),
      ...(departure?.action===sourceId?{worldRule:'/world/fieldwork/relocations/'+(relocations.length-1),
        ...departure.source}:{}),
      ...(verb==='read'&&afterIdentity!==undefined?{afterIdentity:path+'/afterIdentity'}:{}),
      ...(verb==='present'?{materials:materialInputs[sourceId].map(id=>identityMaterials.includes(id)?
        '/identityRule/proof/'+identityRule.proof.indexOf(id):path+'/requires/'+requires.indexOf(id)),
        dependencies:requires.flatMap((id,i)=>materialInputs[sourceId].includes(id)?[]:[path+'/requires/'+i]),
        opening:path+'/visibleWhen/completedAction',result:path+'/grant'}:{}),
      ...(['beginPassage','clearPassage','divertPassage'].includes(verb)?{at:path+'/at',target:path+'/target',cost:path+'/cost',requires:path+'/requires',
        excludes:path+'/visibleWhen/excludes',...(openingPointer?{opening:openingPointer}:{}),result:path+'/grant',
        ...(verb==='beginPassage'?{identity:path+'/afterIdentity'}:{}),
        ...(scenePassage||verb==='beginPassage'?{source:'/evidence/'+source.evidence.indexOf(facts.get(grant))+'/source'}:{}),
        worldRule:'/world/localPassage'+(verb==='divertPassage'?'/cooperation':verb==='beginPassage'?'/departure':'')}:{}),
      ...(passageCheckPointers?{fieldChecks:passageCheckPointers}:{}),
      ...(['readyCollaborator','completeHandoff'].includes(verb)?{
        at:path+'/at',target:path+'/target',cost:path+'/cost',result:path+'/grant',
        ...(action.requires?{requires:path+'/requires'}:{}),
        ...(action.visibleWhen?.excludes?{excludes:path+'/visibleWhen/excludes'}:{}),
        ...(openingPointer?{opening:openingPointer}:{}),
        worldRule:'/world/localHandoff/'+(verb==='readyCollaborator'?'ready':'complete'),
      }:{}),
      ...(verb==='authorizeCarry'?{at:path+'/at',target:path+'/target',cost:path+'/cost',requires:path+'/requires',
        excludes:path+'/visibleWhen/excludes',opening:openingPointer,result:path+'/grant',worldRule:'/world/carriedReturn'}:{}),
      ...(['haltPublication','resolvePublicationConflict'].includes(verb)?{
        at:path+'/at',target:path+'/target',cost:path+'/cost',requires:path+'/requires',excludes:path+'/visibleWhen/excludes',
        ...(openingPointer?{opening:openingPointer}:{}),result:path+'/grant',
        worldRule:'/world/localPublication'+(verb==='resolvePublicationConflict'?'/conflict':''),
      }:{}),
      ...(mapping.obligation||materialWitness&&verb==='present'?{...Object.fromEntries(['at','target','cost','requires','afterIdentity']
        .filter(name=>Object.hasOwn(action,name)).map(name=>[name,path+'/'+name])),
        ...(action.visibleWhen?.excludes?{excludes:path+'/visibleWhen/excludes'}:{}),...(openingPointer?{opening:openingPointer}:{}),
        ...(verb==='releaseObligation'?{relationId:obligation.relationId,scope:obligation.scope,result:path+'/grant'}:{})}:{})};
    if(pledge) Object.assign(mappedActions[runtimeId],pledge.pointers[sourceId]);
    if(allocation) Object.assign(mappedActions[runtimeId],allocation.pointers.get(sourceId));
    const mappedOffer=verb==='offer'&&approvedAgreements.size>1;
    if(mappedOffer) Object.assign(mappedActions[runtimeId],{
      agreement:'/fieldNegotiation/agreements/'+sourceId,identity:path+'/afterIdentity',
      ...(publicDisclosure?.method==='filed'?{resolution:'/world/publicDisclosure/resolutions/'+
        compiledAgreements.get(sourceId).offer.disclosureResolution}:{}),
      ...(action.requires?{requires:path+'/requires'}:{}),
      ...(action.visibleIf?{visibleIf:path+'/visibleIf'}:{}),
      ...(action.visibleWhen?.excludes?{excludes:path+'/visibleWhen/excludes'}:{}),
    });
    const hint=mappedOffer||allocation||siteTrial||pledge||mapping.witnessProtection||witnessed||mapping.subjectTestimony||mapping.protectedReview||mapping.privateReview||linked||mapping.localHandoff?.reviewBasis?.escort?action.publicHints?.evidenceRequired:undefined;
    const evidenceRequired=typeof hint==='string'?hint:hint?.text;
    if(evidenceRequired) mappedActions[runtimeId].evidenceRequired=path+'/publicHints/evidenceRequired';
    choices[runtimeId]={label,...(detail?{detail}:{}),...(evidenceRequired?{evidenceRequired}:{})};
    if(beats) scenes.push({when,lines:beats.map(([speaker,text,mode])=>({speaker:id(speaker),text,...(mode?{mode}:{})})),
      ...(backdrop?{backdrop:{...backdrop,hotspots:backdrop.hotspots.map(point=>({...point,id:targetId(point.id)}))}}:{})});
    sourceActions.set(sourceId,action);
  }
  const optimalOffers=[...compiledAgreements.values()].filter(({tier})=>tier==='optimal').map(({offer})=>offer.id);
  const witnessProtection=mapping.witnessProtection?compileWitnessProtection(mapping.witnessProtection,
    {source,subject,returnRule,actionVerbs,sourceActions,mappedActions,facts,check,materialChecks,offers,omissions:witnessOmissions}):null;
  check(compiledAgreements.size===(noSettlement?0:approvedAgreements.size),'/fieldNegotiation/agreements','缺台账指定的本人协议动作');
  check(Object.keys(agreementActions).every(id=>compiledAgreements.has(id)),
    '/fieldNegotiation/agreements','行动来源配置引用了未知协议');
  for(const [sourceId,{offer,runtimeId}] of compiledAgreements) {
    const action=sourceActions.get(sourceId), pointer=mappedActions[runtimeId].path;
    const references=agreementActions[sourceId]??[];
    check(Array.isArray(references)&&new Set(references).size===references.length,pointer+'/requires','协议依据动作须为不同的原动作 ID');
    const proofs=references.map(ref=>{
      const original=sourceActions.get(ref), verb=actionVerbs.get(ref);
      const [actionId,entry]=Object.entries(mappedActions).find(([,entry])=>entry.id===ref)??[];
      const evidence=facts.get(original?.grant);
      const index=action.requires?.indexOf(original?.grant)??-1;
      check(field&&entry&&index>=0&&['read','ask'].includes(verb)&&evidence&&evidence.source===original.target&&
        source.actions.filter(action=>action.grant===original.grant).length===1&&!evidence.derivedFrom&&
        (evidence.kind==='fact'||evidence.kind==='claim'&&fieldClaims.includes(ref)&&verb==='ask'&&original.target===subject&&
          original.at===returnRule.position&&original.afterIdentity===true&&original.visibleWhen?.completedAction===opening.id),
        pointer+'/requires/'+Math.max(0,index),'协议依据须回指原材料或已认人开谈后的本人现场陈述');
      return {rule:{actionId,target:targetId(original.target),at:id(original.at),record:id(original.grant)},
        pointer:{actionId,requires:pointer+'/requires/'+index,action:entry.path+'/id',target:entry.path+'/target',
          at:entry.path+'/at',record:entry.path+'/grant',source:'/evidence/'+source.evidence.indexOf(evidence),
          ...(evidence.kind==='claim'?{identity:entry.path+'/afterIdentity',opening:entry.path+'/visibleWhen/completedAction'}:{})}};
    });
    check((action.requires??[]).every(fact=>facts.get(fact).kind==='fact'||proofs.some(({rule})=>rule.record===id(fact))),
      pointer+'/requires','陈述须由指定现场行动取得');
    if(proofs.length) {
      offer.requiredActions=proofs.map(({rule})=>rule);
      mappedActions[runtimeId].requiredActions=proofs.map(({pointer})=>pointer);
    }
  }
  check(Boolean(settlementAction)===Boolean(mapping.contractSettlement)&&Boolean(settlementAction)===Boolean(mapping.agreementEffects),
    '/fieldNegotiation/agreements','缺原合同办理或按协议区分的事务绑定');
  if(settlementAction) {
    const spec=mapping.contractSettlement;
    const release=sourceActions.get(mapping.obligation.action);
    const sourceEntry=id=>Object.entries(mappedActions).find(([,entry])=>entry.id===id);
    const [settleId,settlePointer]=sourceEntry(settlementAction.id);
    const [releaseId,releasePointer]=sourceEntry(release.id);
    const [books,benefit,shortfall]=['contract','benefit','shortfall'].map(key=>{
      const original=sourceActions.get(spec[key]), entry=sourceEntry(spec[key]);
      const path=entry?.[1].path??settlePointer.path;
      const evidence=facts.get(original?.grant);
      check(entry&&actionVerbs.get(original.id)==='read'&&original.afterIdentity===undefined&&
        evidence?.kind==='fact'&&evidence.source===original.target&&!evidence.derivedFrom&&
        source.actions.filter(action=>action.grant===original.grant).length===1,
        path,'合同及分支核验须绑定原现场调查和独立的产出记录');
      return {action:original,pointer:entry[1],rule:{actionId:entry[0],fact:id(original.grant),
        target:targetId(original.target),at:id(original.at)}};
    });
    check(obligation&&obligation.scope==='agreement'&&mapping.obligation.relationId===fieldNegotiation.dispute?.id&&
      release.target===settlementAction.target&&release.at===settlementAction.at&&release.afterIdentity===true&&
      release.visibleWhen?.completedAction===opening.id,releasePointer.path,'结清与退出须办理同一现场本人的原关系');
    check(!books.action.requires?.length&&[benefit,shortfall].every(({action})=>
      action.requires?.length===1&&action.requires[0]===books.action.grant)&&
      benefit.action.visibleWhen?.excludes?.includes(shortfall.action.grant)&&
      shortfall.action.visibleWhen?.excludes?.includes(benefit.action.grant),
      settlePointer.path+'/requires','合同、可兑现核验与空头核算须保留来源和互斥');
    check(settlementAction.requires?.join()===benefit.action.grant&&release.requires?.join()===shortfall.action.grant,
      settlePointer.path+'/requires','办理须分别使用原可兑现或空头核验');
    obligation.contractSettlement={sourceAction:id(settlementAction.id),releaseAction:id(release.id),
      contract:books.rule,benefit:benefit.rule,shortfall:shortfall.rule,
      excludes:(settlementAction.visibleWhen.excludes??[]).map(id),resultFact:id(settlementAction.grant),cost:settlementAction.cost};
    const effectSteps={
      settlement:{action:settlementAction,mode:'settled',worldId:settleId},
      releaseObligation:{action:release,mode:'released',worldId:releaseId},
    };
    const used=new Set();
    for(const [sourceId,{offer,runtimeId}] of compiledAgreements) {
      const effect=mapping.agreementEffects?.[sourceId];
      const step=effect&&Object.hasOwn(effectSteps,effect.kind)?effectSteps[effect.kind]:null;
      const pointer=mappedActions[runtimeId];
      const original=sourceActions.get(sourceId);
      check(step&&!used.has(step.mode)&&effect.sourceAction===step.action.id&&effect.resultFact===step.action.grant&&
        original.requires?.length===1&&original.requires[0]===effect.resultFact,
        pointer.path+'/requires','本人协议须按原 ID 引用各自唯一的实际办理');
      used.add(step.mode);
      offer.obligationOutcome=step.mode;
      pointer.effect={actionId:step.worldId,sourceAction:mappedActions[step.worldId].path+'/id',resultFact:pointer.path+'/requires/0'};
    }
    check(used.size===2&&Object.keys(mapping.agreementEffects).length===2,
      '/fieldNegotiation/agreements','定性结清与退出须各有一份原本人协议');
    contractSource={relation:'/fieldNegotiation/dispute/id',settlement:settlePointer.path,release:releasePointer.path,
      origins:Object.fromEntries(Object.entries({contract:books,benefit,shortfall}).map(([key,{rule,pointer}])=>[key,{
        actionId:rule.actionId,action:pointer.path+'/id',target:pointer.path+'/target',at:pointer.path+'/at',
        grant:pointer.path+'/grant',evidence:'/evidence/'+source.evidence.findIndex(fact=>fact.id===rule.fact),
        ...(key==='contract'?{}:{requires:pointer.path+'/requires',excludes:pointer.path+'/visibleWhen/excludes'}),
      }]))};
  }
  if(departure) {
    const {relocation,basisOffer,escort}=departure, agreement=compiledAgreements.get(basisOffer);
    check(agreement&&relocations.includes(relocation),departure.source.offer,'同意缺原退场执行记录');
    const actionId=['relocate',relocation.target,relocation.id].join(':');
    const {offer,runtimeId}=agreement;
    offer.requires=[...new Set([...offer.requires,relocation.resultFact])];
    offer.basisAction={actionId,target:relocation.target,at:relocation.at,fact:relocation.resultFact};
    mappedActions[runtimeId].departureBasis={actionId,source:departure.source.action,requires:departure.source.followupRequires};
    if(escort) {
      const meeting=topics.find(topic=>topic.id===escort.topic&&topic.at===relocation.at);
      check(meeting,escort.source.meeting,'缺原现场陪同会面');
      meeting.present=[...new Set([...(meeting.present??[]),escort.actor])];
      offer.present=[...new Set([...(offer.present??[]),escort.actor])];
      mappedActions[meeting.kind+':'+meeting.target+':'+meeting.id].escort=escort.source.actor;
      mappedActions[runtimeId].escort=escort.source.actor;
    }
  }
  const fixedOfferActions=offers.some(offer=>offer.requiredActions);
  check(!field||identity,'/actions','缺现场身份映射');
  if(summoningSource) check(summoningSource.cut&&(mapping.summoningSource==='protection'?
    summoningSource.protection&&summoningSource.checks.length===0:
    mapping.summoningSource==='verification'&&!summoningSource.protection&&summoningSource.checks.length===2),
  '/actions','缺断源、现场保护或两个独立核验步骤');
  check(!materialInputs||materialChecks.length>0&&materialChecks.length===Object.keys(materialInputs).length,
    '/actions','缺现场材料核对映射');
  const protectedReview=mapping.protectedReview?compileProtectedReview(mapping.protectedReview,
    {source,subject,returnRule,actionVerbs,sourceActions,mappedActions,facts,offers,id,check}):null;
  if(localHandoff?.receiverInput) {
    const {complete,at}=localHandoff, [refusal]=refusals, [offer]=offers;
    check(refusals.length===1&&refusal.target===id(subject)&&refusal.at===at&&refusal.afterIdentity&&
      refusal.requiresOpened&&!refusal.requires.length&&refusal.claim===complete.excludes[0]&&
      refusal.excludes.length===2&&refusal.excludes[0]===complete.fact&&refusal.excludes[1]===refusal.claim&&
      offers.length===1&&offer.requires.length===1&&offer.requires[0]===complete.fact&&
      offer.excludes.length===1&&offer.excludes[0]===refusal.claim,
    '/fieldNegotiation/agreements','交接前保留本人拒绝，交接后方可另取同意');
  }
  const reviewContext={source,subject,returnRule,actionVerbs,sourceActions,mappedActions,materialChecks,facts,offers,refusals,followup,check};
  const {rule:privateReview,pointers:privateReviewSource}=mapping.privateReview?compilePrivateReview(mapping.privateReview,reviewContext):{};
  const {rule:subjectTestimony,pointers:testimonySource}=mapping.subjectTestimony?
    compileSubjectTestimony(mapping.subjectTestimony,reviewContext):{};
  const {rule:fieldTrial,pointers:trialSource}=siteTrial?compileSiteTrial(mapping.fieldTrial,reviewContext):
    mapping.fieldTrial?compileTrial(mapping.fieldTrial,
    {source,subject,returnRule,actionVerbs,sourceActions,mappedActions,materialChecks,facts,offers,refusals,check}):{};
  const {rule:accountability,pointers:accountabilitySource}=compileAccountability(mapping.accountability,
    {source,sourceActions,actionVerbs,mappedActions,facts,offers,subject,publicDisclosure,obligation,materialChecks,check});
  const reliefSource=mapping.relief?.verification?compileReliefVerification({
    relief,spec:mapping.relief.verification,source,sourceActions,actionVerbs,mappedActions,facts,offers,subject,check}):null;
  const {rule:continuityCheck,pointers:continuitySource}=mapping.continuityCheck?compileContinuity(mapping.continuityCheck,
    {source,subject,returnRule,actionVerbs,sourceActions,mappedActions,facts,offers,refusals,check}):{};
  const {rule:witnessedCustody,pointers:custodySource}=mapping.witnessedCustody?compileCustody(mapping.witnessedCustody,
    {source,subject,returnRule,actionVerbs,sourceActions,mappedActions,facts,offers,refusals,undertaking,check}):{};
  // Trace each material to its source. A direct stop leaves a separate
  // completion step between the subject's comparison and consent.
  const prevention=mapping.prevention, checkSpec=prevention??mapping.witnessedCheck;
  check(prevention===undefined||prevention&&mapping.witnessedCheck===undefined,'/actions','现场核对结果声明冲突');
  if(checkSpec!==undefined) {
    const direct=prevention?.directInputs!==undefined;
    const {action,role,conclusion}=checkSpec, inputs=direct?prevention.directInputs:checkSpec.inputs;
    const effect=prevention?'prevention':'witness';
    const original=source.actions.find(a=>a.id===action);
    const result=original?.grant, rule=materialChecks.find(r=>r.resultFact===result);
    const link=mappedActions['compare:'+id(subject)+':'+result];
    check(rule&&link?.id===action&&actionVerbs.get(action)==='present'&&link.beats&&
      original.requires?.length===rule.materials.length&&!rule.requires.length&&
      Array.isArray(inputs)&&inputs.length>=2&&new Set(inputs).size===inputs.length,
    link?.path??'/actions','现场核对须绑定原动作、材料和短拍');
    const finalFact=direct?localHandoff?.complete?.fact:result;
    if(prevention) {
      check(rule.materials.length===2&&rule.materials.every((fact,i)=>fact===original.requires[i])&&
        inputs.length===2&&source.actions.filter(a=>a.grant===result).length===1&&
        investigation.investigationBeats[action].some(([,line])=>line===facts.get(result).text)&&
        rule.excludes.length===1&&refusals.some(r=>r.target===rule.target&&r.at===rule.at&&r.requiresOpened&&
          r.claim===rule.excludes[0]&&r.excludes.includes(finalFact)&&r.excludes.includes(r.claim)),
      link.path,'制止须按原顺序呈交双材料，保留结果短拍和拒绝互斥');
    } else check(typeof role==='string'&&role.trim()&&original.label.includes(role)&&rule.materials.length===1,
      link.path,'现场见证须有原角色出处和唯一的本人核对材料');
    function origin(fact,dependencies,pointer) {
      const found=source.actions.filter(a=>a.grant===fact), a=found[0], evidence=facts.get(fact);
      check(found.length===1&&actionVerbs.get(a.id)==='read'&&a.target!==subject&&
        evidence?.kind==='fact'&&!evidence.derivedFrom&&evidence.source===a.target&&
        (a.requires??[]).length===dependencies.length&&dependencies.every((v,i)=>a.requires[i]===v),
      pointer,(prevention?'制止':'见证')+'依据须逐项来自原现场实查，不能以陈述、别处或缺项代替');
      const actionId=['read',targetId(a.target),id(fact)].join(':'), prior=mappedActions[actionId];
      check(prior?.id===a.id&&prior.beats,pointer,'缺原调查动作或短拍');
      return {record:{actionId,fact,source:evidence.source,at:id(a.at)},pointer:{action:prior.path,requires:pointer,
        grant:prior.path+'/grant',source:'/evidence/'+source.evidence.indexOf(evidence)+'/source',beats:prior.beats}};
    }
    const basis=direct?null:origin(rule.materials[0],inputs,link.materials[0]);
    const rows=inputs.map((fact,i)=>origin(fact,[],direct?link.materials[i]:basis.pointer.action+'/requires/'+i));
    check((direct||mappedActions[basis.record.actionId].id===conclusion&&(prevention||basis.record.at===rule.at))&&
      new Set(rows.map(r=>r.record.source)).size===inputs.length,
    basis?.pointer.action??link.path,'核对动作须匹配且实查来源须独立');
    rule[effect]={...(!prevention?{role}:{}),sourceAction:action,...(basis?{conclusion:basis.record}:{}),inputs:rows.map(r=>r.record)};
    link[effect]={...(!prevention?{role:link.path+'/label'}:{}),action:link.path+'/id',at:link.path+'/at',target:link.path+'/target',
      identity:link.path+'/afterIdentity',opening:link.opening,excludes:link.path+'/visibleWhen/excludes',
      result:'/evidence/'+source.evidence.indexOf(facts.get(result)),beats:link.beats,
      ...(basis?{conclusion:basis.pointer}:{}),inputs:rows.map(r=>r.pointer),
      worldRule:'/world/negotiation/materialChecks/'+materialChecks.indexOf(rule)+'/'+effect};
    if(direct) {
      check(Object.keys(prevention).every(key=>['action','directInputs','completion'].includes(key))&&
        materialChecks.length===1&&localHandoff?.preventionInput===result&&
        inputs.every((fact,i)=>fact===rule.materials[i]&&!identityRule.proof.includes(fact))&&
        rows[1].record.source===localHandoff.hotspot&&rows[1].record.at===localHandoff.at&&
        localHandoff.complete.excludes.length===1&&localHandoff.complete.excludes[0]===rule.excludes[0],
      link.path,'直接制止须保留两份原实查，第二份来自后续接管热点');
      rule.prevention.completion=finalFact;
      link.prevention.completion=localHandoffSource.complete;
    } else if(prevention) {
      const independent=origin(rule.materials[1],[],link.materials[1]);
      const all=[...rows,basis,independent];
      check(mappedActions[independent.record.actionId].id===prevention.independent&&
        new Set(all.map(r=>r.record.source)).size===all.length&&
        all.every(r=>!identityRule.proof.includes(r.record.fact))&&!identityRule.sources.includes(independent.record.source),
      link.materials[1],'独立渠道与互校材料的来源须各自唯一，不能借用身份证据');
      rule.prevention.independent=independent.record;
      link.prevention.independent=independent.pointer;
      if(prevention.preserveOriginal!==undefined) {
        check(prevention.preserveOriginal===inputs[0]&&
          investigation.investigationBeats[conclusion].some(([,line])=>line===facts.get(basis.record.fact).text),
        basis.pointer.action,'原证保全须绑定第一项原始记录与本次核验短拍');
        rule.prevention.preserveOriginal=inputs[0];
        link.prevention.preserveOriginal={original:rows[0].pointer.requires,check:basis.pointer.action,beats:basis.pointer.beats};
      }
    }
    check(offers.length>0&&offers.every(offer=>offer.requires.includes(finalFact)&&(!direct||offer.requires.length===1)),
      link.path,'本人同意须绑定当次办理结果');
    for(const offer of offers) offer[prevention?'prevention':'witnessedCheck']=result;
  }
  check(inventory.length===Number(Boolean(itemUse)),'/actions','缺指定实例映射');
  check([...Object.keys(handlers),...fieldClaims,...Object.keys(mapping.identityMaterials??{})].every(id=>sourceActions.has(id)),
    '/actions','缺办理人、原陈述或身份材料来源动作');
  let comparisonChain;
  check(Boolean(obligation)===Boolean(mapping.obligation)&&Boolean(omitted)===Boolean(partial),'/actions','缺契约关系或局部边界映射');
  let arrangementSource;
  if(obligation?.scope==='arrangement') {
    const compiled=compileArrangement(mapping.obligation,{source,subject,returnRule,actionVerbs,sourceActions,mappedActions,
      materialChecks,facts,offers,refusals,check});
    obligation.arrangement=compiled.rule;
    arrangementSource=compiled.pointers;
  }
  if(initialBindingSource) check(materialChecks.length===1&&obligation.verifiedBy===materialChecks[0].resultFact,
    '/actions','起始误关联须由唯一的原本人核对结论确认');
  if(materialWitness) {
    const missing=new Set(witnessOmissions.map(item=>item.resultFact));
    check(witnessOmissions.length===Object.keys(mapping.omissions).length&&missing.size===witnessOmissions.length&&
      [...sourceActions.values()].every(action=>!missing.has(action.grant)),'/actions','待决事实须只由已省略的原动作产生');
    check(offers.every(offer=>offer.requires.some(fact=>missing.has(fact))),
      '/fieldNegotiation/agreements','局部必须保留至少一项待决的本人同意条件');
  } else if(passage) {
    if(!passage.fieldChecks) check(materialChecks.some(rule=>rule.resultFact===passage.compared&&rule.at===passage.at),
      '/actions','通行须回指相同现场的本人核对');
  }
  else if(carriedReturn&&!pledge) check(materialChecks.some(rule=>rule.resultFact===carriedReturn.compared&&rule.at===carriedReturn.at),
    '/actions','随身放行须回指相同现场的本人核对');
  else if(localPublication) check(materialChecks.some(rule=>
    rule.resultFact===localPublication.compared&&rule.at===localPublication.conflict?.at),
  '/actions','印发路径与解除私斗须回指原本人核对');
  else if(subjectAgreement) check(materialChecks.every(rule=>undertaking?.sources.some(source=>source.fact===rule.resultFact)),
    '/fieldNegotiation/agreements','本人约定须沿原核对与签实取得');
  else if(followup) {
    const {comparison,action,offer}=followup;
    const [checked,spoken,agreed]=[comparison,action,offer].map(id=>sourceActions.get(id));
    const pointer=id=>'/actions/'+source.actions.findIndex(action=>action.id===id);
    const singleGrant=grant=>source.actions.filter(action=>action.grant===grant).length===1;
    check(materialChecks.length===1&&checked?.grant===materialChecks[0].resultFact&&singleGrant(checked.grant)&&
      spoken?.grant&&singleGrant(spoken.grant)&&facts.get(spoken.grant).kind==='fact'&&facts.get(spoken.grant).source===subject&&
      topics.some(topic=>topic.id===spoken.grant&&topic.kind==='ask'&&topic.requiresOpened&&topic.at===id(returnRule.position))&&
      spoken.requires?.length===1&&spoken.requires[0]===checked.grant&&offers[0]?.id===offer&&
      agreed?.requires?.length===1&&agreed.requires[0]===spoken.grant,
    '/fieldNegotiation/agreements','同意须沿唯一的现场核对与当面说明取得');
    comparisonChain={comparison:pointer(comparison)+'/grant',statement:pointer(action),
      statementRequires:pointer(action)+'/requires/0',agreementRequires:pointer(offer)+'/requires/0'};
  }
  else if(materialInputs&&!subjectTestimony&&!privateReview&&!fieldTrial&&!obligation&&!localHandoff?.preventionInput) check(offers.every(offer=>offer.requires.some(id=>materialChecks.some(rule=>rule.resultFact===id))),
    '/fieldNegotiation/agreements','同意须引用本人的现场核对结论');
  check(Boolean(undertaking?.kind==='subject-agreement')===Boolean(subjectAgreement)&&
    Boolean(undertaking&&!subjectAgreement)===Boolean(mapping.undertaking||pledge)&&!(subjectAgreement&&mapping.undertaking)&&
    Boolean(relief?.postAt)===Boolean(mapping.relief)&&
    Boolean(transfer)===Boolean(mapping.transfer)&&Boolean(passage)===Boolean(mapping.passage)&&
    Boolean(localHandoff?.complete)===Boolean(mapping.localHandoff)&&
    Boolean(carriedReturn)===Boolean(mapping.carriedReturn||pledge)&&Boolean(localPublication?.conflict)===Boolean(mapping.localPublication)&&
    Boolean(publicCorrection?.publish)===Boolean(mapping.publicCorrection)&&
    Boolean(publicDisclosure?.publish||publicDisclosure?.file&&publicDisclosure.resolutions.public&&publicDisclosure.resolutions.hearing)
      ===Boolean(mapping.publicDisclosure),
  '/fieldNegotiation','现场处置与映射不符');
  const proofCount=field?identityRule.sources.length:2;
  check(proofCount>0&&identityRule.proof.length===proofCount&&identityRule.sources.length===proofCount&&
    new Set(identityRule.proof.map(fact=>facts.get(fact)?.source)).size===proofCount&&
    identityRule.proof.every(fact=>facts.get(fact)?.kind==='fact'&&identityRule.sources.includes(facts.get(fact).source)),
  '/identityRule','身份材料缺独立来源绑定');

  const layouts={}, projections={}, actorLayouts=new Map();
  const provenance=new Map();
  if(undertaking&&!subjectAgreement&&!pledge) provenance.set(undertaking.signer,facts.get(undertaking.receiptFact).source);
  if(linked) provenance.set(undertaking.priorSignature.signer,undertaking.priorSignature.evidenceSource);
  if(protectedReview) for(const record of [...protectedReview.materials,...protectedStages.map(({name})=>protectedReview[name])])
    provenance.set(record.target,record.source);
  if(relief) {
    provenance.set(relief.dispatcher,facts.get(relief.dispatchFact).source);
    provenance.set(relief.postTarget,facts.get(relief.onPostFact).source);
  }
  const entities=source.nodes.flatMap(({id:at})=>source.hotspots[at].flatMap((p,index)=>{
    if(!p.actions.some(actionId=>sourceActions.has(actionId))) return [];
    const {id:ref,label,portraitKind,dialogue,confirmedLabel,u,v,kind}=p;
    const local=targetId(ref);
    layouts[id(ref)]='/hotspots/'+at+'/'+index;
    if(field) {
      projections[id(at)+':'+local]=ref;
      if(field.aliases?.[ref]) {
        check(actorOrigins.get(field.aliases[ref])===at,'/hotspots/'+at+'/'+index,'别名须来自实际人物原场');
        actorLayouts.set(local,[{at:id(at),label,u,v}]);
        return [];
      }
    }
    return [{id:local,at:id(actorOrigins.get(ref)??at),label,u,v,kind:(dialogue&&!field?.groups?.[ref]||pledge&&local===undertaking.signer)?'person':'object',visualKind:kind,
      ...(portraitKind?{portraitKind}:{}),...(confirmedLabel?{confirmedLabel}:{}),
      ...(questions.has(ref)?{testimony:questions.get(ref)}:{}),...(observations.has(ref)?{records:observations.get(ref)}:{}),
      ...(checks.has(ref)?{checks:checks.get(ref)}:{}),
      ...(readings.has(local)?{reading:readings.get(local)}:{}),
      ...(ref===subject?{summoned:true}:{}),
      ...(provenance.has(id(ref))?{evidenceSource:provenance.get(id(ref))}:{})}];
  }));
  entities.push(...attendance.values());
  if(reviewEscort) {
    const person=entities.find(e=>e.id===reviewEscort.actor);
    check(person?.at===localHandoff.reviewBasis.inputs[0].at,reviewEscort.source.actor,'同行人初始地点与原邀约不符');
    person.kind='person';
  }
  if(departure?.handler) {
    const handler=entities.find(row=>row.id===departure.handler);
    check(handler,departure.source.handler,'办理人缺原现场热点');
    handler.kind='person';
  }
  for(const {entity,existing,origin} of departure?.actors??[]) {
    const previous=entities.find(row=>row.id===entity.id);
    check(existing?previous?.at===(origin??entity.at):!previous,departure.source.hotspot,'退场或陪同参与者与原现场冲突');
    if(existing) Object.assign(previous,{kind:'person',at:entity.at});
    else entities.push(entity);
  }
  const anchors=Object.entries(field?.groups??{}).map(([ref,people])=>{
    const anchor=entities.find(row=>row.id===id(ref));
    check(anchor?.kind==='object'&&people.every(actor=>actorOrigins.has(actor)&&id(actorOrigins.get(actor))===anchor.at),
      '/hotspots/'+ref,'合用热点的人物原场不符');
    for(const actor of people) if(!entities.some(row=>row.id===id(actor))) {
      const speaker=investigation.investigationSpeakers[actor];
      check(speaker?.label,'/actors/'+actor,'无独立热点的人物缺原称谓');
      entities.push({id:id(actor),at:anchor.at,label:speaker.label,u:anchor.u,v:anchor.v,kind:'person'});
    }
    return {id:anchor.id,actors:people.map(id)};
  });
  if(departure?.anchorRule) anchors.push(departure.anchorRule);
  const links=source.edges.map(({id:ref,from,to,cost,label},index)=>{
    const points=source.hotspots[from].filter(point=>point.actions.includes(ref));
    check(points.length===1,'/edges/'+index,'缺唯一移动热点');
    const [point]=points;
    const runtimeId='move:'+id(ref);
    mappedEdges[runtimeId]={id:ref,path:'/edges/'+index,hotspot:'/hotspots/'+from+'/'+source.hotspots[from].indexOf(point)};
    if(field) {
      layouts[id(point.id)]=mappedEdges[runtimeId].hotspot;
      projections[id(from)+':'+id(point.id)]=point.id;
    }
    choices[runtimeId]={label};
    check(point.id!==ref||point.label===source.nodes.find(node=>node.id===to)?.label,
      mappedEdges[runtimeId].hotspot,'移动热点须有唯一标识或沿用目的地称谓');
    return {id:id(ref),from:id(from),to:id(to),cost,u:point.u,v:point.v,
      ...(point.id===ref?{}:{hotspot:{id:id(point.id),label:point.label}})};
  });
  const escort=reviewEscort??departure?.escort;
  const routes=escort?links.map(({id,from,to},index)=>{
    const {actor,fact,source}=escort;
    mappedEdges['move:'+id].escort={worldRule:'/world/fieldwork/routes/'+index,invite:source.invite,
      actor:source.actor,from:mappedEdges['move:'+id].path+'/from',to:mappedEdges['move:'+id].path+'/to'};
    return {id,moves:[{actor,from,to,requires:[fact],...(reviewEscort?{excludes:reviewEscort.excludes}:{}),escort:true}]};
  }):[];
  const arrival=mapping.localPublication?.arrival;
  if(arrival!==undefined) {
    const index=source.edges.findIndex(edge=>edge.id===arrival?.edgeId);
    const edge=links[index], path=index<0?'/edges':('/edges/'+index);
    check(edge?.from===localPublication.conflict.at&&edge.to===localPublication.at&&
      arrival.materialId===localPublication.materialId,path,'发布投递须对应原来路、现场和本批资料');
    localPublication.arrival={edgeId:edge.id,materialId:arrival.materialId};
    mappedEdges['move:'+edge.id].worldRule='/world/localPublication/arrival';
  }
  const speakers=Object.fromEntries(Object.entries(investigation.investigationSpeakers).map(([ref,speaker])=>
    [id(ref),{...speaker,...(speaker.anchorId?{anchorId:targetId(speaker.anchorId)}:{})}]));
  // These fixed inputs already use valid evidence IDs, including inside board links.
  check(source.evidence.every(fact=>id(fact.id)===fact.id),'/evidence','证据标识须与案卷引用一致');
  const suffix=deliverySample?'-allocation-delivery':allocationOnly?'-allocation-witness':siteOnly?'-site-trial':pledgeOnly?'-pledge-witness':protectionOnly?'-protection-witness':partial?'-obligation-partial':materialWitness?'-material-check-witness':
    arrival?'-publication-comparison':passage?.fieldChecks?'-field-passage-comparison':'-comparison';
  const packId=source.id+suffix;
  const weight=source.scoringPolicy.pointsPerUnit;
  const fieldwork=field?{topics,...(!obligation||actors.length||relocations.length?{
    actors:[...actors.map(actor=>({id:id(actor.id),layouts:actorLayouts.get(id(actor.id))??[],
      ...(actor.visibleIf?{visibleWith:actor.visibleIf.map(id)}:{})})),...(departure?.actors.map(({actor})=>actor)??[]),
      ...(reviewEscort?[{id:reviewEscort.actor,layouts:[]}]:[])],
    routes,anchors,relocations,
  }:{})}:null;
  const pack={
    id:packId,configId:packId,version:packId+'-'+(mapping.version??1),profile:source.profile,title:source.title,regionId:source.regionId,
    ...(typeof source.publicTitle==='string'&&source.publicTitle.trim()?{publicTitle:source.publicTitle}:{}),
    start:id(source.start),settlement:id(source.settlement),timeLimit:source.timeLimit,
    nodes:[...source.nodes.map(node=>({...node,id:id(node.id)})),...(departure?.destination?[departure.destination]:[])],
    evaluation:{ordinary:source.scoringPolicy.base.other,optimal:source.scoringPolicy.base.optimal,
      parTime:source.parTime,timeWeight:weight,
      ...(optimalOffers.length?{best:{basis:'voluntary',
        ...(optimalOffers.length===1?{offer:optimalOffers[0]}:{offers:optimalOffers}),timeWeight:weight}}:{})},
    world:{entities,links,inventory,...(undertaking?{undertaking}:{}),...(relief?{relief}:{}),
      ...(transfer?{transfer}:{}),refusals,negotiation:{offers,...(identity?{identity}:{}),...(materialInputs?{materialChecks}:{})},
      ...(fieldwork?{fieldwork}:{}),...(obligation?{obligations:[obligation]}:{}),
      ...(witnessProtection?{witnessProtection}:{}),
      ...(passage?{localPassage:passage}:{}),
      ...(localHandoff?{localHandoff}:{}),
      ...(fieldTrial?{fieldTrial}:{}),
      ...(allocation?{allocation:allocation.rule}:{}),
      ...(subjectTestimony?{subjectTestimony}:{}),
      ...(privateReview?{privateReview}:{}),
      ...(protectedReview?{protectedReview}:{}),
      ...(continuityCheck?{continuityCheck}:{}),
      ...(witnessedCustody?{witnessedCustody}:{}),
      ...(carriedReturn?{carriedReturn}:{}),
      ...(localPublication?{localPublication}:{}),
      ...(publicCorrection?{publicCorrection}:{}),
      ...(publicDisclosure?{publicDisclosure}:{}),
      ...(accountability?{accountability}:{}),
      ...(summoningSource?{summoningSource}:{}),
      identitySources:identityRule.sources.length,identityProof:identityRule.proof.map(id),
      facts:source.evidence.map(fact=>({...fact,...(identityRule.proof.includes(fact.id)?{identifies:id(subject)}:{})})),
      returnSites:noSettlement?[]:[{at:id(returnRule.position),policy:'voluntary'}]},
    story:{intro:source.intro,choices,nodes:scenes,speakers,receipts,endings,
      investigation:Object.fromEntries(investigationKeys.map(key=>[key,investigation[key]]))},
  };
  const localOnly=allocation||pledge||witnessProtection||linked||subjectTestimony||protectedReview||privateReview||accountability||reliefSource||partial||materialWitness||checkSpec||witnessedCustody||continuityCheck||fieldTrial||publicDisclosure||fixedOfferActions||settlementAction||initialBindingSource||arrangementSource||departure||
    localHandoff?.dispatchAt!==undefined||localHandoff?.kind==='hotspot'||localHandoff?.reviewBasis||
    passage?.completionTarget!==undefined||optimalOffers.length>1;
  const sourceMap={kind:partial?'partial-obligation-witness':materialWitness||noSettlement||deliverySample?mapping.scope:'isolated-comparison',row,cells:mapping.cells,
    source:{file:candidate.file,sha256:candidate.sha256,version:source.version,id:source.id,configId:source.configId},
    target:localOnly?{caseId:packId}:{caseId:packId,selector:'case='+packId},
    actions:mappedActions,edges:mappedEdges,layouts,
    ...(reliefSource?{reliefVerification:reliefSource}:{}),
    ...(accountability?{accountability:accountabilitySource}:{}),
    locations:Object.fromEntries(source.nodes.map((node,index)=>[id(node.id),'/nodes/'+index])),
    identity:'/identityRule',speakers:'/investigation/investigationSpeakers',
    investigation:Object.fromEntries(investigationKeys.map(key=>[key,'/investigation/'+key])),
    agreements:Object.fromEntries([...compiledAgreements].map(([sourceId,{offer}])=>
      [offer.id,'/fieldNegotiation/agreements/'+sourceId])),
    ...(comparisonChain?{comparisonChain}:{}),
    ...(localHandoffSource?{localHandoff:localHandoffSource}:{}),
    ...(fieldTrial?{fieldTrial:trialSource}:{}),
    ...(allocation?{allocation:{id:'/fieldNegotiation/dispute/id'}}:{}),
    ...(subjectTestimony?{subjectTestimony:testimonySource}:{}),
    ...(privateReview?{privateReview:privateReviewSource}:{}),
    ...(continuityCheck?{continuityCheck:continuitySource}:{}),
    ...(witnessedCustody?{witnessedCustody:custodySource}:{}),
    ...(contractSource?{contractSettlement:contractSource}:{}),
    ...(initialBindingSource?{initialBinding:initialBindingSource}:{}),
    ...(arrangementSource?{arrangement:arrangementSource}:{}),
    ...(departure?{departure:{...departure.source,destination:departure.relocation.to,
      ...(departure.escort?{escort:departure.escort.source}:{})}}:{}),
    ...(field?{projections,actors:Object.fromEntries(actors.map(({id},i)=>[id,'/actors/'+i])),
      evidence:Object.fromEntries(source.evidence.map(({id},i)=>[id,'/evidence/'+i]))}:{}),
    ...(materialInputs||obligation||mapping.sourceAudit?{
      cards:Object.fromEntries(Object.keys(investigation.investigationCards).map(id=>[id,'/investigation/investigationCards/'+id])),
      relations:Object.fromEntries(investigation.investigationLinks.map(({id},i)=>[id,'/investigation/investigationLinks/'+i])),
    }:{}),
    ...(omitted?{omitted:[omitted]}:{}),
    ...(noSettlement||deliverySample?{rowId:row}:{}),
    ...(materialWitness||noSettlement||deliverySample?{sourcePresent:true,compiledScope:mapping.scope,omitted:witnessOmissions}:{}),
    ...(mapping.draftDifferences?{draftDifferences:mapping.draftDifferences}:{}),
    ...(mapping.sourceReference?{sourceReference:mapping.sourceReference}:{}),
  };
  try {
    if(allocation||pledge||witnessProtection||linked||subjectTestimony||protectedReview||privateReview||accountability||reliefSource||checkSpec||witnessedCustody||continuityCheck||fieldTrial||summoningSource||publicDisclosure||fixedOfferActions||settlementAction||initialBindingSource||arrangementSource||
      localHandoff?.releaseInput||localHandoff?.reviewBasis||localHandoff?.receiverInput) {
      validateCatalogPack(pack);
      const packSha256=digest(pack);
      createSystemExploration(pack,{fixedBinding:{contract:'system-exploration',caseId:pack.id,configId:pack.configId,
        packVersion:pack.version,packSha256,readerVersion:readerVersionForPack(pack),bundleSha256:digest({packSha256,sourceMap})}});
    } else catalogSession(pack);
  } catch(error) { throw new Error(`${row}/world：${error.message}`,{cause:error}); }
  return {pack,sourceMap,registration:localOnly?null:{id:packId,label:pack.publicTitle??pack.title,localPreview:true}};
}

export async function writeCandidateComparisons(root,out,mappings,{ledgerSha256}={}) {
  const outline=await readFile(new URL('../../docs/节点大纲.md',import.meta.url));
  if(sha256(outline)!=='fa10308fb074c27c0a7c84513ab0bdf367568821dfe79c66ac8392753bfa44e8') {
    throw new Error('原表摘要不符：docs/节点大纲.md');
  }
  const ledger=await readFile(new URL('../../docs/story-migration/ledger.json',import.meta.url));
  if(ledgerSha256&&sha256(ledger)!==ledgerSha256) throw new Error('台账摘要不符：docs/story-migration/ledger.json');
  const {rows}=JSON.parse(ledger);
  const comparisons=[];
  for(const [row,mapping] of Object.entries(mappings)) {
    const ledgerRow=rows[row];
    comparisons.push(compileCandidateComparison(await readFile(join(root,ledgerRow.candidate.file)),row,ledgerRow,mapping));
  }
  return emitCandidateComparisons(out,comparisons);
}

export async function emitCandidateComparisons(out,comparisons,{readerVersion}={}) {
  const manifest=[], registration=[], outputs={};
  for(const {pack,sourceMap,registration:entry,supplySources} of comparisons) {
    const path='cases/'+pack.id+'.json';
    const packSha256=digest(pack);
    manifest.push({contract:'system-exploration',caseId:pack.id,configId:pack.configId,packVersion:pack.version,
      packSha256,readerVersion:readerVersion?.(pack)??
        (pack.world.allocation||pack.world.carriedReturn?.mode==='pledged'||pack.world.witnessProtection||pack.world.subjectTestimony||pack.world.protectedReview||pack.world.privateReview||pack.world.accountability||pack.world.relief?.verification||pack.world.negotiation?.materialChecks?.some(rule=>rule.witness||rule.prevention)||pack.world.witnessedCustody||pack.world.continuityCheck||pack.world.fieldTrial||pack.world.summoningSource||
          pack.world.publicDisclosure||pack.world.localHandoff?.dispatchAt!==undefined||pack.world.localHandoff?.reviewBasis||
          pack.world.localHandoff?.kind==='hotspot'||pack.world.localPassage?.completionTarget!==undefined||pack.evaluation?.best?.offers||
          pack.world.obligations?.some(rule=>rule.contractSettlement||rule.initialBinding||rule.arrangement)||
          pack.world.negotiation?.offers?.some(offer=>offer.requiredActions||offer.basisAction)?
          readerVersionForPack(pack):'1'),
      bundleSha256:digest({packSha256,sourceMap}),path,...(supplySources?{supplySources}:{})});
    outputs[path]=pack;
    outputs['source-maps/'+pack.id+'.json']=sourceMap;
    if(entry) registration.push(entry);
  }
  await mkdir(out);
  for(const sub of ['cases','source-maps']) await mkdir(join(out,sub));
  for(const [path,data] of Object.entries({...outputs,'manifest.json':manifest,'comparison-entry.json':registration})) {
    await writeFile(join(out,path),json(data),{flag:'wx'});
  }
  process.stdout.write(json({kind:'isolated-comparison',manifestSha256:digest(manifest),manifest}));
}

export function runCandidateComparison(url,mappings,options) {
  if(!process.argv[1]||pathToFileURL(resolve(process.argv[1])).href!==url) return;
  const [, , root,out]=process.argv;
  if(!root||!out) {
    process.stderr.write(`Usage: ${basename(fileURLToPath(url))} CANDIDATE_DATA NEW_OUTPUT_DIR\n`);
    process.exitCode=1;
    return;
  }
  writeCandidateComparisons(root,out,mappings,options).catch(error=>{
    process.stderr.write(error.message+'\n');
    process.exitCode=1;
  });
}
