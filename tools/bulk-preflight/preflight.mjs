import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {readHistoricalRoutes} from '../legacy-batch/discover.mjs';
import {buildLegacyManifest,candidateReadme,openBatch} from '../legacy-batch/sources.mjs';
import {witnessHeader} from '../legacy-batch/replay.mjs';
import {digest,sha256} from '../story-migration/producer.mjs';
import {auditSource,has,knownFields,pointerKey,record} from './source-audit.mjs';

export const denominators = Object.freeze({
  places:299,edges:386,actions:911,agreements:81,hotspots:849,beats:749,cards:587,links:350,
});
const familyCounts = {'natural':5,'rights-handoff':20,'presence-evacuation':15,'accountability-execution':17,'deferred':24};
const archiveSha256 = '49cb5ef8025b58c1afc4e10764fa35df58e3ba0ffd4518b1ff5750ddd35ee740';
const designFile = 'dual10h-summoning-bulk-bridge-design.result.md';
const families = {
  natural:{
    level:'natural',capabilities:['compare/compared'],reason:'bound-material-check',
    status:'waiting-for-world-consumer',missing:['multiMaterialConsumer','isolatedABWitness'],
  },
  'rights-handoff':{
    level:'prepare-for-review',capabilities:['transfer','handoff','undertaking'],reason:'rights-or-handoff-requires-independent-effect',
    status:'blocked-human-review',missing:['parties','objectOrRight','onsiteConfirmation','signOff','effectEvent'],
  },
  'presence-evacuation':{
    level:'prepare-for-review',capabilities:['relief','fieldwork.routes'],reason:'actual-presence-or-evacuation-unbound',
    status:'blocked-human-review',missing:['actorsAndPosts','originAndDestination','arrivalOrEvacuationConditions','effectEvent'],
  },
  'accountability-execution':{
    level:'prepare-for-review',capabilities:[],reason:'authority-and-execution-outcome-unbound',
    status:'blocked-human-review',missing:['authorizedActor','scopeAndAudience','executionConditions','recordedOutcome','effectEvent'],
  },
  deferred:{
    level:'deferred',capabilities:[],reason:'outside-this-bridge',status:'blocked-deferred',
    missing:['semanticBinding','capabilityContract'],
  },
};
const asciicmp = (a,b) => a < b ? -1 : a > b ? 1 : 0;

function sameList(a,b) {
  return Array.isArray(a) && a.length === b.length && a.every((entry,i) => entry === b[i]);
}

function bindDesign(batch,rows,design,issue) {
  const report = (code,pointer,extra) => issue(code,pointer,{source:'design',...extra});
  const known = (object,keys,path) => knownFields(object,keys,path,report);
  known(design,'version source capability groups recoverableRefusals deferredReasons naturalChecks','');
  known(design.source,'designSha256 manifestSha256 outlineSha256','/source');
  known(design.capability,'baselineCommit version','/capability');
  if (design.version !== 'astra-p1-1') report('unsupported-mapping','/version');
  if (!/^[a-f0-9]{64}$/.test(design.source?.designSha256)) report('invalid-digest','/source/designSha256');
  for (const [key,expected] of Object.entries({
    manifestSha256:batch.sourceIndex.manifestSha256,outlineSha256:batch.sourceIndex.outlineSha256,
  })) {
    if (design.source?.[key] !== expected) report('design-source-digest-mismatch','/source/'+key,{expected});
  }
  if (design.capability?.baselineCommit !== 'c0984b886225f4f14fe52b8328cf54f11995324e' ||
      design.capability?.version !== 'onsite-material-compare/v1-proposed') report('unknown-capability','/capability');
  known(design.groups,Object.keys(families).join(' '),'/groups');
  const ids = new Set(rows.map(row => row.rowId)), groups = new Map();
  for (const [group,count] of Object.entries(familyCounts)) {
    const members = design.groups?.[group];
    if (!Array.isArray(members) || members.length !== count) report('group-count-mismatch','/groups/'+group,{expected:count});
    if (!Array.isArray(members)) continue;
    for (const [i,id] of members.entries()) {
      if (!ids.has(id) || groups.has(id)) report('conflicting-row-classification',`/groups/${group}/${i}`,{rowId:id});
      else groups.set(id,group);
    }
  }
  for (const id of ids) {
    if (!groups.has(id)) report('missing-row-classification','/groups',{rowId:id});
  }
  for (const [table,group] of Object.entries({naturalChecks:'natural',recoverableRefusals:'deferred',deferredReasons:'deferred'})) {
    if (!record(design[table])) report('expected-record','/'+table);
    for (const id of Object.keys(design[table] ?? {})) {
      if (groups.get(id) !== group) report('mapping-outside-group','/'+table+'/'+pointerKey(id),{rowId:id});
    }
  }
  return groups;
}

