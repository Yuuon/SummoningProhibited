import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {catalogSession} from '../../dist/v04-shared-runtime-sessions.mjs';
import {emitCandidateComparisons} from './candidate-world-comparison.mjs';
import {desireSourceRevision,desireSources,desireTransfer,loadDesireSource} from './desire-transfer-source.mjs';

const descriptors={
  'equip-camera':['equip'], 'shoot-ledger':['photograph'], 'shoot-contract':['photograph'],
  'show-ledger-photo':['ask','verify-ledger-image'], 'ask-weigher':['ask','witness-scope'],
  'invite-parties':['gather'], 'settle-one':['transfer','settle-one'], 'settle-two':['transfer','settle-two'],
  'ask-witch':['ask','payment-account'], 'trace-ticket':['ask','trace-ticket-holder'], 'ask-clerk':['ask','locate-holder'],
  'read-ledger':['read','payment-ledger'], 'check-seal':['read','redemption-register'],
  'verify-receipt':['ask','verify-ledger-original'], 'show-contract':['ask','inspect-held-contract'],
  'compare-archive':['read','archival-face'], 'read-wrist':['ask','clinic-wrist-tag'],
  'inspect-clinic-record':['ask','clinic-register'], 'check-clinic':['ask','clinic-witness'],
  'confirm-identity':['verify'], 'agree-price':['quote','settle-two'], 'hear-offer':['quote','settle-one'],
  'return-hero':['return'],
};
const events={read:'researched',ask:'researched',photograph:'photographed',gather:'gathered',quote:'quoted',
  transfer:'transferred',verify:'identified',return:'returned'};
const dynamicBackdrops=['show-contract','compare-archive','read-wrist','confirm-identity','shoot-contract','show-ledger-photo'];
const variantConditions={
  'read-wrist':{before:{facts:['clinic-record']}},
  'invite-parties':{before:{hasQuote:true}},
  'market-broker':{outcome:'escorted'},
  'broker-market':{outcome:'escorted'},
};

function assertCallbacks(source) {
  const supported=new Set(['/investigation/investigationSpeakerLabel','/investigation/investigationFeedback',
    '/investigation/investigationConditions',...dynamicBackdrops.map(id=>'/investigation/investigationBackdrops/'+id),
    ...Object.keys(variantConditions).map(id=>'/investigation/investigationBeatVariants/'+id+'/when'),
    ...['formatMoney','endingLabel','solutionLabel','result','resultVariants/0/result'].map(id=>
      '/fieldOffers/witnessedExchange/reporting/'+id)]);
  function visit(value,path) {
    if(typeof value==='function'&&!supported.delete(path)) throw new Error('desire.r05'+path+'：未映射回调');
    else if(value&&typeof value==='object') for(const [key,entry] of Object.entries(value)) visit(entry,path+'/'+key);
  }
  visit(source,'');
  if(supported.size) throw new Error('desire.r05'+supported.values().next().value+'：固定回调缺失');
}

function reportBranches(transfer,report) {
  const {promised,received,unredeemable}=report.account;
  return transfer.quotes.flatMap(q=>{
    const paid=report.formatMoney(q);
    const account=[promised,received,unredeemable];
    const ending=[];
    for(let mask=0;mask<8;mask++) {
      const know=index=>Boolean(mask&(1<<index));
      const facts=account.filter((_row,i)=>know(i)).map(row=>row.evidenceId);
      const excludes=account.filter((_row,i)=>!know(i)).map(row=>row.evidenceId);
      const values={paid,previous:know(1)?report.formatMoney(received):null,
        total:know(1)&&received.unit===q.unit?report.formatMoney({amount:received.amount+q.amount,unit:q.unit}):null,
        shortfall:mask===7&&account.every(row=>row.unit===promised.unit)?report.formatMoney({
          amount:promised.amount-received.amount,unit:promised.unit}):null,terms:report.terms[q.id]};
      ending.push(...(know(1)?[true,false]:[false]).map(photo=>({
        when:{event:'returned',target:transfer.recipient,basis:'voluntary',offer:q.id,state:{facts,excludes,
          ...(photo?{seen:'ask:hero:verify-ledger-image'}:{})}},
        label:report.endingLabel(paid),speaker:report.speaker,quote:report.quote,
        result:photo?report.resultVariants[0].result(values):report.result(values),
        handoverSteps:[...report.steps[q.id],report.returnedStep],
      })));
    }
    return ending;
  });
}

