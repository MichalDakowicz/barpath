# Web hosting

The web app is a static build served by a small nginx container (`barpath-web`) on the home
server at `127.0.0.1:18105`. The Cloudflare tunnel sends **https://barpath.dakowicz.xyz** straight
to it, the same way as the other static sites (`dakowicz.xyz`, `dashboard.dakowicz.xyz`).

## Deploy

From the repo root (`C:\stuff\barpath`), in PowerShell or any terminal:

```bash
pnpm deploy:web
```

Runs `deploy/web/deploy.ps1`: builds `apps/web` with `apps/web/.env.local`, copies it to
`~/barpath-web/dist` on the server over ssh/scp (Windows OpenSSH), and (re)starts the container.

## Setup (done 2026-11-05)

- Container `barpath-web` on `127.0.0.1:18105` (`~/barpath-web`).
- Tunnel ingress for `barpath.dakowicz.xyz` → `http://127.0.0.1:18105` in
  `~/supabase-hosting/public-gateway/tunnel.yml` (backup `tunnel.yml.before-barpath-web`), DNS
  route added with `cloudflared tunnel route dns`, `cloudflared` restarted (needs sudo).
- Supabase auth: `SITE_URL=https://barpath.dakowicz.xyz`, and `ADDITIONAL_REDIRECT_URLS` has the
  domain plus `http://localhost:5173` for development (`projects/barpath/.env`, backup
  `.env.before-barpath-web`). After changing these, recreate auth; a restart keeps the old values:

  ```bash
  cd ~/supabase-hosting/projects/barpath
  docker compose -f docker-compose.yml -f docker-compose.logs.yml -f docker-compose.local.yml up -d auth
  ```

- Google OAuth needs no change for the new domain: sign-in goes through Supabase's server-side
  redirect, and Google checks the redirect URI (`https://barpath-api.dakowicz.xyz/auth/v1/callback`),
  not the page's origin.
