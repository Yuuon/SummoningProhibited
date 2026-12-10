export const outlineSha256 = 'fa10308fb074c27c0a7c84513ab0bdf367568821dfe79c66ac8392753bfa44e8';
export const ledgerSha256 = '499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469';
export const coverageSha256 = '11a78910a84cc517ef589daec04c93911d9a5400693939c01d1b6557523fd11d';
export const cameraTraceSha256 = 'd136a58b89c6598edaa15066e8968098435ca9aa37381909dc6d09c6d1766840';
export const justiceDesireSha256 = '24e91672e475161b9c972147a456205a91a9f47753a8b856317b7b88765d8b3a';

// These selectors and modules are the fixed runtime entry and its data/reader provenance.
export const references = {
  'war.r05': {
    entry:'?expedition=self-interested',profile:'self-interested',configId:'expedition-self-interested-s1',version:'v04-expedition-s1',
    reader:'dist/v03-engine.mjs',source:'dist/v04-expedition-case.mjs',
    world:{id:'expedition-r05-comparison',producer:'compileExpeditionComparison',
      sha256:'14f7c7eb5d0783a04cdb0155a925ce7e36d020763a5b7d67a8ffd0d3bf9e2b1c'},
  },
  'war.r08': {
    entry:'?expedition=wary',profile:'wary',configId:'expedition-wary-stage2-1',version:'v03-stage2',
    reader:'dist/v03-engine.mjs',source:'dist/v03-stage2.json',
  },
  'reform.r04': {
    entry:'?reform=justice',profile:'justice',configId:'reform-v04-justice',version:'v1-reform-checkpoint-1',
    reader:'dist/v1-reform-checkpoint.mjs',source:'dist/v04-reform-case.mjs',
  },
  'reform.r08': {
    entry:'?reform=wary',profile:'wary',configId:'reform-v04-wary',version:'v1-reform-checkpoint-1',
    reader:'dist/v1-reform-checkpoint.mjs',source:'dist/v04-reform-case.mjs',
  },
  'desire.r04': {
    entry:'?desire=justice',profile:'justice',configId:'desire-justice-s1',version:'v04-desire-justice-s1',
    reader:'dist/v03-engine.mjs',source:'dist/v04-desire-justice-case.mjs',
  },
  'desire.r05': {
    entry:'?desire=self-interested',profile:'self-interested',configId:'desire-account-runtime-slice',
    version:'v04-desire-account-runtime-slice-6',reader:'dist/v03-engine.mjs',source:'dist/v04-desire-account-runtime-case.mjs',
    world:{id:'desire-r05-comparison',producer:'compileDesireComparison',
      sha256:'5e82016da54b0188187d0f521b60e81a52573fe06c1ed9ed977f19291dca5e1e'},
  },
  'lost.r04': {
    entry:'?trial=script-pool',profile:'justice',configId:'lost-justice-s1',version:'v04-lost-justice-s1',
    reader:'dist/run-session.mjs',source:'dist/v04-lost-case.mjs',
    world:{id:'lost-r04-comparison',producer:'compileLostComparison',
      sha256:'0d7e22fff57fd3f3f2edc1e59cc261c9deb5edc035647b487cc002591ca5ecfc'},
  },
};

