// The paying agent: checks every invoice against the owner's policy first,
// signs only what the policy allows, and keeps an audit ledger of decisions.
import { evaluatePayment } from "./policy.js";
import { verifyInvoice } from "./invoice.js";
import { payInvoice } from "./stellar.js";

export class PayingAgent {
  constructor({ account, policy, name = "Sikandar's agent" }) {
    this.account = account; // {publicKey, secret, keypair} — secret never leaves memory
    this.policy = policy;
    this.name = name;
    this.history = []; // settled payments: {invoiceId, amountXlm, at, hash}
    this.audit = []; // every decision, allowed or refused, with reasons
  }

  /** Dry-run a decision without signing anything (used by the dashboard). */
  preview(invoice, opts = {}) {
    if (!verifyInvoice(invoice))
      return { allowed: false, requiresApproval: false, reasons: ["invoice hash mismatch (tampered invoice)"], checks: {} };
    return evaluatePayment(this.policy, invoice, { history: this.history, ...opts });
  }

  /**
   * Pay an invoice if policy allows it. Refusals are returned, never thrown,
   * and nothing is signed for a refused invoice.
   */
  async pay(invoice, opts = {}) {
    const verdict = this.preview(invoice, opts);
    const entry = {
      at: new Date().toISOString(),
      invoiceId: invoice.id,
      service: invoice.service,
      purpose: invoice.purpose,
      amountXlm: invoice.amountXlm,
      destination: invoice.destination,
      decision: verdict.allowed ? "approved" : "refused",
      reasons: verdict.reasons,
      hash: null,
    };
    if (!verdict.allowed) {
      this.audit.push(entry);
      return { paid: false, verdict, entry };
    }
    const receipt = await payInvoice(this.account, invoice);
    entry.hash = receipt.hash;
    entry.ledger = receipt.ledger;
    entry.explorer = receipt.explorer;
    this.history.push({ invoiceId: invoice.id, amountXlm: invoice.amountXlm, at: Date.now(), hash: receipt.hash });
    this.audit.push(entry);
    return { paid: true, verdict, entry, receipt };
  }

  spentLast24hXlm() {
    const dayAgo = Date.now() - 24 * 60 * 60 * 1000;
    return this.history.filter((h) => h.at >= dayAgo).reduce((s, h) => s + h.amountXlm, 0);
  }
}
