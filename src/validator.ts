/**
 * Email format validation.
 * Pure function — no side effects or dependencies.
 */

const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

/**
 * Validates and normalizes an email address.
 * @returns The trimmed, lowercased email if valid; `null` otherwise.
 */
export function validateEmail(input: string): string | null {
  const normalized = input.trim().toLowerCase();
  return EMAIL_REGEX.test(normalized) ? normalized : null;
}
