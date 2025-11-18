/**
 * Postal Code Service
 *
 * @description
 * Service for Spanish postal code geocoding using static database.
 * Provides forward and reverse geocoding without external API dependencies.
 *
 * **Features:**
 * - Postal code → coordinates (O(1), <1ms)
 * - Municipality → coordinates (O(n), ~5ms)
 * - Coordinates → nearest postal code (Haversine, ~10-20ms)
 * - Unlimited requests (no rate limit)
 *
 * @module services/postal-code-service
 */

import { PostalCodeProvider } from '../providers/postal-codes/postal-code-provider';
import { Logger } from '../utils/logger';
import {
  GeocodingResult,
  ReverseGeocodingResult,
  LambdaEvent,
} from '../types';
import {
  InvalidCoordinatesError,
  PostalCodeNotFoundError,
} from '../types/errors';
import { COORDINATE_RANGES, POSTAL_CODE_REGEX } from '../types/constants';

/**
 * Postal Code Service
 *
 * @description
 * Service for Spanish postal code geocoding operations.
 * Uses static database of 11,150 Spanish postal codes.
 *
 * @class
 */
export class PostalCodeService {
  private postalCodeProvider: PostalCodeProvider;

  constructor() {
    this.postalCodeProvider = new PostalCodeProvider();
  }

  /**
   * Validate coordinates
   *
   * @private
   * @param {number} lat - Latitude
   * @param {number} lon - Longitude
   * @throws {InvalidCoordinatesError} If coordinates are invalid
   */
  private validateCoordinates(lat: number, lon: number): void {
    if (
      isNaN(lat) ||
      isNaN(lon) ||
      lat < COORDINATE_RANGES.MIN_LATITUDE ||
      lat > COORDINATE_RANGES.MAX_LATITUDE ||
      lon < COORDINATE_RANGES.MIN_LONGITUDE ||
      lon > COORDINATE_RANGES.MAX_LONGITUDE
    ) {
      throw new InvalidCoordinatesError('Invalid coordinates', lat, lon);
    }
  }

  /**
   * Geocode by postal code or municipality
   *
   * @description
   * Geocodes Spanish postal code or municipality name to coordinates.
   * Tries postal code first (faster), then municipality if not found.
   *
   * @param {LambdaEvent} event - Lambda event with body containing postalCode or municipio
   * @returns {Promise<GeocodingResult>} Geocoding result
   * @throws {PostalCodeNotFoundError} If neither postal code nor municipality found
   *
   * @example
   * ```typescript
   * const service = new PostalCodeService();
   * const result = await service.geocodeByPostal(event);
   * // Returns: { success: true, coords: { lat: 40.4168, lon: -3.7038 }, ... }
   * ```
   */
  async geocodeByPostal(event: LambdaEvent): Promise<GeocodingResult> {
    // Parse input
    const body = typeof event.body === 'string' ? JSON.parse(event.body) : (event.body || event);
    const { postalCode, municipio } = body;

    Logger.debug('PostalCodeService', 'Geocoding by postal', {
      postalCode: postalCode || 'N/A',
      municipio: municipio || 'N/A',
    });

    // Strategy 1: Try postal code first (most precise, O(1))
    if (postalCode) {
      // Validate postal code format
      if (!POSTAL_CODE_REGEX.test(postalCode)) {
        Logger.warn('PostalCodeService', 'Invalid postal code format', { postalCode });
        throw new InvalidCoordinatesError(
          `Invalid postal code format: ${postalCode}. Expected 5 digits.`
        );
      }

      try {
        const result = await this.postalCodeProvider.geocodeByPostalCode(postalCode);
        Logger.info('PostalCodeService', 'Geocoding successful by postal code', {
          postalCode,
          municipio: result.municipio,
          provincia: result.provincia,
        });
        return result;
      } catch (error) {
        // If postal code not found, try municipality if provided
        if (error instanceof PostalCodeNotFoundError && municipio) {
          Logger.debug('PostalCodeService', 'Postal code not found, trying municipio', {
            postalCode,
            municipio,
          });
        } else {
          throw error;
        }
      }
    }

    // Strategy 2: Search by municipio (less precise, O(n))
    if (municipio) {
      try {
        const result = await this.postalCodeProvider.geocodeByMunicipio(municipio);
        Logger.info('PostalCodeService', 'Geocoding successful by municipio', {
          municipio,
          postalCode: result.postalCode,
          provincia: result.provincia,
        });
        return result;
      } catch (error) {
        Logger.warn('PostalCodeService', 'Municipio not found', { municipio });
        throw error;
      }
    }

    // Neither postal code nor municipio provided
    throw new PostalCodeNotFoundError();
  }

  /**
   * Reverse geocode coordinates to nearest postal code
   *
   * @description
   * Finds nearest Spanish postal code from GPS coordinates using Haversine distance.
   *
   * @param {LambdaEvent} event - Lambda event with body containing lat and lon
   * @returns {Promise<ReverseGeocodingResult>} Reverse geocoding result with distance
   * @throws {InvalidCoordinatesError} If coordinates are invalid
   * @throws {PostalCodeNotFoundError} If no postal code found (should never happen)
   *
   * @example
   * ```typescript
   * const service = new PostalCodeService();
   * const result = await service.reverseGeocode(event);
   * // Returns: { success: true, postalCode: '28001', distance: 0.5, ... }
   * ```
   */
  async reverseGeocode(event: LambdaEvent): Promise<ReverseGeocodingResult> {
    // Parse input
    const body = typeof event.body === 'string' ? JSON.parse(event.body) : event;
    const { lat, lon } = body;

    // Validation
    if (!lat || !lon) {
      throw new InvalidCoordinatesError('lat and lon are required');
    }

    const latitude = parseFloat(lat);
    const longitude = parseFloat(lon);

    this.validateCoordinates(latitude, longitude);

    Logger.debug('PostalCodeService', 'Reverse geocoding', {
      lat: latitude,
      lon: longitude,
    });

    try {
      const result = await this.postalCodeProvider.reverseGeocode(latitude, longitude);

      Logger.info('PostalCodeService', 'Reverse geocoding successful', {
        lat: latitude,
        lon: longitude,
        postalCode: result.postalCode,
        municipio: result.municipio,
        distance: result.distance,
      });

      return {
        success: result.success,
        city: result.municipio,
        postalCode: result.postalCode,
        provincia: result.provincia,
        country: 'España',
        coords: result.coords,
        distance: result.distance,
      };
    } catch (error) {
      Logger.error('PostalCodeService', 'Reverse geocoding failed', error, {
        lat: latitude,
        lon: longitude,
      });
      throw error;
    }
  }
}

