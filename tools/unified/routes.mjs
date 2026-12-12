// Seed-7 witness vectors. Source IDs resolve through the built source map;
// explicit runtime IDs are used where a source action covers several effects.
const words = route => route.trim().split(/\s+/);
const desireJustice = `read-petitions market-lodging read-lodging-book read-arrears-notice lodging-market market-rent-office
  read-delivery-book rent-office-market match-hand match-clip confirm-identity hear-protection`;
const campaign = `hear-war-rumor station-barracks read-royal-pledge barracks-post ask-medic ask-registrar post-warehouse
  match-wrist match-notch confirm-identity hear-compensation`;
const desireTrade = `show-contract compare-archive read-wrist market-clinic check-clinic clinic-market confirm-identity
  invite-parties hear-offer`;
const triumphCorrectionFiles = `act_inspect_errata_handwriting e-scribe-archive act_inspect_war_report act_inspect_field_roster
  e-archive-clinic act_inspect_clinic_register act_inspect_bereaved_verify e-clinic-court act_inspect_eulogy_seal e-court-scribe`;
const reformCorrectionFiles = 'do-id-a do-ticket go-0-1 do-id-b do-clock go-1-2';
const filedDossier = 'do-draft go-0-1 do-id-a go-1-2 do-id-b identify open do-statement do-proof do-file';
const departureRoutes = {
  'cult.r07':'do-id-a go-0-1 do-message do-map go-1-2 do-id-b identify open do-alone do-trust agree send',
  'fall.r07':'do-id-a do-piece go-0-1 do-id-b do-notes go-1-2 identify open do-clear do-statement agree send',
  'desire.r07':'do-id-a do-record go-0-1 do-id-b do-letter do-escort go-1-2 identify open do-quiet do-meet agree send',
};
const rationToDepot='act_inspect_empty_voucher_stub e-ration-logistics act_inspect_bounty_transcript e-logistics-depot';
const routes = {
  'despair.r05':rationToDepot+' act_dispatch_spot_bounty e-depot-berth act_verify_non_refugee_seat e-berth-walkway '+
    'act_identify_hero act_talk_hero act_verify_spot_bounty_walkway act_handover_spot_preserve_seats act_repatriate_hero',
  'desire.r11':'do-id-a do-chain go-0-1 do-id-b do-original identify open do-compare do-cancel do-audit agree send',
  'outsider.r11':'do-id-a go-0-1 do-id-b do-fake go-1-2 do-audit do-strip identify open do-receipt agree send',
  'reform.r06':'act_inspect_return_slip e-gatestall-pumphouse act_inspect_calibration_ledger act_inspect_original_params e-pumphouse-dutyroom act_inspect_shift_roster act_summon_duty_technician e-dutyroom-demofield act_test_original_params act_tech_review_reproducible_data act_identify_eve act_talk_eve act_complete_demo_handover_eve act_repatriate_eve',
  'outsider.r06':'act_inspect_dispatch_slip e-poststation-ceremony act_inspect_ceremony_register act_inspect_initial_oath e-ceremony-outpost act_inspect_capital_preorder e-outpost-witness act_verify_oath_order_mismatch act_arrange_witness_attendance e-witness-outpost act_complete_onsite_witness act_identify_hero act_talk_hero act_witness_resolve_oath_hero act_repatriate_hero',
  'trend.r07':'do-id-a do-letter do-leave go-0-1 do-id-b go-1-2 do-schedule identify open do-show agree send',
  'fall.r04':'do-id-a do-safe do-voice go-0-1 do-id-b go-1-2 do-scene identify open do-judge agree send',
  'desire.r10':'do-id-a go-0-1 do-id-b go-1-2 identify open go-2-1 do-track do-limit go-1-2 do-neutral do-trial agree send',
  'lost.r05':'do-id-a do-stall do-redeem go-0-1 do-id-b identify open do-restored do-promise do-signed agree send',
  'fall.r08':'do-id-a go-0-1 do-id-b do-secret go-1-2 do-power do-chain identify open do-private do-court agree send',
  'trend.r08':'do-copy go-0-1 do-private do-id-a do-id-b identify open do-check do-destroy agree send',
  'despair.r07':'do-id-a go-0-1 do-seal go-1-2 do-id-b identify open do-quiet do-joint agree send',
  'reform.r12':'do-id-a do-sketch go-0-1 do-id-b do-joint do-manual go-1-2 do-witness do-seal do-shared identify open agree send',
  'fall.r05':'do-id-a do-letter do-witness do-seal go-0-1 do-id-b identify open do-sign agree send',
  'despair.r11':'do-id-a do-plan go-0-1 do-id-b do-trial do-core do-beacon identify open agree send',
  'reform.r10':'do-id-a go-0-1 do-id-b do-stop do-separate go-1-2 do-backup do-drill identify open agree send',
  'lost.r12':'do-id-a do-stop go-0-1 do-id-b do-waiver identify open do-choice agree send',
  'trend.r12':'go-0-1 do-id-b go-1-2 do-id-a do-cancel do-pass identify open do-leave agree send',
  'lost.r06':'do-id-b go-0-1 do-id-a do-decay identify open do-show do-demo agree send',
  'lost.r09':'do-id-a do-piece go-0-1 do-id-b go-1-2 identify open do-cross do-trial do-recover agree send',
  ...departureRoutes,
  'fall.r09': 'do-id-a do-id-b go-0-1 do-burn go-1-2 do-log do-cross identify open do-reason do-sign agree send',
  'despair.r08': 'do-id-a do-guide go-0-1 do-mark go-1-2 do-verify do-id-b identify open do-evacuate agree send',
  'despair.r10': 'do-id-a do-main go-0-1 do-id-b do-reserve do-signal identify open do-handoff agree send',
  'reform.r09': 'do-id-a do-curve go-0-1 do-id-b do-fault go-1-2 do-retest do-rules identify open agree send',
  'uprising.r11': 'do-id-b do-raw go-0-1 do-id-a do-stop go-1-2 do-protect do-reveal identify open agree send',
  'trend.r04': 'do-id-a do-risk go-0-1 do-id-b go-1-2 do-receipt identify open do-stop do-takeover agree send',
  'pursuit.r11': 'do-id-a do-stamp go-0-1 do-id-b do-order do-chain do-audit go-1-2 identify open do-stop agree send',
  'fall.r11': 'do-id-a do-origin do-ink go-0-1 do-id-b go-1-2 do-check do-appeal identify open do-stop agree send',
  'lost.r11': 'do-id-a do-time go-0-1 do-entry go-1-2 do-id-b do-order identify open do-repair agree send',
  'fall.r06': 'do-clock do-civil go-0-1 do-id-a do-order go-1-2 do-id-b do-timeline identify open do-witness agree send',
  'fall.r10': 'do-id-a do-patrol do-route go-0-1 do-id-b go-1-2 do-receive identify open do-safe agree send',
  'fall.r12': filedDossier+' go-2-0 do-public go-0-2 agree send',
  'royal-mandate.r04': `act_check_buckle act_ask_caravan e-lower-court act_read_ledger act_inspect_survey e-court-lower
    e-lower-yard act_identify_hero act_talk_hero act_persuade_hero act_repatriate_hero`,
  'royal-mandate.r05': `observe:hs_supply_desk use:hs_exchange_shop:echo-clip move:e-lower-court talk:hs_treasury_office
    observe:hs_protocol_window move:e-court-lower move:e-lower-lodge focus:hs_lodge_resident verify:hs_lodge_resident
    persuade:hs_lodge_resident observe:hs_return_opening return:hs_lodge_resident`,
  'royal-mandate.r07': 'go-0-1 do-id-b do-guard do-patrol do-exit do-safe go-1-2 identify open agree send',
  'royal-mandate.r08': 'go-0-1 do-id-a go-1-0 do-id-b go-0-2 identify open go-2-1 do-truth go-1-2 do-private do-origin do-trust agree send',
  'royal-mandate.r09': 'do-id-b do-supply go-0-1 do-id-a do-truth go-1-2 do-movement identify open do-verify do-escape agree send',
  'royal-mandate.r10': 'do-id-b go-0-1 do-id-a do-truth go-1-2 identify open do-safe agree send',
  'royal-mandate.r11': 'do-id-a go-0-2 do-id-b identify open do-refusal0 do-servant go-2-1 do-home go-1-2 do-reason do-release agree send',
  'royal-mandate.r12': 'go-0-1 do-id-a go-1-2 do-id-b identify open go-2-1 do-front do-truth go-1-2 do-fake do-abandon agree send',
  'war.r05': `${campaign} warehouse-archive read-field-order verify-order-dispatch archive-warehouse present-dismissal return-guest`,
  'war.r07': 'read-receipt station-gate sign-gate register-gate ask-medic ask-registrar post-warehouse match-wrist match-notch identify explain-return personal-confirm manual-return',
  'war.r09': 'do-id-a go-0-1 do-id-b do-war go-1-2 do-mage identify open do-match do-divert do-escape agree send',
  'war.r10': 'do-id-a go-0-1 do-id-b go-1-2 identify open do-cloak go-2-1 do-plot go-1-2 do-proof do-escape agree send',
  'outsider.r04':`act_inspect_tailor_order e-tailor-gatewatch act_inspect_gate_register act_inspect_gate_dispatch
    e-gatewatch-verification act_inspect_detention_roster e-verification-muster act_lift_family_detention
    act_confirm_families_evacuated act_expose_fake_dispatch act_identify_hero act_talk_hero act_agree_hero act_repatriate_hero`,
  'outsider.r05': `act_inspect_ducal_workorder act_inspect_twin_seals e-forger-registry act_ask_registrar_denial
    act_compare_seal_samples e-registry-protocol act_inspect_private_summon act_inspect_payout_warrant e-protocol-forger
    act_witness_portable_payout act_identify_hero act_talk_hero act_confirm_settlement_hero act_repatriate_hero`,
  'outsider.r08': 'do-id-a do-page go-0-1 do-id-b go-1-2 do-private identify open do-secret do-origin agree send',
  'outsider.r09': 'do-id-a go-0-2 do-id-b identify open go-2-0 do-receipt go-0-1 do-order go-1-2 do-chain agree send',
  'outsider.r10': 'do-id-a go-0-1 do-id-b go-1-2 identify open do-cross go-2-0 do-meet go-0-2 do-backup do-window agree send',
  'triumph.r05': `act_ask_scrip_inquiry act_inspect_scrip_number e-pawn-archive act_inspect_spoils_registry
    act_inspect_portable_rule e-archive-guild act_inspect_fief_ban act_inspect_fair_table e-guild-pawn act_identify_hero
    act_talk_hero act_settle_hero_spoils_trade act_confirm_trade_hero act_repatriate_hero`,
  'triumph.r04': `act_inspect_army_seal act_inspect_shortage_list e-clinic-archive act_inspect_modest_merit
    act_inspect_allotment_ledger e-archive-commissariat act_complete_kin_signoff e-commissariat-clinic
    act_execute_clinic_handover act_identify_hero act_talk_hero act_confirm_handover_hero act_repatriate_hero`,
  'triumph.r06': `act_inspect_repair_crest e-stall-archive act_inspect_banner_receipt act_inspect_war_end e-archive-stall
    act_identify_hero act_talk_hero e-stall-court act_inspect_oath_expiry act_inspect_ceremonial_draft e-court-stall
    act_witness_flag_return act_confirm_handover_hero act_repatriate_hero`,
  'triumph.r07': `act_ask_ceremonial_proxy act_inspect_proxy_register act_urge_public_leave e-plaza-quarters
    act_inspect_veteran_imprint act_inspect_fallen_roster act_arrange_roster_handover e-quarters-alcove
    act_identify_captain act_persuade_without_handover act_talk_captain act_present_handover_captain act_repatriate_captain`,
  'triumph.r08': `act_inquire_decoy_cortege act_inspect_dual_contracts act_inspect_secret_detour e-carriage-registry
    act_inspect_postwar_registry act_retrieve_neutral_token act_question_fake_insider e-registry-alley act_identify_envoy
    act_talk_envoy act_retell_west_watergate act_repatriate_envoy`,
  'triumph.r09': `${triumphCorrectionFiles} act_identify_hero act_talk_hero act_reconcile_rosters act_publish_correction
    act_confirm_correction_hero act_repatriate_hero`,
  'outsider.r12': 'do-id-a do-first do-second go-0-1 do-id-b go-1-2 identify open do-public do-choice agree send',
  'triumph.r11': 'do-id-a do-witness go-0-1 do-id-b go-1-2 identify open do-order do-match do-hearing agree send',
  'triumph.r12': 'do-id-a go-0-1 do-id-b go-1-2 do-permit do-clerk identify open do-refuse do-archive agree send',
  'cult.r12': 'do-id-a do-id-b go-0-1 do-proof do-channel do-speak go-1-2 do-exit identify open agree send',
  'triumph.r10': 'do-id-a do-id-b go-0-2 identify open go-2-1 do-window go-1-2 do-side do-leave agree send',
  'despair.r04': `act_inspect_returned_seat_slip e-camp-ferry act_rollcall_ferry e-ferry-command act_inspect_command_stay_roster
    act_dispatch_adjutant e-command-shelter act_rollcall_shelter e-shelter-pass act_adjutant_takeover_pass act_identify_hero
    act_talk_hero act_confirm_handover_hero act_repatriate_hero`,
  'despair.r06': `act_inspect_bell_workorder e-gatewright-command act_inspect_solo_commission_stub act_issue_original_handover_order
    e-command-garrison act_lead_relief_squad e-garrison-gatehouse act_confirm_relief_takeover act_identify_hero
    act_talk_hero act_confirm_handover_hero act_repatriate_hero`,
  'despair.r09': 'do-id-a do-check do-engineer go-0-1 do-id-b go-1-2 do-capacity identify open do-transfer agree send',
  'despair.r12': 'do-id-a do-capacity go-0-1 do-id-b do-survey do-receive identify open agree send',
  'pursuit.r04': 'do-id-a go-0-1 do-local go-1-0 do-clear go-0-2 do-id-b do-rescue do-safe identify open agree send',
  'pursuit.r06': 'do-id-a do-id-b go-0-1 do-proof do-person do-transfer identify open agree send',
  'cult.r08': 'do-id-b do-patrol go-0-1 do-id-a do-sign do-watch go-1-2 identify open do-verify do-avoid agree send',
  'war.r04': 'go-0-1 do-id-a go-1-2 do-id-b do-guard identify open do-leave do-escape agree send',
  'reform.r08': 'reform-copy reform-witness identify-works-eve reform-wish go-control reform-condition go-works offer:eve:review-paper return:eve',
  'reform.r11': `${reformCorrectionFiles} identify open do-hearing do-public agree send`,
  'uprising.r04': 'do-id-a do-hospital go-0-1 do-id-b do-road do-trap go-1-2 do-receive go-2-1 do-rescue go-1-2 identify open agree send',
  'uprising.r05': 'do-id-a do-account go-0-1 do-id-b do-list identify open do-deal do-sign agree send',
  'uprising.r06': 'do-id-a do-terms do-paid go-0-1 do-id-b identify open do-cut do-witness do-handover agree send',
  'uprising.r07': 'do-id-a do-id-b go-0-1 do-proof go-1-0 do-trap do-partner go-0-1 do-neutral identify open agree send',
  'uprising.r08': 'go-0-1 do-id-a go-1-0 do-id-b go-0-2 identify open go-2-1 do-chip go-1-0 do-trap go-0-2 do-quiet do-verify agree send',
  'uprising.r09': 'do-id-a go-0-1 do-id-b identify open go-1-0 do-stub do-clean go-0-1 do-cross agree send',
  'uprising.r10': 'go-0-1 do-id-a go-1-0 do-id-b go-0-2 identify open go-2-0 do-main go-0-1 do-backup go-1-2 do-sign do-escape agree send',
  'uprising.r12': 'do-id-b go-0-1 do-id-a do-promise go-1-2 do-wire do-connect identify open do-public agree send',
  'lost.r04': `read-route-notice square-arch inspect-arrival-fold arch-square square-station hear-guide station-square match-sole
    match-cloth confirm-traveler hear-handoff square-station reserve-bunk receive-guide station-square show-handoff return-lost-traveler`,
  'lost.r07': 'do-id-a do-slips go-0-1 do-id-b identify open do-escort do-record do-handoff agree send',
  'lost.r08': 'do-id-b go-0-1 do-id-a identify open go-1-0 do-sealed go-0-1 do-private agree send',
  'lost.r10': 'do-id-a go-0-1 do-id-b do-window go-1-2 do-safe identify open do-abort do-survey agree send',
  'desire.r04': `${desireJustice} market-lodging reserve-shelter check-in-lodgers lodging-market show-shelter-receipt return-writer`,
  'desire.r05': `market-broker ask-clerk broker-market ${desireTrade} settle-one return-hero`,
  'desire.r06': 'do-id-a go-0-2 do-id-b identify open go-2-1 do-terms go-1-2 do-empty go-2-1 do-witness go-1-2 do-breach do-cancel agree send',
  'desire.r08': 'do-id-a do-detail go-0-1 do-id-b do-resonance go-1-2 identify open do-private do-verify agree send',
  'desire.r09': 'do-id-a go-0-1 do-id-b go-1-2 identify open go-2-0 do-delivery go-0-2 do-guest do-match do-break agree send',
  'desire.r12': 'do-id-a go-0-1 do-id-b identify open go-1-0 do-notice go-0-1 do-name do-proof do-cancel agree send',
  'cult.r05': 'do-id-a go-0-1 do-id-b do-list do-release identify open do-expose do-watch agree send',
  'cult.r04': 'do-ration go-0-1 do-id-a do-id-b do-rotation go-1-2 do-meet do-rescue identify open agree send',
  'cult.r06': 'do-id-a do-order go-0-1 do-id-b do-altar go-1-2 identify open do-cut do-verify go-2-1 do-halt go-1-2 agree send',
  'cult.r09': 'do-id-b go-0-1 do-id-a identify open go-1-0 do-purge go-0-1 do-witness do-period agree send',
  'cult.r10': 'do-id-a go-0-1 do-id-b do-false go-1-2 do-back identify open do-ready do-main do-handoff agree send',
  'cult.r11': 'do-id-a do-time go-0-1 do-id-b do-command go-1-2 identify open do-safe do-protect do-cut agree send',
  'trend.r05': 'do-id-b do-books go-0-1 do-id-a go-1-2 identify open do-money do-paid agree send',
  'trend.r06': 'do-id-a go-0-1 do-id-b identify open go-1-0 do-order do-print go-0-1 do-private agree send',
  'trend.r09': 'do-first go-0-1 do-id-a do-id-b identify open go-1-0 do-typo go-0-1 do-cross do-warn agree send',
  'trend.r10': 'do-id-b do-alley go-0-1 do-id-a go-1-2 identify open do-standby do-anon do-leave agree send',
  'trend.r11': 'do-bill do-original go-0-1 do-id-a go-1-2 do-id-b identify open do-source go-2-0 do-stop go-0-2 do-release agree send',
  'pursuit.r05': 'do-id-b do-authority go-0-1 do-id-a identify open do-empty do-guarantee do-sign agree send',
  'pursuit.r07': 'do-id-a go-0-1 do-id-b identify open do-guarantor go-1-0 do-record do-filter go-0-1 do-avoid agree send',
  'pursuit.r08': 'do-id-a do-invite go-0-1 do-id-b do-silent identify open do-verify agree send',
  'pursuit.r09': 'do-id-a go-0-1 do-id-b identify open go-1-0 do-missing do-tags go-0-1 do-past do-now agree send',
  'pursuit.r10': 'do-id-a go-0-1 do-id-b do-main go-1-2 do-spare identify open do-time do-escape agree send',
  'pursuit.r12': 'do-id-a do-clean go-0-1 do-id-b do-neutral identify open do-check agree send',
};
export const primaryRoutes = Object.fromEntries(Object.entries(routes).map(([row,route]) => [row,words(route)]));
const trendR05AtOpening='go-0-1 do-id-a go-1-0 do-id-b go-0-2 identify open go-2-0 do-books';
export const trendR05OriginalRoutes=[
  words(trendR05AtOpening+' go-0-2 do-money do-paid agree send'),
  words(trendR05AtOpening+' do-empty go-0-2 do-exit accept send'),
];
export const crossSiteHandoffRoutes={
  dispatchFirst:words('do-engineer do-id-a do-check go-0-1 do-id-b go-1-2 do-capacity identify open do-transfer agree send'),
  dispatchAfterOpening:words('go-0-2 do-capacity go-2-0 do-id-a do-check go-0-1 do-id-b go-1-2 identify open go-2-0 do-engineer go-0-2 do-transfer agree send'),
  refusal:words('do-brief do-id-a go-0-1 do-id-b go-1-2 identify open do-refusal0'),
};
export const pursuitR12Revisit=words('do-id-a go-0-1 do-id-b identify open do-neutral go-1-0 do-clean go-0-1 do-check agree send');
export const pursuitR04RescueFirst=words('do-id-a go-0-2 do-rescue go-2-1 do-local go-1-0 do-clear go-0-2 do-safe do-id-b identify open agree send');
export const uprisingR04OpenFirst=words('do-id-a do-hospital go-0-1 do-id-b do-road do-trap go-1-2 identify open do-receive go-2-1 do-rescue go-1-2 agree send');
export const uprisingR12OpenFirst=words('do-id-b go-0-1 do-id-a go-1-2 identify open do-wire do-connect go-2-1 do-promise go-1-2 do-public agree send');
export const trendR04Revisit=words('do-id-a go-0-1 do-id-b go-1-2 do-receipt go-2-0 do-risk go-0-2 identify open do-stop go-2-1 go-1-2 do-takeover agree send');
export const uprisingR11PublishFirst=words('do-raw go-0-1 do-stop go-1-2 do-protect do-reveal go-2-1 do-id-a go-1-2 go-2-0 do-id-b go-0-1 go-1-2 identify open agree send');
// Reach both sides of the cutoff using only original edges.
export function relocationLimits(row,steps=primaryRoutes[row],refusal='do-refusal0',move=id=>id) {
  const escort=row==='trend.r07', relocation=escort?2:7, offer=steps.length-2;
  const pad=(index,time=31)=>{
    const route=steps.slice(0,index), origin=escort&&index===relocation;
    if((time-route.length)%2) route.push(...(origin?['go-0-1','go-1-2','go-2-0']:['go-2-0','go-0-1','go-1-2']).map(move));
    const cycle=origin?['go-0-1','go-1-0']:['go-2-1','go-1-2'];
    while(route.length<time) route.push(...cycle.map(move));
    return route;
  };
  const exhausted=[relocation,offer-1,offer].map(index=>({path:pad(index),last:steps[index]}));
  exhausted.push({path:pad(relocation),last:refusal});
  return {exhausted,success:[...pad(offer,30),...steps.slice(offer)]};
}
export const relocationFirst={
  'trend.r07':words('do-letter do-leave do-id-a go-0-1 do-id-b go-1-2 identify open do-schedule do-show agree send'),
  'despair.r07':words('go-0-2 do-quiet go-2-1 do-seal go-1-2 do-joint go-2-0 do-id-a go-0-2 do-id-b identify open agree send'),
};
export const relocationRevisits={
  'trend.r07':words('do-id-a do-letter do-leave go-0-1 do-id-b go-1-2 do-schedule go-2-0 go-0-2 identify open do-show agree send'),
  'despair.r07':words('do-id-a go-0-1 do-seal go-1-2 do-id-b identify open do-quiet go-2-1 go-1-2 do-joint agree send'),
};
export function custodyDeadlines(row,steps=primaryRoutes[row],move=id=>id) {
  const shared=row==='reform.r12';
  return (shared?[8,9,12]:[3,9]).map(index=>{
    const path=steps.slice(0,index);
    if(path.length%2===0) path.push(...['go-2-0','go-0-1','go-1-2'].map(move));
    const cycle=shared?['go-2-1','go-1-2']:index===3?['go-0-1','go-1-0']:['go-1-0','go-0-1'];
    for(let n=path.length;n<31;n+=2) path.push(...cycle.map(move));
    return {path,last:steps[index]};
  });
}
export const custodyFirst={
  'reform.r12':words('go-0-1 do-joint do-manual go-1-2 do-witness do-seal do-shared go-2-0 do-id-a do-sketch go-0-1 do-id-b go-1-2 identify open agree send'),
  'fall.r05':words('do-witness do-seal do-letter do-id-a go-0-1 do-id-b identify open do-sign agree send'),
};
export const custodyRevisits={
  'reform.r12':words('do-id-a do-sketch go-0-1 do-id-b do-joint do-manual go-1-2 do-witness do-seal go-2-1 go-1-2 do-shared identify open agree send'),
  'fall.r05':words('do-id-a do-witness do-seal go-0-1 do-id-b identify open go-1-0 do-letter go-0-1 do-sign agree send'),
};
// Legal movement only. Both the raw-source and browser routes use these
// prefixes, including a late verification before identification in the two-site case.
export function continuityDeadlines(row,steps=primaryRoutes[row],move=id=>id) {
  const trial=row==='despair.r11';
  return [trial?5:4,trial?6:7,steps.length-2].map((index,i)=>{
    const path=steps.slice(trial&&i===1?1:0,index);
    if(path.length%2===0) path.push(...(i===0?['go-1-0','go-0-2','go-2-1']:['go-2-0','go-0-1','go-1-2']).map(move));
    const cycle=trial||i===0?['go-1-0','go-0-1']:['go-2-1','go-1-2'];
    for(let n=path.length;n<31;n+=2) path.push(...cycle.map(move));
    return {path,last:steps[index]};
  });
}
export const continuityFirst={
  'despair.r11':words('do-plan go-0-1 do-trial do-core do-beacon do-id-b go-1-0 do-id-a go-0-1 identify open agree send'),
  'reform.r10':words('go-0-2 do-backup go-2-1 do-stop do-separate go-1-2 do-drill go-2-0 do-id-a go-0-1 do-id-b go-1-2 identify open agree send'),
};
export const continuityRevisits={
  'despair.r11':words('do-id-a do-plan go-0-1 do-id-b do-trial do-core go-1-0 go-0-1 do-beacon identify open agree send'),
  'reform.r10':words('do-id-a go-0-1 do-id-b do-stop do-separate go-1-2 do-backup go-2-1 go-1-2 do-drill identify open agree send'),
};
export const arrangementFirst={
  'lost.r12':words('go-0-1 do-waiver do-id-b go-1-0 do-id-a do-stop go-0-1 identify open do-choice agree send'),
  'trend.r12':words('go-0-2 do-cancel do-pass do-id-a go-2-1 do-id-b go-1-2 identify open do-leave agree send'),
};
export const arrangementRevisits={
  'lost.r12':words('do-id-a do-stop go-0-1 do-id-b do-waiver identify open do-choice go-1-0 go-0-1 agree send'),
  'trend.r12':words('go-0-1 do-id-b go-1-2 do-id-a do-cancel do-pass identify open do-leave go-2-1 go-1-2 agree send'),
};
export function independentReviewPaths() {
  const main=primaryRoutes['fall.r04'], dialogue=words('do-id-a go-0-1 do-id-b go-1-2 identify open');
  const pad=(steps,place,time=31)=>{
    const prefix=[...steps], next=(place+1)%3, third=(place+2)%3;
    const edge=(a,b)=>'go-'+a+'-'+b;
    if((time-prefix.length)%2) prefix.push(edge(place,next),edge(next,third),edge(third,place));
    while(prefix.length<time) prefix.push(edge(place,next),edge(next,place));
    return prefix;
  };
  const first=words('do-safe do-voice do-id-a go-0-1 do-id-b go-1-2 do-scene identify open do-judge');
  return {
    dialogue,early:[...dialogue,'do-refusal0'],late:[...dialogue,'do-scene','do-refusal0'],
    revisit:[...first,'go-2-1','go-1-2','agree','send'],
    delayed:words('do-safe do-id-a go-0-1 do-id-b go-1-2 do-scene go-2-0 do-voice go-0-2 identify open do-judge agree send'),
    deadlines:[...[1,2,6,9,10].map(i=>[...pad(main.slice(0,i),i<3?0:2),main[i]]),
      [...pad(dialogue,2),'do-refusal0']],
    success:[...pad(main.slice(0,10),2,30),'agree','send'],
  };
}

