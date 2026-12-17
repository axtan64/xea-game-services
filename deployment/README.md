# Deployment

Everything runs on the Pi with Docker Compose, from this folder (`~/Desktop/xea-game-services/deployment` on the Pi). Pushing to `main` deploys automatically (`.github/workflows/deploy.yml`): it builds the images, runs `prisma migrate deploy`, then `docker compose up -d`.

## Onboarding a new game

A game is a `Game` row in Postgres, holding its gateway token and its Roblox config. Its save data is a typed `<Game>PlayerStats` table. You'll need a short lowercase **slug** (for example `cutc`) and a display **name**.

### 1. Add the game's save data (code, then deploy)

The users service rejects a game whose slug has no stats model (`400 No stats model registered for game "<slug>"`), so this has to be deployed before the game can save. In this repo:

1. Add a `<Game>PlayerStats` model to `shared/database/prisma/schema.prisma`, copying an existing one such as `CutcPlayerStats`.
2. Add `shared/database/models/<Game>PlayerStats.js` with its `STAT_FIELDS`, copying a sibling.
3. Register it under the slug in `STATS_MODELS_BY_SLUG` in `shared/database/index.js`.
4. Write a `shared/database/prisma/migrations/<yyyymmddhhmmss>_add_<slug>_player_stats/migration.sql`, copying a sibling's format. Check the schema with `npx prisma validate` from `shared/database`.
5. Commit and push to `main`. (deploy applies migration)

### 2. Create the `Game` row and get its token (on the Pi)

Run the script **inside the running `users` container**. The container already has the database package installed and `DATABASE_URL` set.

```bash
ssh xyz@<pi-address>
cd ~/Desktop/xea-game-services/deployment
docker compose exec -w /app/shared/database users npm run create-game -- <slug> "<Game Name>"
```

It prints the game's id and its **gateway token, once**. Copy the token now. Only its hash is stored, so if you lose it you'll have to issue a new one (see Rotating a token). You can ignore warnings that `PROXIES` or `ROBLOX_BOT_COOKIE` "is not set".

The gateway reloads its list of games every 30 seconds, so the new token starts working within half a minute.

### 3. Miscellaneous

The game's base URL is `https://api.xea-dev.com` (its `Flags.BASE_URL`). In Creator Hub, the game's gateway-token secret must allow that domain.

### 4. Fill in the Roblox config (optional until you need cross-server messages)

`/communication/*` calls Open Cloud's MessagingService, so it needs the game's universe ID and an Open Cloud API key (Creator Hub > Open Cloud > API Keys) that has the Messaging Service API's Publish permission for that experience. Saving and loading work without them.

```bash
docker compose exec -w /app/shared/database users npm run update-game -- <slug> --universe-id '<UNIVERSE_ID>' --api-key '<OPEN_CLOUD_API_KEY>'
```

`update-game` only changes the fields you pass, and prints the updated row.

### 5. Check it works

```bash
curl -i -H "Authorization: Bearer <token>" "https://api.xea-dev.com/users/1"
```

| Response | Meaning |
|---|---|
| `404 {"error":"No stats found for this user"}` | Working. The token matched, and the game's stats table was read (user 1 has never played). |
| `401` | The token is wrong, or the gateway hasn't reloaded yet. Wait 30 seconds and try again. |
| `400 No stats model registered` | Step 1 isn't deployed yet. |

To list the games that exist:

```bash
docker compose exec -T postgres psql -U mining -d mining -c 'select slug, name, "createdAt" from "Game";'
```

## The tunnel: xea-dev.com

The Pi sits behind CGNAT, so nothing reaches it from outside except through the named Cloudflare Tunnel `xea-pi`. It connects out to Cloudflare and carries:

