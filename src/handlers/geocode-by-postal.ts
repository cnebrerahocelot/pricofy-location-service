/**
 * Geocode by Postal Code Handler
 *
 * @description
 * Lambda handler for Spanish postal code geocoding.
 * Converts Spanish postal code or municipality name to geographic coordinates.
 *
 * **Features:**
 * - Unlimited requests (no rate limit)
 * - <1ms latency (local JSON lookup)
 * - No external API dependencies
 * - Supports postal code (precise) or municipio (fallback)
 *
 * **Performance:**
 * - Postal code lookup: O(1), <1ms
 * - Municipality search: O(n), ~5ms for 11K entries
 *
 * @module handlers/geocode-by-postal
 */

import { PostalCodeService } from '../services/postal-code-service';
import { Logger } from '../utils/logger';
import { getJsonHeaders } from '../utils/cors';
import { LambdaEvent, LambdaResponse } from '../types';
import {
  PostalCodeNotFoundError,
  InvalidCoordinatesError,
} from '../types/errors';

/**
 * Lambda handler for geocoding by postal code
 *
 * @description
 * POST /geocode-by-postal
 * Body: { postalCode: "28001" } OR { municipio: "Madrid" }
 *
 * Response:
 * {
 *   success: true,
 *   coords: { lat: 40.4168, lon: -3.7038 },
 *   municipio: "Madrid",
 *   provincia: "Madrid",
 *   postalCode: "28001",
 *   source: "postal_code" | "municipio"
 * }
 *
 * @param {LambdaEvent} event - Lambda event
 * @returns {Promise<LambdaResponse>} Lambda response
 */
export async function handler(event: LambdaEvent): Promise<LambdaResponse> {
  Logger.info('GeocodeByPostal', 'Processing request');

  const postalCodeService = new PostalCodeService();

  try {
    const result = await postalCodeService.geocodeByPostal(event);

    Logger.info('GeocodeByPostal', 'Geocoding successful', {
      postalCode: result.postalCode,
      municipio: result.municipio,
      provincia: result.provincia,
      source: result.source,
    });

    return {
      statusCode: 200,
      headers: getJsonHeaders(event.headers?.origin),
      body: JSON.stringify(result),
    };
  } catch (error: unknown) {
    Logger.error('GeocodeByPostal', 'Geocoding failed', error);

    // Handle not found
    if (error instanceof PostalCodeNotFoundError) {
      return {
        statusCode: 404,
        headers: getJsonHeaders(event.headers?.origin),
        body: JSON.stringify({
          success: false,
          error: 'Postal code or municipio not found',
          hint:
            'Please provide a valid Spanish postal code (e.g., "28001") or municipality name (e.g., "Madrid")',
        }),
      };
    }

    // Handle invalid input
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

    // Handle other errors
    const isDev = process.env.ENVIRONMENT === 'dev';
    return {
      statusCode: 500,
      headers: getJsonHeaders(event.headers?.origin),
      body: JSON.stringify({
        success: false,
        error: 'Internal server error',
        details: isDev && error instanceof Error ? error.message : undefined,
      }),
    };
  }
}
