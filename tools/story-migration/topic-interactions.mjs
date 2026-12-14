import {derivedEvidenceSource} from '../../dist/evidence-origin.mjs';
import assert from 'node:assert/strict';
import {digest,sha256} from './producer.mjs';

// An explicit, pinned declaration is required. Never infer equivalence from
// two matching grants. The declaration names source actions, not runtime IDs.
export function sharedTopicSources(source) {
  const shared=new Map();
  if(source.sharedTopicFacts===undefined) return shared;
  assert(Array.isArray(source.sharedTopicFacts)&&source.sharedTopicFacts.length);
  for(const group of source.sharedTopicFacts) {
    const {fact,sources}=group;
    assert.deepEqual(Object.keys(group).sort(),['fact','sources']);
    const definitions=source.evidence.filter(e=>e.id===fact);
    assert(definitions.length===1&&definitions[0].kind==='fact'&&derivedEvidenceSource(definitions[0])===null&&
      !source.identityRule.proof.includes(fact)&&!shared.has(fact),'Invalid shared fact: '+fact);
    assert(Array.isArray(sources)&&sources.length>1&&sources.some(s=>s.target===definitions[0].source));
    const members=new Set();
    for(const entry of sources) {
      const {action,at,target}=entry;
      assert.deepEqual(Object.keys(entry).sort(),['action','at','target']);
      const matches=source.actions.filter(a=>a.id===action);
      const a=matches[0];
      assert(matches.length===1&&!members.has(action)&&a.grant===fact&&a.at===at&&a.target===target&&
        a.entry==='hotspot'&&['inspect','talk'].includes(a.category)&&
        source.hotspots[at].some(p=>p.id===target&&p.actions.includes(action))&&
        source.investigation.investigationBeats[action]?.some(([,text])=>text===definitions[0].text),
        'Unbound shared source: '+action);
      members.add(action);
    }
    assert.equal(members.size,source.actions.filter(a=>a.grant===fact).length,'Incomplete sources: '+fact);
    shared.set(fact,members);
  }
  return shared;
}

