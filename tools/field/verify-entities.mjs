import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {build,registerForAdmission} from './build.mjs';
import {prerequisites,protocol} from './browser-protocols.mjs';
import {sha256,digest} from './producer.mjs';
import {createSystemExploration} from '../../dist/system-exploration.mjs';
import {buildV03Command} from '../../dist/v03-adapter.mjs';
import {adaptRuntimeView} from '../../dist/v04-route.mjs';
import {fieldOptions} from '../../dist/field-actions.mjs';
import {SAFE_SCENE} from '../../dist/hud-gl.mjs';
import {hotspots,pointInHotspot} from '../../dist/scene-gl.mjs';

const [A,S,production]=process.argv.slice(2);
assert(process.argv.length===5&&A&&S&&production,'Usage: node tools/field/verify-entities.mjs A S SOURCE_BUILD');
const baseline='5b23d3979b082c4d1b549d6f41597b241a711e24';
const history='7c52b3fc07f71707f036d1f82440251c1629fba3';
const git=(dir,...args)=>execFileSync('git',['-C',dir,...args],{stdio:['ignore','pipe','pipe']});
const blob=(dir,rev,path)=>git(dir,'cat-file','blob',rev+':'+path);
assert.equal(git(S,'rev-parse','HEAD').toString().trim(),'349f64174051bdd04a3b2cc57083fa6608c671bf');
const root=join(production,'unified');
function pinned(file,hash) {
  const bytes=readFileSync(file);
  assert.equal(sha256(bytes),hash,file);
  return bytes;
}
const {rows:catalog}=JSON.parse(pinned(join(root,'catalog.json'),'c91bb2053b0f79a5ce95c673c2ecdc51e711d6057c39b9fb41257537a28569fb'));
const fp=JSON.parse(pinned(join(root,'fingerprints.json'),'c4ba65d656aa1b111b50e442bba75c1683aec33eb8deff9bde19b131f29a9404'));
const ledger=JSON.parse(pinned(join(S,'docs/story-migration/ledger.json'),fp.inputs.ledger));
for(const [file,hash] of Object.entries({...fp.producers,...fp.runtime})) if(file.endsWith('.mjs')) pinned(join(S,file),hash);
pinned(join(S,'tools/unified/routes.mjs'),'85206302e597f6854b27a1b52e347ec91b2c12a3aebb969ff3d857d5f6044250');
const reference=file=>import(pathToFileURL(resolve(S,file)));
const {createSystemExploration:original}=await reference('dist/system-exploration.mjs');
const {primaryRoutes}=await reference('tools/unified/routes.mjs');

// Give each revision its own module graph, including relative JSON imports.
// No checkout, rewritten module text or executable from SOURCE_BUILD.
async function snapshot(revision,read,files) {
  const prefix='snapshot://'+revision+'/';
  const hooks=registerHooks({
    resolve(spec,ctx,next) {
      if(spec.startsWith(prefix)||ctx.parentURL?.startsWith(prefix)&&spec.startsWith('.'))
        return {shortCircuit:true,url:new URL(spec,ctx.parentURL).href};
      return next(spec,ctx);
    },
    load(url,ctx,next) {
      if(!url.startsWith(prefix)) return next(url,ctx);
      const path=url.slice(prefix.length);
      assert(/^(dist|tools\/field)\/[a-z0-9./-]+\.(mjs|json)$/.test(path),path);
      return {shortCircuit:true,format:path.endsWith('.json')?'json':'module',source:read(path)};
    },
  });
  try {return await Promise.all(files.map(file=>import(prefix+file)))}
  finally {hooks.deregister()}
}
const [old,oldField]=await snapshot(baseline,file=>blob('.',baseline,file),
  ['tools/field/build.mjs','dist/system-exploration.mjs']);

async function sourceFor(row,map) {
  const {source:s,rowId}=row,record=ledger.rows[rowId];
  if(!s.revision) {
    assert.deepEqual([record.status,map.kind],['isolated-candidate','isolated-comparison']);
    for(const k of ['id','file','version','sha256']) assert.equal(s[k],record.candidate[k]);
    return JSON.parse(pinned(join(A,s.file),s.sha256));
  }
  assert.deepEqual([record.status,s.revision,s.path,map.kind],['running-reference',history,'dist/v04-expedition-case.mjs','comparison']);
  assert(record.references.includes('?'+s.selector)&&map.references[s.path]===s.sha256);
  const files=new Map();
  for(const [path,hash] of Object.entries(map.references)) {
    const bytes=blob(S,history,path);
    assert.equal(sha256(bytes),hash,path);
    pinned(join(S,path),hash);
    files.set(path,bytes);
  }
  const [module]=await snapshot(history,file=>files.get(file),[s.path]);
  return module.default;
}

