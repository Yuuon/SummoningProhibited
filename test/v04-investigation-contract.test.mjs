import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createV04DesireRun, loadV04DesireSave, v04DesireDispatch, v04DesireReview, v04DesireView} from './v04-desire-investigation-v2.mjs';
import {evidence, interactions, edges} from '../dist/v04-desire-case.mjs';
import {replay, findHero, regular, optimal} from './v04-desire-routes.mjs';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const contract = read('../docs/v04-investigation-contract.md');
const nodes = read('../docs/v04-desire-investigation-nodes.md');
const fixture = JSON.parse(read('./fixtures/v04-investigation.json'));

// Read the authored tables themselves, so a change of speaker, gate, priority or copy
// must agree with the wire examples. This reference projection lives only in tests.
function rows(doc, header) {
  const lines = doc.split('\n');
  const start = lines.findIndex(line => line.startsWith('| ' + header + ' |'));
  assert.ok(start >= 0, header);
  const result = [];
  for (let i = start + 2; lines[i]?.startsWith('|'); i++) {
    result.push(lines[i].slice(1, -1).split('|').map(field => field.trim()));
  }
  assert.ok(result.length, header);
  return result;
}

const actions = rows(nodes, 'D | 公开动作 ID');
const cardRules = rows(contract, '卡 ID');
const linkRules = rows(contract, '关系 ID');
const leadRules = rows(contract, '提示 ID');
const examples = rows(contract, '样例 ID');
const lanes = [{id:'identity', label:'身份核实'}, {id:'account', label:'旧账与交割'}];
const speakers = {我:'investigator', 魔女:'witch', 柜员:'clerk', 外来者:'hero', 值班人:'medic', 公秤员:'weigher'};
const words = cell => cell === '—' ? [] : cell.split(' ');

function endpoint(cell) {
  const [cardId, keyword] = cell.split('/');
  return {cardId, keyword};
}

function boardFor(state) {
  const raw = v04DesireView(state);
  const history = raw.phase === 'failed' ? state.history.slice(0, -1) : state.history;
  const board = projectBoard(raw, history);
  assert.deepEqual(raw.investigation, {version:1, board});
  return raw.investigation.board;
}

function projectBoard(raw, history) {
  const cards = raw.evidence.map(entry => {
    const rule = cardRules.find(([id]) => id === entry.id);
    assert.ok(rule, entry.id);
    const [id, lane, source, kind, title, summary, keys] = rule;
    assert.deepEqual([source, kind], [entry.source, entry.kind]);
    return {id, lane, kind, title, summary, source, sourceLabel:entry.sourceLabel,
      keywords:keys.split('、'), stackId:source, derivedFrom:entry.derivedFrom ?? null, sections:entry.sections ?? []};
  });
  const known = new Set(cards.map(c => c.id));
  for (const step of history) known.add('@' + (step.id ?? step));
  if (raw.identity.confirmed) known.add('#confirmed');
  const exists = ({cardId, keyword}) => cards.some(c => c.id === cardId && c.keywords.includes(keyword));
  const links = [];
  for (const [id, a, b, requires, label] of linkRules) {
    const from = endpoint(a), to = endpoint(b);
    if (exists(from) && exists(to) && words(requires).every(term => known.has(term))) {
      links.push({id, from, to, label});
    }
  }
  const leads = [];
  for (const {id:lane} of lanes) {
    if (raw.phase !== 'explore') break;
    const candidates = leadRules.filter(([, target, anchor,, show, hide]) => target === lane &&
      exists(endpoint(anchor)) && words(show).every(term => known.has(term)) && !words(hide).some(term => known.has(term)));
    candidates.sort((a, b) => Number(b[3]) - Number(a[3]));
    if (candidates.length) {
      const [id,, anchor,,,, text] = candidates[0];
      leads.push({id, lane, anchor:endpoint(anchor), text});
    }
  }
  return {lanes, cards, links, leads};
}

