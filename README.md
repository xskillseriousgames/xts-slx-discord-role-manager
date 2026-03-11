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

## Troubleshooting

| Problem | Solution |
|---------|----------|
| `Missing required environment variable` | Ensure all required variables are set in `.env` |
| `403 Forbidden` from Google Sheets | Share the spreadsheet with the Service Account email |
| Bot doesn't respond to messages | Verify `CHANNEL_ID` is correct and **Message Content Intent** is enabled |
| Role assignment fails with permission error | Move the bot's role above the target roles in Server Settings → Roles |
| `ENOENT` error for credentials file | Check that `GOOGLE_CREDENTIALS_PATH` points to a valid file |
| Bot says "not on approved list" for a valid email | Check that the email in the spreadsheet matches (case-insensitive) and the cache has refreshed |
