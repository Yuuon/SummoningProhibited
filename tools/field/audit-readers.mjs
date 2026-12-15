import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {digest,sha256} from './producer.mjs';

const revision='349f64174051bdd04a3b2cc57083fa6608c671bf';
const baseline='7ee0e2965916702e64f42d7fbb6a2546452940dc09afbf972dfad77773ef0fa4';
function pinned(root,path,hash) {
  const bytes=readFileSync(resolve(root,path));
  assert.equal(sha256(bytes),hash,path);
  return bytes;
}

// Independent of current admission. Only S supplies executable code.
export async function references([A,S,build]) {
  assert(A&&S&&build,'Expected A S SOURCE_BUILD');
  const git=(...args)=>execFileSync('git',['-C',S,...args],{stdio:['ignore','pipe','pipe']});
  assert.equal(git('rev-parse','HEAD').toString().trim(),revision);
  const root=resolve(build,'unified');
  const data=(path,hash)=>JSON.parse(pinned(root,path,hash));
  const {rows,runtimeSha256}=data('catalog.json','c91bb2053b0f79a5ce95c673c2ecdc51e711d6057c39b9fb41257537a28569fb');
  assert.deepEqual(rows.map(r=>r.binding),data('manifest.json','2d0745ad711fc07ce0e8b93320f15cb508a5eb605598c73bcb41bc582e48250a'));
  const fp=data('fingerprints.json','c4ba65d656aa1b111b50e442bba75c1683aec33eb8deff9bde19b131f29a9404');
  assert.equal(digest(fp.runtime),runtimeSha256);
  for(const [path,hash] of Object.entries({...fp.runtime,...fp.producers})) pinned(S,path,hash);
  for(const [path,hash] of Object.entries(fp.runtime)) pinned(build,path,hash);
  const from=path=>import(pathToFileURL(resolve(S,path)));
  for(const file of ['rows','routes','consumer-core']) {
    const path='tools/unified/'+file+'.mjs';
    pinned(S,path,sha256(git('cat-file','blob',revision+':'+path)));
  }
  const {rowToCase,inputPins}=await from('tools/unified/rows.mjs');
  assert.deepEqual(inputPins,fp.inputs);
  assert.deepEqual(rows.map(r=>[r.rowId,r.binding.caseId]),[...rowToCase]);
  const ledger=JSON.parse(pinned(S,'docs/story-migration/ledger.json',inputPins.ledger));
  const outline=pinned(S,ledger.outline.file,inputPins.outline).toString().split(/\r?\n/);
  const {primaryRoutes,alternateRoutes}=await from('tools/unified/routes.mjs');
  const {createFixedCaseConsumer,readerVersionForPack}=await from('tools/unified/consumer-core.mjs');
  const {buildV03Command}=await from('dist/v03-adapter.mjs');
  // 25c36ca supported only these two readers. Pin the exact rejected row set as well.
  const gaps=rows.filter(r=>!['royal-mandate.r05','war.r07'].includes(r.rowId)&&
    !['unified-1','unified-6'].includes(r.binding.readerVersion));
  assert.equal(gaps.length,54);
  assert.equal(sha256(JSON.stringify(gaps.map(r=>r.rowId).sort())),baseline);
  return gaps.map(({rowId,cells,binding,source,sourceMap,sourceMapSha256,producer,seed=7})=>{
    const {candidate:c,status}=ledger.rows[rowId];
    const {domain:category,columns}=ledger.templates.find(t=>rowId.startsWith(t.id+'.'));
    assert.equal(cells,columns.split(':').map(col=>col+Number(rowId.split('.r')[1])).join(':'));
    assert.equal(status,'isolated-candidate');
    const candidate=JSON.parse(pinned(A,c.file,c.sha256));
    assert.deepEqual([candidate.id,candidate.version,Object.keys(candidate.fieldNegotiation.agreements).sort()],
      [c.id,c.version,c.agreements]);
    const bytes=pinned(root,binding.path,binding.packSha256),pack=JSON.parse(bytes),map=data(sourceMap,sourceMapSha256);
    assert.deepEqual([map.row??map.rowId,map.cells,map.source,map.target.caseId,readerVersionForPack(pack)],
      [rowId,cells,source,pack.id,binding.readerVersion]);
    for(const k of ['id','version','file','sha256']) assert.equal(source[k],c[k]);
    assert.equal(source.configId,candidate.configId);
    assert.equal(binding.bundleSha256,digest({packSha256:sha256(bytes),sourceMap:map}));
    const ref=map.sourceReference;
    if(ref) {
      pinned(resolve(A,'..'),ref.draft,ref.draftSha256);
      assert.equal(sha256(outline[ref.outlineLine-1]),ref.outlineRowSha256);
    }
    const pointers=['actions','edges'].flatMap(key=>{
      const entries=Array.isArray(map[key])?map[key].map(p=>[p.worldId,p]):Object.entries(map[key]);
      assert.deepEqual(entries.map(([,p])=>p.path).sort(),candidate[key].map((_,i)=>'/'+key+'/'+i).sort());
      for(const [,p] of entries) assert.equal(candidate[key][p.path.split('/').at(-1)].id,p.id);
      return entries;
    });
    function lookup(id) {
      const hits=pointers.filter(([key,p])=>[key,p.id,p.sourceId,p.oldId].includes(id));
      if(hits.length!==1||!hits[0][0]||pointers.filter(([k])=>k===hits[0][0]).length!==1) throw Object.assign(new Error(id),{
        code:hits[0]?.[0]?'ambiguous-map':'missing-map',hits:hits.map(([key])=>key)});
      return hits[0][0];
    }
    const originals=new Map(pointers.map(([id,p])=>[id,p.path.slice(1).split('/').reduce((o,k)=>o[k],candidate)]));
    const consumer=()=>createFixedCaseConsumer({manifest:[binding],readPack:path=>pinned(root,path,binding.packSha256),sha256});
    return {rowId,category,producer,binding,sourceMapSha256,pack,bytes,map,candidate,originals,consumer,seed,buildV03Command,lookup,
      routes:{primary:primaryRoutes[rowId],alternate:alternateRoutes[rowId]}};
  });
}

