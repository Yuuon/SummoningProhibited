import {sameJSON} from './v03-engine.mjs';

export function createWorldTransfer(rule,{assert,only,key,text,positive,index,records,places,entities,facts,subject,atPlace}) {
  if(rule===undefined) return null;
  const actor=id=>entities.get(id)?.kind==='person';
  const validIds=list=>Array.isArray(list)&&new Set(list).size===list.length&&list.every(actor);
  assert(only(rule,['id','at','target','source','handler','recipient','present','requires','receipt','cost',
    'allocation','quotes','reverse','gather','immediate'])&&key(rule.id)&&places.has(rule.at)&&
    entities.get(rule.target)?.at===rule.at&&key(rule.source)&&actor(rule.handler)&&rule.recipient===subject&&
    validIds(rule.present)&&rule.present.includes(rule.handler)&&rule.present.includes(subject)&&
    records(rule.requires)&&facts.get(rule.receipt)?.kind==='fact'&&!facts.get(rule.receipt).identifies&&
    positive(rule.cost)&&typeof rule.immediate==='boolean'&&(rule.allocation===undefined)!==(rule.quotes===undefined));
  const quotes=index(rule.quotes??[]);
  const {allocation,reverse,gather}=rule;
  if(allocation!==undefined) {
    assert(only(allocation,['warrant','assets'])&&rule.requires.includes(allocation.warrant)&&
      facts.get(allocation.warrant).kind==='fact'&&Array.isArray(allocation.assets)&&allocation.assets.length>0&&
      allocation.assets.every(key)&&new Set(allocation.assets).size===allocation.assets.length&&
      !rule.immediate&&reverse===undefined&&gather===undefined);
  } else {
    assert(quotes.size>0&&actor(rule.source)&&rule.present.includes(rule.source)&&rule.immediate&&
      [...quotes.values()].filter(quote=>quote.previous===undefined).length===1&&[...quotes.values()].every(q=>
        only(q,['id','amount','unit','previous','requires','fact','cost','confirm'])&&positive(q.amount)&&text(q.unit)&&
        (q.previous===undefined||quotes.has(q.previous)&&quotes.get(q.previous).previous===undefined)&&
        records(q.requires)&&positive(q.cost)&&typeof q.confirm==='boolean'&&
        (q.fact===undefined||facts.get(q.fact)?.kind==='fact'&&!facts.get(q.fact).identifies&&q.previous!==undefined)));
  }
  assert(reverse===undefined||only(reverse,['object','from','to'])&&key(reverse.object)&&
    reverse.from===rule.recipient&&reverse.to===rule.source&&reverse.from!==reverse.to);
  assert(gather===undefined||only(gather,['participants','cost'])&&validIds(gather.participants)&&
    gather.participants.length>0&&gather.participants.every(id=>rule.present.includes(id))&&positive(gather.cost));

  const derived=[rule.receipt,...[...quotes.values()].flatMap(q=>q.fact?[q.fact]:[])];
  assert(!rule.requires.some(id=>derived.includes(id))&&[...quotes.values()].every(q=>!q.requires.some(id=>id===rule.receipt)));
  const initial=()=>({transaction:null,currentQuote:null,...(gather?{gathered:false}:{}),
    ...(reverse?{objectHolders:{[reverse.object]:reverse.from}}:{})});
  const hasFacts=(s,ids)=>ids.every(id=>s.evidence.includes(id));
  const ready=s=>s.position===rule.at&&hasFacts(s,rule.requires)&&
    (!rule.immediate||s.verified===rule.recipient)&&(!reverse||s.objectHolders[reverse.object]===reverse.from);
  const present=s=>rule.present.every(id=>atPlace(s,id));
  const payment=q=>q?{kind:'money',amount:q.amount,unit:q.unit}:
    {kind:'allocation',warrant:allocation.warrant,assets:allocation.assets};
  const parameters=q=>({transferId:rule.id,recipientId:rule.recipient,
    ...(q?{quoteId:q.id,amount:q.amount,unit:q.unit}:{})});

  function candidates(s,target,add) {
    if(target!==rule.target||s.position!==rule.at||s.transaction) return;
    if(gather) add('gather',target,{cost:gather.cost,parameters:{transferId:rule.id},repeatable:true,
      blocked:!ready(s)||!rule.present.filter(id=>!gather.participants.includes(id)).every(id=>atPlace(s,id))?
        '此处尚不能召集交割。':s.gathered&&present(s)?'双方已经在场。':null});
    if(gather&&!s.gathered||!present(s)) return;
    for(const q of quotes.values()) if((q.previous??null)===s.currentQuote&&hasFacts(s,q.requires)) {
      add('quote',target,{variant:q.id,cost:q.cost,parameters:parameters(q),tradeQuote:q,
        confirm:q.confirm,blocked:ready(s)?null:'此处尚不能议价。'});
    }
    const quote=quotes.get(s.currentQuote);
    if(allocation||quote) add('transfer',target,{variant:quote?.id,cost:rule.cost,parameters:parameters(quote),tradeQuote:quote,
      confirm:!!quote,blocked:ready(s)?null:'尚缺现场交割所需的材料或原物。'});
  }

  function apply(before,next,choice,event,learn) {
    if(choice.verb==='gather') {
      event.type='gathered';
      next.gathered=true;
      return {message:'当事人已在场。',arrivals:gather.participants};
    }
    const q=choice.tradeQuote;
    event.offer=q?.id??rule.id;
    if(choice.verb==='quote') {
      event.type='quoted';
      next.currentQuote=q.id;
      return {message:q.fact?learn([q.fact]):'现场报价已记录。'};
    }
    event.type='transferred';
    event.at=rule.at;
    event.trade=rule.id;
    next.transaction={id:rule.id,source:rule.source,handler:rule.handler,recipient:rule.recipient,at:rule.at,
      revision:next.revision,offer:event.offer,payment:payment(q),...(reverse?{reverse:{...reverse}}:{})};
    if(reverse) next.objectHolders={...before.objectHolders,[reverse.object]:reverse.to};
    return {message:learn([rule.receipt]),consent:rule.immediate};
  }

  function recorded(s) {
    const r=s.transaction;
    if(!r) return false;
    const hit=s.history[r.revision-1]?.event;
    const q=quotes.get(s.currentQuote);
    return (allocation||q)&&r.id===rule.id&&r.at===rule.at&&r.source===rule.source&&r.handler===rule.handler&&
      r.recipient===rule.recipient&&r.offer===(q?.id??rule.id)&&sameJSON(r.payment,payment(q))&&
      hit?.type==='transferred'&&hit.target===rule.target&&hit.at===rule.at&&hit.trade===rule.id&&hit.offer===r.offer&&
      hit.facts?.includes(rule.receipt)&&s.evidence.includes(rule.receipt)&&
      (!reverse||sameJSON(r.reverse,reverse)&&s.objectHolders[reverse.object]===reverse.to);
  }

  return {rule,quotes,derived,initial,candidates,apply,recorded};
}
