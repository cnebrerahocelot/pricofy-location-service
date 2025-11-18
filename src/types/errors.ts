/**
 * Custom Error Classes for Location Service
 *
 * @description
 * Provides typed error classes for better error handling and debugging.
 * Preserves stack traces and error context.
 *
 * **Error Hierarchy:**
 * - LocationError (base class)
 *   - ProviderUnavailableError (MaxMind unavailable)
 *   - InvalidCoordinatesError (invalid lat/lon)
 *   - PostalCodeNotFoundError (postal code not in database)
 *   - RateLimitExceededError (rate limit exceeded)
 *   - ThirdPartyAPIError (external API failures)
 *
 * @module types/errors
 */

/**
 * Base error class for location service errors
 *
 * @description
 * All location service errors extend this class.
 * Provides consistent error structure with timestamps and stack traces.
 *
 * @abstract
 * @class
 */
export abstract class LocationError extends Error {
  /**
   * ISO timestamp when the error occurred
   */
  public readonly timestamp: string;

  /**
   * Creates a new LocationError
   *
   * @param {string} message - Error message
   * @param {Error} [cause] - Original error that caused this error (optional)
   */
  constructor(message: string, public readonly cause?: Error) {
    super(message);
    this.name = this.constructor.name;
    this.timestamp = new Date().toISOString();

    // Maintains proper stack trace for where error was thrown
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, this.constructor);
    }
  }

  /**
   * Converts error to JSON for logging
   *
   * @returns {object} JSON representation of error
   */
  toJSON(): object {
    return {
      name: this.name,
      message: this.message,
      timestamp: this.timestamp,
      stack: this.stack,
      cause: this.cause
        ? {
            message: this.cause.message,
            stack: this.cause.stack,
          }
        : undefined,
    };
  }
}

/**
 * Error thrown when a provider (MaxMind) is not available or not configured
 *
 * @description
 * Used when:
 * - MaxMind database file not found
 * - MaxMind license key missing
 * - Provider initialization fails
 *
 * @class
 * @extends {LocationError}
 */
export class ProviderUnavailableError extends LocationError {
  /**
   * Creates a new ProviderUnavailableError
   *
   * @param {string} provider - Provider name (e.g., 'MaxMind')
   * @param {string} [reason] - Reason for unavailability (optional)
   */
  constructor(public readonly provider: string, reason?: string) {
    const message = reason
      ? `Provider ${provider} not available: ${reason}`
      : `Provider ${provider} not available`;
    super(message);
  }

  toJSON(): object {
    return {
      ...super.toJSON(),
      provider: this.provider,
    };
  }
}

/**
 * Error thrown when coordinates are invalid
 *
 * @description
 * Used when:
 * - Latitude out of range (-90 to 90)
 * - Longitude out of range (-180 to 180)
 * - Coordinates are NaN or null
 * - Invalid coordinate format
 *
 * @class
 * @extends {LocationError}
 */
export class InvalidCoordinatesError extends LocationError {
  /**
   * Creates a new InvalidCoordinatesError
   *
   * @param {string} message - Error message
   * @param {number} [lat] - Invalid latitude (optional)
   * @param {number} [lon] - Invalid longitude (optional)
   */
  constructor(message: string, public readonly lat?: number, public readonly lon?: number) {
    super(message);
  }

  toJSON(): object {
    return {
      ...super.toJSON(),
      lat: this.lat,
      lon: this.lon,
    };
  }
}

/**
 * Error thrown when postal code is not found in database
 *
 * @description
 * Used when:
 * - Postal code not in Spanish postal codes database
 * - Municipality name not found
 * - Search returns no results
 *
 * @class
 * @extends {LocationError}
 */
export class PostalCodeNotFoundError extends LocationError {
  /**
   * Creates a new PostalCodeNotFoundError
   *
   * @param {string} postalCode - Postal code that was not found (optional)
   * @param {string} [municipio] - Municipality name that was not found (optional)
   */
  constructor(public readonly postalCode?: string, public readonly municipio?: string) {
    const message = postalCode
      ? `Postal code not found: ${postalCode}`
      : municipio
      ? `Municipality not found: ${municipio}`
      : 'Postal code or municipality not found';
    super(message);
  }

  toJSON(): object {
    return {
      ...super.toJSON(),
      postalCode: this.postalCode,
      municipio: this.municipio,
    };
  }
}

/**
 * Error thrown when rate limit is exceeded
 *
 * @description
 * Used when:
 * - External API rate limit exceeded
 * - Too many requests in short time
 *
 * @class
 * @extends {LocationError}
 */
export class RateLimitExceededError extends LocationError {
  /**
   * Creates a new RateLimitExceededError
   *
   * @param {string} provider - Provider name (e.g., 'ExternalAPI')
   * @param {number} [retryAfter] - Seconds to wait before retry (optional)
   */
  constructor(public readonly provider: string, public readonly retryAfter?: number) {
    const message = retryAfter
      ? `Rate limit exceeded for ${provider}. Retry after ${retryAfter} seconds`
      : `Rate limit exceeded for ${provider}`;
    super(message);
  }

  toJSON(): object {
    return {
      ...super.toJSON(),
      provider: this.provider,
      retryAfter: this.retryAfter,
    };
  }
}

/**
 * Error thrown when third-party API call fails
 *
 * @description
 * Used when:
 * - External API returns error
 * - Network timeout
 * - HTTP error status codes
 * - Invalid API response format
 *
 * @class
 * @extends {LocationError}
 */
export class ThirdPartyAPIError extends LocationError {
  /**
   * Creates a new ThirdPartyAPIError
   *
   * @param {string} provider - Provider name (e.g., 'ExternalAPI')
   * @param {string} message - Error message
   * @param {number} [statusCode] - HTTP status code (optional)
   * @param {Error} [cause] - Original error (optional)
   */
  constructor(
    public readonly provider: string,
    message: string,
    public readonly statusCode?: number,
    cause?: Error
  ) {
    super(message, cause);
  }

  toJSON(): object {
    return {
      ...super.toJSON(),
      provider: this.provider,
      statusCode: this.statusCode,
    };
  }
}

/**
 * Utility to safely extract error message from unknown error
 *
 * @param {unknown} error - Error object (any type)
 * @returns {string} Error message
 */
export function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

/**
 * Utility to check if error is a location service error
 *
 * @param {unknown} error - Error object (any type)
 * @returns {boolean} True if error is LocationError instance
 */
export function isLocationError(error: unknown): error is LocationError {
  return error instanceof LocationError;
}

