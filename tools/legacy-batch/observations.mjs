import assert from 'node:assert/strict';
import {digest,sha256} from '../story-migration/producer.mjs';

export const exchange = view => view.confrontation?.exchange ?? null;
export const commandFor = (view,action) => ({
  revision:view.revision,actionId:action.id,type:action.type,args:action.args,
});
// Rejection probes can name a hidden action. Such a command has no success witness.
export const rejectionCommand = (view,rule) => commandFor(view,
  view.actions.find(action => action.id === rule.id) ?? {
    id:rule.id,type:rule.type ?? 'interact',
    args:rule.negotiation === 'return' || rule.requireTarget ? {targetId:rule.target} : {},
  });

export function wrongRecipientCommand(row,view,rule) {
  const command = rejectionCommand(view,rule);
  const others = [...(view.sceneActors ?? []),...row.pack.hotspots[view.position]];
  const targetId = others.find(point => point.id !== rule.target)?.id ?? view.position;
  return {...command,args:{...command.args,targetId}};
}

export function optionKind(row,rule) {
  if (!rule?.grant) return null;
  if (/^(refusal\d+$|note_(refuse_|.*refusal|hard_pressure|mere_relay))/.test(rule.grant)) return 'refusal';
  return row.pack.actions.some(action => action.negotiation === 'agree' && action.visibleWhen?.excludes?.includes(rule.grant))
    ? 'authored-exclusion' : null;
}

function snapshot(session,view) {
  return {
    rawSha256:sha256(session.raw), viewSha256:digest(view), revision:view.revision,
    position:view.position, elapsed:view.elapsed, phase:view.phase, confirmed:view.identity.confirmed,
    facts:view.evidence.map(clue => clue.id), receipt:exchange(view), report:view.report,
    actors:view.sceneActors ?? [], items:view.box.items,
  };
}

export function executeStep(session,view,command,probe) {
  const result = session.submit(command);
  const after = result.session ?? session;
  const nextView = result.view;
  const step = {
    op:'submit',command,from:view.position,
    ...(probe ? {probe} : {}),
    expected:{
      ok:result.ok,reason:result.reason?.code ?? null,...snapshot(after,nextView),
      sceneSha256:result.scene ? digest(result.scene) : null,
    },
  };
  return {step,result,after,view:nextView};
}

export function coldStep(session,view,stage) {
  return {op:'cold',stage,expected:snapshot(session,view)};
}

export async function coldLoad(consumer,session,view,step) {
  const raw = session.raw;
  const loaded = await consumer.loadSave(raw);
  assert.equal(loaded.raw,raw,'serialized save bytes differ after load');
  assert.deepEqual(coldStep(loaded,loaded.view(),step.stage),step,'cold projection mismatch');
  assert.deepEqual(loaded.view(),view,'cold view mismatch');
  assert.deepEqual(loaded.reviewField(),session.reviewField(),'cold field history mismatch');
  assert.equal(loaded.raw,raw,'review changed cold archive');
  assert.equal(session.raw,raw,'review changed original archive');
  return loaded;
}

const defined = value => Object.fromEntries(Object.entries(value).filter(([,entry]) => entry !== undefined));

function expectedScene(pack,id) {
  const source = pack.investigation;
  return source.investigationBeats[id]?.map(([speakerId,text,override]) => {
    const speaker = source.investigationSpeakers[speakerId];
    return defined({
      speakerId,text,speakerLabel:speaker.label,mode:override ?? speaker.mode ?? 'speech',
      role:speaker.role ?? 'field',anchorId:speaker.anchorId,
    });
  });
}

export function expectedScore(pack,agreement,elapsed) {
  const policy = pack.scoringPolicy;
  return policy.base[agreement.tier]+(pack.parTime-elapsed)*policy.pointsPerUnit;
}

