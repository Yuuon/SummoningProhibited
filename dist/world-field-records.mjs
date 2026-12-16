import {createWorldPublicCorrection} from './world-public-correction.mjs';
import {createWorldPublicDisclosure} from './world-public-disclosure.mjs';
import {createWorldSummoningSource} from './world-summoning-source.mjs';
import {withStagedPrevention} from './world-prevention.mjs';

// Keep the fixed readers' distinct history formats behind the field protocol interface.
export function createFieldRecords(world,context) {
  const {assert,only,entities,facts,subject,at,origins,accountability}=context;
  const {publicCorrection:correction,summoningSource:source,publicDisclosure:disclosure,negotiation,refusals,fieldwork}=world;
  const options={...context,fieldOrigins:origins,refusals};
  const reader=disclosure?createWorldPublicDisclosure(disclosure,options):
    correction?createWorldPublicCorrection(correction,options):createWorldSummoningSource(source,options);
  const {offers}=negotiation,filed=disclosure?.method==='filed';
  assert(!world.inventory.length&&only(negotiation,['identity','offers'])&&negotiation.identity?.at===at&&
    entities.get(subject).at===at&&offers.length===(filed?2:1)&&
    (!filed||new Set(offers.map(o=>o.disclosureResolution)).size===2)&&
    offers.every(o=>o.consent===undefined&&reader.validOffer(o))&&
    refusals?.length&&refusals.every(r=>r.target===subject&&r.at===at&&r.afterIdentity));

  // A documentary source may have its own key. Its issuing action still belongs
  // to exactly one on-site person or object, and no topic can issue a step result.
  const issued=[...fieldwork.topics.flatMap(t=>t.records),...reader.outputs,...refusals.map(r=>r.claim)];
  assert(issued.length===facts.size&&new Set(issued).size===facts.size&&
    fieldwork.topics.every(t=>t.records.length===1&&entities.get(t.target).kind===(t.kind==='ask'?'person':'object')));
  if(correction) {
    for(const step of [correction.reconcile,correction.publish])
      assert(step.target!==subject&&entities.get(step.target).kind===(step.category==='talk'?'person':'object'));
  }

  if(disclosure) {
    assert(only(negotiation.identity,['at','visibleWith'])&&
      offers.every(o=>o.requiredActions===undefined&&refusals.every(r=>o.excludes?.includes(r.claim)))&&
      refusals.every(r=>r.requiresOpened&&facts.get(r.claim).source===subject&&
        offers.every(o=>r.excludes?.includes(o.requires[0]))));
  }

  const stateKey=disclosure?'publicDisclosureState':correction?'publicCorrectionState':'summoningSourceState';
  const revisionKey=correction?'publicCorrectionRevision':'sourceCutRevision';
  const offerFor=receipt=>offers.find(o=>o.id===receipt.offerId);
  return withStagedPrevention({
    initial:()=>({[stateKey]:reader.initial(),...(accountability?{accountability:null}:{})}),
    candidates:reader.candidates,
    originActions:accountability?.originActions??reader.originActions,
    events:reader.events,
    current:disclosure?reader.consentBasis:reader.current,
    authorized:disclosure?(s,receipt,event)=>reader.authorized(s,offerFor(receipt),receipt,event):reader.authorized,
    apply:(s,next,event,learn,choice)=>reader.apply(s,next,source?choice.variant:choice.verb,event,learn),
    consent(s,receipt,event) {
      const basis=disclosure?reader.consentBasis(s,offerFor(receipt)):{[revisionKey]:reader.current(s).revision};
      Object.assign(receipt,basis);
      Object.assign(event,basis);
    },
    view:()=>({}),
  },reader.prevention,world,context);
}
