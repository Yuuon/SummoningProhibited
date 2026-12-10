export const reformRoute = ['reform-copy','reform-witness','identify-works-eve','reform-wish','go-control','reform-condition','go-works','ideal'];

const desireJustice = ['read-petitions','market-lodging','read-lodging-book','read-arrears-notice','lodging-market',
  'market-rent-office','read-delivery-book','rent-office-market','match-hand','match-clip','confirm-identity','hear-protection'];
export const desireJusticeRoutes = [
  {id:'show-shelter-receipt',material:'shelter-active',consent:'shelter-consent',elapsed:19,score:70,result:/过渡屋有三晚住处/,
    actions:[...desireJustice,'market-lodging','reserve-shelter','check-in-lodgers','lodging-market',
      'show-shelter-receipt','return-writer']},
  {id:'show-transfer-receipt',material:'transfer-active',consent:'transfer-consent',elapsed:20,score:88,result:/欠款已转入东檐包租行.*保留原屋/,
    actions:[...desireJustice,'market-rent-office','read-head-lease','verify-surety','prepare-transfer','register-transfer',
      'rent-office-market','show-transfer-receipt','return-writer']},
];

const warOpening = ['hear-war-rumor','station-barracks','read-royal-pledge','barracks-post','ask-medic','ask-registrar',
  'post-warehouse','match-wrist','match-notch','confirm-identity','hear-compensation'];
const lostRoute = ['read-route-notice','square-arch','inspect-arrival-fold','arch-square','square-station','hear-guide',
  'station-square','match-sole','match-cloth','confirm-traveler','hear-handoff','square-station','reserve-bunk',
  'receive-guide','station-square','show-handoff','return-lost-traveler'];
const desireIdentity = ['show-contract','compare-archive','read-wrist','market-clinic','check-clinic','clinic-market','confirm-identity'];
const desireQuote = ['invite-parties','hear-offer'];

export const worldRoutes = {
  'war.r05':[
    {id:'ordinary',elapsed:12,score:74,recipient:'campaign-guest',consent:'argue-terms',
      actions:[...warOpening,'argue-terms','return-guest']},
    {id:'optimal',elapsed:16,score:86,recipient:'campaign-guest',consent:'present-dismissal',
      actions:[...warOpening,'warehouse-archive','read-field-order','verify-order-dispatch','archive-warehouse',
        'present-dismissal','return-guest']},
  ],
  'desire.r05':[
    {id:'one',elapsed:13,score:74,recipient:'hero',consent:'settle-one',
      actions:['market-broker','ask-clerk','broker-market',...desireIdentity,...desireQuote,'settle-one','return-hero']},
    {id:'two-photo',elapsed:21,score:78,recipient:'hero',consent:'settle-two',
      actions:['equip-camera','market-witch','ask-witch','witch-broker','read-ledger','trace-ticket','check-seal','shoot-ledger',
        'broker-market','show-contract','shoot-contract',...desireIdentity.slice(1),...desireQuote,
        'show-ledger-photo','agree-price','settle-two','return-hero']},
  ],
  'lost.r04':[
    {id:'arch-first',elapsed:17,score:90,recipient:'lost-traveler',consent:'show-handoff',actions:lostRoute},
    {id:'station-first',elapsed:17,score:90,recipient:'lost-traveler',consent:'show-handoff',
      actions:[lostRoute[0],...lostRoute.slice(4,7),...lostRoute.slice(1,4),'match-cloth','match-sole',...lostRoute.slice(9)]},
  ],
};
