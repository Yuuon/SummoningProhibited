import {readCatalog} from './directory.mjs';
import {createSlot} from './slots.mjs';
import {fieldView} from './field.mjs';

const byId = id => document.getElementById(id);
const rowsMenu = byId('case-row'), start = byId('start'), resume = byId('resume');
const status = byId('message'), summary = byId('archive-summary');
const dialog = byId('confirm');
let slot, session, busy = false;

function confirm(title,text) {
  byId('confirm-title').textContent = title;
  byId('confirm-text').textContent = text;
  dialog.returnValue = 'cancel';
  return new Promise(resolve => {
    dialog.addEventListener('close',() => resolve(dialog.returnValue === 'confirm'),{once:true});
    dialog.showModal();
  });
}
function message(text,code = '') {
  status.textContent = text;
  status.dataset.code = code;
}
const errorCode = error => typeof error.code === 'string' ? error.code : error.name ?? 'operation-failed';
function refreshMenu() {
  const raw = slot?.read() ?? null;
  start.disabled = !slot || busy;
  resume.disabled = !slot || busy || raw === null;
  rowsMenu.disabled = busy;
  try {
    const mark = slot?.summary(raw);
    const clock = mark?.elapsed == null ? '' : ` · ${mark.elapsed} 时`;
    summary.textContent = mark ? `已存档 · 修订 ${mark.revision}${clock}` : '';
  } catch {
    summary.textContent = '本槽档案需要核验';
  }
}
async function attempt(task) {
  if (busy || !slot) return;
  busy = true;
  message('');
  try {
    refreshMenu();
    await task();
  } catch (error) {
    message(error.message,errorCode(error));
  } finally {
    busy = false;
    refreshMenu();
  }
}
const field = fieldView({confirm,execute:command => attempt(async () => {
  const result = await slot.submit(session,command);
  if (!result.ok) {
    message(result.reason.text,result.reason.code);
    return;
  }
  session = result.session;
  field.set(session,result.scene,result.scene ? null : result.message);
})});
start.addEventListener('click',() => attempt(async () => {
  const raw = slot.read();
  if (raw !== null && !await confirm('开始新调查','确认后替换当前原表行的档案。')) return;
  session = await slot.start(raw,crypto.getRandomValues(new Uint32Array(1))[0]);
  field.set(session);
}));
resume.addEventListener('click',() => attempt(async () => {
  session = await slot.resume();
  field.set(session);
}));

try {
  const directory = await readCatalog();
  const select = (id,bookmark) => {
    const row = directory.rows.get(id);
    slot = row && createSlot(row,{storage:localStorage,consumer:directory.consumer});
    session = null;
    field.clear();
    rowsMenu.value = row?.rowId ?? '';
    if (bookmark) {
      const url = new URL(location.href);
      url.search = row ? new URLSearchParams({row:row.rowId}).toString() : '';
      history.replaceState(null,'',url);
    }
    message(id && !row ? '原表行不在此固定目录中。' : '',id && !row ? 'unknown-row' : '');
    refreshMenu();
  };
  for (const row of directory.rows.values()) {
    rowsMenu.append(new Option(`${row.displayTitle} · ${row.rowId} · ${row.cells}`,row.rowId));
  }
  rowsMenu.addEventListener('change',() => select(rowsMenu.value,true));
  const params = new URL(location.href).searchParams;
  if (params.size && (params.size !== 1 || !params.has('row'))) {
    rowsMenu.disabled = false;
    message('书签参数无效。','unknown-row');
  } else select(params.get('row') ?? '',false);
} catch (error) {
  message(error.message,errorCode(error));
}
