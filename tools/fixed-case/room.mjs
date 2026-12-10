import {createRoomEngine,prepareLegacyRoomCase} from '../../dist/run-engine.mjs';
import {createVersionedRoomSession} from '../../dist/run-session.mjs';
import {validateExchangeItems} from '../../dist/v03-campaign.mjs';
import {createFixedCaseConsumer} from './consumer.mjs';

function fixedExplorationKit(pack,reader) {
  const items = pack.world.inventory.map(({id,visual,label,uses,x,y}) => ({
    instanceId:id,itemId:visual,label,origin:'world',maxUses:uses,x,y,width:1,height:1,rotation:0,rotatable:false,
  }));
  // The exploration contract issues its own fixed kit. Its state has no
  // representation for an incoming room instance or an alternate placement.
  const bagFor = state => items.map(item => ({...item,usesLeft:state.inventory[item.instanceId]}));
  const fits = (_seed,carry,stored) => carry.length===0 && !stored.some(held =>
    items.some(item => item.instanceId===held.instanceId));
  return {
    items,bagFor,fits,
    enter(seed,carry,_health,stored) {
      if (!fits(seed,carry,stored)) return {reason:{code:'arrivalCarryUnsupported',text:'此关暂不支持带入这些物品。'}};
      const field = reader.createV03Run(seed);
      return {field,bag:bagFor(field)};
    },
  };
}

function prepareExplorationRoomCase({pack,createReader},config) {
  const reader = createReader();
  const facts = new Set(pack.world.facts.map(fact => fact.id));
  const {items,bagFor,fits,enter} = reader.roomInventory ?? fixedExplorationKit(pack,reader);
  validateExchangeItems(items,config.exchangePoints);
  return {
    ...reader,fits,enter,
    supportsEvent: ({action,evidence}) => (!action || typeof action==='string') && (evidence??[]).every(id => facts.has(id)),
    inspect(state) {
      const {report} = state;
      return {phase:state.phase,revision:state.revision,bag:bagFor(state),evidence:state.evidence,
        actionId:state.history.at(-1)?.id,
        report:report && {...report,breakdown:{total:report.score,solution:report.endingLabel,elapsed:state.elapsed}}};
    },
  };
}

function prepareFixedRoomCase(fixed,config) {
  const {binding,pack} = fixed;
  const child = binding.contract==='legacy-v03' ? prepareLegacyRoomCase(pack,config,{preservePlacement:true}) :
    prepareExplorationRoomCase(fixed,config);
  return {...child,binding};
}

/**
 * Test-only room entry. Each config.cases row supplies a B1 binding as `fixed`.
 * Boot the slot before using its engine. The coordinator selects the version and
 * the actual room engine owns the itinerary. Additional exploration readers
 * are registered per room version and cannot replace the built-in reader.
 */
export async function createFixedRoomSession({config,previousConfigs=[],manifest,readPack,digestPack,
  explorationReadersByRoom=new Map(),storage,locks,slot='room',drawSeed}) {
  if (!storage || !locks || typeof slot!=='string' || !slot.trim()) {
    throw new TypeError('Fixed room requires isolated storage, locks and a slot name.');
  }
  const consumer = createFixedCaseConsumer({manifest,readPack,digestPack});
  const rooms = structuredClone([config,...previousConfigs]);
  const entries = rooms.map(room => {
    const explorationReaders = new Map(explorationReadersByRoom.get(room.version));
    return [room.version,async () => {
      const packs = new Map(await Promise.all(Object.entries(room.cases).map(async ([ref,{fixed}]) =>
        [ref,await consumer.loadCase(fixed,{explorationReaders})])));
      return createRoomEngine(room,packs,{prepareChild:prepareFixedRoomCase,drawSeed,allowShortItinerary:true});
    }];
  });
  const {createSlot,...session} = createVersionedRoomSession(rooms[0].version,entries,{saveKey:'summoning-test-fixed-room:'+slot});
  return {...session,createSlot:()=>createSlot({storage,locks})};
}
