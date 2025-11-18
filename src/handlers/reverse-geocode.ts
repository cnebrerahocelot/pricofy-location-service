/**
 * Reverse Geocode Handler
 *
 * @description
 * Lambda handler for reverse geocoding (GPS coordinates → postal code).
 * Converts GPS coordinates to nearest Spanish postal code.
 *
 * **Features:**
 * - Unlimited requests (no external API)
 * - ~10-20ms latency (Haversine search through 11K postal codes)
 * - Precision ±1km (sufficient for distance calculations)
 * - No external dependencies
 *
 * **Use case:**
 * Mobile GPS → This handler → Postal code + municipality
 *
 * **Performance:**
 * - Brute force search through 11K postal codes
 * - Each iteration: ~1-2 microseconds
 * - Total: ~10-20ms (acceptable for mobile UX)
 *
 * @module handlers/reverse-geocode
 */

import { PostalCodeService } from '../services/postal-code-service';
import { Logger } from '../utils/logger';
import { getJsonHeaders } from '../utils/cors';
import { LambdaEvent, LambdaResponse } from '../types';
import {
  InvalidCoordinatesError,
  PostalCodeNotFoundError,
} from '../types/errors';

/**
 * Lambda handler for reverse geocoding
 *
 * @description
 * POST /reverse-geocode
 * Body: { lat: 40.4168, lon: -3.7038 }
 *
 * Response:
 * {
 *   success: true,
 *   city: "Madrid",
 *   postalCode: "28001",
 *   provincia: "Madrid",
 *   country: "España",
 *   coords: { lat: 40.4168, lon: -3.7038 },
 *   distance: 0.5 // km to nearest postal code
 * }
 *
 * @param {LambdaEvent} event - Lambda event
 * @returns {Promise<LambdaResponse>} Lambda response
 */
export async function handler(event: LambdaEvent): Promise<LambdaResponse> {
  Logger.info('ReverseGeocode', 'Processing request');

  const postalCodeService = new PostalCodeService();

  try {
    const result = await postalCodeService.reverseGeocode(event);

    Logger.info('ReverseGeocode', 'Reverse geocoding successful', {
      postalCode: result.postalCode,
      municipio: result.city,
      provincia: result.provincia,
      distance: result.distance,
    });

    return {
      statusCode: 200,
      headers: getJsonHeaders(event.headers?.origin),
      body: JSON.stringify(result),
    };
  } catch (error: unknown) {
    Logger.error('ReverseGeocode', 'Reverse geocoding failed', error);

    // Handle invalid coordinates
    if (error instanceof InvalidCoordinatesError) {
      return {
        statusCode: 400,
        headers: getJsonHeaders(event.headers?.origin),
        body: JSON.stringify({
          success: false,
          error: error.message,
        }),
      };
    }

    // Handle not found (should never happen, but handle gracefully)
    if (error instanceof PostalCodeNotFoundError) {
      return {
        statusCode: 404,
        headers: getJsonHeaders(event.headers?.origin),
        body: JSON.stringify({
          success: false,
          error: 'No postal code found',
        }),
      };
    }

    // Handle other errors
    const isDev = process.env.ENVIRONMENT === 'dev';
    return {
      statusCode: 500,
      headers: getJsonHeaders(event.headers?.origin),
      body: JSON.stringify({
        success: false,
        error: 'Reverse geocoding failed',
        details: isDev && error instanceof Error ? error.message : undefined,
      }),
    };
  }
}