export function testimonyPaths() {
  const path=primaryRoutes['fall.r08'];
  const pad=(index,time=31)=>{
    const prefix=path.slice(0,index);
    if((time-prefix.length)%2) prefix.push('go-2-0','go-0-1','go-1-2');
    while(prefix.length<time) prefix.push('go-2-1','go-1-2');
    return prefix;
  };
  return {
    early:words('do-id-a go-0-1 do-id-b go-1-2 identify open do-refusal0'),
    late:[...path.slice(0,10),'do-refusal0'],
    revisit:[...path.slice(0,10),'go-2-1','go-1-2',...path.slice(10)],
    deadlines:[9,10,11].map(i=>[...pad(i),path[i]]).concat([[...pad(10),'do-refusal0']]),
    success:[...pad(11,30),'agree','send'],
  };
}

// Two sites only. Every return to the review adds exactly two hours.
export function privateReviewPaths() {
  const path=primaryRoutes['trend.r08'];
  const visit=(n,times)=>[...path.slice(0,n),...Array.from({length:times},()=>['go-1-0','go-0-1']).flat()];
  return {
    early:words('go-0-1 do-private do-id-a do-id-b identify open do-refusal0'),
    late:[...path.slice(0,8),'do-refusal0'],
    revisit:[...visit(8,1),...path.slice(8)],
    deadlines:[[...visit(7,12),'do-check'],[...visit(7,12),'do-refusal0'],[...visit(8,11),'do-destroy','agree']],
    success:[...visit(9,10),'agree','send'],
  };
}

