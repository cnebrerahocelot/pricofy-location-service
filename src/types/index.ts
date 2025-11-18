/**
 * Common Types for Location Service
 *
 * @description
 * Centralized type definitions for Lambda handlers and services.
 *
 * @module types
 */

/**
 * Lambda event structure
 *
 * @description
 * Standard Lambda event format with headers, body, and request context.
 */
export interface LambdaEvent {
  /** Request body (stringified JSON or parsed object) */
  body?: string | any;
  /** HTTP headers */
  headers?: Record<string, string>;
  /** Request context (source IP, etc.) */
  requestContext?: {
    http?: {
      /** Source IP address */
      sourceIp?: string;
    };
    identity?: {
      /** Source IP address (alternative location) */
      sourceIp?: string;
    };
  };
}

/**
 * Lambda response structure
 *
 * @description
 * Standard Lambda response format with status code, headers, and body.
 */
export interface LambdaResponse {
  /** HTTP status code */
  statusCode: number;
  /** HTTP response headers */
  headers?: Record<string, string>;
  /** Response body (stringified JSON) */
  body: string;
}

/**
 * Location data structure
 *
 * @description
 * Standard location format returned by location detection services.
 */
export interface LocationData {
  /** IP address */
  ip: string;
  /** City name */
  city: string | null;
  /** Region/state name */
  region: string | null;
  /** Region code (ISO) */
  regionCode: string | null;
  /** Country name */
  country: string | null;
  /** Country code (ISO) */
  countryCode: string | null;
  /** Postal code */
  postalCode: string | null;
  /** Geographic coordinates */
  coords: {
    /** Latitude */
    lat: number;
    /** Longitude */
    lon: number;
  } | null;
  /** Timezone */
  timezone: string | null;
  /** Accuracy radius in kilometers */
  accuracyRadius: number | null;
}

/**
 * Postal code data structure
 *
 * @description
 * Structure for Spanish postal code database entries.
 */
export interface PostalData {
  /** Latitude */
  lat: number;
  /** Longitude */
  lon: number;
  /** Municipality name */
  municipio: string;
  /** Province name */
  provincia: string;
}

/**
 * Geocoding result structure
 *
 * @description
 * Result format for geocoding operations (postal code → coordinates).
 */
export interface GeocodingResult {
  /** Success flag */
  success: boolean;
  /** Geographic coordinates */
  coords: {
    /** Latitude */
    lat: number;
    /** Longitude */
    lon: number;
  };
  /** Municipality name */
  municipio: string;
  /** Province name */
  provincia: string;
  /** Postal code */
  postalCode: string;
  /** Source of the result (postal_code, municipio, or reverse_geocode) */
  source: 'postal_code' | 'municipio' | 'reverse_geocode';
}

/**
 * Reverse geocoding result structure
 *
 * @description
 * Result format for reverse geocoding operations (coordinates → postal code).
 */
export interface ReverseGeocodingResult {
  /** Success flag */
  success: boolean;
  /** City/municipality name */
  city: string;
  /** Postal code */
  postalCode: string;
  /** Province name */
  provincia: string;
  /** Country name */
  country: string;
  /** Geographic coordinates */
  coords: {
    /** Latitude */
    lat: number;
    /** Longitude */
    lon: number;
  };
  /** Distance to nearest postal code in kilometers */
  distance: number;
}

