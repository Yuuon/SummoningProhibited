import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {compileExploration,digest,json,sha256} from '../tools/story-migration/producer.mjs';
import {auditLedger} from '../tools/story-migration/ledger.mjs';
import {loadRegisteredEntry,resolveEntry} from '../dist/runtime-entries.mjs';
import {catalogSession} from '../dist/v04-shared-runtime-sessions.mjs';

const files = new URL('../docs/story-migration/',import.meta.url);
const read = name=>readFile(new URL(name,files)).then(JSON.parse);
const approvals = await read('comparison-approvals.json');
const sources = new Map(await Promise.all(['royal-r05-reference','ferry-reference'].map(async name=>{
  const request = await read(name+'.json');
  const sourceBytes = await readFile(new URL('../'+request.source.volume,import.meta.url));
  return [name,{request,sourceBytes,approvals}];
})));
const ledger = await read('ledger.json');
const outlineBytes = await readFile(new URL('../docs/节点大纲.md',import.meta.url));

test('ledger reconciles the pinned source rows, including the running overlap and external controls', async ()=>{
  const result = await auditLedger({ledger,outlineBytes});
  assert.deepEqual(result.diagnostics,[]);
  assert.deepEqual(result.summary.counts,{
    'isolated-candidate':106,'running-reference':7,'forced-pending':17,'group-deferred':2,
  });
  assert.equal(result.summary.originalRows,132);
  assert.equal(result.summary.nonGroupRows,130);
  assert.equal(result.summary.isolatedAgreements,111);
  assert.equal(result.summary.chaos.callablePacksAtBaseline,0);
  assert.equal(result.outsideTable.references[0].entries.includes('?case=timed-evacuation-exploration'),true);
  const war = result.rows.find(row=>row.id==='war.r07');
  assert.equal(war.cells,'K7:Q7');
  assert.equal(war.status,'isolated-candidate');
  assert(war.references.includes('?expedition=indecisive'));
  const royal = result.rows.find(row=>row.id==='royal-mandate.r05');
  assert.equal(royal.cells,sources.get('royal-r05-reference').request.origin.cells);
  assert(royal.references.includes('?case=royal-mandate-r05-exploration'));

  const changed = structuredClone(ledger);
  delete changed.rows['war.r07'];
  changed.rows['war.r14'] = {status:'forced-pending'};
  const audit = await auditLedger({ledger:changed,outlineBytes});
  assert(audit.diagnostics.some(d=>d.code==='missing-or-invalid-row-status' && d.at==='/rows/war.r07'));
  assert(audit.diagnostics.some(d=>d.code==='row-not-in-outline' && d.at==='/rows/war.r14'));
});

const tracks = {
  'royal-r05-reference':[
    ['move:e-lower-lodge','focus:hs_lodge_visitor','verify:hs_lodge_visitor','move:e-lodge-lower',
      'observe:hs_exchange_shop','observe:hs_supply_desk','move:e-lower-court','talk:hs_treasury_office',
      'observe:hs_protocol_window','move:e-court-lower','move:e-lower-lodge','focus:hs_lodge_resident',
      'verify:hs_lodge_resident','persuade:hs_lodge_resident','observe:hs_return_opening','return:hs_lodge_resident'],
    ['observe:hs_exchange_shop','move:e-lower-court','observe:hs_protocol_window','move:e-court-lower',
      'move:e-lower-lodge','focus:hs_lodge_resident','confront:hs_lodge_resident','secure:hs_lodge_resident',
      'verify:hs_lodge_resident','observe:hs_return_opening','return:hs_lodge_resident'],
  ],
  'ferry-reference':[
    ['observe:sluice','talk:sluice-keeper','observe:arrival-ring','focus:lin-lan','verify:lin-lan',
      'persuade:lin-lan','operate:sluice','wait:sluice','wait:sluice','operate:sluice','return:lin-lan'],
  ],
};

function run(engine,ids) {
  let state = engine.createV03Run(7);
  const trajectory = [];
  for (const actionId of ids) {
    const action = engine.v03View(state).actions.find(a=>a.id===actionId);
    assert(action?.enabled,actionId);
    const {ok,view,scene,message,fieldRecord,state:after} = engine.v03Dispatch(state,{
      actionId,revision:state.revision,type:action.type,args:action.args,
    },{recordField:true});
    assert(ok,actionId);
    const raw = JSON.stringify(after);
    assert.equal(JSON.stringify(engine.loadV03Save(raw)),raw);
    trajectory.push({raw,view,scene,message,fieldRecord});
    state = after;
  }
  assert.equal(state.phase,'complete');
  return trajectory;
}

