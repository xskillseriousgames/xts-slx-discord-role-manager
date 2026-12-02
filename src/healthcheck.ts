/**
 * Container healthcheck probe. Exits 0 when the bot's gateway connection is ready and
 * its heartbeat is fresh; exits 1 otherwise, with the reason on stderr so it lands in
 * `docker inspect --format '{{json .State.Health}}'`.
 *
 * Run as:   node dist/healthcheck.js
 *
 * That exact command is used in two places and must stay usable in both:
 *   - the Dockerfile HEALTHCHECK
 *   - Coolify's dashboard healthcheck, Check type CMD, which forbids shell operators
 *     and requires every referenced binary to exist in the final image stage
 *
 * This module imports nothing else from the project, on purpose:
 *   - importing ./config would demand DISCORD_TOKEN and the Google credentials just to
 *     run a probe, so a config typo would surface as an unhealthy container
 *   - importing discord.js or googleapis would load ~146 MB of modules under a 5s timeout
 */

import { readFileSync } from 'fs';

/** Mirrors DEFAULT_HEALTH_FILE in config.ts. Set HEALTH_FILE to override both. */
const DEFAULT_HEALTH_FILE = '/tmp/discord-role-manager-health.json';

/** Fallback when the heartbeat predates the staleAfterMs field. */
const FALLBACK_STALE_AFTER_MS = 60_000;

/** @returns a reason the bot is unhealthy, or `null` when it is healthy. */
function check(): string | null {
  const file = process.env.HEALTH_FILE?.trim() || DEFAULT_HEALTH_FILE;

  let raw: string;
  try {
    raw = readFileSync(file, 'utf8');
  } catch {
    return `no heartbeat at ${file} — the bot has not finished starting, or it exited`;
  }

  let beat: { ts?: unknown; ready?: unknown; staleAfterMs?: unknown };
  try {
    beat = JSON.parse(raw) as typeof beat;
  } catch {
    return `heartbeat at ${file} is not valid JSON`;
  }

  if (typeof beat.ts !== 'number') {
    return `heartbeat at ${file} has no usable timestamp`;
  }

  if (beat.ready !== true) {
    return 'gateway connection is not ready';
  }

  const staleAfterMs =
    typeof beat.staleAfterMs === 'number' && beat.staleAfterMs > 0
      ? beat.staleAfterMs
      : FALLBACK_STALE_AFTER_MS;

  // A negative age means the clock moved backwards, not that the heartbeat is stale.
  const ageMs = Date.now() - beat.ts;
  if (ageMs > staleAfterMs) {
    return `heartbeat is ${Math.round(ageMs / 1000)}s old (stale after ${Math.round(
      staleAfterMs / 1000
    )}s) — the event loop is blocked or the bot is wedged`;
  }

  return null;
}

const reason = check();
if (reason === null) {
  process.exit(0);
}

process.stderr.write(`unhealthy: ${reason}\n`);
process.exit(1);
