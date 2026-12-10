import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {buildLegacyManifest,denominators} from '../legacy-batch/sources.mjs';
import {pinnedTree} from '../gap-acceptance/pinned-tree.mjs';
import {verifyPending} from '../gap-acceptance/pending.mjs';
import {auditLedger} from '../story-migration/ledger.mjs';
import {complete,decisions,legacyBrowserRoutes,partial,pins,round} from './evidence.mjs';

const repo = fileURLToPath(new URL('../../',import.meta.url));
const sha256 = bytes=>createHash('sha256').update(bytes).digest('hex');
const digest = /^[0-9a-f]{64}$/;
const trees = new Map();
function tree(commit) {
  if (!trees.has(commit)) trees.set(commit,pinnedTree(repo,commit));
  return trees.get(commit);
}
const read = (commit,path)=>tree(commit).read(path);
const ref = (commit,path)=>({commit,path,sha256:sha256(read(commit,path))});
const readJSON = (commit,path)=>JSON.parse(read(commit,path));
const outlinePath = 'docs/节点大纲.md';
const ledgerPath = 'docs/story-migration/ledger.json';
const oldCheckpoints = {
  'war.r05':'hear-war-rumor 后 rev 1 冷读',
  'war.r08':'既有送还后显式直行至 G01，关内时钟 0 冷续',
  'reform.r04':'原正义入口公开复验至补给页并冷读',
  'reform.r08':'原多疑入口离线回路至补给页并冷读',
  'desire.r04':'两条原本人同意路线至现场送还及冷读',
  'desire.r05':'ask-weigher 后 rev 1 冷读',
  'lost.r04':'试玩池抽数 1 的指定配置，read-route-notice 后 rev 2 冷读。连关只核第四关登记',
};

const runtimeInputs = {
  'war.r05':['7c52b3fc07f71707f036d1f82440251c1629fba3','dist/v04-expedition-case.mjs'],
  'lost.r04':['da3eec4e921479d5687cc8925eabdbb3093f7003','dist/v04-lost-case.mjs'],
  'desire.r05':[pins.roundWorld,'dist/v04-desire-account-runtime-case.mjs'],
};
const boundOuterConsumer = new Set([
  'obligation','six-material-checks','expedition-witness','post-check-passage','post-check-effects','four-regular',
]);

function outlineSources(ledger,bytes,rows) {
  const titles = new Map(ledger.templates.map(({title,id})=>[title,id]));
  const sources = new Map();
  let template;
  for (const [index,line] of bytes.toString('utf8').split(/\r?\n/).entries()) {
    if (line==='## 节点详细') break;
    if (line.startsWith('### ')) template=titles.get(line.slice(4).trim());
    const number = /^\|\s*(\d+)\s*\|/.exec(line)?.[1];
    if (!template || number===undefined) continue;
    const id = template+'.r'+number.padStart(2,'0');
    assert(rows.has(id) && !sources.has(id),id+': original row');
    sources.set(id,{commit:pins.ledger,path:outlinePath,line:index+1,sha256:sha256(line)});
  }
  assert.equal(sources.size,rows.size);
  return sources;
}

function checkedRow(rows,rowId,cells) {
  const row = rows.get(rowId);
  assert(row?.cells===cells && cells,rowId+': original coordinates mismatch');
  return row;
}

