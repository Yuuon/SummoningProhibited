import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {build,bind,registerForAdmission} from './build.mjs';
import {compileTopicInteractions} from './topic-interactions.mjs';
import {digest,sha256} from './producer.mjs';
import {offlineChannel,readSupplies} from '../../dist/field-sources.mjs';
import {supportsReaderVersion} from '../../dist/fixed-pack.mjs';
import {buildV03Command} from '../../dist/v03-adapter.mjs';
import catalog from '../../dist/cases/catalog.json' with {type:'json'};

const [A,S,output]=process.argv.slice(2);
const revision='349f64174051bdd04a3b2cc57083fa6608c671bf';
const legacy='c50b6732462859b19f5c7b1242f884dbd458be6c';
const paused=new Set(['royal-mandate.r05','war.r07']);
const pins={
  'catalog.json':'c91bb2053b0f79a5ce95c673c2ecdc51e711d6057c39b9fb41257537a28569fb',
  'manifest.json':'2d0745ad711fc07ce0e8b93320f15cb508a5eb605598c73bcb41bc582e48250a',
  'fingerprints.json':'c4ba65d656aa1b111b50e442bba75c1683aec33eb8deff9bde19b131f29a9404',
  'partial/manifest.json':'ea1b4c313407191f991156de9edc52fa8faacdc8912b99ab076560dbc517f16f',
};
const git=(...args)=>execFileSync('git',['-C',S,...args],{stdio:['ignore','pipe','pipe']});
const blob=(rev,file)=>git('cat-file','blob',rev+':'+file);
function pinned(file,expected) {
  const bytes=readFileSync(file);
  assert.equal(sha256(bytes),expected,file+' SHA-256 不符');
  return bytes;
}
// Only the three self-contained data modules are evaluated, from verified bytes.
// Never import a producer, directory consumer or executable from SOURCE_BUILD.
function metadata(name) {
  const file='tools/unified/'+name+'.mjs';
  const bytes=pinned(join(S,file),sha256(blob(revision,file)));
  return import('data:text/javascript;base64,'+bytes.toString('base64'));
}
const failure=e=>({code:e.code??e.name,reason:e.message,cause:e.cause});
const errors=[];
function inventory(dir,expected,pattern=/\.json$/) {
  const files=readdirSync(dir).filter(f=>!f.startsWith('._')&&pattern.test(f));
  for(const file of files) if(!expected.includes(file)) errors.push({unexpected:join(dir,file)});
  for(const file of expected) if(!files.includes(file)) errors.push({missing:join(dir,file)});
}