export async function compileDesireComparison() {
  const source=await loadDesireSource();
  assertCallbacks(source);
  const f=source.fieldOffers, inv=source.investigation, transfer=desireTransfer(source);
  const roles=new Map(source.actors.map(actor=>[actor.id,actor]));
  const hero=transfer.recipient, payer=transfer.source;
  const {reporting,evidence:receipt}=f.witnessedExchange;
  const choices={}, sceneNodes=[], topics=[], photos=[], sourceActions={}, sourceEdges={};
  const leadKey='clerk-lead';
  // The counter hotspot and the market hotspot are two views of the same person.
  const accompanied='accompanying-hero';
  const hotspot=(at,id)=>source.hotspots[at].find(p=>p.id===id);
  const layoutRows=source.nodes.flatMap(({id:at})=>source.hotspots[at].map(point=>[at,point]));
  const worldEntities=layoutRows.filter(([,p])=>!['door'].includes(p.kind)&&p.id!==accompanied).map(([at,p])=>({
    id:p.id,at,label:p.label,kind:roles.has(p.id)||['clerk','medic'].includes(p.id)?'person':'object',visualKind:p.kind,
    ...(p.portraitKind?{portraitKind:p.portraitKind}:{}),...(p.confirmedLabel?{confirmedLabel:p.confirmedLabel}:{}),
    u:p.u,v:p.v,...(p.id===hero?{summoned:true}:{}),
  }));
  const witness=inv.investigationBackdrops['ask-weigher'].hotspots.find(p=>p.id===transfer.handler);
  worldEntities.push({id:witness.id,at:transfer.at,label:witness.label,kind:'person',visualKind:witness.kind,
    portraitKind:witness.portraitKind,u:witness.u,v:witness.v});
  const merchantAtTable=inv.investigationBackdrops['invite-parties'].hotspots.find(p=>p.id===payer);
  const counter=source.edges.find(edge=>edge.id==='market-broker').to;
  const actors=[{id:hero,visibleWith:roles.get(hero).visibleIf,layouts:[{at:counter,u:hotspot(counter,accompanied).u,v:hotspot(counter,accompanied).v}]},
    {id:payer,layouts:[{at:transfer.at,u:merchantAtTable.u,v:merchantAtTable.v}]}];
  const camera=source.inventory.items[0];
  const inventory=[{id:camera.instanceId,visual:camera.itemId,label:camera.label,medium:'photograph',
    x:camera.x,y:camera.y,uses:camera.maxUses,origin:camera.origin,useUnit:camera.useUnit,useLabel:camera.useLabel}];
  const rawHolds=held=>held?{actor:held.actorId,object:held.objectId}:undefined;
  const facts=source.evidence.map(({textVariants,...row})=>({...row,...(source.identityRule.proof.includes(row.id)?{identifies:hero}:{})}));
  const steps=Object.fromEntries(f.offers.map(q=>[q.id,q.exchange.steps]));
  facts.push({id:receipt.id,kind:'fact',source:receipt.source,sourceLabel:receipt.sourceLabel,label:receipt.label,
    text:steps[f.offers[0].id].join(' → ')});
  const speakers=Object.fromEntries([...new Set(Object.values(inv.investigationBeats).flat().map(([id])=>id))].map(id=>[
    id,{label:inv.investigationSpeakerLabel(id,{confirmed:false}),role:id===inv.investigationThoughtSpeaker?'player':'field',
      mode:id===inv.investigationThoughtSpeaker?'thought':'speech',
      ...(id===hero?{confirmedLabel:inv.investigationSpeakerLabel(id,{confirmed:true})}:{})},
  ]));
  const lines=beats=>beats.map(([speaker,text,mode])=>({speaker,text,...(mode?{mode}:{})}));
  function addScene(id,when,script) {
    const backdrop=inv.investigationBackdrops[id];
    if(typeof backdrop==='function') {
      for(const verified of [false,true]) sceneNodes.push({when:{...when,before:{...when.before,verified}},lines:lines(script),
        backdrop:backdrop({confirmed:verified})});
    } else sceneNodes.push({when,lines:lines(script),...(backdrop?{backdrop}:{})});
  }
  let gear;
  for(const [index,a] of source.actions.entries()) {
    if(!Object.hasOwn(descriptors,a.id)) throw new Error('desire.r05/actions/'+index+'：动作缺映射');
    const [verb,variant]=descriptors[a.id];
    const target=a.target===accompanied?hero:a.hotspot??a.target;
    const id=[verb,target,verb==='photograph'?a.instanceId:variant].filter(Boolean).join(':');
    const {requires=[],visibleIf=[],visibleWhen,visibleIfHolding}=a;
    if(verb==='read'||verb==='ask') topics.push({id:variant,target,at:a.at,kind:verb,records:[a.grant],requires,visibleWith:visibleIf,
      ...(visibleWhen?.excludes?{hideWith:visibleWhen.excludes}:{}),...(a.repeat?{repeat:true}:{}),
      ...(visibleIfHolding?{holding:rawHolds(visibleIfHolding)}:{}),
      ...(a.conditionalGrants?{additional:{requires:a.conditionalGrants[0].when.requires,records:a.conditionalGrants.map(g=>g.grant)}}:{})});
    if(verb==='equip') gear={at:a.at,target,item:a.instanceId};
    if(verb==='photograph') photos.push({id:target,target,at:a.at,item:a.instanceId,requires,result:a.grant,
      ...(visibleIf.length?{visibleWith:visibleIf}:{}),
      ...(visibleIfHolding?{holding:rawHolds(visibleIfHolding)}:{})});
    choices[id]={label:a.label,...(a.detail?{detail:a.detail}:{})};
    if(a.labelVariants) choices[id].variants=a.labelVariants.map(({when,label,detail})=>({
      when:when.completedAction?{hasQuote:true}:{facts:when.requires},label,...(detail?{detail}:{})}));
    sourceActions[id]={id:a.id,path:'/actions/'+index,...(inv.investigationBeats[a.id]?{beats:'/investigation/investigationBeats/'+a.id}:{}),
      ...(inv.investigationBackdrops[a.id]?{backdrop:'/investigation/investigationBackdrops/'+a.id}:{})};
    if(verb==='equip') continue;
    const when={event:events[verb],target,...(verb==='verify'?{outcome:'confirmed'}:{}),...(verb==='return'?{basis:'voluntary'}:{}),
      ...(verb==='quote'||verb==='transfer'?{offer:variant}:variant?{variant}:{})};
    if(inv.investigationBeatVariants[a.id]) addScene(a.id,{...when,...variantConditions[a.id]},inv.investigationBeatVariants[a.id].beats);
    addScene(a.id,when,inv.investigationBeats[a.id]);
  }
  if(Object.keys(sourceActions).length!==23||Object.keys(inv.investigationBeats).length!==22||source.edges.length!==8) {
    throw new Error('desire.r05/actions：固定分母不符');
  }
  const routes=[];
  const links=source.edges.map((edge,i)=>{
    const {id,from,to,cost,actorMoves=[],entrance,blockWhen}=edge;
    const p=source.hotspots[from].find(point=>point.actions.includes(id));
    const moves=actorMoves.map(({actorId,to,when})=>({actor:actorId,to,
      ...(when?{from,requires:when.requires,excludes:when.excludes}:{}),
      ...(id==='broker-market'&&actorId===hero?{from}:{}),
      ...((id==='broker-market'||id==='market-broker')&&actorId===hero?{escort:true}:{})}));
    routes.push({id,moves,...(entrance?{entrance}:{}),
      ...(blockWhen?{blocked:{actor:blockWhen.when.actorPresent,requires:blockWhen.when.requires}}:{})});
    const variants=(edge.labelVariants??[]).map(({when,label})=>({
      when:{actors:[when.actorPresent],...(when.requires?{facts:when.requires}:{}),...(when.excludes?{excludes:when.excludes}:{})},label,
    }));
    if(edge.entranceLabel) variants.push({when:{entered:false},label:edge.entranceLabel});
    choices['move:'+id]={label:edge.label,...(variants.length?{variants}:{})};
    if(inv.investigationBeatVariants[id]) addScene(id,{event:'moved',target:id,...variantConditions[id]},inv.investigationBeatVariants[id].beats);
    sourceEdges['move:'+id]={id,path:'/edges/'+i,...(inv.investigationBeatVariants[id]?{variant:'/investigation/investigationBeatVariants/'+id}:{})};
    return {id,from,to,cost,u:p.u,v:p.v,hotspot:{id:p.id,label:p.label}};
  });
  const id='desire-r05-comparison';
  const timeWeight=source.scoringPolicy.pointsPerUnit;
  const runtimeActions=new Map(Object.entries(sourceActions).map(([id,ref])=>[ref.id,id]));
  const requirements=refs=>refs.map(ref=>{
    if(!ref.startsWith('@')) return ref;
    const action=runtimeActions.get(ref.slice(1));
    if(!action) throw new Error('desire.r05/investigation：未知动作引用 '+ref);
    return '@'+action;
  });
  const pack={id,version:id+'-1',configId:id,profile:source.profile,title:source.title,publicTitle:source.publicTitle,regionId:source.regionId,
    start:source.start,settlement:source.settlement,timeLimit:source.timeLimit,
    nodes:source.nodes.map(({descriptionVariants,reportDescription,...node})=>node),
    evaluation:{ordinary:source.scoringPolicy.base.other,optimal:source.scoringPolicy.base.optimal,
      parTime:source.parTime,timeWeight,best:{basis:'voluntary',offer:f.offers.find(q=>q.exchange.tier==='optimal').id,timeWeight}},
    world:{entities:worldEntities,links,inventory,facts,identitySources:source.identityRule.sources.length,identityProof:source.identityRule.proof,
      returnSites:[{at:f.at,policy:'voluntary'}],negotiation:{offers:[]},transfer,fieldwork:{actors,routes,topics,gear,photos}},
    story:{choices,nodes:sceneNodes,speakers,endings:reportBranches(transfer,{...reporting,steps}),
      facts:Object.fromEntries(source.evidence.filter(a=>a.textVariants).map(a=>[a.id,a.textVariants.map(({when,text,sourceLabel})=>({
        when:when.completedAction?{seen:'ask:hero:verify-ledger-image'}:{facts:when.requires},text,...(sourceLabel?{sourceLabel}:{}),
      }))])),
      locations:source.nodes.flatMap(n=>(n.descriptionVariants??[]).map(({when,description})=>({at:n.id,text:description,
        when:when.completedAction?{paid:true}:{actors:[when.actorPresent]},
      }))),
      investigation:{investigationLanes:inv.investigationLanes,investigationCards:inv.investigationCards,
        investigationLinks:inv.investigationLinks.map(row=>({...row,requires:requirements(row.requires)})),
        investigationLeads:inv.investigationLeads.map(row=>({...row,showWhen:requirements(row.showWhen),hideWhen:requirements(row.hideWhen)})),
        showLanePrompts:inv.showLanePrompts,
      conditions:[{key:'#with-holder-at-counter',when:{at:counter,actors:[hero]}},
        {key:'#convened',when:{gathered:true}},{key:'#offered',when:{quote:f.offers[0].id}},
        {key:'#agreed',when:{quote:f.offers[1].id}},{key:'#exchanged',when:{paid:true}}]},
      trade:{dispute:f.dispute,quotes:Object.fromEntries(f.offers.map(q=>[q.id,{label:q.label,detail:q.detail,steps:steps[q.id]}])),
        witness:reporting.witness,notes:reporting.notes,section:{label:receipt.sectionLabel,index:receipt.sectionIndex}},
    },
  };
  try { catalogSession(pack); } catch(error) {throw new Error('desire.r05/world：'+error.message,{cause:error});}
  const sourceMap={kind:'isolated-comparison',row:'desire.r05',cells:'BO5:BU5',source:{id:source.id,version:source.version,
    configId:source.configId,revision:desireSourceRevision,selector:'desire=self-interested',references:desireSources},
    target:{caseId:id,selector:'case='+id},actions:sourceActions,edges:sourceEdges,
    locations:Object.fromEntries(source.nodes.map(({id},i)=>[id,'/nodes/'+i])),
    variants:Object.fromEntries(Object.keys(variantConditions).map(id=>[id,'/investigation/investigationBeatVariants/'+id])),
    report:'/fieldOffers/witnessedExchange/reporting',contact:'/actors',identity:'/identityRule',layout:'/hotspots',
    inventory:'/inventory',investigation:'/investigation',stages:['D01','D02','D03','D04','D05','D06','D07','D08']};
  return {pack,sourceMap,registration:{id,label:source.publicTitle,localPreview:true},
    supplySources:[{file:'dist/v03-stage2.json',key:'camera',instanceId:camera.instanceId}]};
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
  const out=process.argv[2];
  if(!out) throw new Error('Usage: desire-r05-comparison.mjs NEW_OUTPUT_DIR');
  compileDesireComparison().then(result=>emitCandidateComparisons(out,[result])).catch(error=>{
    process.stderr.write(error.message+'\n');
    process.exitCode=1;
  });
}
