export const pins = {
  ledger:'856df90058feb33eceac18013d6f4c0d341e4d79',
  legacyCli:'b086b9a15b3b157420c39d7ab99264b1e68eb1b9',
  legacyBrowser:'a900d4ffde730d79c8d9b559f0879428e8885861',
  legacyRuntime:'c50b6732462859b19f5c7b1242f884dbd458be6c',
  gap:'af1a20e2a2e67a0dac75037826882e1761050104',
  fixedConsumer:'e6e1a54b9553ea341e80f2969c397cb11b488cdc',
  rejection:'c8d3250b95ede0ffd048f3dc2783dccebf8af889',
  system:'db953467f2d030345b399afd16d6c56321f871ea',
  four:'71cd95211f10e05d7725660d3e37dc71246f0e75',
  shared:'9c0ef47bbee00953b2d9446d19332d66c7687fe8',
  room:'3ca67de95b333ee9e557811467051b3465e0ad9a',
  round:'e31bcbeb54401bcd0f3d6e95bc4d50a94fb85831',
  roundWorld:'9e490e804e51eddba51768071e4f08c94aab2ce9',
  pilot:'1d73b0faece363220fdfbd498a0e16cc2de4c433',
};

// Generated binding digests were recomputed using the fixed system or four
// tree. The evidence commit below names the historical test or scope record.
// Row columns: ID, original cells, case ID, pack SHA, bundle SHA, witnessed scope.
export const complete = [
  {producer:'expedition-r05',commit:'0310ed2a1d356a1b2e278aab813c43ae0198363a',browser:true,rows:[
    ['war.r05','K5:Q5','expedition-r05-comparison','14f7c7eb5d0783a04cdb0155a925ce7e36d020763a5b7d67a8ffd0d3bf9e2b1c','a2d098095b8cca0cfba3f518442d38af0b96f1399e88dbd9a1c33da04f4b5955','普通及最优的本人同意与现场送还'],
  ]},
  {producer:'lost-r04',commit:'7c52b3fc07f71707f036d1f82440251c1629fba3',browser:true,rows:[
    ['lost.r04','BG4:BM4','lost-r04-comparison','0d7e22fff57fd3f3f2edc1e59cc261c9deb5edc035647b487cc002591ca5ecfc','c84a17f8efd855d7370bd5cd6e4f907961790b4f5574424b6e8e71c982fe6a31','两种调查顺序、实际接应、本人核回联后送还'],
  ]},
  {producer:'royal-r04',commit:'4095d12412da63e2adb766a1ccfad395331c972a',browser:true,rows:[
    ['royal-mandate.r04','C4:I4','royal-mandate-justice-comparison','a10d6475b63eb05277cbe2aa359dfb5ebed637579a11bb5c0247c01136e02823','dd7f88168e67d7bf23c55d4de7cf97474e46096b196c52534a361aee75fc1401','双证认人与现场说服后送还'],
  ]},
  {producer:null,commit:pins.pilot,path:'test/system-exploration.test.mjs',
    packPath:'dist/cases/royal-mandate-r05-exploration.json',kind:'registered-world-pilot',browser:null,rows:[
      ['royal-mandate.r05','C5:I5','royal-mandate-r05-exploration','46cb4d753816e240dc0e5fdec6acbd1e646cfa9fc70df4a7cdf1075d94aa0b49',null,'既有本机探索试点的自愿线从登记入口至结案冷读。另有受控试点见证，独立于 17 行待决'],
  ]},
  {producer:'triumph',commit:'b4e067ada62f00511872f0b7d1721a8d9714bfe4',browser:true,rows:[
    ['triumph.r06','AA6:AG6','triumph-r06-comparison','acdbba5f66ce47a13dc81ac3d49936b28903b6f4645716fa8e39a38d83923f47','6f0f367e662125f0aca9eec5ff55fbf78279a8b8484772321edf99e6ea7cc154','现场签接归旗后本人同意送还'],
    ['triumph.r07','AA7:AG7','triumph-r07-comparison','b4d17b7aa420caf683a34f1d0716f481fd3529f641a02eee3f02bcab2a97176d','fe70faaaaf4a9e6ad36f290efa21377059dba5f930e67619821f730d925a7ad8','具名交接后本人同意送还'],
  ]},
  {producer:'despair-relief',commit:'54b3e85a5f63637d710edd1d9e616de831cf0a70',browser:true,rows:[
    ['despair.r04','AI4:AO4','despair-r04-comparison','914b1a0fb6b3aee931822c47895224e026f4228e2b79f408ed1d631995a3e258','f7651784412402e41cb9b76a78858be034a5eee3471581793a241cc0f835b0a3','调派与副官实际接防后本人同意送还'],
    ['despair.r06','AI6:AO6','despair-r06-comparison','537533573b3b36ca73b0fef142d25f9dc2b80b0abb574de906d3e1972e733206','55a76980ce340a223d58197b3e2a103be39c59c23cca9e50afd106390135dc1f','接防确认后本人同意送还'],
  ]},
  {producer:'desire-r05',record:'transfer',commit:'72fbfae0b6f3606784fd6634d7544b2f138d6052',browser:true,rows:[
    ['desire.r05','BO5:BU5','desire-r05-comparison','5e82016da54b0188187d0f521b60e81a52573fe06c1ed9ed977f19291dca5e1e','de6e1ef82e84c18ec5be87e3f92b02f400bc221fdd9442560194f5c21fdde008','两调查入口及报价、交割与送还路线'],
  ]},
  {producer:'outsider-r05',record:'transfer',commit:'72fbfae0b6f3606784fd6634d7544b2f138d6052',browser:true,rows:[
    ['outsider.r05','S5:Y5','outsider-r05-comparison','dd4877c49c23f81bbc801528bf8f04f04faf08caf8b4ad370058d1839928bb38','aca2b2130c9764387443c036f896fb60b09a0e07d5e043476c3550e057a126de','实际领物、核交后本人同意送还'],
  ]},
  {producer:'field-relocation',commit:'98c6cfefe516d2dcbc14d6f70bcc0d975e892112',browser:true,rows:[
    ['royal-mandate.r07','C7:I7','royal-mandate-r07-comparison','ad5dc2eee5a1d41655b9523fb5e2ce33615e9ef7a298b8614d27f53d5ca00c92','cd70571563c7fa973911277cd70ac041626d347ffb8dd54f21396dd6ddd33f69','迁移与本人同意送还，战斗突破未核'],
    ['uprising.r07','AY7:BE7','uprising-r07-comparison','60fc1f79bafa69703a77099906181cacceea15492d48632158deda55a98366a9','5291153566882f348a0d632b6450fe035f30b254eb7cfb482bf5b9ccaae85c6f','脱离派系压力后的现场交接与本人同意送还'],
  ]},
  {producer:'material-check',commit:'da75dff2dcbf862252e13f8d4dc5c0942b61f62c',browser:true,rows:[
    ['outsider.r09','S9:Y9','outsider-r09-comparison','5e3a96888c48bc8691dc840ddf87beb44c9a5d8fe5d21a512dd9b01ea5f5e3d3','ddfb17be4bae3d3ab5df551d9b5b2f81e833ccf0412be6293154cb8020fd4ce6','现场并呈两项材料，核对后本人同意送还'],
    ['trend.r06','CU6:DA6','trend-r06-comparison','b3555d553373246a10e048e327a91497cc37f1a60a5b96c11bbc04b68d87f92d','61295cdb995c662a0fe01244d9dd9d50edc6bfe0245856647e15a0ea49a71eee','现场核对两项材料后本人同意送还'],
    ['uprising.r09','AY9:BE9','uprising-r09-comparison','15b49b56c97f559e5a9c3a47e2bddcd79f46a4022dedcd874e543e05c3728de0','a5f688c74bc1195bddd9711c4f1f1b6c82b577459de8eefd9c8ca4b5c99d87f5','存根排伪及现场核对后本人同意送还'],
    ['pursuit.r09','DC9:DI9','pursuit-r09-comparison','fafafe9346405789f18f1da0f2e65225e5ea82296a7c78c5444cb711a554f96c','726e9df6a095014660b96355350024a6a26bbc73177188531351bac7ec8f326c','两次各有执行依据的核对后本人同意送还'],
  ]},
  {producer:'obligation',commit:'ef696bf59a63df4656b730bd95b2d0b6aca9538f',browser:true,rows:[
    ['desire.r06','BO6:BU6','desire-r06-comparison','9b80a641bc71b4b5b60f55cbba0ba466a1c02a5d58b0534cf54c662f55105788','3186692ca5d75f9d02eae760c3d87a1754d52d12c7909b7bcef8469238ad70aa','实际解除原约后本人同意送还'],
    ['desire.r09','BO9:BU9','desire-r09-comparison','6647f79e6d2632e0aab06d86eec1360059b55eba904274ae61dd1df9f88fc446','83564bdd4dc28643823d3972e5e17a30dae49b90e2eb3294844cd378ed621126','实际解除指定错误关联后本人同意送还'],
    ['desire.r12','BO12:BU12','desire-r12-comparison','8cf9dc9a34cca174d40c69c168d2c9c5bc2e4b5a931a570bf19f56091e693f1b','7b57f345b1543da86d86211625d4de31de6b884793e0f8af45a3b72017d6e711','当面核对身份称谓及证据后解除旧约、同意送还'],
  ]},
  {producer:'desire-r04',commit:'a9d2414ccfc71182c78e8ad5be98773c80e8705a',
    path:'tools/story-migration/desire-r04-comparison.mjs',
    localReport:{file:'dual10h-summoning-desire-r04-implementation.result.md',
      sha256:'08295029db75a745b9e8d0b3c6915d13b6f1f6f3e7d63229ecc680acbb4b46f6'},browser:true,rows:[
      ['desire.r04','BO4:BU4','desire-r04-comparison','84bfe7cf0124ce1656a4621f0a939383dd4502b855c3b8fa3a4a38c64fa38a70','6a3a6f1887a39f94bf565bcd9889286658838a4539d8c781e65045fa529119e4','过渡安顿和转接欠款的两条本人同意送还线'],
  ]},
  {producer:'six-material-checks',commit:'da00488fc737b4175cc0c8d6c06521d726c9949e',browser:true,rows:[
    ['pursuit.r08','DC8:DI8','pursuit-r08-comparison','0f091ef1b6a6f36770717e425fc1a4320276c5ae3eb07ea2bae7bfd09cd7ce5f','4a22b855764a6052aec89f004c21b70a94bba5213f39194eb7e5595997578865','静默核查及本人核对后送还，公开呼喊支线只核到拒绝'],
  ]},
  {producer:'reform-system',commit:'760060930346bb62c7b172e67435ce65fb14bad8',browser:true,rows:[
    ['reform.r08','AQ8:AW8','reform-r08-offline-comparison','6a030915c137f7e2e74d354b7dce724673b18242b21a5a89e581a5b8c7fd9043','41f6ef39589286def83ee492d2508ffeecc95e82e3f8b59fcb386730b7038c8e','只验离线最优线实际隔离、同意和手动送还。普通送返及检修交换仍由旧入口提供'],
  ]},
  {producer:'post-check-passage',commit:'e6a85765838c50cebd9ba8e406f8610f556d2d9b',
    recordCommit:'1c65bd785e0979d9cfb5ba4a46a22910f77e5f02',browser:true,rows:[
    ['royal-mandate.r09','C9:I9','royal-mandate-r09-comparison','2d435a866b4ae0922c8993947657e5bd749da6130e12a81e444565837cc8a0c5','19d766938f5fc9c9c9e4f4f8ee066f7bc2c1fa325efb72341f7d0bc02424c7f6','现场通行及本人同意送还，动态偶遇与跟随未核'],
  ]},
  {producer:'post-check-passage',commit:'1c65bd785e0979d9cfb5ba4a46a22910f77e5f02',browser:true,rows:[
    ['war.r09','K9:Q9','war-r09-comparison','feb0e5991c30b1861637795d2d5733e8b5a5076d83535d7950953d8c8ae1b05d','b88499f497370bbd7c1ebe313aeac8269072f4d5106560a4f99d5da5abde061e','本人协作解除双重围堵后同意送还，伏击战斗未核'],
  ]},
  {producer:'post-check-effects',commit:pins.shared,recordCommit:'178b0c8aa57863f3e0b98e3a8a6473ca2d367baf',browser:true,rows:[
    ['cult.r05','BW5:CC5','cult-r05-comparison','1b661cd791fc21a38b19411cfc25ce9f4eb2648c8132a9a7d7a63223f59357db','48598e0495d6d6c907a842b784d9f295416b99fdba84996f60efcfea4c645cde','本人带同一块获准放行的表，现场同意并送还'],
  ]},
  {producer:'post-check-effects',commit:pins.system,browser:null,rows:[
    ['trend.r11','CU11:DA11','trend-r11-publication-comparison','5a9677e5f94ef17d0459d9164d95071e5f8e5465220029988a49ce3dd41934f5','ad59bbac2f223b3d64d88b4da08404ad81a72d3a9fee647f97b97d2e624a81cf','真实公开固定会话停两路投递、本人解除冲突后同意送还。旧绑定有浏览器见证'],
  ]},
  {producer:'four-regular',tree:'four',commit:pins.four,runtime:'760060930346bb62c7b172e67435ce65fb14bad8',browser:true,rows:[
    ['triumph.r08','AA8:AG8','triumph-r08-comparison','948767c8f604bbd247e2dedf35eec2a670062f4f6272ae2a61ac8480c99c2e22','e572a91ed64e9c2703d8aeee1e61db153853a20a2b515cec2f74f7d7d2371c69','现场签接后本人同意送还，核过错答恢复'],
    ['pursuit.r07','DC7:DI7','pursuit-r07-comparison','026d62431dfb00af4a5da1f74a3b759d7c0aa194dc7e3090c466ef8fa425014f','1d2ab4db60bddaff6d233126c833bd85f2915680c032597668ffa8d45d54e8fb','具名办理人和原排查单核对后同意送还'],
    ['trend.r09','CU9:DA9','trend-r09-comparison','22633b1728ff8d49bd9d1bb93c5d5dbff435a3d015758cf1f442fecd544d6322','d1cff28929ae313e33cd883630027efa0e40d10d3381f95f280b93d857865cc7','本人听完原说明后同意送还'],
    ['royal-mandate.r12','C12:I12','royal-mandate-r12-comparison','160d108a161d167ee2ddbbb5bc5a96fd381ce6e230146a82094afd13d7629027','637a43186976ce3bf5641459628ccf2565898e87de33d48d70ba0d547428b8a0','原支给实用及当面回应后同意送还，核过口头催离恢复'],
  ]},
];

