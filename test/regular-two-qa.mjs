import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdir,mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {digest,json,sha256} from '../tools/story-migration/producer.mjs';
import {browserAudit} from './regular-two-browser.mjs';

const base='db953467f2d030345b399afd16d6c56321f871ea';
const legacy='e6e1a54b9553ea341e80f2969c397cb11b488cdc';
const ledgerRef='856df90058feb33eceac18013d6f4c0d341e4d79';
const consumerPath='tools/fixed-case/consumer.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const git=(...args)=>execFileSync('/usr/bin/git',['-C',root,...args],{maxBuffer:64*1024*1024,stdio:['ignore','pipe','ignore']});
const words=text=>text.trim().split(/\s+/);
const uprising=words(`go-0-1 do-id-a go-1-0 do-id-b go-0-2 identify open go-2-1 do-chip go-1-0 do-trap go-0-2
  do-quiet do-verify agree send`);
const triumph=words(`act_ask_scrip_inquiry act_inspect_scrip_number e-pawn-archive act_inspect_spoils_registry
  act_inspect_portable_rule e-archive-guild act_inspect_fief_ban act_inspect_fair_table e-guild-pawn act_identify_hero
  act_talk_hero act_settle_hero_spoils_trade act_confirm_trade_hero act_repatriate_hero`);
const plans=[
  {row:'uprising.r08',caseId:'uprising-r08-comparison',main:uprising,result:[16,15,92],checkpoint:'do-verify',
    counts:[11,6,9],pack:'be6c6bb07552fa452a06e8f2c014793a8c2108664928ccc079ad17760a66438a',
    map:'1194647b8daf1f4d556d0da37e2156aaab77560e4588da49f2f4f25ec7ce6e58'},
  {row:'triumph.r05',caseId:'triumph-r05-comparison',main:triumph,result:[14,13,88],checkpoint:'act_settle_hero_spoils_trade',
    counts:[14,6,14],pack:'5cb3c46b54f263c8d07a1314c713b831f6601f97bff30bba44ebe5bba69aa825',
    map:'a7a4f79f7c556f38aa16b84da52b09765391f4380b739004c638193100923165'},
];
const outcome=run=>[run.view().revision,run.view().elapsed,run.view().report?.score??null];
const fromGit=async (dir,ref,paths)=>{
  await mkdir(dir);
  execFileSync('/usr/bin/tar',['-xf','-','-C',dir],{input:git('archive',ref,...paths)});
};

