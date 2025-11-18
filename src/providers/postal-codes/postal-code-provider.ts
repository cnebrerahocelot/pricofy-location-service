/**
 * Postal Code Provider
 *
 * @description
 * Provider for Spanish postal code geocoding using static database.
 * Provides unlimited, fast geocoding without external API dependencies.
 *
 * **Features:**
 * - Static database of 11,150 Spanish postal codes
 * - Unlimited requests (no rate limit)
 * - <1ms latency (O(1) lookup for postal code)
 * - ~5ms latency (O(n) search for municipality)
 * - No external API dependencies
 *
 * @module providers/postal-codes
 */

import * as path from 'path';
import * as fs from 'fs';
import { Logger } from '../../utils/logger';
import { PostalCodeNotFoundError } from '../../types/errors';
import { PostalData, GeocodingResult } from '../../types';

/**
 * Interface for postal code provider
 */
export interface IPostalCodeProvider {
  /**
   * Geocode postal code to coordinates
   *
   * @param {string} postalCode - Spanish postal code (5 digits)
   * @returns {Promise<GeocodingResult>} Geocoding result
   * @throws {PostalCodeNotFoundError} If postal code not found
   */
  geocodeByPostalCode(postalCode: string): Promise<GeocodingResult>;

  /**
   * Geocode municipality name to coordinates
   *
   * @param {string} municipio - Municipality name
   * @returns {Promise<GeocodingResult>} Geocoding result
   * @throws {PostalCodeNotFoundError} If municipality not found
   */
  geocodeByMunicipio(municipio: string): Promise<GeocodingResult>;

  /**
   * Find nearest postal code from coordinates
   *
   * @param {number} lat - Latitude
   * @param {number} lon - Longitude
   * @returns {Promise<GeocodingResult & { distance: number }>} Nearest postal code with distance
   * @throws {PostalCodeNotFoundError} If no postal code found
   */
  reverseGeocode(lat: number, lon: number): Promise<GeocodingResult & { distance: number }>;
}

/**
 * Postal Code Provider Implementation
 *
 * @description
 * Provider for Spanish postal code geocoding using static JSON database.
 * Database is loaded once and cached in memory for Lambda container reuse.
 *
 * @class
 * @implements {IPostalCodeProvider}
 */
export class PostalCodeProvider implements IPostalCodeProvider {
  private codes: Record<string, PostalData> | null = null;

  /**
   * Load postal codes database
   *
   * @description
   * Loads postal codes JSON file from data directory.
   * Database is cached in memory for subsequent invocations.
   *
   * @private
   * @returns {Record<string, PostalData>} Postal codes database
   */
  private getCodes(): Record<string, PostalData> {
    if (!this.codes) {
      // In Lambda, __dirname points to dist/providers/postal-codes/
      // So we need to go up to dist/ and then into data/
      const jsonPath = path.join(__dirname, '../data/postal-codes-es.json');
      const jsonContent = fs.readFileSync(jsonPath, 'utf-8');
      const parsed = JSON.parse(jsonContent) as Record<string, PostalData>;
      this.codes = parsed;
      Logger.info('PostalCodeProvider', 'Loaded postal codes database', {
        count: Object.keys(parsed).length,
        path: jsonPath,
      });
    }
    return this.codes!;
  }

  /**
   * Calculate distance between two coordinates using Haversine formula
   *
   * @description
   * Calculates great-circle distance between two points on Earth.
   * Returns distance in kilometers.
   *
   * @private
   * @param {number} lat1 - Latitude of first point
   * @param {number} lon1 - Longitude of first point
   * @param {number} lat2 - Latitude of second point
   * @param {number} lon2 - Longitude of second point
   * @returns {number} Distance in kilometers
   */
  private calculateDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
    const R = 6371; // Earth radius in kilometers

