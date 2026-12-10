import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {json,sha256} from '../story-migration/producer.mjs';
import {loadInputs,preflight} from './preflight.mjs';

const designPath = new URL('../../docs/story-migration/bulk-preflight-design.json',import.meta.url);
const readJson = async path => JSON.parse(await readFile(path,'utf8'));
const groupNames = {
  natural:'自然表达',
  'rights-handoff':'待核 · 权益或交接',
  'presence-evacuation':'待核 · 到场或撤离',
  'accountability-execution':'待核 · 公示问责或执行',
  deferred:'暂缓',
};
const cell = value => String(value).replaceAll('|','&#124;').replace(/\r?\n/g,' ');
const ids = facts => facts?.map(fact => fact.id).join('、') || '—';

function checklist(report) {
  const lines = [
    '# P1 新 world 能力人审清单',
    '',
    `旧来源校验 ${report.summary.verifiedLegacyCandidates} 包，P1 逐行预检 ${report.summary.reviewedRows} 包。`,
    '',
    `映射 \`${report.fingerprints.mappingVersion}\`，SHA-256 \`${report.fingerprints.mappingSha256}\`。`,
    `能力版本 \`${report.fingerprints.capability?.version}\`，基线 \`${report.fingerprints.capability?.baselineCommit}\`。`,
    '',
    '源动作宣称的后果、旧见证等级和下一步编译门槛见下表。材料、条件、得证出处及逐节点指针详见 [preflight.json](preflight.json)。',
    '',
  ];
  for (const [group,label] of Object.entries(groupNames)) {
    const rows = report.rows.filter(row => row.consumer.group === group);
    lines.push(`## ${label}（${rows.length}）`,'',
      '| 原表行 | 本人及归还现场 | 源动作和材料或事实 | 源条件 | 消费者候选及待核项 | B1 证据 |',
      '| --- | --- | --- | --- | --- | --- |');
    for (const row of rows) {
      const checks = row.consumer.proposedChecks;
      const effects = checks.length ? checks.map(check => {
        const materials = check.materials.join('、') || '—';
        return `\`${check.pointer}\` ${check.action}，呈交 ${materials}，前置 ${check.requires.join('、') || '—'} → ${check.resultFact}`;
      }) : row.sourceClaim.checkpoints.map(action =>
        `\`${action.pointer}\` ${action.label} → ${action.grant?.id ?? '—'}`);
      const protocol = [row.protocol.agreement.action?.id,...row.protocol.refusal.map(action => action.id)];
      const gates = [...new Set([...row.sourceClaim.checkpoints,
        ...row.nodes.actions.filter(action => protocol.includes(action.id) || checks.some(check => check.action === action.id))])].map(action => {
        const when = action.conditions;
        return `${action.id}（${action.at}/${action.target}，${action.cost} 时，须 ${ids(when.requires)}，显 ${ids(when.visibleIf)}，排 ${ids(when.excludes)}${when.completedAction ? '，已开谈' : ''}）`;
      });
      const evidence = row.existingB1Evidence;
      const source = evidence.history.map(route => route.source.file+':'+route.source.line).join('、');
      const recipient = row.protocol.field;
      lines.push('| '+[
        `\`${row.rowId}\` ${row.cells}`,recipient.position+'/'+recipient.targetId,effects.join('<br>'),
        gates.join('<br>'),[row.review.compileGate,...row.consumer.capabilities,...row.review.missing].join('、'),
        [evidence.grade,source,evidence.astraB1Observation?.section].filter(Boolean).join(' · '),
      ].map(cell).join(' | ')+' |');
    }
    lines.push('');
  }
  if (report.diagnostics.length) {
    lines.push('## 阻断项','',...report.diagnostics.map(item =>
      `- ${item.rowId ?? '批次'} \`${item.pointer}\` ${item.code}`),'');
  }
  return lines.join('\n')+'\n';
}

async function main([ledgerPath,outlinePath,candidateRoot,out,archivePath,...extra]) {
  if (!out || extra.length) {
    throw new Error('Usage: cli.mjs LEDGER OUTLINE STORY_DRAFTS NEW_OUTPUT_DIR [B1_WITNESSES_JSONL]');
  }
  const [ledger,outlineBytes,design,archiveBytes] = await Promise.all([
    readJson(ledgerPath),readFile(outlinePath),readJson(designPath),archivePath ? readFile(archivePath) : undefined,
  ]);
  const batch = await loadInputs({ledger,outlineBytes,candidateRoot});
  const report = await preflight({batch,ledger,design,candidateRoot,archiveBytes});
  const files = {'preflight.json':json(report),'review.md':checklist(report)};
  await mkdir(out);
  for (const [name,bytes] of Object.entries(files)) await writeFile(join(out,name),bytes,{flag:'wx'});
  process.stdout.write(json({status:report.status,summary:report.summary,
    files:Object.fromEntries(Object.entries(files).map(([name,bytes]) => [name,sha256(bytes)])),
    diagnostics:report.diagnostics}));
  if (report.diagnostics.length) process.exitCode = 1;
}

main(process.argv.slice(2)).catch(error => {
  process.stderr.write(error.message+'\n');
  process.exitCode = 1;
});
