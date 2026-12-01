import test from 'node:test';
import assert from 'node:assert/strict';
import s2 from './fixtures/desire-s2-saves.json' with {type:'json'};
import {createV04DesireRun as start, v04DesireView as view, v04DesireDispatch as dispatch,
  loadV04DesireSave as load} from './v04-desire-investigation-v2.mjs';
import {replay,routeRecord,convene,verifyIdentity} from './v04-desire-routes.mjs';

const play = (ids,state) => replay(ids,state).state;
const b = ['market-witch','ask-witch','witch-broker'];
const hero = ['trace-ticket','check-seal','broker-lodging','show-contract'];
const noted = ['已留存契文影像，可供复查'];
const identify = ['compare-archive','read-wrist',...verifyIdentity];
function command(s,id,type = 'interact') {
  const a = view(s).actions.find(a => a.id === id);
  return {actionId:id,type:a?.type ?? type,args:a?.args ?? {},revision:s.revision};
}
function denied(s,cmd,code) {
  const before = structuredClone(s);
  const r = dispatch(s,cmd);
  assert.equal(r.ok,false,cmd.actionId);
  assert.equal(r.reason.code,code);
  assert.strictEqual(r.state,s);
  assert.deepEqual(s,before);
}

test('Official departure offers one bureau I06 in the finite box, or leaves both unarmed exits open',() => {
  const fresh = start(39);
  const cmd = command(fresh,'equip-camera');
  const preview = view(fresh).actions.find(a => a.id === cmd.actionId);
  assert.equal(cmd.type,'pickup');
  assert.deepEqual(view(fresh).box,{width:3,height:3,items:[]});
  assert.equal(preview.pickupPreview.fits,true);
  const at = (x,y,rotation) => ({instanceId:'camera-1',x,y,rotation});
  for (const placements of [[],[at(3,0,0)],[at(0,0,90)],[at(0,0,0),at(0,0,0)]]) {
    denied(fresh,{...cmd,args:{...cmd.args,placements}},'invalidArgs');
  }
  const r = dispatch(fresh,{...cmd,args:{...cmd.args,placements:[at(2,1,0)]}});
  assert.ok(r.ok);
  assert.deepEqual(r.view.box.items,[{...at(2,1,0),itemId:'I06',width:1,height:1,label:'即时相机',
    origin:'bureau',rotatable:false,maxUses:5,usesLeft:5}]);
  assert.equal(r.state.elapsed,0);
  assert.equal(r.state.firstEntrance,null);
  assert.deepEqual(load(JSON.stringify(r.state)),r.state);
  denied(r.state,cmd,'staleRevision');
  denied(r.state,command(r.state,'equip-camera','pickup'),'unavailable');
  for (const initial of [fresh,r.state]) {
    const home = play(['market-witch','witch-market'],initial);
    denied(home,command(home,'equip-camera','pickup'),'unavailable');
    assert.deepEqual(view(home).box,view(initial).box);
  }
});

