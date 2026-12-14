import {createSystemExploration} from '../../dist/system-exploration.mjs';
import {sameJSON} from '../../dist/v03-engine.mjs';
import {parseSnapshot} from '../../dist/v1-save-json.mjs';

import {readFixedBinding,createFixedPackLoader,checkIdentity,fail,record} from '../../dist/fixed-pack.mjs';
export {readerVersion,supportsReaderVersion,readerVersionForPack,readFixedBinding,fixedBindingKey} from '../../dist/fixed-pack.mjs';

const schema = 1;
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
 * readPack(path) supplies raw bytes and sha256(bytes) hashes those bytes. bundleSha256 is the producer's source
 * bundle digest, or null for a standalone pack. Saves contain the full binding.
 * Sessions are read-only snapshots. A successful submit returns a new session
 * whose raw save is ready for the caller to persist in its own storage.
 */
export function createFixedCaseConsumer({manifest,readPack,sha256,freeInquiry=true}) {
  const loadPack=createFixedPackLoader({manifest,readPack,sha256});

  async function loadReader(binding) {
    const {pack,path}=await loadPack(binding);
    try {
      return createSystemExploration(pack,{allowHistoricalItemExpiry:false,fixedBinding:binding,freeInquiry});
    } catch (error) {
      fail('invalid-pack',`Reader rejected pack at ${path}: ${error.message}`,error);
    }
  }

  return Object.freeze({
    async createRun(reference,seed) {
      const binding = readFixedBinding(reference);
      const reader = await loadReader(binding);
      return session(binding,reader,reader.createV03Run(seed));
    },
    async loadSave(raw) {
      const parsed = parseSnapshot(raw,{allowFractions:true});
      if (!parsed.ok) fail('invalid-save',`Invalid fixed case save: ${parsed.code}.`);
      const snapshot = parsed.value;
      if (!record(snapshot) || snapshot.schema !== schema || !record(snapshot.state)) {
        fail('invalid-save','Invalid fixed case save envelope.');
      }
      const binding = readFixedBinding(snapshot.binding);
      checkIdentity(binding,snapshot.state,'save');
      const reader = await loadReader(binding);
      const state = reader.loadV03Save(snapshot.state);
      if (!state || !sameJSON(state,snapshot.state)) fail('invalid-save-state','Reader rejected the fixed case state.');
      return session(binding,reader,state,raw);
    },
  });
}