export const partial = [
  {producer:'six-material-checks',args:['--partial'],commit:'da00488fc737b4175cc0c8d6c06521d726c9949e',rows:[
    ['royal-mandate.r09','C9:I9','royal-mandate-r09-material-check-witness','d55e31a8bbae04bdae86634bbe8f28db8396e178ac01dd5ede263ab4f948da53','3cdefff59ad6eec2d9cb69634b6e0c801b165a3df5477e9e6373f192d9b9ce82','旧局部版本只到本人材料核对'],
    ['war.r09','K9:Q9','war-r09-material-check-witness','414e31d0d3f048873391b1818850df1cb6a7e755b4c8b86d65bd6a32692d18ed','78f146bd0c5d499e87837947ae831ea2372f67e87befe61900c89440f5c91104','旧局部版本只到本人材料核对'],
    ['cult.r05','BW5:CC5','cult-r05-material-check-witness','1f15ce7aee0086d6b09d34a960c69ec79570a8131d037ce3cd7aa16f90e52aaa','f9d147bd1f21f5922c55d6437a874912d7fb02bf0da93ef731dd529e9bdf3054','旧局部版本只到本人材料核对'],
    ['trend.r11','CU11:DA11','trend-r11-material-check-witness','be253d6fcbe527d1a2c989f10515402a55be8df9e7f1d0440ecb962c7ad35f90','b9491113b8e528816a31bf1ffc1d422a2568f7425358ce2902bde0ffb751dcc2','旧局部版本只到本人材料核对'],
    ['lost.r09','BG9:BM9','lost-r09-material-check-witness','b341be1783771e5be4c779582e15ebffde385b979c190fe09fa23af9cedc0945','126b53f8094f6ceefd482520ce6f895f203b53abb3b1290e743beaf02bd51449','本人材料核对，未执行可撤销试验及原样收回'],
  ]},
  {producer:'obligation',args:['--partial'],commit:'ef696bf59a63df4656b730bd95b2d0b6aca9538f',rows:[
    ['desire.r11','BO11:BU11','desire-r11-obligation-partial','11169f6fe29a6eff9ed7f72f4950777139672db08d57c0d10ee203cc374d9460','1029233fa5bc634fcfe228ce5cc12457677ed63e1946694eaed06c3371cf5135','实际解除原约，独立问责条件仍缺'],
  ]},
  {producer:'reform-system',args:['--inspection-only'],commit:'08b067f506278f68d4c327281166475501fa4c2a',
    recordCommit:'760060930346bb62c7b172e67435ce65fb14bad8',browser:null,rows:[
    ['reform.r04','AQ4:AW4','reform-r04-inspection','db21d669085d65b9e8b9fa2909ab5a4ac56d8b168d15c5ff2b922d26fde5b498','34bc4f09b6645298581e721467d3efe5dfe5de68adbf381aae221fb3f15a1438','原现场检验对照到公开复验'],
    ['reform.r08','AQ8:AW8','reform-r08-inspection','1603a7bab8a842902c8b953f1589dfb1cd75968965977f3100d8dfe3084aacfd','d836d0c03901e5aeb9d7a376a09afae86874714b42e40a0fa2bafbde49a6dcf4','旧局部版本只到设备检验'],
  ]},
  {producer:'reform-system',record:'reference-witness',args:['--worker-review'],
    commit:'5b690229ff0631814770e5a877da45c28d211128',browser:true,rows:[
      ['reform.r04','AQ4:AW4','reform-r04-worker-review','a2be65c7604d2aef4b333c17f4842ce17d5ecc3e4a3a549c4f98323e0321eed7','0c6a69919c707fb98faf3423edb5641c66ca82270ed60d06e2f14894cf96b4a8','实际操作压力装置并由工人核阅，设备仍 active'],
  ]},
  {producer:'expedition-witness',record:'reference-witness',
    commit:'5b690229ff0631814770e5a877da45c28d211128',browser:true,rows:[
      ['war.r08','K8:Q8','war-r08-witness','062d1af880c0045fd66dc612d7307984dde73a4245b53e9818807a543f6444a4','0a7fcfb0ac0d3fda5bcb3d0e4a9f169575a87f5a1343381d8759830c53a9baef','分开照片、原件或信使核封及两条消息链，尚无本人选址和同意'],
  ]},
];

export const decisions = {
  'reform.r04':'工约首次由谁依据哪次复验或交班记录使何项条款生效，工人可对哪次运行行权，设备发生何种可观察变化。',
  'war.r08':'分清官面送件与医官引介、由本人选择私密粮仓，是否满足管理区验真、送还能力及对王室保密。若不足，待指定一个可观察事件。',
};

export const round = [
  ['war.r05','K5:Q5',266108690,16,86],
  ['triumph.r06','AA6:AG6',3002305430,13,88],
  ['royal-mandate.r04','C4:I4',1741702388,10,90],
  ['lost.r04','BG4:BM4',1030470827,17,90],
  ['despair.r04','AI4:AO4',3134562008,13,92],
];

export const legacyBrowserRoutes = {
  'pursuit.r08':[[9,104]],
  'royal-mandate.r10':[[12,98],[10,82]],
  'war.r07':[[15,92],[8,86]],
};
