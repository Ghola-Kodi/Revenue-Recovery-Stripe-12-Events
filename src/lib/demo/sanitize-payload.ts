const sensitiveKeys = new Set([
  "email",
  "phone",
  "name",
  "address",
  "customer",
  "billing_details",
  "payment_method_details",
  "client_secret",
  "metadata",
]);

export function sanitizePayload(value: Record<string, unknown>): Record<string, unknown> {
  const sanitize = (item: unknown): unknown => {
    if (Array.isArray(item)) return item.map(sanitize);
    if (item && typeof item === "object") {
      return Object.fromEntries(Object.entries(item).map(([key, nested]) => [
        key,
        sensitiveKeys.has(key.toLowerCase()) ? "[redacted]" : sanitize(nested),
      ]));
    }
    return item;
  };
  const sanitized = sanitize(value);
  if (!sanitized || typeof sanitized !== "object" || Array.isArray(sanitized)) {
    throw new Error("Expected Stripe payload to be a JSON object");
  }
  return sanitized as Record<string, unknown>;
}