test('Only a read local original can be photographed; possession and identity stay with their own rules',() => {
  const naked = play([...b,'read-ledger']);
  denied(naked,command(naked,'shoot-ledger','use'),'unavailable');
  const counter = play(b,play(['equip-camera']));
  const bareShot = command(counter,'shoot-ledger');
  assert.deepEqual(view(counter).hotspots.find(p => p.id === 'ledger').actions,['shoot-ledger','read-ledger']);
  denied(counter,bareShot,'evidenceRequired');
  denied(counter,command(counter,'shoot-contract','use'),'unavailable');
  const read = play(['read-ledger'],counter);
  const shot = command(read,'shoot-ledger');
  assert.deepEqual(shot.args,{instanceId:'camera-1',targetId:'ledger-page'});
  for (const targetId of ['witch','ledger-read','photo-ledger','held-contract']) {
    denied(read,{...shot,args:{...shot.args,targetId}},'invalidArgs');
  }
  denied(read,{...shot,args:{...shot.args,instanceId:'other-camera'}},'invalidArgs');
  const filed = play(['shoot-ledger'],read);
  denied(filed,shot,'staleRevision');
  denied(filed,command(filed,'shoot-ledger'),'alreadyDone');
  const atHero = play(hero.slice(0,-1),filed);
  denied(atHero,command(atHero,'shoot-ledger','use'),'unavailable');
  denied(atHero,command(atHero,'shoot-contract'),'evidenceRequired');
  denied(atHero,command(atHero,'show-ledger-photo'),'evidenceRequired');
  const seen = play(['show-contract'],atHero);
  const heldShot = command(seen,'shoot-contract');
  assert.deepEqual(heldShot.args,{instanceId:'camera-1',targetId:'held-contract'});
  denied(seen,{...heldShot,type:'pickup'},'unavailable');
  denied(seen,{...heldShot,args:{...heldShot.args,targetId:'photo-ledger'}},'invalidArgs');
  const both = play(['shoot-contract'],seen);
  denied(both,command(both,'pickup-contract','pickup'),'unavailable');
  denied(both,command(both,'settle-one'),'unavailable');
  denied(both,heldShot,'staleRevision');
  denied(both,command(both,'shoot-contract'),'alreadyDone');
  const checked = play(['show-ledger-photo'],both);
  denied(checked,command(checked,'show-ledger-photo'),'alreadyDone');
  assert.equal(checked.contractHolder,'hero');
  assert.equal(checked.silverReceived,0);
  const v = view(checked);
  assert.deepEqual(v.box.items.map(i => [i.itemId,i.usesLeft]),[['I06',3]]);
  assert.deepEqual(v.identity,{confirmed:false,suspectId:null,verifiedSources:[]});
  assert.deepEqual(v.evidence.filter(e => e.role === 'photo').map(e => [e.id,e.source,e.derivedFrom,e.capabilities]),[
    ['photo-ledger','payment-ledger','ledger-read',['paper.signature','paper.number']],
    ['photo-contract','original-contract','contract-terms',['paper.wording','paper.signature']],
  ]);
  const receipt = v.evidence.find(e => e.id === 'receipt-verified');
  assert.equal(receipt.source,'payment-ledger');
  assert.match(receipt.text,/影像/);
  assert.doesNotMatch(receipt.text,/柜前/);
  assert.ok(v.evidence.filter(e => e.role === 'photo').every(e =>
    e.source === v.evidence.find(p => p.id === e.derivedFrom).source));
  assert.deepEqual(load(JSON.stringify(checked)),checked);
  denied(checked,command(checked,'confirm-identity'),'identityProofRequired');
  const scale = play(['lodging-broker','broker-market'],checked);
  denied(scale,command(scale,'invite-parties'),'identityRequired');
  assert.equal(scale.returned,false);
  assert.equal(scale.report,null);
});

test('For both offers, only a successful pre-sale held-contract exposure files a note',() => {
  const read = play(['equip-camera',...b,'read-ledger']);
  for (const ledger of [false,true]) {
    const seen = play([...(ledger ? ['shoot-ledger'] : []),...hero],read);
    const preview = command(seen,'shoot-contract');
    // Opening and closing a confirmation sends no command. A fabricated cancel is also inert.
    denied(seen,{...preview,type:'cancel'},'unavailable');
    assert.equal(seen.evidence.includes('photo-contract'),false);
    for (const contract of [false,true]) {
      const captured = play(contract ? ['shoot-contract'] : [],seen);
      if (!ledger) denied(captured,command(captured,'show-ledger-photo'),'unavailable');
      const check = ledger ? ['show-ledger-photo'] : ['lodging-broker','verify-receipt','broker-lodging'];
      const ready = play([...identify,...check,'agree-price',...convene],captured);
      for (const id of ['settle-one','settle-two']) {
        const sale = command(ready,id);
        denied(ready,{...sale,args:{targetId:'photo-contract'}},'invalidArgs');
        const done = play([id],ready);
        assert.deepEqual(done.report.notes,contract ? noted : undefined);
        assert.equal(Object.hasOwn(done.report,'notes'),contract);
        assert.deepEqual(done.report.handoverSteps.slice(0,2),['勇者展开原契','公秤员读约款']);
        assert.equal(done.contractHolder,'witch');
        assert.equal(done.silverReceived,id === 'settle-one' ? 1 : 2);
        assert.equal(done.returned,true);
        assert.deepEqual(done.report.breakdown.total,done.report.breakdown.baseScore+2*(15-done.elapsed));
        assert.deepEqual(load(done),done);
        denied(done,command(done,'shoot-contract','use'),'unavailable');
        denied(done,sale,'staleRevision');
      }
    }
  }
});

