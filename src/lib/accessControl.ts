export const DEFAULT_ALLOWED_EMAILS: readonly string[] = [];

export function parseAllowedEmails(raw?: string | null): string[] {
  const cleaned = (raw || '')
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => entry.includes('@') && entry.length >= 5);
  return Array.from(new Set(cleaned));
}

export function isEmailAllowed(
  email: string | null | undefined,
  allowlist: readonly string[] = DEFAULT_ALLOWED_EMAILS
): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  if (!normalized.includes('@')) return false;
  if (allowlist.length === 0) return true;
  return allowlist.some((item) => item.trim().toLowerCase() === normalized);
}