export function makeObservations(row,add) {
  const {pack,entries} = row;
  const indexed = Object.fromEntries(Object.entries(entries).map(([kind,records]) =>
    [kind,new Map(records.map(entry => [kind === 'hotspots' ? entry.at+':'+entry.id : entry.id,entry]))]));
  const pendingActors = [];
  const place = (view,origin) => {
    const node = view.region.nodes.find(node => node.id === view.position);
    if (node?.visited && (!node.terminal || (view.phase === 'complete' && view.report))) {
      mark('places',view.position,view.revision,origin);
    }
  };
  function mark(kind,id,revision,extra) {
    const entry = indexed[kind].get(id);
    assert(entry,`unexpected ${kind} projection ${id}`);
    add(kind,entry.key,{revision,...extra});
  }

  function observeView(view) {
    const {revision,position} = view;
    const actions = new Set(view.actions.map(action => action.id));
    for (const shown of view.hotspots) {
      const source = pack.hotspots[position].find(point => point.id === shown.id);
      assert(source,`unknown hotspot ${position}/${shown.id}`);
      const {confirmedLabel,...base} = source;
      assert.deepEqual(shown,{...base,label:(view.identity.confirmed && confirmedLabel) || base.label,
        actions:base.actions.filter(id => actions.has(id))},`hotspot ${position}/${shown.id}`);
      mark('hotspots',position+':'+shown.id,revision,{position});
    }
    const board = view.investigation?.board;
    for (const card of board?.cards ?? []) {
      const source = pack.investigation.investigationCards[card.id];
      const evidence = pack.evidence.find(clue => clue.id === card.id);
      assert(source && evidence,`unknown card ${card.id}`);
      assert.deepEqual(defined(card),defined({id:card.id,...source,kind:evidence.kind,source:evidence.source,
        sourceLabel:evidence.sourceLabel,stackId:evidence.source,derivedFrom:evidence.derivedFrom ?? null,
        sections:evidence.sections ?? []}),`card ${card.id}`);
      mark('cards',card.id,revision);
    }
    for (const link of board?.links ?? []) {
      const source = pack.investigation.investigationLinks.find(entry => entry.id === link.id);
      assert(source,`unknown investigation link ${link.id}`);
      const {requires,...expected} = source;
      assert.deepEqual(link,expected,`investigation link ${link.id}`);
      for (const end of [link.from,link.to]) {
        assert(board.cards.some(card => card.id === end.cardId && card.keywords.includes(end.keyword)),
          `absent link endpoint ${end.cardId}/${end.keyword}`);
      }
      mark('links',link.id,revision);
    }
  }

  function observeItem(rule,command,before,after) {
    assert.equal(command.args.instanceId,rule.instanceId);
    const previous = before.box.items.find(item => item.instanceId === rule.instanceId);
    const current = after.box.items.find(item => item.instanceId === rule.instanceId);
    const source = pack.inventory.items.find(item => item.instanceId === rule.instanceId);
    assert.equal(current?.itemId,source.itemId);
    if (rule.type === 'pickup') {
      assert.equal(previous,undefined);
      assert.equal(current.usesLeft,source.maxUses);
    } else {
      assert.equal(rule.type,'use','unsupported item command');
      assert.equal(command.args.targetId,rule.target);
      assert.equal(previous.itemId,source.itemId);
      assert.equal(current.usesLeft,previous.usesLeft === null ? null : previous.usesLeft-1);
    }
    return {instanceId:rule.instanceId,itemId:current.itemId,target:rule.target,
      beforeUses:previous?.usesLeft ?? null,afterUses:current.usesLeft};
  }

  function observeActors(rule,before,after) {
    // These bound packs move actors who were physically present at the executing node.
    for (const move of rule.actorMoves) {
      assert.equal(move.when,undefined,'conditional actor movement requires its own projection');
      assert(before.sceneActors.some(actor => actor.id === move.actorId),`actor ${move.actorId} absent at origin`);
      assert(!after.sceneActors.some(actor => actor.id === move.actorId),`actor ${move.actorId} still at origin`);
    }
    pendingActors.push({id:rule.id,revision:after.revision,moves:rule.actorMoves,seen:new Map()});
  }

  function inspectActorDestinations(view) {
    for (const pending of pendingActors) {
      for (const {actorId,to} of pending.moves) {
        if (view.position === to && view.sceneActors?.some(actor => actor.id === actorId)) {
          pending.seen.set(actorId,{actorId,to,revision:view.revision});
        }
      }
      if (pending.seen.size === pending.moves.length) {
        mark('actions',pending.id,pending.revision,{actorDestinations:[...pending.seen.values()]});
      }
    }
  }

  return {
    start(view) {
      assert.equal(view.revision,0);
      assert.equal(view.position,pack.start);
      place(view,{arrival:'createRun'});
      observeView(view);
    },
    success(rule,command,before,after,result,session) {
      assert.equal(before.position,rule.at);
      assert.equal(after.revision,before.revision+1);
      if (after.phase === 'failed') {
        assert.equal(after.elapsed,pack.timeLimit);
        assert.deepEqual(after.evidence,before.evidence,'expiry granted a fact');
        assert.equal(exchange(after),null,'expiry granted consent');
        assert.equal(after.report,null,'expiry filed a report');
        return false;
      }
      assert.equal(after.elapsed,before.elapsed+rule.cost,`cost of ${rule.id}`);
      if (rule.type === 'travel') {
        assert.equal(after.position,rule.to);
        mark('edges',rule.id,after.revision,{from:before.position,to:after.position});
        place(after,{arrival:rule.id});
      } else {
        assert.equal(after.position,rule.negotiation === 'return' ? pack.settlement : before.position);
        if (rule.grant) {
          assert(!before.evidence.some(clue => clue.id === rule.grant),`grant already held: ${rule.grant}`);
          const fact = after.evidence.find(clue => clue.id === rule.grant);
          const source = pack.evidence.find(clue => clue.id === rule.grant);
          assert(source && fact,`missing fact ${rule.grant}`);
          for (const [key,value] of Object.entries(source)) assert.deepEqual(fact[key],value,`${rule.grant}.${key}`);
        }
        if (rule.identify) {
          assert(!before.identity.confirmed && after.identity.confirmed);
          assert.equal(after.identity.suspectId,pack.identityRule.suspectId);
        }
        if (rule.negotiation === 'open') {
          assert.equal(before.confrontation.phase,'unopened');
          assert.equal(after.confrontation.phase,'offered');
          assert.equal(exchange(after),null);
        }
        if (rule.negotiation === 'agree') {
          const expected = pack.fieldNegotiation.agreements[rule.id];
          assert.equal(exchange(before),null);
          assert.deepEqual(exchange(after),{...expected.receipt,offerId:rule.id,consent:true,
            recipientId:rule.target,elapsed:after.elapsed,revision:after.revision});
          assert.equal(after.report,null);
        }
        if (rule.negotiation === 'return') {
          const receipt = exchange(before);
          const agreement = pack.fieldNegotiation.agreements[receipt?.offerId];
          assert(agreement && receipt.consent && before.report === null);
          assert.equal(command.args.targetId,receipt.recipientId);
          assert.equal(after.phase,'complete');
          assert.equal(after.elapsed,before.elapsed);
          assert.deepEqual(exchange(after),receipt);
          assert.equal(after.report.endingId,receipt.offerId);
          assert.equal(after.report.endingLabel,agreement.offer.label);
          assert.deepEqual(after.report.outcome,agreement.outcome);
          assert.deepEqual(after.report.handoverSteps,[...receipt.steps,pack.fieldNegotiation.copy.returnedStep]);
          assert.equal(after.report.score ?? after.report.breakdown.total,expectedScore(pack,agreement,after.elapsed));
          place(after,{arrival:rule.id});
        }
        if (rule.actorMoves) observeActors(rule,before,after);
        else mark('actions',rule.id,after.revision,rule.instanceId ? observeItem(rule,command,before,after) : {});
      }
      const beats = expectedScene(pack,rule.id);
      if (beats) {
        assert.equal(result.scene?.actionId,rule.id);
        assert.equal(result.scene.revision,after.revision);
        assert.deepEqual(result.scene.beats,beats,`live investigation beats for ${rule.id}`);
        if (session) {
          const original = session.raw;
          // The dispatch scene can carry inventory-use feedback that is not part of the recalled scene.
          const review = session.review(after.revision);
          assert.equal(review?.actionId,rule.id);
          assert.equal(review.revision,after.revision);
          assert.deepEqual(review.beats,beats,`recalled investigation beats for ${rule.id}`);
          assert.equal(session.raw,original,'recalled scene changed original save');
        }
        mark('beats',rule.id,after.revision);
      }
      inspectActorDestinations(after);
      observeView(after);
      return true;
    },
    agreement(receipt,revision,proof) {
      mark('agreements',receipt.offerId,revision,proof);
    },
  };
}