const pointer=(obj,path)=>path.slice(1).split('/').reduce((o,k)=>o[k],obj);
function mapped(pack,map,src) {
  const {world:w,story,evaluation}=pack,subject=w.entities.find(e=>e.summoned);
  const {identityRule,fieldNegotiation:n,scoringPolicy:scoring}=src;
  const proof=w.identityProof??subject.comparisons.map(p=>p.result);
  assert.deepEqual(identityRule,{suspectId:subject.id,proof,sources:proof.map(k=>w.facts.find(f=>f.id===k).source)});
  assert.equal(w.identitySources,new Set(identityRule.sources).size);
  assert.deepEqual(w.facts,src.evidence.map(f=>({...f,...(proof.includes(f.id)?{identifies:subject.id}:{})})));
  assert.deepEqual([pack.timeLimit,pack.start,pack.settlement],[src.timeLimit,src.start.toLowerCase(),src.settlement.toLowerCase()]);
  const optimal=Object.keys(n.agreements).find(k=>n.agreements[k].tier==='optimal');
  assert.deepEqual(evaluation,{ordinary:scoring.base.other,optimal:scoring.base.optimal,parTime:src.parTime,
    timeWeight:scoring.pointsPerUnit,best:{basis:'voluntary',offer:optimal,timeWeight:scoring.pointsPerUnit}});
  assert.deepEqual(w.returnSites,[{at:n.returnRule.position.toLowerCase(),policy:'voluntary'}]);
  assert.equal(n.returnRule.targetId,subject.id);
  for(const node of pack.nodes) {
    const loc=map.locations[node.id],source=pointer(src,loc.path??loc);
    assert.deepEqual([node.id,node.requires,node.label],[source.id.toLowerCase(),source.requires,source.label]);
  }
  for(const e of w.entities) {
    const pos=(map.entities??map.layouts)[e.id],point=pointer(src,pos.path??pos);
    assert.deepEqual([e.id,e.u,e.v,e.label,e.kind],[point.id.toLowerCase(),point.u,point.v,point.label,point.dialogue?'person':'object']);
  }
  const ids=new Map(),actions=new Map();
  for(const section of ['actions','edges']) {
    assert.deepEqual(Object.values(map[section]).map(p=>p.path).sort(),src[section].map((_,i)=>'/'+section+'/'+i).sort());
    for(const [id,p] of Object.entries(map[section])) {
      const a=pointer(src,p.path),[verb,target,variant]=id.split(':');
      assert(!ids.has(a.id)&&!actions.has(id)&&a.id===p.id);
      ids.set(a.id,id);
      actions.set(id,a);
      assert.deepEqual(story.choices[id],{label:a.label,...(a.detail?{detail:a.detail}:{})});
      if(section==='edges') {
        const l=w.links.find(x=>x.id===target),exit=src.hotspots[a.from].find(h=>h.actions.includes(a.id));
        assert.deepEqual(l,{id:a.id,from:a.from.toLowerCase(),to:a.to.toLowerCase(),cost:a.cost,
          hotspot:{id:exit.id.toLowerCase(),label:exit.label},u:exit.u,v:exit.v});
        continue;
      }
      const entity=w.entities.find(e=>e.id===target);
      assert.deepEqual([entity.at,target],[a.at.toLowerCase(),a.target.toLowerCase()]);
      const node=pointer(pack,p.story);
      assert.equal(node.when.target,target);
      assert.deepEqual(node.lines.map(l=>l.text),pointer(src,p.beats).map(b=>b[1]));
      if(verb==='talk'||verb==='observe')
        assert.deepEqual(verb==='talk'?entity.testimony:entity.records,[a.grant]);
      if(verb==='compare') {
        const pair=(entity.comparisons??entity.checks).find(c=>c.material===variant);
        assert.deepEqual([a.requires??a.visibleIf,a.grant],[[pair.material],pair.result]);
      }
      if(verb==='verify') assert(a.identify);
      if(verb==='negotiate') assert.deepEqual([a.id,a.negotiation,a.grant],[n.opening.id,'open',w.negotiation.opening]);
      if(verb==='offer') {
        const o=w.negotiation.offers.find(o=>o.id===variant),ref=map.agreements[variant];
        const agreement=pointer(src,ref.path??ref);
        assert.deepEqual([o.id,o.requires,o.consent,a.negotiation],[a.id,a.requires??[],a.grant,'agree']);
        assert.deepEqual(story.receipts[variant],agreement.receipt);
        const ending=story.endings.find(e=>e.when.offer===variant);
        assert.deepEqual(ending,{when:{basis:'voluntary',event:'returned',target,offer:variant},...agreement.outcome,
          label:agreement.offer.label,handoverSteps:[...agreement.receipt.steps,n.copy.returnedStep]});
      }
      if(verb==='return') assert.deepEqual([a.negotiation,a.id],['return',n.returnRule.actionId]);
    }
  }
  return {ids,actions};
}