function joinWorld(rows,batches,kind) {
  const bindings = new Set();
  const members = new Map([['system',new Set()],['four',new Set()]]);
  for (const batch of batches) {
    const owner = batch.tree??'system';
    const producerPath = batch.producer && 'tools/story-migration/'+batch.producer+'-comparison.mjs';
    const provenance = {
      production:ref(batch.packPath ? pins.pilot : pins[owner],batch.packPath??producerPath),
      arguments:batch.args??[],
      executionCommit:batch.commit,
      witness:ref(batch.recordCommit??batch.commit,batch.path??'docs/story-migration/'+(batch.record??batch.producer)+'-comparison.md'),
      reader:ref(batch.runtime??batch.commit,'dist/system-exploration.mjs'),
      consumerOuter:boundOuterConsumer.has(batch.producer) ? ref(pins.fixedConsumer,'tools/fixed-case/consumer.mjs') : null,
      review:{status:'accepted-at-pinned-source',commit:pins[owner]},
      evidenceStrength:batch.localReport?'limited-local-report':'pinned-scope',
      localReport:batch.localReport??null,
    };
    for (const [rowId,cells,caseId,packSha256,bundleSha256,scope] of batch.rows) {
      const row = checkedRow(rows,rowId,cells);
      assert(['isolated-candidate','running-reference'].includes(row.legacy.status),rowId+': invalid world evidence row');
      assert(digest.test(packSha256) && (bundleSha256===null ? batch.packPath : digest.test(bundleSha256)),rowId+': invalid digest');
      assert(!bindings.has(caseId),caseId+': duplicate generated binding');
      bindings.add(caseId);
      if (kind==='complete') {
        assert(!members.get(owner).has(rowId),rowId+': duplicate complete claim from '+owner);
        members.get(owner).add(rowId);
      }
      const raw = batch.packPath ? readJSON(pins.pilot,batch.packPath) : null;
      if (raw) {
        assert.equal(raw.id,caseId);
        assert.equal(provenance.production.sha256,packSha256);
        assert.equal(sha256(read(pins.system,batch.packPath)),packSha256);
      }
      const entry = kind==='partial' && batch.args?.includes('--partial')
        ? {type:'fixed-consumer',selector:null} : {type:'local-preview',selector:'?case='+caseId};
      const input = raw ? provenance.production : runtimeInputs[rowId] ? ref(...runtimeInputs[rowId]) :
        row.legacy.runtime?.source ?? {path:row.legacy.binding.path,sha256:row.legacy.binding.packSha256,commit:null};
      row.world[kind].push({type:batch.kind??(kind==='complete'?'voluntary-line':'partial-world'),
        binding:{contract:'system-exploration',caseId,configId:raw?.configId??caseId,packVersion:raw?.version??caseId+'-1',
          packSha256,bundleSha256,readerVersion:raw?null:'1'},
        input,entry,scope,browser:batch.browser??null,allBranches:null,...provenance});
    }
  }
  return members;
}

function technicalRejection(rows) {
  const base = 'test/fixtures/pending-disposition/';
  const scenario = ref(pins.rejection,base+'scene.json');
  const witness = ref(pins.rejection,'test/fixed-room-consumer.test.mjs');
  for (const name of ['royal-mandate-r06','despair-r13']) {
    const path=base+name+'.json';
    const fixture=readJSON(pins.rejection,path);
    const row=checkedRow(rows,fixture.rowId,fixture.cells);
    assert.equal(row.legacy.status,'forced-pending');
    assert.deepEqual([fixture.sourceSha256,fixture.scope,fixture.disposition],[row.source.sha256,'technical-only','pending']);
    row.legacy.pending.technicalRejection={fixture:ref(pins.rejection,path),scenario,witness,reason:'worldConditionRequired',
      scope:'controlled and uncontrolled submit, before and after cold read'};
  }
}

function roomEvidence(rows) {
  const witness=ref(pins.round,'docs/fixed-world-round-verification.md');
  const probe=read(pins.round,'tools/fixed-case/verify-world-round.mjs').toString();
  const reader=ref(pins.roundWorld,'dist/system-exploration.mjs');
  assert.equal(reader.sha256,'30921644469903b16dc6b5924bf426ef9ad6a4f40e8cd289352ebaae5ea17168');
  const stages = round.map(([rowId,cells,seed,elapsed,score])=>{
    const row=checkedRow(rows,rowId,cells);
    const {binding}=row.world.complete[0];
    assert(probe.includes(binding.packSha256) && probe.includes(binding.bundleSha256),rowId+': room pack pin');
    assert(probe.includes(`'${rowId.split('.')[0]}',${seed},${elapsed},${score}`),rowId+': room route pin');
    const observation={rowId,cells,seed,elapsed,score,binding:{...binding,readerVersion:'world-9e490e8'}};
    row.world.room.push({type:'empty-box-round-stage',commit:pins.round});
    return observation;
  });
  const carryTest=ref(pins.room,'test/fixed-world-carry.test.mjs');
  const royal=checkedRow(rows,'royal-mandate.r05','C5:I5');
  const ferry=ref(pins.pilot,'dist/cases/timed-evacuation-exploration.json');
  assert.equal(ferry.sha256,'e57201ed363eeaa17bfc827708e4ba118a5633e7d877af6b75f4aa57aec9c768');
  royal.world.room.push({type:'real-tool-carry-and-use',commit:pins.room});
  return {
    round:{version:'room-field-3',witness,reader,seed:7,stages,walletCredit:15,homeRevision:79,
      chaosChances:[0,0,.16,.24,.32],actualChaosStages:0},
    carry:{version:'room-field-4',witness:ref(pins.room,'docs/fixed-world-carry-verification.md'),test:carryTest,
      reader:{...ref(pins.room,'tools/fixed-case/world-carry-reader.mjs'),version:'world-carry-1'},
      from:{rowId:null,caseId:'timed-evacuation-exploration',pack:ferry,betweenRevision:12},
      to:{rowId:royal.rowId,cells:royal.cells,packSha256:royal.world.complete[0].binding.packSha256,entryRevision:13},
      instanceId:'echo-clip',origin:'world',placement:{x:0,y:0,width:1,height:1,rotation:0},uses:[1,0],maxUses:2,
      observedFact:'item_foreign_note'},
    unverified:{additionalEquipTypes:null,nonzeroRotation:null,playerItemStageReplacement:null,chaosContent:null,worldTrueEnding:null},
  };
}

