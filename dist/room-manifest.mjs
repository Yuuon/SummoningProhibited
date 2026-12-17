import manifest from './room-manifest.json' with {type:'json'};
import catalog from './cases/catalog.json' with {type:'json'};
import rules from './run-pool-rules.json' with {type:'json'};
import {fieldConsentReaderVersion,readFixedBinding,record,roomActionBinding} from './fixed-pack.mjs';
import {compileItinerary} from './run-itinerary.mjs';
import {gauge,gaugeExchangePoints} from './v04-reform-case.mjs';

const exact=(row,keys)=>record(row)&&Object.keys(row).length===keys.length&&keys.every(k=>Object.hasOwn(row,k));
const token=s=>typeof s==='string'&&s.length>0&&s===s.trim();
const base=['ref','scriptId','category','weight'];
function requireRow(ok) {
  if(!ok) throw new TypeError('房间清单无效或登记冲突。');
}

// Only the ordered roster is editable here. The run rules still come from
// the same sources as before and the consumer compares the entire result.
export function publishedRoomConfig(source=manifest) {
  requireRow(exact(source,['version','cases'])&&source.version==='room-manifest-1'&&Array.isArray(source.cases));
  requireRow(exact(rules,['equipment','costLimit','scorePerCurrency','scorePerSupplyPoint']));
  const refs=new Set(),scripts=new Set(),configs=new Set(),builtins=new Set(),packs=new Set(),bundles=new Set();
  const paths=new Set(['cases/catalog.json']);
  for(const {id,binding} of catalog) {
    paths.add('cases/'+id+'.json');
    if(binding) {
      paths.add(binding.path);
      paths.add('cases/'+binding.caseId+'.json');
    }
  }
  function unique(set,key) {
    requireRow(token(key)&&!set.has(key));
    set.add(key);
  }
  const cases=Object.fromEntries(source.cases.map(row=>{
    requireRow(record(row));
    const {ref,builtin,binding,scriptId,category,configId,version}=row;
    unique(refs,ref);
    requireRow(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(ref)&&!Object.hasOwn(Object.prototype,ref));
    unique(scripts,scriptId);
    if(Object.hasOwn(row,'builtin')) {
      requireRow(exact(row,[...base,'builtin','configId','version'])&&token(version));
      unique(builtins,builtin);
      requireRow(/^[a-z0-9-]+=[a-z0-9-]+$/.test(builtin));
      unique(configs,configId);
      return [ref,{builtin,scriptId,category}];
    }
    requireRow(exact(row,[...base,'binding']));
    const fixed=readFixedBinding(binding);
    requireRow((roomActionBinding(fixed)||fixed.contract==='system-exploration'&&fixed.readerVersion===fieldConsentReaderVersion)&&
      !Object.hasOwn(binding,'supplies')&&fixed.caseId===ref&&binding.path==='cases/'+ref+'.json'&&token(fixed.packVersion));
    unique(paths,binding.path);
    unique(configs,fixed.configId);
    unique(packs,fixed.packSha256);
    unique(bundles,fixed.bundleSha256);
    return [ref,{binding:structuredClone(binding),scriptId,category}];
  }));
  const regular=source.cases.map(({ref,weight})=>({caseRef:ref,weight}));
  const itinerary={mode:'script-pool',regular,chaos:[],chaosChances:[0,0,.16,.24,.32],avoidConsecutiveChaos:true,replacements:[]};
  compileItinerary(itinerary,refs,cases);
  return {version:'room-script-pool-1',cases,itinerary,...structuredClone(rules),exchangePoints:{[gauge.itemId]:gaugeExchangePoints}};
}
