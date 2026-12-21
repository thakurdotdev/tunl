# Self-host Tunl on one Linux server

This guide deploys the dashboard, API and SSH tunnel server on a dedicated Ubuntu or Debian host. It covers anonymous tunnels and accounts with reserved subdomains. To use the hosted service instead, see the [Tunl usage guide](../skills/tunl/SKILL.md).

Use a dedicated domain you control. Replace **example.com** throughout, including in the Nginx configuration. This setup uses a DNS-only apex for direct SSH, a Cloudflare-proxied wildcard for tunnel traffic, and a publicly trusted TLS certificate covering both names.

| Address | Destination |
| --- | --- |
| `https://example.com` | Nginx serves the static dashboard |
| `https://example.com/api/…` | Nginx strips `/api` and forwards allowed routes to port 3091 |
| `example.com:2222` | OpenSSH clients connect directly to the Go daemon |
| `https://<name>.example.com` | Cloudflare → Nginx → Go proxy on port 8088 → SSH → local app |

**Before going public**, decide whether to operate a public relay. Anonymous users can publish services without signing up. Review abuse controls, request log retention and your provider's terms. Keep unrelated apps and sensitive cookies off this domain.

## 1. Prepare the host and DNS

Use a fresh server with sudo access, Git, curl, OpenSSL, OpenSSH, Nginx with the HTTP real IP module, PostgreSQL 14+, Redis 7+, Node.js 24, Bun 1.4+ and Go 1.25+. Run builds as a non-root deployment user. The commands below use Bash, systemd and the Debian Nginx directory layout.

