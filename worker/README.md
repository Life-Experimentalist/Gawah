# Demo on Cloudflare Workers

A demo-only copy of Gawah on the Workers free plan. It runs the same Express app as the rest of this repo with
`DEMO_ONLY=true`, so visitors can only play the labelled demos and nobody can read or change real records.

- The app lives in one Durable Object (SQLite-backed, free plan). Records and people are kept in memory and
  disappear when the object is evicted or redeployed. That is fine for a demo and wrong for real use.
- `shims/iconv-lite.js` replaces `iconv-lite`, which does not load on Workers. The demo only receives UTF-8 JSON.
- Static files come from `../public`. Only `/api/*` and `/healthz` reach the app.
- Not for real deals. The real app needs a backend with persistent storage (D1 for the ledger, R2 for audio is the
  likely shape). That is not built.

```bash
npm install            # in the repo root
cd worker && npm install
npx wrangler dev       # http://localhost:8787
npx wrangler deploy    # needs CLOUDFLARE_API_TOKEN
```

Checked by hand with `wrangler dev`: health, config, pages, and a full demo deal (register, connect, speak, send,
approve, filed, ledger verifies). There is no automated test for this folder.
