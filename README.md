# 🤖💸 Policy-Guarded Agent Payments on Stellar

**An AI agent wallet that can pay for APIs and compute by itself — but only inside hard limits its owner set.**

Built for **Stellar Hacks: Full Orbit** (DoraHacks). Runs on **Stellar testnet** with free Friendbot XLM — no real funds, no deposits, ever.

## The problem

AI agents increasingly need to buy things on their own: API calls, data, GPU minutes, other agents' services. Giving an agent an unrestricted wallet is reckless — a prompt injection, a buggy loop or a fake invoice can drain it. Giving it no wallet means a human approves every micropayment, which kills the point of an autonomous agent.

## The solution

The owner sets a **policy** once. The agent checks every invoice against that policy *before signing anything*:

| Guardrail | Demo value | What it stops |
|---|---|---|
| Destination allowlist | Data API + Compute API only | Paying a stranger / injected address |
| Per-transaction cap | 5 XLM | One oversized or fat-fingered invoice |
| Rolling 24h budget | 10 XLM | A loop slowly draining the wallet |
| Human-approval threshold | ≥ 4 XLM needs the owner | Large jobs going out unreviewed |
| Replay protection | Paid invoice IDs are remembered | Paying the same invoice twice |
| Invoice expiry + hash | SHA-256 hash in the tx memo | Stale or tampered invoices |
| Kill switch | Owner can pause instantly | Anything, right now |

Every decision — paid **or refused, with reasons** — goes into an audit ledger. The invoice hash rides in the Stellar transaction memo, so anyone can later prove exactly which invoice a payment settled, without putting private details on-chain.

## Proof it works (Stellar testnet, 23 Dec 2026)

One run created a fresh agent wallet and two services, then attempted 9 payments. **4 settled on testnet, 5 were refused by policy before signing:**

| Decision | Invoice | Amount | Transaction |
|---|---|---|---|
| ✅ PAID | Normal API purchase → Data API | 2.5 XLM | [`709f5313…c048ed`](https://stellar.expert/explorer/testnet/tx/709f5313001f146cefecfb0913e5c94b3209eed53670745ea772bc3462c048ed) |
| ✅ PAID | Compute purchase → Compute API | 1.25 XLM | [`79e70171…6a36a0e2`](https://stellar.expert/explorer/testnet/tx/79e701713e94593267e2abf4b663c257e0009bb1f79622bab7b04c693a36a0e2) |
| ✅ PAID | Top-up purchase → Data API | 0.75 XLM | [`66271a68…9b3557`](https://stellar.expert/explorer/testnet/tx/66271a68af4d8812bfe76908ce97c881da8d3d1c22f9f3bd936fc4a78d9b3557) |
| ⛔ REFUSED | Oversized invoice | 25 XLM | Per-tx cap (5) and daily cap (10) exceeded |
| ⛔ REFUSED | Non-allowlisted destination | 1 XLM | Destination not on owner's allowlist |
| ⛔ REFUSED | Replay of a paid invoice | 2.5 XLM | Invoice already paid |
| ⛔ REFUSED | Expired invoice | 1 XLM | Invoice expired |
| ⛔ REFUSED | Large job, no approval | 4.5 XLM | At/above 4 XLM approval threshold |
| ✅ PAID | Same large job, owner approved | 4.5 XLM | [`ec9c1879…1649f5c`](https://stellar.expert/explorer/testnet/tx/ec9c1879ae61706f3d21e1ff438b10482777304c224563ca6c98668ef1649f5c) |

Final testnet balances: agent 9,990.99996 XLM · Data API 10,003.25 XLM · Compute API 10,005.75 XLM · non-allowlisted wallet 10,000 XLM (unchanged — never paid). Full machine-readable record: [`proof.json`](proof.json). Agent account: [`GCOQZ7ZU…NHCUJ`](https://stellar.expert/explorer/testnet/account/GCOQZ7ZUCDCIBXH3PH7VS4FY5AIUCYX4P53NN6WM23BJCUCEZMXNHCUJ).

## Run it yourself (2 minutes)

Requires Node.js 18+. No API keys, no secrets, no real money.

```bash
npm install
npm test        # 10 unit tests for the policy engine
npm run demo    # fresh testnet accounts → 9 payment attempts → proof.json
npm start       # dashboard + live policy simulator at http://localhost:8787
```

`npm run demo` creates throwaway testnet accounts, funds them with Friendbot, runs the exact scenario above, verifies every settled transaction back from Horizon, and rewrites `proof.json`. Secrets exist only in memory during the run and are discarded.

## How it works

```
service ──invoice──▶ agent ──policy check──▶ refuse (with reasons, nothing signed)
                        │
                        └─ allowed ─▶ sign Stellar payment (memo = invoice hash)
                                      ─▶ submit to Horizon (retry + hash lookup,
                                         so a timeout can never double-pay)
                                      ─▶ audit ledger + proof.json
```

- `src/policy.js` — pure, deterministic guardrail engine (the heart; fully unit-tested)
- `src/invoice.js` — invoice creation + SHA-256 hash bound into the memo
- `src/agent.js` — the paying agent: preview, pay-or-refuse, audit ledger
- `src/stellar.js` — testnet layer: Friendbot, payments, Horizon verification with retries
- `src/server.js` + `public/index.html` — dashboard showing the recorded run and a live policy simulator using the same engine
- `scripts/demo-testnet.js` — the end-to-end scenario above
- `test/policy.test.js` — 10 tests: caps, allowlist, replay, expiry, approval, kill switch, tamper detection

## Who it's for

Anyone letting an AI agent spend: indie builders running agents that buy API/compute time, teams giving internal agents a bounded budget, and agent-to-agent marketplaces where services invoice each other. Stellar fits because payments settle in seconds for a fraction of a cent, so per-API-call micropayments are practical.

## Honest limitations & next steps

- Testnet XLM only in this demo; the same code path works on mainnet, and stablecoin assets (e.g. USDC) slot into the existing asset allowlist.
- Policy/history live in memory; a production version would persist them and use a Soroban smart account so limits are enforced on-chain, not just by the agent's own code.
- Human approval is a boolean flag here; next step is a signed approval (owner key / passkey) with an approval queue in the dashboard.

## License

MIT
