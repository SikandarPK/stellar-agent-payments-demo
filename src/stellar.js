// Thin Stellar testnet layer. Testnet only: no real funds ever move here.
// All Horizon reads/writes go through fetch with retries, because a payment
// agent must survive a flaky network without double-paying or giving up.
import {
  Account,
  Asset,
  BASE_FEE,
  Keypair,
  Memo,
  Networks,
  Operation,
  TransactionBuilder,
} from "@stellar/stellar-sdk";

export const HORIZON_URL = "https://horizon-testnet.stellar.org";
export const EXPLORER_TX = (hash) => `https://stellar.expert/explorer/testnet/tx/${hash}`;
export const EXPLORER_ACCOUNT = (id) => `https://stellar.expert/explorer/testnet/account/${id}`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchJson(url, opts = {}, attempts = 5) {
  let lastErr;
  for (let i = 1; i <= attempts; i++) {
    try {
      const res = await fetch(url, { ...opts, signal: AbortSignal.timeout(30000) });
      const body = await res.json().catch(() => ({}));
      if (res.ok) return body;
      if (res.status === 404) return null;
      lastErr = new Error(`HTTP ${res.status} from ${url}: ${JSON.stringify(body).slice(0, 200)}`);
    } catch (err) {
      lastErr = err;
    }
    if (i < attempts) await sleep(1500 * i);
  }
  throw lastErr;
}

export function newAccount() {
  const kp = Keypair.random();
  return { publicKey: kp.publicKey(), secret: kp.secret(), keypair: kp };
}

/** Fund a fresh testnet account with free Friendbot XLM (testnet only). */
export async function fundWithFriendbot(publicKey) {
  const body = await fetchJson(`https://friendbot.stellar.org?addr=${encodeURIComponent(publicKey)}`);
  if (!body) throw new Error(`Friendbot failed for ${publicKey}`);
  return body;
}

async function loadAccount(publicKey) {
  const body = await fetchJson(`${HORIZON_URL}/accounts/${publicKey}`);
  if (!body) throw new Error(`account not found on testnet: ${publicKey}`);
  return body;
}

export async function getBalanceXlm(publicKey) {
  const account = await loadAccount(publicKey);
  const native = account.balances.find((b) => b.asset_type === "native");
  return native ? Number(native.balance) : 0;
}

/**
 * Pay an invoice from the agent account. The invoice hash is the memo, so the
 * payment is permanently and publicly bound to that exact invoice.
 */
export async function payInvoice(agent, invoice) {
  const account = await loadAccount(agent.publicKey);
  const source = new Account(agent.publicKey, account.sequence);
  const tx = new TransactionBuilder(source, {
    fee: BASE_FEE,
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(
      Operation.payment({
        destination: invoice.destination,
        asset: Asset.native(),
        amount: Number(invoice.amountXlm).toFixed(7),
      }),
    )
    .addMemo(Memo.hash(Buffer.from(invoice.hash, "hex")))
    .setTimeout(180)
    .build();
  tx.sign(agent.keypair);

  // The hash is known before submission, so a network timeout never leaves
  // us unsure whether the payment landed — we look the hash up, and only
  // resubmit the identical envelope (same sequence) if it truly has not.
  const hash = tx.hash().toString("hex");
  const xdr = tx.toEnvelope().toXDR("base64");
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      const res = await fetch(`${HORIZON_URL}/transactions`, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ tx: xdr }),
        signal: AbortSignal.timeout(30000),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok) return { hash: body.hash, ledger: body.ledger, explorer: EXPLORER_TX(body.hash) };
      const codes = body?.extras?.result_codes;
      if (codes?.transaction === "tx_bad_seq") {
        const landed = await lookupTransaction(hash);
        if (landed?.successful) return { hash, ledger: landed.ledger, explorer: EXPLORER_TX(hash) };
      }
      throw new Error(`Horizon rejected payment: ${JSON.stringify(codes ?? body)}`);
    } catch (err) {
      if (err.message.startsWith("Horizon rejected")) throw err;
      const landed = await lookupTransaction(hash).catch(() => null);
      if (landed?.successful) return { hash, ledger: landed.ledger, explorer: EXPLORER_TX(hash) };
      if (attempt === 5)
        throw new Error(`payment submission failed after retries (hash ${hash}): ${err.message} ${err.cause?.message ?? ""}`);
      await sleep(3000);
    }
  }
}

async function lookupTransaction(hash) {
  return fetchJson(`${HORIZON_URL}/transactions/${hash}`, {}, 3);
}

/** Read a transaction back from Horizon to prove it landed as intended. */
export async function verifyTransaction(hash) {
  const tx = await lookupTransaction(hash);
  if (!tx) throw new Error(`transaction not found on Horizon: ${hash}`);
  const ops = await fetchJson(`${HORIZON_URL}/transactions/${hash}/operations`);
  const payment = ops?._embedded?.records?.find((o) => o.type === "payment");
  return {
    hash: tx.hash,
    successful: tx.successful,
    ledger: tx.ledger,
    createdAt: tx.created_at,
    memoType: tx.memo_type,
    memo: tx.memo ?? null,
    payment: payment
      ? { from: payment.from, to: payment.to, amount: payment.amount, asset: payment.asset_type }
      : null,
  };
}
