# Hosting a public demo at gawah.vkrishna04.me

The demo runs on Cloudflare Workers (free plan). The same Express app runs inside the Worker with `DEMO_ONLY=true`.

**1. Cloudflare Workers (live now, free plan).** The code is in [`worker/`](../worker/README.md). `cd worker && npm install`, then `CLOUDFLARE_API_TOKEN=<token> CLOUDFLARE_ACCOUNT_ID=<account> npx wrangler deploy`. The token needs Workers Scripts: Edit on the account, and DNS: Edit on the zone, so the custom domain `gawah.vkrishna04.me` can attach. The demo lives in memory inside one Durable Object, so it forgets everything when Cloudflare restarts or redeploys it. Fine for a demo, wrong for real deals.

**Live rooms (Worker only).** For a private recorded conversation, make a room name with `node scripts/make-room.js` (it writes `.secrets/rooms.txt`; run with `--list` to print the secret value), then `npx wrangler secret put LIVE_ROOMS` from `worker/` and paste it. Share the link `https://gawah.vkrishna04.me/app?room=<name>`. Optional vars in `wrangler.jsonc`: `ROOM_TTL_DAYS` (default 7, max 30) and `ROOM_MAX_MB` (default 50). Add `GEMINI_API_KEYS` the same way if the room should use Gemini. Rooms store real voices on a free-tier service with no login: use them only with people who have agreed, and delete the room when done. The expiry alarm has not yet been watched running on the live service.

**Automatic deploys from Cloudflare (Workers Builds).** In the dashboard: Workers & Pages, `gawah-demo`, Settings, Builds, connect the GitHub repo (this installs the Cloudflare GitHub app). Set the root directory to `worker`, build command `npm install`, deploy command `npx wrangler deploy`. The Worker name in the dashboard must match `name` in `worker/wrangler.jsonc`. A push to `main` then builds and deploys on Cloudflare's side with no token in GitHub. A Worker cannot build or deploy itself, so this is configured once by the account owner. A Deploy Hook (a URL that triggers a build) is the alternative if you want to start a build from somewhere else. The `deploy` job in `ci.yml` stays inert without secrets.

**Release assets.** `.github/workflows/release.yml` builds the release assets with an SBOM and provenance. The Worker itself is deployed with wrangler and is not attested. See `docs/SUPPLY_CHAIN.md`.

## What the public copy does

- `DEMO_ONLY=true`: visitors can only play the labelled stories. Real deals are refused, so nobody can read or change real records, and no provider key is ever used.
- It is up whenever Cloudflare is. There is no rate limit and no login; it is a demo, not a service.
- To run it on your own computer instead: `docker compose up` (see the README).