async function matrix(storyDrafts) {
  const gapBaseline=read(pins.gap,'tools/gap-acceptance/baseline.mjs');
  const {references,pendingSources,ledgerSha256}=await import('data:text/javascript;base64,'+gapBaseline.toString('base64'));
  const ledgerBytes=read(pins.ledger,ledgerPath);
  assert.equal(sha256(ledgerBytes),ledgerSha256);
  const ledger=JSON.parse(ledgerBytes);
  const outline=read(pins.ledger,outlinePath);
  const audit=await auditLedger({ledger,outlineBytes:outline});
  assert.deepEqual(audit.diagnostics,[]);
  assert.deepEqual(audit.summary.counts,{'isolated-candidate':106,'running-reference':7,'forced-pending':17,'group-deferred':2});
  assert.deepEqual(audit.outsideTable.chaos,{status:'outside-original-table',callablePacksAtBaseline:0});
  const rows=new Map(audit.rows.map(row=>[row.id,row]));
  assert.equal(new Set(audit.rows.map(row=>row.cells)).size,rows.size,'duplicate coordinates');
  const sources=outlineSources(ledger,outline,rows);
  const old=storyDrafts ? await buildLegacyManifest(ledger,outline,storyDrafts) : null;
  const indexed=new Map(old?.sourceIndex.rows.map((row,index)=>[row.rowId,{...row.source,binding:old.manifest[index]}]));
  const verifiedPending=storyDrafts ? await verifyPending({ledger,outline,sourceIndex:old.sourceIndex,candidateRoot:storyDrafts}) : [];
  const pending=new Map(pendingSources.map(([id,line,indexLine,hash,path,draftSha256])=>{
    assert(rows.get(id)?.status==='forced-pending' && sources.has(id),id+': pending binding');
    assert.deepEqual([line,hash],[sources.get(id).line,sources.get(id).sha256],id+': pending source');
    return [id,{draft:{path,sha256:draftSha256},coverageIndexLine:indexLine,technicalRejection:null,packBinding:null,
      realForcedEnding:null,disposition:'pending'}];
  }));
  assert.deepEqual([...pending.keys()].sort(),audit.rows.filter(row=>row.status==='forced-pending').map(row=>row.id).sort());
  const referenceIds=audit.rows.filter(row=>row.status==='running-reference').map(row=>row.id).sort();
  assert.deepEqual(Object.keys(references).sort(),referenceIds);
  const domains=new Map(ledger.templates.map(template=>[template.title,template.domain]));
  const result=new Map(audit.rows.map(row=>{
    const {id:rowId,cells,status,candidate,sourceDifference,references:entries,decisionRef}=row;
    const original=references[rowId];
    const prior=indexed.get(rowId);
    const legacy={status,entryReferences:entries??[],sourceDifference:sourceDifference??null,groupDecisionReference:decisionRef??null};
    if (candidate) {
      legacy.binding=prior?.binding??{contract:'legacy-v03',caseId:candidate.id,configId:null,packVersion:candidate.version,
        packSha256:candidate.sha256,readerVersion:'1',bundleSha256:null,path:'candidate-data/'+candidate.file};
      legacy.sourceIndex=prior ? {file:prior.source,line:prior.line,coverageLine:prior.coverageLine} : null;
      legacy.cli='declared-nodes-replayed';
      legacy.browser={isolatedEntry:'/legacy/?row='+rowId,enteredFirstActionAndCold:true,
        completedRoutes:legacyBrowserRoutes[rowId]??null};
    }
    if (original) {
      assert(entries.includes(original.entry),rowId+': fixed reference entry');
      legacy.runtime={entry:original.entry,profile:original.profile,configId:original.configId,version:original.version,
        source:ref(pins.legacyRuntime,original.source),reader:ref(pins.legacyRuntime,original.reader),packSha256:null,
        checkpoint:oldCheckpoints[rowId]};
    }
    if (pending.has(rowId)) legacy.pending=pending.get(rowId);
    return [rowId,{rowId,cells,title:row.template,domain:domains.get(row.template),source:sources.get(rowId),legacy,
      world:{complete:[],partial:[],room:[],allBranches:null,formalPoolBinding:null},
      pendingAuthorDecision:decisions[rowId]??null}];
  }));
  const shared=execFileSync('/usr/bin/git',['-C',repo,'merge-base',pins.system,pins.four],{stdio:['ignore','pipe','pipe']}).toString().trim();
  assert.equal(shared,pins.shared);
  assert.throws(()=>read(shared,'tools/story-migration/four-regular-comparison.mjs'),/no regular file/);
  const members=joinWorld(result,complete,'complete');
  joinWorld(result,partial,'partial');
  technicalRejection(result);
  const room=roomEvidence(result);
  const [system,four]=[members.get('system'),members.get('four')];
  assert(![...four].some(id=>system.has(id)),'independent four repeats the shared history');
  const fullRows=new Set([...system,...four]);
  assert.deepEqual([system.size,four.size,fullRows.size],[26,4,30]);
  for (const id of Object.keys(decisions)) {
    const {world}=result.get(id);
    assert(world.partial.length && !world.complete.length,id+': unresolved author decision');
  }
  for (const id of Object.keys(legacyBrowserRoutes)) assert.equal(result.get(id).legacy.status,'isolated-candidate');
  return {
    schema:1,pins,outline:{...ref(pins.ledger,outlinePath),sheet:ledger.outline.sheet},ledger:ref(pins.ledger,ledgerPath),
    summary:{nonGroup:130,legacy:audit.summary.counts,completeWorld:{system:system.size,independent:four.size,
      deduplicated:fullRows.size,allBranches:null},pendingAuthorDecisions:Object.keys(decisions).length,
      technicalRejections:[...result.values()].filter(row=>row.legacy.pending?.technicalRejection).length,
      verifiedRealForcedEndingsInPendingRows:0,formalEntriesAdded:0,formalPoolsAdded:0},
    inputVerification:{oldPackBytes:old?.manifest.length??null,pendingDrafts:storyDrafts?verifiedPending.length:null,
      worldPackBytes:null,worldBindingProvenance:'fixed-producer-rebuild-or-tracked-pilot',routesReplayedThisRun:0},
    oldEvidence:{
      cli:{witness:ref(pins.legacyCli,'docs/story-migration/README.md'),
        reader:ref(pins.fixedConsumer,'tools/fixed-case/consumer.mjs'),trajectories:515,denominators},
      browser:{witness:ref(pins.legacyBrowser,'test/isolated-legacy-browser.mjs'),reportSha256:'590b44aedb50c24058fc1936c18b0e8e5ccf953aa85d97c5b07172538b07724d',
        selectable:106,enteredAndFirstActionCold:106,completedRows:Object.keys(legacyBrowserRoutes).length,
        completedRoutes:Object.values(legacyBrowserRoutes).flat().length,
        saveProtection:{commit:pins.ledger,rowId:'lost.r05'}},
      references:ref(pins.gap,'tools/gap-acceptance/runtime.mjs'),
      pending:ref(pins.gap,'tools/gap-acceptance/baseline.mjs'),
    },
    outsideTable:audit.outsideTable,room,rows:[...result.values()],
  };
}

const args=process.argv.slice(2);
assert(args.length<=1,'Usage: node tools/coverage-matrix/cli.mjs [story-drafts]');
process.stdout.write(JSON.stringify(await matrix(args[0]),null,2)+'\n');
