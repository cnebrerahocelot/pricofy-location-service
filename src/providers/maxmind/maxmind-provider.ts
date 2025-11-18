/**
 * MaxMind GeoIP2 Provider
 *
 * @description
 * Provider for IP geolocation using MaxMind GeoLite2-City database.
 * Provides city-level location detection from IP addresses.
 *
 * **Features:**
 * - City-level accuracy (80-90%)
 * - Coordinate precision ±5-50km
 * - Privacy-compliant (city + postal code only)
 * - Fast lookups (<50ms warm, ~200-500ms cold start)
 *
 * @module providers/maxmind
 */

import { Reader, ReaderModel } from '@maxmind/geoip2-node';
import * as models from '@maxmind/geoip2-node';
import { MAXMIND_DB_PATH } from '../../types/constants';
import { Logger } from '../../utils/logger';
import {
  ProviderUnavailableError,
  LocationError,
  getErrorMessage,
} from '../../types/errors';
import { LocationData } from '../../types';

/**
 * Interface for MaxMind provider
 */
export interface IMaxMindProvider {
  /**
   * Detect location from IP address
   *
   * @param {string} ip - IP address to geolocate
   * @returns {Promise<LocationData>} Location data
   * @throws {ProviderUnavailableError} If database not available
   * @throws {LocationError} If IP not found in database
   */
  detectLocation(ip: string): Promise<LocationData>;
}

/**
 * MaxMind GeoIP2 Provider Implementation
 *
 * @description
 * Singleton provider for MaxMind GeoLite2-City database.
 * Reuses database reader across Lambda invocations (container reuse).
 *
 * @class
 * @implements {IMaxMindProvider}
 */
export class MaxMindProvider implements IMaxMindProvider {
  private reader: ReaderModel | null = null;

  /**
   * Get or initialize MaxMind reader
   *
   * @description
   * Loads MaxMind database from Lambda Layer path.
   * Database is cached in memory for subsequent invocations.
   *
   * @private
   * @returns {Promise<ReaderModel>} MaxMind reader instance
   * @throws {ProviderUnavailableError} If database cannot be loaded
   */
  private async getReader(): Promise<ReaderModel> {
    if (!this.reader) {
      try {
        this.reader = await Reader.open(MAXMIND_DB_PATH);
        Logger.info('MaxMind', 'Database loaded successfully', {
          path: MAXMIND_DB_PATH,
        });
      } catch (error) {
        Logger.error('MaxMind', 'Failed to load database', error, {
          path: MAXMIND_DB_PATH,
        });
        throw new ProviderUnavailableError(
          'MaxMind',
          `Database not available at ${MAXMIND_DB_PATH}`
        );
      }
    }
    return this.reader;
  }

  /**
   * Format MaxMind response to standard location format
   *
   * @description
   * Converts MaxMind City response to LocationData format.
   * Privacy-compliant: only city + postal code (no street/number).
   *
   * @private
   * @param {models.City} response - MaxMind City response
   * @param {string} clientIp - Client IP address
   * @returns {LocationData} Formatted location data
   */
  private formatLocation(response: models.City, clientIp: string): LocationData {
    return {
      ip: clientIp,
      city: response.city?.names?.en || response.city?.names?.es || null,
      region:
        response.subdivisions?.[0]?.names?.en ||
        response.subdivisions?.[0]?.names?.es ||
        null,
      regionCode: response.subdivisions?.[0]?.isoCode || null,
      country: response.country?.names?.en || response.country?.names?.es || null,
      countryCode: response.country?.isoCode || null,
      postalCode: response.postal?.code || null, // Privacy-OK: postal code only
      coords:
        response.location?.latitude && response.location?.longitude
          ? {
              lat: response.location.latitude,
              lon: response.location.longitude,
            }
          : null,
      timezone: response.location?.timeZone || null,
      accuracyRadius: response.location?.accuracyRadius || null, // km
    };
  }

  /**
   * Detect location from IP address
   *
   * @description
   * Queries MaxMind GeoLite2-City database for IP address.
   * Returns city-level location data with coordinates.
   *
   * @param {string} ip - IP address to geolocate
   * @returns {Promise<LocationData>} Location data
   * @throws {ProviderUnavailableError} If database not available
   * @throws {LocationError} If IP not found in database
   *
   * @example
   * ```typescript
   * const provider = new MaxMindProvider();
   * const location = await provider.detectLocation('192.168.1.1');
   * // Returns: { ip: '192.168.1.1', city: 'Madrid', country: 'Spain', ... }
   * ```
   */
  async detectLocation(ip: string): Promise<LocationData> {
    Logger.debug('MaxMind', 'Detecting location', { ip });

    try {
      const reader = await this.getReader();
      const response = reader.city(ip);

      const location = this.formatLocation(response, ip);

      Logger.info('MaxMind', 'Location detected successfully', {
        ip,
        city: location.city,
        country: location.country,
        accuracyRadius: location.accuracyRadius,
        postalCode: location.postalCode,
      });

      return location;
    } catch (error: unknown) {
      // Handle IP not found in DB
      if (
        error instanceof Error &&
        (error.message?.includes('not found') || error.message?.includes('The address'))
      ) {
        Logger.warn('MaxMind', 'IP not found in database', { ip });
        throw new ProviderUnavailableError('MaxMind', `IP address not found in database: ${ip}`);
      }

      // Handle other errors
      Logger.error('MaxMind', 'Location detection failed', error, { ip });
      throw error instanceof LocationError
        ? error
        : new ProviderUnavailableError('MaxMind', getErrorMessageLocal(error));
    }
  }
}

/**
 * Utility to safely extract error message from unknown error
 */
function getErrorMessageLocal(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

