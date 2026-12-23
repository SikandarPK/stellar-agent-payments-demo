# DoraHacks submission text — Stellar Hacks: Full Orbit

**Project name:** Policy-Guarded Agent Payments on Stellar

**One-liner:** An AI agent wallet that pays for APIs and compute by itself on Stellar — but only inside hard owner-set limits: allowlist, per-transaction cap, rolling 24h budget, human approval for large jobs, replay/expiry protection and a kill switch.

**Description:**
AI agents need to buy API calls, data and GPU time autonomously, but an unrestricted agent wallet can be drained by a prompt injection, a buggy loop or a fake invoice — while approving every micropayment by hand defeats the agent. Policy-Guarded Agent Payments solves this: the owner sets a policy once, and the agent checks every invoice against it before signing anything. Destinations must be allowlisted, single payments are capped, a rolling 24-hour budget bounds total spend, large jobs need explicit human approval, already-paid or expired invoices are refused, and the owner has an instant kill switch. Each invoice's SHA-256 hash is placed in the Stellar transaction memo, so every payment is publicly auditable against the exact invoice it settled, and every decision (paid or refused, with reasons) is kept in an audit ledger.

It runs end-to-end on Stellar testnet today: one command creates a fresh agent wallet and two services, funds them with Friendbot, attempts 9 payments — 4 settle on testnet (2.5, 1.25, 0.75 and an owner-approved 4.5 XLM), 5 are refused by policy before signing (oversized, non-allowlisted, replay, expired, unapproved-large) — then verifies each settled transaction back from Horizon and writes a machine-readable proof.json. A dashboard shows the recorded run and lets judges try the same policy engine live. 10 unit tests cover every guardrail.

**Repo:** https://github.com/SikandarPK/stellar-agent-payments-demo

**Testnet proof (tx hashes):**
- 2.5 XLM → Data API: 709f5313001f146cefecfb0913e5c94b3209eed53670745ea772bc3462c048ed
- 1.25 XLM → Compute API: 79e701713e94593267e2abf4b663c257e0009bb1f79622bab7b04c693a36a0e2
- 0.75 XLM → Data API: 66271a68af4d8812bfe76908ce97c881da8d3d1c22f9f3bd936fc4a78d9b3557
- 4.5 XLM → Compute API (owner-approved): ec9c1879ae61706f3d21e1ff438b10482777304c224563ca6c98668ef1649f5c
- Agent account: GCOQZ7ZUCDCIBXH3PH7VS4FY5AIUCYX4P53NN6WM23BJCUCEZMXNHCUJ

**How to run:** `npm install && npm test && npm run demo && npm start` (Node 18+, no keys, testnet only). Dashboard at http://localhost:8787.

**Built with:** Node.js, @stellar/stellar-sdk, Horizon testnet, Friendbot. No real funds used.

**Demo video script (60–90s, optional):** 1) Problem: agent with unrestricted wallet vs human approving everything. 2) Show owner policy table. 3) Run `npm run demo` live: 4 payments settle, 5 refused with reasons. 4) Open one tx on stellar.expert, point at memo hash. 5) Dashboard simulator: raise amount past cap → refused; tick human approval → allowed. 6) Close: bounded autonomy for agent payments on Stellar.
