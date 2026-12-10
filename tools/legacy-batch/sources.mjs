import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {auditLedger} from '../story-migration/ledger.mjs';
import {digest,sha256} from '../story-migration/producer.mjs';

export const scope = 'isolated-comparison';
export const readerCommit = 'e6e1a54b9553ea341e80f2969c397cb11b488cdc';
export const denominators = Object.freeze({
  places:408, edges:566, actions:1263, agreements:111,
  hotspots:1223, beats:1082, cards:833, links:439,
});
export const categoryCounts = Object.freeze({
  'single-no-excludes':14, 'single-with-excludes':81, 'dual':4, 'actor-movement':3,
  'item-instance':3, 'dual-actor-item':1,
});
export const candidateReadme = 'candidate-data/README.md';
export const calibration = ['lost.r05','reform.r05'];
export const representatives = [...calibration,'royal-mandate.r10','royal-mandate.r07','royal-mandate.r08','war.r07'];
const size = 106;
const escapePointer = id => id.replaceAll('~','~0').replaceAll('/','~1');
const packPath = /^candidate-data\/[a-z0-9]+(?:-[a-z0-9]+)*-pack\.json$/;
const bindingFields = ['contract','caseId','configId','packVersion','packSha256','readerVersion','bundleSha256','path'];

export function categoryOf(pack) {
  if (pack.actors?.length && pack.inventory?.items.length) return 'dual-actor-item';
  if (pack.actors?.length) return 'actor-movement';
  if (pack.inventory?.items.length) return 'item-instance';
  if (Object.keys(pack.fieldNegotiation.agreements).length === 2) return 'dual';
  return pack.actions.some(action => action.visibleWhen?.excludes?.length)
    ? 'single-with-excludes' : 'single-no-excludes';
}

export function enumerate(rowId, pack) {
  const item = (pointer,id,extra) => ({key:`${rowId}:${pointer}:${id}`,pointer,id,...extra});
  const array = (path,rows,extras) => rows.map((row,i) => item(`${path}/${i}`,row.id,extras?.(row)));
  const object = (path,rows) => Object.keys(rows).map(id => item(`${path}/${escapePointer(id)}`,id));
  return {
    places:array('/nodes',pack.nodes,node => ({terminal:Boolean(node.terminal)})),
    edges:array('/edges',pack.edges,edge => ({from:edge.from,to:edge.to})),
    actions:array('/actions',pack.actions,action => ({at:action.at,target:action.target})),
    agreements:object('/fieldNegotiation/agreements',pack.fieldNegotiation.agreements),
    hotspots:Object.entries(pack.hotspots).flatMap(([at,points]) =>
      array('/hotspots/'+escapePointer(at),points,point => ({at,mode:point.mode}))),
    beats:object('/investigation/investigationBeats',pack.investigation.investigationBeats),
    cards:object('/investigation/investigationCards',pack.investigation.investigationCards),
    links:array('/investigation/investigationLinks',pack.investigation.investigationLinks),
  };
}

function assertTotals(rows) {
  assert.equal(rows.length,size,'independent source rows');
  for (const [kind,count] of Object.entries(denominators)) {
    assert.equal(rows.reduce((sum,row) => sum+row.entries[kind].length,0),count,kind);
  }
  for (const [kind,count] of Object.entries(categoryCounts)) {
    assert.equal(rows.filter(row => row.category === kind).length,count,kind);
  }
}

function readBinding(binding,rowId,seen) {
  assert.deepEqual(Object.keys(binding).sort(),[...bindingFields].sort(),`${rowId}: invalid manifest entry`);
  assert.equal(binding.contract,'legacy-v03',`${rowId}: unsupported contract`);
  assert.equal(binding.readerVersion,'1',`${rowId}: unsupported-reader ${binding.readerVersion}`);
  assert.equal(binding.bundleSha256,null,`${rowId}: expected standalone pack`);
  assert.match(binding.path,packPath,`${rowId}: invalid candidate path`);
  assert.match(binding.packSha256,/^[a-f0-9]{64}$/,`${rowId}: invalid pack digest`);
  for (const [key,value] of Object.entries({caseId:binding.caseId,path:binding.path,rowId})) {
    assert(value && !seen[key].has(value),`${rowId}: duplicate or empty ${key} ${value}`);
    seen[key].add(value);
  }
}

async function readBoundPack(readPack,binding,rowId) {
  const bytes = await readPack(binding.path).catch(error => {
    throw new Error(`${rowId}: ${binding.path}: ${error.message}`,{cause:error});
  });
  const actual = sha256(bytes);
  assert.equal(actual,binding.packSha256,`${rowId}: pack-digest-mismatch ${binding.path}`);
  const pack = JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
  assert.equal(pack.id,binding.caseId,`${rowId}: pack.id`);
  assert.equal(pack.configId,binding.configId,`${rowId}: pack.configId`);
  assert.equal(pack.version,binding.packVersion,`${rowId}: pack.version`);
  return pack;
}

