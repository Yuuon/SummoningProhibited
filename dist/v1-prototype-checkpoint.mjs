import {createRun,dispatchResult,loadSave} from './game.mjs';
import {clock,prototypeSourceKey} from './v1-field-data.mjs';
import {parseSnapshot} from './v1-save-json.mjs';
import {sameJSON} from './v03-engine.mjs';

const fail = code => ({ok:false,code});
function action(s,id) {
  if (!s) return null;
  const result = dispatchResult(s,typeof id === 'string' ? {type:'act',id} : id);
  return result.ok ? result.state : null;
}

// Prove one family of handoffs. Each required acquisition is performed once,
// with a single office round trip for the key. The original outcome binds the
// cost of the whole duel and the final action. A tower detour without an echo
// costs at least two additional hours. Never persist a witness as player history.
function matchesInjuredHandoff(source,initial) {
  if (source.caseIndex !== 0 || source.phase !== 'resupply' || source.fights !== 1 ||
      source.health >= initial.health || !sameJSON(source.items,['clamp','key'])) return false;
  const registerAt = source.seed % 2 ? 'square' : 'office';
  const sites = {register:[registerAt,'inspect-register'],note:['office','inspect-note'],
    official:['square','talk-official'],wish:['square','talk-miya'],badge:['square','talk-ino'],
    echo:['tower','scan-echo'],match:['square','compare-miya'],mismatch:['square','compare-ino']};
  if (source.evidence.length > Object.keys(sites).length || new Set(source.evidence).size !== source.evidence.length ||
      !source.evidence.every(id => Object.hasOwn(sites,id))) return false;
  // With no tower proof use only the minimum-cost office visit. More travel
  // could mask an unrecorded tower visit, even if a matching witness exists.
  const towerProved = source.evidence.includes('echo');
  const maxPresses = source.evidence.includes('official') ? Math.floor(Math.min(source.exposure,initial.time-source.time)/2) : 0;
  for (let presses=0;presses<=maxPresses;presses++) {
    let s = initial, officeTrips = 0;
    function go(place) {
      if (!s || s.area === place) return;
      if (s.area !== 'square') s = action(s,'go-square');
      if (place !== 'square') s = action(s,'go-'+place);
      if (s && place === 'office') {
        officeTrips++;
        if (!s.items.includes('key')) s = action(s,'take-key');
      }
    }
    for (const id of source.evidence) {
      const [place,collect] = sites[id];
      go(place);
      s = action(s,presses && id === 'official' ? 'press' : collect);
    }
    if (!s) continue;
    if (!s.items.includes('key')) go('office');
    go('square');
    if (!s || (!towerProved && officeTrips !== 1)) continue;
    for (let i=1;i<presses;i++) s = action(s,'press');
    if (!s) continue;
    const evidenceId = s.evidence.find(id => clock.proof.includes(id));
    s = action(s,{type:'identify',suspectId:clock.truth,evidenceId});
    s = action(s,'fight');
    if (s?.phase !== 'combat') continue;
    while (s?.phase === 'combat') s = action(s,'roll');
    if (s?.phase !== 'explore') continue;
    for (const id of ['ideal','compromise','forced']) {
      const end = action(s,id);
      if (end?.phase !== 'resupply') continue;
      const spare = end.time-source.time;
      if (spare < 0 || (!towerProved && spare >= 2)) continue;
      let ready = s;
      for (let i=0;i<spare;i++) ready = action(ready,'wait');
      if (sameJSON(action(ready,id),source)) return true;
    }
  }
  return false;
}

export function provePrototypeCheckpoint(checkpoint) {
  if (!checkpoint || !sameJSON(Object.keys(checkpoint).sort(),['homeMode','rawSave','saveKey']) ||
      checkpoint.saveKey !== prototypeSourceKey) return fail('sourceSlotMismatch');
  if (![null,'idle','saved'].includes(checkpoint.homeMode)) return fail('unsupportedHomeMode');
  const parsed = parseSnapshot(checkpoint.rawSave);
  if (!parsed.ok) return parsed;
  const source = parsed.value;
  if (!loadSave(checkpoint.rawSave)) return fail('unreadableSource');
  if (Object.hasOwn(source,'reform')) return fail('sourceProfileMismatch');
  const initial = createRun(source.seed,source.wallet);
  if (sameJSON(initial,source)) return {ok:true,opening:source};
  if (matchesInjuredHandoff(source,initial)) return {ok:true,anchor:source,profile:'prototype'};
  return fail('unprovenCheckpoint');
}
