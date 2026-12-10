const split=route=>route.trim().split(/\s+/);
const plan=(main,result,extras)=>({main:split(main),result,extras:extras.map(split)});

const triumphStart=`act_inquire_decoy_cortege act_inspect_dual_contracts act_inspect_secret_detour e-carriage-registry
  act_inspect_postwar_registry act_retrieve_neutral_token act_question_fake_insider e-registry-alley act_identify_envoy act_talk_envoy`;
const triumphEnd='act_retell_west_watergate act_repatriate_envoy';
const pursuitOpen='do-id-a go-0-1 do-id-b identify open';
const trendCross='do-first go-0-1 do-id-a do-id-b identify open go-1-0 do-typo go-0-1 do-cross';
const royalOpen='go-0-1 do-id-a go-1-2 do-id-b identify open';
const royalEnd='go-2-1 do-front do-truth go-1-2 do-fake do-abandon agree send';

export const routes={
  'triumph.r08':plan(`${triumphStart} ${triumphEnd}`,[12,11,94],[
    `${triumphStart} act_retell_south_avenue act_retell_north_postroad ${triumphEnd}`,
    `e-carriage-alley act_inspect_discarded_invite e-alley-carriage act_inspect_dual_contracts e-carriage-alley
      e-alley-registry act_inspect_postwar_registry e-registry-carriage e-carriage-alley act_identify_envoy act_urge_investiture act_talk_envoy`,
  ]),
  'pursuit.r07':plan(`${pursuitOpen} do-guarantor go-1-0 do-record do-filter go-0-1 do-avoid agree send`,[13,12,98],[
    `${pursuitOpen} do-refusal0`,
  ]),
  'trend.r09':plan(`${trendCross} do-warn agree send`,[13,12,98],[`${trendCross} do-refusal0`]),
  'royal-mandate.r12':plan(`${royalOpen} ${royalEnd}`,[14,13,96],[
    `${royalOpen} do-refusal0 ${royalEnd}`,
    'go-0-2 go-2-0 go-0-1 go-1-0',
  ]),
};