// Original row, coverage-index row, original row fingerprint, draft and draft fingerprint.
export const pendingSources = [
  ["royal-mandate.r06",34,19,"59b5e9ec17d8342eb873d6b51c7f54af504246469eb0baee417805a21ded09a5","02-royal-r05-r07-incomplete-batch.md","a8f3fc8e390a5e63a61befb1c9142d842b2f9c66b6cc95d2db32aa3eb520cce9"],
  ["royal-mandate.r13",41,26,"805638ded10402dc2a03033ebdf54b4d0b1a2f3f14e0a3d047e29fb981de9679","05-royal-r11-r13-draft.md","4d5d7856fd64bda6405fbc99aea72e33d6a723e6b3e4b037ca8b864a582d5b51"],
  ["war.r06",51,34,"8e16a4beb31dd1b0797ad6a45dd8f3bab9e5d0052c180022e2c6dd9428bd289b","06-war-r04-r06-r09-draft.md","e932f5207a3703a8a9a4be8dea017c25bb07b4e457d282d78f28a84a9dcf9995"],
  ["war.r11",56,39,"035a07fb7f9ca1567940a61704af70e5cc380ac77592830dd86149dea357aeca","07-war-r07-r10-r11-draft.md","7581f285bb09f0e67c8e91b4e6da09a4e828b22a4818103da50ed3c8c91dc938"],
  ["war.r12",57,40,"91b1a55beab6c351a3d3ec438f67f070c079595b698f4765dd3e9c159d3ec738","08-war-r12-r13-draft.md","a0839d06084a79cfbef8a9dfe878a892e162ba9cff1214db57d7bc4677acc78a"],
  ["war.r13",58,41,"9f0c6f1f705fc5e54b325b929556c8e863ee06014c8970732be94b73c7408b86","08-war-r12-r13-draft.md","a0839d06084a79cfbef8a9dfe878a892e162ba9cff1214db57d7bc4677acc78a"],
  ["outsider.r13",75,56,"d85a9a58b8945a2eaefffc0ea498d1ce631f1a5089a8fd0929e49e633e19f79d","usurp-r13-draft.md","8de32e64e7d6177d8966791adf0da61b983ef7da461a79cda6c49facc40c7a6a"],
  ["triumph.r13",92,71,"aa2d4e605f95c9a26b64a230ff30a04e5acd4fde752932fc89bba0bb16c2899a","12-triumph-r13-draft.md","0aa104c3b00484f1b1668e9a192f569baf0f050cdd8a26e564f0f881a027f3e2"],
  ["despair.r13",109,86,"d572b0a5cfac3bcda5a5659752ef92cc7822973a61ad7a0e32260698bd203f26","despair-r13-draft.md","6c5f904fe22ec796eaf893535483ab385c123e0bb2abc80924d217f252b39212"],
  ["reform.r13",126,101,"e2d77853edf784a2b032e54b08668ad96ee7b4c3d1046059d7d666cdd353724a","reform-r12-13-draft.md","f07cd36f0bb3cf496dbd1c2c50e3c2ad27653867983e4f6bf489248479780cee"],
  ["uprising.r13",143,116,"02ede58af567815aebca0d317f87b269b5a0c711ab277e718f58ea3a2691e409","uprising-r13-draft.md","7eed3401b0949e9a4ee29e36e5c96004012a4fb8db5eb9b343492498efe64744"],
  ["cult.r13",194,161,"48919a2a772d06b12d6e751ad8f82170549d4ad92d5ceb468a0d2dad5753e459","cult-r13-draft.md","3fc639be8f94ddc86120f6fb0bbe0d118a98f719361e0d54ec1ce87a31551a8f"],
  ["lost.r13",160,131,"d0430828950d2bbbb5c6a8b02912531345c64ea91ca990132f64149d29aa07c1","lost-r11-12-13-draft.md","c125e2f4fe687b72de6d86cdde8ee68c56b30c5f3c4749aa28d6c0588f505bbe"],
  ["desire.r13",177,146,"f23dd970142bc086ab3ebc2c8eddb762042e4eecebc61806257bad8437df27d0","desire-r12-13-draft.md","26d10be472377d39be72da4bb529b9ac7d2023790230e52dfd6edd47cc528886"],
  ["fall.r13",220,183,"48b6d634f26cffb0bb71fb032f67a80c418dd0fac314a2c6d9a32575e8e1479a","fall-r13-draft.md","d65a4fc58e324b6645d7b71c81eb056eb961575d498ae076eb5d96d18ddd9fc3"],
  ["trend.r13",237,198,"f9217145ba4298dfe47ae11a6ae00ef3c5dae7b464ec6344f3e4e5734d8a45e5","trend-r13-draft.md","fa23621b3d7774cbc39c24f2b391123b109c940544c7d965d7fa8c80d7da5ffd"],
  ["pursuit.r13",254,213,"d9298e419a7554312bbc8664bc571a09049fab6f247e51ec901e2f367dedf0c8","pursuit-r13-draft.md","a7463ac07fca0d875ba75071f1af5b724008d6733a770e9b19812575fec81a08"],
];