| Hostname | Reaches on the Pi |
|---|---|
| `api.xea-dev.com` | the gateway (`localhost:3000`) |
| `relay.xea-dev.com` | the relay (`localhost:3010`) |
| `www.xea-dev.com` | the dashboard (`localhost:3006`). Its Roblox sign-in returns to `/auth/callback` there (`ROBLOX_OAUTH_REDIRECT_URI` in `.env`, and the Roblox OAuth app's redirect URLs). |
| `ssh.xea-dev.com` | sshd (`localhost:22`) |

It runs from `tunnel/` as a compose project of its own (`xea-tunnel`), so deploys never restart it and SSH survives a broken deploy. Its credentials live in `~/.cloudflared` on the Pi and never go in git. If it's ever stopped:

```bash
docker compose -f ~/Desktop/xea-game-services/deployment/tunnel/docker-compose.yml up -d
```

To add a hostname, add it to `tunnel/config.yml`, then give it a DNS record and restart the tunnel:

```bash
docker run --rm --user 1002:1002 -e HOME=/cfhome -w /cfhome/.cloudflared -v ~/.cloudflared:/cfhome/.cloudflared cloudflare/cloudflared:latest tunnel route dns xea-pi <hostname>
docker compose -f ~/Desktop/xea-game-services/deployment/tunnel/docker-compose.yml restart
```

### SSH from anywhere

sshd takes keys only (`/etc/ssh/sshd_config.d/10-keys-only.conf`), because `ssh.xea-dev.com` is open to the internet. On a computer whose key is in the Pi's `~/.ssh/authorized_keys`:

1. Install cloudflared (on Windows, `winget install --id Cloudflare.cloudflared`).
2. Add to `~/.ssh/config`, with the path to cloudflared on that computer:

   ```
   Host pi
       HostName ssh.xea-dev.com
       User archie
       ProxyCommand "C:\Program Files (x86)\cloudflared\cloudflared.exe" access ssh --hostname %h
   ```

3. Connect with `ssh pi`.

Until 2026-11-23 the gateway and the dashboard each had a Cloudflare quick tunnel instead, whose random `*.trycloudflare.com` URL changed on every restart and was posted to Discord by cron jobs.

## The relay: relay.xea-dev.com

`services/relay` passes player movement between the Roblox servers of one lobby, several times a second. It keeps
everything in memory, needs no database, and is its own compose project (`deployment/relay/`), so pushing to `main`
neither updates nor restarts it.

### Setting it up (once)

1. Make a token. Keep the first line for Roblox, and put the second in `deployment/relay/.env` as
   `RELAY_TOKENS=<slug>:<hash>` (several games are separated by commas):

   ```bash
   TOKEN=$(openssl rand -hex 32); echo "$TOKEN"; printf %s "$TOKEN" | sha256sum | cut -d' ' -f1
   ```

2. Start it:

   ```bash
   docker compose -f ~/Desktop/xea-game-services/deployment/relay/docker-compose.yml up -d --build
   ```

3. Give `relay.xea-dev.com` its DNS record and restart the tunnel (the commands are above, under The tunnel).
4. In Creator Hub, add the token as the experience's `RelayToken` secret, its domain `relay.xea-dev.com`.
5. Check it: `curl https://relay.xea-dev.com/health` answers `{"status":"ok"}`.

To update it after a change, run step 2 again. Players drop to the fallback route for the few seconds it takes.

`node tools/load.js` in `services/relay` plays a full lobby against it.

## Dashboard access and the Account tab

Since 2026-12-07 the dashboard (`www.xea-dev.com`) lets in more than its owner. Everyone signs in with Roblox
(OAuth). The owners are named in `services/dashboard/server/lib/access.js`, and anyone else must be added on the
dashboard's **People** page, which also picks the games and pages each person sees. Every API route checks this on
each request. Its tables are `DashboardUser` and `DashboardAccount` (migration `20261207120000_add_dashboard_access`),
and `DashboardAlert` and `DashboardPushSubscription` for the Account tab's notifications (migration
`20261207180000_add_dashboard_alerts`).

Roblox lets an OAuth app that hasn't been reviewed be used by **10 different accounts**. Everyone who presses "Sign
in with Roblox" counts, even someone the dashboard then refuses. For more, submit the app for review on Creator
Hub's OAuth 2.0 Apps page.

### First deploy

1. On the Pi, add the encryption key to `deployment/.env`. `git reset --hard` leaves `.env` alone, since git
   ignores it:

   ```bash
   cd ~/Desktop/xea-game-services/deployment
   echo "DASHBOARD_ENCRYPTION_KEY=$(openssl rand -hex 32)" >> .env
   ```

