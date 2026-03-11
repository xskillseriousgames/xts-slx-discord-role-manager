# Requirements Document — Discord Email Verification Bot

**TypeScript / Node.js Implementation with Google Sheets Integration**

Version 1.1 · March 2026

---

## Table of Contents

1. [Introduction](#1-introduction)
2. [System Overview](#2-system-overview)
3. [Discord Bot Requirements](#3-discord-bot-requirements)
4. [Google Sheets API Integration](#4-google-sheets-api-integration)
5. [Functional Requirements](#5-functional-requirements)
6. [Non-Functional Requirements](#6-non-functional-requirements)
7. [Environment Configuration](#7-environment-configuration)
8. [Recommended Project Structure](#8-recommended-project-structure)
9. [Implementation Notes](#9-implementation-notes)
10. [Deployment Considerations](#10-deployment-considerations)
11. [Testing Checklist](#11-testing-checklist)
12. [Google Sheets API Quick Reference](#12-google-sheets-api-quick-reference)
13. [Glossary](#13-glossary)

---

## 1. Introduction

This document defines the functional and technical requirements for a Discord bot built in TypeScript on Node.js. The bot monitors a designated Discord channel for email messages, validates their format, checks them against a pre-approved list stored in a Google Sheets spreadsheet, and automatically assigns configured Discord roles to verified users.

### 1.1 Purpose

The purpose of this bot is to automate the role assignment process in a Discord server based on email verification. Instead of manual role management by moderators, users simply post their email in a specified channel, and the bot handles lookup and role attribution instantly.

### 1.2 Scope

The system covers the following capabilities:

- Monitor a specific Discord text channel for new messages.
- Only process messages from users who have no roles; silently delete messages from already-roled users.
- Validate that a received message is a properly formatted email address.
- Look up the email in a Google Sheets spreadsheet containing an approved list.
- If the email is found, assign the corresponding Discord role(s) defined in the spreadsheet.
- Provide appropriate feedback to the user (success, not found, invalid format).
- Handle error conditions gracefully (API failures, permission issues, rate limits).

### 1.3 Target Audience

This document is intended for developers who will implement the bot, as well as server administrators who will deploy and configure it.

---

## 2. System Overview

### 2.1 Architecture Diagram (Logical Flow)

The bot operates as a single Node.js process that bridges three external services: the Discord API (via `discord.js`), the Google Sheets API (via a Service Account), and the Discord server's role management system.

**High-level flow:**

1. A user sends a message in the designated verification channel.
2. The bot checks whether the user already has any roles (beyond @everyone). If so, the message is silently deleted and no further processing occurs.
3. The bot captures the message and checks if it is a valid email format using a regular expression.
4. If valid, the bot queries the Google Sheets spreadsheet for a matching row.
5. If a match is found, the bot reads the associated role name(s) from the spreadsheet.
6. The bot assigns the corresponding Discord role(s) to the user.
7. The bot replies with a confirmation or error message.

### 2.2 Technology Stack

| Component | Technology | Version / Notes |
|-----------|-----------|-----------------|
| Language | TypeScript | v5.x — strict mode enabled for type safety and maintainability |
| Runtime | Node.js | v18 LTS or higher (required by discord.js v14) |
| Discord Library | discord.js | v14.x (latest stable) |
| Google Sheets Client | googleapis (official) | Latest — uses google.sheets v4 API |
| Authentication | Google Service Account | JSON key file, no OAuth consent needed |
| Environment Config | dotenv | For storing tokens and secrets |
| Email Validation | Built-in RegExp | RFC 5322 simplified pattern |

---

## 3. Discord Bot Requirements

### 3.1 Discord Developer Portal Setup

Before writing any code, the bot must be registered with Discord:

1. Go to the Discord Developer Portal (https://discord.com/developers/applications).
2. Click "New Application" and give the bot a name (e.g., "Email Verifier").
3. Navigate to the "Bot" section in the left sidebar and click "Add Bot."
4. Copy the Bot Token — this is your authentication credential. Store it securely and never commit it to version control.
5. Under "Privileged Gateway Intents," enable **Message Content Intent** (required to read message text).
6. Under "Privileged Gateway Intents," enable **Server Members Intent** (required to manage member roles).
7. **Generate an invite URL:** Go to OAuth2 → URL Generator. Select scopes: `bot` and `applications.commands`. Select permissions: `Manage Roles`, `Manage Messages`, `Send Messages`, `Read Message History`.

### 3.2 Required Bot Permissions

| Permission | Reason |
|-----------|--------|
| Manage Roles | To assign roles to users upon successful email verification. |
| Manage Messages | To delete messages from already-roled users and optionally delete processed emails for privacy. |
| Send Messages | To reply with confirmation or error messages in the channel. |
| Read Message History | To process messages posted in the verification channel. |
| View Channels | To access the designated verification channel. |

**Important:** The bot's highest role in the server hierarchy must be positioned above any roles it needs to assign. Discord prevents bots from assigning roles equal to or higher than their own.

### 3.3 Gateway Intents

The bot must be instantiated with the following Gateway Intents:

| Intent | Constant | Purpose |
|--------|----------|---------|
| Guilds | GatewayIntentBits.Guilds | Access to guild (server) data and role info. |
| Guild Messages | GatewayIntentBits.GuildMessages | Receive message events from guild channels. |
| Message Content | GatewayIntentBits.MessageContent | Read the actual text content of messages (privileged). |
| Guild Members | GatewayIntentBits.GuildMembers | Access member data for role assignment (privileged). |

### 3.4 discord.js and TypeScript Installation

Install the core libraries and TypeScript toolchain via npm:

```
npm install discord.js dotenv googleapis
npm install -D typescript ts-node @types/node
```

Initialize the TypeScript project with `npx tsc --init`. Ensure `strict: true` is enabled in `tsconfig.json` for maximum type safety.

---

## 4. Google Sheets API Integration

### 4.1 Overview of Authentication Options

Google provides multiple ways to authenticate with the Sheets API. For a server-side bot that runs autonomously (no user interaction with Google), the Service Account approach is by far the simplest and most appropriate method.

| Method | Complexity | Best For |
|--------|-----------|----------|
| Service Account (recommended) | Low | Server-side apps, bots, automation — no user interaction needed. |
| OAuth 2.0 Client | High | Apps that act on behalf of a user (requires browser-based consent flow). |
| API Key (read-only, public) | Very Low | Publicly shared spreadsheets only. No write access. Not secure for private data. |

**Recommendation:** Use a Service Account. It requires no browser-based OAuth consent, no refresh tokens, and works headlessly on a server. This is the easiest path for your use case.

### 4.2 Google Cloud Setup (Step-by-Step)

Follow these steps to enable the Google Sheets API and create a Service Account:

#### 4.2.1 Create a Google Cloud Project

1. Go to the Google Cloud Console (https://console.cloud.google.com).
2. Click the project dropdown at the top and select "New Project."
3. Give it a name (e.g., "Discord Bot Sheets") and click "Create."

#### 4.2.2 Enable the Google Sheets API

1. In the left menu, go to "APIs & Services" → "Library."
2. Search for "Google Sheets API."
3. Click on it and press the "Enable" button.

#### 4.2.3 Create a Service Account

1. Go to "APIs & Services" → "Credentials."
2. Click "Create Credentials" and select "Service Account."
3. Give it a name (e.g., "sheets-reader") and click "Create and Continue."
4. For the role, you can skip this (no Cloud-level permissions needed) or select "Viewer." Click "Continue" then "Done."

#### 4.2.4 Generate a JSON Key File

1. In the Credentials page, click on the newly created Service Account.
2. Go to the "Keys" tab.
3. Click "Add Key" → "Create new key."
4. Select "JSON" and click "Create."
5. A JSON file will be downloaded. This file contains the private key and the service account email. Keep it secure and never commit it to version control.

#### 4.2.5 Share the Spreadsheet with the Service Account

This is the critical step that many tutorials miss. The Service Account has its own email address (found in the JSON key file under `client_email`). You must share your Google Sheet with this email:

1. Open your Google Sheets spreadsheet in a browser.
2. Click the "Share" button (top right).
3. Paste the Service Account email (e.g., `sheets-reader@your-project.iam.gserviceaccount.com`).
4. Set permission to "Viewer" (read-only is sufficient for lookup).
5. Click "Send."

**Note:** Without this sharing step, the API will return a 403 Forbidden error even though the credentials are valid.

### 4.3 Required npm Packages

Install the official Google APIs client: `npm install googleapis`

This package provides the `google.sheets` interface for reading spreadsheet data, and `google.auth.GoogleAuth` for authenticating with the Service Account JSON key. TypeScript type definitions are included in the package.

### 4.4 Spreadsheet Structure

The Google Sheets spreadsheet should follow this structure (column layout):

| Column | Header Name | Description | Example |
|--------|------------|-------------|---------|
| A | email | The approved email address (lowercase, trimmed). | user@company.com |
| B | role | The Discord role name to assign upon verification. | Verified Member |
| C | name (optional) | The person's name for reference. | John Doe |
| D | status (optional) | Track whether the user has been verified already. | pending / verified |

**Key considerations:** The email column should be normalized to lowercase before comparison. The role column value must exactly match the Discord role name (case-sensitive). Multiple roles can be supported by using a delimiter (e.g., comma-separated) in the role column.

---

## 5. Functional Requirements

### 5.1 Message Monitoring

| ID | Requirement | Priority |
|----|------------|----------|
| FR-01 | The bot shall listen for new messages only in a designated channel (configured by channel ID). | Must Have |
| FR-02 | The bot shall ignore messages from other bots (including itself). | Must Have |
| FR-03 | The bot shall ignore messages in channels other than the configured verification channel. | Must Have |
| FR-04 | The bot shall check whether the message author has any roles (beyond the default @everyone role). If the user already has one or more roles, the bot shall **immediately delete the message** without any further processing or response. This prevents already-verified users from attempting to submit additional emails to gain extra roles. | Must Have |
| FR-05 | The role check in FR-04 must occur before email validation or spreadsheet lookup, as the earliest filter in the message handling pipeline. | Must Have |

### 5.2 Email Validation

| ID | Requirement | Priority |
|----|------------|----------|
| FR-06 | The bot shall validate the message content against a standard email format regex. | Must Have |
| FR-07 | The bot shall trim whitespace and convert the email to lowercase before validation. | Must Have |
| FR-08 | If the message is not a valid email, the bot shall **delete the message** (best-effort, for privacy) and reply with a clear error message (e.g., "Please enter a valid email address."). | Must Have |
| FR-09 | The email regex should support common formats: local@domain.tld, local+tag@domain.tld. | Should Have |

### 5.3 Spreadsheet Lookup

| ID | Requirement | Priority |
|----|------------|----------|
| FR-10 | The bot shall query the Google Sheets spreadsheet for the submitted email. | Must Have |
| FR-11 | The lookup shall be case-insensitive (both the submitted email and the spreadsheet data normalized to lowercase). | Must Have |
| FR-12 | If the email is not found, the bot shall reply with a "not authorized" style message. | Must Have |
| FR-13 | The bot should optionally cache the spreadsheet data in memory and refresh periodically (e.g., every 5 minutes) to reduce API calls. | Should Have |

### 5.4 Role Assignment

| ID | Requirement | Priority |
|----|------------|----------|
| FR-14 | Upon a successful email match, the bot shall assign the role(s) defined in the spreadsheet to the Discord user. | Must Have |
| FR-15 | The bot shall look up the role by name in the Discord server and verify it exists before attempting assignment. | Must Have |
| FR-16 | If the role does not exist in the server, the bot shall log a warning and inform the user of a configuration error. | Must Have |
| FR-17 | The bot shall send a success message confirming role assignment. | Must Have |
| FR-18 | If the user already has the role, the bot shall inform them that they are already verified. | Should Have |
| FR-19 | Support for assigning multiple roles (comma-separated in the spreadsheet role column). | Could Have |

### 5.5 User Feedback

| ID | Requirement | Priority |
|----|------------|----------|
| FR-20 | The bot shall provide clear feedback for every scenario: invalid email, email not found, role assigned, already verified, and errors. | Must Have |
| FR-21 | The bot shall delete the user's original message after processing — both valid and invalid emails — for privacy. Deletion is best-effort (errors are swallowed). | Must Have |
| FR-22 | Feedback messages should auto-delete after a configurable timeout (e.g., 30 seconds). | Could Have |
| FR-23 | All bot feedback messages shall mention the user with a Discord @mention (`<@userId>`) so the response is clearly directed at them. | Must Have |

---

## 6. Non-Functional Requirements

### 6.1 Security

| ID | Requirement |
|----|------------|
| NFR-01 | The Discord bot token and Google Service Account JSON key must be stored in environment variables or a .env file, never hardcoded in source code. |
| NFR-02 | The .env file and JSON key must be added to .gitignore to prevent accidental commits. |
| NFR-03 | The Service Account should have read-only access to the spreadsheet (Viewer role). |
| NFR-04 | The verification channel should be configured so only the bot can send messages (to prevent spam). |

### 6.2 Reliability & Error Handling

| ID | Requirement |
|----|------------|
| NFR-05 | The bot must handle Google Sheets API failures gracefully (log the error, inform the user to try again later). |
| NFR-06 | The bot must handle Discord API rate limits by using the built-in rate limiter in discord.js. |
| NFR-07 | The bot should implement retry logic for transient Google API errors (e.g., 429, 500, 503). |
| NFR-08 | The bot must not crash on unhandled promise rejections — use a global error handler. |

### 6.3 Logging & Monitoring

| ID | Requirement |
|----|------------|
| NFR-09 | The bot logs all verification attempts with ISO 8601 timestamps, censored emails, user tags, and outcome (received, rejected, not found, accepted) via `src/logger.ts`. |
| NFR-10 | The bot logs errors with sufficient detail for debugging (stack traces, API error codes) to stderr via `logError()`. |
| NFR-11 | The bot uses a lightweight custom logging utility (`src/logger.ts`) with ISO timestamps and email censoring. For production deployments requiring advanced features (log rotation, external sinks), consider wrapping or replacing with winston or pino. |
| NFR-11b | All log entries include ISO 8601 timestamps. Email local parts are censored in all log output (first 2 chars visible, rest replaced with `***`). |

### 6.4 Performance

| ID | Requirement |
|----|------------|
| NFR-12 | The bot should respond to a verification request within 3 seconds under normal conditions. |
| NFR-13 | Spreadsheet data caching (if implemented) should reduce API calls to at most one read per refresh interval. |

### 6.5 Maintainability & Code Quality

| ID | Requirement |
|----|------------|
| NFR-14 | The codebase must be written in **TypeScript** with strict mode enabled (`"strict": true` in `tsconfig.json`). All functions, parameters, and return types must be explicitly typed. No use of `any` unless absolutely unavoidable and documented with a comment explaining why. |
| NFR-15 | The code must be written with human maintainability as a primary concern. This means: clear and descriptive variable/function names, consistent formatting (enforced by a linter such as ESLint), small single-responsibility functions, and meaningful inline comments for any non-obvious logic. |
| NFR-16 | All user-facing messages (success, error, validation feedback, etc.) must be defined in a **separate configuration file** (`src/messages.ts`), not hardcoded in business logic. This allows non-developers to update message text without modifying application code, and enables future localization. |
| NFR-17 | The messages configuration file must export a typed object (e.g., `Messages` interface) so that missing or misspelled message keys produce compile-time errors. |
| NFR-18 | Each source file must have a brief JSDoc/TSDoc header comment explaining its responsibility. |

### 6.6 Documentation

| ID | Requirement |
|----|------------|
| NFR-19 | The project must include a comprehensive `README.md` file with full installation instructions covering: prerequisites (Node.js, npm, TypeScript), cloning the repository, installing dependencies, configuring environment variables, setting up the Google Service Account, creating the Discord bot application, enabling Gateway Intents, inviting the bot to a server, and running the bot locally on localhost for development. |
| NFR-20 | The `README.md` must include a section on how to configure the bot to listen for new messages, explaining the `CHANNEL_ID` environment variable and how to obtain a channel ID from Discord (Developer Mode → right-click channel → Copy Channel ID). |
| NFR-21 | The `README.md` must include a "Running Locally" section with step-by-step instructions for localhost development, including how to use `ts-node` or `npx tsx` for running TypeScript directly without a build step during development. |

---

## 7. Environment Configuration

The following environment variables must be defined in a `.env` file at the project root:

| Variable | Description | Example |
|----------|------------|---------|
| DISCORD_TOKEN | The bot's authentication token from the Developer Portal. | MTIzNDU2Nz... (never share this) |
| CHANNEL_ID | The ID of the Discord channel to monitor. | 1234567890123456789 |
| GOOGLE_SHEETS_ID | The spreadsheet ID (from the Google Sheets URL). | 1AbC_dEfGhIjKlMnOpQrStUvWxYz |
| GOOGLE_SHEET_NAME | The name of the specific sheet/tab to read. | Sheet1 |
| GOOGLE_CREDENTIALS_PATH | Path to the Service Account JSON key file. | ./credentials.json |
| CACHE_TTL_MINUTES | How often to refresh spreadsheet cache (optional). | 5 |

**How to find the Spreadsheet ID:** Open the spreadsheet in your browser. The URL follows this format: `https://docs.google.com/spreadsheets/d/{SPREADSHEET_ID}/edit`. Copy the alphanumeric string between `/d/` and `/edit`.

---

## 8. Recommended Project Structure

The following directory layout is recommended for clarity and maintainability:

| Path | Description |
|------|------------|
| `discord-email-bot/` | Project root directory. |
| `├── .env` | Environment variables (tokens, IDs, paths). Never commit to git. |
| `├── .gitignore` | Must include .env, credentials.json, and dist/. |
| `├── credentials.json` | Google Service Account JSON key file. Never commit to git. |
| `├── package.json` | Project dependencies and scripts (dev, build, start). |
| `├── tsconfig.json` | TypeScript compiler configuration (strict mode enabled). |
| `├── src/` | TypeScript source code directory. |
| `│   ├── index.ts` | Entry point — initializes the Discord client and event listeners. |
| `│   ├── config.ts` | Loads and exports environment variables with validation and types. |
| `│   ├── messages.ts` | **All user-facing bot messages** defined as a typed, exported object. Editable without touching business logic. |
| `│   ├── sheets.ts` | Google Sheets API integration (auth, data fetching, caching). |
| `│   ├── validator.ts` | Email validation utility function. |
| `│   ├── logger.ts` | Logging utility with ISO timestamps and email censoring. |
| `│   └── roles.ts` | Role lookup and assignment logic. |
| `├── dist/` | Compiled JavaScript output (generated by `tsc`). Never commit to git. |
| `└── README.md` | **Full installation and setup guide** — see NFR-19 through NFR-21. |

---

## 9. Implementation Notes

### 9.1 Email Validation Pattern

A recommended regex for email validation (simplified RFC 5322): `/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/`

This covers the vast majority of real-world email addresses. For more rigorous validation, consider a library like validator.js, but for the purpose of this bot the regex approach is sufficient.

### 9.2 Google Sheets Authentication Code Pattern

The authentication using the Service Account follows this general pattern:

- Import `google` from the `googleapis` package.
- Create a `GoogleAuth` instance with the credentials JSON file and the scope `https://www.googleapis.com/auth/spreadsheets.readonly`.
- Create a sheets client with `google.sheets({ version: 'v4', auth })`.
- Use `sheets.spreadsheets.values.get()` to read a range of cells.

### 9.3 Discord Message Handler Pattern

The core message handling logic follows this pattern:

1. Listen for the `messageCreate` event on the Discord client.
2. Check if the message is in the correct channel and not from a bot.
3. **Check if the user already has any roles (beyond @everyone). If yes, delete the message immediately and return.** This prevents already-verified users from attempting to gain additional roles.
4. Trim and lowercase the message content.
5. Validate the email format with regex.
6. Query the sheets module for a matching email.
7. If matched, resolve the role name to a Discord role object.
8. Assign the role to the message author (guild member).
9. Reply with the appropriate status message (loaded from `messages.ts`).

### 9.4 Messages Configuration File Pattern

All user-facing strings must live in `src/messages.ts`, exported as a single typed object. This keeps business logic free of hardcoded text and allows non-developers to update messages easily. The file should follow this pattern:

- Define an `interface Messages` with a key for every message the bot can send (e.g., `invalidEmail`, `emailNotFound`, `roleAssigned`, `alreadyVerified`, `errorGeneric`).
- Export a `const messages: Messages` object implementing all keys.
- Some messages may use template functions (e.g., `roleAssigned: (role: string) => string`) to interpolate dynamic values like role names or email addresses.
- Business logic files import from `messages.ts` and never define user-facing strings inline.

### 9.5 Rate Limiting Considerations

The Google Sheets API has a default quota of 60 read requests per minute per project. For servers with high traffic, implement an in-memory cache that refreshes every few minutes. This avoids hitting the API on every single verification request. A simple approach is to load the full spreadsheet into a Map on startup and refresh it on an interval.

---

## 10. Deployment Considerations

### 10.1 Hosting Options

| Option | Cost | Complexity | Notes |
|--------|------|-----------|-------|
| Local Machine | Free | Low | Good for development/testing only. Bot stops if machine turns off. |
| VPS (e.g., DigitalOcean, Hetzner) | $4–12/mo | Medium | Recommended for production. Use PM2 or systemd to keep the bot running. |
| Railway / Render | Free tier available | Low | Easy PaaS deployment with auto-restart. Some cold-start latency on free tiers. |
| AWS EC2 / Google Cloud VM | Variable | Medium–High | Full control; use if you already have cloud infrastructure. |

### 10.2 Process Management

For production deployments on a VPS, use a process manager to ensure the bot restarts on crashes. Build the project first with `npm run build` (which runs `tsc`), then use PM2: `npm install -g pm2` then `pm2 start dist/index.js --name discord-bot`.

### 10.3 Dependencies Summary

Complete list of npm packages required:

| Package | Purpose |
|---------|---------|
| discord.js | Discord API client library (v14+). |
| googleapis | Official Google APIs client for Sheets access. |
| dotenv | Load environment variables from .env file. |
| typescript (dev) | TypeScript compiler. |
| ts-node (dev) | Run TypeScript directly for local development. |
| @types/node (dev) | Type definitions for Node.js built-in modules. |

**Install all:**

```
npm install discord.js googleapis dotenv
npm install -D typescript ts-node @types/node
```

---

## 11. Testing Checklist

Before deploying to production, verify the following scenarios:

| # | Test Case | Expected Result |
|---|----------|-----------------|
| 1 | Send a valid email that exists in the spreadsheet. | Bot assigns the correct role and confirms. |
| 2 | Send a valid email that does NOT exist in the spreadsheet. | Bot replies that the email was not found / not authorized. |
| 3 | Send an invalid email format (e.g., "hello world"). | Bot replies with an invalid format message. |
| 4 | Send a message from another bot. | Bot ignores it completely. |
| 5 | Send a message in a non-verification channel. | Bot ignores it completely. |
| 6 | Submit an email for a role that doesn't exist in Discord. | Bot logs a warning and informs the user of a config issue. |
| 7 | Submit an email when the user already has the role. | Bot informs the user they are already verified. |
| 8 | Simulate a Google Sheets API failure. | Bot catches the error and replies with a "try again later" message. |
| 9 | Verify the bot's role position is above assignable roles. | Role assignment succeeds without a permission error. |
| 10 | Test with emails in mixed case (e.g., User@Company.COM). | Lookup succeeds (case-insensitive comparison). |
| 11 | **A user who already has a role sends any message in the verification channel.** | **Bot silently deletes the message. No reply, no processing.** |
| 12 | **A verified user sends a different email trying to gain additional roles.** | **Bot silently deletes the message. The user cannot acquire more roles.** |
| 13 | **Edit a message string in `messages.ts` and restart the bot.** | **The bot uses the updated message text without any other code changes.** |
| 14 | **Run the project in development mode with `ts-node` on localhost.** | **The bot starts, connects to Discord, and processes messages correctly.** |

---

## 12. Google Sheets API Quick Reference

This section consolidates the essential Google Cloud setup information for quick reference.

| Step | Action | Where |
|------|--------|-------|
| 1 | Create a Google Cloud Project | https://console.cloud.google.com |
| 2 | Enable Google Sheets API | APIs & Services → Library → Search "Google Sheets API" → Enable |
| 3 | Create Service Account | APIs & Services → Credentials → Create Credentials → Service Account |
| 4 | Generate JSON Key | Click Service Account → Keys tab → Add Key → JSON |
| 5 | Share Spreadsheet | Open Google Sheet → Share → Paste Service Account email → Viewer |
| 6 | Install npm packages | Terminal: `npm install googleapis` + TypeScript dev deps |

**Why Service Account is the easiest option:** Unlike OAuth 2.0, a Service Account does not require any browser-based consent screen, redirect URIs, or token refresh logic. You simply download a JSON key file, share the spreadsheet with the service account's email, and authenticate programmatically. There is no user interaction required at all, making it ideal for automated bots and server-side processes.

---

## 13. Glossary

| Term | Definition |
|------|-----------|
| TypeScript | A strongly-typed superset of JavaScript that compiles to plain JS. Provides compile-time type checking and improved maintainability. |
| discord.js | A popular open-source Node.js library for interacting with the Discord API. |
| Gateway Intent | A permission flag that tells Discord which events your bot wants to receive. |
| Service Account | A Google Cloud identity for server-to-server authentication that doesn't represent a human user. |
| Spreadsheet ID | The unique identifier in a Google Sheets URL between /d/ and /edit. |
| Guild | Discord's internal term for a "server." |
| .env | A file for storing environment-specific configuration values (tokens, secrets, IDs). |
| messages.ts | The dedicated configuration file where all user-facing bot messages are defined, separate from business logic. |
| PM2 | A production process manager for Node.js that handles auto-restarts and log management. |
| ts-node | A TypeScript execution engine for Node.js, used to run .ts files directly during development without a build step. |
