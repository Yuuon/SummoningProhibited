import {createSystemExploration} from '../../dist/system-exploration.mjs';
import {sameJSON} from '../../dist/v03-engine.mjs';
import {parseSnapshot} from '../../dist/v1-save-json.mjs';

const schema = 1;
const fields = ['contract','caseId','configId','packVersion','packSha256','readerVersion','bundleSha256'];
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = value => typeof value === 'string' && Boolean(value.trim());
const hash = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);

// Each version names a replay contract. An incompatible reader needs its own version.
export const readerVersion = 'unified-1';
const publicCorrectionReaderVersion = 'unified-2';
const summoningSourceReaderVersion = 'unified-3';
const offerBasisReaderVersion = 'unified-4';
const publicDisclosureReaderVersion = 'unified-5';
const requiredOfferActionReaderVersion = 'unified-6';
const filedDisclosureReaderVersion = 'unified-7';
const contractSettlementReaderVersion = 'unified-8';
const crossSiteHandoffReaderVersion = 'unified-9';
const scenePassageReaderVersion = 'unified-10';
const hotspotHandoffReaderVersion = 'unified-11';
const initialAssociationReaderVersion = 'unified-12';
const separateHandoffReaderVersion = 'unified-13';
const releaseHandoffReaderVersion = 'unified-14';
const subjectStatementReaderVersion = 'unified-15';
const witnessedCheckReaderVersion = 'unified-16';
const preventionReaderVersion = 'unified-17';
const stagedPreventionReaderVersion = 'unified-18';
const reviewedHandoffReaderVersion = 'unified-19';
const fieldTrialReaderVersion = 'unified-20';
const arrangementReaderVersion = 'unified-21';
const continuityReaderVersion = 'unified-22';
const custodyReaderVersion = 'unified-23';
const conditionalSignatureReaderVersion = 'unified-24';
const verifiedReliefReaderVersion = 'unified-25';
const accountabilityReaderVersion = 'unified-26';
const escortedReviewReaderVersion = 'unified-27';
const linkedSignatureReaderVersion = 'unified-28';
const privateReviewReaderVersion = 'unified-29';
const protectedReviewReaderVersion = 'unified-30';
const subjectTestimonyReaderVersion = 'unified-31';
const contactHandoffReaderVersion = 'unified-32';
const witnessedStatementReaderVersion = 'unified-33';
const witnessProtectionReaderVersion = 'unified-34';
const independentReviewReaderVersion = 'unified-35';
const pledgedPropertyReaderVersion = 'unified-36';
const pledgedReturnReaderVersion = 'unified-37';
const siteTrialReaderVersion = 'unified-38';
const siteReturnReaderVersion = 'unified-39';
const allocationReaderVersion = 'unified-40';
const allocationDeliveryReaderVersion = 'unified-41';
const allocationReturnReaderVersion = 'unified-42';
export const supportsReaderVersion = version =>
  [readerVersion,publicCorrectionReaderVersion,summoningSourceReaderVersion,offerBasisReaderVersion,publicDisclosureReaderVersion,
    requiredOfferActionReaderVersion,filedDisclosureReaderVersion,contractSettlementReaderVersion,crossSiteHandoffReaderVersion,
    scenePassageReaderVersion,hotspotHandoffReaderVersion,initialAssociationReaderVersion,separateHandoffReaderVersion,
    releaseHandoffReaderVersion,subjectStatementReaderVersion,witnessedCheckReaderVersion,preventionReaderVersion,
    stagedPreventionReaderVersion,reviewedHandoffReaderVersion,fieldTrialReaderVersion,arrangementReaderVersion,continuityReaderVersion,custodyReaderVersion,
    conditionalSignatureReaderVersion,verifiedReliefReaderVersion,accountabilityReaderVersion,escortedReviewReaderVersion,linkedSignatureReaderVersion,privateReviewReaderVersion,protectedReviewReaderVersion,subjectTestimonyReaderVersion,contactHandoffReaderVersion,witnessedStatementReaderVersion,witnessProtectionReaderVersion,independentReviewReaderVersion,pledgedPropertyReaderVersion,pledgedReturnReaderVersion,siteTrialReaderVersion,siteReturnReaderVersion,allocationReaderVersion,allocationDeliveryReaderVersion,allocationReturnReaderVersion].includes(version);