async function inputs() {
  assert(process.argv.length===5&&A&&S&&output,'Usage: node tools/field/audit-cases.mjs A S SOURCE_BUILD');
  assert.equal(git('rev-parse','HEAD').toString().trim(),revision,'S HEAD 不符');
  const {rowToCase,inputPins,origins}=await metadata('rows');
  const {primaryRoutes}=await metadata('routes');
  const {partialReferences}=await metadata('partial-references');
  const ledger=JSON.parse(pinned(join(S,'docs/story-migration/ledger.json'),inputPins.ledger));
  const outline=pinned(join(S,ledger.outline.file),inputPins.outline).toString().split(/\r?\n/);
  for(const [path,hash] of Object.entries(ledger.candidateEvidence)) pinned(join(A,'..',path),hash);
  const files=Object.values(ledger.rows).flatMap(r=>r.candidate?[r.candidate.file]:[]);
  assert.equal(new Set(files).size,106);
  inventory(A,files,/-pack\.json$/);

  const root=join(output,'unified');
  const load=file=>JSON.parse(pinned(join(root,file),pins[file]));
  const {version,rows,runtimeSha256}=load('catalog.json'),manifest=load('manifest.json');
  const partial=load('partial/manifest.json'),fp=load('fingerprints.json');
  pinned(join(output,'tools/unified/pins.mjs'),'96befa110a674068704d4745a57e6b136277917fd4334e9632166052d81faf7c');
  assert.deepEqual([fp.inputs,fp.origins,digest(fp.runtime)],[inputPins,origins,runtimeSha256]);
  for(const [path,hash] of Object.entries({...fp.producers,...fp.runtime})) pinned(join(S,path),hash);
  for(const [path,hash] of Object.entries(fp.runtime)) pinned(join(output,path),hash);
  assert.deepEqual([version,rows.length,rowToCase.size,new Set(rowToCase.values()).size],[1,108,108,108]);
  assert.deepEqual(rows.map(r=>[r.rowId,r.binding.caseId]),[...rowToCase]);
  assert.deepEqual(rows.map(r=>r.binding),manifest);
  assert.deepEqual(Object.keys(primaryRoutes).sort(),[...rowToCase.keys()].sort());
  assert.deepEqual([partial.version,partial.runtimeSha256,Object.keys(partial.cases).sort()],
    [1,runtimeSha256,Object.keys(partialReferences).sort()]);
  for(const [id,ref] of Object.entries(partialReferences)) {
    const r=partial.cases[id];
    assert(!rowToCase.has(r.rowId)&&r.binding.caseId===id);
    for(const key of ['rowId','cells','compiledScope','producer','sourceMapSha256','lastEvent','seed'])
      assert.deepEqual(r[key],ref[key]);
    for(const key of ['packSha256','bundleSha256']) assert.equal(r.binding[key],ref[key]);
  }
  const records=new Map();
  for(const [prefix,list] of [['',rows],['partial/',Object.values(partial.cases)]]) {
    for(const dir of ['cases','source-maps']) inventory(join(root,prefix,dir),list.map(r=>r.binding.caseId+'.json'));
    for(const r of list) {
      const file=r.binding.caseId+'.json';
      assert(!records.has(r.rowId)&&r.runtimeSha256===runtimeSha256);
      assert.equal(r.binding.path,prefix+'cases/'+file);
      assert.equal(r.sourceMap,prefix+'source-maps/'+file);
      records.set(r.rowId,r);
    }
  }
  const table=[];
  for(const {id,domain:category,columns} of ledger.templates) {
    if(!['standard','abnormal'].includes(category)) continue;
    for(let n=4;n<=13;n++) {
      const rowId=id+'.r'+String(n).padStart(2,'0'),record=records.get(rowId);
      const cells=columns.split(':').map(col=>col+n).join(':');
      const scope=paused.has(rowId)?'paused':rowToCase.has(rowId)?'full':record?'partial':'unmapped';
      table.push({rowId,category,cells,scope,ledgerStatus:ledger.rows[rowId].status});
    }
  }
  assert.deepEqual(table.map(r=>r.rowId).sort(),Object.keys(ledger.rows).filter(k=>ledger.rows[k].status!=='group-deferred').sort());
  assert.deepEqual(['full','paused','partial','unmapped'].map(s=>table.filter(r=>r.scope===s).length),[106,2,2,20]);
  assert([...paused].every(id=>rowToCase.has(id))&&records.size===110);
  return {ledger,outline,root,records,primaryRoutes,table,inputPins};
}

function checkReference(r,map,pack,record,inputPins) {
  const s=r.source;
  const selector=s.selector??(s.profile?'campaign='+s.profile:'case='+pack.id);
  assert(record.references.includes('?'+selector),selector);
  if(s.ledgerSha256) assert.equal(s.ledgerSha256,inputPins.ledger);
  const refs=s.files??s.references??map.references??{[s.file]:s.sha256};
  const bytes=new Map();
  for(const [file,hash] of Object.entries(refs)) {
    const raw=blob(s.revision,file);
    assert.equal(sha256(raw),hash,s.revision+':'+file);
    if(s.revision!==legacy) pinned(join(S,file),hash);
    bytes.set(file,raw);
  }
  if(s.sha256) assert.equal(refs[s.path??s.file],s.sha256);
  for(const {instanceId,source,definition} of r.binding.supplies??[]) {
    assert.equal(source.sha256,refs[source.file]);
    const item=JSON.parse(bytes.get(source.file))[source.key];
    assert.equal(item.instanceId,instanceId);
    for(const [k,v] of Object.entries(definition)) assert.equal(item[k],v);
    const local=pack.world.inventory.find(i=>i.id===instanceId);
    assert.deepEqual([local.label,local.origin,local.visual,local.uses,local.width??1,local.height??1,local.rotatable??false],
      [item.label,'bureau',item.itemId,item.maxUses,item.width,item.height,item.rotatable]);
  }
  return {revision:s.revision,selector,files:refs};
}

