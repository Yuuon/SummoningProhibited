// A committed exchange can authorize one separate, explicit field action.
export function inspectReturnGate({targetId, position, actionId}, {receipt, at, target, finished, timeLimit}) {
  let code = null;
  if (finished) code = 'returnAlreadyUsed';
  else if (!receipt?.consent || !Number.isInteger(receipt.elapsed) ||
      receipt.elapsed < 0 || receipt.elapsed >= timeLimit) code = 'returnNotAuthorized';
  else if (at !== position || target !== targetId || receipt.recipientId !== targetId) code = 'returnTargetUnavailable';
  return {targetId, position, actionId, cost:0, enabled:code === null, code};
}
