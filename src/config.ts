/**
 * Environment configuration loader.
 * Reads .env via dotenv and exports a frozen, typed config object.
 */

import dotenv from 'dotenv';
dotenv.config();

/**
 * The fields of a Google service-account key that we actually depend on.
 * Validated at startup so a malformed key fails fast rather than on a cache refresh.
 */
export interface ServiceAccountCredentials {
  client_email: string;
  private_key: string;
  type?: string;
  project_id?: string;
  private_key_id?: string;
  client_id?: string;
  universe_domain?: string;
}

export interface Config {
  discordToken: string;
  channelId: string;
  googleSheetsId: string;
  googleSheetName: string;
  /** Path to a service-account key file. Takes precedence when set. */
  googleCredentialsPath: string | null;
  /** Parsed inline service-account key. Used only when no path is set. */
  googleCredentials: ServiceAccountCredentials | null;
  cacheTtlMinutes: number;
  feedbackDeleteSeconds: number;
  healthFile: string;
  healthHeartbeatSeconds: number;
  healthStaleSeconds: number;
}

/**
 * Default heartbeat location. /tmp, not the app directory: the container runs as `node`
 * over a root-owned /app, and that is deliberate (see the Dockerfile).
 *
 * This literal is duplicated in healthcheck.ts, which imports nothing on purpose.
 * Keep the two in sync, or set HEALTH_FILE for both.
 */
const DEFAULT_HEALTH_FILE = '/tmp/discord-role-manager-health.json';

function requireEnv(key: string): string {
  const value = process.env[key];
  if (!value) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
}

/** Returns a trimmed value, treating unset and blank alike as absent. */
function optionalEnv(key: string): string | null {
  const value = process.env[key];
  if (!value) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function optionalEnvInt(key: string, defaultValue: number): number {
  const value = process.env[key];
  if (!value) return defaultValue;
  const parsed = parseInt(value, 10);
  if (isNaN(parsed)) {
    throw new Error(`Environment variable ${key} must be a number, got: "${value}"`);
  }
  return parsed;
}

/**
 * Decodes GOOGLE_CREDENTIALS_JSON, accepting the key as raw JSON or base64-encoded JSON.
 *
 * Raw JSON is tried first and base64 only as a fallback, rather than sniffing for a
 * leading '{': that keeps the error message honest for a value that is valid JSON but the
 * wrong shape, which a sniff would misreport as a base64 problem.
 *
 * Base64 is worth supporting because a key must survive whatever carries it. A
 * pretty-printed key pasted into a .env file breaks every .env parser (the value stops at
 * the first newline), and quoting rules differ between dotenv, `docker run --env-file` and
 * shell export. Base64 has none of those problems.
 */
function parseCredentialsJson(raw: string): ServiceAccountCredentials {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    try {
      parsed = JSON.parse(Buffer.from(raw, 'base64').toString('utf8'));
    } catch {
      throw new Error(
        'GOOGLE_CREDENTIALS_JSON is not valid JSON or base64-encoded JSON. ' +
          'Provide the service-account key as a single line, or base64-encode it.'
      );
    }
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('GOOGLE_CREDENTIALS_JSON must decode to a JSON object');
  }

  const candidate = parsed as Partial<ServiceAccountCredentials>;
  if (!candidate.client_email || !candidate.private_key) {
    throw new Error(
      'GOOGLE_CREDENTIALS_JSON is missing client_email or private_key — ' +
        'it does not look like a service-account key'
    );
  }

  return candidate as ServiceAccountCredentials;
}

/**
 * Resolves credentials from a file path or an inline key, in that order.
 *
 * The path wins when both are set, so a developer's local .env keeps working unchanged.
 * A container that inherits that .env can fall back to the inline key by blanking the
 * path (`-e GOOGLE_CREDENTIALS_PATH=`), since blank counts as absent.
 */
function resolveCredentials(): Pick<Config, 'googleCredentialsPath' | 'googleCredentials'> {
  const path = optionalEnv('GOOGLE_CREDENTIALS_PATH');
  if (path) {
    return { googleCredentialsPath: path, googleCredentials: null };
  }

  const inline = optionalEnv('GOOGLE_CREDENTIALS_JSON');
  if (inline) {
    return { googleCredentialsPath: null, googleCredentials: parseCredentialsJson(inline) };
  }

  throw new Error(
    'Set either GOOGLE_CREDENTIALS_PATH (path to a service-account key file) or ' +
      'GOOGLE_CREDENTIALS_JSON (the key inline, raw or base64-encoded)'
  );
}

export const config: Readonly<Config> = Object.freeze({
  discordToken: requireEnv('DISCORD_TOKEN'),
  channelId: requireEnv('CHANNEL_ID'),
  googleSheetsId: requireEnv('GOOGLE_SHEETS_ID'),
  googleSheetName: requireEnv('GOOGLE_SHEET_NAME'),
  ...resolveCredentials(),
  cacheTtlMinutes: optionalEnvInt('CACHE_TTL_MINUTES', 5),
  feedbackDeleteSeconds: optionalEnvInt('FEEDBACK_DELETE_SECONDS', 30),
  healthFile: optionalEnv('HEALTH_FILE') ?? DEFAULT_HEALTH_FILE,
  healthHeartbeatSeconds: optionalEnvInt('HEALTH_HEARTBEAT_SECONDS', 15),
  healthStaleSeconds: optionalEnvInt('HEALTH_STALE_SECONDS', 60),
});
