# Web hosting

The web app is a static build served by a small nginx container (`barpath-web`) on the home
server at `127.0.0.1:18105`. The Cloudflare tunnel sends **https://barpath.dakowicz.xyz** straight
to it, the same way as the other static sites (`dakowicz.xyz`, `dashboard.dakowicz.xyz`).

## Deploy

```bash
bash deploy/web/deploy.sh
```

Builds `apps/web` with `apps/web/.env.local`, copies it to `~/barpath-web/dist` on the server,
and (re)starts the container.

## One-time setup (owner)

The container is running (`barpath-web`, `127.0.0.1:18105`). To put it online:

1. Tunnel ingress, DNS route and restart, on the server:

   ```bash
   cd ~/supabase-hosting/public-gateway && cp tunnel.yml tunnel.yml.before-barpath-web
   # Add before the final "- service: http_status:404" line:
   #   - hostname: barpath.dakowicz.xyz
   #     service: http://127.0.0.1:18105
   #     originRequest:
   #       httpHostHeader: barpath.dakowicz.xyz
   ~/supabase-hosting/bin/cloudflared tunnel ingress validate --config tunnel.yml
   ~/supabase-hosting/bin/cloudflared tunnel route dns 4f6f1882-41b2-4a47-8bb0-f2f1a9233639 barpath.dakowicz.xyz
   sudo systemctl restart cloudflared
   ```

2. Supabase auth redirects, in `~/supabase-hosting/projects/barpath/.env` (keep localhost for development):

   ```
   SITE_URL=https://barpath.dakowicz.xyz
   ADDITIONAL_REDIRECT_URLS=https://barpath.dakowicz.xyz,https://barpath.dakowicz.xyz/**,http://localhost:5173,http://localhost:5173/**
   ```

   then recreate auth so it reads the new values (a plain restart keeps the old ones):

   ```bash
   cd ~/supabase-hosting/projects/barpath
   docker compose -f docker-compose.yml -f docker-compose.logs.yml -f docker-compose.local.yml up -d auth
   ```

3. Google Cloud console, project `barpath-513710`, OAuth client "Barpath web (Supabase)": add
   `https://barpath.dakowicz.xyz` to Authorized JavaScript origins.