export const readerVersionForPack = ({world,evaluation}) =>
  world.allocation?.delivery?.returnRule!==undefined?allocationReturnReaderVersion:
  world.allocation?.delivery?allocationDeliveryReaderVersion:
  world.allocation?allocationReaderVersion:
  world.fieldTrial?.operation==='site-return-preview'?
    (world.fieldTrial.settlement?siteReturnReaderVersion:siteTrialReaderVersion):
  world.carriedReturn?.mode==='pledged'?
    (world.carriedReturn.completion?pledgedReturnReaderVersion:pledgedPropertyReaderVersion):
  world.witnessProtection?.review?independentReviewReaderVersion:
  world.witnessProtection?witnessProtectionReaderVersion:
  world.publicDisclosure?.method==='witnessed-statement'?witnessedStatementReaderVersion:
  world.localHandoff?.receiverInput!==undefined?contactHandoffReaderVersion:
  world.subjectTestimony!==undefined?subjectTestimonyReaderVersion:
  world.protectedReview!==undefined?protectedReviewReaderVersion:
  world.privateReview!==undefined?privateReviewReaderVersion:
  world.undertaking?.priorSignature!==undefined?linkedSignatureReaderVersion:
  world.localHandoff?.reviewBasis?.escort!==undefined?escortedReviewReaderVersion:
  world.accountability!==undefined?accountabilityReaderVersion:
  world.relief?.verification!==undefined?verifiedReliefReaderVersion:
  world.undertaking?.kind===undefined&&world.undertaking?.excludes!==undefined?conditionalSignatureReaderVersion:
  world.witnessedCustody!==undefined?custodyReaderVersion:
  world.continuityCheck!==undefined?continuityReaderVersion:
  world.obligations?.some(rule=>rule.scope==='arrangement')?arrangementReaderVersion:
  world.fieldTrial!==undefined?fieldTrialReaderVersion:
  world.localHandoff?.reviewBasis!==undefined?reviewedHandoffReaderVersion:
  world.localHandoff?.preventionInput!==undefined||world.publicDisclosure?.method==='independent-witness'?
  stagedPreventionReaderVersion:
  world.negotiation?.materialChecks?.some(rule=>rule.prevention!==undefined)?preventionReaderVersion:
  world.negotiation?.materialChecks?.some(rule=>rule.witness!==undefined)?witnessedCheckReaderVersion:
  world.publicDisclosure?.method==='subject-statement'?
  subjectStatementReaderVersion:world.localHandoff?.releaseInput!==undefined?
  releaseHandoffReaderVersion:world.localHandoff?.completionAt!==undefined?
  separateHandoffReaderVersion:world.obligations?.some(rule=>rule.initialBinding!==undefined)?
  initialAssociationReaderVersion:world.localHandoff?.kind==='hotspot'?
  hotspotHandoffReaderVersion:world.localPassage?.completionTarget!==undefined?
  scenePassageReaderVersion:world.localHandoff?.dispatchAt!==undefined?
  crossSiteHandoffReaderVersion:world.obligations?.some(rule=>rule.contractSettlement!==undefined)?
  contractSettlementReaderVersion:world.publicDisclosure?.method==='filed'||evaluation?.best?.offers!==undefined?
  filedDisclosureReaderVersion:world.negotiation?.offers?.some(offer=>offer.requiredActions!==undefined)?
  requiredOfferActionReaderVersion:Object.hasOwn(world,'publicDisclosure')?publicDisclosureReaderVersion:
  world.negotiation?.offers?.some(offer=>offer.cost!==undefined||offer.basisAction!==undefined)||
  world.fieldwork?.relocations?.some(relocation=>relocation.requiresIdentity!==undefined)?offerBasisReaderVersion:
  Object.hasOwn(world,'summoningSource')?summoningSourceReaderVersion:
  Object.hasOwn(world,'publicCorrection')?publicCorrectionReaderVersion:readerVersion;

function fail(code,message,cause) {
  throw Object.assign(new Error(message,{cause}),{code});
}

export function readFixedBinding(input) {
  if (!record(input) || !fields.every(field => Object.hasOwn(input,field))) {
    fail('invalid-binding','Fixed case binding is incomplete.');
  }
  const {contract,caseId,configId,packVersion,packSha256,readerVersion,bundleSha256} = input;
  if (![contract,caseId,configId,packVersion,readerVersion].every(text) || !hash(packSha256) ||
      (bundleSha256 !== null && !hash(bundleSha256))) {
    fail('invalid-binding','Fixed case binding contains an invalid identifier, version or digest.');
  }
  return Object.freeze({contract,caseId,configId,packVersion,packSha256,readerVersion,bundleSha256});
}

