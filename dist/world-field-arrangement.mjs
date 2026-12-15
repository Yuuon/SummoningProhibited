import {sameJSON} from './v03-engine.mjs';
import {createWorldObligations} from './world-obligations.mjs';
import {createAccountability} from './world-accountability.mjs';
import {createFieldRecords} from './world-field-records.mjs';
import {validateComparisonField} from './world-witnessed-check.mjs';

export function createFieldArrangement(world,context) {
  const {assert,subject,at,origins,checks,comparisonRecords,index}=context;
  const {negotiation,refusals,publicDisclosure:disclosure}=world;
  const {offers,materialChecks}=negotiation;
  const comparisonRevision=(s,id)=>comparisonRecords(s).revisions.get(id)??0;
  const obligations=disclosure?null:createWorldObligations(world.obligations,{...context,fieldOrigins:origins,
    materialChecks,comparisonRevision,refusals});
  const accountability=createAccountability(world.accountability,{...context,offers:index(offers),disclosure,
    obligations,materialChecks:checks,comparisonRevision});
  const [offer]=offers,claims=refusals.map(r=>r.claim);
  assert(sameJSON(offer.excludes,claims)&&refusals.every(r=>r.target===subject&&r.at===at&&r.afterIdentity&&
    r.requiresOpened&&!r.requires.length&&sameJSON(r.excludes,[...offer.requires,...claims])));
  if(disclosure) return createFieldRecords(world,{...context,accountability});

  const issuer=accountability?.issuer;
  assert(checks.size===1&&(issuer||obligations.validOffer(offer)));
  validateComparisonField(world,context,'obligation',[...obligations.results,...checks.keys(),...(issuer?[issuer.resultFact]:[])]);
  const current=issuer?issuer.current:s=>obligations.consentBasis(s,offer);
  return {
    initial:()=>({...obligations.initial(),...(issuer?{accountability:null}:{})}),
    originActions:accountability?.originActions??obligations.originActions,
    events:issuer?['issuer-held-accountable']:['credential-issued'],
    choiceOrder:['move','focus','verify','return','compare','negotiate','offer','raise','read',
      'releaseObligation','issueCredential','holdIssuer','closeInquiry'],
    candidates(s,target,add) {
      obligations.candidates(s,target,add,issuer?.verified);
      issuer?.candidates(s,target,add);
    },
    // Only validated release/credential revisions can augment ordinary field readings.
    arrangementBasis:issuer?undefined:obligations.arrangementBasis,
    ready:issuer?issuer.canCompare:obligations.arrangementBasis,
    confirm:issuer?undefined:obligations.confirm,
    apply:(s,next,event,learn,{verb})=>verb==='holdIssuer'?issuer.apply(s,next,event,learn):
      learn([obligations.apply(s,next,event,verb)]),
    current,
    consent(s,receipt,event) {
      const basis=current(s);
      Object.assign(receipt,basis);
      Object.assign(event,basis);
    },
    authorized:issuer?issuer.authorized:(s,receipt,event)=>obligations.authorized(s,offer,receipt,event),
    view:()=>({}),
  };
}
