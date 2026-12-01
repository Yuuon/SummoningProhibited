// Historical regression harness for the published investigation contract and fixtures.
// The live route creates and migrates to data version 3.
import {investigationDataVersion} from '../dist/v04-desire-case.mjs';
import {createV04DesireRun as create, verifyV04DesireSave,
  v04DesireView, v04DesireDispatch, v04DesireSaveKeyForProfile, v04DesireReview} from '../dist/v04-desire.mjs';

export {v04DesireView, v04DesireDispatch, v04DesireSaveKeyForProfile, v04DesireReview} from '../dist/v04-desire.mjs';

export function createV04DesireRun(seed, profile) {
  const {confrontation, ...run} = create(seed,profile);
  return {...run,investigationDataVersion};
}

export function loadV04DesireSave(raw, profile) {
  const run = verifyV04DesireSave(raw,profile);
  if (!run || run.phase !== 'explore' || run.investigationDataVersion) return run;
  const {version,configId,items,taken,inventoryVersion} = createV04DesireRun();
  return {items,taken,inventoryVersion,...run,version,configId,investigationDataVersion};
}

export const investigationEngine = {
  createV03Run:createV04DesireRun, loadV03Save:loadV04DesireSave, v03View:v04DesireView,
  v03Dispatch:v04DesireDispatch, v03SaveKeyForProfile:v04DesireSaveKeyForProfile, v04Review:v04DesireReview,
};
