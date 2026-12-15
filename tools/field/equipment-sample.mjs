import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {bind,build,registerForAdmission} from './build.mjs';
import {digest,sha256} from './producer.mjs';

export function pinned(path,hash) {
  const bytes=readFileSync(path);
  assert.equal(sha256(bytes),hash,path);
  return bytes;
}
const paths=[
  ['reform.r08','standard','009db2c0b9123d106c65a11523c483088147c72ccfad2966944ebd800135aaf2',
    'go-control scan-echo reform-arrival reform-condition go-works compare-eda compare-eve identify-works-eve reform-wish offer:eve:review-paper return:eve'],
  ['desire.r05','abnormal','0e21c0948ed516656dbaede705424cbcb7d13ba92baa3b31af8968d9f9d2123e',
    'equip-camera market-witch ask-witch witch-broker read-ledger trace-ticket check-seal shoot-ledger broker-market show-contract shoot-contract compare-archive read-wrist market-clinic check-clinic clinic-market confirm-identity invite-parties hear-offer show-ledger-photo agree-price settle-two return-hero'],
];

export async function equipment(source,{primaryRoutes,audit}) {
  const root=join(source,'unified');
  const load=(file,hash)=>JSON.parse(pinned(join(root,file),hash));
  const catalog=load('catalog.json','c91bb2053b0f79a5ce95c673c2ecdc51e711d6057c39b9fb41257537a28569fb');
  const manifest=load('manifest.json','2d0745ad711fc07ce0e8b93320f15cb508a5eb605598c73bcb41bc582e48250a');
  assert.deepEqual(catalog.rows.map(r=>r.binding),manifest);
  const table=audit&&readFileSync(audit,'utf8').trim().split(/\r?\n/).map(JSON.parse);
  if(table) assert.equal(digest(table.map(r=>[r.rowId,r.scope,r.category,r.cells,r.routeSha256])),
    '40b2cd08f3b5b915075188955eef6565ed36eef55509b6e01792ab1c708f6e3d');
  const data=new Map(),rows=[],cases=new Map();
  for(const [rowId,category,routeHash,alternate] of paths) {
    const entry=catalog.rows.find(r=>r.rowId===rowId);
    const {binding,sourceMap,sourceMapSha256,cells,producer}=entry;
    const bytes=pinned(join(root,binding.path),binding.packSha256),pack=JSON.parse(bytes);
    const map=load(sourceMap,sourceMapSha256);
    const {supplies,...core}=binding;
    assert.deepEqual(bind(pack,map),core);
    assert.deepEqual([map.rowId??map.row,map.cells,map.source],[rowId,cells,entry.source]);
    const pointers=Object.entries({...map.actions,...map.edges});
    const id=name=>{
      const matches=pointers.filter(([k,p])=>[k,p.id,p.sourceId].includes(name));
      assert.equal(matches.length,1,name);
      return matches[0][0];
    };
    let primary;
    if(table) {
      const r=table.find(r=>r.rowId===rowId),d=r.direct;
      assert(r.scope==='full'&&r.ledgerStatus==='running-reference'&&r.category===category&&r.cells===cells&&
        r.sourceVerified&&r.categoryVerified&&r.conversion==='unchanged'&&!r.failure&&!d.failure&&d.passed&&d.settled);
      assert.deepEqual(r.production,{binding,sourceMap,sourceMapSha256,producer,verified:true,bundle:'pack-and-map'});
      assert.deepEqual(d.strict,{build:true,registerForAdmission:true});
      assert.deepEqual([d.first,d.caseId,r.routeSha256],[pack.id,pack.id,routeHash]);
      primary=d.actions.map(id);
      assert.deepEqual(primary,d.actions);
    } else primary=primaryRoutes[rowId].map(id);
    assert.equal(digest(primary),routeHash);
    cases.set(pack.id,{entry,map,pack,primary,alternate:alternate.split(' ').map(id),id});
    rows.push({id:pack.id,binding,localPreview:true,roundOnly:true,
      round:{scriptId:rowId,category,weight:1,inventoryMode:'shared-field'}});
    data.set('/'+binding.path,bytes);
  }
  const strict=await registerForAdmission(rows,data);
  const room=await build({rows,data});
  assert.deepEqual(strict.config,room.config);
  assert.deepEqual(strict.packs,room.packs);
  return {...room,cases};
}
