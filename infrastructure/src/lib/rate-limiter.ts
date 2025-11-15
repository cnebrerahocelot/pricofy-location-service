/**
 * Geocoding Rate Limiter
 * 
 * Simple in-memory rate limiter for Nominatim API.
 * Enforces 1 request per second as required by Nominatim usage policy.
 * 
 * Note: This is per Lambda container. If multiple containers are active,
 * each has its own rate limiter (which is fine for low traffic).
 * For high traffic, consider using DynamoDB-based rate limiting.
 */

let lastRequestTime = 0;
const MIN_INTERVAL_MS = 1000; // 1 second

/**
 * Wait for rate limit window to pass
 * Ensures minimum 1 second between Nominatim API calls
 */
export async function waitForRateLimit(): Promise<void> {
  const now = Date.now();
  const timeSinceLastRequest = now - lastRequestTime;

  if (timeSinceLastRequest < MIN_INTERVAL_MS) {
    const waitTime = MIN_INTERVAL_MS - timeSinceLastRequest;
    console.log(`⏳ [RateLimit] Waiting ${waitTime}ms before next request...`);
    await new Promise((resolve) => setTimeout(resolve, waitTime));
  }

  lastRequestTime = Date.now();
}

/**
 * Reset rate limiter (for testing)
 */
export function resetRateLimit(): void {
  lastRequestTime = 0;
}