export const trialRevisits={
  'lost.r06':words('do-id-b go-0-1 do-id-a do-decay identify open do-show go-1-0 go-0-1 do-demo agree send'),
  'lost.r09':words('do-id-a do-piece go-0-1 do-id-b go-1-2 identify open do-cross do-trial go-2-1 go-1-2 do-recover agree send'),
};
// Original map cycles, including the triangle for odd padding.
export function reliefPad(prefix,site,cycle,time) {
  const path=[...prefix], [via,third]=cycle.filter(other=>other!==site);
  if((time-path.length)%2) path.push('e-'+site+'-'+via,'e-'+via+'-'+third,'e-'+third+'-'+site);
  while(path.length<time) path.push('e-'+site+'-'+via,'e-'+via+'-'+site);
  if(path.length!==time) throw Error('Invalid relief boundary');
  return path;
}
export const reliefCycles={
  'reform.r06':['demofield','dutyroom','pumphouse'],
  'outsider.r06':['outpost','witness','ceremony'],
};
export const reliefRecovery=words('act_inspect_return_slip e-gatestall-pumphouse act_inspect_calibration_ledger act_inspect_original_params e-pumphouse-dutyroom act_inspect_rushed_params act_inspect_shift_roster act_summon_duty_technician e-dutyroom-demofield act_test_wrong_params act_identify_eve act_talk_eve act_debate_stop_eve act_present_wrong_params_eve act_present_unverified_arrival_eve act_test_original_params act_present_data_only_eve act_tech_review_reproducible_data act_complete_demo_handover_eve act_repatriate_eve');
export const reliefEarly={
  'reform.r06':words('act_inspect_return_slip e-gatestall-pumphouse act_inspect_calibration_ledger act_inspect_original_params e-pumphouse-dutyroom act_inspect_rushed_params act_inspect_shift_roster act_summon_duty_technician e-dutyroom-demofield act_test_wrong_params act_identify_eve act_debate_stop_eve act_present_wrong_params_eve act_present_unverified_arrival_eve act_test_original_params act_present_data_only_eve act_tech_review_reproducible_data act_talk_eve act_complete_demo_handover_eve act_repatriate_eve'),
  'outsider.r06':words('act_inspect_dispatch_slip e-poststation-ceremony act_inspect_ceremony_register act_inspect_initial_oath e-ceremony-outpost act_inspect_capital_preorder e-outpost-witness act_verify_oath_order_mismatch act_inspect_witness_statement act_arrange_witness_attendance e-witness-outpost act_identify_hero act_accuse_duke_motive_hero act_present_order_without_witness_hero act_present_written_witness_only_hero act_complete_onsite_witness act_talk_hero act_witness_resolve_oath_hero act_repatriate_hero'),
};
export const reliefRevisits={
  'reform.r06':words('act_inspect_return_slip e-gatestall-pumphouse act_inspect_calibration_ledger act_inspect_original_params e-pumphouse-dutyroom act_inspect_rushed_params act_inspect_shift_roster act_summon_duty_technician e-dutyroom-demofield act_test_original_params act_test_wrong_params act_tech_review_reproducible_data act_identify_eve act_talk_eve e-demofield-dutyroom e-dutyroom-demofield act_complete_demo_handover_eve act_repatriate_eve'),
  'outsider.r06':words('act_inspect_dispatch_slip e-poststation-ceremony act_inspect_ceremony_register act_inspect_initial_oath e-ceremony-outpost act_inspect_capital_preorder e-outpost-witness act_verify_oath_order_mismatch act_arrange_witness_attendance e-witness-outpost act_complete_onsite_witness act_identify_hero act_talk_hero e-outpost-witness e-witness-outpost act_witness_resolve_oath_hero act_repatriate_hero'),
};
export const signRecovery=words(`act_inspect_army_seal e-clinic-archive act_inspect_modest_merit act_inspect_allotment_ledger
  e-archive-commissariat act_inspect_withheld_copy e-commissariat-clinic act_identify_hero
  act_urge_leave_hero act_incite_accountability_hero act_talk_hero e-clinic-commissariat act_complete_kin_signoff
  e-commissariat-clinic act_inspect_shortage_list act_execute_clinic_handover act_confirm_handover_hero act_repatriate_hero`);
