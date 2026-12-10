import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import test from 'node:test';
import {buildV03Command} from '../dist/v03-adapter.mjs';
import {catalogSession} from '../dist/v04-shared-runtime-sessions.mjs';
import {fieldRows} from './candidate-world-comparison-qa.mjs';

const {TRIUMPH_OUTPUT:output,TRIUMPH_SOURCE:source,TRIUMPH_CONSUMER:consumerPath}=process.env;
const plans={
  r06:{
    sign:'act_witness_flag_return',verify:'act_identify_hero',refuse:'act_urge_leave_hero',
    opening:'act_talk_hero',offer:'act_confirm_handover_hero',exit:'act_repatriate_hero',
    first:['act_ask_unclaimed_banner','act_inspect_repair_crest','e-stall-archive','act_inspect_banner_receipt',
      'act_inspect_war_end','e-archive-court','act_inspect_oath_expiry','e-court-stall','act_witness_flag_return',
      'act_identify_hero','act_urge_leave_hero','act_talk_hero','act_confirm_handover_hero','act_repatriate_hero'],
    opened:['act_inspect_repair_crest','e-stall-archive','act_inspect_banner_receipt','act_inspect_war_end','e-archive-stall',
      'act_identify_hero','act_talk_hero','e-stall-court','act_inspect_oath_expiry','act_inspect_ceremonial_draft',
      'e-court-stall','act_witness_flag_return','act_confirm_handover_hero','act_repatriate_hero'],
    tour:['act_inspect_repair_crest','e-stall-court','act_inspect_ceremonial_draft','e-court-archive',
      'act_inspect_banner_receipt','act_inspect_demob_roster','e-archive-stall','act_identify_hero','act_show_draft_hero'],
    materials:[[],['e-stall-court','act_inspect_oath_expiry','e-court-stall'],
      ['e-stall-archive','act_inspect_war_end','e-archive-stall'],
      ['e-stall-archive','act_inspect_war_end','e-archive-court','act_inspect_oath_expiry','e-court-stall']],
    withProofWithoutSigning:['act_inspect_repair_crest','e-stall-archive','act_inspect_war_end','act_inspect_banner_receipt',
      'e-archive-court','act_inspect_oath_expiry','e-court-stall','act_identify_hero','act_talk_hero'],
    scores:[[13,88],[13,88]],
  },
  r07:{
    sign:'act_arrange_roster_handover',verify:'act_identify_captain',refuse:'act_persuade_without_handover',
    opening:'act_talk_captain',offer:'act_present_handover_captain',exit:'act_repatriate_captain',
    first:['act_ask_ceremonial_proxy','act_inspect_proxy_register','act_urge_public_leave','e-plaza-quarters',
      'act_inspect_veteran_imprint','act_inspect_fallen_roster','act_arrange_roster_handover','e-quarters-alcove',
      'act_identify_captain','act_persuade_without_handover','act_talk_captain','act_present_handover_captain','act_repatriate_captain'],
    opened:['act_ask_ceremonial_proxy','act_inspect_proxy_register','e-plaza-quarters','act_inspect_veteran_imprint',
      'act_inspect_fallen_roster','e-quarters-alcove','act_identify_captain','act_talk_captain','e-alcove-quarters',
      'act_arrange_roster_handover','e-quarters-alcove','act_inspect_parting_draft','act_present_handover_captain','act_repatriate_captain'],
    tour:['e-plaza-alcove','e-alcove-plaza','e-plaza-quarters','e-quarters-plaza'],
    materials:[['e-plaza-quarters'],['act_ask_ceremonial_proxy','e-plaza-quarters'],
      ['e-plaza-quarters','act_inspect_fallen_roster'],
      ['act_ask_ceremonial_proxy','e-plaza-quarters','act_inspect_fallen_roster']],
    withProofWithoutSigning:['act_ask_ceremonial_proxy','act_inspect_proxy_register','e-plaza-quarters',
      'act_inspect_veteran_imprint','act_inspect_fallen_roster','e-quarters-alcove','act_identify_captain','act_talk_captain'],
    scores:[[12,90],[13,88]],
  },
};