export async function cold(c,session) {
  const copy=await c.consumer().loadSave(session.raw);
  assert.equal(copy.raw,session.raw);
  assert.deepEqual(copy.view(),session.view());
  assert.deepEqual(copy.reviewField(),session.reviewField());
  return copy;
}

export function command(view,id,builder) {
  const matches=view.actions.filter(a=>a.id===id),[action]=matches;
  const points=view.hotspots.filter(h=>h.actions.includes(id));
  const code=!matches.length?'missing-action':matches.length>1?'ambiguous-action':
    !points.length?'hidden-action':points.length>1?'ambiguous-hotspot':!action.enabled?'disabled-action':null;
  if(code) throw Object.assign(new Error(id),{code,reason:action?.disabledReason});
  return builder(view,action);
}

async function trace(c,route) {
  const steps=[],result={planned:route?.length??0,passed:0,cold:0,steps,complete:false};
  let source,id,position,stage='route';
  try {
    if(!route?.length) throw Object.assign(new Error('No route'),{code:'missing-route'});
    stage='opening';
    let session=await cold(c,await c.consumer().createRun(c.binding,c.seed));
    assert.equal(session.view().revision,0);
    result.cold++;
    for(source of route) {
      const view=session.view();
      position=view.position;
      stage='route';
      id=undefined;
      if(view.phase!=='explore') throw Object.assign(new Error(view.phase),{code:'early-stop'});
      stage='map';
      id=c.lookup(source);
      stage='command';
      const cmd=command(view,id,c.buildV03Command);
      const original=c.originals.get(id),cost=view.actions.find(a=>a.id===id).cost;
      assert.deepEqual([position,cost],[original.at??original.from,original.cost]);
      stage='dispatch';
      const next=session.submit(cmd);
      if(!next.ok) throw Object.assign(new Error(id),{code:'dispatch-rejected',reason:next.reason});
      const {state}=JSON.parse(next.session.raw),entry=state.history.at(-1);
      assert.deepEqual([entry.id,state.revision],[id,view.revision+1]);
      steps.push({source,position,cost,...entry,elapsed:state.elapsed,phase:state.phase});
      result.passed++;
      stage='effect';
      assert.equal(state.elapsed,view.elapsed+cost);
      if(original.grant) assert(entry.event.facts?.includes(original.grant),original.grant);
      stage='cold';
      session=await cold(c,next.session);
      result.cold++;
    }
    stage='terminal';
    if(session.view().phase!=='complete') throw Object.assign(new Error(session.view().phase),{code:'incomplete'});
    stage='authorization';
    const {state}=JSON.parse(session.raw);
    const {verified,report,consentReceipt:receipt}=state,last=steps.at(-1),agreement=steps[receipt.revision-1];
    assert.equal(verified,c.pack.world.entities.find(e=>e.summoned).id);
    assert(steps.slice(0,receipt.revision-1).some(({event:e})=>e.type==='identified'&&e.target===verified&&e.outcome==='confirmed'));
    assert(receipt.consent&&receipt.recipientId===verified&&receipt.revision<steps.length);
    assert.deepEqual([agreement.event.type,agreement.event.target,agreement.event.offer],['agreed',verified,receipt.offerId]);
    assert.deepEqual([state.phase,last.id,last.event.type,last.event.target,last.event.basis,last.event.offer,report.endingId],
      ['complete','return:'+verified,'returned',verified,'voluntary',receipt.offerId,receipt.offerId]);
    assert.deepEqual(report.returnAuthorization,{target:verified,kind:'voluntary',consent:true});
    stage='effect';
    assert.deepEqual(report.outcome,c.candidate.fieldNegotiation.agreements[c.originals.get(agreement.id).id].outcome);
    Object.assign(result,{complete:true,receipt,report,saveSha256:sha256(session.raw)});
  } catch({code,message,reason,hits}) {
    result.failure={stage,source,id,position,code,message,reason,hits};
  }
  return result;
}