function beatsFor(script) {
  return script.split('<br>').map(line => {
    const parts = line.match(/^([^：]+)：(.+)$/u);
    assert.ok(parts, line);
    const [, actor, text] = parts;
    assert.ok(Object.hasOwn(speakers, actor), actor);
    return {mode:actor === '我' ? 'thought' : 'speech', speakerId:speakers[actor],
      speakerLabel:actor === '我' ? '调查员' : actor, text};
  });
}

function sampleFor([id, path]) {
  const {state, steps} = replay(words(path));
  const {caseId, revision, elapsed, position} = v04DesireView(state);
  const actionId = steps.at(-1).command.actionId;
  const rule = actions.find(row => row[1] === actionId);
  const scene = v04DesireReview(state, revision);
  assert.deepEqual(scene, {version:1, revision, actionId, beats:beatsFor(rule[4]), feedback:[]});
  return {id, view:{caseId, revision, elapsed, position, investigation:{version:1, board:boardFor(state)}}, scene};
}

test('D 稿覆盖所有现行公开调查动作、双向道路、已发事实与时间', () => {
  assert.deepEqual(actions.map(row => row[1]).sort(), interactions.map(a => a.id).sort());
  for (const [, id,, cost, script, output] of actions) {
    const action = interactions.find(a => a.id === id);
    assert.equal(Number(cost), action.cost ?? 1, id);
    if (id === 'equip-camera') assert.equal(script, '—');
    else assert.ok(beatsFor(script).length > 0, id);
    const grants = action.grant ? [[action.grant, evidence[action.grant].source]] : [];
    if (id === 'read-wrist') grants.push(['clinic-match', 'clinic-rescue']); // Already saw the register.
    if (action.tier) grants.push(['scale-exchange', 'public-scale']); // Report projected into the view.
    const declared = [...output.matchAll(/([a-z-]+)／([a-z-]+)/g)].map(([,fact,source]) => [fact,source]);
    assert.deepEqual(declared, grants, id);
    assert.doesNotMatch(script, /扣时|余纸|写档|已解锁/);
  }
  const routes = rows(nodes, 'D | 边 ID');
  assert.deepEqual(routes.map(row => row[1]).sort(), edges.map(e => e.id).sort());
  for (const [, id,, cost] of routes) assert.equal(Number(cost), edges.find(e => e.id === id).cost);
  assert.deepEqual(cardRules.map(([id]) => id).sort(), [...Object.keys(evidence), 'scale-exchange'].sort());
  const ends = cardRules.flatMap(([id,,,,,, keys]) => keys.split('、').map(key => id + '/' + key));
  const tokens = new Set([...cardRules.map(([id]) => id), '#confirmed', ...interactions.map(a => '@' + a.id)]);
  for (const [, a, b, gate] of linkRules) {
    assert.ok(ends.includes(a) && ends.includes(b), a + ' → ' + b);
    for (const token of words(gate)) assert.ok(tokens.has(token), token);
  }
  for (const [, lane, anchor, priority, show, hide] of leadRules) {
    assert.ok(ends.includes(anchor), anchor);
    assert.equal(cardRules.find(([id]) => id === endpoint(anchor).cardId)[1], lane);
    assert.ok(Number.isInteger(Number(priority)));
    for (const token of [...words(show), ...words(hide)]) assert.ok(tokens.has(token), token);
  }
});

