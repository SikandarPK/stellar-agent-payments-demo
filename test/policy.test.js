import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_POLICY, evaluatePayment } from "../src/policy.js";
import { createInvoice, verifyInvoice } from "../src/invoice.js";

const DEST = "GDESTINATIONAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
const policy = { ...DEFAULT_POLICY, allowlist: { [DEST]: "Data API" } };
const invoice = (over = {}) =>
  createInvoice({ service: "Data API", destination: DEST, amountXlm: 2.5, purpose: "1000 API calls", ...over });

test("a normal allowlisted payment inside every cap is allowed", () => {
  const v = evaluatePayment(policy, invoice(), { history: [] });
  assert.equal(v.allowed, true);
  assert.deepEqual(v.reasons, []);
});

test("a destination that is not allowlisted is refused", () => {
  const v = evaluatePayment(policy, invoice({ destination: "GROGUEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" }), {});
  assert.equal(v.allowed, false);
  assert.match(v.reasons.join(" "), /allowlist/);
});

test("the per-transaction cap is enforced", () => {
  const v = evaluatePayment(policy, invoice({ amountXlm: 25 }), { humanApproved: true });
  assert.equal(v.allowed, false);
  assert.match(v.reasons.join(" "), /per-transaction cap/);
});

test("the rolling 24h daily cap counts earlier payments", () => {
  const history = [{ invoiceId: "inv_old", amountXlm: 8, at: Date.now() - 1000 }];
  const v = evaluatePayment(policy, invoice({ amountXlm: 2.5 }), { history });
  assert.equal(v.allowed, false);
  assert.match(v.reasons.join(" "), /daily cap/);
  assert.equal(v.checks.spentLast24hXlm, 8);
});

test("payments older than 24h no longer count toward the daily cap", () => {
  const history = [{ invoiceId: "inv_old", amountXlm: 9, at: Date.now() - 25 * 60 * 60 * 1000 }];
  const v = evaluatePayment(policy, invoice(), { history });
  assert.equal(v.allowed, true);
});

test("replaying an already-paid invoice is blocked", () => {
  const inv = invoice();
  const v = evaluatePayment(policy, inv, { history: [{ invoiceId: inv.id, amountXlm: 2.5, at: Date.now() }] });
  assert.equal(v.allowed, false);
  assert.match(v.reasons.join(" "), /replay/);
});

test("an expired invoice is refused", () => {
  const inv = invoice({ ttlMinutes: -1 });
  const v = evaluatePayment(policy, inv, {});
  assert.equal(v.allowed, false);
  assert.match(v.reasons.join(" "), /expired/);
});

test("large payments need human approval, and approval unlocks them", () => {
  const inv = invoice({ amountXlm: 4.5 });
  const without = evaluatePayment(policy, inv, {});
  assert.equal(without.allowed, false);
  assert.equal(without.requiresApproval, true);
  const withApproval = evaluatePayment(policy, inv, { humanApproved: true });
  assert.equal(withApproval.allowed, true);
});

test("the kill switch pauses every payment", () => {
  const v = evaluatePayment({ ...policy, paused: true }, invoice(), {});
  assert.equal(v.allowed, false);
  assert.match(v.reasons.join(" "), /kill switch/);
});

test("invoice hashes detect tampering", () => {
  const inv = invoice();
  assert.equal(verifyInvoice(inv), true);
  assert.equal(verifyInvoice({ ...inv, amountXlm: 999 }), false);
});
