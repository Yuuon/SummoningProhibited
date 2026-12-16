import {sameJSON} from './v03-engine.mjs';

// Offline channel only. Inspection isolates a device, acceptance binds that
// inspection, and only the manual return publishes the deactivation receipt.
export function createReturnChannel(world,{assert,only,index,places,entities,facts,key,positive,records,
  subject,present,openedBySubject,sites,origins}) {
  const {deviceTests:config,returnChannel:rule,negotiation:n}=world;
  assert(only(config,['devices','witnesses','tests'])&&sameJSON(config.witnesses,[])&&
    only(rule,['id','at','deviceId','testId','mode','receiver'])&&key(rule.id)&&key(rule.receiver)&&
    rule.mode==='offline'&&sites.get(rule.at)?.policy==='voluntary');
  const devices=index(config.devices),tests=index(config.tests);
  const device=devices.get(rule.deviceId),test=tests.get(rule.testId);
  assert(devices.size===1&&tests.size===1&&only(device,['id','access'])&&Array.isArray(device.access)&&
    device.access.every(id=>places.has(id)&&!places.get(id).terminal)&&device.access.includes(rule.at)&&
    only(test,['id','at','target','deviceId','operation','inputs','outputFact','source','cost'])&&
    test.deviceId===device.id&&device.access.includes(test.at)&&test.operation==='offline-loop-test'&&
    entities.get(test.target)?.kind==='object'&&entities.get(test.target).at===test.at&&positive(test.cost)&&
    facts.get(test.outputFact)?.kind==='fact'&&facts.get(test.outputFact).source===test.source&&
    !facts.get(test.outputFact).identifies&&records(test.inputs)&&!test.inputs.includes(test.outputFact));
  assert(only(n,['identity','opening','openingCost','offers'])&&n.identity?.at===rule.at&&
    facts.get(n.opening)?.kind==='claim'&&facts.get(n.opening).source===subject&&
    n.offers.every(o=>only(o,['id','requires','channel'])&&o.channel===rule.id&&o.requires.includes(test.outputFact)));

  const issued=[test.outputFact,n.opening,...[...origins.values()].flatMap(o=>o.facts),
    ...world.entities.flatMap(e=>e.reading?.records??[])];
  assert(issued.length===facts.size&&new Set(issued).size===facts.size);
  const initial=()=>({deviceInspections:{},deviceModes:{[device.id]:{mode:'active'}},
    channelOutputs:{departureRegistry:[],deviceReceipts:{[rule.receiver]:[]}}});
  const parameters={targetId:test.target,testId:test.id};
  const inspection=revision=>({testId:test.id,deviceId:device.id,operation:test.operation,source:test.source,
    result:'maintenance-code',revision});
  const eventFor=revision=>({type:'device-tested',target:test.target,variant:test.id,at:test.at,inspection:inspection(revision)});
  function recorded(s) {
    const reading=s.deviceInspections[test.id];
    if(!reading||!s.evidence.includes(test.outputFact)) return null;
    const entry=s.history[reading.revision-1];
    return entry?.id===['testDevice',test.target,test.id].join(':')&&sameJSON(entry.args,parameters)&&
      sameJSON(reading,inspection(reading.revision))&&sameJSON(entry.event,{...eventFor(reading.revision),facts:[test.outputFact]})?
      reading:null;
  }
  function current(s) {
    if(s.position!==rule.at||s.verified!==subject||!present(s,subject)||!openedBySubject(s)) return null;
    const reading=recorded(s),mode=s.deviceModes[device.id];
    return reading&&mode.mode==='isolated'&&mode.inspectionRevision===reading.revision?
      {channelId:rule.id,deviceId:device.id,testId:test.id,inspectionRevision:reading.revision}:null;
  }
  function candidates(s,target,add) {
    if(target===test.target&&test.at===s.position)
      add('testDevice',target,{variant:test.id,cost:test.cost,parameters,completed:!!recorded(s),
        blocked:test.inputs.every(id=>s.evidence.includes(id))?null:'尚缺有效读数、现场人员或检验依据。'});
  }
  function apply(s,next,event,learn) {
    Object.assign(event,eventFor(next.revision));
    next.deviceInspections={[test.id]:event.inspection};
    next.deviceModes={[device.id]:{mode:'isolated',inspectionRevision:next.revision}};
    return learn([test.outputFact]);
  }
  function consent(s,receipt,event) {
    event.channelReview=current(s);
    receipt.channelReview={...event.channelReview};
  }
  function authorized(s,receipt,event) {
    const proof=current(s);
    return proof&&receipt.revision>proof.inspectionRevision&&sameJSON(proof,receipt.channelReview)&&
      sameJSON(proof,event?.channelReview);
  }
  function depart(s,next,event) {
    next.channelOutputs={departureRegistry:[],deviceReceipts:{[rule.receiver]:[{deviceId:device.id,result:'deactivated'}]}};
    next.deviceModes={[device.id]:{...s.deviceModes[device.id],mode:'deactivated'}};
    event.channel=rule.id;
  }
  return {initial,current,candidates,apply,consent,authorized,depart,
    view:s=>({deviceReceipts:structuredClone(s.channelOutputs.deviceReceipts)})};
}
