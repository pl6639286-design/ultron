export const DEFAULT_ALLOWED_EMAILS: readonly string[] = [
  'stytufut@gmail.com',
  'pl6639286@gmail.com',
];

export function parseAllowedEmails(raw?: string | null): string[] {
  const cleaned = (raw || '')
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => entry.includes('@') && entry.length >= 5);
  return cleaned.length > 0 ? Array.from(new Set(cleaned)) : [...DEFAULT_ALLOWED_EMAILS];
}

export function isEmailAllowed(
  email: string | null | undefined,
  allowlist: readonly string[] = DEFAULT_ALLOWED_EMAILS
): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return allowlist.some((item) => item.trim().toLowerCase() === normalized);
}
