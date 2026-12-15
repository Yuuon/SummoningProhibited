import {createWorldPublicCorrection} from './world-public-correction.mjs';
import {createWorldSummoningSource} from './world-summoning-source.mjs';

// Keep the fixed readers' distinct history formats behind the field protocol interface.
export function createFieldRecords(world,context) {
  const {assert,only,entities,facts,subject,at,origins}=context;
  const {publicCorrection:correction,summoningSource:source,negotiation,refusals,fieldwork}=world;
  const options={...context,fieldOrigins:origins};
  const reader=correction?createWorldPublicCorrection(correction,options):createWorldSummoningSource(source,options);
  const [offer]=negotiation.offers;
  assert(!world.inventory.length&&only(negotiation,['identity','offers'])&&negotiation.identity?.at===at&&
    entities.get(subject).at===at&&negotiation.offers.length===1&&offer.consent===undefined&&
    reader.validOffer(offer)&&refusals?.length&&refusals.every(r=>r.target===subject&&r.at===at&&r.afterIdentity));

  // A documentary source may have its own key. Its issuing action still belongs
  // to exactly one on-site person or object, and no topic can issue a step result.
  const issued=[...fieldwork.topics.flatMap(t=>t.records),...reader.outputs,...refusals.map(r=>r.claim)];
  assert(issued.length===facts.size&&new Set(issued).size===facts.size&&
    fieldwork.topics.every(t=>t.records.length===1&&entities.get(t.target).kind===(t.kind==='ask'?'person':'object')));
  if(correction) {
    for(const step of [correction.reconcile,correction.publish])
      assert(step.target!==subject&&entities.get(step.target).kind===(step.category==='talk'?'person':'object'));
  }

  const stateKey=correction?'publicCorrectionState':'summoningSourceState';
  const revisionKey=correction?'publicCorrectionRevision':'sourceCutRevision';
  return {
    initial:()=>({[stateKey]:reader.initial()}),
    candidates:reader.candidates,
    current:reader.current,
    authorized:reader.authorized,
    apply:(s,next,event,learn,choice)=>reader.apply(s,next,correction?choice.verb:choice.variant,event,learn),
    consent(s,receipt,event) {
      receipt[revisionKey]=event[revisionKey]=reader.current(s).revision;
    },
    view:()=>({}),
  };
}