function reviewNatural(row,audit,definition,subjectSteps,issue) {
  const base = '/naturalChecks/'+pointerKey(row.rowId);
  const report = (code,pointer,extra) => issue(code,pointer,{source:'design',...extra});
  knownFields(definition,'batch steps',base,report);
  if (!['p2-proposed','later'].includes(definition?.batch)) report('invalid-p2-scope',base+'/batch');
  if (!Array.isArray(definition?.steps)) {
    report('missing-material-mapping',base+'/steps');
    return [];
  }
  const seen = new Set();
  const checks = [];
  for (const [i,step] of definition.steps.entries()) {
    const at = base+'/steps/'+i;
    knownFields(step,'action event authority materials requires excludes requiresOpened',at,report);
    if (!record(step)) continue;
    const rule = audit.authored.get(step.action);
    const sourceAt = audit.actions.get(step.action)?.pointer;
    if (!rule || seen.has(rule.id) || !subjectSteps.some(action => action.id === rule.id)) {
      report('unbound-material-action',at+'/action',{id:step.action,sourceAt});
      continue;
    }
    seen.add(rule.id);
    const materials = Array.isArray(step.materials) ? step.materials : [];
    const requires = Array.isArray(step.requires) ? step.requires : [];
    const expected = [...(rule.requires ?? [])].sort();
    const mapped = [...materials,...requires].sort();
    if (!Array.isArray(step.materials) || !Array.isArray(step.requires) || !sameList(mapped,expected)) {
      report('material-prerequisites-changed',at,{sourceAt:sourceAt+'/requires',expected});
    }
    if (!sameList(step.excludes,rule.visibleWhen?.excludes ?? [])) {
      report('exclusions-changed',at+'/excludes',{sourceAt:sourceAt+'/visibleWhen/excludes',expected:rule.visibleWhen?.excludes ?? []});
    }
    if (step.requiresOpened !== true || rule.visibleWhen?.completedAction !== audit.openId || rule.afterIdentity !== true) {
      report('opening-condition-changed',at+'/requiresOpened',{sourceAt:sourceAt+'/visibleWhen/completedAction'});
    }
    if (step.authority !== 'consumer-event') report('invalid-effect-authority',at+'/authority',{sourceAt});
    if (!['compared','followup'].includes(step.event) ||
        (step.event === 'compared' ? !materials.length : definition.batch !== 'later' || materials.length) ||
        audit.evidence.get(rule.grant)?.kind !== 'fact') report('unbound-effect-event',at+'/event',{sourceAt});
    checks.push({action:rule.id,pointer:sourceAt,event:step.event,authority:'consumer-event',
      at:rule.at,target:rule.target,cost:rule.cost,materials,requires,excludes:rule.visibleWhen?.excludes ?? [],
      requiresOpened:rule.visibleWhen?.completedAction === audit.openId,resultFact:rule.grant,
      resultPointer:audit.evidence.get(rule.grant)?.pointer});
  }
  for (const action of subjectSteps) {
    if (!seen.has(action.id)) report('unbound-substantive-effect',base+'/steps',{sourceAt:audit.actions.get(action.id).pointer,id:action.id});
  }
  return checks;
}

function oldArchive(batch,bytes) {
  if (!bytes) return new Map();
  assert.equal(sha256(bytes),archiveSha256,'B1 witness archive digest mismatch');
  const [header,...lines] = bytes.toString('utf8').trimEnd().split('\n').map(line => JSON.parse(line));
  assert.deepEqual(header,witnessHeader(batch,'all'),'B1 witness archive binding mismatch');
  const index = new Map();
  for (const line of lines.filter(line => line.type === 'witness')) {
    if (!index.has(line.rowId)) index.set(line.rowId,[]);
    index.get(line.rowId).push(line.id);
  }
  return index;
}

