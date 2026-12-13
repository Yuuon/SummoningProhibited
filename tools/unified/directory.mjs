import {createFixedCaseConsumer,fixedBindingKey,supportsReaderVersion,readerVersionForPack} from './consumer-core.mjs';
import {sameJSON} from '../../dist/v03-engine.mjs';
import * as pins from './pins.mjs';
import {rowToCase} from './rows.mjs';
import {partialReferences} from './partial-references.mjs';

const {manifestSha256,catalogSha256,fingerprintsSha256,partialManifestSha256}=pins;

export const failure=(code,message)=>Object.assign(new Error(message),{code});
function require(ok,code,message) { if(!ok) throw failure(code,message); }
export async function sha256(bytes) {
  return [...new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',bytes))]
    .map(byte=>byte.toString(16).padStart(2,'0')).join('');
}

const pinReader=read=>async(path,expected)=>{
  const bytes=await read(path);
  require(await sha256(bytes)===expected,'index-digest-mismatch',path+' 摘要不符。');
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
};

export async function openDirectory(read) {
  const pinned=pinReader(read);
  const [manifest,catalog,fingerprints]=await Promise.all([
    pinned('manifest.json',manifestSha256),pinned('catalog.json',catalogSha256),pinned('fingerprints.json',fingerprintsSha256),
  ]);
  const rows=new Map(catalog.rows.map(row=>[row.rowId,row]));
  require(catalog.version===1&&manifest.length===rowToCase.size&&catalog.rows.length===rowToCase.size&&rows.size===rowToCase.size,
    'invalid-catalog','统一目录的行数或版本不符。');
  for(const [[rowId,caseId],entry] of [...rowToCase].map((row,i)=>[row,manifest[i]])) {
    const record=rows.get(rowId);
    require(record&&fixedBindingKey(record.binding)===fixedBindingKey(entry)&&
      sameJSON(record.binding.supplies,entry.supplies)&&entry.caseId===caseId&&
      entry.contract==='system-exploration'&&supportsReaderVersion(entry.readerVersion)&&entry.path==='cases/'+caseId+'.json'&&
      record.sourceMap==='source-maps/'+caseId+'.json'&&record.runtimeSha256===catalog.runtimeSha256,
    'row-binding-mismatch',rowId+' 的固定绑定不符。');
  }
  return {rows,catalog,fingerprints,consumer:()=>createFixedCaseConsumer({manifest,readPack:read,sha256}),
    sourceMap:row=>pinned(row.sourceMap,row.sourceMapSha256)};
}

export async function openInteractionDirectory(read) {
  const parent=await openDirectory(read), pinned=pinReader(read);
  const data=await pinned('interactions/manifest.json',pins.interactionManifestSha256);
  const rows=new Map(), manifest=[];
  require(data.version===1&&data.runtimeSha256===parent.catalog.runtimeSha256,'invalid-catalog','试点运行版本不符。');
  for(const row of data.rows) {
    const base=parent.rows.get(row.rowId), b=row.binding;
    require(base&&!rows.has(row.rowId)&&fixedBindingKey(base.binding)===fixedBindingKey(row.parent)&&
      b.caseId===base.binding.caseId+'-field'&&b.configId===b.caseId&&b.readerVersion===base.binding.readerVersion&&
      b.path==='interactions/cases/'+b.caseId+'.json'&&row.sourceMap==='interactions/source-maps/'+b.caseId+'.json'&&
      row.runtimeSha256===data.runtimeSha256,'row-binding-mismatch',row.rowId+' 试点绑定不符。');
    rows.set(row.rowId,row);
    manifest.push(b);
  }
  return {rows,catalogSha256:data.catalogSha256,consumer:()=>createFixedCaseConsumer({manifest,readPack:read,sha256}),
    sourceMap:row=>pinned(row.sourceMap,row.sourceMapSha256)};
}

export async function openPartialDirectory(read) {
  const pinned=pinReader(read);
  const [manifest,catalog,fingerprints]=await Promise.all([
    pinned('partial/manifest.json',partialManifestSha256),pinned('catalog.json',catalogSha256),
    pinned('fingerprints.json',fingerprintsSha256),
  ]);
  const cases=new Map(Object.entries(manifest.cases));
  const references={...pins.technicalReferences,...partialReferences};
  require(manifest.version===1&&manifest.runtimeSha256===catalog.runtimeSha256&&cases.size===Object.keys(references).length,
    'invalid-catalog','局部参照清单的范围或运行时不符。');
  for(const [caseId,ref] of Object.entries(references)) {
    const record=cases.get(caseId), binding=record?.binding, last=record?.lastEvent;
    require(record&&record.rowId===ref.rowId&&record.cells===ref.cells&&record.compiledScope===ref.compiledScope&&
      record.seed===ref.seed&&(!rowToCase.has(record.rowId)||Object.hasOwn(pins.technicalReferences??{},caseId)&&rowToCase.get(record.rowId)!==caseId)&&record.sourceMapSha256===ref.sourceMapSha256&&
      record.runtimeSha256===manifest.runtimeSha256&&record.sourceMap==='partial/source-maps/'+caseId+'.json'&&
      binding?.contract==='system-exploration'&&binding.caseId===caseId&&supportsReaderVersion(binding.readerVersion)&&
      binding.path==='partial/cases/'+caseId+'.json'&&binding.packSha256===ref.packSha256&&binding.bundleSha256===ref.bundleSha256&&
      last?.type===ref.lastEvent.type&&last.target===ref.lastEvent.target&&last.fact===ref.lastEvent.fact&&
      JSON.stringify(last.actionIds)===JSON.stringify(ref.lastEvent.actionIds),'row-binding-mismatch',caseId+' 的局部参照绑定不符。');
  }
  return {cases,manifest,fingerprints,
    // Technical references retain the interaction surface of their original snapshots.
    consumer:()=>createFixedCaseConsumer({freeInquiry:false,manifest:[...cases.values()].map(record=>record.binding),readPack:read,sha256}),
    sourceMap:record=>pinned(record.sourceMap,record.sourceMapSha256)};
}

function readLocal(base,pathname,open) {
  require(base.protocol==='http:'&&base.hostname==='127.0.0.1'&&base.origin===location.origin&&base.pathname===pathname,
    'invalid-origin','请从本机统一隔离入口打开目录。');
  const root=new URL('/unified/',base);
  return open(async(path)=>{
    const response=await fetch(new URL(path,root),{cache:'no-store',redirect:'error',mode:'same-origin'});
    if(!response.ok) throw failure(response.status===404?'ENOENT':'request-failed',path+' · HTTP '+response.status);
    return new Uint8Array(await response.arrayBuffer());
  });
}

export const readCatalog=(base=new URL('./',location.href))=>readLocal(base,'/unified/',openDirectory);
export const readPartialCatalog=(base=new URL('./',location.href))=>readLocal(base,'/unified/partial/',openPartialDirectory);

export const readInteractions=()=>readLocal(new URL('./',location.href),'/unified/interactions/',openInteractionDirectory);

// The local catalog entry and the isolated page use one physical pack and one pin.
export const readBoundPreview=(binding,registration)=>readLocal(new URL('./',location.href),'/',async read=>{
  const directory=await openInteractionDirectory(read);
  await pinReader(read)('/cases/catalog.json',directory.catalogSha256);
  const source=registration?.roundOnly?await openDirectory(read):directory;
  const row=[...source.rows.values()].find(r=>fixedBindingKey(r.binding)===fixedBindingKey(binding));
  require(row&&binding.path===row.binding.path&&sameJSON(binding.supplies,row.binding.supplies)&&
    (!registration||row.rowId===registration.round.scriptId),
    'row-binding-mismatch','案包登记不符。');
  const pack=await pinReader(read)(row.binding.path,row.binding.packSha256);
  require(pack.id===binding.caseId&&pack.configId===binding.configId&&pack.version===binding.packVersion&&
    readerVersionForPack(pack)===binding.readerVersion,'pack-contract-mismatch','单案版本不符。');
  return pack;
});
