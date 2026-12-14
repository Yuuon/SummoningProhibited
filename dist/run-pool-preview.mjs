import {gauge,gaugeExchangePoints,reformPack} from './v04-reform-case.mjs';
import rules from './run-pool-rules.json' with {type:'json'};
import lost from './v04-lost-case.mjs';

export const previewBuiltins = new Map([
  ['reform=justice',reformPack('justice')],
  ['lost=justice',lost],
]);

// Categories here exercise the planner and do not classify the published cases.
const cases = {
  'expedition-self-interested':{builtin:'expedition=self-interested',category:'standard'},
  'desire-justice':{builtin:'desire=justice',category:'standard'},
  'reform-justice':{builtin:'reform=justice',category:'standard'},
  'lost-justice':{builtin:'lost=justice',category:'abnormal'},
  'timed-evacuation':{catalog:'timed-evacuation',category:'abnormal'},
};

// Keep the original loadout and economy paired with the preview save version.
export const previewConfig = {
  ...rules,
  version:'room-script-pool-preview-1',
  cases,
  itinerary:{
    mode:'script-pool',
    regular:Object.keys(cases).map(caseRef=>({caseRef,weight:1})),
    chaos:[],
    chaosChances:[0,0,0.16,0.24,0.32],
    avoidConsecutiveChaos:true,
    replacements:[],
  },
  exchangePoints:{[gauge.itemId]:gaugeExchangePoints},
};
