# Hosting a public demo at gawah.vkrishna04.me

The cheapest way: run the container on a computer that stays on, and let a Cloudflare Tunnel carry traffic to it. No port forwarding, no public IP and no manual DNS edit: attaching a hostname to the tunnel makes Cloudflare create the DNS record.

Wrangler is for Workers and Pages. It does not manage DNS records, and a Worker cannot run this Express app, so it is not used here.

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