- Allow inbound TCP 443 and 2222. Keep a separate management SSH port accessible to administrators. Allow port 80 for HTTP redirects if desired. Block external access to 3091, 8088, 9090, PostgreSQL and Redis on IPv4 and IPv6. Express listens on all interfaces by default.
- In Cloudflare DNS, add an **A** record for `@` pointing to the server, **DNS only**. Add an **A** record for `*` pointing to the same server, **Proxied**. Only publish AAAA records if IPv6 is configured end to end. Explicit records take precedence over the wildcard. Reserve infrastructure names so users cannot claim them.
- [Cloudflare’s standard proxy ports](https://developers.cloudflare.com/fundamentals/reference/network-ports/) exclude 2222. Proxying the apex would break the SSH commands in this guide. The wildcard must be proxied because Tunl's supplied Nginx guard rejects direct traffic.
- Obtain a public certificate for both `example.com` and `*.example.com` using your ACME client's DNS-01 integration. Configure automatic renewal and an Nginx reload after renewal. This guide assumes the files are under `/etc/letsencrypt/live/example.com/`. The direct apex needs a browser-trusted certificate. Enable [Full (strict)](https://developers.cloudflare.com/ssl/origin-configuration/ssl-modes/full-strict/) for proxied traffic and verify wildcard edge coverage.
- Prepare a [Resend](https://resend.com/) API key and verified sender. Email/password signup requires verification. GitHub and Google sign-in are optional.

## 2. Install and adapt the checkout

Use a new checkout. These commands assume the deployment user owns `/opt/tunl`, Nginx can traverse the path to `dashboard/out`, and both services run as the deployment user.

```bash
sudo install -d -m 755 -o "$(id -un)" -g "$(id -gn)" /opt/tunl
git clone https://github.com/thakurdotdev/tunl.git /opt/tunl
cd /opt/tunl
bun install --frozen-lockfile
(cd tunnel-server && go version)
```

**Changing `BASE_DOMAIN` alone is insufficient.** The current dashboard embeds the hosted domain in SSH commands, links and examples. Adapt a deployment branch before building. The following example changes tracked application source files only. Replace the sample domain with a plain DNS name, review the diff and keep the customization across upgrades.

```bash
git switch -c self-host
git grep -lzF 'tunl.online' -- dashboard/app dashboard/components dashboard/lib \
  control-plane/src/modules/custom-domains/availability.ts tunnel-server/internal/httpproxy \
  | xargs -0 -r sed -i 's/tunl[.]online/example.com/g'
git diff --stat
git diff -- dashboard/lib/ssh-host.ts dashboard/lib/seo.ts
```

Review the remaining occurrences with `git grep -nF tunl.online`. Keep test fixtures consistent. In particular, check the generated dashboard command and public links before inviting users.

## 3. Create private state and configuration

Use a new, empty database. Older migrations include destructive conversions. Never point a fresh install at an unrelated database. With local PostgreSQL, create the role and database once.

```bash
sudo -u postgres createuser --pwprompt tunl
sudo -u postgres createdb --owner=tunl tunl
redis-cli -h 127.0.0.1 ping
```

Expect `PONG`. Use an isolated Redis instance or database. If Redis requires authentication, use the same credentialed URL in both services. URL-encode special characters in connection strings.

Generate the server's persistent SSH identity once. Keep the private key outside the checkout. Back it up securely so upgrades do not change the fingerprint.

```bash
sudo install -d -m 700 -o "$(id -un)" -g "$(id -gn)" /var/lib/tunl
ssh-keygen -t ed25519 -N '' -f /var/lib/tunl/ssh_host_ed25519_key
ssh-keygen -lf /var/lib/tunl/ssh_host_ed25519_key.pub
```

Create the following three files from the repository root. Use `umask 077` when creating private files and restore your normal umask before building so Nginx can read the static export. Replace every placeholder. Generate three independent values with `openssl rand -hex 32`. Copy the same internal secret to both backends. Keep all secrets out of Git and dashboard variables.

**`control-plane/.env`**

```dotenv
NODE_ENV=production
PORT=3091
DATABASE_URL=postgres://tunl:DB_PASSWORD@127.0.0.1:5432/tunl
REDIS_URL=redis://127.0.0.1:6379/0
JWT_SECRET=GENERATE_JWT_SECRET
BETTER_AUTH_SECRET=GENERATE_AUTH_SECRET
INTERNAL_SHARED_SECRET=GENERATE_SHARED_SECRET
DASHBOARD_URL=https://example.com
BETTER_AUTH_URL=https://example.com
BASE_DOMAIN=example.com
TUNNEL_URL_SCHEME=https
TUNNEL_SERVER_HTTP_URL=http://127.0.0.1:8088
RESEND_API_KEY=re_REPLACE_WITH_REAL_KEY
EMAIL_FROM="Tunl <noreply@example.com>"
```

**`tunnel-server/.env`**

```dotenv
BASE_DOMAIN=example.com
TUNNEL_URL_SCHEME=https
SSH_HOST_KEY_PATH=/var/lib/tunl/ssh_host_ed25519_key
SSH_LISTEN_ADDR=:2222
HTTP_LISTEN_ADDR=127.0.0.1:8088
HEALTH_LISTEN_ADDR=127.0.0.1:9090
CONTROL_PLANE_URL=http://127.0.0.1:3091
INTERNAL_SHARED_SECRET=GENERATE_SHARED_SECRET
REDIS_URL=redis://127.0.0.1:6379/0
TRUSTED_PROXIES=127.0.0.1/32,::1/128
REQUEST_LOG_ENABLED=true
```

**`dashboard/.env`** — copy the complete `SHA256:…` field from the server public key fingerprint above. These values become public at build time.

```dotenv
NEXT_PUBLIC_CONTROL_PLANE_URL=https://example.com/api
NEXT_PUBLIC_SSH_HOST_FINGERPRINT=SHA256:REPLACE_WITH_SERVER_FINGERPRINT
```

## 4. Initialize and build

```bash
cd /opt/tunl
chmod 600 control-plane/.env tunnel-server/.env dashboard/.env
(
  set -e
  cd control-plane
  bun run db:migrate
  psql -h 127.0.0.1 -U tunl -d tunl -v ON_ERROR_STOP=1 -f drizzle/0016_passkeys.sql
  bun run db:seed
  bun run build
)
(cd tunnel-server && mkdir -p bin && go build -o bin/tunneld ./cmd/tunneld)
(cd dashboard && bun run build)
test -s dashboard/out/index.html
```

Check each command before continuing. The [passkey migration](../control-plane/drizzle/0016_passkeys.sql) uses `CREATE TABLE IF NOT EXISTS` and is currently absent from the [migration journal](../control-plane/drizzle/meta/_journal.json). Apply it explicitly after the regular migrations. The control plane also runs journaled migrations and seeds the default plan on startup.

## 5. Start the two services

Run this block from the deployment user's shell. It writes systemd units using the current user and the absolute Node executable. Keep that executable installed across upgrades. The working directories matter for loading `.env` and migrations. The dashboard is a static export and needs no service. Use one process manager per deployment.

```bash
sudo tee /etc/systemd/system/tunl-api.service >/dev/null <<EOF
[Unit]
Description=Tunl control plane
After=network-online.target postgresql.service redis-server.service

[Service]
User=$(id -un)
WorkingDirectory=/opt/tunl/control-plane
ExecStart=$(command -v node) dist/index.js
Restart=on-failure
RestartSec=5
NoNewPrivileges=true

[Install]
WantedBy=multi-user.target
EOF

sudo tee /etc/systemd/system/tunl-ssh.service >/dev/null <<EOF
[Unit]
Description=Tunl SSH and HTTP proxy
After=network-online.target tunl-api.service
Wants=tunl-api.service

[Service]
User=$(id -un)
WorkingDirectory=/opt/tunl/tunnel-server
ExecStart=/opt/tunl/tunnel-server/bin/tunneld
Restart=on-failure
RestartSec=5
NoNewPrivileges=true

[Install]
WantedBy=multi-user.target
EOF

sudo systemctl daemon-reload
sudo systemctl enable --now tunl-api
curl --retry 6 --retry-connrefused -fsS http://127.0.0.1:3091/ready
sudo systemctl enable --now tunl-ssh
curl --retry 6 --retry-connrefused -fsS http://127.0.0.1:9090/health
```

Expect `{"ok":true}` and `ok`. If either fails, check `sudo journalctl -u tunl-api -u tunl-ssh -n 80 --no-pager`. Verify listeners with `sudo ss -lptn`. A healthy HTTP endpoint alone cannot prove that SSH is listening.

## 6. Configure Nginx

Start with a running Nginx installation on a fresh host. Verify the certificate files exist and Nginx can read the export. The range updater fetches Cloudflare IP ranges, checks Nginx and reloads the active configuration. Run it before installing the HTTP-level include.

```bash
cd /opt/tunl
sudo -u www-data test -r dashboard/out/index.html
sudo install -d /etc/nginx/snippets
bash deploy/nginx/update-cloudflare-ips.sh
sudo install -m 644 deploy/nginx/tunl-edge-http.conf /etc/nginx/conf.d/tunl-edge.conf
sudo install -m 644 deploy/nginx/tunl-tunnel-{edge,proxy}.conf /etc/nginx/snippets/
```

Copy the [dashboard template](../deploy/nginx/tunl.online.conf) to `/etc/nginx/sites-available/tunl`. Replace every occurrence of `tunl.online` in this copy with your own domain. Verify the certificate paths. Make the following changes in the apex HTTPS server.

- Replace `location /api {` with `location ~ ^/api/(auth/|v1/|health$|ready$) {`. Keep the template's rewrite and proxy directives inside it. This limits the proxy to public routes and keeps `/internal` private.
- Replace the forwarded chain directive with `proxy_set_header X-Forwarded-For $remote_addr;` because the apex receives direct connections.

Append these two server blocks to the same file. The template only shows a wildcard block in comments. Keep the original Host header and the Cloudflare guard in the supplied snippets.

```nginx
server {
    listen 443 ssl;
    server_name *.example.com;
    ssl_certificate /etc/letsencrypt/live/example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/example.com/privkey.pem;
    include /etc/nginx/snippets/tunl-tunnel-edge.conf;
    location / {
        include /etc/nginx/snippets/tunl-tunnel-proxy.conf;
    }
}
server {
    listen 80;
    server_name *.example.com;
    return 301 https://$host$request_uri;
}
```

Enable the site once, then test before reloading.

```bash
sudo ln -s /etc/nginx/sites-available/tunl /etc/nginx/sites-enabled/tunl
sudo nginx -t && sudo systemctl reload nginx
```

Refresh Cloudflare ranges regularly using the same script. If you use a different proxy, adapt the peer checks and trusted client IP handling before accepting traffic.

## 7. Verify both workflows

Run the public checks from another machine. Confirm the dashboard loads, the API reports ready, and the status endpoint returns `{"enabled":false}` on a fresh install.

```bash
curl -fsSI https://example.com/dashboard
curl -fsS https://example.com/api/ready
curl -fsS https://example.com/api/v1/public/custom-domains
```

For an anonymous test, serve only a harmless marker. Leave this terminal running.

```bash
testdir=$(mktemp -d)
echo tunl-ok > "$testdir/index.html"
python3 -m http.server 3000 --bind 127.0.0.1 --directory "$testdir"
```

From another terminal on that client, open a tunnel. Compare the server fingerprint to the one from step 3 before accepting the first connection.

```bash
ssh -o PreferredAuthentications=keyboard-interactive -o ExitOnForwardFailure=yes -p 2222 -R 80:127.0.0.1:3000 example.com
```

Copy the actual **Public URL** printed by SSH. Run `curl -fsS` against that URL in another shell and expect `tunl-ok`. Close the SSH session with Ctrl+C.

For an authenticated test, sign up on your own dashboard, verify the email and register your device's public SSH key. Reserve an available label such as `myapp`. Replace the key path and label below with your own.

```bash
ssh -i ~/.ssh/id_ed25519 -o IdentitiesOnly=yes -o PreferredAuthentications=publickey -o ExitOnForwardFailure=yes -p 2222 -R 80:127.0.0.1:3000 myapp@example.com
```

Check the account and hostname in the banner. Request `https://myapp.example.com/`, confirm the marker and check **Requests** in the dashboard. Stop SSH and the test server. Reconnecting should reuse the reserved address.

## 8. Admin access and operations

Create and verify your own account first. Connect with `psql -h 127.0.0.1 -U tunl -d tunl`. Replace the email below. Expect exactly one returned row, then sign out and back in.

```sql
UPDATE "user" SET role = 'admin'
WHERE email = 'owner@example.com' AND email_verified = true
RETURNING id, email, role;
```

**Admin console → Overview → Custom domains** controls customer-owned hostname registration and verification. Keep it paused until you have tested routing and certificate provisioning for external hostnames. The wildcard certificate covers only your own tunnel subdomains.

- **Backups** — protect PostgreSQL backups, the SSH host key, backend secrets and DNS/TLS credentials. Test restoration before upgrading.
- **Updates** — review pending SQL, preserve domain substitutions and rebuild in a separate release directory. Switch the static export after the build succeeds. Rebuild whenever public environment values change. Restart the API for backend changes. Schedule daemon restarts because SSH clients must reconnect.
- **Rollback** — keep the previous binaries, static export and matching configuration. Check database compatibility before reverting application versions.
- **Privacy** — request logging can capture sensitive traffic. Review `REQUEST_LOG_ENABLED` and `REQUEST_LOG_MAX_BODY_SIZE` before onboarding users.

| Symptom | First check |
| --- | --- |
| SSH times out | Apex must be DNS only. Check TCP 2222 and the daemon listener. |
| Wildcard HTTPS fails | Check proxied wildcard DNS, both certificates and Cloudflare IP ranges. Direct calls to the wildcard origin are intentionally dropped. |
| Sign-in fails | Check `/api/auth` forwarding, auth URLs, the sender configuration and the dashboard build URL. |
| Login works but SSH is anonymous | Check the registered device key and matching internal secrets. Look at both service logs. |
| A command still targets tunl.online | Review domain substitutions, rebuild the export and confirm Nginx serves the new files. |