// Resolve the producer's array and object pointer formats, including explicit world IDs.
function routeFor(map,route,candidate) {
  const pointers=[map.actions,map.edges].flatMap(section=>Array.isArray(section)
    ?section.map(p=>[p.worldId,p]):Object.entries(section??{}));
  assert.equal(new Set(pointers.map(([id])=>id)).size,pointers.length);
  if(candidate) for(const section of ['actions','edges']) {
    const list=Object.values(map[section]);
    assert.deepEqual(list.map(p=>p.path).sort(),candidate[section].map((_,i)=>'/'+section+'/'+i).sort());
    for(const p of list) assert.equal(candidate[section][p.path.split('/').at(-1)].id,p.id,p.path);
  }
  assert(route?.length);
  return route.map((sourceId,i)=>{
    const hits=pointers.filter(([id,p])=>[id,p.id,p.oldId,p.sourceId].includes(sourceId));
    assert.equal(hits.length,1,'主路线第 '+(i+1)+' 步 '+sourceId+' 映射不唯一');
    const [[id,p]]=hits;
    assert(id&&(p.path||p.sourcePointer),sourceId);
    return id;
  });
}

function inspect(ctx,row) {
  const {rowId,cells,scope}=row,{root,ledger,inputPins,outline}=ctx;
  const record=ledger.rows[rowId],r=ctx.records.get(rowId),c=record.candidate;
  let sourceBytes,candidate;
  if(c) {
    row.candidate=c;
    sourceBytes=pinned(join(A,c.file),c.sha256);
    candidate=JSON.parse(sourceBytes);
    assert.deepEqual([candidate.id,candidate.version,Object.keys(candidate.fieldNegotiation.agreements).sort()],
      [c.id,c.version,c.agreements]);
    row.candidateVerified=true;
  }
  if(!r) {
    row.reason=c?'候选已核，无完整生产映射':'台账 '+record.status+'，无完整生产映射';
    return;
  }
  const {binding,producer,source,sourceMap,sourceMapSha256}=r;
  row.production={producer,binding,sourceMap,sourceMapSha256};
  assert.equal(r.cells,cells);
  row.categoryVerified=true;
  const bytes=pinned(join(root,binding.path),binding.packSha256),pack=JSON.parse(bytes);
  const map=JSON.parse(pinned(join(root,sourceMap),sourceMapSha256));
  assert.deepEqual([binding.contract,binding.caseId,binding.configId,binding.packVersion],
    ['system-exploration',pack.id,pack.configId,pack.version]);
  assert.deepEqual([map.row??map.rowId??map.original?.row,map.cells??map.original?.cells,map.source],[rowId,cells,source]);
  if(map.target?.caseId) assert.equal(map.target.caseId,pack.id);
  if(map.target?.selector) assert.equal(map.target.selector,'case='+pack.id);
  const {packSha256,bundleSha256}=binding;
  if(map.kind==='registered-world-pilot') {
    assert(scope==='paused'&&packSha256===inputPins.pilot&&bundleSha256===null);
    row.production.bundle='pilot-no-bundle';
  } else if(map.original) {
    const entry={id:pack.id,label:pack.title,localPreview:true};
    assert.equal(bundleSha256,digest({[binding.path]:packSha256,'source-map.json':sourceMapSha256,
      'comparison-entry.json':digest(entry)}));
    row.production.bundle='file-manifest';
  } else {
    assert.equal(bundleSha256,digest({packSha256,sourceMap:map}));
    row.production.bundle='pack-and-map';
  }
  if(source.revision) {
    assert(record.status==='running-reference'||scope==='paused');
    row.source={kind:scope==='paused'?source.kind??map.kind:record.status,...checkReference(r,map,pack,record,inputPins)};
  } else {
    assert(record.status==='isolated-candidate'&&map.kind==='isolated-comparison'&&map.target.caseId===pack.id);
    for(const k of ['id','file','version','sha256']) assert.equal(source[k],c[k],k);
    assert.equal(source.configId,candidate.configId);
    const ref=map.sourceReference;
    if(ref) {
      pinned(join(A,'..',ref.draft),ref.draftSha256);
      assert.equal(sha256(outline[ref.outlineLine-1]),ref.outlineRowSha256);
    }
    row.source={kind:record.status,...source};
  }
  row.sourceVerified=true;
  row.production.verified=true;
  if(scope==='paused') {
    row.reason=record.sourceDifference??'暂停，固定试点与候选分列';
    return;
  }
  if(scope==='partial') {
    assert.equal(map.compiledScope,r.compiledScope);
    assert(!pack.world.returnSites.length&&!pack.world.negotiation.offers.length&&!pack.story.endings?.length);
    assert(r.lastEvent.actionIds.every(id=>Object.hasOwn(map.actions,id)));
    row.reason=r.compiledScope;
    return;
  }
  const route=routeFor(map,ctx.primaryRoutes[rowId],candidate);
  assert(route.at(-1).startsWith('return:'),'主路线缺手动送还');
  row.routeSteps=route.length;
  row.routeSha256=digest(route);
  return {row,binding,bytes,pack,map,route,candidate,sourceBytes};
}

