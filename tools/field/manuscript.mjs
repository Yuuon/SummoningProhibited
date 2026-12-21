import {readSource} from './source-location.mjs';

export function readManuscript(input,text) {
  const {draft,locate}=readSource(input,text);

  function describe(error) {
    if(error.code==='EEXIST') return error.path+' · 输出目录已存在，请另选新目录';
    let path=error.sourcePath;
    let reason=error.message;
    const sections=new Map([
      ['Invalid field offers',['fieldOffers','请核对交易各方、见证、移契与送还动作的绑定']],
      ['Invalid identity proof',['identityRule','请核对身份材料和来源要求']],
      ['Invalid report text',['fieldOffers.witnessedExchange.reporting','请核对交割报告文本']],
      ['无效的现场制伏配置。',['roomFieldControl','请核对参与人、地点、热点及送还目标']],
    ]);
    // Enrich a rejection by the shared transaction validator, never decide
    // whether a transaction is valid here.
    if(draft?.contractVersion==='0.4' && Array.isArray(draft.actions)) {
      if(sections.has(reason)) {
        const [section,hint]=sections.get(reason);
        path=section;
        reason='段落校验失败，'+hint+' · '+reason;
      }
      const id=/^(?:交割动作与报价不符：|Invalid authored action: |Invalid scene action: |Missing action target: )(.+)$/.exec(reason)?.[1];
      if(id) {
        const i=draft.actions.findIndex(a=>a?.id===id);
        const action=draft.actions[i];
        const offers=draft.fieldOffers?.offers;
        if(action) path='actions['+i+']';
        if(reason.startsWith('交割动作与报价不符') && Array.isArray(offers)) {
          const j=offers.findIndex(o=>o?.exchange?.actionId===id);
          if(j>=0) {
            const ref='fieldOffers.offers['+j+'].exchange.actionId';
            if(action) {
              reason+='，请比对 '+ref+'（'+locate(ref)+'）对应的金额、档位和单位';
            } else {
              path=ref;
              reason+='，找不到对应动作';
            }
          }
        } else if(action) {
          const evidence=draft.scene?.evidence;
          if(Array.isArray(evidence) && Array.isArray(action.requires) &&
             action.requires.some(ref=>!evidence.some(e=>e?.id===ref))) {
            path+='.requires';
            reason='动作「'+id+'」引用了 scene.evidence 中不存在的前提';
          } else reason='请核对动作「'+id+'」的位置、对象、条件和结果 · '+reason;
        }
      }
    }
    if(reason==='房间清单无效或登记冲突。') reason+='请核对源稿编号与已有登记、剧本身份和路径';
    if(/^(现场案包登记冲突|房间案包身份冲突)/.test(reason)) path='编号';
    if(reason.startsWith('没有对应的内置登记')) path='替换';
    const header=locate(path);
    const row=/^([^.[\]]+)\[(\d+)\]/.exec(path??'');
    const node=row && draft[row[1]]?.[row[2]];
    const id=node?.编号??node?.id;
    const label=typeof id==='string'?' · 节点「'+id+'」':'';
    const field=path && !reason.includes(path)?' · '+path:'';
    return header+label+field+' · '+(path===undefined?'构建失败，未定位到具体字段 · ':'')+reason;
  }
  return {draft,describe};
}
