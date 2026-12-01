import test from 'node:test';
import assert from 'node:assert/strict';
import {offers, interactions, settlementPresentation} from '../dist/v04-desire-confrontation-case.mjs';
import saved from './fixtures/desire-confrontation-pre-report-fix.json' with {type:'json'};

const offer = offers['settle-two'];
const sale = interactions.find(a => a.id === 'settle-two');
const agreementPath = saved.pending.history.slice(0,-1);

function step(api,state,id) {
  const view = api.v04DesireView(state);
  const a = view.actions.find(action => action.id === id);
  assert.ok(a?.enabled,id);
  const result = api.v04DesireDispatch(state,{revision:view.revision,actionId:id,type:a.type,args:a.args});
  assert.ok(result.ok,id);
  return result;
}

function agree(api) {
  return agreementPath.reduce((state,id) => step(api,state,id).state,api.createV04DesireRun());
}

test('An isolated four-tael case reports the actual receipt and computes the known cash total', async t => {
  const originalOffer = {...offer};
  const originalSale = {...sale};
  t.after(() => {
    Object.assign(offer,originalOffer);
    Object.assign(sale,originalSale);
  });
  Object.assign(offer,{label:'四两现银赎契',amount:4});
  Object.assign(sale,{label:'当面交割 · 另付四两',amount:4});
  const api = await import('../dist/v04-desire.mjs?four-tael-report');
  const agreed = agree(api);
  assert.equal(api.v04DesireView(agreed).confrontation.offer.amount,4);
  assert.equal(agreed.silverReceived,0);
  assert.equal(agreed.confrontation.exchange,null);
  assert.equal(agreed.report,null);
  assert.equal(api.loadV04DesireSave(JSON.stringify(agreed)).report,null);

  const paid = step(api,agreed,'settle-two');
  assert.equal(paid.state.silverReceived,4);
  assert.equal(paid.view.report,null);
  const reloaded = api.loadV04DesireSave(JSON.stringify(paid.state));
  assert.deepEqual(reloaded,paid.state);
  assert.deepEqual([reloaded.confrontation.exchange.amount,reloaded.confrontation.exchange.unit],[4,'两']);

  // Once the exchange exists, the display quote no longer determines the actual payment.
  Object.assign(offer,{amount:9,unit:'钱'});
  const {state:done,view} = step(api,reloaded,'return-hero');
  Object.assign(offer,{amount:4,unit:'两'});
  assert.deepEqual([view.confrontation.exchange.amount,view.confrontation.exchange.unit],[4,'两']);
  const {report} = done;
  assert.equal(report.endingLabel,'四两赎契');
  assert.equal(report.witness.amount,4);
  assert.equal(report.witness.unit,'两');
  assert.equal(report.breakdown.solution,'当面交割 · 另付四两');
  assert.ok(report.handoverSteps.includes('现银四两上秤'));
  assert.match(report.outcome.result,/本次称付现银四两。.*原先实收一两，本次另收四两，合计现银五两。/);
  assert.match(report.outcome.result,/旧账短付二两。/);
  assert.doesNotMatch(JSON.stringify(report),/二两赎契|本次另收二两|合计现银三两/);
  assert.deepEqual(api.loadV04DesireSave(JSON.stringify(done)),done);
});

test('Alternate denomination and known account facts control which sums appear', async t => {
  const originalOffer = {...offer};
  const originalAccount = settlementPresentation.account;
  t.after(() => {
    Object.assign(offer,originalOffer);
    settlementPresentation.account = originalAccount;
  });
  Object.assign(offer,{label:'四枚现银赎契',amount:4,unit:'枚'});
  const api = await import('../dist/v04-desire.mjs?alternate-denomination-report');
  const agreed = agree(api);
  const paid = step(api,agreed,'settle-two').state;
  const mixed = step(api,paid,'return-hero').state.report;
  assert.equal(mixed.witness.unit,'枚');
  assert.match(mixed.outcome.result,/原先实收一两，本次另收四枚。/);
  assert.doesNotMatch(mixed.outcome.result,/合计现银/);
  assert.match(mixed.outcome.result,/旧账短付二两。/);

  settlementPresentation.account = {
    promised:{...originalAccount.promised,amount:6,unit:'枚'},
    received:{...originalAccount.received,amount:3,unit:'枚'},
    unredeemable:{...originalAccount.unredeemable,amount:3,unit:'枚'},
  };
  const alternate = step(api,paid,'return-hero').state.report;
  assert.match(alternate.outcome.result,/原先实收三枚，本次另收四枚，合计现银七枚。/);
  assert.match(alternate.outcome.result,/旧账短付三枚。/);
});
