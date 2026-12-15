import assert from 'node:assert/strict';
import {readSample,playRounds} from './browser-departure.mjs';
import {build} from './build.mjs';

// Both full-history proofs and the alternate source action IDs come from S at 349f641.
export const expected={
  'triumph.r09':{
    readerVersion:'unified-2',
    alternate:'act_inspect_errata_handwriting e-scribe-archive act_inspect_war_report act_inspect_field_roster e-archive-clinic act_inspect_clinic_register act_inspect_bereaved_verify e-clinic-court act_inspect_eulogy_seal e-court-scribe act_reconcile_rosters act_publish_correction act_identify_hero act_talk_hero act_confirm_correction_hero act_repatriate_hero',
    primaryHash:'9191ccf14d9ef736ec25af73f5ce4fef33680f75f2a481fe6c4bd043288a1a5a',
    alternateHash:'ee9155911afacc7872854bc16112d4e8f86f1bbeb3cc6f69ee80bb5dbe25aad4',
  },
  'reform.r11':{
    readerVersion:'unified-2',
    alternate:'do-id-a do-ticket go-0-1 do-id-b do-clock go-1-2 do-hearing do-public identify open agree send',
    primaryHash:'5cb476d196da866c02dc07d845b1fcb0fab33096540d5bf51e8473f778c43a82',
    alternateHash:'142bd7ec7fab0ff1260a49619270a4c396745304f3363ff51d28cbd87dbb0286',
  },
  'cult.r06':{
    readerVersion:'unified-3',
    alternate:'do-id-a do-order go-0-1 do-id-b do-altar go-1-2 identify open do-cut go-2-1 do-halt go-1-2 do-verify agree send',
    primaryHash:'edef4209af3c10f860933df10be3545c1de5f2f53673daef5c54e180235603c7',
    alternateHash:'be80cba97fb7aa67fb1c4a4eed36020f8cda2b58c358c4028339b67027eabe2f',
  },
  'cult.r11':{
    readerVersion:'unified-3',
    alternate:'do-id-a do-time go-0-1 do-id-b do-command go-1-2 do-protect do-safe do-cut identify open agree send',
    primaryHash:'590ab800a538191f3e9646356f0f2c58f6ba9227bb638c9888784ed3c8591d57',
    alternateHash:'1d71eb7d139edd3aa239ee4eed5da952eb0840517f851b557764106a10875ffb',
  },
};

function initial({world:w,start},b,f) {
  assert.deepEqual([f.position,f.elapsed,f.verified,f.consentReceipt,f.history,f.evidence],[start,0,null,null,[],[]]);
  assert.deepEqual(f.actorPositions,Object.fromEntries(w.entities.filter(e=>e.kind==='person').map(e=>[e.id,e.at])));
  if(w.publicCorrection) assert.deepEqual(f.publicCorrectionState,{reconcile:null,publish:null});
  else {
    const {cut}=w.summoningSource;
    const instanceKey=JSON.stringify([b.contract,b.caseId,b.configId,b.packVersion,b.packSha256,b.readerVersion,
      b.bundleSha256,cut.at,cut.target]);
    assert.deepEqual(f.summoningSourceState,{instanceKey,mode:'active',records:{}});
  }
}