const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const readJSON=async path=>JSON.parse(await readFile(path,'utf8'));
const state=session=>JSON.parse(session.raw).state;
const choice=(session,id)=>session.view().actions.find(action=>action.id===id);
const board=({board})=>({...board,lanes:board.lanes.map(lane=>({prompt:null,...lane}))});
function submit(session,id,overrides) {
  const view=session.view();
  return session.submit(buildV03Command(view,choice(session,id)??{id,type:'interact'},overrides));
}
function reject(session,id,overrides) {
  const raw=session.raw;
  const result=submit(session,id,overrides);
  assert.equal(result.ok,false,id);
  assert.equal(result.scene,undefined);
  assert.equal(result.session,undefined);
  assert.equal(session.raw,raw);
}

test('triumph comparison CLI output through the independent fixed consumer',
  {skip:!output||!source||!consumerPath},async t=>{
    const {createFixedCaseConsumer}=await import(pathToFileURL(consumerPath));
    const manifest=await readJSON(join(output,'manifest.json'));
    const current=createFixedCaseConsumer({manifest,readPack:path=>readFile(join(output,path))});
    const coverage={actions:0,edges:0,nodes:0,scenes:0,agreements:0};
    for(const [name,plan] of Object.entries(plans)) await t.test(name,async t=>{
      const binding=manifest.find(item=>item.caseId===`triumph-${name}-comparison`);
      const map=await readJSON(join(output,'source-maps',binding.caseId+'.json'));
      const pack=await readJSON(join(output,binding.path));
      const sourceBytes=await readFile(join(source,map.source.file));
      const reference=JSON.parse(sourceBytes);
      assert.equal(hash(sourceBytes),map.source.sha256);
      const original={contract:'legacy-v03',caseId:reference.id,configId:reference.configId,
        packVersion:reference.version,packSha256:map.source.sha256,readerVersion:'1',bundleSha256:null,path:map.source.file};
      const legacy=createFixedCaseConsumer({manifest:[original],readPack:path=>readFile(join(source,path))});
      const bindings=new Map(Object.entries({...map.actions,...map.edges}).map(([key,value])=>[value.id,key]));
      const id=originalId=>bindings.get(originalId);
      const {undertaking,identityProof}=pack.world;
      const traveller=pack.world.entities.find(entity=>entity.summoned).id;
      const operated={actions:new Set(),edges:new Set(),nodes:new Set(),scenes:new Set(),agreements:new Set()};
      const moveToWrongPlace=reference.edges.find(link=>link.from===undertaking.at).id;
      const scenarios=async route=>{
        let old=await legacy.createRun(original,7), run=await current.createRun(binding,7);
        for(const name of route) {
          const before=state(run);
          const expected=submit(old,name), actual=submit(run,id(name));
          assert(expected.ok,name+': '+JSON.stringify(expected.reason));
          assert(actual.ok,name+': '+JSON.stringify(actual.reason));
          old=expected.session;
          run=actual.session;
          const s=state(run), prev=state(old);
          const v=run.view(), l=old.view();
          assert.deepEqual([v.position,v.phase,v.revision,v.elapsed,v.identity.confirmed,s.evidence],
            [l.position,l.phase,l.revision,l.elapsed,l.identity.confirmed,prev.evidence],name);
          assert.equal(v.report?.score,l.report?.breakdown.total,name);
          assert.deepEqual(board(v.investigation),board(l.investigation),name);
          assert.deepEqual(actual.scene?.beats,expected.scene?.beats,name);
          if(expected.scene?.backdrop) assert.deepEqual(actual.scene.backdrop,expected.scene.backdrop,name);
          if(actual.scene) {
            operated.actions.add(name);
            operated.scenes.add(name);
            assert.deepEqual(run.review(s.revision),actual.scene);
          } else operated.edges.add(name);
          operated.nodes.add(v.position);
          assert.equal((await current.loadSave(run.raw)).raw,run.raw);
          if(name===plan.sign) {
            assert.deepEqual(s.undertakingReceipt,{undertakingId:undertaking.id,signerId:undertaking.signer,
              at:undertaking.at,revision:s.revision});
            assert.equal(s.consentReceipt,null);
            assert.equal(s.report,null);
            assert(run.reviewField().evidence.has(undertaking.receiptFact));
            const cold=await current.loadSave(run.raw);
            reject(cold,id(plan.sign));
            reject(cold,id(plan.exit));
          }
          if(name===plan.refuse||name==='act_urge_public_leave') {
            assert.deepEqual(s.undertakingReceipt,before.undertakingReceipt);
            assert.equal(s.consentReceipt,null);
            assert.equal(v.report,null);
            reject(run,id(plan.exit));
          }
          if(name===plan.verify) assert.deepEqual(v.identity.verifiedSources.sort(),reference.identityRule.sources.toSorted());
          if(name===plan.offer) {
            const {receipt}=prev.confrontation;
            assert.deepEqual(v.consentReceipt,receipt);
            assert.equal(v.report,null);
            assert.deepEqual(v.actions.map(a=>[a.id,a.cost,a.requiresConfirmation]),[[id(plan.exit),0,true]]);
            operated.agreements.add(receipt.offerId);
            run=await current.loadSave(run.raw);
          }
          if(name===plan.exit) {
            assert.equal(s.elapsed,before.elapsed);
            assert.deepEqual(s.report.outcome,prev.report.outcome);
            assert.deepEqual(s.report.handoverSteps,prev.report.handoverSteps);
            reject(run,id(plan.exit));
          }
        }
        return run;
      };

      await t.test('four agreed routes and complete directed action, node and beat coverage',async()=>{
        for(const [index,route] of [plan.first,plan.opened].entries()) {
          const result=await scenarios(route);
          const {elapsed,report}=result.view();
          assert.deepEqual([elapsed,report.score],plan.scores[index]);
        }
        await scenarios(plan.tour);
        for(const [key,expected] of Object.entries({actions:reference.actions,edges:reference.edges,nodes:reference.nodes})) {
          assert.deepEqual(operated[key],new Set(expected.map(row=>row.id)));
          coverage[key]+=operated[key].size;
        }
        assert.deepEqual(operated.scenes,new Set(Object.keys(reference.investigation.investigationBeats)));
        assert.deepEqual(operated.agreements,new Set([plan.offer]));
        coverage.scenes+=operated.scenes.size;
        coverage.agreements+=operated.agreements.size;
      });

      await t.test('independent materials, authorised signer and actual acceptance are separately required',async()=>{
        const arrive=async(route,consumer=current,entry=binding,actionId=id)=>{
          let run=await consumer.createRun(entry,7);
          for(const name of route) {
            const result=submit(run,actionId(name));
            assert(result.ok,name);
            run=result.session;
          }
          return run;
        };
        for(const [index,route] of plan.materials.entries()) {
          const run=await arrive(route);
          const old=await arrive(route,legacy,original,name=>name);
          const sign=choice(run,id(plan.sign));
          assert.equal(sign.enabled,index===3);
          const rows=session=>fieldRows(session,undertaking.signer).map(({label,status,redacted})=>[label,status,redacted]);
          const expected=index===3?[[sign.label,'execute',undefined]]:[['条件不足','locked',true]];
          assert.deepEqual(rows(old),expected);
          assert.deepEqual(rows(run),expected);
          if(index<3) {
            const [locked]=fieldRows(run,undertaking.signer);
            assert.equal(locked.id,undefined);
            assert.equal(locked.disabledReason,undefined);
          }
          if(index<3) reject(run,id(plan.sign));
          else {
            reject(run,id(plan.sign),{targetId:traveller});
            reject(run,id(plan.sign),{undertakingId:'other-transfer'});
            const success=submit(run,id(plan.sign));
            assert(success.ok);
            assert.equal(state(success.session).verified,null);
            assert.equal(state(success.session).consentReceipt,null);
          }
        }
        const away=await arrive([...plan.materials[3],moveToWrongPlace]);
        reject(away,id(plan.sign),{targetId:undertaking.signer,undertakingId:undertaking.id});
        const beforeVerify=await arrive(plan.withProofWithoutSigning.slice(0,-2));
        for(const args of [{targetId:undertaking.signer},{evidenceIds:[identityProof[0],identityProof[0]]},
          {evidenceIds:[identityProof[0]]}]) reject(beforeVerify,id(plan.verify),args);
        const opened=await arrive(plan.withProofWithoutSigning);
        assert.equal(state(opened).undertakingReceipt,null);
        reject(opened,id(plan.offer));
        reject(opened,id(plan.exit));
        const fake=JSON.parse(opened.raw);
        fake.state.evidence.push(undertaking.receiptFact);
        await assert.rejects(current.loadSave(JSON.stringify(fake)),{code:'invalid-save-state'});
        const early=await arrive(plan.first.slice(0,plan.first.indexOf(plan.opening)));
        assert(state(early).undertakingReceipt);
        assert(!choice(early,id(plan.offer)));
        reject(early,id(plan.offer));
        assert.equal(state(early).consentReceipt,null);

        const refusal=name==='r06'?'act_show_draft_hero':plan.refuse;
        const prerequisite=name==='r06'?'act_inspect_ceremonial_draft':'act_inspect_fallen_roster';
        const tour=name==='r06'?plan.tour:plan.first.slice(0,plan.first.indexOf(plan.refuse)).filter(action=>action!==plan.sign);
        const before=tour.filter(action=>action!==prerequisite&&action!==refusal);
        const after=tour.filter(action=>action!==refusal);
        const locked=await arrive(before);
        assert(fieldRows(locked,traveller).some(row=>row.redacted&&row.label==='条件不足'));
        assert(!fieldRows(locked,traveller).some(row=>row.id===id(refusal)));
        reject(locked,id(refusal));
        for(const [session,key] of [[await arrive(after),id(refusal)],[await arrive(after,legacy,original,name=>name),refusal]]) {
          assert(fieldRows(session,traveller).some(row=>row.id===key&&row.status==='execute'));
        }
      });

      await t.test('deadline, fake grant and wrong signer are rejected independently of story',()=>{
        function play(data,route) {
          const engine=catalogSession(data).engine;
          let result={state:engine.createV03Run(7)};
          for(const name of route) {
            const s=result.state;
            const view=engine.v03View(s);
            const action=view.actions.find(a=>a.id===id(name));
            assert(action?.enabled,name);
            result=engine.v03Dispatch(s,buildV03Command(view,action));
            assert(result.ok,name);
          }
          assert.deepEqual(engine.loadV03Save(JSON.stringify(result.state)),result.state);
          return result;
        }
        const {story,...withoutStory}=pack;
        const prefix=plan.materials[3];
        const deadline=play({...withoutStory,timeLimit:prefix.length+1},[...prefix,plan.sign]);
        assert.equal(deadline.state.phase,'failed');
        assert.equal(deadline.state.undertakingReceipt,null);
        assert.equal(deadline.state.consentReceipt,null);
        assert(!deadline.state.evidence.includes(undertaking.receiptFact));
        assert.equal(deadline.state.report,null);
        assert.equal(deadline.scene,undefined);
        const completed=play(withoutStory,plan.first);
        assert.deepEqual([completed.state.elapsed,completed.state.report.score],plan.scores[0]);
        const altered=structuredClone(pack);
        const newSigner=altered.world.entities.find(e=>e.kind==='person'&&e.id!==undertaking.signer&&e.id!==traveller);
        newSigner.at=undertaking.at;
        altered.world.undertaking.signer=newSigner.id;
        assert.throws(()=>catalogSession(altered),TypeError);
        const fake=structuredClone(pack);
        fake.world.entities.find(e=>e.id===undertaking.signer).records=[undertaking.receiptFact];
        assert.throws(()=>catalogSession(fake),TypeError);
        const same=structuredClone(pack);
        const [a,b]=identityProof.map(id=>same.world.facts.find(f=>f.id===id));
        b.source=a.source;
        assert.throws(()=>catalogSession(same),TypeError);
      });
    });
    assert.deepEqual(coverage,{actions:26,edges:12,nodes:8,scenes:26,agreements:2});
  });