export const signAll=words(`act_ask_cloth_delay act_inspect_army_seal act_inspect_shortage_list e-clinic-archive
  act_inspect_modest_merit act_inspect_allotment_ledger e-archive-commissariat act_complete_kin_signoff
  act_inspect_withheld_copy e-commissariat-clinic act_execute_clinic_handover act_identify_hero act_talk_hero
  act_urge_leave_hero act_incite_accountability_hero act_confirm_handover_hero act_repatriate_hero`);
export function protectedReviewPaths() {
  const route=primaryRoutes['outsider.r04'], entrance=route.slice(0,7);
  const acts=route.slice(7,10), talk=route.slice(10,12), finish=route.slice(12);
  const refusals=words('act_block_minister_first act_urge_hero_missing_proof act_urge_hero_only_dispatch act_urge_hero_only_roster');
  const early=[...entrance,...talk,...refusals,...acts,...finish];
  const late=[...entrance,...acts,...talk,...refusals,...finish];
  const beforeTalk=[...entrance,refusals[0],talk[0],...refusals.slice(1),talk[1],...acts,...finish];
  const all=['act_ask_cloak_colors',...entrance.slice(0,5),'act_ask_verification_pretext',...entrance.slice(5),
    acts[0],acts[1],refusals[0],acts[2],...talk,...refusals.slice(1),...finish];
  const pad=(path,n,time=35)=>[...reliefPad(path.slice(0,n),'muster',['muster','gatewatch','verification'],time),path[n]];
  const deadlines=[pad(route,7),pad(route,8),pad(route,9),pad(beforeTalk,7),pad(beforeTalk,9),pad(route,12)];
  return {early,late,beforeTalk,all,deadlines,success:[...pad(route,12,34),finish[1]]};
}