const targets=new Map(),rows=[],data=new Map();
for(const rowId of ['royal-mandate.r04','war.r05']) {
  const row=catalog.find(r=>r.rowId===rowId),{binding,source,sourceMap,sourceMapSha256,cells}=row;
  const bytes=pinned(join(root,binding.path),binding.packSha256),pack=JSON.parse(bytes);
  const map=JSON.parse(pinned(join(root,sourceMap),sourceMapSha256));
  assert.deepEqual([map.row??map.original.row,map.cells??map.original.cells,map.source,binding.readerVersion,
    binding.caseId,binding.configId,binding.packVersion],[rowId,cells,source,'unified-1',pack.id,pack.configId,pack.version]);
  const entry={id:pack.id,label:pack.title,localPreview:true};
  assert.equal(binding.bundleSha256,digest(map.original?{[binding.path]:binding.packSha256,
    'source-map.json':sourceMapSha256,'comparison-entry.json':digest(entry)}:{packSha256:binding.packSha256,sourceMap:map}));
  const src=await sourceFor(row,map);
  assert.deepEqual([src.id,src.configId,src.version],[source.id,source.configId,source.version]);
  const {ids,actions}=mapped(pack,map,src);
  const main=primaryRoutes[rowId],routes=[main.map(k=>ids.get(k))];
  if(source.revision) {
    const opening=main.indexOf(src.fieldNegotiation.opening.id);
    assert(opening>=0);
    routes.push([...main.slice(0,opening+1),'argue-terms','return-guest'].map(k=>ids.get(k)));
  }
  assert.deepEqual(routes.map(r=>actions.get(r.at(-2)).id).sort(),Object.keys(src.fieldNegotiation.agreements).sort());
  const category=ledger.templates.find(t=>rowId.startsWith(t.id+'.')).domain;
  rows.push({id:pack.id,localPreview:true,roundOnly:true,binding,round:{scriptId:rowId,category,weight:1,inventoryMode:'shared-field'}});
  data.set('/'+binding.path,bytes);
  targets.set(pack.id,{rowId,pack,binding,routes,actions,src});
  assert.throws(()=>oldField.createSystemExploration(pack,{fixedBinding:binding}),/自由探索世界数据无效/);
}
for(const pair of [rows,rows.toReversed()]) {
  await assert.rejects(old.build({rows:pair,data:new Map(data)}),/自由探索世界数据无效/);
  await assert.rejects(old.registerForAdmission(pair,data),/自由探索世界数据无效/);
}
console.log('基线两案均拒绝，候选、历史源及生产绑定已核');

const counts={steps:0,invalid:0,rejected:0,forged:0,expired:0};
function command(engine,s,id) {
  const view=engine.v03View(s),a=view.actions.find(a=>a.id===id);
  assert(a?.enabled,id);
  return buildV03Command(view,a);
}
function checkPoints(engine,s,view) {
  const model=adaptRuntimeView(view),records=engine.reviewField(s).records.filter(r=>r.position===s.position);
  model.fieldOptionsByTarget=new Map(model.authoredHotspots.map(p=>[p.id,
    fieldOptions(p,model.actions.filter(a=>p.actions.includes(a.id)),records,null)]));
  const hits=hotspots(SAFE_SCENE,model,null);
  assert.equal(new Set(hits.map(h=>h.id)).size,hits.length);
  for(const point of view.hotspots.filter(p=>p.kind==='exit'&&p.actions.length)) {
    const h=hits.find(h=>h.id===point.id);
    assert.equal(h?.spriteKind,'exit');
    assert.deepEqual(h.actions.map(a=>[a.id,a.label]),point.actions.map(id=>[id,view.actions.find(a=>a.id===id).label]));
  }
  for(const a of view.actions.filter(a=>a.enabled))
    assert.equal(hits.filter(h=>h.actions.some(o=>o.id===a.id&&o.status==='execute')).length,1,a.id);
  for(const h of hits) for(const b of [h,h.chip]) {
    const {x,y,w,h:height}=SAFE_SCENE;
    assert(b.x>=x&&b.y>=y&&b.x+b.w<=x+w&&b.y+b.h<=y+height,h.id);
    for(const other of hits) if(other!==h) for(const box of other.hitRects)
      assert(b.x+b.w<=box.x||box.x+box.w<=b.x||b.y+b.h<=box.y||box.y+box.h<=b.y,h.id+' / '+other.id);
    assert.deepEqual(hits.filter(t=>pointInHotspot(t,{x:b.x+b.w/2,y:b.y+b.h/2})).map(p=>p.id),[h.id]);
  }
}

