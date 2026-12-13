import {readCatalog,readPartialCatalog,readInteractions} from './directory.mjs';
import {createSlot,createPartialSlot} from './slots.mjs';
import {fieldView} from './field.mjs';

const byId = id => document.getElementById(id);
const rowsMenu = byId('case-row'), start = byId('start'), resume = byId('resume');
const status = byId('message'), summary = byId('archive-summary');
const dialog = byId('confirm');
const interactions=location.pathname==='/unified/interactions/';
const partial=location.pathname==='/unified/partial/';
const selector=partial?'case':'row';
let slot, session, busy = false;
let seed=7;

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
    summary.textContent = mark ? `已存档 · 修订 ${mark.revision} · ${mark.elapsed} 时` : '';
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
  if (raw !== null && !await confirm('开始新调查',partial?'确认后替换当前局部参照档案。':'确认后替换当前原表行的档案。')) return;
  session = await slot.start(raw,seed);
  field.clear();
  field.set(session);
}));
resume.addEventListener('click',() => attempt(async () => {
  session = await slot.resume();
  field.clear();
  field.set(session);
}));

try {
  const directory = partial?await readPartialCatalog():interactions?await readInteractions():await readCatalog();
  if(interactions) document.querySelector('h1').textContent=document.title='现场交互试点';
  const entries=partial?directory.cases:directory.rows;
  const openSlot=partial?createPartialSlot:createSlot;
  if(partial) {
    document.title='统一隔离局部参照';
    document.querySelector('h1').textContent=document.title;
    document.querySelector('label[for="case-row"]').textContent='局部参照';
    rowsMenu.options[0].text='选择局部参照';
  }
  const select = (id,bookmark) => {
    const row = entries.get(id);
    slot = row && openSlot(row,{storage:localStorage,consumer:directory.consumer});
    seed = row?.seed ?? 7;
    session = null;
    field.clear();
    rowsMenu.value = row ? id : '';
    if (bookmark) {
      const url = new URL(location.href);
      url.search = row ? new URLSearchParams({[selector]:id}).toString() : '';
      history.replaceState(null,'',url);
    }
    message(id && !row ? (partial?'局部参照不在此固定清单中。':'原表行不在此固定目录中。') : '',
      id && !row ? (partial?'unknown-reference':'unknown-row') : '');
    refreshMenu();
  };
  for (const [id,row] of entries) {
    rowsMenu.append(new Option(`${row.displayTitle} · ${row.rowId} · ${row.cells}`,id));
  }
  rowsMenu.addEventListener('change',() => select(rowsMenu.value,true));
  const params = new URL(location.href).searchParams;
  if (params.size && (params.size !== 1 || !params.has(selector))) {
    rowsMenu.disabled = false;
    message('书签参数无效。',partial?'unknown-reference':'unknown-row');
  } else select(params.get(selector) ?? '',false);
} catch (error) {
  message(error.message,errorCode(error));
}
