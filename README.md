# tunl

Give a local HTTP server a public HTTPS URL with OpenSSH. No signup or extra client required.

```sh
ssh -p 2222 -R 80:localhost:3000 tunl.online
```

Replace `3000` with your app’s port. Open the **Public URL** printed by SSH and keep the session running. Press Ctrl+C to disconnect.

## Keep the same URL

[Sign in to the dashboard](https://tunl.online/dashboard), add your public SSH key, and reserve a name. Use the reserved name as the SSH username.

```sh
ssh -p 2222 -R 80:localhost:3000 myapp@tunl.online
```

The dashboard lets you inspect requests, set a tunnel password, and restrict access by IP. [Custom domain registration is paused](https://tunl.online/domains). Reserved `*.tunl.online` addresses still work.

## Documentation

- [Run Tunl locally and test changes](docs/setup.md)
- [Self-host Tunl on your own domain](docs/self-hosting.md)
- [Tunl agent skill for anonymous and authenticated tunnels](skills/tunl/SKILL.md)

[MIT license](LICENSE)
