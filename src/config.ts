/**
 * Environment configuration loader.
 * Reads .env via dotenv and exports a frozen, typed config object.
 */

import dotenv from 'dotenv';
dotenv.config();

export interface Config {
  discordToken: string;
  channelId: string;
  googleSheetsId: string;
  googleSheetName: string;
  googleCredentialsPath: string;
  cacheTtlMinutes: number;
  feedbackDeleteSeconds: number;
}

function requireEnv(key: string): string {
  const value = process.env[key];
  if (!value) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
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

export const config: Readonly<Config> = Object.freeze({
  discordToken: requireEnv('DISCORD_TOKEN'),
  channelId: requireEnv('CHANNEL_ID'),
  googleSheetsId: requireEnv('GOOGLE_SHEETS_ID'),
  googleSheetName: requireEnv('GOOGLE_SHEET_NAME'),
  googleCredentialsPath: requireEnv('GOOGLE_CREDENTIALS_PATH'),
  cacheTtlMinutes: optionalEnvInt('CACHE_TTL_MINUTES', 5),
  feedbackDeleteSeconds: optionalEnvInt('FEEDBACK_DELETE_SECONDS', 30),
});
