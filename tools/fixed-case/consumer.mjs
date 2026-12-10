import {createSystemExploration} from '../../dist/system-exploration.mjs';
import {createV03Engine,sameJSON} from '../../dist/v03-engine.mjs';
import {parseSnapshot} from '../../dist/v1-save-json.mjs';

const schema = 1;
const fields = ['contract','caseId','configId','packVersion','packSha256','readerVersion','bundleSha256'];
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = value => typeof value === 'string' && Boolean(value.trim());
const hash = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
const acceptsExploration = pack => record(pack.world) && !Object.hasOwn(pack,'actions');

// Each version names a replay contract. An incompatible reader needs its own version.
const readers = new Map([
  ['system-exploration',new Map([['1',{
    accepts: acceptsExploration,
    create: createSystemExploration,
  }]])],
  ['legacy-v03',new Map([['1',{
    accepts: pack => !Object.hasOwn(pack,'world') && [pack.actions,pack.edges,pack.evidence].every(Array.isArray),
    create: createV03Engine,
  }]])],
]);

export async function sha256Pack(bytes) {
  const digest = await globalThis.crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(digest),byte => byte.toString(16).padStart(2,'0')).join('');
}

function fail(code,message,cause) {
  throw Object.assign(new Error(message,{cause}),{code});
}

function readBinding(input) {
  if (!record(input) || !fields.every(field => Object.hasOwn(input,field))) {
    fail('invalid-binding','Fixed case binding is incomplete.');
  }
  const {contract,caseId,configId,packVersion,packSha256,readerVersion,bundleSha256} = input;
  if (![contract,caseId,configId,packVersion,readerVersion].every(text) || !hash(packSha256) ||
      (bundleSha256 !== null && !hash(bundleSha256))) {
    fail('invalid-binding','Fixed case binding contains an invalid identifier, version or digest.');
  }
  return Object.freeze({contract,caseId,configId,packVersion,packSha256,readerVersion,bundleSha256});
}

// readBinding constructs these properties in a fixed order for both inputs.
const bindingKey = binding => JSON.stringify(binding);

function checkIdentity(binding,{caseId,configId,version},kind) {
  for (const [field,actual] of Object.entries({caseId,configId,packVersion:version})) {
    if (actual !== binding[field]) {
      fail(kind+'-identity-mismatch',`${kind}.${field} is ${JSON.stringify(actual)}, expected ${JSON.stringify(binding[field])}.`);
    }
  }
}

function session(binding,reader,state,raw = JSON.stringify({schema,binding,state})) {
  return Object.freeze({
    binding,raw,
    view: () => structuredClone(reader.v03View(state)),
    review: revision => structuredClone(reader.review(state,revision)),
    reviewField: () => structuredClone(reader.reviewField(state)),
    submit(command) {
      const {state:next,...result} = reader.v03Dispatch(state,command,{recordField:true});
      return result.ok ? {...structuredClone(result),session:session(binding,reader,next)} : structuredClone(result);
    },
  });
}

/**
 * Isolated consumer for a manifest of binding fields plus a path per pack.
 * readPack(path) supplies raw bytes. digestPack verifies those bytes before
 * parsing and defaults to Web Crypto. bundleSha256 is the producer's source
 * bundle digest, or null for a standalone pack. Saves contain the full binding.
 * Sessions are read-only snapshots. A successful submit returns a new session
 * whose raw save is ready for the caller to persist in its own storage.
 */
export function createFixedCaseConsumer({manifest,readPack,digestPack=sha256Pack}) {
  if (!Array.isArray(manifest) || typeof readPack !== 'function') {
    fail('invalid-manifest','Expected a fixed case manifest and a raw pack reader.');
  }
  const paths = new Map();
  for (const entry of manifest) {
    const key = bindingKey(readBinding(entry));
    if (!text(entry.path) || paths.has(key)) fail('invalid-manifest','Fixed case paths must be present and bindings unique.');
    paths.set(key,entry.path);
  }

  async function loadCase(reference,{explorationReaders}={}) {
    const binding = readBinding(reference);
    const extendedReader = binding.contract==='system-exploration' && explorationReaders?.get(binding.readerVersion);
    const implementation = readers.get(binding.contract)?.get(binding.readerVersion) ??
      (extendedReader && {accepts:acceptsExploration,create:extendedReader});
    if (!implementation) fail('unsupported-reader',`Unsupported reader ${binding.contract} ${binding.readerVersion}.`);
    const key = bindingKey(binding);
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
    const snapshot = new Uint8Array(bytes);
    const actualHash = await digestPack(snapshot);
    if (actualHash !== binding.packSha256) {
      fail('pack-digest-mismatch',`Pack SHA-256 is ${actualHash}, expected ${binding.packSha256}.`);
    }
    let pack;
    try {
      pack = JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(snapshot));
    } catch (error) {
      fail('invalid-pack-json',`Invalid fixed case JSON at ${path}.`,error);
    }
    if (!record(pack) || !implementation.accepts(pack)) {
      fail('pack-contract-mismatch',`Pack at ${path} does not implement ${binding.contract}.`);
    }
    checkIdentity(binding,{caseId:pack.id,configId:pack.configId,version:pack.version},'pack');
    function createReader() {
      try {
        return implementation.create(pack);
      } catch (error) {
        fail('invalid-pack',`Reader rejected pack at ${path}: ${error.message}`,error);
      }
    }
    return {binding,pack:structuredClone(pack),createReader};
  }

  return Object.freeze({
    loadCase,
    async createRun(reference,seed) {
      const {binding,createReader} = await loadCase(reference);
      const reader = createReader();
      return session(binding,reader,reader.createV03Run(seed));
    },
    async loadSave(raw) {
      const parsed = parseSnapshot(raw,{allowFractions:true});
      if (!parsed.ok) fail('invalid-save',`Invalid fixed case save: ${parsed.code}.`);
      const snapshot = parsed.value;
      if (!record(snapshot) || snapshot.schema !== schema || !record(snapshot.state)) {
        fail('invalid-save','Invalid fixed case save envelope.');
      }
      const binding = readBinding(snapshot.binding);
      checkIdentity(binding,snapshot.state,'save');
      const {createReader} = await loadCase(binding);
      const reader = createReader();
      const state = reader.loadV03Save(snapshot.state);
      if (!state || !sameJSON(state,snapshot.state)) fail('invalid-save-state','Reader rejected the fixed case state.');
      return session(binding,reader,state,raw);
    },
  });
}
