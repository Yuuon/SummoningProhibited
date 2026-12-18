import {offlineChannel,readSupplies} from './field-sources.mjs';
const fields = ['contract','caseId','configId','packVersion','packSha256','readerVersion','bundleSha256'];
export const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
export const roomActionReader = 'v03-engine';
export const roomActionBinding = b => b.contract==='0.4' && b.readerVersion===roomActionReader;
const text = value => typeof value === 'string' && Boolean(value.trim());
const hash = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);

// Published bytes retain their audited pack-and-source-map commitment.
const publishedBundles=new Map([
  ['99f476c32b191d76164c6018f798d749d24da85fab6854f45074e7dce6901ce3',
   '3dd070de86b5f343a73269cb11d072358f0785e256e78830762c9a791a63aade'],
  ['5e82016da54b0188187d0f521b60e81a52573fe06c1ed9ed977f19291dca5e1e',
   'de6e1ef82e84c18ec5be87e3f92b02f400bc221fdd9442560194f5c21fdde008'],
  ['e799a0c0bed2ede50e67eb5e5ef0159bb7ccd06cde8fce038725426c73d31a70',
   '5cc74a756f8d2062d2aa1bc1f5af3d27b2fbbf05ab8d0fb5ebd3ed494350fb29'],
  ['27a922986a7fadd9e72e3bd6531c7eb3340eb3658bcf145f721f86ca9e56db83',
   'f9694b8b0a11eb16999647cf96ebdd513462f1c3c82b1162b42d0030d718736b'],
  ['8180e3d065e35280475326a9d15fd6537a435f62c63738601da0fa27b6a27e8d',
   '98a2e327d6811eb48db89131d3a3688b53802d99ece835e1437c30354e8d2e55'],
  ['364d5fadbaca332a98e3ed163e5998c058e90dcbfbf8fecfc8cc4109747eda94',
   '4879c0187a26ab2a8a09cd8b515b62fc6d77c632b456252da726b8b97084cac7'],
  ['e76a3d9cb7c125ebf54b5bd0fd557b83e913a6cdbdafbc783dc583871ac94e53',
   '13781b60e963c91c7af5a16d6ac78c0ab8ef0364f5e59ca3cb9b02ff0b53c4b1'],
  ['eec41fa8067093629489b9c221a5362e9bdc7dbbbd66534aabdba51b9ca09a79',
   'e210a76c156022ea9e70d0d95adc26f57b6e5ae8dc789b6719096aa33851f3fb'],
  ['b12a72a334059b1469c7e8290a05076c8718dd13df8c37cc6d53788b7cdbf347',
   'a0cf9ab18cb8530d3638e9e8be9a71ade31ab02bac143fa0da6aba88a701bb43'],
  ['7d577c423e0f2c0db67a59d4dcdee3a23da8d0d63ef6fa3a359e459ce92efd26',
   '2c370d54a4be4a8e3030b3ec4558355145ba98e4be1deb33bf2f1472da819659'],
  ['eab69ebc00b0a9aef9b31066b0ac3fb9ce3ed4a423c15f19fb2ba3d85bc046f8',
   '0c7dfd601ca65772f05b37476b6a9ccd18dc369d7eb02f571833760d6bde333e'],
  ['16c785474db8e3a96e132aa40ee3d71863e53a409fb08df718b1050517ada410',
   'fd42a67a9b2bf71c3058b24df0b2b23eba494bd34d3353ce9cf43b3758447e0e'],
  ['0c799eee6ee6fd500215ab10150ead38351672c3043ec914dd8d8376e828dd02',
   '4ee3b6f0eb7fb176b8e4e91124995ca4bf2b3b9d293a6fee6ea83773b692de50'],
  ['cd3ed2cdfc77a77dc61212d6cdbdc3eca80dd0a1a47848747e4042b67eff8c80',
   'f134d358e3f10c37b1fd4ad05a811d5931eee7fb20b820c896f1998a583b9e8f'],
  ['3595a5eafb48f34ccd7b68414a8f8d05405a072b613313c8f8bed00036dc55e5',
   '74bdf98e1b20324d2e97bc239355926cb36a4eaacd2c6defe3166d29852e390a'],
  ['fbcbc2d8a9661a53c1c2e6ec156fa598defa3e8298ab77cc4e6736eaf3e1dd54',
   '5fdd80ee7e5a14d046856fb8dea572814f235461df8829d0db87b2cf9028eb79'],
  ['462858098aba0d160332707af9979f083fb8a41b38bbf7c16e77608231fa752d',
   'f81d1d67334022569261ebff3cdeadd7ddcf0a3614174d6ee5ea0e02e95a7d82'],
  ['c212aad541d0c11598ee07d30380fce548e8d4a4327c9e48643f1543cdfe3f6c',
   '88849ec9509e713a7a7f8e7213dfdfcca66ccd6a0de78ebf91452031f233317e'],
  ['af1b4c469dae051d5af77fac3afe83062cd00aff228bf7010c0e6d566f595be2',
   'ae10af7ccffa412d0a2ee251026c987865eb20464a947dc8c28af326bdf116bd'],
  ['9c4f884fbefc70ade9cd366f531482657010db64f5c9c1b3b307ac5ec9e7d5e6',
   '24a1667e85b87f55ba81a7e06be810e5fd9ec25defedd2668cd416168a5173e5'],
  ['0152514fef7cd6783afa4f187bbb8d22d4b48759a487d7566d966a8bd553125f',
   '3ab37d0ea59091b0a5631e8e14889ee3463cbd1d6b37bcbaed3249e40e31b252'],
  ['a5faa5e733d54996ddcdb9534b91366659e660ed2e454e778e235885769a234e',
   '0b6969daa74b88aa4a856875c214287c41f1ade563f375a053a5483cc26d6b47'],
  ['f545be88d4f4b44f14a8d712a5bf4184d505dfacb61dbc39f656130673a47f8e',
   'c05f3eac7a786fd30bfdf7885cd26237a6d7c9eaeb3a280cd9cd4e5bfb56ed8a'],
  ['ef6fa463ae27d87aa1ff1e10b3c93af076ca1d3ec51ce5e41a2529eadb25b2b7',
   '397a204f036605e964766b64c2229039ebd5c2625259d009869d2a72261519d6'],
  ['96a5f38bb89cd143ed375b4e1a9c85fda76cea0dd455be6f728279b2ed264069',
   '46b5602791b065c1272bb6eaf5faa144e3715c79f2756b54aeb3202c74d5a105'],
  ['67183538681cdfa2a59951bcf25309f8c87d2b68dabbbe257d964549df42e3ef',
   '2ed46dc91d2cce66e03855d266ce9ee102eb32be77d80a1851a8d7bd05be5624'],
  ['abdd7b0671ba41cba542c8e440e159d5d9b92f3d97fa9b3522cee9693fc262c8',
   'ac2b4cbc40723e8c023b93b40ad301fdfed94d1a5a70a26f2f252811d019beff'],
  ['805873f058b5d7321e4bb86e749829e0a26b69c4dad559f6dcdc30be857573c5',
   'c52a933769d678e8332cadda70f408593f5ab5a5c5fea173fba0610936721a82'],
  ['2340d7fdc008125f4d5e0220aa2e87622a29dacecb98cc23c3ab4b6431a11f87',
   '02f01bfd7396846bec54f612f920be2214e4e4c836c80deb25c5bf28a8bacac3'],
  ['af1931b960e0c34414924ef4aa9a124c183539e365691e77070804fbfd3e5658',
   '3260a8552aaa423feb5896e2ea505408438e45bd822c7f936216775eb1ec6eb5'],
  ['65acab1444b59579cadb5f613bff60a2155c023305038b007f4aa7aa637aceb9',
   '48ea32026552e2b9f4a2bbeab344fc56fc3fe15f3403b48fc3c4d932ac578758'],
  ['e124004e9f1ff978f459694a61a400fd1f05d6a8c82a057c3f199bd4430a7134',
   'ff757ac368912f0418fb2c57cffe8b5fd46fd4e60f0f4f0fd268ad0285150024'],
  ['7c11b15f9f5cbbce3874da09bbbc78c67eca86974c28122546fbe7c06d583e62',
   'f187bc8b4b6a2b5079a3f72b45a78d33bd690466ed8bef4a3c77f371c775de87'],
  ['d9c2f82ece4b8135b55a5c7148bb5eee1b755ba23592b3341c228c7d5125efbe',
   '561025aac55556198e115bd65d3e02e55c88f504af848695861831236fe7a817'],
  ['841fd02fd9e70df9ffc5673491aee0efadb5b7eeabc4b244d3f3194871d8c6b2',
   'b03b5c4391f214dd46f7f64d99c120717fe34abae2fd2e91448f3a41d009d49c'],
  ['f54845ea88b30f927db08756457f26cd555efa63f3ba3a30c31d2630d834a658',
   'f76351cbfab1ddedc9a36c1d7dfc42a0cad4ffe4ca2bd03fa6c5a6170d1adf11'],
  ['9043b71592526b4ec4de1f0d57c46a69c7c369f7c6c8b3555446de42aed54c4d',
   '1d5c3610b9baee19ddedde7b0eea5cd151079be3d8cb4a1e38a54eca5caf1e59'],
  ['ea80065e91780421f5bf8dc2ba56bcb66dcad7af907dadd5d61070d7f1bdcdec',
   'af85789141e1b1ed4523e4df9e8817f5b4609f2493f106127789f96dd32e9d3d'],
  ['3a2a3e72ed5df1b3939ced50a89435e46ff6136d10d2fd99cc68c5315b05416e',
   '05e023b25b6bda28678840186da7894a2ff4218d7507604864d73083da2043f9'],
  ['d6354a81349c67c832300e9ee88b2fa8c6fc88e7aef797e8caf6bd4e169a7bf5',
   'e9cea4614c6c914c8af76102125203b92181b98a12b64987724b404841f1479d'],
  ['a0040b2fc4b7cae579d653ce362fc0adf76d086ca4d8fd052f7d972b6618b696',
   '65ff6dca59fbc6f60d6b320d6a9b231967f190f7e0c58381ec67866a06bf28ea'],
  ['1f4f2eb35aef9fca7501fa72d5ca8501fd5ec4e6eccc4881760a5ac3eac80060',
   '3bf58331515288e62c875b578606f5c04dfbc51af0299754f532861b18743195'],
  ['b13c0fc9c48093004c69a21b05591f3fa709259519e41486624d18d8d283db5f',
   'eeefa358a5b3533eecda8e7e4a382843f5d079eab1c239fd5b5876979bb51ac7'],
  ['263690fb59c83d31536842cb5af15e32f094445cb231852334f2e5fc8a81bc23',
   'a278ea18c1323f461817c2f141c7c5427c078dfaedaeea06c964018f6b8f67c7'],
  ['fcda510832e8480e4e6df0ef72ace330c3caf14e3884d9a3b3cac1461eb055be',
   '397e0e7e4b6ea28f206b31f6f51540b045e9d50783b487993fe2b9b6601c8cc6'],
  ['4abea1054dc40fd6d9fb6ca5f4f9fee3e99bfc448a7b864c8a035a3085f223f4',
   'fb5a340fec10f3facb9b0e9b048af2f7c10a27d5f5689420da7ce632ff85ffeb'],
  ['3acec2f5659d263fe4ca73cf15c680c3adb0618e7ce922b9d5825a2b1b61cac8',
   'b0ff7b2dbe5a7b85a73240c9b13cfa97eb2c6be21721222468e22353a01881c5'],
  ['8a5003e1dac4de6c723b45836e839540ea50b912f4505a0a1eb31170e103439a',
   'ec742b7e283965de815ac43eef4a51a716acdaa1e5855b2ef33e5a2cf511f663'],
  ['4a7966e5d1aae5c88625812c59aa48d42be197080a2898c3bb0d1a2f838819b1',
   '2f3460560c26cde1964b84883f34d01277baa092a722971c19877fd7f8ff9ec0'],
  ['bb866d41ae764b5a962c5e9d36b0f9266025e57bee5073f79ea732528c28e1b1',
   '8c677e71f80a328091dd4ab915830b32f9420da5d4d92a0eeea3e47744aeeec2'],
  ['c224239acc2b080b634e4640380c32db9ae9f7c4f6ff9acc9012b4c516412885',
   '14a6789d912e3a615194e5b1460ad93dc54096d70bc7d1a4b2ee9a8f704012ec'],
  ['3c0e3dacac9ea4b8ee40f7b6255df457db687743062f3763d95a92f9f08a413e',
   '632c320264fb6a5d0aabb69fc22111c0187ec8e02395ef4500875ee158de6bb6'],
  ['cd5fe42733346fa7e2a2356f5f27617d75d9588fb1c7ae0e527bb8b07647a2e3',
   '5576f7a3b0ea96d724f6c8164f56bc7469486a3597d241d053ada716fcc03112'],
  ['e5cdbf17f0395737f075c2a95750c911a461591454e9c5e5ba48c4595ef9241b',
   'd01f7d94907c042ff74361128367be442391d053d949189b55d73bba2f1e3509'],
  ['c48c540dd56b281a1d70a7ac64c573d0488113de3f41ffefcdb0b655bcca4624',
   '74c7920745f81d7c6561c4b1ec00f6b1786af11f3bca0a39ab83ff6c202fca3a'],
  ['59e71b106f389964c169940a3612d95053c9a411bd1e8b61f3654d1ba7c2b5f1',
   'd9fd0418685dfa4263e7121958a18f53599059e93a63f5d7ce08208f4d8c1362'],
]);

