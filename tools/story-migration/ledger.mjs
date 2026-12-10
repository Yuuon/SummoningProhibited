import {readFile,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {digest,sha256} from './producer.mjs';

const candidateName = name => typeof name === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*-pack\.json$/.test(name);
const hash = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
const statusNames = ['isolated-candidate','running-reference','forced-pending','group-deferred'];
const rowKey = (template,row) => template+'.r'+String(row).padStart(2,'0');

function indexedRows(markdown,heading,endHeading) {
  let template;
  const result = [];
  for (const line of markdown.split(/\r?\n/)) {
    if (endHeading && line === endHeading) break;
    if (line.startsWith(heading+' ')) template = line.slice(heading.length+1).trim();
    const match = /^\|\s*(\d+)\s*\|/.exec(line);
    if (match && template) result.push({template,row:Number(match[1]),line});
  }
  return result;
}

function coverageStatus(line) {
  if (line.includes('| 旧稿 |')) return 'running-reference';
  if (line.includes('| 仅文案 |')) return 'group-deferred';
  return line.includes('仅强制送还') ? 'forced-pending' : 'isolated-candidate';
}

function coordinates(columns,row) {
  const [first,last] = columns.split(':');
  return first+row+':'+last+row;
}

function columnNumber(label) {
  return [...label].reduce((n,char)=>26*n+char.charCodeAt(0)-64,0);
}

export async function auditLedger({ledger,outlineBytes,candidateRoot}) {
  const diagnostics = [];
  const issue = (code,at,details={}) => diagnostics.push({code,at,...details});
  if (ledger?.schema !== 1 || !Array.isArray(ledger.templates) || !ledger.rows ||
      !Array.isArray(ledger.outsideTable?.references) || ledger.outsideTable?.chaos?.status !== 'outside-original-table') {
    return {diagnostics:[{code:'invalid-ledger',at:'/'}]};
  }
  if (sha256(outlineBytes) !== ledger.outline?.sha256) issue('outline-digest-mismatch','/outline');
  const byTitle = new Map(), templateIds = new Set();
  for (const [i,t] of ledger.templates.entries()) {
    const columns = /^([A-Z]+):([A-Z]+)$/.exec(t?.columns);
    if (!t?.id || !t.title || !columns || columnNumber(columns[2])-columnNumber(columns[1]) !== 6 ||
        !['standard','abnormal','group'].includes(t.domain) || byTitle.has(t.title) || templateIds.has(t.id)) {
      issue('invalid-template','/templates/'+i);
      continue;
    }
    byTitle.set(t.title,t);
    templateIds.add(t.id);
  }
  const counts = Object.fromEntries(statusNames.map(name=>[name,0]));
  const rows = [], seenRows = new Set(), byFile = new Map(), candidateIds = new Set();
  let agreementCount = 0;
  for (const entry of indexedRows(outlineBytes.toString(),'###','## 节点详细')) {
    const template = byTitle.get(entry.template);
    if (!template) {
      issue('unmapped-outline-template','/templates',{template:entry.template,row:entry.row});
      continue;
    }
    const key = rowKey(template.id,entry.row), at = '/rows/'+key;
    if (seenRows.has(key)) issue('duplicate-outline-row',at);
    seenRows.add(key);
    const record = ledger.rows[key];
    if (!statusNames.includes(record?.status) ||
        (template.domain === 'group') !== (record?.status === 'group-deferred')) {
      issue('missing-or-invalid-row-status',at);
      continue;
    }
    counts[record.status]++;
    rows.push({...record,id:key,template:template.title,row:entry.row,cells:coordinates(template.columns,entry.row)});
    const candidate = record.candidate;
    if (record.status !== 'isolated-candidate') {
      if (candidate !== undefined) issue('unexpected-candidate',at);
      if (record.status === 'running-reference' && !record.references?.length) issue('missing-runtime-reference',at);
      continue;
    }
    if (!candidateName(candidate?.file) || !hash(candidate.sha256) || !candidate.id || !candidate.version ||
        !Array.isArray(candidate.agreements) || !candidate.agreements.length ||
        new Set(candidate.agreements).size !== candidate.agreements.length ||
        byFile.has(candidate.file) || candidateIds.has(candidate.id)) {
      issue('missing-or-duplicate-candidate',at);
      continue;
    }
    byFile.set(candidate.file,{candidate,at});
    candidateIds.add(candidate.id);
    agreementCount += candidate.agreements.length;
  }
  for (const key of Object.keys(ledger.rows)) {
    if (!seenRows.has(key)) issue('row-not-in-outline','/rows/'+key);
  }

  if (candidateRoot) {
    const records = await Promise.all(['COVERAGE.md','SOURCE-NOTES.md','RUNNING-REFERENCES.md','candidate-data/README.md']
      .map(async path => [path,await readFile(join(candidateRoot,path))]));
    for (const [path,bytes] of records) {
      if (sha256(bytes) !== ledger.candidateEvidence?.[path]) issue('candidate-evidence-digest-mismatch',path);
    }
    const coverage = new Map();
    for (const entry of indexedRows(records[0][1].toString(),'##')) {
      const template = byTitle.get(entry.template);
      const key = template && rowKey(template.id,entry.row);
      if (!key || !seenRows.has(key) || coverage.has(key)) {
        issue('unmatched-coverage-row','COVERAGE.md',{template:entry.template,row:entry.row});
      } else coverage.set(key,coverageStatus(entry.line));
    }
    for (const {id,status} of rows) {
      if (coverage.get(id) !== status) issue('coverage-status-mismatch','/rows/'+id,{coverage:coverage.get(id)??null});
    }
    const candidateDir = join(candidateRoot,'candidate-data');
    const actual = (await readdir(candidateDir,{withFileTypes:true}))
      .filter(entry=>entry.isFile() && candidateName(entry.name)).map(entry=>entry.name).sort();
    for (const file of actual) if (!byFile.has(file)) issue('unmapped-candidate',file);
    const files = new Set(actual);
    for (const [file,{candidate,at}] of byFile) {
      if (!files.has(file)) {
        issue('missing-candidate',at,{file});
        continue;
      }
      const bytes = await readFile(join(candidateDir,file));
      if (sha256(bytes) !== candidate.sha256) {
        issue('candidate-digest-mismatch',at,{file});
        continue;
      }
      let pack;
      try { pack = JSON.parse(bytes); }
      catch { issue('invalid-candidate-json',at,{file}); continue; }
      if (pack?.id !== candidate.id || pack?.version !== candidate.version || !Array.isArray(pack.actions) ||
          pack.world !== undefined ||
          digest(Object.keys(pack.fieldNegotiation?.agreements??{}).sort()) !== digest(candidate.agreements)) {
        issue('candidate-contract-mismatch',at,{file});
      }
    }
  }

  return {diagnostics,sourceDigest:sha256(outlineBytes),summary:{
    originalRows:seenRows.size, nonGroupRows:rows.length-counts['group-deferred'],counts,
    isolatedAgreements:agreementCount, externalCandidatesChecked:Boolean(candidateRoot),
    chaos:ledger.outsideTable.chaos,
  },rows,outsideTable:ledger.outsideTable};
}
