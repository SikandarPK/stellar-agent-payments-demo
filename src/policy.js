// Policy engine: the guardrails an owner puts around an AI agent's wallet.
// Pure and deterministic so every rule is unit-testable without a network.

export const DEFAULT_POLICY = Object.freeze({
  paused: false, // kill switch: when true the agent can pay nobody
  perTxCapXlm: 5, // largest single payment the agent may sign alone
  dailyCapXlm: 10, // rolling 24h ceiling across all services
  approvalThresholdXlm: 4, // at/above this, a human must approve first
  allowedAssets: ["XLM"],
  // destination public key -> human label. Anything not listed is refused.
  allowlist: {},
});

const round7 = (n) => Math.round(n * 1e7) / 1e7;

/**
 * Decide whether the agent may pay an invoice.
 * @param {object} policy  owner guardrails (see DEFAULT_POLICY)
 * @param {object} invoice {id, destination, amountXlm, asset, expiresAt}
 * @param {object} state   {history: [{invoiceId, amountXlm, at}], now, humanApproved}
 * @returns {{allowed:boolean, requiresApproval:boolean, reasons:string[], checks:object}}
 */
export function evaluatePayment(policy, invoice, state = {}) {
  const now = state.now ?? Date.now();
  const history = state.history ?? [];
  const reasons = [];
  const checks = {};

  const amount = Number(invoice.amountXlm);
  checks.amountValid = Number.isFinite(amount) && amount > 0;
  if (!checks.amountValid) reasons.push("amount must be a positive number");

  checks.notPaused = !policy.paused;
  if (policy.paused) reasons.push("agent wallet is paused by its owner (kill switch)");

  checks.destinationAllowlisted = Object.hasOwn(policy.allowlist, invoice.destination);
  if (!checks.destinationAllowlisted)
    reasons.push("destination is not on the owner's allowlist");

  checks.assetAllowed = policy.allowedAssets.includes(invoice.asset ?? "XLM");
  if (!checks.assetAllowed) reasons.push(`asset ${invoice.asset} is not allowed`);

  checks.withinPerTxCap = checks.amountValid && amount <= policy.perTxCapXlm;
  if (checks.amountValid && !checks.withinPerTxCap)
    reasons.push(`amount ${amount} XLM exceeds the per-transaction cap of ${policy.perTxCapXlm} XLM`);

  const dayAgo = now - 24 * 60 * 60 * 1000;
  const spentToday = round7(
    history.filter((h) => h.at >= dayAgo).reduce((sum, h) => sum + Number(h.amountXlm), 0),
  );
  checks.spentLast24hXlm = spentToday;
  checks.withinDailyCap = checks.amountValid && round7(spentToday + amount) <= policy.dailyCapXlm;
  if (checks.amountValid && !checks.withinDailyCap)
    reasons.push(
      `daily cap would be exceeded: ${spentToday} XLM already spent in 24h, cap is ${policy.dailyCapXlm} XLM`,
    );

  checks.notDuplicate = !history.some((h) => h.invoiceId === invoice.id);
  if (!checks.notDuplicate) reasons.push(`invoice ${invoice.id} was already paid (replay blocked)`);

  checks.notExpired = !invoice.expiresAt || now <= invoice.expiresAt;
  if (!checks.notExpired) reasons.push("invoice has expired");

  const requiresApproval =
    checks.amountValid && amount >= policy.approvalThresholdXlm && !state.humanApproved;
  if (requiresApproval)
    reasons.push(
      `amount ${amount} XLM is at/above the ${policy.approvalThresholdXlm} XLM human-approval threshold`,
    );

  return { allowed: reasons.length === 0, requiresApproval, reasons, checks };
}