for (const [name,input] of sources) test(name+' compiles reproducibly and loads in the registered consumer', async ()=>{
  const first = compileExploration(input);
  const next = compileExploration(input);
  assert.deepEqual(first.diagnostics,[]);
  assert.equal(digest(first),digest(next));
  const parsed = JSON.parse(json(first.pack));
  assert.deepEqual(parsed,JSON.parse(input.sourceBytes));
  assert.equal(first.rules.story,undefined);
  assert.equal(first.rules.nodes[0].x,undefined);
  assert.equal(first.rules.nodes[0].description,undefined);
  assert.equal(first.story.descriptions[first.pack.start],first.pack.nodes[0].description);
  const url = new URL('http://127.0.0.1/?'+first.provenance.route.selector);
  const entry = resolveEntry(url).entry;
  assert(entry?.localPreview);
  const baseline = (await loadRegisteredEntry(entry)).session.engine;
  const produced = catalogSession(parsed).engine;
  for (const route of tracks[name]) assert.deepEqual(run(produced,route),run(baseline,route));
});

function changedSource(edit) {
  const configured = sources.get('royal-r05-reference');
  const pack = JSON.parse(configured.sourceBytes);
  const request = structuredClone(configured.request);
  edit(pack,request);
  const sourceBytes = Buffer.from(json(pack));
  request.source.sha256 = sha256(sourceBytes);
  const {source,origin,route,selection} = request;
  const grants = [{id:request.approval,kind:'comparison',decision:'test fixture',route,
    scopeSha256:digest({source,origin,route,selection})}];
  return {sourceBytes,request,approvals:{schema:1,grants}};
}

test('structure errors identify the originating human binding and never emit a pack', ()=>{
  const input = changedSource(pack=>{
    pack.story.nodes[0].when.flags = ['custom'];
    pack.story.nodes[1].when.facts.push('missing-fact');
    pack.world.links[0].to = 'missing-place';
    pack.world.entities[0].visibleWhen = {flag:'custom'};
  });
  const result = compileExploration(input);
  assert.equal(result.pack,undefined);
  assert.deepEqual(result.diagnostics.map(d=>[d.code,d.path,d.node]),[
    ['unsupported-world-field','/world/entities/0/visibleWhen','runtime:case'],
    ['dangling-reference','/world/links/0/to','runtime:case'],
    ['unknown-predicate','/story/nodes/0/when/flags','runtime:lodging-demand'],
    ['dangling-reference','/story/nodes/1/when/facts/1','runtime:treasury-compromise'],
  ]);
});

test('first-match masking locates the blocked branch and the broader branch', ()=>{
  const input = changedSource((pack,request)=>{
    pack.story.nodes.unshift({when:{event:'talked'},lines:[{text:'temporary'}]});
    for (const item of request.selection.branches) {
      if (item.path.startsWith('/story/nodes/')) {
        item.path = '/story/nodes/'+(Number(item.path.at(-1))+1);
      }
    }
    request.selection.branches.push({path:'/story/nodes/0',node:'runtime:generic-talk',id:'generic-talk'});
  });
  const result = compileExploration(input);
  assert.equal(result.pack,undefined);
  const blocked = result.diagnostics.find(d=>d.node==='runtime:lodging-demand');
  assert.equal(blocked?.code,'shadowed-branch');
  assert.equal(blocked.path,'/story/nodes/1');
  assert.equal(blocked.shadowedBy,'/story/nodes/0');
});

test('approval, source coverage and target routing fail independently', ()=>{
  const input = sources.get('royal-r05-reference');
  const noApproval = compileExploration({...input,approvals:{schema:1,grants:[]}});
  assert.equal(noApproval.pack,undefined);
  assert.deepEqual(noApproval.diagnostics.map(d=>[d.kind,d.code,d.path]),[
    ['approval','unapproved-target','/route'],
  ]);

  const denied = compileExploration({...input,request:{...input.request,route:{mode:'pool',selector:'trial=script-pool'}}});
  assert(denied.diagnostics.some(d=>d.kind==='route' && d.code==='unsupported-target'));
  assert(denied.diagnostics.some(d=>d.kind==='approval' && d.code==='unapproved-target'));
  assert.equal(denied.pack,undefined);

  const unmapped = structuredClone(input.request);
  unmapped.selection.branches.pop();
  const rejected = compileExploration({...input,request:unmapped});
  assert(rejected.diagnostics.some(d=>d.kind==='source' && d.path==='/story/endings/1'));
  assert(rejected.diagnostics.some(d=>d.code==='unapproved-source-scope'));
  assert.equal(rejected.pack,undefined);

  const sourceBytes = Buffer.concat([input.sourceBytes,Buffer.from('\n')]);
  const edited = compileExploration({...input,sourceBytes});
  assert(edited.diagnostics.some(d=>d.code==='source-digest-mismatch'));
  assert.equal(edited.pack,undefined);

  const old = compileExploration(changedSource(pack=>{
    delete pack.world;
    pack.actions = [];
  }));
  assert(old.diagnostics.some(d=>d.code==='unsupported-pack'));
  assert.equal(old.pack,undefined);
});