test('三个截面逐字段联合验证，含短拍、同页分栏、两端关键词和两道获选提示', () => {
  assert.deepEqual(fixture, {version:1, samples:examples.map(sampleFor)});
  const expected = [
    ['claim-only', ['witch-claim'], [], ['visit-counter']],
    ['ledger-open', ['witch-claim','ledger-read'], ['claim-page'], ['ask-number']],
    ['seal-and-contract', ['witch-claim','ledger-read','clerk-lead','seal-checked','contract-terms'],
      ['claim-page','inquiry','redemption','terms-page'], ['meet-holder','check-payment']],
  ];
  const ids = xs => xs.map(x => x.id);
  for (const [i, {id, view, scene}] of fixture.samples.entries()) {
    const {cards, links, leads} = view.investigation.board;
    assert.deepEqual([id, ids(cards), ids(links), ids(leads)], expected[i]);
    const visible = JSON.stringify({view, scene});
    assert.doesNotMatch(visible, /receipt-verified|短付|还差二两|欠二两|实收一两|进袋|合计现银|price-agreed|settle-two/);
    if (i < 2) assert.doesNotMatch(visible, /seal-checked|兑不到|无法兑付|不能兑现|没有对应印鉴/);
    if (i === 0) assert.doesNotMatch(visible, /辛七|手印|现银栏|后巷/);
  }
});

const play = (ids, initial) => replay(ids, initial).state;
const hasLink = (board, id) => board.links.some(link => link.id === id);
const leadIds = state => boardFor(state).leads.map(l => l.id);

test('A 无魔女陈述；同源照片只载纸面，按实际核账和询问路径连线', () => {
  const photo = play(['equip-camera','market-broker','ask-clerk','read-ledger','shoot-ledger',
    'broker-lodging','show-contract','shoot-contract']);
  const {cards} = boardFor(photo);
  for (const copy of cards.filter(c => c.derivedFrom)) {
    const original = cards.find(c => c.id === copy.derivedFrom);
    assert.equal(copy.stackId, original.source);
  }
  assert.equal(cards.filter(c => c.derivedFrom).length, 2);
  assert.ok(leadIds(photo).includes('show-copy'));
  assert.deepEqual(v04DesireView(photo).identity.verifiedSources, []);
  const verified = play(['show-ledger-photo'], photo);
  for (const id of ['shoot-ledger','shoot-contract','show-ledger-photo']) {
    const scene = v04DesireReview(verified, verified.history.indexOf(id) + 1);
    assert.deepEqual(scene.beats, beatsFor(actions.find(row => row[1] === id)[4]));
  }
  assert.equal(hasLink(boardFor(verified), 'balance'), false);
  assert.ok(leadIds(verified).includes('inspect-seal'));
  const checked = play(['lodging-broker','check-seal'], verified);
  assert.ok(hasLink(boardFor(checked), 'balance'));
  assert.ok(!hasLink(boardFor(checked), 'inquiry'));
  assert.ok(!hasLink(boardFor(checked), 'disputed'));
  assert.equal(checked.contractHolder, 'hero');
  const heard = play(['broker-witch','ask-witch'], checked);
  assert.equal(heard.firstEntrance, 'A');
  assert.ok(hasLink(boardFor(heard), 'disputed'));
});

test('无调查数据版本的原档须腕签开路，正序重放逐字段还原原结案档', () => {
  const {active, complete} = JSON.parse(read('./fixtures/desire-investigation-legacy-s3.json'));
  assert.equal(active.position, 'lodging');
  assert.equal(Object.hasOwn(active, 'investigationDataVersion'), false);
  const legacyView = v04DesireView(active);
  assert.ok(!legacyView.region.nodes.some(n => n.id === 'clinic'));
  assert.ok(!legacyView.actions.some(a => a.id === 'lodging-clinic'));
  const resumed = loadV04DesireSave(active);
  assert.deepEqual(resumed, {...active, investigationDataVersion:2});
  // Same real history and snapshot. This single trip is legal only after migration.
  const entered = play(['lodging-clinic'], resumed);
  const {investigationDataVersion, ...unversioned} = entered;
  assert.equal(investigationDataVersion, 2);
  assert.equal(loadV04DesireSave(unversioned), null);

  assert.deepEqual(complete.history.slice(0, active.revision), active.history);
  const wrist = play(['show-contract','shoot-contract','show-ledger-photo','compare-archive','read-wrist'], active);
  assert.ok(leadIds(wrist).includes('find-register'));
  assert.deepEqual(v04DesireView(wrist).identity.verifiedSources, ['missing-archive']);
  const clinic = play(['lodging-clinic'], wrist);
  assert.deepEqual(v04DesireView(clinic).actions.filter(a => a.target === 'medic').map(a => a.id), ['check-clinic']);
  const joined = play(['check-clinic'], clinic);
  assert.deepEqual(joined.evidence, [...wrist.evidence, 'clinic-match']);
  assert.deepEqual(v04DesireView(joined).identity.verifiedSources, ['missing-archive','clinic-rescue']);
  assert.ok(hasLink(boardFor(joined), 'wrist-match'));
  assert.ok(!hasLink(boardFor(joined), 'clinic-first'));
  assert.deepEqual(play(complete.history.slice(joined.revision), joined), complete);
  assert.deepEqual(loadV04DesireSave(complete), complete);
});

