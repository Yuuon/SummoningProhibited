import {createContinuityCheck} from './world-continuity.mjs';
import {createWitnessedCustody} from './world-custody.mjs';
import {createFieldProtocol} from './world-field-protocols.mjs';
import {validateComparisonField} from './world-witnessed-check.mjs';

// On-site work is independent of the conversation. Only a personal signature
// belongs in the open negotiation, and it is still separate from consent.
export function createFieldContinuity(world,context) {
  const {assert,subject}=context;
  const {continuityCheck,witnessedCustody,undertaking,negotiation}=world;
  const reader=continuityCheck?createContinuityCheck(continuityCheck,context):
    createWitnessedCustody(witnessedCustody,{...context,undertaking});
  const stateKey=continuityCheck?'continuityState':'custodyState';
  const completed=continuityCheck?'verificationRevision':'completionRevision';
  const outputs=undertaking?[...reader.outputs,undertaking.receiptFact]:reader.outputs;
  const offerKey=continuityCheck?'continuityCheck':'witnessedCustody';
  validateComparisonField(world,context,offerKey,outputs);
  const [offer]=negotiation.offers;
  assert(negotiation.materialChecks===undefined&&offer[offerKey]===world[offerKey].id&&reader.validOffer(offer));
  const signature=reader.signature&&createFieldProtocol(world,context,reader);

  function current(s) {
    if(signature&&!signature.current(s)) return null;
    return reader.current(s);
  }
  function consent(s,receipt,event) {
    const links=current(s);
    Object.assign(receipt,links);
    Object.assign(event,links);
    signature?.consent(s,receipt,event);
  }
  function authorized(s,receipt,event) {
    const links=current(s);
    return !!links&&receipt.revision>links[completed]&&event?.type==='agreed'&&event.target===subject&&
      event.offer===offer.id&&(!signature||signature.authorized(s,receipt,event))&&
      Object.entries(links).every(([name,value])=>receipt[name]===value&&event[name]===value);
  }
  return {
    initial:()=>({[stateKey]:reader.initial(),...signature?.initial()}),
    events:continuityCheck?['continuity-tested','function-isolated','continuity-verified']:
      ['custody-witnessed','custody-sealed','custody-shared'],
    choiceOrder:['move','focus','verify','return','negotiate','offer','sign','raise','read',
      'testContinuity','isolateFunction','verifyContinuity','witnessCustody','sealCustody','shareCustody','closeInquiry'],
    originActions:reader.originActions,candidates:reader.candidates,
    negotiationCandidates:signature&&((s,add)=>signature.candidates(s,subject,add)),
    apply:(s,next,event,learn,choice)=>choice.verb==='sign'?signature.apply(s,next,event,learn):
      reader.apply(s,next,choice.variant,event,learn),
    current,consent,authorized,view:signature?.view??(()=>({})),
  };
}