const signatureRoute=primaryRoutes['triumph.r04'];
export const signRevisit=[...signatureRoute.slice(0,9),'e-clinic-archive','e-archive-clinic',...signatureRoute.slice(9)];
export function signLimits() {
  function pad(route,index,time=27) {
    const prefix=route.slice(0,index);
    const at=route[index]==='act_complete_kin_signoff'?'commissariat':'clinic';
    const other=at==='clinic'?'commissariat':'clinic';
    if((time-index)%2) prefix.push('e-'+at+'-archive','e-archive-'+other,'e-'+other+'-'+at);
    while(prefix.length<time) prefix.push('e-'+at+'-archive','e-archive-'+at);
    return [...prefix,route[index]];
  }
  return {deadlines:[pad(signatureRoute,6),pad(signatureRoute,8),pad(signRecovery,8),pad(signRecovery,9),
    pad(signatureRoute,11)],success:[...pad(signatureRoute,11,26),signatureRoute.at(-1)]};
}

export const escortedReviewVisit=words('do-id-a do-guide go-0-2 do-id-b identify open go-2-1 do-mark go-1-2 do-verify go-2-1 go-1-2 do-evacuate agree send');
export const escortedReviewEdges=words('do-id-a do-guide go-0-1 do-mark go-1-0 go-0-2 go-2-1 go-1-2 go-2-0 go-0-1 go-1-2 do-verify do-id-b identify open do-evacuate agree send');
export function escortedReviewCases() {
  const route=primaryRoutes['despair.r08'];
  const branches=[
    words('do-official do-id-a go-0-2 do-id-b identify open do-refusal0'),
    words('do-official do-id-a do-guide go-0-1 do-mark go-1-2 do-id-b identify open do-refusal0'),
  ];
  const loop=words('go-2-1 go-1-2');
  function pad(prefix,at,time) {
    const path=[...prefix];
    if((time-path.length)%2) path.push(...words(at===0?'go-0-1 go-1-2 go-2-0':'go-2-0 go-0-1 go-1-2'));
    while(path.length<time) path.push(...(at===0?['go-0-1','go-1-0']:loop));
    if(path.length!==time) throw Error('No legal map padding');
    return path;
  }
  const deadlines=[1,2,5,9,10].map(index=>[...pad(route.slice(0,index),index<3?0:2,31),route[index]]);
  deadlines.push([...pad(branches[0].slice(0,-1),2,31),'do-refusal0']);
  return {branches,loop,deadlines,success:[...pad(route.slice(0,-2),2,30),'agree','send']};
}