/** candidateRoot is the external story-drafts directory. Paths stay relative to it. */
export async function buildLegacyManifest(ledger,outlineBytes,candidateRoot) {
  assert(candidateRoot,'A bound external candidate root is required');
  const audit = await auditLedger({ledger,outlineBytes,candidateRoot,includeCandidateSources:true});
  assert(!audit.diagnostics.length,JSON.stringify(audit.diagnostics));
  assert.deepEqual(audit.summary.counts,{
    'isolated-candidate':size,'running-reference':7,'forced-pending':17,'group-deferred':2,
  });
  assert.deepEqual(audit.summary.verifiedCandidateBindings,{coverage:92,acceptance:14});
  assert.equal(audit.summary.isolatedAgreements,denominators.agreements);
  const readPack = path => readFile(join(candidateRoot,path));
  const manifest = [], rows = [];
  for (const row of audit.rows.filter(row => row.status === 'isolated-candidate')) {
    const path = 'candidate-data/'+row.candidate.file;
    const bytes = await readPack(path);
    assert.equal(sha256(bytes),row.candidate.sha256,`${row.id}: pack-digest-mismatch ${path}`);
    const pack = JSON.parse(bytes);
    assert(typeof pack.configId === 'string' && pack.configId.trim(),`${row.id}: invalid configId`);
    manifest.push({
      contract:'legacy-v03',caseId:row.candidate.id,configId:pack.configId,packVersion:row.candidate.version,
      packSha256:row.candidate.sha256,readerVersion:'1',bundleSha256:null,path,
    });
    rows.push({
      rowId:row.id,template:row.template,row:row.row,cells:row.cells,category:categoryOf(pack),
      path,caseId:pack.id,packSha256:row.candidate.sha256,readerCommit,
      source:audit.candidateSources[row.id],outlinePointer:'/rows/'+row.id,
      ...(row.references ? {references:row.references} : {}),
      ...(row.sourceDifference ? {sourceDifference:row.sourceDifference} : {}),
      entries:enumerate(row.id,pack),
    });
  }
  assertTotals(rows);
  return {manifest,sourceIndex:{
    schema:1,scope,readerCommit,manifestSha256:digest(manifest),
    outlineSha256:audit.sourceDigest,ledgerSha256:digest(ledger),
    recordSha256:ledger.candidateEvidence,summary:audit.summary,denominators,categoryCounts,rows,
  }};
}

/** The verifier rebuilds all denominators from pinned raw packs. It takes no discovery inputs. */
export async function openBatch(manifest,sourceIndex,candidateRoot) {
  assert.equal(sourceIndex.scope,scope);
  assert.equal(sourceIndex.schema,1);
  assert.equal(sourceIndex.readerCommit,readerCommit,'unsupported reader commit');
  assert.equal(manifest.length,size,'manifest entry count');
  assert.equal(sourceIndex.rows.length,size,'source index row count');
  const seen = {caseId:new Set(),path:new Set(),rowId:new Set()};
  const readPack = path => readFile(join(candidateRoot,path));
  const rows = [];
  for (const [i,binding] of manifest.entries()) {
    const row = sourceIndex.rows[i];
    const {rowId} = row;
    readBinding(binding,rowId,seen);
    assert.equal(row.readerCommit,readerCommit,`${rowId}: unsupported reader commit`);
    assert.equal(row.path,binding.path,`${rowId}: pack path`);
    assert.equal(row.caseId,binding.caseId,`${rowId}: case id`);
    assert.equal(row.packSha256,binding.packSha256,`${rowId}: pack digest`);
    const pack = await readBoundPack(readPack,binding,rowId);
    const entries = enumerate(rowId,pack);
    if (Object.hasOwn(row,'entries')) {
      assert.deepEqual(entries,row.entries,`${rowId}: source pointer or stable id mismatch`);
    }
    assert.equal(categoryOf(pack),row.category,`${rowId}: capability category`);
    const byId = new Map([
      ...pack.actions.map(action => [action.id,action]),
      ...pack.edges.map(edge => [edge.id,{...edge,at:edge.from,type:'travel',target:edge.id}]),
    ]);
    rows.push({...row,entries,binding,pack,byId});
  }
  assertTotals(rows);
  assert.equal(digest(manifest),sourceIndex.manifestSha256,'fixed manifest digest');
  const originalRows = sourceIndex.rows.map((row,i) => ({...row,entries:rows[i].entries}));
  return {rows,manifest,readPack,sourceIndex:{...sourceIndex,rows:originalRows}};
}
