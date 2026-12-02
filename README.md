# Discord Email Verification Bot

A Discord bot built in TypeScript that monitors a channel for email messages, validates them against a Google Sheets approved list, and assigns Discord roles to verified users.

## Prerequisites

- **Node.js** v18 or higher
- **npm** (comes with Node.js)
- A **Discord bot** application with a token
- A **Google Cloud** project with the Sheets API enabled
- A **Google Service Account** with a JSON key file

## Discord Bot Setup

1. Go to the [Discord Developer Portal](https://discord.com/developers/applications).
2. Click **New Application** and name it (e.g., "Email Verifier").
3. Go to **Bot** → **Add Bot**. Copy the **Bot Token**.
4. Under **Privileged Gateway Intents**, enable:
   - **Message Content Intent**
   - **Server Members Intent**
5. Go to **OAuth2 → URL Generator**:
   - Scopes: `bot`, `applications.commands`
   - Permissions: `Manage Roles`, `Manage Messages`, `Send Messages`, `Read Message History`, `View Channels`
6. Copy the generated URL and use it to invite the bot to your server.
7. Ensure the bot's role is **above** any roles it needs to assign in the server's role hierarchy.

## Google Sheets Setup

1. Go to the [Google Cloud Console](https://console.cloud.google.com).
2. Create a new project (or select an existing one).
3. Enable the **Google Sheets API** (APIs & Services → Library → search "Google Sheets API").
4. Create a **Service Account** (APIs & Services → Credentials → Create Credentials → Service Account).
5. Generate a **JSON key** (click the Service Account → Keys → Add Key → JSON). Save the downloaded file as `credentials.json` in the project root.
6. **Share your spreadsheet** with the Service Account email (found in the JSON key under `client_email`). Set permission to **Viewer**.

> Follow the link to further informations: https://dev.to/drsimplegraffiti/google-sheets-as-a-database-with-nodejs-and-google-apis-59i5

## Spreadsheet Format

The spreadsheet must have the following columns (with a header row):

| Column A | Column B |
|----------|----------|
| **email** | **role** |
| user@example.com | Verified Member |
| admin@example.com | Admin, Moderator |

- **Column A**: Approved email addresses.
- **Column B**: Discord role name(s) to assign. Use commas to separate multiple roles.

## Installation

```bash
git clone <repository-url>
cd discord-role-manager
npm install
```

## Configuration

Copy the example environment file and fill in your values:

```bash
cp .env.example .env
```

| Variable | Description |
|----------|-------------|
| `DISCORD_TOKEN` | Bot token from the Discord Developer Portal |
| `CHANNEL_ID` | ID of the verification channel (enable Developer Mode in Discord → right-click channel → Copy Channel ID) |
| `GOOGLE_SHEETS_ID` | The spreadsheet ID from the Google Sheets URL (between `/d/` and `/edit`) |
| `GOOGLE_SHEET_NAME` | Name of the sheet tab to read (e.g., `Sheet1`) |
| `GOOGLE_CREDENTIALS_PATH` | Path to the Service Account JSON key file (e.g., `./credentials.json`) |
| `CACHE_TTL_MINUTES` | How often to refresh the spreadsheet cache (default: `5`) |
| `FEEDBACK_DELETE_SECONDS` | How long feedback messages stay before auto-deleting (default: `30`) |

## Running Locally

For development, use `ts-node` to run TypeScript directly without a build step:

```bash
npm run dev
```

The bot will start, connect to Discord, and log `Bot is online` when ready.

## Building for Production

Compile TypeScript to JavaScript:

```bash
npm run build
```

Then start the compiled version:

```bash
npm start
```

For production deployments, use a process manager like PM2:

```bash
npm install -g pm2
pm2 start dist/index.js --name discord-bot
```

## Running with Docker

The image is a three-stage build: compile with the dev dependencies, resolve the
production dependency closure from the lockfile, then copy both into a slim runtime that
runs as the non-root `node` user. No BuildKit features are used, so it builds identically
under the legacy builder and buildx.

```bash
docker build -t discord-role-manager:local .
```

### Credentials in a container

`src/config.ts` accepts the Google service-account key two ways and uses the **first**
that is set:

1. `GOOGLE_CREDENTIALS_PATH` — a key file on disk. Best for local development.
2. `GOOGLE_CREDENTIALS_JSON` — the key inline, as single-line JSON or base64. Best for
   containers, because the image then needs no mounted file at all.

Base64 avoids every escaping problem:

```bash
base64 -w0 credentials.json
```

The trade-off is that an inline key is visible in `docker inspect` and `/proc/1/environ`.
If you would rather mount the file, see the variant below.

### Environment file

Copy `.env.docker.example` to `.env.docker` and fill it in. It is deliberately separate
from `.env` for two reasons:

- `docker run --env-file` does **not** strip quotes the way `dotenv` does, so
  `FOO='bar'` arrives as the literal `'bar'`. Keep values unquoted and never put a
  comment after a value.
- Local development wants `GOOGLE_CREDENTIALS_PATH` set; the container wants it absent so
  the inline key is used instead.

### Run it

```bash
docker run -d --name discord-role-manager \
  --env-file .env.docker \
  --restart unless-stopped \
  --log-opt max-size=10m --log-opt max-file=3 \
  discord-role-manager:local
```

The log caps matter: `config.ts` throws at import on a missing variable and `index.ts`
exits 1 on a bad channel or a failed Sheets load, so a misconfigured bot crash-loops
behind `unless-stopped` while `docker ps` still shows `Up`. **Do the first run in the
foreground** so a mistake is loud:

```bash
docker run --rm --env-file .env.docker discord-role-manager:local
```

Expect, in order:

```
[…] [bot] Bot is online as <BotName>#1234
[…] [bot] Channel verified: #<channel>
[sheets] Cache refreshed: N entries
[…] [bot] Google Sheets client initialized
[…] [health] Heartbeat → /tmp/…-health.json every 15s (stale after 60s)
```

Afterwards, confirm the container is actually healthy and not quietly restarting:

```bash
docker inspect -f 'health={{.State.Health.Status}} restarts={{.RestartCount}}' \
  discord-role-manager
```

To mount the key file instead of inlining it, leave `GOOGLE_CREDENTIALS_JSON` empty and:

```bash
docker run -d --name discord-role-manager \
  --env-file .env.docker \
  -e GOOGLE_CREDENTIALS_PATH=/run/secrets/credentials.json \
  -v "$PWD/credentials.json:/run/secrets/credentials.json:ro" \
  --restart unless-stopped discord-role-manager:local
```

A bind mount passes the host file's uid/gid/mode through numerically. `node` in the
official image is uid 1000, so a key owned by the first host user reads fine; an `EACCES`
here surfaces as `Failed to initialize Google Sheets client — exiting`.

### Healthcheck

The bot serves no HTTP — it is a gateway client with one outbound WebSocket, so there is
nothing to probe with `curl`. Instead `src/health.ts` writes its gateway state to
`$HEALTH_FILE` (under `/tmp`) every 15 seconds, and `dist/healthcheck.js` exits 0 only
when that file is fresh and reports a ready connection:

```bash
docker exec discord-role-manager node dist/healthcheck.js; echo $?
```

`HEALTH_HEARTBEAT_SECONDS` and `HEALTH_STALE_SECONDS` tune it. Note that running the
container with `--read-only` additionally needs `--tmpfs /tmp`.

## Deploying on Coolify

Deploy as an application built from the Dockerfile.

- Leave **Ports Exposes** empty. The image declares no `EXPOSE` and needs no route.
- Set the environment variables in the Coolify UI, including `GOOGLE_CREDENTIALS_JSON`.
  No `.env` file is involved, which sidesteps the quoting hazard entirely.
- Under **Healthcheck**, set **Check type** to `CMD` and **Command** to:

  ```
  node /app/dist/healthcheck.js
  ```

  with Interval `30`, Timeout `5`, Retries `3`, Start period `40`. Coolify's CMD checks
  reject shell operators, which is why the probe is a single script. Save, **Enable**,
  then redeploy — enabling or disabling a check requires the container to be recreated.
- Coolify will warn that the Dockerfile already declares a `HEALTHCHECK`. That is
  harmless here by design: both run the identical command, so it does not matter which
  one wins.
- Verify from the container terminal: `node /app/dist/healthcheck.js; echo $?` → `0`.

## Troubleshooting

| Problem | Solution |
|---------|----------|
| `Missing required environment variable` | Ensure all required variables are set in `.env` |
| `403 Forbidden` from Google Sheets | Share the spreadsheet with the Service Account email |
| Bot doesn't respond to messages | Verify `CHANNEL_ID` is correct and **Message Content Intent** is enabled |
| Role assignment fails with permission error | Move the bot's role above the target roles in Server Settings → Roles |
| `ENOENT` error for credentials file | Check that `GOOGLE_CREDENTIALS_PATH` points to a valid file |
| Bot says "not on approved list" for a valid email | Check that the email in the spreadsheet matches (case-insensitive) and the cache has refreshed |
| `Set either GOOGLE_CREDENTIALS_PATH or GOOGLE_CREDENTIALS_JSON` | Neither credential source is set |
| `GOOGLE_CREDENTIALS_JSON is not valid JSON or base64-encoded JSON` | The key was pasted multi-line or truncated; use `base64 -w0 credentials.json` |
| Container shows `Up` but the bot never responds | It is crash-looping behind `--restart`; check `docker logs` and `RestartCount` |
| Container stuck `health: starting` | The bot never reached ready; `docker logs` shows which startup check failed |
