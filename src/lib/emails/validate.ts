/**
 * Small, dependency-free email helpers shared by the form and the API route.
 * Syntax validation still happens server-side with Zod; these helpers only
 * normalise input and flag domains Klaviyo will not deliver to.
 */

export const MAX_EMAIL_LENGTH = 100;

export function normalizeEmail(value: string) {
  return value.trim().toLowerCase();
}

const RESERVED_DOMAINS = [
  "example.com",
  "example.org",
  "example.net",
  "test.com",
  "test.org",
  "test.net",
];

// RFC 2606 / RFC 6761 reserved names that cannot receive mail.
const RESERVED_TLDS = [".test", ".example", ".invalid", ".localhost", ".local"];

/**
 * Klaviyo silently drops events for @example.com and @test.com addresses, and
 * "similar" reserved test addresses never receive mail either. Catch them in
 * the UI and API so a visitor does not wait for an email that cannot arrive.
 * Subdomains such as test@mail.example.com are caught too.
 */
export function isReservedEmailDomain(email: string) {
  const domain = (normalizeEmail(email).split("@")[1] ?? "").replace(/\.+$/, "");
  if (!domain) return false;
  if (domain === "localhost") return true;
  if (RESERVED_DOMAINS.some((reserved) => domain === reserved || domain.endsWith(`.${reserved}`))) {
    return true;
  }
  return RESERVED_TLDS.some((tld) => domain.endsWith(tld));
}

export const RESERVED_EMAIL_MESSAGE =
  "Use a real inbox you control — Klaviyo ignores test addresses such as @example.com, @test.com, and reserved .test/.example domains.";
