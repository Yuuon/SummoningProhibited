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
