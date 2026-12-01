import test from 'node:test';
import assert from 'node:assert/strict';
import legacy from './fixtures/desire-s1-saves.json' with {type:'json'};
import {
  createV04DesireRun as start, v04DesireView as view, v04DesireDispatch as dispatch, loadV04DesireSave as load,
} from './v04-desire-investigation-v2.mjs';
import {adaptV04DesireView} from '../dist/v04-route.mjs';
import {replay, inspectHero, verifyIdentity, convene, optimal} from './v04-desire-routes.mjs';

const play = (ids,s) => replay(ids,s).state;
const bLead = ['market-witch','ask-witch','witch-broker','read-ledger','trace-ticket'];
function denied(s,id,args = {}) {
  const a = view(s).actions.find(a => a.id === id);
  const result = dispatch(s,{actionId:id, type:a?.type ?? 'interact', revision:s.revision, args});
  assert.equal(result.ok,false,id);
  assert.strictEqual(result.state,s);
}

test('Two separate street exits share cost, a neutral brief and a stable first-departure marker',() => {
  const fresh = start();
  const raw = view(fresh);
  assert.match(raw.description,/中介所柜员.*兑票.*魔女.*签名/);
  assert.doesNotMatch(JSON.stringify(raw),/伪造|假印|无法兑付|无相应|辛七|结清了/);
  const travel = raw.actions.filter(a => a.type === 'travel');
  assert.equal(travel.length,2);
  assert.equal(new Set(travel.map(a => raw.hotspots.find(p => p.actions.includes(a.id)).id)).size,2);
  for (const a of travel) {
    assert.equal(a.enabled,true);
    assert.equal(a.cost,1);
    assert.deepEqual(a.args,{edgeId:a.id});
    const edge = raw.region.edges.find(e => e.id === a.id);
    assert.equal(edge.from,'market');
    assert.equal(edge.cost,a.cost);
  }
  assert.equal(raw.firstEntrance,null);
  const prior = play(['ask-weigher']);
  assert.equal(prior.firstEntrance,null);
  for (const [entry,walk] of [['A',['market-broker','broker-witch','witch-market','market-witch']],
    ['B',['market-witch','witch-market','market-broker','broker-witch']]]) {
    const crossed = play(walk,prior);
    assert.equal(crossed.position,'witch');
    assert.equal(crossed.firstEntrance,entry);
    assert.deepEqual(load(JSON.stringify(crossed)),crossed);
    const resumed = play(bLead.slice(1),crossed);
    assert.equal(resumed.firstEntrance,entry);
    assert.ok(resumed.evidence.includes('clerk-lead'));
  }
});

test('D02 witch testimony points to one ledger; tracing its ticket and direct inquiry share one lead',() => {
  const atCounter = play(bLead.slice(0,3));
  const dossier = view(atCounter);
  assert.deepEqual(dossier.evidence.map(e => [e.id,e.kind,e.source,e.capabilities]),[['witch-claim','claim','witch',[]]]);
  assert.match(dossier.evidence[0].text,/账上三两都结清了.*中介所.*付款账页/);
  assert.deepEqual(dossier.identity.verifiedSources,[]);
  assert.ok(!dossier.region.nodes.some(n => n.id === 'lodging'));
  assert.doesNotMatch(JSON.stringify(dossier),/辛七|无对应行会|无法兑付|伪造/);
  denied(atCounter,'trace-ticket');
  denied(atCounter,'check-seal');
  const read = play(['read-ledger'],atCounter);
  const records = view(read).evidence;
  const page = records.find(e => e.id === 'ledger-read');
  assert.equal(page.kind,'fact');
  assert.deepEqual(page.sections.map(s => s.label),['总栏','现银栏','兑票栏']);
  assert.match(page.sections[0].text,/三两/);
  assert.match(page.sections[1].text,/一两.*手印/);
  assert.match(page.sections[2].text,/二两.*辛七/);
  assert.equal(records.filter(e => e.source === 'payment-ledger').length,1);
  assert.equal(adaptV04DesireView(view(read)).v03EvidenceSummary.uniqueSourceCount,2);
  assert.match(view(read).actions.find(a => a.id === 'trace-ticket').label,/辛七/);
  denied(read,'read-ledger');
  const traced = play(['trace-ticket'],read);
  denied(traced,'ask-clerk');
  denied(traced,'trace-ticket');
  assert.ok(view(traced).region.nodes.some(n => n.id === 'lodging'));
  assert.deepEqual(view(traced).identity.verifiedSources,[]);
  const direct = play(['ask-clerk'],read);
  denied(direct,'trace-ticket');
  assert.deepEqual(view(direct).evidence,view(traced).evidence);

  const reconciled = play(['broker-lodging','show-contract','lodging-broker','verify-receipt'],traced);
  const samePage = view(reconciled).evidence.filter(e => e.source === page.source);
  assert.deepEqual(samePage.map(e => e.id),['ledger-read','receipt-verified']);
  const ui = adaptV04DesireView(view(reconciled));
  assert.equal(ui.evidence.find(e => e.id === page.id).sameSourceCount,2);
  assert.equal(ui.v03EvidenceSummary.uniqueSourceCount,4); // Witch, ledger, clerk, contract.
  assert.deepEqual(ui.v03Identity.verifiedSources,[]);
});

