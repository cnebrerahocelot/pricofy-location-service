/**
 * Detect Location Handler
 *
 * @description
 * Lambda handler for IP-based location detection.
 * Uses MaxMind GeoLite2-City to detect user location from IP address.
 *
 * **Privacy-compliant:**
 * - Returns city + postal code only (no street/number)
 * - GDPR compliant (data minimization)
 * - User anonymous at neighborhood level
 *
 * **Accuracy:**
 * - City: 80-90% accuracy
 * - Coordinates: ±5-50km radius
 * - Postal code: when available
 *
 * **Performance:**
 * - Cold start: ~200-500ms (load DB into memory)
 * - Warm: <50ms (DB cached)
 * - Memory: 512MB (for DB in memory)
 *
 * @module handlers/detect-location
 */

import { GeolocationService } from '../services/geolocation-service';
import { Logger } from '../utils/logger';
import { getJsonHeaders } from '../utils/cors';
import { LambdaEvent, LambdaResponse } from '../types';
import { LocationError } from '../types/errors';

/**
 * Lambda handler for location detection
 *
 * @description
 * GET /detect-location
 *
 * Automatically detects user location from IP address.
 * Returns city, postal code, country, and approximate coordinates.
 *
 * No request body needed - IP detected from headers.
 *
 * @param {LambdaEvent} event - Lambda event
 * @returns {Promise<LambdaResponse>} Lambda response
 */
export async function handler(event: LambdaEvent): Promise<LambdaResponse> {
  Logger.info('DetectLocation', 'Processing request');

  const geolocationService = new GeolocationService();

  try {
    const location = await geolocationService.detectLocation(event);

    Logger.info('DetectLocation', 'Location detected successfully', {
      ip: location.ip,
      city: location.city,
      country: location.country,
      accuracyRadius: location.accuracyRadius,
      postalCode: location.postalCode,
    });

    return {
      statusCode: 200,
      headers: getJsonHeaders(event.headers?.origin),
      body: JSON.stringify({
        success: true,
        location,
      }),
    };
  } catch (error: unknown) {
    Logger.error('DetectLocation', 'Location detection failed', error);

    // Handle IP not found in DB
    if (error instanceof LocationError && error.message.includes('not found')) {
      Logger.warn('DetectLocation', 'IP not found in database');
      return {
        statusCode: 200,
        headers: getJsonHeaders(event.headers?.origin),
        body: JSON.stringify({
          success: false,
          location: null,
          error: 'Location not found for this IP address',
        }),
      };
    }

    // Handle other errors
    const isDev = process.env.ENVIRONMENT === 'dev';
    return {
      statusCode: 500,
      headers: getJsonHeaders(event.headers?.origin),
      body: JSON.stringify({
        error: 'Internal server error',
        details: isDev && error instanceof Error ? error.message : undefined,
      }),
    };
  }
}
