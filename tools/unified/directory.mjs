import {createFixedCaseConsumer,fixedBindingKey,supportsReaderVersion} from './consumer-core.mjs';
import {manifestSha256,catalogSha256,fingerprintsSha256} from './pins.mjs';
import {rowToCase} from './rows.mjs';

export const failure=(code,message)=>Object.assign(new Error(message),{code});
function require(ok,code,message) { if(!ok) throw failure(code,message); }
export async function sha256(bytes) {
  return [...new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',bytes))]
    .map(byte=>byte.toString(16).padStart(2,'0')).join('');
}

export async function openDirectory(read) {
  async function pinned(path,expected) {
    const bytes=await read(path);
    require(await sha256(bytes)===expected,'index-digest-mismatch',path+' 摘要不符。');
    return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
  }
  const [manifest,catalog,fingerprints]=await Promise.all([
    pinned('manifest.json',manifestSha256),pinned('catalog.json',catalogSha256),pinned('fingerprints.json',fingerprintsSha256),
  ]);
  const rows=new Map(catalog.rows.map(row=>[row.rowId,row]));
  require(catalog.version===1&&manifest.length===rowToCase.size&&catalog.rows.length===rowToCase.size&&rows.size===rowToCase.size,
    'invalid-catalog','统一目录的行数或版本不符。');
  for(const [[rowId,caseId],entry] of [...rowToCase].map((row,i)=>[row,manifest[i]])) {
    const record=rows.get(rowId);
    require(record&&fixedBindingKey(record.binding)===fixedBindingKey(entry)&&entry.caseId===caseId&&
      entry.contract==='system-exploration'&&supportsReaderVersion(entry.readerVersion)&&entry.path==='cases/'+caseId+'.json'&&
      record.sourceMap==='source-maps/'+caseId+'.json'&&record.runtimeSha256===catalog.runtimeSha256,
    'row-binding-mismatch',rowId+' 的固定绑定不符。');
  }
  return {rows,catalog,fingerprints,consumer:()=>createFixedCaseConsumer({manifest,readPack:read,sha256}),
    sourceMap:row=>pinned(row.sourceMap,row.sourceMapSha256)};
}

export function readCatalog(base=new URL('./',location.href)) {
  require(base.protocol==='http:'&&base.hostname==='127.0.0.1'&&base.origin===location.origin&&base.pathname==='/unified/',
    'invalid-origin','请从本机统一隔离入口打开目录。');
  return openDirectory(async(path)=>{
    const response=await fetch(new URL(path,base),{cache:'no-store',redirect:'error',mode:'same-origin'});
    if(!response.ok) throw failure(response.status===404?'ENOENT':'request-failed',path+' · HTTP '+response.status);
    return new Uint8Array(await response.arrayBuffer());
  });
}
