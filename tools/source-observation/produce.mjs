import {fileURLToPath} from 'node:url';
import {pinnedTree} from '../gap-acceptance/pinned-tree.mjs';
import {rowCells} from '../gap-acceptance/pending.mjs';
import {digest,json,sha256} from '../story-migration/producer.mjs';

export const sourceCommit = '856df90058feb33eceac18013d6f4c0d341e4d79';
export const outlineSha256 = 'fa10308fb074c27c0a7c84513ab0bdf367568821dfe79c66ac8392753bfa44e8';
const ledgerSha256 = '499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469';
const outlinePath = 'docs/节点大纲.md';
const ledgerPath = 'docs/story-migration/ledger.json';
const column = 6;
const header = '首个可观察差异';
const pins = {
  'outsider.r13':{cells:'S13:Y13',line:75,rowSha256:'d85a9a58b8945a2eaefffc0ea498d1ce631f1a5089a8fd0929e49e633e19f79d',
    cellSha256:'198a845d79dfb1632791f808746e81def81c7b79fcebe2786a34e1f6e3fc599f'},
  'lost.r13':{cells:'BG13:BM13',line:160,rowSha256:'d0430828950d2bbbb5c6a8b02912531345c64ea91ca990132f64149d29aa07c1',
    cellSha256:'25808cdf5676de4fb1dbbc5269262a7af7b55b8e177d8cada086ec1ecb4d9d54'},
};
export const observationRows = Object.keys(pins);

export function readPinnedObservationSource() {
  const tree = pinnedTree(fileURLToPath(new URL('../../',import.meta.url)),sourceCommit);
  return {revision:tree.commit,outlineBytes:tree.read(outlinePath),ledgerBytes:tree.read(ledgerPath)};
}

const columns = line => line?.startsWith('|') && line.endsWith('|') ? line.split('|').slice(1,-1).map(cell=>cell.trim()) : [];

export function compileSourceObservation(selection,{revision,outlineBytes,ledgerBytes}) {
  const {rowId} = selection;
  const pin = Object.hasOwn(pins,rowId) && pins[rowId];
  const pointer = outlinePath+'#L'+(pin?.line??'?')+':col'+column;
  const require = (ok,message,source=pointer) => {
    if (!ok) throw new Error(rowId+' '+source+' · '+message);
  };
  require(pin,'观察选项不在固定范围');
  require(Object.keys(selection).every(key=>key==='rowId'||key==='cells'),'观察选择只允许行键和坐标');
  require(revision===sourceCommit,'原表提交不符');
  require(sha256(ledgerBytes)===ledgerSha256,'台账摘要不符',ledgerPath+'#/rows/'+rowId);
  const ledger = JSON.parse(ledgerBytes);
  const record = ledger.rows[rowId];
  require(record?.status==='forced-pending' && !Object.hasOwn(record,'candidate'),'完整案台账状态不符',ledgerPath+'#/rows/'+rowId);
  require(rowCells(ledger,rowId)===pin.cells && (selection.cells??pin.cells)===pin.cells,'原表坐标不符');
  const [template,number] = rowId.split('.r');
  const {title} = ledger.templates.find(row=>row.id===template);
  const lines = outlineBytes.toString('utf8').split(/\r?\n/);
  const line = lines[pin.line-1];
  const section = lines.slice(0,pin.line-1).findLastIndex(text=>text.startsWith('### '));
  const tableHeader = lines.slice(section+1,pin.line-1).find(text=>columns(text)[0]==='原表行号');
  require(lines[section]==='### '+title && columns(tableHeader).length===9 && columns(tableHeader)[column]===header,'表头或列不符');
  const cells = columns(line), cell = cells[column];
  require(cells.length===9 && cells[0]===String(Number(number)),'原表行不符');
  require(sha256(cell)===pin.cellSha256,'观察单元格摘要不符');
  require(sha256(line)===pin.rowSha256,'原表行摘要不符');
  require(sha256(outlineBytes)===outlineSha256,'原表文件摘要不符');
  const parts = /^([^／：]+)／([^／：]+)：(.+)$/u.exec(cell);
  require(parts && parts.slice(1).every(value=>value.trim()===value),'观察单元格结构不符');
  const [,location,board,body] = parts;
  const id = 'source-observation-'+rowId.replace('.','-');
  const pack = {kind:'source-observation',id,configId:id,version:id+'-1',
    site:{id:'site',label:location,x:.5,y:.5},
    object:{id:'board',at:'site',kind:'object',label:board,u:.5,v:.5,records:['notice']},
    record:{id:'notice',source:'board',text:body}};
  const sourceMap = {rowId,cells:pin.cells,scope:'source-observation',disposition:'pending',packBinding:null,
    source:{commit:sourceCommit,path:outlinePath,pointer,outlineSha256,...pin,column,header},
    fields:{'/site/label':{pointer,part:'location'},'/object/label':{pointer,part:'carrier'},
      '/record/text':{pointer,part:'observation'}}};
  const packBytes = json(pack), mapBytes = json(sourceMap);
  const packSha256 = sha256(packBytes), sourceMapSha256 = sha256(mapBytes);
  const binding = {contract:'source-observation',caseId:id,configId:pack.configId,packVersion:pack.version,packSha256,
    readerVersion:'1',bundleSha256:digest({packSha256,sourceMapSha256}),path:'cases/'+id+'.json'};
  return {binding,packBytes,mapBytes,sourceMap,sourceMapSha256,displayTitle:title};
}