export function witnessedStatementCases() {
  const route=primaryRoutes['triumph.r12'];
  const loop=['go-2-1','go-1-2'], arrive=route.slice(0,4), published=route.slice(0,9);
  const opened=[...arrive,'identify','open'], filed=route.slice(0,10);
  const refusals=['do-refusal0','do-refusal1'];
  function pad(prefix,time=31) {
    const path=[...prefix];
    if((time-path.length)%2) path.push('go-2-0','go-0-1','go-1-2');
    while(path.length<time) path.push(...loop);
    return path;
  }
  return {
    first:words('go-0-2 do-clerk do-permit go-2-0 do-id-a go-0-1 do-id-b go-1-2 identify open do-refuse do-archive agree send'),
    openFirst:[...opened,'do-clerk','do-permit','do-refuse',...loop,'do-archive','agree','send'],
    revisit:[...filed,...loop,'agree','send'],
    branches:[opened,published].flatMap(prefix=>refusals.map(action=>[...prefix,action])),
    deadlines:[...['do-permit','do-clerk'].map(step=>[...pad(arrive),step]),
      [...pad(route.slice(0,8)),'do-refuse'],
      ...['do-archive',...refusals].map(step=>[...pad(published),step]),[...pad(filed),'agree']],
    success:[...pad(filed,30),'agree','send'],
  };
}

export function contactHandoffCases() {
  const route=primaryRoutes['cult.r04'];
  const early=words('go-0-1 do-id-a do-id-b go-1-2 identify open do-refusal0');
  const late=[...route.slice(0,7),'identify','open','do-refusal0'];
  const loop=['go-2-1','go-1-2'];
  function pad(prefix,time=31) {
    const path=[...prefix];
    if((time-path.length)%2) path.push('go-2-0','go-0-1','go-1-2');
    while(path.length<time) path.push(...loop);
    return path;
  }
  const deadlines=[6,7,10].map(i=>[...pad(route.slice(0,i)),route[i]]);
  deadlines.push([...pad(late.slice(0,-1)),'do-refusal0']);
  return {early,late,deadlines,success:[...pad(route.slice(0,10),30),'agree','send'],
    first:words('do-ration go-0-1 do-rotation go-1-2 do-meet do-rescue go-2-1 do-id-a do-id-b go-1-2 identify open agree send'),
    revisit:[...route.slice(0,8),...loop,...route.slice(8)]};
}