// Describe pack features on both success and rejection. Only the real gates decide admission.
function diagnose({binding,pack:{world:w}}) {
  const fields=[],missing=[];
  const allowed=['entities','facts','links','inventory','identitySources','returnSites','negotiation',
    'identityProof','refusals','fieldwork'];
  for(const key of Object.keys(w)) if(!allowed.includes(key)) fields.push('world.'+key);
  for(const key of ['fieldwork','identityProof','negotiation']) if(!w[key]) missing.push('world.'+key);
  for(const [key,list] of Object.entries(w.fieldwork??{}))
    if(!['topics','pickups'].includes(key)&&list.length) fields.push('world.fieldwork.'+key);
  const topics=w.fieldwork?.topics??[];
  for(const t of topics) {
    if(t.present) fields.push('topics.'+t.id+'.present='+JSON.stringify(t.present)+'，地点 '+t.at);
    if(t.requiresIdentity&&!w.entities.find(e=>e.id===t.target)?.summoned)
      fields.push('topics.'+t.id+'.requiresIdentity='+t.requiresIdentity+'，目标 '+t.target);
  }
  const checks=w.negotiation?.materialChecks??[];
  for(const c of checks) for(const key of ['witness','prevention'])
    if(c[key]) fields.push('materialChecks.'+c.resultFact+'.'+key);
  for(const offer of w.negotiation?.offers??[]) {
    for(const key of ['cost','basisAction','present']) if(Object.hasOwn(offer,key)) fields.push('offers.'+offer.id+'.'+key);
    if(checks.length&&!checks.some(c=>offer.requires.includes(c.resultFact))) {
      const via=topics.filter(t=>t.records.some(id=>offer.requires.includes(id)));
      fields.push('offers.'+offer.id+'.requires='+JSON.stringify(offer.requires)+'，materialChecks 结果 '+checks.map(c=>c.resultFact)+
        via.map(t=>'，topics.'+t.id+'.requires='+JSON.stringify(t.requires??[])).join(''));
    }
  }
  const supplies=readSupplies(binding);
  for(const i of w.inventory) if(!i.source&&(i.itemId!==undefined||i.uses!==null)&&
    !offlineChannel(w)&&!supplies?.some(row=>row.instanceId===i.id))
    missing.push('world.inventory.'+i.id+'.source');
  const legacyEntityFields=['records','testimony','checks','comparisons'].filter(k=>w.entities.some(e=>e[k]));
  return {readerVersion:binding.readerVersion,readerSupported:supportsReaderVersion(binding.readerVersion),
    unsupportedBinding:binding.supplies&&!supplies?['supplies']:[],fields,missing,legacyEntityFields};
}

