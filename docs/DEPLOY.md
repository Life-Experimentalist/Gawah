# Hosting a public demo at gawah.vkrishna04.me

Two ways to host the demo. Both run the same Express app with `DEMO_ONLY=true`.

**1. Cloudflare Workers (live now, free plan).** The code is in [`worker/`](../worker/README.md). `cd worker && npm install`, then `CLOUDFLARE_API_TOKEN=<token> CLOUDFLARE_ACCOUNT_ID=<account> npx wrangler deploy`. The token needs Workers Scripts: Edit on the account, and DNS: Edit on the zone, so the custom domain `gawah.vkrishna04.me` can attach. The demo lives in memory inside one Durable Object, so it forgets everything when Cloudflare restarts or redeploys it. Fine for a demo, wrong for real deals.

**2. A container behind a Cloudflare Tunnel.** Run the container on a computer that stays on and let a tunnel carry traffic to it. No port forwarding, no public IP. Use this when you want the records to persist on disk. The steps below are for this one.

**Live rooms (Worker only).** For a private recorded conversation, make a room name with `node scripts/make-room.js` (it writes `.secrets/rooms.txt`; run with `--list` to print the secret value), then `npx wrangler secret put LIVE_ROOMS` from `worker/` and paste it. Share the link `https://gawah.vkrishna04.me/app?room=<name>`. Optional vars in `wrangler.jsonc`: `ROOM_TTL_DAYS` (default 7, max 30) and `ROOM_MAX_MB` (default 50). Add `GEMINI_API_KEYS` the same way if the room should use Gemini. Rooms store real voices on a free-tier service with no login: use them only with people who have agreed, and delete the room when done. The expiry alarm has not yet been watched running on the live service.

**Automatic deploys.** `.github/workflows/release.yml` builds the release assets with an SBOM and provenance. The Worker itself is deployed with wrangler and is not attested. See `docs/SUPPLY_CHAIN.md`.

## Steps (about 10 minutes)

1. Cloudflare dashboard, **Zero Trust -> Networks -> Tunnels -> Create a tunnel -> Cloudflared**. Name it `gawah`. Copy the token (a long string starting `eyJ`).
2. On the tunnel, **Public hostname -> Add**: subdomain `gawah`, domain `vkrishna04.me`, type `HTTP`, URL `gawah:3000`.
3. In the repo folder create `.env.public` with one line: `TUNNEL_TOKEN=<the token>`. It is git-ignored. Do not commit it.
4. `docker compose -f docker-compose.public.yml --env-file .env.public up -d --build`
5. Open https://gawah.vkrishna04.me and press **Play this story**.

## What the public copy does

- `DEMO_ONLY=true`: visitors can only play the labelled stories. Real deals are refused, so nobody can read or change real records, and no provider key is ever used.
- Data lives in the `gawah-public-data` volume. To wipe it: `docker compose -f docker-compose.public.yml down -v`.

## Keep in mind

- It is up only while this computer, Docker and the internet are on.
- There is no rate limit and no login; it is a demo, not a service.
- Any container host (Render, Fly.io, Railway) can run the same Dockerfile with `DEMO_ONLY=true`; point a CNAME for `gawah` at it.
