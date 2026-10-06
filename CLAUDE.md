# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

- `npm run dev` — run the bot locally with ts-node (requires `.env` with valid credentials)
- `npm run build` — compile TypeScript (strict mode, zero errors expected)
- `npm start` — run compiled JS from `dist/`

No test framework is configured. Verify changes by running `npm run build`.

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
- `src/config.ts` — `dotenv.config()` runs at import time. Exports a frozen `config` object. Missing required vars throw immediately.

**Module dependency flow:** `index.ts` → `config.ts`, `messages.ts`, `validator.ts`, `sheets.ts`, `roles.ts`. Leaf modules (`validator`, `messages`) have no internal dependencies. `sheets.ts` depends only on `config.ts`.

## Conventions

- TypeScript strict mode, CommonJS modules, target ES2022
- Message deletion is always best-effort (catch and swallow errors)
- Feedback messages auto-delete after `FEEDBACK_DELETE_SECONDS`
- Google Sheets auth uses Service Account JSON key file (path in `GOOGLE_CREDENTIALS_PATH`)
- Spreadsheet format: column A = email, column B = comma-separated role names, row 1 = header (skipped)
