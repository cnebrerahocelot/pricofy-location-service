/**
 * CORS Utilities
 *
 * @description
 * Provides CORS headers for Lambda responses.
 * Validates origin against allowed list and returns appropriate headers.
 *
 * @module utils/cors
 */

import { ALLOWED_CORS_ORIGINS } from '../types/constants';

/**
 * Get CORS headers for JSON responses
 *
 * @description
 * Validates the request origin against allowed origins list.
 * Returns CORS headers with appropriate Access-Control-Allow-Origin.
 *
 * @param {string} [origin] - Request origin header (optional)
 * @returns {Record<string, string>} CORS headers object
 *
 * @example
 * ```typescript
 * const headers = getJsonHeaders('https://pricofy.com');
 * // Returns headers with Access-Control-Allow-Origin: https://pricofy.com
 * ```
 */
export function getJsonHeaders(origin?: string): Record<string, string> {
  const allowedOrigin =
    origin && ALLOWED_CORS_ORIGINS.includes(origin) ? origin : ALLOWED_CORS_ORIGINS[0];

  return {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': allowedOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Api-Key',
    'Access-Control-Allow-Credentials': 'true',
  };
}