export function checkStep({world:w,settlement},f,{id,args,event},before) {
  const {publicCorrection:c,summoningSource:s,negotiation:{offers:[offer]}}=w;
  const {id:subject,at}=w.entities.find(e=>e.summoned);
  const {revision,publicCorrectionState:correction,summoningSourceState:source}=f;
  const prior=action=>1+before.history.findIndex(e=>e.id===action);
  const edge=w.links.find(l=>l.id===args.edgeId);
  assert.equal(f.elapsed-before.elapsed,event.type==='returned'?0:1);
  assert.equal(f.position,edge?.to??(event.type==='returned'?settlement:before.position));
  assert.deepEqual(f.actorPositions,before.actorPositions);
  if(edge) assert.deepEqual([edge.from,event],[before.position,{type:'moved',target:edge.id}]);
  else assert.equal(w.entities.find(e=>e.id===args.targetId).at,before.position);
  function inputs(step) {
    assert.equal(step.at,before.position);
    return step.inputs.map(input=>{
      const revision=prior(input.actionId);
      assert(revision&&before.evidence.includes(input.fact));
      assert.deepEqual(before.history[revision-1].event.facts,[input.fact]);
      assert.equal(w.facts.find(r=>r.id===input.fact).source,input.source);
      return {...input,revision};
    });
  }
  const [verb]=id.split(':');
  if(c) {
    const key={reconcilePublicRecord:'reconcile',publishPublicCorrection:'publish'}[verb];
    if(key) {
      const step=c[key],{at,target,resultFact,resultSource}=step,recordId=c.recordId;
      const publish=key==='publish';
      const receipt={recordId,at,target,resultFact,resultSource,revision,inputs:inputs(step),
        ...(publish?{reconcileRevision:before.publicCorrectionState.reconcile.revision}:{})};
      assert.deepEqual(args,{targetId:target,recordId});
      assert.deepEqual(correction,{...before.publicCorrectionState,[key]:receipt});
      assert.deepEqual(event,{type:publish?'public-record-corrected':'public-record-reconciled',target,at,
        variant:recordId,correction:receipt,facts:[resultFact]});
    } else assert.deepEqual(correction,before.publicCorrectionState);
  } else {
    const type={confirmSourceProtection:'source-protection-confirmed',cutSummoningSource:'summoning-source-cut',
      verifySummoningSource:'summoning-source-verified'}[verb];
    if(type) {
      const step=verb==='cutSummoningSource'?s.cut:verb==='confirmSourceProtection'?s.protection:
        s.checks.find(r=>r.resultFact===event.variant);
      const {at,target,resultFact,sourceAction}=step,{instanceKey,mode,records}=before.summoningSourceState;
      assert.equal(mode,s.checks.includes(step)?'disconnected':'active');
      const receipt={instanceKey,sourceAction,at,target,resultFact,revision,inputs:inputs(step)};
      assert.deepEqual(args,{targetId:target,sourceInstanceKey:instanceKey});
      assert.deepEqual(source,{instanceKey,mode:step===s.cut?'disconnected':mode,records:{...records,[resultFact]:receipt}});
      assert.deepEqual(event,{type,target,at,variant:resultFact,sourceRecord:receipt,facts:[resultFact]});
    } else assert.deepEqual(source,before.summoningSourceState);
  }
  if(event.type==='agreed') {
    const verify=prior('verify:'+subject),open=prior('negotiate:'+subject);
    assert(!before.consentReceipt&&before.verified===subject&&before.position===at&&verify&&open>verify);
    assert(offer.requires.every(r=>before.evidence.includes(r)));
    if(s) assert(source.mode==='disconnected'&&s.checks.every(r=>source.records[r.resultFact]));
    const basis=c?{publicCorrectionRevision:correction.publish.revision}:{sourceCutRevision:source.records[s.cut.resultFact].revision};
    assert.deepEqual(event,{type:'agreed',target:subject,offer:offer.id,...basis});
    assert.deepEqual(f.consentReceipt,{recipientId:subject,consent:true,offerId:offer.id,elapsed:f.elapsed,revision,...basis});
  } else assert.deepEqual(f.consentReceipt,before.consentReceipt);
  if(event.type==='returned') {
    assert.deepEqual([before.position,before.consentReceipt.revision],[at,revision-1]);
    assert.deepEqual(event,{type:'returned',target:subject,basis:'voluntary',offer:offer.id});
    assert.deepEqual(f.report.returnAuthorization,{target:subject,kind:'voluntary',consent:true});
  } else assert.equal(f.report,null);
}

export async function rounds({rows,data,routes}) {
  const samples=[];
  for(const version of ['unified-2','unified-3']) {
    const pair=rows.filter(r=>r.binding.readerVersion===version);
    assert.equal(pair.length,2);
    const bytes=new Map(pair.map(({binding:{path}})=>['/'+path,data.get('/'+path)]));
    const round={...await build({rows:pair,data:bytes}),routes};
    const checks={
      initial:f=>initial(round.packs.get(f.caseId),pair.find(r=>r.id===f.caseId).binding,f),
      step:(f,last,before)=>checkStep(round.packs.get(f.caseId),f,last,before),
    };
    for(const name of ['primary','alternate']) samples.push({round,name,checks});
  }
  return samples;
}

export const sample=(source,audit)=>rounds(readSample(source,audit,expected));

if(import.meta.main) {
  const [source,audit,pw,chrome]=process.argv.slice(2);
  assert(source&&audit&&pw&&chrome,'Expected SOURCE_BUILD AUDIT.jsonl PLAYWRIGHT_MODULE CHROME');
  await playRounds(pw,chrome,await sample(source,audit));
}
