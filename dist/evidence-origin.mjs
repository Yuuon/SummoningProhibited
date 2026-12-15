// Keep the adapter's precedence for packs using legacy evidence fields.
export function derivedEvidenceSource(evidence) {
  return evidence.derivedFrom ?? evidence.photoOf ?? evidence.copiedFrom ?? null;
}
