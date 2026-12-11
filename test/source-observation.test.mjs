import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import test from 'node:test';
import {createFixedCaseConsumer} from '../tools/fixed-case/consumer.mjs';
import {comparisonFor} from '../tools/gap-acceptance/pending.mjs';
import {createSlot,slotKey} from '../tools/isolated-legacy/slots.mjs';
import {digest,json,sha256} from '../tools/story-migration/producer.mjs';
import {compileSourceObservation,observationRows,readPinnedObservationSource,sourceCommit} from '../tools/source-observation/produce.mjs';

const source = readPinnedObservationSource();
const samples = observationRows.map(rowId=>compileSourceObservation({rowId},source));
const command = {type:'interact',actionId:'observe:board',revision:0,args:{targetId:'board'}};
const fixedFor = (binding,bytes) => createFixedCaseConsumer({manifest:[binding],readPack:async()=>bytes});

test('source observations are bound to the authorized original cell',()=>{
  const original = source.outlineBytes.toString('utf8').split(/\r?\n/);
  const [a,b] = samples.map(row=>row.sourceMap);
  for (const sample of samples) {
    const {source:{line,column,pointer},rowId,cells,fields} = sample.sourceMap;
    const pack = JSON.parse(sample.packBytes);
    const raw = original[line-1].split('|').slice(1,-1)[column].trim();
    assert.equal(pack.site.label+'／'+pack.object.label+'：'+pack.record.text,raw);
    assert.equal(pack.record.source,'board');
    assert.deepEqual(Object.keys(fields),['/site/label','/object/label','/record/text']);
    assert(Object.values(fields).every(field=>field.pointer===pointer));
    assert.deepEqual(compileSourceObservation({rowId,cells},source),sample);
    assert.equal(sha256(sample.packBytes),sample.binding.packSha256);
    assert.equal(sha256(sample.mapBytes),sample.sourceMapSha256);
    assert.equal(digest({packSha256:sample.binding.packSha256,sourceMapSha256:sample.sourceMapSha256}),sample.binding.bundleSha256);
    assert.equal(sample.sourceMap.packBinding,null);
    assert.throws(()=>comparisonFor(JSON.parse(source.ledgerBytes),rowId),{code:'disposition-pending'});
  }
  assert.throws(()=>compileSourceObservation({rowId:a.rowId,cells:b.cells},source),/outsider\.r13 .*L75:col6.*坐标/);
  assert.throws(()=>compileSourceObservation({rowId:a.rowId,cellSha256:b.source.cellSha256},source),/outsider\.r13 .*L75:col6/);
  const swapped = [...original];
  const aRow = swapped[a.source.line-1].split('|');
  aRow[a.source.column+1] = original[b.source.line-1].split('|')[b.source.column+1];
  swapped[a.source.line-1] = aRow.join('|');
  assert.throws(()=>compileSourceObservation({rowId:a.rowId},
    {...source,outlineBytes:Buffer.from(swapped.join('\n'))}),/outsider\.r13 .*L75:col6.*单元格摘要/);
  const header = [...original];
  const headerLine = header.findLastIndex((line,i)=>i<a.source.line-1 && line.includes('| 原表行号 |'));
  header[headerLine] = header[headerLine].replace('首个可观察差异','任意列');
  assert.throws(()=>compileSourceObservation({rowId:a.rowId},
    {...source,outlineBytes:Buffer.from(header.join('\n'))}),/outsider\.r13 .*L75:col6.*表头/);
  assert.throws(()=>compileSourceObservation({rowId:a.rowId},{...source,revision:'other'}),/outsider\.r13 .*L75:col6.*提交/);
});

test('a valid pack digest cannot authorize added effects or other contracts',async()=>{
  const {binding,packBytes} = samples[0];
  for (const mutate of [
    pack=>{pack.record.identifies='subject';},pack=>{pack.returnSites=[];},pack=>{pack.object.records.push('extra');},
    pack=>{pack.object.grant='extra';},pack=>{pack.object.kind='person';},pack=>{pack.record.source='other';},
    pack=>{pack.site.script='observe';},pack=>{pack.site.people=[];},
  ]) {
    const bad = JSON.parse(packBytes);
    mutate(bad);
    const bytes = json(bad), entry = {...binding,packSha256:sha256(bytes)};
    await assert.rejects(fixedFor(entry,Buffer.from(bytes)).createRun(entry,7),{code:'invalid-pack'});
  }
  for (const contract of ['system-exploration','legacy-v03']) {
    const entry = {...binding,contract};
    await assert.rejects(fixedFor(entry,Buffer.from(packBytes)).createRun(entry,7),{code:'pack-contract-mismatch'});
  }
});