// Each version names a replay contract. An incompatible reader needs its own version.
export const readerVersion = 'unified-1';
export const publicCorrectionReaderVersion = 'unified-2';
export const summoningSourceReaderVersion = 'unified-3';
export const offerBasisReaderVersion = 'unified-4';
const publicDisclosureReaderVersion = 'unified-5';
const requiredOfferActionReaderVersion = 'unified-6';
const filedDisclosureReaderVersion = 'unified-7';
export const contractSettlementReaderVersion = 'unified-8';
export const crossSiteHandoffReaderVersion = 'unified-9';
export const scenePassageReaderVersion = 'unified-10';
const hotspotHandoffReaderVersion = 'unified-11';
export const initialAssociationReaderVersion = 'unified-12';
const separateHandoffReaderVersion = 'unified-13';
const releaseHandoffReaderVersion = 'unified-14';
const subjectStatementReaderVersion = 'unified-15';
export const witnessedCheckReaderVersion = 'unified-16';
export const preventionReaderVersion = 'unified-17';
export const stagedPreventionReaderVersion = 'unified-18';
export const reviewedHandoffReaderVersion = 'unified-19';
export const fieldTrialReaderVersion = 'unified-20';
export const arrangementReaderVersion = 'unified-21';
export const continuityReaderVersion = 'unified-22';
export const custodyReaderVersion = 'unified-23';
export const conditionalSignatureReaderVersion = 'unified-24';
export const verifiedReliefReaderVersion = 'unified-25';
export const accountabilityReaderVersion = 'unified-26';
const escortedReviewReaderVersion = 'unified-27';
export const linkedSignatureReaderVersion = 'unified-28';
export const privateReviewReaderVersion = 'unified-29';
export const protectedReviewReaderVersion = 'unified-30';
export const subjectTestimonyReaderVersion = 'unified-31';
const contactHandoffReaderVersion = 'unified-32';
const witnessedStatementReaderVersion = 'unified-33';
export const independentReviewReaderVersion = 'unified-35';
export const pledgedReturnReaderVersion = 'unified-37';
export const siteReturnReaderVersion = 'unified-39';
export const allocationReturnReaderVersion = 'unified-42';
export const fieldControlReaderVersion = 'unified-43';
export const fieldConsentReaderVersion = 'unified-44';
export const isHotspotReader = v => [hotspotHandoffReaderVersion,separateHandoffReaderVersion,
  releaseHandoffReaderVersion,contactHandoffReaderVersion].includes(v);
