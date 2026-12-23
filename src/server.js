// Zero-dependency dashboard server: serves the UI, the recorded testnet
// proof, and a live policy simulator (same engine the agent signs with).
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { DEFAULT_POLICY, evaluatePayment } from "./policy.js";

const PORT = process.env.PORT ?? 8787;
const read = (rel) => readFile(new URL(rel, import.meta.url), "utf8");

const server = createServer(async (req, res) => {
  try {
    if (req.url === "/" || req.url === "/index.html") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      return res.end(await read("../public/index.html"));
    }
    if (req.url === "/api/proof") {
      res.writeHead(200, { "content-type": "application/json" });
      try {
        return res.end(await read("../proof.json"));
      } catch {
        return res.end(JSON.stringify({ error: "Run `npm run demo` first to generate proof.json" }));
      }
    }
    if (req.url === "/api/simulate" && req.method === "POST") {
      let body = "";
      for await (const chunk of req) body += chunk;
      const { amountXlm, allowlisted, spentTodayXlm, humanApproved, paused } = JSON.parse(body || "{}");
      const destination = "GDEMOAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
      const policy = { ...DEFAULT_POLICY, paused: Boolean(paused), allowlist: allowlisted ? { [destination]: "Demo service" } : {} };
      const verdict = evaluatePayment(
        policy,
        { id: "inv_simulated", destination, amountXlm: Number(amountXlm), asset: "XLM", expiresAt: Date.now() + 3600e3 },
        {
          humanApproved: Boolean(humanApproved),
          history: spentTodayXlm ? [{ invoiceId: "inv_earlier", amountXlm: Number(spentTodayXlm), at: Date.now() }] : [],
        },
      );
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify(verdict));
    }
    res.writeHead(404).end("Not found");
  } catch (err) {
    res.writeHead(500).end(String(err.message));
  }
});

server.listen(PORT, () => console.log(`Dashboard: http://localhost:${PORT}`));
