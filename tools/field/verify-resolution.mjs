import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {build,registerForAdmission} from './build.mjs';
import {prerequisites,protocol} from './browser-protocols.mjs';
import {digest,sha256} from './producer.mjs';
import {createSystemExploration} from '../../dist/system-exploration.mjs';
import {buildV03Command} from '../../dist/v03-adapter.mjs';
import {adaptRuntimeView} from '../../dist/v04-route.mjs';
import {fieldOptions} from '../../dist/field-actions.mjs';
import {SAFE_SCENE} from '../../dist/hud-gl.mjs';
import {hotspots,pointInHotspot} from '../../dist/scene-gl.mjs';

const [A,S,production]=process.argv.slice(2);
assert(process.argv.length===5&&A&&S&&production,'Usage: node tools/field/verify-resolution.mjs A S SOURCE_BUILD');
assert.equal(execFileSync('git',['-C',S,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),
  '349f64174051bdd04a3b2cc57083fa6608c671bf');
const root=join(production,'unified');
function pinned(file,hash) {
  const bytes=readFileSync(file);
  assert.equal(sha256(bytes),hash,file);
  return bytes;
}
const {rows:catalog}=JSON.parse(pinned(join(root,'catalog.json'),'c91bb2053b0f79a5ce95c673c2ecdc51e711d6057c39b9fb41257537a28569fb'));
const {runtime}=JSON.parse(pinned(join(root,'fingerprints.json'),'c4ba65d656aa1b111b50e442bba75c1683aec33eb8deff9bde19b131f29a9404'));
const ledger=JSON.parse(pinned(join(S,'docs/story-migration/ledger.json'),'499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469'));
for(const [file,hash] of Object.entries(runtime)) if(file.endsWith('.mjs')) pinned(join(S,file),hash);
pinned(join(S,'tools/unified/routes.mjs'),'85206302e597f6854b27a1b52e347ec91b2c12a3aebb969ff3d857d5f6044250');
const reference=file=>import(pathToFileURL(resolve(S,file)));
const {createSystemExploration:original}=await reference('dist/system-exploration.mjs');
const {primaryRoutes}=await reference('tools/unified/routes.mjs');
const targets=new Map(),data=new Map(),counts={steps:0,invalid:0,forged:0,expired:0,refused:0};
const pairs=[['lost.r04','desire.r04'],['cult.r05','trend.r11']];
function command(engine,s,id) {
  const view=engine.v03View(s),a=view.actions.find(x=>x.id===id);
  assert(a?.enabled,id);
  return buildV03Command(view,a);
}
function verifySingleBeneficiary(pack,binding,routes) {
  const copy=structuredClone(pack),[rule]=copy.world.procedures;
  const [first]=pack.world.procedures[0].beneficiaries;
  rule.beneficiaries=rule.beneficiaries.slice(0,1);
  const create=()=>createSystemExploration(copy,{fixedBinding:binding});
  const e=create(),ref=original(copy,{fixedBinding:binding}),covered=new Set();
  for(const route of routes) {
    let s=e.createV03Run(7),expected=ref.createV03Run(7);
    for(const id of route) {
      const actual=e.v03Dispatch(s,command(e,s,id)),baseline=ref.v03Dispatch(expected,command(ref,expected,id));
      assert(actual.ok&&baseline.ok,id);
      expected=baseline.state;
      assert.deepEqual(actual.state,expected,id);
      const cold=create();
      s=cold.loadV03Save(JSON.stringify(actual.state));
      assert.deepEqual(s,expected,id);
      if(s.consentReceipt) assert.deepEqual(cold.v03View(s).consentReceipt,ref.v03View(expected).consentReceipt,id);
    }
    assert.equal(s.phase,'complete');
    const record=s.procedureRecords[rule.id].effective;
    assert.deepEqual(record.beneficiaries,[first]);
    assert.equal(s.consentReceipt.procedureRevision,record.revision);
    covered.add(record.optionId);
  }
  assert.deepEqual(covered,new Set(rule.options.map(o=>o.id)));
}
function checkPoint(engine,s,id) {
  const model=adaptRuntimeView(engine.v03View(s));
  const records=engine.reviewField(s).records.filter(r=>r.position===s.position);
  model.fieldOptionsByTarget=new Map(model.authoredHotspots.map(p=>[p.id,
    fieldOptions(p,model.actions.filter(a=>p.actions.includes(a.id)),records,null)]));
  const hits=hotspots(SAFE_SCENE,model,null);
  assert.equal(hits.filter(h=>h.actions.some(a=>a.id===id&&a.status==='execute')).length,1,id);
  for(const h of hits) for(const b of [h,h.chip]) {
    const {x,y,w,h:height}=SAFE_SCENE;
    assert(b.x>=x&&b.y>=y&&b.x+b.w<=x+w&&b.y+b.h<=y+height,h.id);
    for(const other of hits) if(other!==h) for(const box of other.hitRects)
      assert(b.x+b.w<=box.x||box.x+box.w<=b.x||b.y+b.h<=box.y||box.y+box.h<=b.y,h.id+' / '+other.id);
    const center={x:b.x+b.w/2,y:b.y+b.h/2};
    assert.deepEqual(hits.filter(other=>pointInHotspot(other,center)).map(p=>p.id),[h.id],id);
  }
}
for(const rowId of pairs.flat()) {
  const {binding,source,sourceMap,sourceMapSha256,cells}=catalog.find(c=>c.rowId===rowId);
  const bytes=pinned(join(root,binding.path),binding.packSha256),pack=JSON.parse(bytes);
  const map=JSON.parse(pinned(join(root,sourceMap),sourceMapSha256));
  const {world:w,id}=pack,{handoff:h,procedures:[p]=[],carriedReturn:c,localPublication:l}=w;
  const subject=w.entities.find(e=>e.summoned),record=ledger.rows[rowId];
  assert.deepEqual([map.row??map.original?.row??map.rowId,map.cells??map.original?.cells,map.source,
    binding.caseId,binding.readerVersion,w.inventory],[rowId,cells,source,id,'unified-1',[]]);
  const entry={id,label:pack.title,localPreview:true};
  assert.equal(binding.bundleSha256,digest(map.original?{[binding.path]:binding.packSha256,
    'source-map.json':sourceMapSha256,'comparison-entry.json':digest(entry)}:{packSha256:binding.packSha256,sourceMap:map}));
  let originalData;
  if(source.revision) {
    assert(record.status==='running-reference'&&record.references.includes('?'+(source.selector??'campaign='+source.profile)));
    for(const [file,hash] of Object.entries(source.files??map.references)) {
      const raw=execFileSync('git',['-C',S,'cat-file','blob',source.revision+':'+file],{stdio:['ignore','pipe','pipe']});
      assert.equal(sha256(raw),hash);
      if(file===(source.path??source.file)) {
        assert.equal(hash,source.sha256);
        originalData=(await import('data:text/javascript;base64,'+raw.toString('base64'))).default;
      }
      if(source.tableLine&&file===ledger.outline.file)
        assert.equal(sha256(raw.toString().split(/\r?\n/)[source.tableLine-1]),source.tableRowSha256);
    }
  } else {
    assert.equal(record.status,'isolated-candidate');
    for(const k of ['id','file','version','sha256']) assert.equal(record.candidate[k],source[k]);
    originalData=JSON.parse(pinned(join(A,source.file),source.sha256));
    const ref=map.sourceReference;
    pinned(join(A,'..',ref.draft),ref.draftSha256);
    assert.equal(sha256(readFileSync(join(S,ledger.outline.file),'utf8').split(/\r?\n/)[ref.outlineLine-1]),ref.outlineRowSha256);
  }
  assert.deepEqual([originalData.id,originalData.version,originalData.configId],
    [source.id??source.caseId,source.version,source.configId]);
  if(rowId==='desire.r04') {
    const file='tools/story-migration/desire-r04-comparison.mjs';
    pinned(join(S,file),'0ded4d65237ac14a07957771a17027e2c0fd70b31a7b5da947dc02bee9fe71b3');
    const {compileDesireJusticeComparison}=await reference(file);
    const {pack:sourcePack}=await compileDesireJusticeComparison(join(production,'..','reference'));
    assert.deepEqual(w.procedures,sourcePack.world.procedures);
    assert.deepEqual(w.fieldwork.routes,sourcePack.world.fieldwork.routes);
    assert.deepEqual(w.negotiation,sourcePack.world.negotiation);
    assert.deepEqual(pack.story.receipts,sourcePack.story.receipts);
  }
  const proof=w.identityProof??subject.comparisons.map(x=>x.result);
  assert.deepEqual(originalData.identityRule,{suspectId:subject.id,proof,sources:proof.map(k=>w.facts.find(f=>f.id===k).source)});
  for(const f of w.facts) {
    const src=originalData.evidence.find(e=>e.id===f.id);
    assert.deepEqual([f.kind,f.source,f.sourceLabel],[src.kind,src.source,src.sourceLabel]);
  }
  const actions=new Map(),ids=new Map();
  for(const kind of ['actions','edges']) {
    const list=map[kind];
    assert.equal(Object.keys(list).length,originalData[kind].length);
    for(const [key,x] of Object.entries(list)) {
      const runtime=x.worldId??key,src=(x.path??x.sourcePointer).slice(1).split('/').reduce((a,k)=>a[k],originalData);
      assert.equal(src.id,x.id??x.oldId);
      assert(!actions.has(runtime)&&!ids.has(src.id));
      actions.set(runtime,src);
      ids.set(src.id,runtime);
    }
  }
  const main=primaryRoutes[rowId],routes=[main.map(k=>ids.get(k))];
  if(p) routes.push(['ask-witch','market-rent-office','read-delivery-book','rent-office-market','market-lodging',
    'read-lodging-book','read-arrears-notice','lodging-market','match-clip','match-hand','confirm-identity','hear-protection',
    'market-rent-office','read-head-lease','verify-surety','prepare-transfer','register-transfer','rent-office-market',
    'show-transfer-receipt','return-writer'].map(k=>ids.get(k)));
  const category=ledger.templates.find(t=>rowId.startsWith(t.id+'.')).domain;
  targets.set(rowId,{row:{id,binding,localPreview:true,roundOnly:true,round:{scriptId:rowId,category,weight:1,
    inventoryMode:'shared-field'}},routes});
  data.set('/'+binding.path,bytes);
  const create=()=>createSystemExploration(pack,{fixedBinding:binding});
  const e=create(),ref=original(pack,{fixedBinding:binding}),start=e.createV03Run(7);
  const find=(s,id)=>e.v03View(s).actions.find(a=>a.id===id);
  const cold=s=>create().loadV03Save(JSON.stringify(s));
  function rejected(s,cmd,patch={}) {
    const raw=JSON.stringify(s),result=e.v03Dispatch(s,{...cmd,revision:s.revision,...patch});
    assert(!result.ok&&result.state===s&&!result.scene&&!result.fieldRecord,cmd.actionId);
    assert.equal(JSON.stringify(s),raw);
  }
  function forged(s,cmd,change) {
    const bad=structuredClone(s);
    change(bad);
    assert.equal(cold(bad),null);
    assert.deepEqual(e.v03View(bad).actions,[]);
    rejected(bad,cmd);
    counts.forged++;
  }
  function inspect(s) {
    const v=e.v03View(s),expected=ref.v03View(s);
    const signature=v=>v.actions.map(a=>[a.id,a.type,a.args,a.target,a.cost,a.enabled,a.disabledReason?.code,
      a.fieldChoice.category,!!a.fieldConfirmation,!!a.fieldReturn,!!a.requiresConfirmation]);
    assert.deepEqual(signature(v),signature(expected));
    for(const k of ['hotspots','description','evidence','investigation','confrontation','consentReceipt',
      'firstEntrance','carriedDeparture','region','report','box']) assert.deepEqual(v[k],expected[k],k);
    if(!s.verified) {
      assert.deepEqual(v.identity,{confirmed:false,suspectId:null,verifiedSources:[]});
      const local=v.hotspots.find(h=>h.id===subject.id);
      if(local) assert.equal(local.label,subject.label);
      for(const a of v.actions.filter(a=>a.id.startsWith('verify:'))) assert.deepEqual([a.label,a.detail],['核对身份',undefined]);
      assert(!v.actions.some(a=>/^(offer|return|negotiate|request|acknowledge):/.test(a.id)));
    } else assert.deepEqual(v.identity,expected.identity);
  }
  function step(s,id,check=false) {
    const cmd=command(e,s,id),expectedCmd=command(ref,s,id);
    assert.deepEqual(cmd,expectedCmd);
    const actual=e.v03Dispatch(s,cmd),expected=ref.v03Dispatch(s,expectedCmd);
    assert(actual.ok&&expected.ok,id);
    assert.deepEqual(actual.state,expected.state,rowId+' '+id);
    assert.deepEqual(actual.scene,expected.scene,id);
    if(check) {
      inspect(actual.state);
      assert.deepEqual(cold(actual.state),actual.state);
      assert.deepEqual(e.reviewField(actual.state).evidence,ref.reviewField(actual.state).evidence);
      counts.steps++;
    }
    return actual.state;
  }
  const play=(seq,s=start)=>seq.reduce((b,k)=>step(b,k),s);
  assert.deepEqual(start,ref.createV03Run(7));
  inspect(start);
  for(const route of routes) {
    const before=new Map(),agree=route.at(-2),send=route.at(-1);
    let s=start;
    for(const id of route) {
      const a=find(s,id),src=actions.get(id),v=e.v03View(s);
      assert.deepEqual([s.position,a.cost],[(src.at??src.from).toLowerCase(),src.cost]);
      if(src.at) assert.equal(src.target,a.target);
      assert([...(src.requires??[]),...(src.visibleIf??[])].every(k=>s.evidence.includes(k)));
      if(src.requiresAny) assert(src.requiresAny.some(k=>s.evidence.includes(k)));
      assert.equal(!!a.fieldConfirmation,!!src.requiresConfirmation||/^(authorizeCarry|haltPublication):/.test(id));
      assert.equal(!!a.fieldReturn,id===send);
      checkPoint(e,s,id);
      before.set(id,s);
      const cmd=command(e,s,id),basis=prerequisites(w,s,a,v);
      s=step(s,id,true);
      protocol(w,before.get(id),s,e.v03View(s),basis);
      assert(!e.v03Dispatch(s,cmd).ok);
      if(src.grant) assert.deepEqual(s.history.at(-1).event.facts,[src.grant,...(src.alsoGrant??[])]);
      if(id!==agree&&id!==send) assert(!s.consentReceipt&&!find(s,send)?.enabled);
    }
    const done=s,agreed=before.get(send),issued=before.get(agree),ret=command(e,agreed,send);
    assert.equal(done.phase,'complete');
    const agreement=originalData.fieldNegotiation.agreements[actions.get(agree).id];
    assert.deepEqual(done.report.outcome,agreement.outcome);
    assert.deepEqual(e.v03View(agreed).consentReceipt,{...agreement.receipt,...agreed.consentReceipt});
    assert.equal(agreed.phase,'explore');
    assert(agreed.consentReceipt.consent&&!agreed.report);
    const gate=command(e,issued,agree);
    rejected(issued,ret);
    rejected(agreed,ret,{args:{targetId:'other'}});
    rejected(done,ret);
    forged(agreed,ret,b=>b.consentReceipt.revision--);
    forged(agreed,ret,b=>b.consentReceipt.recipientId='other');
    forged(agreed,ret,b=>b.history.at(-1).event.target='other');
    forged(done,ret,b=>b.report.score++);
    const critical=route.filter(k=>/^(compare|verify|negotiate|request|reserve|receive|acknowledge|prepareProcedure|completeProcedure|authorizeCarry|haltPublication|resolvePublicationConflict|offer):/.test(k));
    for(const k of critical) {
      const at=before.get(k),cmd=command(e,at,k),after=step(at,k),src=actions.get(k);
      const prefix=route.slice(0,route.indexOf(k)),prior=before.get(critical[critical.indexOf(k)-1])??start;
      if(cmd.args.materialId) rejected(start,cmd);
      else rejected(prior,cmd);
      rejected(after,cmd);
      rejected(at,cmd,{type:'travel'});
      for(const [arg,value] of Object.entries(cmd.args)) rejected(at,cmd,{args:{...cmd.args,
        [arg]:Array.isArray(value)?value.slice(1):'other'}});
      const leave=w.links.find(x=>x.from===at.position&&find(at,'move:'+x.id)?.enabled);
      const back=w.links.find(x=>x.from===leave.to&&x.to===leave.from);
      rejected(step(at,'move:'+leave.id),cmd);
      forged(after,gate,b=>b.history.at(-1).event.target='other');
      forged(after,gate,b=>b.history.at(-1).args.targetId='other');
      if(src.grant) forged(after,gate,b=>b.evidence.pop());
      for(const missing of new Set([...(src.requires??[]),...(src.visibleIf??[]),...(src.identify?proof:[])])) {
        let partial=start;
        for(const name of prefix) {
          const source=actions.get(name);
          if(!source.alsoGrant?.includes(missing)&&source.grant!==missing&&find(partial,name)?.enabled)
            partial=step(partial,name);
        }
        if(cmd.args.materialIds) {
          const blocked=find(partial,k);
          assert(blocked&&!blocked.enabled&&!blocked.args.materialIds);
        }
        assert(!partial.evidence.includes(missing));
        rejected(partial,cmd);
        forged(partial,cmd,b=>b.evidence.push(missing));
      }
      if(!/^(receive|completeProcedure|authorizeCarry|haltPublication|resolvePublicationConflict):/.test(k)) continue;
      // Reach the original deadline with paid moves (or a public focus).
      let late=at;
      if(src.cost===1&&(pack.timeLimit-at.elapsed-1)%2) {
        if(c) {
          const verify=route.find(key=>key.startsWith('verify:'));
          late=play(['focus:'+subject.id,...prefix.slice(prefix.indexOf(verify))],before.get(verify));
        } else {
          const mid=w.links.find(x=>x.from===leave.to&&x.to!==leave.from);
          late=play([leave,mid,w.links.find(x=>x.from===mid.to&&x.to===at.position)].map(x=>'move:'+x.id),late);
        }
      }
      while(late.elapsed+src.cost<pack.timeLimit) late=play(['move:'+leave.id,'move:'+back.id],late);
      const failed=step(late,k,true);
      assert.equal(failed.phase,'failed');
      assert.equal(failed.history.at(-1).event.type,'exhausted');
      for(const key of ['position','evidence','consentReceipt','inventory','procedureRecords','objectHolders',
        'carriedReturnState','localPublicationState','report']) assert.deepEqual(failed[key],late[key]);
      rejected(failed,cmd);
      counts.expired++;
    }
    if(h) {
      const receive=route.find(k=>k.startsWith('receive:'));
      const noPlacement=play(route.filter(k=>![receive,agree,send].includes(k)));
      rejected(noPlacement,gate);
      forged(agreed,ret,b=>b.consentReceipt.evidenceId=h.reservation);
      forged(issued,gate,b=>b.history.find(x=>x.id===receive).event.facts=[h.reservation]);
    } else {
      const key=p?'procedureRevision':'fieldEffectRevision';
      forged(agreed,ret,b=>b.consentReceipt[key]--);
      forged(agreed,ret,b=>b.history.at(-1).event[key]--);
    }
    if(p) {
      const option=issued.procedureRecords[p.id].effective.optionId;
      const other=p.options.find(o=>o.id!==option),alternate=w.negotiation.offers.find(o=>o.procedure.optionId===other.id);
      const wrong=step(before.get('verify:'+subject.id),'verify:'+w.entities.find(x=>x.at===subject.at&&
        x.kind==='person'&&x.id!==subject.id).id,true);
      assert(!wrong.verified);
      rejected(wrong,command(e,before.get('negotiate:'+subject.id),'negotiate:'+subject.id));
      assert.equal(step(wrong,'verify:'+subject.id).verified,subject.id);
      assert.equal(issued.firstEntrance,actions.get(route[1]).entrance);
      assert(!find(issued,'offer:'+subject.id+':'+alternate.id));
      const prep=['prepareProcedure',other.handler,p.id,other.id].join(':');
      let revisit=step(issued,'move:'+w.links.find(x=>x.to===other.at).id);
      for(const fact of other.prepareRequires) if(!revisit.evidence.includes(fact))
        revisit=step(revisit,[...actions].find(([,a])=>a.grant===fact)[0]);
      revisit=step(revisit,prep,true);
      assert.deepEqual(revisit.procedureRecords[p.id].effective,issued.procedureRecords[p.id].effective);
      const excluded=prep.replace('prepareProcedure','completeProcedure');
      assert.equal(find(revisit,excluded).disabledReason.code,'alreadyDone');
      rejected(revisit,buildV03Command(e.v03View(revisit),find(revisit,excluded)));
      forged(issued,gate,b=>b.firstEntrance='other');
      for(const key of ['preparedRevision','optionId','handler','at','basis','beneficiaries'])
        forged(issued,gate,b=>b.procedureRecords[p.id].effective[key]='other');
    }
    if(c||l) {
      const refusal=w.refusals[0],raise='raise:'+subject.id+':'+refusal.id;
      const compare=route.find(k=>k.startsWith('compare:'));
      const check=command(e,before.get(compare),compare),effect=route.find(k=>/^(authorizeCarry|haltPublication):/.test(k));
      const pre=step(before.get(compare),compare);
      rejected(before.get(compare),check,{args:{...check.args,materialIds:check.args.materialIds.toReversed()}});
      rejected(pre,gate);
      assert(!find(issued,raise));
      for(const at of [before.get(compare),pre,...(l?[before.get(route.find(k=>k.startsWith('resolvePublicationConflict:')))]:[])]) {
        const refused=step(at,raise,true);
        assert(!refused.consentReceipt&&refused.evidence.includes(refusal.claim));
        rejected(refused,command(e,at,raise));
        rejected(refused,check);
        rejected(refused,gate);
        rejected(refused,command(e,before.get(effect),effect));
        if(c) {
          assert.equal(refused.objectHolders[c.instanceId],null);
          assert.deepEqual(refused.carriedReturnState.seizure,{instanceId:c.instanceId,formerHolderId:subject.id,
            at:c.at,revision:refused.revision});
          assert.deepEqual(refused.inventory,{});
        }
        assert.equal(step(refused,'closeInquiry:case',true).phase,'failed');
        counts.refused++;
      }
      if(c) {
        forged(issued,gate,b=>b.objectHolders[c.instanceId]='other');
        forged(issued,gate,b=>b.inventory[c.instanceId]=null);
        forged(issued,gate,b=>b.carriedReturnState.permission.comparedRevision--);
        forged(done,ret,b=>b.carriedReturnState.departure.carried[0].permissionRevision--);
        assert.deepEqual(done.inventory,{});
      } else {
        const arrival='move:'+l.arrival.edgeId;
        const again=step(issued,arrival,true);
        assert(again.history.at(-1).event.publicationOutputs.every(x=>!x.delivered));
        assert.deepEqual(again.localPublicationState.received,issued.localPublicationState.received);
        assert.deepEqual(issued.localPublicationState.received.map(x=>x.kind),['print','dispatch']);
        rejected(again,command(e,before.get(effect),effect));
        forged(issued,gate,b=>b.localPublicationState.path.outputs.dispatch='open');
        forged(issued,gate,b=>b.localPublicationState.conflict.counterpart='other');
        forged(issued,gate,b=>b.localPublicationState.stop.comparedRevision--);
        forged(issued,gate,b=>b.localPublicationState.resolution.stopRevision--);
        forged(issued,gate,b=>b.localPublicationState.received.pop());
      }
    }
    // Rename only internal references, keeping the case and registration fixed.
    const names=[subject.id,...proof,...(h?[h.beneficiary,h.attendant,h.placement,h.consent]:
      p?[p.id,p.effectiveFact,...p.options.flatMap(o=>[o.id,o.handler,o.preparedFact,o.resultFact])]:
      c?[c.id,c.instanceId,c.compared,c.resultFact]:[l.id,l.pathId,l.materialId,l.target,l.conflict.id,l.conflict.counterpart])];
    const aliases=new Map(names.map((k,i)=>[k,'alias-'+i]));
    const rename=v=>v.split(':').map(k=>aliases.get(k)??k).join(':');
    const copy=(x,parent)=>Array.isArray(x)?x.map(v=>copy(v)):x&&typeof x==='object'?
      Object.fromEntries(Object.entries(x).map(([k,v])=>[['speakers','investigationCards','choices','actorPositions','people',
        'objectHolders','procedureRecords','prepared'].includes(parent)?rename(k):k,copy(v,k)])):typeof x==='string'?rename(x):x;
    const other=createSystemExploration(copy(pack),{fixedBinding:binding});
    const changed=route.reduce((s,k)=>other.v03Dispatch(s,command(other,s,rename(k))).state,other.createV03Run(7));
    assert.deepEqual(changed,copy(done));
    assert.equal(other.loadV03Save(done),null);
    console.log(rowId,route.length,done.elapsed,done.report.score);
  }
  function invalid(change) {
    const copy=structuredClone(pack),x=copy.world;
    change(x.handoff??x.procedures?.[0]??x.carriedReturn??x.localPublication,x,x.negotiation?.offers[0],copy);
    assert.throws(()=>createSystemExploration(copy,{fixedBinding:binding}),TypeError);
    counts.invalid++;
  }
  assert.throws(()=>createSystemExploration(pack),TypeError);
  assert.throws(()=>createSystemExploration(pack,{fixedBinding:{...binding,readerVersion:'unified-6'}}),TypeError);
  invalid(rule=>rule.unknown=true);
  invalid((_,x)=>x.inventory.push({id:'other'}));
  invalid((_,x)=>x.identitySources=1);
  invalid((_,x)=>x.returnSites[0].policy='controlled');
  invalid((_,x)=>x.undertaking={});
  invalid((_,x,o,b)=>b.story.endings.pop());
  invalid((_,x,o,b)=>b.interactions={});
  if(h||p) {
    const pairs=x=>x.entities.find(e=>e.summoned).comparisons;
    invalid((_,x)=>pairs(x)[0].material=pairs(x)[1].material);
    invalid((_,x)=>x.facts.find(f=>f.id===proof[0]).source='other');
    invalid((_,x)=>x.identityProof=proof);
    invalid((_,x)=>x.entities.find(e=>!e.summoned).comparisons=pairs(x));
  }
  if(h) {
    invalid(rule=>rule.recipient=rule.beneficiary);
    invalid(rule=>rule.attendant=rule.beneficiary);
    invalid(rule=>rule.consent=rule.placement);
    invalid(rule=>rule.cost=0);
    invalid((_,x)=>x.negotiation={offers:[]});
    invalid((_,x)=>x.entities.find(e=>e.id===h.attendant).at=subject.at);
    invalid((_,x,o,b)=>b.evaluation.best.facts=[h.request]);
    const r=routes[0];
    assert.deepEqual(play([r[0],...r.slice(4,7),...r.slice(1,4),r[8],r[7],...r.slice(9)]).report,
      play(r).report);
  } else {
    invalid((_,x,o)=>o.requires=[]);
    invalid((_,x,o)=>o.cost=1);
    if(p) {
      verifySingleBeneficiary(pack,binding,routes);
      invalid(rule=>rule.options=[]);
      invalid(rule=>rule.options[1].id=rule.options[0].id);
      invalid(rule=>rule.options[0].handler=subject.id);
      invalid(rule=>rule.options[0].prepareRequires=[rule.effectiveFact]);
      invalid(rule=>rule.options[0].completeCost=0);
      invalid(rule=>rule.options[0].preparedFact=rule.options[1].resultFact);
      invalid(rule=>rule.beneficiaries=[]);
      invalid(rule=>rule.beneficiaries[1]=rule.beneficiaries[0]);
      invalid((rule,x,o)=>o.procedure.optionId=rule.options[1].id);
      invalid((_,x,o)=>delete o.procedure);
      invalid((_,x)=>x.fieldwork.routes[0].moves.push({actor:subject.id}));
      invalid((_,x)=>x.fieldwork.routes[0].entrance='');
      invalid((_,x)=>x.fieldwork.routes[0].id='other');
    } else {
      invalid(rule=>rule.compared=proof[0]);
      invalid(rule=>rule.excludes=[]);
      invalid(rule=>rule.cost=0);
      invalid((_,x,o)=>delete o.fieldEffect);
      invalid((_,x,o)=>o.fieldEffect='other');
      invalid((_,x)=>x.negotiation.materialChecks[0].requiresOpened=false);
      invalid((_,x)=>x.negotiation.materialChecks[0].materials.pop());
      invalid((_,x)=>x.refusals[0].excludes=[]);
      if(c) {
        invalid(rule=>rule.holder='other');
        invalid(rule=>rule.mode='pledged');
        invalid(rule=>rule.refusal='other');
        invalid(rule=>rule.instanceId='');
      } else {
        invalid(rule=>rule.arrival.materialId='other');
        invalid(rule=>rule.arrival.edgeId='other');
        invalid(rule=>rule.target=subject.id);
        invalid(rule=>rule.conflict.actor='other');
        invalid(rule=>rule.conflict.counterpart=subject.id);
        invalid(rule=>rule.conflict.resultFact=rule.resultFact);
      }
    }
  }
}

for(const pair of pairs) {
  const rows=pair.map(k=>targets.get(k).row);
  const {engine:e,config,packs}=await build({rows,data:new Map(data)});
  const admission=await registerForAdmission(rows,data);
  assert.deepEqual(config,admission.config);
  assert.deepEqual(packs,admission.packs);
  for(const {binding} of rows) {
    const corrupted=new Map(data),key='/'+binding.path;
    corrupted.set(key,Buffer.concat([data.get(key),Buffer.from(' ')]));
    for(const gate of [()=>build({rows,data:corrupted}),()=>registerForAdmission(rows,corrupted)])
      await assert.rejects(gate,{code:'pack-digest-mismatch'});
  }
  for(let i=0;i<Math.max(...pair.map(k=>targets.get(k).routes.length));i++) {
    let s=e.createV03Run(),previous;
    async function commit(cmd) {
      const next=e.v03Dispatch(s,cmd);
      assert(next.ok,cmd.actionId);
      const {engine:cold}=await registerForAdmission(rows,data);
      s=cold.loadV03Save(JSON.stringify(next.state));
      assert.deepEqual(s,next.state);
      assert.deepEqual(cold.v03View(s),next.view);
      if(s.field?.revision) {
        const bad=structuredClone(s);
        bad.field.history.at(-1).event.target='other';
        assert.equal(cold.loadV03Save(JSON.stringify(bad)),null);
      }
    }
    const run=actionId=>commit({type:'run',actionId,revision:s.revision,args:{}});
    for(const action of ['launch','advance']) {
      await run(action);
      const id=s.field.caseId,{routes,row}=targets.get(config.cases[id].scriptId);
      const ref=original(packs.get(id),{fixedBinding:row.binding});
      let expected=ref.createV03Run(s.field.seed);
      assert.deepEqual(s.field,expected);
      assert.deepEqual([s.bag,e.reviewField(s).records],[[],[]]);
      if(previous) for(const key of ['consentReceipt','history','evidence','objectHolders','procedureRecords',
        'carriedReturnState','localPublicationState','firstEntrance']) if(previous[key]) {
        const bad=structuredClone(s);
        bad.field[key]=previous[key];
        assert.equal(e.loadV03Save(bad),null);
      }
      for(const k of routes[i]??routes[0]) {
        const {wallet,points,bag}=s;
        const result=ref.v03Dispatch(expected,command(ref,expected,k));
        expected=result.state;
        await commit(command(e,s,k));
        assert.deepEqual(s.field,expected);
        assert.deepEqual([s.wallet,s.points,s.bag],[wallet,points,bag]);
      }
      assert.equal(s.phase,previous?'settlement':'between');
      assert.deepEqual(s.reports.at(-1).outcome,expected.report.outcome);
      previous=s.field;
    }
    await run('home');
    assert(s.lastSettlement.finished&&s.lastSettlement.reports.length===2);
    assert.deepEqual(s.bag,[]);
  }
}
console.log(counts);
