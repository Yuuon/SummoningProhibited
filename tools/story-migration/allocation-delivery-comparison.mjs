import {allocationMappings} from './allocation-comparison.mjs';
import {runCandidateComparison} from './candidate-world-comparison.mjs';

export const deliveryMappings={
  'despair.r05':{
    ...allocationMappings['despair.r05'],scope:'allocation-delivery',
    delivery:{
      preserve:{offer:'act_handover_spot_preserve_seats',assets:['便携补给','足额酬金现银','可即时兑现契书']},
      divert:{offer:'act_deal_diverted_seat_hero',assets:['撤离席位号牌','随席口粮包']},
    },
  },
};
runCandidateComparison(import.meta.url,deliveryMappings,{ledgerSha256:'499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469'});
