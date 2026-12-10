import {createHash} from 'node:crypto';
import {catalogSession} from '../../dist/v04-shared-runtime-sessions.mjs';
import {resolveEntry} from '../../dist/runtime-entries.mjs';

export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const sorted = value => Array.isArray(value) ? value.map(sorted) : object(value)
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key,sorted(value[key])])) : value;
export const json = value => JSON.stringify(sorted(value),null,2)+'\n';
export const digest = value => sha256(json(value));

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = value => typeof value === 'string' && Boolean(value.trim());
const hash = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
const slug = value => typeof value === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
const array = value => Array.isArray(value) ? value : [];
const own = (value,key) => Object.hasOwn(value??{},key);
const escapePointer = value => value.replaceAll('~','~0').replaceAll('/','~1');

const storySections = ['nodes','notices','endings'];
const predicates = ['event','target','outcome','basis','facts'];
const events = {
  moved:[], observed:['open','closed','verified'], talked:[], focused:[], identified:['confirmed','unverified'],
  persuaded:['consented','yielded','refused'], confronted:[], secured:['controlled','resisted'],
  withdrawn:[], operated:[], waited:[], used:[], returned:[],
};
const layoutFields = {
  nodes:['x','y','image','shortLabel'],
  entities:['u','v','portraitKind'],
  links:['u','v'],
  inventory:['x','y','visual'],
};
const worldPackKeys = ['id','configId','version','profile','title','regionId','timeLimit','start',
  'settlement','nodes','evaluation','world','story','legacySave'];
const worldRowKeys = {
  entities:['id','at','kind','label','confirmedLabel','portraitKind','u','v','records','testimony','reading',
    'stable','operator','window','summoned','willingness','resolve','resistance','concerns','offer'],
  facts:['id','kind','source','sourceLabel','label','text','identifies','bearing'],
  links:['id','from','to','cost','u','v'],
  inventory:['id','label','visual','medium','uses','x','y'],
  returnSites:['at','passage','policy'],
};

function splitPack(pack) {
  const {story,...rules} = structuredClone(pack);
  const layout = {};
  const descriptions = {};
  for (const [section,fields] of Object.entries(layoutFields)) {
    const entries = section === 'nodes' ? rules.nodes : rules.world[section];
    layout[section] = Object.fromEntries(entries.map(entry => {
      const visual = {};
      for (const key of fields) {
        if (own(entry,key)) {
          visual[key] = entry[key];
          delete entry[key];
        }
      }
      if (section === 'nodes' && own(entry,'description')) {
        descriptions[entry.id] = entry.description;
        delete entry.description;
      }
      return [entry.id,visual];
    }));
  }
  return {rules,story:{story,descriptions},layout};
}

function assemble({rules,story,layout}) {
  const pack = structuredClone(rules);
  if (story.story !== undefined) pack.story = story.story;
  for (const section of Object.keys(layout)) {
    const entries = section === 'nodes' ? pack.nodes : pack.world[section];
    for (const entry of entries) Object.assign(entry,layout[section][entry.id]);
  }
  for (const node of pack.nodes) {
    if (own(story.descriptions,node.id)) node.description = story.descriptions[node.id];
  }
  return pack;
}

function coveredBy(earlier,later) {
  return ['event','target','outcome','basis'].every(key => earlier[key] === undefined || earlier[key] === later[key]) &&
    array(earlier.facts).every(id => array(later.facts).includes(id));
}

