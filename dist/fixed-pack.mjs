import {offlineChannel,readSupplies} from './field-sources.mjs';
const fields = ['contract','caseId','configId','packVersion','packSha256','readerVersion','bundleSha256'];
export const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = value => typeof value === 'string' && Boolean(value.trim());
const hash = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);

// Published bytes retain their audited pack-and-source-map commitment.
const publishedBundles=new Map([
  ['99f476c32b191d76164c6018f798d749d24da85fab6854f45074e7dce6901ce3',
   '3dd070de86b5f343a73269cb11d072358f0785e256e78830762c9a791a63aade'],
  ['5e82016da54b0188187d0f521b60e81a52573fe06c1ed9ed977f19291dca5e1e',
   'de6e1ef82e84c18ec5be87e3f92b02f400bc221fdd9442560194f5c21fdde008'],
  ['e799a0c0bed2ede50e67eb5e5ef0159bb7ccd06cde8fce038725426c73d31a70',
   '5cc74a756f8d2062d2aa1bc1f5af3d27b2fbbf05ab8d0fb5ebd3ed494350fb29'],
  ['27a922986a7fadd9e72e3bd6531c7eb3340eb3658bcf145f721f86ca9e56db83',
   'f9694b8b0a11eb16999647cf96ebdd513462f1c3c82b1162b42d0030d718736b'],
]);

// Each version names a replay contract. An incompatible reader needs its own version.
export const readerVersion = 'unified-1';
const requiredOfferActionReaderVersion = 'unified-6';
export const scenePassageReaderVersion = 'unified-10';

export const supportsReaderVersion = v => [readerVersion,requiredOfferActionReaderVersion,scenePassageReaderVersion].includes(v);
export const readerVersionForPack = ({world}) => world.localPassage?.completionTarget!==undefined
  ? scenePassageReaderVersion : world.negotiation?.offers?.some(o=>o.requiredActions!==undefined)
  ? requiredOfferActionReaderVersion : readerVersion;

export function fail(code,message,cause) {
  throw Object.assign(new Error(message,{cause}),{code});
}

export function readFixedBinding(input) {
  if (!record(input) || Object.keys(input).some(k=>k!=='path'&&k!=='supplies'&&!fields.includes(k)) || !fields.every(field => Object.hasOwn(input,field))) {
    fail('invalid-binding','Fixed case binding is incomplete.');
  }
  const {contract,caseId,configId,packVersion,packSha256,readerVersion,bundleSha256} = input;
  if (![contract,caseId,configId,packVersion,readerVersion].every(text) || !hash(packSha256) ||
      !hash(bundleSha256)) {
    fail('invalid-binding','Fixed case binding contains an invalid identifier, version or digest.');
  }
  for(const [pack,bundle] of publishedBundles) if((pack===packSha256)!==(bundle===bundleSha256))
    fail('invalid-binding','Fixed bundle does not match the published source map.');
  const supplies=readSupplies(input);
  if(!supplies) fail('invalid-binding','Fixed supply source or definition is invalid.');
  return Object.freeze({contract,caseId,configId,packVersion,packSha256,readerVersion,bundleSha256,
    ...(supplies.length?{supplies}:{})});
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

// Keep proof of the bytes checked at the loader boundary. A copied binding
// on another object (or a modified pack) cannot authorize a guarded protocol.
const checkedPacks=new WeakMap();
export function verifiedFixedPack(pack,binding) {
  const proof=checkedPacks.get(pack);
  return !!proof&&proof.key===fixedBindingKey(binding)&&proof.contents===JSON.stringify(pack)&&
    (binding.path===undefined||binding.path===proof.path);
}
export const verifiedEquipment=(pack,binding)=>binding?.readerVersion===readerVersion&&verifiedFixedPack(pack,binding);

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
    if(binding.readerVersion===scenePassageReaderVersion&&reference.path!==undefined&&reference.path!==path)
      fail('invalid-binding','Fixed passage path does not match the manifest.');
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
    const {world}=pack,gear=world.fieldwork?.gear,quoted=world.transfer?.immediate===true;
    if(binding.supplies||quoted||gear!==undefined) {
      if(!quoted||world.returnChannel!==undefined||binding.supplies?.length!==1||
         gear?.item!==binding.supplies[0].instanceId)
        fail('invalid-binding','Fixed supply does not match the equipment protocol.');
    }
    const scene=binding.readerVersion===scenePassageReaderVersion;
    if(binding.supplies||offlineChannel(world)||scene) {
      if(path!=='cases/'+pack.id+'.json') fail('invalid-manifest',scene?'Fixed passage pack path is invalid.':'Fixed equipment pack path is invalid.');
      checkedPacks.set(pack,{key,path,contents:JSON.stringify(pack)});
    }
    return {pack,path};
  };
}