function blocker(error,capability) {
  if(error.code==='invalid-binding') return 'binding-format';
  if(error.code==='unsupported-reader') return 'reader-version';
  if(error.message==='缺少物品来源。') return 'item-registration';
  if(error.message==='自由探索世界数据无效。') {
    if(capability.fields.length) return 'world-protocol';
    if(capability.missing.length) return 'missing-world-data';
  }
  return error.code??error.name;
}

function registration({row,binding}) {
  return {id:binding.caseId,binding,localPreview:true,roundOnly:true,
    round:{scriptId:row.rowId,category:row.category,weight:1,inventoryMode:'shared-field'}};
}

function verifyResult({pack,map,candidate},state) {
  const {world,story}=pack,{verified,history,consentReceipt:receipt,report}=state.field;
  const subject=world.entities.find(e=>e.summoned).id;
  const agreement=history[receipt.revision-1],last=history.at(-1);
  assert.equal(verified,subject);
  assert(history.slice(0,receipt.revision-1).some(({event:e})=>
    e.type==='identified'&&e.outcome==='confirmed'&&e.target===subject));
  assert(receipt.consent===true&&receipt.recipientId===subject&&receipt.revision<history.length);
  const {handoff}=world;
  if(handoff) {
    assert(!world.negotiation&&!candidate&&handoff.recipient===subject);
    let revision=history.findIndex(h=>h.event.type==='identified'&&h.event.outcome==='confirmed'&&h.event.target===subject)+1;
    for(const [verb,type,target,record] of [
      ['request','requested',subject,handoff.request],['reserve','reserved',handoff.attendant,handoff.reservation],
      ['receive','received',handoff.attendant,handoff.placement],['acknowledge','acknowledged',subject,handoff.consent],
    ]) {
      const index=history.findIndex(h=>h.id===verb+':'+target);
      assert(index>=revision&&state.field.evidence.includes(record));
      assert.deepEqual(history[index],{id:verb+':'+target,args:{targetId:target},event:{type,target,facts:[record]}});
      revision=index+1;
    }
    assert.deepEqual(receipt,{recipientId:subject,consent:true,offerId:'acknowledge:'+subject,
      evidenceId:handoff.placement,revision,elapsed:state.field.elapsed});
    assert.equal(revision,history.length-1);
    assert(!Object.hasOwn(last.event,'offer')&&!Object.hasOwn(report,'endingId'));
  } else if(world.transfer?.immediate) {
    const t=world.transfer,{transaction:tx,objectHolders,actorPositions,evidence}=state.field;
    const q=t.quotes.find(q=>q.id===receipt.offerId);
    assert(q&&t.recipient===subject&&t.reverse.from===subject&&t.reverse.to===t.source);
    assert(t.present.every(id=>actorPositions[id]===t.at)&&objectHolders[t.reverse.object]===t.reverse.to);
    assert.deepEqual(tx,{id:t.id,source:t.source,handler:t.handler,recipient:subject,at:t.at,revision:receipt.revision,
      offer:q.id,payment:{kind:'money',amount:q.amount,unit:q.unit},reverse:t.reverse});
    assert.equal(receipt.transferRevision,history.length-1);
    assert.equal(receipt.revision,receipt.transferRevision);
    const args={targetId:t.target,transferId:t.id,recipientId:subject,quoteId:q.id,amount:q.amount,unit:q.unit};
    assert.deepEqual(agreement,{id:'transfer:'+t.target+':'+q.id,args,
      event:{type:'transferred',target:t.target,at:t.at,trade:t.id,offer:q.id,facts:[t.receipt]}});
    const price=history.findIndex(h=>h.id==='quote:'+t.target+':'+q.id);
    assert(price>0&&price<receipt.revision-1&&history[price].event.type==='quoted'&&evidence.includes(t.receipt));
    assert.deepEqual(history[price].args,args);
    assert(history.slice(0,price).some(h=>h.id==='gather:'+t.target&&h.event.type==='gathered'));
    assert.deepEqual(report.witness,{...story.trade.witness,amount:q.amount,unit:q.unit});
  } else assert.deepEqual([agreement.event.type,agreement.event.target,agreement.event.offer],
    ['agreed',subject,receipt.offerId]);
  for(const basis of receipt.actionBasis??[]) {
    const origin=history[basis.revision-1];
    assert(basis.revision<receipt.revision&&origin.id===basis.actionId&&origin.event.facts.includes(basis.record));
  }
  const endingId=handoff?undefined:receipt.offerId;
  assert.deepEqual([last.id,last.event.type,last.event.target,last.event.basis,last.event.offer],
    ['return:'+subject,'returned',subject,'voluntary',endingId]);
  assert.deepEqual(report.returnAuthorization,{target:subject,kind:'voluntary',consent:true});
  assert.equal(report.endingId,endingId);
  const ending=story.endings.find(({when:w})=>{
    if(w.offer!==endingId||w.target!==subject||w.basis!=='voluntary') return false;
    if(!world.transfer?.immediate||!w.state) return true;
    const {facts,excludes,seen,...extra}=w.state;
    assert.deepEqual(extra,{});
    return facts.every(id=>state.field.evidence.includes(id))&&!excludes.some(id=>state.field.evidence.includes(id))&&
      (!seen||history.slice(0,-1).some(h=>h.id===seen));
  });
  assert(ending?.result&&ending.result===report.outcome.result);
  if(candidate) {
    const sourceId=map.actions[agreement.id].id;
    assert.deepEqual(report.outcome,candidate.fieldNegotiation.agreements[sourceId].outcome);
  }
  assert.equal(state.reports.length,state.index+1);
  assert.deepEqual(state.reports.at(-1).outcome,report.outcome);
  assert.equal(state.reports.at(-1).breakdown.total,report.score);
  return {subject,consentRevision:receipt.revision,returnAction:last.id,authorization:report.returnAuthorization,
    endingId:report.endingId,score:report.score,outcome:report.outcome};
}

