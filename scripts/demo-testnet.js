// End-to-end demo on Stellar TESTNET (free Friendbot XLM, no real funds).
// Creates a fresh agent wallet + two services, pays real testnet invoices
// under the owner's policy, proves the guardrails refuse bad payments, and
// writes proof.json (public keys + transaction hashes only — no secrets).
import { writeFileSync } from "node:fs";
import { DEFAULT_POLICY } from "../src/policy.js";
import { createInvoice } from "../src/invoice.js";
import { PayingAgent } from "../src/agent.js";
import { EXPLORER_ACCOUNT, fundWithFriendbot, getBalanceXlm, newAccount, verifyTransaction } from "../src/stellar.js";

const log = (...a) => console.log(...a);

async function main() {
  const agentAccount = newAccount();
  const dataApi = newAccount();
  const computeApi = newAccount();
  const rogue = newAccount(); // never allowlisted

  log("Funding fresh testnet accounts with Friendbot (free, testnet only)…");
  for (const a of [agentAccount, dataApi, computeApi, rogue]) await fundWithFriendbot(a.publicKey);
  log(`  agent wallet : ${agentAccount.publicKey}`);
  log(`  Data API     : ${dataApi.publicKey}`);
  log(`  Compute API  : ${computeApi.publicKey}`);
  log(`  agent balance: ${await getBalanceXlm(agentAccount.publicKey)} XLM (testnet)`);

  const policy = {
    ...DEFAULT_POLICY,
    allowlist: { [dataApi.publicKey]: "Data API", [computeApi.publicKey]: "Compute API" },
  };
  const agent = new PayingAgent({ account: agentAccount, policy });
  log(`\nOwner policy: per-tx cap ${policy.perTxCapXlm} XLM, daily cap ${policy.dailyCapXlm} XLM, ` +
      `human approval at/above ${policy.approvalThresholdXlm} XLM, allowlist = Data API + Compute API\n`);

  const invoices = {
    data1: createInvoice({ service: "Data API", destination: dataApi.publicKey, amountXlm: 2.5, purpose: "1,000 market-data API calls" }),
    compute1: createInvoice({ service: "Compute API", destination: computeApi.publicKey, amountXlm: 1.25, purpose: "10 minutes of GPU inference" }),
    data2: createInvoice({ service: "Data API", destination: dataApi.publicKey, amountXlm: 0.75, purpose: "300 extra API calls" }),
    bigWithApproval: createInvoice({ service: "Compute API", destination: computeApi.publicKey, amountXlm: 4.5, purpose: "overnight batch job (owner approved)" }),
    tooBig: createInvoice({ service: "Data API", destination: dataApi.publicKey, amountXlm: 25, purpose: "oversized invoice" }),
    rogueInvoice: createInvoice({ service: "Unknown wallet", destination: rogue.publicKey, amountXlm: 1, purpose: "pay a stranger" }),
    expired: createInvoice({ service: "Data API", destination: dataApi.publicKey, amountXlm: 1, purpose: "stale invoice", ttlMinutes: -5 }),
  };

  const attempts = [];
  const attempt = async (label, invoice, opts) => {
    const r = await agent.pay(invoice, opts);
    attempts.push({ label, ...r.entry });
    if (r.paid) log(`✅ PAID    ${label}: ${invoice.amountXlm} XLM → ${invoice.service}\n           tx ${r.receipt.hash}\n           ${r.receipt.explorer}`);
    else log(`⛔ REFUSED ${label}: ${invoice.amountXlm} XLM → ${invoice.service} — ${r.verdict.reasons.join("; ")}`);
    return r;
  };

  await attempt("Normal API purchase", invoices.data1);
  await attempt("Compute purchase", invoices.compute1);
  await attempt("Top-up purchase", invoices.data2);
  await attempt("Oversized invoice", invoices.tooBig, { humanApproved: true });
  await attempt("Non-allowlisted destination", invoices.rogueInvoice);
  await attempt("Replay of a paid invoice", invoices.data1);
  await attempt("Expired invoice", invoices.expired);
  await attempt("Large job without approval", invoices.bigWithApproval);
  // 2.5+1.25+0.75 = 4.5 spent; +4.5 = 9.0 stays under the 10 XLM daily cap.
  await attempt("Large job with owner approval", invoices.bigWithApproval, { humanApproved: true });

  log("\nVerifying settled transactions back from Horizon…");
  const settled = [];
  for (const h of agent.history) {
    const v = await verifyTransaction(h.hash);
    settled.push(v);
    log(`  ${v.hash.slice(0, 12)}… successful=${v.successful} ledger=${v.ledger} ` +
        `${v.payment.amount} XLM ${v.payment.from.slice(0, 8)}…→${v.payment.to.slice(0, 8)}… memo=${v.memoType}`);
  }

  const balances = {
    agent: await getBalanceXlm(agentAccount.publicKey),
    dataApi: await getBalanceXlm(dataApi.publicKey),
    computeApi: await getBalanceXlm(computeApi.publicKey),
    rogue: await getBalanceXlm(rogue.publicKey),
  };
  log(`\nFinal testnet balances: agent ${balances.agent} XLM, Data API ${balances.dataApi} XLM, ` +
      `Compute API ${balances.computeApi} XLM, rogue ${balances.rogue} XLM (unchanged — never paid)`);
  log(`Agent spent in last 24h: ${agent.spentLast24hXlm()} XLM of ${policy.dailyCapXlm} XLM daily cap`);

  const proof = {
    network: "Stellar testnet",
    ranAt: new Date().toISOString(),
    note: "Fresh throwaway testnet accounts funded by Friendbot. No real funds. Secrets were kept in memory only and discarded.",
    accounts: {
      agent: { publicKey: agentAccount.publicKey, explorer: EXPLORER_ACCOUNT(agentAccount.publicKey) },
      dataApi: { publicKey: dataApi.publicKey, explorer: EXPLORER_ACCOUNT(dataApi.publicKey) },
      computeApi: { publicKey: computeApi.publicKey, explorer: EXPLORER_ACCOUNT(computeApi.publicKey) },
      rogueNotAllowlisted: { publicKey: rogue.publicKey, explorer: EXPLORER_ACCOUNT(rogue.publicKey) },
    },
    policy: { ...policy },
    attempts,
    settledTransactions: settled,
    finalBalancesXlm: balances,
  };
  writeFileSync(new URL("../proof.json", import.meta.url), JSON.stringify(proof, null, 2) + "\n");
  log("\nWrote proof.json with accounts, decisions and transaction hashes.");
}

main().catch((err) => {
  console.error("Demo failed:", err.message, err.cause?.message ?? "");
  process.exit(1);
});
