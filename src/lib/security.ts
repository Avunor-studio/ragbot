const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isConfiguredOwnerEmail(email: string | undefined | null): boolean {
  if (!email) return false;
  const raw = [process.env.OWNER_EMAIL ?? "", process.env.OWNER_EMAILS ?? ""]
    .join(",")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  if (raw.length === 0) return false;
  return raw.includes(email.trim().toLowerCase());
}

export function isValidUuid(value: string | undefined | null): value is string {
  return typeof value === "string" && UUID_REGEX.test(value.trim());
}

export function isValidEmail(value: string | undefined | null): value is string {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= 254 && EMAIL_REGEX.test(trimmed);
}

/**
 * Safely parses a JSON object body from a Request.
 * Returns null if the body is invalid JSON or not a plain object.
 */
export async function parseJsonObject(
  request: Request
): Promise<Record<string, unknown> | null> {
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

/**
 * Sanitizes a user-supplied search string before interpolation into a
 * PostgREST `.or()` `ilike` filter. Strips PostgREST grammar delimiters and
 * escapes SQL LIKE wildcards.
 */
export function sanitizePostgrestSearch(raw: string, maxLength = 120): string {
  return raw
    .trim()
    .slice(0, maxLength)
    .replace(/[,()"'\\]/g, " ")
    .replace(/%/g, "\\%")
    .replace(/_/g, "\\_")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Extracts a normalized client IP identifier from reverse-proxy headers.
 */
export function getClientIp(request: Request): string {
  const xff = request.headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "unknown";
}

/**
 * Defense-in-depth CSRF check for state-changing API requests.
 * Rejects cross-site browser requests based on Fetch Metadata (`Sec-Fetch-Site`)
 * and `Origin` header validation against the request host / APP_SITE_URL.
 */
export function verifySameOrigin(request: Request): boolean {
  const fetchSite = request.headers.get("sec-fetch-site")?.toLowerCase();
  if (fetchSite === "cross-site") {
    return false;
  }

  const originHeader = request.headers.get("origin");
  if (!originHeader) {
    return true;
  }

  let originUrl: URL;
  try {
    originUrl = new URL(originHeader);
  } catch {
    return false;
  }

  const allowedOrigins = new Set<string>();

  try {
    allowedOrigins.add(new URL(request.url).origin);
  } catch {
    // Ignore malformed request URL
  }

  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwardedHost || request.headers.get("host")?.trim();
  if (host) {
    const proto =
      request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
      (originUrl.protocol === "https:" ? "https" : "http");
    allowedOrigins.add(`${proto}://${host}`);
  }

  const appSiteUrl = process.env.APP_SITE_URL?.trim();
  if (appSiteUrl) {
    try {
      allowedOrigins.add(new URL(appSiteUrl).origin);
    } catch {
      // Ignore invalid APP_SITE_URL
    }
  }

  return allowedOrigins.has(originUrl.origin);
}
