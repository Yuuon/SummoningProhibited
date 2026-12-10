import assert from 'node:assert/strict';
import {createFixedCaseConsumer} from '../fixed-case/consumer.mjs';
import {digest} from '../story-migration/producer.mjs';
import {calibration,denominators,readerCommit,representatives,scope} from './sources.mjs';
import {coldLoad,coldStep,commandFor,exchange,executeStep,makeObservations,optionKind,rejectionCommand,wrongRecipientCommand} from './observations.mjs';

export function witnessHeader(batch,stage) {
  const {rows,...sources} = batch.sourceIndex;
  return {
    type:'batch',schema:1,scope,readerCommit,stage,
    manifestSha256:digest(batch.manifest),sourceIndexSha256:digest(batch.sourceIndex),
    sources:{...sources,rows:rows.map(({entries,...row}) => row)},
  };
}

function checkProbe(row,step,view,successfulActions) {
  const {probe,command} = step;
  const returnRule = row.byId.get(row.pack.fieldNegotiation.returnRule.actionId);
  const correctReturn = rejectionCommand(view,returnRule);
  const {reason} = step.expected;
  if (probe === 'premature-return' || probe === 'duplicate-return') {
    assert.deepEqual(command,correctReturn);
    assert.equal(reason,'unavailable');
    if (probe === 'premature-return') {
      assert.equal(view.position,returnRule.at);
      assert.equal(view.confrontation.phase,'offered');
      assert.equal(exchange(view),null);
      assert.equal(view.report,null);
    } else {
      assert.equal(view.phase,'complete');
      assert(view.report);
    }
  } else if (probe === 'wrong-recipient') {
    assert.deepEqual(command,wrongRecipientCommand(row,view,returnRule));
    assert.equal(reason,'invalidArgs');
    assert(exchange(view)?.consent && view.report === null && view.position === returnRule.at);
  } else if (['consent-after-option','return-after-option'].includes(probe?.kind)) {
    const {kind,actionId,agreementId,option} = probe;
    const action = row.byId.get(actionId);
    assert.equal(option,optionKind(row,action));
    assert(option && successfulActions.has(actionId),'option has no successful action in this trace');
    assert.equal(view.position,returnRule.at);
    assert.equal(exchange(view),null);
    assert.equal(view.report,null);
    if (kind === 'consent-after-option') {
      const rule = row.byId.get(agreementId);
      assert.equal(rule?.negotiation,'agree');
      assert.deepEqual(command,rejectionCommand(view,rule));
      const facts = new Set(view.evidence.map(fact => fact.id));
      return {missingFacts:(rule.requires ?? []).filter(id => !facts.has(id)),
        declaredExclusion:rule.visibleWhen?.excludes?.includes(action.grant) ?? false};
    } else {
      assert.deepEqual(command,correctReturn);
      assert.equal(reason,'unavailable');
    }
  } else {
    assert.equal(probe,undefined,'unknown rejection probe');
  }
}

async function replayWitness(row,consumer,newConsumer,trace,add,opened) {
  assert(Number.isSafeInteger(trace.seed) && trace.seed >= 0 && trace.seed <= 0xffffffff,'invalid witness seed');
  let session = await consumer.createRun(row.binding,trace.seed);
  opened();
  assert.deepEqual(trace.binding,session.binding,'witness fixed binding');
  let view = session.view();
  assert.deepEqual(coldStep(session,view,'initial').expected,trace.initial,'initial projection');
  const observations = makeObservations(row,add);
  const receipts = new Map();
  const probes = [], successfulActions = new Set();
  let beforeConsent, settlement, successes = 0, expired = 0;
  observations.start(view);

  for (const [index,step] of trace.steps.entries()) {
    try {
      if (step.op === 'cold') {
        assert.deepEqual(coldStep(session,view,step.stage),step);
        // Construct a fresh reader, loading only the original pack bytes and serialized save.
        session = await coldLoad(newConsumer(),session,view,step);
        view = session.view();
        if (step.stage === 'before-consent') {
          assert.equal(exchange(view),null);
          assert.equal(view.report,null);
          assert(probes.some(probe => probe.probe === 'premature-return' && probe.revision === view.revision));
          beforeConsent = view.revision;
        } else if (step.stage === 'after-consent') {
          assert.equal(view.report,null);
          const receipt = exchange(view);
          assert(receipt?.consent && receipt.revision === view.revision);
          const proved = receipts.get(view.revision);
          assert(proved,'cold consent has no corresponding public submit');
          proved.coldConsent = view.revision;
        } else if (step.stage === 'after-settlement') {
          assert.equal(view.phase,'complete');
          assert(settlement && settlement.revision === view.revision);
          settlement.coldSettlement = view.revision;
        } else {
          throw new Error('Unsupported cold stage '+step.stage);
        }
        continue;
      }
      assert.equal(step.op,'submit');
      const {command} = step;
      const next = executeStep(session,view,command,step.probe);
      assert.deepEqual(next.step,step,'command outcome differs from witness');
      assert.equal(command.revision,view.revision);
      if (!next.result.ok) {
        assert.equal(next.after,session);
        assert.deepEqual(next.view,view,'rejected command changed public state');
        const effect = checkProbe(row,step,view,successfulActions);
        probes.push({probe:step.probe,actionId:command.actionId,from:view.position,
          revision:view.revision,reason:step.expected.reason,...effect});
        continue;
      }
      assert.equal(step.probe,undefined,'probe must be a real rejection');
      const shown = view.actions.find(action => action.id === command.actionId);
      assert(shown?.enabled,'success command must be enabled in the public view');
      assert.deepEqual(command,commandFor(view,shown),'success must use public command arguments');
      const rule = row.byId.get(command.actionId);
      const tookEffect = observations.success(rule,command,view,next.view,next.result,next.after);
      if (tookEffect) {
        successfulActions.add(rule.id);
        successes++;
        if (rule.negotiation === 'agree') {
          receipts.set(next.view.revision,{receipt:exchange(next.view),
            ...(beforeConsent === view.revision ? {coldBeforeConsent:beforeConsent} : {})});
        }
        if (rule.negotiation === 'return') {
          assert(!settlement,'second successful return');
          settlement = {
            ...receipts.get(exchange(view).revision),revision:next.view.revision,elapsed:next.view.elapsed,
            score:next.view.report.score ?? next.view.report.breakdown.total,
            wrongRecipientRejected:probes.some(probe => probe.probe === 'wrong-recipient' && probe.revision === view.revision),
          };
        }
      } else expired++;
      session = next.after;
      view = next.view;
    } catch (error) {
      throw new Error(`step ${index+1} (${step.command?.actionId ?? step.stage}): ${error.message}`,{cause:error});
    }
  }
  if (settlement?.coldBeforeConsent !== undefined && settlement.coldConsent !== undefined &&
      settlement.coldSettlement === settlement.revision && settlement.wrongRecipientRejected &&
      probes.some(probe => probe.probe === 'duplicate-return' && probe.revision === settlement.revision)) {
    const {receipt,...proof} = settlement;
    observations.agreement(receipt,settlement.revision,{...proof,consentRevision:receipt.revision,recipient:receipt.recipientId});
  }
  return {id:trace.id,kind:trace.origin.kind,successes,expired,probes,issues:trace.issues ?? [],
    ...(settlement ? {ending:{id:view.report.endingId,elapsed:settlement.elapsed,score:settlement.score}} : {})};
}

