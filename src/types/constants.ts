/**
 * Application Constants
 *
 * @description
 * Centralized constants for the location service.
 * Consolidates magic numbers and strings used throughout the application.
 *
 * @module types/constants
 */

/**
 * Default accuracy radius in kilometers
 * Used when MaxMind doesn't provide accuracy radius
 */
export const DEFAULT_ACCURACY_RADIUS = 50;

/**
 * Minimum interval between API requests in milliseconds
 * Used for rate limiting external API calls
 */
export const RATE_LIMIT_MIN_INTERVAL_MS = 1000;

/**
 * Regex pattern for Spanish postal codes
 * Format: 5 digits (e.g., 28001, 08001)
 */
export const POSTAL_CODE_REGEX = /^\d{5}$/;

/**
 * Earth radius in kilometers (for Haversine distance calculations)
 */
export const EARTH_RADIUS_KM = 6371;

/**
 * MaxMind GeoLite2 database path in Lambda Layer
 * Path: /opt/nodejs/GeoLite2-City.mmdb
 */
export const MAXMIND_DB_PATH = '/opt/nodejs/GeoLite2-City.mmdb';

/**
 * Allowed CORS origins
 * List of allowed origins for CORS headers
 */
export const ALLOWED_CORS_ORIGINS = [
  'http://localhost:3000',
  'http://localhost:3001',
  'https://d2sjsagtav112r.cloudfront.net',
  'https://pricofy.com',
  'https://www.pricofy.com',
];

/**
 * Default fallback IP address for testing
 * Google DNS (8.8.8.8) - used when IP cannot be extracted from request
 */
export const DEFAULT_FALLBACK_IP = '8.8.8.8';


/**
 * Coordinate validation ranges
 */
export const COORDINATE_RANGES = {
  /** Minimum valid latitude */
  MIN_LATITUDE: -90,
  /** Maximum valid latitude */
  MAX_LATITUDE: 90,
  /** Minimum valid longitude */
  MIN_LONGITUDE: -180,
  /** Maximum valid longitude */
  MAX_LONGITUDE: 180,
} as const;