export const isReviewedReader = v => v===reviewedHandoffReaderVersion||v===escortedReviewReaderVersion;
const isHandoffReader = v => isHotspotReader(v)||v===crossSiteHandoffReaderVersion||isReviewedReader(v);
export const isDisclosureReader = v => [publicDisclosureReaderVersion,filedDisclosureReaderVersion,
  subjectStatementReaderVersion,witnessedStatementReaderVersion].includes(v);

export const supportsReaderVersion = v => isHandoffReader(v)||isDisclosureReader(v)||
  [readerVersion,publicCorrectionReaderVersion,summoningSourceReaderVersion,offerBasisReaderVersion,
    requiredOfferActionReaderVersion,contractSettlementReaderVersion,initialAssociationReaderVersion,
    scenePassageReaderVersion,witnessedCheckReaderVersion,
    preventionReaderVersion,stagedPreventionReaderVersion,fieldTrialReaderVersion,arrangementReaderVersion,continuityReaderVersion,
    custodyReaderVersion,conditionalSignatureReaderVersion,verifiedReliefReaderVersion,accountabilityReaderVersion,
    linkedSignatureReaderVersion,privateReviewReaderVersion,protectedReviewReaderVersion,subjectTestimonyReaderVersion,
    independentReviewReaderVersion,pledgedReturnReaderVersion,siteReturnReaderVersion,allocationReturnReaderVersion,
    fieldControlReaderVersion,fieldConsentReaderVersion].includes(v);
