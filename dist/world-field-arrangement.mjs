import {sameJSON} from './v03-engine.mjs';
import {createWorldObligations} from './world-obligations.mjs';
import {createAccountability} from './world-accountability.mjs';
import {createFieldRecords} from './world-field-records.mjs';
import {validateComparisonField} from './world-witnessed-check.mjs';

export function createFieldArrangement(world,context) {
  const {assert,subject,at,origins,checks,comparisonRecords,offers:byOffer}=context;
  const {negotiation,refusals,publicDisclosure:disclosure}=world;
  const {offers,materialChecks}=negotiation;
  const comparisonRevision=(s,id)=>comparisonRecords(s).revisions.get(id)??0;
  const obligations=disclosure?null:createWorldObligations(world.obligations,{...context,fieldOrigins:origins,
    materialChecks,comparisonRevision,refusals});
  const accountability=createAccountability(world.accountability,{...context,disclosure,
    obligations,materialChecks:checks,comparisonRevision});
  const claims=refusals.map(r=>r.claim),rule=world.obligations?.[0],settlement=rule?.contractSettlement;
  // A contract closes the refusal window on either outcome. The source
  // lists the claim between the two results, independently of offer order.
  const exclusions=[...offers.flatMap(o=>o.requires),...claims];
  const closesOn=ids=>settlement?sameJSON([...ids].sort(),[...exclusions].sort()):sameJSON(ids,exclusions);
  assert(offers.every(o=>sameJSON(o.excludes,claims))&&refusals.every(r=>r.target===subject&&r.at===at&&r.afterIdentity&&
    r.requiresOpened&&!r.requires.length&&closesOn(r.excludes)));
  if(disclosure) return createFieldRecords(world,{...context,accountability});

  const issuer=accountability?.issuer;
  assert(checks.size===(settlement?0:1)&&(issuer||offers.every(obligations.validOffer)));
  if(settlement) assert(new Set(offers.map(o=>o.obligationOutcome)).size===2);
  validateComparisonField(world,context,'obligation',[...obligations.results,...checks.keys(),...(issuer?[issuer.resultFact]:[])]);
  const current=issuer?issuer.current:obligations.consentBasis;
  return {
    initial:()=>({...obligations.initial(),...(issuer?{accountability:null}:{})}),
    originActions:accountability?.originActions??obligations.originActions,
    events:issuer?['issuer-held-accountable']:settlement?['obligation-settled']:
      rule.arrangement?['credential-issued']:[],
    choiceOrder:['move','focus','verify','return','compare','negotiate','offer','raise','read',
      'releaseObligation','issueCredential','holdIssuer','closeInquiry','settleObligation'],
    candidates(s,target,add) {
      obligations.candidates(s,target,add,issuer?.verified);
      issuer?.candidates(s,target,add);
    },
    // Only validated release/credential revisions can augment ordinary field readings.
    comparisonInputs:obligations.comparisonInputs,
    ready:issuer?issuer.canCompare:obligations.ready,
    confirm:issuer?undefined:obligations.confirm,
    apply:(s,next,event,learn,{verb})=>verb==='holdIssuer'?issuer.apply(s,next,event,learn):
      learn([obligations.apply(s,next,event,verb)]),
    current,
    consent(s,receipt,event) {
      const basis=current(s,byOffer.get(receipt.offerId));
      Object.assign(receipt,basis);
      Object.assign(event,basis);
    },
    authorized:issuer?issuer.authorized:(s,receipt,event)=>obligations.authorized(s,byOffer.get(receipt.offerId),receipt,event),
    view:()=>({}),
  };
}
