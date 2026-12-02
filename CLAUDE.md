# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

- `npm run dev` — run the bot locally with ts-node (requires `.env` with valid credentials)
- `npm run build` — compile TypeScript (strict mode, zero errors expected)
- `npm start` — run compiled JS from `dist/`

No test framework is configured. Verify changes by running `npm run build`.

Docker (see README for the full flow):
- `docker build -t discord-role-manager:local .` — three-stage build, no BuildKit features
- `docker run --rm --env-file .env.docker discord-role-manager:local` — foreground smoke run
- `docker exec <name> node dist/healthcheck.js; echo $?` — run the liveness probe by hand

## Architecture

Discord email verification bot: monitors a channel for emails, validates against a Google Sheets approved list, assigns Discord roles.

**Message pipeline** (`src/index.ts` `messageCreate` handler) uses strict early-return ordering:
1. Channel guard → 2. Bot guard → 3. Member guard → 4. Email validation → 5. Delete email (privacy) → 6. Sheets lookup → 7. Role assignment → 8. Feedback → 9. Auto-delete feedback

Email deletion must precede the lookup (privacy). There is intentionally **no** pre-lookup role check: the "already verified" decision is derived from `RoleAssignmentResult` *after* assignment, so a member who already holds some roles (e.g. from a previous season) still receives the ones they are missing. `alreadyVerified` is sent only when every role from the spreadsheet row was already held.

**Key design decisions:**
- `src/messages.ts` — **all** user-facing strings live here behind a typed `Messages` interface. No hardcoded text elsewhere. Edit messages without touching business logic.
- `src/sheets.ts` — cache-first architecture. Spreadsheet data is loaded into a `Map<email, roles[]>` on startup, refreshed on interval (`CACHE_TTL_MINUTES`). `lookupEmail()` is synchronous. Failed refresh keeps stale cache; failed init is fatal.
- `src/roles.ts` — `assignRoles()` returns a structured `RoleAssignmentResult` (assigned/alreadyHad/notFound/failed arrays), handles each role independently.
- `src/validator.ts` — pure function, returns normalized email or `null`.
- `src/config.ts` — `dotenv.config()` runs at import time. Exports a frozen `config` object. Missing required vars throw immediately. Credentials resolve as `GOOGLE_CREDENTIALS_PATH` (file, wins when set) → `GOOGLE_CREDENTIALS_JSON` (inline, raw or base64) → throw. Inline JSON is parsed *and* validated here, not in `sheets.ts`, so a malformed key fails at startup rather than on a later cache refresh. Blank counts as absent, which is what lets a container blank the path to fall through to the inline key.
- `src/health.ts` — writes gateway state to `config.healthFile` (under `/tmp`) every `HEALTH_HEARTBEAT_SECONDS`, via temp-file-plus-rename so the probe never reads a partial write. Started last in `clientReady`, so a container only reports healthy once startup fully succeeded. Its timer is deliberately **not** `unref`'d, unlike the one in `sheets.ts`.
- `src/healthcheck.ts` — standalone liveness probe, compiled to `dist/healthcheck.js`. **Imports nothing from this project on purpose:** pulling in `config.ts` would make a probe require `DISCORD_TOKEN`, and pulling in `discord.js`/`googleapis` would load ~146 MB under a 5s timeout. The cost is that `DEFAULT_HEALTH_FILE` is duplicated between it and `config.ts` — keep the two literals in sync, or set `HEALTH_FILE`.

**Module dependency flow:** `index.ts` → `config.ts`, `messages.ts`, `validator.ts`, `sheets.ts`, `roles.ts`, `health.ts`. Leaf modules (`validator`, `messages`, `healthcheck`) have no internal dependencies. `sheets.ts` depends only on `config.ts`; `health.ts` on `config.ts` and `logger.ts`. `healthcheck.ts` is a separate entry point, never imported by `index.ts`.

## Conventions

- TypeScript strict mode, CommonJS modules, target ES2022
- Message deletion is always best-effort via `deleteMessageBestEffort()` in `index.ts`: the error never propagates, but it **is** logged with the Discord error code. Do not go back to a bare `catch {}` — a silently swallowed delete is indistinguishable in the logs from a bot that never ran, which makes "the message wasn't deleted" impossible to diagnose. Codes in `EXPECTED_DELETE_CODES` (10008 Unknown Message, 10003 Unknown Channel) stay silent
- Feedback messages auto-delete after `FEEDBACK_DELETE_SECONDS`
- Google Sheets auth uses a Service Account key, from either `GOOGLE_CREDENTIALS_PATH` (file) or `GOOGLE_CREDENTIALS_JSON` (inline). `sheets.ts` builds the `GoogleAuth` client once at module load, not per refresh, so the access token is reused
- The app writes to exactly one path, `$HEALTH_FILE` under `/tmp`, and never inside its own directory. The Docker image relies on this: `/app` stays root-owned while the process runs as `node`, so an RCE cannot rewrite the app's code to persist. Keep it that way
- `node dist/healthcheck.js` is a contract shared by the Dockerfile `HEALTHCHECK` and Coolify's CMD check. Coolify rejects shell operators in that command, so all probe logic must stay inside the script
- Spreadsheet format: column A = email, column B = comma-separated role names, row 1 = header (skipped)