    const dLat = (lat2 - lat1) * (Math.PI / 180);
    const dLon = (lon2 - lon1) * (Math.PI / 180);

    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * (Math.PI / 180)) *
        Math.cos(lat2 * (Math.PI / 180)) *
        Math.sin(dLon / 2) *
        Math.sin(dLon / 2);

    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

    return R * c;
  }

  /**
   * Geocode postal code to coordinates
   *
   * @description
   * Looks up postal code in database and returns coordinates.
   * O(1) lookup - very fast (<1ms).
   *
   * @param {string} postalCode - Spanish postal code (5 digits)
   * @returns {Promise<GeocodingResult>} Geocoding result
   * @throws {PostalCodeNotFoundError} If postal code not found
   *
   * @example
   * ```typescript
   * const provider = new PostalCodeProvider();
   * const result = await provider.geocodeByPostalCode('28001');
   * // Returns: { success: true, coords: { lat: 40.4168, lon: -3.7038 }, ... }
   * ```
   */
  async geocodeByPostalCode(postalCode: string): Promise<GeocodingResult> {
    Logger.debug('PostalCodeProvider', 'Geocoding by postal code', { postalCode });

    const codes = this.getCodes();

    if (!codes[postalCode]) {
      Logger.warn('PostalCodeProvider', 'Postal code not found', { postalCode });
      throw new PostalCodeNotFoundError(postalCode);
    }

    const data = codes[postalCode];

    Logger.info('PostalCodeProvider', 'Geocoding successful', {
      postalCode,
      municipio: data.municipio,
      provincia: data.provincia,
      lat: data.lat,
      lon: data.lon,
      source: 'postal_code',
    });

    return {
      success: true,
      coords: { lat: data.lat, lon: data.lon },
      municipio: data.municipio,
      provincia: data.provincia,
      postalCode,
      source: 'postal_code',
    };
  }

  /**
   * Geocode municipality name to coordinates
   *
   * @description
   * Searches for municipality name in database and returns first match.
   * O(n) search - slower (~5ms for 11K entries).
   *
   * @param {string} municipio - Municipality name
   * @returns {Promise<GeocodingResult>} Geocoding result
   * @throws {PostalCodeNotFoundError} If municipality not found
   *
   * @example
   * ```typescript
   * const provider = new PostalCodeProvider();
   * const result = await provider.geocodeByMunicipio('Madrid');
   * // Returns: { success: true, coords: { lat: 40.4168, lon: -3.7038 }, ... }
   * ```
   */
  async geocodeByMunicipio(municipio: string): Promise<GeocodingResult> {
    Logger.debug('PostalCodeProvider', 'Geocoding by municipio', { municipio });

    const codes = this.getCodes();
    const municipioLower = municipio.toLowerCase().trim();

    // Find first matching municipio
    const entry = Object.entries(codes).find(
      ([_, data]) => data.municipio.toLowerCase() === municipioLower
    );

    if (!entry) {
      Logger.warn('PostalCodeProvider', 'Municipality not found', { municipio });
      throw new PostalCodeNotFoundError(undefined, municipio);
    }

    const [postalCode, data] = entry;

    Logger.info('PostalCodeProvider', 'Geocoding successful', {
      municipio,
      postalCode,
      provincia: data.provincia,
      lat: data.lat,
      lon: data.lon,
      source: 'municipio',
    });

    return {
      success: true,
      coords: { lat: data.lat, lon: data.lon },
      municipio: data.municipio,
      provincia: data.provincia,
      postalCode,
      source: 'municipio',
    };
  }

  /**
   * Find nearest postal code from coordinates
   *
   * @description
   * Uses Haversine formula to find nearest postal code from GPS coordinates.
   * Brute force search through all 11K postal codes (~10-20ms).
   *
   * @param {number} lat - Latitude
   * @param {number} lon - Longitude
   * @returns {Promise<GeocodingResult & { distance: number }>} Nearest postal code with distance
   * @throws {PostalCodeNotFoundError} If no postal code found (should never happen)
   *
   * @example
   * ```typescript
   * const provider = new PostalCodeProvider();
   * const result = await provider.reverseGeocode(40.4168, -3.7038);
   * // Returns: { success: true, postalCode: '28001', distance: 0.5, ... }
   * ```
   */
  async reverseGeocode(lat: number, lon: number): Promise<GeocodingResult & { distance: number }> {
    Logger.debug('PostalCodeProvider', 'Reverse geocoding', { lat, lon });

    const codes = this.getCodes();

    // Find nearest postal code (brute force)
    const startTime = Date.now();
    let nearest: { postalCode: string; data: PostalData; distance: number } | null = null;
    let minDistance = Infinity;

    for (const [postalCode, data] of Object.entries(codes)) {
      const dist = this.calculateDistance(lat, lon, data.lat, data.lon);

      if (dist < minDistance) {
        minDistance = dist;
        nearest = {
          postalCode,
          data,
          distance: dist,
        };
      }
    }

    const elapsed = Date.now() - startTime;

    if (!nearest) {
      Logger.error('PostalCodeProvider', 'No postal code found (should never happen)', undefined);
      throw new PostalCodeNotFoundError();
    }

    Logger.info('PostalCodeProvider', 'Reverse geocoding successful', {
      lat,
      lon,
      postalCode: nearest.postalCode,
      municipio: nearest.data.municipio,
      provincia: nearest.data.provincia,
      distance: minDistance,
      elapsedMs: elapsed,
    });

    return {
      success: true,
      coords: { lat: nearest.data.lat, lon: nearest.data.lon },
      municipio: nearest.data.municipio,
      provincia: nearest.data.provincia,
      postalCode: nearest.postalCode,
      source: 'reverse_geocode',
      distance: Math.round(minDistance * 1000) / 1000, // km with 3 decimals
    };
  }
}