test('only the observation can commit, and cold replay validates the original binding',async()=>{
  const rows = samples.map(({binding,sourceMap:{rowId,cells}})=>({rowId,cells,binding}));
  const packs = new Map(samples.map(row=>[row.binding.path,Buffer.from(row.packBytes)]));
  const newConsumer = () => createFixedCaseConsumer({manifest:rows.map(row=>row.binding),readPack:async path=>packs.get(path)});
  const values = new Map(), writes = [];
  const storage = {getItem:key=>values.get(key)??null,setItem(key,value){writes.push(key); values.set(key,value);}};
  const open = row=>createSlot(row,{storage,consumer:newConsumer,locks:{request:(_key,_opts,fn)=>fn()}});
  const saved = [];
  for (const [i,row] of rows.entries()) {
    const slot = open(row);
    const start = await slot.start(null,7);
    assert.deepEqual([start.view().position,start.view().revision,start.view().evidence,start.reviewField().records],['site',0,[],[]]);
    assert.deepEqual([start.view().timeLimit,start.view().report],[undefined,undefined]);
    assert.equal(JSON.stringify(start.view()).includes(JSON.parse(samples[i].packBytes).record.text),false);
    const before = writes.length;
    for (const actionId of ['verify:board','secure:board','consent:board','return:board']) {
      assert.equal(start.submit({...command,actionId}).reason.code,'unavailable');
    }
    assert.equal((await slot.submit(start,{...command,args:{targetId:'wrong'}})).reason.code,'unavailable');
    assert.equal((await slot.submit(start,{...command,revision:3})).reason.code,'staleRevision');
    assert.equal((await slot.submit(start,{...command,effect:'grant'})).reason.code,'unavailable');
    assert.equal(writes.length,before);
    assert.equal(slot.read(),start.raw);
    const result = await slot.submit(start,command);
    assert.equal(result.ok,true);
    const fresh = await open(row).resume();
    assert.equal(fresh.raw,result.session.raw);
    assert.deepEqual(fresh.view(),result.session.view());
    assert.deepEqual(JSON.parse(fresh.raw).state.history,[{id:command.actionId,args:command.args,
      event:{type:'observed',target:'board',facts:['notice']}}]);
    const pack = JSON.parse(samples[i].packBytes);
    assert.deepEqual(fresh.view().evidence,[{...pack.record,label:pack.object.label,kind:'fact',capabilities:[]}]);
    const [record] = fresh.reviewField().records;
    assert.deepEqual([record.position,record.targetId,record.revision,record.acquired,record.scene],
      ['site','board',1,['notice'],null]);
    assert.equal(fresh.review(1),null);
    assert.equal(fresh.submit(command).reason.code,'staleRevision');
    assert.equal((await slot.submit(fresh,{...command,revision:1})).reason.code,'alreadyDone');
    await assert.rejects(slot.submit(start,command),{code:'stale-save'});
    assert.equal(writes.length,before+1);
    const forged = JSON.parse(start.raw);
    forged.state.evidence.push('notice');
    await assert.rejects(newConsumer().loadSave(JSON.stringify(forged)),{code:'invalid-save-state'});
    const forgedReturn = JSON.parse(fresh.raw);
    forgedReturn.state.history[0].id='return:board';
    await assert.rejects(newConsumer().loadSave(JSON.stringify(forgedReturn)),{code:'invalid-save-state'});
    saved.push(fresh.raw);
  }
  const wrongSlot=slotKey(rows[1]);
  assert.notEqual(wrongSlot,slotKey(rows[0]));
  values.set(wrongSlot,saved[0]);
  const before = writes.length;
  await assert.rejects(open(rows[1]).resume(),{code:'slot-binding-mismatch'});
  assert.equal(values.get(wrongSlot),saved[0]);
  assert.equal(writes.length,before);
});

test('the ordinary world observation and a B1 archive cold read from the frozen parent',async t=>{
  const root = await mkdtemp(join(tmpdir(),'source-observation-parent.'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const cwd = fileURLToPath(new URL('../',import.meta.url)), archive = join(root,'parent.tar');
  execFileSync('/usr/bin/git',['-C',cwd,'archive','--output='+archive,sourceCommit,'dist','tools/fixed-case'],
    {stdio:['ignore','pipe','pipe']});
  execFileSync('/usr/bin/tar',['-xf',archive,'-C',root]);
  const {createFixedCaseConsumer:oldConsumer} = await import(pathToFileURL(join(root,'tools/fixed-case/consumer.mjs')));
  for (const [contract,name,actionId] of [
    ['system-exploration','royal-mandate-r05-exploration','observe:hs_supply_desk'],
    ['legacy-v03','timed-evacuation','read-arrival-stub'],
  ]) {
    const path='dist/cases/'+name+'.json';
    const bytes=await readFile(join(root,path));
    const pack=JSON.parse(bytes);
    const binding={contract,caseId:pack.id,configId:pack.configId,packVersion:pack.version,
      packSha256:sha256(bytes),readerVersion:'1',bundleSha256:null,path};
    if (contract==='system-exploration') {
      assert.equal(binding.packSha256,'46cb4d753816e240dc0e5fdec6acbd1e646cfa9fc70df4a7cdf1075d94aa0b49');
    }
    const initial=await oldConsumer({manifest:[binding],readPack:async()=>bytes}).createRun(binding,7);
    const view=initial.view();
    const action=view.actions.find(row=>row.id===actionId);
    assert.equal(action?.enabled,true);
    const old=initial.submit({type:action.type,actionId,revision:view.revision,args:action.args});
    assert.equal(old.ok,true);
    const now=await fixedFor(binding,bytes).loadSave(old.session.raw);
    assert.equal(now.raw,old.session.raw);
    assert.deepEqual(now.view(),old.session.view());
    assert.equal(now.view().revision,1);
    if (contract==='system-exploration') {
      const {state}=JSON.parse(now.raw);
      assert.equal(state.history[0].event.type,'observed');
      assert.deepEqual(state.history[0].event.facts,['rec_levy_list']);
      assert.deepEqual(now.reviewField(),old.session.reviewField());
    }
  }
});
