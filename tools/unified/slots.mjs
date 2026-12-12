import {fixedBindingKey} from './consumer-core.mjs';
import {parseSnapshot} from '../../dist/v1-save-json.mjs';
import {withV03SlotLock} from '../../dist/v03-storage.mjs';
import {failure} from './directory.mjs';
import {fullSlotManifestSha256,partialSlotManifestSha256} from './pins.mjs';

export function slotKey(row) {
  return 'summoning-unified-isolated:'+fullSlotManifestSha256+':'+
    row.rowId+':'+fixedBindingKey(row.binding);
}

export function partialSlotKey(reference) {
  return 'summoning-unified-partial:'+partialSlotManifestSha256+':'+
    reference.binding.caseId+':'+fixedBindingKey(reference.binding);
}

export const createSlot=(row,options)=>openSlot(row,slotKey(row),options);
export const createPartialSlot=(reference,options)=>openSlot(reference,partialSlotKey(reference),options);

function openSlot(row,key,{storage,consumer,locks}) {
  const read = () => storage.getItem(key);
  const locked = task => withV03SlotLock(key,task,{locks});
  const equivalent = binding => fixedBindingKey(binding) === fixedBindingKey(row.binding);
  function unpack(raw) {
    const parsed = parseSnapshot(raw,{allowFractions:true});
    if (!parsed.ok || parsed.value?.schema !== 1 || !parsed.value.state) {
      throw failure('invalid-save','存档信封无法读取。');
    }
    if (!equivalent(parsed.value.binding)) throw failure('slot-binding-mismatch','档案与所选原表行不匹配。');
    return parsed.value.state;
  }
  function recheck(expected) {
    if (read() !== expected) throw failure('stale-save','此槽已由另一页更新，请继续最新档案。');
  }
  async function coldLoad(raw) {
    unpack(raw);
    const fixed = await consumer();
    const session = await fixed.loadSave(raw);
    recheck(raw);
    return {fixed,session};
  }
  return {
    read,
    summary(raw) {
      if (raw === null) return null;
      const {revision,elapsed,phase} = unpack(raw);
      return {revision,elapsed,phase};
    },
    start(expected,seed) {
      return locked(async () => {
        recheck(expected);
        const fixed = expected === null ? await consumer() : (await coldLoad(expected)).fixed;
        const session = await fixed.createRun(row.binding,seed);
        recheck(expected);
        storage.setItem(key,session.raw);
        return session;
      });
    },
    resume() {
      return locked(async () => {
        const raw = read();
        if (raw === null) throw failure('missing-save','本槽没有可继续的档案。');
        return (await coldLoad(raw)).session;
      });
    },
    submit(session,command) {
      return locked(() => {
        if (!equivalent(session.binding)) throw failure('slot-binding-mismatch','现场会话与本槽不匹配。');
        recheck(session.raw);
        const result = session.submit(command);
        if (result.ok) storage.setItem(key,result.session.raw);
        return result;
      });
    },
  };
}
