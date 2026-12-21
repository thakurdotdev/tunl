# Run Tunl locally

Use this guide to develop Tunl on one machine. For a public installation with DNS and TLS, follow the [self-hosting guide](self-hosting.md).

| Component | Local address | Purpose |
| --- | --- | --- |
| [Dashboard](../dashboard) | `http://localhost:3000` | Next.js UI |
| [Control plane](../control-plane) | `http://localhost:3001` | Accounts, reservations and inspection |
| [Tunnel server](../tunnel-server) | SSH on `2222`, HTTP on `8080` | Routes requests by hostname to an SSH connection |
| Daemon health | `http://127.0.0.1:9090/health` | Checks the Go process |

## Install dependencies

Use Bun 1.4+, Node.js 24, Go 1.25+, PostgreSQL 14+, Redis 7+ and OpenSSH. The examples use Bash, OpenSSL, curl and Python 3. Start PostgreSQL and Redis first.

```bash
git clone https://github.com/thakurdotdev/tunl.git
cd tunl
bun install --frozen-lockfile
createdb tunl_dev
redis-cli ping
```

Use an empty database owned by your development role. The commands assume PostgreSQL accepts your local user and Redis returns `PONG`. Keep the development services on a trusted machine and block external access to their ports.

## Configure the services

Create the three files below. Generate three independent secrets with `openssl rand -hex 32`. Use the same internal secret in both backend files. Adjust the database connection string for your local role and password if needed.

**`control-plane/.env`**

```dotenv
DATABASE_URL=postgres://localhost:5432/tunl_dev
REDIS_URL=redis://127.0.0.1:6379/0
PORT=3001
BASE_DOMAIN=localhost
TUNNEL_URL_SCHEME=http
TUNNEL_SERVER_HTTP_URL=http://127.0.0.1:8080
DASHBOARD_URL=http://localhost:3000
BETTER_AUTH_URL=http://localhost:3001
JWT_SECRET=REPLACE_WITH_JWT_SECRET
BETTER_AUTH_SECRET=REPLACE_WITH_AUTH_SECRET
INTERNAL_SHARED_SECRET=REPLACE_WITH_SHARED_SECRET
RESEND_API_KEY=re_local_placeholder
EMAIL_FROM="Tunl <noreply@example.com>"
```

The mail placeholders allow local startup. To test signup or password resets, use a real Resend key and verified sender. Optional OAuth settings are in the [control plane example](../control-plane/.env.example).

**`tunnel-server/.env`**

```dotenv
BASE_DOMAIN=localhost
TUNNEL_URL_SCHEME=http
SSH_LISTEN_ADDR=127.0.0.1:2222
HTTP_LISTEN_ADDR=127.0.0.1:8080
HEALTH_LISTEN_ADDR=127.0.0.1:9090
CONTROL_PLANE_URL=http://127.0.0.1:3001
INTERNAL_SHARED_SECRET=REPLACE_WITH_SHARED_SECRET
REDIS_URL=redis://127.0.0.1:6379/0
REQUEST_LOG_ENABLED=true
```

See the [daemon configuration](../tunnel-server/internal/config/config.go) for rate limits, connection caps, request body limits, timeouts and logging defaults.

**`dashboard/.env`**

```dotenv
NEXT_PUBLIC_CONTROL_PLANE_URL=http://localhost:3001
```

## Initialize and start

Run from the repository root. Use the same database for Drizzle and `psql`. The current migration journal skips the [passkey table](../control-plane/drizzle/0016_passkeys.sql), so apply it separately.

```bash
bun run db:migrate
psql -d tunl_dev -v ON_ERROR_STOP=1 -f control-plane/drizzle/0016_passkeys.sql
bun run db:seed
bun run dev
```

Open [localhost:3000](http://localhost:3000). In a second terminal, check both backends and read the local SSH server fingerprint.

```bash
curl -fsS http://localhost:3001/ready
curl -fsS http://127.0.0.1:9090/health
ssh-keygen -lf tunnel-server/ssh_host_ed25519_key
```

## Test a tunnel without public DNS

Start a test app on a separate port. Serve only the temporary directory.

```bash
testdir=$(mktemp -d)
echo tunl-ok > "$testdir/index.html"
python3 -m http.server 5000 --bind 127.0.0.1 --directory "$testdir"
```

In another terminal, connect to the local daemon. Check the fingerprint against the local key before accepting it. Some dashboard commands still point to the hosted service, so use the local address here.

```bash
ssh -o PreferredAuthentications=keyboard-interactive -p 2222 -R 80:127.0.0.1:5000 127.0.0.1
```

Leave SSH open. Copy the hostname from **Public URL** and replace `abc12345.localhost` below. The banner omits the development proxy port, so send the request to port 8080 with the tunnel hostname in the Host header.

```bash
curl -fsS -H 'Host: abc12345.localhost' http://127.0.0.1:8080/
```

Expect `tunl-ok`. For a reserved tunnel, add a public key in the local dashboard, reserve a name and repeat with `-o PreferredAuthentications=publickey` and `myapp@127.0.0.1` in place of the anonymous option and destination. Use your reserved name in the Host header. Stop each process with Ctrl+C when finished.

## Check changes

```bash
bun run test
(cd tunnel-server && go vet ./... && go test -race ./...)
(cd control-plane && bun run tsc --noEmit)
(cd dashboard && bun run tsc --noEmit)
bun run format:check
```

The Go race detector requires a supported platform, a C compiler and cgo. For a production build, see [Initialize and build](self-hosting.md#4-initialize-and-build).
