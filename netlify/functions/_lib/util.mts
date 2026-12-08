// Play My Year — shared Netlify Function helpers.
// DB access uses @netlify/database (verified against Netlify's own docs):
// getDatabase() auto-selects the connection for the runtime; in production
// Netlify injects NETLIFY_DB_URL automatically once the package is installed
// and migrations exist. Locally, set NETLIFY_DB_URL to a Postgres URL
// (e.g. a local postgres) — without it every DB function returns 503,
// never a fake answer.

import { getDatabase } from "@netlify/database";

export function getDb() {
  const url = process.env.NETLIFY_DB_URL;
  if (!url) {
    const e = new Error(
      "NETLIFY_DB_URL is not set. On Netlify this is injected automatically " +
        "after the first deploy with @netlify/database installed. Locally, " +
        "point it at a Postgres connection string.",
    );
    (e as Error & { status?: number }).status = 503;
    throw e;
  }
  return getDatabase({ connectionString: url });
}

/** JSON response helper. */
export function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/** Error JSON response. */
export function err(message: string, status = 400): Response {
  return json({ error: message }, status);
}

/** Short, readable game slug: "alex-2026-x7k2". */
export function makeSlug(ownerName: string): string {
  const base = (ownerName || "player")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 12) || "player";
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  let suffix = "";
  for (let i = 0; i < 4; i++) suffix += alphabet[Math.floor(Math.random() * alphabet.length)];
  return `${base}-2026-${suffix}`;
}

/**
 * Tiny in-memory per-instance rate limiter (IP -> timestamps).
 * Functions are stateless across instances, so this only blunts casual
 * abuse; submit-run also validates the run time server-side.
 */
const hits = new Map<string, number[]>();
export function rateLimited(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const list = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (list.length >= max) return true;
  list.push(now);
  hits.set(key, list);
  return false;
}

/** Client IP from Netlify's forwarded headers (best effort). */
export function clientIp(req: Request): string {
  return (
    req.headers.get("x-nf-client-connection-ip") ??
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "unknown"
  );
}
