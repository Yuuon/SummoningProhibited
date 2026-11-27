// Build independent, serializable case definitions. The stage-one pack is also the legacy replay contract.
export function stageTwoPack(base, additions, profile) {
  const overlay = additions.profiles[profile];
  const pack = structuredClone(base);
  pack.version = 'v03-stage2';
  pack.profile = profile;
  pack.configId = overlay.configId;
  pack.title = overlay.title ?? base.title;
  pack.confrontation = overlay.confrontation;
  pack.camera = structuredClone(additions.camera);
  pack.original = structuredClone(additions.original);
  const omitted = new Set(overlay.omitActions);
  pack.actions = pack.actions.filter(a => !omitted.has(a.id));
  const hotspots = new Map(Object.values(pack.hotspots).flat().map(h => [h.id,h]));
  for (const h of hotspots.values()) h.actions = h.actions.filter(id => !omitted.has(id));
  function bind({hotspot,...action}) {
    const point = hotspots.get(hotspot);
    if (!pack.hotspots[action.at]?.includes(point)) throw new TypeError('Invalid local hotspot: '+hotspot);
    point.actions.push(action.id);
    pack.actions.push(action);
  }
  for (const [id,change] of Object.entries(overlay.actionChanges ?? {})) {
    Object.assign(pack.actions.find(a => a.id === id),change);
  }
  for (const [id,change] of Object.entries(overlay.evidenceChanges ?? {})) {
    Object.assign(pack.evidence.find(e => e.id === id),change);
  }
  pack.evidence.push(...additions.common.evidence,...overlay.evidence);
  for (const action of [...additions.common.actions,...overlay.actions]) bind(action);
  for (const target of additions.photoTargets) {
    const parent = pack.evidence.find(e => e.id === target.evidenceId);
    if (!parent || !target.visibleCapabilities.length) throw new TypeError('Invalid photographic subject');
    parent.capabilities = [...new Set([...(parent.capabilities ?? []),...target.visibleCapabilities])];
    const photoId = 'photo-'+parent.id;
    pack.evidence.push({id:photoId,label:target.targetLabel+'照片',kind:parent.kind,
      source:parent.source,sourceLabel:parent.sourceLabel,derivedFrom:parent.id,
      capabilities:[...target.visibleCapabilities],text:target.text,role:'photo'});
    bind({hotspot:target.hotspot,at:target.at,id:'shoot-'+parent.id,label:'拍下'+target.targetLabel,
      cost:additions.photoCost,type:'use',target:parent.id,targetLabel:target.targetLabel,
      visibleIf:target.visibleIf,grant:photoId});
  }
  return pack;
}

// Extend a fresh profile pack; the published stage-two definition remains available for replay.
export function stageThreePack(previous, additions) {
  const pack = structuredClone(previous);
  const data = structuredClone(additions);
  const {items,initial,discardable,tools,targets,endpoints} = data;
  pack.inventory = {items:[pack.camera,pack.original.item,...items],initial,discardable,tools,targets,endpoints};
  pack.identityRule = {...pack.identityRule,...data.identityRule};
  pack.evidence.push(...data.evidence);
  for (const {at,...point} of data.hotspots) pack.hotspots[at].push({...point,actions:[]});
  for (const [id,change] of Object.entries(data.actionChanges)) {
    Object.assign(pack.actions.find(a => a.id === id),change);
  }
  for (const {at,hotspot,...action} of data.actions) {
    pack.hotspots[at].find(p => p.id === hotspot).actions.push(action.id);
    pack.actions.push({at,...action});
  }
  for (const a of pack.actions) {
    if (a.type === 'pickup') a.target = a.instanceId;
  }
  // Each discard is local and can use the same command/revision path as other actions.
  for (const node of pack.nodes.filter(n => !n.terminal)) {
    const actions = [];
    for (const instanceId of discardable) {
      const id = 'discard-'+instanceId+'-at-'+node.id;
      const item = pack.inventory.items.find(i => i.instanceId === instanceId);
      actions.push(id);
      pack.actions.push({at:node.id,id,type:'discard',instanceId,target:instanceId,
        label:'舍弃'+item.label,cost:0});
    }
    pack.hotspots[node.id].push({id:'bag-at-'+node.id,label:'随身箱',kind:'crate',
      mode:'tool',u:0.85,v:0.78,actions});
  }
  return pack;
}