export function readerVersionForPack({world}) {
  if(Object.hasOwn(world.negotiation??{},'publicOffers')) return fieldConsentReaderVersion;
  if(Object.hasOwn(world,'fieldControl')) return fieldControlReaderVersion;
  const offers=world.negotiation?.offers,moves=world.fieldwork?.relocations;
  // These protocols also had inspection-only builds. Never fall through
  // to a generic undertaking, comparison or ordinary field reader.
  if(world.allocation!==undefined)
    return world.allocation?.delivery?.returnRule?.actionId?allocationReturnReaderVersion:undefined;
  if(world.fieldTrial?.operation==='site-return-preview')
    return world.fieldTrial.settlement?.agreement&&world.fieldTrial.settlement.departure?siteReturnReaderVersion:undefined;
  if(world.carriedReturn?.mode==='pledged')
    return world.carriedReturn.completion?.offer&&world.carriedReturn.completion.departure?pledgedReturnReaderVersion:undefined;
  const rule=world.undertaking;
  if(rule?.priorSignature!==undefined) {
    return rule.kind===undefined&&rule.readings?.length===2&&!moves?.length&&
      offers?.length===1&&offers[0].undertaking===rule.id&&!offers[0].basisAction?linkedSignatureReaderVersion:undefined;
  }
  if(offers?.some(o=>o.basisAction!==undefined)) {
    // Only the single relocation basis with a separate opening is supported.
    const [offer]=offers,move=moves?.[0];
    if(offers.length!==1||offer.cost!==undefined||world.negotiation.openingOnIdentity||
      moves?.length!==1||move.requiresIdentity!==undefined||
      offer.basisAction?.actionId!==['relocate',move.target,move.id].join(':')) return undefined;
    if(rule===undefined) return offerBasisReaderVersion;
    return rule.kind===undefined&&rule.excludes?.length&&offer.undertaking===rule.id&&
      rule.requires?.includes(move.resultFact)&&offer.requires?.includes(rule.receiptFact)?conditionalSignatureReaderVersion:undefined;
  }
  if(world.relief?.verification!==undefined)
    return ['release-obligation','appoint-successor'].includes(world.relief.verification?.performance?.operation)?
      verifiedReliefReaderVersion:undefined;
  if(Object.hasOwn(world,'witnessedCustody')) return custodyReaderVersion;
  if(Object.hasOwn(world,'continuityCheck')) return continuityReaderVersion;
  if(Object.hasOwn(world,'fieldTrial'))
    return ['return-preview','reversible-comparison'].includes(world.fieldTrial?.operation)?fieldTrialReaderVersion:undefined;
  const checks=world.negotiation?.materialChecks;
  const {privateReview,witnessProtection,protectedReview,subjectTestimony}=world;
  if(protectedReview!==undefined) return !checks&&protectedReview?.materials?.length===2&&
    protectedReview.release?.fact&&protectedReview.confirmation?.fact&&protectedReview.confrontation?.fact&&
    offers?.length===1&&offers[0].id===protectedReview.agreement?protectedReviewReaderVersion:undefined;
  if(subjectTestimony!==undefined) return checks?.length===1&&subjectTestimony?.inputs?.length===3&&
    subjectTestimony.comparison===checks[0].resultFact&&subjectTestimony.resultFact&&
    offers?.length===1&&offers[0].id===subjectTestimony.agreement?subjectTestimonyReaderVersion:undefined;
  if(privateReview!==undefined) return !witnessProtection&&checks?.length===1&&
    privateReview?.comparison===checks[0].resultFact&&privateReview.disposal?.resultFact?privateReviewReaderVersion:undefined;
  if(witnessProtection!==undefined) return witnessProtection?.review&&checks?.length===1&&
    witnessProtection.review.resultFact===checks[0].resultFact?independentReviewReaderVersion:undefined;
  const {localHandoff:h,publicDisclosure:d}=world;
  if(d?.method==='independent-witness')
    return d.prevention&&d.publish&&!h&&!checks?stagedPreventionReaderVersion:undefined;
  if(h?.preventionInput!==undefined) {
    const check=checks?.[0];
    return !d&&h.kind==='hotspot'&&checks?.length===1&&check.resultFact===h.preventionInput&&
      check.prevention?.completion&&check.prevention.completion===h.complete?.fact?stagedPreventionReaderVersion:undefined;
  }
  if(checks?.some(c=>c.prevention!==undefined))
    return checks.length===1&&checks[0].prevention?.conclusion&&world.localHandoff===undefined?preventionReaderVersion:undefined;
  if(checks?.some(c=>c.witness!==undefined)) return witnessedCheckReaderVersion;
  if(world.obligations?.some(r=>r.contractSettlement!==undefined||r.initialBinding!==undefined)) {
    const [rule]=world.obligations;
    if(world.obligations.length!==1||h||world.accountability||rule.arrangement||
      !offers?.every(o=>o.obligation===rule.relationId)) return undefined;
    if(rule.contractSettlement) return rule.scope==='agreement'&&rule.initialBinding===undefined&&!checks&&
      offers.length===2&&['settled','released'].every(mode=>offers.some(o=>o.obligationOutcome===mode))?
      contractSettlementReaderVersion:undefined;
    return rule.scope==='mistaken-association'&&rule.initialBinding===true&&checks?.length===1&&
      checks[0].resultFact===rule.verifiedBy&&offers.length===1&&offers[0].obligationOutcome==='released'?
      initialAssociationReaderVersion:undefined;
  }
  if(world.accountability!==undefined) {
    const {mode}=world.accountability;
    if(mode==='endorsed-revocation') return world.publicDisclosure?.method==='materials'&&
      world.obligations===undefined?accountabilityReaderVersion:undefined;
    return mode==='issuer-after-release'&&world.obligations?.length===1&&world.obligations[0].scope==='agreement'&&
      checks?.length===1&&world.publicDisclosure===undefined?accountabilityReaderVersion:undefined;
  }
  if(world.obligations?.some(r=>r.scope==='arrangement'||r.arrangement!==undefined))
    return world.obligations.length===1&&world.obligations[0].scope==='arrangement'&&checks?.length===1&&
      ['independent','issued-after-release'].includes(world.obligations[0].arrangement?.evidence?.mode)?
      arrangementReaderVersion:undefined;
  if(Object.hasOwn(world,'publicDisclosure')) {
    const method=world.publicDisclosure?.method;
    if(method==='subject-statement') return subjectStatementReaderVersion;
    if(method==='witnessed-statement') return witnessedStatementReaderVersion;
    return method==='filed'?filedDisclosureReaderVersion:
      method==='materials'||method==='hearing'?publicDisclosureReaderVersion:undefined;
  }
  if(world.localHandoff?.receiverInput!==undefined) return contactHandoffReaderVersion;
  if(world.localHandoff?.reviewBasis?.escort!==undefined) return escortedReviewReaderVersion;
  if(world.localHandoff?.reviewBasis!==undefined) return reviewedHandoffReaderVersion;
  if(world.localHandoff?.releaseInput!==undefined) return releaseHandoffReaderVersion;
  if(world.localHandoff?.kind==='hotspot')
    return world.localHandoff.completionAt===undefined?hotspotHandoffReaderVersion:separateHandoffReaderVersion;
  if(world.localPassage?.completionTarget!==undefined) return scenePassageReaderVersion;
  if(world.localHandoff?.dispatchAt!==undefined) return crossSiteHandoffReaderVersion;
  if(world.negotiation?.offers?.some(o=>o.requiredActions!==undefined)) return requiredOfferActionReaderVersion;
  if(Object.hasOwn(world,'summoningSource')) return summoningSourceReaderVersion;
  if(Object.hasOwn(world,'publicCorrection')) return publicCorrectionReaderVersion;
  return readerVersion;
}