async function attempt(target,peer) {
  const {binding}=target,id=binding.caseId;
  const result={caseId:id,registeredByDefault:catalog.some(c=>c.id===id),capability:diagnose(target),
    strict:{build:null,registerForAdmission:null},first:null,completion:null,cold:{},settled:false,passed:false};
  let stage='pair',step=0,actionId;
  try {
    assert(peer&&peer.row.rowId!==target.row.rowId,'缺独立已审配对');
    result.peer={rowId:peer.row.rowId,caseId:peer.binding.caseId};
    const pair=[target,peer],rows=pair.map(registration);
    const data=new Map(pair.map(c=>['/'+c.binding.path,c.bytes]));
    stage='admission';
    const gates=await Promise.allSettled([build({rows,data:new Map(data)}),registerForAdmission(rows,data)]);
    for(const [i,name] of ['build','registerForAdmission'].entries())
      result.strict[name]=gates[i].status==='fulfilled'?true:failure(gates[i].reason);
    assert.deepEqual(result.strict.build,result.strict.registerForAdmission,'两道准入结果冲突');
    if(gates[0].status==='rejected') throw gates[0].reason;
    const {config,packs}=gates[0].value;
    assert.deepEqual(config,gates[1].value.config);
    assert.deepEqual(packs.get(id),target.pack);
    assert.equal(packs.size,2);
    result.version=config.version;
    let {engine}=gates[0].value;
    let state=engine.createV03Run();
    const send=command=>{
      const next=engine.v03Dispatch(state,command);
      assert(next.ok,JSON.stringify(next.reason));
      assert.equal(next.state.revision,state.revision+1);
      state=next.state;
    };
    // Both launch and home draw entropy. The room generates the plan and records each draw.
    const run=actionId=>{
      const original=Object.getOwnPropertyDescriptor(crypto,'getRandomValues');
      try {
        crypto.getRandomValues=a=>a.fill(7);
        send({type:'run',actionId,args:{},revision:state.revision});
      } finally {
        if(original) Object.defineProperty(crypto,'getRandomValues',original);
        else delete crypto.getRandomValues;
      }
    };
    const cold=async label=>{
      stage='cold-'+label;
      const raw=JSON.stringify(state),view=engine.v03View(state);
      engine=(await registerForAdmission(rows,data)).engine;
      const restored=engine.loadV03Save(raw);
      assert(restored,'冷读拒绝');
      assert.deepEqual(restored,state);
      assert.deepEqual(engine.v03View(restored),view);
      state=restored;
      result.cold[label]={revision:state.revision,sha256:sha256(raw)};
    };
    stage='launch';
    run('launch');
    result.first=state.field?.caseId??null;
    result.draw=state.history[0].draw;
    assert.equal(result.draw,7);
    assert.deepEqual(state.plan.stages.map(t=>t.caseRef),rows.map(r=>r.id));
    assert.equal(result.first,id);
    assert.equal(state.index,0);
    await cold('opening');
    for(const [i,c] of pair.entries()) {
      step=0;
      if(i) {stage='advance';run('advance')}
      stage=i?'peer':'route';
      const caseId=c.binding.caseId;
      assert.deepEqual([state.index,state.phase,state.field.caseId,state.field.revision,state.field.evidence],
        [i,'field',caseId,0,[]]);
      const actions=[];
      if(!i) result.actions=actions;
      for(const planned of c.route) {
        stage=i?'peer':'route';
        actionId=planned;
        step++;
        const view=engine.v03View(state),matches=view.actions.filter(a=>a.id===actionId);
        const [a]=matches;
        assert(matches.length===1&&a.enabled&&view.hotspots.some(h=>h.actions.includes(actionId)),
          JSON.stringify({position:view.position,blocked:a?.disabledReason??'未公开或不唯一'}));
        if(step===c.route.length) {
          assert(state.field.verified&&state.field.consentReceipt?.consent&&actionId==='return:'+state.field.verified);
          assert.equal(state.field.phase,'explore');
        }
        send(buildV03Command(view,a));
        assert.equal(state.field.history.at(-1).id,actionId);
        actions.push(actionId);
        assert.equal(state.field.phase,step===c.route.length?'complete':'explore');
        if(!i&&step===Math.floor(c.route.length/2)) await cold('middle');
      }
      stage=i?'peer-result':'result';
      assert.equal(state.phase,i?'settlement':'between');
      const proof=verifyResult(c,state);
      if(!i) result.completion=proof;
      await cold(i?'settlement':'complete');
      actionId=undefined;
    }
    stage='home';
    const reports=state.reports;
    run('home');
    assert(state.phase==='room'&&state.lastSettlement.finished);
    assert.deepEqual(state.lastSettlement.reports,reports);
    assert.equal(state.wallet,reports.reduce((n,r)=>n+Math.floor(r.breakdown.total/config.scorePerCurrency),0));
    await cold('home');
    result.settled=result.passed=true;
  } catch(e) {
    result.failure={stage,step,actionId,blocker:blocker(e,result.capability),...failure(e)};
  }
  return result;
}