test('数据版本 2 实走簿先，从医棚动作、反序两联合核到板内回落脚处提交', () => {
  const located = play(findHero.slice(0, -1));
  assert.ok(!v04DesireView(located).region.nodes.some(n => n.id === 'clinic'));
  const hero = play(['broker-lodging'], located);
  assert.equal(hero.investigationDataVersion, 2);
  const clinic = play(['lodging-clinic'], hero);
  assert.deepEqual(clinic.evidence, hero.evidence);
  const medic = v04DesireView(clinic).hotspots.find(p => p.id === 'medic');
  assert.deepEqual(medic.actions, ['inspect-clinic-record']);
  const variants = rows(nodes, 'D | 动作');
  assert.deepEqual(variants.map(row => row[1]), ['inspect-clinic-record（新增）','read-wrist（上述记录已取得时的替换拍）']);
  const inspect = actions.find(row => row[1] === 'inspect-clinic-record');
  assert.equal(variants[0][4], inspect[4]);
  assert.match(variants[0][5], /clinic-record／clinic-rescue/);
  assert.match(variants[1][5], /wrist-tag 和 clinic-match/);
  const record = play(['inspect-clinic-record'], clinic);
  assert.equal(record.elapsed, clinic.elapsed + 1);
  assert.deepEqual(v04DesireReview(record, record.revision).beats, beatsFor(inspect[4]));
  assert.deepEqual(record.evidence, [...hero.evidence, 'clinic-record']);
  assert.deepEqual(v04DesireView(record).identity.verifiedSources, []);
  assert.deepEqual(boardFor(record).links, []);
  assert.deepEqual(leadIds(record), ['find-wrist']);
  assert.deepEqual(leadRules.find(row => row[0] === 'find-wrist').slice(2, 6),
    ['clinic-record/乙九','40','clinic-record','clinic-match']);

  const back = play(['clinic-lodging'], record);
  const joined = play(['read-wrist'], back);
  assert.equal(joined.elapsed, back.elapsed + 1);
  assert.deepEqual(v04DesireReview(joined, joined.revision).beats, beatsFor(variants[1][4]));
  assert.deepEqual(joined.evidence, [...record.evidence, 'wrist-tag', 'clinic-match']);
  assert.deepEqual(v04DesireView(joined).identity.verifiedSources, ['clinic-rescue']);
  assert.deepEqual(boardFor(joined).cards.filter(c => c.stackId === 'clinic-rescue').map(c => c.id),
    ['clinic-record','wrist-tag','clinic-match']);
  assert.deepEqual(boardFor(joined).links.map(l => l.id), ['wrist-match','clinic-first']);
  assert.deepEqual(leadIds(joined), ['compare-face']);

  const ready = play(['compare-archive'], joined);
  const proofs = ['missing-archive','clinic-rescue'];
  assert.deepEqual(v04DesireView(ready).identity, {confirmed:false, suspectId:null, verifiedSources:proofs});
  const away = play(['lodging-clinic'], ready);
  assert.deepEqual(leadIds(away), ['submit-identity']);
  assert.ok(!v04DesireView(away).actions.some(a => a.type === 'identify'));
  const home = play(['clinic-lodging'], away);
  const action = v04DesireView(home).actions.find(a => a.id === 'confirm-identity');
  assert.deepEqual([action.target, action.type, action.enabled, action.args],
    ['hero', 'identify', true, {suspectId:'hero', evidenceIds:['archive-match','clinic-match']}]);
  const confirmed = play([action.id], home);
  assert.equal(confirmed.elapsed, home.elapsed + 1);
  assert.deepEqual(v04DesireView(confirmed).identity, {confirmed:true, suspectId:'hero', verifiedSources:proofs});
  assert.deepEqual(leadIds(confirmed), []);
  assert.deepEqual(loadV04DesireSave(JSON.stringify(confirmed)), confirmed);
});

