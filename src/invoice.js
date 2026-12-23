// Invoices: a service asks the agent for payment; the invoice hash goes into
// the Stellar transaction memo, so anyone can later prove exactly which
// invoice a payment settled — without putting private details on-chain.
import { createHash, randomUUID } from "node:crypto";

export function createInvoice({ service, destination, amountXlm, purpose, ttlMinutes = 60 }) {
  const now = Date.now();
  const invoice = {
    id: `inv_${randomUUID().slice(0, 8)}`,
    service,
    destination,
    amountXlm: Number(amountXlm),
    asset: "XLM",
    purpose,
    createdAt: now,
    expiresAt: now + ttlMinutes * 60 * 1000,
  };
  invoice.hash = invoiceHash(invoice);
  return invoice;
}

/** SHA-256 of the canonical invoice fields (hex). Fits a Stellar memo hash. */
export function invoiceHash(invoice) {
  const canonical = [
    invoice.id,
    invoice.service,
    invoice.destination,
    Number(invoice.amountXlm).toFixed(7),
    invoice.asset ?? "XLM",
    invoice.purpose,
    invoice.expiresAt,
  ].join("|");
  return createHash("sha256").update(canonical).digest("hex");
}

export function verifyInvoice(invoice) {
  return invoice.hash === invoiceHash(invoice);
}