function directCounts(table) {
  const full=table.filter(r=>r.scope==='full');
  const count=test=>full.filter(r=>r.direct&&test(r.direct)).length;
  const labels=['opening','middle','complete','settlement','home'];
  return {
    sourceProduction:full.filter(r=>r.sourceVerified===true&&r.production?.verified===true).length,
    build:count(r=>r.strict.build===true),
    registerForAdmission:count(r=>r.strict.registerForAdmission===true),
    first:count(r=>r.first&&r.first===r.caseId&&r.failure?.stage!=='launch'),
    completion:count(r=>r.completion),
    cold:Object.fromEntries(labels.map(label=>[label,count(r=>r.cold[label])])),
    settled:count(r=>r.settled===true),
  };
}

async function audit() {
  const ctx=await inputs(),cases=new Map(),variants=new Map();
  for(const row of ctx.table) {
    try {
      const c=inspect(ctx,row);
      if(c) cases.set(row.rowId,c);
    } catch(e) {
      row.failure={stage:'source-or-production',step:0,...failure(e)};
      errors.push({rowId:row.rowId,...row.failure});
    }
  }
  // Only the current build's pinned registrations qualify as additional variants.
  // Recompile against the actual parent so a fixture can never replace a bad input.
  try {
    const built=await build(A);
    for(const {id,binding,round} of built.rows) {
      const parent=cases.get(round.scriptId);
      if(!parent) continue;
      const {pack,sourceMap:map}=compileTopicInteractions(parent,parent.sourceBytes);
      assert.deepEqual(bind(pack,map),binding);
      assert.deepEqual(pack,built.packs.get(id));
      assert.deepEqual(pack.story,parent.pack.story);
      assert(pack.interactions&&binding.packSha256!==parent.binding.packSha256);
      const bytes=built.data.get('/'+binding.path);
      assert.equal(sha256(bytes),binding.packSha256);
      const route=routeFor(map,ctx.primaryRoutes[round.scriptId],parent.candidate);
      variants.set(round.scriptId,{...parent,pack,map,binding,bytes,route});
    }
  } catch(e) {errors.push({stage:'current-build',...failure(e)})}
  const summary={revision,ledger:ctx.inputPins.ledger,pins,rows:ctx.table.length,scopes:{},attempted:0,passed:0,
    variants:variants.size,variantsPassed:0,failures:{},errors};
  // Independent reviewed bundles from five-sample keep a broken fixture local to its row.
  const reserves=new Set(['a853212e328634a612cff6209ee14e5a3da658a888acdc6b1e674b16385f2fa1',
    'ddfb17be4bae3d3ab5df551d9b5b2f81e833ccf0412be6293154cb8020fd4ce6']);
  const peers=[...variants.values()];
  for(const c of cases.values()) if(reserves.has(c.binding.bundleSha256)) peers.push(c);
  for(const row of ctx.table) {
    summary.scopes[row.scope]=(summary.scopes[row.scope]??0)+1;
    const c=cases.get(row.rowId);
    row.direct=null;
    if(c) {
      const peer=peers.find(p=>p.row.rowId!==row.rowId);
      row.direct=await attempt(c,peer);
      if(row.direct.strict.build!==null) summary.attempted++;
      const {passed,failure:f}=row.direct;
      row.conversion=row.direct.strict.build===true?'unchanged':'no-verified-lossless-adapter';
      if(passed) summary.passed++;
      else {
        const key=f.stage+'/'+f.blocker;
        summary.failures[key]=(summary.failures[key]??0)+1;
      }
      const v=variants.get(row.rowId);
      if(v) {
        row.variant={producer:'topic-interactions',binding:v.binding,sourceMapSha256:digest(v.map),
          ...await attempt(v,peer)};
        if(row.variant.passed) summary.variantsPassed++;
      }
    }
    console.log(JSON.stringify(row));
  }
  summary.direct=directCounts(ctx.table);
  console.error(JSON.stringify(summary));
  if(errors.length||summary.passed!==106||summary.variantsPassed!==2) process.exitCode=1;
}

audit().catch(e=>{
  console.error(JSON.stringify({stage:'inputs',...failure(e)}));
  process.exitCode=1;
});
