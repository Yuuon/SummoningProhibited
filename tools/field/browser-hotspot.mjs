import assert from 'node:assert/strict';
import {readSample,playRounds} from './browser-departure.mjs';
import {build} from './build.mjs';

// History, receipt and report from the pinned consumer. verify-hotspot
// independently submits all three paths to that consumer, including revisits.
export const expected={
  'despair.r12':{
    readerVersion:'unified-11',
    alternate:'do-id-a go-0-1 do-id-b identify open do-survey go-1-0 do-capacity go-0-1 do-receive agree send',
    primaryHash:'d1426032d74d730768e5418852a85340e9df3a168105989e92b1ca7a05cf0d6a',
    alternateHash:'fcbf23df53790c1c6ff15f4573e78f2e1e2f740da8801adfecaa8d4927e35dbc',
    revisitHash:'35a9f2844b07ce6de17fd513497db7d432afa12825e43b65831ccc8abd0bf693',
  },
  'pursuit.r06':{
    readerVersion:'unified-11',
    alternate:'do-id-a do-id-b go-0-1 identify open do-person do-proof do-transfer agree send',
    primaryHash:'093be7c3eebe4ad12ef131a03e67ff03514ca85a813a296740111f99a02ade39',
    alternateHash:'ad918a3caea5187c1c5ed3d37c7a67753c71edd83d547a10caa26c0255500258',
    revisitHash:'2d56bd33cf2240a1d2ea190248277df4c3374c19e5361679a35155a9a6a1f068',
  },
  'uprising.r04':{
    readerVersion:'unified-13',
    alternate:'do-id-a do-hospital go-0-2 do-receive go-2-1 do-id-b do-road do-trap do-rescue go-1-2 identify open agree send',
    primaryHash:'74e1f276a1d647eb6187c21dac5d1a01e9f07aebd729d270ce722681e948234d',
    alternateHash:'75237396500762995cc3cfcc78cb8790e59a0174b15f32960fc039a05576841a',
    revisitHash:'cf1cc73aece41e3bb234b837106fbe7d1d017d7d36ae958dd42702a2f07eab27',
  },
};

export function revisit(primary) {
  return primary.flatMap(id=>id.startsWith('completeHandoff:')?[id,'move:go-1-0','move:go-0-1']:
    id.startsWith('negotiate:')?[id,...(primary.includes('move:go-1-2')?
      ['move:go-2-1','move:go-1-2']:['move:go-1-0','move:go-0-1'])]:[id]);
}

export function checkStep(f,{event},before) {
  const record=f.localHandoffState.complete;
  if(event.type==='local-handoff-completed') {
    assert(!before.localHandoffState.complete&&!f.consentReceipt&&!f.report);
    assert.deepEqual(event.handoff,record);
    assert.deepEqual([record.at,record.hotspotId,record.revision,record.ruleId,event.facts],
      [before.position,event.target,f.revision,event.variant,[record.sourceFact]]);
    assert.equal(new Set(record.inputs.map(r=>r.target)).size,2);
    for(const {actionId,fact,at,target,revision} of record.inputs) {
      const source=before.history[revision-1];
      assert.deepEqual([source.id,source.args,source.event.type,source.event.target,source.event.at,source.event.facts],
        [actionId,{targetId:target},'researched',target,at,[fact]]);
    }
  } else assert.deepEqual(f.localHandoffState,before.localHandoffState);
  if(event.type==='agreed') {
    assert(!before.consentReceipt&&!f.report);
    assert.deepEqual(f.consentReceipt,{recipientId:f.verified,consent:true,offerId:event.offer,
      elapsed:f.elapsed,revision:f.revision,handoffRevision:record.revision});
    assert.equal(event.handoffRevision,record.revision);
  } else assert.deepEqual(f.consentReceipt,before.consentReceipt);
  if(event.type==='returned') {
    assert.equal(before.consentReceipt.revision,f.revision-1);
    assert.deepEqual(f.report.returnAuthorization,{target:f.verified,kind:'voluntary',consent:true});
  }
}

// Two eligible scripts for two draws. Both must play regardless of order.
export async function pairedRounds({rows,data,routes}) {
  const checks={initial:f=>assert.deepEqual(f.localHandoffState,{complete:null}),step:checkStep};
  const rounds=[];
  const [first,...rest]=rows;
  for(const partner of rest) {
    const pair=[first,partner];
    const files=new Map(pair.map(({binding})=>['/'+binding.path,data.get('/'+binding.path)]));
    const round={...await build({rows:pair,data:files}),routes};
    for(const name of ['primary','alternate','revisit']) rounds.push({round,name,checks});
  }
  return rounds;
}

export function sample(source,audit) {
  const inputs=readSample(source,audit,expected);
  for(const path of inputs.routes.values()) path.revisit=revisit(path.primary);
  return pairedRounds(inputs);
}

if(import.meta.main) {
  const [source,audit,pw,chrome]=process.argv.slice(2);
  assert(source&&audit&&pw&&chrome,'Expected SOURCE_BUILD AUDIT.jsonl PLAYWRIGHT_MODULE CHROME');
  await playRounds(pw,chrome,await sample(source,audit));
}
