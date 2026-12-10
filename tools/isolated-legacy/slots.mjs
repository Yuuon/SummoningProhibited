import {fixedBindingKey} from '../fixed-case/consumer-core.mjs';
import {parseSnapshot} from '../../dist/v1-save-json.mjs';
import {withV03SlotLock} from '../../dist/v03-storage.mjs';
import {failure} from './directory.mjs';
import {catalogVersion,manifestSha256,sourceIndexSha256} from './pins.mjs';

export function slotKey(row) {
  return 'summoning-legacy-isolated:'+catalogVersion+':'+manifestSha256+':'+sourceIndexSha256+':'+
    row.rowId+':'+fixedBindingKey(row.binding);
}

export function createSlot(row,{storage,consumer,locks}) {
  const key = slotKey(row);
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
        const session = await (await consumer()).createRun(row.binding,seed);
        recheck(expected);
        storage.setItem(key,session.raw);
        return session;
      });
    },
    resume() {
      return locked(async () => {
        const raw = read();
        if (raw === null) throw failure('missing-save','本槽没有可继续的档案。');
        unpack(raw);
        const session = await (await consumer()).loadSave(raw);
        recheck(raw);
        return session;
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