test('预览与被拒命令没有现场证据，收起报价后仍可调查', () => {
  const fresh = createV04DesireRun();
  const atCounter = play(['market-broker'], fresh);
  const blocked = v04DesireView(atCounter).actions.find(a => a.id === 'check-seal');
  assert.equal(blocked.enabled, false);
  const refused = v04DesireDispatch(atCounter, {actionId:blocked.id, type:blocked.type,
    args:blocked.args, revision:atCounter.revision});
  assert.equal(refused.ok, false);
  assert.deepEqual(boardFor(refused.state), boardFor(fresh));
  assert.equal(refused.scene, undefined);

  const atScale = play(regular.slice(0, -1));
  const preview = v04DesireView(atScale);
  const offer = preview.actions.find(a => a.id === 'settle-one');
  assert.ok(offer.enabled && offer.detail.includes('一两'));
  assert.ok(!preview.actions.some(a => a.id === 'settle-two'));
  assert.equal(atScale.contractHolder, 'hero');
  assert.equal(atScale.silverReceived, 0);
  assert.equal(atScale.report, null);
  assert.ok(!boardFor(atScale).cards.some(c => c.id === 'scale-exchange'));
  const left = play(['market-broker'], atScale);
  assert.equal(left.elapsed, atScale.elapsed + 1); // Only travel was confirmed.
  assert.equal(left.report, null);
  assert.ok(v04DesireView(left).actions.find(a => a.id === 'read-ledger').enabled);
});

test('旧档、提前交割、重复展契和只读投影保持各自的知识边界', () => {
  const hero = play(findHero);
  const first = play(['show-contract'], hero);
  const repeated = play(['show-contract'], first);
  assert.equal(repeated.elapsed, first.elapsed + 1);
  assert.deepEqual(boardFor(first), boardFor(repeated));
  const prior = JSON.stringify(repeated);
  assert.deepEqual(boardFor(loadV04DesireSave(prior)), boardFor(repeated));
  const stale = v04DesireDispatch(repeated, {revision:first.revision, type:'interact', actionId:'show-contract', args:{}});
  assert.equal(stale.reason.code, 'staleRevision');
  assert.equal(JSON.stringify(stale.state), prior);
  const early = play(regular);
  assert.equal(early.report.witness.amount, 1);
  assert.doesNotMatch(early.report.outcome.result, /原先实收|合计现银|短付/);
  assert.deepEqual(boardFor(early).leads, []);
  assert.ok(!hasLink(boardFor(early), 'balance'));
  assert.ok(hasLink(boardFor(play(optimal)), 'balance'));
  for (const file of ['desire-s1-saves','desire-s2-saves']) {
    const saves = JSON.parse(read('./fixtures/' + file + '.json'));
    const active = loadV04DesireSave(saves.active);
    assert.deepEqual(active.evidence, saves.active.evidence);
    assert.deepEqual(boardFor(active).cards.map(c => c.id), active.evidence);
    for (const archived of [saves.one, saves.two, saves.expired]) {
      assert.deepEqual(loadV04DesireSave(archived), archived);
      assert.deepEqual(v04DesireView(archived).actions, []);
      assert.deepEqual(boardFor(archived).leads, []);
    }
  }
});