2. Push to `main`. The workflow builds the images, applies the migration and restarts the containers.
3. Sign in as the owner. Open **People**, add each person by username, tick their games and pages, and save.

Without the key, everything works except linking an account on the Account tab. If the key is lost or changed, the
stored session can't be read, and the account has to be linked again.

### Linking the Roblox account (the Account tab)

Roblox gives an account's balance, pending Robux and transactions only to that account's own signed-in session (the
`.ROBLOSECURITY` cookie). Open Cloud keys and OAuth scopes can't read them. Roblox also signs a session out when it
is used from far from where it was signed in, and the dashboard uses it from the Pi. So sign in through the Pi's
own connection:

- **At home:** the Pi shares your internet connection, so use any browser.
- **Away:** no VPN is needed. SSH through the tunnel opens a SOCKS proxy that leaves from the Pi:

  ```bash
  ssh -D 1080 -N pi
  ```

  While that runs, start a browser that uses the proxy. Chrome on Windows:

  ```powershell
  & "C:\Program Files\Google\Chrome\Application\chrome.exe" --user-data-dir="$env:TEMP\pi-browser" --proxy-server="socks5://127.0.0.1:1080"
  ```

  Or, in Firefox: Settings, Network Settings, Manual proxy, SOCKS v5 host `127.0.0.1` port `1080`, with "Proxy DNS
  when using SOCKS v5" ticked.

Then link the account:

1. In a private window, sign in to roblox.com yourself, including the password and 2-step verification.
2. Open the developer tools, then Application (Storage in Firefox), Cookies, `https://www.roblox.com`. Copy the value
   of `.ROBLOSECURITY`.
3. Paste it on the dashboard's Account tab and press Link. The dashboard checks it with Roblox and stores it
   encrypted. It is never logged and never sent back to a browser.
4. Close the private window **without signing out**. Signing out ends the session the dashboard holds.

To end it, press Unlink. Then, in Roblox's Settings under Security, log out of all other sessions. Until you do that,
Roblox still counts the session as signed in. If Roblox signs the session out, the tab says so and stops asking. Link
a new session to fix it.

### Notifications (Notify me)

The dashboard reads the linked account every minute, as the Discord bot reads the group's funds, and the Account tab
refreshes with it. **Notify me** on the tab takes a Robux amount for the balance, for pending Robux, or both. An empty
box means no notification. The first read that finds the figure at or past an amount sends a browser notification
and clears that amount, so each one is told once. An amount the figure has already reached is refused when saved.

- Each person sets their own amounts. They are told on every browser where they saved one.
- They come by Web Push, through the browser's own push service (Google's for Chrome, Mozilla's for Firefox,
  Microsoft's for Edge, Apple's for Safari). No dashboard tab has to be open, but the browser must be running.
  Messages are encrypted to the browser, so the push service can't read them.
- The first save asks the browser for permission. Notify me's **Send a test** button checks a browser.
- iPhones and iPads only show web notifications for a site added to the Home Screen as an app, which the dashboard
  isn't set up for yet. Use a computer or an Android phone.
- If Roblox signs the session out, everyone waiting on an amount is told once that their alerts are paused. They
  resume when a new session is linked.

Nothing needs setting up for this. The keys that sign the notifications (VAPID) are made on the first start and kept
in the `Setting` table, the private key encrypted under `DASHBOARD_ENCRYPTION_KEY`. If that key changes, new keys are
made, and everyone has to save their amounts again on each browser.

## Rotating a token

```bash
docker compose exec -w /app/shared/database users node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
docker compose exec -w /app/shared/database users npm run update-game -- <slug> --token '<new token>'
```

Then replace the secret in Creator Hub and Studio. The old token stops working within 30 seconds.

## Running the scripts from the host instead

Only do this if the containers aren't running. Postgres is exposed on the host's port 5432:

```bash
cd ~/Desktop/xea-game-services/shared/database
npm install
DATABASE_URL=postgresql://mining:mining@localhost:5432/mining npm run create-game -- <slug> "<Game Name>"
```