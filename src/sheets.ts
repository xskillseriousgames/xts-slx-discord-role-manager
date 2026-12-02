/**
 * Google Sheets integration.
 * Authenticates via Service Account, caches spreadsheet data in a Map,
 * and provides synchronous email lookups.
 */

import { google } from 'googleapis';
import { config } from './config';

/** Cached email → role names mapping */
let cache: Map<string, string[]> = new Map();

let refreshTimer: ReturnType<typeof setInterval> | null = null;

const SCOPES = ['https://www.googleapis.com/auth/spreadsheets.readonly'];

/**
 * Auth options are resolved once, not per refresh.
 *
 * `keyFile` reads a service-account key from disk; `credentials` takes the same key
 * inline, which is what lets the container run with no mounted file. config.ts guarantees
 * exactly one of the two is set and that an inline key is already parsed and validated.
 *
 * Hoisting this out of refreshCache also lets the client reuse its access token instead
 * of minting a fresh JWT on every cache refresh.
 */
const auth = new google.auth.GoogleAuth(
  config.googleCredentialsPath !== null
    ? { keyFile: config.googleCredentialsPath, scopes: SCOPES }
    : { credentials: config.googleCredentials ?? undefined, scopes: SCOPES }
);

const sheets = google.sheets({ version: 'v4', auth });

/**
 * Fetches the spreadsheet data and rebuilds the cache.
 * Reads columns A (email) and B (roles) from the configured sheet.
 */
async function refreshCache(): Promise<void> {
  const range = `${config.googleSheetName}!A:B`;
  const response = await sheets.spreadsheets.values.get({
    spreadsheetId: config.googleSheetsId,
    range,
  });

  const rows = response.data.values;
  if (!rows || rows.length === 0) {
    console.warn('[sheets] Spreadsheet returned no data');
    cache = new Map();
    return;
  }

  const newCache = new Map<string, string[]>();

  // Skip header row (index 0)
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    const email = row[0]?.toString().trim().toLowerCase();
    const rolesRaw = row[1]?.toString().trim();

    if (!email || !rolesRaw) continue;

    const roles = rolesRaw.split(',').map((r: string) => r.trim()).filter(Boolean);
    if (roles.length > 0) {
      newCache.set(email, roles);
    }
  }

  cache = newCache;
  console.log(`[sheets] Cache refreshed: ${cache.size} entries`);
}

/**
 * Initializes the Sheets client, performs the first cache load, and starts
 * the periodic refresh interval. Throws on failure (fail-fast on startup).
 */
export async function initSheetsClient(): Promise<void> {
  await refreshCache();

  const intervalMs = config.cacheTtlMinutes * 60 * 1000;
  refreshTimer = setInterval(async () => {
    try {
      await refreshCache();
    } catch (error) {
      console.error('[sheets] Failed to refresh cache, serving stale data:', error);
    }
  }, intervalMs);

  // Allow the process to exit even if the timer is running
  if (refreshTimer.unref) {
    refreshTimer.unref();
  }
}

/**
 * Looks up an email in the cached spreadsheet data.
 * @returns Array of role names if found, `null` otherwise.
 */
export function lookupEmail(email: string): string[] | null {
  return cache.get(email.toLowerCase()) ?? null;
}