for(const {pack,binding,actions,src,routes,rowId} of targets.values()) {
  const {world:w}=pack,subject=w.entities.find(e=>e.summoned),proof=src.identityRule.proof;
  const create=()=>createSystemExploration(pack,{fixedBinding:binding});
  const e=create(),ref=original(pack,{fixedBinding:binding}),start=e.createV03Run(7);
  const find=(s,id)=>e.v03View(s).actions.find(a=>a.id===id);
  const cold=s=>create().loadV03Save(JSON.stringify(s));
  function rejected(s,cmd,patch={}) {
    const raw=JSON.stringify(s),result=e.v03Dispatch(s,{...cmd,revision:s.revision,...patch},{recordField:true});
    assert(!result.ok&&result.state===s&&!result.scene&&!result.fieldRecord,cmd.actionId);
    assert.equal(JSON.stringify(s),raw);
    counts.rejected++;
  }
  function forged(s,cmd,change) {
    const bad=structuredClone(s);
    change(bad);
    assert.equal(cold(bad),null);
    const view=e.v03View(bad);
    assert.deepEqual([view.actions,view.evidence,view.identity.suspectId,view.consentReceipt],[[],[],null,null]);
    rejected(bad,cmd);
    counts.forged++;
  }
  function inspect(s) {
    const v=e.v03View(s),expected=ref.v03View(s);
    // The public verify button stays neutral even when the source has target-specific copy.
    const signature=v=>v.actions.map(({fieldChoice:{category,repeatable,publicBlocked},...a})=>({
      ...a,category,repeatable,publicBlocked,...(a.id.startsWith('verify:')?{label:null,detail:null}:{})}));
    assert.deepEqual(signature(v),signature(expected));
    for(const k of ['hotspots','description','evidence','investigation','identity','consentReceipt','notice','region','report','box'])
      assert.deepEqual(v[k],expected[k],k);
    if(!s.verified) {
      assert.deepEqual(v.identity,{confirmed:false,suspectId:null,verifiedSources:[]});
      const local=v.hotspots.find(h=>h.id===subject.id);
      if(local) assert.equal(local.label,subject.label);
      for(const a of v.actions.filter(a=>a.id.startsWith('verify:'))) assert.deepEqual([a.label,a.detail],['核对身份',undefined]);
      assert(!v.actions.some(a=>/^(offer|return|negotiate):/.test(a.id)));
    }
    checkPoints(e,s,v);
    assert.deepEqual(cold(s),s);
    assert.deepEqual(e.reviewField(s).evidence,ref.reviewField(s).evidence);
  }
  function step(s,id,full=false) {
    const cmd=command(e,s,id);
    assert.deepEqual(cmd,command(ref,s,id));
    const view=e.v03View(s),a=find(s,id),source=actions.get(id);
    assert.deepEqual([s.position,a.cost],[(source.at??source.from).toLowerCase(),source.cost]);
    assert([...(source.requires??[]),...(source.visibleIf??[])].every(k=>s.evidence.includes(k)));
    if(source.afterIdentity) assert.equal(s.verified,subject.id);
    assert.deepEqual([!!a.requiresConfirmation,!!a.fieldReturn,!!a.fieldConfirmation],[source.negotiation==='return',source.negotiation==='return',false]);
    const actual=e.v03Dispatch(s,cmd),expected=ref.v03Dispatch(s,cmd);
    assert(actual.ok&&expected.ok,id);
    assert.deepEqual(actual.state,expected.state,id);
    assert.deepEqual(actual.message,expected.message,id);
    assert.deepEqual(actual.scene,expected.scene,id);
    const next=actual.state;
    if(full) {
      const basis=prerequisites(w,s,a,view);
      protocol(w,s,next,actual.view,basis);
      if(source.grant) assert.deepEqual(next.history.at(-1).event.facts,[source.grant]);
      if(source.at) assert.deepEqual(actual.scene.beats.map(b=>b.text),src.investigation.investigationBeats[source.id].map(b=>b[1]));
      inspect(next);
      rejected(next,cmd,{revision:s.revision});
      counts.steps++;
    }
    return next;
  }
  const play=(route,s=start)=>route.reduce((state,id)=>step(state,id),s);
  assert.deepEqual(start,ref.createV03Run(7));
  inspect(start);
  for(const route of routes) {
    const before=new Map(),agree=route.at(-2),send=route.at(-1);
    let s=start;
    for(const id of route) {
      before.set(id,s);
      s=step(s,id,true);
    }
    const done=s,agreed=before.get(send),issued=before.get(agree),ret=command(e,agreed,send),gate=command(e,issued,agree);
    const agreement=src.fieldNegotiation.agreements[actions.get(agree).id];
    assert.equal(done.phase,'complete');
    assert.equal(done.elapsed,route.reduce((sum,id)=>sum+actions.get(id).cost,0));
    assert.deepEqual(done.report.outcome,agreement.outcome);
    assert.deepEqual(e.v03View(agreed).consentReceipt,{...agreement.receipt,...agreed.consentReceipt});
    assert(agreed.phase==='explore'&&agreed.consentReceipt.consent&&!agreed.report);
    console.log(rowId,actions.get(agree).id,route.length,done.elapsed,done.report.score);
    rejected(issued,ret);
    rejected(agreed,ret,{args:{targetId:'other'}});
    rejected(done,ret);
    forged(agreed,ret,b=>b.consentReceipt.revision--);
    forged(agreed,ret,b=>b.consentReceipt.recipientId='other');
    forged(agreed,ret,b=>b.consentReceipt.consent=false);
    forged(agreed,ret,b=>b.consentReceipt.offerId='other');
    forged(agreed,ret,b=>b.consentReceipt.evidenceId='other');
    forged(agreed,ret,b=>b.history.at(-1).event.offer='other');
    forged(issued,ret,b=>b.consentReceipt=agreed.consentReceipt);
    forged(issued,gate,b=>b.verified=null);
    forged(issued,gate,b=>b.position=pack.start);
    forged(done,ret,b=>b.report.score++);
    const verify='verify:'+subject.id,open='negotiate:'+subject.id;
    rejected(before.get(verify),command(e,before.get(open),open));
    rejected(before.get(open),gate);
    for(const id of route.slice(0,-1)) {
      const at=before.get(id),cmd=command(e,at,id),after=step(at,id),source=actions.get(id);
      rejected(after,cmd);
      forged(after,gate,b=>b.history.at(-1).event.target='other');
      if(!source.at) continue;
      const other=w.entities.find(x=>x.kind==='person'&&x.at!==at.position).id;
      rejected(at,cmd,{args:{...cmd.args,targetId:other}});
      rejected(at,cmd,{actionId:id.replace(':'+cmd.args.targetId,':'+other),args:{...cmd.args,targetId:other}});
      for(const [k,v] of Object.entries(cmd.args))
        rejected(at,cmd,{args:{...cmd.args,[k]:Array.isArray(v)?v.slice(1):'other'}});
      const leave=w.links.find(l=>l.from===at.position&&find(at,'move:'+l.id)?.enabled);
      const elsewhere=leave?step(at,'move:'+leave.id):[...before.values()].find(b=>b.position!==at.position);
      rejected(elsewhere,cmd);
      forged(after,gate,b=>b.history.at(-1).args.targetId=other);
      if(source.grant) {
        forged(after,gate,b=>b.evidence.pop());
        forged(after,gate,b=>b.history.at(-1).event.facts=[proof[0],proof[1]]);
      }
      for(const missing of new Set([...(source.requires??[]),...(source.visibleIf??[]),...(source.identify?proof:[])])) {
        let partial=start;
        for(const k of route.slice(0,route.indexOf(id)))
          if(actions.get(k).grant!==missing&&find(partial,k)?.enabled) partial=step(partial,k);
        assert(!partial.evidence.includes(missing)&&!find(partial,id)?.enabled);
        rejected(partial,cmd);
        forged(partial,cmd,b=>b.evidence.push(missing));
        inspect(partial);
      }
    }

    // Spend time through real round trips. An exhausted offer cannot issue
    // consent, grant evidence or expose a return.
    const away=w.links.find(l=>l.from===issued.position&&find(issued,'move:'+l.id)?.enabled);
    const back=w.links.find(l=>l.from===away.to&&l.to===issued.position);
    let late=issued;
    while(late.elapsed+away.cost+back.cost<pack.timeLimit) late=play(['move:'+away.id,'move:'+back.id],late);
    const expired=step(late,agree);
    assert.deepEqual([expired.phase,expired.elapsed,expired.history.at(-1).event.type,expired.evidence,expired.consentReceipt],
      ['failed',pack.timeLimit,'exhausted',late.evidence,null]);
    assert.deepEqual(cold(expired),expired);
    rejected(expired,ret);
    rejected(expired,gate);
    counts.expired++;

    // Keep the fixed registration and all prose, change only internal keys.
    const names=[...w.entities,...w.facts,...w.links,...w.negotiation.offers].map(x=>x.id)
      .concat(w.links.map(l=>l.hotspot.id),w.facts.map(f=>f.source));
    const aliases=new Map([...new Set(names)].map((k,i)=>[k,'alias-'+i]));
    const rename=v=>v.split(':').map(k=>aliases.get(k)??k).join(':');
    const copy=(x,parent)=>Array.isArray(x)?x.map(v=>copy(v)):x&&typeof x==='object'?
      Object.fromEntries(Object.entries(x).map(([k,v])=>[['speakers','investigationCards','choices','receipts','people']
        .includes(parent)?rename(k):k,copy(v,k)])):typeof x==='string'?rename(x):x;
    const other=createSystemExploration(copy(pack),{fixedBinding:binding});
    let changed=other.createV03Run(7);
    for(const id of route) {
      const result=other.v03Dispatch(changed,command(other,changed,rename(id)));
      assert(result.ok);
      changed=result.state;
    }
    assert.deepEqual(changed,copy(done));
    assert.deepEqual(other.loadV03Save(changed),changed);
    assert.equal(other.loadV03Save(done),null);
  }
  const [main,short]=routes;
  const swaps=subject.comparisons?[[4,5],[7,8]]:[[0,1],[3,4]];
  for(const route of routes) for(const [a,b] of swaps) {
    const sequence=[...route];
    [sequence[a],sequence[b]]=[sequence[b],sequence[a]];
    const changed=play(sequence);
    assert.deepEqual(changed.report,play(route).report);
    inspect(changed);
  }
  if(short) {
    const [first,second]=subject.comparisons,examiner=w.entities.find(e=>e.checks);
    const witness=play(main.slice(0,7)),compared=play(main.slice(0,9));
    const verify=command(e,compared,main[9]),match=command(e,witness,main[7]);
    assert.deepEqual(find(witness,main[9]).args.evidenceIds,[]);
    rejected(witness,verify);
    rejected(witness,verify,{args:{targetId:subject.id,evidenceIds:subject.comparisons.map(p=>p.material)}});
    rejected(witness,match,{args:{...match.args,materialId:second.material}});
    forged(compared,verify,b=>b.history.at(-1).args.materialId=first.material);
    forged(compared,verify,b=>b.history.at(-1).event.facts=[first.result]);
    forged(compared,verify,b=>b.evidence[b.evidence.indexOf(second.result)]=first.result);
    // Read and check the document before either witness. Neither step
    // verifies anyone, nor does the checked document count as a match.
    const early=play([...main.slice(0,3),'move:barracks-archive',main[12],main[13]]);
    const check=command(e,play(main.slice(0,13)),main[13]);
    const site=step(early,main[14]);
    inspect(site);
    assert.deepEqual(find(site,main[9]).args.evidenceIds,[]);
    rejected(early,match);
    rejected(early,verify);
    rejected(site,check);
    rejected(site,verify);
    rejected(site,match,{args:{targetId:subject.id,materialId:examiner.checks[0].material}});
    const finish=play(['move:warehouse-post',...main.slice(4,11),...main.slice(-2)],site);
    assert.equal(finish.report.endingId,actions.get(main.at(-2)).id);
    const both=play(main.slice(0,-2));
    for(const route of routes) {
      const [offer,send]=route.slice(-2),consent=step(both,offer);
      const alternate=routes.find(r=>r!==route).at(-2);
      rejected(consent,command(e,both,alternate));
      forged(consent,command(e,consent,send),b=>b.consentReceipt=step(both,alternate).consentReceipt);
      assert.equal(step(consent,send).report.endingId,actions.get(offer).id);
    }
  } else {
    const optional=[...actions.keys()].filter(id=>id.startsWith('talk:')&&!main.includes(id));
    const extra=play([optional.find(id=>actions.get(id).at===pack.start),...main.slice(0,3),
      optional.find(id=>actions.get(id).at!==pack.start),...main.slice(3)]);
    assert.equal(extra.phase,'complete');
    inspect(extra);
    const early=play([main[0],main[2],main[3],...main.slice(5,9)]);
    assert.equal(find(early,main.at(-2)).disabledReason.code,'worldConditionRequired');
    assert(!early.consentReceipt);
    inspect(early);
  }

  function invalid(change) {
    const p=structuredClone(pack),x=p.world;
    change(x,x.entities.find(e=>e.summoned),x.negotiation.offers.at(-1),p);
    assert.throws(()=>createSystemExploration(p,{fixedBinding:binding}),TypeError);
    counts.invalid++;
  }
  assert.throws(()=>createSystemExploration(pack),TypeError);
  for(const patch of [{readerVersion:'unified-6'},{caseId:'other'},{configId:'other'},{packVersion:'other'}])
    assert.throws(()=>createSystemExploration(pack,{fixedBinding:{...binding,...patch}}),TypeError);
  const fact=(x,id)=>x.facts.find(f=>f.id===id);
  invalid(x=>x.identitySources=1);
  invalid(x=>x.fieldwork={topics:[]});
  invalid(x=>x.unknown=true);
  invalid(x=>x.inventory.push({id:'other'}));
  invalid(x=>x.negotiation.openingOnIdentity=true);
  invalid(x=>x.returnSites[0].policy='controlled');
  invalid(x=>x.entities.find(e=>e.testimony).testimony=[]);
  invalid(x=>delete x.entities.find(e=>e.records).records);
  invalid((x,s)=>s.records=[proof[0]]);
  invalid((x,s)=>s.testimony=[proof[1]]);
  invalid(x=>x.entities.find(e=>e.records).records=['unknown']);
  invalid(x=>x.entities.find(e=>e.testimony).testimony=[proof[0]]);
  invalid(x=>fact(x,proof[0]).identifies=x.entities.find(e=>!e.summoned).id);
  invalid(x=>fact(x,proof[1]).source=fact(x,proof[0]).source);
  invalid(x=>fact(x,proof[1]).sourceLabel=fact(x,proof[0]).sourceLabel);
  invalid(x=>fact(x,proof[1]).source=subject.id);
  invalid(x=>delete fact(x,proof[1]).sourceLabel);
  for(const k of ['derivedFrom','copiedFrom','photoOf']) invalid(x=>fact(x,proof[0])[k]=proof[1]);
  invalid((x,s,o)=>o.requires=[]);
  invalid((x,s,o)=>o.requires.pop());
  invalid((x,s,o)=>o.requires=proof);
  invalid((x,s,o)=>o.cost=1);
  invalid((x,s,o,p)=>delete p.story.receipts[o.id]);
  invalid((x,s,o,p)=>p.story.endings.pop());
  invalid((x,s,o,p)=>p.story.nodes.pop());
  invalid((x,s,o,p)=>p.story.nodes.find(n=>n.when.event==='agreed').when.target=x.entities[0].id);
  invalid((x,s,o,p)=>delete p.story.investigation);
  invalid((x,s,o,p)=>p.interactions={});
  invalid(x=>x.links[0].hotspot.id=subject.id);
  invalid(x=>delete x.links[0].hotspot);
  if(short) {
    const officer=x=>x.entities.find(e=>e.checks);
    invalid(x=>x.identityProof=proof);
    invalid((x,s)=>s.comparisons[1].material=s.comparisons[0].material);
    invalid((x,s)=>s.comparisons[1].result=s.comparisons[0].result);
    invalid((x,s)=>s.comparisons[1].showMissing=true);
    invalid((x,s)=>fact(x,s.comparisons[0].material).identifies=s.id);
    invalid((x,s)=>fact(x,s.comparisons[0].material).source='fake');
    invalid((x,s)=>officer(x).comparisons=s.comparisons);
    invalid((x,s)=>s.checks=officer(x).checks);
    invalid(x=>officer(x).checks[0].result=proof[0]);
    invalid(x=>officer(x).checks[0].material=proof[0]);
    invalid(x=>officer(x).checks[0].showMissing=true);
    invalid((x,s,o,p)=>p.story.nodes.find(n=>n.when.target===officer(x).id&&n.when.event==='compared').when.acquired=proof[0]);
    invalid(x=>officer(x).kind='object');
    invalid(x=>fact(x,officer(x).checks[0].result).source=fact(x,officer(x).records[0]).source);
    invalid(x=>delete x.negotiation.opening);
    invalid((x,s,o)=>o.consent=x.negotiation.offers[0].consent);
    invalid((x,s,o)=>o.requires.push(o.consent));
    invalid(x=>x.links[2].u+=.01);
    invalid(x=>x.links[2].hotspot.label='other');
  } else {
    invalid(x=>delete x.identityProof);
    invalid(x=>x.identityProof[1]=x.identityProof[0]);
    invalid((x,s)=>s.comparisons=[]);
    invalid((x,s,o)=>delete o.visibleWith);
  }
}

