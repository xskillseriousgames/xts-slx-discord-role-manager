/**
 * Liveness heartbeat for container healthchecks.
 *
 * This bot is a Discord gateway client: it opens an outbound WebSocket and serves no
 * HTTP, so there is no endpoint to probe. Instead it writes its gateway state to a small
 * file that `healthcheck.ts` reads. See the Dockerfile's HEALTHCHECK.
 *
 * The file lives under /tmp, never inside /app: the container runs as `node` over a
 * root-owned /app so that an RCE cannot rewrite the app's own code, and that property is
 * worth keeping.
 */

import { renameSync, unlinkSync, writeFileSync } from 'fs';
import type { Client } from 'discord.js';
import { config } from './config';
import { log, logError } from './logger';

interface Heartbeat {
  /** Epoch milliseconds at which this heartbeat was written. */
  ts: number;
  /** Whether the gateway connection was ready at that moment. */
  ready: boolean;
  /** Gateway round-trip in ms; -1 before the first heartbeat ack. */
  ping: number;
  /** How old this file may get before the probe calls it stale. */
  staleAfterMs: number;
}

let timer: ReturnType<typeof setInterval> | null = null;

/**
 * Writes the heartbeat via a temp file and a rename, so the probe can never observe a
 * half-written file. Failures are logged and swallowed: losing a heartbeat write must
 * not take down a bot that is otherwise working.
 */
function writeHeartbeat(client: Client): void {
  const payload: Heartbeat = {
    ts: Date.now(),
    ready: client.isReady(),
    ping: Math.round(client.ws.ping),
    staleAfterMs: config.healthStaleSeconds * 1000,
  };

  const tmpPath = `${config.healthFile}.tmp`;
  try {
    writeFileSync(tmpPath, JSON.stringify(payload), 'utf8');
    renameSync(tmpPath, config.healthFile);
  } catch (error) {
    logError('health', `Failed to write heartbeat to ${config.healthFile}`, error);
  }
}

/**
 * Starts the heartbeat. Call once the bot is fully up — a heartbeat written before then
 * would report a container as healthy while startup is still in progress.
 *
 * The timer is deliberately NOT unref'd (unlike the Sheets refresh timer): the probe
 * depends on it continuing to run.
 */
export function startHeartbeat(client: Client): void {
  if (timer !== null) return;

  writeHeartbeat(client);
  timer = setInterval(() => writeHeartbeat(client), config.healthHeartbeatSeconds * 1000);

  log(
    'health',
    `Heartbeat → ${config.healthFile} every ${config.healthHeartbeatSeconds}s ` +
      `(stale after ${config.healthStaleSeconds}s)`
  );
}

/**
 * Stops the heartbeat and removes the file, so a stopped container does not leave behind
 * a heartbeat that still reads `ready: true`.
 */
export function stopHeartbeat(): void {
  if (timer !== null) {
    clearInterval(timer);
    timer = null;
  }

  try {
    unlinkSync(config.healthFile);
  } catch {
    // Best-effort cleanup — the file may never have been written
  }
}
