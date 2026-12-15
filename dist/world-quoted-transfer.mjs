import {sameJSON} from './v03-engine.mjs';

// An immediate, witnessed exchange transfers the original in the opposite
// direction. Its payment is a receipt between actors, never a room balance.
export function createQuotedTransfer(world,{assert,only,key,text,positive,index,records,entities,facts,subject,
  at,present,story}) {
  const {transfer:rule,negotiation,fieldwork}=world;
  const {gather,reverse}=rule,{trade}=story;
  const actor=id=>entities.get(id)?.kind==='person';
  const validIds=list=>Array.isArray(list)&&new Set(list).size===list.length&&list.every(actor);
  const output=id=>facts.get(id)?.kind==='fact'&&!facts.get(id).identifies;
  assert(only(negotiation,['offers'])&&!negotiation.offers.length&&
    only(rule,['id','at','target','source','handler','recipient','present','requires','receipt','cost',
      'quotes','reverse','gather','immediate'])&&key(rule.id)&&rule.at===at&&rule.immediate===true&&
    entities.get(rule.target)?.at===at&&entities.get(rule.target).kind==='object'&&rule.recipient===subject&&
    validIds(rule.present)&&new Set([subject,rule.handler,rule.source]).size===3&&
    [subject,rule.handler,rule.source].every(id=>rule.present.includes(id))&&
    records(rule.requires)&&rule.requires.length&&output(rule.receipt)&&positive(rule.cost)&&
    only(reverse,['object','from','to'])&&key(reverse.object)&&reverse.from===subject&&reverse.to===rule.source&&
    only(gather,['participants','cost'])&&validIds(gather.participants)&&positive(gather.cost)&&
    gather.participants.includes(rule.source)&&gather.participants.every(id=>id!==subject&&rule.present.includes(id)&&
      fieldwork.actors.some(a=>a.id===id&&a.layouts.some(l=>l.at===at))));
  const quotes=index(rule.quotes);
  assert([...quotes.values()].filter(q=>q.previous===undefined).length===1&&[...quotes.values()].every(q=>
    only(q,['id','amount','unit','previous','requires','fact','cost','confirm'])&&positive(q.amount)&&text(q.unit)&&
    (q.previous===undefined||quotes.has(q.previous)&&quotes.get(q.previous).previous===undefined)&&
    records(q.requires)&&positive(q.cost)&&typeof q.confirm==='boolean'&&
    (q.fact===undefined||output(q.fact)&&q.previous!==undefined)));
  const direct=new Set(fieldwork.topics.flatMap(t=>[...t.records,...(t.additional?.records??[])]));
  const derived=[rule.receipt,...rule.quotes.flatMap(q=>q.fact?[q.fact]:[]),...fieldwork.photos.map(p=>p.result)];
  assert(direct.size+derived.length===facts.size&&new Set([...direct,...derived]).size===facts.size&&
    world.identityProof.every(id=>direct.has(id))&&[...rule.requires,...rule.quotes.flatMap(q=>q.requires)]
      .every(id=>direct.has(id)&&output(id)));
  assert(only(trade,['dispute','quotes','witness','notes','section'])&&
    only(trade.dispute,['id','label'])&&trade.dispute.id===rule.id&&text(trade.dispute.label)&&
    only(trade.section,['label','index'])&&text(trade.section.label)&&Number.isSafeInteger(trade.section.index)&&trade.section.index>=0&&
    only(trade.quotes,[...quotes.keys()])&&[...quotes.keys()].every(id=>{
      const copy=trade.quotes[id];
      return only(copy,['label','detail','steps'])&&text(copy.label)&&text(copy.detail)&&Array.isArray(copy.steps)&&
        copy.steps.length>trade.section.index&&copy.steps.every(text);
    })&&only(trade.witness,['source','scope'])&&trade.witness.source===facts.get(rule.receipt).source&&
    Array.isArray(trade.witness.scope)&&trade.witness.scope.every(text)&&Array.isArray(trade.notes)&&
    trade.notes.every(n=>only(n,['evidenceId','text'])&&facts.has(n.evidenceId)&&text(n.text)));

  const initial=()=>({transaction:null,currentQuote:null,gathered:false,objectHolders:{[reverse.object]:reverse.from}});
  const has=(s,ids)=>ids.every(id=>s.evidence.includes(id));
  const ready=s=>s.verified===subject&&has(s,rule.requires)&&s.objectHolders[reverse.object]===reverse.from;
  const parameters=q=>({transferId:rule.id,recipientId:subject,quoteId:q.id,amount:q.amount,unit:q.unit});
  const payment=q=>({kind:'money',amount:q.amount,unit:q.unit});
  function candidates(s,target,add) {
    if(target!==rule.target||s.position!==at||s.transaction) return;
    const here=rule.present.every(id=>present(s,id));
    add('gather',target,{cost:gather.cost,parameters:{transferId:rule.id},repeatable:true,
      blocked:!ready(s)||!rule.present.every(id=>gather.participants.includes(id)||present(s,id))?
        '此处尚不能召集交割。':s.gathered&&here?'双方已经在场。':null});
    if(!s.gathered||!here) return;
    for(const q of quotes.values()) if((q.previous??null)===s.currentQuote&&has(s,q.requires))
      add('quote',target,{variant:q.id,cost:q.cost,parameters:parameters(q),confirm:q.confirm,
        blocked:ready(s)?null:'此处尚不能议价。'});
    const q=quotes.get(s.currentQuote);
    if(q) add('transfer',target,{variant:q.id,cost:rule.cost,parameters:parameters(q),confirm:true,
      blocked:ready(s)?null:'尚缺现场交割所需的材料或原物。'});
  }
  function apply(s,next,event,learn,choice) {
    if(choice.verb==='gather') {
      event.type='gathered';
      next.gathered=true;
      next.actorPositions={...s.actorPositions,...Object.fromEntries(gather.participants.map(id=>[id,at]))};
      return '当事人已在场。';
    }
    const q=quotes.get(choice.variant);
    event.offer=q.id;
    if(choice.verb==='quote') {
      event.type='quoted';
      next.currentQuote=q.id;
      return q.fact?learn([q.fact]):'现场报价已记录。';
    }
    const {revision,elapsed}=next;
    Object.assign(event,{type:'transferred',at,trade:rule.id});
    next.transaction={id:rule.id,source:rule.source,handler:rule.handler,recipient:subject,at,
      revision,offer:q.id,payment:payment(q),reverse:{...reverse}};
    next.objectHolders={[reverse.object]:reverse.to};
    next.people={...s.people,[subject]:'consented'};
    next.consentReceipt={recipientId:subject,consent:true,offerId:q.id,elapsed,revision,transferRevision:revision};
    return learn([rule.receipt]);
  }
  function authorized(s,receipt,event) {
    const r=s.transaction,q=quotes.get(s.currentQuote);
    return r&&q&&s.gathered&&rule.present.every(id=>present(s,id))&&r.id===rule.id&&r.at===at&&
      r.source===rule.source&&r.handler===rule.handler&&r.recipient===subject&&r.offer===q.id&&
      r.revision===receipt.revision&&r.revision===receipt.transferRevision&&receipt.offerId===q.id&&
      sameJSON(r.payment,payment(q))&&sameJSON(r.reverse,reverse)&&s.objectHolders[reverse.object]===reverse.to&&
      event?.type==='transferred'&&event.target===rule.target&&event.at===at&&event.trade===rule.id&&
      event.offer===q.id&&sameJSON(event.facts,[rule.receipt])&&s.evidence.includes(rule.receipt);
  }
  function report(s) {
    const {amount,unit}=s.transaction.payment;
    const notes=trade.notes.filter(note=>s.evidence.includes(note.evidenceId)).map(note=>note.text);
    return {witness:{...structuredClone(trade.witness),amount,unit},...(notes.length?{notes}:{})};
  }
  function evidence(s,id) {
    if(id!==rule.receipt||!s.transaction) return;
    const {steps}=trade.quotes[s.transaction.offer];
    return {text:steps.join(' → '),sections:[{label:trade.section.label,text:steps[trade.section.index]}]};
  }
  function tradeView(s,choices) {
    const q=quotes.get(s.currentQuote);
    const receipt=s.consentReceipt, transaction=s.transaction;
    const returned=choices.find(choice=>choice.verb==='return');
    const copy=q&&trade.quotes[q.id];
    return {version:1,dispute:{...trade.dispute},phase:transaction?(s.phase==='complete'?'returned':'exchanged'):
      q?(q.previous?'agreed':'offered'):'unopened',
    offer:q?{id:'transfer:'+rule.target+':'+q.id,label:copy.label,detail:copy.detail,amount:q.amount,unit:q.unit}:null,
    exchange:transaction?{offerId:transaction.offer,recipientId:transaction.recipient,amount:transaction.payment.amount,
      unit:transaction.payment.unit,contractHolderId:transaction.reverse?.to??null,consent:receipt?.consent===true,
      elapsed:receipt.elapsed,revision:receipt.revision,steps:[...trade.quotes[transaction.offer].steps]}:null,
    returnGate:transaction?{targetId:transaction.recipient,position:transaction.at,actionId:'return:'+transaction.recipient,
      cost:0,enabled:returned?.enabled===true,disabledReason:returned?.disabledReason??null}:null};
  }
  const view=(s,choices)=>({transaction:structuredClone(s.transaction),currentQuote:s.currentQuote,confrontation:tradeView(s,choices)});
  return {initial,candidates,apply,authorized,view,evidence,report};
}