test('Clock exhaustion and forged saves cannot create photos, paper, custody or notes',() => {
  const seen = play(['equip-camera',...b,'read-ledger','shoot-ledger',...hero]);
  const late = play(Array(39-seen.elapsed).fill('show-contract'),seen);
  denied(late,command(late,'shoot-contract'),'insufficientTime');
  const failed = play(['show-contract'],late);
  assert.equal(failed.phase,'failed');
  assert.deepEqual(failed.items,seen.items);
  assert.equal(failed.report,null);
  assert.ok(!failed.evidence.includes('photo-contract'));
  assert.deepEqual(load(failed),failed);
  const longTrip = play(['equip-camera',...Array.from({length:40},(_,i) => i%2 ? 'witch-market' : 'market-witch')]);
  assert.equal(longTrip.phase,'failed');
  assert.equal(longTrip.revision,41);
  assert.deepEqual(load(longTrip),longTrip);
  const both = play(['shoot-contract'],seen);
  const done = play([...identify,...convene,'settle-one'],both);
  assert.doesNotMatch(done.report.outcome.result,/原先实收|合计现银|短付/);
  for (const saved of [
    {...seen,evidence:[...seen.evidence,'photo-contract']},
    {...both,history:both.history.map(id => id === 'show-contract' ? 'read-wrist' : id)},
    {...both,history:both.history.map(id => id === 'shoot-contract' ? 'shoot-ledger' : id)},
    {...both,history:both.history.slice(1),revision:both.revision-1},
    {...both,items:both.items.map(i => ({...i,usesLeft:5}))},
    {...both,items:both.items.map(i => ({...i,width:2}))},
    {...both,contractHolder:'investigator'}, {...done,report:{...done.report,notes:[]}},
    {...both,version:s2.active.version}, {...s2.active,report:done.report},
  ]) assert.equal(load(saved),null);
});

test('S2 baseline saves replay before upgrading and both filed reports and failure survive verbatim',() => {
  const active = load(s2.active);
  assert.deepEqual(active,{...s2.active,version:start().version,items:[],taken:[],inventoryVersion:1,investigationDataVersion:2});
  const done = play(['lodging-broker','verify-receipt','broker-lodging','agree-price',...convene,'settle-two'],active);
  assert.deepEqual(done.report,s2.two.report);
  for (const saved of [s2.one,s2.two,s2.expired]) {
    assert.deepEqual(load(JSON.stringify(saved)),saved);
    assert.deepEqual(view(load(saved)).actions,[]);
  }
  const history = ['equip-camera',...s2.active.history];
  assert.equal(load({...s2.active,history,revision:history.length}),null);
});

test('D03 matched B search replays the same two-tael investigation and fixed scoring policy',() => {
  const {cameraComparison:trips,parTime} = routeRecord();
  assert.deepEqual(trips.map(t => [t.elapsed,t.report.breakdown.total]),[[25,70],[22,76],[23,74]]);
  const detour = ['lodging-broker','verify-receipt','broker-lodging'];
  const ids = trips[0].steps.map(s => s.command.actionId);
  const index = ids.indexOf('verify-receipt')-1;
  assert.deepEqual(ids.splice(index,3),detour);
  for (const [i,r] of trips.entries()) {
    assert.equal(r.firstEntrance,'B');
    assert.equal(r.endingId,'settle-two');
    assert.equal(r.report.breakdown.parTime,parTime);
    assert.equal(parTime,15);
    if (i) {
      const common = r.steps.map(s => s.command.actionId).filter(id =>
        !['equip-camera','shoot-ledger','shoot-contract','show-ledger-photo'].includes(id));
      assert.deepEqual(common,ids);
    }
    let s = start();
    for (const {command:cmd,elapsed} of r.steps) {
      const res = dispatch(s,cmd);
      assert.ok(res.ok);
      assert.equal(res.state.elapsed,elapsed);
      s = load(JSON.stringify(res.state));
      assert.deepEqual(s,res.state);
    }
    assert.deepEqual(s.report,r.report);
  }
});