function checkReferences(pack,issue) {
  const ids = rows => new Set(array(rows).map(row=>row?.id));
  const places = ids(pack.nodes), facts = ids(pack.world.facts), entities = ids(pack.world.entities);
  const fixedFields = (record,keys,path) => {
    if (!object(record)) return;
    for (const field of Object.keys(record)) {
      if (!keys.includes(field)) issue('structure','unsupported-world-field',path+'/'+escapePointer(field));
    }
  };
  for (const [name,keys] of Object.entries(worldRowKeys)) {
    array(pack.world[name]).forEach((row,i)=>fixedFields(row,keys,'/world/'+name+'/'+i));
  }
  const ref = (id,path,pool) => {
    if (!pool.has(id)) issue('structure','dangling-reference',path,{reference:id??null});
  };
  const refs = (list,path,pool) => array(list).forEach((id,i)=>ref(id,path+'/'+i,pool));
  ref(pack.start,'/start',places);
  ref(pack.settlement,'/settlement',places);
  array(pack.world.links).forEach((link,i)=>{
    ref(link?.from,'/world/links/'+i+'/from',places);
    ref(link?.to,'/world/links/'+i+'/to',places);
  });
  array(pack.world.entities).forEach((entity,i)=>{
    const path = '/world/entities/'+i;
    fixedFields(entity?.reading,['medium','records'],path+'/reading');
    fixedFields(entity?.offer,['topic','threshold','fact'],path+'/offer');
    ref(entity?.at,path+'/at',places);
    if (entity?.kind === 'gate') ref(entity.operator,path+'/operator',entities);
    if (entity?.offer) ref(entity.offer.fact,path+'/offer/fact',facts);
    refs(entity?.records,path+'/records',facts);
    refs(entity?.testimony,path+'/testimony',facts);
    refs(entity?.reading?.records,path+'/reading/records',facts);
  });
  array(pack.world.facts).forEach((fact,i)=>{
    fixedFields(fact?.bearing,['topic','weight'],'/world/facts/'+i+'/bearing');
    if (own(fact,'identifies')) ref(fact.identifies,'/world/facts/'+i+'/identifies',entities);
  });
  array(pack.world.returnSites).forEach((site,i)=>{
    ref(site?.at,'/world/returnSites/'+i+'/at',places);
    ref(site?.passage,'/world/returnSites/'+i+'/passage',entities);
  });
  fixedFields(pack.evaluation,['ordinary','optimal','parTime','timeWeight','best'],'/evaluation');
  fixedFields(pack.evaluation?.best,['basis','facts'],'/evaluation/best');
  refs(pack.evaluation?.best?.facts,'/evaluation/best/facts',facts);

  const spoken = [];
  for (const section of storySections) {
    const prior = [];
    array(pack.story?.[section]).forEach((branch,i)=>{
      const path = '/story/'+section+'/'+i, when = branch?.when;
      if (!object(when)) {
        issue('structure','invalid-condition',path+'/when');
        return;
      }
      for (const key of Object.keys(when)) {
        if (!predicates.includes(key)) issue('structure','unknown-predicate',path+'/when/'+escapePointer(key));
      }
      const knownEvent = typeof when.event === 'string' && own(events,when.event);
      if (!knownEvent) issue('structure','unknown-event',path+'/when/event',{event:when.event??null});
      if (own(when,'outcome') && !(knownEvent && events[when.event].includes(when.outcome))) {
        issue('structure','unsupported-outcome',path+'/when/outcome',{outcome:when.outcome});
      }
      if (own(when,'basis') && (when.event !== 'returned' || !['voluntary','controlled'].includes(when.basis))) {
        issue('structure','unsupported-basis',path+'/when/basis');
      }
      if (own(when,'target')) {
        if (when.event === 'moved') issue('structure','unsupported-movement-target',path+'/when/target');
        else ref(when.target,path+'/when/target',entities);
      }
      if (own(when,'facts') && !Array.isArray(when.facts)) issue('structure','invalid-fact-predicate',path+'/when/facts');
      else refs(when.facts,path+'/when/facts',facts);
      array(branch.lines).forEach((line,j)=>{
        if (own(line,'speaker')) ref(line.speaker,path+'/lines/'+j+'/speaker',entities);
      });

      // Notices for talk are only used when no dialogue scene matched.
      const eligible = section === 'notices' && when.event === 'talked' ? [...spoken,...prior] : prior;
      const blocker = eligible.find(entry => coveredBy(entry.when,when));
      if (blocker) issue('structure','shadowed-branch',path,{shadowedBy:blocker.path});
      prior.push({path,when});
      if (section === 'nodes' && when.event === 'talked') spoken.push({path,when});
    });
  }
}

