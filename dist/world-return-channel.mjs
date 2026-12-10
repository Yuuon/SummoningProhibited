import {sameJSON} from './v03-engine.mjs';

// Receivers are transaction-local. Publishing is part of the candidate state;
// the slot writes that state once after accepting the command.
export function deliverChannelOutputs(mode,event,{recordDeparture,receiveDeviceReceipt}) {
  if(event.kind!=='returned') return;
  if(mode==='registered') recordDeparture(event.departure);
  if(mode==='offline'||mode==='registered') receiveDeviceReceipt({deviceId:event.deviceId,result:'deactivated'});
}

export function createWorldReturnChannel(rule,{assert,only,key,devices,subject,present,sites,openedBySubject}) {
  if(rule===undefined) return null;
  assert(devices&&only(rule,['id','at','deviceId','testId','mode','receiver'])&&
    [rule.id,rule.receiver].every(key)&&rule.mode==='offline'&&sites.size===1&&sites.get(rule.at)?.policy==='voluntary'&&
    devices.devices.get(rule.deviceId)?.access.includes(rule.at));
  const test=devices.tests.get(rule.testId);
  assert(test?.deviceId===rule.deviceId&&test.operation==='offline-loop-test');

  const initial=()=>({departureRegistry:[],deviceReceipts:{[rule.receiver]:[]}});
  const validOffer=offer=>offer.channel===rule.id&&offer.requires.includes(test.outputFact);

  function review(s) {
    if(s.position!==rule.at||s.verified!==subject||!present(s,subject)||!openedBySubject(s)) return null;
    const inspection=devices.recorded(s,rule.testId), device=s.deviceModes[rule.deviceId];
    return inspection&&device?.mode==='isolated'&&device.inspectionRevision===inspection.revision?
      {channelId:rule.id,deviceId:rule.deviceId,testId:rule.testId,inspectionRevision:inspection.revision}:null;
  }

  function authorized(s,receipt,acceptance) {
    const current=review(s);
    return current&&receipt.revision>current.inspectionRevision&&sameJSON(current,receipt.channelReview)&&
      sameJSON(current,acceptance?.channelReview);
  }

  function publish(next,kind) {
    const device=next.deviceModes[rule.deviceId];
    assert(device?.mode==='isolated');
    let {departureRegistry,deviceReceipts}=next.channelOutputs;
    // An offline run never constructs a departure record for this interface.
    deliverChannelOutputs(rule.mode,{kind,deviceId:rule.deviceId},{
      recordDeparture:record=>{departureRegistry=[...departureRegistry,record];},
      receiveDeviceReceipt:receipt=>{
        deviceReceipts={...deviceReceipts,[rule.receiver]:[...deviceReceipts[rule.receiver],receipt]};
      },
    });
    next.channelOutputs={departureRegistry,deviceReceipts};
  }

  function inspected(next,deviceTest) {
    if(deviceTest.id===rule.testId) publish(next,'inspection');
  }

  function returned(next,event) {
    publish(next,'returned');
    next.deviceModes={...next.deviceModes,[rule.deviceId]:{...next.deviceModes[rule.deviceId],mode:'deactivated'}};
    event.channel=rule.id;
  }

  return {at:rule.at,initial,validOffer,review,authorized,inspected,returned};
}