export function fail(code,message,cause) {
  throw Object.assign(new Error(message,{cause}),{code});
}

export function readFixedBinding(input) {
  if (!record(input) || Object.keys(input).some(k=>k!=='path'&&k!=='supplies'&&!fields.includes(k)) || !fields.every(field => Object.hasOwn(input,field))) {
    fail('invalid-binding','Fixed case binding is incomplete.');
  }
  const {contract,caseId,configId,packVersion,packSha256,readerVersion,bundleSha256} = input;
  if (![contract,caseId,configId,packVersion,readerVersion].every(text) || !hash(packSha256) ||
      !hash(bundleSha256)) {
    fail('invalid-binding','Fixed case binding contains an invalid identifier, version or digest.');
  }
  for(const [pack,bundle] of publishedBundles) if((pack===packSha256)!==(bundle===bundleSha256))
    fail('invalid-binding','Fixed bundle does not match the published source map.');
  const supplies=readSupplies(input);
  if(!supplies) fail('invalid-binding','Fixed supply source or definition is invalid.');
  return Object.freeze({contract,caseId,configId,packVersion,packSha256,readerVersion,bundleSha256,
    ...(supplies.length?{supplies}:{})});
}

// Canonical property order for comparison and storage namespaces.
export const fixedBindingKey = input => JSON.stringify(readFixedBinding(input));