// Canonical property order for comparison and storage namespaces.
export const fixedBindingKey = input => JSON.stringify(readFixedBinding(input));

function checkIdentity(binding,{caseId,configId,version},kind) {
  for (const [field,actual] of Object.entries({caseId,configId,packVersion:version})) {
    if (actual !== binding[field]) {
      fail(kind+'-identity-mismatch',`${kind}.${field} is ${JSON.stringify(actual)}, expected ${JSON.stringify(binding[field])}.`);
    }
  }
}

function session(binding,reader,state,raw = JSON.stringify({schema,binding,state})) {
  return Object.freeze({
    binding,raw,
    view: () => structuredClone(reader.v03View(state)),
    review: revision => structuredClone(reader.review(state,revision)),
    reviewField: () => structuredClone(reader.reviewField(state)),
    submit(command) {
      const {state:next,...result} = reader.v03Dispatch(state,command,{recordField:true});
      return result.ok ? {...structuredClone(result),session:session(binding,reader,next)} : structuredClone(result);
    },
  });
}

/**
 * Isolated consumer for a manifest of binding fields plus a path per pack.
 * readPack(path) supplies raw bytes and sha256(bytes) hashes those bytes. bundleSha256 is the producer's source
 * bundle digest, or null for a standalone pack. Saves contain the full binding.
 * Sessions are read-only snapshots. A successful submit returns a new session
 * whose raw save is ready for the caller to persist in its own storage.
 */
export function createFixedCaseConsumer({manifest,readPack,sha256,freeInquiry=true}) {
  if (!Array.isArray(manifest) || typeof readPack !== 'function' || typeof sha256 !== 'function') {
    fail('invalid-manifest','Expected a fixed case manifest and a raw pack reader.');
  }
  const paths = new Map();
  for (const entry of manifest) {
    const key = fixedBindingKey(entry);
    if (!text(entry.path) || paths.has(key)) fail('invalid-manifest','Fixed case paths must be present and bindings unique.');
    paths.set(key,entry.path);
  }

  async function loadReader(binding) {
    if (binding.contract !== 'system-exploration' || !supportsReaderVersion(binding.readerVersion)) fail('unsupported-reader',`Unsupported reader ${binding.contract} ${binding.readerVersion}.`);
    const key = fixedBindingKey(binding);
    const path = paths.get(key);
    if (path === undefined) fail('pack-not-registered',`Fixed case binding is missing from the manifest: ${key}.`);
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
    if (!record(pack) || !record(pack.world) || Object.hasOwn(pack,'actions')) {
      fail('pack-contract-mismatch',`Pack at ${path} does not implement ${binding.contract}.`);
    }
    checkIdentity(binding,{caseId:pack.id,configId:pack.configId,version:pack.version},'pack');
    if (binding.readerVersion !== readerVersionForPack(pack)) fail('pack-reader-mismatch','The reader version does not match the fixed pack capability.');
    try {
      return createSystemExploration(pack,{allowHistoricalItemExpiry:false,fixedBinding:binding,freeInquiry});
    } catch (error) {
      fail('invalid-pack',`Reader rejected pack at ${path}: ${error.message}`,error);
    }
  }

  return Object.freeze({
    async createRun(reference,seed) {
      const binding = readFixedBinding(reference);
      const reader = await loadReader(binding);
      return session(binding,reader,reader.createV03Run(seed));
    },
    async loadSave(raw) {
      const parsed = parseSnapshot(raw,{allowFractions:true});
      if (!parsed.ok) fail('invalid-save',`Invalid fixed case save: ${parsed.code}.`);
      const snapshot = parsed.value;
      if (!record(snapshot) || snapshot.schema !== schema || !record(snapshot.state)) {
        fail('invalid-save','Invalid fixed case save envelope.');
      }
      const binding = readFixedBinding(snapshot.binding);
      checkIdentity(binding,snapshot.state,'save');
      const reader = await loadReader(binding);
      const state = reader.loadV03Save(snapshot.state);
      if (!state || !sameJSON(state,snapshot.state)) fail('invalid-save-state','Reader rejected the fixed case state.');
      return session(binding,reader,state,raw);
    },
  });
}
