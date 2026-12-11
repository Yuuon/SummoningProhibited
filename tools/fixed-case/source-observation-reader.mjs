import {sameJSON} from '../../dist/v03-engine.mjs';
import {collectFieldRecord,createFieldHistory,fieldChoiceKey,observeFieldObject} from '../../dist/field-actions.mjs';

const fields = (value,keys) => value && typeof value==='object' && !Array.isArray(value) &&
  Object.keys(value).length===keys.length && keys.every(key=>Object.hasOwn(value,key));
const text = value => typeof value==='string' && value.length>0 && value.trim()===value;
const coordinate = value => Number.isFinite(value) && value>=0 && value<=1;

export function createSourceObservationReader(pack) {
  const {id,configId,version,site,object,record} = pack;
  if (!fields(pack,['kind','id','configId','version','site','object','record']) || pack.kind!=='source-observation' ||
      ![id,configId,version].every(text) ||
      !fields(site,['id','label','x','y']) || site.id!=='site' || !text(site.label) ||
      ![site.x,site.y].every(coordinate) ||
      !fields(object,['id','at','kind','label','u','v','records']) || object.id!=='board' ||
      object.at!==site.id || object.kind!=='object' || !text(object.label) ||
      ![object.u,object.v].every(coordinate) || !sameJSON(object.records,['notice']) ||
      !fields(record,['id','source','text']) || record.id!=='notice' || record.source!==object.id || !text(record.text)) {
    throw new TypeError('固定现场观察数据无效。');
  }

  const action = {id:'observe:board',type:'interact',target:'board',args:{targetId:'board'},label:'观察',
    cost:0,entry:'hotspot',enabled:true,fieldChoice:{category:'inspect',order:0,node:null,repeatable:false}};
  const createV03Run = () => ({caseId:id,configId,version,position:site.id,phase:'explore',revision:0,evidence:[],history:[]});

  function v03View(state) {
    const {revision,position,phase} = state;
    const {u,v,label} = object;
    const choice = revision===0 ? action :
      {...action,enabled:false,disabledReason:{code:'alreadyDone',text:'记录已取得，可在案卷查阅。'}};
    return {contractVersion:'source-observation',caseId:id,configId,title:site.label,phase,position,revision,
      region:{id:site.id,nodes:[{...site,visited:true}],edges:[]},
      hotspots:[{id:object.id,kind:'object',mode:'visible',u,v,label,actions:[action.id]}],actions:[choice],
      box:{width:3,height:3,items:[]},
      evidence:state.evidence.map(()=>({...record,label,kind:'fact',capabilities:[]}))};
  }

  function v03Dispatch(state,command,{recordField=false}={}) {
    const reject = (code,text) => ({ok:false,state,view:v03View(state),reason:{code,text}});
    if (command?.revision!==state.revision) return reject('staleRevision','请刷新当前操作。');
    if (!fields(command,['type','actionId','revision','args']) || command.type!==action.type ||
        command.actionId!==action.id || state.position!==object.at || !sameJSON(command.args,action.args)) {
      return reject('unavailable','现场没有这项可用操作。');
    }
    if (state.revision!==0) return reject('alreadyDone','记录已取得，可在案卷查阅。');
    const next = {...state,revision:1};
    const event = {type:'',target:object.id};
    const acquired = observeFieldObject(next,event,object);
    next.history = [{id:action.id,args:{...action.args},event}];
    return {ok:true,state:next,view:v03View(next),message:'已记入案卷。',
      ...(recordField?{fieldRecord:{key:fieldChoiceKey(action),revision:1,
        action:{id:action.id,label:action.label,fieldChoice:action.fieldChoice},
        position:site.id,positionLabel:site.label,targetId:object.id,targetLabel:object.label,
        scene:null,feedback:[record.text],acquired}}:{})};
  }

  function replay(input) {
    if (!Array.isArray(input?.history) || input.history.length>1) return null;
    const state = createV03Run();
    if (!input.history.length) return sameJSON(input,state) ? {state} : null;
    const entry = input.history[0];
    const played = v03Dispatch(state,{type:action.type,actionId:entry?.id,revision:0,args:entry?.args},{recordField:true});
    return played.ok && sameJSON(input,played.state) ? played : null;
  }
  return {createV03Run,v03View,v03Dispatch,loadV03Save:input=>replay(input)?.state??null,review:()=>null,
    reviewField(state) {
      const history = createFieldHistory();
      collectFieldRecord(history,replay(state)?.fieldRecord);
      return history;
    },
  };
}
