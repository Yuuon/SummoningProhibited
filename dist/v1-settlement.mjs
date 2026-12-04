export const badgeTable = {S:{bonus:3,reward:4}, A:{bonus:2,reward:3}, B:{bonus:1,reward:2}, C:{bonus:0,reward:1}};

function regularScore(s,elapsed) {
  const adjustment=s.relation*(s.relation<0?5:2);
  return Math.min(100,Math.max(0,100-12*s.fights-2*Math.max(0,elapsed-8)-3*s.exposure+adjustment));
}
export function gradeReport(title,s,elapsed,optimal,summary) {
  const score=optimal?null:regularScore(s,elapsed);
  const grade=optimal?'S':score>=85?'A':score>=65?'B':'C';
  return {title,grade,summary,score,elapsed,
    reasons:optimal?['按被召唤者的意愿与处境处理，使用独立评价。',s.relation<0?'当地关系受损已如实记录，不扣最优评价。':'局内交接已记录。']:
      [s.fights?'动用了战斗。':'未动用战斗。',s.exposure?'行动曾引来当地注意。':'行动较低调。',
        s.relation<0?'当地关系紧张。':s.relation>0?'当地关系有所缓和。':'当地关系无明显变化。']};
}

export function payout(wallet,reports) {
  const award=reports.reduce((sum,r)=>sum+badgeTable[r.grade].reward,0);
  return {award,wallet:Math.min(Number.MAX_SAFE_INTEGER,wallet+award),paid:true};
}

export function supplyBudget(report,tradeIn) {
  return report ? badgeTable[report.grade].bonus+tradeIn : 0;
}
