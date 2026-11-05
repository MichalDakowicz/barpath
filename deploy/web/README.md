# Web hosting

The web app is a static build served by a small nginx container (`barpath-web`) on the home
server, behind the existing public gateway and Cloudflare tunnel, at **https://barpath.dakowicz.xyz**.

## Deploy

```bash
bash deploy/web/deploy.sh
```

Builds `apps/web` with `apps/web/.env.local`, copies it to `~/barpath-web/dist` on the server,
and (re)starts the container on `127.0.0.1:8105`.

## One-time setup (needs the owner)

1. **Gateway**: add a server block for `barpath.dakowicz.xyz` to
   `~/supabase-hosting/public-gateway/default.conf` that proxies to `http://host.docker.internal:8105`
   (or the host IP the gateway already uses for the Supabase stacks), then
   `docker exec supabase-public-gateway-api-proxy-1 nginx -s reload`.
2. **Tunnel**: add `barpath.dakowicz.xyz` to the tunnel's `tunnel.yml` ingress and add the DNS
   route (`cloudflared tunnel route dns <tunnel> barpath.dakowicz.xyz`), then
   `sudo systemctl restart cloudflared`.
3. **Google OAuth** (GCP project `barpath-513710`, client "Barpath web (Supabase)"): add
   `https://barpath.dakowicz.xyz` to Authorized JavaScript origins.
4. **Supabase auth**: in `~/supabase-hosting/projects/barpath/.env` set
   `SITE_URL=https://barpath.dakowicz.xyz` and add it to `ADDITIONAL_REDIRECT_URLS`
   (keep `http://localhost:5173` for development), then restart the auth container.