for(const [i,pair] of [rows,rows.toReversed()].entries()) {
  const {engine:e,config,packs}=await build({rows:pair,data:new Map(data)});
  const admitted=await registerForAdmission(pair,data);
  assert.deepEqual(admitted.config,config);
  assert.deepEqual(admitted.packs,packs);
  const {binding}=pair[0],key='/'+binding.path,corrupted=new Map(data);
  corrupted.set(key,Buffer.concat([data.get(key),Buffer.from(' ')]));
  await assert.rejects(build({rows:pair,data:corrupted}),{code:'pack-digest-mismatch'});
  await assert.rejects(registerForAdmission(pair,corrupted),{code:'pack-digest-mismatch'});
  let s=e.createV03Run(),previous;
  async function commit(cmd) {
    const result=e.v03Dispatch(s,cmd);
    assert(result.ok,cmd.actionId);
    const {engine:cold}=await registerForAdmission(pair,data);
    s=cold.loadV03Save(JSON.stringify(result.state));
    assert.deepEqual(s,result.state);
    assert.deepEqual(cold.v03View(s),result.view);
    if(s.field?.revision) {
      const bad=structuredClone(s);
      bad.field.history.at(-1).event.target='other';
      assert.equal(cold.loadV03Save(bad),null);
      bad.field=s.field;
      bad.history.at(-1).args.targetId='other';
      assert.equal(cold.loadV03Save(bad),null);
    }
  }
  const run=actionId=>commit({type:'run',actionId,revision:s.revision,args:{}});
  // Exercise both orders with the same draw as audit-cases.
  const descriptor=Object.getOwnPropertyDescriptor(crypto,'getRandomValues');
  try {
    crypto.getRandomValues=a=>a.fill(7);
    await run('launch');
  } finally {
    if(descriptor) Object.defineProperty(crypto,'getRandomValues',descriptor);
    else delete crypto.getRandomValues;
  }
  for(const row of pair) {
    if(previous) await run('advance');
    const {pack,binding,routes}=targets.get(row.id),ref=original(pack,{fixedBinding:binding});
    let expected=ref.createV03Run(s.field.seed);
    assert.deepEqual(s.field,expected);
    assert.deepEqual([s.bag,s.flags,e.reviewField(s).records],[[],[],[]]);
    if(previous) for(const k of ['evidence','verified','history','people','consentReceipt','report']) {
      const bad=structuredClone(s);
      bad.field[k]=previous[k];
      assert.equal(e.loadV03Save(bad),null);
    }
    for(const id of routes[i]??routes[0]) {
      const {wallet,points,bag,field}=s,view=e.v03View(s);
      const cmd=command(e,s,id),a=view.actions.find(a=>a.id===id);
      const basis=prerequisites(pack.world,field,a,view);
      const raw=JSON.stringify(s),denied=e.v03Dispatch(s,{...cmd,args:{...cmd.args,targetId:'other'}});
      assert(!denied.ok&&denied.state===s&&JSON.stringify(s)===raw);
      expected=ref.v03Dispatch(expected,command(ref,expected,id)).state;
      await commit(cmd);
      assert.deepEqual(s.field,expected);
      assert.deepEqual([s.wallet,s.points,s.bag],[wallet,points,bag]);
      protocol(pack.world,field,s.field,e.v03View(s),basis);
    }
    assert.equal(s.phase,previous?'settlement':'between');
    assert.deepEqual(s.reports.at(-1).outcome,expected.report.outcome);
    assert.equal(s.reports.at(-1).breakdown.total,expected.report.score);
    previous=s.field;
  }
  const reports=s.reports;
  await run('home');
  assert.deepEqual([s.phase,s.field,s.bag,s.lastSettlement.finished,s.lastSettlement.reports],['room',null,[],true,reports]);
}
console.log(counts);
