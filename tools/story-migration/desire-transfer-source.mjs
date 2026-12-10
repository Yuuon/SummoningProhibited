import {readFile} from 'node:fs/promises';
import {sha256} from './producer.mjs';

export const desireSourceRevision='9e490e804e51eddba51768071e4f08c94aab2ce9';
export const desireSources={
  'dist/v04-desire-account-runtime-case.mjs':'fc4375aa58a4306f134293ebb8c8854e94a75cfc1b859d729d794c58d731ce18',
  'dist/v04-desire-confrontation-case.mjs':'f7c3ca5497841da46c9943a04473c3cd300db5391bef9932a667cf6eae2f6a2f',
  'dist/v04-desire-case.mjs':'cb73f0d96327133c5295b8aa84e5eecb1a63ef511d909d5572e79d06085ed11e',
  'dist/v03-stage2.json':'2c89d87327d76756b8f1756c891e173c2fee7fbbc85d05d85158440cfa4f026f',
  'docs/v04-desire-confrontation-plan.md':'edc4bcf13939b6baf0b62f1549fc3c24caf61a711cf4935e955e967a04b94200',
};

export async function loadDesireSource() {
  for(const [path,digest] of Object.entries(desireSources)) {
    if(sha256(await readFile(new URL('../../'+path,import.meta.url)))!==digest) throw new Error('desire.r05/'+path+'：固定来源不符');
  }
  const {desireAccountRuntimePack:pack}=await import('../../dist/v04-desire-account-runtime-case.mjs');
  if(pack.id!=='desire'||pack.configId!=='desire-account-runtime-slice'||pack.version!=='v04-desire-account-runtime-slice-6') {
    throw new Error('desire.r05/：运行入口身份不符');
  }
  return pack;
}

export function desireTransfer(pack) {
  const f=pack.fieldOffers;
  const {transfer,witnessId,evidence}=f.witnessedExchange;
  const byId=new Map(pack.actions.map(a=>[a.id,a]));
  const holding=f.prerequisites.find(({when})=>when.holding).when;
  return {id:f.dispute.id,at:f.at,target:f.target,source:transfer.toId,handler:witnessId,recipient:transfer.fromId,
    present:[...f.parties,witnessId],requires:holding.requires,receipt:evidence.id,
    cost:byId.get(f.offers[0].exchange.actionId).cost,immediate:true,
    reverse:{object:transfer.objectId,from:transfer.fromId,to:transfer.toId},
    gather:{participants:byId.get(f.convene).actorMoves.map(move=>move.actorId),cost:byId.get(f.convene).cost},
    quotes:f.offers.map(({id,amount,unit,previousOfferId,when,actionId})=>{
      const action=byId.get(actionId);
      return {id,amount,unit,requires:when?.requires??[],cost:action.cost,confirm:action.requiresConfirmation===true,
        ...(previousOfferId?{previous:previousOfferId}:{}),...(action.grant?{fact:action.grant}:{})};
    }),
  };
}