export function compileExploration({sourceBytes,request,approvals}) {
  const source = request?.source, route = request?.route, selection = request?.selection;
  const rootNode = selection?.rootNode ?? null, bindings = new Map(), branchIds = new Set();
  const diagnostics = [];
  const issue = (kind,code,path,detail={}) => {
    const owner = [...bindings].find(([key])=>path === key || path.startsWith(key+'/'))?.[1];
    diagnostics.push({kind,code,path,volume:source?.volume??null,version:source?.version??null,
      node:owner?.node??rootNode,...(owner ? {branch:owner.id} : {}),...detail});
  };
  let input;
  try {
    input = JSON.parse(sourceBytes.toString());
  } catch {
    issue('structure','invalid-json','');
  }
  if (!object(request) || request.schema !== 1 || !object(source) || !text(source.volume) ||
      !text(source.version) || !hash(source.sha256) || !['runtime-reference','reviewed-volume'].includes(source.kind)) {
    issue('source','invalid-source','/source');
  }
  const inputSha256 = typeof sourceBytes === 'string' || Buffer.isBuffer(sourceBytes) ? sha256(sourceBytes) : null;
  if (source?.sha256 !== inputSha256) issue('source','source-digest-mismatch','/source/sha256',{actual:inputSha256});
  if (!(request?.origin === null || (text(request?.origin?.row) &&
      /^[A-Z]+\d+:[A-Z]+\d+$/.test(request.origin.cells)))) {
    issue('source','invalid-origin','/origin');
  }

  if (!text(rootNode) || !Array.isArray(selection?.branches)) issue('source','missing-source-node','/selection');
  for (const [index,branch] of array(selection?.branches).entries()) {
    if (!/^\/story\/(nodes|notices|endings)\/(?:0|[1-9]\d*)$/.test(branch?.path??'') ||
        !slug(branch.id) || !text(branch.node) || bindings.has(branch.path) || branchIds.has(branch.id)) {
      issue('source','invalid-branch-binding','/selection/branches/'+index);
      continue;
    }
    branchIds.add(branch.id);
    bindings.set(branch.path,{id:branch.id,node:branch.node});
  }
  for (const section of storySections) {
    array(input?.story?.[section]).forEach((_,i)=>{
      const path = '/story/'+section+'/'+i;
      if (!bindings.has(path)) issue('source','missing-source-node',path);
    });
  }
  for (const path of bindings.keys()) {
    const [, ,section,index] = path.split('/');
    if (!own(input?.story?.[section],index)) issue('source','unused-branch-binding',path);
  }

  const isWorld = object(input?.world) && Array.isArray(input?.nodes);
  if (!object(input) || !isWorld || own(input,'actions')) {
    issue('structure','unsupported-pack','/world');
  } else {
    for (const key of Object.keys(input)) {
      if (!worldPackKeys.includes(key)) issue('structure','unsupported-pack-field','/'+escapePointer(key));
    }
    checkReferences(input,issue);
  }
  if (route?.mode !== 'local-preview' || !slug(input?.id) || route.selector !== 'case='+input.id) {
    issue('route','unsupported-target','/route',{target:route??null});
  } else if (source?.kind === 'runtime-reference' &&
      !resolveEntry(new URL('http://127.0.0.1/?'+route.selector)).entry?.localPreview) {
    issue('route','unregistered-comparison-target','/route',{target:route});
  }

  const scope = {source,origin:request?.origin,route,selection};
  const scopeSha256 = digest(scope);
  const permissions = array(approvals?.grants).filter(grant => text(grant?.id) && grant.id === request?.approval);
  const grant = permissions.length === 1 && permissions[0];
  const kind = source?.kind === 'runtime-reference' ? 'comparison' : 'human-approved';
  if (approvals?.schema !== 1 || !grant || grant.kind !== kind || !text(grant.decision) ||
      json(grant.route) !== json(route)) {
    issue('approval','unapproved-target','/route',{target:route??null,approval:request?.approval??null});
  } else if (grant.scopeSha256 !== scopeSha256) {
    issue('approval','unapproved-source-scope','/selection',{approval:grant.id,scopeSha256});
  }
  if (isWorld && !diagnostics.some(d=>d.kind==='structure')) {
    try { catalogSession(input); }
    catch (error) { issue('structure','consumer-rejected','',{message:error.message}); }
  }

  const provenance = {schema:1,source,origin:request?.origin,route,rootNode,inputSha256,
    approval:grant||null,scopeSha256,caseId:input?.id??null,configId:input?.configId??null,
    packVersion:input?.version??null,
    branches:[...bindings].map(([path,binding])=>({...binding,path}))};
  if (diagnostics.length) return {diagnostics,provenance};
  const parts = splitPack(input), pack = assemble(parts);
  return {diagnostics,provenance,...parts,pack};
}
