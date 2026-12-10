import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {cp,mkdir,mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {compileCandidateComparison} from '../tools/story-migration/candidate-world-comparison.mjs';
import {fieldPassages} from '../tools/story-migration/field-passage-comparison.mjs';
import {digest,json,sha256} from '../tools/story-migration/producer.mjs';

const baseline='db953467f2d030345b399afd16d6c56321f871ea';
const b1='e6e1a54b9553ea341e80f2969c397cb11b488cdc';
const browserRef='2c8f19f93c604f56bf0d7e86a1ba54ac1ef319e3';
const consumerPath='tools/fixed-case/consumer.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const git=(...args)=>execFileSync('/usr/bin/git',['-C',root,...args],{maxBuffer:64*1024*1024,stdio:['ignore','pipe','ignore']});
const readJSON=async path=>JSON.parse(await readFile(path));
const wording=text=>text.trim().split(/\s+/);
const finish='agree send';
const triumphReady='do-id-a do-id-b go-0-1 do-window go-1-2';
const uprisingReady='do-id-b do-main go-0-1 do-id-a do-backup go-1-2';
const plans=[
  {row:'triumph.r10',caseId:'triumph-r10-field-passage-comparison',checkpoint:'do-leave',lastCheck:'do-side',
    main:wording(`do-id-a do-id-b go-0-2 identify open go-2-1 do-window go-1-2 do-side do-leave ${finish}`),
    alternate:wording(`${triumphReady} identify open do-side do-leave ${finish}`),
    missing:wording(`${triumphReady} identify open`),unopened:wording(`${triumphReady} do-side identify`),
    refusal:wording('do-id-a do-id-b go-0-2 identify open do-refusal0'),refusedAt:6,
    result:[12,11,100],alternateResult:[11,10,102],afterRepair:9,mainRevisions:[9,7],alternateRevisions:[8,4]},
  {row:'uprising.r10',caseId:'uprising-r10-field-passage-comparison',checkpoint:'do-escape',lastCheck:'do-sign',
    main:wording(`go-0-1 do-id-a go-1-0 do-id-b go-0-2 identify open go-2-0 do-main go-0-1 do-backup go-1-2 do-sign do-escape ${finish}`),
    alternate:wording(`${uprisingReady} identify open do-sign do-escape ${finish}`),
    missing:wording(`${uprisingReady} identify open`),unopened:wording(`${uprisingReady} do-sign identify`),
    refusal:wording('go-0-1 do-id-a go-1-0 do-id-b go-0-2 identify open do-refusal0'),refusedAt:8,
    result:[16,15,92],alternateResult:[12,11,100],afterRepair:10,mainRevisions:[9,11,13],alternateRevisions:[2,5,9]},
];
const oldWorldPlans=[
  {id:'royal-mandate-r09-comparison',actions:wording('do-id-b do-supply go-0-1 do-id-a do-truth go-1-2 identify open do-movement do-verify do-escape agree send'),
    compared:10,cleared:11,result:[13,12,98]},
  {id:'war-r09-comparison',actions:wording('do-id-a go-0-1 do-id-b do-war go-1-2 identify open do-mage do-match do-divert do-escape agree send'),
    compared:9,cooperation:10,cleared:11,result:[13,12,98]},
];
const outcome=run=>[run.view().revision,run.view().elapsed,run.view().report?.score??null];
const fromGit=async(dir,ref,paths)=>{
  await mkdir(dir);
  execFileSync('/usr/bin/tar',['-xf','-','-C',dir],{input:git('archive',ref,...paths)});
};
function compile(directory,name,source,target) {
  execFileSync(process.execPath,[join(directory,'tools','story-migration',name),source,target]);
}
async function sameOutput(left,right) {
  const files=await readdir(left,{recursive:true});
  assert.deepEqual(files.sort(),(await readdir(right,{recursive:true})).sort());
  for(const path of files.filter(path=>path.endsWith('.json'))) assert.deepEqual(await readFile(join(left,path)),await readFile(join(right,path)),path);
}

async function fixedReader(dir,bytes) {
  await mkdir(join(dir,'tools','fixed-case'),{recursive:true});
  await writeFile(join(dir,consumerPath),bytes,{flag:'wx'});
  return (await import(pathToFileURL(join(dir,consumerPath)))).createFixedCaseConsumer;
}

async function audit(source,playwright,temp) {
  const first=join(temp,'first'), second=join(temp,'second');
  for(const out of [first,second]) compile(root,'field-passage-comparison.mjs',source,out);
  await sameOutput(first,second);
  const manifest=await readJSON(join(first,'manifest.json'));
  const entries=await readJSON(join(first,'comparison-entry.json'));
  assert.deepEqual(entries.map(entry=>entry.id),plans.map(plan=>plan.caseId));
  assert(entries.every(entry=>entry.localPreview));

  const previousDir=join(temp,'baseline'), worldDir=join(temp,'world'), legacyDir=join(temp,'legacy');
  await fromGit(previousDir,baseline,['dist','tools/story-migration','docs/节点大纲.md','docs/story-migration/ledger.json']);
  await fromGit(legacyDir,b1,['dist','tools/fixed-case']);
  const worldRef=process.env.PASSAGE_WORLD_COMMIT;
  if(worldRef) {
    assert.equal(git('diff','--name-only',worldRef,'--','dist','tools/story-migration').toString(),'');
    await fromGit(worldDir,worldRef,['dist']);
  } else {
    await mkdir(worldDir);
    await cp(join(root,'dist'),join(worldDir,'dist'),{recursive:true,filter:path=>!path.split('/').at(-1).startsWith('._')});
  }
  const bytes=await readFile(join(legacyDir,consumerPath));
  const legacyConsumer=(await import(pathToFileURL(join(legacyDir,consumerPath)))).createFixedCaseConsumer;
  const earlierWorld=await fixedReader(previousDir,bytes), worldConsumer=await fixedReader(worldDir,bytes);
  process.env.WORLD_COMPARISON_SOURCE=source;
  process.env.WORLD_FIXED_CONSUMER=join(worldDir,consumerPath);
  const {choice,comparison,reject,state,submit}=await import('./candidate-world-comparison-qa.mjs');
  const next=(run,id,args)=>{
    const step=submit(run,id,args);
    assert(step.ok,id+' '+JSON.stringify(step.reason));
    return step.session;
  };
  const results=[];
  const readPack=path=>readFile(join(first,path));
  const {rows}=await readJSON(join(root,'docs/story-migration/ledger.json'));

  for(const plan of plans) {
    const qa=await comparison(first,plan.caseId,{legacyConsumer});
    const {candidate,prior,original,binding,reference,map,pack,id,replay}=qa;
    const mixed=worldConsumer({manifest:[original,...manifest],readPack:path=>path===original.path?readFile(join(source,path)):readPack(path)});
    const clearId=id(plan.checkpoint), result=pack.world.localPassage.resultFact;
    const checks=pack.world.localPassage.fieldChecks;
    assert.equal(binding.bundleSha256,digest({packSha256:binding.packSha256,sourceMap:map}));
    const origin=path=>path.split('/').slice(1).reduce((value,key)=>value[key],reference);
    const pointers=map.actions[clearId].fieldChecks;
    assert.deepEqual(checks.map(check=>check.fact),origin(map.actions[clearId].requires));
    for(const [i,{actionId,action,evidence,requires}] of pointers.entries()) {
      const originalAction=origin(action), fact=origin(evidence);
      assert.deepEqual(checks[i],{actionId,at:originalAction.at,target:originalAction.target,fact:fact.id});
      assert.equal(fact.id,origin(requires));
      assert.equal(fact.source,originalAction.target);
    }
    function verifyClearance(run,before,revisions) {
      const view=run.view(), {clearance,blockers}=state(run).localPassageState;
      assert.deepEqual([before.position,view.position,view.elapsed],['site2','site2',before.elapsed+1]);
      assert.deepEqual(clearance.fieldCheckRevisions,revisions);
      assert(!Object.hasOwn(clearance,'comparedRevision'));
      assert(Object.values(blockers).every(status=>status==='passed'));
      assert.deepEqual(view.localPassage,{id:clearance.passageId,at:'site2',status:'clear',revision:view.revision});
      assert.deepEqual(state(run).history.at(-1).event,{type:'passage-cleared',target:'subject',variant:clearance.passageId,
        at:'site2',clearance,facts:[result]});
      for(const [i,revision] of revisions.entries()) {
        const step=state(run).history[revision-1], check=checks[i];
        assert.equal(step.id,check.actionId);
        assert.equal(step.args.targetId,check.target);
        assert(step.event.facts.includes(check.fact));
      }
      assert.equal(view.consentReceipt,null);
      assert.equal(view.report,null);
      assert.deepEqual(view.box.items,[]);
    }
    for(const [trace,expected,revisions] of [[plan.main,plan.result,plan.mainRevisions],[plan.alternate,plan.alternateResult,plan.alternateRevisions]]) {
      const done=await replay(trace,{inspect:async({name,run,old,before})=>{
        if(name===plan.checkpoint) {
          verifyClearance(run,before,revisions);
          reject(run,id('send'));
          reject(old,'send');
          assert.deepEqual((await candidate.loadSave(run.raw)).reviewField(),run.reviewField());
          assert.equal((await mixed.loadSave(old.raw)).raw,old.raw);
          const forged=JSON.parse(run.raw), otherRealRevision=1;
          forged.state.localPassageState.clearance.fieldCheckRevisions[0]=otherRealRevision;
          forged.state.history.at(-1).event.clearance.fieldCheckRevisions[0]=otherRealRevision;
          await assert.rejects(candidate.loadSave(JSON.stringify(forged)),{code:'invalid-save-state'});
        }
        if(name==='agree') {
          assert.equal(run.view().consentReceipt.passageRevision,run.view().revision-1);
          assert.equal(run.view().report,null);
          reject(run,id('send'),{targetId:'wrong-recipient'});
          reject(old,'send',{targetId:'wrong-recipient'});
        }
        if(name==='send') {
          await assert.rejects(candidate.loadSave(old.raw),{code:'pack-not-registered'});
          await assert.rejects(prior.loadSave(run.raw),{code:'pack-not-registered'});
          reject(old,'send');
        }
      }});
      assert.deepEqual(outcome(done),expected);
    }
    const unopened=await replay(plan.unopened,{inspect:({name,old})=>{
      if(name==='identify') assert.equal(submit(old,plan.checkpoint).reason?.code,'unavailable');
    }});
    assert(!choice(unopened,clearId));
    reject(unopened,clearId);
    const missing=await replay(plan.missing,{inspect:({name,old})=>{
      if(name==='open') assert.equal(submit(old,plan.checkpoint).reason?.code,'evidenceRequired');
    }});
    assert.equal(choice(missing,clearId).enabled,false);
    reject(missing,clearId);
    const fabricated=JSON.parse(missing.raw);
    fabricated.state.evidence.push(result);
    await assert.rejects(candidate.loadSave(JSON.stringify(fabricated)),{code:'invalid-save-state'});
    const ready=next(await candidate.loadSave(missing.raw),id(plan.lastCheck));
    const repaired=next(ready,clearId);
    verifyClearance(repaired,ready.view(),plan.alternateRevisions);
    assert.deepEqual(outcome(repaired),[plan.afterRepair,plan.afterRepair,null]);
    const refused=await replay(plan.refusal,{inspect:({name,old})=>{
      if(name==='do-refusal0') for(const key of [plan.checkpoint,'agree','send']) reject(old,key);
    }});
    assert.deepEqual(outcome(refused),[plan.refusedAt,plan.refusedAt,null]);
    assert.equal(refused.view().evidence.find(fact=>fact.id==='refusal0').kind,'claim');
    for(const key of [clearId,id('agree'),id('send')]) reject(refused,key);
    assert.equal(refused.view().consentReceipt,null);

    const brokenSource=structuredClone(reference);
    const claim=brokenSource.evidence.find(fact=>fact.id===checks[0].fact);
    claim.kind='claim';
    const changed=Buffer.from(json(brokenSource)), changedSha=sha256(changed), ledger=rows[plan.row];
    assert.throws(()=>compileCandidateComparison(changed,plan.row,{...ledger,candidate:{...ledger.candidate,sha256:changedSha}},
      {...fieldPassages[plan.row],sha256:changedSha}),/通行依据须为原勘验热点直接取得的事实/);
    const mapping=fieldPassages[plan.row];
    const originalBytes=await readFile(join(source,original.path));
    assert.throws(()=>compileCandidateComparison(originalBytes,plan.row,ledger,
      {...mapping,passage:{...mapping.passage,fieldChecks:mapping.passage.fieldChecks.toReversed()}}),/唯一取得该事实/);
    for(const corrupt of [checks=>{checks[0].at='end';},checks=>{checks[0].target='subject';},checks=>{checks.push(checks[0]);}]) {
      const badPack=structuredClone(pack);
      corrupt(badPack.world.localPassage.fieldChecks);
      const raw=Buffer.from(json(badPack)), mutated={...binding,packSha256:sha256(raw)};
      await assert.rejects(worldConsumer({manifest:[mutated],readPack:()=>raw}).createRun(mutated,7),{code:'invalid-pack'});
    }
    const withoutScenes=Buffer.from(json({...pack,story:{...pack.story,nodes:[]}}));
    const silentBinding={...binding,packSha256:sha256(withoutScenes)};
    const silentReader=worldConsumer({manifest:[silentBinding],readPack:()=>withoutScenes});
    let silent=await silentReader.createRun(silentBinding,7);
    for(const name of plan.alternate.slice(0,-2)) {
      const before=silent.view();
      silent=next(silent,id(name));
      if(name===plan.checkpoint) verifyClearance(silent,before,plan.alternateRevisions);
    }
    assert.equal(silent.review(silent.view().revision),null);
    results.push({row:plan.row,main:plan.result,alternate:plan.alternateResult,fieldCheckRevisions:[plan.mainRevisions,plan.alternateRevisions],
      repairedAt:plan.afterRepair,refusedAt:plan.refusedAt});
    process.stderr.write(`固定双 reader 完成 ${plan.row}\n`);
  }

  const earlierOutput=join(temp,'earlier-output'), rebuilt=join(temp,'regression');
  compile(previousDir,'post-check-passage-comparison.mjs',source,earlierOutput);
  compile(root,'post-check-passage-comparison.mjs',source,rebuilt);
  await sameOutput(earlierOutput,rebuilt);
  const oldManifest=await readJSON(join(earlierOutput,'manifest.json'));
  const oldReadPack=path=>readFile(join(earlierOutput,path));
  const previous=earlierWorld({manifest:oldManifest,readPack:oldReadPack});
  const current=worldConsumer({manifest:oldManifest,readPack:oldReadPack});
  const regressions=[];
  for(const plan of oldWorldPlans) {
    const binding=oldManifest.find(row=>row.caseId===plan.id);
    const map=await readJSON(join(earlierOutput,'source-maps',plan.id+'.json'));
    const keys=new Map(Object.entries({...map.actions,...map.edges}).map(([id,action])=>[action.id,id]));
    let run=await previous.createRun(binding,7), cold;
    for(const name of plan.actions) {
      run=next(run,keys.get(name));
      if(cold) cold=next(cold,keys.get(name));
      if(run.view().revision>=plan.compared) {
        if(cold) assert.equal(cold.raw,run.raw);
        cold=await current.loadSave(run.raw);
        assert.equal(cold.raw,run.raw);
        assert.deepEqual(cold.view(),run.view());
        assert.deepEqual(cold.reviewField(),run.reviewField());
      }
      if(run.view().revision===plan.cleared) {
        const {clearance}=state(cold).localPassageState;
        assert.equal(clearance.comparedRevision,plan.compared);
        assert.equal(clearance.cooperationRevision,plan.cooperation);
        assert(!Object.hasOwn(clearance,'fieldCheckRevisions'));
      }
    }
    assert.deepEqual(outcome(cold),plan.result);
    regressions.push({caseId:plan.id,compared:plan.compared,cooperation:plan.cooperation,cleared:plan.cleared,result:plan.result});
  }

  const browserPath='test/regular-two-browser.mjs';
  await mkdir(join(worldDir,'test'));
  await mkdir(join(worldDir,'tools','story-migration'));
  await writeFile(join(worldDir,browserPath),git('show',browserRef+':'+browserPath));
  await cp(join(root,'tools/story-migration/producer.mjs'),join(worldDir,'tools/story-migration/producer.mjs'));
  const {browserAudit}=await import(pathToFileURL(join(worldDir,browserPath)));
  const browser=await browserAudit(playwright,join(worldDir,'dist'),first,manifest,entries,plans,worldConsumer);
  assert.equal(browser.results.length,2);
  return {manifestSha256:digest(manifest),results,regressions,browser,officialEntries:0};
}

const [source,playwright]=process.argv.slice(2);
assert(source&&playwright,'Usage: field-passage-qa.mjs CANDIDATE_DATA PLAYWRIGHT_MODULE');
const temp=await mkdtemp(join(tmpdir(),'field-passage-qa-'));
try { process.stdout.write(json(await audit(resolve(source),resolve(playwright),temp))); }
finally { await rm(temp,{recursive:true,force:true}); }
