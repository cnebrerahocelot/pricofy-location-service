/**
 * Geolocation Service
 *
 * @description
 * Service for IP-based location detection using MaxMind GeoLite2.
 * Provides city-level location detection from IP addresses.
 *
 * **Features:**
 * - IP → city/country/postal code detection
 * - Privacy-compliant (city + postal code only)
 * - Fast lookups (<50ms warm, ~200-500ms cold start)
 *
 * @module services/geolocation-service
 */

import { MaxMindProvider } from '../providers/maxmind/maxmind-provider';
import { Logger } from '../utils/logger';
import { LocationData, LambdaEvent } from '../types';
import { DEFAULT_FALLBACK_IP } from '../types/constants';
import { LocationError, ProviderUnavailableError } from '../types/errors';

/**
 * Geolocation Service
 *
 * @description
 * Service for detecting user location from IP address.
 * Uses MaxMind GeoLite2-City database for geolocation.
 *
 * @class
 */
export class GeolocationService {
  private maxMindProvider: MaxMindProvider;

  constructor() {
    this.maxMindProvider = new MaxMindProvider();
  }

  /**
   * Extract client IP from Lambda event
   *
   * @description
   * Tries multiple headers in order of priority:
   * 1. x-forwarded-for (API Gateway, CloudFront)
   * 2. x-real-ip
   * 3. requestContext sourceIp
   * 4. Fallback to default IP (for testing)
   *
   * @private
   * @param {LambdaEvent} event - Lambda event
   * @returns {string} Client IP address
   */
  private getClientIp(event: LambdaEvent): string {
    const headers = event.headers || {};

    // Try x-forwarded-for (API Gateway, CloudFront)
    const forwardedFor = headers['x-forwarded-for'] || headers['X-Forwarded-For'];
    if (forwardedFor) {
      // Take first IP in comma-separated list
      return forwardedFor.split(',')[0].trim();
    }

    // Try x-real-ip
    const realIp = headers['x-real-ip'] || headers['X-Real-IP'];
    if (realIp) {
      return realIp;
    }

    // Try requestContext sourceIp
    const sourceIp =
      event.requestContext?.http?.sourceIp || event.requestContext?.identity?.sourceIp;
    if (sourceIp) {
      return sourceIp;
    }

    // Fallback for local testing (Google DNS)
    Logger.warn('GeolocationService', 'IP not found in headers, using fallback', {
      fallbackIp: DEFAULT_FALLBACK_IP,
    });
    return DEFAULT_FALLBACK_IP;
  }

  /**
   * Detect location from IP address
   *
   * @description
   * Detects user location from IP address using MaxMind GeoLite2.
   * Automatically extracts IP from Lambda event headers.
   *
   * @param {LambdaEvent} event - Lambda event
   * @returns {Promise<LocationData>} Location data
   * @throws {LocationError} If location detection fails
   *
   * @example
   * ```typescript
   * const service = new GeolocationService();
   * const location = await service.detectLocation(event);
   * // Returns: { ip: '192.168.1.1', city: 'Madrid', country: 'Spain', ... }
   * ```
   */
  async detectLocation(event: LambdaEvent): Promise<LocationData> {
    const clientIp = this.getClientIp(event);
    Logger.debug('GeolocationService', 'Detecting location', { ip: clientIp });

    try {
      const location = await this.maxMindProvider.detectLocation(clientIp);

      Logger.info('GeolocationService', 'Location detected successfully', {
        ip: location.ip,
        city: location.city,
        country: location.country,
        accuracyRadius: location.accuracyRadius,
        postalCode: location.postalCode,
      });

      return location;
    } catch (error: unknown) {
      Logger.error('GeolocationService', 'Location detection failed', error, {
        ip: clientIp,
      });

      // Re-throw LocationError as-is
      if (error instanceof LocationError) {
        throw error;
      }

      // Wrap other errors
      throw new ProviderUnavailableError(
        'GeolocationService',
        error instanceof Error ? error.message : String(error)
      );
    }
  }
}

