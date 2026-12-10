import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {fieldOptions} from '../dist/field-actions.mjs';
import {buildV03Command} from '../dist/v03-adapter.mjs';
import {adaptRuntimeView} from '../dist/v04-route.mjs';

const {WORLD_COMPARISON_SOURCE:source,WORLD_FIXED_CONSUMER:consumerPath}=process.env;
export const comparisonAvailable=output=>Boolean(output&&source&&consumerPath);
export const state=session=>JSON.parse(session.raw).state;
export const choice=(session,id)=>session.view().actions.find(action=>action.id===id);
export function fieldRows(session,targetId) {
  const view=adaptRuntimeView(session.view());
  const target=view.authoredHotspots.find(point=>point.id===targetId);
  return fieldOptions(target,view.actions.filter(action=>target.actions.includes(action.id)),
    session.reviewField().records.filter(record=>record.position===view.position));
}
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const json=async path=>JSON.parse(await readFile(path,'utf8'));
const board=({board})=>({...board,lanes:board.lanes.map(lane=>({prompt:null,...lane}))});

export function submit(session,id,args) {
  const before=session.view();
  return session.submit(buildV03Command(before,choice(session,id)??{id,type:'interact'},args));
}

export function reject(session,id,args) {
  const raw=session.raw;
  const rejected=submit(session,id,args);
  assert.equal(rejected.ok,false,id);
  assert.equal(rejected.session,undefined);
  assert.equal(rejected.scene,undefined);
  assert.equal(session.raw,raw);
}

export async function comparison(output,caseId,{legacyConsumer}={}) {
  const {createFixedCaseConsumer}=await import(pathToFileURL(consumerPath));
  const manifest=await json(join(output,'manifest.json'));
  const binding=manifest.find(row=>row.caseId===caseId);
  const map=await json(join(output,'source-maps',caseId+'.json'));
  const pack=await json(join(output,binding.path));
  const bytes=await readFile(join(source,map.source.file));
  const reference=JSON.parse(bytes);
  assert.equal(hash(bytes),map.source.sha256);
  const original={contract:'legacy-v03',caseId:reference.id,configId:reference.configId,packVersion:reference.version,
    packSha256:map.source.sha256,readerVersion:'1',bundleSha256:null,path:map.source.file};
  const prior=(legacyConsumer??createFixedCaseConsumer)({manifest:[original],readPack:path=>readFile(join(source,path))});
  const candidate=createFixedCaseConsumer({manifest,readPack:path=>readFile(join(output,path))});
  const ids=new Map(Object.entries({...map.actions,...map.edges}).map(([key,value])=>[value.id,key]));
  const id=name=>ids.get(name);
  const seen={actions:new Set(),edges:new Set(),nodes:new Set(),scenes:new Set(),receipts:new Set()};

  async function replay(route,{inspect}={}) {
    let old=await prior.createRun(original,7), run=await candidate.createRun(binding,7);
    for(const name of route) {
      const from=state(run);
      const oldBefore=inspect?old.view():null, before=inspect?run.view():null;
      const was=submit(old,name), now=submit(run,id(name));
      assert(was.ok,name+' legacy '+JSON.stringify(was.reason));
      assert(now.ok,name+' candidate '+JSON.stringify(now.reason));
      old=was.session;
      run=now.session;
      const a=run.view(), b=old.view();
      assert.deepEqual([a.elapsed,a.revision,a.phase,a.position,a.identity.confirmed,state(run).evidence],
        [b.elapsed,b.revision,b.phase,b.position,b.identity.confirmed,state(old).evidence],name);
      assert.deepEqual(board(a.investigation),board(b.investigation),name);
      const legacyBeats=now.scene?.beats.map(beat=>{
        const alias=map.projections?.[from.position+':'+beat.anchorId];
        return alias?{...beat,anchorId:alias}:beat;
      });
      assert.deepEqual(legacyBeats,was.scene?.beats,name);
      if(was.scene?.backdrop) assert.deepEqual(now.scene.backdrop,was.scene.backdrop,name);
      if(a.report) {
        assert.equal(a.elapsed,from.elapsed);
        assert.equal(a.report.score,b.report.breakdown.total);
        assert.deepEqual(a.report.outcome,b.report.outcome);
        assert.deepEqual(a.report.handoverSteps,b.report.handoverSteps);
        reject(run,id(reference.fieldNegotiation.returnRule.actionId));
      }
      if(a.consentReceipt) {
        const {transferRevision,passageRevision,...receipt}=a.consentReceipt;
        if(transferRevision!==undefined) assert.equal(transferRevision,state(run).transaction.revision);
        if(passageRevision!==undefined) assert.equal(passageRevision,state(run).localPassageState.clearance.revision);
        assert.deepEqual(receipt,state(old).confrontation.receipt,name);
      } else assert.deepEqual(a.consentReceipt,state(old).confrontation.receipt,name);
      if(a.consentReceipt&&a.phase==='explore') {
        seen.receipts.add(a.consentReceipt.offerId);
        assert.deepEqual(a.actions.map(({id,cost,requiresConfirmation})=>[id,cost,requiresConfirmation]),
          [[id(reference.fieldNegotiation.returnRule.actionId),0,true]]);
        assert.equal(a.report,null);
      }
      const cold=await candidate.loadSave(run.raw);
      assert.equal(cold.raw,run.raw);
      if(legacyConsumer) {
        const previous=await prior.loadSave(old.raw);
        assert.equal(previous.raw,old.raw);
        old=previous;
        run=cold;
      }
      assert.deepEqual(run.review(a.revision),now.scene??null);
      if(inspect) await inspect({name,from,before,oldBefore,run,old,now,was});
      seen.nodes.add(a.position);
      if(a.phase!=='failed') {
        (Object.hasOwn(map.actions,id(name))?seen.actions:seen.edges).add(name);
        if(now.scene) seen.scenes.add(name);
      }
    }
    return run;
  }

  function checkCoverage() {
    for(const [key,items] of Object.entries({actions:reference.actions,edges:reference.edges,nodes:reference.nodes})) {
      assert.deepEqual(seen[key],new Set(items.map(row=>row.id)));
    }
    assert.deepEqual(seen.scenes,new Set(Object.keys(reference.investigation.investigationBeats)));
    assert.deepEqual(seen.receipts,new Set(Object.keys(reference.fieldNegotiation.agreements)));
  }

  return {candidate,binding,prior,original,reference,pack,map,id,replay,checkCoverage};
}