async function audit(source,playwright,temp) {
  const first=join(temp,'first'), second=join(temp,'second');
  const ledger=git('show',ledgerRef+':docs/story-migration/ledger.json');
  assert.deepEqual(await readFile(join(root,'docs/story-migration/ledger.json')),ledger);
  assert.deepEqual(await readFile(join(root,'docs/节点大纲.md')),git('show',base+':docs/节点大纲.md'));
  const compiler='tools/story-migration/candidate-world-comparison.mjs';
  assert.deepEqual(await readFile(join(root,compiler)),git('show',base+':'+compiler));
  assert.equal(git('diff','--name-only',base,'--','dist').toString(),'','game runtime must remain pinned');
  for(const target of [first,second]) execFileSync(process.execPath,
    [join(root,'tools/story-migration/regular-two-comparison.mjs'),source,target]);
  const names=await readdir(first,{recursive:true});
  assert.deepEqual(names.sort(),(await readdir(second,{recursive:true})).sort());
  for(const name of names.filter(name=>name.endsWith('.json'))) assert.deepEqual(await readFile(join(first,name)),await readFile(join(second,name)),name);
  const manifestBytes=await readFile(join(first,'manifest.json'));
  assert.equal(sha256(manifestBytes),'fad547232ec473253f762827401d98c9138a83429e05d204bcbb743f7adf97e6');
  const manifest=JSON.parse(manifestBytes), entries=JSON.parse(await readFile(join(first,'comparison-entry.json')));
  assert.deepEqual(entries.map(entry=>entry.id),plans.map(plan=>plan.caseId));
  assert(entries.every(entry=>entry.localPreview));

  const worldDir=join(temp,'world'), oldDir=join(temp,'legacy');
  await fromGit(worldDir,base,['dist']);
  await fromGit(oldDir,legacy,['dist','tools/fixed-case']);
  const originalConsumer=await readFile(join(oldDir,consumerPath));
  await mkdir(join(worldDir,'tools','fixed-case'),{recursive:true});
  await writeFile(join(worldDir,consumerPath),originalConsumer,{flag:'wx'});
  process.env.WORLD_COMPARISON_SOURCE=source;
  process.env.WORLD_FIXED_CONSUMER=join(worldDir,consumerPath);
  const {createFixedCaseConsumer:legacyConsumer}=await import(pathToFileURL(join(oldDir,consumerPath)));
  const {createFixedCaseConsumer:worldConsumer}=await import(pathToFileURL(join(worldDir,consumerPath)));
  const {choice,comparison,reject,state,submit}=await import('./candidate-world-comparison-qa.mjs');
  const readPack=path=>readFile(join(first,path));
  const evidence=[];
  for(const [index,plan] of plans.entries()) {
    const binding=manifest[index];
    assert.equal(binding.caseId,plan.caseId);
    assert.equal(sha256(await readPack(binding.path)),plan.pack);
    const mapBytes=await readPack('source-maps/'+plan.caseId+'.json');
    assert.equal(sha256(mapBytes),plan.map);
    assert.equal(binding.bundleSha256,digest({packSha256:plan.pack,sourceMap:JSON.parse(mapBytes)}));
    const qa=await comparison(first,plan.caseId,{legacyConsumer});
    const {candidate,prior,reference,id}=qa;
    const seen={actions:new Set(),edges:new Set(),scenes:new Set()};
    const replay=(route,{inspect}={})=>qa.replay(route,{inspect:async step=>{
      const {name,now}=step;
      (Object.hasOwn(qa.map.actions,id(name))?seen.actions:seen.edges).add(name);
      if(now.scene) seen.scenes.add(name);
      await inspect?.(step);
    }});
    assert.deepEqual([reference.actions.length,reference.edges.length,Object.keys(reference.investigation.investigationBeats).length],plan.counts);
    const send=reference.fieldNegotiation.returnRule.actionId;
    let checkpoint, legacyCheckpoint, beforeTradeIdentity;
    const run=await replay(plan.main,{inspect:async({name,run,old,before})=>{
      if(name==='e-guild-pawn') beforeTradeIdentity={run,old};
      if(name===plan.checkpoint) {
        assert.equal(run.view().report,null);
        assert.equal(run.view().consentReceipt,null);
        reject(run,id(send));
        reject(old,send);
        checkpoint=await candidate.loadSave(run.raw);
        legacyCheckpoint=await prior.loadSave(old.raw);
        assert.deepEqual(checkpoint.view(),run.view());
        assert.deepEqual(checkpoint.reviewField(),run.reviewField());
        assert.deepEqual(legacyCheckpoint.reviewField(),old.reviewField());
        if(plan.row==='uprising.r08') {
          const event=state(run).history.at(-1);
          assert.deepEqual(event.args.materialIds,['chip','trap']);
          assert.deepEqual([event.event.type,event.event.target,event.event.at,event.event.facts],['compared','subject','site2',['verify']]);
        } else {
          const trade=state(run).transaction;
          assert.deepEqual(trade,{id:'spoils-redemption',source:'military-depot',handler:'hs_exchange_master',recipient:'hs_target_hero',
            at:'reg-pawnshop',revision:12,offer:'spoils-redemption',payment:{kind:'allocation',warrant:'doc_spoils_registry',assets:['redeemed-portable-receipt']}});
          assert.equal(state(run).history.at(-1).event.type,'transferred');
          assert(run.view().evidence.some(fact=>fact.id==='rec_redeemed_spoils_receipt'&&fact.source==='pawnshop-clearing-master'));
          assert.deepEqual(run.view().box,before.box);
          assert(!Object.hasOwn(state(run),'wallet'));
        }
      }
      if(run.view().consentReceipt&&run.view().phase==='explore') {
        reject(run,id(send),{targetId:'wrong-target'});
        reject(old,send,{targetId:'wrong-target'});
      }
      if(name===send) {
        assert.equal((await prior.loadSave(old.raw)).raw,old.raw);
        await assert.rejects(candidate.loadSave(old.raw),{code:'pack-not-registered'});
        await assert.rejects(prior.loadSave(run.raw),{code:'pack-not-registered'});
        reject(old,send);
      }
    }});
    assert.deepEqual(outcome(run),plan.result);
    if(plan.row==='uprising.r08') {
      let oldOffline;
      const offline=await replay(uprising.slice(0,12),{inspect:({old})=>{oldOffline=old;}});
      assert.equal(choice(offline,id('do-verify')).enabled,false);
      reject(offline,id('do-verify'));
      reject(oldOffline,'do-verify');
      const prepared=await replay(uprising.slice(0,13));
      assert(choice(prepared,id('do-verify')).enabled);
      reject(prepared,id('do-verify'),{materialIds:['chip','chip']});
      let legacyRefusal;
      const refused=await replay(words('do-id-b go-0-1 do-id-a go-1-2 identify open do-refusal0'),
        {inspect:({old})=>{legacyRefusal=old;}});
      const cold=await candidate.loadSave(refused.raw);
      assert.deepEqual(outcome(cold),[7,7,null]);
      assert.equal(cold.view().phase,'explore');
      assert.equal(cold.view().consentReceipt,null);
      assert.equal(cold.view().evidence.find(fact=>fact.id==='refusal0').kind,'claim');
      const old=await prior.loadSave(legacyRefusal.raw);
      for(const name of ['do-quiet','do-verify','agree',send]) {
        reject(cold,id(name));
        reject(old,name);
      }
    } else {
      const tradeId=id(plan.checkpoint);
      let oldWithoutPrice;
      const missing=await replay(triumph.slice(0,11).filter(name=>name!=='act_inspect_fair_table'),
        {inspect:({old})=>{oldWithoutPrice=old;}});
      assert.equal(choice(missing,tradeId).enabled,false);
      reject(missing,tradeId);
      reject(oldWithoutPrice,plan.checkpoint);
      const ready=await replay(triumph.slice(0,11));
      reject(ready,tradeId,{recipientId:'hs_front_clerk'});
      for(const [before,key,returnId] of [[beforeTradeIdentity.run,tradeId,id(send)],[beforeTradeIdentity.old,plan.checkpoint,send]]) {
        assert.equal(before.view().identity.confirmed,false);
        const paid=submit(before,key);
        assert(paid.ok,key);
        assert.equal(paid.session.view().identity.confirmed,false);
        assert.equal(paid.session.view().report,null);
        reject(paid.session,returnId);
      }
      reject(checkpoint,tradeId);
      reject(legacyCheckpoint,plan.checkpoint);
      const forged=JSON.parse(checkpoint.raw);
      forged.state.transaction.recipient='hs_front_clerk';
      await assert.rejects(candidate.loadSave(JSON.stringify(forged)),{code:'invalid-save-state'});
      const refusals=['act_hide_limit_urge_hero','act_lowball_press_hero'];
      const recovered=await replay([...triumph.slice(0,11),...refusals,...triumph.slice(11)],{inspect:async({name,run,old})=>{
        if(refusals.includes(name)) {
          assert.equal(run.view().consentReceipt,null);
          reject(await candidate.loadSave(run.raw),id(send));
          reject(await prior.loadSave(old.raw),send);
        }
      }});
      assert.deepEqual(outcome(recovered),[16,15,84]);
    }
    evidence.push({row:plan.row,seed:7,declared:{actions:plan.counts[0],edges:plan.counts[1],scenes:plan.counts[2]},
      executed:Object.fromEntries(Object.entries(seen).map(([key,values])=>[key,values.size])),
      result:outcome(run),coldCheckpoint:checkpoint.view().revision});
    process.stderr.write(`固定 reader 完成 ${plan.row}\n`);
  }
  const browser=await browserAudit(playwright,join(worldDir,'dist'),first,manifest,entries,plans,worldConsumer);
  assert.equal(browser.results.length,2);
  return {manifestSha256:sha256(manifestBytes),evidence,browser,officialEntries:0};
}

const [source,playwright]=process.argv.slice(2);
assert(source&&playwright,'Usage: regular-two-qa.mjs CANDIDATE_DATA PLAYWRIGHT_MODULE');
const temp=await mkdtemp(join(tmpdir(),'regular-two-qa-'));
try { process.stdout.write(json(await audit(resolve(source),resolve(playwright),temp))); }
finally { await rm(temp,{recursive:true,force:true}); }
