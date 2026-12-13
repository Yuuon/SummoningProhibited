import {execFile} from 'node:child_process';
import {cp,mkdir,mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,relative,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {digest,json,sha256} from '../story-migration/producer.mjs';
import {buildInteractions} from './build-interactions.mjs';
import {readerVersionForPack} from './consumer-core.mjs';
import {partialReferences} from './partial-references.mjs';
import {inputPins,origins,rowToCase} from './rows.mjs';

const repo=fileURLToPath(new URL('../../',import.meta.url)), exec=promisify(execFile);
const producerDir='tools/story-migration';
const direct=['lost-r04','expedition-r05','desire-r05'];
const reference=['desire-r04','reform-system','expedition-choice'];
const candidate=['royal-r04','triumph','despair-relief','outsider-r05','field-relocation','material-check',
  'obligation','six-material-checks','post-check-passage','post-check-effects','instance-and-recovery','outsider-r10',
  'four-regular','regular-two','field-passage','passage-r10','reuse-three','local-handoff','subject-agreement','public-correction',
  'summoning-source','public-disclosure','royal-r10','fall-r12','trend-r05','cult-r09','field-departure','return-material-checks',
  'return-transactions','cross-site-handoff','scene-passage','hotspot-handoff','initial-association','separate-handoff','release-handoff',
  'subject-statement','witnessed-check','prevention','staged-prevention','reviewed-handoff','field-trial','arrangement','continuity','custody','relocated-offer','verified-relief','accountability','escorted-review','linked-signatures','private-review','protected-review','subject-testimony','independent-review','pledged-return','site-return','allocation-return'];
const all=[...direct,...reference,...candidate];
const accepted=new Map([...rowToCase].map(([row,id])=>[id,row]));
const fullSlotManifestSha256='90e1b3f12d91bd6700203740bb573f544ec42ae6149427ddb9e6c228d40a2a44';
// The 107-entry pin includes the round supply provenance of two fixed packs.
const baselineManifestSha256='8456ae8af1831b5786ae1f97cfb18858de4870bae3c74059412ac2d0e3047eef';
const partialSlotManifestSha256='a15b7d015e181ddf54a76a233100f0df50b329fa7a5b2091243e1805dfa3bce1';
const previousRuntimeSha256='1350c41203435cf8f6e894d73f5edebaabbbc5a68d8078b951d717ac885693d7';

function require(ok,message) { if(!ok) throw new Error(message); }
async function pinned(path,hash) {
  const bytes=await readFile(path);
  require(sha256(bytes)===hash,path+'，固定摘要不符');
  return bytes;
}

// Resolve producer references against the exact bytes already cited by each
// source map. Round-only registration keeps standalone pack and slot IDs intact.
async function suppliesFor(refs,root,source,pack) {
  require(Array.isArray(refs)&&refs.length&&new Set(refs.map(r=>r.instanceId)).size===refs.length,
    pack.id+' 支给来源登记无效');
  const supplies=[];
  for(const {file,key,instanceId} of refs) {
    const hash=(source.files??source.references)?.[file];
    require(hash&&file.startsWith('dist/')&&!file.includes('..'),pack.id+' 支给来源不在固定清单');
    const data=JSON.parse(await pinned(join(root,file),hash));
    const item=Object.hasOwn(data,key)&&data[key];
    const local=pack.world.inventory.find(i=>i.id===instanceId);
    require(item?.origin==='bureau'&&item.instanceId===instanceId&&local?.origin===item.origin&&
      (local.itemId===undefined||local.itemId===item.itemId)&&local.visual===item.itemId&&
      local.uses===item.maxUses&&local.label===item.label&&
      item.width===(local.width??1)&&item.height===(local.height??1)&&item.rotatable===(local.rotatable??false),
      pack.id+' 支给定义与原件不符');
    const {itemId,label,origin,width,height,rotatable,maxUses}=item;
    supplies.push({instanceId,source:{file,key,sha256:hash},definition:{itemId,label,origin,width,height,rotatable,maxUses}});
  }
  return supplies;
}

// Opt-in technical samples never enter the full manifest or the two default references.
const protectionFixture={
  'fall-r04-protection-witness':{
    rowId:'fall.r04',cells:'CM4:CS4',compiledScope:'witness-protection-only',seed:7,
    producer:'witness-protection',flags:[],
    packSha256:'ac01506d4fdc19c2a30a01e809929c480f03373e121559f62a9acbaf801f45eb',
    sourceMapSha256:'8b2f9f4b0d71806f79df73ad6165ced23795594ac38ed7f6be51b676b163da65',
    bundleSha256:'a3379c7fd4801db89e0d8844304a1dbeeff560c050b500aa777267ff327d590d',
    lastEvent:{type:'researched',target:'point-site0-4',fact:'voice',actionIds:['read:point-site0-4:voice']},
  },
};
const pledgeFixture={
  'lost-r05-pledge-witness':{
    rowId:'lost.r05',cells:'BG5:BM5',compiledScope:'pledged-property-only',seed:7,
    producer:'pledged-property',flags:[],
    packSha256:'98d1fd2e0c3ba4c9426943b69379fac1be8f579259643636fb4f93b972d30ea8',
    sourceMapSha256:'976979f514529ff74699be27e1e47e90b8476e3ff05b928d2fe701b3c4fcb61e',
    bundleSha256:'4aeaa13517ba5da46d3a800e6ea0c56b890670456485944efd7df87801398790',
    lastEvent:{type:'property-restored',target:'subject',fact:'restored',actionIds:['restoreProperty:subject']},
  },
};
const siteTrialFixture={
  'desire-r10-site-trial':{
    rowId:'desire.r10',cells:'BO10:BU10',compiledScope:'site-trial-only',seed:7,
    producer:'site-trial',flags:[],
    packSha256:'3f4e386c7de72286d1d24714c60fb6229352cc63bd3983ebe650878976694a3b',
    sourceMapSha256:'c6bbf23e4eddd7a83eefa7739ae2d4ea402901fdc638fda69f4a0dc6839b3271',
    bundleSha256:'69a1b34dea2319e0e045afc05d87cedfa1191d5425769d481b055e777922e725',
    lastEvent:{type:'field-trial',target:'subject',fact:'trial',actionIds:['runTrial:subject:trial']},
  },
};
const allocationFixture={
  'despair-r05-allocation-witness':{
    rowId:'despair.r05',cells:'AI5:AO5',compiledScope:'allocation-only',seed:7,
    producer:'allocation',flags:[],
    packSha256:'a63c66d37a9938ad9bd982ec952ef4ec05d5ed960ca666fee6dff04a8b36c9e1',
    sourceMapSha256:'e3cd14a6ddde9484962acc1ff73e7ea4cbb3cf806bad783e264cba98ccc0d774',
    bundleSha256:'02940bcf77b78483e72d02eb3e2dbb56574c354d0348905a51a2cc58d252b234',
    // The primary trace ends at inspection. The exclusive diversion trace is checked separately.
    lastEvent:{type:'stock-verified',target:'hs_walkway_handover_post',fact:'state_spot_bounty_verified',
      actionIds:['allocate:hs_walkway_handover_post:state_spot_bounty_verified']},
  },
};
// Opt-in technical replay only. The row is absent from the full catalog.
const deliveryFixture={
  'despair-r05-allocation-delivery':{
    rowId:'despair.r05',cells:'AI5:AO5',compiledScope:'allocation-delivery',seed:7,
    producer:'allocation-delivery',flags:[],
    packSha256:'e741026e3d7ebbd858a983574f5c7d735a23b03e3d256415a312c2c6e42435a5',
    sourceMapSha256:'f713f6a5bb39be949eef0c4b2d6db2f2f0e5aa20af52312f9bff41e1168b0b3d',
    bundleSha256:'57acd708c1379f7583c1dbdbd5f803350d368a8496cb4a92187264a7fa7b531b',
    lastEvent:{type:'returned',target:'hs_target_hero',fact:null,actionIds:['return:hs_target_hero']},
  },
};

async function buildPartialReferences(page,scratch,legacy,ledger,runtimeSha256,fixtureSource,technicalReferences) {
  await mkdir(join(page,'partial/cases'),{recursive:true});
  await mkdir(join(page,'partial/source-maps'));
  const cases={};
  const references={...partialReferences,...technicalReferences};
  for(const [caseId,ref] of Object.entries(references)) {
    const fixture=Object.hasOwn(technicalReferences,caseId);
    const {rowId,cells,compiledScope,seed,producer,flags,packSha256,bundleSha256,sourceMapSha256,lastEvent}=ref;
    require((fixture||!rowToCase.has(rowId))&&!accepted.has(caseId)&&ledger.rows[rowId]?.status===(fixture?'isolated-candidate':'running-reference'),
      rowId+' 缺独立局部参照来源');
    const out=join(scratch,caseId), script=join(repo,producerDir,producer+'-comparison.mjs');
    try {await exec(process.execPath,[script,fixture?fixtureSource:legacy,out,...flags],{cwd:repo});}
    catch(error){throw new Error(caseId+'\n'+(error.stderr||error.message),{cause:error});}
    const manifest=JSON.parse(await readFile(join(out,'manifest.json')));
    const [entry]=manifest;
    require(manifest.length===1&&entry.caseId===caseId&&entry.path==='cases/'+caseId+'.json'&&
      entry.packSha256===packSha256&&entry.bundleSha256===bundleSha256,caseId+' 局部包绑定不符');
    const bytes=await pinned(join(out,entry.path),packSha256);
    const mapBytes=await pinned(join(out,'source-maps',caseId+'.json'),sourceMapSha256);
    const pack=JSON.parse(bytes), map=JSON.parse(mapBytes);
    const delivery=fixture&&deliveryFixture[caseId]===ref;
    require(pack.id===caseId&&pack.configId===entry.configId&&pack.version===entry.packVersion&&
      (delivery?entry.readerVersion==='unified-41'&&pack.world.allocation?.delivery&&
        pack.world.returnSites.length===1&&pack.world.negotiation.offers.length===2&&pack.story.endings.length===2:
        !pack.world.returnSites.length&&!pack.world.negotiation.offers.length&&!pack.story.endings?.length)&&
      map.rowId===rowId&&map.cells===cells&&map.compiledScope===compiledScope&&
      (!fixture||entry.readerVersion===readerVersionForPack(pack)&&map.source.sha256===ledger.rows[rowId].candidate.sha256)&&
      lastEvent.actionIds.every(id=>Object.hasOwn(map.actions,id))&&
      digest({packSha256,sourceMap:map})===bundleSha256,caseId+' 局部参照范围或来源不符');
    const binding={...entry,readerVersion:readerVersionForPack(pack),path:'partial/'+entry.path};
    const sourceMap='partial/source-maps/'+caseId+'.json';
    await writeFile(join(page,binding.path),bytes);
    await writeFile(join(page,sourceMap),mapBytes);
    cases[caseId]={rowId,cells,compiledScope,seed,displayTitle:(pack.publicTitle??pack.title)+(delivery?' · 交割验证 B':''),binding,sourceMap,
      sourceMapSha256,producer,source:map.source,lastEvent,runtimeSha256};
  }
  return {version:1,runtimeSha256,cases};
}

async function build(output,source,legacy,technicalReferences,interactions,round,inventory,swap,five,ledgerCategories) {
  const ledger=JSON.parse(await pinned(join(repo,'docs/story-migration/ledger.json'),inputPins.ledger));
  await pinned(join(repo,'docs/节点大纲.md'),inputPins.outline);
  require(rowToCase.size===108&&accepted.size===108,'统一目录须锁定 108 个不同原表行');
  const scratch=await mkdtemp(join(tmpdir(),'summoning-unified-build-'));
  const cases=new Map();
  try {
    for(const name of all) {
      const scratchOut=join(scratch,name), script=join(repo,producerDir,name+'-comparison.mjs');
      const args=direct.includes(name)?[scratchOut]:[reference.includes(name)?legacy:source,scratchOut];
      try {await exec(process.execPath,[script,...args],{cwd:repo});}
      catch(error){throw new Error(name+'\n'+(error.stderr||error.message),{cause:error});}
      const baseManifest=JSON.parse(await readFile(join(scratchOut,'manifest.json')));
      const entries=Array.isArray(baseManifest)?baseManifest:
        Object.entries(baseManifest.files).filter(([path])=>path.startsWith('cases/')).map(([path,packSha256])=>
          ({path,packSha256,bundleSha256:baseManifest.bundleSha256}));
      for(const e of entries) {
        const bytes=await pinned(join(scratchOut,e.path),e.packSha256);
        const pack=JSON.parse(bytes), row=accepted.get(pack.id);
        if(!row) continue;
        require(!cases.has(row),row+' 重复来源');
        const mapPath=Array.isArray(baseManifest)?'source-maps/'+pack.id+'.json':'source-map.json';
        const mapBytes=await readFile(join(scratchOut,mapPath)), map=JSON.parse(mapBytes);
        require((map.row??map.rowId??map.original?.row)===row&&(map.cells??map.original?.cells)&&
          (!map.target?.caseId||map.target.caseId===pack.id),
          row+' 源映射不匹配');
        if(Array.isArray(baseManifest)) {
          require(e.caseId===pack.id&&e.configId===pack.configId&&e.packVersion===pack.version&&
            digest({packSha256:e.packSha256,sourceMap:map})===e.bundleSha256,row+' 包绑定不匹配');
        } else {
          await pinned(join(scratchOut,mapPath),baseManifest.files[mapPath]);
          require(digest(baseManifest.files)===e.bundleSha256,row+' 专用生产器绑定不匹配');
        }
        const record=ledger.rows[row];
        if(map.source.kind==='fixed-legacy-reference') {
          require(reference.includes(name)&&record?.references?.includes('?'+map.source.selector)&&
            map.source.ledgerSha256===inputPins.ledger&&e.readerVersion===readerVersionForPack(pack),row+' 固定改稿来源不符');
        } else if(record?.candidate) {
          require(map.source.sha256===record.candidate.sha256&&map.source.file===record.candidate.file,
            row+' 原台账候选绑定不匹配');
          await pinned(join(source,record.candidate.file),record.candidate.sha256);
        } else require(record?.status==='running-reference',row+' 未获准来源');
        cases.set(row,{name,pack,bytes,map,mapBytes,binding:e});
      }
    }
    const pilotRow='royal-mandate.r05', pilot=join(repo,'dist/cases',rowToCase.get(pilotRow)+'.json');
    const bytes=await pinned(pilot,inputPins.pilot), pack=JSON.parse(bytes);
    const firstEntity=pack.world.entities.findIndex(({id})=>id==='hs_supply_desk');
    require(firstEntity>=0,pilotRow+' 缺少已登记的首查现场');
    const map={kind:'registered-world-pilot',row:pilotRow,cells:'C5:I5',actions:{
      'observe:hs_supply_desk':{id:'observe:hs_supply_desk',path:'/world/entities/'+firstEntity+'/records'},
    },source:{
      file:'dist/cases/'+pack.id+'.json',sha256:inputPins.pilot,revision:'1d73b0faece363220fdfbd498a0e16cc2de4c433',
    }};
    cases.set(pilotRow,{name:'registered-world-pilot',pack,bytes,map,mapBytes:Buffer.from(json(map)),
      binding:{packSha256:inputPins.pilot,bundleSha256:null}});
    require(cases.size===rowToCase.size,'缺原表行 '+[...rowToCase.keys()].filter(row=>!cases.has(row)).join(', '));
    await mkdir(output);
    const page=join(output,'unified');
    await mkdir(join(page,'cases'),{recursive:true});
    await mkdir(join(page,'source-maps'));
    await mkdir(join(output,'tools/unified'),{recursive:true});
    const distribution=join(repo,'dist');
    await cp(distribution,join(output,'dist'),{recursive:true,filter:path=>{
      const file=relative(distribution,path);
      if (!file || file==='assets') return true;
      if (file.split('/').some(part=>part.startsWith('._'))) return false;
      return file.startsWith('assets/') || (!file.includes('/') && /\.(mjs|json)$/.test(file));
    }});
    await cp(join(repo,'tools/unified/index.html'),join(page,'index.html'));
    const browserFiles=['browser.mjs','directory.mjs','slots.mjs','field.mjs','consumer-core.mjs','rows.mjs','partial-references.mjs'];
    for(const name of browserFiles) await cp(join(repo,'tools/unified',name),join(output,'tools/unified',name));
    const runtimePaths=(await readdir(join(output,'dist'))).filter(name=>/\.(mjs|json)$/.test(name)).map(name=>'dist/'+name)
      .concat(browserFiles.map(name=>'tools/unified/'+name)).sort();
    const fingerprint=async(root,paths)=>Object.fromEntries(await Promise.all(paths.map(async path=>[path,sha256(await readFile(join(root,path)))])));
    const runtime=await fingerprint(output,runtimePaths);
    const producers=await fingerprint(repo,[...all.map(name=>producerDir+'/'+name+'-comparison.mjs'),
      ...['candidate-world-comparison.mjs','witnessed-statement.mjs','field-departure.mjs','relief-verification.mjs','accountability.mjs','producer.mjs','desire-transfer-source.mjs'].map(name=>producerDir+'/'+name),
      producerDir+'/witness-protection-comparison.mjs',producerDir+'/pledged-property.mjs',producerDir+'/pledged-property-comparison.mjs',
      producerDir+'/site-trial-comparison.mjs',producerDir+'/allocation.mjs',producerDir+'/allocation-comparison.mjs',
      producerDir+'/allocation-delivery-comparison.mjs',
      'tools/unified/build.mjs','tools/unified/build-interactions.mjs',producerDir+'/topic-interactions.mjs','tools/unified/partial-references.mjs',producerDir+'/expedition-witness-comparison.mjs']);
    const runtimeSha256=digest(runtime), manifest=[], rows=[];
    for(const [row,caseId] of rowToCase) {
      const {pack,bytes,map,mapBytes,binding,name}=cases.get(row);
      const path='cases/'+caseId+'.json', sourceMap='source-maps/'+caseId+'.json';
      const fixed={contract:'system-exploration',caseId,configId:pack.configId,packVersion:pack.version,
        packSha256:binding.packSha256,readerVersion:readerVersionForPack(pack),bundleSha256:binding.bundleSha256,path};
      if(binding.supplySources) fixed.supplies=await suppliesFor(binding.supplySources,
        reference.includes(name)?legacy:repo,map.source,pack);
      await writeFile(join(page,path),bytes);
      await writeFile(join(page,sourceMap),mapBytes);
      manifest.push(fixed);
      rows.push({rowId:row,cells:map.cells??map.original?.cells,displayTitle:pack.publicTitle??pack.title,binding:fixed,sourceMap,
        sourceMapSha256:sha256(mapBytes),producer:name,source:map.source,
        ...(map.seed!==undefined?{seed:map.seed}:{}),runtimeSha256});
    }
    const catalog={version:1,runtimeSha256,rows};
    const partial=await buildPartialReferences(page,scratch,legacy,ledger,runtimeSha256,source,technicalReferences);
    require(digest(manifest.filter(entry=>entry.caseId!==rowToCase.get('despair.r05')))===baselineManifestSha256,'既有 107 案的固定绑定发生变化');
    const previousPartial={...partial,runtimeSha256:previousRuntimeSha256,cases:Object.fromEntries(
      Object.keys(partialReferences).map(id=>[id,{...partial.cases[id],runtimeSha256:previousRuntimeSha256}]))};
    require(digest(previousPartial)===partialSlotManifestSha256,'既有局部参照的固定槽绑定发生变化');
    const fingerprints={runtime,producers,origins,inputs:inputPins};
    for(const [name,data] of Object.entries({manifest,catalog,fingerprints})) await writeFile(join(page,name+'.json'),json(data));
    await writeFile(join(page,'partial/manifest.json'),json(partial));
    const interactionPins=interactions?{interactionManifestSha256:await buildInteractions({
      cases,rows,source,page,output,distribution,runtimeSha256,round,inventory,swap,five,ledger,ledgerCategories})}:{};
    const pins={...interactionPins,manifestSha256:digest(manifest),catalogSha256:digest(catalog),fingerprintsSha256:digest(fingerprints),
      ...(Object.keys(technicalReferences).length?{technicalReferences}:{}),
      partialManifestSha256:digest(partial),fullSlotManifestSha256,partialSlotManifestSha256};
    await writeFile(join(output,'tools/unified/pins.mjs'),Object.entries(pins)
      .map(([id,value])=>'export const '+id+'='+JSON.stringify(value)+';').join('\n')+'\n');
    process.stdout.write(json({...pins,runtimeSha256,rows:rows.length,partial:Object.keys(partialReferences).length,
      technical:Object.keys(technicalReferences).length}));
  } finally {
    await rm(scratch,{force:true,recursive:true});
  }
}
const [out,source,legacy,...options]=process.argv.slice(2);
const fixtures=new Map([['--ledger-categories',{}],['--field-five',{}],['--field-swap',{}],['--field-inventory',{}],['--field-round',{}],['--field-interactions',{}],['--protection-witness',protectionFixture],['--pledge-witness',pledgeFixture],
  ['--site-trial-witness',siteTrialFixture],['--allocation-witness',allocationFixture],['--allocation-delivery',deliveryFixture]]);
if(!out||!source||!legacy||new Set(options).size!==options.length||options.some(key=>!fixtures.has(key)))
  throw new Error('Usage: node tools/unified/build.mjs NEW_DIRECTORY CANDIDATE_DATA PINNED_LEGACY_TREE [--field-interactions] [--field-round] [--field-inventory] [--field-swap] [--field-five [--ledger-categories]] [--protection-witness] [--pledge-witness] [--site-trial-witness] [--allocation-witness] [--allocation-delivery]');
const five=options.includes('--field-five'), ledgerCategories=options.includes('--ledger-categories');
require(!ledgerCategories||five,'--ledger-categories 只适用于 --field-five');
const swap=five||options.includes('--field-swap'), inventory=swap||options.includes('--field-inventory'), round=inventory||options.includes('--field-round');
await build(resolve(out),resolve(source),resolve(legacy),Object.assign({},...options.map(key=>fixtures.get(key))),options.includes('--field-interactions')||round,round,inventory,swap,five,ledgerCategories);