export function accountabilityCases(row) {
  const route=primaryRoutes[row], visit=accountabilityRevisits[row];
  if(row==='desire.r11') {
    // Only the original two-way link. Release and consent are reached at even times.
    const loop=words('go-1-0 go-0-1');
    const roundTrips=n=>Array.from({length:n},()=>loop).flat();
    const branches=[7,8,9].map(n=>[...route.slice(0,n),'do-refusal0']);
    const deadlines=[
      [...route.slice(0,7),...roundTrips(12),'do-compare'],
      [...route.slice(0,7),...roundTrips(11),'do-compare','do-cancel','do-audit'],
      [...route.slice(0,9),...roundTrips(11),'do-refusal0'],
    ];
    return {branches,loop,deadlines,success:[...route.slice(0,10),...roundTrips(10),'agree','send']};
  }
  const early=visit.slice(0,6), late=route.slice(0,9);
  const branches=[early,late].flatMap(prefix=>['do-refusal0','do-refusal1'].map(id=>[...prefix,id]));
  const loop=words('go-2-1 go-1-2');
  function pad(prefix,time) {
    const path=[...prefix];
    if((time-path.length)%2) path.push('go-2-0','go-0-1','go-1-2');
    while(path.length<time) path.push(...loop);
    if(path.length!==time) throw Error('No legal map padding');
    return path;
  }
  const deadlines=[5,6,9,10].map(index=>[...pad(route.slice(0,index),31),route[index]]);
  deadlines.push([...pad(late,31),'do-refusal0']);
  return {branches,loop,deadlines,success:[...pad(route.slice(0,-2),30),'agree','send']};
}
export const accountabilityRevisits={
  'desire.r11':words('do-id-a do-chain go-0-1 do-id-b do-original identify open do-compare do-cancel go-1-0 go-0-1 do-audit agree send'),
  'outsider.r11':words('do-id-a go-0-1 do-id-b go-1-2 identify open go-2-1 do-fake go-1-2 do-audit do-strip go-2-1 go-1-2 do-receipt agree send'),
};
export const alternateRoutes = {
  'despair.r05':words(rationToDepot+' e-depot-berth act_divert_refugee_seat e-berth-walkway act_identify_hero '+
    'act_talk_hero act_execute_seat_diversion_walkway act_deal_diverted_seat_hero act_repatriate_hero'),
  'desire.r10':words('go-0-1 do-track do-limit go-1-2 do-neutral go-2-1 do-id-b go-1-0 do-id-a go-0-2 identify open do-trial agree send'),
  'lost.r05':words('do-id-a do-stall do-redeem go-0-1 do-id-b identify open do-promise do-signed do-restored agree send'),
  'outsider.r04':words(`act_inspect_tailor_order e-tailor-gatewatch act_inspect_gate_register e-gatewatch-verification
    act_inspect_detention_roster e-verification-muster act_lift_family_detention act_confirm_families_evacuated
    act_identify_hero act_talk_hero act_urge_hero_only_roster e-muster-gatewatch act_inspect_gate_dispatch
    e-gatewatch-muster act_expose_fake_dispatch act_agree_hero act_repatriate_hero`),
  'triumph.r04':words(`act_inspect_army_seal e-clinic-archive act_inspect_modest_merit act_inspect_allotment_ledger
    e-archive-commissariat act_complete_kin_signoff e-commissariat-clinic act_inspect_shortage_list act_identify_hero
    act_talk_hero act_execute_clinic_handover act_confirm_handover_hero act_repatriate_hero`),
  'despair.r08':words('do-official do-id-a go-0-1 do-mark go-1-0 do-guide go-0-2 do-id-b identify open do-verify do-evacuate agree send'),
  'desire.r11':words('do-id-a go-0-1 do-id-b identify open do-original go-1-0 do-chain go-0-1 do-compare do-cancel do-audit agree send'),
  'outsider.r11':words('go-0-2 do-audit go-2-0 do-id-a go-0-1 do-id-b do-fake go-1-2 identify open do-strip do-receipt agree send'),
  'reform.r06':words('act_inspect_return_slip e-gatestall-pumphouse act_inspect_calibration_ledger act_inspect_original_params e-pumphouse-demofield act_test_original_params act_identify_eve act_talk_eve act_present_data_only_eve e-demofield-dutyroom act_inspect_shift_roster act_summon_duty_technician e-dutyroom-demofield act_present_unverified_arrival_eve act_tech_review_reproducible_data act_complete_demo_handover_eve act_repatriate_eve'),
  'outsider.r06':words('act_inspect_dispatch_slip e-poststation-ceremony act_inspect_ceremony_register act_inspect_initial_oath e-ceremony-outpost act_inspect_capital_preorder act_identify_hero act_talk_hero act_accuse_duke_motive_hero e-outpost-witness act_verify_oath_order_mismatch act_inspect_witness_statement act_arrange_witness_attendance e-witness-outpost act_present_order_without_witness_hero act_present_written_witness_only_hero act_complete_onsite_witness act_witness_resolve_oath_hero act_repatriate_hero'),
  'trend.r07':words('do-id-a go-0-1 do-id-b go-1-2 do-schedule go-2-0 do-letter do-leave go-0-2 identify open do-show agree send'),
  'fall.r04':words('do-id-a go-0-1 do-id-b go-1-2 identify open do-scene go-2-0 do-safe do-voice go-0-2 do-judge agree send'),
  'fall.r08':words('do-id-a go-0-1 do-id-b go-1-2 identify open do-chain do-power go-2-1 do-secret go-1-2 do-private do-court agree send'),
  'trend.r08':words('go-0-1 do-private do-id-b do-id-a identify open go-1-0 do-copy go-0-1 do-check do-destroy agree send'),
  'despair.r07':words('do-id-a go-0-2 do-id-b identify open do-quiet go-2-1 do-seal go-1-2 do-joint agree send'),
  'reform.r12':words('do-id-a do-sketch go-0-1 do-id-b go-1-2 identify open go-2-1 do-manual do-joint go-1-2 do-witness do-seal do-shared agree send'),
  'fall.r05':words('do-id-a go-0-1 do-id-b identify open go-1-0 do-witness do-seal do-letter go-0-1 do-sign agree send'),
  'despair.r11':words('do-id-a go-0-1 do-id-b identify open go-1-0 do-plan go-0-1 do-trial do-core do-beacon agree send'),
  'reform.r10':words('do-id-a go-0-1 do-id-b go-1-2 identify open do-backup go-2-1 do-stop do-separate go-1-2 do-drill agree send'),
  'lost.r12':words('do-id-a go-0-1 do-id-b identify open do-waiver go-1-0 do-stop go-0-1 do-choice agree send'),
  'trend.r12':words('go-0-1 do-id-b go-1-2 do-id-a identify open do-cancel do-pass do-leave agree send'),
  'lost.r06':words('do-id-b go-0-1 do-id-a identify open do-decay do-show do-demo agree send'),
  'lost.r09':words('do-id-a go-0-1 do-id-b go-1-2 identify open do-cross go-2-0 do-piece go-0-2 do-trial do-recover agree send'),
  'despair.r10':words('do-id-a go-0-1 do-id-b identify open do-reserve go-1-0 do-main go-0-1 do-signal do-handoff agree send'),
  'reform.r09':words('do-id-a go-0-1 do-id-b go-1-2 identify open go-2-1 do-fault go-1-0 do-curve go-0-2 do-retest do-rules agree send'),
  'uprising.r11':words('go-0-1 do-stop do-id-a go-1-0 do-id-b do-raw go-0-2 identify open do-protect do-reveal agree send'),
  'trend.r04':words('do-id-a go-0-1 do-id-b go-1-2 identify open do-receipt go-2-0 do-risk go-0-2 do-stop do-takeover agree send'),
  'pursuit.r11':words('do-id-a go-0-1 do-id-b go-1-2 identify open go-2-1 do-audit do-order go-1-0 do-stamp go-0-1 do-chain go-1-2 do-stop agree send'),
  'fall.r11':words('do-id-a go-0-1 do-id-b go-1-2 identify open do-appeal go-2-0 do-ink do-origin go-0-2 do-check do-stop agree send'),
  'lost.r11':words('do-id-a go-0-2 do-id-b identify open go-2-1 do-entry go-1-0 do-time go-0-2 do-order do-repair agree send'),
  'fall.r06':words('go-0-1 do-id-a go-1-2 do-id-b identify open go-2-0 do-clock do-civil go-0-1 do-order go-1-2 do-timeline do-witness agree send'),
  'uprising.r04':words('do-id-a do-hospital go-0-2 do-receive go-2-1 do-id-b do-road do-trap do-rescue go-1-2 identify open agree send'),
  'pursuit.r12':words('do-clean do-id-a go-0-1 do-id-b identify open do-neutral do-check agree send'),
  'pursuit.r04':words('do-id-a go-0-2 do-id-b identify open do-rescue go-2-1 do-local go-1-0 do-clear go-0-2 do-safe agree send'),
  'pursuit.r06':words('do-id-a do-id-b go-0-1 identify open do-person do-proof do-transfer agree send'),
  'despair.r12':words('do-id-a go-0-1 do-id-b identify open do-survey go-1-0 do-capacity go-0-1 do-receive agree send'),
  'cult.r08':words('do-id-b go-0-1 do-id-a go-1-2 identify open go-2-0 do-patrol go-0-1 do-sign do-watch go-1-2 do-verify do-avoid agree send'),
  'war.r04':words('go-0-1 do-id-a go-1-2 do-id-b identify open do-guard do-leave go-2-0 go-0-2 do-escape go-2-1 go-1-2 agree send'),
  'despair.r09':crossSiteHandoffRoutes.dispatchFirst,
  'fall.r09':words('do-id-b do-id-a go-0-2 do-log identify open go-2-1 do-burn go-1-2 do-cross do-reason do-sign agree send'),
  'uprising.r06':words('go-0-1 do-witness do-id-b do-cut go-1-0 do-paid do-terms do-id-a go-0-1 identify open do-handover agree send'),
  'outsider.r08':words('do-id-a do-page go-0-1 do-id-b go-1-2 identify open do-private do-secret do-origin agree send'),
  'fall.r10':words('do-id-a go-0-1 do-id-b go-1-2 do-receive go-2-0 do-patrol do-route go-0-2 identify open do-safe agree send'),
  ...Object.fromEntries(Object.entries(departureRoutes).map(([row,route])=>
    [row,words(route.replace(/open (do-alone|do-clear|do-quiet)/,'$1 open'))])),
  'cult.r09':words('do-id-b go-0-1 do-id-a do-witness identify go-1-0 do-purge go-0-1 open do-period agree send'),
  'trend.r05':words('do-id-b do-books do-empty go-0-1 do-id-a go-1-2 identify open do-exit accept send'),
  'fall.r12':words(filedDossier+' do-hearing accept send'),
  'royal-mandate.r10':words('do-id-b go-0-1 do-id-a go-1-2 identify open do-fake do-safe accept send'),
  'outsider.r12':words('do-first do-second go-0-2 do-public go-2-1 do-id-b go-1-0 do-id-a go-0-2 identify open do-choice agree send'),
  'cult.r12':words('go-0-1 do-proof do-channel do-speak go-1-2 do-exit go-2-0 do-id-a do-id-b go-0-2 identify open agree send'),
  'triumph.r11':words('do-witness go-0-2 do-order do-match do-hearing go-2-1 do-id-b go-1-0 do-id-a go-0-2 identify open agree send'),
  'triumph.r12':words('do-id-a go-0-1 do-id-b go-1-2 do-clerk do-permit identify open do-refuse do-archive agree send'),
  'uprising.r12':words('go-0-2 do-wire do-connect go-2-0 do-id-b go-0-1 do-id-a go-1-2 identify open go-2-1 do-promise go-1-2 do-public agree send'),
  'war.r07':words('read-receipt station-barracks check-barracks ask-coach barracks-station station-freight wait-freight compare-waybill ask-escort shed-post ask-medic ask-registrar post-warehouse match-wrist match-notch identify ask-both-to-leave choose-return manual-return'),
  'triumph.r09':words(`${triumphCorrectionFiles} act_reconcile_rosters act_publish_correction act_identify_hero act_talk_hero
    act_confirm_correction_hero act_repatriate_hero`),
  'triumph.r10':words('do-id-a do-id-b go-0-1 do-window go-1-2 identify open do-side do-leave agree send'),
  'reform.r11':words(`${reformCorrectionFiles} do-hearing do-public identify open agree send`),
  'lost.r07':words('do-id-a do-slips go-0-1 do-escort do-record do-id-b identify open do-handoff agree send'),
  'lost.r08':words('do-id-b do-sealed go-0-1 do-id-a identify open do-private agree send'),
  'lost.r10':words('do-id-a go-0-1 do-id-b do-window go-1-2 do-safe do-abort do-survey identify open agree send'),
  'cult.r04':words('go-0-1 do-id-a do-id-b go-1-2 identify open do-meet go-2-1 do-rotation go-1-0 do-ration go-0-2 do-rescue agree send'),
  'cult.r06':words('do-id-a do-order go-0-1 do-id-b do-altar go-1-2 identify open do-cut go-2-1 do-halt go-1-2 do-verify agree send'),
  'cult.r10':words('do-id-a go-0-1 do-id-b do-false go-1-2 do-back do-ready do-main identify open do-handoff agree send'),
  'cult.r11':words('do-id-a do-time go-0-1 do-id-b do-command go-1-2 do-protect do-safe do-cut identify open agree send'),
};

