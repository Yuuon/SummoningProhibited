import test from 'node:test';
import assert from 'node:assert/strict';
import {inventory} from '../dist/v04-desire-case.mjs';

// This isolated test file loads a one-sheet case definition before the engine captures its
// catalogue. The published case issues five sheets and has only two distinct photo subjects.
test('Last issued sheet files the held contract and leaves the original-ledger round trip open',async () => {
  const published = inventory.items;
  let api;
  try {
    inventory.items = published.map(item => ({...item,maxUses:1}));
    api = await import('../dist/v04-desire.mjs');
  } finally {
    inventory.items = published;
  }
  let state = api.createV04DesireRun();
  function act(id,ok = true) {
    const a = api.v04DesireView(state).actions.find(a => a.id === id);
    assert.ok(a);
    const result = api.v04DesireDispatch(state,{actionId:id,revision:state.revision,type:a.type,args:a.args});
    assert.equal(result.ok,ok);
    if (!ok) assert.strictEqual(result.state,state);
    state = result.state;
    return result;
  }
  for (const id of ['equip-camera','market-broker','read-ledger','check-seal','trace-ticket',
    'broker-market','show-contract','shoot-contract','compare-archive','read-wrist',
    'market-clinic','check-clinic','clinic-market','confirm-identity','invite-parties','hear-offer','market-broker']) act(id);
  assert.equal(act('shoot-ledger',false).reason.code,'noUsesLeft');
  assert.deepEqual(api.v04DesireView(state).box.items.map(i => [i.itemId,i.usesLeft]),[['I06',0]]);
  assert.ok(!state.evidence.includes('photo-ledger'));
  assert.deepEqual(api.loadV04DesireSave(JSON.stringify(state)),state);
  for (const id of ['verify-receipt','broker-market','invite-parties','agree-price','settle-two','return-hero']) act(id);
  assert.equal(state.report.endingId,'settle-two');
  assert.deepEqual(state.report.notes,['已留存契文影像，可供复查']);
});
