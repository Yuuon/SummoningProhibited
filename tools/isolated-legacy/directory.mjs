import {createFixedCaseConsumer,fixedBindingKey} from '../fixed-case/consumer-core.mjs';
import * as pins from './pins.mjs';

export const failure = (code,message) => Object.assign(new Error(message),{code});
const {catalogSha256,catalogVersion,manifestSha256,outlineSha256,rowCount,sourceIndexSha256,
  contract='legacy-v03',basePath='/legacy/'} = pins;
const candidatePath = /^candidate-data\/[a-z0-9]+(?:-[a-z0-9]+)*-pack\.json$/;
const observationPath = /^cases\/[a-z0-9]+(?:-[a-z0-9]+)*\.json$/;
const isObservation = contract==='source-observation';
const readerField = isObservation ? 'readerSha256' : 'readerCommit';

const require = (condition,code,message) => {
  if (!condition) throw failure(code,message);
};

export async function browserSha256(bytes) {
  const hash = await globalThis.crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(hash),byte => byte.toString(16).padStart(2,'0')).join('');
}

export async function readCatalog(base = new URL('./',location.href)) {
  require(base.protocol === 'http:' && base.hostname === '127.0.0.1' &&
    base.origin === location.origin && base.pathname === basePath,
  'invalid-origin','请从隔离回环入口打开目录。');

  const read = async relative => {
    const response = await fetch(new URL(relative,base),{cache:'no-store',redirect:'error',mode:'same-origin'});
    if (!response.ok) {
      throw failure(response.status === 404 ? 'ENOENT' : 'request-failed',`${relative} · HTTP ${response.status}`);
    }
    return new Uint8Array(await response.arrayBuffer());
  };
  async function pinned(relative,expected) {
    const bytes = await read(relative);
    require(await browserSha256(bytes) === expected,'index-digest-mismatch',`${relative} 摘要不符。`);
    return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
  }
  const catalog = await pinned('catalog.json',catalogSha256);
  require(catalog.version === catalogVersion && catalog.rows.length === rowCount,
    'invalid-catalog','目录版本或行数无效。');
  const rows = new Map(catalog.rows.map(row => [row.rowId,row]));
  require(rows.size === rowCount,'invalid-catalog','目录原表行重复。');

  async function openManifest() {
    const [manifest,index] = await Promise.all([
      pinned('manifest.json',manifestSha256),pinned('source-index.json',sourceIndexSha256),
    ]);
    require(manifest.length === rowCount && index.rows.length === rowCount && index[readerField] === pins[readerField] &&
      index.manifestSha256 === manifestSha256 && index.outlineSha256 === outlineSha256,
    'invalid-source-index','固定清单来源不符。');
    for (const [i,entry] of manifest.entries()) {
      const source = index.rows[i], row = rows.get(source.rowId);
      require(row && row.cells === source.cells && fixedBindingKey(row.binding) === fixedBindingKey(entry) &&
        entry.contract === contract && entry.readerVersion === '1' && (entry.bundleSha256 !== null) === isObservation &&
        (isObservation ? observationPath : candidatePath).test(entry.path) && source.path === entry.path &&
        source.caseId === entry.caseId && source.packSha256 === entry.packSha256 && source[readerField] === pins[readerField],
      'row-binding-mismatch',`${source.rowId} 的固定绑定不符。`);
    }
    return createFixedCaseConsumer({manifest,readPack:read,sha256:browserSha256});
  }
  let verified;
  // Fetch the fixed index once per document, at first start or continue. Retry a failed index read.
  const consumer = () => verified ??= openManifest().catch(error => { verified = undefined; throw error; });
  return {rows,consumer};
}
