import assert from 'node:assert/strict';
import test from 'node:test';
import {createV03Engine} from '../dist/v03-engine.mjs';
import {buildV03Command} from '../dist/v03-adapter.mjs';
import {createWorldTransfer} from '../dist/world-transfer.mjs';
import {desireTransfer,loadDesireSource} from '../tools/story-migration/desire-transfer-source.mjs';

test('fixed desire transaction segment distinguishes quote, repricing, receipt and reverse transfer',async()=>{
  const pack=await loadDesireSource(), rule=desireTransfer(pack);
  const engine=createV03Engine(pack);
  const facts=new Map([...pack.evidence, {...pack.fieldOffers.witnessedExchange.evidence,kind:'fact'}].map(f=>[f.id,f]));
  const entities=new Map([...pack.actors.map(actor=>({...actor,kind:'person'})),{id:rule.target,at:rule.at,kind:'object'}]
    .map(entity=>[entity.id,entity]));
  const only=(object,fields)=>object&&Object.keys(object).every(field=>fields.includes(field));
  const transfer=createWorldTransfer(rule,{assert:assert.ok,only,key:value=>/^[a-z][a-z0-9_-]*$/.test(value),text:Boolean,
    positive:value=>Number.isSafeInteger(value)&&value>0,index:rows=>new Map(rows.map(row=>[row.id,row])),
    records:ids=>Array.isArray(ids)&&ids.every(id=>facts.has(id)),places:new Map(pack.nodes.map(n=>[n.id,n])),
    entities,facts,subject:rule.recipient,atPlace:(s,id)=>s.actorPositions[id]===s.position});
  const small=s=>({position:s.position,verified:s.confirmed?rule.recipient:null,evidence:s.evidence,
    actorPositions:s.actorPositions,objectHolders:s.objectHolders,transaction:null,currentQuote:s.confrontation.offerId,
    gathered:s.confrontation.convened});
  const picks=s=>{
    const choices=[];
    transfer.candidates(s,rule.target,(verb,target,choice)=>choices.push({verb,target,...choice}));
    return choices;
  };
  let old=engine.createV03Run(7);
  function step(id) {
    const view=engine.v03View(old), action=view.actions.find(action=>action.id===id);
    assert(action?.enabled,id);
    const advanced=engine.v03Dispatch(old,buildV03Command(view,action));
    assert(advanced.ok,id);
    old=advanced.state;
    if(advanced.scene) assert.deepEqual(engine.review(old,old.revision),advanced.scene);
  }
  for(const id of ['market-witch','ask-witch','witch-broker','read-ledger','trace-ticket','broker-market','show-contract',
    'compare-archive','read-wrist','market-clinic','check-clinic','clinic-market','confirm-identity','invite-parties']) step(id);
  assert.deepEqual(picks(small(old)).filter(a=>!a.blocked).map(a=>[a.verb,a.variant]),[['quote','settle-one']]);
  step('hear-offer');
  const offered=small(old);
  assert.equal(offered.objectHolders[rule.reverse.object],rule.reverse.from);
  assert.deepEqual(picks(offered).filter(a=>a.verb==='transfer').map(a=>a.variant),['settle-one']);
  for(const id of ['market-broker','verify-receipt','check-seal','broker-market','invite-parties','agree-price']) step(id);
  const agreed=small(old);
  const [payment]=picks(agreed).filter(a=>a.verb==='transfer');
  assert.deepEqual(payment.parameters,{transferId:rule.id,recipientId:rule.recipient,quoteId:'settle-two',amount:2,unit:'两'});
  assert.equal(picks({...agreed,gathered:false}).some(a=>a.verb==='transfer'),false);
  assert(picks({...agreed,objectHolders:{[rule.reverse.object]:rule.reverse.to}}).find(a=>a.verb==='transfer').blocked);
  const event={target:rule.target}, next={...agreed,revision:old.revision+1};
  const actual=transfer.apply(agreed,next,payment,event,ids=>{
    event.facts=ids;
    next.evidence=[...agreed.evidence,...ids];
  });
  step('settle-two');
  assert.equal(actual.consent,true);
  assert.equal(next.transaction.payment.amount,old.confrontation.exchange.amount);
  assert.deepEqual(next.objectHolders,old.objectHolders);
  assert.equal(old.report,null);
  assert.equal(picks(next).length,0);
});