// Keep actual rules (including nested trigger and exclusion conditions) beside
// event/receipt evidence. Group by observed operations, never by version alone.
function configuration({world:w,evaluation}) {
  const {entities,facts,links,inventory,fieldwork,identitySources,identityProof,returnSites,refusals,negotiation,...rules}=w;
  return {rules,negotiation,refusals,returnSites,identitySources,identityProof,relocations:fieldwork?.relocations,
    topics:fieldwork?.topics,best:evaluation.best};
}
function capabilities(config,paths) {
  const unique=xs=>[...new Set(xs)].sort();
  const rules=[];
  function visit(prefix,rule) {
    if(Array.isArray(rule)) return rule.forEach(r=>visit(prefix,r));
    if(!rule||typeof rule!=='object') return;
    for(const [k,v] of Object.entries(rule)) {
      const name=prefix+k;
      rules.push(['method','mode','operation','scope','kind'].includes(k)?name+'='+v:name);
      visit(name+'.',v);
    }
  }
  visit('',config.rules);
  visit('offer.',config.negotiation.offers);
  visit('comparison.',config.negotiation.materialChecks);
  visit('relocation.',config.relocations);
  const observed=paths.map(p=>p.steps.map(s=>s.id.split(':')[0]+'/'+s.event.type));
  const operations=unique(observed.flat());
  return {rules:unique(rules),operations,common:operations.filter(key=>observed.every(path=>path.includes(key))),
    receipts:unique(paths.flatMap(p=>Object.keys(p.receipt??{}))),
    terminal:unique(paths.map(p=>p.complete?p.report.returnAuthorization.kind:p.failure.stage))};
}
export async function audit(cases) {
  const groups={},failures=[];
  let passed=0,steps=0,coldReads=0;
  for(const c of cases) {
    const {rowId,binding,sourceMapSha256,producer}=c,config=configuration(c.pack);
    const paths={};
    for(const [name,route] of Object.entries(c.routes)) {
      const path=paths[name]=await trace(c,route);
      steps+=path.passed;
      coldReads+=path.cold;
      if(path.complete) passed++;
      else failures.push({rowId,name,passed:path.passed,...path.failure});
    }
    const signature=capabilities(config,Object.values(paths));
    const group=groups[binding.readerVersion]??=[];
    const key=digest(signature);
    let entry=group.find(g=>g.key===key);
    if(!entry) group.push(entry={key,...signature,rows:[]});
    entry.rows.push(rowId);
    console.log(JSON.stringify({rowId,category:c.category,source:c.map.source,binding,sourceMapSha256,producer,config,signature,paths}));
  }
  console.error(JSON.stringify({revision,baseline,rows:cases.length,versions:Object.keys(groups).length,passed,steps,coldReads,failures,groups}));
  if(failures.length) process.exitCode=1;
}
if(import.meta.main) await audit(await references(process.argv.slice(2)));