function summarize(rows) {
  return Object.fromEntries(Object.keys(denominators).map(kind => [kind,{
    covered:rows.reduce((n,row) => n+row.coverage[kind].covered,0),
    total:rows.reduce((n,row) => n+row.coverage[kind].total,0),
  }]));
}

export async function replayBatch(batch,lines) {
  const [header,...records] = lines;
  assert.deepEqual(header,witnessHeader(batch,header?.stage),'witness input binding or schema mismatch');
  const wanted = header.stage === 'calibration' ? calibration : header.stage === 'representatives' ? representatives :
    header.stage === 'all' ? batch.rows.map(row => row.rowId) : null;
  assert(wanted,'unknown witness scope');
  const byRow = new Map(wanted.map(id => [id,{traces:new Map(),issues:null}]));
  for (const record of records) {
    const row = byRow.get(record.rowId);
    assert(row,`unexpected witness row ${record.rowId}`);
    if (record.type === 'case') {
      assert(!row.issues && Array.isArray(record.issues),`duplicate or invalid case record ${record.rowId}`);
      row.issues = record.issues;
    } else {
      assert(record.type === 'witness' && typeof record.id === 'string' && !row.traces.has(record.id),
        `duplicate or invalid witness ${record.rowId}/${record.id}`);
      row.traces.set(record.id,record);
    }
  }

  const newConsumer = () => createFixedCaseConsumer({manifest:batch.manifest,readPack:batch.readPack});
  const consumer = newConsumer();
  const rows = [];
  for (const row of batch.rows) {
    const record = byRow.get(row.rowId);
    const proofs = new Map(), integrityFailures = [], replays = [];
    let b1Called = false;
    for (const trace of record?.traces.values() ?? []) {
      const measured = new Map();
      try {
        const info = await replayWitness(row,consumer,newConsumer,trace,(_,key,proof) => {
          if (!measured.has(key)) measured.set(key,{...proof,trace:trace.id});
        },() => { b1Called = true; });
        for (const [key,proof] of measured) if (!proofs.has(key)) proofs.set(key,proof);
        replays.push(info);
      } catch (error) {
        integrityFailures.push({trace:trace.id,message:error.message});
      }
    }
    const coverage = Object.fromEntries(Object.entries(row.entries).map(([kind,entries]) => {
      const covered = entries.filter(entry => proofs.has(entry.key));
      return [kind,{total:entries.length,covered:covered.length,
        witnesses:covered.map(entry => ({key:entry.key,...proofs.get(entry.key)})),
        missing:entries.filter(entry => !proofs.has(entry.key)).map(entry => ({
          ...entry,reason:record ? 'no-verified-witness' : 'outside-selected-stage',
        })),
      }];
    }));
    rows.push({
      rowId:row.rowId,template:row.template,row:row.row,cells:row.cells,caseId:row.caseId,category:row.category,
      sourcePresent:true,source:row.source,validated:true,packSha256:row.packSha256,
      b1Called,
      coverage,worldComparison:'not-run',browserPlay:'not-run',formalEntryAuthorization:'outside-scope',
      ...(row.sourceDifference ? {sourceDifference:row.sourceDifference,references:row.references} : {}),
      historicalIssues:record?.issues ?? [],integrityFailures,replays,
    });
  }
  const selected = rows.filter(row => byRow.has(row.rowId));
  const categories = Object.fromEntries([...new Set(selected.map(row => row.category))].map(category => {
    const matching = selected.filter(row => row.category === category);
    return [category,{rows:matching.length,...summarize(matching)}];
  }));
  return {
    schema:1,scope,stage:header.stage,readerCommit,
    manifestSha256:header.manifestSha256,sourceIndexSha256:header.sourceIndexSha256,
    verifiedSourceRows:rows.length,invokedRows:selected.filter(row => row.b1Called).length,
    batchDenominators:denominators,totals:summarize(selected),categories,rows,
  };
}
