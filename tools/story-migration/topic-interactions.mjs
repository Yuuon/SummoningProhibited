import assert from 'node:assert/strict';
import {digest,sha256} from './producer.mjs';

// Only move edges whose producer is an unambiguous, permanent field receipt.
// Identity, location, opening, refusal, agreement and return stay with the world.
export function compileTopicInteractions(base,sourceBytes) {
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
  const writers=new Map(), origins=[];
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
    assert(['read','ask'].includes(t.kind)&&!t.repeat&&!t.additional&&!t.holding);
    assert.deepEqual([pointer.id,t.at,t.target,t.records,t.cost??1,t.requires??[],t.hideWith??[],t.visibleWith??[]],
      [a.id,a.at,a.target,[a.grant],a.cost,a.requires??[],a.visibleWhen?.excludes??[],a.visibleWhen?.requires??[]],actionId);
    assert.equal(Boolean(t.requiresIdentity),Boolean(a.afterIdentity),actionId);
    const opening=a.visibleWhen?.completedAction;
    assert.equal(Boolean(t.requiresOpened),Boolean(opening),actionId);
    if(opening) assert.equal(opening,map.actions['negotiate:'+t.target]?.id,actionId);
    assert.equal(source.actions.filter(action=>action.grant===a.grant).length,1,actionId);
    assert(!writers.has(a.grant)&&!other.has(a.grant),actionId+' has ambiguous origin');
    writers.set(a.grant,t.id);
    origins.push({actionId,topic:t.id,topicPath:'/world/fieldwork/topics/'+index,source:pointer.path,grant:a.grant});
  }
  const used=new Set(), edges=[];
  for(const [i,t] of field.topics.entries()) {
    for(const [key,guard,condition] of [['requires','requires','flags'],['visibleWith','visibleWhen','flags'],
      ['hideWith','visibleWhen','without']]) {
      if(!t[key]) continue;
      t[key]=t[key].filter((fact,j)=>{
        const producer=writers.get(fact);
        if(!producer||world.identityProof.includes(fact)) return true;
        assert(producer!==t.id);
        const path=key==='requires'?'requires':'visibleWhen/'+(key==='hideWith'?'excludes':'requires');
        edges.push({to:t.id,from:producer,guard,condition,fact,source:origins[i].source+'/'+path+'/'+j});
        used.add(fact);
        return false;
      });
    }
  }
  assert(used.size,'No eligible topic dependency');
  const name=fact=>'record-'+fact;
  const topics=[];
  for(const {topic:id,grant} of origins) {
    const gate={id};
    if(used.has(grant)) gate.set=[name(grant)];
    for(const e of edges.filter(e=>e.to===id)) {
      const group=gate[e.guard]??={};
      (group[e.condition]??=[]).push(name(e.fact));
    }
    if(Object.keys(gate).length>1) topics.push(gate);
  }
  pack.interactions={flags:[...used].map(name),actions:[],topics};
  pack.id=pack.configId=original.id+'-field';
  pack.version=original.version+'-field-'+digest(pack.interactions);
  const sourceMap={...map,target:{caseId:pack.id,selector:'case='+pack.id},
    interactions:{parent:binding,origins,edges}};
  return {pack,sourceMap};
}