export function siteReturnPaths() {
  const path=primaryRoutes['desire.r10'];
  const early=words('do-id-a go-0-1 do-id-b do-track do-limit go-1-2 do-neutral identify open do-trial agree send');
  const pad=(prefix,hour)=>{
    const atBoundary=prefix.findLast(id=>id.startsWith('go-')).endsWith('1');
    const triangle=atBoundary?words('go-1-0 go-0-2 go-2-1'):words('go-2-1 go-1-0 go-0-2');
    const loop=atBoundary?words('go-1-2 go-2-1'):words('go-2-1 go-1-2');
    const moves=(hour-prefix.length)%2?[...prefix,...triangle]:prefix;
    return [...moves,...Array((hour-moves.length)/2).fill(loop).flat()];
  };
  const finish=hour=>[...pad(path.slice(0,11),hour),'do-trial','agree'];
  return {
    early,revisit:[...early.slice(0,-2),'go-2-1','go-1-2','agree','send'],
    branches:[[...path.slice(0,6),'do-refusal0'],[...early.slice(0,9),'do-refusal0']],
    deadlines:[[7,'do-track'],[8,'do-limit'],[10,'do-neutral'],[11,'do-trial'],[11,'do-refusal0']]
      .map(([length,id])=>[...pad(path.slice(0,length),31),id]).concat([finish(30)]),
    success:[...finish(29),'send'],
  };
}

export function pledgedReturnPaths() {
  const path=primaryRoutes['lost.r05'], alternate=alternateRoutes['lost.r05'];
  const ready=path.slice(0,-2), dialogue=words('do-id-a do-stall go-0-1 do-id-b identify open');
  const pad=(prefix,hour=31)=>{
    const away=prefix.filter(id=>id.startsWith('go-')).length%2;
    const cycle=away?['go-1-0','go-0-1']:['go-0-1','go-1-0'];
    return [...prefix,...Array((hour-prefix.length)/2).fill(cycle).flat()];
  };
  return {
    revisit:words('do-id-a do-stall go-0-1 do-promise do-signed do-id-b identify open go-1-0 do-redeem go-0-1 do-restored agree send'),
    early:words('go-0-1 do-promise do-signed go-1-0 do-id-a do-stall do-redeem go-0-1 do-id-b identify open do-restored agree send'),
    delayed:[...path.slice(0,8),'go-1-0','go-0-1',...path.slice(8)],
    branches:[[...dialogue,'do-refusal0'],[...path.slice(0,7),'do-promise','do-refusal0']],
    deadlines:[
      [['do-stall'],'do-redeem'],[['do-id-a','go-0-1','do-promise'],'do-signed'],
      [path.slice(0,7),'do-restored'],[path.slice(0,7),'do-refusal0'],
      [alternate.slice(0,9),'do-restored'],[path.slice(0,9),'do-signed'],
    ].map(([prefix,action])=>[...pad(prefix),action]).concat([[...pad(ready,30),'go-1-0','go-0-1']]),
    success:[...pad(ready,30),'agree','send'],
  };
}
