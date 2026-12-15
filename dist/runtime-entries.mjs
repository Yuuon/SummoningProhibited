import catalog from './cases/catalog.json' with {type:'json'};
import {catalogSession,catalogSaveKey,validateCatalogPack,prototypeRuntimeSession,reformRuntimeSessionForProfile,expeditionSessions,
  desireRuntimeSession,justiceDesireSession,campaignRuntimeSessionForProfile} from './v04-shared-runtime-sessions.mjs';
import {prototypeSourceKey} from './v1-field-data.mjs';
import {saveKeyForProfile} from './game.mjs';
import {saveKeyForExpedition} from './v03-adapter.mjs';
import {saveKeyForDesire,saveKeyForV04Expedition,saveKeyForV04Campaign} from './v04-route.mjs';

function entry(selector,label,sourceKey,session,options={}) {
  return Object.freeze({selector,label,sourceKey,session,...options});
}
const profiles = {wary:'多疑',justice:'正义感',indecisive:'没主见','self-interested':'利己'};
export const roomEntry = Object.freeze({room:true,label:'自己的房间',saveKey:'summoning-prototype-runtime:room'});
const poolPreviewEntry = Object.freeze({room:true,poolPreview:true,selector:'trial=script-pool',label:'随机五关试玩',
  saveKey:'summoning-prototype-runtime:room:script-pool-preview'});
const prototype = entry('', '钟楼与渡口',prototypeSourceKey,prototypeRuntimeSession,{alternate:true});

export function poolTrialEntryFor(url) {
  return url.pathname === '/sp/' || isLocalPreview(url) ? poolPreviewEntry : null;
}

const isLocalPreview = url => ['localhost','127.0.0.1','[::1]'].includes(url.hostname) &&
  ['/', '/index.html'].includes(url.pathname);

function catalogAliases(aliases) {
  if (!Array.isArray(aliases)) return [];
  return [...new Set(aliases.filter(alias => typeof alias === 'string' &&
    /^[a-z0-9-]+=[a-z0-9-]+$/.test(alias) && !/^(case|runtime-preview)=/.test(alias) &&
    alias!==poolPreviewEntry.selector))];
}

// The catalog is data. Only the selected case needs its pack and executor.
export function catalogEntriesFor(rows) {
  if (!Array.isArray(rows)) return [];
  const seen = new Set(), duplicates = new Set();
  for (const row of rows) {
    if (seen.has(row?.id)) duplicates.add(row?.id);
    seen.add(row?.id);
  }
  return rows.filter(row => !row?.roundOnly && !row?.binding && !row?.localPreview &&
    typeof row?.id === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(row.id) &&
    !duplicates.has(row.id) && typeof row.label === 'string' && row.label.trim())
    .map(({id,label,aliases}) => Object.freeze({
      id,label,selector:'case='+id,saveKey:catalogSaveKey(id),
      aliases:Object.freeze(catalogAliases(aliases)),
    }));
}

// Room-only bindings never become single-case selectors, aliases or save owners.
export function localRoomRows(config) {
  if (typeof location==='undefined' || location.protocol!=='http:' || !isLocalPreview(new URL(location.href)))
    throw new TypeError('现场房间配置仅限本机。');
  return Object.keys(config.cases).map(id=>{
    const matches=catalog.filter(row=>row?.id===id);
    const row=matches[0];
    if (matches.length!==1 || row.localPreview!==true || row.roundOnly!==true ||
        row.binding?.caseId!==id || row.binding.path!=='cases/'+id+'.json' ||
        !row.round || row.round.enabled===false || row.round.scriptId!==config.cases[id]?.scriptId)
      throw new TypeError('现场房间案包未登记。');
    return row;
  });
}

export async function readCatalogPack(id) {
  if (!catalogEntriesFor(catalog).some(row=>row.id===id)) throw new TypeError('案包未登记。');
  const {default:pack}=await import('./cases/'+id+'.json',{with:{type:'json'}});
  if (pack.id!==id) throw new TypeError('案包标识与目录不符。');
  validateCatalogPack(pack);
  return pack;
}
export async function loadRegisteredEntry(item) {
  if (!item || item.session) return item;
  if (item.room) {
    const {roomSession} = await import('./run-session.mjs');
    const session=await roomSession({preview:item.poolPreview,saveKey:item.saveKey});
    return {...item,session,...(session.fieldRound?{fieldRound:true}:{})};
  }
  const pack=await readCatalogPack(item.id);
  return {...item,session:catalogSession(pack)};
}

export const entries = Object.freeze([
  prototype,
  ...['justice','wary'].map(p => entry('reform='+p,'改革 · '+profiles[p],saveKeyForProfile(p),
    reformRuntimeSessionForProfile(p))),
  ...expeditionSessions.map(s => {
    const sourceKey = saveKeyForExpedition(s.profile);
    return entry('expedition='+s.profile,'征战 · '+profiles[s.profile],sourceKey ?? saveKeyForV04Expedition(s.profile),
      s);
  }),
  ...[justiceDesireSession,desireRuntimeSession].map(s => entry('desire='+s.profile,'欲望 · '+profiles[s.profile],
    saveKeyForDesire(s.profile),s)),
  ...['justice','wary'].map(p => entry('campaign='+p,'四案出征 · '+profiles[p],saveKeyForV04Campaign(p),
    campaignRuntimeSessionForProfile(p),{campaign:true})),
  ...catalogEntriesFor(catalog),
]);
export const saveEntries = [roomEntry,poolPreviewEntry,...entries];
export const entrySaveKey = item => item.saveKey ?? item.session.saveKey;

// A fragment provides a menu link to the content historically selected by a bare URL.
export function resolveEntry(url,defaultEntry=null) {
  const params = new URLSearchParams(url.search);
  const localPreview = isLocalPreview(url);
  if (!url.hash && params.size === 1) {
    const poolTrial = poolTrialEntryFor(url);
    if (poolTrial && params.toString() === poolTrial.selector) return {entry:poolTrial};
    if (localPreview && params.get('runtime-preview') === 'script-pool') return {entry:poolPreviewEntry};
  }
  const preview = localPreview && params.getAll('runtime-preview').length === 1 && params.get('runtime-preview') === 'shared';
  if (preview) params.delete('runtime-preview');
  if (!params.size) return {entry:preview || url.hash === '#prototype' ? prototype : url.hash === '#trials' ? null : defaultEntry};
  if (params.size === 1 && url.hash !== '#prototype') {
    const selector = params.toString();
    const direct = entries.find(item => item.selector === selector);
    if (direct) return {entry:direct};
    const matches = entries.filter(item => item.aliases?.includes(selector));
    if (matches.length === 1) return {entry:matches[0]};
  }
  return {entry:null,error:'入口参数无效或重复，请返回主菜单选择案件。'};
}
export function entryURL(location,item) {
  const url = new URL(location.href);
  if (item?.poolPreview && !poolTrialEntryFor(url)) url.pathname='/sp/';
  url.search = item?.poolPreview && isLocalPreview(url) ? 'runtime-preview=script-pool' : item?.selector ?? '';
  url.hash = item?.alternate ? 'prototype' : item ? '' : 'trials';
  return url.href;
}
