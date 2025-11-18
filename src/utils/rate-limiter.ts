/**
 * Rate Limiter Utility
 *
 * @description
 * Simple in-memory rate limiter for external API calls.
 * Enforces minimum interval between requests.
 *
 * **Note:** This is per Lambda container. If multiple containers are active,
 * each has its own rate limiter (which is fine for low traffic).
 * For high traffic, consider using DynamoDB-based rate limiting.
 *
 * @module utils/rate-limiter
 */

import { RATE_LIMIT_MIN_INTERVAL_MS } from '../types/constants';
import { Logger } from './logger';

let lastRequestTime = 0;

/**
 * Wait for rate limit window to pass
 *
 * @description
 * Ensures minimum interval between API calls.
 * Blocks execution until the rate limit window has passed.
 *
 * @returns {Promise<void>} Resolves when rate limit window has passed
 *
 * @example
 * ```typescript
 * await waitForRateLimit();
 * const response = await axios.get(apiUrl);
 * ```
 */
export async function waitForRateLimit(): Promise<void> {
  const now = Date.now();
  const timeSinceLastRequest = now - lastRequestTime;

  if (timeSinceLastRequest < RATE_LIMIT_MIN_INTERVAL_MS) {
    const waitTime = RATE_LIMIT_MIN_INTERVAL_MS - timeSinceLastRequest;
    Logger.debug('RateLimiter', 'Waiting for rate limit window', {
      waitTimeMs: waitTime,
      timeSinceLastRequest,
    });
    await new Promise((resolve) => setTimeout(resolve, waitTime));
  }

  lastRequestTime = Date.now();
}

/**
 * Reset rate limiter (for testing)
 *
 * @description
 * Resets the internal state of the rate limiter.
 * Useful for testing to ensure consistent behavior.
 *
 * @returns {void}
 */
export function resetRateLimit(): void {
  lastRequestTime = 0;
}