function witnessRefs(row,archived,historyText,design) {
  const history = readHistoricalRoutes(historyText,row);
  const traces = archived.get(row.rowId);
  const astraSection = row.rowId === 'royal-mandate.r11' || row.rowId === 'trend.r09' ? 'P1' :
    design.naturalChecks?.[row.rowId]?.batch === 'p2-proposed' ? 'P2' : null;
  return {
    grade:traces ? 'fixed-b1-command-archive' : history.routes.length ? 'history-route-needs-targeted-replay' : 'source-only',
    archive:traces ? {sha256:archiveSha256,readerCommit:row.readerCommit,traceIds:traces} : null,
    history:history.routes,
    historyIssues:history.issues,
    astraB1Observation:astraSection ? {file:designFile,section:astraSection,sha256:design.source?.designSha256 ?? null} : null,
  };
}

function rowReport(row,group,design,historyText,archive,diagnostics) {
  const {rowId,pack} = row;
  const issue = (code,pointer,extra) => diagnostics.push({code,rowId,cells:row.cells,pointer,...extra});
  const recoveryIds = design.recoverableRefusals?.[rowId];
  const audit = auditSource(row,Array.isArray(recoveryIds) ? recoveryIds : undefined,issue);
  const {entries,authored,identify,agreeId,openId,sendId,refusals,evidence,produced} = audit;
  const subjectSteps = pack.actions.filter(action =>
    action.target === pack.identityRule.suspectId && action.grant && !refusals.includes(action.id));
  const checks = group === 'natural' ? reviewNatural(row,audit,design.naturalChecks?.[rowId],subjectSteps,issue) : [];
  const family = families[group] ?? families.deferred;
  const detail = group === 'deferred' ? design.deferredReasons?.[rowId] : null;
  if (detail !== undefined && detail !== null) {
    const path = '/deferredReasons/'+pointerKey(rowId);
    const report = (code,pointer,extra) => issue(code,pointer,{source:'design',...extra});
    knownFields(detail,'action missing',path,report);
    if (!authored.has(detail.action) || !Array.isArray(detail.missing) || !detail.missing.length ||
        detail.missing.some(key => typeof key !== 'string' || !key)) report('unbound-deferred-reason',path);
  }
  const facts = ids => ids.map(id => ({
    id,pointer:evidence.get(id)?.pointer ?? null,acquisition:produced.get(id) ?? null,
  }));
  const actionReports = entries.actions.map(entry => {
    const action = authored.get(entry.id);
    const hasBlock = action.visibleWhen?.completedAction === openId;
    return {
      ...entry,label:action.label,entry:action.entry,category:action.category ?? null,cost:action.cost,
      conditions:{
        requires:has(action,'requires') ? facts(action.requires) : null,
        visibleIf:has(action,'visibleIf') ? facts(action.visibleIf) : null,
        excludes:has(action.visibleWhen,'excludes') ? facts(action.visibleWhen.excludes) : null,
        completedAction:hasBlock ? audit.actions.get(openId) ?? null : null,
        requiresIdentified:has(action,'afterIdentity') ? action.afterIdentity : null,
        legacyNegotiationGate:action.negotiation ?? null,
      },
      grant:action.grant ? evidence.get(action.grant) ?? null : null,
      shortBeat:entries.beats.find(beat => beat.id === entry.id) ?? null,
      hotspot:entries.hotspots.find(point => point.at === entry.at && point.id === entry.target) ?? null,
    };
  });
  const actionById = new Map(actionReports.map(action => [action.id,action]));
  const effects = authored.get(agreeId)?.requires ?? [];
  const checkpoints = (detail?.action ? [detail.action] : effects.map(id => produced.get(id)?.id))
    .map(id => actionById.get(id)).filter(Boolean);
  if (!checkpoints.length) issue('unbound-effect-checkpoint',audit.actions.get(agreeId)?.pointer ?? '/fieldNegotiation/agreements');
  const sourcesUsed = new Set();
  function traceMaterials(action) {
    for (const fact of [...(action.conditions.requires ?? []),...(action.conditions.visibleIf ?? [])]) {
      if (sourcesUsed.has(fact.id)) continue;
      sourcesUsed.add(fact.id);
      const producer = actionById.get(fact.acquisition?.id);
      if (producer) traceMaterials(producer);
    }
  }
  for (const checkpoint of checkpoints) traceMaterials(checkpoint);
  const requireFacts = [...sourcesUsed].filter(id => evidence.has(id)).map(id => ({
    ...evidence.get(id),acquisition:produced.get(id) ?? null,
  }));
  const missing = [...(Array.isArray(detail?.missing) ? detail.missing : family.missing)];
  if (checks.some(check => check.event === 'followup')) missing.push('followupEffectEvent');
  if (diagnostics.length) missing.push('resolveInputDiagnostics');

  const bindingChecksPassed = diagnostics.length === 0;
  return {
    rowId,cells:row.cells,template:row.template,binding:row.binding,readerCommit:row.readerCommit,
    origin:{outlinePointer:row.outlinePointer,bindingSource:row.source,design:{file:designFile,section:'P1'}},
    existingB1Evidence:witnessRefs(row,archive,historyText,design),
    shape:{
      agreements:entries.agreements.length,independentSources:audit.independentSources.length,
      peerActions:subjectSteps.length,refusalOptions:refusals.length,actionsWithoutBeat:audit.noBeat.length,
      withoutBeat:audit.noBeat,
      actionsWithVisibleIf:pack.actions.filter(action => action.visibleIf?.length).length,
      peerActionsRequireOpening:subjectSteps.every(action => action.visibleWhen?.completedAction === openId),
      peerActionsCategoryTalk:subjectSteps.every(action => action.category === 'talk'),
      offSubjectGrantsRequiringFacts:pack.actions.filter(action =>
        action.grant && action.target !== pack.identityRule.suspectId && action.requires?.length).length,
      directConsentExclusions:facts(audit.directExclusions),
    },
    identity:{
      action:audit.actions.get(identify?.id) ?? null,target:pack.identityRule.suspectId,
      sources:audit.independentSources,materials:pack.identityRule.proof.map(id => ({
        ...evidence.get(id),acquisition:produced.get(id) ?? null,
      })),
    },
    protocol:{
      open:audit.actions.get(openId),agreement:{...entries.agreements[0],action:audit.actions.get(agreeId),
        recipient:pack.fieldNegotiation.returnRule.targetId,receiptPointer:entries.agreements[0]?.pointer+'/receipt'},
      return:audit.actions.get(sendId),field:pack.fieldNegotiation.returnRule,
      refusal:refusals.map(id => actionById.get(id)).filter(Boolean).map(action => ({
        id:action.id,pointer:action.pointer,grant:action.grant?.id ?? null,position:action.at,target:action.target,
        cost:action.cost,conditions:action.conditions,
      })),
      refusalRule:audit.directExclusions.length ? 'explicit-consent-exclusion' : 'recovery-possible-in-b1',
    },
    sourceClaim:{checkpoints,prerequisiteFacts:requireFacts},
    consumer:{
      group:group ?? null,tier:family.level,reason:family.reason,capabilities:family.capabilities,
      b1:'legacy-actions-and-authored-records',worldStatus:bindingChecksPassed ? family.status : 'blocked-input-diagnostics',
      bindingChecksPassed,worldExecution:'not-run',authority:'consumer-event-only',
      proposedChecks:bindingChecksPassed ? checks : [],
      ...(group === 'natural' ? {batch:design.naturalChecks?.[rowId]?.batch ?? null} : {}),
    },
    review:{missing,effectPointers:checkpoints.map(action => action.pointer),
      materialAssignment:checks.length && bindingChecksPassed ? 'explicit-design-mapping' : 'pending',
      compileGate:bindingChecksPassed ? family.status : 'blocked-input-diagnostics'},
    denominators:Object.fromEntries(Object.entries(entries).map(([kind,values]) => [kind,values.length])),
    nodes:{...entries,actions:actionReports,facts:[...evidence.values()].map(fact => ({
      ...fact,acquisition:produced.get(fact.id) ?? null,
    }))},
    diagnostics,
  };
}