// Only move edges whose producers are permanent field receipts.
// Identity, location, opening, refusal, agreement and return stay with the world.
export function compileTopicInteractions(base,sourceBytes,sourceRequirements=[]) {
  const {pack:original,map,binding}=base;
  assert.equal(sha256(sourceBytes),map.source.sha256);
  assert.equal(digest(original),binding.packSha256);
  assert.equal(digest({packSha256:binding.packSha256,sourceMap:map}),binding.bundleSha256);
  const source=JSON.parse(sourceBytes);
  const pack=structuredClone(original), {world}=pack;
  assert(!pack.interactions&&!pack.legacySave);
  assert(Object.keys(world).every(key=>['entities','facts','fieldwork','identityProof','identitySources',
    'inventory','links','negotiation','refusals','returnSites'].includes(key)));
  assert(Array.isArray(world.identityProof));
  const field=world.fieldwork;
  assert(Object.keys(field).every(k=>k==='topics'||Array.isArray(field[k])&&!field[k].length));
  const shared=sharedTopicSources(source);
  const writers=new Map(), origins=[], byAction=new Map(), visibilityPaths=new Map();
  const other=new Set([
    ...world.entities.flatMap(e=>[...e.records??[],...e.testimony??[],...e.reading?.records??[],
      e.offer?.fact,...(e.checks??[]).map(c=>c.result),...(e.comparisons??[]).map(c=>c.result)]),
    ...world.links.map(e=>e.departure?.record),...world.refusals?.map(t=>t.claim)??[],
    world.negotiation.opening,...world.negotiation.offers.map(o=>o.consent),
    ...(world.negotiation.materialChecks??[]).map(t=>t.resultFact),
  ]);
  for(const [index,t] of field.topics.entries()) {
    const actionId=[t.kind,t.target,t.id].join(':'), pointer=map.actions[actionId];
    assert(/^\/actions\/\d+$/.test(pointer?.path),actionId);
    const a=source.actions[Number(pointer.path.split('/').at(-1))];
    assert(!(a.visibleIf&&a.visibleWhen?.requires),actionId);
    visibilityPaths.set(t.id,a.visibleIf?'visibleIf':'visibleWhen/requires');
    assert(['read','ask'].includes(t.kind)&&!t.repeat&&!t.additional&&!t.holding);
    assert.deepEqual([pointer.id,t.at,t.target,t.records,t.cost??1,t.requires??[],t.hideWith??[],t.visibleWith??[]],
      [a.id,a.at,a.target,[a.grant],a.cost,a.requires??[],a.visibleWhen?.excludes??[],a.visibleIf??a.visibleWhen?.requires??[]],actionId);
    assert.equal(Boolean(t.requiresIdentity),Boolean(a.afterIdentity),actionId);
    const opening=a.visibleWhen?.completedAction;
    assert.equal(Boolean(t.requiresOpened),Boolean(opening),actionId);
    if(opening) assert.equal(opening,map.actions['negotiate:'+t.target]?.id,actionId);
    assert(!other.has(a.grant)&&!byAction.has(a.id),actionId+' has ambiguous origin');
    const group=shared.get(a.grant);
    assert.equal(t.independent,group?true:undefined,actionId);
    if(group) {
      assert(group.has(a.id)&&!world.identityProof.includes(a.grant)&&
        t.id===a.id&&t.kind===(a.category==='talk'?'ask':'read'),actionId);
    } else assert.equal(source.actions.filter(action=>action.grant===a.grant).length,1,actionId);
    const producers=writers.get(a.grant)??[];
    assert(group||!producers.length,actionId);
    producers.push(t.id);
    writers.set(a.grant,producers);
    const origin={actionId,topic:t.id,topicPath:'/world/fieldwork/topics/'+index,source:pointer.path,grant:a.grant};
    byAction.set(a.id,origin);
    origins.push(origin);
  }
  for(const [fact,members] of shared) {
    assert.equal(writers.get(fact)?.length,members.size,'Missing mapped source: '+fact);
    assert.deepEqual(world.facts.filter(f=>f.id===fact),source.evidence.filter(f=>f.id===fact));
  }
  const used=new Set(), edges=[];
  for(const [i,t] of field.topics.entries()) {
    for(const [key,guard,condition] of [['requires','requires','flags'],['visibleWith','visibleWhen','flags'],
      ['hideWith','visibleWhen','without']]) {
      if(!t[key]) continue;
      t[key]=t[key].filter((fact,j)=>{
        const producers=writers.get(fact);
        if(!producers||world.identityProof.includes(fact)) return true;
        // An explicit exclusion on this same receipt still closes the
        // alternative source. Never translate it into a self prerequisite.
        if(shared.has(fact)&&key==='hideWith'&&producers.includes(t.id)) return true;
        assert(!producers.includes(t.id));
        const path=key==='requires'?'requires':key==='hideWith'?'visibleWhen/excludes':
          visibilityPaths.get(t.id);
        edges.push({to:t.id,from:producers.length===1?producers[0]:producers,guard,condition,fact,source:origins[i].source+'/'+path+'/'+j});
        used.add(fact);
        return false;
      });
    }
  }
  for(const fact of shared.keys()) used.add(fact);
  assert(used.size,'No eligible topic dependency');
  // An optional origin requirement can only narrow an existing dependency.
  const required=new Map();
  assert(Array.isArray(sourceRequirements));
  for(const row of sourceRequirements) {
    assert.deepEqual(Object.keys(row).sort(),['from','to']);
    const from=byAction.get(row.from),to=byAction.get(row.to);
    assert(from&&to&&shared.has(from.grant)&&edges.some(e=>e.to===to.topic&&
      e.guard==='requires'&&e.fact===from.grant),'Unrelated source requirement');
    const ids=required.get(to.topic)??[];
    assert(!ids.includes(from.topic));
    ids.push(from.topic);
    required.set(to.topic,ids);
  }
  const originName=id=>'origin-'+id;
  const name=fact=>'record-'+fact;
  const topics=[];
  for(const {topic:id,grant} of origins) {
    const gate={id};
    if(used.has(grant)) gate.set=[name(grant)];
    if(shared.has(grant)) gate.set.push(originName(id));
    for(const e of edges.filter(e=>e.to===id)) {
      const group=gate[e.guard]??={};
      (group[e.condition]??=[]).push(name(e.fact));
    }
    if(required.has(id)) gate.requires.flags.push(...required.get(id).map(originName));
    if(Object.keys(gate).length>1) topics.push(gate);
  }
  const flags=[...used].map(name);
  for(const {topic,grant} of origins) if(shared.has(grant)) flags.push(originName(topic));
  pack.interactions={flags,actions:[],topics};
  pack.id=pack.configId=original.id+'-field';
  pack.version=original.version+'-field-'+digest(pack.interactions);
  const sourceMap={...map,target:{caseId:pack.id,selector:'case='+pack.id},
    interactions:{parent:binding,origins,edges,...(required.size?{sourceRequirements:structuredClone(sourceRequirements)}:{})}};
  return {pack,sourceMap};
}
