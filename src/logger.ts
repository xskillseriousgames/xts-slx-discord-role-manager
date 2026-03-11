/**
 * Lightweight logging utility with ISO timestamps and email censoring.
 */

/** Returns the current ISO 8601 timestamp. */
function timestamp(): string {
  return new Date().toISOString();
}

/** Censors an email's local part, keeping the first 2 chars visible. */
export function censorEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!domain) return '***';
  const visible = local.length <= 2 ? local.charAt(0) : local.substring(0, 2);
  return `${visible}***@${domain}`;
}

/** Logs a tagged message to stdout with an ISO timestamp. */
export function log(tag: string, message: string): void {
  console.log(`[${timestamp()}] [${tag}] ${message}`);
}

/** Logs a tagged error to stderr with an ISO timestamp. */
export function logError(tag: string, message: string, error?: unknown): void {
  if (error !== undefined) {
    console.error(`[${timestamp()}] [${tag}] ${message}`, error);
  } else {
    console.error(`[${timestamp()}] [${tag}] ${message}`);
  }
}