export async function loadInputs({ledger,outlineBytes,candidateRoot}) {
  const {manifest,sourceIndex} = await buildLegacyManifest(ledger,outlineBytes,candidateRoot);
  return openBatch(manifest,sourceIndex,candidateRoot);
}

export async function preflight({batch,ledger,design,candidateRoot,archiveBytes}) {
  design ??= {};
  const history = await readFile(join(candidateRoot,candidateReadme));
  assert.equal(sha256(history),batch.sourceIndex.recordSha256[candidateReadme],candidateReadme+': unexpected digest');
  const archive = oldArchive(batch,archiveBytes);
  const selected = batch.rows.filter(row => row.category === 'single-with-excludes').sort((a,b) => asciicmp(a.rowId,b.rowId));
  const diagnostics = [];
  const groups = bindDesign(batch,selected,design,(code,pointer,extra) => diagnostics.push({code,pointer,...extra}));
  const invalidDesign = diagnostics.length > 0;
  const rows = selected.map(row => rowReport(row,groups.get(row.rowId),design,history.toString('utf8'),archive,
    invalidDesign ? [{code:'design-binding-blocked',rowId:row.rowId,cells:row.cells,pointer:'/groups',source:'design'}] : []));
  for (const row of rows) diagnostics.push(...row.diagnostics);
  const totals = Object.fromEntries(Object.keys(denominators).map(kind =>
    [kind,rows.reduce((sum,row) => sum+row.denominators[kind],0)]));
  const count = rows.reduce((result,{shape}) => {
    result[`refusals:${shape.refusalOptions}`] = (result[`refusals:${shape.refusalOptions}`] ?? 0)+1;
    const gate = shape.directConsentExclusions.length ? 'explicit-consent-exclusion' : 'no-explicit-consent-exclusion';
    result[gate] = (result[gate] ?? 0)+1;
    result.twoIndependentIdentitySources += Number(shape.independentSources === 2);
    result.twoActionsWithoutBeat += Number(shape.actionsWithoutBeat === 2);
    return result;
  },{twoIndependentIdentitySources:0,twoActionsWithoutBeat:0});
  assert.deepEqual(totals,denominators,'P1 source denominators');
  if (!invalidDesign && !diagnostics.length) {
    assert.deepEqual(count,{twoIndependentIdentitySources:81,twoActionsWithoutBeat:81,'refusals:1':76,'refusals:2':5,
      'explicit-consent-exclusion':80,'no-explicit-consent-exclusion':1});
  }
  const designSplit = Object.fromEntries(Object.keys(families).map(group =>
    [group,[...groups.values()].filter(value => value === group).length]));
  const idsWithStatus = status => Object.keys(ledger.rows).filter(id => ledger.rows[id].status === status).sort();
  return {
    schema:1,scope:'read-only-world-preflight',status:diagnostics.length ? 'blocked' : 'reviewable',
    fingerprints:{
      outlineSha256:batch.sourceIndex.outlineSha256,manifestSha256:batch.sourceIndex.manifestSha256,
      sourceIndexSha256:digest(batch.sourceIndex),mappingVersion:design.version,mappingSha256:digest(design),
      ledgerSha256:batch.sourceIndex.ledgerSha256,recordSha256:batch.sourceIndex.recordSha256,
      design:design.source,capability:design.capability,b1ReaderCommit:batch.sourceIndex.readerCommit,
    },
    summary:{
      verifiedLegacyCandidates:batch.rows.length,reviewedRows:rows.length,denominators:totals,machineShape:count,
      designSplit,designLevels:{natural:designSplit.natural,deferred:designSplit.deferred,
        prepareForReview:designSplit['rights-handoff']+designSplit['presence-evacuation']+designSplit['accountability-execution']},
      fixedArchive:archiveBytes ? archiveSha256 : null,worldPacksProduced:0,worldIsolatedPass:0,officialEntriesAdded:0,
    },
    outsideP1:{
      otherCandidates:batch.rows.filter(row => row.category !== 'single-with-excludes').map(row => row.rowId).sort(),
      existingReferences:idsWithStatus('running-reference'),forcedPending:idsWithStatus('forced-pending'),
      groupDeferred:idsWithStatus('group-deferred'),chaos:batch.sourceIndex.summary.chaos,
    },
    rows,diagnostics,
  };
}
