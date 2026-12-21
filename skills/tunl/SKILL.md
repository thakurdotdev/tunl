---
name: tunl
description: Use Tunl (tunl.online) to share a local HTTP app, webhook receiver, or development server over HTTPS with OpenSSH. Use for anonymous temporary URLs, authenticated reserved subdomains, SSH key onboarding, verification, troubleshooting, and stopping tunnels.
---

# Tunl

Use the hosted Tunl service to forward a local HTTP port to a public HTTPS URL. Run SSH on the machine that can reach the local app. No Tunl client is required.

## Choose a workflow

- **Anonymous** for a quick preview or temporary webhook URL. No signup or registered key is needed.
- **Authenticated** for a stable address, account access controls, or dashboard inspection. Register a public SSH key and reserve a name once, then reconnect with that key.
- If the user asks for instructions, show the commands without opening a tunnel. If they request a public tunnel, use the specified app and port. Resolve ambiguity before exposing a service. Never publish a private admin panel, database, or secrets by default.

## Before connecting

1. Run `ssh -V` to confirm OpenSSH is available. Identify the app's actual HTTP port from its startup output or project configuration. Replace `3000` in the examples with that port (1–65535). Keep SSH port `2222` and remote forwarding port `80` unchanged.
2. Check a safe local route. Use the app's health endpoint if available. A response such as an expected 401 can be valid.

   ```sh
   curl --max-time 5 -sS -o /dev/null -w '%{http_code}\n' http://localhost:3000/
   ```

3. On first connection, compare the ED25519 fingerprint with **View server host key** in the [Tunl dashboard](https://tunl.online/dashboard). The hosted key at publication is `SHA256:t1UQYA1IZ+/kHD7kN0iqSdxEZS1FV8y1lBct5wbAXSQ`. Stop on a mismatch and verify any rotation independently. Keep SSH host verification enabled.

## Anonymous temporary URL

Run in a terminal and leave the session open.

```sh
ssh -o PreferredAuthentications=keyboard-interactive -o KbdInteractiveAuthentication=yes -o ExitOnForwardFailure=yes -p 2222 -R 80:localhost:3000 tunl.online
```

Tunl accepts anonymous connections through a zero-question keyboard-interactive exchange. This command avoids offering a registered key. Leave batch mode off for this workflow. The normal short command can select an account when a registered key is available.

Check that the banner says **Anonymous Device**. Read **Public URL** from the banner. The address can change on reconnect. Do not rely on a random URL for access control.

## Authenticated reserved URL

### One-time setup

1. [Sign in](https://tunl.online/login) or [create an account](https://tunl.online/signup). Dashboard sign-in and SSH authentication are separate.
2. Use an existing SSH key approved for Tunl, or generate a dedicated key locally. Check that both destination files are unused first. Let the user enter the passphrase locally.

   ```sh
   ssh-keygen -t ed25519 -f ~/.ssh/tunl_ed25519 -C "tunl"
   cat ~/.ssh/tunl_ed25519.pub
   ```

3. Under [Tunnels → SSH keys](https://tunl.online/dashboard#ssh-keys), paste only the **public** key, label the device and select **Add key**. Never upload the private file, paste a passphrase into chat, or overwrite an existing key.
4. Choose **New tunnel**, enter an available subdomain such as `myapp`, and select **Reserve and continue**. Skip this step if the name is already reserved. Use **Access control** or the tunnel's password menu before connecting if the app needs restricted access.

### Connect or reconnect

Replace `myapp` with the reserved label and adjust the private key path if needed. The SSH username is the label, without the domain suffix.

```sh
ssh -i ~/.ssh/tunl_ed25519 -o IdentitiesOnly=yes -o PreferredAuthentications=publickey -o ExitOnForwardFailure=yes -p 2222 -R 80:localhost:3000 myapp@tunl.online
```

Public-key-only authentication prevents silent fallback to anonymous access. Verify the account and the exact hostname `https://myapp.tunl.online` in the banner. Tunl can assign another available name if the requested label isn't reserved to this account. Stop immediately if the URL differs from the requested address.

For an interactive picker, use a terminal with a TTY and omit the reserved label.

```sh
ssh -t -i ~/.ssh/tunl_ed25519 -o IdentitiesOnly=yes -o PreferredAuthentications=publickey -o ExitOnForwardFailure=yes -p 2222 -R 80:localhost:3000 tunl@tunl.online
```

Multiple available names trigger the picker. One available name is assigned automatically. With none available, Tunl can issue a random URL. Check the result before sharing it.

## Verify, report and stop

1. Keep the SSH session running. When operating for a user, retain the terminal session handle. Use a second terminal to check the actual public URL over HTTPS on the same safe path as the local check.

   ```sh
   curl --max-time 10 -sS -o /dev/null -w '%{http_code}\n' https://myapp.tunl.online/
   ```

2. Compare the response with the local service or the expected access challenge. Check a non-sensitive app-specific marker when possible. For a reserved tunnel, use **Requests** on the dashboard to confirm the request arrived. Report the actual URL, local port, mode, test result and how to stop. If verification failed, describe the failure without claiming the tunnel works.
3. To stop, press Ctrl+C in that SSH session or terminate only the SSH process started for this tunnel. Disconnecting preserves reservations and keys. Revoke them only when explicitly requested.

## Troubleshooting

- **Connection refused locally or upstream error** — check the app, port and network namespace. In a container, `localhost` refers to the SSH client's environment.
- **SSH timeout** — check outbound TCP access to port 2222. Keep the terminal session open so the banner remains visible.
- **Permission denied (publickey)** — compare `ssh-keygen -lf ~/.ssh/tunl_ed25519.pub` with the registered fingerprint and check the private key path and account.
- **Name busy or plan limit reached** — review active sessions before reconnecting. Leave other sessions intact unless the user asks to stop them.
- **Custom domains** — check [current availability](https://tunl.online/api/v1/public/custom-domains). While paused, use a reserved `*.tunl.online` address. Preserve existing DNS records. DNS verification alone does not confirm HTTPS readiness.
