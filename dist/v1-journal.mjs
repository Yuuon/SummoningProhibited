export const investigationWording = {
  arrival:place => '已到达'+place+'。',
  confirmed:person => '已确认被召唤者：'+person+'。请回到主要区域选择收尾方式。',
  requiresEvidence:titles => '需先取得：'+titles.join('、'),
  recorded:'已记录，见调查案卷。',
  expired:'行动时间耗尽。本案未结案，不计入这轮报酬。',
  unknownSelection:'先选择一位候选人和一条已取得的相关证据。',
  unrelatedEvidence:'这条材料不能单独支持身份判断。尝试查找登记记录或比对召唤残响。',
};

// The old journal lets players submit any owned card. Preserve its public
// rejection text even when the native source-count gate fires first.
export function selectionFeedback(identity,state,rule,args,reason) {
  if (!rule?.identify || !['identityProofRequired','invalidProof'].includes(reason.code)) return reason;
  const ids = args?.evidenceIds;
  if (args?.suspectId !== rule.candidateId || !Array.isArray(ids) ||
      ids.length !== 1 || !state.evidence.includes(ids[0]) || identity.unselectable?.includes(ids[0])) {
    return {code:'invalidEvidence',text:investigationWording.unknownSelection};
  }
  if (!identity.proof.includes(ids[0])) {
    return {code:'invalidEvidence',text:investigationWording.unrelatedEvidence};
  }
  return reason;
}