export function checkIdentity(binding,{caseId,configId,version},kind) {
  for (const [field,actual] of Object.entries({caseId,configId,packVersion:version})) {
    if (actual !== binding[field]) {
      fail(kind+'-identity-mismatch',`${kind}.${field} is ${JSON.stringify(actual)}, expected ${JSON.stringify(binding[field])}.`);
    }
  }
}

// Keep proof of the bytes checked at the loader boundary. A copied binding
// on another object (or a modified pack) cannot authorize a guarded protocol.
const checkedPacks=new WeakMap();
export function verifiedFixedPack(pack,binding) {
  const proof=checkedPacks.get(pack);
  return !!proof&&proof.key===fixedBindingKey(binding)&&proof.contents===JSON.stringify(pack)&&
    (binding.path===undefined||binding.path===proof.path);
}
export const verifiedEquipment=(pack,binding)=>binding?.readerVersion===readerVersion&&verifiedFixedPack(pack,binding);

// Apply the same manifest, byte, identity and reader checks before either
// a standalone consumer or the room constructs its own field session.
export function createFixedPackLoader({manifest,readPack,sha256,room=false}) {
  if (!Array.isArray(manifest) || typeof readPack !== 'function' || typeof sha256 !== 'function') {
    fail('invalid-manifest','Expected a fixed case manifest and a raw pack reader.');
  }
  const paths = new Map();
  for (const entry of manifest) {
    const key = fixedBindingKey(entry);
    if (!text(entry.path) || paths.has(key)) fail('invalid-manifest','Fixed case paths must be present and bindings unique.');
    paths.set(key,entry.path);
  }

  return async reference=>{
    const binding=readFixedBinding(reference);
    const actions=room && roomActionBinding(binding);
    if (!actions && (binding.contract !== 'system-exploration' || !supportsReaderVersion(binding.readerVersion)))
      fail('unsupported-reader',`Unsupported reader ${binding.contract} ${binding.readerVersion}.`);
    const key = fixedBindingKey(binding);
    const path = paths.get(key);
    if (path === undefined) fail('pack-not-registered',`Fixed case binding is missing from the manifest: ${key}.`);
    const scene=actions?'room actions':binding.readerVersion===fieldConsentReaderVersion?'field consent':
      binding.readerVersion===fieldControlReaderVersion?'field control':
      binding.readerVersion===scenePassageReaderVersion?'passage':
      binding.readerVersion===conditionalSignatureReaderVersion?'conditional signature':
      binding.readerVersion===linkedSignatureReaderVersion?'linked signatures':
      binding.readerVersion===offerBasisReaderVersion?'offer basis':
      binding.readerVersion===verifiedReliefReaderVersion?'verified relief':
      binding.readerVersion===contractSettlementReaderVersion?'contract settlement':
      binding.readerVersion===initialAssociationReaderVersion?'initial association':
      binding.readerVersion===arrangementReaderVersion?'arrangement':
      binding.readerVersion===accountabilityReaderVersion?'accountability':
      binding.readerVersion===continuityReaderVersion?'continuity':
      binding.readerVersion===custodyReaderVersion?'custody':
      binding.readerVersion===protectedReviewReaderVersion?'protected review':
      binding.readerVersion===subjectTestimonyReaderVersion?'subject testimony':
      binding.readerVersion===privateReviewReaderVersion?'private review':
      binding.readerVersion===independentReviewReaderVersion?'independent review':
      binding.readerVersion===pledgedReturnReaderVersion?'pledged return':
      binding.readerVersion===siteReturnReaderVersion?'site return':
      binding.readerVersion===allocationReturnReaderVersion?'allocation return':
      binding.readerVersion===fieldTrialReaderVersion?'field trial':
      binding.readerVersion===stagedPreventionReaderVersion?'staged prevention':
      [witnessedCheckReaderVersion,preventionReaderVersion].includes(binding.readerVersion)?'material comparison':
      isHandoffReader(binding.readerVersion)?'handoff':
      isDisclosureReader(binding.readerVersion)?'disclosure':
      binding.readerVersion===publicCorrectionReaderVersion?'correction':
      binding.readerVersion===summoningSourceReaderVersion?'summoning source':null;
    if(scene&&reference.path!==undefined&&reference.path!==path)
      fail('invalid-binding',`Fixed ${scene} path does not match the manifest.`);
    let bytes;
    try {
      bytes = await readPack(path);
    } catch (error) {
      const code = error?.code === 'ENOENT' ? 'pack-not-found' : 'pack-read-failed';
      fail(code,`Cannot read fixed case pack at ${path}.`,error);
    }
    if (!(bytes instanceof Uint8Array)) fail('invalid-pack-bytes',`Expected raw bytes at ${path}.`);
    const actualHash = await sha256(bytes);
    if (actualHash !== binding.packSha256) {
      fail('pack-digest-mismatch',`Pack SHA-256 is ${actualHash}, expected ${binding.packSha256}.`);
    }
    let pack;
    try {
      pack = JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
    } catch (error) {
      fail('invalid-pack-json',`Invalid fixed case JSON at ${path}.`,error);
    }
    if (!record(pack) || (actions
        ? pack.contractVersion!==binding.contract || !Array.isArray(pack.actions) || Object.hasOwn(pack,'world') || Object.hasOwn(reference,'supplies')
        : !record(pack.world) || Object.hasOwn(pack,'actions'))) {
      fail('pack-contract-mismatch',`Pack at ${path} does not implement ${binding.contract}.`);
    }
    checkIdentity(binding,{caseId:pack.id,configId:pack.configId,version:pack.version},'pack');
    if(actions) {
      // The producer embeds the canonical source map in the checked bytes.
      const bundle={packSha256:actualHash,sourceMap:pack.sourceMap};
      if(!hash(pack.sourceMap?.source?.sha256) ||
          await sha256(new TextEncoder().encode(JSON.stringify(bundle,null,2)+'\n'))!==binding.bundleSha256)
        fail('invalid-binding','Room bundle does not match the source map.');
    } else {
      if (binding.readerVersion !== readerVersionForPack(pack)) fail('pack-reader-mismatch','The reader version does not match the fixed pack capability.');
      const {world}=pack,gear=world.fieldwork?.gear,quoted=world.transfer?.immediate===true;
      if(binding.supplies||quoted||gear!==undefined) {
        if(!quoted||world.returnChannel!==undefined||binding.supplies?.length!==1||
           gear?.item!==binding.supplies[0].instanceId)
          fail('invalid-binding','Fixed supply does not match the equipment protocol.');
      }
    }
    if(scene||binding.supplies||offlineChannel(pack.world)) {
      if(path!=='cases/'+pack.id+'.json') fail('invalid-manifest',`Fixed ${scene??'equipment'} pack path is invalid.`);
      checkedPacks.set(pack,{key,path,contents:JSON.stringify(pack)});
    }
    return {pack,path};
  };
}