test('B can settle early or return to investigate, and retains the one-tael offer after convergence',() => {
  const hero = play([...bLead,'broker-lodging',...inspectHero,...verifyIdentity]);
  const early = play(convene,hero);
  denied(early,'settle-two');
  const earlyReport = play(['settle-one'],early).report;
  assert.doesNotMatch(earlyReport.outcome.result,/原先实收|合计现银|旧账短付/);
  const ready = play(['market-broker','check-seal','broker-lodging','lodging-broker','verify-receipt',
    'broker-lodging','agree-price',...convene],early);
  assert.equal(ready.contractHolder,'hero');
  assert.equal(ready.firstEntrance,'B');
  const known = view(ready);
  assert.match(known.actions.find(a => a.id === 'settle-one').detail,/少拿一两/);
  assert.deepEqual(known.identity.verifiedSources,['missing-archive','clinic-rescue']);
  const late = play(['settle-one'],ready);
  assert.match(late.report.outcome.result,/原先实收一两.*合计现银二两.*旧账短付二两/);
  const full = play(['settle-two'],ready);
  const aReport = play(optimal).report;
  assert.deepEqual(full.report.outcome,aReport.outcome);
  assert.deepEqual(full.report.witness,aReport.witness);
  assert.deepEqual(full.report.handoverSteps,aReport.handoverSteps);
  assert.match(full.report.outcome.result,/仍拒认召唤责任/);
});

test('e97d344 active, completed and exhausted saves retain their historical actions and outcomes',() => {
  for (const saved of [legacy.fresh,legacy.active]) {
    const migrated = load(JSON.stringify(saved));
    assert.deepEqual(migrated,{...saved,version:'v04-desire-s3',configId:'desire-s2',
      inventoryVersion:1,items:[],taken:[],investigationDataVersion:2});
    assert.deepEqual(load(migrated),migrated);
  }
  const fromMarket = play(bLead,load(legacy.fresh));
  assert.equal(fromMarket.firstEntrance,'B');
  const fromHero = play(['compare-archive','read-wrist',...verifyIdentity,...convene,'settle-one'],load(legacy.active));
  assert.equal(fromHero.returned,true);
  assert.equal(fromHero.firstEntrance,'A');
  assert.deepEqual(load(fromHero),fromHero);
  for (const saved of [legacy.one,legacy.two,legacy.expired]) {
    assert.deepEqual(load(JSON.stringify(saved)),saved);
    assert.deepEqual(view(load(saved)).report,saved.report);
    assert.deepEqual(view(load(saved)).actions,[]);
  }
  for (const fake of [{...legacy.active,elapsed:0},{...legacy.two,report:legacy.one.report},
    {...fromMarket,version:legacy.fresh.version,configId:legacy.fresh.configId},
    {...fromMarket,configId:legacy.fresh.configId}]) assert.equal(load(fake),null);
});
