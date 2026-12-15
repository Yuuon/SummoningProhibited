const fields = ['contract','caseId','configId','packVersion','packSha256','readerVersion','bundleSha256'];
export const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = value => typeof value === 'string' && Boolean(value.trim());
const hash = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);

// Each version names a replay contract. An incompatible reader needs its own version.
export const readerVersion = 'unified-1';
const requiredOfferActionReaderVersion = 'unified-6';

export const supportsReaderVersion = v => [readerVersion,requiredOfferActionReaderVersion].includes(v);
export const readerVersionForPack = ({world}) => world.negotiation?.offers?.some(o=>o.requiredActions!==undefined)
  ? requiredOfferActionReaderVersion : readerVersion;

export function fail(code,message,cause) {
  throw Object.assign(new Error(message,{cause}),{code});
}

export function readFixedBinding(input) {
  if (!record(input) || Object.keys(input).some(k=>k!=='path'&&!fields.includes(k)) || !fields.every(field => Object.hasOwn(input,field))) {
    fail('invalid-binding','Fixed case binding is incomplete.');
  }
  const {contract,caseId,configId,packVersion,packSha256,readerVersion,bundleSha256} = input;
  if (![contract,caseId,configId,packVersion,readerVersion].every(text) || !hash(packSha256) ||
      !hash(bundleSha256)) {
    fail('invalid-binding','Fixed case binding contains an invalid identifier, version or digest.');
  }
  return Object.freeze({contract,caseId,configId,packVersion,packSha256,readerVersion,bundleSha256});
}

// Canonical property order for comparison and storage namespaces.
export const fixedBindingKey = input => JSON.stringify(readFixedBinding(input));

export function checkIdentity(binding,{caseId,configId,version},kind) {
  for (const [field,actual] of Object.entries({caseId,configId,packVersion:version})) {
    if (actual !== binding[field]) {
      fail(kind+'-identity-mismatch',`${kind}.${field} is ${JSON.stringify(actual)}, expected ${JSON.stringify(binding[field])}.`);
    }
  }
}

// Apply the same manifest, byte, identity and reader checks before either
// a standalone consumer or the room constructs its own field session.
export function createFixedPackLoader({manifest,readPack,sha256}) {
  if (!Array.isArray(manifest) || typeof readPack !== 'function' || typeof sha256 !== 'function') {
    fail('invalid-manifest','Expected a fixed case manifest and a raw pack reader.');
  }
  const paths = new Map();
  for (const entry of manifest) {
    const key = fixedBindingKey(entry);
    if (!text(entry.path) || paths.has(key)) fail('invalid-manifest','Fixed case paths must be present and bindings unique.');
    paths.set(key,entry.path);
  }

  return async reference=>{
    const binding=readFixedBinding(reference);
    if (binding.contract !== 'system-exploration' || !supportsReaderVersion(binding.readerVersion)) fail('unsupported-reader',`Unsupported reader ${binding.contract} ${binding.readerVersion}.`);
    const key = fixedBindingKey(binding);
    const path = paths.get(key);
    if (path === undefined) fail('pack-not-registered',`Fixed case binding is missing from the manifest: ${key}.`);
    let bytes;
    try {
      bytes = await readPack(path);
    } catch (error) {
      const code = error?.code === 'ENOENT' ? 'pack-not-found' : 'pack-read-failed';
      fail(code,`Cannot read fixed case pack at ${path}.`,error);
    }
    if (!(bytes instanceof Uint8Array)) fail('invalid-pack-bytes',`Expected raw bytes at ${path}.`);
    const actualHash = await sha256(bytes);
    if (actualHash !== binding.packSha256) {
      fail('pack-digest-mismatch',`Pack SHA-256 is ${actualHash}, expected ${binding.packSha256}.`);
    }
    let pack;
    try {
      pack = JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
    } catch (error) {
      fail('invalid-pack-json',`Invalid fixed case JSON at ${path}.`,error);
    }
    if (!record(pack) || !record(pack.world) || Object.hasOwn(pack,'actions')) {
      fail('pack-contract-mismatch',`Pack at ${path} does not implement ${binding.contract}.`);
    }
    checkIdentity(binding,{caseId:pack.id,configId:pack.configId,version:pack.version},'pack');
    if (binding.readerVersion !== readerVersionForPack(pack)) fail('pack-reader-mismatch','The reader version does not match the fixed pack capability.');
    return {pack,path};
  };
}
