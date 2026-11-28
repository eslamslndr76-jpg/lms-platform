import { sql } from '../db/helpers';
import { DEFAULT_SETTINGS } from '../db/schema';

const CACHE_TTL_MS = 60_000;
let cachedBranding: unknown | null = null;
let cacheExpiresAt = 0;

/** Returns cached branding settings (60s TTL) to avoid re-fetching ~300KB base64 JSON per page load. */
export async function getCachedBranding(): Promise<unknown> {
  const now = Date.now();
  if (cachedBranding !== null && now < cacheExpiresAt) {
    return cachedBranding;
  }
  const result = await sql("SELECT value FROM system_settings WHERE key='branding'");
  const value = result.rows.length > 0
    ? JSON.parse(result.rows[0].value as string)
    : DEFAULT_SETTINGS.branding;
  cachedBranding = value;
  cacheExpiresAt = now + CACHE_TTL_MS;
  return value;
}

/** Clears the in-memory branding cache immediately after an admin update. */
export function invalidateBrandingCache(): void {
  cachedBranding = null;
  cacheExpiresAt = 0;
}
